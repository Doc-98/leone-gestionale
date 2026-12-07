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
 * Campagne, fase 2 (ADR 0026, §6a): giro dei percorsi principali dell'API: richiesta nuova con codice, graduatoria con
 * categorie, ricevuta, ricerca per codice, proposta di un turno, rifiuto del turno, permessi e errori.
 *
 * Isolato come {@code CampagneF1SpecificaTest}: stagione in un anno lontano e casuale (mai un 1° settembre di mercoledì),
 * corsi e turni propri solo dentro la stagione e sulla vasca piccola, persone inventate; la campagna demo non si tocca.
 * La batteria completa, scritta dalla specifica, sta in {@code CampagneF2SpecificaTest}.
 */
@SuppressWarnings("unchecked")
class CampagneF2Test extends ProvaApi {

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

    private static String testoPdf(byte[] pdf) throws Exception {
        var reader = new com.lowagie.text.pdf.PdfReader(pdf);
        var estrattore = new com.lowagie.text.pdf.parser.PdfTextExtractor(reader);
        var sb = new StringBuilder();
        for (int i = 1; i <= reader.getNumberOfPages(); i++) sb.append(estrattore.getTextFromPage(i)).append(' ');
        reader.close();
        return sb.toString().replaceAll("\\s+", " ");
    }

