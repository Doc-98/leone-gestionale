package it.leonexiii.gestionale.notifiche;

import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import jakarta.persistence.TypedQuery;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Letture e impostazioni degli avvisi: chi vede cosa si calcola a ogni lettura con i permessi di oggi (ADR 0010, R2). */
@Service
class AvvisiService {

    static final int MASSIMO_DA_LEGGERE = 50;
    static final int MASSIMO_GIA_LETTI = 10;
    static final int GIORNI_GIA_LETTI = 14;
    static final int MASSIMO_URGENTI = 6;
    private static final List<String> ORDINE_DA_FARE = List.of("RICHIESTE_TURNI", "CASSA");

    record Collegamento(String sezione, String rif) {}

    record AvvisoDto(UUID id, TipoAvviso tipo, String categoria, String titolo, String testo, String luogo, Instant creatoIl, boolean letto,
                     Instant lettoIl, Collegamento collegamento) {}

    record Riepilogo(Instant ora, long daLeggere, long urgentiDaLeggere, List<FonteDaFare.VoceDaFare> daFare, List<AvvisoDto> nuoviUrgenti, int aggiornaTraSecondi) {}

    record Elenco(List<AvvisoDto> daLeggere, long altriDaLeggere, List<AvvisoDto> giaLetti) {}

    record Segnati(long segnati) {}

    record PermessoDto(String codice, String nome) {}

    record TipoDto(String tipo, String nome, String descrizione, String categoria, String destinatario, Boolean acceso, String permesso,
                   List<PermessoDto> permessiAmmessi, Integer giorni) {}

    record ImpostazioniDto(Integer conservazioneGiorni, List<TipoDto> tipi) {}

    /** Il filtro «visibile a questo utente» in JPQL, con i suoi parametri. {@code nessuno}: non vede niente. */
    private record Visibilita(String where, Map<String, Object> parametri, boolean nessuno) {}

    private final EntityManager em;
    private final Autorizzazioni autorizzazioni;
    private final Avvisi avvisi;
    private final ImpostazioneAvvisoRepository impostazioni;
    private final ImpostazioniAvvisiRepository generali;
    private final List<FonteDaFare> fonti;
    private final Clock orologio;

    AvvisiService(EntityManager em, Autorizzazioni autorizzazioni, Avvisi avvisi, ImpostazioneAvvisoRepository impostazioni,
                  ImpostazioniAvvisiRepository generali, List<FonteDaFare> fonti, Clock orologio) {
        this.em = em;
        this.autorizzazioni = autorizzazioni;
        this.avvisi = avvisi;
        this.impostazioni = impostazioni;
        this.generali = generali;
        this.fonti = fonti;
        this.orologio = orologio;
    }

    private Instant adesso() {
        return orologio.instant().truncatedTo(ChronoUnit.MICROS);
    }

    // ── Visibilità ──────────────────────────────────────────────────────────

    private Visibilita visibili(Utente u, Instant ora) {
        List<String> accesi = new ArrayList<>();
        for (TipoAvviso t : TipoAvviso.values()) if (avvisi.acceso(t)) accesi.add(t.name());
        Map<String, Object> p = new HashMap<>();
        List<String> condizioni = new ArrayList<>();
        int i = 0;
        for (Permesso permesso : autorizzazioni.permessi(u)) {
            Autorizzazioni.Ambito ambito = autorizzazioni.ambito(u, permesso);
            if (ambito.vuoto()) continue;
            p.put("p" + i, permesso.name());
            if (ambito.tutti()) condizioni.add("a.perPermesso = :p" + i);
            else {
                p.put("i" + i, ambito.impianti());
                condizioni.add("(a.perPermesso = :p" + i + " and (a.ambitoImpiantoId is null or a.ambitoImpiantoId in :i" + i + "))");
            }
            i++;
        }
        if (u.personaId() != null) {
            p.put("io", u.personaId());
            condizioni.add("a.perPersonaId = :io");
        } else {
            p.put("io", new UUID(0, 0));
        }
        if (accesi.isEmpty() || condizioni.isEmpty()) return new Visibilita("1 = 0", Map.of(), true);
        p.put("tipi", accesi);
        p.put("ora", ora);
        return new Visibilita("a.tipo in :tipi and (a.scadeIl is null or a.scadeIl > :ora) and (a.autorePersonaId is null or a.autorePersonaId <> :io) and ("
            + String.join(" or ", condizioni) + ")", p, false);
    }

    private static final String NON_LETTO = " and not exists (select 1 from LetturaAvviso l where l.id.avvisoId = a.id and l.id.accountId = :acc)";

    private <T> TypedQuery<T> query(String jpql, Class<T> classe, Visibilita v, Utente u) {
        TypedQuery<T> q = em.createQuery(jpql, classe);
        v.parametri().forEach((k, val) -> { if (jpql.contains(":" + k)) q.setParameter(k, val); });
        if (jpql.contains(":acc")) q.setParameter("acc", u.accountId());
        return q;
    }

