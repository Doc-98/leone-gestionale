package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Campagne di iscrizione, fase 1 (ADR 0026): la campagna demo, le impostazioni, i periodi e i permessi. I casi lunghi
 * (macchina degli stati, preparazione, posti, scadenza, prezzo) li prova {@code CampagneF1SpecificaTest}, scritta dalla
 * specifica; le regole pure stanno in {@code campagne.RegoleCampagneTest}.
 */
@SuppressWarnings("unchecked")
class CampagneTest extends ProvaApi {

    @Test
    void laCampagnaDemoSiVedeConLeRichiesteNeiSuoiStati() throws Exception {
        var segr = come("segreteria@demo.leone");
        List<Map<String, Object>> campagne = elenco(lista(segr.get("/api/campagne")));
        var demo = campagne.stream().filter(c -> "Piscina · 1° periodo".equals(c.get("nome"))).findFirst().orElseThrow();
        assertThat(demo).containsEntry("stato", "APERTA");
        assertThat(campagne).anyMatch(c -> "Piscina · 2° periodo".equals(c.get("nome")) && "BOZZA".equals(c.get("stato")));

        List<Map<String, Object>> richieste = elenco(lista(segr.get("/api/campagne/" + demo.get("id") + "/richieste")));
        assertThat(richieste).extracting(r -> r.get("stato")).contains("DA_PROPORRE", "PROPOSTA", "ACCETTATA", "ISCRITTA", "SCADUTA", "RINUNCIATA");
        // la scadenza automatica della demo (evento senza autore) non è visibile come persona
        var scaduta = richieste.stream().filter(r -> "SCADUTA".equals(r.get("stato"))).findFirst().orElseThrow();
        var scheda = json(segr.get("/api/campagne/richieste/" + scaduta.get("id")));
        assertThat(elenco(scheda.get("storico"))).extracting(e -> e.get("tipo")).contains("SCADUTA", "PREPARATA");

        // lo staff non entra: niente «Iscrizioni» né «Campagne»
        var staff = come("staff@demo.leone");
        assertThat(staff.get("/api/campagne").statusCode()).isEqualTo(403);
        assertThat(staff.get("/api/campagne/" + demo.get("id")).statusCode()).isEqualTo(403);
    }

    @Test
    void leImpostazioniSiLeggonoEdIlAdminLeCambiaEleRimette() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var prima = json(admin.get("/api/impostazioni/campagne"));
        assertThat(prima).containsEntry("durataRiconferma", 7).containsEntry("rifiutoTurno", "RESTA");
        assertThat(coord.get("/api/impostazioni/campagne").statusCode()).isEqualTo(200); // lo vede chi ha «Campagne»
        assertThat(coord.put("/api/impostazioni/campagne", "{}").statusCode()).isEqualTo(403); // ma non le cambia

