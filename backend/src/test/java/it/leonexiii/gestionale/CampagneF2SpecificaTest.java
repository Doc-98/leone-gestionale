package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import it.leonexiii.gestionale.campagne.ScadenzeCampagne;
import java.net.URLEncoder;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Campagne di iscrizione, fase 2 (ADR 0026, sezione 6a), scritte dalla specifica (brief, contratto dell'API, ADR) e non
 * dall'implementazione: graduatoria a categorie, codice di domanda, chiusura delle precedenze e fotografia, richieste nuove
 * registrate per conto della famiglia, proposta di un turno, rifiuto del turno, rientro tra le nuove, posti per i nuovi,
 * ricevuta in PDF e permessi.
 *
 * Isolamento (come in {@code CampagneF1SpecificaTest}): ogni test crea la sua stagione (anno lontano e casuale; con le
 * precedenti quando servono), i suoi corsi e i suoi turni (validi solo dentro la loro stagione e sulla vasca piccola), le
 * sue persone inventate e la sua campagna. I permessi si tolgono solo con l'API dei ruoli e si rimettono; i gruppi creati
 * si eliminano; la campagna demo non si tocca; l'orologio torna vero dopo ogni test. Niente casualita che faccia fallire
 * a caso: l'ordine di arrivo e sempre esplicito, e quando l'ora e ferma non si conta sull'ordine «adesso».
 */
@SuppressWarnings("unchecked")
class CampagneF2SpecificaTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String VASCA_PICCOLA = "00000000-0000-0000-0000-0000000000c2";
    static final String SEDE = "00000000-0000-0000-0000-0000000000a1";
    static final String DISCIPLINA = "00000000-0000-0000-0000-0000000000d1";
    static final ZoneId ROMA = ZoneId.of("Europe/Rome");
    static final Random CASO = new Random();
    static final AtomicInteger ORARIO = new AtomicInteger(CASO.nextInt(64));
    static final Map<String, String> NOMI_CORSI = new java.util.concurrent.ConcurrentHashMap<>();
    static final ObjectMapper OM = new ObjectMapper();
    static final String ALFABETO = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    static final DateTimeFormatter GG_MM = DateTimeFormatter.ofPattern("dd/MM");
    static final DateTimeFormatter GG_MM_AAAA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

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

    /** Una mappa ordinata da coppie chiave, valore (i valori possono essere null). */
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
        assertThat(String.valueOf(valore)).isEqualTo(atteso.toString());
    }

    private static int num(Object o) { return ((Number) o).intValue(); }

    /** L'istante di un giorno e un'ora di Roma, come testo ISO per i corpi JSON. */
    private static String qd(LocalDate d, int ora, int minuti) {
        return ZonedDateTime.of(d, LocalTime.of(ora, minuti), ROMA).toInstant().toString();
    }

    /** Arrivato «giorniFa» giorni fa all'ora indicata (ora di Roma), con l'orologio vero. */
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

    // ── Stagioni, periodi, corsi, turni, persone, iscrizioni ──────────────────────────────────────────────────

    private record Stg(String id, LocalDate dal, LocalDate al) {}

    /**
     * {@code n} stagioni consecutive in un anno lontano e casuale: la prima e la corrente, poi la precedente, poi quella di due
     * anni prima. Ciascuna dura 364 giorni; mai un 1° settembre di mercoledi (le fasce della demo hanno quel giorno a 5 corsie).
     * Il nome sta entro i 20 caratteri.
     */
    private Stg[] stagioni(int n) throws Exception {
        for (int tentativo = 0; tentativo < 80; tentativo++) {
            int anno = 2100 + CASO.nextInt(5800); // CAMBIATO (backend): da 2100, per non toccare gli anni fissi di altri test (es. 2051/52 del listino)
            boolean mercoledi = false;
            for (int k = 0; k < n; k++) if (LocalDate.of(anno - k, 9, 1).getDayOfWeek() == DayOfWeek.WEDNESDAY) mercoledi = true;
            if (mercoledi) continue;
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

    private String periodo(Stg st, String nome, LocalDate dal, LocalDate al) throws Exception {
        return creaId(admin, "/api/stagioni/" + st.id() + "/periodi", js(m("nome", nome, "dal", dal.toString(), "al", al.toString())));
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

    private void esito(String turno, String persona, String esito) throws Exception {
        ok(coord.put("/api/livelli/turni/" + turno + "/esiti", js(m("esiti", List.of(m("personaId", persona, "esito", esito))))));
    }

    /** Un turno valido solo dentro la stagione, sulla vasca piccola, in un orario sempre diverso. */
    private String turno(String corso, Stg st, Integer posti) throws Exception { return turnoDal(corso, st.dal(), st.al(), posti); }

    private String turnoDal(String corso, LocalDate dal, LocalDate al, Integer posti) throws Exception {
        int n = ORARIO.getAndIncrement();
        String ora = String.format("%02d:%02d", 6 + (n / 4) % 16, (n % 4) * 15);
        Map<String, Object> corpo = m("giornoSettimana", dal.getDayOfWeek().getValue(), "inizio", ora, "fine", LocalTime.parse(ora).plusMinutes(10).toString(),
            "validaDal", dal.toString(), "validaAl", al.toString(), "spazi", List.of(VASCA_PICCOLA));
        if (posti != null) corpo.put("posti", posti);
        return (String) mappa(crea(coord, "/api/corsi/" + corso + "/lezioni", js(corpo)).get("valore")).get("id");
    }

    private String persona(String nome) throws Exception { return persona(nome, "Provagradua"); }

    private String persona(String nome, String cognome) throws Exception {
        return creaId(segr, "/api/clienti", js(m("nome", nome, "cognome", cognome, "dataNascita", "2016-05-01")));
    }

    private String iscrivi(String turno, String persona, LocalDate dal, LocalDate al) throws Exception {
        String id = (String) crea(segr, "/api/lezioni/" + turno + "/iscritti", js(m("personaId", persona, "dal", dal.toString()))).get("iscrizioneId");
        if (al != null) {
            var r = segr.post("/api/iscrizioni/" + id + "/termina", js(m("al", al.toString())));
            assertThat(r.statusCode()).as(r.body()).isBetween(200, 299);
        }
        return id;
    }

    private String iscriviOggiMenoTrenta(String turno, String persona) throws Exception { return iscrivi(turno, persona, oggi().minusDays(30), null); }

    private void conEmail(String persona, String email) throws Exception {
        assertThat(segr.put("/api/clienti/" + persona + "/contatti", js(m("email", email))).statusCode()).isEqualTo(200);
    }

    /** Un tutore (con email) per la persona: la sua persona-id. */
    private String tutoreDi(String figlio) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", js(m("nome", "Tutrice", "cognome", "Provatutore", "email", "t" + sfx() + "@example.org", "relazione", "MADRE", "comunicazioni", true)));
        var scheda = ok(segr.get("/api/clienti/" + figlio));
        return (String) elenco(mappa(scheda.get("famiglia")).get("tutori")).getFirst().get("personaId");
    }

    private void legaTutore(String tutore, String figlio) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", js(m("tutoreId", tutore, "relazione", "MADRE")));
    }

    private record Grp(String id, String nome) {}

    private Grp gruppo(int giorniPerRispondere, boolean dichiarabile) throws Exception {
        String nome = "Gruppo prova " + sfx();
        Map<String, Object> c = m("nome", nome, "giorniPerRispondere", giorniPerRispondere, "dichiarabile", dichiarabile);
        if (dichiarabile) c.put("fraseDichiarazione", "Faccio parte del gruppo di prova");
        return new Grp(creaId(admin, "/api/gruppi", js(c)), nome);
    }

    private void eliminaGruppi(Grp... gruppi) {
        for (Grp g : gruppi) {
            try {
                admin.delete("/api/gruppi/" + g.id() + "?pesante=true"); // CAMBIATO (backend): un gruppo con persone si elimina solo con «pesante»
            } catch (Exception ignorata) {
                // pulizia al meglio
            }
        }
    }

    // ── Campagne ──────────────────────────────────────────────────────────────────────────────────────────────

    private static String prefisso() { return "T" + sfx().substring(0, 5).toUpperCase(); }

    private Map<String, Object> campagna(Stg st, String periodoId, Map<String, Object> extra, String... corsi) throws Exception {
        Map<String, Object> c = m("nome", "Campagna " + sfx(), "impiantoId", IMPIANTO, "stagioneId", st.id(), "periodoId", periodoId, "corsi", List.of(corsi),
            "durataRiconferma", 7, "durataNuova", 3, "scadenzaAutomatica", true, "rifiutoTurno", "RESTA", "fratelliStessoTurno", true, "prefisso", prefisso());
        if (extra != null) c.putAll(extra);
        return creato(coord.post("/api/campagne", js(c)));
    }

    private Map<String, Object> campagnaGet(String id) throws Exception { return ok(coord.get("/api/campagne/" + id)); }

    private Map<String, Object> apri(String id) throws Exception { return ok(coord.post("/api/campagne/" + id + "/apri", "{}")); }

    private Map<String, Object> rigaCorso(String camp, String corso) throws Exception {
        return elenco(campagnaGet(camp).get("corsi")).stream().filter(c -> corso.equals(c.get("corsoId"))).findFirst().orElseThrow();
    }

    /** Il corpo di un PUT della campagna com'e adesso, con le modifiche indicate. */
    private String corpoPut(String camp, Map<String, Object> modifiche) throws Exception {
        var c = campagnaGet(camp);
        Map<String, Object> corpo = m("nome", c.get("nome"), "impiantoId", c.get("impiantoId"), "stagioneId", c.get("stagioneId"), "periodoId", c.get("periodoId"),
            "corsi", elenco(c.get("corsi")).stream().map(x -> x.get("corsoId")).toList(), "dataRiferimento", c.get("dataRiferimento"),
            "durataRiconferma", c.get("durataRiconferma"), "durataNuova", c.get("durataNuova"), "durataScorrimento", c.get("durataScorrimento"),
            "scadenzaAutomatica", c.get("scadenzaAutomatica"), "rifiutoTurno", c.get("rifiutoTurno"), "fratelliStessoTurno", c.get("fratelliStessoTurno"),
            "prefisso", c.get("prefisso"), "raccoltaDal", c.get("raccoltaDal"), "chiusuraPrecedenze", c.get("chiusuraPrecedenze"));
        corpo.putAll(modifiche);
        return js(corpo);
    }

    /** I criteri della campagna (coordinatore): «FREQUENTAVA», «FRATELLO», «GRUPPO:<id>», in ordine. */
    private HttpResponse<String> criteriR(ClientApi c, String camp, String... voci) throws Exception {
        List<Map<String, Object>> l = new ArrayList<>();
        for (String v : voci) l.add(v.startsWith("GRUPPO:") ? m("tipo", "GRUPPO", "gruppoId", v.substring(7)) : m("tipo", v, "gruppoId", null));
        return c.put("/api/campagne/" + camp + "/criteri", js(l));
    }

    private List<Map<String, Object>> criteri(String camp, String... voci) throws Exception {
        var r = criteriR(coord, camp, voci);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return mappe(r);
    }

    private List<Map<String, Object>> criteriDi(String camp) throws Exception { return mappe(coord.get("/api/campagne/" + camp + "/criteri")); }

    // ── Una scena: stagione, un corso con un turno, campagna aperta con i criteri ─────────────────────────────

    private final class Sn {
        Stg st;
        String corso, turno, camp;
    }

    private Sn sn(Integer posti, Map<String, Object> extra, String... voci) throws Exception {
        Sn s = new Sn();
        s.st = stagioni(1)[0];
        s.corso = corso("Corso prova");
        s.turno = turno(s.corso, s.st, posti);
        s.camp = (String) campagna(s.st, null, extra, s.corso).get("id");
        criteri(s.camp, voci.length == 0 ? new String[] {"FREQUENTAVA"} : voci);
        apri(s.camp);
        return s;
    }

    // ── Richieste ─────────────────────────────────────────────────────────────────────────────────────────────

    private List<Map<String, Object>> righe(String camp) throws Exception { return mappe(coord.get("/api/campagne/" + camp + "/richieste")); }

    private Map<String, Object> rich(String id) throws Exception { return ok(coord.get("/api/campagne/richieste/" + id)); }

    private String stato(String id) throws Exception { return (String) rich(id).get("stato"); }

    private List<Map<String, Object>> storico(String id) throws Exception { return elenco(rich(id).get("storico")); }

    private Map<String, Object> ultimoEvento(String id) throws Exception { return storico(id).getFirst(); }

    private long quanti(String id, String tipoEvento) throws Exception { return storico(id).stream().filter(e -> tipoEvento.equals(e.get("tipo"))).count(); }

    private String statoUltimaProposta(String id) throws Exception { return (String) mappa(elenco(rich(id).get("proposte")).getFirst()).get("stato"); }

    /** Una richiesta com'e: per controllare che un'azione fallita non abbia salvato niente. */
    private record Foto(String stato, int eventi, int proposte, String scadeIl, String arrivataIl, int volte, int preferenze) {}

    private Foto foto(String id) throws Exception {
        var r = rich(id);
        return new Foto((String) r.get("stato"), elenco(r.get("storico")).size(), elenco(r.get("proposte")).size(), (String) r.get("scadeIl"), (String) r.get("arrivataIl"),
            num(r.get("volte")), elenco(r.get("preferenze")).size());
    }

    private Map<String, Object> nuovaIn(String persona, String corso) {
        return m("persona", m("personaId", persona), "richiedenteId", null, "corsoId", corso, "volte", 1, "preferenze", List.of(), "qualsiasiTurno", true,
            "stessoTurnoDi", null, "gruppi", List.of(), "canale", "SPORTELLO", "arrivataIl", null, "nota", null, "confermaPeggiorano", null);
    }

    private HttpResponse<String> regR(ClientApi c, String camp, Map<String, Object> in) throws Exception {
        return c.post("/api/campagne/" + camp + "/richieste", js(in));
    }

    private Map<String, Object> reg(String camp, Map<String, Object> in) throws Exception { return creato(regR(segr, camp, in)); }

    /** Registra una nuova arrivata in un istante preciso (con la nota che il passato richiede). */
    private Map<String, Object> regA(String camp, String corso, String persona, String arrivataIl) throws Exception {
        var in = nuovaIn(persona, corso);
        if (arrivataIl != null) {
            in.put("arrivataIl", arrivataIl);
            in.put("nota", "Email letta il giorno dopo");
        }
        return reg(camp, in);
    }

    private HttpResponse<String> anteprimaR(ClientApi c, String camp, Map<String, Object> in) throws Exception {
        return c.post("/api/campagne/" + camp + "/richieste/anteprima", js(in));
    }

    private Map<String, Object> grad(String camp, String corso) throws Exception { return ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + corso)); }

    private static List<Map<String, Object>> righeG(Map<String, Object> g) { return elenco(g.get("righe")); }

    private static List<String> ordine(Map<String, Object> g) { return righeG(g).stream().map(r -> (String) r.get("personaId")).toList(); }

    private static Map<String, Object> rg(Map<String, Object> g, String persona) {
        return righeG(g).stream().filter(r -> persona.equals(r.get("personaId"))).findFirst().orElseThrow(() -> new AssertionError("la persona non e tra le righe: " + persona));
    }

    private static String tipoCat(Map<String, Object> g, String persona) { return (String) mappa(rg(g, persona).get("categoria")).get("tipo"); }

    private static int indiceCat(Map<String, Object> g, String persona) { return num(mappa(rg(g, persona).get("categoria")).get("indice")); }

    private static int pos(Map<String, Object> g, String persona) { return num(rg(g, persona).get("posizione")); }

    private static List<Integer> posizioni(Map<String, Object> g) { return righeG(g).stream().map(r -> num(r.get("posizione"))).toList(); }

    private static Map<String, Integer> posizioniPerPersona(Map<String, Object> g) {
        Map<String, Integer> r = new LinkedHashMap<>();
        for (var x : righeG(g)) r.put((String) x.get("personaId"), num(x.get("posizione")));
        return r;
    }

    // ── Azioni sulle richieste ────────────────────────────────────────────────────────────────────────────────

    private HttpResponse<String> proponiR(ClientApi c, String id, List<String> turni, String scadeIl, String modo, Map<String, Object> extra) throws Exception {
        Map<String, Object> corpo = m("turni", turni, "scadeIl", scadeIl, "modo", modo);
        if ("A_VOCE".equals(modo)) corpo.put("canale", "TELEFONO");
        if (extra != null) corpo.putAll(extra);
        return c.post("/api/campagne/richieste/" + id + "/proposta", js(corpo));
    }

    private Map<String, Object> proponiAVoce(String id, String scadeIl, String... turni) throws Exception {
        return ok(proponiR(segr, id, List.of(turni), scadeIl, "A_VOCE", null));
    }

    private HttpResponse<String> risposta(ClientApi c, String id, String esito, String giorno, String nota, Map<String, Object> extra) throws Exception {
        Map<String, Object> corpo = m("esito", esito, "canale", "SPORTELLO", "giorno", giorno, "nota", nota);
        if (extra != null) corpo.putAll(extra);
        return c.post("/api/campagne/richieste/" + id + "/risposta", js(corpo));
    }

    private Map<String, Object> conferma(String id) throws Exception { return ok(risposta(segr, id, "CONFERMA", null, null, null)); }

    private Map<String, Object> rinuncia(String id) throws Exception { return ok(risposta(segr, id, "RINUNCIA", null, null, null)); }

    private static Map<String, Object> iscriviIn(String... turni) {
        return m("iscrivi", m("turni", List.of(turni), "soprannumero", false, "abbonamento", null));
    }

    private HttpResponse<String> annullaR(String id, String motivo) throws Exception { return segr.post("/api/campagne/richieste/" + id + "/annulla", js(m("motivo", motivo))); }

    private HttpResponse<String> ripristina(String id, String scadeIl) throws Exception {
        return segr.post("/api/campagne/richieste/" + id + "/ripristina", js(m("scadeIl", scadeIl)));
    }

    private static String voce(String iscrizione, String corso) { return js(m("iscrizioneId", iscrizione, "corsoId", corso)); }

    private Map<String, Object> prepara(String camp, String... voci) throws Exception {
        return ok(coord.post("/api/campagne/" + camp + "/riconferme", "{\"voci\":[" + String.join(",", voci) + "]}"));
    }

    private HttpResponse<String> avvisata(String id) throws Exception { return segr.post("/api/campagne/richieste/" + id + "/avvisata", js(m("canale", "TELEFONO"))); }

    private Map<String, Object> aVoceRiconferma(String camp, String scadeIl, String... richieste) throws Exception {
        return ok(segr.post("/api/campagne/" + camp + "/proposte/invio", js(m("richieste", List.of(richieste), "scadeIl", scadeIl, "modo", "A_VOCE", "canale", "TELEFONO"))));
    }

    // ── La scena della chiusura delle precedenze: C tra tre giorni, ora ferma tre giorni dopo C ───────────────

    private final class Fo {
        Sn s;
        LocalDate c;
        final List<String> p = new ArrayList<>();
        final List<String> r = new ArrayList<>();
    }

    /** Campagna con la chiusura delle precedenze C = oggi + 3, l'orologio fermo a C + 3 alle 12:00 e {@code n} nuove arrivate prima di C, in ordine. */
    private Fo scenaChiusura(int n, String... voci) throws Exception {
        Fo f = new Fo();
        f.c = oggi().plusDays(3);
        f.s = sn(null, m("chiusuraPrecedenze", f.c.toString()), voci);
        orologio.alle(f.c.plusDays(3) + "T12:00");
        for (int i = 0; i < n; i++) {
            String p = persona("Fotografata" + i);
            f.p.add(p);
            f.r.add((String) regA(f.s.camp, f.s.corso, p, qd(f.c.minusDays(2), 8 + i, 0)).get("id"));
        }
        return f;
    }

    // ═══ Ordine della graduatoria ═══════════════════════════════════════════════════════════════════════════════

    @Test
    void leRigheSiOrdinanoPerCategoriaPoiPerArrivoConLeBandeEPosizioniSenzaBuchi() throws Exception {
        var st = stagioni(2);
        Stg cur = st[0], prec = st[1];
        String corsoPrec = corso("Corso di prima"), corso = corso("Corso nuovi");
        String tPrec = turno(corsoPrec, prec, null), tCur = turno(corso, cur, null);
        Grp g = gruppo(5, true);
        try {
            String pF = persona("Frequentante"), pX = persona("Iscrittox"), pB = persona("Fratellob"), pBG = persona("Fratellogruppo"), pG = persona("Gruppog");
            String pA1 = persona("Arrivouno"), pA2 = persona("Arrivodue");
            iscrivi(tPrec, pF, prec.dal(), prec.al());
            iscrivi(tCur, pX, cur.dal(), null);
            String tutore = tutoreDi(pX);
            legaTutore(tutore, pB);
            legaTutore(tutore, pBG);
            creaId(segr, "/api/clienti/" + pBG + "/gruppi", js(m("gruppoId", g.id())));
            creaId(segr, "/api/clienti/" + pG + "/gruppi", js(m("gruppoId", g.id())));
            String camp = (String) campagna(cur, null, null, corso).get("id");
            criteri(camp, "FREQUENTAVA", "FRATELLO", "GRUPPO:" + g.id());
            apri(camp);
            // l'arrivo piu vecchio e dell'ultima categoria: la categoria vince sull'arrivo
            regA(camp, corso, pA1, arr(10, 9));
            regA(camp, corso, pG, arr(9, 9));
            regA(camp, corso, pBG, arr(8, 9));
            regA(camp, corso, pB, arr(7, 9));
            regA(camp, corso, pF, arr(6, 9));
            regA(camp, corso, pA2, arr(5, 9));
            var gr = grad(camp, corso);
            assertThat(ordine(gr)).containsExactly(pF, pBG, pB, pG, pA1, pA2);
            assertThat(posizioni(gr)).containsExactly(1, 2, 3, 4, 5, 6);
            assertThat(gr).containsEntry("totale", 6).containsEntry("definitiva", false);
            assertThat(gr.get("precedenzeFotografateIl")).isNull();
            assertThat(gr.get("chiusuraPrecedenze")).isNull();
            assertThat(elenco(gr.get("fuori"))).isEmpty();
            assertThat(gr.get("postiPerINuovi")).isNull();
            var bande = elenco(gr.get("categorie"));
            assertThat(bande).extracting(b -> b.get("tipo")).containsExactly("FREQUENTAVA", "FRATELLO", "GRUPPO", "ARRIVO");
            assertThat(bande).extracting(b -> num(b.get("indice"))).containsExactly(1, 2, 3, 4);
            assertThat(bande).extracting(b -> b.get("nome")).containsExactly("Frequentava prima", "Fratello o sorella", g.nome(), "Ordine di arrivo");
            assertThat(bande).extracting(b -> num(b.get("quante"))).containsExactly(1, 2, 1, 2);
            assertThat(tipoCat(gr, pBG)).as("fratello e gruppo: vale il primo criterio").isEqualTo("FRATELLO");
            assertThat(indiceCat(gr, pBG)).isEqualTo(2);
            assertThat(tipoCat(gr, pA2)).isEqualTo("ARRIVO");
            assertThat(indiceCat(gr, pA2)).isEqualTo(4);
            String prefisso = (String) campagnaGet(camp).get("prefisso");
            for (var riga : righeG(gr)) {
                assertThat((String) riga.get("codice")).matches("^" + prefisso + "-[" + ALFABETO + "]{6}$");
                assertThat(riga.get("arrivataIl")).isNotNull();
                assertThat(riga).containsEntry("canale", "SPORTELLO").containsEntry("stato", "IN_GRADUATORIA").containsEntry("entroIPosti", true);
            }
            assertThat(mappa(rg(gr, pF).get("categoria")).get("motivo")).as("lo staff vede il motivo della categoria").isNotNull();
            // la lista delle richieste della campagna ha lo stesso codice e la stessa posizione
            for (var riga : righe(camp)) {
                var dellaGraduatoria = rg(gr, (String) riga.get("personaId"));
                assertThat(riga.get("codice")).isEqualTo(dellaGraduatoria.get("codice"));
                assertThat(num(riga.get("posizione"))).isEqualTo(num(dellaGraduatoria.get("posizione")));
            }
            assertThat(mappa(campagnaGet(camp).get("contatoriNuove"))).containsEntry("totale", 6).containsEntry("inGraduatoria", 6);
        } finally {
            eliminaGruppi(g);
        }
    }

    @Test
    void rinunciataStaFuoriAnnullataNonCompareScadutaHaPosizioneMaNonEntroIPosti() throws Exception {
        var s = sn(2, null);
        String p1 = persona("Scaduta"), p2 = persona("Rinunciata"), p3 = persona("Annullata"), p4 = persona("Dentrouno"), p7 = persona("Inproposta"), p5 = persona("Fuoriuno"), p6 = persona("Fuoridue");
        String r1 = (String) regA(s.camp, s.corso, p1, arr(10, 9)).get("id");
        String r2 = (String) regA(s.camp, s.corso, p2, arr(9, 9)).get("id");
        String r3 = (String) regA(s.camp, s.corso, p3, arr(8, 9)).get("id");
        regA(s.camp, s.corso, p4, arr(7, 9));
        String r7 = (String) regA(s.camp, s.corso, p7, arr(6, 9)).get("id");
        regA(s.camp, s.corso, p5, arr(5, 9));
        regA(s.camp, s.corso, p6, arr(4, 9));
        orologio.alle("2025-05-10T10:00");
        proponiAVoce(r1, "2025-05-12", s.turno);
        proponiAVoce(r7, "2025-05-20", s.turno);
        assertThat(rinuncia(r2)).containsEntry("stato", "RINUNCIATA");
        assertThat(annullaR(r3, "Registrata per errore").statusCode()).isEqualTo(200);
        orologio.alle("2025-05-13T00:05");
        assertThat(scadenze.scadiOggi()).isGreaterThanOrEqualTo(1);
        assertThat(stato(r1)).isEqualTo("SCADUTA");
        assertThat(stato(r7)).isEqualTo("PROPOSTA");
        var gr = grad(s.camp, s.corso);
        assertThat(ordine(gr)).containsExactly(p1, p4, p7, p5, p6);
        assertThat(posizioni(gr)).containsExactly(1, 2, 3, 4, 5);
        assertThat(num(gr.get("postiPerINuovi"))).isEqualTo(2);
        assertThat(righeG(gr)).extracting(r -> r.get("stato")).containsExactly("SCADUTA", "IN_GRADUATORIA", "PROPOSTA", "IN_GRADUATORIA", "IN_GRADUATORIA");
        assertThat(righeG(gr)).extracting(r -> r.get("entroIPosti")).as("la scaduta non conta per i posti: false e non occupa il posto")
            .containsExactly(false, true, true, false, false);
        assertThat(num(gr.get("totale"))).isEqualTo(5);
        var fuori = elenco(gr.get("fuori"));
        assertThat(fuori).extracting(r -> r.get("personaId")).containsExactly(p2);
        assertThat(fuori.getFirst().get("posizione")).isNull();
        assertThat(fuori.getFirst()).containsEntry("stato", "RINUNCIATA");
        assertThat(righeG(gr)).extracting(r -> r.get("personaId")).doesNotContain(p3);
        assertThat(fuori).extracting(r -> r.get("personaId")).doesNotContain(p3);
        assertThat(righeG(gr).getFirst().get("scadeIl")).isNotNull();
    }

    // ═══ «Frequentava prima» ════════════════════════════════════════════════════════════════════════════════════

    @Test
    void frequentavaPrimaSenzaPeriodoContaLaStagionePrecedenteNonQuelladiDueAnniPrima() throws Exception {
        var st = stagioni(3);
        Stg cur = st[0], prec = st[1], prec2 = st[2];
        String corsoV = corso("Corso storico"), corso = corso("Corso nuovi");
        String t1 = turno(corsoV, prec, null), t2 = turno(corsoV, prec2, null);
        turno(corso, cur, null);
        String pA = persona("Dellaprecedente"), pB = persona("Duestagionifa"), pC = persona("Maiiscritto");
        iscrivi(t1, pA, prec.dal(), prec.al());
        iscrivi(t2, pB, prec2.dal(), prec2.al());
        String camp = (String) campagna(cur, null, null, corso).get("id");
        criteri(camp, "FREQUENTAVA");
        apri(camp);
        regA(camp, corso, pC, arr(10, 9));
        regA(camp, corso, pB, arr(9, 9));
        regA(camp, corso, pA, arr(8, 9));
        var gr = grad(camp, corso);
        assertThat(tipoCat(gr, pA)).isEqualTo("FREQUENTAVA");
        assertThat(tipoCat(gr, pB)).as("due stagioni prima non conta").isEqualTo("ARRIVO");
        assertThat(tipoCat(gr, pC)).isEqualTo("ARRIVO");
        assertThat(ordine(gr)).containsExactly(pA, pC, pB);
    }

    @Test
    void frequentavaPrimaNelSecondoPeriodoContaIlPrimoPeriodoENonLaStagionePrecedente() throws Exception {
        var st = stagioni(2);
        Stg cur = st[0], prec = st[1];
        LocalDate fineP1 = cur.dal().plusDays(97), inizioP2 = cur.dal().plusDays(98);
        periodo(cur, "1° periodo", cur.dal(), fineP1);
        String p2 = periodo(cur, "2° periodo", inizioP2, cur.dal().plusDays(195));
        String corso = corso("Corso periodi"), corsoV = corso("Corso storico");
        String tCur = turno(corso, cur, null), tPrec = turno(corsoV, prec, null);
        String pA = persona("Nelprimoperiodo"), pB = persona("Stagioneprima"), pC = persona("Solodalsecondo");
        iscrivi(tCur, pA, cur.dal(), fineP1);
        iscrivi(tPrec, pB, prec.dal(), prec.al());
        iscrivi(tCur, pC, inizioP2, null);
        String camp = (String) campagna(cur, p2, null, corso).get("id");
        criteri(camp, "FREQUENTAVA");
        apri(camp);
        regA(camp, corso, pC, arr(10, 9));
        regA(camp, corso, pB, arr(9, 9));
        regA(camp, corso, pA, arr(8, 9));
        var gr = grad(camp, corso);
        assertThat(tipoCat(gr, pA)).as("iscritto nel periodo precedente").isEqualTo("FREQUENTAVA");
        assertThat(tipoCat(gr, pB)).as("una campagna del 2° periodo guarda il periodo prima, non la stagione prima").isEqualTo("ARRIVO");
        assertThat(tipoCat(gr, pC)).as("iscritto solo dal periodo della campagna: non e «prima»").isEqualTo("ARRIVO");
        assertThat(ordine(gr).getFirst()).isEqualTo(pA);
    }

    @Test
    void campagnaDelPrimoPeriodoGuardaLaStagionePrecedenteENonLaStessaStagione() throws Exception {
        var st = stagioni(2);
        Stg cur = st[0], prec = st[1];
        String p1 = periodo(cur, "1° periodo", cur.dal(), cur.dal().plusDays(97));
        String corso = corso("Corso uno"), corsoV = corso("Corso storico");
        String tCur = turno(corso, cur, null), tPrec = turno(corsoV, prec, null);
        String pA = persona("Dellastagione"), pB = persona("Soloquesta");
        iscrivi(tPrec, pA, prec.dal(), prec.al());
        iscrivi(tCur, pB, cur.dal(), null);
        String camp = (String) campagna(cur, p1, null, corso).get("id");
        criteri(camp, "FREQUENTAVA");
        apri(camp);
        regA(camp, corso, pB, arr(10, 9));
        regA(camp, corso, pA, arr(9, 9));
        var gr = grad(camp, corso);
        assertThat(tipoCat(gr, pA)).as("il primo periodo guarda la stagione precedente").isEqualTo("FREQUENTAVA");
        assertThat(tipoCat(gr, pB)).as("l'iscrizione della stagione stessa non e «prima»").isEqualTo("ARRIVO");
    }

    // ═══ «Fratello o sorella» ═══════════════════════════════════════════════════════════════════════════════════

    @Test
    void ilFratelloIscrittoNelleDateDellaCampagnaDaPrecedenzaEIlMotivoNominaIlFratelloSoloPerLoStaff() throws Exception {
        var s = sn(null, null, "FRATELLO");
        String pX = persona("Noraprova", "Fratellovero"), pB = persona("Sorellaprova"), pC = persona("Senzafratelli");
        iscrivi(s.turno, pX, s.st.dal(), null);
        legaTutore(tutoreDi(pX), pB);
        regA(s.camp, s.corso, pC, arr(10, 9));
        regA(s.camp, s.corso, pB, arr(5, 9));
        var gr = grad(s.camp, s.corso);
        assertThat(ordine(gr)).as("il fratello iscritto passa avanti anche se e arrivato dopo").containsExactly(pB, pC);
        assertThat(tipoCat(gr, pB)).isEqualTo("FRATELLO");
        assertThat(indiceCat(gr, pB)).isEqualTo(1);
        assertThat(tipoCat(gr, pC)).as("una persona senza fratelli non ha la categoria").isEqualTo("ARRIVO");
        assertThat(indiceCat(gr, pC)).isEqualTo(2);
        var motivo = String.valueOf(mappa(rg(gr, pB).get("categoria")).get("motivo"));
        assertThat(motivo).as("il motivo dice chi e il fratello e in quale corso").contains("Noraprova").contains(NOMI_CORSI.get(s.corso));
        // il fratello iscritto non e in graduatoria: non ha chiesto un posto
        assertThat(ordine(gr)).doesNotContain(pX);
    }

    @Test
    void ilFratelloContaConUnaRiconfermaAccettataOIscrittaMaNonConLaSolaProposta() throws Exception {
        var st = stagioni(1)[0];
        LocalDate fineP1 = st.dal().plusDays(97), inizioP2 = st.dal().plusDays(98);
        periodo(st, "1° periodo", st.dal(), fineP1);
        String p2 = periodo(st, "2° periodo", inizioP2, st.dal().plusDays(195));
        String corso = corso("Corso fratelli");
        String turno = turno(corso, st, null);
        // i tre fratelli maggiori frequentavano fino alla fine del 1° periodo: nelle date della campagna non hanno iscrizioni
        String s1 = persona("Soloproposta"), s2 = persona("Accettata"), s3 = persona("Iscritta");
        String r1 = persona("Chiedeuno"), r2 = persona("Chiededue"), r3 = persona("Chiedetre"), r0 = persona("Chiedezero");
        String i1 = iscrivi(turno, s1, st.dal(), fineP1), i2 = iscrivi(turno, s2, st.dal(), fineP1), i3 = iscrivi(turno, s3, st.dal(), fineP1);
        legaTutore(tutoreDi(s1), r1);
        legaTutore(tutoreDi(s2), r2);
        legaTutore(tutoreDi(s3), r3);
        String camp = (String) campagna(st, p2, m("dataRiferimento", fineP1.toString()), corso).get("id");
        criteri(camp, "FRATELLO");
        assertThat(prepara(camp, voce(i1, corso), voce(i2, corso), voce(i3, corso))).containsEntry("preparate", 3);
        apri(camp);
        regA(camp, corso, r1, arr(10, 9));
        regA(camp, corso, r2, arr(9, 9));
        regA(camp, corso, r3, arr(8, 9));
        regA(camp, corso, r0, arr(7, 9));
        var gr = grad(camp, corso);
        for (String p : List.of(r1, r2, r3, r0)) assertThat(tipoCat(gr, p)).as("riconferme ancora da proporre: nessun fratello conta").isEqualTo("ARRIVO");
        String rs1 = rid(camp, s1), rs2 = rid(camp, s2), rs3 = rid(camp, s3);
        aVoceRiconferma(camp, null, rs1, rs2, rs3);
        gr = grad(camp, corso);
        for (String p : List.of(r1, r2, r3, r0)) assertThat(tipoCat(gr, p)).as("riconferme solo proposte: non contano").isEqualTo("ARRIVO");
        assertThat(conferma(rs2)).containsEntry("stato", "ACCETTATA");
        gr = grad(camp, corso);
        assertThat(tipoCat(gr, r2)).as("fratello con la riconferma accettata").isEqualTo("FRATELLO");
        assertThat(tipoCat(gr, r1)).isEqualTo("ARRIVO");
        assertThat(tipoCat(gr, r3)).isEqualTo("ARRIVO");
        assertThat(ok(risposta(segr, rs3, "CONFERMA", null, null, iscriviIn(turno)))).containsEntry("stato", "ISCRITTA");
        gr = grad(camp, corso);
        assertThat(tipoCat(gr, r3)).as("fratello con la riconferma iscritta").isEqualTo("FRATELLO");
        assertThat(ordine(gr)).containsExactly(r2, r3, r1, r0);
        assertThat(stato(rs1)).isEqualTo("PROPOSTA");
    }

    private String rid(String camp, String persona) throws Exception {
        return (String) righe(camp).stream().filter(r -> persona.equals(r.get("personaId"))).findFirst().orElseThrow().get("id");
    }

    // ═══ Gruppi ═════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void ilGruppoDichiaratoENonVerificatoNonContaFinoAllaVerifica() throws Exception {
        Grp g = gruppo(5, true);
        try {
            var s = sn(null, null, "GRUPPO:" + g.id());
            String pA = persona("Senzagruppo"), pD = persona("Dichiarante");
            regA(s.camp, s.corso, pA, arr(10, 9));
            var in = nuovaIn(pD, s.corso);
            in.put("arrivataIl", arr(5, 9));
            in.put("nota", "Email letta il giorno dopo");
            in.put("gruppi", List.of(m("gruppoId", g.id(), "verificato", false)));
            var creata = reg(s.camp, in);
            var gr = grad(s.camp, s.corso);
            assertThat(ordine(gr)).as("non verificato: non conta, si va per arrivo").containsExactly(pA, pD);
            assertThat(tipoCat(gr, pD)).isEqualTo("ARRIVO");
            assertThat(rg(gr, pD).get("daVerificare")).isEqualTo(List.of(g.nome()));
            assertThat((List<Object>) rg(gr, pA).get("daVerificare")).isEmpty();
            var r = rich((String) creata.get("id"));
            var seVerificato = mappa(r.get("seVerificato"));
            assertThat(mappa(seVerificato.get("categoria"))).containsEntry("tipo", "GRUPPO");
            assertThat(num(seVerificato.get("posizione"))).as("se il gruppo fosse verificato sarebbe la prima").isEqualTo(1);
            var dichiarati = elenco(r.get("gruppiDichiarati"));
            assertThat(dichiarati).hasSize(1);
            assertThat(dichiarati.getFirst()).containsEntry("gruppoId", g.id()).containsEntry("nome", g.nome()).containsEntry("verificata", false);
            // la segreteria verifica: da qui conta
            String appartenenza = (String) dichiarati.getFirst().get("appartenenzaId");
            assertThat(appartenenza).isNotBlank();
            assertThat(segr.post("/api/clienti/appartenenze/" + appartenenza + "/verifica", "{}").statusCode()).isEqualTo(204);
            gr = grad(s.camp, s.corso);
            assertThat(ordine(gr)).containsExactly(pD, pA);
            assertThat(tipoCat(gr, pD)).isEqualTo("GRUPPO");
            assertThat(mappa(rg(gr, pD).get("categoria"))).containsEntry("nome", g.nome());
            assertThat((List<Object>) rg(gr, pD).get("daVerificare")).isEmpty();
        } finally {
            eliminaGruppi(g);
        }
    }

    @Test
    void ilGruppoVerificatoAllaRegistrazioneContaSubitoEUnGruppoGiaDellaPersonaNonSiDuplica() throws Exception {
        Grp g = gruppo(5, true);
        try {
            var s = sn(null, null, "GRUPPO:" + g.id());
            String pV = persona("Verificatasubito"), pE = persona("Giamembro"), pN = persona("Nessungruppo");
            creaId(segr, "/api/clienti/" + pE + "/gruppi", js(m("gruppoId", g.id())));
            regA(s.camp, s.corso, pN, arr(10, 9));
            var in = nuovaIn(pV, s.corso);
            in.put("arrivataIl", arr(5, 9));
            in.put("nota", "Allo sportello ieri");
            in.put("gruppi", List.of(m("gruppoId", g.id(), "verificato", true)));
            var creata = reg(s.camp, in);
            var in2 = nuovaIn(pE, s.corso);
            in2.put("arrivataIl", arr(4, 9));
            in2.put("nota", "Allo sportello ieri");
            in2.put("gruppi", List.of(m("gruppoId", g.id(), "verificato", false)));
            var creata2 = reg(s.camp, in2);
            var gr = grad(s.camp, s.corso);
            assertThat(ordine(gr)).containsExactly(pV, pE, pN);
            assertThat(tipoCat(gr, pV)).isEqualTo("GRUPPO");
            assertThat(tipoCat(gr, pE)).as("era gia membro verificato: la dichiarazione non lo declassa").isEqualTo("GRUPPO");
            assertThat((List<Object>) rg(gr, pV).get("daVerificare")).isEmpty();
            var dich = elenco(rich((String) creata.get("id")).get("gruppiDichiarati"));
            assertThat(dich).hasSize(1);
            assertThat(dich.getFirst()).containsEntry("verificata", true);
            var dich2 = elenco(rich((String) creata2.get("id")).get("gruppiDichiarati"));
            assertThat(dich2).as("un gruppo gia della persona non si duplica").hasSize(1);
            assertThat(dich2.getFirst()).containsEntry("verificata", true);
        } finally {
            eliminaGruppi(g);
        }
    }

    @Test
    void ilCriterioDiUnGruppoEliminatoNonDaPrecedenzaANessuno() throws Exception {
        Grp g = gruppo(5, true);
        try {
            var s = sn(null, null, "GRUPPO:" + g.id());
            String pV = persona("Delgruppo"), pN = persona("Dopo");
            creaId(segr, "/api/clienti/" + pV + "/gruppi", js(m("gruppoId", g.id())));
            regA(s.camp, s.corso, pN, arr(10, 9));
            regA(s.camp, s.corso, pV, arr(5, 9));
            var gr = grad(s.camp, s.corso);
            assertThat(ordine(gr)).containsExactly(pV, pN);
            assertThat(tipoCat(gr, pV)).isEqualTo("GRUPPO");
            // CAMBIATO (backend): un gruppo con persone si elimina solo con «pesante=true» (regola dei gruppi, ADR 0029)
            assertThat(admin.delete("/api/gruppi/" + g.id() + "?pesante=true").statusCode()).isBetween(200, 299);
            var criteri = criteriDi(s.camp);
            assertThat(criteri).hasSize(1);
            assertThat(criteri.getFirst()).containsEntry("tipo", "GRUPPO");
            assertThat(criteri.getFirst().get("gruppoId")).as("il gruppo non c'e piu").isNull();
            assertThat(criteri.getFirst().get("gruppoNome")).as("il criterio ne tiene il nome (ADR 0030)").isEqualTo(g.nome());
            gr = grad(s.camp, s.corso);
            assertThat(tipoCat(gr, pV)).as("il criterio senza gruppo non da niente a nessuno").isEqualTo("ARRIVO");
            assertThat(ordine(gr)).containsExactly(pN, pV);
            assertThat(righeG(gr)).extracting(r -> mappa(r.get("categoria")).get("tipo")).doesNotContain("GRUPPO");
        } finally {
            eliminaGruppi(g);
        }
    }

    @Test
    void segnareUnGruppoComeVerificatoSubitoSenzaIlPermessoClienti403EDichiararlo201() throws Exception {
        Grp g = gruppo(5, true);
        try {
            var s = sn(null, null, "GRUPPO:" + g.id());
            String pa = persona("Provaverificata"), pb = persona("Provadichiarata");
            senzaPermesso("SEGRETERIA", "CLIENTI", () -> {
                var s2 = come("segreteria@demo.leone");
                var in = nuovaIn(pa, s.corso);
                in.put("gruppi", List.of(m("gruppoId", g.id(), "verificato", true)));
                assert403(regR(s2, s.camp, in));
                assertThat(righe(s.camp)).as("403: niente salvato").isEmpty();
                assertThat(num(grad(s.camp, s.corso).get("totale"))).isZero();
                var in2 = nuovaIn(pb, s.corso);
                in2.put("gruppi", List.of(m("gruppoId", g.id(), "verificato", false)));
                var creata = creato(regR(s2, s.camp, in2));
                assertThat(elenco(rich((String) creata.get("id")).get("gruppiDichiarati")).getFirst()).containsEntry("verificata", false);
            });
            assertThat(righe(s.camp)).hasSize(1);
        } finally {
            eliminaGruppi(g);
        }
    }

    // ═══ Chiusura delle precedenze e fotografia ═════════════════════════════════════════════════════════════════

    @Test
    void chiArrivaDopoLaChiusuraVaInFondoAncheInUnGiornoDiRomaDiversoDaQuelloUtc() throws Exception {
        var st = stagioni(2);
        Stg cur = st[0], prec = st[1];
        String corsoV = corso("Corso storico"), corso = corso("Corso chiusura");
        String tPrec = turno(corsoV, prec, null);
        turno(corso, cur, null);
        LocalDate c = oggi().plusDays(3);
        String camp = (String) campagna(cur, null, m("chiusuraPrecedenze", c.toString()), corso).get("id");
        criteri(camp, "FREQUENTAVA");
        apri(camp);
        orologio.alle(c.plusDays(3) + "T12:00");
        String pE = persona("Primaechiusura"), pA = persona("Ultimasera"), pB = persona("Mezzanottepassata"), pC = persona("Frequentadopo"), pD = persona("Dopochiusura");
        iscrivi(tPrec, pE, prec.dal(), prec.al());
        iscrivi(tPrec, pC, prec.dal(), prec.al());
        regA(camp, corso, pE, qd(c.minusDays(2), 10, 0));
        regA(camp, corso, pA, qd(c, 23, 30));
        regA(camp, corso, pD, qd(c.plusDays(1), 6, 0));
        regA(camp, corso, pC, qd(c.plusDays(1), 7, 0));
        regA(camp, corso, pB, qd(c.plusDays(1), 0, 30));      // in UTC e ancora il giorno C: a Roma e il giorno dopo
        var gr = grad(camp, corso);
        assertThat(ordine(gr)).containsExactly(pE, pA, pB, pD, pC);
        assertThat(posizioni(gr)).containsExactly(1, 2, 3, 4, 5);
        assertThat(tipoCat(gr, pE)).isEqualTo("FREQUENTAVA");
        assertThat(tipoCat(gr, pA)).as("alle 23:30 del giorno C e ancora dentro").isEqualTo("ARRIVO");
        for (String p : List.of(pB, pD, pC)) {
            assertThat(tipoCat(gr, p)).as("dopo la chiusura, qualunque criterio soddisfi").isEqualTo("DOPO_CHIUSURA");
            assertThat(indiceCat(gr, p)).as("n + 2").isEqualTo(3);
        }
        assertDate(gr.get("chiusuraPrecedenze"), c);
        var bande = elenco(gr.get("categorie"));
        assertThat(bande).extracting(b -> b.get("tipo")).containsExactly("FREQUENTAVA", "ARRIVO", "DOPO_CHIUSURA");
        assertThat(bande).extracting(b -> b.get("nome")).containsExactly("Frequentava prima", "Ordine di arrivo", "Arrivate dopo il " + c.format(GG_MM));
        assertThat(bande).extracting(b -> num(b.get("quante"))).containsExactly(1, 1, 3);
    }

    @Test
    void dopoLaFotografiaUnaVerificaDiGruppoNonSpostaNessuno() throws Exception {
        Grp g = gruppo(5, true);
        try {
            var f = scenaChiusura(0, "GRUPPO:" + g.id());
            LocalDate c = f.c;
            String pa = persona("Senzagruppo"), px = persona("Dichiarax"), py = persona("Dichiaray");
            regA(f.s.camp, f.s.corso, pa, qd(c.minusDays(2), 9, 0));
            var rx = reg(f.s.camp, conGruppo(nuovaIn(px, f.s.corso), g, qd(c.minusDays(2), 10, 0)));
            var ry = reg(f.s.camp, conGruppo(nuovaIn(py, f.s.corso), g, qd(c.minusDays(2), 11, 0)));
            // prima della fotografia la verifica conta: y passa avanti
            String appY = (String) elenco(rich((String) ry.get("id")).get("gruppiDichiarati")).getFirst().get("appartenenzaId");
            assertThat(segr.post("/api/clienti/appartenenze/" + appY + "/verifica", "{}").statusCode()).isEqualTo(204);
            var prima = grad(f.s.camp, f.s.corso);
            assertThat(prima).containsEntry("definitiva", false);
            assertThat(ordine(prima)).containsExactly(py, pa, px);
            scadenze.fotografaPrecedenze();
            var dopoFoto = grad(f.s.camp, f.s.corso);
            assertThat(dopoFoto).containsEntry("definitiva", true);
            assertThat(dopoFoto.get("precedenzeFotografateIl")).isNotNull();
            assertThat(ordine(dopoFoto)).containsExactly(py, pa, px);
            // dopo la fotografia la verifica di x non sposta nessuno
            String appX = (String) elenco(rich((String) rx.get("id")).get("gruppiDichiarati")).getFirst().get("appartenenzaId");
            assertThat(segr.post("/api/clienti/appartenenze/" + appX + "/verifica", "{}").statusCode()).isEqualTo(204);
            var dopoVerifica = grad(f.s.camp, f.s.corso);
            assertThat(ordine(dopoVerifica)).containsExactly(py, pa, px);
            assertThat(posizioniPerPersona(dopoVerifica)).isEqualTo(posizioniPerPersona(dopoFoto));
            assertThat(tipoCat(dopoVerifica, px)).as("la categoria e quella fotografata").isEqualTo(tipoCat(dopoFoto, px));
        } finally {
            eliminaGruppi(g);
        }
    }

    private Map<String, Object> conGruppo(Map<String, Object> in, Grp g, String arrivataIl) {
        in.put("arrivataIl", arrivataIl);
        in.put("nota", "Email letta il giorno dopo");
        in.put("gruppi", List.of(m("gruppoId", g.id(), "verificato", false)));
        return in;
    }

    @Test
    void unaRinunciaDopoLaFotografiaNonPeggioraNessuno() throws Exception {
        var f = scenaChiusura(4);
        scadenze.fotografaPrecedenze();
        var prima = grad(f.s.camp, f.s.corso);
        assertThat(ordine(prima)).containsExactly(f.p.toArray(String[]::new));
        assertThat(rinuncia(f.r.get(1))).containsEntry("stato", "RINUNCIATA");
        var dopo = grad(f.s.camp, f.s.corso);
        Map<String, Integer> prima2 = posizioniPerPersona(prima);
        for (var e : posizioniPerPersona(dopo).entrySet()) assertThat(e.getValue()).as("la posizione di " + e.getKey() + " non peggiora").isLessThanOrEqualTo(prima2.get(e.getKey()));
        assertThat(ordine(dopo)).containsExactly(f.p.get(0), f.p.get(2), f.p.get(3));
        assertThat(posizioni(dopo)).containsExactly(1, 2, 3);
        assertThat(elenco(dopo.get("fuori"))).extracting(r -> r.get("personaId")).containsExactly(f.p.get(1));
    }

    @Test
    void correggereLaCategoriaChePortaAvantiAltriChiedeLaConfermaDeiPeggioramenti() throws Exception {
        var f = scenaChiusura(3);
        scadenze.fotografaPrecedenze();
        String a1 = f.r.get(0), a2 = f.r.get(1), a3 = f.r.get(2);
        String url = "/api/campagne/richieste/" + a3 + "/categoria";
        var prima = grad(f.s.camp, f.s.corso);
        Foto fotoPrima = foto(a3);
        // senza conferma: 409, con il numero di richieste che scendono, e niente salvato
        var r = coord.post(url, js(m("indice", 1, "nota", "Alunno confermato di persona", "confermaPeggiorano", null)));
        assertErrore(r, 409, "POSIZIONI_PEGGIORANO");
        assertThat(num(json(r).get("peggiorano"))).isEqualTo(2);
        assertThat(String.valueOf(json(r).get("detail"))).contains("2 posizioni scenderebbero"); // CAMBIATO (backend): testo deciso dalla sessione principale (singolare «1 posizione scenderebbe»)
        assertThat(foto(a3)).isEqualTo(fotoPrima);
        assertThat(ordine(grad(f.s.camp, f.s.corso))).isEqualTo(ordine(prima));
        assertThat(quanti(a3, "CATEGORIA")).isZero();
        // la nota e obbligatoria (1-300)
        assertErrore(coord.post(url, js(m("indice", 1, "nota", "  ", "confermaPeggiorano", true))), 400, null);
        assertErrore(coord.post(url, js(m("indice", 1, "nota", "x".repeat(301), "confermaPeggiorano", true))), 400, null);
        assertErrore(coord.post(url, js(m("indice", 99, "nota", "Indice fuori", "confermaPeggiorano", true))), 400, null);
        assertThat(foto(a3)).isEqualTo(fotoPrima);
        // con la conferma passa
        var d = ok(coord.post(url, js(m("indice", 1, "nota", "Alunno confermato di persona", "confermaPeggiorano", true))));
        assertThat(mappa(d.get("categoria"))).containsEntry("indice", 1).containsEntry("tipo", "FREQUENTAVA").containsEntry("corretta", true);
        assertThat(num(d.get("posizione"))).isEqualTo(1);
        var gr = grad(f.s.camp, f.s.corso);
        assertThat(ordine(gr)).containsExactly(f.p.get(2), f.p.get(0), f.p.get(1));
        assertThat(mappa(rg(gr, f.p.get(2)).get("categoria"))).containsEntry("corretta", true);
        var ev = ultimoEvento(a3);
        assertThat(ev).containsEntry("tipo", "CATEGORIA").containsEntry("perContoDellaFamiglia", false);
        assertThat(String.valueOf(ev.get("nota"))).contains("Alunno confermato di persona");
        assertThat(ev.get("registratoDa")).isNotNull();
        // torna al calcolo: la categoria non e piu corretta
        var torna = ok(coord.post(url, js(m("indice", null, "nota", "Era una svista", "confermaPeggiorano", true))));
        assertThat(mappa(torna.get("categoria"))).containsEntry("tipo", "ARRIVO").containsEntry("corretta", false);
        assertThat(ordine(grad(f.s.camp, f.s.corso))).containsExactly(f.p.get(0), f.p.get(1), f.p.get(2));
        assertThat(quanti(a3, "CATEGORIA")).isEqualTo(2);
        assertThat(stato(a1)).isEqualTo("IN_GRADUATORIA");
        assertThat(stato(a2)).isEqualTo("IN_GRADUATORIA");
    }

    @Test
    void laCategoriaDiChiEArrivatoDopoLaChiusuraNonSiCorregge() throws Exception {
        var f = scenaChiusura(1);
        String dopo = persona("Tardiva");
        String rd = (String) regA(f.s.camp, f.s.corso, dopo, qd(f.c.plusDays(1), 9, 0)).get("id");
        assertThat(tipoCat(grad(f.s.camp, f.s.corso), dopo)).isEqualTo("DOPO_CHIUSURA");
        Foto prima = foto(rd);
        assertErrore(coord.post("/api/campagne/richieste/" + rd + "/categoria", js(m("indice", 1, "nota", "Provo lo stesso", "confermaPeggiorano", true))), 409, "ARRIVATA_DOPO_CHIUSURA");
        assertThat(foto(rd)).isEqualTo(prima);
        assertThat(tipoCat(grad(f.s.camp, f.s.corso), dopo)).isEqualTo("DOPO_CHIUSURA");
    }

    @Test
    void correggereArrivataIlChePortaAvantiAltriChiedeLaConferma() throws Exception {
        var f = scenaChiusura(3);
        scadenze.fotografaPrecedenze();
        String a3 = f.r.get(2);
        String nuovoArrivo = qd(f.c.minusDays(3), 6, 0);       // prima di tutti
        Map<String, Object> corpo = m("volte", 1, "preferenze", List.of(), "qualsiasiTurno", true, "stessoTurnoDi", null, "richiedenteId", null, "gruppi", List.of(),
            "arrivataIl", nuovoArrivo, "nota", "Data corretta: la mail era arrivata prima", "confermaPeggiorano", null);
        Foto prima = foto(a3);
        var r = coord.put("/api/campagne/richieste/" + a3, js(corpo));
        assertErrore(r, 409, "POSIZIONI_PEGGIORANO");
        assertThat(num(json(r).get("peggiorano"))).isEqualTo(2);
        assertThat(String.valueOf(json(r).get("detail"))).contains("2 posizioni scenderebbero"); // CAMBIATO (backend): testo deciso dalla sessione principale (singolare «1 posizione scenderebbe»)
        assertThat(foto(a3)).isEqualTo(prima);
        assertThat(ordine(grad(f.s.camp, f.s.corso))).containsExactly(f.p.toArray(String[]::new));
        corpo.put("confermaPeggiorano", true);
        var d = ok(coord.put("/api/campagne/richieste/" + a3, js(corpo)));
        assertThat(Instant.parse((String) d.get("arrivataIl"))).isEqualTo(Instant.parse(nuovoArrivo));
        assertThat(ordine(grad(f.s.camp, f.s.corso))).containsExactly(f.p.get(2), f.p.get(0), f.p.get(1));
        assertThat(ultimoEvento(a3)).containsEntry("tipo", "MODIFICATA");
        assertThat(String.valueOf(ultimoEvento(a3).get("nota"))).contains("Data corretta");
    }

    @Test
    void registrareDopoLaFotografiaUnaArrivataEntroLaChiusuraChiedeLaConferma() throws Exception {
        var f = scenaChiusura(3);
        scadenze.fotografaPrecedenze();
        String n = persona("Primadituttinuova");
        var in = nuovaIn(n, f.s.corso);
        in.put("arrivataIl", qd(f.c.minusDays(3), 6, 0));
        in.put("nota", "Email arrivata prima della chiusura, letta ora");
        var r = regR(segr, f.s.camp, in);
        assertErrore(r, 409, "POSIZIONI_PEGGIORANO");
        assertThat(num(json(r).get("peggiorano"))).isEqualTo(3);
        assertThat(String.valueOf(json(r).get("detail"))).contains("3 posizioni scenderebbero"); // CAMBIATO (backend): testo deciso dalla sessione principale (singolare «1 posizione scenderebbe»)
        assertThat(righe(f.s.camp)).as("niente salvato").hasSize(3);
        assertThat(num(grad(f.s.camp, f.s.corso).get("totale"))).isEqualTo(3);
        in.put("confermaPeggiorano", true);
        creato(regR(segr, f.s.camp, in));
        var gr = grad(f.s.camp, f.s.corso);
        assertThat(ordine(gr)).containsExactly(n, f.p.get(0), f.p.get(1), f.p.get(2));
        assertThat(posizioni(gr)).containsExactly(1, 2, 3, 4);
        // una arrivata entro C ma dopo tutte le altre non peggiora nessuno: niente conferma
        String k = persona("Ultimadelgiorno");
        creato(regR(segr, f.s.camp, nuovaConArrivo(k, f.s.corso, qd(f.c, 22, 0))));
        // una arrivata dopo la chiusura va in fondo, senza conferma
        String t = persona("Dopolachiusura");
        creato(regR(segr, f.s.camp, nuovaConArrivo(t, f.s.corso, qd(f.c.plusDays(1), 9, 0))));
        gr = grad(f.s.camp, f.s.corso);
        assertThat(ordine(gr)).containsExactly(n, f.p.get(0), f.p.get(1), f.p.get(2), k, t);
        assertThat(tipoCat(gr, t)).isEqualTo("DOPO_CHIUSURA");
    }

    private Map<String, Object> nuovaConArrivo(String persona, String corso, String arrivataIl) {
        var in = nuovaIn(persona, corso);
        in.put("arrivataIl", arrivataIl);
        in.put("nota", "Email letta il giorno dopo");
        return in;
    }

    @Test
    void laFotografiaNonScattaPrimaDellaChiusuraEPoiEIdempotente() throws Exception {
        LocalDate c = oggi().plusDays(2);
        var s = sn(null, m("chiusuraPrecedenze", c.toString()));
        String pa = persona("Unauno"), pb = persona("Unadue");
        regA(s.camp, s.corso, pa, arr(3, 9));
        regA(s.camp, s.corso, pb, arr(2, 9));
        scadenze.fotografaPrecedenze();
        var prima = grad(s.camp, s.corso);
        assertThat(prima).as("oggi non e dopo la chiusura: niente fotografia").containsEntry("definitiva", false);
        assertThat(prima.get("precedenzeFotografateIl")).isNull();
        assertThat(campagnaGet(s.camp).get("precedenzeFotografateIl")).isNull();
        assertThat(campagnaGet(s.camp)).containsEntry("criteriBloccati", true);
        orologio.alle(c.plusDays(1) + "T01:00");
        scadenze.fotografaPrecedenze();
        var primaVolta = ok(coord.get("/api/campagne/" + s.camp + "/graduatoria?corso=" + s.corso));
        assertThat(primaVolta).containsEntry("definitiva", true);
        assertThat(primaVolta.get("precedenzeFotografateIl")).isNotNull();
        assertThat(campagnaGet(s.camp).get("precedenzeFotografateIl")).isNotNull();
        String corpoPrimaVolta = coord.get("/api/campagne/" + s.camp + "/graduatoria?corso=" + s.corso).body();
        scadenze.fotografaPrecedenze();
        assertThat(coord.get("/api/campagne/" + s.camp + "/graduatoria?corso=" + s.corso).body()).as("la seconda volta non cambia niente").isEqualTo(corpoPrimaVolta);
        assertThat(ordine(primaVolta)).containsExactly(pa, pb);
    }

    @Test
    void laChiusuraDelleprecedenzeSiCambiaFinoAllaFotografiaPoiNo() throws Exception {
        LocalDate c = oggi().plusDays(2), c2 = oggi().plusDays(3), c3 = oggi().plusDays(4);
        var s = sn(null, m("chiusuraPrecedenze", c.toString()));
        regA(s.camp, s.corso, persona("Qualcuna"), arr(3, 9));
        ok(coord.put("/api/campagne/" + s.camp, corpoPut(s.camp, m("chiusuraPrecedenze", c2.toString()))));
        assertDate(campagnaGet(s.camp).get("chiusuraPrecedenze"), c2);
        orologio.alle(c2.plusDays(1) + "T02:00");
        scadenze.fotografaPrecedenze();
        assertThat(campagnaGet(s.camp).get("precedenzeFotografateIl")).isNotNull();
        var r = coord.put("/api/campagne/" + s.camp, corpoPut(s.camp, m("chiusuraPrecedenze", c3.toString())));
        assertErrore(r, 409, "PRECEDENZE_FOTOGRAFATE");
        assertDate(campagnaGet(s.camp).get("chiusuraPrecedenze"), c2);
    }

    // ═══ Codice di domanda ══════════════════════════════════════════════════════════════════════════════════════

    @Test
    void ilCodiceHaIlFormatoDelPrefissoETrentaCodiciSonoDiversiENonInOrdine() throws Exception {
        var s = sn(null, null);
        String prefisso = (String) campagnaGet(s.camp).get("prefisso");
        List<String> codici = new ArrayList<>();
        for (int i = 0; i < 30; i++) {
            var creata = regA(s.camp, s.corso, persona("Codice" + i, "Provacodici"), arr(30 - i, 9));
            codici.add((String) creata.get("codice"));
            assertThat((String) creata.get("codice")).matches("^" + prefisso + "-[" + ALFABETO + "]{6}$");
        }
        assertThat(codici).doesNotHaveDuplicates();
        List<String> ordinati = new ArrayList<>(codici);
        Collections.sort(ordinati);
        assertThat(codici).as("casuali: non crescono con l'ordine di arrivo").isNotEqualTo(ordinati);
        assertThat(righe(s.camp).stream().map(r -> (String) r.get("codice")).toList()).containsExactlyInAnyOrderElementsOf(codici);
    }

    @Test
    void loStaffCercaPerCodiceAnchePiccoloConSpaziSenzaTrattinoOConISoliSeiCaratteriFinali() throws Exception {
        var s = sn(null, null);
        var creata = regA(s.camp, s.corso, persona("Cercata", "Provacodici"), arr(2, 9));
        String id = (String) creata.get("id"), codice = (String) creata.get("codice");
        String prefisso = codice.substring(0, codice.indexOf('-')), finale = codice.substring(codice.indexOf('-') + 1);
        for (String scritto : List.of(codice, codice.toLowerCase(), " " + codice.toLowerCase() + " ", prefisso + " " + finale, prefisso.toLowerCase() + finale.toLowerCase(),
                prefisso + "-" + finale.substring(0, 3) + " " + finale.substring(3), finale, finale.toLowerCase(), " " + finale + " ")) {
            var r = segr.get("/api/campagne/richieste?codice=" + URLEncoder.encode(scritto, StandardCharsets.UTF_8));
            assertThat(r.statusCode()).as("«" + scritto + "»: " + r.body()).isEqualTo(200);
            var trovate = mappe(r);
            assertThat(trovate).as("«" + scritto + "»").hasSize(1);
            assertThat(trovate.getFirst()).containsEntry("id", id).containsEntry("codice", codice).containsEntry("campagnaId", s.camp);
            assertThat(num(trovate.getFirst().get("posizione"))).isEqualTo(1);
        }
        // anche il coordinatore, che ha «Campagne»
        assertThat(mappe(coord.get("/api/campagne/richieste?codice=" + finale))).hasSize(1);
        // un codice che non c'e: elenco vuoto
        var nessuno = segr.get("/api/campagne/richieste?codice=" + URLEncoder.encode("QQQQQQ", StandardCharsets.UTF_8));
        assertThat(nessuno.statusCode()).isEqualTo(200);
        assertThat(mappe(nessuno)).isEmpty();
    }

    @Test
    void leRiconfermeNonHannoCodiceNePosizione() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso riconferme");
        String turno = turno(corso, st, null);
        String p = persona("Riconfermata");
        String isc = iscriviOggiMenoTrenta(turno, p);
        String camp = (String) campagna(st, null, null, corso).get("id");
        criteri(camp, "FREQUENTAVA");
        assertThat(prepara(camp, voce(isc, corso))).containsEntry("preparate", 1);
        apri(camp);
        var riga = righe(camp).stream().filter(r -> p.equals(r.get("personaId"))).findFirst().orElseThrow();
        assertThat(riga).containsEntry("tipo", "RICONFERMA");
        assertThat(riga.get("codice")).isNull();
        assertThat(riga.get("posizione")).isNull();
        var d = rich((String) riga.get("id"));
        assertThat(d.get("codice")).isNull();
        assertThat(d.get("categoria")).isNull();
        assertThat(d.get("posizione")).isNull();
        assertThat(elenco(grad(camp, corso).get("righe"))).isEmpty();
        assertThat(mappa(campagnaGet(camp).get("contatoriNuove"))).containsEntry("totale", 0);
        assertThat(num(rigaCorso(camp, corso).get("nuove"))).isZero();
    }

    // ═══ Criteri ════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void iCriteriSiCambianoFinoAllaPrimaNuovaPoiSonoBloccatiEDopoAverlaAnnullataDiNuovoLiberi() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso criteri");
        turno(corso, st, null);
        String camp = (String) campagna(st, null, null, corso).get("id");
        assertThat(mappa(campagnaGet(camp).get("azioni"))).containsEntry("criteri", true).containsEntry("nuovaRichiesta", false);
        assertThat(segr.get("/api/campagne/" + camp + "/criteri").statusCode()).as("ISCRIZIONI legge").isEqualTo(200);
        // in bozza
        var salvati = criteri(camp, "FREQUENTAVA", "FRATELLO");
        assertThat(salvati).extracting(c -> c.get("tipo")).containsExactly("FREQUENTAVA", "FRATELLO");
        assertThat(criteriDi(camp)).extracting(c -> c.get("tipo")).containsExactly("FREQUENTAVA", "FRATELLO");
        // aperta senza nuove
        apri(camp);
        assertThat(mappa(campagnaGet(camp).get("azioni"))).containsEntry("nuovaRichiesta", true);
        criteri(camp, "FRATELLO", "FREQUENTAVA");
        assertThat(criteriDi(camp)).extracting(c -> c.get("tipo")).containsExactly("FRATELLO", "FREQUENTAVA");
        assertThat(campagnaGet(camp)).containsEntry("criteriBloccati", false);
        // dalla prima nuova non cambiano piu
        String id = (String) regA(camp, corso, persona("Primanuova"), arr(2, 9)).get("id");
        assertThat(campagnaGet(camp)).containsEntry("criteriBloccati", true);
        assertThat(mappa(campagnaGet(camp).get("azioni"))).containsEntry("criteri", false);
        assertErrore(criteriR(coord, camp, "FREQUENTAVA"), 409, "CRITERI_BLOCCATI");
        assertThat(criteriDi(camp)).extracting(c -> c.get("tipo")).containsExactly("FRATELLO", "FREQUENTAVA");
        // annullata la richiesta, i criteri tornano liberi
        assertThat(annullaR(id, "Registrata per errore").statusCode()).isEqualTo(200);
        assertThat(campagnaGet(camp)).containsEntry("criteriBloccati", false);
        criteri(camp, "FREQUENTAVA");
        assertThat(criteriDi(camp)).extracting(c -> c.get("tipo")).containsExactly("FREQUENTAVA");
    }

    @Test
    void iCriteriNonValidiDanno400ENienteCambia() throws Exception {
        Grp g = gruppo(5, true);
        try {
            var st = stagioni(1)[0];
            String corso = corso("Corso criteri");
            String camp = (String) campagna(st, null, null, corso).get("id");
            criteri(camp, "FREQUENTAVA", "FRATELLO");
            String prima = coord.get("/api/campagne/" + camp + "/criteri").body();
            String inesistente = UUID.randomUUID().toString();
            List<String> corpi = List.of(
                "[{\"tipo\":\"FREQUENTAVA\",\"gruppoId\":null},{\"tipo\":\"FREQUENTAVA\",\"gruppoId\":null}]",
                "[{\"tipo\":\"FRATELLO\",\"gruppoId\":null},{\"tipo\":\"FRATELLO\",\"gruppoId\":null}]",
                "[{\"tipo\":\"GRUPPO\",\"gruppoId\":null}]",
                "[{\"tipo\":\"GRUPPO\",\"gruppoId\":\"" + inesistente + "\"}]",
                "[{\"tipo\":\"GRUPPO\",\"gruppoId\":\"" + g.id() + "\"},{\"tipo\":\"GRUPPO\",\"gruppoId\":\"" + g.id() + "\"}]",
                "[{\"tipo\":\"FREQUENTAVA\",\"gruppoId\":\"" + g.id() + "\"}]");
            for (String corpo : corpi) assertErrore(coord.put("/api/campagne/" + camp + "/criteri", corpo), 400, null);
            assertThat(coord.get("/api/campagne/" + camp + "/criteri").body()).as("niente e cambiato").isEqualTo(prima);
        } finally {
            eliminaGruppi(g);
        }
    }

    // ═══ Registrare una richiesta nuova per conto della famiglia ════════════════════════════════════════════════

    @Test
    void registrareUnaNuovaConUnaPersonaNuovaCreaLaPersonaEIlSuoEventoPerContoDellaFamiglia() throws Exception {
        var s = sn(null, null);
        String t2 = turno(s.corso, s.st, null);
        LocalDate ieri = oggi().minusDays(1);
        String arrivo = qd(ieri, 23, 30);
        var in = nuovaIn("x", s.corso);
        in.put("persona", m("nuovaPersona", m("nome", "Ottavia", "cognome", "Provanuova", "dataNascita", null)));
        in.put("canale", "TELEFONO");
        in.put("arrivataIl", arrivo);
        in.put("nota", "Telefonata di ieri sera");
        var c = creato(regR(segr, s.camp, in));
        String id = (String) c.get("id");
        assertThat(c).containsEntry("tipo", "NUOVA").containsEntry("stato", "IN_GRADUATORIA").containsEntry("nome", "Ottavia").containsEntry("cognome", "Provanuova")
            .containsEntry("canale", "TELEFONO").containsEntry("qualsiasiTurno", true);
        assertThat(c.get("personaId")).isNotNull();
        assertThat((String) c.get("codice")).matches("^" + campagnaGet(s.camp).get("prefisso") + "-[" + ALFABETO + "]{6}$");
        assertThat(Instant.parse((String) c.get("arrivataIl"))).isEqualTo(Instant.parse(arrivo));
        var persona = segr.get("/api/clienti/" + c.get("personaId"));
        assertThat(persona.statusCode()).as(persona.body()).isEqualTo(200);
        assertThat(persona.body()).contains("Ottavia").contains("Provanuova");
        var ev = ultimoEvento(id);
        assertThat(ev).containsEntry("tipo", "RICHIESTA").containsEntry("canale", "TELEFONO").containsEntry("perContoDellaFamiglia", true)
            .containsEntry("nota", "Telefonata di ieri sera");
        assertDate(ev.get("giorno"), ieri);
        assertThat(ev.get("registratoDa")).isNotNull();
        // una persona che c'e gia, con il tutore che chiede, due volte a settimana e i turni in ordine
        String pB = persona("Giadaprova");
        String tutore = tutoreDi(pB);
        var in2 = nuovaIn(pB, s.corso);
        in2.put("richiedenteId", tutore);
        in2.put("volte", 2);
        in2.put("qualsiasiTurno", false);
        in2.put("preferenze", List.of(t2, s.turno));
        var c2 = creato(regR(segr, s.camp, in2));
        assertThat(c2).containsEntry("volte", 2).containsEntry("qualsiasiTurno", false);
        assertThat(elenco(c2.get("preferenze"))).extracting(t -> t.get("lezioneId")).containsExactly(t2, s.turno);
        assertThat(righe(s.camp)).hasSize(2);
        assertThat(num(rigaCorso(s.camp, s.corso).get("nuove"))).isEqualTo(2);
    }

    @Test
    void leRegistrazioniNonValideDanno400ENienteSiSalva() throws Exception {
        var st = stagioni(1)[0];
        LocalDate fineP1 = st.dal().plusDays(97), inizioP2 = st.dal().plusDays(98);
        String periodo1 = periodo(st, "1° periodo", st.dal(), fineP1);
        periodo(st, "2° periodo", inizioP2, st.dal().plusDays(195));
        String corso = corso("Corso registrazioni"), altro = corso("Altro corso"), fuori = corso("Corso fuori");
        String t1 = turno(corso, st, null), t2 = turno(corso, st, null), tAltro = turno(altro, st, null);
        String tFuoriPeriodo = turnoDal(corso, inizioP2, st.al(), null);
        Grp gNon = gruppo(5, false);
        try {
            String camp = (String) campagna(st, periodo1, m("raccoltaDal", oggi().toString()), corso, altro).get("id");
            criteri(camp, "FREQUENTAVA");
            apri(camp);
            String p = persona("Provaerrori"), q = persona("Giaregistrata"), estranea = persona("Nontutrice");
            // CAMBIATO (backend): la raccolta inizia oggi, quindi una richiesta valida arriva oggi (un arrivo prima dell'inizio e il caso 400 sotto)
            String rq = (String) regA(camp, corso, q, null).get("id");
            record Caso(String nome, Consumer<Map<String, Object>> modifica) {}
            List<Caso> casi = List.of(
                new Caso("volte 0", in -> in.put("volte", 0)),
                new Caso("volte 8", in -> in.put("volte", 8)),
                new Caso("qualsiasi turno con preferenze", in -> in.put("preferenze", List.of(t1))),
                new Caso("meno preferenze delle volte", in -> { in.put("qualsiasiTurno", false); in.put("volte", 2); in.put("preferenze", List.of(t1)); }),
                new Caso("nessuna preferenza e non qualsiasi", in -> { in.put("qualsiasiTurno", false); in.put("preferenze", List.of()); }),
                new Caso("preferenze ripetute", in -> { in.put("qualsiasiTurno", false); in.put("volte", 2); in.put("preferenze", List.of(t1, t1)); }),
                new Caso("turno di un altro corso", in -> { in.put("qualsiasiTurno", false); in.put("preferenze", List.of(tAltro)); }),
                new Caso("turno non valido nel periodo", in -> { in.put("qualsiasiTurno", false); in.put("preferenze", List.of(tFuoriPeriodo)); }),
                new Caso("corso fuori dalla campagna", in -> in.put("corsoId", fuori)),
                new Caso("canale APP", in -> in.put("canale", "APP")),
                new Caso("canale mancante", in -> in.put("canale", null)),
                new Caso("nota di 301 caratteri", in -> in.put("nota", "x".repeat(301))),
                new Caso("arrivata nel futuro", in -> { in.put("arrivataIl", Instant.now().plus(Duration.ofDays(2)).toString()); in.put("nota", "Dal futuro"); }),
                new Caso("arrivata nel passato senza nota", in -> in.put("arrivataIl", Instant.now().minus(Duration.ofHours(2)).toString())),
                new Caso("arrivata prima dell'inizio della raccolta", in -> { in.put("arrivataIl", qd(oggi().minusDays(1), 12, 0)); in.put("nota", "Ieri"); }),
                new Caso("stesso turno di chi non e un fratello", in -> in.put("stessoTurnoDi", rq)),
                new Caso("gruppo non dichiarabile", in -> in.put("gruppi", List.of(m("gruppoId", gNon.id(), "verificato", false)))),
                new Caso("gruppo inesistente", in -> in.put("gruppi", List.of(m("gruppoId", UUID.randomUUID().toString(), "verificato", false)))),
                new Caso("richiedente che non e un tutore", in -> in.put("richiedenteId", estranea)));
            for (Caso caso : casi) {
                var in = nuovaIn(p, corso);
                caso.modifica().accept(in);
                var r = regR(segr, camp, in);
                assertThat(r.statusCode()).as(caso.nome() + ": " + r.body()).isEqualTo(400);
                String[] due = String.valueOf(json(r).get("detail")).split("\n");
                assertThat(due).as(caso.nome() + ": " + r.body()).hasSize(2);
                assertThat(due[0].indexOf(':')).as(caso.nome()).isGreaterThan(0);
            }
            assertThat(righe(camp)).as("niente e stato salvato: resta solo l'altra richiesta").hasSize(1);
            assertThat(num(grad(camp, corso).get("totale"))).isEqualTo(1);
            // e con i dati giusti la stessa persona si registra
            creato(regR(segr, camp, nuovaIn(p, corso)));
        } finally {
            eliminaGruppi(gNon);
        }
    }

    @Test
    void registrareInUnaCampagnaInBozzaDa409CampagnaNonAperta() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso bozza");
        turno(corso, st, null);
        String camp = (String) campagna(st, null, null, corso).get("id");
        String p = persona("Inbozza");
        assertErrore(regR(segr, camp, nuovaIn(p, corso)), 409, "CAMPAGNA_NON_APERTA");
        assertThat(righe(camp)).isEmpty();
    }

    @Test
    void primaDellInizioDellaRaccoltaSiRispondeRaccoltaNonApertaEL_anteprimaLoSegnala() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso raccolta");
        turno(corso, st, null);
        String camp = (String) campagna(st, null, m("raccoltaDal", oggi().plusDays(3).toString()), corso).get("id");
        criteri(camp, "FREQUENTAVA");
        apri(camp);
        String p = persona("Troppopresto");
        assertErrore(regR(segr, camp, nuovaIn(p, corso)), 409, "RACCOLTA_NON_APERTA");
        assertThat(righe(camp)).isEmpty();
        var a = ok(anteprimaR(segr, camp, nuovaIn(p, corso)));
        assertThat((List<Object>) a.get("avvisi")).contains("RACCOLTA_NON_APERTA");
        assertThat(righe(camp)).isEmpty();
    }

    @Test
    void unaNuovaPerPersonaECampagnaEIlRiconfermatoNonSiRegistra() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso doppioni");
        String turno = turno(corso, st, null);
        String p = persona("Unavolta"), q = persona("Giariconfermata");
        String iscQ = iscriviOggiMenoTrenta(turno, q);
        String camp = (String) campagna(st, null, null, corso).get("id");
        criteri(camp, "FREQUENTAVA");
        assertThat(prepara(camp, voce(iscQ, corso))).containsEntry("preparate", 1);
        apri(camp);
        String primo = (String) regA(camp, corso, p, arr(5, 9)).get("id"), codicePrimo = (String) rich(primo).get("codice");
        Foto prima = foto(primo);
        int righePrima = righe(camp).size();
        assertErrore(regR(segr, camp, nuovaIn(p, corso)), 409, "GIA_RICHIESTA");
        assertThat((List<Object>) ok(anteprimaR(segr, camp, nuovaIn(p, corso))).get("avvisi")).contains("GIA_RICHIESTA");
        assertThat(righe(camp)).hasSize(righePrima);
        assertThat(foto(primo)).isEqualTo(prima);
        // annullata o rinunciata, la persona puo chiederne un'altra (con un altro codice)
        assertThat(annullaR(primo, "Registrata per errore").statusCode()).isEqualTo(200);
        String secondo = (String) creato(regR(segr, camp, nuovaIn(p, corso))).get("id");
        assertThat((String) rich(secondo).get("codice")).isNotEqualTo(codicePrimo);
        rinuncia(secondo);
        String terzo = (String) creato(regR(segr, camp, nuovaIn(p, corso))).get("id");
        assertThat(stato(terzo)).isEqualTo("IN_GRADUATORIA");
        // chi ha una riconferma ancora valida non puo registrarne una nuova
        int righeCon = righe(camp).size();
        assertErrore(regR(segr, camp, nuovaIn(q, corso)), 409, "HA_RICONFERMA");
        assertThat((List<Object>) ok(anteprimaR(segr, camp, nuovaIn(q, corso))).get("avvisi")).contains("HA_RICONFERMA");
        assertThat(righe(camp)).hasSize(righeCon);
        // rinunciata la riconferma, si puo
        String rq = rid(camp, q);
        aVoceRiconferma(camp, null, rq);
        rinuncia(rq);
        creato(regR(segr, camp, nuovaIn(q, corso)));
    }

    @Test
    void lAnteprimaNonSalvaNienteEDiceDoveAndrebbeLaRichiesta() throws Exception {
        Grp g = gruppo(5, true);
        try {
            var st = stagioni(1)[0];
            String corso = corso("Corso anteprima"), altroCorso = corso("Corso estraneo");
            String turno = turno(corso, st, 3);
            String pX = persona("Iscrittanteprima"), pB = persona("Sorellanteprima"), r1p = persona("Primaarrivata");
            iscriviOggiMenoTrenta(turno, pX);
            legaTutore(tutoreDi(pX), pB);
            String camp = (String) campagna(st, null, null, corso).get("id");
            criteri(camp, "FRATELLO", "GRUPPO:" + g.id());
            apri(camp);
            regA(camp, corso, r1p, arr(10, 9));
            var a = ok(anteprimaR(segr, camp, nuovaIn(pB, corso)));
            assertThat(mappa(a.get("categoria"))).containsEntry("tipo", "FRATELLO").containsEntry("indice", 1);
            assertThat(num(a.get("posizione"))).isEqualTo(1);
            assertThat(num(a.get("totale"))).as("le righe del corso contando questa").isEqualTo(2);
            assertThat(num(a.get("postiPerINuovi"))).isEqualTo(2);
            assertThat((List<Object>) a.get("avvisi")).isEmpty();
            assertThat((List<Object>) a.get("fratelli")).isEmpty();
            var dichiarabili = elenco(a.get("gruppiDichiarabili")).stream().filter(x -> g.id().equals(x.get("gruppoId"))).toList();
            assertThat(dichiarabili).hasSize(1);
            assertThat(dichiarabili.getFirst()).containsEntry("nome", g.nome());
            assertThat(String.valueOf(dichiarabili.getFirst().get("frase"))).isNotBlank();
            assertThat(dichiarabili.getFirst().get("appartenenza")).isNull();
            // niente salvato
            assertThat(righe(camp)).hasSize(1);
            assertThat(mappa(campagnaGet(camp).get("contatoriNuove"))).containsEntry("totale", 1);
            // dopo la registrazione vera: la stessa categoria e la stessa posizione
            var vera = reg(camp, nuovaIn(pB, corso));
            assertThat(num(vera.get("posizione"))).isEqualTo(num(a.get("posizione")));
            assertThat(mappa(vera.get("categoria"))).containsEntry("tipo", "FRATELLO");
            assertThat((List<Object>) ok(anteprimaR(segr, camp, nuovaIn(pB, corso))).get("avvisi")).contains("GIA_RICHIESTA");
            // una persona nuova: niente fratelli, niente appartenenze, in fondo
            var inNuova = nuovaIn("x", corso);
            inNuova.put("persona", m("nuovaPersona", m("nome", "Sconosciuta", "cognome", "Provaanteprima", "dataNascita", null)));
            var an = ok(anteprimaR(segr, camp, inNuova));
            assertThat(mappa(an.get("categoria"))).containsEntry("tipo", "ARRIVO");
            assertThat((List<Object>) an.get("fratelli")).isEmpty();
            assertThat(elenco(an.get("gruppiDichiarabili")).stream().filter(x -> g.id().equals(x.get("gruppoId"))).findFirst().orElseThrow().get("appartenenza")).isNull();
            assertThat(righe(camp)).as("l'anteprima di una persona nuova non la crea").hasSize(2);
            // la validazione leggera: corso fuori dalla campagna e preferenze sbagliate sono 400
            assertErrore(anteprimaR(segr, camp, nuovaIn(pB, altroCorso)), 400, null);
            var preferenzaSbagliata = nuovaIn(pB, corso);
            preferenzaSbagliata.put("qualsiasiTurno", false);
            preferenzaSbagliata.put("preferenze", List.of(UUID.randomUUID().toString()));
            assertErrore(anteprimaR(segr, camp, preferenzaSbagliata), 400, null);
        } finally {
            eliminaGruppi(g);
        }
    }

    @Test
    void lAnteprimaDopoLaChiusuraDiceDopoChiusuraInFondoEAvvisaPrecedenzeChiuse() throws Exception {
        var f = scenaChiusura(2);
        String n = persona("Arrivataora");
        var a = ok(anteprimaR(segr, f.s.camp, nuovaIn(n, f.s.corso)));
        assertThat(mappa(a.get("categoria"))).containsEntry("tipo", "DOPO_CHIUSURA").containsEntry("indice", 3);
        assertThat(num(a.get("totale"))).isEqualTo(3);
        assertThat(num(a.get("posizione"))).as("in fondo").isEqualTo(3);
        assertThat((List<Object>) a.get("avvisi")).contains("PRECEDENZE_CHIUSE");
        assertThat(righe(f.s.camp)).hasSize(2);
    }

    @Test
    void modificareUnaNuovaCambiaLeScelteESegnaLEventoSenzaToccareCodiceEArrivo() throws Exception {
        Grp g = gruppo(5, true);
        try {
            var s = sn(null, null);
            String t2 = turno(s.corso, s.st, null);
            String p = persona("Damodificare");
            var creata = regA(s.camp, s.corso, p, arr(3, 9));
            String id = (String) creata.get("id"), codice = (String) creata.get("codice");
            Map<String, Object> corpo = m("volte", 2, "preferenze", List.of(s.turno, t2), "qualsiasiTurno", false, "stessoTurnoDi", null, "richiedenteId", null,
                "gruppi", List.of(), "arrivataIl", null, "nota", "Ha chiamato per aggiungere un turno", "confermaPeggiorano", null);
            var d = ok(segr.put("/api/campagne/richieste/" + id, js(corpo)));
            assertThat(d).containsEntry("volte", 2).containsEntry("qualsiasiTurno", false).containsEntry("codice", codice).containsEntry("stato", "IN_GRADUATORIA");
            assertThat(elenco(d.get("preferenze"))).extracting(t -> t.get("lezioneId")).containsExactly(s.turno, t2);
            assertThat(Instant.parse((String) d.get("arrivataIl"))).isEqualTo(Instant.parse((String) creata.get("arrivataIl")));
            var ev = ultimoEvento(id);
            assertThat(ev).containsEntry("tipo", "MODIFICATA").containsEntry("nota", "Ha chiamato per aggiungere un turno");
            // le stesse validazioni della registrazione: niente salvato
            Foto prima = foto(id);
            Map<String, Object> sbagliato = new LinkedHashMap<>(corpo);
            sbagliato.put("volte", 3);
            assertErrore(segr.put("/api/campagne/richieste/" + id, js(sbagliato)), 400, null);
            assertThat(foto(id)).isEqualTo(prima);
            // si possono solo aggiungere gruppi dichiarati
            Map<String, Object> conGruppo = new LinkedHashMap<>(corpo);
            conGruppo.put("gruppi", List.of(m("gruppoId", g.id(), "verificato", false)));
            ok(segr.put("/api/campagne/richieste/" + id, js(conGruppo)));
            assertThat(elenco(rich(id).get("gruppiDichiarati"))).hasSize(1);
            // una richiesta annullata non si modifica
            assertThat(annullaR(id, "Registrata per errore").statusCode()).isEqualTo(200);
            Foto annullata = foto(id);
            var r = segr.put("/api/campagne/richieste/" + id, js(corpo));
            assertThat(r.statusCode()).as(r.body()).isIn(400, 409);
            assertThat(foto(id)).isEqualTo(annullata);
        } finally {
            eliminaGruppi(g);
        }
    }

    @Test
    void fratelliNelloStessoTurnoSiVedonoESiCollegano() throws Exception {
        var s = sn(null, null);
        String pA = persona("Fratelloa"), pB = persona("Fratellob");
        legaTutore(tutoreDi(pA), pB);
        var inA = nuovaIn(pA, s.corso);
        inA.put("qualsiasiTurno", false);
        inA.put("preferenze", List.of(s.turno));
        String rA = (String) reg(s.camp, inA).get("id");
        var a = ok(anteprimaR(segr, s.camp, nuovaIn(pB, s.corso)));
        var fratelli = elenco(a.get("fratelli"));
        assertThat(fratelli).hasSize(1);
        assertThat(fratelli.getFirst()).containsEntry("richiestaId", rA).containsEntry("personaId", pA);
        assertThat(String.valueOf(fratelli.getFirst().get("nome"))).contains("Fratelloa");
        var inB = nuovaIn(pB, s.corso);
        inB.put("stessoTurnoDi", rA);
        var creata = reg(s.camp, inB);
        var collegata = mappa(creata.get("stessoTurnoDi"));
        assertThat(collegata).containsEntry("richiestaId", rA);
        assertThat(String.valueOf(collegata.get("nome"))).isNotBlank();
        // con l'impostazione spenta: nessun fratello nell'anteprima e 400 se si prova a collegare
        var s2 = sn(null, m("fratelliStessoTurno", false));
        String pC = persona("Fratelloc"), pD = persona("Fratellod");
        legaTutore(tutoreDi(pC), pD);
        String rC = (String) regA(s2.camp, s2.corso, pC, arr(2, 9)).get("id");
        assertThat((List<Object>) ok(anteprimaR(segr, s2.camp, nuovaIn(pD, s2.corso))).get("fratelli")).isEmpty();
        var inD = nuovaIn(pD, s2.corso);
        inD.put("stessoTurnoDi", rC);
        assertErrore(regR(segr, s2.camp, inD), 400, null);
        assertThat(righe(s2.camp)).hasSize(1);
    }

    // ═══ Proposta di un turno e risposta ════════════════════════════════════════════════════════════════════════

    @Test
    void proponiUnTurnoAVoceFaLaPropostaConLaScadenzaDiBaseOQuellaDelGruppoPiuGenerosoVerificato() throws Exception {
        Grp g7 = gruppo(7, true);
        try {
            var s = sn(5, null);
            String p1 = persona("Proposta1"), p2 = persona("Proposta2"), p3 = persona("Proposta3"), p4 = persona("Proposta4"), p5 = persona("Proposta5"), p6 = persona("Proposta6");
            creaId(segr, "/api/clienti/" + p2 + "/gruppi", js(m("gruppoId", g7.id())));
            String r1 = (String) regA(s.camp, s.corso, p1, arr(9, 9)).get("id");
            String r2 = (String) regA(s.camp, s.corso, p2, arr(8, 9)).get("id");
            var in3 = conGruppo(nuovaIn(p3, s.corso), g7, arr(7, 9));
            String r3 = (String) reg(s.camp, in3).get("id");
            String r4 = (String) regA(s.camp, s.corso, p4, arr(6, 9)).get("id");
            String r5 = (String) regA(s.camp, s.corso, p5, arr(5, 9)).get("id");
            String r6 = (String) regA(s.camp, s.corso, p6, arr(4, 9)).get("id");
            LocalDate oggi = oggi();
            var d1 = proponiAVoce(r1, null, s.turno);
            assertThat(d1).containsEntry("stato", "PROPOSTA");
            assertDate(d1.get("scadeIl"), oggi.plusDays(3));
            assertThat(mappa(d1.get("proposta"))).containsEntry("tipo", "NUOVA").containsEntry("stato", "APERTA");
            assertThat(elenco(mappa(d1.get("proposta")).get("turni"))).extracting(t -> t.get("lezioneId")).containsExactly(s.turno);
            var ev = ultimoEvento(r1);
            assertThat(ev).containsEntry("tipo", "AVVISATA").containsEntry("canale", "TELEFONO");
            assertDate(proponiAVoce(r2, null, s.turno).get("scadeIl"), oggi.plusDays(7));            // il gruppo verificato: 7 invece di 3
            assertDate(proponiAVoce(r3, null, s.turno).get("scadeIl"), oggi.plusDays(3));            // il gruppo solo dichiarato non conta
            assertDate(proponiAVoce(r4, oggi.plusDays(5).toString(), s.turno).get("scadeIl"), oggi.plusDays(5));
            // il giorno in cui si e avvisata la famiglia
            String ieri = oggi.minusDays(1).toString();
            ok(proponiR(segr, r6, List.of(s.turno), null, "A_VOCE", m("giorno", ieri)));
            assertThat(ultimoEvento(r6)).containsEntry("tipo", "AVVISATA").containsEntry("giorno", ieri);
            // una scadenza nel passato: 400 e niente salvato
            Foto prima = foto(r5);
            assertErrore(proponiR(segr, r5, List.of(s.turno), ieri, "A_VOCE", null), 400, null);
            assertThat(foto(r5)).isEqualTo(prima);
            assertThat(prima.stato()).isEqualTo("IN_GRADUATORIA");
            assertThat(prima.proposte()).isZero();
            // una richiesta gia in proposta non si propone di nuovo
            assertErrore(proponiR(segr, r1, List.of(s.turno), null, "A_VOCE", null), 409, "STATO_NON_VALIDO");
        } finally {
            eliminaGruppi(g7);
        }
    }

    @Test
    void proponiPerEmailInviaLaMailESenzaEmailDa409SenzaEmailENienteSalvato() throws Exception {
        var s = sn(5, null);
        String pE = persona("Conemail"), pN = persona("Senzaemail");
        String mail = "famiglia" + sfx() + "@example.org";
        conEmail(pE, mail);
        String rE = (String) regA(s.camp, s.corso, pE, arr(3, 9)).get("id");
        String rN = (String) regA(s.camp, s.corso, pN, arr(2, 9)).get("id");
        var d = ok(proponiR(segr, rE, List.of(s.turno), null, "EMAIL", null));
        assertThat(d).containsEntry("stato", "PROPOSTA");
        assertThat(mappa(d.get("proposta"))).containsEntry("tipo", "NUOVA").containsEntry("stato", "APERTA");
        assertThat(ultimoEvento(rE)).containsEntry("tipo", "INVIATA");
        assertThat(casella.per(mail)).singleElement().satisfies(msg -> {
            assertThat(msg.getSubject()).isNotBlank().doesNotContain("{").doesNotContain("}");
            assertThat(msg.getText()).isNotBlank().doesNotContain("{").doesNotContain("}");
        });
        Foto prima = foto(rN);
        assertErrore(proponiR(segr, rN, List.of(s.turno), null, "EMAIL", null), 409, "SENZA_EMAIL");
        assertThat(foto(rN)).as("senza email non si salva niente: si usa «a voce»").isEqualTo(prima);
        assertThat(prima.stato()).isEqualTo("IN_GRADUATORIA");
        assertThat(prima.proposte()).isZero();
        assertThat(proponiAVoce(rN, null, s.turno)).containsEntry("stato", "PROPOSTA");
    }

    @Test
    void unTurnoPienoChiedeIlSoprannumeroEIlNumeroDeiTurniDeveEssereQuelloDelleVolte() throws Exception {
        var s = sn(1, null);
        String tB = turno(s.corso, s.st, null);
        String altro = corso("Altro corso"), tAltro = turno(altro, s.st, null);
        String occupante = persona("Occupante");
        iscriviOggiMenoTrenta(s.turno, occupante);
        String p = persona("Chiedeilpieno"), q = persona("Duevolte"), z = persona("Turnoaltrui");
        String r = (String) regA(s.camp, s.corso, p, arr(5, 9)).get("id");
        var inQ = nuovaIn(q, s.corso);
        inQ.put("volte", 2);
        inQ.put("arrivataIl", arr(4, 9));
        inQ.put("nota", "Email letta il giorno dopo");
        String rq = (String) reg(s.camp, inQ).get("id");
        String rz = (String) regA(s.camp, s.corso, z, arr(3, 9)).get("id");
        // turno pieno
        Foto prima = foto(r);
        var piena = proponiR(segr, r, List.of(s.turno), null, "A_VOCE", null);
        assertErrore(piena, 409, "TURNO_PIENO");
        assertThat(piena.body()).as("dice quale turno e pieno").contains(s.turno);
        assertThat(foto(r)).isEqualTo(prima);
        assertThat(proponiR(segr, r, List.of(s.turno), null, "A_VOCE", m("soprannumero", false)).statusCode()).isEqualTo(409);
        assertThat(ok(proponiR(segr, r, List.of(s.turno), null, "A_VOCE", m("soprannumero", true)))).containsEntry("stato", "PROPOSTA");
        // numero di turni diverso dalle volte, ripetuti, di un altro corso: 400
        Foto prima2 = foto(rq);
        assertErrore(proponiR(segr, rq, List.of(tB), null, "A_VOCE", null), 400, null);
        assertErrore(proponiR(segr, rq, List.of(tB, tB), null, "A_VOCE", null), 400, null);
        assertErrore(proponiR(segr, rq, List.of(tB, tB, s.turno), null, "A_VOCE", null), 400, null);
        assertThat(foto(rq)).isEqualTo(prima2);
        Foto prima3 = foto(rz);
        assertErrore(proponiR(segr, rz, List.of(tAltro), null, "A_VOCE", null), 400, null);
        assertThat(foto(rz)).isEqualTo(prima3);
        // due volte: con un turno pieno serve il soprannumero, con due liberi no
        assertErrore(proponiR(segr, rq, List.of(s.turno, tB), null, "A_VOCE", null), 409, "TURNO_PIENO");
        assertThat(foto(rq)).isEqualTo(prima2);
        assertThat(ok(proponiR(segr, rq, List.of(s.turno, tB), null, "A_VOCE", m("soprannumero", true)))).containsEntry("stato", "PROPOSTA");
        assertThat(elenco(mappa(rich(rq).get("proposta")).get("turni"))).hasSize(2);
    }

    private boolean iscrittoIl(String turno, String persona, LocalDate data) throws Exception {
        var r = ok(segr.get("/api/lezioni/" + turno + "/iscritti?data=" + data));
        return elenco(r.get("iscritti")).stream().anyMatch(i -> persona.equals(i.get("personaId")));
    }

    @Test
    void confermaSenzaIscriviDiventaAccettataConIscriviIscrittaERinunciaDaAccettataLiberaIlPosto() throws Exception {
        var s = sn(5, null);
        String p1 = persona("Accetta"), p2 = persona("Siiscrive"), p3 = persona("Senzaproposta");
        String r1 = (String) regA(s.camp, s.corso, p1, arr(5, 9)).get("id");
        String r2 = (String) regA(s.camp, s.corso, p2, arr(4, 9)).get("id");
        String r3 = (String) regA(s.camp, s.corso, p3, arr(3, 9)).get("id");
        proponiAVoce(r1, null, s.turno);
        proponiAVoce(r2, null, s.turno);
        var a = ok(risposta(segr, r1, "CONFERMA", null, "Conferma allo sportello", null));
        assertThat(a).containsEntry("stato", "ACCETTATA");
        assertThat(statoUltimaProposta(r1)).isEqualTo("ACCETTATA");
        assertThat(ultimoEvento(r1)).containsEntry("tipo", "CONFERMA").containsEntry("perContoDellaFamiglia", true);
        var i = ok(risposta(segr, r2, "CONFERMA", null, null, iscriviIn(s.turno)));
        assertThat(i).containsEntry("stato", "ISCRITTA");
        LocalDate dal = campagnaGet(s.camp).get("dal") == null ? s.st.dal() : LocalDate.parse((String) campagnaGet(s.camp).get("dal"));
        assertThat(iscrittoIl(s.turno, p2, dal)).as("la conferma con iscrivi iscrive al turno").isTrue();
        assertThat(quanti(r2, "ISCRITTA")).isEqualTo(1);
        // chi non ha una proposta non conferma
        Foto prima = foto(r3);
        assertErrore(risposta(segr, r3, "CONFERMA", null, null, null), 409, "STATO_NON_VALIDO");
        assertThat(foto(r3)).isEqualTo(prima);
        // la rinuncia da accettata e valida
        assertThat(rinuncia(r1)).containsEntry("stato", "RINUNCIATA");
        assertThat(ultimoEvento(r1)).containsEntry("tipo", "RINUNCIA");
    }

    @Test
    void rifiutareIlTurnoConRestaTornaInGraduatoriaEscludeIlTurnoEPoiSiRimette() throws Exception {
        var s = sn(5, null);
        String t2 = turno(s.corso, s.st, null);
        String p = persona("Rifiutaturno");
        var in = nuovaIn(p, s.corso);
        in.put("qualsiasiTurno", false);
        in.put("preferenze", List.of(s.turno, t2));
        in.put("arrivataIl", arr(4, 9));
        in.put("nota", "Email letta il giorno dopo");
        String r = (String) reg(s.camp, in).get("id");
        proponiAVoce(r, null, s.turno);
        String ieri = oggi().minusDays(1).toString();
        var d = ok(risposta(segr, r, "RIFIUTA_TURNO", ieri, "Il lunedi non possono", m("canale", "TELEFONO")));
        assertThat(d).containsEntry("stato", "IN_GRADUATORIA");
        assertThat(elenco(d.get("turniEsclusi"))).extracting(t -> t.get("lezioneId")).containsExactly(s.turno);
        assertThat(elenco(d.get("preferenze"))).extracting(t -> t.get("lezioneId")).containsExactly(t2);
        assertThat(statoUltimaProposta(r)).isEqualTo("RIFIUTATA");
        var ev = ultimoEvento(r);
        assertThat(ev).containsEntry("tipo", "RIFIUTO_TURNO").containsEntry("canale", "TELEFONO").containsEntry("giorno", ieri)
            .containsEntry("nota", "Il lunedi non possono").containsEntry("perContoDellaFamiglia", true);
        assertThat(righeG(grad(s.camp, s.corso))).extracting(x -> x.get("personaId")).as("resta in graduatoria").contains(p);
        // quel turno non le si propone piu
        Foto prima = foto(r);
        assertErrore(proponiR(segr, r, List.of(s.turno), null, "A_VOCE", null), 409, "TURNO_ESCLUSO");
        assertThat(foto(r)).isEqualTo(prima);
        // rimesso tra le preferenze torna ammesso
        Map<String, Object> corpo = m("volte", 1, "preferenze", List.of(t2, s.turno), "qualsiasiTurno", false, "stessoTurnoDi", null, "richiedenteId", null,
            "gruppi", List.of(), "arrivataIl", null, "nota", "Ci ha ripensato", "confermaPeggiorano", null);
        var rimessa = ok(segr.put("/api/campagne/richieste/" + r, js(corpo)));
        assertThat((List<Object>) rimessa.get("turniEsclusi")).isEmpty();
        assertThat(ok(proponiR(segr, r, List.of(s.turno), null, "A_VOCE", null))).containsEntry("stato", "PROPOSTA");
    }

    @Test
    void rifiutareIlTurnoConEsceRinunciaELaRichiestaVaFuoriDallaGraduatoria() throws Exception {
        var s = sn(5, m("rifiutoTurno", "ESCE"));
        String p = persona("Esce");
        String r = (String) regA(s.camp, s.corso, p, arr(4, 9)).get("id");
        proponiAVoce(r, null, s.turno);
        var d = ok(risposta(segr, r, "RIFIUTA_TURNO", null, "Non va bene nessun orario", null));
        assertThat(d).containsEntry("stato", "RINUNCIATA");
        assertThat(ultimoEvento(r)).containsEntry("tipo", "RIFIUTO_TURNO");
        var gr = grad(s.camp, s.corso);
        assertThat(righeG(gr)).isEmpty();
        assertThat(elenco(gr.get("fuori"))).extracting(x -> x.get("personaId")).containsExactly(p);
    }

    @Test
    void rifiutareIlTurnoDiUnaRiconfermaDa400EDiUnaNuovaSenzaPropostaNonVale() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso rifiuto");
        String turno = turno(corso, st, null);
        String q = persona("Riconfermarifiuta"), p = persona("Nuovasenzaproposta");
        String isc = iscriviOggiMenoTrenta(turno, q);
        String camp = (String) campagna(st, null, null, corso).get("id");
        criteri(camp, "FREQUENTAVA");
        assertThat(prepara(camp, voce(isc, corso))).containsEntry("preparate", 1);
        apri(camp);
        String rq = rid(camp, q);
        aVoceRiconferma(camp, null, rq);
        Foto prima = foto(rq);
        assertErrore(risposta(segr, rq, "RIFIUTA_TURNO", null, null, null), 400, null);
        assertThat(foto(rq)).isEqualTo(prima);
        String rp = (String) regA(camp, corso, p, arr(2, 9)).get("id");
        Foto prima2 = foto(rp);
        var r = risposta(segr, rp, "RIFIUTA_TURNO", null, null, null);
        assertThat(r.statusCode()).as("serve una proposta aperta: " + r.body()).isIn(400, 409);
        assertThat(foto(rp)).isEqualTo(prima2);
    }

    @Test
    void rinunciareDaInGraduatoriaPortaARinunciataFuoriDallaGraduatoria() throws Exception {
        var s = sn(5, null);
        String p1 = persona("Resta"), p2 = persona("Ritira");
        regA(s.camp, s.corso, p1, arr(5, 9));
        String r2 = (String) regA(s.camp, s.corso, p2, arr(4, 9)).get("id");
        assertThat(rinuncia(r2)).containsEntry("stato", "RINUNCIATA");
        assertThat(ultimoEvento(r2)).containsEntry("tipo", "RINUNCIA").containsEntry("perContoDellaFamiglia", true);
        var gr = grad(s.camp, s.corso);
        assertThat(ordine(gr)).containsExactly(p1);
        assertThat(elenco(gr.get("fuori"))).extracting(x -> x.get("personaId")).containsExactly(p2);
        assertThat(mappa(campagnaGet(s.camp).get("contatoriNuove"))).containsEntry("totale", 2).containsEntry("inGraduatoria", 1).containsEntry("rinunciate", 1);
    }

    @Test
    void ripristinareUnaNuovaScadutaLaRiportaInPropostaSugliStessiTurni() throws Exception {
        var s = sn(2, null);
        String p = persona("Scadutaripristinata");
        String r = (String) regA(s.camp, s.corso, p, arr(5, 9)).get("id");
        orologio.alle("2025-05-10T10:00");
        proponiAVoce(r, "2025-05-12", s.turno);
        orologio.alle("2025-05-13T00:05");
        assertThat(scadenze.scadiOggi()).isGreaterThanOrEqualTo(1);
        assertThat(stato(r)).isEqualTo("SCADUTA");
        var d = ok(ripristina(r, null));
        assertThat(d).containsEntry("stato", "PROPOSTA");
        assertDate(d.get("scadeIl"), LocalDate.of(2025, 5, 16));                   // oggi + 3
        var pr = mappa(rich(r).get("proposta"));
        assertThat(pr).containsEntry("tipo", "NUOVA").containsEntry("stato", "APERTA");
        assertThat(elenco(pr.get("turni"))).extracting(t -> t.get("lezioneId")).containsExactly(s.turno);
        assertThat(elenco(rich(r).get("proposte"))).hasSize(2);
        assertThat(ultimoEvento(r)).containsEntry("tipo", "RIPRISTINATA");
        assertErrore(ripristina(r, null), 409, "STATO_NON_VALIDO");
    }

    // ═══ Rientra tra le nuove ═══════════════════════════════════════════════════════════════════════════════════

    @Test
    void unaRiconfermaScadutaRientraTraLeNuoveEDiventaChiusa() throws Exception {
        var st = stagioni(2);
        Stg cur = st[0], prec = st[1];
        String corso = corso("Corso rientro");
        String tPrec = turno(corso, prec, null);
        turno(corso, cur, null);
        String p = persona("Rientrante");
        String isc = iscrivi(tPrec, p, prec.dal(), prec.al());
        String camp = (String) campagna(cur, null, m("dataRiferimento", prec.al().minusDays(10).toString()), corso).get("id");
        criteri(camp, "FREQUENTAVA");
        assertThat(prepara(camp, voce(isc, corso))).containsEntry("preparate", 1);
        apri(camp);
        String rc = rid(camp, p);
        orologio.alle("2025-05-10T10:00");
        aVoceRiconferma(camp, "2025-05-12", rc);
        orologio.alle("2025-05-13T00:05");
        assertThat(scadenze.scadiOggi()).isGreaterThanOrEqualTo(1);
        assertThat(stato(rc)).isEqualTo("SCADUTA");
        var nuova = creato(segr.post("/api/campagne/richieste/" + rc + "/rientra-nuova", js(m("canale", "TELEFONO", "nota", "Ha chiamato dopo la scadenza"))));
        String idNuova = (String) nuova.get("id");
        assertThat(nuova).containsEntry("tipo", "NUOVA").containsEntry("stato", "IN_GRADUATORIA").containsEntry("personaId", p).containsEntry("corsoId", corso)
            .containsEntry("daRichiestaId", rc);
        String codice = (String) nuova.get("codice");
        assertThat(codice).matches("^" + campagnaGet(camp).get("prefisso") + "-[" + ALFABETO + "]{6}$");
        assertThat(mappa(nuova.get("categoria"))).containsEntry("tipo", "FREQUENTAVA").containsEntry("nome", "Frequentava prima");
        Instant atteso = java.time.LocalDateTime.parse("2025-05-13T00:05").atZone(ROMA).toInstant();
        assertThat(Duration.between(atteso, Instant.parse((String) nuova.get("arrivataIl"))).abs()).as("arrivata adesso").isLessThan(Duration.ofSeconds(10));
        var riconferma = rich(rc);
        assertThat(riconferma).containsEntry("stato", "CHIUSA").containsEntry("versoRichiestaId", idNuova);
        var ev = ultimoEvento(rc);
        assertThat(ev).containsEntry("tipo", "RIENTRATA");
        assertThat(String.valueOf(ev.get("nota"))).contains(codice);
        assertThat(rich(idNuova)).containsEntry("daRichiestaId", rc);
        var gr = grad(camp, corso);
        assertThat(ordine(gr)).containsExactly(p);
        assertThat(pos(gr, p)).isEqualTo(1);
        // una riconferma chiusa non rientra una seconda volta
        Foto prima = foto(rc);
        assertErrore(segr.post("/api/campagne/richieste/" + rc + "/rientra-nuova", js(m("canale", "SPORTELLO", "nota", null))), 409, "STATO_NON_VALIDO");
        assertThat(foto(rc)).isEqualTo(prima);
    }

    @Test
    void rientraTraLeNuoveSoloSeScadutaESenzaUnaNuovaAttivaDellaStessaPersona() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso rientro");
        String turno = turno(corso, st, null);
        String q1 = persona("Aspetta"), q2 = persona("Scadeegiachiede");
        String i1 = iscriviOggiMenoTrenta(turno, q1), i2 = iscriviOggiMenoTrenta(turno, q2);
        String camp = (String) campagna(st, null, null, corso).get("id");
        criteri(camp, "FREQUENTAVA");
        assertThat(prepara(camp, voce(i1, corso), voce(i2, corso))).containsEntry("preparate", 2);
        apri(camp);
        String r1 = rid(camp, q1), r2 = rid(camp, q2);
        orologio.alle("2025-05-10T10:00");
        aVoceRiconferma(camp, "2025-05-12", r2);
        aVoceRiconferma(camp, "2025-05-30", r1);
        orologio.alle("2025-05-13T00:05");
        scadenze.scadiOggi();
        assertThat(stato(r2)).isEqualTo("SCADUTA");
        assertThat(stato(r1)).isEqualTo("PROPOSTA");
        // la riconferma scaduta non impedisce di registrare una nuova
        String nuovaQ2 = (String) creato(regR(segr, camp, nuovaIn(q2, corso))).get("id");
        int righePrima = righe(camp).size();
        Foto f1 = foto(r1), f2 = foto(r2);
        assertErrore(segr.post("/api/campagne/richieste/" + r2 + "/rientra-nuova", js(m("canale", "SPORTELLO", "nota", null))), 409, "GIA_RICHIESTA");
        assertErrore(segr.post("/api/campagne/richieste/" + r1 + "/rientra-nuova", js(m("canale", "SPORTELLO", "nota", null))), 409, "STATO_NON_VALIDO");
        assertThat(foto(r1)).isEqualTo(f1);
        assertThat(foto(r2)).isEqualTo(f2);
        assertThat(righe(camp)).hasSize(righePrima);
        assertThat(stato(nuovaQ2)).isEqualTo("IN_GRADUATORIA");
    }

    // ═══ Posti per i nuovi e linea «Fin qui c'è posto» ══════════════════════════════════════════════════════════

    @Test
    void iPostiPerINuoviContanoGliIscrittiLeRiconfermeEIlPassaggioSenzaTurnoMaNonLeProposteDelleNuove() throws Exception {
        var st = stagioni(1)[0];
        String corsoX = corso("Corso posti"), corsoY = corsoCon("Corso di provenienza", corsoX);
        String tX1 = turno(corsoX, st, 5), tX2 = turno(corsoX, st, 3), tY = turno(corsoY, st, null);
        String i1p = persona("Iscrittauno"), i2p = persona("Iscrittadue"), jp = persona("Passante");
        String i1 = iscriviOggiMenoTrenta(tX1, i1p), i2 = iscriviOggiMenoTrenta(tX1, i2p), j = iscriviOggiMenoTrenta(tY, jp);
        esito(tY, jp, "PASSA");
        // CAMBIATO (backend): il corso di provenienza sta nella campagna (la riconferma nasce dagli iscritti dei corsi della campagna)
        String camp = (String) campagna(st, null, null, corsoX, corsoY).get("id");
        criteri(camp, "FREQUENTAVA");
        assertThat(num(rigaCorso(camp, corsoX).get("postiPerINuovi"))).as("(5 - 2) + (3 - 0)").isEqualTo(6);
        assertThat(prepara(camp, voce(i1, corsoX), voce(i2, corsoX), voce(j, corsoX))).containsEntry("preparate", 3);
        // i due che continuano sono gia iscritti e hanno la bozza sullo stesso turno: si contano una volta; il passante non ha turno e prende un posto del corso
        assertThat(num(rigaCorso(camp, corsoX).get("postiPerINuovi"))).as("(5 - 2) + 3 - 1").isEqualTo(5);
        apri(camp);
        assertThat(num(rigaCorso(camp, corsoX).get("postiPerINuovi"))).isEqualTo(5);
        String n1 = persona("Nuovauno"), n2 = persona("Nuovadue"), n3 = persona("Nuovatre");
        String r1 = (String) regA(camp, corsoX, n1, arr(5, 9)).get("id");
        regA(camp, corsoX, n2, arr(4, 9));
        regA(camp, corsoX, n3, arr(3, 9));
        proponiAVoce(r1, null, tX2);
        assertThat(num(rigaCorso(camp, corsoX).get("postiPerINuovi"))).as("una nuova con proposta non riduce i posti per i nuovi").isEqualTo(5);
        assertThat(num(rigaCorso(camp, corsoX).get("nuove"))).isEqualTo(3);
        var gr = grad(camp, corsoX);
        assertThat(num(gr.get("postiPerINuovi"))).isEqualTo(5);
        assertThat(righeG(gr)).extracting(r -> r.get("entroIPosti")).containsExactly(true, true, true);
    }

    @Test
    void laLineaSommaLeVolteAServiziEIPostiSonoQuelliDeiTurniDelCorso() throws Exception {
        var s = sn(2, null);
        turno(s.corso, s.st, 2);
        String[] p = new String[4];
        int[] volte = {2, 1, 2, 1};
        for (int i = 0; i < 4; i++) {
            p[i] = persona("Linea" + i);
            var in = nuovaIn(p[i], s.corso);
            in.put("volte", volte[i]);
            in.put("arrivataIl", arr(10 - i, 9));
            in.put("nota", "Email letta il giorno dopo");
            reg(s.camp, in);
        }
        var gr = grad(s.camp, s.corso);
        assertThat(num(gr.get("postiPerINuovi"))).isEqualTo(4);
        assertThat(ordine(gr)).containsExactly(p);
        assertThat(righeG(gr)).extracting(r -> r.get("volte")).containsExactly(2, 1, 2, 1);
        assertThat(righeG(gr)).as("somme progressive 2, 3, 5, 6 contro 4 posti").extracting(r -> r.get("entroIPosti")).containsExactly(true, true, false, false);
        assertThat(num(rigaCorso(s.camp, s.corso).get("postiPerINuovi"))).isEqualTo(4);
    }

    @Test
    void conUnTurnoSenzaLimiteIPostiPerINuoviSonoNullETutteLeRigheSonoDentro() throws Exception {
        var s = sn(null, null);
        for (int i = 0; i < 3; i++) {
            var in = nuovaIn(persona("Senzalimite" + i), s.corso);
            in.put("volte", 7);
            in.put("arrivataIl", arr(10 - i, 9));
            in.put("nota", "Email letta il giorno dopo");
            reg(s.camp, in);
        }
        var gr = grad(s.camp, s.corso);
        assertThat(gr.get("postiPerINuovi")).isNull();
        assertThat(rigaCorso(s.camp, s.corso).get("postiPerINuovi")).isNull();
        assertThat(righeG(gr)).hasSize(3).extracting(r -> r.get("entroIPosti")).containsExactly(true, true, true);
    }

    @Test
    void ilCorsoELaCampagnaContanoLeNuoveNonAnnullateConIContatoriPerStato() throws Exception {
        var s = sn(5, null);
        String[] p = new String[5];
        String[] r = new String[5];
        for (int i = 0; i < 5; i++) {
            p[i] = persona("Conta" + i);
            r[i] = (String) regA(s.camp, s.corso, p[i], arr(10 - i, 9)).get("id");
        }
        proponiAVoce(r[1], null, s.turno);
        proponiAVoce(r[2], null, s.turno);
        conferma(r[2]);
        rinuncia(r[3]);
        assertThat(annullaR(r[4], "Registrata per errore").statusCode()).isEqualTo(200);
        assertThat(num(rigaCorso(s.camp, s.corso).get("nuove"))).as("le annullate non contano").isEqualTo(4);
        assertThat(mappa(campagnaGet(s.camp).get("contatoriNuove"))).containsEntry("totale", 4).containsEntry("inGraduatoria", 1).containsEntry("proposte", 1)
            .containsEntry("accettate", 1).containsEntry("iscritte", 0).containsEntry("scadute", 0).containsEntry("rinunciate", 1);
        var gr = grad(s.camp, s.corso);
        assertThat(righeG(gr)).hasSize(3);
        assertThat(elenco(gr.get("fuori"))).hasSize(1);
        assertThat(righeG(gr)).extracting(x -> x.get("personaId")).doesNotContain(p[4]);
    }

    // ═══ Ricevuta della domanda ═════════════════════════════════════════════════════════════════════════════════

    private static String testoPdf(byte[] pdf) throws Exception {
        var reader = new com.lowagie.text.pdf.PdfReader(pdf);
        var estrattore = new com.lowagie.text.pdf.parser.PdfTextExtractor(reader);
        var sb = new StringBuilder();
        for (int i = 1; i <= reader.getNumberOfPages(); i++) sb.append(estrattore.getTextFromPage(i)).append(' ');
        reader.close();
        return sb.toString().replaceAll("\\s+", " ");
    }

    private String ricevuta(ClientApi c, String richiesta, String codice) throws Exception {
        var r = c.scarica("/api/campagne/richieste/" + richiesta + "/ricevuta.pdf");
        assertThat(r.statusCode()).isEqualTo(200);
        assertThat(r.headers().firstValue("Content-Type").orElse("")).startsWith("application/pdf");
        String disposizione = r.headers().firstValue("Content-Disposition").orElse("");
        assertThat(disposizione).startsWith("inline").contains("ricevuta-" + codice + ".pdf");
        assertThat(new String(r.body(), 0, 4, StandardCharsets.ISO_8859_1)).isEqualTo("%PDF");
        return testoPdf(r.body());
    }

    @Test
    void laRicevutaHaCodiceNomePosizioneEGliAvvisiMaNessunAltroNome() throws Exception {
        Grp g = gruppo(5, true);
        try {
            var st = stagioni(1)[0];
            String corso = corso("Corso ricevuta");
            String t1 = turno(corso, st, null), t2 = turno(corso, st, null);
            LocalDate c = oggi().plusDays(5);
            String camp = (String) campagna(st, null, m("chiusuraPrecedenze", c.toString()), corso).get("id");
            criteri(camp, "FRATELLO", "GRUPPO:" + g.id());
            apri(camp);
            String pX = persona("Tobiaquattro", "Fratellovero"), pI = persona("Ilaria", "Provaricevuta"), pZ = persona("Zeno", "Provaricevuta");
            iscrivi(t1, pX, st.dal(), null);
            legaTutore(tutoreDi(pX), pI);
            var in = conGruppo(nuovaIn(pI, corso), g, arr(2, 10));
            in.put("volte", 2);
            in.put("qualsiasiTurno", false);
            in.put("preferenze", List.of(t1, t2));
            in.put("canale", "TELEFONO");
            var creata = reg(camp, in);
            var creataZ = regA(camp, corso, pZ, arr(1, 10));
            String codice = (String) creata.get("codice");
            String testo = ricevuta(segr, (String) creata.get("id"), codice);
            assertThat(testo).contains("Il tuo codice di domanda").contains(codice);
            assertThat(testo).contains("Tienilo: serve per sapere a che punto sei.");
            assertThat(testo).contains("Ilaria").contains("Provaricevuta");
            assertThat(testo).contains("Fratello o sorella");
            assertThat(testo).as("il gruppo dichiarato e ancora da verificare").contains(g.nome()).contains("(da verificare)");
            assertThat(testo).contains("1ª, indicativa fino al " + c.format(GG_MM_AAAA));
            assertThat(testo).contains("Non pubblichiamo elenchi con i nomi.");
            assertThat(testo).contains("Se ti proponiamo un turno, avrai 3 giorni per rispondere.");
            assertThat(testo).contains(NOMI_CORSI.get(corso));
            assertThat(testo).as("nessun altro nome: ne il fratello ne il motivo della categoria").doesNotContain("Tobiaquattro").doesNotContain("Fratellovero");
            // «qualsiasi turno»
            String testoZ = ricevuta(segr, (String) creataZ.get("id"), (String) creataZ.get("codice"));
            assertThat(testoZ.toLowerCase()).contains("qualsiasi turno");
            assertThat(testoZ).contains("Zeno").contains("Ordine di arrivo").contains("2ª, indicativa fino al " + c.format(GG_MM_AAAA));
            assertThat(testoZ).doesNotContain("Ilaria");
            assertThat(testoZ).doesNotContain("(da verificare)");
        } finally {
            eliminaGruppi(g);
        }
    }

    @Test
    void laRicevutaDopoLaFotografiaDicePosizioneDefinitivaEDopoLaChiusuraInFondoInOrdineDiArrivo() throws Exception {
        var f = scenaChiusura(2);
        String tardiva = persona("Troppotardi");
        var rt = regA(f.s.camp, f.s.corso, tardiva, qd(f.c.plusDays(1), 9, 0));
        scadenze.fotografaPrecedenze();
        String testo = ricevuta(segr, f.r.get(0), (String) rich(f.r.get(0)).get("codice"));
        assertThat(testo).contains("1ª");
        assertThat(testo).as("definitiva: niente «indicativa»").doesNotContain("indicativa");
        String testoTardiva = ricevuta(segr, (String) rt.get("id"), (String) rt.get("codice"));
        assertThat(testoTardiva).contains("in fondo, in ordine di arrivo");
        assertThat(testoTardiva).contains("Troppotardi");
    }

    @Test
    void laRicevutaPerEmailVaAiDestinatariDellaPersonaESenzaEmailNonRegistraNiente() throws Exception {
        var s = sn(null, null);
        String p1 = persona("Conindirizzo"), p2 = persona("Senzaindirizzo");
        String tutoreMail = "t" + sfx() + "@example.org";
        creaId(segr, "/api/clienti/" + p1 + "/tutori", js(m("nome", "Tutrice", "cognome", "Provaricevuta", "email", tutoreMail, "relazione", "MADRE", "comunicazioni", true)));
        String r1 = (String) regA(s.camp, s.corso, p1, arr(3, 9)).get("id");
        String r2 = (String) regA(s.camp, s.corso, p2, arr(2, 9)).get("id");
        int primaConAllegati = casella.conAllegati.size();
        var e = ok(segr.post("/api/campagne/richieste/" + r1 + "/ricevuta/email", "{}"));
        assertThat((String) e.get("stato")).as("con la posta di prova la mail parte; con la posta non configurata resta NON_INVIATA").isIn("INVIATA", "NON_INVIATA");
        assertThat((List<Object>) e.get("destinatari")).containsExactly(tutoreMail);
        assertThat(quanti(r1, "RICEVUTA")).isEqualTo(1);
        var ev = ultimoEvento(r1);
        assertThat(ev).containsEntry("tipo", "RICEVUTA").containsEntry("canale", "EMAIL");
        if ("INVIATA".equals(e.get("stato"))) assertThat(casella.conAllegati.size()).as("la ricevuta in PDF e allegata").isEqualTo(primaConAllegati + 1);
        // senza email: nessun invio e nessun evento
        var senza = ok(segr.post("/api/campagne/richieste/" + r2 + "/ricevuta/email", "{}"));
        assertThat(senza).containsEntry("stato", "SENZA_EMAIL");
        assertThat((List<Object>) senza.get("destinatari")).isEmpty();
        assertThat(quanti(r2, "RICEVUTA")).isZero();
    }

    @Test
    void laRicevutaESoloPerLeRichiesteNuove() throws Exception {
        var st = stagioni(1)[0];
        String corso = corso("Corso ricevuta riconferma");
        String turno = turno(corso, st, null);
        String q = persona("Riconfermata");
        String isc = iscriviOggiMenoTrenta(turno, q);
        String camp = (String) campagna(st, null, null, corso).get("id");
        criteri(camp, "FREQUENTAVA");
        prepara(camp, voce(isc, corso));
        apri(camp);
        String rq = rid(camp, q);
        var pdf = segr.scarica("/api/campagne/richieste/" + rq + "/ricevuta.pdf");
        assertThat(pdf.statusCode()).isBetween(400, 499).isNotEqualTo(403);
        var email = segr.post("/api/campagne/richieste/" + rq + "/ricevuta/email", "{}");
        assertThat(email.statusCode()).isBetween(400, 499).isNotEqualTo(403);
        assertThat(quanti(rq, "RICEVUTA")).isZero();
    }

    // ═══ Permessi e dati personali ══════════════════════════════════════════════════════════════════════════════

    @Test
    void loStaffSenzaIscrizioniNeCampagneNonEntraInNienteDellaFase2() throws Exception {
        var s = sn(null, m("chiusuraPrecedenze", oggi().plusDays(5).toString()));
        String p = persona("Protetta"), q = persona("Nonregistrata");
        var creata = regA(s.camp, s.corso, p, arr(2, 9));
        String id = (String) creata.get("id"), codice = (String) creata.get("codice");
        Map<String, Object> modifica = m("volte", 1, "preferenze", List.of(), "qualsiasiTurno", true, "stessoTurnoDi", null, "richiedenteId", null, "gruppi", List.of(),
            "arrivataIl", null, "nota", "Provo", "confermaPeggiorano", null);
        Foto prima = foto(id);
        List<HttpResponse<String>> risposte = List.of(
            staff.get("/api/campagne/" + s.camp + "/graduatoria?corso=" + s.corso),
            staff.get("/api/campagne/richieste/" + id),
            staff.post("/api/campagne/richieste/" + id + "/ricevuta/email", "{}"),
            anteprimaR(staff, s.camp, nuovaIn(q, s.corso)),
            regR(staff, s.camp, nuovaIn(q, s.corso)),
            staff.put("/api/campagne/richieste/" + id, js(modifica)),
            proponiR(staff, id, List.of(s.turno), null, "A_VOCE", null),
            risposta(staff, id, "RINUNCIA", null, null, null),
            staff.post("/api/campagne/richieste/" + id + "/rientra-nuova", js(m("canale", "SPORTELLO", "nota", null))),
            staff.get("/api/campagne/" + s.camp + "/criteri"),
            criteriR(staff, s.camp, "FREQUENTAVA"),
            staff.post("/api/campagne/richieste/" + id + "/categoria", js(m("indice", 1, "nota", "Provo", "confermaPeggiorano", true))));
        for (int i = 0; i < risposte.size(); i++) assert403(risposte.get(i));
        assert403(staff.scarica("/api/campagne/richieste/" + id + "/ricevuta.pdf"));
        // la ricerca per codice: 403 oppure nessun risultato, mai la richiesta
        var ricerca = staff.get("/api/campagne/richieste?codice=" + URLEncoder.encode(codice, StandardCharsets.UTF_8));
        if (ricerca.statusCode() != 403) {
            assertThat(ricerca.statusCode()).isEqualTo(200);
            assertThat(mappe(ricerca)).isEmpty();
        }
        assertThat(foto(id)).isEqualTo(prima);
        assertThat(righe(s.camp)).hasSize(1);
        assertThat(num(grad(s.camp, s.corso).get("totale"))).isEqualTo(1);
    }

    @Test
    void conIscrizioniSenzaCampagneSiRegistraEPropostaMaNonSiCambianoCriteriCategorieEDataDiArrivo() throws Exception {
        var s = sn(null, m("chiusuraPrecedenze", oggi().plusDays(5).toString()));
        String p0 = persona("Primaregistrata"), p1 = persona("Dopoleinuova");
        var creata = regA(s.camp, s.corso, p0, arr(2, 9));
        String id = (String) creata.get("id");
        Map<String, Object> modificaNormale = m("volte", 1, "preferenze", List.of(), "qualsiasiTurno", true, "stessoTurnoDi", null, "richiedenteId", null, "gruppi", List.of(),
            "arrivataIl", null, "nota", "Solo una nota", "confermaPeggiorano", null);
        Map<String, Object> modificaArrivo = new LinkedHashMap<>(modificaNormale);
        modificaArrivo.put("arrivataIl", arr(5, 9));
        modificaArrivo.put("nota", "Data corretta");
        senzaPermesso("SEGRETERIA", "CAMPAGNE", () -> {
            var s2 = come("segreteria@demo.leone");
            // legge
            assertThat(s2.get("/api/campagne/" + s.camp + "/criteri").statusCode()).isEqualTo(200);
            assertThat(s2.get("/api/campagne/" + s.camp + "/graduatoria?corso=" + s.corso).statusCode()).isEqualTo(200);
            assertThat(s2.get("/api/campagne/richieste/" + id).statusCode()).isEqualTo(200);
            // registra, modifica, propone, risponde, ricevuta
            assertThat(anteprimaR(s2, s.camp, nuovaIn(p1, s.corso)).statusCode()).isEqualTo(200);
            String nuova = (String) creato(regR(s2, s.camp, nuovaConArrivo(p1, s.corso, arr(1, 9)))).get("id");
            ok(s2.put("/api/campagne/richieste/" + nuova, js(modificaNormale)));
            ok(proponiR(s2, nuova, List.of(s.turno), null, "A_VOCE", null));
            ok(risposta(s2, nuova, "RINUNCIA", null, null, null));
            assertThat(s2.scarica("/api/campagne/richieste/" + id + "/ricevuta.pdf").statusCode()).isEqualTo(200);
            // non gestisce: criteri, categoria, data di arrivo
            Foto prima = foto(id);
            assert403(criteriR(s2, s.camp, "FREQUENTAVA"));
            assert403(s2.post("/api/campagne/richieste/" + id + "/categoria", js(m("indice", 1, "nota", "Provo", "confermaPeggiorano", true))));
            assert403(s2.put("/api/campagne/richieste/" + id, js(modificaArrivo)));
            assertThat(foto(id)).isEqualTo(prima);
            assertThat(criteriDi(s.camp)).extracting(c -> c.get("tipo")).containsExactly("FREQUENTAVA");
        });
        // con «Campagne» la data di arrivo si corregge (con la nota)
        var d = ok(coord.put("/api/campagne/richieste/" + id, js(modificaArrivo)));
        assertThat(Instant.parse((String) d.get("arrivataIl"))).isEqualTo(Instant.parse(arr(5, 9)));
    }

    @Test
    void conCampagneSenzaIscrizioniSiLeggeGraduatoriaRichiestaECriteriMaNonSiRegistra() throws Exception {
        var s = sn(null, null);
        String p = persona("Lettadacoordinatore"), q = persona("Nonregistrabile");
        var creata = regA(s.camp, s.corso, p, arr(2, 9));
        String id = (String) creata.get("id"), codice = (String) creata.get("codice");
        senzaPermesso("COORDINATORE", "ISCRIZIONI", () -> {
            var c2 = come("coordinatore@demo.leone");
            assertThat(c2.get("/api/campagne/" + s.camp + "/graduatoria?corso=" + s.corso).statusCode()).isEqualTo(200);
            assertThat(c2.get("/api/campagne/richieste/" + id).statusCode()).isEqualTo(200);
            assertThat(c2.get("/api/campagne/" + s.camp + "/criteri").statusCode()).isEqualTo(200);
            var ricerca = c2.get("/api/campagne/richieste?codice=" + URLEncoder.encode(codice, StandardCharsets.UTF_8));
            assertThat(ricerca.statusCode()).isEqualTo(200);
            assertThat(mappe(ricerca)).hasSize(1);
            assert403(anteprimaR(c2, s.camp, nuovaIn(q, s.corso)));
            assert403(regR(c2, s.camp, nuovaIn(q, s.corso)));
            assert403(proponiR(c2, id, List.of(s.turno), null, "A_VOCE", null));
            assert403(c2.scarica("/api/campagne/richieste/" + id + "/ricevuta.pdf"));
        });
        assertThat(righe(s.camp)).hasSize(1);
        assertThat(stato(id)).isEqualTo("IN_GRADUATORIA");
    }

    @Test
    void unaCampagnaDiUnAltroImpiantoDa403EIlSuoCodiceNonSiTrovaDaChiNonHaQuellImpianto() throws Exception {
        var st = stagioni(1)[0];
        String altroImpianto = UUID.randomUUID().toString(), corsoAltro = UUID.randomUUID().toString(), x = sfx();
        db.update("insert into impianto (id, sede_id, disciplina_id, nome) values (?::uuid, ?::uuid, ?::uuid, ?)", altroImpianto, SEDE, DISCIPLINA, "Altro impianto " + x);
        db.update("insert into corso (id, impianto_id, nome, tipo) values (?::uuid, ?::uuid, ?, 'SCUOLA_NUOTO')", corsoAltro, altroImpianto, "Corso altrove " + x);
        String camp = null;
        try {
            camp = creaId(admin, "/api/campagne", js(m("nome", "Altrove " + x, "impiantoId", altroImpianto, "stagioneId", st.id(), "corsi", List.of(corsoAltro))));
            assertThat(admin.post("/api/campagne/" + camp + "/apri", "{}").statusCode()).isEqualTo(200);
            String p = persona("Altrove");
            var creata = creato(regR(admin, camp, nuovaIn(p, corsoAltro)));
            String id = (String) creata.get("id"), codice = (String) creata.get("codice");
            assert403(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + corsoAltro));
            assert403(coord.get("/api/campagne/richieste/" + id));
            assert403(coord.scarica("/api/campagne/richieste/" + id + "/ricevuta.pdf"));
            assert403(coord.get("/api/campagne/" + camp + "/criteri"));
            assert403(criteriR(coord, camp, "FREQUENTAVA"));
            assert403(regR(coord, camp, nuovaIn(persona("Altrove2"), corsoAltro)));
            assert403(anteprimaR(coord, camp, nuovaIn(p, corsoAltro)));
            assert403(proponiR(coord, id, List.of(UUID.randomUUID().toString()), null, "A_VOCE", null));
            assert403(segr.post("/api/campagne/richieste/" + id + "/ricevuta/email", "{}"));
            for (ClientApi c : List.of(coord, segr)) {
                var ricerca = c.get("/api/campagne/richieste?codice=" + URLEncoder.encode(codice, StandardCharsets.UTF_8));
                assertThat(ricerca.statusCode()).isEqualTo(200);
                assertThat(mappe(ricerca)).as("solo le campagne degli impianti dell'utente").isEmpty();
            }
            var dellAdmin = admin.get("/api/campagne/richieste?codice=" + URLEncoder.encode(codice, StandardCharsets.UTF_8));
            assertThat(mappe(dellAdmin)).hasSize(1);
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
