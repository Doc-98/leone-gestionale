package it.leonexiii.gestionale.annullamenti;

import it.leonexiii.gestionale.condiviso.NomeFile;
import it.leonexiii.gestionale.identita.Persone;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * L'elenco «Annullamenti» di un periodo (ADR 0031): unisce le righe delle fonti ({@link FonteAnnullamenti}: pagamenti,
 * ricevute, clienti), mette gli annulli a catena dentro la riga che li ha causati, filtra per operatore e tipo e ordina dal
 * più recente. Non legge le tabelle di nessun modulo. Il periodo è in giorni, fuso Europe/Rome.
 */
@Service
class ElencoAnnullamenti {

    static final ZoneId FUSO = ZoneId.of("Europe/Rome");
    private static final int MAX_GIORNI = 366;
    private static final DateTimeFormatter QUANDO = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm").withZone(FUSO);

    /** Una riga dell'elenco; gli annulli a catena stanno in {@code collegate} («con 2 ricevute» in {@code collegateTesto}). */
    record Riga(UUID id, Instant quando, TipoAnnullo tipo, String descrizione, BigDecimal importo, UUID personaId, String persona, UUID daId, String da,
                String motivoVoce, String motivoTesto, boolean automatico, BigDecimal restituito, String collegateTesto, List<Riga> collegate) {}

    record Operatore(UUID id, String nome) {}

    /** Il periodo (giorni compresi), le righe e chi ha annullato nel periodo (per il filtro «operatore»; non dipende dai filtri). */
    record Elenco(LocalDate dal, LocalDate al, List<Riga> righe, List<Operatore> operatori) {}

    private final List<FonteAnnullamenti> fonti;
    private final Persone persone;
    private final Clock orologio;

    ElencoAnnullamenti(List<FonteAnnullamenti> fonti, Persone persone, Clock orologio) {
        this.fonti = fonti;
        this.persone = persone;
        this.orologio = orologio;
    }

    /**
     * @param conScheda chi chiede vede anche abbonamenti, tesseramenti, certificati e sospensioni (permesso «Clienti»); se no,
     *                  queste righe e quello che hanno causato non ci sono
     */
    @Transactional(readOnly = true)
    Elenco elenco(LocalDate dal, LocalDate al, UUID operatore, TipoAnnullo tipo, boolean conScheda) {
        LocalDate oggi = LocalDate.now(orologio);
        LocalDate inizio = dal != null ? dal : oggi, fine = al != null ? al : inizio;
        if (fine.isBefore(inizio)) throw new IllegalArgumentException("La data di fine viene prima di quella di inizio.\nControlla le due date.");
        if (ChronoUnit.DAYS.between(inizio, fine) > MAX_GIORNI) throw new IllegalArgumentException("Al massimo un anno alla volta.\nAccorcia il periodo.");
        Instant da = inizio.atStartOfDay(FUSO).toInstant(), a = fine.plusDays(1).atStartOfDay(FUSO).toInstant();

        List<RigaAnnullo> tutte = fonti.stream().flatMap(f -> f.righe(da, a).stream()).toList();
        Set<UUID> idTutte = tutte.stream().map(RigaAnnullo::id).collect(java.util.stream.Collectors.toSet());
        Map<UUID, TipoAnnullo> tipoDi = new HashMap<>();
        tutte.forEach(r -> tipoDi.putIfAbsent(r.id(), r.tipo()));
        List<Gruppo> gruppi = raggruppa(tutte).stream().filter(g -> conScheda || !g.causa().tipo().dellaScheda())
            .map(g -> conScheda || !causaDellaScheda(g.causa(), tipoDi, idTutte) ? g : new Gruppo(senzaTesto(g.causa()), g.collegate())).toList();

        Set<UUID> ids = new HashSet<>();
        gruppi.forEach(g -> {
            aggiungiId(ids, g.causa());
            g.collegate().forEach(c -> aggiungiId(ids, c));
        });
        Map<UUID, String> nomi = ids.isEmpty() ? Map.of() : persone.nomiCompleti(ids);

        List<Operatore> operatori = gruppi.stream().map(g -> g.causa().daId()).filter(Objects::nonNull).distinct()
            .map(id -> new Operatore(id, nomi.getOrDefault(id, "?"))).sorted(Comparator.comparing(Operatore::nome, String.CASE_INSENSITIVE_ORDER)).toList();
        List<Riga> righe = gruppi.stream()
            .filter(g -> operatore == null || operatore.equals(g.causa().daId()))
            .filter(g -> tipo == null || tipo == g.causa().tipo())
            .map(g -> riga(g, nomi)).toList();
        return new Elenco(inizio, fine, righe, operatori);
    }