        Map<String, Object> corpo = new java.util.LinkedHashMap<>(prima);
        corpo.put("durataRiconferma", 61);
        var troppo = admin.put("/api/impostazioni/campagne", new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(corpo));
        assertThat(troppo.statusCode()).isEqualTo(400);
        assertThat(String.valueOf(json(troppo).get("detail")).split("\n")).hasSize(2);
        try {
            corpo.put("durataRiconferma", 10);
            var ok = admin.put("/api/impostazioni/campagne", new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(corpo));
            assertThat(ok.statusCode()).as(ok.body()).isEqualTo(200);
            assertThat(json(ok)).containsEntry("durataRiconferma", 10);
        } finally {
            var rimessa = admin.put("/api/impostazioni/campagne", new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(prima));
            assertThat(rimessa.statusCode()).as(rimessa.body()).isEqualTo(200);
        }
        assertThat(json(admin.get("/api/impostazioni/campagne"))).containsEntry("durataRiconferma", 7);
    }

    @Test
    void iPeriodiNonSiAccavallanoEFuoriStagioneDa400() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        LocalDate dal = LocalDate.of(2097, 9, 1);
        String stagione = creaId(admin, "/api/stagioni", "{\"nome\":\"Periodi 2097\",\"dal\":\"" + dal + "\",\"al\":\"" + dal.plusDays(363) + "\",\"quota\":35}");
        String primo = creaId(admin, "/api/stagioni/" + stagione + "/periodi", "{\"nome\":\"1° periodo\",\"dal\":\"" + dal + "\",\"al\":\"" + dal.plusDays(150) + "\"}");

        var accavalla = admin.post("/api/stagioni/" + stagione + "/periodi", "{\"nome\":\"Doppio\",\"dal\":\"" + dal.plusDays(100) + "\",\"al\":\"" + dal.plusDays(200) + "\"}");
        assertThat(accavalla.statusCode()).isEqualTo(409);
        assertThat(json(accavalla)).containsEntry("codice", "PERIODI_ACCAVALLATI");
        assertBloccoADueRighe(accavalla);
        assertThat(admin.post("/api/stagioni/" + stagione + "/periodi", "{\"nome\":\"Fuori\",\"dal\":\"" + dal.plusDays(300) + "\",\"al\":\"" + dal.plusDays(400) + "\"}").statusCode()).isEqualTo(400);

        // un periodo si legge da chi è collegato, si cambia solo con «Impostazioni»
        assertThat(elenco(lista(segr.get("/api/stagioni/" + stagione + "/periodi")))).hasSize(1);
        assertThat(segr.post("/api/stagioni/" + stagione + "/periodi", "{\"nome\":\"X\",\"dal\":\"" + dal.plusDays(160) + "\",\"al\":\"" + dal.plusDays(170) + "\"}").statusCode()).isEqualTo(403);
        assertThat(admin.delete("/api/stagioni/" + stagione + "/periodi/" + primo).statusCode()).isEqualTo(204);
        assertThat(elenco(lista(admin.get("/api/stagioni/" + stagione + "/periodi")))).isEmpty();
    }

    @Test
    void ilPermessoCampagneEDiCoordinatoreESegreteria() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var staff = come("staff@demo.leone");
        assertThat(coord.get("/api/campagne").statusCode()).isEqualTo(200);
        assertThat(staff.get("/api/impostazioni/campagne").statusCode()).isEqualTo(403);
        assertThat(staff.get("/api/persone/00000000-0000-0000-0000-000000000102/richieste-campagne").statusCode()).isEqualTo(403);
    }

    @Test
    void leImpostazioniSiLeggonoAncheConIscrizioniSenzaCampagne() throws Exception {
        var admin = come("admin@demo.leone");
        var ruoli = elenco(json(admin.get("/api/ruoli")).get("ruoli"));
        var r = ruoli.stream().filter(x -> "SEGRETERIA".equals(x.get("codice"))).findFirst().orElseThrow();
        List<String> prima = new java.util.ArrayList<>((List<String>) r.get("permessi"));
        assertThat(prima).contains("CAMPAGNE", "ISCRIZIONI");
        try {
            cambiaPermessi(admin, r, prima.stream().filter(p -> !p.equals("CAMPAGNE")).toList());
            var segr = come("segreteria@demo.leone");
            assertThat(segr.get("/api/impostazioni/campagne").statusCode()).isEqualTo(200); // serve per l'invio a chi risponde
            assertThat(segr.put("/api/impostazioni/campagne", "{}").statusCode()).isEqualTo(403);
        } finally {
            cambiaPermessi(admin, r, prima);
        }
    }

    @Test
    void iPostiDelCorsoContanoIscrittiEPostiTenuti() throws Exception {
        var segr = come("segreteria@demo.leone");
        var demo = elenco(lista(segr.get("/api/campagne"))).stream().filter(c -> "Piscina · 1° periodo".equals(c.get("nome"))).findFirst().orElseThrow();
        String campagna = (String) demo.get("id");
        int tenutiTotali = 0, turni = 0;
        for (String corso : List.of("614", "615", "616", "617")) {
            var r = segr.get("/api/campagne/" + campagna + "/posti?corsoId=00000000-0000-0000-0000-000000000" + corso);
            assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
            for (var t : elenco(lista(r))) {
                turni++;
                assertThat(t).containsKeys("lezioneId", "giornoSettimana", "inizio", "fine", "posti", "iscritti", "postiTenuti", "liberi");
                assertThat((String) t.get("inizio")).matches("\\d\\d:\\d\\d");
                int iscritti = ((Number) t.get("iscritti")).intValue(), tenuti = ((Number) t.get("postiTenuti")).intValue();
                tenutiTotali += tenuti;
                if (t.get("posti") == null) assertThat(t.get("liberi")).isNull();
                else assertThat(((Number) t.get("liberi")).intValue()).isEqualTo(((Number) t.get("posti")).intValue() - iscritti - tenuti);
            }
        }
        assertThat(turni).isPositive();
        assertThat(tenutiTotali).as("le proposte della demo tengono dei posti").isPositive();
        // un corso fuori campagna: 400 su due righe; senza ISCRIZIONI né CAMPAGNE: 403
        var fuori = segr.get("/api/campagne/" + campagna + "/posti?corsoId=00000000-0000-0000-0000-000000000630");
        assertThat(fuori.statusCode()).isEqualTo(400);
        assertThat(String.valueOf(json(fuori).get("detail")).split("\n")).hasSize(2);
        assertThat(come("staff@demo.leone").get("/api/campagne/" + campagna + "/posti?corsoId=00000000-0000-0000-0000-000000000614").statusCode()).isEqualTo(403);
    }

    private static void cambiaPermessi(ClientApi admin, Map<String, Object> ruolo, List<String> permessi) throws Exception {
        Map<String, Object> corpo = new java.util.LinkedHashMap<>();
        corpo.put("nome", ruolo.get("nome"));
        corpo.put("descrizione", ruolo.get("descrizione"));
        corpo.put("permessi", permessi);
        var r = admin.put("/api/ruoli/" + ruolo.get("codice"), new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(corpo));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(204);
    }
}
