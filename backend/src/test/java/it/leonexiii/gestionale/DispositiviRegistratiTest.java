package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Dispositivi registrati della società, scheda essenziale Livello 2, vincolo opzionale sulla scheda completa e traccia
 * nelle consultazioni (ADR 0003, ADR 0030, ADR 0036).
 */
class DispositiviRegistratiTest extends ProvaApi {

    private String primoClienteDemo(ClientApi admin) throws Exception {
        var r = admin.get("/api/persone?q=Sofia");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return (String) mappa(lista(r).getFirst()).get("id");
    }

    @Test
    void cicloVitaAbbinamentoRevocaImmediataEEliminazioneConStorico() throws Exception {
        var admin = come("admin@demo.leone");
        var staff = come("staff@demo.leone");
        String clienteId = primoClienteDemo(admin);

        // Staff senza dispositivo registrato: niente ricerca persone, scheda essenziale né completa
        assertThat(staff.get("/api/persone?q=Sofia").statusCode()).isEqualTo(403);
        assertThat(staff.get("/api/clienti/" + clienteId + "/essenziale").statusCode()).isEqualTo(403);
        assertThat(staff.get("/api/clienti/" + clienteId).statusCode()).isEqualTo(403);

        // Admin crea dispositivo
        var creato = crea(admin, "/api/dispositivi-registrati",
            "{\"nome\":\"Tablet prova atrio\",\"postazione\":\"Atrio nord\"}");
        var disp = mappa(creato.get("dispositivo"));
        String dispId = (String) disp.get("id");
        String codice = (String) creato.get("codice");
        assertThat(disp.get("stato")).isEqualTo("IN_ATTESA");
        assertThat(codice).matches("[A-Z0-9]{4}-[A-Z0-9]{4}");

        try {
            // Staff abbina il dispositivo usando minuscolo e senza trattino
            String codiceLibero = codice.replace("-", "").toLowerCase(Locale.ROOT);
            var rAbbina = staff.post("/api/dispositivi-registrati/abbina", "{\"codice\":\"" + codiceLibero + "\"}");
            assertThat(rAbbina.statusCode()).as(rAbbina.body()).isEqualTo(200);
            assertThat(json(rAbbina).get("nome")).isEqualTo("Tablet prova atrio");

            // Secondo utilizzo dello stesso codice rifiutato (usa admin per non inquinare il rate-limit di altri account nei test)
            var rRiuso = admin.post("/api/dispositivi-registrati/abbina", "{\"codice\":\"" + codice + "\"}");
            assertThat(rRiuso.statusCode()).isEqualTo(400);

            // /api/me vede il dispositivo attivo
            var me = json(staff.get("/api/me"));
            assertThat(mappa(me.get("dispositivo")).get("id")).isEqualTo(dispId);

            // Ora staff apre la scheda essenziale (Livello 2), ma NON quella completa
            var rEss = staff.get("/api/clienti/" + clienteId + "/essenziale");
            assertThat(rEss.statusCode()).as(rEss.body()).isEqualTo(200);
            Map<String, Object> ess = json(rEss);
            assertThat(ess).containsKeys("persona", "certificato", "tesseramento", "abbonamenti", "turni", "tutori");
            assertThat(ess).doesNotContainKeys("anagrafica", "consensi", "email", "annullati");
            assertThat(staff.get("/api/clienti/" + clienteId).statusCode()).isEqualTo(403);

            // Rigenerare codice su dispositivo ATTIVO dà 409
            assertThat(admin.post("/api/dispositivi-registrati/" + dispId + "/rigenera-codice", "{}").statusCode()).isEqualTo(409);

            // Revoca immediata: la richiesta successiva di staff viene subito respinta
            var rRev = admin.post("/api/dispositivi-registrati/" + dispId + "/revoca", "{\"motivo\":\"Smarrito\"}");
            assertThat(rRev.statusCode()).as(rRev.body()).isEqualTo(200);
            assertThat(json(rRev).get("stato")).isEqualTo("REVOCATO");
            assertThat(json(staff.get("/api/me")).get("dispositivo")).isNull();
            assertThat(staff.get("/api/clienti/" + clienteId + "/essenziale").statusCode()).isEqualTo(403);

            // Eliminazione (ADR 0030): le consultazioni passate conservano dispositivoNome
            assertThat(admin.delete("/api/dispositivi-registrati/" + dispId).statusCode()).isEqualTo(204);
            var rCons = admin.get("/api/clienti/consultazioni?dispositivoId=" + dispId);
            assertThat(rCons.statusCode()).as(rCons.body()).isEqualTo(200);
            List<Object> cons = lista(rCons);
            assertThat(cons).isNotEmpty();
            assertThat(mappa(cons.getFirst()).get("dispositivoNome")).isEqualTo("Tablet prova atrio");
            assertThat(mappa(cons.getFirst()).get("livello")).isEqualTo("ESSENZIALE");
        } finally {
            admin.delete("/api/dispositivi-registrati/" + dispId);
        }
    }

