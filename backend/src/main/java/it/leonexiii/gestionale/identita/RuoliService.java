package it.leonexiii.gestionale.identita;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.struttura.Impianti;
import java.text.Normalizer;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Ruoli, permessi e assegnazioni (pagina «Ruoli e permessi», permesso RUOLI). */
@Service
class RuoliService {

    record PermessoDto(String codice, String gruppo, String nome, String descrizione, boolean potere) {}

    record AssegnatoDto(UUID assegnazioneId, UUID accountId, UUID personaId, String nome, String cognome, String email, UUID impiantoId, LocalDate dal) {}

    /**
     * «eliminabile» è falso solo per i ruoli di sistema (e «motivoBlocco» dice perché, su due righe); «eliminazionePesante»:
     * il ruolo ha almeno una persona, quindi si elimina dalla finestra con le conseguenze e un ruolo al suo posto.
     */
    record RuoloDto(String codice, String nome, String descrizione, boolean diSistema, boolean modificabile, Set<Permesso> permessi, List<AssegnatoDto> persone,
                    boolean eliminabile, String motivoBlocco, boolean eliminazionePesante) {}

    /** Cosa succede eliminando un ruolo (con il ruolo che lo sostituisce, se si sceglie): numeri e frasi per la finestra di conferma. */
    record Eliminazione(String ruolo, boolean pesante, boolean bloccata, String motivoBlocco, long persone, long giaSostituto, long senzaRuoli,
                        long assegnazioniPassate, List<String> conseguenze) {}

    record AccountDto(UUID accountId, UUID personaId, String nome, String cognome, String email, boolean attivo) {}

    record Pagina(List<PermessoDto> permessi, List<RuoloDto> ruoli, List<AccountDto> account, List<Impianti.ImpiantoBreve> impianti) {}

    record NuovoRuolo(String nome, String descrizione, String copiaDa) {}

    record ModificaRuolo(String nome, String descrizione, Set<Permesso> permessi) {}

    record NuovaAssegnazione(UUID accountId, UUID impiantoId) {}

    private final RuoloDefinitoRepository ruoli;
    private final RuoloPermessoRepository permessi;
    private final AssegnazioneRuoloRepository assegnazioni;
    private final AccountRepository account;
    private final Autorizzazioni autorizzazioni;
    private final Impianti impianti;

    RuoliService(RuoloDefinitoRepository ruoli, RuoloPermessoRepository permessi, AssegnazioneRuoloRepository assegnazioni, AccountRepository account,
                 Autorizzazioni autorizzazioni, Impianti impianti) {
        this.ruoli = ruoli;
        this.permessi = permessi;
        this.assegnazioni = assegnazioni;
        this.account = account;
        this.autorizzazioni = autorizzazioni;
        this.impianti = impianti;
    }

    @Transactional(readOnly = true)
    Pagina pagina() {
        LocalDate oggi = LocalDate.now(UtenteService.FUSO);
        List<Account> tutti = account.tuttiConPersona();
        Map<UUID, Account> perId = tutti.stream().collect(Collectors.toMap(Account::getId, Function.identity()));
        Map<String, List<AssegnazioneRuolo>> perRuolo = assegnazioni.tuttiValidi(oggi).stream().collect(Collectors.groupingBy(AssegnazioneRuolo::getRuolo));
        List<RuoloDto> elenco = ruoli.findAll().stream()
            .sorted(Comparator.comparing((RuoloDefinito r) -> !r.isDiSistema()).thenComparing(r -> ordineSistema(r.getCodice())).thenComparing(RuoloDefinito::getNome))
            .map(r -> {
                List<AssegnatoDto> persone = perRuolo.getOrDefault(r.getCodice(), List.of()).stream().filter(a -> perId.containsKey(a.getAccountId())).map(a -> {
                    Account acc = perId.get(a.getAccountId());
                    return new AssegnatoDto(a.getId(), acc.getId(), acc.getPersona().getId(), acc.getPersona().getNome(), acc.getPersona().getCognome(),
                        acc.getEmail(), a.getImpiantoId(), a.getDal());
                }).sorted(Comparator.comparing(AssegnatoDto::cognome).thenComparing(AssegnatoDto::nome)).toList();
                return new RuoloDto(r.getCodice(), r.getNome(), r.getDescrizione(), r.isDiSistema(), !RuoloDefinito.ADMIN.equals(r.getCodice()),
                    autorizzazioni.permessiDelRuolo(r.getCodice()), persone, !r.isDiSistema(), r.isDiSistema() ? bloccoDiSistema(r) : null,
                    !persone.isEmpty());
            })
            .toList();
        return new Pagina(Arrays.stream(Permesso.values()).map(p -> new PermessoDto(p.name(), p.gruppo(), p.nome(), p.descrizione(), p.potere())).toList(),
            elenco,
            tutti.stream().map(a -> new AccountDto(a.getId(), a.getPersona().getId(), a.getPersona().getNome(), a.getPersona().getCognome(), a.getEmail(), a.isAttivo())).toList(),
            impianti.tutti());
    }