    /** Stagione in un anno lontano e casuale, mai con il 1° settembre di mercoledì. */
    private String[] stagione(ClientApi admin) throws Exception {
        for (int t = 0; t < 80; t++) {
            int anno = 2100 + CASO.nextInt(5800); // da 2100: gli anni fissi di altri test (es. 2051/52 del listino) restano liberi
            if (LocalDate.of(anno, 9, 1).getDayOfWeek() == DayOfWeek.WEDNESDAY) continue;
            LocalDate dal = LocalDate.of(anno, 9, 1), al = dal.plusDays(363);
            var x = admin.post("/api/stagioni", js(m("nome", "F2-" + anno + "-" + sfx(), "dal", dal.toString(), "al", al.toString(), "quota", 35)));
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
        return creaId(segr, "/api/clienti", js(m("nome", nome, "cognome", "Provaf2", "dataNascita", "2016-05-01")));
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

    @Test
    void ilGiroDellaRichiestaNuovaDalCodiceAllaProposta() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        String[] st = stagione(admin);
        String corso = creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", "Corso F2 " + sfx(), "tipo", "SCUOLA_NUOTO")));
        String t1 = turno(coord, corso, st, 1);
        var c = json(coord.post("/api/campagne", js(m("nome", "Campagna F2 " + sfx(), "impiantoId", IMPIANTO, "stagioneId", st[0], "periodoId", null,
            "corsi", List.of(corso), "durataRiconferma", 7, "durataNuova", 3, "scadenzaAutomatica", true, "rifiutoTurno", "RESTA", "fratelliStessoTurno", true,
            "prefisso", "TF" + sfx().substring(0, 4).toUpperCase()))));
        String camp = (String) c.get("id");
        assertThat(camp).isNotNull();
        // i criteri: solo «Campagne» li cambia; l'istruttore non li vede
        assertThat(coord.put("/api/campagne/" + camp + "/criteri", js(List.of(m("tipo", "FREQUENTAVA", "gruppoId", null)))).statusCode()).isEqualTo(200);
        assertThat(staff.get("/api/campagne/" + camp + "/criteri").statusCode()).isEqualTo(403);
        senzaCampagne(admin, () -> assertThat(segr.put("/api/campagne/" + camp + "/criteri", "[]").statusCode()).isEqualTo(403));
        ok(coord.post("/api/campagne/" + camp + "/apri", "{}"));

        // registrazione: 201 con il codice; errori 400 su due righe; 403 all'istruttore
        String pA = persona(segr, "Alfa"), pB = persona(segr, "Beta");
        var a = json(segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pA, corso, null))));
        assertThat(a).containsEntry("stato", "IN_GRADUATORIA");
        String codice = (String) a.get("codice");
        assertThat(codice).matches("[A-Z0-9]+-[2-9A-HJKMNP-Z]{6}");
        var cattiva = nuova(pB, corso, null);
        cattiva.put("volte", 0);
        var r400 = segr.post("/api/campagne/" + camp + "/richieste", js(cattiva));
        assertThat(r400.statusCode()).as(r400.body()).isEqualTo(400);
        assertThat(String.valueOf(json(r400).get("detail")).split("\n")).hasSize(2);
        assertThat(staff.post("/api/campagne/" + camp + "/richieste", js(nuova(pB, corso, null))).statusCode()).isEqualTo(403);
        // la stessa persona due volte: 409
        assertThat(segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pA, corso, null))).statusCode()).isEqualTo(409);
        // la seconda arriva dopo, in ordine
        var b = json(segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pB, corso, null))));

        // graduatoria: due righe, posizioni 1 e 2; l'istruttore e un'altra persona senza «Campagne» non la vedono
        var g = ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + corso));
        List<Map<String, Object>> righe = elenco(g.get("righe"));
        assertThat(righe).extracting(x -> x.get("personaId")).containsExactly(pA, pB);
        assertThat(righe).extracting(x -> ((Number) x.get("posizione")).intValue()).containsExactly(1, 2);
        assertThat(staff.get("/api/campagne/" + camp + "/graduatoria?corso=" + corso).statusCode()).isEqualTo(403);

        // ricerca per codice: la trova in questo impianto, scritta come capita; un codice che non c'è da lista vuota
        var trovata = lista(segr.get("/api/campagne/richieste?codice=" + URLEncoder.encode(codice.toLowerCase().replace("-", " "), StandardCharsets.UTF_8)));
        assertThat(trovata).hasSize(1);
        assertThat(lista(segr.get("/api/campagne/richieste?codice=QQQQQQ"))).isEmpty();
        assertThat(staff.get("/api/campagne/richieste?codice=" + codice).statusCode()).isEqualTo(403);

        // ricevuta: il PDF ha il codice e non il nome di un'altra famiglia
        var pdf = segr.scarica("/api/campagne/richieste/" + a.get("id") + "/ricevuta.pdf");
        assertThat(pdf.statusCode()).isEqualTo(200);
        String testo = testoPdf(pdf.body());
        assertThat(testo).contains("Il tuo codice di domanda").contains(codice).contains("Alfa").doesNotContain("Beta");
        assertThat(staff.scarica("/api/campagne/richieste/" + a.get("id") + "/ricevuta.pdf").statusCode()).isEqualTo(403);

        // proposta di un turno con un posto solo: la prima si propone, la seconda no (posto pieno) senza soprannumero
        String scade = oggi().plusDays(3).toString();
        var p1 = segr.post("/api/campagne/richieste/" + a.get("id") + "/proposta", js(m("turni", List.of(t1), "scadeIl", scade, "modo", "A_VOCE", "canale", "TELEFONO")));
        assertThat(ok(p1)).containsEntry("stato", "PROPOSTA");
        var p2 = segr.post("/api/campagne/richieste/" + b.get("id") + "/proposta", js(m("turni", List.of(t1), "scadeIl", scade, "modo", "A_VOCE", "canale", "TELEFONO")));
        assertThat(p2.statusCode()).as(p2.body()).isEqualTo(409);
        assertThat(staff.post("/api/campagne/richieste/" + b.get("id") + "/proposta", "{}").statusCode()).isEqualTo(403);

        // rifiuto del turno: con «RESTA» la richiesta torna in graduatoria
        var rif = segr.post("/api/campagne/richieste/" + a.get("id") + "/risposta", js(m("esito", "RIFIUTA_TURNO", "canale", "SPORTELLO", "giorno", null, "nota", null)));
        assertThat(ok(rif)).containsEntry("stato", "IN_GRADUATORIA");
        // e dalla graduatoria non si rifiuta niente: 409
        var ancora = segr.post("/api/campagne/richieste/" + a.get("id") + "/risposta", js(m("esito", "RIFIUTA_TURNO", "canale", "SPORTELLO", "giorno", null, "nota", null)));
        assertThat(ancora.statusCode()).isEqualTo(409);
        assertThat(json(ancora)).containsEntry("codice", "STATO_NON_VALIDO");

        // correzione di categoria: serve la nota e il permesso «Campagne»
        var senzaNota = coord.post("/api/campagne/richieste/" + b.get("id") + "/categoria", js(m("indice", 1, "nota", "", "confermaPeggiorano", null)));
        assertThat(senzaNota.statusCode()).isEqualTo(400);
        senzaCampagne(admin, () -> assertThat(segr.post("/api/campagne/richieste/" + b.get("id") + "/categoria", js(m("indice", 1, "nota", "Alunno", "confermaPeggiorano", null))).statusCode()).isEqualTo(403));
        ok(coord.post("/api/campagne/richieste/" + b.get("id") + "/categoria", js(m("indice", 1, "nota", "Alunno confermato di persona", "confermaPeggiorano", null))));
        var dopo = ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + corso));
        assertThat(elenco(dopo.get("righe"))).extracting(x -> x.get("personaId")).containsExactly(pB, pA);

        // annullata: esce dalla graduatoria
        assertThat(segr.post("/api/campagne/richieste/" + b.get("id") + "/annulla", js(m("motivo", "Registrata per errore"))).statusCode()).isEqualTo(200);
        assertThat(elenco(ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + corso)).get("righe"))).hasSize(1);
    }

    @Test
    void unaNuovaIscrittaNonSiContaDueVolteNeiPostiPerINuovi() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String[] st = stagione(admin);
        String corso = creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", "Corso posti F2 " + sfx(), "tipo", "SCUOLA_NUOTO")));
        String turno = turno(coord, corso, st, 2);
        String camp = (String) json(coord.post("/api/campagne", js(m("nome", "Campagna posti " + sfx(), "impiantoId", IMPIANTO, "stagioneId", st[0], "periodoId", null,
            "corsi", List.of(corso), "durataRiconferma", 7, "durataNuova", 3, "scadenzaAutomatica", true, "rifiutoTurno", "RESTA", "fratelliStessoTurno", true,
            "prefisso", "TP" + sfx().substring(0, 4).toUpperCase())))).get("id");
        assertThat(coord.put("/api/campagne/" + camp + "/criteri", js(List.of(m("tipo", "FREQUENTAVA", "gruppoId", null)))).statusCode()).isEqualTo(200);
        ok(coord.post("/api/campagne/" + camp + "/apri", "{}"));
        String pA = persona(segr, "Iscritta"), pB = persona(segr, "Dentro"), pC = persona(segr, "Fuori");
        var a = json(segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pA, corso, null))));
        segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pB, corso, null)));
        segr.post("/api/campagne/" + camp + "/richieste", js(nuova(pC, corso, null)));
        // due posti, tre richieste di una volta: A e B dentro, C fuori
        var prima = elenco(ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + corso)).get("righe"));
        assertThat(prima).extracting(x -> x.get("entroIPosti")).containsExactly(true, true, false);
        // A si iscrive: il suo posto esce dai posti per i nuovi (2 - 1 = 1) e non si conta di nuovo: A resta dentro, B dentro, C fuori
        ok(segr.post("/api/campagne/richieste/" + a.get("id") + "/proposta", js(m("turni", List.of(turno), "scadeIl", oggi().plusDays(3).toString(), "modo", "A_VOCE", "canale", "TELEFONO"))));
        var iscritta = ok(segr.post("/api/campagne/richieste/" + a.get("id") + "/risposta", js(m("esito", "CONFERMA", "canale", "SPORTELLO", "giorno", null, "nota", null,
            "iscrivi", m("turni", List.of(turno), "soprannumero", false, "abbonamento", null)))));
        assertThat(iscritta).containsEntry("stato", "ISCRITTA");
        var g = ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + corso));
        assertThat(((Number) g.get("postiPerINuovi")).intValue()).isEqualTo(1);
        assertThat(elenco(g.get("righe"))).extracting(x -> x.get("entroIPosti")).containsExactly(true, true, false);
    }
}