    // ── Composizione ────────────────────────────────────────────────────────

    /** Una riga con gli annulli a catena che ha causato. */
    private record Gruppo(RigaAnnullo causa, List<RigaAnnullo> collegate) {}

    /**
     * Gli annulli automatici vanno dentro la riga che li ha causati (la sua {@code id} è il loro {@code causaId}). Se la causa
     * non c'è tra le righe (recesso: chiude e non annulla; o annullata in un altro periodo) restano righe a sé.
     */
    private static List<Gruppo> raggruppa(List<RigaAnnullo> tutte) {
        Map<UUID, RigaAnnullo> perId = new HashMap<>();
        tutte.forEach(r -> perId.putIfAbsent(r.id(), r));
        Map<UUID, List<RigaAnnullo>> figli = new HashMap<>();
        List<RigaAnnullo> radici = new ArrayList<>();
        for (RigaAnnullo r : tutte) {
            RigaAnnullo causa = r.automatico() && r.causaId() != null && !r.causaId().equals(r.id()) ? perId.get(r.causaId()) : null;
            if (causa == null || causa.automatico() && causa.causaId() != null && perId.containsKey(causa.causaId())) {
                // niente causa tra le righe (o una causa che a sua volta è a catena: si resta righe a sé, senza nidi dentro nidi)
                radici.add(r);
            } else {
                figli.computeIfAbsent(causa.id(), k -> new ArrayList<>()).add(r);
            }
        }
        Comparator<RigaAnnullo> dalPiuRecente = Comparator.comparing(RigaAnnullo::quando).reversed().thenComparing(RigaAnnullo::id);
        return radici.stream().sorted(dalPiuRecente).map(r -> new Gruppo(r, figli.getOrDefault(r.id(), List.of()).stream()
            .sorted(Comparator.comparing(RigaAnnullo::quando).thenComparing(RigaAnnullo::descrizione)).toList())).toList();
    }

    /**
     * Una riga a catena rimasta a sé (la causa è di un altro periodo, o è un recesso) il cui motivo è copiato da una
     * registrazione della scheda. Se la causa è tra le righe se ne conosce il tipo; se no si deduce dalla riga: un addebito a
     * catena con causa nasce solo da un abbonamento o un tesseramento (le ricevute da un pagamento).
     */
    private static boolean causaDellaScheda(RigaAnnullo r, Map<UUID, TipoAnnullo> tipoDi, Set<UUID> presenti) {
        if (!r.automatico() || r.causaId() == null) return false;
        if (presenti.contains(r.causaId())) return tipoDi.get(r.causaId()).dellaScheda();
        return r.tipo() == TipoAnnullo.ADDEBITO;
    }

    /** Il testo libero della causa può essere di una registrazione che chi guarda non può vedere: resta la voce di sistema. */
    private static RigaAnnullo senzaTesto(RigaAnnullo r) {
        return new RigaAnnullo(r.id(), r.quando(), r.daId(), r.tipo(), r.descrizione(), r.importo(), r.personaId(), r.motivoVoce(), null,
            r.automatico(), r.causaId(), r.restituito());
    }

    private static void aggiungiId(Set<UUID> ids, RigaAnnullo r) {
        if (r.personaId() != null) ids.add(r.personaId());
        if (r.daId() != null) ids.add(r.daId());
    }