    private static int ordineSistema(String codice) {
        return switch (codice) {
            case "ADMIN" -> 0;
            case "COORDINATORE" -> 1;
            case "SEGRETERIA" -> 2;
            case "STAFF" -> 3;
            default -> 4;
        };
    }

    @Transactional
    String crea(NuovoRuolo in) {
        String base = codiceDa(in.nome());
        String codice = base;
        for (int i = 2; ruoli.existsById(codice); i++) codice = base + "_" + i;
        ruoli.saveAndFlush(new RuoloDefinito(codice, in.nome(), in.descrizione()));
        if (in.copiaDa() != null && !in.copiaDa().isBlank()) {
            for (Permesso p : autorizzazioni.permessiDelRuolo(in.copiaDa())) permessi.save(new RuoloPermesso(codice, p));
            permessi.flush();
        }
        autorizzazioni.invalida();
        return codice;
    }

    /** «Istruttore senior» → «ISTRUTTORE_SENIOR». */
    static String codiceDa(String nome) {
        String n = Normalizer.normalize(nome == null ? "" : nome, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
            .toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", "_").replaceAll("^_+|_+$", "");
        if (n.isEmpty() || !Character.isLetter(n.charAt(0))) n = "R_" + n;
        return n.length() > 34 ? n.substring(0, 34) : n;
    }

    @Transactional
    void modifica(Utente u, String codice, ModificaRuolo in) {
        RuoloDefinito r = ruoli.findById(codice).orElseThrow(() -> new NonTrovato("Ruolo non trovato."));
        r.modifica(in.nome(), in.descrizione());
        if (RuoloDefinito.ADMIN.equals(codice)) {
            if (in.permessi() != null && !in.permessi().equals(autorizzazioni.permessiDelRuolo(codice)))
                throw new IllegalArgumentException("ADMIN ha sempre tutti i permessi.");
        } else if (in.permessi() != null) {
            // chi non è admin non può darsi poteri che non ha
            if (!autorizzazioni.admin(u)) {
                Set<Permesso> suoi = autorizzazioni.permessi(u);
                Set<Permesso> nuovi = EnumSet.noneOf(Permesso.class);
                nuovi.addAll(in.permessi());
                nuovi.removeAll(autorizzazioni.permessiDelRuolo(codice));
                if (nuovi.stream().anyMatch(p -> p.potere() && !suoi.contains(p))) throw new AccessDeniedException("Non puoi dare permessi che non hai.");
            }
            permessi.eliminaDelRuolo(codice);
            permessi.flush();
            for (Permesso p : in.permessi()) permessi.save(new RuoloPermesso(codice, p));
            permessi.flush();
        }
        autorizzazioni.invalida();
    }

    // ── Eliminare un ruolo (ADR 0030) ───────────────────────────────────────

    /** Le assegnazioni del ruolo e cosa farne eliminandolo, con il sostituto se c'è. */
    private record Piano(List<AssegnazioneRuolo> tutte, List<AssegnazioneRuolo> valide, long persone, long passano, long giaSostituto, long senzaRuoli,
                         long passate, Set<String> giaHanno) {}

    private static String bloccoDiSistema(RuoloDefinito r) {
        return "Non si può eliminare: «" + r.getNome() + "» è un ruolo predefinito.\nPuoi cambiargli nome e permessi.";
    }

    private static final String BLOCCO_RUOLI = "Non si può eliminare così: è il ruolo che ti fa gestire i ruoli.\n"
        + "Scegli al suo posto un ruolo con «Ruoli e permessi», o fatti dare prima un altro ruolo.";

    private static String chiave(UUID accountId, UUID impiantoId) {
        return accountId + "/" + impiantoId;
    }

    private static String numero(long n) {
        return String.format(Locale.ITALIAN, "%,d", n);
    }

    private static String persone(long n) {
        return numero(n) + (n == 1 ? " persona" : " persone");
    }

    private Piano piano(RuoloDefinito r, RuoloDefinito sostituto, LocalDate oggi) {
        List<AssegnazioneRuolo> tutte = assegnazioni.findByRuolo(r.getCodice());
        List<AssegnazioneRuolo> valide = tutte.stream().filter(a -> a.validoIl(oggi)).toList();
        Set<UUID> account = valide.stream().map(AssegnazioneRuolo::getAccountId).collect(Collectors.toSet());
        long passate = tutte.stream().filter(a -> a.getAl() != null && a.getAl().isBefore(oggi)).count();
        List<AssegnazioneRuolo> validiOra = assegnazioni.tuttiValidi(oggi);
        Set<String> giaHanno = new java.util.HashSet<>();
        long passano = 0, senzaRuoli = 0;
        if (sostituto != null) {
            validiOra.stream().filter(a -> sostituto.getCodice().equals(a.getRuolo())).forEach(a -> giaHanno.add(chiave(a.getAccountId(), a.getImpiantoId())));
            Set<UUID> ricevono = valide.stream().filter(a -> !giaHanno.contains(chiave(a.getAccountId(), a.getImpiantoId())))
                .map(AssegnazioneRuolo::getAccountId).collect(Collectors.toSet());
            passano = ricevono.size();
        } else {
            Map<UUID, Boolean> soloQuesto = new java.util.HashMap<>();
            for (AssegnazioneRuolo a : validiOra) if (account.contains(a.getAccountId()))
                soloQuesto.merge(a.getAccountId(), r.getCodice().equals(a.getRuolo()), Boolean::logicalAnd);
            senzaRuoli = soloQuesto.values().stream().filter(x -> x).count();
        }
        return new Piano(tutte, valide, account.size(), passano, sostituto != null ? account.size() - passano : 0, senzaRuoli, passate, giaHanno);
    }

    /** Il ruolo scelto al posto di quello eliminato: nessuno se non si sceglie; non lo stesso; non ADMIN se non sei admin. */
    private RuoloDefinito sostituto(Utente u, String codice, String sostituto) {
        if (sostituto == null || sostituto.isBlank()) return null;
        if (sostituto.equals(codice)) throw new IllegalArgumentException("Il sostituto deve essere un altro ruolo.");
        RuoloDefinito s = ruoli.findById(sostituto).orElseThrow(() -> new NonTrovato("Il ruolo da dare al suo posto non esiste più: scegline un altro."));
        if (RuoloDefinito.ADMIN.equals(s.getCodice()) && !autorizzazioni.admin(u)) throw new AccessDeniedException("Solo un admin può nominare un admin.");
        return s;
    }

    /** Dopo l'eliminazione chi la fa avrebbe ancora «Ruoli e permessi»? Se no, il testo del blocco; se sì, null. */
    private String bloccoPerChiElimina(Utente u, String codice, RuoloDefinito sostituto) {
        Set<Permesso> dopo = EnumSet.noneOf(Permesso.class);
        boolean loHa = false;
        for (RuoloAssegnato ra : autorizzazioni.ruoli(u)) {
            if (codice.equals(ra.ruolo())) loHa = true;
            else dopo.addAll(autorizzazioni.permessiDelRuolo(ra.ruolo()));
        }
        if (loHa && sostituto != null) dopo.addAll(autorizzazioni.permessiDelRuolo(sostituto.getCodice()));
        return dopo.contains(Permesso.RUOLI) ? null : BLOCCO_RUOLI;
    }

    /** Le conseguenze dell'eliminazione, per la finestra di conferma (con il sostituto scelto, se c'è). */
    @Transactional(readOnly = true)
    Eliminazione eliminazione(Utente u, String codice, String codiceSostituto) {
        RuoloDefinito r = ruoli.findById(codice).orElseThrow(() -> new NonTrovato("Ruolo non trovato."));
        RuoloDefinito s = sostituto(u, codice, codiceSostituto);
        Piano p = piano(r, s, LocalDate.now(UtenteService.FUSO));
        List<String> frasi = new java.util.ArrayList<>();
        if (s != null) {
            if (p.passano() > 0) frasi.add(p.passano() == 1 ? "1 persona passa a «" + s.getNome() + "»" : numero(p.passano()) + " persone passano a «" + s.getNome() + "»");
            if (p.giaSostituto() > 0) frasi.add(p.giaSostituto() == 1 ? "1 persona ha già «" + s.getNome() + "»: tiene quello"
                : numero(p.giaSostituto()) + " persone hanno già «" + s.getNome() + "»: tengono quello");
        } else {
            if (p.persone() > 0) frasi.add(p.persone() == 1 ? "1 persona perde il ruolo «" + r.getNome() + "»" : numero(p.persone()) + " persone perdono il ruolo «" + r.getNome() + "»");
            if (p.senzaRuoli() > 0) frasi.add(p.senzaRuoli() == 1 ? "1 persona resta senza nessun ruolo: non vede più il gestionale"
                : numero(p.senzaRuoli()) + " persone restano senza nessun ruolo: non vedono più il gestionale");
        }
        if (p.passate() > 0) frasi.add(p.passate() == 1 ? "1 assegnazione passata resta nello storico con il nome «" + r.getNome() + "»"
            : numero(p.passate()) + " assegnazioni passate restano nello storico con il nome «" + r.getNome() + "»");
        String blocco = r.isDiSistema() ? bloccoDiSistema(r) : bloccoPerChiElimina(u, codice, s);
        return new Eliminazione(r.getNome(), p.persone() > 0, blocco != null, blocco, p.persone(), p.giaSostituto(), p.senzaRuoli(), p.passate(), frasi);
    }

    /**
     * Elimina un ruolo, anche se è stato assegnato: le assegnazioni passate tengono il nome (ADR 0030). Con persone serve
     * {@code pesante}: chi lo ha passa al sostituto (se c'è, e se non lo ha già nello stesso impianto) o resta senza, tutto
     * in una transazione. Si ferma per un ruolo di sistema e se chi elimina perderebbe «Ruoli e permessi».
     */
    @Transactional
    void elimina(Utente u, String codice, String codiceSostituto, boolean pesante) {
        RuoloDefinito r = ruoli.findById(codice).orElseThrow(() -> new NonTrovato("Ruolo non trovato."));
        if (r.isDiSistema()) throw new Conflitto(bloccoDiSistema(r));
        RuoloDefinito s = sostituto(u, codice, codiceSostituto);
        LocalDate oggi = LocalDate.now(UtenteService.FUSO);
        Piano p = piano(r, s, oggi);
        if (p.persone() > 0 && !pesante)
            throw new Conflitto("Non si può eliminare così: «" + r.getNome() + "» ha " + persone(p.persone()) + ".\nUsa di nuovo il cestino: si apre la finestra con le conseguenze.");
        String blocco = bloccoPerChiElimina(u, codice, s);
        if (blocco != null) throw new Conflitto(blocco);

        // 1. chi ha il ruolo oggi passa al sostituto (se non lo ha già lì) e perde il ruolo: da oggi non c'è più
        Set<String> giaHanno = new java.util.HashSet<>(p.giaHanno());
        java.util.List<AssegnazioneRuolo> daTenere = new java.util.ArrayList<>();
        for (AssegnazioneRuolo a : p.tutte()) {
            if (a.validoIl(oggi)) {
                if (s != null && giaHanno.add(chiave(a.getAccountId(), a.getImpiantoId())))
                    assegnazioni.save(new AssegnazioneRuolo(a.getAccountId(), s.getCodice(), a.getImpiantoId(), oggi));
                if (!a.getDal().isBefore(oggi)) assegnazioni.delete(a);
                else {
                    a.chiudi(oggi);
                    daTenere.add(a);
                }
            } else if (a.getDal().isAfter(oggi)) assegnazioni.delete(a); // non ancora cominciata (anche con una fine): non è storico
            else daTenere.add(a);
        }
        // 2. le assegnazioni che restano nello storico tengono il nome del ruolo
        daTenere.forEach(a -> a.ruoloEliminato(r.getNome()));
        assegnazioni.flush();
        // 3. il ruolo (i permessi vanno con la cascata)
        ruoli.delete(r);
        ruoli.flush();
        autorizzazioni.invalida();
        // 4. chi elimina non deve chiudersi fuori dalla gestione dei ruoli (letto dal vivo, non dalla cache)
        if (!autorizzazioni.puoDalVivo(u, Permesso.RUOLI)) throw new Conflitto(BLOCCO_RUOLI);
    }

    @Transactional
    UUID assegna(Utente u, String codice, NuovaAssegnazione in) {
        ruoli.findById(codice).orElseThrow(() -> new NonTrovato("Ruolo non trovato."));
        if (RuoloDefinito.ADMIN.equals(codice) && !autorizzazioni.admin(u)) throw new AccessDeniedException("Solo un admin può nominare un admin.");
        if (in.accountId() == null || !account.existsById(in.accountId())) throw new NonTrovato("Account non trovato.");
        if (in.impiantoId() != null && impianti.tutti().stream().noneMatch(i -> i.id().equals(in.impiantoId()))) throw new NonTrovato("Impianto non trovato.");
        LocalDate oggi = LocalDate.now(UtenteService.FUSO);
        boolean doppione = assegnazioni.validi(in.accountId(), oggi).stream()
            .anyMatch(a -> a.getRuolo().equals(codice) && java.util.Objects.equals(a.getImpiantoId(), in.impiantoId()));
        if (doppione) throw new Conflitto("Ha già questo ruolo.");
        UUID id = assegnazioni.saveAndFlush(new AssegnazioneRuolo(in.accountId(), codice, in.impiantoId(), oggi)).getId();
        autorizzazioni.invalida();
        return id;
    }

    /** Da oggi non ha più il ruolo (resta nello storico); se era stato dato oggi, si toglie e basta. */
    @Transactional
    void togli(Utente u, UUID assegnazioneId) {
        AssegnazioneRuolo a = assegnazioni.findById(assegnazioneId).orElseThrow(() -> new NonTrovato("Assegnazione non trovata."));
        if (RuoloDefinito.ADMIN.equals(a.getRuolo())) {
            if (!autorizzazioni.admin(u)) throw new AccessDeniedException("Solo un admin può togliere il ruolo di admin.");
            if (a.getAccountId().equals(u.accountId())) throw new Conflitto("Non si può rimuovere: è il tuo ruolo di admin.\nChiedi a un altro admin di togliertelo.");
        }
        LocalDate oggi = LocalDate.now(UtenteService.FUSO);
        if (!a.getDal().isBefore(oggi)) assegnazioni.delete(a);
        else a.chiudi(oggi);
        assegnazioni.flush();
        autorizzazioni.invalida();
    }

}
