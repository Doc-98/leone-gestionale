package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import it.leonexiii.gestionale.campagne.ScadenzeCampagne;
import it.leonexiii.gestionale.condiviso.Importi;
import java.net.http.HttpResponse;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Campagne, fase 4, lotto backend B (brief docs/brief/campagne-fase-4.md): coda dello scorrimento e proposta, «Passa alla prossima»,
 * lista d'attesa, rinuncia con recesso, acconto e chiusura.
 *
 * Isolato: stagioni in un anno lontano e casuale (mai con il 1° settembre di mercoledì), corsi, turni e persone propri; i permessi
 * e le impostazioni si cambiano dall'API e si rimettono in {@code finally}. La campagna demo non si tocca.
 */
@SuppressWarnings("unchecked")
class CampagneF4BackendBTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String VASCA_PICCOLA = "00000000-0000-0000-0000-0000000000c2";
    static final ZoneId ROMA = ZoneId.of("Europe/Rome");
    static final Random CASO = new Random();
    static final AtomicInteger ORARIO = new AtomicInteger(CASO.nextInt(60));
    static final ObjectMapper OM = new ObjectMapper();

    @Autowired
    ScadenzeCampagne scadenze;

    private static String sfx() { return UUID.randomUUID().toString().substring(0, 5); }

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

    private static Map<String, Object> ok(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static void errore(HttpResponse<String> r, int stato, String codice) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(stato);
        if (codice != null) assertThat(json(r)).as(r.body()).containsEntry("codice", codice);
        String[] righe = String.valueOf(json(r).get("detail")).split("\n");
        assertThat(righe).as(r.body()).hasSize(2);
        assertThat(righe[0].indexOf(':')).as(r.body()).isGreaterThan(0);
    }

    private String[] stagione(ClientApi admin) throws Exception {
        for (int t = 0; t < 80; t++) {
            int anno = 2100 + CASO.nextInt(5800);
            if (LocalDate.of(anno, 9, 1).getDayOfWeek() == DayOfWeek.WEDNESDAY) continue;
            LocalDate dal = LocalDate.of(anno, 9, 1), al = dal.plusDays(363);
            var x = admin.post("/api/stagioni", js(m("nome", "F4B-" + anno + "-" + sfx(), "dal", dal.toString(), "al", al.toString(), "quota", 35)));
            if (x.statusCode() == 201) return new String[] {(String) json(x).get("id"), dal.toString(), al.toString()};
            assertThat(x.statusCode()).as(x.body()).isEqualTo(409);
        }
        throw new AssertionError("Nessun anno libero");
    }

    private String corso(ClientApi coord) throws Exception {
        return creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", "F4B " + sfx(), "tipo", "SCUOLA_NUOTO")));
    }

    private String turno(ClientApi coord, String corso, String[] st, int posti) throws Exception {
        int n = ORARIO.getAndIncrement();
        String ora = String.format("%02d:%02d", 4 + (n / 4) % 19, (n % 4) * 15);
        LocalDate dal = LocalDate.parse(st[1]);
        var corpo = m("giornoSettimana", dal.getDayOfWeek().getValue(), "inizio", ora, "fine", LocalTime.parse(ora).plusMinutes(10).toString(),
            "validaDal", st[1], "validaAl", st[2], "spazi", List.of(VASCA_PICCOLA), "posti", posti);
        return (String) mappa(crea(coord, "/api/corsi/" + corso + "/lezioni", js(corpo)).get("valore")).get("id");
    }

    private String persona(ClientApi segr, String nome) throws Exception {
        return creaId(segr, "/api/clienti", js(m("nome", nome, "cognome", "Provaf4b", "dataNascita", "2016-05-01")));
    }

    private String iscrivi(ClientApi segr, String turno, String persona, String dal) throws Exception {
        return (String) crea(segr, "/api/lezioni/" + turno + "/iscritti", js(m("personaId", persona, "dal", dal))).get("iscrizioneId");
    }

    private String offerta(ClientApi admin, String stagione, String corso) throws Exception {
        return (String) json(admin.post("/api/listino/offerte", js(m("stagioneId", stagione, "nome", "Offerta F4B " + sfx(), "tipo", "CORSO",
            "corsi", List.of(corso), "prezzi", List.of(m("volte", 1, "importo", 500)))))).get("id");
    }

    private String campagna(ClientApi coord, String[] st, String corso, Map<String, Object> extra) throws Exception {
        var corpo = m("nome", "Campagna F4B " + sfx(), "impiantoId", IMPIANTO, "stagioneId", st[0], "periodoId", null, "corsi", List.of(corso), "durataRiconferma", 7,
            "durataNuova", 3, "scadenzaAutomatica", true, "rifiutoTurno", "RESTA", "fratelliStessoTurno", true, "prefisso", "TB" + sfx().substring(0, 3).toUpperCase());
        corpo.putAll(extra);
        var r = coord.post("/api/campagne", js(corpo));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        String camp = (String) json(r).get("id");
        assertThat(coord.put("/api/campagne/" + camp + "/criteri", js(List.of(m("tipo", "FREQUENTAVA", "gruppoId", null)))).statusCode()).isEqualTo(200);
        ok(coord.post("/api/campagne/" + camp + "/apri", "{}"));
        return camp;
    }

    /** Una richiesta nuova; {@code preferenze} vuote con {@code qualsiasi} = qualsiasi turno. */
    private String nuova(ClientApi segr, String camp, String persona, String corso, List<String> preferenze, boolean qualsiasi) throws Exception {
        var r = segr.post("/api/campagne/" + camp + "/richieste", js(m("persona", m("personaId", persona), "richiedenteId", null, "corsoId", corso, "volte", 1,
            "preferenze", preferenze, "qualsiasiTurno", qualsiasi, "stessoTurnoDi", null, "gruppi", List.of(), "canale", "SPORTELLO", "arrivataIl", null, "nota", null,
            "confermaPeggiorano", null)));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return (String) json(r).get("id");
    }

    private Map<String, Object> scorrimento(ClientApi c, String camp, String query) throws Exception {
        return ok(c.get("/api/campagne/" + camp + "/scorrimento" + (query == null ? "" : "?" + query)));
    }

    private Map<String, Object> richiesta(ClientApi c, String id) throws Exception {
        return ok(c.get("/api/campagne/richieste/" + id));
    }

    private List<Map<String, Object>> storico(ClientApi c, String id) throws Exception {
        return elenco(richiesta(c, id).get("storico"));
    }

    private Map<String, Object> proponiVoce(String turno, String motivo) {
        return m("turni", List.of(turno), "modo", "A_VOCE", "canale", "TELEFONO", "giorno", null, "scadeIl", null, "oggetto", null, "testo", null, "motivo", motivo, "nota", null, "soprannumero", false);
    }

    private void impostaPermessi(ClientApi admin, Map<String, Object> r, List<String> permessi) throws Exception {
        var x = admin.put("/api/ruoli/SEGRETERIA", js(m("nome", r.get("nome"), "descrizione", r.get("descrizione"), "permessi", permessi)));
        assertThat(x.statusCode()).as(x.body()).isEqualTo(204);
    }

    /** Esegue la prova con la segreteria senza il permesso indicato, e alla fine lo rimette. */
    private void senza(ClientApi admin, String permesso, Prova p) throws Exception {
        var r = elenco(json(admin.get("/api/ruoli")).get("ruoli")).stream().filter(x -> "SEGRETERIA".equals(x.get("codice"))).findFirst().orElseThrow();
        List<String> prima = new ArrayList<>((List<String>) r.get("permessi"));
        assertThat(prima).contains(permesso);
        impostaPermessi(admin, r, prima.stream().filter(x -> !x.equals(permesso)).toList());
        try {
            p.esegui();
        } finally {
            impostaPermessi(admin, r, prima);
        }
    }

    private interface Prova { void esegui() throws Exception; }

    // ── Scorrimento ──────────────────────────────────────────────────────────

    @Test
    void laCodaDelloScorrimentoLaPropostaEIlTurnoNonScelto() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = corso(coord);
        String t1 = turno(coord, corso, st, 1), t2 = turno(coord, corso, st, 2);
        iscrivi(segr, t1, persona(segr, "Pieno"), st[1]); // t1 è pieno
        String camp = campagna(coord, st, corso, m());
        String pA = persona(segr, "Anna"), pB = persona(segr, "Bruno"), pC = persona(segr, "Carla");
        String a = nuova(segr, camp, pA, corso, List.of(t1), false); // ha scelto solo il turno pieno
        String b = nuova(segr, camp, pB, corso, List.of(t2), false);
        String c = nuova(segr, camp, pC, corso, List.of(), true);

        var s = scorrimento(segr, camp, null);
        assertThat(((Number) s.get("totale")).intValue()).isEqualTo(3);
        assertThat(s).containsEntry("modificabile", true);
        var corr = mappa(s.get("corrente"));
        assertThat(corr).containsEntry("richiestaId", a).containsEntry("saltata", false);
        assertThat(elenco(corr.get("turni"))).extracting(t -> t.get("lezioneId")).containsExactly(t2);
        assertThat(elenco(corr.get("turni")).getFirst()).containsEntry("scelto", false);
        assertThat(elenco(corr.get("sceltePiene"))).extracting(t -> t.get("lezioneId")).containsExactly(t1);
        assertThat(elenco(s.get("poi"))).extracting(r -> r.get("richiestaId")).containsExactly(b, c);
        assertThat(elenco(s.get("poi")).getFirst().get("primaSceltaConPosto")).isNotNull();
        assertThat(elenco(s.get("corsi"))).anySatisfy(x -> assertThat(x).containsEntry("corsoId", corso).containsEntry("inCoda", 3));
        // con ?richiesta= si sceglie la corrente; se non è in coda vale la prima
        assertThat(mappa(scorrimento(segr, camp, "richiesta=" + c).get("corrente"))).containsEntry("richiestaId", c);
        assertThat(mappa(scorrimento(segr, camp, "richiesta=" + UUID.randomUUID()).get("corrente"))).containsEntry("richiestaId", a);
        // i turni di una persona con «qualsiasi turno» sono tutti «scelti»
        assertThat(elenco(mappa(scorrimento(segr, camp, "richiesta=" + c).get("corrente")).get("turni"))).allSatisfy(t -> assertThat(t).containsEntry("scelto", true));
        errore(segr.get("/api/campagne/" + camp + "/scorrimento?corso=" + UUID.randomUUID()), 400, null);
        // i nomi del corso e i permessi
        assertThat(come("staff@demo.leone").get("/api/campagne/" + camp + "/scorrimento").statusCode()).isEqualTo(403);

        // Anna: il turno non era tra le sue scelte, serve il motivo
        var anteprima = ok(segr.post("/api/campagne/richieste/" + a + "/scorrimento/anteprima", js(m("turni", List.of(t2), "scadeIl", null, "motivo", null))));
        assertThat(anteprima).containsEntry("nonScelto", true).containsEntry("serveMotivo", true);
        assertThat((String) anteprima.get("oggetto")).contains("Un posto per Anna");
        assertThat((String) anteprima.get("testo")).contains((String) richiesta(segr, a).get("codice"));
        assertThat(mappa(anteprima.get("poi"))).containsEntry("richiestaId", b);
        assertThat(LocalDate.parse((String) anteprima.get("scadeIl"))).isEqualTo(oggi().plusDays(2));
        errore(segr.post("/api/campagne/richieste/" + a + "/scorrimento", js(proponiVoce(t2, null))), 400, null);
        errore(segr.post("/api/campagne/richieste/" + a + "/scorrimento", js(proponiVoce(t2, "x".repeat(301)))), 400, null);
        // Carla ha «qualsiasi turno»: un motivo mandato è rifiutato
        errore(segr.post("/api/campagne/richieste/" + c + "/scorrimento", js(proponiVoce(t2, "Un posto"))), 400, null);
        // senza indirizzo l'email non parte, e non si salva niente
        var email = proponiVoce(t2, "Il turno che volevi è pieno");
        email.put("modo", "EMAIL");
        errore(segr.post("/api/campagne/richieste/" + a + "/scorrimento", js(email)), 409, "SENZA_EMAIL");
        assertThat(richiesta(segr, a)).containsEntry("stato", "IN_GRADUATORIA");
        // solo «Campagne»: 403 sulle azioni, la lettura resta
        senza(admin, "ISCRIZIONI", () -> {
            assertThat(segr.get("/api/campagne/" + camp + "/scorrimento").statusCode()).isEqualTo(200);
            assertThat(segr.post("/api/campagne/richieste/" + a + "/scorrimento/anteprima", js(m("turni", List.of(t2)))).statusCode()).isEqualTo(403);
            assertThat(segr.post("/api/campagne/richieste/" + a + "/scorrimento", js(proponiVoce(t2, "Il motivo"))).statusCode()).isEqualTo(403);
            assertThat(segr.post("/api/campagne/richieste/" + a + "/salta", "{}").statusCode()).isEqualTo(403);
            assertThat(segr.post("/api/campagne/richieste/" + a + "/attesa", js(m("turni", List.of(t2), "finoAl", null, "nota", null))).statusCode()).isEqualTo(403);
        });

        // l'invio a voce: la proposta nasce aperta, di tipo scorrimento, con il motivo nello storico
        var esito = ok(segr.post("/api/campagne/richieste/" + a + "/scorrimento", js(proponiVoce(t2, "Il turno che volevi è pieno"))));
        assertThat(esito).containsEntry("richiestaId", a).containsEntry("modo", "A_VOCE");
        var ra = richiesta(segr, a);
        assertThat(ra).containsEntry("stato", "PROPOSTA");
        assertThat(mappa(ra.get("proposta"))).containsEntry("tipo", "SCORRIMENTO").containsEntry("stato", "APERTA");
        assertThat(storico(segr, a).getFirst()).containsEntry("tipo", "AVVISATA");
        assertThat((String) storico(segr, a).getFirst().get("nota")).startsWith("Turno non scelto: Il turno che volevi è pieno");
        // ora il posto è tenuto: i prossimi si rimettono in coda, uno solo resta libero
        s = scorrimento(segr, camp, null);
        assertThat(((Number) s.get("totale")).intValue()).isEqualTo(2);
        assertThat(mappa(s.get("aspettano"))).containsEntry("proposte", 1);
        // Bruno ha scelto t2: nessun motivo; il turno è l'ultimo posto libero
        ok(segr.post("/api/campagne/richieste/" + b + "/scorrimento", js(proponiVoce(t2, null))));
        s = scorrimento(segr, camp, null);
        assertThat(((Number) s.get("totale")).intValue()).isZero();
        assertThat(s.get("corrente")).isNull();
        // Carla non ha più posto: due persone sull'ultimo posto, la seconda riceve TURNO_PIENO
        errore(segr.post("/api/campagne/richieste/" + c + "/scorrimento", js(proponiVoce(t2, null))), 409, "TURNO_PIENO");
        // e Anna non è più in coda: proporle di nuovo è uno stato non valido
        errore(segr.post("/api/campagne/richieste/" + a + "/scorrimento", js(proponiVoce(t2, "Ancora"))), 409, "STATO_NON_VALIDO");
    }

    @Test
    void passaAllaProssimaMetteInFondoEIlSegnoSparisceCambiandoStato() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = corso(coord);
        String t1 = turno(coord, corso, st, 3);
        String camp = campagna(coord, st, corso, m());
        String a = nuova(segr, camp, persona(segr, "Anna"), corso, List.of(t1), false);
        String b = nuova(segr, camp, persona(segr, "Bruno"), corso, List.of(t1), false);
        String c = nuova(segr, camp, persona(segr, "Carla"), corso, List.of(t1), false);

        assertThat(segr.post("/api/campagne/richieste/" + a + "/salta", js(m("nota", "Non risponde al telefono"))).statusCode()).isEqualTo(204);
        var s = scorrimento(segr, camp, null);
        assertThat(mappa(s.get("corrente"))).containsEntry("richiestaId", b);
        assertThat(elenco(s.get("poi"))).extracting(r -> r.get("richiestaId")).containsExactly(c, a);
        assertThat(elenco(s.get("poi")).getLast()).containsEntry("saltata", true);
        assertThat(((Number) s.get("totale")).intValue()).isEqualTo(3);
        assertThat(richiesta(segr, a).get("saltataIl")).isNotNull();
        assertThat(storico(segr, a).getFirst()).containsEntry("tipo", "SALTATA").containsEntry("nota", "Non risponde al telefono");
        // le saltate stanno in fondo, la più vecchia prima
        segr.post("/api/campagne/richieste/" + b + "/salta", "{}");
        s = scorrimento(segr, camp, null);
        assertThat(mappa(s.get("corrente"))).containsEntry("richiestaId", c);
        assertThat(elenco(s.get("poi"))).extracting(r -> r.get("richiestaId")).containsExactly(a, b);
        // saltare di nuovo la rimette in fondo
        segr.post("/api/campagne/richieste/" + a + "/salta", "{}");
        assertThat(elenco(scorrimento(segr, camp, null).get("poi"))).extracting(r -> r.get("richiestaId")).containsExactly(b, a);
        // la sola in coda resta la corrente, con il segno
        ok(segr.post("/api/campagne/richieste/" + c + "/risposta", js(m("esito", "RINUNCIA", "canale", "SPORTELLO"))));
        ok(segr.post("/api/campagne/richieste/" + b + "/risposta", js(m("esito", "RINUNCIA", "canale", "SPORTELLO"))));
        s = scorrimento(segr, camp, null);
        assertThat(mappa(s.get("corrente"))).containsEntry("richiestaId", a).containsEntry("saltata", true);
        assertThat(elenco(s.get("poi"))).isEmpty();
        // cambiando stato il segno sparisce
        ok(segr.post("/api/campagne/richieste/" + a + "/scorrimento", js(proponiVoce(t1, null))));
        assertThat(richiesta(segr, a).get("saltataIl")).isNull();
        // una richiesta non in graduatoria non si salta
        errore(segr.post("/api/campagne/richieste/" + a + "/salta", "{}"), 409, "STATO_NON_VALIDO");
    }

    // ── Lista d'attesa ───────────────────────────────────────────────────────

    @Test
    void metterInListaDAttesaPortaCodiceOrdineEFinoAl() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = corso(coord);
        String t1 = turno(coord, corso, st, 1), t2 = turno(coord, corso, st, 1);
        String camp = campagna(coord, st, corso, m());
        String a = nuova(segr, camp, persona(segr, "Anna"), corso, List.of(t1, t2), false);
        String b = nuova(segr, camp, persona(segr, "Bruno"), corso, List.of(t1), false);
        String fino = oggi().plusDays(20).toString();

        errore(segr.post("/api/campagne/richieste/" + a + "/attesa", js(m("turni", List.of(), "finoAl", null, "nota", null))), 400, null);
        errore(segr.post("/api/campagne/richieste/" + a + "/attesa", js(m("turni", List.of(t1), "finoAl", oggi().minusDays(1).toString(), "nota", null))), 400, null);
        errore(segr.post("/api/campagne/richieste/" + a + "/attesa", js(m("turni", List.of(UUID.randomUUID().toString()), "finoAl", null, "nota", null))), 400, null);
        errore(segr.post("/api/campagne/richieste/" + a + "/attesa", js(m("turni", List.of(t1), "finoAl", null, "nota", "x".repeat(301)))), 400, null);
        var r = ok(segr.post("/api/campagne/richieste/" + a + "/attesa", js(m("turni", List.of(t1, t2), "finoAl", fino, "nota", "Solo il giovedì"))));
        assertThat(r).containsEntry("stato", "IN_ATTESA").containsEntry("aspettaFinoAl", fino);
        assertThat(storico(segr, a).getFirst()).containsEntry("tipo", "IN_ATTESA");
        // la voce nelle liste: codice della domanda, «fino al», segno «campagna»
        for (String t : List.of(t1, t2)) {
            var voci = ProvaApi.lista(segr.get("/api/lezioni/" + t + "/attesa")).stream().map(ProvaApi::mappa).toList();
            assertThat(voci).hasSize(1);
            assertThat(voci.getFirst()).containsEntry("richiestaId", a).containsEntry("codiceDomanda", r.get("codice")).containsEntry("finoAl", fino).containsEntry("daCampagna", true);
        }
        // esce dalla coda e non si rimette in attesa due volte
        assertThat(((Number) scorrimento(segr, camp, null).get("totale")).intValue()).isEqualTo(1);
        errore(segr.post("/api/campagne/richieste/" + a + "/attesa", js(m("turni", List.of(t1), "finoAl", null, "nota", null))), 409, "STATO_NON_VALIDO");
        // una scaduta può andare in attesa: Bruno (proposta senza risposta) scade e poi aspetta
        orologio.alle("2025-03-10T10:00:00"); // nel passato: la scadenza automatica non deve toccare le proposte della demo
        ok(segr.post("/api/campagne/richieste/" + b + "/scorrimento", js(proponiVoce(t1, null))));
        orologio.alle("2025-03-20T10:00:00");
        try {
            assertThat(scadenze.scadiOggi()).isGreaterThanOrEqualTo(1);
            assertThat(richiesta(segr, b)).containsEntry("stato", "SCADUTA");
            var rb = ok(segr.post("/api/campagne/richieste/" + b + "/attesa", js(m("turni", List.of(t1), "finoAl", null, "nota", null))));
            assertThat(rb).containsEntry("stato", "IN_ATTESA");
            assertThat(rb.get("aspettaFinoAl")).isNull();
        } finally {
            orologio.vero();
        }
    }

    // ── Rinuncia con recesso ─────────────────────────────────────────────────

    @Test
    void laRinunciaDopoLIscrizioneERecessoConRimborso() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = corso(coord);
        String t1 = turno(coord, corso, st, 1);
        String offerta = offerta(admin, st[0], corso);
        LocalDate dal = LocalDate.parse(st[1]);
        var rec = admin.put("/api/listino/regole/" + st[0] + "/RECESSO", js(m("attiva", true, "parametri", m("rimborso", "BORSELLINO", "scaglioni", List.of(
            m("finoAl", dal.plusDays(30).toString(), "percentuale", 100), m("finoAl", dal.plusDays(60).toString(), "percentuale", 50))))));
        assertThat(rec.statusCode()).as(rec.body()).isEqualTo(200);
        String camp = campagna(coord, st, corso, m());
        String pA = persona(segr, "Anna"), pB = persona(segr, "Bruno");
        String a = nuova(segr, camp, pA, corso, List.of(t1), false);
        ok(segr.post("/api/campagne/richieste/" + a + "/proposta", js(m("turni", List.of(t1), "scadeIl", oggi().plusDays(3).toString(), "modo", "A_VOCE", "canale", "TELEFONO"))));
        var iscritta = ok(segr.post("/api/campagne/richieste/" + a + "/risposta", js(m("esito", "CONFERMA", "canale", "SPORTELLO", "iscrivi",
            m("turni", List.of(t1), "soprannumero", false, "abbonamento", m("offertaId", offerta))))));
        assertThat(iscritta).containsEntry("stato", "ISCRITTA");
        assertThat(iscritta.get("abbonamentoId")).isNotNull();
        assertThat(mappa(iscritta.get("azioni"))).containsEntry("rinunciaConRimborso", true).containsEntry("annulla", false);
        // paga tutto
        var addebiti = elenco(json(segr.get("/api/pagamenti/persone/" + pA)).get("addebiti")).stream().filter(x -> iscritta.get("abbonamentoId").equals(x.get("riferimentoId"))).toList();
        assertThat(addebiti).isNotEmpty();
        creaId(segr, "/api/pagamenti", js(m("addebiti", List.of(addebiti.getFirst().get("id")), "metodi", List.of(m("metodoId", metodoPagamento(segr, "Contanti"),
            "importo", addebiti.getFirst().get("importo"))))));

        // la risposta «rinuncia» e l'annullo non bastano più: serve il recesso
        errore(segr.post("/api/campagne/richieste/" + a + "/risposta", js(m("esito", "RINUNCIA", "canale", "SPORTELLO"))), 409, "SERVE_RECESSO");
        errore(segr.post("/api/campagne/richieste/" + a + "/annulla", js(m("motivo", "No"))), 409, "SERVE_RECESSO");

        // anteprima: oggi è prima dell'inizio, la regola dà il 100%
        var an = ok(segr.get("/api/campagne/richieste/" + a + "/rinuncia/anteprima"));
        assertThat(an).containsEntry("regolaAccesa", true).containsEntry("iscrizioneIniziata", false).containsEntry("modo", "BORSELLINO").containsEntry("puoCorreggere", true);
        assertThat(((Number) an.get("pagato")).doubleValue()).isEqualTo(500.0);
        assertThat(((Number) an.get("percentuale")).intValue()).isEqualTo(100);
        assertThat(((Number) an.get("proposto")).doubleValue()).isEqualTo(500.0);
        assertThat(an).containsEntry("ultimoGiorno", dal.minusDays(1).toString());
        assertThat(segr.get("/api/campagne/richieste/" + a + "/rinuncia/anteprima?giorno=" + oggi().plusDays(1)).statusCode()).isEqualTo(400);
        assertThat(come("staff@demo.leone").get("/api/campagne/richieste/" + a + "/rinuncia/anteprima").statusCode()).isEqualTo(403);

        // permessi e correzione dell'importo
        var corpo = m("canale", "SPORTELLO", "giorno", null, "nota", "Si trasferisce", "rimborso", m("importo", 100, "nota", null, "modo", null));
        errore(segr.post("/api/campagne/richieste/" + a + "/rinuncia", js(corpo)), 400, null); // importo diverso senza nota
        senza(admin, "SCONTI", () -> {
            var c2 = m("canale", "SPORTELLO", "giorno", null, "nota", null, "rimborso", m("importo", 100, "nota", "Cortesia", "modo", null));
            assertThat(segr.post("/api/campagne/richieste/" + a + "/rinuncia", js(c2)).statusCode()).isEqualTo(403);
        });
        senza(admin, "ISCRIZIONI", () -> assertThat(segr.post("/api/campagne/richieste/" + a + "/rinuncia", js(m("canale", "SPORTELLO"))).statusCode()).isEqualTo(403));
        assertThat(richiesta(segr, a)).containsEntry("stato", "ISCRITTA"); // i rifiuti non hanno cambiato niente

        var fatta = ok(segr.post("/api/campagne/richieste/" + a + "/rinuncia", js(m("canale", "SPORTELLO", "giorno", null, "nota", "Si trasferisce", "rimborso",
            m("importo", 100, "nota", "Cortesia della segreteria", "modo", null)))));
        assertThat(fatta).containsEntry("stato", "RINUNCIATA");
        var ev = elenco(fatta.get("storico")).getFirst();
        assertThat(ev).containsEntry("tipo", "RECESSO").containsEntry("perContoDellaFamiglia", true);
        assertThat((String) ev.get("nota")).contains("Rimborso " + Importi.testo(new java.math.BigDecimal("100")) + " nel borsellino").contains("proposto " + Importi.testo(new java.math.BigDecimal("500"))).contains("Cortesia della segreteria").contains("Si trasferisce");
        assertThat(segr.get("/api/borsellino/persone/" + pA).body()).contains("invece di 500").contains("Cortesia della segreteria");
        // l'iscrizione non era iniziata: tolta; il posto torna libero per chi aspetta
        String bn = nuova(segr, camp, pB, corso, List.of(t1), false);
        var s = scorrimento(segr, camp, null);
        assertThat(mappa(s.get("corrente"))).containsEntry("richiestaId", bn);
        // una seconda rinuncia non è possibile
        errore(segr.post("/api/campagne/richieste/" + a + "/rinuncia", js(m("canale", "SPORTELLO"))), 409, "STATO_NON_VALIDO");
    }

    // ── Acconto ──────────────────────────────────────────────────────────────

    @Test
    void conLAccontoLaConfermaAspettaIlPagamentoEPoiIscrive() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        // il tempo si ferma nel passato: la scadenza automatica non deve toccare le proposte della demo
        LocalDate oggi = LocalDate.of(2025, 3, 10);
        orologio.alle(oggi + "T10:00:00");
        String corso = corso(coord);
        String t1 = turno(coord, corso, st, 3);
        String offerta = offerta(admin, st[0], corso);
        String camp = campagna(coord, st, corso, m("acconto", true, "accontoImporto", 100));
        assertThat(ok(coord.get("/api/campagne/" + camp))).containsEntry("acconto", true);
        String pA = persona(segr, "Anna"), pB = persona(segr, "Bruno"), pC = persona(segr, "Carla");
        String a = nuova(segr, camp, pA, corso, List.of(t1), false), b = nuova(segr, camp, pB, corso, List.of(t1), false), c = nuova(segr, camp, pC, corso, List.of(t1), false);
        for (String r : List.of(a, b, c))
            ok(segr.post("/api/campagne/richieste/" + r + "/proposta", js(m("turni", List.of(t1), "scadeIl", oggi.plusDays(3).toString(), "modo", "A_VOCE", "canale", "TELEFONO"))));

        // senza abbonamento la conferma con l'acconto non si fa
        errore(segr.post("/api/campagne/richieste/" + a + "/risposta", js(m("esito", "CONFERMA", "canale", "SPORTELLO"))), 400, null);
        var conf = ok(segr.post("/api/campagne/richieste/" + a + "/risposta", js(m("esito", "CONFERMA", "canale", "SPORTELLO", "abbonamento", m("offertaId", offerta)))));
        assertThat(conf).containsEntry("stato", "ACCETTATA");
        assertThat(conf.get("abbonamentoId")).isNotNull();
        assertThat(conf.get("iscrizioneId")).isNull();
        var acc = mappa(conf.get("acconto"));
        assertThat(((Number) acc.get("importo")).doubleValue()).isEqualTo(100.0);
        assertThat(acc).containsEntry("stato", "DA_PAGARE").containsEntry("scadenza", oggi.plusDays(3).toString());
        // la rinuncia di una accettata con abbonamento è un recesso
        errore(segr.post("/api/campagne/richieste/" + a + "/risposta", js(m("esito", "RINUNCIA", "canale", "SPORTELLO"))), 409, "SERVE_RECESSO");

        // la rata 1 è l'acconto: pagata in parte non succede niente; pagata del tutto iscrive
        var rate1 = elenco(json(segr.get("/api/pagamenti/persone/" + pA)).get("addebiti")).stream().filter(x -> conf.get("abbonamentoId").equals(x.get("riferimentoId")))
            .sorted(java.util.Comparator.comparing(x -> (String) x.get("descrizione"))).toList();
        assertThat(((Number) rate1.getFirst().get("importo")).doubleValue()).isEqualTo(100.0);
        String contanti = metodoPagamento(segr, "Contanti");
        creaId(segr, "/api/pagamenti", js(m("addebiti", List.of(rate1.getFirst().get("id")), "metodi", List.of(m("metodoId", contanti, "importo", 40)))));
        assertThat(richiesta(segr, a)).containsEntry("stato", "ACCETTATA");
        assertThat(mappa(richiesta(segr, a).get("acconto"))).containsEntry("stato", "IN_PARTE");
        creaId(segr, "/api/pagamenti", js(m("addebiti", List.of(rate1.getFirst().get("id")), "metodi", List.of(m("metodoId", contanti, "importo", 60)))));
        var iscritta = richiesta(segr, a);
        assertThat(iscritta).containsEntry("stato", "ISCRITTA");
        assertThat(iscritta.get("iscrizioneId")).isNotNull();
        assertThat(mappa(iscritta.get("acconto"))).containsEntry("stato", "PAGATO");
        var ev = storico(segr, a).getFirst();
        assertThat(ev).containsEntry("tipo", "ISCRITTA");
        assertThat((String) ev.get("nota")).startsWith("Acconto pagato il ");
        assertThat(ev.get("registratoDa")).isNull();

        // acconto non pagato: con la scadenza automatica, il giorno dopo la scadenza la richiesta scade e l'abbonamento si annulla
        var confB = ok(segr.post("/api/campagne/richieste/" + b + "/risposta", js(m("esito", "CONFERMA", "canale", "SPORTELLO", "abbonamento", m("offertaId", offerta)))));
        orologio.alle(oggi.plusDays(4) + "T10:00:00");
        try {
            scadenze.scadiOggi();
            var rb = richiesta(segr, b);
            assertThat(rb).containsEntry("stato", "SCADUTA");
            assertThat(rb.get("abbonamentoId")).isNull();
            assertThat(storico(segr, b).getFirst()).containsEntry("tipo", "SCADUTA").containsEntry("nota", "Acconto non pagato");
            assertThat(storico(segr, b).getFirst().get("registratoDa")).isNull();
            var annullati = elenco(json(segr.get("/api/pagamenti/persone/" + pB)).get("addebiti")).stream().filter(x -> confB.get("abbonamentoId").equals(x.get("riferimentoId"))).toList();
            assertThat(annullati).allSatisfy(x -> assertThat(x.get("annullato")).isIn(true, null));
        } finally {
            orologio.alle(oggi + "T10:00:00");
        }
        // «Segna scaduta» a mano: Carla ha l'acconto, la scadenza passa, la scadenza automatica è già stata (non la prende: spenta da lei)
        ok(segr.post("/api/campagne/richieste/" + c + "/risposta", js(m("esito", "CONFERMA", "canale", "SPORTELLO", "abbonamento", m("offertaId", offerta)))));
        errore(segr.post("/api/campagne/richieste/" + c + "/segna-scaduta", "{}"), 409, "STATO_NON_VALIDO"); // la scadenza non è ancora passata
        orologio.alle(oggi.plusDays(5) + "T10:00:00");
        try {
            var sc = ok(segr.post("/api/campagne/richieste/" + c + "/segna-scaduta", "{}"));
            assertThat(sc).containsEntry("stato", "SCADUTA");
        } finally {
            orologio.vero();
        }
    }

    @Test
    void leImpostazioniDellAccontoEIlTestoDelloScorrimentoNonScelto() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var prima = ok(admin.get("/api/impostazioni/campagne"));
        assertThat(prima).containsEntry("acconto", false);
        var testi = mappa(prima.get("testi"));
        var nonScelto = mappa(testi.get("scorrimentoNonScelto"));
        assertThat((String) nonScelto.get("testo")).contains("{motivo}").contains("{codice}");
        try {
            var corpo = new LinkedHashMap<>(prima);
            // senza {motivo} non si salva
            var testiMod = new LinkedHashMap<>(testi);
            testiMod.put("scorrimentoNonScelto", m("oggetto", "Un posto per {nome}", "testo", "Buongiorno, c'è un posto."));
            corpo.put("testi", testiMod);
            errore(admin.put("/api/impostazioni/campagne", js(corpo)), 400, null);
            // acconto acceso senza importo (o a zero)
            var senzaImporto = new LinkedHashMap<>(prima);
            senzaImporto.put("acconto", true);
            senzaImporto.put("accontoImporto", null);
            errore(admin.put("/api/impostazioni/campagne", js(senzaImporto)), 400, null);
            senzaImporto.put("accontoImporto", 0);
            errore(admin.put("/api/impostazioni/campagne", js(senzaImporto)), 400, null);
            senzaImporto.put("accontoImporto", 80);
            var salvate = ok(admin.put("/api/impostazioni/campagne", js(senzaImporto)));
            assertThat(salvate).containsEntry("acconto", true);
            assertThat(((Number) salvate.get("accontoImporto")).doubleValue()).isEqualTo(80.0);
            // chi non ha «Impostazioni della società» non cambia l'acconto
            assertThat(come("coordinatore@demo.leone").put("/api/impostazioni/campagne", js(senzaImporto)).statusCode()).isEqualTo(403);
        } finally {
            var rimessa = new LinkedHashMap<>(prima);
            rimessa.put("acconto", false);
            rimessa.put("accontoImporto", null);
            ok(admin.put("/api/impostazioni/campagne", js(rimessa)));
        }
        assertThat(ok(admin.get("/api/impostazioni/campagne"))).containsEntry("acconto", false);
        assertThat(segr.get("/api/impostazioni/campagne").statusCode()).isEqualTo(200);
    }

    // ── Chiusura ─────────────────────────────────────────────────────────────

    @Test
    void laChiusuraMandaInAttesaOChiudeLeRimaste() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = corso(coord);
        String t1 = turno(coord, corso, st, 1);
        String camp = campagna(coord, st, corso, m());
        String a = nuova(segr, camp, persona(segr, "Anna"), corso, List.of(t1), false);
        String b = nuova(segr, camp, persona(segr, "Bruno"), corso, List.of(t1), false);
        String c = nuova(segr, camp, persona(segr, "Carla"), corso, List.of(t1), false);

        // una proposta aperta ferma la chiusura
        ok(segr.post("/api/campagne/richieste/" + a + "/scorrimento", js(proponiVoce(t1, null))));
        var an = ok(segr.get("/api/campagne/" + camp + "/chiusura/anteprima"));
        assertThat(elenco(an.get("proposteAperte"))).extracting(r -> r.get("id")).containsExactly(a);
        assertThat(mappa(an.get("rimaste"))).containsEntry("nuoveInGraduatoria", 2);
        assertThat(an).containsEntry("finoAlDiBase", st[2]);
        var bloccata = coord.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "ATTESA", "finoAl", null)));
        errore(bloccata, 409, "PROPOSTE_APERTE");
        assertThat(json(bloccata).get("quante")).isEqualTo(1);
        // solo «Iscrizioni»: la chiusura è di «Campagne» (la segreteria ha anche «Campagne»: la si toglie)
        senza(admin, "CAMPAGNE", () -> assertThat(segr.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "CHIUDI"))).statusCode()).isEqualTo(403));
        ok(segr.post("/api/campagne/richieste/" + a + "/risposta", js(m("esito", "RINUNCIA", "canale", "SPORTELLO"))));
        // una bozza della griglia sparisce alla chiusura
        ok(segr.put("/api/campagne/richieste/" + b + "/bozza", js(m("turni", List.of(t1), "soprannumero", false))));
        errore(coord.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "BOH"))), 400, null);
        errore(coord.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "ATTESA", "finoAl", oggi().minusDays(1).toString()))), 400, null);
        var chiusa = ok(coord.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "ATTESA", "finoAl", st[2]))));
        assertThat(chiusa).containsEntry("stato", "CHIUSA");
        for (String r : List.of(b, c)) {
            var x = richiesta(segr, r);
            assertThat(x).containsEntry("stato", "IN_ATTESA").containsEntry("aspettaFinoAl", st[2]);
        }
        var voci = ProvaApi.lista(segr.get("/api/lezioni/" + t1 + "/attesa")).stream().map(ProvaApi::mappa).toList();
        assertThat(voci).extracting(v -> v.get("richiestaId")).containsExactly(b, c);
        // una campagna chiusa è in sola lettura
        errore(coord.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "CHIUDI"))), 409, "CAMPAGNA_NON_APERTA");
        errore(segr.post("/api/campagne/richieste/" + b + "/salta", "{}"), 409, null);

        // l'altra scelta: chiudere tutto
        String corso2 = corso(coord);
        turno(coord, corso2, st, 1);
        String camp2 = campagna(coord, st, corso2, m());
        String d = nuova(segr, camp2, persona(segr, "Dario"), corso2, List.of(), true);
        var chiusa2 = ok(coord.post("/api/campagne/" + camp2 + "/chiudi", js(m("rimaste", "CHIUDI"))));
        assertThat(chiusa2).containsEntry("stato", "CHIUSA");
        assertThat(richiesta(segr, d)).containsEntry("stato", "CHIUSA");
        assertThat(storico(segr, d).getFirst()).containsEntry("tipo", "CHIUSA");
    }

    @Test
    void chiudereInListaDAttesaServeIscrizioniSoloSeCiSonoNuoveDaMettere() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = corso(coord);
        String t1 = turno(coord, corso, st, 2);
        String camp = campagna(coord, st, corso, m());
        String b = nuova(segr, camp, persona(segr, "Bruno"), corso, List.of(t1), false);
        ok(segr.put("/api/campagne/richieste/" + b + "/bozza", js(m("turni", List.of(t1), "soprannumero", false))));
        // una nuova da mettere in lista: «Campagne» da solo non basta, 403 prima di toccare qualunque cosa
        senza(admin, "ISCRIZIONI", () -> {
            assertThat(segr.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "ATTESA", "finoAl", null))).statusCode()).isEqualTo(403);
            // CHIUDI non iscrive nessuno: non serve «Iscrizioni»
            assertThat(segr.get("/api/campagne/" + camp).statusCode()).isEqualTo(200);
        });
        assertThat(ok(segr.get("/api/campagne/" + camp))).containsEntry("stato", "APERTA");
        assertThat(richiesta(segr, b)).containsEntry("stato", "IN_GRADUATORIA");
        assertThat(mappa(richiesta(segr, b).get("azioni"))).containsEntry("attesa", true);
        assertThat(ok(segr.get("/api/campagne/" + camp + "/chiusura/anteprima")).get("bozze")).isEqualTo(1);

        // solo riconferme rimaste: nessuna da mettere in lista, la chiusura riesce anche senza «Iscrizioni»
        String corso2 = corso(coord);
        String t2 = turno(coord, corso2, st, 2);
        String camp2 = campagna(coord, st, corso2, m());
        String p = persona(segr, "Rita");
        String isc = iscrivi(segr, t2, p, oggi().minusDays(30).toString());
        ok(coord.post("/api/campagne/" + camp2 + "/riconferme", js(m("voci", List.of(m("iscrizioneId", isc, "corsoId", corso2))))));
        senza(admin, "ISCRIZIONI", () -> assertThat(segr.post("/api/campagne/" + camp2 + "/chiudi", js(m("rimaste", "ATTESA", "finoAl", null))).statusCode()).isEqualTo(200));
        assertThat(ok(segr.get("/api/campagne/" + camp2))).containsEntry("stato", "CHIUSA");
    }

    @Test
    void laRinunciaRetrodatataTerminaLIscrizioneIniziataTraIlGiornoEOggi() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        LocalDate oggi = LocalDate.of(2025, 3, 10); // nel passato: la scadenza automatica non deve toccare le proposte della demo
        orologio.alle(oggi + "T10:00:00");
        try {
            String corso = corso(coord);
            String t1 = turno(coord, corso, st, 3);
            String offerta = offerta(admin, st[0], corso);
            String camp = campagna(coord, st, corso, m("acconto", true, "accontoImporto", 100));
            String pA = persona(segr, "Anna");
            String a = nuova(segr, camp, pA, corso, List.of(t1), false);
            ok(segr.post("/api/campagne/richieste/" + a + "/proposta", js(m("turni", List.of(t1), "scadeIl", oggi.plusDays(3).toString(), "modo", "A_VOCE", "canale", "TELEFONO"))));
            var conf = ok(segr.post("/api/campagne/richieste/" + a + "/risposta", js(m("esito", "CONFERMA", "canale", "SPORTELLO", "abbonamento", m("offertaId", offerta)))));
            assertThat(conf).containsEntry("stato", "ACCETTATA");
            // un'iscrizione che inizia dopo il giorno della rinuncia ma prima di oggi: è già iniziata, non si può togliere
            String isc = iscrivi(segr, t1, pA, oggi.minusDays(2).toString());
            var fatta = ok(segr.post("/api/campagne/richieste/" + a + "/rinuncia", js(m("canale", "SPORTELLO", "giorno", oggi.minusDays(5).toString(), "nota", null, "rimborso", null))));
            assertThat(fatta).containsEntry("stato", "RINUNCIATA");
            // terminata (non tolta e non ancora attiva): all'inizio della stagione non risulta più tra gli iscritti
            var elencoStagione = ok(segr.get("/api/lezioni/" + t1 + "/iscritti?data=" + st[1]));
            assertThat(elenco(elencoStagione.get("iscritti"))).extracting(x -> x.get("iscrizioneId")).doesNotContain(isc);
        } finally {
            orologio.vero();
        }
    }

    @Test
    void laCampagnaMostraLeAzioniDelleNuoveFunzioni() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = corso(coord);
        String t1 = turno(coord, corso, st, 1);
        String camp = campagna(coord, st, corso, m());
        assertThat(mappa(ok(segr.get("/api/campagne/" + camp)).get("azioni"))).containsEntry("scorrimento", false).containsEntry("chiudi", true);
        String a = nuova(segr, camp, persona(segr, "Anna"), corso, List.of(t1), false);
        assertThat(mappa(ok(segr.get("/api/campagne/" + camp)).get("azioni"))).containsEntry("scorrimento", true);
        var az = mappa(richiesta(segr, a).get("azioni"));
        assertThat(az).containsEntry("attesa", true).containsEntry("salta", true).containsEntry("rinunciaConRimborso", false);
    }
}
