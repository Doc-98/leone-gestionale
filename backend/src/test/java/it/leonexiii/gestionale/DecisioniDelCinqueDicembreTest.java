package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Le decisioni del 05/12 (ADR 0035): il versamento o la spesa oltre i contanti attesi avvisano senza salvare (e «forza» salva),
 * e il conto dice il legame di ogni familiare. Persone inventate; la cassa torna alle scelte di base.
 */
class DecisioniDelCinqueDicembreTest extends ProvaApi {

    private static final String BASE = "{\"casse\":\"UNICA\",\"fondo\":\"RIPORTATO\",\"importoFondo\":100,\"chiusura\":\"TURNO\","
        + "\"cieca\":true,\"tolleranza\":5,\"controllo\":\"OLTRE\",\"spese\":true,\"banca\":false,\"oreAvviso\":14}";

    private static double num(Object o) {
        return ((Number) o).doubleValue();
    }

    private static Map<String, Object> stato(ClientApi c, String cassa) throws Exception {
        return elenco(json(c.get("/api/cassa")).get("stati")).stream().filter(s -> cassa.equals(mappa(s.get("cassa")).get("id"))).findFirst().orElseThrow();
    }

    /** I contanti attesi adesso (con la cassa in chiaro). */
    private static double attesi(ClientApi c, String cassa) throws Exception {
        return num(mappa(mappa(stato(c, cassa).get("corrente")).get("conti")).get("attesi"));
    }

    private static String movimento(String tipo, double importo, Boolean forza) {
        return "{\"tipo\":\"" + tipo + "\",\"importo\":" + importo + (forza == null ? "" : ",\"forza\":" + forza) + "}";
    }

    @Test
    void usciteOltreGliAttesiAvvisanoSoloSenzaContaAllaCieca() throws Exception {
        var segr = come("segreteria@demo.leone");
        var admin = come("admin@demo.leone");
        orologio.alle("2025-02-05T07:00");
        String cassa = (String) elenco(json(segr.get("/api/cassa")).get("casse")).stream().filter(c -> Boolean.TRUE.equals(c.get("principale")))
            .findFirst().orElseThrow().get("id");
        try {
        assertThat(admin.put("/api/cassa/impostazioni", BASE.replace("\"cieca\":true", "\"cieca\":false")).statusCode()).isEqualTo(200);
        chiudi(segr, cassa);

        // nessuna sessione ancora aperta: si apre da sola col primo movimento (e, se si avvisa, non resta)
        orologio.alle("2025-02-05T09:10");
        assertThat(stato(segr, cassa)).containsEntry("aperta", false);
        double attesi = attesi(segr, cassa);
        String oltre = String.format(java.util.Locale.ROOT, "%.2f", attesi + 30);

        // in chiaro: 409 con avviso e codice, il testo dice gli attesi e l'importo; nulla salvato, nemmeno la sessione aperta da sola
        var v = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("VERSAMENTO", attesi + 30, null));
        assertThat(v.statusCode()).as(v.body()).isEqualTo(409);
        var p = json(v);
        assertThat(p).containsEntry("avviso", true).containsEntry("codice", "CASSA_OLTRE_ATTESI");
        String detail = (String) p.get("detail");
        assertThat(detail).startsWith("Nel cassetto dovrebbero esserci ").contains("il versamento di ").contains(" li supera.\n")
            .endsWith("Se lo registri lo stesso, la differenza si vedrà alla chiusura.");
        assertThat(detail).contains(oltre.replace('.', ',') + "\u00a0€"); // importo con due decimali
        assertBloccoADueRighe(v);
        var s = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("SPESA", attesi + 30, false));
        assertThat(s.statusCode()).as(s.body()).isEqualTo(409);
        assertThat(json(s)).containsEntry("avviso", true).containsEntry("codice", "CASSA_OLTRE_ATTESI");
        assertThat((String) json(s).get("detail")).contains("la spesa di ");
        assertThat(stato(segr, cassa)).containsEntry("aperta", false);
        assertThat(elenco(mappa(stato(segr, cassa).get("corrente")).get("movimenti"))).isEmpty();