    private static Riga riga(Gruppo g, Map<UUID, String> nomi) {
        List<Riga> figli = g.collegate().stream().map(c -> semplice(c, nomi)).toList();
        RigaAnnullo r = g.causa();
        return new Riga(r.id(), r.quando(), r.tipo(), r.descrizione(), r.importo(), r.personaId(), nome(nomi, r.personaId()), r.daId(), nome(nomi, r.daId()),
            r.motivoVoce(), r.motivoTesto(), r.automatico(), r.restituito(), conCollegate(g.collegate()), figli);
    }

    private static Riga semplice(RigaAnnullo r, Map<UUID, String> nomi) {
        return new Riga(r.id(), r.quando(), r.tipo(), r.descrizione(), r.importo(), r.personaId(), nome(nomi, r.personaId()), r.daId(), nome(nomi, r.daId()),
            r.motivoVoce(), r.motivoTesto(), r.automatico(), r.restituito(), null, List.of());
    }

    private static String nome(Map<UUID, String> nomi, UUID id) {
        return id == null ? null : nomi.get(id);
    }

    /** «con 2 ricevute», «con 1 addebito e 2 ricevute»; vuoto senza annulli a catena. */
    static String conCollegate(List<RigaAnnullo> collegate) {
        if (collegate.isEmpty()) return null;
        Map<TipoAnnullo, Integer> conti = new EnumMap<>(TipoAnnullo.class);
        collegate.forEach(c -> conti.merge(c.tipo(), 1, Integer::sum));
        List<String> parti = conti.entrySet().stream().map(e -> e.getKey().conNumero(e.getValue())).toList();
        String testo = parti.size() == 1 ? parti.getFirst()
            : String.join(", ", parti.subList(0, parti.size() - 1)) + " e " + parti.getLast();
        return "con " + testo;
    }

    // ── CSV ─────────────────────────────────────────────────────────────────

    /** CSV per il foglio di calcolo (separatore «;», virgola decimale, BOM UTF-8): una riga per riga dell'elenco. */
    static String csv(Elenco e) {
        StringBuilder sb = new StringBuilder("\uFEFFQuando;Operatore;Cosa;Descrizione;Persona;Importo €;Motivo;Testo del motivo;A catena;Contanti restituiti €\r\n");
        for (Riga r : e.righe()) {
            sb.append(QUANDO.format(r.quando())).append(';')
                .append(cella(r.da())).append(';')
                .append(cella(r.tipo().singolare())).append(';')
                .append(cella(r.descrizione())).append(';')
                .append(cella(r.persona())).append(';')
                .append(importo(r.importo())).append(';')
                .append(cella(r.motivoVoce())).append(';')
                .append(cella(r.motivoTesto())).append(';')
                .append(cella(r.collegateTesto())).append(';')
                .append(importo(r.restituito())).append("\r\n");
        }
        return sb.toString();
    }

    /** Una cella tra virgolette se serve; chi inizia con = + - @ non diventa una formula nel foglio di calcolo. */
    private static String cella(String s) {
        if (s == null || s.isEmpty()) return "";
        String t = s.replace("\r\n", " ").replace('\n', ' ').replace('\r', ' ');
        t = t.stripLeading();
        if (t.isEmpty()) return "";
        char primo = t.charAt(0);
        if (primo == '=' || primo == '+' || primo == '-' || primo == '@' || primo == '\t') t = "'" + t;
        return t.contains(";") || t.contains("\"") ? "\"" + t.replace("\"", "\"\"") + "\"" : t;
    }

    private static String importo(BigDecimal n) {
        return n == null ? "" : n.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString().replace('.', ',');
    }

    /** Il nome del file: «leone-incassi-annullamenti-2026-11-01.csv» o con il periodo (ADR 0034). */
    static String nomeFile(String prefisso, Elenco e) {
        return NomeFile.di(prefisso, "incassi-annullamenti", NomeFile.periodo(e.dal(), e.al()), "csv");
    }
}
