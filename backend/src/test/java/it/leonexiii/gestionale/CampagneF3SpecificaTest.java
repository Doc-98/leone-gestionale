package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import it.leonexiii.gestionale.campagne.ScadenzeCampagne;
import java.net.http.HttpResponse;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Campagne di iscrizione, fase 3 (ADR 0026, sezioni 7a e 7b): griglia di assegnazione, bozze di proposta, posti della
 * campagna in un turno, avvisi (livello per eta e per esito, fratelli, turno pieno, turno non scelto, scavalcamento), invio
 * delle bozze, bozze nel piano vasca e permessi. Scritti dalla specifica (brief, contratto dell'API, ADR) e non
 * dall'implementazione.
 *
 * Isolamento (come in {@code CampagneF1SpecificaTest} e {@code CampagneF2SpecificaTest}): ogni test crea la sua stagione (da
 * 2100 in su, mai con un 1° settembre di mercoledi, nome entro 20 caratteri), i suoi corsi e i suoi turni (validi solo dentro
 * la loro stagione e sulla vasca piccola), le sue persone inventate e la sua campagna. I permessi si tolgono solo con l'API
 * dei ruoli e si rimettono in {@code finally}; i gruppi creati si eliminano; la campagna demo non si tocca; l'orologio torna
 * vero dopo ogni test. Niente casualita che faccia fallire a caso: l'ordine di arrivo e sempre esplicito.
 */
@SuppressWarnings("unchecked")
class CampagneF3SpecificaTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String VASCA_PICCOLA = "00000000-0000-0000-0000-0000000000c2";
    static final String SEDE = "00000000-0000-0000-0000-0000000000a1";
    static final String DISCIPLINA = "00000000-0000-0000-0000-0000000000d1";
    static final ZoneId ROMA = ZoneId.of("Europe/Rome");
    static final Random CASO = new Random();
    static final AtomicInteger ORARIO = new AtomicInteger(CASO.nextInt(64));
    static final Map<String, String> NOMI_CORSI = new java.util.concurrent.ConcurrentHashMap<>();
    static final ObjectMapper OM = new ObjectMapper();
    static final String[] GIORNI = {"", "lun", "mar", "mer", "gio", "ven", "sab", "dom"};

    @Autowired
    JdbcTemplate db;
    @Autowired
    AmbienteDiProva.CasellaFinta casella;
    @Autowired
    ScadenzeCampagne scadenze;

    ClientApi coord, segr, admin, staff;

    @BeforeEach
    void entro() throws Exception {
        coord = come("coordinatore@demo.leone");
        segr = come("segreteria@demo.leone");
        admin = come("admin@demo.leone");
        staff = come("staff@demo.leone");
    }

    // ── Aiuti generici ────────────────────────────────────────────────────────────────────────────────────────

    private interface Prova { void esegui() throws Exception; }

    private static String sfx() { return UUID.randomUUID().toString().substring(0, 6); }

    private static LocalDate oggi() { return LocalDate.now(ROMA); }

    private static String js(Object o) {
        try {
            return OM.writeValueAsString(o);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static Map<String, Object> m(Object... kv) {
        Map<String, Object> r = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) r.put((String) kv[i], kv[i + 1]);
        return r;
    }

    private static List<Map<String, Object>> mappe(HttpResponse<String> r) { return lista(r).stream().map(ProvaApi::mappa).toList(); }

    private static Map<String, Object> ok(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static Map<String, Object> creato(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return json(r);
    }

    /** Errore con il suo stato, il codice (se il contratto lo da) e il messaggio su due righe con l'attacco prima dei due punti. */
    private static void assertErrore(HttpResponse<String> r, int stato, String codice) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(stato);
        if (codice != null) assertThat(json(r)).as(r.body()).containsEntry("codice", codice);
        String[] righe = String.valueOf(json(r).get("detail")).split("\n");
        assertThat(righe).as(r.body()).hasSize(2);
        assertThat(righe[0].indexOf(':')).as("l'attacco non e vuoto: " + r.body()).isGreaterThan(0);
        assertThat(righe[1]).as(r.body()).isNotBlank();
    }

    private static void assert403(HttpResponse<?> r) {
        assertThat(r.statusCode()).as(String.valueOf(r.body())).isEqualTo(403);
    }

    private static void assertDate(Object valore, LocalDate atteso) {
        assertThat(String.valueOf(valore)).startsWith(atteso.toString());
    }

    private static int num(Object o) { return ((Number) o).intValue(); }

    private static String qd(LocalDate d, int ora, int minuti) {
        return ZonedDateTime.of(d, LocalTime.of(ora, minuti), ROMA).toInstant().toString();
    }

    private static String arr(int giorniFa, int ora) { return qd(oggi().minusDays(giorniFa), ora, 0); }

    /** Toglie un permesso a un ruolo (dall'API dei ruoli, mai con SQL), esegue, e alla fine lo rimette. */
    private void senzaPermesso(String ruolo, String permesso, Prova p) throws Exception {
        var r = elenco(json(admin.get("/api/ruoli")).get("ruoli")).stream().filter(x -> ruolo.equals(x.get("codice"))).findFirst().orElseThrow();
        List<String> prima = new ArrayList<>((List<String>) r.get("permessi"));
        assertThat(prima).as("«" + ruolo + "» deve avere «" + permesso + "» di partenza").contains(permesso);
        modificaPermessi(ruolo, r, prima.stream().filter(x -> !x.equals(permesso)).toList());
        try {
            p.esegui();
        } finally {
            modificaPermessi(ruolo, r, prima);
        }
    }

    private void modificaPermessi(String ruolo, Map<String, Object> r, List<String> permessi) throws Exception {
        var risposta = admin.put("/api/ruoli/" + ruolo, js(m("nome", r.get("nome"), "descrizione", r.get("descrizione"), "permessi", permessi)));
        assertThat(risposta.statusCode()).as(risposta.body()).isEqualTo(204);
    }

    // ── Stagioni, corsi, turni, persone, iscrizioni ───────────────────────────────────────────────────────────

    private record Stg(String id, LocalDate dal, LocalDate al) {}

    private Stg[] stagioni(int n) throws Exception { return stagioni(n, 5800); }

    /**
     * {@code n} stagioni consecutive (la prima e la corrente) in un anno tra 2100 e 2100+span: ciascuna dura 364 giorni; mai un
     * 1° settembre di mercoledi (le fasce della demo hanno quel giorno a 5 corsie). Il nome sta entro i 20 caratteri.
     */
    private Stg[] stagioni(int n, int span) throws Exception {
        for (int tentativo = 0; tentativo < 120; tentativo++) {
            int anno = 2100 + CASO.nextInt(span);
            boolean mercoledi = false;
            for (int k = 0; k < n; k++) if (LocalDate.of(anno - k, 9, 1).getDayOfWeek() == DayOfWeek.WEDNESDAY) mercoledi = true;
            if (mercoledi || anno - n + 1 < 2100) continue;
            Stg[] r = new Stg[n];
            boolean fatte = true;
            for (int k = n - 1; k >= 0 && fatte; k--) {
                LocalDate dal = LocalDate.of(anno - k, 9, 1), al = dal.plusDays(363);
                var x = admin.post("/api/stagioni", js(m("nome", "P" + (anno - k) + "-" + sfx(), "dal", dal.toString(), "al", al.toString(), "quota", 35)));
                if (x.statusCode() == 201) r[k] = new Stg((String) json(x).get("id"), dal, al);
                else {
                    assertThat(x.statusCode()).as(x.body()).isEqualTo(409);
                    fatte = false;
                }
            }
            if (fatte) return r;
        }
        throw new AssertionError("Nessun anno libero per le stagioni di prova");
    }

    private String corso(String nome) throws Exception {
        String n = nome + " " + sfx();
        String id = creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", n, "tipo", "SCUOLA_NUOTO")));
        NOMI_CORSI.put(id, n);
        return id;
    }

    private String corsoCon(String nome, String successivo) throws Exception {
        String n = nome + " " + sfx();
        String id = creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", n, "tipo", "SCUOLA_NUOTO", "livelloSuccessivoId", successivo)));
        NOMI_CORSI.put(id, n);
        return id;
    }

    private String corsoEta(String nome, Integer da, Integer a) throws Exception {
        String n = nome + " " + sfx();
        String id = creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", n, "tipo", "SCUOLA_NUOTO", "etaDa", da, "etaA", a)));
        NOMI_CORSI.put(id, n);
        return id;
    }

    private void esito(String turno, String persona, String esito) throws Exception {
        ok(coord.put("/api/livelli/turni/" + turno + "/esiti", js(m("esiti", List.of(m("personaId", persona, "esito", esito))))));
    }

    /** Un turno valido solo dentro la stagione, sulla vasca piccola, nel giorno della settimana in cui comincia la stagione, in un orario sempre diverso. */
    private String turno(String corso, Stg st, Integer posti) throws Exception {
        int n = ORARIO.getAndIncrement();
        String ora = String.format("%02d:%02d", 6 + (n / 4) % 16, (n % 4) * 15);
        return turnoAlle(corso, st.dal(), st.al(), ora, 10, posti);
    }

    /** Un turno nel giorno della settimana di inizio stagione, a un orario preciso (HH:MM) e con la durata in minuti. */
    private String turnoAlle(String corso, Stg st, String inizio, int minuti, Integer posti) throws Exception {
        return turnoAlle(corso, st.dal(), st.al(), inizio, minuti, posti);
    }

    private String turnoAlle(String corso, LocalDate dal, LocalDate al, String inizio, int minuti, Integer posti) throws Exception {
        Map<String, Object> corpo = m("giornoSettimana", dal.getDayOfWeek().getValue(), "inizio", inizio, "fine", LocalTime.parse(inizio).plusMinutes(minuti).toString(),
            "validaDal", dal.toString(), "validaAl", al.toString(), "spazi", List.of(VASCA_PICCOLA));
        if (posti != null) corpo.put("posti", posti);
        return (String) mappa(crea(coord, "/api/corsi/" + corso + "/lezioni", js(corpo)).get("valore")).get("id");
    }

    private static String giorno(Stg st) { return GIORNI[st.dal().getDayOfWeek().getValue()]; }

    private String persona(String nome) throws Exception { return persona(nome, "Provagradua"); }

    private String persona(String nome, String cognome) throws Exception { return personaNata(nome, cognome, "2016-05-01"); }

    private String personaNata(String nome, String cognome, String dataNascita) throws Exception {
        Map<String, Object> c = m("nome", nome, "cognome", cognome);
        if (dataNascita != null) c.put("dataNascita", dataNascita);
        return creaId(segr, "/api/clienti", js(c));
    }

    private String iscrivi(String turno, String persona, LocalDate dal) throws Exception {
        return (String) crea(segr, "/api/lezioni/" + turno + "/iscritti", js(m("personaId", persona, "dal", dal.toString()))).get("iscrizioneId");
    }

    private String iscriviOggiMenoTrenta(String turno, String persona) throws Exception { return iscrivi(turno, persona, oggi().minusDays(30)); }

    private String tutoreDi(String figlio, String email) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", js(m("nome", "Tutrice", "cognome", "Provatutore", "email", email, "relazione", "MADRE", "comunicazioni", true)));
        var scheda = ok(segr.get("/api/clienti/" + figlio));
        return (String) elenco(mappa(scheda.get("famiglia")).get("tutori")).getFirst().get("personaId");
    }

    private String tutoreDi(String figlio) throws Exception { return tutoreDi(figlio, "t" + sfx() + "@example.org"); }

    private void legaTutore(String tutore, String figlio) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", js(m("tutoreId", tutore, "relazione", "MADRE")));
    }

    private record Grp(String id, String nome) {}

    private Grp gruppo(int giorniPerRispondere) throws Exception {
        String nome = "Gruppo prova " + sfx();
        return new Grp(creaId(admin, "/api/gruppi", js(m("nome", nome, "giorniPerRispondere", giorniPerRispondere, "dichiarabile", false))), nome);
    }

    private void eliminaGruppi(Grp... gruppi) {
        for (Grp g : gruppi) {
            try {
                admin.delete("/api/gruppi/" + g.id() + "?pesante=true");
            } catch (Exception ignorata) {
                // pulizia al meglio
            }
        }
    }

    // ── Campagne ──────────────────────────────────────────────────────────────────────────────────────────────

    private static String prefisso() { return "T" + sfx().substring(0, 5).toUpperCase(); }

    private Map<String, Object> campagna(Stg st, Map<String, Object> extra, String... corsi) throws Exception {
        Map<String, Object> c = m("nome", "Campagna " + sfx(), "impiantoId", IMPIANTO, "stagioneId", st.id(), "periodoId", null, "corsi", List.of(corsi),
            "durataRiconferma", 7, "durataNuova", 3, "scadenzaAutomatica", true, "rifiutoTurno", "RESTA", "fratelliStessoTurno", true, "prefisso", prefisso());
        if (extra != null) c.putAll(extra);
        return creato(coord.post("/api/campagne", js(c)));
    }

    private Map<String, Object> campagnaGet(String id) throws Exception { return ok(coord.get("/api/campagne/" + id)); }

    private Map<String, Object> apri(String id) throws Exception { return ok(coord.post("/api/campagne/" + id + "/apri", "{}")); }

    private Map<String, Object> rigaCorso(String camp, String corso) throws Exception {
        return elenco(campagnaGet(camp).get("corsi")).stream().filter(c -> corso.equals(c.get("corsoId"))).findFirst().orElseThrow();
    }

    private void criteri(String camp) throws Exception {
        var r = coord.put("/api/campagne/" + camp + "/criteri", js(List.of(m("tipo", "FREQUENTAVA", "gruppoId", null))));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    /** Una scena: stagione, un corso con i suoi turni (uno per ogni valore di {@code posti}, null = senza limite), campagna aperta. */
    private final class Sc {
        Stg st;
        String corso, camp;
        final List<String> t = new ArrayList<>();
    }

    private Sc scena(Map<String, Object> extra, Integer... posti) throws Exception {
        Sc s = new Sc();
        s.st = stagioni(1)[0];
        s.corso = corso("Corso prova");
        for (Integer p : posti) s.t.add(turno(s.corso, s.st, p));
        s.camp = (String) campagna(s.st, extra, s.corso).get("id");
        criteri(s.camp);
        apri(s.camp);
        return s;
    }

    // ── Richieste ─────────────────────────────────────────────────────────────────────────────────────────────

    private record Rq(String id, String persona) {}

    private List<Map<String, Object>> righe(String camp) throws Exception { return mappe(coord.get("/api/campagne/" + camp + "/richieste")); }

    private Map<String, Object> rich(String id) throws Exception { return ok(coord.get("/api/campagne/richieste/" + id)); }

    private String stato(String id) throws Exception { return (String) rich(id).get("stato"); }

    private List<Map<String, Object>> storico(String id) throws Exception { return elenco(rich(id).get("storico")); }

    private Map<String, Object> ultimoEvento(String id) throws Exception { return storico(id).getFirst(); }

    private Map<String, Object> nuovaIn(String persona, String corso) {
        return m("persona", m("personaId", persona), "richiedenteId", null, "corsoId", corso, "volte", 1, "preferenze", List.of(), "qualsiasiTurno", true,
            "stessoTurnoDi", null, "gruppi", List.of(), "canale", "SPORTELLO", "arrivataIl", null, "nota", null, "confermaPeggiorano", null);
    }

    private Map<String, Object> regIn(String camp, Map<String, Object> in, String arrivataIl) throws Exception {
        in.put("arrivataIl", arrivataIl);
        in.put("nota", "Email letta il giorno dopo");
        return creato(segr.post("/api/campagne/" + camp + "/richieste", js(in)));
    }

    /** Una nuova richiesta (qualsiasi turno, una volta) arrivata alla k-esima ora fissa: k piu piccolo = arrivata prima. */
    private Rq nuova(Sc s, String nome, int k) throws Exception {
        return nuovaPer(s, persona(nome), k);
    }

    private Rq nuovaPer(Sc s, String persona, int k) throws Exception {
        return new Rq((String) regIn(s.camp, nuovaIn(persona, s.corso), arr(30 - k, 9)).get("id"), persona);
    }

    /** Una nuova con le sue preferenze (lezioneId in ordine), senza «qualsiasi turno». */
    private Rq nuovaPref(Sc s, String nome, int k, int volte, String... preferenze) throws Exception {
        String p = persona(nome);
        var in = nuovaIn(p, s.corso);
        in.put("volte", volte);
        in.put("qualsiasiTurno", false);
        in.put("preferenze", List.of(preferenze));
        return new Rq((String) regIn(s.camp, in, arr(30 - k, 9)).get("id"), p);
    }

    private static String voce(String iscrizione, String corso) { return js(m("iscrizioneId", iscrizione, "corsoId", corso)); }

    private Map<String, Object> prepara(String camp, String... voci) throws Exception {
        return ok(coord.post("/api/campagne/" + camp + "/riconferme", "{\"voci\":[" + String.join(",", voci) + "]}"));
    }

    private String ridDi(String camp, String persona) throws Exception {
        return (String) righe(camp).stream().filter(r -> persona.equals(r.get("personaId"))).findFirst().orElseThrow().get("id");
    }

    /** Una riconferma DA_PROPORRE per una persona iscritta oggi-30 al turno indicato; la sua bozza ha lo stesso turno. */
    private Rq riconferma(Sc s, String turnoProvenienza, String nome, String cognome) throws Exception {
        String p = persona(nome, cognome);
        String isc = iscriviOggiMenoTrenta(turnoProvenienza, p);
        assertThat(prepara(s.camp, voce(isc, s.corso))).containsEntry("preparate", 1);
        return new Rq(ridDi(s.camp, p), p);
    }

    private HttpResponse<String> invioR(ClientApi c, String camp, String scadeIl, String modo, Map<String, Object> extra, String... richieste) throws Exception {
        Map<String, Object> corpo = m("richieste", List.of(richieste), "scadeIl", scadeIl, "modo", modo, "oggetto", null, "testo", null, "canale", "A_VOCE".equals(modo) ? "TELEFONO" : null, "giorno", null);
        if (extra != null) corpo.putAll(extra);
        return c.post("/api/campagne/" + camp + "/proposte/invio", js(corpo));
    }

    private Map<String, Object> aVoce(String camp, String... richieste) throws Exception { return ok(invioR(segr, camp, null, "A_VOCE", null, richieste)); }

    private HttpResponse<String> proponiR(ClientApi c, String id, List<String> turni, String scadeIl, Map<String, Object> extra) throws Exception {
        Map<String, Object> corpo = m("turni", turni, "scadeIl", scadeIl, "modo", "A_VOCE", "canale", "TELEFONO");
        if (extra != null) corpo.putAll(extra);
        return c.post("/api/campagne/richieste/" + id + "/proposta", js(corpo));
    }

    private Map<String, Object> proponiAVoce(String id, String scadeIl, String... turni) throws Exception { return ok(proponiR(segr, id, List.of(turni), scadeIl, null)); }

    private HttpResponse<String> risposta(ClientApi c, String id, String esito, Map<String, Object> extra) throws Exception {
        Map<String, Object> corpo = m("esito", esito, "canale", "SPORTELLO", "giorno", null, "nota", null);
        if (extra != null) corpo.putAll(extra);
        return c.post("/api/campagne/richieste/" + id + "/risposta", js(corpo));
    }

    private Map<String, Object> conferma(String id) throws Exception { return ok(risposta(segr, id, "CONFERMA", null)); }

    private Map<String, Object> rinuncia(String id) throws Exception { return ok(risposta(segr, id, "RINUNCIA", null)); }

    private HttpResponse<String> annullaR(String id) throws Exception { return segr.post("/api/campagne/richieste/" + id + "/annulla", js(m("motivo", "Registrata per errore"))); }

    private static String corpoIscrivi(boolean soprannumero, String... turni) {
        return js(m("turni", List.of(turni), "soprannumero", soprannumero, "abbonamento", null));
    }

    private Map<String, Object> grad(String camp, String corso) throws Exception { return ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + corso)); }

    // ── La griglia ────────────────────────────────────────────────────────────────────────────────────────────

    private Map<String, Object> ass(ClientApi c, String camp, String corso) throws Exception { return ok(c.get("/api/campagne/" + camp + "/assegnazione?corso=" + corso)); }

    private Map<String, Object> ass(Sc s) throws Exception { return ass(segr, s.camp, s.corso); }

    private static Map<String, Object> trn(Map<String, Object> a, String lezione) {
        return elenco(a.get("turni")).stream().filter(t -> lezione.equals(t.get("lezioneId"))).findFirst().orElseThrow(() -> new AssertionError("turno assente dalla griglia: " + lezione));
    }

    private static Map<String, Object> riga(Map<String, Object> a, String persona) {
        return elenco(a.get("richieste")).stream().filter(r -> persona.equals(r.get("personaId"))).findFirst().orElseThrow(() -> new AssertionError("persona assente dalla griglia: " + persona));
    }

    private static boolean haRiga(Map<String, Object> a, String persona) {
        return elenco(a.get("richieste")).stream().anyMatch(r -> persona.equals(r.get("personaId")));
    }

    private static List<String> turniProposta(Map<String, Object> riga) {
        return ((List<Object>) mappa(riga.get("proposta")).get("turni")).stream().map(String::valueOf).toList();
    }

    private static List<Map<String, Object>> avvisi(Map<String, Object> riga) {
        assertThat(riga.get("avvisi")).as("avvisi presenti").isNotNull();
        return elenco(riga.get("avvisi"));
    }

    private static List<Map<String, Object>> perTurno(Map<String, Object> riga, String lezione) {
        assertThat(riga.get("avvisiPerTurno")).as("avvisiPerTurno presente per una riga assegnabile").isNotNull();
        var l = mappa(riga.get("avvisiPerTurno")).get(lezione);
        assertThat(l).as("la riga ha una voce (anche vuota) per ogni turno non ancora suo: " + lezione).isNotNull();
        return elenco(l);
    }

    private static List<Map<String, Object>> conTipo(List<Map<String, Object>> avvisi, String tipo) {
        return avvisi.stream().filter(a -> tipo.equals(a.get("tipo"))).toList();
    }

    private static String testi(List<Map<String, Object>> avvisi) {
        return avvisi.stream().map(a -> String.valueOf(a.get("testo"))).collect(Collectors.joining(" | "));
    }

    // ── Bozze ─────────────────────────────────────────────────────────────────────────────────────────────────

    private HttpResponse<String> bozzaR(ClientApi c, String id, Boolean soprannumero, String... turni) throws Exception {
        return c.put("/api/campagne/richieste/" + id + "/bozza", js(m("turni", List.of(turni), "soprannumero", soprannumero)));
    }

    private Map<String, Object> bozza(String id, String... turni) throws Exception { return ok(bozzaR(segr, id, null, turni)); }

    private Map<String, Object> bozzaSopra(String id, String... turni) throws Exception { return ok(bozzaR(segr, id, true, turni)); }

    private HttpResponse<String> togliBozzaR(ClientApi c, String id) throws Exception { return c.delete("/api/campagne/richieste/" + id + "/bozza"); }

    private Map<String, Object> togliBozza(String id) throws Exception { return ok(togliBozzaR(segr, id)); }

    private HttpResponse<String> postiR(ClientApi c, String camp, String turno, Integer posti, Boolean confermaOltre) throws Exception {
        return c.put("/api/campagne/" + camp + "/turni/" + turno + "/posti", js(m("posti", posti, "confermaOltre", confermaOltre)));
    }

    private Map<String, Object> posti(String camp, String turno, Integer posti) throws Exception { return ok(postiR(coord, camp, turno, posti, null)); }

    /** Una riconferma accettata senza turno: bozza senza turni, inviata a voce, confermata (senza iscrivere). */
    private Rq riconfermaAccettataSenzaTurno(Sc s, String turnoProvenienza, String nome, String cognome) throws Exception {
        Rq r = riconferma(s, turnoProvenienza, nome, cognome);
        togliBozza(r.id());
        aVoce(s.camp, r.id());
        assertThat(conferma(r.id())).containsEntry("stato", "ACCETTATA");
        return r;
    }

    private Map<String, Object> elencoIscritti(String turno, LocalDate data) throws Exception { return ok(segr.get("/api/lezioni/" + turno + "/iscritti?data=" + data)); }

    private Map<String, Object> iscrittoIl(String turno, String persona, LocalDate data) throws Exception {
        return elenco(elencoIscritti(turno, data).get("iscritti")).stream().filter(i -> persona.equals(i.get("personaId"))).findFirst().orElse(null);
    }

    private int postiTenutiNelPiano(String turno, LocalDate giorno) throws Exception {
        var piano = ok(segr.get("/api/piano?da=" + giorno + "&a=" + giorno));
        var occ = elenco(piano.get("occorrenze")).stream().filter(o -> turno.equals(o.get("lezioneId")) && giorno.toString().equals(String.valueOf(o.get("data")))).findFirst();
        assertThat(occ).as("il turno si tiene il " + giorno).isPresent();
        return num(occ.get().get("postiTenuti"));
    }

    private int postiTenuti(String turno, LocalDate giorno) throws Exception { return num(elencoIscritti(turno, giorno).get("postiTenuti")); }

    // ═══ Griglia ════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void laGrigliaContaOgniOccupanteUnaVoltaPerTurnoConContinuanoProposteEBozze() throws Exception {
        var s = scena(null, 6, 5);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        String c1 = persona("Continuauno"), c2 = persona("Continuadue");
        iscrivi(t1, c1, s.st.dal());
        iscrivi(t1, c2, s.st.dal());
        Rq rr = riconferma(s, t1, "Riconfermata", "Provagradua");
        Rq rr2 = riconferma(s, t2, "Dabozza", "Beta");
        // dopo la preparazione la riconferma ha la bozza sul suo turno ed e ancora iscritta: si conta una volta (nella bozza)
        var prima = ass(s);
        assertThat(trn(prima, t1)).containsEntry("continuano", 2).containsEntry("bozze", 1).containsEntry("proposte", 0).containsEntry("occupati", 3).containsEntry("liberi", 3);
        assertThat(trn(prima, t2)).containsEntry("continuano", 0).containsEntry("bozze", 1).containsEntry("occupati", 1).containsEntry("liberi", 4);
        aVoce(s.camp, rr.id());
        Rq np = nuova(s, "Nuovaproposta", 1);
        proponiAVoce(np.id(), null, t1);
        Rq nb = nuova(s, "Nuovabozza", 2);
        bozza(nb.id(), t1);
        var a = ass(s);
        var x1 = trn(a, t1);
        assertThat(x1).containsEntry("postiTurno", 6).containsEntry("postiCampagna", 6).containsEntry("tenuti", 0).containsEntry("postiCambiati", false)
            .containsEntry("continuano", 2).containsEntry("proposte", 2).containsEntry("bozze", 1).containsEntry("occupati", 5).containsEntry("liberi", 1);
        assertThat(num(x1.get("continuano")) + num(x1.get("proposte")) + num(x1.get("bozze"))).isEqualTo(num(x1.get("occupati")));
        // gli occupanti sono solo chi ha una proposta della campagna: gli iscritti che continuano sono solo contati
        var occupanti = elenco(x1.get("occupanti"));
        assertThat(occupanti).extracting(o -> o.get("personaId")).containsExactlyInAnyOrder(rr.persona(), np.persona(), nb.persona());
        assertThat(occupanti).extracting(o -> o.get("personaId")).doesNotContain(c1, c2);
        var perPersona = occupanti.stream().collect(Collectors.toMap(o -> (String) o.get("personaId"), o -> o));
        assertThat(perPersona.get(rr.persona())).containsEntry("statoProposta", "APERTA").containsEntry("tipo", "RICONFERMA").containsEntry("richiestaId", rr.id());
        assertThat(perPersona.get(rr.persona()).get("posizione")).as("le riconferme non hanno posizione").isNull();
        assertThat(perPersona.get(np.persona())).containsEntry("statoProposta", "APERTA").containsEntry("tipo", "NUOVA");
        assertThat(perPersona.get(np.persona()).get("posizione")).isNotNull();
        assertThat(perPersona.get(nb.persona())).containsEntry("statoProposta", "BOZZA").containsEntry("tipo", "NUOVA");
        assertThat(trn(a, t2)).containsEntry("bozze", 1).containsEntry("occupati", 1).containsEntry("liberi", 4);
        assertThat(elenco(trn(a, t2).get("occupanti"))).extracting(o -> o.get("personaId")).containsExactly(rr2.persona());
        // contesto della griglia
        assertThat(a).containsEntry("campagnaId", s.camp).containsEntry("corsoId", s.corso).containsEntry("statoCampagna", "APERTA")
            .containsEntry("modificabile", true).containsEntry("postiModificabili", true).containsEntry("fratelliStessoTurno", true);
        assertThat(a.get("corso")).isEqualTo(NOMI_CORSI.get(s.corso));
    }

    @Test
    void leSezioniRiconfermeEGraduatoriaHannoLeStessePosizioniDellaGraduatoriaEEscludonoRinunciateEAnnullate() throws Exception {
        var s = scena(null, 6, 5);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq ra = riconfermaAccettataSenzaTurno(s, t2, "Accettatasenza", "Alfa");
        Rq rd = riconferma(s, t2, "Daproporre", "Beta");
        Rq np = nuova(s, "Inproposta", 1);
        Rq nb = nuova(s, "Conbozza", 2);
        Rq nx = nuova(s, "Senzabozza", 3);
        Rq nr = nuova(s, "Rinunciata", 4);
        Rq nn = nuova(s, "Annullata", 5);
        proponiAVoce(np.id(), null, t1);
        bozza(nb.id(), t1);
        rinuncia(nr.id());
        assertThat(annullaR(nn.id()).statusCode()).isEqualTo(200);
        var a = ass(s);
        var righe = elenco(a.get("richieste"));
        assertThat(righe).extracting(r -> r.get("personaId")).doesNotContain(nr.persona(), nn.persona());
        // prima le riconferme (cognome e nome), poi la graduatoria per posizione
        var sezioni = righe.stream().map(r -> (String) r.get("sezione")).toList();
        int primaGraduatoria = sezioni.indexOf("GRADUATORIA");
        assertThat(primaGraduatoria).isGreaterThan(0);
        assertThat(sezioni.subList(0, primaGraduatoria)).containsOnly("RICONFERME");
        assertThat(sezioni.subList(primaGraduatoria, sezioni.size())).containsOnly("GRADUATORIA");
        var riconferme = righe.subList(0, primaGraduatoria);
        assertThat(riconferme).extracting(r -> r.get("personaId")).containsExactly(ra.persona(), rd.persona());
        assertThat(riga(a, ra.persona())).containsEntry("tipo", "RICONFERMA").containsEntry("stato", "ACCETTATA").containsEntry("daIscrivere", true).containsEntry("assegnabile", false);
        assertThat(riga(a, rd.persona())).containsEntry("tipo", "RICONFERMA").containsEntry("stato", "DA_PROPORRE").containsEntry("assegnabile", true).containsEntry("daIscrivere", false);
        assertThat(riga(a, rd.persona()).get("posizione")).isNull();
        // la graduatoria: stesse posizioni e stessa categoria di GET /graduatoria
        var g = grad(s.camp, s.corso);
        var righeG = elenco(g.get("righe"));
        var graduatoria = righe.subList(primaGraduatoria, righe.size());
        assertThat(graduatoria).extracting(r -> r.get("personaId")).containsExactly(np.persona(), nb.persona(), nx.persona());
        assertThat(graduatoria).extracting(r -> r.get("personaId")).containsExactlyElementsOf(righeG.stream().map(r -> r.get("personaId")).toList());
        for (var rg : righeG) {
            var rigaGriglia = riga(a, (String) rg.get("personaId"));
            assertThat(rigaGriglia.get("posizione")).as("posizione di " + rg.get("personaId")).isEqualTo(rg.get("posizione"));
            assertThat(rigaGriglia.get("codice")).isEqualTo(rg.get("codice"));
            assertThat(rigaGriglia.get("stato")).isEqualTo(rg.get("stato"));
            assertThat(mappa(rigaGriglia.get("categoria")).get("tipo")).isEqualTo(mappa(rg.get("categoria")).get("tipo"));
        }
        assertThat(riga(a, np.persona())).containsEntry("stato", "PROPOSTA").containsEntry("assegnabile", false);
        assertThat(mappa(riga(a, np.persona()).get("proposta"))).containsEntry("stato", "APERTA");
        var rb = riga(a, nb.persona());
        assertThat(rb).containsEntry("stato", "IN_GRADUATORIA").containsEntry("assegnabile", true).containsEntry("bozzaCompleta", true).containsEntry("sezione", "GRADUATORIA");
        assertThat(mappa(rb.get("proposta"))).containsEntry("stato", "BOZZA");
        assertThat(turniProposta(rb)).containsExactly(t1);
        assertThat(rb.get("posizione")).isNotNull();
        assertThat(rb.get("codice")).isNotNull();
        assertThat(riga(a, nx.persona()).get("proposta")).as("senza bozza nessuna proposta").isNull();
        assertThat(riga(a, nx.persona())).containsEntry("bozzaCompleta", false);
        assertThat(rb.get("volte")).isEqualTo(1);
    }

    @Test
    void ilRiepilogoSommaLiberiTurniBozzeDaInviareESenzaPosto() throws Exception {
        var s = scena(null, 3, 1);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        iscrivi(t1, persona("Continua"), s.st.dal());
        Rq n1 = nuova(s, "Completa", 1);
        Rq n2 = nuovaPref(s, "Incompleta", 2, 2, t1, t2);
        Rq n3 = nuova(s, "Senzauno", 3);
        Rq n4 = nuova(s, "Senzadue", 4);
        bozza(n1.id(), t2);
        var dopoN2 = bozza(n2.id(), t1);
        assertThat(riga(dopoN2, n2.persona())).containsEntry("bozzaCompleta", false);
        var a = ass(s);
        assertThat(trn(a, t1)).containsEntry("occupati", 2).containsEntry("liberi", 1);
        assertThat(trn(a, t2)).containsEntry("occupati", 1).containsEntry("liberi", 0);
        var r = mappa(a.get("riepilogo"));
        assertThat(r).containsEntry("liberi", 1).containsEntry("turniConPosto", 1).containsEntry("turni", 2)
            .containsEntry("bozze", 2).containsEntry("daInviare", 1).containsEntry("senzaPosto", 2);
        assertThat(riga(a, n3.persona()).get("proposta")).isNull();
        assertThat(riga(a, n4.persona()).get("proposta")).isNull();
    }

    @Test
    void unTurnoSenzaLimiteHaLiberiNulliIlRiepilogoNonSommaETurniSonoInOrdineDiOra() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso senza limite");
        String tTardi = turnoAlle(corso, st, "17:00", 30, 4);
        String tPresto = turnoAlle(corso, st, "16:00", 30, null);
        String camp = (String) campagna(st, null, corso).get("id");
        criteri(camp);
        apri(camp);
        var a = ass(segr, camp, corso);
        assertThat(elenco(a.get("turni"))).extracting(t -> t.get("lezioneId")).as("in ordine di giorno e ora").containsExactly(tPresto, tTardi);
        assertThat(elenco(a.get("turni"))).extracting(t -> t.get("inizio")).containsExactly("16:00", "17:00");
        var libero = trn(a, tPresto);
        assertThat(libero.get("postiTurno")).isNull();
        assertThat(libero.get("postiCampagna")).isNull();
        assertThat(libero.get("liberi")).isNull();
        assertThat(libero).containsEntry("tenuti", 0).containsEntry("postiCambiati", false);
        assertThat(mappa(a.get("riepilogo")).get("liberi")).as("un turno senza limite: nessuna somma").isNull();
        assertThat(mappa(a.get("riepilogo"))).containsEntry("turni", 2);
        assertThat(trn(a, tTardi)).containsEntry("liberi", 4);
    }

    @Test
    void laGrigliaVuoleUnCorsoDellaCampagna() throws Exception {
        var s = scena(null, 2);
        String fuori = corso("Corso fuori campagna");
        assertErrore(segr.get("/api/campagne/" + s.camp + "/assegnazione"), 400, null);
        assertErrore(segr.get("/api/campagne/" + s.camp + "/assegnazione?corso=" + fuori), 400, null);
        assertThat(segr.get("/api/campagne/" + s.camp + "/assegnazione?corso=" + s.corso).statusCode()).isEqualTo(200);
    }

    @Test
    void inCampagnaInBozzaLaGrigliaSiLeggeMaNonSiModifica() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso in bozza");
        String t = turno(corso, st, 3);
        String camp = (String) campagna(st, null, corso).get("id");
        var a = ass(segr, camp, corso);
        assertThat(a).containsEntry("statoCampagna", "BOZZA").containsEntry("modificabile", false).containsEntry("postiModificabili", true);
        assertThat(trn(a, t)).containsEntry("liberi", 3);
        assertThat(campagnaGet(camp).get("azioni")).isNotNull();
        assertThat(mappa(campagnaGet(camp).get("azioni"))).containsEntry("assegna", false);
        apri(camp);
        assertThat(mappa(campagnaGet(camp).get("azioni"))).containsEntry("assegna", true);
    }

    // ═══ Bozze ══════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void laBozzaSuUnaNuovaLasciaLaRichiestaInGraduatoriaSenzaEventiNeEmailNeScadenza() throws Exception {
        var s = scena(null, 3, 3);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq n = nuova(s, "Conbozza", 1);
        Rq altra = nuova(s, "Conproposta", 2);
        String mail = "t" + sfx() + "@example.org";
        tutoreDi(n.persona(), mail);
        int eventiPrima = storico(n.id()).size();
        int emailPrima = casella.arrivate.size();
        var a = bozza(n.id(), t1);
        var r = riga(a, n.persona());
        assertThat(r).containsEntry("stato", "IN_GRADUATORIA").containsEntry("bozzaCompleta", true).containsEntry("sezione", "GRADUATORIA");
        assertThat(mappa(r.get("proposta"))).containsEntry("stato", "BOZZA");
        assertThat(mappa(r.get("proposta")).get("scadeIl")).as("la bozza non scade").isNull();
        assertThat(turniProposta(r)).containsExactly(t1);
        assertThat(stato(n.id())).isEqualTo("IN_GRADUATORIA");
        assertThat(storico(n.id())).as("nessun evento nello storico").hasSize(eventiPrima);
        assertThat(casella.arrivate.size()).as("nessuna email").isEqualTo(emailPrima);
        assertThat(casella.per(mail)).isEmpty();
        assertThat(trn(a, t1)).containsEntry("bozze", 1).containsEntry("occupati", 1);
        assertThat(mappa(a.get("riepilogo"))).containsEntry("bozze", 1);
        // una seconda PUT sostituisce i turni
        var b = bozza(n.id(), t2);
        assertThat(turniProposta(riga(b, n.persona()))).containsExactly(t2);
        assertThat(trn(b, t1)).containsEntry("bozze", 0);
        assertThat(trn(b, t2)).containsEntry("bozze", 1);
        // la scadenza automatica non tocca le bozze (e agisce davvero sulle proposte scadute: orologio nel passato, come nei test della fase 2)
        orologio.alle("2025-05-10T10:00");
        proponiAVoce(altra.id(), "2025-05-12", t1);
        orologio.alle("2025-05-13T00:05");
        assertThat(scadenze.scadiOggi()).isGreaterThanOrEqualTo(1);
        orologio.vero();
        assertThat(stato(altra.id())).isEqualTo("SCADUTA");
        assertThat(mappa(riga(ass(s), n.persona()).get("proposta"))).containsEntry("stato", "BOZZA");
        assertThat(stato(n.id())).isEqualTo("IN_GRADUATORIA");
    }

    @Test
    void conVolteDueLaBozzaPuoEssereIncompletaMaNonOltreLeVolte() throws Exception {
        var s = scena(null, 5, 5, 5);
        String t1 = s.t.get(0), t2 = s.t.get(1), t3 = s.t.get(2);
        Rq n = nuovaPref(s, "Duevolte", 1, 2, t1, t2);
        var a = bozza(n.id(), t1);
        assertThat(riga(a, n.persona())).containsEntry("bozzaCompleta", false);
        assertThat(mappa(a.get("riepilogo"))).containsEntry("bozze", 1).containsEntry("daInviare", 0);
        var b = bozza(n.id(), t1, t2);
        assertThat(riga(b, n.persona())).containsEntry("bozzaCompleta", true);
        assertThat(mappa(b.get("riepilogo"))).containsEntry("daInviare", 1);
        var prima = ass(s);
        assertErrore(bozzaR(segr, n.id(), null, t1, t2, t3), 400, null);
        assertErrore(bozzaR(segr, n.id(), null), 400, null);
        assertThat(ass(s)).as("un 400 non salva niente").isEqualTo(prima);
    }

    @Test
    void turniDiUnAltroCorsoRipetutiONonValidiNelPeriodoDanno400() throws Exception {
        var st = stagioni(2);
        Stg cur = st[0], prec = st[1];
        String corso = corso("Corso bozza"), altro = corso("Altro corso");
        String t1 = turno(corso, cur, 5), t2 = turno(corso, cur, 5), tAltro = turno(altro, cur, 5), tFuori = turno(corso, prec, 5);
        String camp = (String) campagna(cur, null, corso, altro).get("id");
        criteri(camp);
        apri(camp);
        Sc s = new Sc();
        s.st = cur;
        s.corso = corso;
        s.camp = camp;
        Rq n = nuovaPref(s, "Duevolte", 1, 2, t1, t2);
        bozza(n.id(), t1);
        var prima = ass(s);
        assertErrore(bozzaR(segr, n.id(), null, t1, t1), 400, null);
        assertErrore(bozzaR(segr, n.id(), null, tAltro), 400, null);
        assertErrore(bozzaR(segr, n.id(), null, tFuori), 400, null);
        assertErrore(bozzaR(segr, n.id(), null, UUID.randomUUID().toString()), 400, null);
        assertThat(ass(s)).as("un 400 non salva niente").isEqualTo(prima);
        assertThat(turniProposta(riga(prima, n.persona()))).containsExactly(t1);
    }

    @Test
    void laRiconfermaDaProporreAccettaDaZeroAlleVolteEUnaBozzaSenzaTurniEPostoNelLivello() throws Exception {
        var s = scena(null, 4, 4);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq r = riconferma(s, t1, "Riconfermata", "Provagradua");
        var a0 = ass(s);
        assertThat(turniProposta(riga(a0, r.persona()))).containsExactly(t1);
        var a = bozza(r.id());
        var riga = riga(a, r.persona());
        assertThat(riga).containsEntry("stato", "DA_PROPORRE").containsEntry("bozzaCompleta", true).containsEntry("assegnabile", true);
        assertThat(mappa(riga.get("proposta"))).containsEntry("stato", "BOZZA");
        assertThat(turniProposta(riga)).isEmpty();
        assertThat(trn(a, t1)).containsEntry("bozze", 0).containsEntry("occupati", 0);
        var b = bozza(r.id(), t2);
        assertThat(turniProposta(riga(b, r.persona()))).containsExactly(t2);
        assertThat(trn(b, t2)).containsEntry("bozze", 1);
        assertThat(stato(r.id())).isEqualTo("DA_PROPORRE");
        // oltre le volte: 400, e non cambia niente
        var prima = ass(s);
        assertErrore(bozzaR(segr, r.id(), null, t1, t2), 400, null);
        assertThat(ass(s)).isEqualTo(prima);
    }

    @Test
    void perLeAltreRichiesteSolo409StatoNonValido() throws Exception {
        var s = scena(null, 5, 5);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq accettata = riconfermaAccettataSenzaTurno(s, t1, "Accettata", "Provagradua");
        Rq inviata = riconferma(s, t1, "Inviata", "Provagradua");
        aVoce(s.camp, inviata.id());
        Rq nProposta = nuova(s, "Inproposta", 1);
        proponiAVoce(nProposta.id(), null, t2);
        Rq nRinunciata = nuova(s, "Rinunciata", 2);
        rinuncia(nRinunciata.id());
        Rq nAnnullata = nuova(s, "Annullata", 3);
        assertThat(annullaR(nAnnullata.id()).statusCode()).isEqualTo(200);
        var prima = ass(s);
        assertErrore(bozzaR(segr, accettata.id(), null, t2), 409, "STATO_NON_VALIDO");
        assertErrore(bozzaR(segr, accettata.id(), null), 409, "STATO_NON_VALIDO");
        assertErrore(bozzaR(segr, inviata.id(), null, t2), 409, "STATO_NON_VALIDO");
        assertErrore(bozzaR(segr, nProposta.id(), null, t1), 409, "STATO_NON_VALIDO");
        assertErrore(bozzaR(segr, nRinunciata.id(), null, t1), 409, "STATO_NON_VALIDO");
        assertErrore(bozzaR(segr, nAnnullata.id(), null, t1), 409, "STATO_NON_VALIDO");
        assertThat(ass(s)).as("un 409 non salva niente").isEqualTo(prima);
        assertThat(stato(accettata.id())).isEqualTo("ACCETTATA");
    }

    @Test
    void unTurnoRifiutatoDa409TurnoEsclusoESiPuoRimettereTraLePreferenze() throws Exception {
        var s = scena(null, 5, 5);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq n = nuovaPref(s, "Rifiutaturno", 1, 1, t1, t2);
        proponiAVoce(n.id(), null, t1);
        ok(risposta(segr, n.id(), "RIFIUTA_TURNO", m("canale", "TELEFONO", "nota", "Il giorno non va")));
        assertThat(stato(n.id())).isEqualTo("IN_GRADUATORIA");
        var prima = ass(s);
        assertThat(((List<Object>) riga(prima, n.persona()).get("turniEsclusi"))).contains(t1);
        assertErrore(bozzaR(segr, n.id(), null, t1), 409, "TURNO_ESCLUSO");
        assertThat(ass(s)).as("un 409 non salva niente").isEqualTo(prima);
        assertThat(riga(bozza(n.id(), t2), n.persona())).containsEntry("bozzaCompleta", true);
    }

    @Test
    void inUnaCampagnaInBozzaLeBozzeDanno409CampagnaNonAperta() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso in bozza");
        String t = turno(corso, st, 3);
        String camp = (String) campagna(st, null, corso).get("id");
        criteri(camp);
        String p = persona("Riconfermata");
        String isc = iscriviOggiMenoTrenta(t, p);
        prepara(camp, voce(isc, corso));
        String id = ridDi(camp, p);
        assertThat(stato(id)).isEqualTo("DA_PROPORRE");
        var prima = ass(segr, camp, corso);
        assertErrore(bozzaR(segr, id, null, t), 409, "CAMPAGNA_NON_APERTA");
        assertErrore(bozzaR(segr, id, null), 409, "CAMPAGNA_NON_APERTA");
        assertErrore(togliBozzaR(segr, id), 409, "CAMPAGNA_NON_APERTA");
        assertThat(ass(segr, camp, corso)).isEqualTo(prima);
    }

    @Test
    void togliereLaBozzaDiUnaNuovaLaEliminaDiUnaRiconfermaLaLasciaSenzaTurniESenzaBozzaDa409() throws Exception {
        var s = scena(null, 4, 4);
        String t1 = s.t.get(0);
        Rq n = nuova(s, "Nuovabozza", 1);
        Rq senza = nuova(s, "Senzabozza", 2);
        Rq r = riconferma(s, t1, "Riconfermata", "Provagradua");
        bozza(n.id(), t1);
        var a = togliBozza(n.id());
        assertThat(riga(a, n.persona()).get("proposta")).as("la bozza di una nuova sparisce").isNull();
        assertThat(riga(a, n.persona())).containsEntry("stato", "IN_GRADUATORIA").containsEntry("bozzaCompleta", false);
        assertThat(trn(a, t1)).containsEntry("bozze", 1).as("resta la bozza della riconferma").containsEntry("occupati", 1);
        assertThat(elenco(rich(n.id()).get("proposte")).stream().filter(p -> "BOZZA".equals(p.get("stato")))).isEmpty();
        var b = togliBozza(r.id());
        var riga = riga(b, r.persona());
        assertThat(mappa(riga.get("proposta"))).containsEntry("stato", "BOZZA");
        assertThat(turniProposta(riga)).isEmpty();
        assertThat(riga).containsEntry("stato", "DA_PROPORRE");
        assertThat(trn(b, t1)).containsEntry("bozze", 0).containsEntry("occupati", 0);
        var prima = ass(s);
        assertErrore(togliBozzaR(segr, senza.id()), 409, "STATO_NON_VALIDO");
        assertThat(ass(s)).isEqualTo(prima);
    }

    @Test
    void modificandoLaRichiestaLeVolteNonScendonoSottoITurniDellaBozza() throws Exception {
        var s = scena(null, 5, 5);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq n = nuovaPref(s, "Duevolte", 1, 2, t1, t2);
        bozza(n.id(), t1, t2);
        Map<String, Object> corpo = m("volte", 1, "preferenze", List.of(t1, t2), "qualsiasiTurno", false, "stessoTurnoDi", null, "richiedenteId", null,
            "gruppi", List.of(), "arrivataIl", null, "nota", "Una volta sola", "confermaPeggiorano", null);
        var prima = ass(s);
        assertErrore(segr.put("/api/campagne/richieste/" + n.id(), js(corpo)), 400, null);
        assertThat(ass(s)).isEqualTo(prima);
        assertThat(rich(n.id())).containsEntry("volte", 2);
    }

    // ═══ Posti mai superati ═════════════════════════════════════════════════════════════════════════════════════

    @Test
    void unTurnoPienoDa409ConLezioneIdEConIlSoprannumeroConfermatoSiAmmetteEliberiVaSottoZero() throws Exception {
        var s = scena(null, 2);
        String t = s.t.getFirst();
        iscrivi(t, persona("Continua"), s.st.dal());
        Rq n1 = nuova(s, "Primo", 1), n2 = nuova(s, "Secondo", 2), n3 = nuova(s, "Terzo", 3);
        bozza(n1.id(), t);
        assertThat(trn(ass(s), t)).containsEntry("liberi", 0).containsEntry("occupati", 2);
        var prima = ass(s);
        for (Boolean sopra : new Boolean[] {null, false}) {
            var r = bozzaR(segr, n2.id(), sopra, t);
            assertErrore(r, 409, "TURNO_PIENO");
            assertThat(json(r)).containsEntry("lezioneId", t);
            assertThat(ass(s)).as("un 409 non salva niente (soprannumero " + sopra + ")").isEqualTo(prima);
        }
        var a = bozzaSopra(n2.id(), t);
        assertThat(trn(a, t)).containsEntry("liberi", -1).containsEntry("occupati", 3).containsEntry("bozze", 2);
        assertThat(riga(a, n2.persona())).containsEntry("bozzaCompleta", true);
        // il terzo trova il turno pieno e oltre: serve ancora il soprannumero
        assertErrore(bozzaR(segr, n3.id(), null, t), 409, "TURNO_PIENO");
        assertThat(trn(ass(s), t)).containsEntry("liberi", -1);
    }

    @Test
    void unTurnoGiaNellaBozzaNonSiRicontrollaAncheSeIlTurnoEPienoOOltreIPosti() throws Exception {
        var s = scena(null, 1, 3);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq n1 = nuovaPref(s, "Duevolte", 1, 2, t1, t2);
        Rq n2 = nuova(s, "Sopra", 2);
        bozza(n1.id(), t1);
        bozzaSopra(n2.id(), t1);
        assertThat(trn(ass(s), t1)).containsEntry("liberi", -1);
        // n1 ha gia t1: aggiungere t2 non rimette in discussione t1, che e oltre i posti
        var a = bozza(n1.id(), t1, t2);
        assertThat(turniProposta(riga(a, n1.persona()))).containsExactly(t1, t2);
        assertThat(trn(a, t1)).containsEntry("liberi", -1).containsEntry("bozze", 2);
        // e la stessa bozza rimandata uguale non da errore
        assertThat(bozza(n2.id(), t1)).isNotNull();
    }

    @Test
    void dueBozzeContemporaneeSullUltimoPostoNeSalvaUnaSolaEIlTurnoNonVaOltre() throws Exception {
        var s = scena(null, 2);
        String t = s.t.getFirst();
        iscrivi(t, persona("Continua"), s.st.dal());
        Rq a = nuova(s, "Contendentea", 1), b = nuova(s, "Contendenteb", 2);
        ClientApi c1 = come("segreteria@demo.leone"), c2 = come("coordinatore@demo.leone");
        CountDownLatch via = new CountDownLatch(1);
        ExecutorService ex = Executors.newFixedThreadPool(2);
        try {
            Callable<HttpResponse<String>> pa = () -> { via.await(); return bozzaR(c1, a.id(), null, t); };
            Callable<HttpResponse<String>> pb = () -> { via.await(); return bozzaR(c2, b.id(), null, t); };
            Future<HttpResponse<String>> fa = ex.submit(pa), fb = ex.submit(pb);
            via.countDown();
            var ra = fa.get(30, TimeUnit.SECONDS);
            var rb = fb.get(30, TimeUnit.SECONDS);
            assertThat(List.of(ra.statusCode(), rb.statusCode())).as(ra.body() + " / " + rb.body()).containsExactlyInAnyOrder(200, 409);
            var perso = ra.statusCode() == 409 ? ra : rb;
            assertErrore(perso, 409, "TURNO_PIENO");
        } finally {
            ex.shutdownNow();
        }
        var g = ass(s);
        assertThat(trn(g, t)).containsEntry("occupati", 2).containsEntry("liberi", 0).containsEntry("bozze", 1);
        assertThat(elenco(g.get("richieste")).stream().filter(r -> r.get("proposta") != null)).hasSize(1);
    }

    // ═══ Avvisi: livello ════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void ilLivelloPerEtaSiVedeFuoriDallaFasciaConGliEstremiCompresiEdEtaAlPrimoGiornoDelPeriodo() throws Exception {
        var st = stagioni(1, 8)[0];
        int anno = st.dal().getYear();
        int da = anno - 2016, a = da + 3; // chi e nato il 1° settembre 2016 ha `da` anni il 1° settembre dell'anno della stagione
        String corso = corsoEta("Corso fascia", da, a);
        turno(corso, st, null);
        String camp = (String) campagna(st, null, corso).get("id");
        criteri(camp);
        apri(camp);
        Sc s = new Sc();
        s.st = st;
        s.corso = corso;
        s.camp = camp;
        String giusto = personaNata("Estremobasso", "Provaeta", "2016-09-01");     // da anni esatti
        String prima = personaNata("Sottoilminimo", "Provaeta", "2016-09-02");     // da-1: il giorno dopo il compleanno
        String giustoAlto = personaNata("Estremoalto", "Provaeta", "2013-09-01");  // da+3 anni esatti
        String oltre = personaNata("Soprailmassimo", "Provaeta", "2012-09-01");    // da+4 anni
        nuovaPer(s, giusto, 1);
        nuovaPer(s, prima, 2);
        nuovaPer(s, giustoAlto, 3);
        nuovaPer(s, oltre, 4);
        var g = ass(s);
        assertThat(g).containsEntry("etaDa", da).containsEntry("etaA", a);
        assertThat(conTipo(avvisi(riga(g, giusto)), "LIVELLO_ETA")).as(testi(avvisi(riga(g, giusto)))).isEmpty();
        assertThat(conTipo(avvisi(riga(g, giustoAlto)), "LIVELLO_ETA")).as(testi(avvisi(riga(g, giustoAlto)))).isEmpty();
        var sotto = conTipo(avvisi(riga(g, prima)), "LIVELLO_ETA");
        assertThat(sotto).hasSize(1);
        assertThat(String.valueOf(sotto.getFirst().get("testo"))).startsWith("Livello:").contains((da - 1) + " anni").contains(NOMI_CORSI.get(corso)).contains(da + "–" + a);
        var sopra = conTipo(avvisi(riga(g, oltre)), "LIVELLO_ETA");
        assertThat(sopra).hasSize(1);
        assertThat(String.valueOf(sopra.getFirst().get("testo"))).contains((a + 1) + " anni").contains(da + "–" + a);
        // gli avvisi non bloccano: una bozza per chi e fuori fascia si salva
        String t = elenco(g.get("turni")).getFirst().get("lezioneId").toString();
        var dopo = bozza(ridDi(camp, oltre), t);
        assertThat(conTipo(avvisi(riga(dopo, oltre)), "LIVELLO_ETA")).hasSize(1);
        assertThat(mappa(riga(dopo, oltre).get("proposta"))).containsEntry("stato", "BOZZA");
    }

    @Test
    void ilLivelloPerEtaNonDaAvvisoConFasciaApertaSenzaFasciaOSenzaDataDiNascita() throws Exception {
        var st = stagioni(1, 8)[0];
        int da = st.dal().getYear() - 2016;
        String soloDa = corsoEta("Corso da", da, null), soloA = corsoEta("Corso a", null, da), senzaFascia = corso("Corso libero");
        turno(soloDa, st, null);
        turno(soloA, st, null);
        turno(senzaFascia, st, null);
        String camp = (String) campagna(st, null, soloDa, soloA, senzaFascia).get("id");
        criteri(camp);
        apri(camp);
        // una richiesta nuova attiva per persona e campagna: una persona diversa per ogni corso
        String vecchiaA = personaNata("Moltograndea", "Provaeta", "1960-01-01"), giovaneA = personaNata("Troppogiovanea", "Provaeta", "2016-09-02"), senzaDataA = personaNata("Senzadataa", "Provaeta", null);
        String vecchiaB = personaNata("Moltograndeb", "Provaeta", "1960-01-01"), giovaneB = personaNata("Troppogiovaneb", "Provaeta", "2016-09-02");
        String giovaneC = personaNata("Troppogiovanec", "Provaeta", "2016-09-02"), senzaDataC = personaNata("Senzadatac", "Provaeta", null);
        regIn(camp, nuovaIn(vecchiaA, soloDa), arr(10, 9));
        regIn(camp, nuovaIn(giovaneA, soloDa), arr(9, 9));
        regIn(camp, nuovaIn(senzaDataA, soloDa), arr(8, 9));
        regIn(camp, nuovaIn(vecchiaB, soloA), arr(7, 9));
        regIn(camp, nuovaIn(giovaneB, soloA), arr(6, 9));
        regIn(camp, nuovaIn(giovaneC, senzaFascia), arr(5, 9));
        regIn(camp, nuovaIn(senzaDataC, senzaFascia), arr(4, 9));
        var aDa = ass(segr, camp, soloDa);
        assertThat(conTipo(avvisi(riga(aDa, vecchiaA)), "LIVELLO_ETA")).as("fascia aperta in alto: nessun limite").isEmpty();
        assertThat(conTipo(avvisi(riga(aDa, giovaneA)), "LIVELLO_ETA")).as("sotto il minimo").hasSize(1);
        assertThat(conTipo(avvisi(riga(aDa, senzaDataA)), "LIVELLO_ETA")).as("senza data di nascita").isEmpty();
        var aA = ass(segr, camp, soloA);
        assertThat(conTipo(avvisi(riga(aA, giovaneB)), "LIVELLO_ETA")).as("fascia aperta in basso: nessun minimo").isEmpty();
        assertThat(conTipo(avvisi(riga(aA, vecchiaB)), "LIVELLO_ETA")).as("sopra il massimo").hasSize(1);
        var libero = ass(segr, camp, senzaFascia);
        assertThat(libero.get("etaDa")).isNull();
        assertThat(libero.get("etaA")).isNull();
        assertThat(conTipo(avvisi(riga(libero, giovaneC)), "LIVELLO_ETA")).as("corso senza fascia").isEmpty();
        assertThat(conTipo(avvisi(riga(libero, senzaDataC)), "LIVELLO_ETA")).isEmpty();
        assertThat(riga(aDa, senzaDataA).get("eta")).isNull();
        assertThat(riga(aDa, giovaneA).get("eta")).isNotNull();
    }

    @Test
    void ilLivelloPerEsitoAvvisaSoloSeLaRiconfermaNonVaDoveDiceLEsito() throws Exception {
        var st = stagioni(1)[0];
        String blu = corso("Delfino Blu"), verde = corsoCon("Delfino Verde", blu);
        String tV = turno(verde, st, null), tB = turno(blu, st, null);
        String pPassaNelVerde = persona("Passaresta"), pPassaNelBlu = persona("Passavabene"), pContinuaNelVerde = persona("Continuavabene"), pContinuaNelBlu = persona("Continuasbaglia");
        String i1 = iscriviOggiMenoTrenta(tV, pPassaNelVerde), i2 = iscriviOggiMenoTrenta(tV, pPassaNelBlu), i3 = iscriviOggiMenoTrenta(tV, pContinuaNelVerde), i4 = iscriviOggiMenoTrenta(tV, pContinuaNelBlu);
        esito(tV, pPassaNelVerde, "PASSA");
        esito(tV, pPassaNelBlu, "PASSA");
        esito(tV, pContinuaNelVerde, "CONTINUA");
        esito(tV, pContinuaNelBlu, "CONTINUA");
        String camp = (String) campagna(st, null, verde, blu).get("id");
        criteri(camp);
        assertThat(prepara(camp, voce(i1, verde), voce(i2, blu), voce(i3, verde), voce(i4, blu))).containsEntry("preparate", 4);
        apri(camp);
        var aVerde = ass(segr, camp, verde);
        var aBlu = ass(segr, camp, blu);
        var avvisoPassa = conTipo(avvisi(riga(aVerde, pPassaNelVerde)), "LIVELLO_ESITO");
        assertThat(avvisoPassa).as("«passa» lasciata nello stesso corso").hasSize(1);
        assertThat(String.valueOf(avvisoPassa.getFirst().get("testo"))).startsWith("Livello:").contains("passa").contains(NOMI_CORSI.get(blu));
        assertThat(conTipo(avvisi(riga(aVerde, pContinuaNelVerde)), "LIVELLO_ESITO")).isEmpty();
        assertThat(conTipo(avvisi(riga(aBlu, pPassaNelBlu)), "LIVELLO_ESITO")).as("«passa» nel livello successivo: giusto").isEmpty();
        var avvisoContinua = conTipo(avvisi(riga(aBlu, pContinuaNelBlu)), "LIVELLO_ESITO");
        assertThat(avvisoContinua).as("«continua» nel livello successivo").hasSize(1);
        assertThat(String.valueOf(avvisoContinua.getFirst().get("testo"))).contains("continua").contains(NOMI_CORSI.get(verde));
        // il livello non blocca
        String id = ridDi(camp, pPassaNelVerde);
        assertThat(bozzaR(segr, id, null, tV).statusCode()).isEqualTo(200);
        assertThat(tB).isNotNull();
    }

    // ═══ Avvisi: fratelli ═══════════════════════════════════════════════════════════════════════════════════════

    private final class Fr {
        Stg st;
        String corsoA, corsoB, tA1, tA2, tB, camp, fratello, sorella, rSorella;
    }

    /** Il fratello e iscritto in un altro corso mar-giorno 16:15-16:45; i turni della sorella sono 16:00-16:30 (si accavalla) e 19:00. */
    private Fr scenaFratelli(boolean fratelliStessoTurno, boolean fratelloIscritto) throws Exception {
        Fr f = new Fr();
        f.st = stagioni(1)[0];
        f.corsoA = corso("Corso sorella");
        f.corsoB = corso("Stella Marina");
        f.tA1 = turnoAlle(f.corsoA, f.st, "16:00", 30, null);
        f.tA2 = turnoAlle(f.corsoA, f.st, "19:00", 30, null);
        f.tB = turnoAlle(f.corsoB, f.st, "16:15", 30, null);
        f.fratello = persona("Lia", "Provafratelli");
        f.sorella = persona("Sara", "Provafratelli");
        legaTutore(tutoreDi(f.fratello), f.sorella);
        if (fratelloIscritto) iscrivi(f.tB, f.fratello, f.st.dal());
        f.camp = (String) campagna(f.st, m("fratelliStessoTurno", fratelliStessoTurno), f.corsoA).get("id");
        criteri(f.camp);
        apri(f.camp);
        return f;
    }

    @Test
    void fratelliInOrariDiversiAvvisaSoloSeNessunTurnoSiAccavallaConQuelloDelFratello() throws Exception {
        var f = scenaFratelli(true, true);
        Sc s = new Sc();
        s.st = f.st;
        s.corso = f.corsoA;
        s.camp = f.camp;
        nuovaPer(s, f.sorella, 1);
        var a = ass(s);
        assertThat(a).containsEntry("fratelliStessoTurno", true);
        var r = riga(a, f.sorella);
        assertThat(conTipo(perTurno(r, f.tA1), "FRATELLI_ORARI")).as("16:00-16:30 si accavalla con 16:15-16:45 nello stesso giorno: nessun avviso").isEmpty();
        var altroOrario = conTipo(perTurno(r, f.tA2), "FRATELLI_ORARI");
        assertThat(altroOrario).as("19:00 non si accavalla").hasSize(1);
        assertThat(String.valueOf(altroOrario.getFirst().get("testo"))).startsWith("Fratelli in orari diversi:").contains("Lia Provafratelli")
            .contains(NOMI_CORSI.get(f.corsoB)).contains(giorno(f.st) + " 16:15");
        assertThat(altroOrario.getFirst().get("altraRichiestaId")).as("il fratello non ha una richiesta").isNull();
        // dopo la bozza l'avviso e sulla richiesta; con il turno che si accavalla non c'e
        var conAltro = bozza(ridDi(f.camp, f.sorella), f.tA2);
        assertThat(conTipo(avvisi(riga(conAltro, f.sorella)), "FRATELLI_ORARI")).hasSize(1);
        var conStesso = bozza(ridDi(f.camp, f.sorella), f.tA1);
        assertThat(conTipo(avvisi(riga(conStesso, f.sorella)), "FRATELLI_ORARI")).isEmpty();
        // basta che UNO dei turni assegnati si accavalli: nessun avviso (volte 1: la bozza ha un turno solo, quindi qui non serve altro)
    }

    @Test
    void conLOpzioneFratelliStessoTurnoSpentaNonCeAlcunAvvisoSuiFratelli() throws Exception {
        var f = scenaFratelli(false, true);
        Sc s = new Sc();
        s.st = f.st;
        s.corso = f.corsoA;
        s.camp = f.camp;
        nuovaPer(s, f.sorella, 1);
        var a = ass(s);
        assertThat(a).containsEntry("fratelliStessoTurno", false);
        var r = riga(a, f.sorella);
        assertThat(conTipo(perTurno(r, f.tA1), "FRATELLI_ORARI")).isEmpty();
        assertThat(conTipo(perTurno(r, f.tA2), "FRATELLI_ORARI")).isEmpty();
        var dopo = bozza(ridDi(f.camp, f.sorella), f.tA2);
        assertThat(conTipo(avvisi(riga(dopo, f.sorella)), "FRATELLI_ORARI")).isEmpty();
    }

    @Test
    void ilFratelloConUnaBozzaDellaStessaCampagnaContaEdaLaSuaRichiestaNellAvviso() throws Exception {
        var f = scenaFratelli(true, false);
        Sc s = new Sc();
        s.st = f.st;
        s.corso = f.corsoA;
        s.camp = f.camp;
        Rq fratello = nuovaPer(s, f.fratello, 1);
        Rq sorella = nuovaPer(s, f.sorella, 2);
        // nessun fratello con turni: nessun avviso
        assertThat(conTipo(perTurno(riga(ass(s), f.sorella), f.tA1), "FRATELLI_ORARI")).isEmpty();
        bozza(fratello.id(), f.tA2);
        var a = ass(s);
        var r = riga(a, f.sorella);
        var diverso = conTipo(perTurno(r, f.tA1), "FRATELLI_ORARI");
        assertThat(diverso).hasSize(1);
        assertThat(diverso.getFirst()).containsEntry("altraRichiestaId", fratello.id());
        assertThat(String.valueOf(diverso.getFirst().get("testo"))).contains("Lia Provafratelli");
        assertThat(conTipo(perTurno(r, f.tA2), "FRATELLI_ORARI")).as("lo stesso turno del fratello: nessun avviso").isEmpty();
        assertThat(sorella.id()).isNotEqualTo(fratello.id());
    }

    // ═══ Avvisi: turno pieno e turno non scelto ═════════════════════════════════════════════════════════════════

    @Test
    void ilTurnoPienoSiAvvisaPrimaDiAssegnareEDopoOltreIPosti() throws Exception {
        var s = scena(null, 2, 2);
        String pieno = s.t.get(0), libero = s.t.get(1);
        iscrivi(pieno, persona("Continuauno"), s.st.dal());
        Rq n1 = nuova(s, "Primo", 1), n2 = nuova(s, "Secondo", 2);
        bozza(n1.id(), pieno);
        var a = ass(s);
        var r = riga(a, n2.persona());
        var avvisoPieno = conTipo(perTurno(r, pieno), "TURNO_PIENO");
        assertThat(avvisoPieno).hasSize(1);
        assertThat(String.valueOf(avvisoPieno.getFirst().get("testo"))).contains("pieno").contains("soprannumero").contains(giorno(s.st));
        assertThat(avvisoPieno.getFirst()).containsEntry("lezioneId", pieno);
        assertThat(conTipo(perTurno(r, libero), "TURNO_PIENO")).isEmpty();
        // il turno gia della proposta non e piu tra gli avvisi per turno
        var dopo = bozzaSopra(n2.id(), pieno);
        var rDopo = riga(dopo, n2.persona());
        assertThat(mappa(rDopo.get("avvisiPerTurno") == null ? m() : rDopo.get("avvisiPerTurno"))).doesNotContainKey(pieno);
        var oltre = conTipo(avvisi(rDopo), "TURNO_PIENO");
        assertThat(oltre).hasSize(1);
        assertThat(String.valueOf(oltre.getFirst().get("testo"))).contains("oltre i posti").contains("(3 su 2)");
    }

    @Test
    void ilTurnoNonSceltoSiAvvisaSoloSeNonCeQualsiasiTurnoENonBloccaLaBozza() throws Exception {
        var s = scena(null, 4, 4);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq scelto = nuovaPref(s, "Hascelto", 1, 1, t1);
        Rq qualsiasi = nuova(s, "Qualsiasi", 2);
        var a = ass(s);
        var r = riga(a, scelto.persona());
        assertThat(conTipo(perTurno(r, t1), "TURNO_NON_SCELTO")).as("il turno scelto non da avviso (e non e piu tra i vuoti)").isEmpty();
        var nonScelto = conTipo(perTurno(r, t2), "TURNO_NON_SCELTO");
        assertThat(nonScelto).hasSize(1);
        assertThat(String.valueOf(nonScelto.getFirst().get("testo"))).startsWith("La famiglia non ha scelto").contains(giorno(s.st));
        assertThat(nonScelto.getFirst()).containsEntry("lezioneId", t2);
        var q = riga(a, qualsiasi.persona());
        assertThat(conTipo(perTurno(q, t1), "TURNO_NON_SCELTO")).isEmpty();
        assertThat(conTipo(perTurno(q, t2), "TURNO_NON_SCELTO")).isEmpty();
        var dopo = bozza(scelto.id(), t2);
        assertThat(mappa(riga(dopo, scelto.persona()).get("proposta"))).containsEntry("stato", "BOZZA");
        assertThat(conTipo(avvisi(riga(dopo, scelto.persona())), "TURNO_NON_SCELTO")).hasSize(1);
    }

    // ═══ Avvisi: scavalcamento ══════════════════════════════════════════════════════════════════════════════════

    @Test
    void loScavalcamentoSiVedeSoloSePrimaDiTeEraInGraduatoriaSenzaBozzaSenzaRifiutoENonScadutaEvaBeneInQualsiasiTurno() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso scavalca");
        String t1 = turnoAlle(corso, st, "17:45", 30, 5), t2 = turnoAlle(corso, st, "17:00", 30, 5), t3 = turnoAlle(corso, st, "16:00", 30, 5), t4 = turnoAlle(corso, st, "18:30", 30, 5);
        String t5 = turnoAlle(corso, st, "19:15", 30, 5), tAltrove = turnoAlle(corso, st, "15:00", 30, 5);
        String camp = (String) campagna(st, null, corso).get("id");
        criteri(camp);
        apri(camp);
        Sc s = new Sc();
        s.st = st;
        s.corso = corso;
        s.camp = camp;
        String pietro = persona("Pietro", "Provabozza");
        var in = nuovaIn(pietro, corso);
        in.put("qualsiasiTurno", false);
        in.put("preferenze", List.of(t1));
        Rq aSemplice = new Rq((String) regIn(camp, in, arr(30 - 1, 9)).get("id"), pietro);       // chiede t1, resta fuori
        Rq aConBozza = nuovaPref(s, "Conbozza", 2, 1, t2);                                         // ha una bozza altrove
        Rq aRifiuta = nuovaPref(s, "Rifiutaturno", 3, 1, t3);                                      // ha rifiutato t3
        Rq aScaduta = nuovaPref(s, "Scaduta", 4, 1, t4);                                           // la sua proposta e scaduta
        Rq aAltrove = nuovaPref(s, "Altreprefer", 5, 1, tAltrove);                                 // non ha chiesto t5
        Rq aQualsiasi = nuova(s, "Vabenequalsiasi", 6);                                            // qualsiasi turno
        Rq b = nuovaPref(s, "Ultimo", 20, 1, t1, t2, t3, t4, t5);
        bozza(aConBozza.id(), tAltrove);
        proponiAVoce(aRifiuta.id(), null, t3);
        ok(risposta(segr, aRifiuta.id(), "RIFIUTA_TURNO", m("canale", "TELEFONO")));
        orologio.alle("2025-05-10T10:00");
        proponiAVoce(aScaduta.id(), "2025-05-12", t4);
        orologio.alle("2025-05-13T00:05");
        assertThat(scadenze.scadiOggi()).isGreaterThanOrEqualTo(1);
        orologio.vero();
        assertThat(stato(aScaduta.id())).isEqualTo("SCADUTA");
        var a = ass(s);
        var rb = riga(a, b.persona());
        // t1: scavalca la prima (e chi va bene in qualsiasi turno)
        var su1 = conTipo(perTurno(rb, t1), "SCAVALCAMENTO");
        assertThat(su1).extracting(x -> x.get("altraRichiestaId")).contains(aSemplice.id(), aQualsiasi.id());
        var testoSemplice = su1.stream().filter(x -> aSemplice.id().equals(x.get("altraRichiestaId"))).findFirst().orElseThrow();
        assertThat(String.valueOf(testoSemplice.get("testo"))).startsWith("Scavalca Pietro Provabozza (1ª)").contains("che aveva chiesto").contains(giorno(st) + " 17:45");
        var testoQualsiasi = su1.stream().filter(x -> aQualsiasi.id().equals(x.get("altraRichiestaId"))).findFirst().orElseThrow();
        assertThat(String.valueOf(testoQualsiasi.get("testo"))).contains("Vabenequalsiasi").contains("qualsiasi turno");
        // la prima non scavalca nessuno: nessuno e prima di lei
        assertThat(conTipo(perTurno(riga(a, aSemplice.persona()), t1), "SCAVALCAMENTO")).isEmpty();
        // t2: chi aveva chiesto t2 ma ha gia una bozza non e scavalcato
        assertThat(conTipo(perTurno(rb, t2), "SCAVALCAMENTO")).extracting(x -> x.get("altraRichiestaId")).doesNotContain(aConBozza.id());
        // t3: chi ha rifiutato t3 non e scavalcato
        assertThat(conTipo(perTurno(rb, t3), "SCAVALCAMENTO")).extracting(x -> x.get("altraRichiestaId")).doesNotContain(aRifiuta.id());
        // t4: la scaduta non conta
        assertThat(conTipo(perTurno(rb, t4), "SCAVALCAMENTO")).extracting(x -> x.get("altraRichiestaId")).doesNotContain(aScaduta.id());
        // t5: nessuno l'aveva chiesto, se non chi va bene in qualsiasi turno
        assertThat(conTipo(perTurno(rb, t5), "SCAVALCAMENTO")).extracting(x -> x.get("altraRichiestaId")).doesNotContain(aAltrove.id());
        // chi ha chiesto un turno diverso (tAltrove) non e scavalcato su t1
        assertThat(su1).extracting(x -> x.get("altraRichiestaId")).doesNotContain(aAltrove.id());
        // gli avvisi non bloccano
        var dopo = bozza(b.id(), t1);
        assertThat(conTipo(avvisi(riga(dopo, b.persona())), "SCAVALCAMENTO")).isNotEmpty();
    }

    @Test
    void loScavalcamentoNominaAlMassimoTreRichiesteEPoiDiceQuanteAltre() throws Exception {
        var s = scena(null, 10);
        String t = s.t.getFirst();
        List<Rq> prima = new ArrayList<>();
        for (int i = 0; i < 5; i++) prima.add(nuovaPref(s, "Davanti" + i, i + 1, 1, t));
        Rq b = nuovaPref(s, "Ultimo", 20, 1, t);
        var avv = conTipo(perTurno(riga(ass(s), b.persona()), t), "SCAVALCAMENTO");
        var nominati = avv.stream().map(x -> x.get("altraRichiestaId")).filter(x -> x != null).toList();
        assertThat(nominati).as(testi(avv)).hasSize(3);
        assertThat(nominati).isSubsetOf(prima.stream().map(Rq::id).toArray());
        assertThat(testi(avv)).contains("altri 2");
    }

    @Test
    void unaRiconfermaSenzaTurnoVieneScavalcataDaUnaNuovaMaNonScavalcaNessuno() throws Exception {
        var s = scena(null, 6);
        String t = s.t.getFirst();
        Rq r = riconferma(s, t, "Riconfermata", "Provascavalcata");
        togliBozza(r.id());
        Rq n = nuova(s, "Nuovadopo", 1);
        var a = ass(s);
        assertThat(((List<Object>) riga(a, r.persona()).get("preferenze"))).as("lo stesso turno diventa la prima preferenza").contains(t);
        var su = conTipo(perTurno(riga(a, n.persona()), t), "SCAVALCAMENTO");
        assertThat(su).hasSize(1);
        assertThat(su.getFirst()).containsEntry("altraRichiestaId", r.id());
        assertThat(String.valueOf(su.getFirst().get("testo"))).contains("Riconfermata Provascavalcata").contains("(riconferma)").contains(giorno(s.st));
        assertThat(conTipo(perTurno(riga(a, r.persona()), t), "SCAVALCAMENTO")).as("le riconferme vengono prima di tutti").isEmpty();
    }

    // ═══ Invio delle bozze ══════════════════════════════════════════════════════════════════════════════════════

    @Test
    void invioDiUnaNuovaConBozzaCompletaLaPortaInPropostaAperta3GiorniEUnaRiconfermaCome7() throws Exception {
        var s = scena(null, 5, 5);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq n = nuova(s, "Nuovabozza", 1);
        Rq r = riconferma(s, t2, "Riconfermata", "Provagradua");
        bozza(n.id(), t1);
        var esito = ok(invioR(segr, s.camp, null, "A_VOCE", null, n.id(), r.id()));
        assertThat(esito).containsEntry("aVoce", 2);
        var d = rich(n.id());
        assertThat(d).containsEntry("stato", "PROPOSTA");
        assertThat(mappa(d.get("proposta"))).containsEntry("stato", "APERTA").containsEntry("tipo", "NUOVA");
        assertDate(mappa(d.get("proposta")).get("scadeIl"), oggi().plusDays(3));
        assertThat(ultimoEvento(n.id())).containsEntry("tipo", "AVVISATA").containsEntry("canale", "TELEFONO");
        assertThat(rich(r.id())).containsEntry("stato", "PROPOSTA");
        assertDate(mappa(rich(r.id()).get("proposta")).get("scadeIl"), oggi().plusDays(7));
        var a = ass(s);
        assertThat(mappa(riga(a, n.persona()).get("proposta"))).containsEntry("stato", "APERTA");
        assertThat(trn(a, t1)).containsEntry("bozze", 0).containsEntry("proposte", 1).containsEntry("occupati", 1);
    }

    @Test
    void conUnGruppoVerificatoCon7GiorniPerRispondereLaNuovaScadeTraSetteGiorni() throws Exception {
        var s = scena(null, 5);
        String t = s.t.getFirst();
        Grp g = gruppo(7);
        try {
            Rq dentro = nuova(s, "Delgruppo", 1), fuori = nuova(s, "Fuoridalgruppo", 2);
            creaId(segr, "/api/clienti/" + dentro.persona() + "/gruppi", js(m("gruppoId", g.id())));
            bozza(dentro.id(), t);
            bozza(fuori.id(), t);
            ok(invioR(segr, s.camp, null, "A_VOCE", null, dentro.id(), fuori.id()));
            assertDate(mappa(rich(dentro.id()).get("proposta")).get("scadeIl"), oggi().plusDays(7));
            assertDate(mappa(rich(fuori.id()).get("proposta")).get("scadeIl"), oggi().plusDays(3));
        } finally {
            eliminaGruppi(g);
        }
    }

    @Test
    void conUnaBozzaIncompletaTuttaLaChiamataDa409BozzaIncompletaENonSalvaNiente() throws Exception {
        var s = scena(null, 5, 5);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq completa = nuova(s, "Completa", 1);
        Rq incompleta = nuovaPref(s, "Incompleta", 2, 2, t1, t2);
        bozza(completa.id(), t1);
        bozza(incompleta.id(), t1);
        var prima = ass(s);
        var r = invioR(segr, s.camp, null, "A_VOCE", null, completa.id(), incompleta.id());
        assertErrore(r, 409, "BOZZA_INCOMPLETA");
        assertThat(ass(s)).as("neanche la bozza completa e stata inviata").isEqualTo(prima);
        assertThat(stato(completa.id())).isEqualTo("IN_GRADUATORIA");
        assertThat(stato(incompleta.id())).isEqualTo("IN_GRADUATORIA");
        assertThat(mappa(riga(ass(s), completa.persona()).get("proposta"))).containsEntry("stato", "BOZZA");
        // completata, parte
        bozza(incompleta.id(), t1, t2);
        ok(invioR(segr, s.camp, null, "A_VOCE", null, completa.id(), incompleta.id()));
        assertThat(stato(incompleta.id())).isEqualTo("PROPOSTA");
    }

    @Test
    void unaNuovaSenzaBozzaDa409StatoNonValidoENonSiInviaNullaDelResto() throws Exception {
        var s = scena(null, 5);
        String t = s.t.getFirst();
        Rq conBozza = nuova(s, "Conbozza", 1), senza = nuova(s, "Senzabozza", 2);
        bozza(conBozza.id(), t);
        var prima = ass(s);
        assertErrore(invioR(segr, s.camp, null, "A_VOCE", null, conBozza.id(), senza.id()), 409, "STATO_NON_VALIDO");
        assertThat(ass(s)).isEqualTo(prima);
        assertThat(stato(conBozza.id())).isEqualTo("IN_GRADUATORIA");
        assertThat(stato(senza.id())).isEqualTo("IN_GRADUATORIA");
    }

    @Test
    void perEmailConOggettoETestoNulliValeIlTestoDiPartenzaDelTipoESoloUnoDeiDueDa400() throws Exception {
        var s = scena(null, 5, 5);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq n = nuova(s, "Nuovaemail", 1), r = riconferma(s, t2, "Riconfermaemail", "Provagradua");
        String mailN = "n" + sfx() + "@example.org", mailR = "r" + sfx() + "@example.org";
        tutoreDi(n.persona(), mailN);
        tutoreDi(r.persona(), mailR);
        bozza(n.id(), t1);
        var prima = ass(s);
        int emailPrima = casella.arrivate.size();
        assertErrore(invioR(segr, s.camp, null, "EMAIL", m("oggetto", "Solo oggetto"), n.id(), r.id()), 400, null);
        assertErrore(invioR(segr, s.camp, null, "EMAIL", m("testo", "Solo testo"), n.id(), r.id()), 400, null);
        assertThat(ass(s)).isEqualTo(prima);
        assertThat(casella.arrivate.size()).isEqualTo(emailPrima);
        var esito = ok(invioR(segr, s.camp, null, "EMAIL", null, n.id(), r.id()));
        assertThat(esito).containsEntry("inviate", 2);
        assertThat(casella.per(mailN)).hasSize(1);
        assertThat(casella.per(mailR)).hasSize(1);
        for (var mail : List.of(mailN, mailR)) {
            var m = casella.per(mail).getFirst();
            assertThat(m.getSubject()).isNotBlank().doesNotContain("{").doesNotContain("}");
            assertThat(m.getText()).isNotBlank().doesNotContain("{").doesNotContain("}");
        }
        assertThat(casella.per(mailN).getFirst().getText()).as("testo di partenza della proposta, diverso da quello della riconferma").isNotEqualTo(casella.per(mailR).getFirst().getText());
        assertThat(ultimoEvento(n.id())).containsEntry("tipo", "INVIATA");
        assertThat(stato(n.id())).isEqualTo("PROPOSTA");
        // oggetto e testo pieni: lo stesso per tutte
        Rq n2 = nuova(s, "Nuovaemaildue", 2);
        String mail2 = "m" + sfx() + "@example.org";
        tutoreDi(n2.persona(), mail2);
        bozza(n2.id(), t1);
        ok(invioR(segr, s.camp, null, "EMAIL", m("oggetto", "Una proposta per {nome}", "testo", "Buongiorno, {nome} ha un posto in {corso}."), n2.id()));
        assertThat(casella.per(mail2)).singleElement().satisfies(m -> assertThat(m.getText()).contains(NOMI_CORSI.get(s.corso)).doesNotContain("{"));
    }

    @Test
    void unaRiconfermaSenzaTurnoSiInviaAVoceSegnaAvvisataERestaSenzaTurni() throws Exception {
        var s = scena(null, 5);
        String t = s.t.getFirst();
        Rq r = riconferma(s, t, "Riconfermata", "Provagradua");
        togliBozza(r.id());
        ok(invioR(segr, s.camp, null, "A_VOCE", null, r.id()));
        assertThat(rich(r.id())).containsEntry("stato", "PROPOSTA");
        assertThat(ultimoEvento(r.id())).containsEntry("tipo", "AVVISATA");
        assertThat(((List<Object>) mappa(rich(r.id()).get("proposta")).get("turni"))).isEmpty();
    }

    // ═══ Posti della campagna ═══════════════════════════════════════════════════════════════════════════════════

    @Test
    void ipostiDellaCampagnaVincolanoBozzaPropostaEPostiPerINuoviMaNonLIscrizioneDalPianoVasca() throws Exception {
        // contratto: turno da 8, campagna 6; qui turno da 4 e campagna 2 per usare meno persone
        var s = scena(null, 4);
        String t = s.t.getFirst();
        var a = posti(s.camp, t, 2);
        assertThat(trn(a, t)).containsEntry("postiTurno", 4).containsEntry("postiCampagna", 2).containsEntry("tenuti", 2).containsEntry("postiCambiati", true).containsEntry("liberi", 2);
        assertThat(num(rigaCorso(s.camp, s.corso).get("postiPerINuovi"))).isEqualTo(2);
        assertThat(num(grad(s.camp, s.corso).get("postiPerINuovi"))).isEqualTo(2);
        Rq n1 = nuova(s, "Uno", 1), n2 = nuova(s, "Due", 2), n3 = nuova(s, "Tre", 3), n4 = nuova(s, "Quattro", 4);
        bozza(n1.id(), t);
        proponiAVoce(n2.id(), null, t); // proposta dalla graduatoria (fase 2)
        assertThat(trn(ass(s), t)).containsEntry("liberi", 0).containsEntry("occupati", 2);
        var prima = ass(s);
        var bozzaPiena = bozzaR(segr, n3.id(), null, t);
        assertErrore(bozzaPiena, 409, "TURNO_PIENO");
        assertThat(json(bozzaPiena)).containsEntry("lezioneId", t);
        assertErrore(proponiR(segr, n3.id(), List.of(t), null, null), 409, "TURNO_PIENO");
        assertThat(ass(s)).isEqualTo(prima);
        assertThat(stato(n3.id())).isEqualTo("IN_GRADUATORIA");
        assertThat(num(rigaCorso(s.camp, s.corso).get("postiPerINuovi"))).as("i posti per i nuovi restano quelli della campagna").isEqualTo(2);
        assertThat(num(grad(s.camp, s.corso).get("postiPerINuovi"))).isEqualTo(2);
        // l'iscrizione dal piano vasca non e limitata dai posti della campagna: i posti tenuti (2) contano, restano 2 dei 4 del turno
        String p1 = persona("Dalpianouno"), p2 = persona("Dalpianodue"), p3 = persona("Dalpianotre");
        creato(segr.post("/api/lezioni/" + t + "/iscritti", js(m("personaId", p1, "dal", s.st.dal().toString()))));
        creato(segr.post("/api/lezioni/" + t + "/iscritti", js(m("personaId", p2, "dal", s.st.dal().toString()))));
        assertThat(iscrittoIl(t, p1, s.st.dal())).isNotNull();
        assertThat(iscrittoIl(t, p2, s.st.dal())).isNotNull();
        assertErrore(segr.post("/api/lezioni/" + t + "/iscritti", js(m("personaId", p3, "dal", s.st.dal().toString()))), 409, "TURNO_PIENO");
        assertThat(trn(ass(s), t)).containsEntry("occupati", 4).containsEntry("liberi", -2);
        assertThat(n4.id()).isNotNull();
    }

    @Test
    void sottoGliOccupatiServeLaConfermaEsplicitaENessunoPerdeIlPosto() throws Exception {
        var s = scena(null, 6);
        String t = s.t.getFirst();
        for (int i = 0; i < 3; i++) iscrivi(t, persona("Continua" + i), s.st.dal());
        var prima = ass(s);
        for (Boolean conferma : new Boolean[] {null, false}) {
            var r = postiR(coord, s.camp, t, 2, conferma);
            assertErrore(r, 409, "POSTI_SOTTO_OCCUPATI");
            assertThat(num(json(r).get("occupati"))).isEqualTo(3);
            assertThat(String.valueOf(json(r).get("detail"))).contains("occupati 3 posti");
        }
        assertThat(ass(s)).as("il 409 non salva niente").isEqualTo(prima);
        assertThat(trn(ass(s), t)).containsEntry("postiCambiati", false).containsEntry("postiCampagna", 6);
        var a = ok(postiR(coord, s.camp, t, 2, true));
        assertThat(trn(a, t)).containsEntry("postiCampagna", 2).containsEntry("tenuti", 4).containsEntry("postiCambiati", true).containsEntry("liberi", -1).containsEntry("continuano", 3);
        assertThat(elenco(elencoIscritti(t, s.st.dal()).get("iscritti"))).as("nessuno perde il posto").hasSize(3);
        // posti = occupati: nessuna conferma
        var b = ok(postiR(coord, s.camp, t, 3, null));
        assertThat(trn(b, t)).containsEntry("postiCampagna", 3).containsEntry("liberi", 0).containsEntry("tenuti", 3);
    }

    @Test
    void nullOIPostiDelTurnoTolgonoLaRigaEZeroPostiBloccanoLeBozze() throws Exception {
        var s = scena(null, 5);
        String t = s.t.getFirst();
        posti(s.camp, t, 3);
        assertThat(trn(ass(s), t)).containsEntry("postiCambiati", true);
        var tolta = ok(postiR(coord, s.camp, t, null, null));
        assertThat(trn(tolta, t)).containsEntry("postiCambiati", false).containsEntry("postiCampagna", 5).containsEntry("tenuti", 0).containsEntry("liberi", 5);
        posti(s.camp, t, 2);
        var uguale = ok(postiR(coord, s.camp, t, 5, null));
        assertThat(trn(uguale, t)).as("uguale ai posti del turno: la riga si toglie").containsEntry("postiCambiati", false).containsEntry("tenuti", 0);
        var zero = posti(s.camp, t, 0);
        assertThat(trn(zero, t)).containsEntry("postiCampagna", 0).containsEntry("tenuti", 5).containsEntry("liberi", 0);
        Rq n = nuova(s, "Nessunposto", 1);
        assertErrore(bozzaR(segr, n.id(), null, t), 409, "TURNO_PIENO");
        assertThat(riga(bozzaSopra(n.id(), t), n.persona())).containsEntry("bozzaCompleta", true);
    }

    @Test
    void ipostiDellaCampagnaFuoriDalleRegoleDanno400() throws Exception {
        var st = stagioni(2);
        Stg cur = st[0], prec = st[1];
        String corso = corso("Corso posti"), altro = corso("Corso non in campagna");
        String t = turno(corso, cur, 6), tIlimitato = turno(corso, cur, null), tAltro = turno(altro, cur, 6), tFuori = turno(corso, prec, 6);
        String camp = (String) campagna(cur, null, corso).get("id");
        criteri(camp);
        apri(camp);
        var prima = ass(segr, camp, corso);
        assertErrore(postiR(coord, camp, t, 7, null), 400, null);
        assertErrore(postiR(coord, camp, t, -1, null), 400, null);
        assertErrore(postiR(coord, camp, tAltro, 2, null), 400, null);
        assertErrore(postiR(coord, camp, tFuori, 2, null), 400, null);
        assertThat(ass(segr, camp, corso)).as("un 400 non salva niente").isEqualTo(prima);
        // un turno senza limite accetta un limite della campagna, ma non ha posti «tenuti»
        var a = ok(postiR(coord, camp, tIlimitato, 3, null));
        assertThat(trn(a, tIlimitato).get("postiTurno")).isNull();
        assertThat(trn(a, tIlimitato)).containsEntry("postiCampagna", 3).containsEntry("tenuti", 0).containsEntry("liberi", 3);
    }

    @Test
    void ipostiDellaCampagnaSiCambianoAncheInBozza() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso posti bozza");
        String t = turno(corso, st, 6);
        String camp = (String) campagna(st, null, corso).get("id");
        var a = ok(postiR(coord, camp, t, 4, null));
        assertThat(a).containsEntry("statoCampagna", "BOZZA");
        assertThat(trn(a, t)).containsEntry("postiCampagna", 4).containsEntry("tenuti", 2);
        assertThat(num(rigaCorso(camp, corso).get("postiPerINuovi"))).isEqualTo(4);
    }

    @Test
    void ilLimiteDellaCampagnaValeAnchePerIscrivereUnaRiconfermaAccettataEIlSoprannumeroSiConferma() throws Exception {
        var s = scena(null, null, 3);
        String origine = s.t.get(0), t = s.t.get(1);
        iscrivi(t, persona("Continua"), s.st.dal());
        Rq r = riconfermaAccettataSenzaTurno(s, origine, "Accettata", "Provagradua");
        posti(s.camp, t, 1);
        var prima = rich(r.id());
        var piena = segr.post("/api/campagne/richieste/" + r.id() + "/iscrivi", corpoIscrivi(false, t));
        assertErrore(piena, 409, null);
        assertThat(rich(r.id())).as("un 409 non salva niente").isEqualTo(prima);
        assertThat(iscrittoIl(t, r.persona(), s.st.dal())).isNull();
        var fatta = ok(segr.post("/api/campagne/richieste/" + r.id() + "/iscrivi", corpoIscrivi(true, t)));
        assertThat(fatta).containsEntry("stato", "ISCRITTA");
        assertThat(iscrittoIl(t, r.persona(), s.st.dal())).isNotNull();
    }

    @Test
    void ilTurnoBreveDellaRichiestaDiceIPostiDellaCampagnaEQuelliDelTurno() throws Exception {
        var s = scena(null, 8);
        String t = s.t.getFirst();
        Rq r = riconferma(s, t, "Riconfermata", "Provagradua");
        aVoce(s.camp, r.id());
        posti(s.camp, t, 6);
        var turni = elenco(ok(segr.get("/api/campagne/richieste/" + r.id() + "/iscrizione")).get("turni"));
        var x = turni.stream().filter(y -> t.equals(y.get("lezioneId"))).findFirst().orElseThrow();
        assertThat(x).containsEntry("posti", 6).containsEntry("postiTurno", 8);
    }

    // ═══ Proposta, rinuncia, annullo ════════════════════════════════════════════════════════════════════════════

    @Test
    void proponiUnTurnoSuUnaNuovaConBozzaLaSostituisceEResta1SolaPropostaCheOccupa() throws Exception {
        var s = scena(null, 4, 4);
        String t1 = s.t.get(0), t2 = s.t.get(1);
        Rq n = nuova(s, "Conbozza", 1);
        bozza(n.id(), t1);
        proponiAVoce(n.id(), null, t2);
        var a = ass(s);
        var r = riga(a, n.persona());
        assertThat(mappa(r.get("proposta"))).containsEntry("stato", "APERTA");
        assertThat(turniProposta(r)).containsExactly(t2);
        assertThat(trn(a, t1)).containsEntry("bozze", 0).containsEntry("occupati", 0).containsEntry("liberi", 4);
        assertThat(trn(a, t2)).containsEntry("proposte", 1).containsEntry("bozze", 0).containsEntry("occupati", 1);
        var proposte = elenco(rich(n.id()).get("proposte"));
        assertThat(proposte.stream().filter(p -> "BOZZA".equals(p.get("stato")))).isEmpty();
        assertThat(proposte.stream().filter(p -> "APERTA".equals(p.get("stato")))).hasSize(1);
    }

    @Test
    void laRinunciaDaInGraduatoriaConBozzaLaTogliEIlPostoSiLibera() throws Exception {
        var s = scena(null, 2);
        String t = s.t.getFirst();
        Rq n = nuova(s, "Rinuncia", 1);
        bozza(n.id(), t);
        assertThat(trn(ass(s), t)).containsEntry("occupati", 1).containsEntry("liberi", 1);
        assertThat(rinuncia(n.id())).containsEntry("stato", "RINUNCIATA");
        var a = ass(s);
        assertThat(trn(a, t)).containsEntry("occupati", 0).containsEntry("bozze", 0).containsEntry("liberi", 2);
        assertThat(haRiga(a, n.persona())).isFalse();
        assertThat(elenco(rich(n.id()).get("proposte")).stream().filter(p -> "BOZZA".equals(p.get("stato")))).isEmpty();
    }

    @Test
    void annullareUnaNuovaConBozzaLaTogliEIlPostoSiLibera() throws Exception {
        var s = scena(null, 2);
        String t = s.t.getFirst();
        Rq n = nuova(s, "Annullo", 1);
        bozza(n.id(), t);
        assertThat(annullaR(n.id()).statusCode()).isEqualTo(200);
        var a = ass(s);
        assertThat(trn(a, t)).containsEntry("occupati", 0).containsEntry("bozze", 0).containsEntry("liberi", 2);
        assertThat(haRiga(a, n.persona())).isFalse();
        assertThat(stato(n.id())).isEqualTo("ANNULLATA");
        assertThat(elenco(rich(n.id()).get("proposte")).stream().filter(p -> "BOZZA".equals(p.get("stato")))).isEmpty();
    }

    // ═══ Bozze nel piano vasca ══════════════════════════════════════════════════════════════════════════════════

    @Test
    void unaBozzaComparisceTraIPostiTenutiDelTurnoNelPianoENegliIscritti() throws Exception {
        var s = scena(null, 3);
        String t = s.t.getFirst();
        LocalDate g = s.st.dal();
        Rq n = nuova(s, "Conbozza", 1);
        assertThat(postiTenuti(t, g)).isZero();
        assertThat(postiTenutiNelPiano(t, g)).isZero();
        bozza(n.id(), t);
        assertThat(postiTenuti(t, g)).isEqualTo(1);
        assertThat(postiTenutiNelPiano(t, g)).isEqualTo(1);
        togliBozza(n.id());
        assertThat(postiTenuti(t, g)).isZero();
        assertThat(postiTenutiNelPiano(t, g)).isZero();
    }

    // ═══ Permessi ═══════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void unIstruttoreNonEntraInNessunaAzioneDellaGriglia() throws Exception {
        var s = scena(null, 4);
        String t = s.t.getFirst();
        Rq n = nuova(s, "Nonperistruttori", 1);
        bozza(n.id(), t);
        var prima = ass(s);
        assert403(staff.get("/api/campagne/" + s.camp + "/assegnazione?corso=" + s.corso));
        assert403(bozzaR(staff, n.id(), null, t));
        assert403(togliBozzaR(staff, n.id()));
        assert403(postiR(staff, s.camp, t, 2, null));
        assertThat(ass(s)).as("un 403 non salva niente").isEqualTo(prima);
    }

    @Test
    void conIscrizioniSenzaCampagneSiLeggeEIsiAssegnaMaNonSiCambianoIPostiDellaCampagna() throws Exception {
        var s = scena(null, 4);
        String t = s.t.getFirst();
        Rq n = nuova(s, "Peristruttori", 1), m2 = nuova(s, "Peristruttori2", 2);
        senzaPermesso("SEGRETERIA", "CAMPAGNE", () -> {
            var s2 = come("segreteria@demo.leone");
            var a = ass(s2, s.camp, s.corso);
            assertThat(a).containsEntry("modificabile", true).containsEntry("postiModificabili", false);
            assert403(postiR(s2, s.camp, t, 2, null));
            assertThat(bozzaR(s2, n.id(), null, t).statusCode()).isEqualTo(200);
            assertThat(togliBozzaR(s2, n.id()).statusCode()).isEqualTo(200);
            assertThat(bozzaR(s2, m2.id(), null, t).statusCode()).isEqualTo(200);
        });
        assertThat(trn(ass(s), t)).containsEntry("postiCambiati", false);
    }

    @Test
    void conCampagneSenzaIscrizioniSiLeggeESiCambianoIPostiMaNonSiAssegna() throws Exception {
        var s = scena(null, 4);
        String t = s.t.getFirst();
        Rq n = nuova(s, "Percoordinatore", 1);
        bozza(n.id(), t);
        senzaPermesso("COORDINATORE", "ISCRIZIONI", () -> {
            var c2 = come("coordinatore@demo.leone");
            var a = ass(c2, s.camp, s.corso);
            assertThat(a).containsEntry("modificabile", false).containsEntry("postiModificabili", true);
            assertThat(c2.get("/api/campagne/" + s.camp + "/assegnazione?corso=" + s.corso).statusCode()).isEqualTo(200);
            assertThat(postiR(c2, s.camp, t, 3, null).statusCode()).isEqualTo(200);
            assert403(bozzaR(c2, n.id(), null, t));
            assert403(togliBozzaR(c2, n.id()));
        });
        var dopo = ass(s);
        assertThat(trn(dopo, t)).containsEntry("postiCampagna", 3);
        assertThat(mappa(riga(dopo, n.persona()).get("proposta"))).as("la bozza e rimasta").containsEntry("stato", "BOZZA");
    }

    @Test
    void unaCampagnaDiUnAltroImpiantoDa403SuGrigliaBozzeEPosti() throws Exception {
        var st = stagioni(1)[0];
        String altroImpianto = UUID.randomUUID().toString(), corsoAltro = UUID.randomUUID().toString(), x = sfx();
        db.update("insert into impianto (id, sede_id, disciplina_id, nome) values (?::uuid, ?::uuid, ?::uuid, ?)", altroImpianto, SEDE, DISCIPLINA, "Altro impianto " + x);
        db.update("insert into corso (id, impianto_id, nome, tipo) values (?::uuid, ?::uuid, ?, 'SCUOLA_NUOTO')", corsoAltro, altroImpianto, "Corso altrove " + x);
        String camp = null;
        try {
            camp = creaId(admin, "/api/campagne", js(m("nome", "Altrove " + x, "impiantoId", altroImpianto, "stagioneId", st.id(), "corsi", List.of(corsoAltro))));
            assertThat(admin.post("/api/campagne/" + camp + "/apri", "{}").statusCode()).isEqualTo(200);
            String p = persona("Altrove");
            String id = (String) creato(admin.post("/api/campagne/" + camp + "/richieste", js(nuovaIn(p, corsoAltro)))).get("id");
            String turnoFinto = UUID.randomUUID().toString();
            assertThat(admin.get("/api/campagne/" + camp + "/assegnazione?corso=" + corsoAltro).statusCode()).as("l'admin la legge").isEqualTo(200);
            for (ClientApi c : List.of(coord, segr)) {
                assert403(c.get("/api/campagne/" + camp + "/assegnazione?corso=" + corsoAltro));
                assert403(bozzaR(c, id, null, turnoFinto));
                assert403(togliBozzaR(c, id));
                assert403(postiR(c, camp, turnoFinto, 2, null));
            }
        } finally {
            try {
                if (camp != null) db.update("delete from campagna where id = ?::uuid", UUID.fromString(camp));
                db.update("delete from corso where impianto_id = ?::uuid", UUID.fromString(altroImpianto));
                db.update("delete from impianto where id = ?::uuid", UUID.fromString(altroImpianto));
            } catch (Exception pulizia) {
                // pulizia al meglio: l'impianto di prova ha un nome che dice cos'e
            }
        }
    }
}