    @Test
    void scadenzaCodiceInOreERigenerazione() throws Exception {
        var admin = come("admin@demo.leone");
        var staff = come("staff@demo.leone");
        orologio.alle("2030-05-10T09:00:00");

        var creato = crea(admin, "/api/dispositivi-registrati", "{\"nome\":\"Tablet scadenza\"}");
        String dispId = (String) mappa(creato.get("dispositivo")).get("id");
        String codice = (String) creato.get("codice");

        try {
            // Oltre l'ora predefinita il codice è scaduto
            orologio.alle("2030-05-10T10:00:01");
            var rScad = staff.post("/api/dispositivi-registrati/abbina", "{\"codice\":\"" + codice + "\"}");
            assertThat(rScad.statusCode()).isEqualTo(400);
            assertThat(rScad.body()).contains("scaduto");

            // Admin rigenera un nuovo codice che funziona subito
            var rRig = admin.post("/api/dispositivi-registrati/" + dispId + "/rigenera-codice", "{}");
            assertThat(rRig.statusCode()).as(rRig.body()).isEqualTo(200);
            String nuovoCodice = (String) json(rRig).get("codice");
            assertThat(staff.post("/api/dispositivi-registrati/abbina", "{\"codice\":\"" + nuovoCodice + "\"}").statusCode()).isEqualTo(200);
        } finally {
            admin.delete("/api/dispositivi-registrati/" + dispId);
        }
    }

    @Test
    void vincoloOpzionaleSchedaCompletaEAdminSempreEsente() throws Exception {
        var admin = come("admin@demo.leone");
        var segreteria = come("segreteria@demo.leone");
        String clienteId = primoClienteDemo(admin);
        String dispId = null;

        try {
            // Di base spento: segreteria apre la scheda completa anche senza dispositivo
            assertThat(segreteria.get("/api/clienti/" + clienteId).statusCode()).isEqualTo(200);

            // Validazione durataCodiceOre fuori 1..24
            assertThat(admin.put("/api/dispositivi-registrati/impostazioni",
                "{\"richiediDispositivoSchedaCompleta\":false,\"durataCodiceOre\":0}").statusCode()).isEqualTo(400);
            assertThat(admin.put("/api/dispositivi-registrati/impostazioni",
                "{\"richiediDispositivoSchedaCompleta\":false,\"durataCodiceOre\":25}").statusCode()).isEqualTo(400);

            // Accendo il vincolo: segreteria senza dispositivo viene bloccata (403), admin no (200)
            var rImp = admin.put("/api/dispositivi-registrati/impostazioni",
                "{\"richiediDispositivoSchedaCompleta\":true,\"durataCodiceOre\":2}");
            assertThat(rImp.statusCode()).as(rImp.body()).isEqualTo(200);

            assertThat(segreteria.get("/api/clienti/" + clienteId).statusCode()).isEqualTo(403);
            assertThat(admin.get("/api/clienti/" + clienteId).statusCode()).isEqualTo(200);

            // Segreteria abbina un dispositivo: ora la scheda completa si apre (200)
            var creato = crea(admin, "/api/dispositivi-registrati", "{\"nome\":\"PC banco prova\"}");
            dispId = (String) mappa(creato.get("dispositivo")).get("id");
            String codice = (String) creato.get("codice");
            assertThat(segreteria.post("/api/dispositivi-registrati/abbina", "{\"codice\":\"" + codice + "\"}").statusCode()).isEqualTo(200);
            assertThat(segreteria.get("/api/clienti/" + clienteId).statusCode()).isEqualTo(200);

            // Scollegando questo browser torna 403
            assertThat(segreteria.post("/api/dispositivi-registrati/scollega-questo", "{}").statusCode()).isEqualTo(204);
            assertThat(segreteria.get("/api/clienti/" + clienteId).statusCode()).isEqualTo(403);
        } finally {
            admin.put("/api/dispositivi-registrati/impostazioni",
                "{\"richiediDispositivoSchedaCompleta\":false,\"durataCodiceOre\":1}");
            if (dispId != null) admin.delete("/api/dispositivi-registrati/" + dispId);
        }
    }

    @Test
    void permessiGestioneDispositiviERateLimit() throws Exception {
        var staff = come("staff@demo.leone");
        var segreteria = come("segreteria@demo.leone");
        var giulia = come("giulia@demo.leone");

        assertThat(staff.get("/api/dispositivi-registrati").statusCode()).isEqualTo(403);
        assertThat(segreteria.get("/api/dispositivi-registrati").statusCode()).isEqualTo(403);
        assertThat(segreteria.post("/api/dispositivi-registrati", "{\"nome\":\"No\"}").statusCode()).isEqualTo(403);
        assertThat(segreteria.put("/api/dispositivi-registrati/impostazioni",
            "{\"richiediDispositivoSchedaCompleta\":true,\"durataCodiceOre\":1}").statusCode()).isEqualTo(403);

        // 5 codici sbagliati -> al 6° tentativo 429
        for (int i = 0; i < 5; i++) {
            assertThat(giulia.post("/api/dispositivi-registrati/abbina", "{\"codice\":\"AAAA-BBBB\"}").statusCode()).isEqualTo(400);
        }
        assertThat(giulia.post("/api/dispositivi-registrati/abbina", "{\"codice\":\"AAAA-BBBB\"}").statusCode()).isEqualTo(429);
    }
}
