package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import it.leonexiii.gestionale.campagne.ScadenzeCampagne;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Campagne di iscrizione, fase 1 (ADR 0026), scritte dalla specifica (brief e contratto dell'API) e non
 * dall'implementazione: macchina degli stati, preparazione dagli esiti, iscrizioni di provenienza, posti, durata,
 * invio, scadenza automatica, ripristino, iscrizione e prezzo in proporzione, permessi per impianto, periodi,
 * posti tenuti, riconferma tardiva, gruppi.
 *
 * Ogni test crea la sua stagione (anno lontano e casuale), i suoi corsi e le sue persone inventate. Le regole che
 * cambia (permessi dei ruoli, impostazioni della societa) le rimette com'erano. I test sulla scadenza lavorano con
 * l'orologio nel passato, cosi la scadenza automatica (che vale per tutte le campagne) non tocca i dati degli altri.
 */
@SuppressWarnings("unchecked")
class CampagneF1SpecificaTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String CORSIA_4 = "00000000-0000-0000-0000-000000000104";
    static final String VASCA_PICCOLA = "00000000-0000-0000-0000-0000000000c2";
    static final String CORSIA_5 = "00000000-0000-0000-0000-000000000105";
    static final String SEDE = "00000000-0000-0000-0000-0000000000a1";
    static final String DISCIPLINA = "00000000-0000-0000-0000-0000000000d1";
    static final String ALUNNI = "00000000-0000-0000-0000-000000000901";
    static final ZoneId ROMA = ZoneId.of("Europe/Rome");
    static final Random CASO = new Random();
    static final AtomicInteger ORARIO = new AtomicInteger(CASO.nextInt(64));
    static final Map<String, String> NOMI_CORSI = new HashMap<>();

    @Autowired
    JdbcTemplate db;
    @Autowired
    AmbienteDiProva.CasellaFinta casella;
    @Autowired
    ScadenzeCampagne scadenze;

    ClientApi coord, segr, admin;

    @BeforeEach
    void entro() throws Exception {
        coord = come("coordinatore@demo.leone");
        segr = come("segreteria@demo.leone");
        admin = come("admin@demo.leone");
    }

    // ── Aiuti generici ────────────────────────────────────────────────────────────────────────────────────────

    private interface Prova { void esegui() throws Exception; }

    private static String sfx() { return UUID.randomUUID().toString().substring(0, 6); }

    private static LocalDate oggi() { return LocalDate.now(ROMA); }

    private static String s(String v) { return v == null ? "null" : "\"" + v + "\""; }

    private static String ids(String... v) { return Arrays.stream(v).map(CampagneF1SpecificaTest::s).collect(Collectors.joining(",")); }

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

    private static void assert403(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(403);
    }

    private static void assertDate(Object valore, LocalDate atteso) {
        assertThat(String.valueOf(valore)).isEqualTo(atteso.toString());
    }

    /**
     * Toglie un permesso a un ruolo, esegue, e alla fine lo rimette. CAMBIATO (backend): passa dall'API dei ruoli (non da un
     * delete sul database), cosi la cache dei permessi si svuota.
     */
    private void senzaPermesso(String ruolo, String permesso, Prova p) throws Exception {
        var r = elenco(json(admin.get("/api/ruoli")).get("ruoli")).stream().filter(x -> ruolo.equals(x.get("codice"))).findFirst().orElseThrow();
        List<String> prima = new ArrayList<>((List<String>) r.get("permessi"));
        assertThat(prima).as("«" + ruolo + "» deve avere «" + permesso + "» di partenza").contains(permesso);
        List<String> senza = prima.stream().filter(x -> !x.equals(permesso)).toList();
        modificaPermessi(ruolo, r, senza);
        try {
            p.esegui();
        } finally {
            modificaPermessi(ruolo, r, prima);
        }
    }

    private void modificaPermessi(String ruolo, Map<String, Object> r, List<String> permessi) throws Exception {
        Map<String, Object> corpo = new java.util.LinkedHashMap<>();
        corpo.put("nome", r.get("nome"));
        corpo.put("descrizione", r.get("descrizione"));
        corpo.put("permessi", permessi);
        var risposta = admin.put("/api/ruoli/" + ruolo, new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(corpo));
        assertThat(risposta.statusCode()).as(risposta.body()).isEqualTo(204);
    }

    // ── Stagioni, periodi, corsi, turni, persone, iscrizioni ──────────────────────────────────────────────────

    private record Stag(String id, LocalDate dal, LocalDate al) {}

    /** CAMBIATO (backend): l'ultima stagione creata; i turni di prova valgono solo dentro di lei, così non toccano gli altri test. */
    private static Stag ULTIMA;

    /** Una stagione nuova in un anno lontano: 364 giorni, cioe 52 settimane esatte. */
    private Stag stagione() throws Exception {
        for (int i = 0; i < 60; i++) {
            // CAMBIATO (backend): intervallo di anni ampio (con 60 anni le stagioni di prova si esaurivano) e mai un 1° settembre
            // di mercoledì: in quel giorno le fasce della demo sono a 5 corsie e le corsie 4 e 5 (a 6) non si possono scegliere.
            int anno = 2031 + CASO.nextInt(6000);
            LocalDate dal = LocalDate.of(anno, 9, 1), al = dal.plusDays(363);
            if (dal.getDayOfWeek() == java.time.DayOfWeek.WEDNESDAY) continue;
            var r = admin.post("/api/stagioni", "{\"nome\":\"Prova " + anno + "-" + sfx() + "\",\"dal\":\"" + dal + "\",\"al\":\"" + al + "\",\"quota\":35}");
            if (r.statusCode() == 201) return ULTIMA = new Stag((String) json(r).get("id"), dal, al);
            assertThat(r.statusCode()).as(r.body()).isEqualTo(409);
        }
        throw new AssertionError("Nessun anno libero per una stagione di prova");
    }

    private String periodo(Stag st, String nome, LocalDate dal, LocalDate al) throws Exception {
        return creaId(admin, "/api/stagioni/" + st.id() + "/periodi", "{\"nome\":\"" + nome + "\",\"dal\":\"" + dal + "\",\"al\":\"" + al + "\"}");
    }

    private String corso(String nome, String successivo) throws Exception {
        String n = nome + " " + sfx();
        String id = creaId(coord, "/api/corsi", "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"" + n + "\",\"tipo\":\"SCUOLA_NUOTO\""
            + (successivo == null ? "" : ",\"livelloSuccessivoId\":\"" + successivo + "\"") + "}");
        NOMI_CORSI.put(id, n);
        return id;
    }

    private String turnoA(String corso, int giorno, String inizio, Integer posti) throws Exception {
        String fine = LocalTime.parse(inizio).plusMinutes(10).toString();
        int n = ORARIO.getAndIncrement();
        var r = crea(coord, "/api/corsi/" + corso + "/lezioni", "{\"giornoSettimana\":" + giorno + ",\"inizio\":\"" + inizio + "\",\"fine\":\"" + fine
            + "\",\"validaDal\":\"" + (ULTIMA == null ? "2026-01-04" : ULTIMA.dal().toString()) + "\"" + (ULTIMA == null ? "" : ",\"validaAl\":\"" + ULTIMA.al() + "\"") + ",\"spazi\":[\"" + VASCA_PICCOLA /* CAMBIATO (backend): una vasca che gli altri test non toccano (le fasce della vasca grande restano loro) */ + "\"]" + (posti == null ? "" : ",\"posti\":" + posti) + "}");
        return (String) mappa(r.get("valore")).get("id");
    }

    /** Un turno in un orario sempre diverso (minuti di 15 in 15). */
    private String turno(String corso, int giorno, Integer posti) throws Exception {
        int n = ORARIO.getAndIncrement();
        String ora = String.format("%02d:%02d", 6 + (n / 4) % 16, (n % 4) * 15);
        return turnoA(corso, giorno, ora, posti);
    }

    private String persona(String nome) throws Exception { return persona(nome, "Provacampagna"); }

    private String persona(String nome, String cognome) throws Exception {
        return creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"" + cognome + "\",\"dataNascita\":\"2016-05-01\"}");
    }

    private String iscrivi(String turno, String persona, LocalDate dal) throws Exception {
        return (String) crea(segr, "/api/lezioni/" + turno + "/iscritti", "{\"personaId\":\"" + persona + "\",\"dal\":\"" + dal + "\"}").get("iscrizioneId");
    }

    private String iscriviOggiMenoTrenta(String turno, String persona) throws Exception { return iscrivi(turno, persona, oggi().minusDays(30)); }

    private Map<String, Object> iscrittoIl(String turno, String persona, LocalDate data) throws Exception {
        return elenco(elencoIscritti(turno, data).get("iscritti")).stream().filter(i -> persona.equals(i.get("personaId"))).findFirst().orElse(null);
    }

    private Map<String, Object> elencoIscritti(String turno, LocalDate data) throws Exception {
        return ok(segr.get("/api/lezioni/" + turno + "/iscritti?data=" + data));
    }

    private void esito(String turno, String persona, String esito) throws Exception {
        ok(coord.put("/api/livelli/turni/" + turno + "/esiti", "{\"esiti\":[{\"personaId\":\"" + persona + "\",\"esito\":\"" + esito + "\"}]}"));
    }

    private void conEmail(String persona, String email) throws Exception {
        assertThat(segr.put("/api/clienti/" + persona + "/contatti", "{\"email\":\"" + email + "\"}").statusCode()).isEqualTo(200);
    }

    private void tutore(String figlio, String nome, String email, boolean comunicazioni) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", "{\"nome\":\"" + nome + "\",\"cognome\":\"Tutoreprova\",\"email\":\"" + email
            + "\",\"relazione\":\"MADRE\",\"comunicazioni\":" + comunicazioni + "}");
    }

    // ── Campagne ──────────────────────────────────────────────────────────────────────────────────────────────

    private static final String BASE = ",\"durataRiconferma\":7,\"scadenzaAutomatica\":true";

    private Map<String, Object> campagna(Stag st, String periodoId, String extra, String... corsi) throws Exception {
        return creato(coord.post("/api/campagne", "{\"nome\":\"Campagna " + sfx() + "\",\"impiantoId\":\"" + IMPIANTO + "\",\"stagioneId\":\"" + st.id()
            + "\",\"periodoId\":" + s(periodoId) + ",\"corsi\":[" + ids(corsi) + "]" + extra + "}"));
    }

    private Map<String, Object> campagnaGet(String id) throws Exception { return ok(coord.get("/api/campagne/" + id)); }

    private Map<String, Object> apri(String id) throws Exception { return ok(coord.post("/api/campagne/" + id + "/apri", "{}")); }

    private Map<String, Object> rigaCorso(String camp, String corso) throws Exception {
        return elenco(campagnaGet(camp).get("corsi")).stream().filter(c -> corso.equals(c.get("corsoId"))).findFirst().orElseThrow();
    }

    private static String corpoPut(Map<String, Object> c, String extra) {
        String corsi = elenco(c.get("corsi")).stream().map(x -> "\"" + x.get("corsoId") + "\"").collect(Collectors.joining(","));
        return "{\"nome\":" + s((String) c.get("nome")) + ",\"impiantoId\":\"" + c.get("impiantoId") + "\",\"stagioneId\":\"" + c.get("stagioneId")
            + "\",\"periodoId\":" + s((String) c.get("periodoId")) + ",\"corsi\":[" + corsi + "]" + extra + "}";
    }

    private Map<String, Object> anteprima(String camp) throws Exception { return ok(coord.get("/api/campagne/" + camp + "/riconferme/anteprima")); }

    private static Map<String, Object> rigaAnteprima(Map<String, Object> a, String persona) {
        return elenco(a.get("righe")).stream().filter(r -> persona.equals(r.get("personaId"))).findFirst().orElseThrow();
    }

    private static String voce(String iscrizione, String corso) { return "{\"iscrizioneId\":\"" + iscrizione + "\",\"corsoId\":\"" + corso + "\"}"; }

    private HttpResponse<String> preparaR(ClientApi c, String camp, String... voci) throws Exception {
        return c.post("/api/campagne/" + camp + "/riconferme", "{\"voci\":[" + String.join(",", voci) + "]}");
    }

    private Map<String, Object> prepara(String camp, String... voci) throws Exception { return ok(preparaR(coord, camp, voci)); }

    // ── Richieste ─────────────────────────────────────────────────────────────────────────────────────────────

    private List<Map<String, Object>> righe(String camp) throws Exception { return mappe(coord.get("/api/campagne/" + camp + "/richieste")); }

    private Map<String, Object> riga(String camp, String persona) throws Exception {
        return righe(camp).stream().filter(r -> persona.equals(r.get("personaId"))).findFirst().orElseThrow();
    }

    private String rid(String camp, String persona) throws Exception { return (String) riga(camp, persona).get("id"); }

    private Map<String, Object> rich(String id) throws Exception { return ok(coord.get("/api/campagne/richieste/" + id)); }

    private String stato(String id) throws Exception { return (String) rich(id).get("stato"); }

    private List<Map<String, Object>> storico(String id) throws Exception { return elenco(rich(id).get("storico")); }

    private Map<String, Object> ultimoEvento(String id) throws Exception { return storico(id).getFirst(); }

    private long quanti(String id, String tipoEvento) throws Exception { return storico(id).stream().filter(e -> tipoEvento.equals(e.get("tipo"))).count(); }

    private String statoUltimaProposta(String id) throws Exception { return (String) mappa(elenco(rich(id).get("proposte")).getFirst()).get("stato"); }

    /** Fotografia di una richiesta, per controllare che un'azione fallita non abbia salvato niente. */
    private record Foto(String stato, int eventi, int proposte, String scadeIl) {}

    private Foto foto(String id) throws Exception {
        var r = rich(id);
        return new Foto((String) r.get("stato"), elenco(r.get("storico")).size(), elenco(r.get("proposte")).size(), (String) r.get("scadeIl"));
    }

    private HttpResponse<String> invio(ClientApi c, String camp, String scadeIl, String modo, String resto, String... richieste) throws Exception {
        return c.post("/api/campagne/" + camp + "/proposte/invio", "{\"richieste\":[" + ids(richieste) + "],\"scadeIl\":" + s(scadeIl) + ",\"modo\":\"" + modo + "\"" + resto + "}");
    }

    private Map<String, Object> aVoce(String camp, String scadeIl, String... richieste) throws Exception {
        return ok(invio(segr, camp, scadeIl, "A_VOCE", ",\"canale\":\"TELEFONO\"", richieste));
    }

    private HttpResponse<String> risposta(ClientApi c, String id, String esito, String giorno, String nota, String resto) throws Exception {
        return c.post("/api/campagne/richieste/" + id + "/risposta", "{\"esito\":\"" + esito + "\",\"canale\":\"SPORTELLO\",\"giorno\":" + s(giorno) + ",\"nota\":" + s(nota) + resto + "}");
    }

    private Map<String, Object> conferma(String id) throws Exception { return ok(risposta(segr, id, "CONFERMA", null, null, "")); }

    private Map<String, Object> rinuncia(String id) throws Exception { return ok(risposta(segr, id, "RINUNCIA", null, null, "")); }

    private static String corpoIscrivi(boolean soprannumero, String abbonamento, String... turni) {
        return "{\"turni\":[" + ids(turni) + "],\"soprannumero\":" + soprannumero + ",\"abbonamento\":" + (abbonamento == null ? "null" : abbonamento) + "}";
    }

    private HttpResponse<String> tardivaR(ClientApi c, String camp, String persona, String corso, String iscrizione, String turno, String nota, boolean sopra) throws Exception {
        return c.post("/api/campagne/" + camp + "/riconferme/tardiva", "{\"personaId\":\"" + persona + "\",\"corsoId\":\"" + corso + "\",\"iscrizioneId\":" + s(iscrizione)
            + ",\"lezioneId\":" + s(turno) + ",\"nota\":" + s(nota) + ",\"soprannumero\":" + sopra + "}");
    }

    private Map<String, Object> tardiva(String camp, String persona, String corso, String iscrizione, String turno) throws Exception {
        return creato(tardivaR(segr, camp, persona, corso, iscrizione, turno, "Ha risposto allo sportello dopo l'inizio", false));
    }

    private HttpResponse<String> annullaR(String id, String motivo) throws Exception {
        return segr.post("/api/campagne/richieste/" + id + "/annulla", "{\"motivo\":" + s(motivo) + "}");
    }

    private HttpResponse<String> segnaScaduta(String id) throws Exception { return segr.post("/api/campagne/richieste/" + id + "/segna-scaduta", "{}"); }

    private HttpResponse<String> ripristina(String id, String scadeIl) throws Exception {
        return segr.post("/api/campagne/richieste/" + id + "/ripristina", "{\"scadeIl\":" + s(scadeIl) + "}");
    }

    // ── Una scena di prova: un corso con un turno, persone iscritte che continuano, campagna con periodo ──────

    private static final class Scena {
        Stag st;
        LocalDate dal, al;
        String periodo, corso, turno, camp;
        final List<String> persone = new ArrayList<>();
        final List<String> isc = new ArrayList<>();
    }

    private Scena scena(int n, int posti, boolean aperta) throws Exception {
        Scena sc = new Scena();
        sc.st = stagione();
        sc.dal = sc.st.dal();
        sc.al = sc.dal.plusDays(99);
        sc.periodo = periodo(sc.st, "1° periodo", sc.dal, sc.al);
        sc.corso = corso("Corso prova", null);
        sc.turno = turno(sc.corso, sc.dal.getDayOfWeek().getValue(), posti);
        for (int i = 0; i < n; i++) {
            String p = persona("Pia" + i);
            sc.persone.add(p);
            sc.isc.add(iscriviOggiMenoTrenta(sc.turno, p));
        }
        sc.camp = (String) campagna(sc.st, sc.periodo, BASE, sc.corso).get("id");
        if (n > 0) {
            String[] voci = new String[n];
            for (int i = 0; i < n; i++) voci[i] = voce(sc.isc.get(i), sc.corso);
            assertThat(prepara(sc.camp, voci)).containsEntry("preparate", n);
        }
        if (aperta) apri(sc.camp);
        return sc;
    }

    private String rid(Scena sc, int i) throws Exception { return rid(sc.camp, sc.persone.get(i)); }


    // ═══ Macchina degli stati ═══════════════════════════════════════════════════════════════════════════════════

    @Test
    void invioPerEmailPortaInPropostaESegnaLInvio() throws Exception {
        var sc = scena(1, 6, true);
        String p = sc.persone.getFirst(), id = rid(sc, 0), mail = "tutore" + sfx() + "@example.org";
        tutore(p, "Paola", mail, true);
        var r = ok(invio(segr, sc.camp, null, "EMAIL", ",\"oggetto\":\"Riconferma di {nome}\",\"testo\":\"Buongiorno, {nome} puo continuare in {corso}. Rispondete entro {scadenza}. {societa}\"", id));
        assertThat(r).containsEntry("inviate", 1).containsEntry("aVoce", 0);
        assertThat((List<Object>) r.get("daChiamare")).isEmpty();
        var d = rich(id);
        assertThat(d).containsEntry("stato", "PROPOSTA");
        assertThat(mappa(d.get("proposta"))).containsEntry("stato", "APERTA").containsEntry("tipo", "RICONFERMA");
        assertDate(mappa(d.get("proposta")).get("scadeIl"), oggi().plusDays(7));
        assertThat(mappa(d.get("proposta")).get("inviataIl")).isNotNull();
        var ev = ultimoEvento(id);
        assertThat(ev).containsEntry("tipo", "INVIATA").containsEntry("perContoDellaFamiglia", false);
        assertThat(mappa(ev.get("registratoDa")).get("nome").toString()).isNotBlank();
        assertThat(casella.per(mail)).singleElement().satisfies(m -> {
            assertThat(m.getSubject()).contains("Pia0").doesNotContain("{").doesNotContain("}");
            assertThat(m.getText()).contains(NOMI_CORSI.get(sc.corso)).doesNotContain("{").doesNotContain("}");
        });
        assertThat(mappa(campagnaGet(sc.camp).get("contatori"))).containsEntry("proposte", 1).containsEntry("daProporre", 0);
    }

    @Test
    void invioAVocePortaInPropostaConCanaleEGiorno() throws Exception {
        var sc = scena(1, 6, true);
        String id = rid(sc, 0);
        String ieri = oggi().minusDays(1).toString();
        var r = ok(invio(segr, sc.camp, null, "A_VOCE", ",\"canale\":\"TELEFONO\",\"giorno\":\"" + ieri + "\"", id));
        assertThat(r).containsEntry("aVoce", 1).containsEntry("inviate", 0);
        var d = rich(id);
        assertThat(d).containsEntry("stato", "PROPOSTA").containsEntry("avvisataCome", "A_VOCE");
        assertThat(mappa(d.get("proposta"))).containsEntry("stato", "APERTA").containsEntry("avvisataCome", "A_VOCE");
        assertThat(ultimoEvento(id)).containsEntry("tipo", "AVVISATA").containsEntry("canale", "TELEFONO").containsEntry("giorno", ieri)
            .containsEntry("perContoDellaFamiglia", false);
    }

    @Test
    void avvisataSingolaDaDaProporreFaLaPropostaEDaPropostaAggiungeSoloLEvento() throws Exception {
        var sc = scena(1, 6, true);
        String id = rid(sc, 0);
        ok(segr.post("/api/campagne/richieste/" + id + "/avvisata", "{\"canale\":\"SPORTELLO\"}"));
        assertThat(stato(id)).isEqualTo("PROPOSTA");
        assertThat(quanti(id, "AVVISATA")).isEqualTo(1);
        LocalDate nuova = oggi().plusDays(20);
        var d = ok(segr.post("/api/campagne/richieste/" + id + "/avvisata", "{\"canale\":\"EMAIL\",\"scadeIl\":\"" + nuova + "\"}"));
        assertThat(d).containsEntry("stato", "PROPOSTA");
        assertDate(d.get("scadeIl"), nuova);
        assertThat(quanti(id, "AVVISATA")).isEqualTo(2);
        assertThat(elenco(rich(id).get("proposte"))).hasSize(1);
    }

    @Test
    void confermaSenzaIscriviDiventaAccettataELIposto() throws Exception {
        var sc = scena(2, 6, true);
        String id = rid(sc, 0);
        aVoce(sc.camp, null, id);
        Object liberiPrima = rigaCorso(sc.camp, sc.corso).get("liberi");
        var d = conferma(id);
        assertThat(d).containsEntry("stato", "ACCETTATA");
        assertThat(statoUltimaProposta(id)).isEqualTo("ACCETTATA");
        assertThat(ultimoEvento(id)).containsEntry("tipo", "CONFERMA").containsEntry("canale", "SPORTELLO").containsEntry("perContoDellaFamiglia", true);
        assertDate(ultimoEvento(id).get("giorno"), oggi());
        assertThat(rigaCorso(sc.camp, sc.corso).get("liberi")).as("il posto resta occupato").isEqualTo(liberiPrima);
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("confermati", 1);
    }

    @Test
    void daAccettataSiIscriveEDiventaIscritta() throws Exception {
        var sc = scena(1, 6, true);
        String id = rid(sc, 0);
        aVoce(sc.camp, null, id);
        conferma(id);
        var d = ok(segr.post("/api/campagne/richieste/" + id + "/iscrivi", corpoIscrivi(false, null, sc.turno)));
        assertThat(d).containsEntry("stato", "ISCRITTA");
        assertThat(d.get("iscrizioneId")).isNotNull();
        assertThat(d.get("abbonamentoId")).isNull();
        assertThat(ultimoEvento(id)).containsEntry("tipo", "ISCRITTA");
        var i = iscrittoIl(sc.turno, sc.persone.getFirst(), sc.dal);
        assertThat(i).isNotNull();
        assertDate(i.get("dal"), sc.dal);
        assertDate(i.get("al"), sc.al);
        assertThat(mappa(campagnaGet(sc.camp).get("contatori"))).containsEntry("iscritte", 1);
    }

    @Test
    void confermaConIscriviFaIscrittaConUnaRispostaSolaDaDaProporreEDaProposta() throws Exception {
        var sc = scena(2, 6, true);
        String a = rid(sc, 0), b = rid(sc, 1);
        aVoce(sc.camp, null, b);
        for (String id : List.of(a, b)) {
            var d = ok(risposta(segr, id, "CONFERMA", null, "Tutto a posto", ",\"iscrivi\":" + corpoIscrivi(false, null, sc.turno)));
            assertThat(d).containsEntry("stato", "ISCRITTA");
            assertThat(d.get("iscrizioneId")).isNotNull();
            assertThat(quanti(id, "CONFERMA")).isEqualTo(1);
            assertThat(quanti(id, "ISCRITTA")).isEqualTo(1);
        }
    }

    @Test
    void rinunciaDaDaProporrePropostaEAccettataLiberaIlPosto() throws Exception {
        var sc = scena(3, 3, true);
        String a = rid(sc, 0), b = rid(sc, 1), c = rid(sc, 2);
        aVoce(sc.camp, null, b, c);
        conferma(c);
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 0);
        int liberi = 0;
        for (String id : List.of(a, b, c)) {
            var d = rinuncia(id);
            assertThat(d).containsEntry("stato", "RINUNCIATA");
            assertThat(statoUltimaProposta(id)).isEqualTo("RIFIUTATA");
            assertThat(ultimoEvento(id)).containsEntry("tipo", "RINUNCIA").containsEntry("perContoDellaFamiglia", true).containsEntry("canale", "SPORTELLO");
            liberi++;
            assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", liberi);
        }
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("rinunce", 3);
    }

    @Test
    void annullaDaOgniStatoTranneIscrittaEAnnullata() throws Exception {
        var sc = scena(5, 9, true);
        String daProporre = rid(sc, 0), proposta = rid(sc, 1), accettata = rid(sc, 2), rinunciata = rid(sc, 3), iscritta = rid(sc, 4);
        aVoce(sc.camp, null, proposta, accettata, rinunciata, iscritta);
        conferma(accettata);
        rinuncia(rinunciata);
        ok(risposta(segr, iscritta, "CONFERMA", null, null, ",\"iscrivi\":" + corpoIscrivi(false, null, sc.turno)));
        for (String id : List.of(daProporre, proposta, accettata, rinunciata)) {
            var d = ok(annullaR(id, "Registrata per errore"));
            assertThat(d).containsEntry("stato", "ANNULLATA").containsEntry("motivoAnnullo", "Registrata per errore");
            assertThat(ultimoEvento(id)).containsEntry("tipo", "ANNULLATA");
        }
        assertThat(statoUltimaProposta(proposta)).isEqualTo("RITIRATA");
        assertThat(statoUltimaProposta(accettata)).isEqualTo("RITIRATA");
        assertThat(statoUltimaProposta(daProporre)).isEqualTo("RITIRATA");
        // ISCRITTA e ANNULLATA non si annullano
        // (fase 4: l'iscritta con abbonamento si chiude con la rinuncia con recesso, non con l'annullo)
        for (String id : List.of(iscritta, daProporre)) {
            Foto prima = foto(id);
            assertErrore(annullaR(id, null), 409, id.equals(iscritta) ? "SERVE_RECESSO" : "STATO_NON_VALIDO");
            assertThat(foto(id)).isEqualTo(prima);
        }
        assertThat(mappa(campagnaGet(sc.camp).get("contatori"))).containsEntry("annullate", 4).containsEntry("iscritte", 1);
    }

    @Test
    void transizioniNonAmmesseDanno409StatoNonValidoENienteSalvato() throws Exception {
        var sc = scena(4, 9, true);
        String daProporre = rid(sc, 0), proposta = rid(sc, 1), accettata = rid(sc, 2), rinunciata = rid(sc, 3);
        aVoce(sc.camp, null, proposta, accettata, rinunciata);
        conferma(accettata);
        rinuncia(rinunciata);
        record Colpo(String id, String metodo, String percorso, String corpo) {}
        List<Colpo> colpi = List.of(
            new Colpo(daProporre, "POST", "/iscrivi", corpoIscrivi(false, null, sc.turno)),
            new Colpo(proposta, "POST", "/iscrivi", corpoIscrivi(false, null, sc.turno)),
            new Colpo(proposta, "POST", "/ripristina", "{}"),
            new Colpo(daProporre, "POST", "/ripristina", "{}"),
            new Colpo(proposta, "POST", "/segna-scaduta", "{}"),      // la scadenza e ancora lontana
            new Colpo(daProporre, "POST", "/segna-scaduta", "{}"),
            new Colpo(accettata, "POST", "/risposta", "{\"esito\":\"CONFERMA\",\"canale\":\"SPORTELLO\"}"), // da accettata solo la rinuncia
            new Colpo(rinunciata, "POST", "/risposta", "{\"esito\":\"CONFERMA\",\"canale\":\"SPORTELLO\"}"),
            new Colpo(accettata, "POST", "/avvisata", "{\"canale\":\"TELEFONO\"}"),
            new Colpo(proposta, "PUT", "/corso", "{\"corsoId\":\"" + sc.corso + "\"}"));
        for (Colpo c : colpi) {
            Foto prima = foto(c.id());
            var r = c.metodo().equals("PUT") ? segr.put("/api/campagne/richieste/" + c.id() + c.percorso(), c.corpo()) : segr.post("/api/campagne/richieste/" + c.id() + c.percorso(), c.corpo());
            assertErrore(r, 409, "STATO_NON_VALIDO");
            assertThat(foto(c.id())).as(c.percorso()).isEqualTo(prima);
        }
        // invio di una richiesta che non e DA_PROPORRE
        Foto prima = foto(proposta);
        var r = invio(segr, sc.camp, null, "A_VOCE", ",\"canale\":\"TELEFONO\"", proposta);
        assertErrore(r, 409, "STATO_NON_VALIDO");
        assertThat(foto(proposta)).isEqualTo(prima);
    }

    @Test
    void leAzioniDisponibiliSeguonoLoStato() throws Exception {
        var sc = scena(3, 9, true);
        String daProporre = rid(sc, 0), proposta = rid(sc, 1), accettata = rid(sc, 2);
        aVoce(sc.camp, null, proposta, accettata);
        conferma(accettata);
        var a = mappa(rich(daProporre).get("azioni"));
        assertThat(a).containsEntry("invia", true).containsEntry("avvisata", true).containsEntry("rispondi", true).containsEntry("cambiaCorso", true)
            .containsEntry("annulla", true).containsEntry("iscrivi", false).containsEntry("ripristina", false).containsEntry("segnaScaduta", false);
        a = mappa(rich(proposta).get("azioni"));
        assertThat(a).containsEntry("invia", false).containsEntry("avvisata", true).containsEntry("rispondi", true).containsEntry("cambiaCorso", false)
            .containsEntry("iscrivi", false).containsEntry("ripristina", false).containsEntry("segnaScaduta", false);
        a = mappa(rich(accettata).get("azioni"));
        assertThat(a).containsEntry("iscrivi", true).containsEntry("invia", false).containsEntry("annulla", true).containsEntry("ripristina", false);
    }

    @Test
    void leAzioniInBozzaDanno409CampagnaNonApertaMaNotaEAnnullaValgono() throws Exception {
        var sc = scena(3, 9, false);
        String a = rid(sc, 0), b = rid(sc, 1), c = rid(sc, 2);
        Foto prima = foto(a);
        assertErrore(invio(segr, sc.camp, null, "A_VOCE", ",\"canale\":\"TELEFONO\"", a), 409, "CAMPAGNA_NON_APERTA");
        assertErrore(segr.post("/api/campagne/richieste/" + a + "/avvisata", "{\"canale\":\"TELEFONO\"}"), 409, "CAMPAGNA_NON_APERTA");
        assertErrore(risposta(segr, a, "RINUNCIA", null, null, ""), 409, "CAMPAGNA_NON_APERTA");
        assertErrore(segr.post("/api/campagne/richieste/" + a + "/iscrivi", corpoIscrivi(false, null, sc.turno)), 409, null);
        assertThat(foto(a)).isEqualTo(prima);
        var ev = creato(segr.post("/api/campagne/richieste/" + b + "/nota", "{\"nota\":\"Chiamare dopo le 17\",\"canale\":\"TELEFONO\",\"perContoDellaFamiglia\":true}"));
        assertThat(ev).containsEntry("tipo", "NOTA").containsEntry("nota", "Chiamare dopo le 17").containsEntry("canale", "TELEFONO").containsEntry("perContoDellaFamiglia", true);
        assertThat(mappa(ev.get("registratoDa")).get("personaId")).isNotNull();
        assertThat(ultimoEvento(b)).containsEntry("tipo", "NOTA");
        assertThat(stato(b)).as("la nota non cambia lo stato").isEqualTo("DA_PROPORRE");
        assertThat(ok(annullaR(c, "Doppione"))).containsEntry("stato", "ANNULLATA");
    }

    // ═══ Preparazione dagli esiti ═══════════════════════════════════════════════════════════════════════════════

    /** Il mondo dell'anteprima: Giallo (due turni) -> Verde; Arancio -> Rosso (fuori campagna). */
    private static final class Livelli {
        Stag st; String periodo, giallo, verde, arancio, rosso, tG, tG2, tV, tA, camp;
        String p1, p2, p3, p4, p5, p6, p7, p8, i1, i2, i3, i4, i5, i6, i7, i8;
    }

    private Livelli livelli() throws Exception {
        Livelli l = new Livelli();
        l.st = stagione();
        LocalDate dal = l.st.dal();
        int g = dal.getDayOfWeek().getValue();
        l.periodo = periodo(l.st, "1° periodo", dal, dal.plusDays(99));
        String w = corso("Livello W", null);
        l.verde = corso("Livello Verde", w);          // successivo temporaneo: serve per dare l'esito PASSA
        l.giallo = corso("Livello Giallo", l.verde);
        l.rosso = corso("Livello Rosso", null);
        l.arancio = corso("Livello Arancio", l.rosso);
        l.tG = turnoA(l.giallo, g, "17:00", 10);
        l.tG2 = turnoA(l.giallo, g, "18:30", 10);
        l.tV = turnoA(l.verde, g, "17:00", 1);
        l.tA = turnoA(l.arancio, g, "17:00", 10);
        LocalDate dalIsc = oggi().minusDays(30);
        l.p1 = persona("Uno"); l.i1 = iscrivi(l.tG, l.p1, dalIsc);
        l.p2 = persona("Due"); l.i2 = iscrivi(l.tG, l.p2, dalIsc);
        l.p3 = persona("Tre"); l.i3 = iscrivi(l.tG, l.p3, dalIsc);
        l.p4 = persona("Quattro"); l.i4 = iscrivi(l.tV, l.p4, dalIsc);
        l.p5 = persona("Cinque"); l.i5 = iscrivi(l.tA, l.p5, dalIsc);
        l.p6 = persona("Sei"); l.i6 = iscrivi(l.tG, l.p6, dalIsc);
        l.p7 = persona("Sette"); l.i7 = iscrivi(l.tG, l.p7, dalIsc);
        l.p8 = persona("Otto"); l.i8 = iscrivi(l.tG2, l.p8, dalIsc);
        esito(l.tG, l.p1, "PASSA");
        esito(l.tG, l.p2, "CONTINUA");
        esito(l.tV, l.p4, "PASSA");
        esito(l.tA, l.p5, "PASSA");
        esito(l.tG, l.p6, "PASSA");
        esito(l.tG, l.p7, "CONTINUA");
        esito(l.tG2, l.p8, "PASSA");
        // Verde diventa l'ultimo livello
        ok(coord.put("/api/corsi/" + l.verde, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"" + NOMI_CORSI.get(l.verde) + "\",\"tipo\":\"SCUOLA_NUOTO\"}"));
        // Sei ha un passaggio di livello in attesa nel Verde
        // CAMBIATO (backend): POST /api/livelli/passaggi risponde 200, non 201
        ok(coord.post("/api/livelli/passaggi", "{\"iscrizioneId\":\"" + l.i6 + "\"}"));
        l.camp = (String) campagna(l.st, l.periodo, BASE, l.giallo, l.verde, l.arancio).get("id");
        return l;
    }

    @Test
    void anteprimaProponeIlCorsoDagliEsitiEdiAvvisi() throws Exception {
        var l = livelli();
        prepara(l.camp, voce(l.i7, l.giallo));      // Sette e gia preparata
        var a = anteprima(l.camp);
        assertThat(a).containsEntry("dataRiferimento", oggi().toString());
        // ordine: per corso, poi cognome e nome
        var righe = elenco(a.get("righe"));
        assertThat(righe).hasSize(8);
        List<String> corsiInOrdine = righe.stream().map(r -> (String) r.get("daCorsoId")).toList();
        for (int i = 1; i < corsiInOrdine.size(); i++) {
            if (!corsiInOrdine.get(i).equals(corsiInOrdine.get(i - 1))) assertThat(corsiInOrdine.subList(0, i)).doesNotContain(corsiInOrdine.get(i));
        }
        var r1 = rigaAnteprima(a, l.p1);
        assertThat(r1).containsEntry("esito", "PASSA").containsEntry("corsoPropostoId", l.verde).containsEntry("preparabile", true);
        assertThat((List<Object>) r1.get("avvisi")).isEmpty();
        var r2 = rigaAnteprima(a, l.p2);
        assertThat(r2).containsEntry("esito", "CONTINUA").containsEntry("corsoPropostoId", l.giallo).containsEntry("preparabile", true);
        assertThat((List<Object>) r2.get("avvisi")).isEmpty();
        var r3 = rigaAnteprima(a, l.p3);
        assertThat(r3.get("esito")).isNull();
        assertThat(r3).containsEntry("corsoPropostoId", l.giallo).containsEntry("preparabile", true);
        assertThat((List<Object>) r3.get("avvisi")).containsExactly("SENZA_ESITO");
        var r4 = rigaAnteprima(a, l.p4);
        assertThat(r4).containsEntry("corsoPropostoId", l.verde).containsEntry("preparabile", true);
        assertThat((List<Object>) r4.get("avvisi")).containsExactly("SENZA_LIVELLO_SUCCESSIVO");
        var r5 = rigaAnteprima(a, l.p5);
        assertThat(r5).containsEntry("corsoPropostoId", l.rosso).containsEntry("preparabile", false);
        assertThat((List<Object>) r5.get("avvisi")).containsExactly("FUORI_CAMPAGNA");
        var r6 = rigaAnteprima(a, l.p6);
        assertThat(r6).containsEntry("corsoPropostoId", l.verde).containsEntry("preparabile", true);
        assertThat((List<Object>) r6.get("avvisi")).contains("PASSAGGIO");
        var r7 = rigaAnteprima(a, l.p7);
        assertThat(r7).containsEntry("preparabile", false);
        assertThat((List<Object>) r7.get("avvisi")).contains("GIA_PREPARATA");
        var quanti = mappa(a.get("quanti"));
        assertThat(quanti).containsEntry("righe", 8).containsEntry("preparabili", 6).containsEntry("senzaEsito", 1).containsEntry("senzaLivelloSuccessivo", 1)
            .containsEntry("fuoriCampagna", 1).containsEntry("passaggi", 1).containsEntry("giaPreparate", 1);
        assertThat(mappa(r1.get("daTurno"))).containsEntry("lezioneId", l.tG);
    }

    @Test
    void ilTurnoProspostoESempreLoStessoSeContinuaAltrimentiLoStessoGiornoEOra() throws Exception {
        var l = livelli();
        var a = anteprima(l.camp);
        assertThat(rigaAnteprima(a, l.p2)).containsEntry("turnoPropostoId", l.tG);              // continua: stesso turno
        assertThat(rigaAnteprima(a, l.p1)).containsEntry("turnoPropostoId", l.tV);              // passa: Verde ha lo stesso giorno e ora
        assertThat(rigaAnteprima(a, l.p8).get("turnoPropostoId")).as("Verde non ha il turno delle 18:30").isNull();
        assertThat(rigaAnteprima(a, l.p4)).containsEntry("turnoPropostoId", l.tV);              // stesso corso, stesso turno
    }

    @Test
    void preparareCreaRichiesteDaProporreConEsitoPreferenzaEPropostaInBozza() throws Exception {
        var l = livelli();
        var a = anteprima(l.camp);
        String[] voci = elenco(a.get("righe")).stream().filter(r -> Boolean.TRUE.equals(r.get("preparabile")))
            .map(r -> voce((String) r.get("iscrizioneId"), (String) r.get("corsoPropostoId"))).toArray(String[]::new);
        var esito = prepara(l.camp, voci);
        // CAMBIATO (backend): qui Sette non è già preparata (a differenza del test dell'anteprima), quindi le preparabili sono 7 su 8
        assertThat(esito).containsEntry("preparate", 7);
        assertThat((List<Object>) esito.get("saltate")).isEmpty();
        var d1 = rich(rid(l.camp, l.p1));
        assertThat(d1).containsEntry("stato", "DA_PROPORRE").containsEntry("tipo", "RICONFERMA").containsEntry("corsoId", l.verde)
            .containsEntry("daCorsoId", l.giallo).containsEntry("esito", "PASSA").containsEntry("tardiva", false);
        assertThat(mappa(d1.get("proposta"))).containsEntry("stato", "BOZZA").containsEntry("tipo", "RICONFERMA");
        assertThat(elenco(mappa(d1.get("proposta")).get("turni"))).extracting(t -> t.get("lezioneId")).containsExactly(l.tV);
        assertThat(elenco(d1.get("preferenze"))).extracting(t -> t.get("lezioneId")).containsExactly(l.tV);
        assertThat(mappa(d1.get("turno"))).containsEntry("lezioneId", l.tV);
        assertThat(quanti(rid(l.camp, l.p1), "PREPARATA")).isEqualTo(1);
        // senza turno corrispondente: proposta senza turno e nessuna preferenza
        var d8 = rich(rid(l.camp, l.p8));
        assertThat(elenco(mappa(d8.get("proposta")).get("turni"))).isEmpty();
        assertThat(elenco(d8.get("preferenze"))).isEmpty();
        assertThat(d8.get("turno")).isNull();
        // rimandare le stesse voci: tutte saltate, niente di nuovo
        var di_nuovo = prepara(l.camp, voci);
        assertThat(di_nuovo).containsEntry("preparate", 0);
        assertThat((List<Object>) di_nuovo.get("saltate")).hasSize(7); // CAMBIATO (backend): 7, vedi sopra
        assertThat(elenco(di_nuovo.get("saltate")).getFirst().get("motivo").toString()).isNotBlank();
        assertThat(righe(l.camp)).hasSize(7); // CAMBIATO (backend): 7, vedi sopra
        // la riga ora e GIA_PREPARATA e non preparabile
        var r1 = rigaAnteprima(anteprima(l.camp), l.p1);
        assertThat((List<Object>) r1.get("avvisi")).contains("GIA_PREPARATA");
        assertThat(r1).containsEntry("preparabile", false);
    }

    @Test
    void unCorsoFuoriCampagnaSiPreparaScegliendoUnCorsoDellaCampagna() throws Exception {
        var l = livelli();
        // il corso proposto (Rosso) non e della campagna: 400 e niente salvato
        assertErrore(preparaR(coord, l.camp, voce(l.i5, l.rosso)), 400, null);
        assertThat(righe(l.camp)).isEmpty();
        // una iscrizione che non e tra le righe dell'anteprima (di un corso fuori campagna): 400
        String fuori = corso("Fuori campagna", null);
        String tF = turno(fuori, 1, 5);
        String pf = persona("Fuori");
        String iF = iscriviOggiMenoTrenta(tF, pf);
        assertErrore(preparaR(coord, l.camp, voce(iF, l.giallo)), 400, null);
        assertThat(righe(l.camp)).isEmpty();
        // scegliendo il corso Arancio (della campagna) si prepara
        assertThat(prepara(l.camp, voce(l.i5, l.arancio))).containsEntry("preparate", 1);
        var d = rich(rid(l.camp, l.p5));
        assertThat(d).containsEntry("corsoId", l.arancio).containsEntry("daCorsoId", l.arancio).containsEntry("stato", "DA_PROPORRE");
        assertThat(d).containsEntry("esito", "PASSA");
    }

    // ═══ Iscrizioni di provenienza ══════════════════════════════════════════════════════════════════════════════

    @Test
    void leIscrizioniDiProvenienzaFinisconoAllAperturaIlGiornoPrimaDelPeriodo() throws Exception {
        var sc = new Scena();
        sc.st = stagione();
        sc.dal = sc.st.dal();
        sc.al = sc.dal.plusDays(99);
        sc.periodo = periodo(sc.st, "1° periodo", sc.dal, sc.al);
        sc.corso = corso("Provenienza", null);
        sc.turno = turno(sc.corso, sc.dal.getDayOfWeek().getValue(), 9);
        String pc = persona("Continua"), pf = persona("FinisceGia"), pn = persona("NonPreparata");
        String ic = iscriviOggiMenoTrenta(sc.turno, pc), iff = iscriviOggiMenoTrenta(sc.turno, pf), inn = iscriviOggiMenoTrenta(sc.turno, pn);
        LocalDate fine = oggi().plusDays(5);
        assertThat(segr.post("/api/iscrizioni/" + iff + "/termina", "{\"al\":\"" + fine + "\"}").statusCode()).isIn(200, 204);
        String camp = (String) campagna(sc.st, sc.periodo, BASE, sc.corso).get("id");
        // preparando in BOZZA le iscrizioni non cambiano
        assertThat(prepara(camp, voce(ic, sc.corso), voce(iff, sc.corso))).containsEntry("preparate", 2);
        assertThat(iscrittoIl(sc.turno, pc, sc.dal)).isNotNull();
        assertThat(iscrittoIl(sc.turno, pc, sc.dal).get("al")).isNull();
        // all'apertura: finisce il giorno prima del periodo; quella che finiva gia prima resta com'e; la non preparata non si tocca
        apri(camp);
        LocalDate ultimo = sc.dal.minusDays(1);
        assertThat(iscrittoIl(sc.turno, pc, ultimo)).isNotNull();
        assertDate(iscrittoIl(sc.turno, pc, ultimo).get("al"), ultimo);
        assertThat(iscrittoIl(sc.turno, pc, sc.dal)).as("dal primo giorno del periodo il posto lo tiene la proposta").isNull();
        assertDate(iscrittoIl(sc.turno, pf, fine).get("al"), fine);
        assertThat(iscrittoIl(sc.turno, pn, sc.dal)).isNotNull();
        assertThat(iscrittoIl(sc.turno, pn, sc.dal).get("al")).isNull();
        assertThat(inn).isNotBlank();
    }

    @Test
    void preparandoSuUnaCampagnaApertaLeIscrizioniSiChiudonoSubito() throws Exception {
        var sc = scena(0, 9, false);
        String p = persona("Subito");
        String i = iscriviOggiMenoTrenta(sc.turno, p);
        apri(sc.camp);
        assertThat(iscrittoIl(sc.turno, p, sc.dal)).isNotNull();
        assertThat(prepara(sc.camp, voce(i, sc.corso))).containsEntry("preparate", 1);
        assertThat(iscrittoIl(sc.turno, p, sc.dal)).isNull();
        assertDate(iscrittoIl(sc.turno, p, sc.dal.minusDays(1)).get("al"), sc.dal.minusDays(1));
    }

    // ═══ PERIODO_INIZIATO ═══════════════════════════════════════════════════════════════════════════════════════

    @Test
    void daIlPrimoGiornoDelPeriodoAnteprimaEPreparazioneDanno409() throws Exception {
        var sc = scena(0, 9, false);
        String p = persona("Tardi");
        String i = iscriviOggiMenoTrenta(sc.turno, p);
        // il giorno prima del periodo (a fine giornata) si puo ancora
        orologio.alle(sc.dal.minusDays(1) + "T23:59");
        anteprima(sc.camp);
        orologio.alle(sc.dal + "T00:01");
        assertErrore(coord.get("/api/campagne/" + sc.camp + "/riconferme/anteprima"), 409, "PERIODO_INIZIATO");
        assertErrore(preparaR(coord, sc.camp, voce(i, sc.corso)), 409, "PERIODO_INIZIATO");
        orologio.alle(sc.dal.plusDays(20) + "T10:00");
        assertErrore(coord.get("/api/campagne/" + sc.camp + "/riconferme/anteprima"), 409, "PERIODO_INIZIATO");
        assertErrore(preparaR(coord, sc.camp, voce(i, sc.corso)), 409, "PERIODO_INIZIATO");
        orologio.vero();
        assertThat(righe(sc.camp)).isEmpty();
        assertThat(iscrittoIl(sc.turno, p, sc.dal)).as("l'iscrizione non e stata toccata").isNotNull();
    }

    // ═══ Posti ══════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void ognunoOccupaUnPostoUnaVoltaSolaTraIscrittoEProposta() throws Exception {
        var sc = scena(0, 2, false);
        String a = persona("Resta"), b = persona("Cambia");
        String ia = iscriviOggiMenoTrenta(sc.turno, a), ib = iscriviOggiMenoTrenta(sc.turno, b);
        assertThat(ia).isNotBlank();
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("posti", 2).containsEntry("occupati", 2).containsEntry("liberi", 0);
        prepara(sc.camp, voce(ib, sc.corso));      // BOZZA: Cambia e iscritta e ha una proposta sullo stesso turno
        assertThat(rigaCorso(sc.camp, sc.corso)).as("in bozza: conta una volta sola").containsEntry("occupati", 2).containsEntry("liberi", 0);
        apri(sc.camp);                              // l'iscrizione di Cambia finisce, la proposta tiene il posto
        assertThat(iscrittoIl(sc.turno, b, sc.dal)).isNull();
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("occupati", 2).containsEntry("liberi", 0);
        String id = rid(sc.camp, b);
        aVoce(sc.camp, null, id);                   // proposta APERTA
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("occupati", 2).containsEntry("liberi", 0);
        conferma(id);                               // ACCETTATA
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 0);
        // la lettura per turno dice la stessa cosa
        var turni = elenco(ok(segr.get("/api/campagne/richieste/" + id + "/iscrizione")).get("turni"));
        assertThat(turni).hasSize(1);
        assertThat(turni.getFirst()).containsEntry("lezioneId", sc.turno).containsEntry("posti", 2).containsEntry("occupati", 1).containsEntry("liberi", 1);
    }

    @Test
    void unaPropostaSenzaTurnoToglieUnPostoAiLiberiDelCorso() throws Exception {
        var sc = scena(0, 2, false);
        String a = persona("Iscritta");
        iscriviOggiMenoTrenta(sc.turno, a);
        apri(sc.camp);
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 1);
        String x = persona("SenzaTurnoUno"), y = persona("SenzaTurnoDue");
        var r = tardiva(sc.camp, x, sc.corso, null, null);
        assertThat(elenco(mappa(r.get("proposta")).get("turni")) ).isEmpty();
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 0);
        assertErrore(tardivaR(segr, sc.camp, y, sc.corso, null, null, "Una nota", false), 409, "POSTO_NON_LIBERO");
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 0);
        creato(tardivaR(segr, sc.camp, y, sc.corso, null, null, "Una nota", true));
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", -1);
    }

    @Test
    void unaPropostaRifiutataORitirataNonOccupaPiuIlPosto() throws Exception {
        var sc = scena(0, 1, false);
        apri(sc.camp);
        String x = persona("Rifiuta"), y = persona("Ritirata");
        String rx = (String) tardiva(sc.camp, x, sc.corso, null, sc.turno).get("id");
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 0).containsEntry("occupati", 1);
        rinuncia(rx);
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 1).containsEntry("occupati", 0);
        String ry = (String) tardiva(sc.camp, y, sc.corso, null, sc.turno).get("id");
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 0);
        ok(annullaR(ry, null));
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 1).containsEntry("occupati", 0);
    }

    // ═══ Durata delle proposte ══════════════════════════════════════════════════════════════════════════════════

    private String gruppo(int giorni) throws Exception {
        return creaId(admin, "/api/gruppi", "{\"nome\":\"Gruppo prova " + sfx() + "\",\"giorniPerRispondere\":" + giorni + "}");
    }

    @Test
    void laScadenzaDiBaseEIlPiuLungoTraDurataEGruppoVerificato() throws Exception {
        var sc = scena(6, 12, true);
        String g10 = gruppo(10), g3 = gruppo(3), g20 = gruppo(20), gNv = gruppo(15);
        try {
            creaId(segr, "/api/clienti/" + sc.persone.get(1) + "/gruppi", "{\"gruppoId\":\"" + g10 + "\"}");
            creaId(segr, "/api/clienti/" + sc.persone.get(2) + "/gruppi", "{\"gruppoId\":\"" + g3 + "\"}");
            creaId(segr, "/api/clienti/" + sc.persone.get(3) + "/gruppi", "{\"gruppoId\":\"" + g10 + "\"}");
            creaId(segr, "/api/clienti/" + sc.persone.get(3) + "/gruppi", "{\"gruppoId\":\"" + g20 + "\"}");
            db.update("insert into appartenenza_gruppo (id, gruppo_id, persona_id, dal, verificata) values (?, ?, ?, ?, false)",
                UUID.randomUUID(), UUID.fromString(gNv), UUID.fromString(sc.persone.get(4)), oggi().minusDays(1));
            String[] tutti = new String[5];
            for (int i = 0; i < 5; i++) tutti[i] = rid(sc, i);
            aVoce(sc.camp, null, tutti);
            LocalDate oggi = oggi();
            assertDate(riga(sc.camp, sc.persone.get(0)).get("scadeIl"), oggi.plusDays(7));        // senza gruppo
            assertDate(riga(sc.camp, sc.persone.get(1)).get("scadeIl"), oggi.plusDays(10));       // 10, non 7 + 10
            assertDate(riga(sc.camp, sc.persone.get(2)).get("scadeIl"), oggi.plusDays(7));        // gruppo piu corto: vale la base
            assertDate(riga(sc.camp, sc.persone.get(3)).get("scadeIl"), oggi.plusDays(20));       // il gruppo piu generoso
            assertDate(riga(sc.camp, sc.persone.get(4)).get("scadeIl"), oggi.plusDays(7));        // gruppo non verificato: nessun effetto
            assertThat(mappa(riga(sc.camp, sc.persone.get(1)).get("gruppo"))).containsEntry("giorni", 10);
            assertThat(riga(sc.camp, sc.persone.get(0)).get("gruppo")).isNull();
            assertThat(riga(sc.camp, sc.persone.get(2)).get("gruppo")).isNull();
            assertThat(riga(sc.camp, sc.persone.get(4)).get("gruppo")).isNull();
        } finally {
            for (String g : List.of(g10, g3, g20, gNv)) admin.delete("/api/gruppi/" + g);
        }
    }

    @Test
    void laScadenzaEsplicitaValePerTuttiEUnaScadenzaNelPassatoDa400() throws Exception {
        var sc = scena(3, 9, true);
        String a = rid(sc, 0), b = rid(sc, 1), c = rid(sc, 2);
        String g = gruppo(30);
        try {
            creaId(segr, "/api/clienti/" + sc.persone.get(1) + "/gruppi", "{\"gruppoId\":\"" + g + "\"}");
            Foto prima = foto(a);
            assertErrore(invio(segr, sc.camp, oggi().minusDays(1).toString(), "A_VOCE", ",\"canale\":\"TELEFONO\"", a, b), 400, null);
            assertThat(foto(a)).isEqualTo(prima);
            assertThat(stato(b)).isEqualTo("DA_PROPORRE");
            LocalDate d = oggi().plusDays(3);
            aVoce(sc.camp, d.toString(), a, b);
            assertDate(riga(sc.camp, sc.persone.get(0)).get("scadeIl"), d);
            assertDate(riga(sc.camp, sc.persone.get(1)).get("scadeIl"), d);
            aVoce(sc.camp, oggi().toString(), c);     // oggi e ammesso
            assertDate(riga(sc.camp, sc.persone.get(2)).get("scadeIl"), oggi());
        } finally {
            admin.delete("/api/gruppi/" + g);
        }
    }

    // ═══ Invio ══════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void conEmailPartePerTutoriEPersonaSenzaEmailRestaDaChiamare() throws Exception {
        var sc = scena(4, 9, true);
        String sufx = sfx();
        String mailTutore = "tutore" + sufx + "@example.org", mailPersona = "persona" + sufx + "@example.org", mailNoCom = "nocom" + sufx + "@example.org";
        tutore(sc.persone.get(0), "Anna", mailTutore, true);
        conEmail(sc.persone.get(1), mailPersona);
        tutore(sc.persone.get(2), "Bruna", mailNoCom, false);   // il tutore non riceve le comunicazioni e la persona non ha email
        String[] tutti = new String[4];
        for (int i = 0; i < 4; i++) tutti[i] = rid(sc, i);
        assertThat(riga(sc.camp, sc.persone.get(0))).containsEntry("conEmail", true);
        assertThat(riga(sc.camp, sc.persone.get(1))).containsEntry("conEmail", true);
        assertThat(riga(sc.camp, sc.persone.get(2))).containsEntry("conEmail", false);
        assertThat(riga(sc.camp, sc.persone.get(3))).containsEntry("conEmail", false);
        assertThat(mappa(campagnaGet(sc.camp).get("contatori"))).containsEntry("daProporre", 4).containsEntry("daChiamare", 2);
        var r = ok(invio(segr, sc.camp, null, "EMAIL", ",\"oggetto\":\"Riconferma\",\"testo\":\"Buongiorno {nome}, rispondete entro {scadenza}\"", tutti));
        assertThat(r).containsEntry("inviate", 2).containsEntry("aVoce", 0);
        assertThat(elenco(r.get("daChiamare"))).extracting(x -> x.get("richiestaId")).containsExactlyInAnyOrder(tutti[2], tutti[3]);
        assertThat(elenco(r.get("daChiamare")).getFirst().get("nome").toString()).isNotBlank();
        assertThat(stato(tutti[0])).isEqualTo("PROPOSTA");
        assertThat(stato(tutti[1])).isEqualTo("PROPOSTA");
        assertThat(stato(tutti[2])).isEqualTo("DA_PROPORRE");
        assertThat(stato(tutti[3])).isEqualTo("DA_PROPORRE");
        assertThat(quanti(tutti[2], "INVIATA")).isZero();
        assertThat(casella.per(mailTutore)).hasSize(1);
        assertThat(casella.per(mailPersona)).hasSize(1);
        assertThat(casella.per(mailNoCom)).isEmpty();
        assertThat(casella.per(mailPersona).getFirst().getText()).contains("Pia1").doesNotContain("{nome}");
        assertThat(mappa(campagnaGet(sc.camp).get("contatori"))).containsEntry("proposte", 2).containsEntry("daProporre", 2).containsEntry("daChiamare", 2);
    }

    @Test
    void invioConDatiNonValidiDa400OPrimaCheLaCampagnaSiaApertaDa409() throws Exception {
        var sc = scena(2, 9, true);
        String a = rid(sc, 0);
        Foto prima = foto(a);
        // CAMBIATO (backend, fase 3): oggetto e testo entrambi vuoti non sono più un errore (vale il testo di partenza del tipo); ne basta uno solo per dare 400
        assertErrore(invio(segr, sc.camp, null, "EMAIL", ",\"oggetto\":\"Solo l'oggetto\"", a), 400, null);
        assertErrore(invio(segr, sc.camp, null, "A_VOCE", ",\"canale\":\"APP\"", a), 400, null);
        assertErrore(invio(segr, sc.camp, null, "A_VOCE", ",\"canale\":\"EMAIL\"", a), 400, null);
        var vuoto = segr.post("/api/campagne/" + sc.camp + "/proposte/invio", "{\"richieste\":[],\"modo\":\"A_VOCE\",\"canale\":\"TELEFONO\"}");
        assertErrore(vuoto, 400, null);
        assertThat(foto(a)).isEqualTo(prima);
        assertThat(casella.arrivate.stream().filter(m -> m.getSubject() != null && m.getSubject().equals("Riconferma {nome}"))).isEmpty();
        var bozza = scena(1, 9, false);
        assertErrore(invio(segr, bozza.camp, null, "A_VOCE", ",\"canale\":\"TELEFONO\"", rid(bozza, 0)), 409, "CAMPAGNA_NON_APERTA");
    }

    // ═══ Scadenza automatica (orologio nel passato: non tocca le altre campagne) ════════════════════════════════

    @Test
    void scadeAllaMezzanotteDiRomaAncheNelCambioDOra() throws Exception {
        var sc = scena(2, 9, true);
        String a = rid(sc, 0), b = rid(sc, 1);
        orologio.alle("2025-03-29T10:00");
        aVoce(sc.camp, "2025-03-30", a);          // il giorno del passaggio all'ora legale
        aVoce(sc.camp, "2025-10-26", b);          // il giorno del ritorno all'ora solare (25 ore)
        orologio.alle("2025-03-30T23:59");
        scadenze.scadiOggi();
        assertThat(stato(a)).as("alle 23:59 del giorno scadeIl non e scaduta").isEqualTo("PROPOSTA");
        orologio.alle("2025-03-31T00:01");
        assertThat(scadenze.scadiOggi()).isGreaterThanOrEqualTo(1);
        assertThat(stato(a)).isEqualTo("SCADUTA");
        assertThat(stato(b)).isEqualTo("PROPOSTA");
        assertThat(statoUltimaProposta(a)).isEqualTo("SCADUTA");
        orologio.alle("2025-10-26T23:59");
        scadenze.scadiOggi();
        assertThat(stato(b)).isEqualTo("PROPOSTA");
        orologio.alle("2025-10-27T00:01");
        assertThat(scadenze.scadiOggi()).isGreaterThanOrEqualTo(1);
        assertThat(stato(b)).isEqualTo("SCADUTA");
    }

    @Test
    void laScadenzaEIdempotenteLeAccettateNonScadonoELEventoNonHaUtente() throws Exception {
        var sc = scena(3, 9, true);
        String p = rid(sc, 0), acc = rid(sc, 1), dp = rid(sc, 2);
        orologio.alle("2025-05-10T10:00");
        aVoce(sc.camp, "2025-05-12", p, acc);
        conferma(acc);
        Object liberiPrima = rigaCorso(sc.camp, sc.corso).get("liberi");
        orologio.alle("2025-05-13T00:05");
        assertThat(scadenze.scadiOggi()).isGreaterThanOrEqualTo(1);
        assertThat(stato(p)).isEqualTo("SCADUTA");
        assertThat(stato(acc)).as("le accettate non scadono").isEqualTo("ACCETTATA");
        assertThat(stato(dp)).as("chi non ha una proposta aperta non scade").isEqualTo("DA_PROPORRE");
        var ev = ultimoEvento(p);
        assertThat(ev).containsEntry("tipo", "SCADUTA").containsEntry("registratoDa", null);
        assertThat(quanti(acc, "SCADUTA")).isZero();
        assertThat(scadenze.scadiOggi()).as("la seconda volta non cambia niente").isZero();
        assertThat(quanti(p, "SCADUTA")).isEqualTo(1);
        assertThat(riga(sc.camp, sc.persone.get(0))).containsEntry("scadutaDaGiorni", 1);
        assertThat(rigaCorso(sc.camp, sc.corso).get("liberi")).as("la proposta scaduta libera il posto").isEqualTo(((Number) liberiPrima).intValue() + 1);
        assertThat(mappa(campagnaGet(sc.camp).get("contatori"))).containsEntry("scadute", 1).containsEntry("accettate", 1);
    }

    @Test
    void conLaScadenzaSpentaNonScadeELaSegreteriaLaSegna() throws Exception {
        var sc = scena(2, 9, true);
        String a = rid(sc, 0), b = rid(sc, 1);
        var d = ok(coord.put("/api/campagne/" + sc.camp, corpoPut(campagnaGet(sc.camp), ",\"scadenzaAutomatica\":false")));
        assertThat(d).containsEntry("scadenzaAutomatica", false);
        orologio.alle("2025-05-10T10:00");
        aVoce(sc.camp, "2025-05-12", a);
        aVoce(sc.camp, "2025-05-30", b);
        orologio.alle("2025-05-15T10:00");
        scadenze.scadiOggi();
        assertThat(stato(a)).isEqualTo("PROPOSTA");
        var riga = riga(sc.camp, sc.persone.get(0));
        assertDate(riga.get("scadeIl"), LocalDate.of(2025, 5, 12));
        assertThat(riga).containsEntry("scadutaDaGiorni", 3);
        // prima della data non si segna
        Foto prima = foto(b);
        assertErrore(segnaScaduta(b), 409, "STATO_NON_VALIDO");
        assertThat(foto(b)).isEqualTo(prima);
        // la segreteria la segna, con il suo nome nell'evento
        var s = ok(segnaScaduta(a));
        assertThat(s).containsEntry("stato", "SCADUTA");
        assertThat(statoUltimaProposta(a)).isEqualTo("SCADUTA");
        var ev = ultimoEvento(a);
        assertThat(ev).containsEntry("tipo", "SCADUTA");
        assertThat(mappa(ev.get("registratoDa")).get("personaId")).isNotNull();
        assertThat(riga(sc.camp, sc.persone.get(0))).containsEntry("scadutaDaGiorni", 3);
    }

    @Test
    void unaRispostaArrivataInTempoSiRegistraDopoLaScadenza() throws Exception {
        var sc = scena(3, 9, true);
        String a = rid(sc, 0), b = rid(sc, 1), c = rid(sc, 2);
        orologio.alle("2025-03-28T10:00");
        aVoce(sc.camp, "2025-03-30", a, b, c);
        orologio.alle("2025-04-01T10:00");
        scadenze.scadiOggi();
        assertThat(stato(a)).isEqualTo("SCADUTA");
        Foto prima = foto(a);
        assertErrore(risposta(segr, a, "CONFERMA", "2025-03-31", null, ""), 409, "SCADUTA");     // il giorno dopo la scadenza
        assertThat(risposta(segr, a, "CONFERMA", "2025-04-05", null, "").statusCode()).as("un giorno nel futuro").isEqualTo(400);
        assertThat(foto(a)).isEqualTo(prima);
        var d = ok(risposta(segr, a, "CONFERMA", "2025-03-30", "Aveva telefonato il 30", ""));
        assertThat(d).containsEntry("stato", "ACCETTATA");
        assertThat(ultimoEvento(a)).containsEntry("tipo", "CONFERMA").containsEntry("giorno", "2025-03-30").containsEntry("perContoDellaFamiglia", true)
            .containsEntry("nota", "Aveva telefonato il 30");
        assertThat(ok(risposta(segr, b, "RINUNCIA", "2025-03-30", null, ""))).containsEntry("stato", "RINUNCIATA");
        assertThat(stato(c)).isEqualTo("SCADUTA");
    }

    // ═══ Ripristino ═════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void ripristinoSoloConUnPostoLiberoEConIlTurnoDiPrimaSeHaAncoraPosto() throws Exception {
        var sc = scena(1, 1, true);
        String p1 = sc.persone.getFirst(), a = rid(sc, 0);
        orologio.alle("2025-04-01T10:00");
        aVoce(sc.camp, "2025-04-03", a);
        orologio.alle("2025-04-04T10:00");
        scadenze.scadiOggi();
        assertThat(stato(a)).isEqualTo("SCADUTA");
        String x = persona("Subentra");
        String rx = (String) tardiva(sc.camp, x, sc.corso, null, sc.turno).get("id");       // prende il posto liberato
        Foto prima = foto(a);
        assertErrore(ripristina(a, null), 409, "POSTO_NON_LIBERO");
        assertErrore(risposta(segr, a, "CONFERMA", "2025-04-03", null, ""), 409, "SCADUTA");
        assertThat(foto(a)).isEqualTo(prima);
        rinuncia(rx);                                                                        // il posto si libera
        var d = ok(ripristina(a, null));
        assertThat(d).containsEntry("stato", "PROPOSTA");
        assertDate(d.get("scadeIl"), LocalDate.of(2025, 4, 11));                            // oggi + 7
        var pr = mappa(rich(a).get("proposta"));
        assertThat(pr).containsEntry("stato", "APERTA").containsEntry("tipo", "RICONFERMA");
        assertThat(elenco(pr.get("turni"))).extracting(t -> t.get("lezioneId")).containsExactly(sc.turno);
        assertThat(elenco(rich(a).get("proposte"))).hasSize(2);
        assertThat(ultimoEvento(a)).containsEntry("tipo", "RIPRISTINATA");
        assertErrore(ripristina(a, null), 409, "STATO_NON_VALIDO");
        assertThat(p1).isNotBlank();
    }

    @Test
    void ripristinoSenzaTurnoSeIlTurnoDiPrimaESPienoMaIlCorsoHaPosto() throws Exception {
        var sc = scena(0, 1, false);
        String t2 = turno(sc.corso, sc.dal.getDayOfWeek().getValue(), 3);
        String a = persona("Tornera"), z = persona("Resta");
        String ia = iscriviOggiMenoTrenta(sc.turno, a);
        iscriviOggiMenoTrenta(t2, z);
        prepara(sc.camp, voce(ia, sc.corso));
        apri(sc.camp);
        String ra = rid(sc.camp, a);
        orologio.alle("2025-04-01T10:00");
        aVoce(sc.camp, "2025-04-03", ra);
        orologio.alle("2025-04-04T10:00");
        scadenze.scadiOggi();
        assertThat(stato(ra)).isEqualTo("SCADUTA");
        tardiva(sc.camp, persona("Occupa"), sc.corso, null, sc.turno);                    // il turno 1 e di nuovo pieno
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", 2);
        LocalDate nuova = LocalDate.of(2025, 4, 20);
        var d = ok(ripristina(ra, nuova.toString()));
        assertThat(d).containsEntry("stato", "PROPOSTA");
        assertDate(d.get("scadeIl"), nuova);
        assertThat(elenco(mappa(rich(ra).get("proposta")).get("turni"))).isEmpty();
        assertThat(rich(ra).get("turno")).isNull();
        assertThat(rigaCorso(sc.camp, sc.corso)).as("la proposta senza turno prende un posto del corso").containsEntry("liberi", 1);
    }

    // ═══ Iscrivi ════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void iscriviControllaITurniEIlPostoSenzaSalvareNienteSeFallisce() throws Exception {
        var sc = scena(1, 5, true);
        String t2 = turno(sc.corso, sc.dal.getDayOfWeek().getValue(), 1);
        String z = persona("Occupa");
        iscriviOggiMenoTrenta(t2, z);                       // t2 ha un solo posto, gia preso
        String altroCorso = corso("Altro corso", null);
        String tAltro = turno(altroCorso, 1, 5);
        String id = rid(sc, 0);
        aVoce(sc.camp, null, id);
        conferma(id);
        Foto prima = foto(id);
        assertErrore(segr.post("/api/campagne/richieste/" + id + "/iscrivi", corpoIscrivi(false, null, sc.turno, t2)), 400, null);   // volte = 1
        assertErrore(segr.post("/api/campagne/richieste/" + id + "/iscrivi", corpoIscrivi(false, null)), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + id + "/iscrivi", corpoIscrivi(false, null, tAltro)), 400, null);        // di un altro corso
        var piena = segr.post("/api/campagne/richieste/" + id + "/iscrivi", corpoIscrivi(false, null, t2));
        assertErrore(piena, 409, "TURNO_PIENO");
        // CAMBIATO (backend, fase 3): il turno sta nel corpo (lezioneId) e il testo ha solo l'etichetta («mar 17:00»), mai l'id
        assertThat(json(piena)).containsEntry("lezioneId", t2);
        assertThat(json(piena).get("detail").toString()).doesNotContain(t2);
        assertThat(foto(id)).isEqualTo(prima);
        assertThat(rich(id).get("iscrizioneId")).isNull();
        assertThat(iscrittoIl(sc.turno, sc.persone.getFirst(), sc.dal)).isNull();
        assertThat(iscrittoIl(t2, sc.persone.getFirst(), sc.dal)).isNull();
        // con il soprannumero si iscrive
        var d = ok(segr.post("/api/campagne/richieste/" + id + "/iscrivi", corpoIscrivi(true, null, t2)));
        assertThat(d).containsEntry("stato", "ISCRITTA");
        assertThat(iscrittoIl(t2, sc.persone.getFirst(), sc.dal)).isNotNull();
        assertThat(elencoIscritti(t2, sc.dal).get("iscritti")).asList().hasSize(2);
    }

    @Test
    void conUnaCampagnaSenzaPeriodoSiIscriveFinoAFineStagione() throws Exception {
        var st = stagione();
        String c = corso("Senza periodo", null);
        String t = turno(c, st.dal().getDayOfWeek().getValue(), 5);
        String p = persona("StagioneIntera");
        String i = iscriviOggiMenoTrenta(t, p);
        var camp = campagna(st, null, BASE, c);
        assertDate(camp.get("dal"), st.dal());
        assertDate(camp.get("al"), st.al());
        String cid = (String) camp.get("id");
        prepara(cid, voce(i, c));
        apri(cid);
        assertDate(iscrittoIl(t, p, st.dal().minusDays(1)).get("al"), st.dal().minusDays(1));
        String id = rid(cid, p);
        aVoce(cid, null, id);
        var info = ok(segr.get("/api/campagne/richieste/" + id + "/iscrizione"));
        assertDate(info.get("dal"), st.dal());
        assertDate(info.get("al"), st.al());
        conferma(id);
        ok(segr.post("/api/campagne/richieste/" + id + "/iscrivi", corpoIscrivi(false, null, t)));
        assertDate(iscrittoIl(t, p, st.dal()).get("dal"), st.dal());
        assertDate(iscrittoIl(t, p, st.al()).get("al"), st.al());
    }

    // ═══ Prezzo in proporzione e vendita dell'abbonamento ═══════════════════════════════════════════════════════

    private static final class Prezzi {
        Stag st; String periodo, corso, turno, camp, offerta, p, q, ip, iq;
    }

    /** Un corso con offerta da 500 € (450 € per gli alunni), riduzione tardiva del 30% dal decimo giorno e due rate. */
    private Prezzi prezzi(boolean conPeriodo) throws Exception {
        Prezzi z = new Prezzi();
        z.st = stagione();
        LocalDate dal = z.st.dal();
        z.periodo = conPeriodo ? periodo(z.st, "1° periodo", dal, dal.plusDays(99)) : null;
        z.corso = corso("Corso a prezzo", null);
        z.turno = turno(z.corso, dal.getDayOfWeek().getValue(), 10);
        z.offerta = creaId(admin, "/api/listino/offerte", "{\"stagioneId\":\"" + z.st.id() + "\",\"nome\":\"Offerta prova " + sfx() + "\",\"tipo\":\"CORSO\",\"corsi\":[\""
            + z.corso + "\"],\"riduzioneTardiva\":true,\"prezzi\":[{\"volte\":1,\"importo\":500},{\"volte\":1,\"gruppoId\":\"" + ALUNNI + "\",\"importo\":450}]}");
        assertThat(admin.put("/api/listino/regole/" + z.st.id() + "/RIDUZIONE_TARDIVA",
            "{\"attiva\":true,\"parametri\":{\"scaglioni\":[{\"dal\":\"" + dal.plusDays(10) + "\",\"percentuale\":30}]}}").statusCode()).isEqualTo(200);
        assertThat(admin.put("/api/listino/regole/" + z.st.id() + "/RATE",
            "{\"attiva\":true,\"parametri\":{\"numero\":2,\"primaPercentuale\":50,\"scadenze\":[\"" + dal.plusDays(14) + "\"]}}").statusCode()).isEqualTo(200);
        z.p = persona("PrezzoPieno");
        z.q = persona("PrezzoAlunno");
        creaId(segr, "/api/clienti/" + z.q + "/gruppi", "{\"gruppoId\":\"" + ALUNNI + "\"}");
        z.ip = iscriviOggiMenoTrenta(z.turno, z.p);
        z.iq = iscriviOggiMenoTrenta(z.turno, z.q);
        z.camp = (String) campagna(z.st, z.periodo, BASE, z.corso).get("id");
        prepara(z.camp, voce(z.ip, z.corso), voce(z.iq, z.corso));
        apri(z.camp);
        return z;
    }

    /** Settimane intere (per eccesso) tra due giorni; il test controlla che contare o no il primo giorno non cambi il risultato. */
    private static int settimane(LocalDate da, LocalDate a) {
        long g = ChronoUnit.DAYS.between(da, a);
        int senza = (int) Math.ceil(g / 7.0), con = (int) Math.ceil((g + 1) / 7.0);
        assertThat(senza).as("date scelte in modo che il conteggio non sia ambiguo").isEqualTo(con);
        return senza;
    }

    private static BigDecimal proporzione(String prezzo, int settimane, int settimaneStagione) {
        return new BigDecimal(prezzo).multiply(BigDecimal.valueOf(settimane)).divide(BigDecimal.valueOf(settimaneStagione), 2, RoundingMode.HALF_UP);
    }

    private static void assertImporto(Object valore, BigDecimal atteso) {
        assertThat(new BigDecimal(String.valueOf(valore))).isEqualByComparingTo(atteso);
    }

    private Map<String, Object> propostaAbbonamento(String richiesta) throws Exception {
        return mappa(mappa(ok(segr.get("/api/campagne/richieste/" + richiesta + "/iscrizione")).get("abbonamento")).get("proposta"));
    }

    @Test
    void ilPrezzoPropostoInProporzioneAlleSettimaneDelPeriodo() throws Exception {
        var z = prezzi(true);
        LocalDate dal = z.st.dal(), fine = dal.plusDays(99);
        int w = settimane(dal, fine), ws = settimane(z.st.dal(), z.st.al());
        assertThat(ws).isEqualTo(52);
        String rp = rid(z.camp, z.p), rq = rid(z.camp, z.q);
        conferma(rp);
        conferma(rq);
        var info = ok(segr.get("/api/campagne/richieste/" + rp + "/iscrizione"));
        assertDate(info.get("dal"), dal);
        assertDate(info.get("al"), fine);
        assertThat(info).containsEntry("volte", 1);
        assertThat(elenco(info.get("turni"))).extracting(t -> t.get("lezioneId")).containsExactly(z.turno);
        var offerte = elenco(mappa(info.get("abbonamento")).get("offerte"));
        assertThat(offerte).extracting(o -> o.get("id")).contains(z.offerta);
        var pr = propostaAbbonamento(rp);
        assertThat(pr).containsEntry("offertaId", z.offerta).containsEntry("settimane", w).containsEntry("settimaneStagione", ws)
            .containsEntry("percentualePeriodo", (int) Math.round(100.0 * w / ws)).containsEntry("riduzionePercentuale", 0);
        assertImporto(pr.get("prezzoStagione"), new BigDecimal("500"));
        assertImporto(pr.get("proposto"), proporzione("500", w, ws));
        BigDecimal somma = elenco(pr.get("rate")).stream().map(x -> new BigDecimal(String.valueOf(x.get("importo")))).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(elenco(pr.get("rate"))).hasSize(2);
        assertThat(somma).isEqualByComparingTo(proporzione("500", w, ws));
        // chi e negli alunni parte dal suo prezzo di stagione
        var pq = propostaAbbonamento(rq);
        assertImporto(pq.get("prezzoStagione"), new BigDecimal("450"));
        assertImporto(pq.get("proposto"), proporzione("450", w, ws));
    }

    @Test
    void conUnaRiconfermaTardivaIlPrezzoPartDaOggiESenzaLaRiduzioneTardiva() throws Exception {
        var z = prezzi(true);
        LocalDate dal = z.st.dal(), fine = dal.plusDays(99), giorno = dal.plusDays(30);
        orologio.alle(giorno + "T10:00");
        String x = persona("Ritardataria");
        String rx = (String) tardiva(z.camp, x, z.corso, null, z.turno).get("id");
        conferma(rx);
        int w = settimane(giorno, fine), ws = settimane(z.st.dal(), z.st.al());
        var info = ok(segr.get("/api/campagne/richieste/" + rx + "/iscrizione"));
        assertDate(info.get("dal"), giorno);
        assertDate(info.get("al"), fine);
        var pr = propostaAbbonamento(rx);
        assertThat(w).isLessThan(15);
        assertThat(pr).containsEntry("settimane", w).containsEntry("settimaneStagione", ws).containsEntry("percentualePeriodo", (int) Math.round(100.0 * w / ws))
            .containsEntry("riduzionePercentuale", 0);
        assertImporto(pr.get("prezzoStagione"), new BigDecimal("500"));          // niente riduzione tardiva sul prezzo di stagione
        assertImporto(pr.get("proposto"), proporzione("500", w, ws));
        assertThat(rich(rx)).containsEntry("tardiva", true);
    }

    @Test
    void senzaPeriodoVaIlListinoComeEConLaRiduzioneTardiva() throws Exception {
        var z = prezzi(false);
        String rp = rid(z.camp, z.p);
        conferma(rp);
        // prima dell'inizio della stagione: il listino senza riduzione
        var info = ok(segr.get("/api/campagne/richieste/" + rp + "/iscrizione"));
        assertDate(info.get("dal"), z.st.dal());
        assertDate(info.get("al"), z.st.al());
        var pr = propostaAbbonamento(rp);
        assertThat(pr.get("percentualePeriodo")).isNull();
        assertThat(pr.get("settimane")).isNull();
        assertThat(pr.get("settimaneStagione")).isNull();
        assertThat(pr).containsEntry("riduzionePercentuale", 0);
        assertImporto(pr.get("proposto"), new BigDecimal("500"));
        // a stagione iniziata, una tardiva: vale la riduzione tardiva del listino
        LocalDate giorno = z.st.dal().plusDays(30);
        orologio.alle(giorno + "T10:00");
        String x = persona("TardivaSenzaPeriodo");
        String rx = (String) tardiva(z.camp, x, z.corso, null, z.turno).get("id");
        conferma(rx);
        var info2 = ok(segr.get("/api/campagne/richieste/" + rx + "/iscrizione"));
        assertDate(info2.get("dal"), giorno);
        var pr2 = propostaAbbonamento(rx);
        assertThat(pr2.get("percentualePeriodo")).isNull();
        assertThat(pr2).containsEntry("riduzionePercentuale", 30);
        assertImporto(pr2.get("proposto"), new BigDecimal("350"));
    }

    private BigDecimal addebitiDi(String persona, String riferimento) throws Exception {
        return elenco(json(segr.get("/api/pagamenti/persone/" + persona)).get("addebiti")).stream().filter(a -> riferimento.equals(a.get("riferimentoId")))
            .map(a -> new BigDecimal(String.valueOf(a.get("importo")))).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    @Test
    void iscriviConAbbonamentoVendeAlProspostoCoiNotaAutomaticaEUnImportoDiversoServeIlMotivo() throws Exception {
        var z = prezzi(true);
        int w = settimane(z.st.dal(), z.st.dal().plusDays(99)), ws = 52;
        String rp = rid(z.camp, z.p), rq = rid(z.camp, z.q);
        conferma(rp);
        conferma(rq);
        // importo null: il proposto in proporzione, con la nota automatica
        var d = ok(segr.post("/api/campagne/richieste/" + rp + "/iscrivi", corpoIscrivi(false, "{\"offertaId\":\"" + z.offerta + "\",\"volteASettimana\":1,\"importo\":null}", z.turno)));
        assertThat(d).containsEntry("stato", "ISCRITTA");
        String abb = (String) d.get("abbonamentoId");
        assertThat(abb).isNotBlank();
        assertThat(addebitiDi(z.p, abb)).isEqualByComparingTo(proporzione("500", w, ws));
        assertThat(segr.get("/api/clienti/" + z.p).body()).contains(abb).contains("1° periodo: " + (int) Math.round(100.0 * w / ws) + "% della stagione");
        // un importo diverso, con il motivo, da chi ha «Cambiare l'importo proposto»
        var d2 = ok(segr.post("/api/campagne/richieste/" + rq + "/iscrivi", corpoIscrivi(false,
            "{\"offertaId\":\"" + z.offerta + "\",\"volteASettimana\":1,\"importo\":100,\"motivoImporto\":\"Accordo con la famiglia\"}", z.turno)));
        String abb2 = (String) d2.get("abbonamentoId");
        assertThat(addebitiDi(z.q, abb2)).isEqualByComparingTo(new BigDecimal("100"));
        assertThat(segr.get("/api/clienti/" + z.q).body()).contains("Accordo con la famiglia");
        // un'offerta che non e della stagione: 400 e niente iscrizione
        var altra = stagione();
        String offertaAltra = creaId(admin, "/api/listino/offerte", "{\"stagioneId\":\"" + altra.id() + "\",\"nome\":\"Altra stagione " + sfx() + "\",\"tipo\":\"CORSO\",\"corsi\":[\""
            + z.corso + "\"],\"prezzi\":[{\"volte\":1,\"importo\":300}]}");
        String x = persona("OffertaSbagliata");
        String rx = (String) tardiva(z.camp, x, z.corso, null, z.turno).get("id");
        conferma(rx);
        Foto prima = foto(rx);
        assertErrore(segr.post("/api/campagne/richieste/" + rx + "/iscrivi", corpoIscrivi(false, "{\"offertaId\":\"" + offertaAltra + "\",\"volteASettimana\":1}", z.turno)), 400, null);
        assertThat(foto(rx)).isEqualTo(prima);
        assertThat(rich(rx).get("iscrizioneId")).isNull();
    }

    @Test
    void unImportoCambiatoSenzaIlPermessoSconti403EnienteSalvatoMaIlProspostoVaBene() throws Exception {
        var z = prezzi(true);
        String rp = rid(z.camp, z.p), rq = rid(z.camp, z.q);
        conferma(rp);
        conferma(rq);
        senzaPermesso("SEGRETERIA", "SCONTI", () -> {
            var s2 = come("segreteria@demo.leone");
            Foto prima = foto(rp);
            var r = s2.post("/api/campagne/richieste/" + rp + "/iscrivi", corpoIscrivi(false,
                "{\"offertaId\":\"" + z.offerta + "\",\"volteASettimana\":1,\"importo\":100,\"motivoImporto\":\"Sconto non concesso\"}", z.turno));
            assert403(r);
            assertThat(foto(rp)).isEqualTo(prima);
            assertThat(rich(rp).get("iscrizioneId")).isNull();
            assertThat(rich(rp).get("abbonamentoId")).isNull();
            assertThat(iscrittoIl(z.turno, z.p, z.st.dal())).isNull();
            assertThat(addebitiDi(z.p, "x")).isEqualByComparingTo(BigDecimal.ZERO);
            assertThat(elenco(json(s2.get("/api/pagamenti/persone/" + z.p)).get("addebiti"))).isEmpty();
            // il proposto non chiede permessi in piu
            var ok = s2.post("/api/campagne/richieste/" + rq + "/iscrivi", corpoIscrivi(false, "{\"offertaId\":\"" + z.offerta + "\",\"volteASettimana\":1,\"importo\":null}", z.turno));
            assertThat(ok.statusCode()).as(ok.body()).isEqualTo(200);
            assertThat(json(ok).get("abbonamentoId")).isNotNull();
        });
    }

    // ═══ Permessi ═══════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void ilPermessoCampagneEDiPartenzaACoordinatoreESegreteria() throws Exception {
        for (String ruolo : List.of("COORDINATORE", "SEGRETERIA"))
            assertThat(db.queryForObject("select count(*) from ruolo_permesso where ruolo = ? and permesso = 'CAMPAGNE'", Integer.class, ruolo)).as(ruolo).isEqualTo(1);
        assertThat(db.queryForObject("select count(*) from ruolo_permesso where ruolo = 'STAFF' and permesso = 'CAMPAGNE'", Integer.class)).isZero();
        String ruoli = admin.get("/api/ruoli").body();
        assertThat(ruoli).contains("CAMPAGNE").contains("\"nome\":\"Campagne\"")
            .contains("Creare, impostare, aprire e chiudere le campagne di iscrizione e preparare le riconferme");
        // l'admin ha tutti i poteri
        var sc = scena(0, 3, false);
        assertThat(admin.get("/api/campagne/" + sc.camp).statusCode()).isEqualTo(200);
    }

    @Test
    void lostaffNonEntraInNiente() throws Exception {
        var sc = scena(1, 5, true);
        String id = rid(sc, 0), p = sc.persone.getFirst();
        var staff = come("staff@demo.leone");
        var put = corpoPut(campagnaGet(sc.camp), "");
        var impostazioni = admin.get("/api/impostazioni/campagne").body();
        List<HttpResponse<String>> risposte = List.of(
            staff.get("/api/campagne"), staff.get("/api/campagne/" + sc.camp), staff.get("/api/campagne/" + sc.camp + "/richieste"),
            staff.get("/api/campagne/richieste/" + id), staff.get("/api/persone/" + p + "/richieste-campagne"),
            staff.post("/api/campagne", "{\"nome\":\"X\",\"impiantoId\":\"" + IMPIANTO + "\",\"stagioneId\":\"" + sc.st.id() + "\",\"corsi\":[\"" + sc.corso + "\"]}"),
            staff.put("/api/campagne/" + sc.camp, put), staff.delete("/api/campagne/" + sc.camp), staff.post("/api/campagne/" + sc.camp + "/apri", "{}"),
            staff.get("/api/campagne/" + sc.camp + "/riconferme/anteprima"), staff.post("/api/campagne/" + sc.camp + "/riconferme", "{\"voci\":[]}"),
            staff.post("/api/campagne/" + sc.camp + "/riconferme/tardiva", "{\"personaId\":\"" + p + "\",\"corsoId\":\"" + sc.corso + "\",\"nota\":\"x\"}"),
            staff.post("/api/campagne/" + sc.camp + "/proposte/invio", "{\"richieste\":[\"" + id + "\"],\"modo\":\"A_VOCE\",\"canale\":\"TELEFONO\"}"),
            staff.post("/api/campagne/richieste/" + id + "/avvisata", "{\"canale\":\"TELEFONO\"}"),
            staff.post("/api/campagne/richieste/" + id + "/risposta", "{\"esito\":\"RINUNCIA\",\"canale\":\"SPORTELLO\"}"),
            staff.get("/api/campagne/richieste/" + id + "/iscrizione"), staff.post("/api/campagne/richieste/" + id + "/iscrivi", corpoIscrivi(false, null, sc.turno)),
            staff.post("/api/campagne/richieste/" + id + "/ripristina", "{}"), staff.post("/api/campagne/richieste/" + id + "/segna-scaduta", "{}"),
            staff.put("/api/campagne/richieste/" + id + "/corso", "{\"corsoId\":\"" + sc.corso + "\"}"), staff.post("/api/campagne/richieste/" + id + "/nota", "{\"nota\":\"x\"}"),
            staff.post("/api/campagne/richieste/" + id + "/annulla", "{}"), staff.get("/api/impostazioni/campagne"), staff.put("/api/impostazioni/campagne", impostazioni),
            staff.post("/api/stagioni/" + sc.st.id() + "/periodi", "{\"nome\":\"X\",\"dal\":\"" + sc.dal.plusDays(200) + "\",\"al\":\"" + sc.dal.plusDays(210) + "\"}"));
        for (int i = 0; i < risposte.size(); i++) assertThat(risposte.get(i).statusCode()).as("chiamata " + i + ": " + risposte.get(i).body()).isEqualTo(403);
        assertThat(stato(id)).isEqualTo("DA_PROPORRE");
        assertThat(campagnaGet(sc.camp)).containsEntry("stato", "APERTA");
        // i periodi si leggono da chiunque abbia fatto l'accesso
        assertThat(staff.get("/api/stagioni/" + sc.st.id() + "/periodi").statusCode()).isEqualTo(200);
    }

    @Test
    void conIscrizioniSenzaCampagneSiLeggeESiRispondeMaNonSiGestisce() throws Exception {
        var sc = scena(3, 9, true);
        String a = rid(sc, 0), b = rid(sc, 1), c = rid(sc, 2);
        var corpoCreazione = "{\"nome\":\"Nuova\",\"impiantoId\":\"" + IMPIANTO + "\",\"stagioneId\":\"" + sc.st.id() + "\",\"corsi\":[\"" + sc.corso + "\"]}";
        var put = corpoPut(campagnaGet(sc.camp), "");
        senzaPermesso("SEGRETERIA", "CAMPAGNE", () -> {
            var s2 = come("segreteria@demo.leone");
            // legge
            assertThat(s2.get("/api/campagne?stagione=" + sc.st.id()).body()).contains(sc.camp);
            var d = ok(s2.get("/api/campagne/" + sc.camp));
            assertThat(mappa(d.get("azioni"))).containsEntry("modifica", false).containsEntry("elimina", false).containsEntry("apri", false)
                .containsEntry("prepara", false).containsEntry("invia", true);
            assertThat(s2.get("/api/campagne/" + sc.camp + "/richieste").statusCode()).isEqualTo(200);
            // risponde e registra
            ok(invio(s2, sc.camp, null, "A_VOCE", ",\"canale\":\"SPORTELLO\"", a, b));
            ok(risposta(s2, a, "CONFERMA", null, null, ""));
            assertThat(annullaR(c, null).statusCode()).isEqualTo(200);
            // riconferma tardiva: solo «Iscrizioni»
            creato(tardivaR(s2, sc.camp, persona("TardivaSenzaCampagne"), sc.corso, null, sc.turno, "Allo sportello", false));
            // non gestisce
            assert403(s2.post("/api/campagne", corpoCreazione));
            assert403(s2.put("/api/campagne/" + sc.camp, put));
            assert403(s2.delete("/api/campagne/" + sc.camp));
            assert403(s2.post("/api/campagne/" + sc.camp + "/apri", "{}"));
            assert403(s2.get("/api/campagne/" + sc.camp + "/riconferme/anteprima"));
            assert403(preparaR(s2, sc.camp, "{\"iscrizioneId\":\"" + UUID.randomUUID() + "\",\"corsoId\":\"" + sc.corso + "\"}"));
            // CAMBIATO (backend): le impostazioni si leggono anche con «Iscrizioni» (servono oggetto e testo dell'invio a chi risponde)
            assertThat(s2.get("/api/impostazioni/campagne").statusCode()).isEqualTo(200);
        });
    }

    @Test
    void unaCampagnaDiUnAltroImpiantoDa403AncheConIPermessiNellImpiantoDemo() throws Exception {
        var st = stagione();
        String altroImpianto = UUID.randomUUID().toString(), corsoAltro = UUID.randomUUID().toString(), s = sfx();
        db.update("insert into impianto (id, sede_id, disciplina_id, nome) values (?::uuid, ?::uuid, ?::uuid, ?)", altroImpianto, SEDE, DISCIPLINA, "Altro impianto " + s);
        db.update("insert into corso (id, impianto_id, nome, tipo) values (?::uuid, ?::uuid, ?, 'SCUOLA_NUOTO')", corsoAltro, altroImpianto, "Corso altrove " + s);
        String camp = null;
        try {
            camp = creaId(admin, "/api/campagne", "{\"nome\":\"Altrove " + s + "\",\"impiantoId\":\"" + altroImpianto + "\",\"stagioneId\":\"" + st.id() + "\",\"corsi\":[\"" + corsoAltro + "\"]}");
            var c = coord;
            assert403(c.get("/api/campagne/" + camp));
            assert403(c.get("/api/campagne/" + camp + "/richieste"));
            assert403(c.put("/api/campagne/" + camp, "{\"nome\":\"Y\",\"impiantoId\":\"" + altroImpianto + "\",\"stagioneId\":\"" + st.id() + "\",\"corsi\":[\"" + corsoAltro + "\"]}"));
            assert403(c.post("/api/campagne/" + camp + "/apri", "{}"));
            assert403(c.get("/api/campagne/" + camp + "/riconferme/anteprima"));
            assert403(c.delete("/api/campagne/" + camp));
            assert403(c.post("/api/campagne", "{\"nome\":\"Z\",\"impiantoId\":\"" + altroImpianto + "\",\"stagioneId\":\"" + st.id() + "\",\"corsi\":[\"" + corsoAltro + "\"]}"));
            assertThat(c.get("/api/campagne?stagione=" + st.id()).body()).doesNotContain(camp);
            assertThat(segr.get("/api/campagne").body()).doesNotContain(camp);
            assertThat(admin.get("/api/campagne?stagione=" + st.id()).body()).contains(camp);
            // un corso di un altro impianto non entra in una campagna dell'impianto demo: 400
            assertErrore(coord.post("/api/campagne", "{\"nome\":\"Mischia\",\"impiantoId\":\"" + IMPIANTO + "\",\"stagioneId\":\"" + st.id() + "\",\"corsi\":[\"" + corsoAltro + "\"]}"), 400, null);
        } finally {
            if (camp != null) admin.delete("/api/campagne/" + camp);
            db.update("delete from corso where impianto_id = ?::uuid", UUID.fromString(altroImpianto));
            db.update("delete from impianto where id = ?::uuid", UUID.fromString(altroImpianto));
        }
    }

    // ═══ Impostazioni della societa ═════════════════════════════════════════════════════════════════════════════

    @Test
    void leImpostazioniDelleCampagneSiLeggonoConCampagneESiCambianoConImpostazioni() throws Exception {
        var originale = admin.get("/api/impostazioni/campagne");
        assertThat(originale.statusCode()).isEqualTo(200);
        assert403(segr.put("/api/impostazioni/campagne", originale.body()));
        assert403(coord.put("/api/impostazioni/campagne", originale.body()));
        assertThat(coord.get("/api/impostazioni/campagne").statusCode()).isEqualTo(200);
        assertThat(segr.get("/api/impostazioni/campagne").statusCode()).isEqualTo(200);
        assert403(come("staff@demo.leone").get("/api/impostazioni/campagne"));
        String g = gruppo(5);
        try {
            var s = json(originale);
            int nuovaDurata = ((Number) s.get("durataRiconferma")).intValue() == 11 ? 12 : 11;
            Map<String, Object> m = new HashMap<>(s);
            String corpo = "{\"durataRiconferma\":" + nuovaDurata + ",\"durataNuova\":4,\"durataScorrimento\":3,\"scadenzaAutomatica\":false,\"rifiutoTurno\":\"ESCE\",\"fratelliStessoTurno\":false,"
                + "\"prefisso\":\"PRV9\",\"criteri\":[{\"tipo\":\"FREQUENTAVA\",\"gruppoId\":null,\"gruppoNome\":null},{\"tipo\":\"GRUPPO\",\"gruppoId\":\"" + g + "\",\"gruppoNome\":\"ignorato\"}],"
                + "\"testi\":" + testiJson(originale.body()) + "}";
            var salvato = ok(admin.put("/api/impostazioni/campagne", corpo));
            assertThat(salvato).containsEntry("durataRiconferma", nuovaDurata).containsEntry("durataNuova", 4).containsEntry("durataScorrimento", 3)
                .containsEntry("scadenzaAutomatica", false).containsEntry("rifiutoTurno", "ESCE").containsEntry("fratelliStessoTurno", false).containsEntry("prefisso", "PRV9");
            var criteri = elenco(salvato.get("criteri"));
            assertThat(criteri).extracting(c -> c.get("tipo")).containsExactly("FREQUENTAVA", "GRUPPO");
            assertThat(criteri.get(1)).containsEntry("gruppoId", g);
            assertThat(criteri.get(1).get("gruppoNome").toString()).startsWith("Gruppo prova").isNotEqualTo("ignorato");
            assertThat(json(admin.get("/api/impostazioni/campagne"))).containsEntry("durataRiconferma", nuovaDurata);
            assertThat(m).isNotEmpty();
        } finally {
            assertThat(admin.put("/api/impostazioni/campagne", originale.body()).statusCode()).isEqualTo(200);
            admin.delete("/api/gruppi/" + g);
        }
    }

    /** Il pezzo «testi» del JSON delle impostazioni, cosi com'e. */
    private static String testiJson(String impostazioni) {
        int i = impostazioni.indexOf("\"testi\":");
        assertThat(i).as(impostazioni).isGreaterThan(0);
        int inizio = impostazioni.indexOf('{', i), livello = 0, fine = inizio;
        for (; fine < impostazioni.length(); fine++) {
            char ch = impostazioni.charAt(fine);
            if (ch == '{') livello++;
            if (ch == '}' && --livello == 0) break;
        }
        return impostazioni.substring(inizio, fine + 1);
    }

    @Test
    void leImpostazioniNonValideDanno400ENienteCambia() throws Exception {
        var originale = admin.get("/api/impostazioni/campagne").body();
        String testi = testiJson(originale);
        String g = gruppo(5);
        try {
            String criterioOk = "[{\"tipo\":\"FREQUENTAVA\",\"gruppoId\":null,\"gruppoNome\":null}]";
            record Caso(String nome, String durataR, String durataN, String durataS, String rifiuto, String prefisso, String criteri, String testiX) {}
            String okT = testi;
            List<Caso> casi = List.of(
                new Caso("durata riconferma 0", "0", "3", "2", "RESTA", "ISC", criterioOk, okT),
                new Caso("durata riconferma 61", "61", "3", "2", "RESTA", "ISC", criterioOk, okT),
                new Caso("durata nuova 0", "7", "0", "2", "RESTA", "ISC", criterioOk, okT),
                new Caso("durata nuova 61", "7", "61", "2", "RESTA", "ISC", criterioOk, okT),
                new Caso("durata scorrimento 0", "7", "3", "0", "RESTA", "ISC", criterioOk, okT),
                new Caso("durata scorrimento 61", "7", "3", "61", "RESTA", "ISC", criterioOk, okT),
                new Caso("rifiuto sconosciuto", "7", "3", "2", "FORSE", "ISC", criterioOk, okT),
                new Caso("prefisso minuscolo", "7", "3", "2", "RESTA", "isc", criterioOk, okT),
                new Caso("prefisso lungo", "7", "3", "2", "RESTA", "ABCDEFGHI", criterioOk, okT),
                new Caso("prefisso vuoto", "7", "3", "2", "RESTA", "", criterioOk, okT),
                new Caso("criterio ripetuto", "7", "3", "2", "RESTA", "ISC",
                    "[{\"tipo\":\"FREQUENTAVA\",\"gruppoId\":null},{\"tipo\":\"FREQUENTAVA\",\"gruppoId\":null}]", okT),
                new Caso("fratello ripetuto", "7", "3", "2", "RESTA", "ISC", "[{\"tipo\":\"FRATELLO\",\"gruppoId\":null},{\"tipo\":\"FRATELLO\",\"gruppoId\":null}]", okT),
                new Caso("gruppo ripetuto", "7", "3", "2", "RESTA", "ISC",
                    "[{\"tipo\":\"GRUPPO\",\"gruppoId\":\"" + g + "\"},{\"tipo\":\"GRUPPO\",\"gruppoId\":\"" + g + "\"}]", okT),
                new Caso("gruppo senza gruppoId", "7", "3", "2", "RESTA", "ISC", "[{\"tipo\":\"GRUPPO\",\"gruppoId\":null}]", okT),
                new Caso("gruppo inesistente", "7", "3", "2", "RESTA", "ISC", "[{\"tipo\":\"GRUPPO\",\"gruppoId\":\"" + UUID.randomUUID() + "\"}]", okT),
                new Caso("frequentava con gruppoId", "7", "3", "2", "RESTA", "ISC", "[{\"tipo\":\"FREQUENTAVA\",\"gruppoId\":\"" + g + "\"}]", okT),
                new Caso("testo vuoto", "7", "3", "2", "RESTA", "ISC", criterioOk,
                    "{\"riconferma\":{\"oggetto\":\"\",\"testo\":\"\"},\"proposta\":{\"oggetto\":\"a\",\"testo\":\"b\"},\"scorrimento\":{\"oggetto\":\"a\",\"testo\":\"b\"},\"scadenza\":{\"oggetto\":\"a\",\"testo\":\"b\"}}"));
            for (Caso c : casi) {
                String corpo = "{\"durataRiconferma\":" + c.durataR() + ",\"durataNuova\":" + c.durataN() + ",\"durataScorrimento\":" + c.durataS() + ",\"scadenzaAutomatica\":true,"
                    + "\"rifiutoTurno\":\"" + c.rifiuto() + "\",\"fratelliStessoTurno\":true,\"prefisso\":\"" + c.prefisso() + "\",\"criteri\":" + c.criteri() + ",\"testi\":" + c.testiX() + "}";
                assertErrore(admin.put("/api/impostazioni/campagne", corpo), 400, null);
            }
            assertThat(admin.get("/api/impostazioni/campagne").body()).as("niente e cambiato").isEqualTo(originale);
        } finally {
            admin.put("/api/impostazioni/campagne", originale);
            admin.delete("/api/gruppi/" + g);
        }
    }

    @Test
    void iValoriNulliDiUnaCampagnaVengonoDalleImpostazioniEDopoNonCambiano() throws Exception {
        var originale = admin.get("/api/impostazioni/campagne");
        var imp = json(originale);
        var st = stagione();
        String c = corso("Valori", null);
        try {
            var camp = campagna(st, null, "", c);
            String id = (String) camp.get("id");
            for (String k : List.of("durataRiconferma", "durataNuova", "durataScorrimento", "scadenzaAutomatica", "rifiutoTurno", "fratelliStessoTurno"))
                assertThat(camp.get(k)).as(k).isEqualTo(imp.get(k));
            assertThat(camp.get("prefisso")).isEqualTo(imp.get("prefisso") + String.format("%02d", st.dal().getYear() % 100));
            assertThat(elenco(camp.get("criteri")).stream().map(x -> x.get("tipo") + ":" + x.get("gruppoId")).toList())
                .isEqualTo(elenco(imp.get("criteri")).stream().map(x -> x.get("tipo") + ":" + x.get("gruppoId")).toList());
            assertThat(camp).containsEntry("stato", "BOZZA");
            assertDate(camp.get("dataRiferimento"), oggi());
            // cambiano le impostazioni della societa: la campagna resta com'era
            int nuova = ((Number) imp.get("durataRiconferma")).intValue() == 11 ? 12 : 11;
            String corpo = originale.body().replaceFirst("\"durataRiconferma\":\\d+", "\"durataRiconferma\":" + nuova).replaceFirst("\"prefisso\":\"[A-Z0-9]+\"", "\"prefisso\":\"NUOVO\"");
            ok(admin.put("/api/impostazioni/campagne", corpo));
            var dopo = campagnaGet(id);
            assertThat(dopo.get("durataRiconferma")).isEqualTo(imp.get("durataRiconferma"));
            assertThat(dopo.get("prefisso")).isEqualTo(camp.get("prefisso"));
            // in PUT i null restano come sono
            var salvata = ok(coord.put("/api/campagne/" + id, corpoPut(dopo, "")));
            assertThat(salvata.get("durataRiconferma")).isEqualTo(imp.get("durataRiconferma"));
            assertThat(salvata.get("prefisso")).isEqualTo(camp.get("prefisso"));
            // una campagna nuova prende i valori nuovi
            var nuovaCamp = campagna(st, null, "", c);
            assertThat(nuovaCamp.get("durataRiconferma")).isEqualTo(nuova);
            assertThat(nuovaCamp.get("prefisso")).isEqualTo("NUOVO" + String.format("%02d", st.dal().getYear() % 100));
        } finally {
            assertThat(admin.put("/api/impostazioni/campagne", originale.body()).statusCode()).isEqualTo(200);
        }
    }

    // ═══ Validazioni ════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void notaDi301CaratteriECanaleAppDanno400ENienteSalvato() throws Exception {
        var sc = scena(3, 9, true);
        String a = rid(sc, 0), b = rid(sc, 1), c = rid(sc, 2);
        aVoce(sc.camp, null, b);
        String lunga = "n".repeat(301), limite = "n".repeat(300);
        Foto fa = foto(a), fb = foto(b), fc = foto(c);
        assertErrore(risposta(segr, b, "RINUNCIA", null, lunga, ""), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + a + "/nota", "{\"nota\":\"" + lunga + "\"}"), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + a + "/nota", "{\"nota\":\"\"}"), 400, null);
        assertErrore(annullaR(c, lunga), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + b + "/risposta", "{\"esito\":\"CONFERMA\",\"canale\":\"APP\"}"), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + b + "/avvisata", "{\"canale\":\"APP\"}"), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + a + "/nota", "{\"nota\":\"ok\",\"canale\":\"APP\"}"), 400, null);
        assertErrore(invio(segr, sc.camp, null, "A_VOCE", ",\"canale\":\"APP\"", a), 400, null);
        assertErrore(tardivaR(segr, sc.camp, persona("NotaLunga"), sc.corso, null, null, lunga, false), 400, null);
        assertThat(foto(a)).isEqualTo(fa);
        assertThat(foto(b)).isEqualTo(fb);
        assertThat(foto(c)).isEqualTo(fc);
        // 300 caratteri vanno bene
        assertThat(segr.post("/api/campagne/richieste/" + a + "/nota", "{\"nota\":\"" + limite + "\"}").statusCode()).isEqualTo(201);
        assertThat(ok(risposta(segr, b, "RINUNCIA", null, limite, ""))).containsEntry("stato", "RINUNCIATA");
        assertThat(ok(annullaR(c, limite))).containsEntry("stato", "ANNULLATA");
        // il canale MODULO e valido per una nota
        assertThat(segr.post("/api/campagne/richieste/" + a + "/nota", "{\"nota\":\"modulo cartaceo\",\"canale\":\"MODULO\"}").statusCode()).isEqualTo(201);
    }

    @Test
    void unaCampagnaConDatiNonValidiDa400() throws Exception {
        var st = stagione();
        var altra = stagione();
        String c = corso("Valida", null), spento = corso("Spento", null);
        String periodoAltra = periodo(altra, "Altro periodo", altra.dal(), altra.dal().plusDays(50));
        ok(coord.put("/api/corsi/" + spento, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"" + NOMI_CORSI.get(spento) + "\",\"tipo\":\"SCUOLA_NUOTO\",\"attivo\":false}"));
        String testa = "{\"impiantoId\":\"" + IMPIANTO + "\",\"stagioneId\":\"" + st.id() + "\"";
        List<String> corpi = List.of(
            testa + ",\"nome\":\"\",\"corsi\":[\"" + c + "\"]}",
            testa + ",\"nome\":\"" + "n".repeat(81) + "\",\"corsi\":[\"" + c + "\"]}",
            testa + ",\"nome\":\"Senza corsi\",\"corsi\":[]}",
            testa + ",\"nome\":\"Corso spento\",\"corsi\":[\"" + spento + "\"]}",
            testa + ",\"nome\":\"Periodo di un'altra stagione\",\"periodoId\":\"" + periodoAltra + "\",\"corsi\":[\"" + c + "\"]}",
            testa + ",\"nome\":\"Durata 0\",\"durataRiconferma\":0,\"corsi\":[\"" + c + "\"]}",
            testa + ",\"nome\":\"Durata 61\",\"durataRiconferma\":61,\"corsi\":[\"" + c + "\"]}",
            testa + ",\"nome\":\"Durata nuova 0\",\"durataNuova\":0,\"corsi\":[\"" + c + "\"]}",
            testa + ",\"nome\":\"Durata scorrimento 61\",\"durataScorrimento\":61,\"corsi\":[\"" + c + "\"]}");
        for (String corpo : corpi) assertErrore(coord.post("/api/campagne", corpo), 400, null);
        assertThat(coord.get("/api/campagne?stagione=" + st.id()).body()).isEqualTo("[]");
        // un corso che c'e (80 caratteri di nome) e valido
        creato(coord.post("/api/campagne", testa + ",\"nome\":\"" + "n".repeat(80) + "\",\"corsi\":[\"" + c + "\"]}"));
    }

    // ═══ Campagna ═══════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void siEliminaSoloInBozzaConLeSueRichieste() throws Exception {
        var sc = scena(2, 9, false);
        String id = rid(sc, 0);
        assertThat(mappa(campagnaGet(sc.camp).get("azioni"))).containsEntry("elimina", true).containsEntry("apri", true).containsEntry("modifica", true);
        assertThat(coord.delete("/api/campagne/" + sc.camp).statusCode()).isEqualTo(204);
        assertThat(coord.get("/api/campagne/" + sc.camp).statusCode()).isEqualTo(404);
        assertThat(coord.get("/api/campagne/richieste/" + id).statusCode()).as("le richieste se ne vanno con la campagna").isEqualTo(404);
        assertThat(iscrittoIl(sc.turno, sc.persone.getFirst(), sc.dal)).as("le iscrizioni non si toccano").isNotNull();
        var aperta = scena(1, 9, true);
        assertErrore(coord.delete("/api/campagne/" + aperta.camp), 409, "CAMPAGNA_NON_IN_BOZZA");
        assertThat(coord.get("/api/campagne/" + aperta.camp).statusCode()).isEqualTo(200);
        assertThat(mappa(campagnaGet(aperta.camp).get("azioni"))).containsEntry("elimina", false).containsEntry("apri", false);
        assertErrore(coord.post("/api/campagne/" + aperta.camp + "/apri", "{}"), 409, "CAMPAGNA_NON_IN_BOZZA");
    }

    @Test
    void apertaAggiungeLaDataEdIlCorsoNonStaInDueCampagneApertePeriodiCheSiAccavallano() throws Exception {
        var st = stagione();
        LocalDate d = st.dal();
        String p1 = periodo(st, "Primo", d, d.plusDays(120)), p2 = periodo(st, "Secondo", d.plusDays(121), d.plusDays(240));
        String x = corso("Condiviso", null), y = corso("Altro", null);
        String a = (String) campagna(st, p1, BASE, x).get("id");
        var aperta = apri(a);
        assertThat(aperta).containsEntry("stato", "APERTA");
        assertThat(aperta.get("apertaIl")).isNotNull();
        // senza periodo = tutta la stagione: si accavalla
        String b = (String) campagna(st, null, BASE, x).get("id");
        var r = coord.post("/api/campagne/" + b + "/apri", "{}");
        assertErrore(r, 409, "CORSO_IN_ALTRA_CAMPAGNA");
        assertThat(json(r).get("detail").toString()).contains(NOMI_CORSI.get(x)).contains(String.valueOf(campagnaGet(a).get("nome")));
        assertThat(campagnaGet(b)).containsEntry("stato", "BOZZA");
        // stesso periodo
        String c = (String) campagna(st, p1, BASE, x).get("id");
        assertErrore(coord.post("/api/campagne/" + c + "/apri", "{}"), 409, "CORSO_IN_ALTRA_CAMPAGNA");
        // periodi diversi che non si accavallano
        String e = (String) campagna(st, p2, BASE, x).get("id");
        assertThat(apri(e)).containsEntry("stato", "APERTA");
        // aggiungere un corso gia preso a una campagna aperta
        String f = (String) campagna(st, p1, BASE, y).get("id");
        apri(f);
        assertErrore(coord.put("/api/campagne/" + f, corpoPut(campagnaGet(f), "").replace("\"corsi\":[\"" + y + "\"]", "\"corsi\":[\"" + y + "\",\"" + x + "\"]")), 409, "CORSO_IN_ALTRA_CAMPAGNA");
        assertThat(elenco(campagnaGet(f).get("corsi"))).hasSize(1);
    }

    @Test
    void togliereUnCorsoConRichiesteDa409FincheLeRichiesteNonSonoAnnullate() throws Exception {
        var sc = scena(1, 9, false);
        String y = corso("Secondo corso", null);
        var due = ok(coord.put("/api/campagne/" + sc.camp, corpoPut(campagnaGet(sc.camp), "").replace("\"corsi\":[\"" + sc.corso + "\"]", "\"corsi\":[\"" + sc.corso + "\",\"" + y + "\"]")));
        assertThat(elenco(due.get("corsi"))).hasSize(2);
        String soloY = corpoPut(campagnaGet(sc.camp), "").replace("\"corsi\":[\"" + sc.corso + "\",\"" + y + "\"]", "\"corsi\":[\"" + y + "\"]");
        assertErrore(coord.put("/api/campagne/" + sc.camp, soloY), 409, "CORSO_CON_RICHIESTE");
        assertThat(elenco(campagnaGet(sc.camp).get("corsi"))).hasSize(2);
        String soloX = corpoPut(campagnaGet(sc.camp), "").replace("\"corsi\":[\"" + sc.corso + "\",\"" + y + "\"]", "\"corsi\":[\"" + sc.corso + "\"]");
        assertThat(coord.put("/api/campagne/" + sc.camp, soloX).statusCode()).as("un corso senza richieste si toglie").isEqualTo(200);
        ok(annullaR(rid(sc, 0), null));
        assertThat(coord.put("/api/campagne/" + sc.camp, soloY).statusCode()).as("con la richiesta annullata si puo").isEqualTo(200);
    }

    @Test
    void dopoLAperturaLaStagioneIlPeriodoELImpiantoNonCambiano() throws Exception {
        var sc = scena(1, 9, true);
        var altra = stagione();
        // CAMBIATO (backend): il secondo periodo viene dopo il primo (prima si accavallava con «1° periodo»)
        String altroPeriodo = periodo(sc.st, "Secondo", sc.al.plusDays(10), sc.al.plusDays(50));
        var c = campagnaGet(sc.camp);
        assertThat(coord.put("/api/campagne/" + sc.camp, corpoPut(c, "").replace(sc.st.id(), altra.id())).statusCode()).isEqualTo(400);
        assertThat(coord.put("/api/campagne/" + sc.camp, corpoPut(c, "").replace(sc.periodo, altroPeriodo)).statusCode()).isEqualTo(400);
        assertThat(coord.put("/api/campagne/" + sc.camp, corpoPut(c, "").replace(IMPIANTO, UUID.randomUUID().toString())).statusCode()).isIn(400, 403);
        assertThat(campagnaGet(sc.camp)).containsEntry("stagioneId", sc.st.id()).containsEntry("periodoId", sc.periodo);
        var m = ok(coord.put("/api/campagne/" + sc.camp, corpoPut(c, ",\"durataRiconferma\":9")));
        assertThat(m).containsEntry("durataRiconferma", 9).containsEntry("stato", "APERTA");
    }

    @Test
    void ilContoDellaCampagnaEIlSuoElencoDicanoLaStessaCosa() throws Exception {
        var sc = scena(6, 12, true);
        String dp = rid(sc, 0), dc = rid(sc, 1), pr = rid(sc, 2), ac = rid(sc, 3), is = rid(sc, 4), ri = rid(sc, 5);
        tutore(sc.persone.get(0), "Elena", "conto" + sfx() + "@example.org", true);
        LocalDate oggi = oggi();
        aVoce(sc.camp, oggi.plusDays(2).toString(), pr);
        aVoce(sc.camp, oggi.plusDays(2).toString(), ac);
        aVoce(sc.camp, oggi.plusDays(5).toString(), is, ri);
        conferma(ac);
        ok(risposta(segr, is, "CONFERMA", null, null, ",\"iscrivi\":" + corpoIscrivi(false, null, sc.turno)));
        rinuncia(ri);
        var c = campagnaGet(sc.camp);
        var cont = mappa(c.get("contatori"));
        assertThat(cont).containsEntry("daProporre", 2).containsEntry("daChiamare", 1).containsEntry("proposte", 1).containsEntry("accettate", 1)
            .containsEntry("iscritte", 1).containsEntry("rinunciate", 1).containsEntry("scadute", 0).containsEntry("annullate", 0);
        assertDate(c.get("prossimaScadenza"), oggi.plusDays(2));
        assertThat(c).containsEntry("quantiAllaProssimaScadenza", 1);
        var breve = mappe(coord.get("/api/campagne?stagione=" + sc.st.id())).stream().filter(x -> sc.camp.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(mappa(breve.get("contatori"))).isEqualTo(cont);
        assertThat(breve).containsEntry("periodoNome", "1° periodo").containsEntry("stato", "APERTA").containsEntry("corsi", 1);
        assertDate(breve.get("dal"), sc.dal);
        assertDate(breve.get("al"), sc.al);
        assertThat(dp + dc).isNotBlank();
    }

    @Test
    void laCampagnaDemoSiVedeInLettura() throws Exception {
        var stagioni = mappe(segr.get("/api/stagioni"));
        String prossima = stagioni.stream().filter(x -> LocalDate.parse((String) x.get("dal")).isAfter(oggi()))
            .min((x, y) -> ((String) x.get("dal")).compareTo((String) y.get("dal"))).orElseThrow().get("id").toString();
        var elenco = mappe(segr.get("/api/campagne?stagione=" + prossima));
        assertThat(elenco).isNotEmpty();
        assertThat(elenco).extracting(x -> x.get("stato")).contains("APERTA", "BOZZA");
        assertThat(elenco).extracting(x -> x.get("nome")).contains("Piscina · 1° periodo");
        var demo = elenco.stream().filter(x -> "Piscina · 1° periodo".equals(x.get("nome"))).findFirst().orElseThrow();
        var d = ok(coord.get("/api/campagne/" + demo.get("id")));
        assertThat(d).containsKeys("azioni", "criteri", "corsi", "contatori");
        assert403(come("staff@demo.leone").get("/api/campagne?stagione=" + prossima));
    }

    @Test
    void unCorsoCambiatoMantieneLEsitoEPrendeIlTurnoConLoStessoGiornoEOra() throws Exception {
        var st = stagione();
        LocalDate d = st.dal();
        int g = d.getDayOfWeek().getValue();
        String periodo = periodo(st, "1° periodo", d, d.plusDays(99));
        String y = corso("Corso alternativo", null), x = corso("Corso di partenza", y);
        String tx = turnoA(x, g, "13:00", 5), ty = turnoA(y, g, "13:00", 3);
        String p = persona("Cambia");
        String ip = iscriviOggiMenoTrenta(tx, p);
        esito(tx, p, "CONTINUA");
        String camp = (String) campagna(st, periodo, BASE, x, y).get("id");
        prepara(camp, voce(ip, x));
        apri(camp);
        String id = rid(camp, p);
        assertThat(elenco(mappa(rich(id).get("proposta")).get("turni"))).extracting(t -> t.get("lezioneId")).containsExactly(tx);
        Foto prima = foto(id);
        assertErrore(segr.put("/api/campagne/richieste/" + id + "/corso", "{\"corsoId\":\"" + UUID.randomUUID() + "\"}"), 400, null);
        assertThat(foto(id)).isEqualTo(prima);
        var r = ok(segr.put("/api/campagne/richieste/" + id + "/corso", "{\"corsoId\":\"" + y + "\"}"));
        assertThat(r).containsEntry("corsoId", y).containsEntry("esito", "CONTINUA");
        assertThat(elenco(mappa(rich(id).get("proposta")).get("turni"))).extracting(t -> t.get("lezioneId")).containsExactly(ty);
        assertThat(ultimoEvento(id)).containsEntry("tipo", "CORSO_CAMBIATO");
        assertThat(rigaCorso(camp, y)).containsEntry("occupati", 1);
        assertThat(rigaCorso(camp, x)).containsEntry("occupati", 0);
        // dopo l'invio il corso non si cambia piu
        aVoce(camp, null, id);
        assertErrore(segr.put("/api/campagne/richieste/" + id + "/corso", "{\"corsoId\":\"" + x + "\"}"), 409, "STATO_NON_VALIDO");
    }

    // ═══ Periodi della stagione ═════════════════════════════════════════════════════════════════════════════════

    @Test
    void iPeriodiNonSiAccavallanoNonEsconoDallaStagioneEStannoInOrdine() throws Exception {
        var st = stagione();
        LocalDate d = st.dal();
        String base = "/api/stagioni/" + st.id() + "/periodi";
        String terzo = periodo(st, "Terzo", d.plusDays(200), d.plusDays(300));
        String primo = periodo(st, "Primo", d, d.plusDays(89));
        var elenco = mappe(segr.get(base));
        assertThat(elenco).extracting(x -> x.get("nome")).containsExactly("Primo", "Terzo");
        assertThat(elenco.getFirst()).containsEntry("campagne", 0).containsEntry("eliminabile", true).containsEntry("stagioneId", st.id());
        assertThat(elenco.getFirst().get("motivoBlocco")).isNull();
        // si accavalla (anche per un solo giorno)
        assertErrore(admin.post(base, "{\"nome\":\"X\",\"dal\":\"" + d.plusDays(60) + "\",\"al\":\"" + d.plusDays(120) + "\"}"), 409, "PERIODI_ACCAVALLATI");
        assertErrore(admin.post(base, "{\"nome\":\"X\",\"dal\":\"" + d.plusDays(89) + "\",\"al\":\"" + d.plusDays(120) + "\"}"), 409, "PERIODI_ACCAVALLATI");
        assertErrore(admin.post(base, "{\"nome\":\"X\",\"dal\":\"" + d.plusDays(150) + "\",\"al\":\"" + d.plusDays(250) + "\"}"), 409, "PERIODI_ACCAVALLATI");
        assertErrore(admin.put(base + "/" + terzo, "{\"nome\":\"Terzo\",\"dal\":\"" + d.plusDays(80) + "\",\"al\":\"" + d.plusDays(300) + "\"}"), 409, "PERIODI_ACCAVALLATI");
        // il giorno dopo la fine di un altro non si accavalla
        assertThat(admin.post(base, "{\"nome\":\"Secondo\",\"dal\":\"" + d.plusDays(90) + "\",\"al\":\"" + d.plusDays(199) + "\"}").statusCode()).isEqualTo(201);
        // fuori dalla stagione, date rovesciate, nome non valido, stagione inesistente
        assertErrore(admin.post(base, "{\"nome\":\"X\",\"dal\":\"" + d.minusDays(1) + "\",\"al\":\"" + d.plusDays(5) + "\"}"), 400, null);
        assertErrore(admin.post(base, "{\"nome\":\"X\",\"dal\":\"" + st.al().minusDays(2) + "\",\"al\":\"" + st.al().plusDays(1) + "\"}"), 400, null);
        assertErrore(admin.post(base, "{\"nome\":\"X\",\"dal\":\"" + d.plusDays(320) + "\",\"al\":\"" + d.plusDays(310) + "\"}"), 400, null);
        assertErrore(admin.post(base, "{\"nome\":\"\",\"dal\":\"" + d.plusDays(310) + "\",\"al\":\"" + d.plusDays(320) + "\"}"), 400, null);
        assertErrore(admin.post(base, "{\"nome\":\"" + "n".repeat(61) + "\",\"dal\":\"" + d.plusDays(310) + "\",\"al\":\"" + d.plusDays(320) + "\"}"), 400, null);
        assertThat(admin.post("/api/stagioni/" + UUID.randomUUID() + "/periodi", "{\"nome\":\"X\",\"dal\":\"" + d + "\",\"al\":\"" + d.plusDays(5) + "\"}").statusCode()).isEqualTo(404);
        assertThat(mappe(segr.get(base))).hasSize(3);
        // solo chi ha «Impostazioni della societa» li gestisce
        assert403(segr.post(base, "{\"nome\":\"Y\",\"dal\":\"" + d.plusDays(310) + "\",\"al\":\"" + d.plusDays(320) + "\"}"));
        assert403(coord.put(base + "/" + primo, "{\"nome\":\"Y\",\"dal\":\"" + d + "\",\"al\":\"" + d.plusDays(89) + "\"}"));
        assert403(coord.delete(base + "/" + primo));
        assertThat(admin.delete(base + "/" + primo).statusCode()).isEqualTo(204);
    }

    @Test
    void unPeriodoUsatoDaUnaCampagnaNonSiEliminaEIlNomeSiCambiaSempre() throws Exception {
        var st = stagione();
        LocalDate d = st.dal();
        String p = periodo(st, "Autunno", d, d.plusDays(99));
        String base = "/api/stagioni/" + st.id() + "/periodi/" + p;
        String c = corso("Periodo usato", null);
        String camp = (String) campagna(st, p, BASE, c).get("id");
        var riga = mappe(segr.get("/api/stagioni/" + st.id() + "/periodi")).getFirst();
        assertThat(riga).containsEntry("campagne", 1).containsEntry("eliminabile", false);
        assertThat(String.valueOf(riga.get("motivoBlocco"))).contains("\n");
        assertErrore(admin.delete(base), 409, "PERIODO_USATO");
        assertThat(admin.put(base, "{\"nome\":\"Autunno rinominato\",\"dal\":\"" + d + "\",\"al\":\"" + d.plusDays(99) + "\"}").statusCode()).isEqualTo(200);
        // in bozza le date si possono ancora cambiare; dopo l'apertura no
        assertThat(admin.put(base, "{\"nome\":\"Autunno rinominato\",\"dal\":\"" + d + "\",\"al\":\"" + d.plusDays(110) + "\"}").statusCode()).isEqualTo(200);
        apri(camp);
        assertErrore(admin.put(base, "{\"nome\":\"Autunno rinominato\",\"dal\":\"" + d + "\",\"al\":\"" + d.plusDays(120) + "\"}"), 409, "PERIODO_USATO");
        assertErrore(admin.put(base, "{\"nome\":\"Autunno rinominato\",\"dal\":\"" + d.plusDays(1) + "\",\"al\":\"" + d.plusDays(110) + "\"}"), 409, "PERIODO_USATO");
        assertThat(admin.put(base, "{\"nome\":\"Solo il nome\",\"dal\":\"" + d + "\",\"al\":\"" + d.plusDays(110) + "\"}").statusCode()).isEqualTo(200);
        assertThat(campagnaGet(camp)).containsEntry("periodoNome", "Solo il nome");
        // una stagione usata da una campagna non si elimina
        assertThat(admin.delete("/api/stagioni/" + st.id()).statusCode()).isEqualTo(409);
    }

    @Test
    void unaStagioneAccorciataCheLasciaFuoriUnPeriodoDa409() throws Exception {
        var st = stagione();
        LocalDate d = st.dal();
        periodo(st, "Centrale", d.plusDays(100), d.plusDays(200));
        String nome = "Accorciata " + sfx(); // CAMBIATO (backend): il nome di una stagione è al massimo di 20 caratteri
        String corpo = "{\"nome\":\"" + nome + "\",\"dal\":\"%s\",\"al\":\"%s\"}";
        assertErrore(admin.put("/api/stagioni/" + st.id(), corpo.formatted(d, d.plusDays(150))), 409, "PERIODI_FUORI_STAGIONE");
        assertErrore(admin.put("/api/stagioni/" + st.id(), corpo.formatted(d.plusDays(120), st.al())), 409, "PERIODI_FUORI_STAGIONE");
        assertThat(admin.put("/api/stagioni/" + st.id(), corpo.formatted(d.plusDays(50), d.plusDays(250))).statusCode()).isEqualTo(200);
        assertThat(mappe(segr.get("/api/stagioni")).stream().filter(x -> st.id().equals(x.get("id"))).findFirst().orElseThrow()).containsEntry("dal", d.plusDays(50).toString());
    }

    // ═══ Posti tenuti ═══════════════════════════════════════════════════════════════════════════════════════════

    private int postiTenutiNelPiano(String turno, LocalDate giorno) throws Exception {
        var piano = ok(segr.get("/api/piano?da=" + giorno + "&a=" + giorno));
        var occ = elenco(piano.get("occorrenze")).stream().filter(o -> turno.equals(o.get("lezioneId")) && giorno.toString().equals(String.valueOf(o.get("data")))).findFirst();
        assertThat(occ).as("il turno si tiene il " + giorno).isPresent();
        return ((Number) occ.get().get("postiTenuti")).intValue();
    }

    private int postiTenuti(String turno, LocalDate giorno) throws Exception {
        return ((Number) elencoIscritti(turno, giorno).get("postiTenuti")).intValue();
    }

    @Test
    void dopoLAperturaIPostiTenutiSiVedonoNelPianoENegliIscrittiDelTurno() throws Exception {
        var st = stagione();
        LocalDate dal = st.dal(), al = dal.plusDays(99);
        int g = dal.getDayOfWeek().getValue();
        String periodo = periodo(st, "1° periodo", dal, al);
        String w = corso("Tenuti W", null), v = corso("Tenuti Verde", w), gi = corso("Tenuti Giallo", v);
        String tG = turnoA(gi, g, "16:00", 3), tV = turnoA(v, g, "16:00", 3), tLibero = turnoA(v, g, "19:15", 3);
        String p1 = persona("Continua"), p2 = persona("Passa");
        String i1 = iscriviOggiMenoTrenta(tG, p1), i2 = iscriviOggiMenoTrenta(tG, p2);
        esito(tG, p1, "CONTINUA");
        esito(tG, p2, "PASSA");
        ok(coord.put("/api/corsi/" + v, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"" + NOMI_CORSI.get(v) + "\",\"tipo\":\"SCUOLA_NUOTO\"}"));
        String camp = (String) campagna(st, periodo, BASE, gi, v).get("id");
        prepara(camp, voce(i1, gi), voce(i2, v));
        // prima dell'apertura nessuno tiene un posto
        assertThat(postiTenuti(tG, dal)).isZero();
        apri(camp);
        LocalDate stessoGiornoDopo = dal.plusDays(7), prima = dal.minusDays(7), fuori = dal.plusDays(7L * 15);
        assertThat(postiTenuti(tG, dal)).as("Continua tiene il suo turno").isEqualTo(1);
        assertThat(postiTenuti(tV, dal)).as("Passa tiene il posto del turno proposto").isEqualTo(1);
        assertThat(postiTenuti(tLibero, dal)).isZero();
        assertThat(postiTenuti(tG, stessoGiornoDopo)).isEqualTo(1);
        assertThat(postiTenuti(tG, prima)).as("prima del periodo la persona e ancora iscritta e il periodo non c'e").isZero();
        assertThat(postiTenuti(tG, fuori)).as("dopo la fine del periodo non si tiene piu niente").isZero();
        assertThat(postiTenutiNelPiano(tG, dal)).isEqualTo(1);
        assertThat(postiTenutiNelPiano(tV, dal)).isEqualTo(1);
        assertThat(postiTenutiNelPiano(tLibero, dal)).isZero();
        // scaduta o rinunciata, il posto non e piu tenuto
        String r1 = rid(camp, p1);
        aVoce(camp, null, r1);
        rinuncia(r1);
        assertThat(postiTenuti(tG, dal)).isZero();
        assertThat(postiTenutiNelPiano(tG, dal)).isZero();
        assertThat(postiTenuti(tV, dal)).isEqualTo(1);
    }

    @Test
    void lIscrizioneDallaSchedaContaIPostiTenutiEChiLiTieneNonSiContaDueVolte() throws Exception {
        var sc = scena(0, 2, false);
        String tenuto = persona("ConPostoTenuto"), resta = persona("Resta"), estraneo = persona("Estraneo");
        String it = iscriviOggiMenoTrenta(sc.turno, tenuto);
        iscriviOggiMenoTrenta(sc.turno, resta);
        prepara(sc.camp, voce(it, sc.corso));
        apri(sc.camp);
        assertThat(postiTenuti(sc.turno, sc.dal)).isEqualTo(1);
        assertThat(elencoIscritti(sc.turno, sc.dal).get("iscritti")).asList().hasSize(1);
        // l'estraneo trova il turno pieno solo per il posto tenuto
        var piena = segr.post("/api/lezioni/" + sc.turno + "/iscritti", "{\"personaId\":\"" + estraneo + "\",\"dal\":\"" + sc.dal + "\"}");
        assertErrore(piena, 409, "TURNO_PIENO");
        assertThat(iscrittoIl(sc.turno, estraneo, sc.dal)).isNull();
        // chi tiene il posto si iscrive senza contarsi due volte
        creato(segr.post("/api/lezioni/" + sc.turno + "/iscritti", "{\"personaId\":\"" + tenuto + "\",\"dal\":\"" + sc.dal + "\"}"));
        assertThat(elencoIscritti(sc.turno, sc.dal).get("iscritti")).asList().hasSize(2);
        assertThat(postiTenuti(sc.turno, sc.dal)).as("ora e iscritta: non e piu un posto tenuto").isZero();
        assertErrore(segr.post("/api/lezioni/" + sc.turno + "/iscritti", "{\"personaId\":\"" + estraneo + "\",\"dal\":\"" + sc.dal + "\"}"), 409, "TURNO_PIENO");
    }

    @Test
    void scadutaLaPropostaIlPostoNonETenutoPiu() throws Exception {
        var sc = scena(0, 1, false);
        String tenuto = persona("PostoCheScade"), estraneo = persona("Arriva");
        String it = iscriviOggiMenoTrenta(sc.turno, tenuto);
        prepara(sc.camp, voce(it, sc.corso));
        apri(sc.camp);
        String id = rid(sc.camp, tenuto);
        orologio.alle("2025-06-02T10:00");
        aVoce(sc.camp, "2025-06-04", id);
        assertErrore(segr.post("/api/lezioni/" + sc.turno + "/iscritti", "{\"personaId\":\"" + estraneo + "\",\"dal\":\"" + sc.dal + "\"}"), 409, "TURNO_PIENO");
        orologio.alle("2025-06-05T00:05");
        scadenze.scadiOggi();
        assertThat(stato(id)).isEqualTo("SCADUTA");
        assertThat(postiTenuti(sc.turno, sc.dal)).isZero();
        creato(segr.post("/api/lezioni/" + sc.turno + "/iscritti", "{\"personaId\":\"" + estraneo + "\",\"dal\":\"" + sc.dal + "\"}"));
    }

    // ═══ Riconferma tardiva ═════════════════════════════════════════════════════════════════════════════════════

    @Test
    void aPeriodoInizatoLaPreparazioneInBloccoNonSiPuoMaLaTardivaSi() throws Exception {
        var sc = scena(0, 4, false);
        String p = persona("Tardiva"), q = persona("SenzaIscrizione"), r = persona("GiaFinita");
        String ip = iscriviOggiMenoTrenta(sc.turno, p), ir = iscriviOggiMenoTrenta(sc.turno, r);
        LocalDate fine = oggi().plusDays(5);
        assertThat(segr.post("/api/iscrizioni/" + ir + "/termina", "{\"al\":\"" + fine + "\"}").statusCode()).isIn(200, 204);
        apri(sc.camp);
        LocalDate giorno = sc.dal.plusDays(10);
        orologio.alle(giorno + "T10:00");
        assertErrore(preparaR(coord, sc.camp, voce(ip, sc.corso)), 409, "PERIODO_INIZIATO");
        String nota = "Famiglia in vacanza: ha risposto oggi allo sportello";
        var t = creato(tardivaR(segr, sc.camp, p, sc.corso, ip, sc.turno, nota, false));
        assertThat(t).containsEntry("tardiva", true).containsEntry("stato", "DA_PROPORRE").containsEntry("tipo", "RICONFERMA").containsEntry("personaId", p);
        assertThat(mappa(t.get("proposta"))).containsEntry("stato", "BOZZA");
        assertThat(elenco(mappa(t.get("proposta")).get("turni"))).extracting(x -> x.get("lezioneId")).containsExactly(sc.turno);
        var prep = storico((String) t.get("id")).stream().filter(e -> "PREPARATA".equals(e.get("tipo"))).findFirst().orElseThrow();
        assertThat(prep).containsEntry("nota", nota);
        assertThat(riga(sc.camp, p)).containsEntry("tardiva", true);
        // l'iscrizione di provenienza finisce il giorno prima del giorno da cui vale la riconferma (oggi)
        assertThat(iscrittoIl(sc.turno, p, giorno.minusDays(1))).isNotNull();
        assertDate(iscrittoIl(sc.turno, p, giorno.minusDays(1)).get("al"), giorno.minusDays(1));
        // senza iscrizione di provenienza: nessun corso di provenienza e nessun esito
        var senza = creato(tardivaR(segr, sc.camp, q, sc.corso, null, null, "Nuova da un altro centro", false));
        assertThat(senza.get("daCorsoId")).isNull();
        assertThat(senza.get("esito")).isNull();
        assertThat(senza).containsEntry("corsoId", sc.corso);
        // un'iscrizione che finiva gia prima di oggi resta com'e
        creato(tardivaR(segr, sc.camp, r, sc.corso, ir, sc.turno, "Era in pausa", false));
        assertDate(iscrittoIl(sc.turno, r, fine).get("al"), fine);
        var rr = rich(rid(sc.camp, r));
        assertThat(rr).containsEntry("daCorsoId", sc.corso);
    }

    @Test
    void laTardivaVuoleLaNotaIlPostoOIlSoprannumeroENonSiRipete() throws Exception {
        var sc = scena(0, 1, false);
        apri(sc.camp);
        String x = persona("Tardiva Uno"), y = persona("Tardiva Due"), z = persona("Occupa");
        iscriviOggiMenoTrenta(sc.turno, z);                            // il turno ha un posto, preso
        String altroCorso = corso("Estraneo", null);
        String tAltro = turno(altroCorso, 1, 4);
        Foto vuota = new Foto(null, 0, 0, null);
        assertThat(vuota).isNotNull();
        // dati non validi
        assertErrore(tardivaR(segr, sc.camp, x, sc.corso, null, null, null, false), 400, null);
        assertErrore(tardivaR(segr, sc.camp, x, sc.corso, null, null, "", false), 400, null);
        assertErrore(tardivaR(segr, sc.camp, x, sc.corso, null, null, "n".repeat(301), false), 400, null);
        assertErrore(tardivaR(segr, sc.camp, x, altroCorso, null, null, "Nota", false), 400, null);               // corso fuori dalla campagna
        assertErrore(tardivaR(segr, sc.camp, x, sc.corso, null, tAltro, "Nota", false), 400, null);               // turno di un altro corso
        String isc = iscriviOggiMenoTrenta(tAltro, y);
        assertErrore(tardivaR(segr, sc.camp, x, sc.corso, isc, null, "Nota", false), 400, null);                  // iscrizione di un'altra persona
        assertThat(righe(sc.camp)).isEmpty();
        // turno pieno: serve il soprannumero
        assertErrore(tardivaR(segr, sc.camp, x, sc.corso, null, sc.turno, "Nota", false), 409, "POSTO_NON_LIBERO");
        assertThat(righe(sc.camp)).isEmpty();
        var t = creato(tardivaR(segr, sc.camp, x, sc.corso, null, sc.turno, "Nota", true));
        assertThat(rigaCorso(sc.camp, sc.corso)).containsEntry("liberi", -1);
        // una seconda tardiva della stessa persona: GIA_PREPARATA, anche se il posto ci sarebbe
        assertErrore(tardivaR(segr, sc.camp, x, sc.corso, null, null, "Un'altra nota", true), 409, "GIA_PREPARATA");
        assertThat(righe(sc.camp)).hasSize(1);
        // annullata la prima, se ne puo fare un'altra
        ok(annullaR((String) t.get("id"), null));
        creato(tardivaR(segr, sc.camp, x, sc.corso, null, sc.turno, "Di nuovo", true));
    }

    @Test
    void chiHaGiaUnaRiconfermaInBloccoNonNePuoAvereUnaTardiva() throws Exception {
        var sc = scena(1, 5, true);
        assertErrore(tardivaR(segr, sc.camp, sc.persone.getFirst(), sc.corso, sc.isc.getFirst(), sc.turno, "Nota", false), 409, "GIA_PREPARATA");
        assertThat(righe(sc.camp)).hasSize(1);
    }

    @Test
    void laTardivaVuoleUnaCampagnaApertaEIlPermessoIscrizioni() throws Exception {
        var sc = scena(0, 5, false);
        String p = persona("Bozza");
        assertErrore(tardivaR(segr, sc.camp, p, sc.corso, null, null, "Nota", false), 409, "CAMPAGNA_NON_APERTA");
        assertThat(righe(sc.camp)).isEmpty();
        apri(sc.camp);
        assert403(tardivaR(come("staff@demo.leone"), sc.camp, p, sc.corso, null, null, "Nota", false));
        assertThat(righe(sc.camp)).isEmpty();
        creato(tardivaR(coord, sc.camp, p, sc.corso, null, null, "Nota", false));
    }

    // ═══ Gruppi ═════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void iGruppiHannoGiorniPerRispondereEnonPiuLaPrecedenza() throws Exception {
        String nome = "Gruppo nuovi nomi " + sfx();
        String id = creaId(admin, "/api/gruppi", "{\"nome\":\"" + nome + "\",\"giorniPerRispondere\":12}");
        String vecchi = creaId(admin, "/api/gruppi", "{\"nome\":\"Vecchi nomi " + sfx() + "\",\"giorniPerPagare\":9,\"conPrecedenza\":true}");
        try {
            var elenco = mappe(segr.get("/api/gruppi"));
            var g = elenco.stream().filter(x -> id.equals(x.get("id"))).findFirst().orElseThrow();
            assertThat(g).containsEntry("giorniPerRispondere", 12);
            for (var x : elenco) assertThat(x).doesNotContainKeys("precedenza", "giorniPerPagare");
            assertThat(elenco.stream().filter(x -> ALUNNI.equals(x.get("id"))).findFirst().orElseThrow()).containsEntry("giorniPerRispondere", 7);
            // i vecchi nomi in ingresso si ignorano
            assertThat(elenco.stream().filter(x -> vecchi.equals(x.get("id"))).findFirst().orElseThrow().get("giorniPerRispondere")).isNull();
            // modifica, limiti, nessun valore
            assertThat(admin.put("/api/gruppi/" + id, "{\"nome\":\"" + nome + "\",\"giorniPerRispondere\":20}").statusCode()).isEqualTo(204);
            assertThat(mappe(segr.get("/api/gruppi")).stream().filter(x -> id.equals(x.get("id"))).findFirst().orElseThrow()).containsEntry("giorniPerRispondere", 20);
            assertThat(admin.put("/api/gruppi/" + id, "{\"nome\":\"" + nome + "\",\"giorniPerRispondere\":61}").statusCode()).isEqualTo(400);
            assertThat(admin.put("/api/gruppi/" + id, "{\"nome\":\"" + nome + "\",\"giorniPerRispondere\":0}").statusCode()).isEqualTo(400);
            assertThat(admin.post("/api/gruppi", "{\"nome\":\"Troppi " + sfx() + "\",\"giorniPerRispondere\":90}").statusCode()).isEqualTo(400);
            assertThat(admin.put("/api/gruppi/" + id, "{\"nome\":\"" + nome + "\"}").statusCode()).isEqualTo(204);
            assertThat(mappe(segr.get("/api/gruppi")).stream().filter(x -> id.equals(x.get("id"))).findFirst().orElseThrow().get("giorniPerRispondere")).isNull();
            // l'ordine dell'elenco si puo ancora cambiare
            var ordine = mappe(segr.get("/api/gruppi")).stream().map(x -> (String) x.get("id")).collect(Collectors.toList());
            assertThat(admin.put("/api/gruppi/ordine", "{\"ids\":[" + ids(ordine.toArray(String[]::new)) + "]}").statusCode()).isEqualTo(200);
        } finally {
            admin.delete("/api/gruppi/" + id);
            admin.delete("/api/gruppi/" + vecchi);
        }
    }

    // ═══ Elenchi di richieste ═══════════════════════════════════════════════════════════════════════════════════

    @Test
    void lElencoDelleRichiesteSiFiltraESiOrdinaPerScadenzaCognomeENome() throws Exception {
        var st = stagione();
        LocalDate d = st.dal();
        String periodo = periodo(st, "1° periodo", d, d.plusDays(99));
        String c1 = corso("Elenco uno", null), c2 = corso("Elenco due", null);
        String t1 = turno(c1, d.getDayOfWeek().getValue(), 20), t2 = turno(c2, d.getDayOfWeek().getValue(), 20);
        String[][] dati = {{"Zeta", "Anna", "1"}, {"Alfa", "Bruno", "1"}, {"Alfa", "Anna", "1"}, {"Beta", "Carla", "2"}, {"Gamma", "Dino", "2"}, {"Delta", "Elsa", "1"}};
        List<String> persone = new ArrayList<>(), isc = new ArrayList<>();
        for (String[] r : dati) {
            String p = persona(r[1], r[0] + "ElencoTest");
            persone.add(p);
            isc.add(iscriviOggiMenoTrenta(r[2].equals("1") ? t1 : t2, p));
        }
        String camp = (String) campagna(st, periodo, BASE, c1, c2).get("id");
        String[] voci = new String[dati.length];
        for (int i = 0; i < dati.length; i++) voci[i] = voce(isc.get(i), dati[i][2].equals("1") ? c1 : c2);
        prepara(camp, voci);
        apri(camp);
        LocalDate oggi = oggi();
        // Zeta e Alfa Bruno scadono tra 5 giorni, Beta tra 2, gli altri restano da proporre
        aVoce(camp, oggi.plusDays(5).toString(), rid(camp, persone.get(0)), rid(camp, persone.get(1)));
        aVoce(camp, oggi.plusDays(2).toString(), rid(camp, persone.get(3)));
        var tutte = righe(camp);
        assertThat(tutte).extracting(x -> x.get("cognome") + " " + x.get("nome")).containsExactly(
            "BetaElencoTest Carla", "AlfaElencoTest Bruno", "ZetaElencoTest Anna", "AlfaElencoTest Anna", "DeltaElencoTest Elsa", "GammaElencoTest Dino");
        assertThat(mappe(coord.get("/api/campagne/" + camp + "/richieste?stato=PROPOSTA"))).hasSize(3);
        assertThat(mappe(coord.get("/api/campagne/" + camp + "/richieste?stato=DA_PROPORRE"))).hasSize(3);
        assertThat(mappe(coord.get("/api/campagne/" + camp + "/richieste?stato=PROPOSTA&stato=DA_PROPORRE"))).hasSize(6);
        assertThat(mappe(coord.get("/api/campagne/" + camp + "/richieste?stato=SCADUTA"))).isEmpty();
        assertThat(mappe(coord.get("/api/campagne/" + camp + "/richieste?corso=" + c2))).extracting(x -> x.get("nome")).containsExactly("Carla", "Dino");
        assertThat(mappe(coord.get("/api/campagne/" + camp + "/richieste?tipo=RICONFERMA"))).hasSize(6);
        assertThat(mappe(coord.get("/api/campagne/" + camp + "/richieste?corso=" + c1 + "&stato=PROPOSTA"))).hasSize(2);
        var prima = tutte.getFirst();
        assertThat(prima).containsEntry("campagnaId", camp).containsEntry("tipo", "RICONFERMA").containsEntry("stato", "PROPOSTA").containsEntry("corsoId", c2)
            .containsEntry("volte", 1).containsEntry("tardiva", false);
        assertThat(prima.get("eta")).isNotNull();
    }

    @Test
    void leRichiesteDiUnaPersonaDallaCampagnaPiuRecente() throws Exception {
        var st1 = stagione();
        var st2 = stagione();
        if (st2.dal().isBefore(st1.dal())) { var t = st1; st1 = st2; st2 = t; }
        String p = persona("DueCampagne");
        String nessuna = persona("Nessuna");
        String c1 = corso("Prima campagna", null), c2 = corso("Seconda campagna", null);
        String t1 = turno(c1, 1, 5), t2 = turno(c2, 1, 5);
        String i1 = iscriviOggiMenoTrenta(t1, p), i2 = iscriviOggiMenoTrenta(t2, p);
        String k1 = (String) campagna(st1, null, BASE, c1).get("id");
        prepara(k1, voce(i1, c1));
        String k2 = (String) campagna(st2, null, BASE, c2).get("id");
        prepara(k2, voce(i2, c2));
        var elenco = mappe(segr.get("/api/persone/" + p + "/richieste-campagne"));
        assertThat(elenco).extracting(x -> x.get("campagnaId")).containsExactly(k2, k1);
        assertThat(elenco.getFirst()).containsEntry("campagnaStato", "BOZZA").containsEntry("personaId", p);
        assertThat(segr.get("/api/persone/" + nessuna + "/richieste-campagne").body()).isEqualTo("[]");
    }
}
