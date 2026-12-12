package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URLEncoder;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/**
 * Campagne, fase 3 (ADR 0026, §7b): griglia di assegnazione, bozze, posti della campagna sul turno, permessi.
 *
 * Isolato come {@code CampagneF2Test}: stagione in un anno lontano e casuale, corsi e turni propri solo dentro la
 * stagione e sulla vasca piccola, persone inventate; la campagna demo non si tocca. La batteria dalla specifica sta in
 * {@code CampagneF3SpecificaTest}.
 */
@SuppressWarnings("unchecked")
class CampagneF3Test extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String VASCA_PICCOLA = "00000000-0000-0000-0000-0000000000c2";
    static final ZoneId ROMA = ZoneId.of("Europe/Rome");
    static final Random CASO = new Random();
    static final AtomicInteger ORARIO = new AtomicInteger(CASO.nextInt(64));
    static final ObjectMapper OM = new ObjectMapper();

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

    private static Map<String, Object> ok(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    /** Stagione in un anno lontano e casuale, mai con il 1° settembre di mercoledì. */
    private String[] stagione(ClientApi admin) throws Exception {
        for (int t = 0; t < 80; t++) {
            int anno = 2100 + CASO.nextInt(5800); // da 2100: gli anni fissi di altri test (es. 2051/52 del listino) restano liberi
            if (LocalDate.of(anno, 9, 1).getDayOfWeek() == DayOfWeek.WEDNESDAY) continue;
            LocalDate dal = LocalDate.of(anno, 9, 1), al = dal.plusDays(363);
            var x = admin.post("/api/stagioni", js(m("nome", "F3-" + anno + "-" + sfx(), "dal", dal.toString(), "al", al.toString(), "quota", 35)));
            if (x.statusCode() == 201) return new String[] {(String) json(x).get("id"), dal.toString(), al.toString()};
            assertThat(x.statusCode()).as(x.body()).isEqualTo(409);
        }
        throw new AssertionError("Nessun anno libero");
    }

    private String turno(ClientApi coord, String corso, String[] st, int posti) throws Exception {
        int n = ORARIO.getAndIncrement();
        String ora = String.format("%02d:%02d", 6 + (n / 4) % 16, (n % 4) * 15);
        LocalDate dal = LocalDate.parse(st[1]);
        var corpo = m("giornoSettimana", dal.getDayOfWeek().getValue(), "inizio", ora, "fine", LocalTime.parse(ora).plusMinutes(10).toString(),
            "validaDal", st[1], "validaAl", st[2], "spazi", List.of(VASCA_PICCOLA), "posti", posti);
        return (String) mappa(crea(coord, "/api/corsi/" + corso + "/lezioni", js(corpo)).get("valore")).get("id");
    }

    private String persona(ClientApi segr, String nome) throws Exception {
        return creaId(segr, "/api/clienti", js(m("nome", nome, "cognome", "Provaf3", "dataNascita", "2016-05-01")));
    }

    private Map<String, Object> nuova(String persona, String corso, String arrivataIl) {
        return m("persona", m("personaId", persona), "richiedenteId", null, "corsoId", corso, "volte", 1, "preferenze", List.of(), "qualsiasiTurno", true,
            "stessoTurnoDi", null, "gruppi", List.of(), "canale", "SPORTELLO", "arrivataIl", arrivataIl, "nota", arrivataIl == null ? null : "Email letta il giorno dopo",
            "confermaPeggiorano", null);
    }

    /** Toglie «Campagne» alla segreteria (dall'API dei ruoli), esegue, e alla fine lo rimette. */
    private void senzaCampagne(ClientApi admin, Prova p) throws Exception {
        var r = elenco(json(admin.get("/api/ruoli")).get("ruoli")).stream().filter(x -> "SEGRETERIA".equals(x.get("codice"))).findFirst().orElseThrow();
        List<String> prima = new java.util.ArrayList<>((List<String>) r.get("permessi"));
        assertThat(prima).contains("CAMPAGNE");
        impostaPermessi(admin, r, prima.stream().filter(x -> !x.equals("CAMPAGNE")).toList());
        try {
            p.esegui();
        } finally {
            impostaPermessi(admin, r, prima);
        }
    }

    private interface Prova { void esegui() throws Exception; }

    private void impostaPermessi(ClientApi admin, Map<String, Object> r, List<String> permessi) throws Exception {
        var x = admin.put("/api/ruoli/SEGRETERIA", js(m("nome", r.get("nome"), "descrizione", r.get("descrizione"), "permessi", permessi)));
        assertThat(x.statusCode()).as(x.body()).isEqualTo(204);
    }

    private String campagna(ClientApi coord, String[] st, String corso) throws Exception {
        String camp = (String) json(coord.post("/api/campagne", js(m("nome", "Campagna F3 " + sfx(), "impiantoId", IMPIANTO, "stagioneId", st[0], "periodoId", null,
            "corsi", List.of(corso), "durataRiconferma", 7, "durataNuova", 3, "scadenzaAutomatica", true, "rifiutoTurno", "RESTA", "fratelliStessoTurno", true,
            "prefisso", "TG" + sfx().substring(0, 4).toUpperCase())))).get("id");
        assertThat(coord.put("/api/campagne/" + camp + "/criteri", js(List.of(m("tipo", "FREQUENTAVA", "gruppoId", null)))).statusCode()).isEqualTo(200);
        return camp;
    }

    private static Map<String, Object> turnoDi(Map<String, Object> griglia, String lezione) {
        return elenco(griglia.get("turni")).stream().filter(t -> lezione.equals(t.get("lezioneId"))).findFirst().orElseThrow();
    }

    @Test
    void laGrigliaMostraITurniLeBozzeSiMettonoESiTolgono() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", "Corso F3 " + sfx(), "tipo", "SCUOLA_NUOTO")));
        String t1 = turno(coord, corso, st, 3), t2 = turno(coord, corso, st, 3);
        String camp = campagna(coord, st, corso);
        ok(coord.post("/api/campagne/" + camp + "/apri", "{}"));
        String pA = persona(segr, "Alba"), pB = persona(segr, "Bruno");
        var a = json(segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pA, corso, null))));
        segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pB, corso, null)));

        var g = ok(segr.get("/api/campagne/" + camp + "/assegnazione?corso=" + corso));
        assertThat(elenco(g.get("turni"))).hasSize(2);
        assertThat(elenco(g.get("richieste"))).hasSize(2).allSatisfy(r -> assertThat(r).containsEntry("sezione", "GRADUATORIA"));
        assertThat(((Number) turnoDi(g, t1).get("liberi")).intValue()).isEqualTo(3);

        // bozza: occupa un posto, ma non invia nulla
        var conBozza = ok(segr.put("/api/campagne/richieste/" + a.get("id") + "/bozza", js(m("turni", List.of(t1), "soprannumero", false))));
        assertThat(((Number) turnoDi(conBozza, t1).get("liberi")).intValue()).isEqualTo(2);
        assertThat(((Number) turnoDi(conBozza, t1).get("bozze")).intValue()).isEqualTo(1);
        var tc = turnoDi(conBozza, t1);
        assertThat(((Number) tc.get("occupati")).intValue()).isEqualTo(((Number) tc.get("continuano")).intValue() + ((Number) tc.get("proposte")).intValue()
            + ((Number) tc.get("bozze")).intValue() + ((Number) tc.get("altreCampagne")).intValue());
        assertThat(((Number) ((Map<String, Object>) conBozza.get("riepilogo")).get("bozze")).intValue()).isEqualTo(1);

        // si cambia idea: la bozza passa all'altro turno
        var spostata = ok(segr.put("/api/campagne/richieste/" + a.get("id") + "/bozza", js(m("turni", List.of(t2), "soprannumero", false))));
        assertThat(((Number) turnoDi(spostata, t1).get("bozze")).intValue()).isZero();
        assertThat(((Number) turnoDi(spostata, t2).get("bozze")).intValue()).isEqualTo(1);

        var tolta = ok(segr.delete("/api/campagne/richieste/" + a.get("id") + "/bozza"));
        assertThat(((Number) ((Map<String, Object>) tolta.get("riepilogo")).get("bozze")).intValue()).isZero();
        assertThat(((Number) turnoDi(tolta, t2).get("liberi")).intValue()).isEqualTo(3);
    }

    @Test
    void iPostiDellaCampagnaLimitanoLaBozzaEIlPermessoServe() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", "Corso posti F3 " + sfx(), "tipo", "SCUOLA_NUOTO")));
        String t1 = turno(coord, corso, st, 3);
        String camp = campagna(coord, st, corso);
        ok(coord.post("/api/campagne/" + camp + "/apri", "{}"));
        String pA = persona(segr, "Carla"), pB = persona(segr, "Dario");
        var a = json(segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pA, corso, null))));
        var b = json(segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pB, corso, null))));

        // 1 posto per la campagna, 2 tenuti per i passaggi
        var g = ok(coord.put("/api/campagne/" + camp + "/turni/" + t1 + "/posti", js(m("posti", 1, "confermaOltre", false))));
        var t = turnoDi(g, t1);
        assertThat(((Number) t.get("postiCampagna")).intValue()).isEqualTo(1);
        assertThat(((Number) t.get("postiTurno")).intValue()).isEqualTo(3);
        assertThat(((Number) t.get("tenuti")).intValue()).isEqualTo(2);

        ok(segr.put("/api/campagne/richieste/" + a.get("id") + "/bozza", js(m("turni", List.of(t1), "soprannumero", false))));
        var piena = segr.put("/api/campagne/richieste/" + b.get("id") + "/bozza", js(m("turni", List.of(t1), "soprannumero", false)));
        assertThat(piena.statusCode()).as(piena.body()).isEqualTo(409);
        assertThat(json(piena)).containsEntry("codice", "TURNO_PIENO").containsEntry("lezioneId", t1);
        assertThat((String) json(piena).get("detail")).doesNotContain(t1);

        // lo stesso 409, con lo stesso turno nel corpo, vale per la proposta (per l'iscrizione lo prova CampagneF1SpecificaTest)
        var proposta = segr.post("/api/campagne/richieste/" + b.get("id") + "/proposta", js(m("turni", List.of(t1), "scadeIl", oggi().plusDays(3).toString(), "modo", "A_VOCE", "canale", "TELEFONO")));
        assertThat(proposta.statusCode()).as(proposta.body()).isEqualTo(409);
        assertThat(json(proposta)).containsEntry("codice", "TURNO_PIENO").containsEntry("lezioneId", t1);
        assertThat((String) json(proposta).get("detail")).doesNotContain(t1);

        // senza il permesso «Campagne» i posti non si toccano (la segreteria resta com'era alla fine)
        senzaCampagne(admin, () -> {
            var x = segr.put("/api/campagne/" + camp + "/turni/" + t1 + "/posti", js(m("posti", 2, "confermaOltre", false)));
            assertThat(x.statusCode()).as(x.body()).isEqualTo(403);
        });
    }

    @Test
    void laCampagnaDemoMostraLaGrigliaConTuttiICasi() throws Exception {
        var segr = come("segreteria@demo.leone");
        var g = ok(segr.get("/api/campagne/00000000-0000-0000-0000-000000000a01/assegnazione?corso=00000000-0000-0000-0000-000000000614"));
        var righe = elenco(g.get("richieste"));
        assertThat(righe.stream().filter(r -> "GRADUATORIA".equals(r.get("sezione")) && r.get("proposta") == null).count()).isGreaterThanOrEqualTo(5);
        assertThat(righe.stream().filter(r -> r.get("proposta") != null && "BOZZA".equals(mappa(r.get("proposta")).get("stato"))).count()).isGreaterThanOrEqualTo(3);
        assertThat(righe).anySatisfy(r -> assertThat(r).containsEntry("sezione", "RICONFERME").containsEntry("stato", "DA_PROPORRE"));
        assertThat(righe).anySatisfy(r -> assertThat(r).containsEntry("sezione", "RICONFERME").containsEntry("stato", "ACCETTATA").containsEntry("proposta", r.get("proposta")));
        var tipi = righe.stream().flatMap(r -> elenco(r.get("avvisi")).stream()).map(a -> a.get("tipo")).toList();
        assertThat(tipi).contains("LIVELLO_ETA", "SCAVALCAMENTO");
        assertThat(elenco(g.get("turni"))).anySatisfy(t -> {
            assertThat(((Number) t.get("tenuti")).intValue()).isEqualTo(2);
            assertThat(((Number) t.get("liberi")).intValue()).isZero();
        });
        // nessun turno in soprannumero, nemmeno in bozza
        assertThat(elenco(g.get("turni"))).allSatisfy(t -> assertThat(((Number) t.get("liberi")).intValue()).isGreaterThanOrEqualTo(0));
    }
}