    // ── Riepilogo ───────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    Riepilogo riepilogo(Utente u, Instant dopo) {
        Instant ora = adesso();
        Visibilita v = visibili(u, ora);
        long daLeggere = 0, urgenti = 0;
        List<AvvisoDto> nuovi = List.of();
        if (!v.nessuno()) {
            daLeggere = query("select count(a) from AvvisoStaff a where " + v.where() + NON_LETTO, Long.class, v, u).getSingleResult();
            urgenti = query("select count(a) from AvvisoStaff a where " + v.where() + NON_LETTO + " and a.categoria = 'URGENTE'", Long.class, v, u).getSingleResult();
            if (dopo != null) {
                TypedQuery<AvvisoStaff> q = query("select a from AvvisoStaff a where " + v.where() + NON_LETTO
                    + " and a.categoria = 'URGENTE' and a.creatoIl > :dopo order by a.creatoIl desc", AvvisoStaff.class, v, u);
                q.setParameter("dopo", dopo.minusSeconds(2)); // margine: l'avviso nasce dopo il commit, un riepilogo concorrente potrebbe non averlo visto
                q.setMaxResults(MASSIMO_URGENTI);
                nuovi = q.getResultList().stream().map(a -> dto(a, null)).toList();
            }
        }
        List<FonteDaFare.VoceDaFare> daFare = new ArrayList<>();
        for (FonteDaFare f : fonti) daFare.addAll(f.voci(u));
        daFare.sort(Comparator.comparingInt(x -> {
            int k = ORDINE_DA_FARE.indexOf(x.codice());
            return k < 0 ? ORDINE_DA_FARE.size() : k;
        }));
        return new Riepilogo(ora, daLeggere, urgenti, daFare, nuovi, riceveUrgenti(u) ? 15 : 30);
    }

    /** Riceve un tipo URGENTE acceso? (oggi: ha il permesso destinatario di «Persona sotto controllo»). */
    private boolean riceveUrgenti(Utente u) {
        for (TipoAvviso t : TipoAvviso.values()) {
            if (t.categoria() != TipoAvviso.Categoria.URGENTE || t.destinatario() != TipoAvviso.Destinatario.PERMESSO || !avvisi.acceso(t)) continue;
            String perm = avvisi.permessoDi(t);
            if (perm != null && autorizzazioni.puo(u, Permesso.valueOf(perm))) return true;
        }
        return false;
    }

    // ── Elenco ──────────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    Elenco elenco(Utente u) {
        Instant ora = adesso();
        Visibilita v = visibili(u, ora);
        if (v.nessuno()) return new Elenco(List.of(), 0, List.of());
        TypedQuery<AvvisoStaff> q = query("select a from AvvisoStaff a where " + v.where() + NON_LETTO + " order by a.creatoIl desc, a.id", AvvisoStaff.class, v, u);
        q.setMaxResults(MASSIMO_DA_LEGGERE);
        List<AvvisoDto> da = q.getResultList().stream().map(a -> dto(a, null)).toList();
        long totale = query("select count(a) from AvvisoStaff a where " + v.where() + NON_LETTO, Long.class, v, u).getSingleResult();
        TypedQuery<Object[]> g = query("select a, l.lettoIl from AvvisoStaff a, LetturaAvviso l where l.id.avvisoId = a.id and l.id.accountId = :acc and l.lettoIl >= :da and "
            + v.where() + " order by a.creatoIl desc, a.id", Object[].class, v, u);
        g.setParameter("da", ora.minus(GIORNI_GIA_LETTI, ChronoUnit.DAYS));
        g.setMaxResults(MASSIMO_GIA_LETTI);
        List<AvvisoDto> letti = g.getResultList().stream().map(r -> dto((AvvisoStaff) r[0], (Instant) r[1])).toList();
        return new Elenco(da, Math.max(0, totale - da.size()), letti);
    }

    // ── Letture ─────────────────────────────────────────────────────────────

    /** Segna letto un avviso visibile (idempotente); non visibile o inesistente: 404. */
    @Transactional
    void segnaLetto(Utente u, UUID id) {
        Instant ora = adesso();
        Visibilita v = visibili(u, ora);
        boolean visibile = !v.nessuno() && !query("select a.id from AvvisoStaff a where a.id = :id and " + v.where(), UUID.class, v, u).setParameter("id", id).getResultList().isEmpty();
        if (!visibile) throw new NonTrovato("Avviso non trovato.");
        inserisciLetture(List.of(id), u, ora);
    }

    /** Segna letti tutti i visibili da leggere creati fino all'istante indicato (di partenza: adesso). */
    @Transactional
    Segnati segnaTutti(Utente u, Instant fino) {
        Instant ora = adesso();
        Visibilita v = visibili(u, ora);
        if (v.nessuno()) return new Segnati(0);
        List<UUID> ids = query("select a.id from AvvisoStaff a where " + v.where() + NON_LETTO + " and a.creatoIl <= :fino", UUID.class, v, u)
            .setParameter("fino", fino == null ? ora : fino).getResultList();
        return new Segnati(inserisciLetture(ids, u, ora));
    }

    private long inserisciLetture(List<UUID> ids, Utente u, Instant ora) {
        long totale = 0;
        for (int i = 0; i < ids.size(); i += 500) {
            Query q = em.createNativeQuery("insert into avviso_staff_lettura (avviso_id, account_id, letto_il) select id, :acc, :ora from avviso_staff where id in (:ids) on conflict do nothing");
            q.setParameter("acc", u.accountId());
            q.setParameter("ora", ora);
            q.setParameter("ids", ids.subList(i, Math.min(ids.size(), i + 500)));
            totale += q.executeUpdate();
        }
        return totale;
    }

    private static AvvisoDto dto(AvvisoStaff a, Instant lettoIl) {
        Collegamento c = a.getCollegamentoSezione() == null ? null : new Collegamento(a.getCollegamentoSezione(), a.getCollegamentoRif());
        return new AvvisoDto(a.getId(), TipoAvviso.valueOf(a.getTipo()), a.getCategoria(), a.getTitolo(), a.getTesto(), a.getLuogo(), a.getCreatoIl(),
            lettoIl != null, lettoIl, c);
    }

    // ── Impostazioni ────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    ImpostazioniDto impostazioni() {
        Map<String, ImpostazioneAvviso> salvate = new HashMap<>();
        impostazioni.findAll().forEach(i -> salvate.put(i.getTipo(), i));
        List<TipoDto> tipi = new ArrayList<>();
        for (TipoAvviso t : TipoAvviso.values()) {
            ImpostazioneAvviso i = salvate.get(t.name());
            boolean aPermesso = t.destinatario() == TipoAvviso.Destinatario.PERMESSO;
            tipi.add(new TipoDto(t.name(), t.nome(), t.descrizione(), t.categoria().name(), t.destinatario().name(), i == null || i.isAcceso(),
                aPermesso ? avvisi.permessoDi(t) : null,
                t.permessiAmmessi().stream().map(p -> new PermessoDto(p.name(), p.nome())).toList(),
                t == TipoAvviso.TURNO_SCOPERTO ? avvisi.giorni(t) : null));
        }
        return new ImpostazioniDto(generali.findById(1).map(ImpostazioniAvvisi::getConservazioneGiorni).orElse(90), tipi);
    }

    @Transactional
    ImpostazioniDto salva(ImpostazioniDto in) {
        Map<TipoAvviso, TipoDto> scelte = new LinkedHashMap<>();
        if (in.tipi() != null) {
            for (TipoDto d : in.tipi()) {
                TipoAvviso t = trova(d.tipo());
                scelte.put(t, d);
                if (d.permesso() != null && !d.permesso().isBlank()) {
                    if (t.destinatario() == TipoAvviso.Destinatario.PERSONA)
                        throw new IllegalArgumentException("Non si può scegliere il destinatario di «" + t.nome() + "».\nLascialo vuoto: questi avvisi vanno sempre alla persona interessata.");
                    Optional<Permesso> p = t.permessiAmmessi().stream().filter(x -> x.name().equals(d.permesso())).findFirst();
                    if (p.isEmpty()) {
                        String nome = java.util.Arrays.stream(Permesso.values()).filter(x -> x.name().equals(d.permesso())).map(Permesso::nome).findFirst().orElse(d.permesso());
                        throw new IllegalArgumentException("Non si può salvare: «" + nome + "» non può ricevere «" + t.nome() + "».\nScegli uno dei permessi proposti: questi avvisi contengono dati che vede solo chi ha quel permesso.");
                    }
                }
                if (t == TipoAvviso.TURNO_SCOPERTO && d.giorni() != null && (d.giorni() < 1 || d.giorni() > 14))
                    throw new IllegalArgumentException("Non si può salvare: i giorni del turno scoperto vanno da 1 a 14.\nScrivi un numero tra 1 e 14: è quanti giorni prima del turno arriva l'avviso.");
            }
        }
        if (in.conservazioneGiorni() != null && (in.conservazioneGiorni() < 7 || in.conservazioneGiorni() > 365))
            throw new IllegalArgumentException("Non si può salvare: la conservazione va da 7 a 365 giorni.\nScrivi un numero tra 7 e 365: dopo, gli avvisi si cancellano da soli.");
        scelte.forEach((t, d) -> {
            ImpostazioneAvviso i = impostazioni.findById(t.name()).orElseGet(() -> new ImpostazioneAvviso(t.name()));
            if (d.acceso() != null) i.acceso(d.acceso());
            if (d.permesso() != null && !d.permesso().isBlank()) i.permesso(d.permesso());
            if (t == TipoAvviso.TURNO_SCOPERTO && d.giorni() != null) i.giorni(d.giorni());
            impostazioni.save(i);
        });
        if (in.conservazioneGiorni() != null) {
            ImpostazioniAvvisi g = generali.findById(1).orElseThrow();
            g.conservazioneGiorni(in.conservazioneGiorni());
            generali.save(g);
        }
        impostazioni.flush();
        em.flush();
        em.clear();
        return impostazioni();
    }

    private static TipoAvviso trova(String codice) {
        try {
            return TipoAvviso.valueOf(String.valueOf(codice));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Non si può salvare: il tipo di avviso «" + codice + "» non esiste.\nRicarica la pagina: l'elenco dei tipi viene dal programma.");
        }
    }
}