        // una aggiunta, anche grande, non chiede niente
        var agg = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("AGGIUNTA", 500, null));
        assertThat(agg.statusCode()).as(agg.body()).isEqualTo(200);
        double dopo = attesi(segr, cassa);
        assertThat(dopo).isEqualTo(attesi + 500);

        // con «forza» si registra lo stesso: gli attesi vanno sotto zero
        var forzato = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("VERSAMENTO", dopo + 1, true));
        assertThat(forzato.statusCode()).as(forzato.body()).isEqualTo(200);
        assertThat(attesi(segr, cassa)).isEqualTo(-1);

        // uguale agli attesi: nessun avviso (si riporta a 50 e si versa proprio 50)
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("AGGIUNTA", 51, null)).statusCode()).isEqualTo(200);
        var pari = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("SPESA", 50, null));
        assertThat(pari.statusCode()).as(pari.body()).isEqualTo(200);
        assertThat(attesi(segr, cassa)).isZero();

        // attesi a zero: il testo non parla di una cifra da superare
        var zero = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("VERSAMENTO", 5, null));
        assertThat(zero.statusCode()).as(zero.body()).isEqualTo(409);
        assertThat((String) json(zero).get("detail")).startsWith("Nel cassetto non dovrebbero esserci contanti: il versamento di 5,00\u00a0€ è di troppo.\n");

        // con la conta alla cieca nessun avviso: si registra subito, la differenza emerge alla chiusura
        assertThat(admin.put("/api/cassa/impostazioni", BASE).statusCode()).isEqualTo(200);
        assertThat(segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("VERSAMENTO", 5, null)).statusCode()).isEqualTo(200);
        var spesaCieca = segr.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("SPESA", 5000, null));
        assertThat(spesaCieca.statusCode()).as(spesaCieca.body()).isEqualTo(200);
        assertThat(spesaCieca.body()).doesNotContain("CASSA_OLTRE_ATTESI");
        } finally {
            // si torna alle scelte di base, con la cassa chiusa, anche se una verifica è fallita
            assertThat(admin.put("/api/cassa/impostazioni", BASE.replace("\"cieca\":true", "\"cieca\":false")).statusCode()).isEqualTo(200);
            chiudi(segr, cassa);
            assertThat(admin.put("/api/cassa/impostazioni", BASE).statusCode()).isEqualTo(200);
        }
    }

    /** Chiude quello che c'è da chiudere con i contati uguali agli attesi (la cassa è in chiaro); con attesi negativi li riporta a zero prima. */
    private static void chiudi(ClientApi c, String cassa) throws Exception {
        double attesi = attesiAlConfronto(c, cassa);
        if (attesi < 0) {
            assertThat(c.post("/api/cassa/casse/" + cassa + "/movimenti", movimento("AGGIUNTA", -attesi, null)).statusCode()).isEqualTo(200);
            attesi = attesiAlConfronto(c, cassa);
        }
        var r = c.post("/api/cassa/casse/" + cassa + "/chiudi", "{\"contati\":" + attesi + ",\"lasciato\":" + Math.min(100, attesi) + "}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    private static double attesiAlConfronto(ClientApi c, String cassa) throws Exception {
        var esito = c.post("/api/cassa/casse/" + cassa + "/confronta", "{\"contati\":0}");
        assertThat(esito.statusCode()).as(esito.body()).isEqualTo(200);
        return num(mappa(mappa(json(esito).get("sessione")).get("conti")).get("attesi"));
    }

    @Test
    void ilContoDiceIlLegameDiOgniFamiliare() throws Exception {
        var segr = come("segreteria@demo.leone");
        String mamma = creaId(segr, "/api/clienti", "{\"nome\":\"Mamma\",\"cognome\":\"Legami\"}");
        String figlio = creaId(segr, "/api/clienti", "{\"nome\":\"Figlio\",\"cognome\":\"Legami\",\"dataNascita\":\"2018-03-03\"}");
        String sorella = creaId(segr, "/api/clienti", "{\"nome\":\"Sorella\",\"cognome\":\"Legami\",\"dataNascita\":\"2016-04-04\"}");
        creaId(segr, "/api/clienti/" + figlio + "/tutori", "{\"tutoreId\":\"" + mamma + "\",\"relazione\":\"MADRE\"}");
        creaId(segr, "/api/clienti/" + sorella + "/tutori", "{\"tutoreId\":\"" + mamma + "\",\"relazione\":\"MADRE\"}");

        // la mamma è tutrice: i figli sono «assistiti»
        var contoMamma = elenco(json(segr.get("/api/pagamenti/persone/" + mamma)).get("famiglia"));
        assertThat(contoMamma).hasSize(2).allSatisfy(f -> assertThat(f).containsEntry("legame", "ASSISTITO").containsKey("relazione"));
        assertThat(contoMamma).extracting(f -> f.get("personaId")).containsExactlyInAnyOrder(figlio, sorella);

        // il figlio ha la mamma come tutrice e la sorella come sorella
        var contoFiglio = elenco(json(segr.get("/api/pagamenti/persone/" + figlio)).get("famiglia"));
        assertThat(contoFiglio).hasSize(2);
        assertThat(contoFiglio.stream().filter(f -> mamma.equals(f.get("personaId"))).findFirst().orElseThrow()).containsEntry("legame", "TUTORE");
        assertThat(contoFiglio.stream().filter(f -> sorella.equals(f.get("personaId"))).findFirst().orElseThrow()).containsEntry("legame", "FRATELLO");
    }
}
