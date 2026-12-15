package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Cambio operatore rapido con PIN personale (4–6 cifre) e blocco per inattività (ADR 0040). */
class CambioOperatorePinTest extends ProvaApi {

    @Test
    void cambioOperatoreRapidoLogoutRientroERevoca() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);

        // Senza dispositivo registrato: 403 sia autenticato sia anonimo
        assertThat(browser.get("/api/dispositivi-registrati/operatori").statusCode()).isEqualTo(403);
        assertThat(anonimo().get("/api/dispositivi-registrati/operatori").statusCode()).isEqualTo(403);
        assertThat(browser.post("/api/dispositivi-registrati/cambia-operatore",
            "{\"accountId\":\"00000000-0000-0000-0000-000000000210\",\"pin\":\"1234\"}").statusCode()).isEqualTo(403);

        // Crea e abbina un dispositivo
        var creato = crea(admin, "/api/dispositivi-registrati", "{\"nome\":\"Tablet pin prova\",\"postazione\":\"Atrio\"}");
        String dispId = (String) mappa(creato.get("dispositivo")).get("id");
        String codice = (String) creato.get("codice");

        try {
            assertThat(browser.post("/api/dispositivi-registrati/abbina", "{\"codice\":\"" + codice + "\"}").statusCode()).isEqualTo(200);

            // Elenco operatori: include chi ha PIN demo (1234), esclude giulia (senza PIN), nessuna email esposta
            var rOp = browser.get("/api/dispositivi-registrati/operatori");
            assertThat(rOp.statusCode()).as(rOp.body()).isEqualTo(200);
            assertThat(rOp.body()).doesNotContain("@demo.leone");
            var operatori = elenco(json(rOp).get("operatori"));
            assertThat(operatori).anySatisfy(o -> assertThat(o).containsEntry("nome", "Anna").containsEntry("cognome", "Villa"));
            assertThat(operatori).noneSatisfy(o -> assertThat(o).containsEntry("nome", "Giulia").containsEntry("cognome", "Conti"));

            // Cambio da staff a segreteria con PIN demo 1234
            var rCambio = browser.post("/api/dispositivi-registrati/cambia-operatore",
                "{\"accountId\":\"00000000-0000-0000-0000-000000000210\",\"pin\":\"1234\"}");
            assertThat(rCambio.statusCode()).as(rCambio.body()).isEqualTo(200);
            assertThat(json(rCambio).get("email")).isEqualTo("segreteria@demo.leone");
            assertThat(json(rCambio).get("haPin")).isEqualTo(true);
            assertThat(mappa(json(rCambio).get("dispositivo")).get("id")).isEqualTo(dispId);

            // /api/me conferma che la sessione è ora segreteria con dispositivo ancora attivo
            var me = json(browser.get("/api/me"));
            assertThat(me.get("email")).isEqualTo("segreteria@demo.leone");
            assertThat(mappa(me.get("dispositivo")).get("id")).isEqualTo(dispId);

            // Logout (come fa il blocco per inattività): sessione chiusa (401 su /api/me), ma dispositivo ancora riconosciuto!
            assertThat(browser.post("/api/auth/logout", "{}").statusCode()).isEqualTo(200);
            assertThat(browser.get("/api/me").statusCode()).isEqualTo(401);
            assertThat(browser.get("/api/dispositivi-registrati/operatori").statusCode()).isEqualTo(200);

            // Rientro rapido da anonimo su dispositivo registrato con PIN di staff
            var rRientro = browser.post("/api/dispositivi-registrati/cambia-operatore",
                "{\"accountId\":\"00000000-0000-0000-0000-000000000203\",\"pin\":\"1234\"}");
            assertThat(rRientro.statusCode()).as(rRientro.body()).isEqualTo(200);
            assertThat(json(rRientro).get("email")).isEqualTo("staff@demo.leone");

            // Revoca immediata: /operatori e /cambia-operatore tornano subito 403
            assertThat(admin.post("/api/dispositivi-registrati/" + dispId + "/revoca", "{}").statusCode()).isEqualTo(200);
            assertThat(browser.get("/api/dispositivi-registrati/operatori").statusCode()).isEqualTo(403);
            assertThat(browser.post("/api/dispositivi-registrati/cambia-operatore",
                "{\"accountId\":\"00000000-0000-0000-0000-000000000210\",\"pin\":\"1234\"}").statusCode()).isEqualTo(403);
        } finally {
            admin.delete("/api/dispositivi-registrati/" + dispId);
        }
    }

    @Test
    void gestionePinRateLimitEImpostazioneInattivita() throws Exception {
        var admin = come("admin@demo.leone");
        String email = "pin." + UUID.randomUUID().toString().substring(0, 8) + "@demo.leone";
        var rAcc = admin.post("/api/account", "{\"nome\":\"Pin\",\"cognome\":\"Prova\",\"email\":\"" + email + "\",\"ruolo\":\"STAFF\"}");
        assertThat(rAcc.statusCode()).as(rAcc.body()).isEqualTo(201);
        String accId = (String) json(rAcc).get("accountId");
        String pwdTemp = (String) json(rAcc).get("password");

        var utente = come(email, pwdTemp);
        assertThat(utente.put("/api/me/password", "{\"attuale\":\"" + pwdTemp + "\",\"nuova\":\"passwordSicura123\"}").statusCode()).isEqualTo(204);
        assertThat(json(utente.get("/api/me")).get("haPin")).isEqualTo(false);

        // Validazione password e formato PIN
        assertThat(utente.put("/api/me/pin", "{\"passwordAttuale\":\"sbagliata\",\"pin\":\"5678\"}").statusCode()).isEqualTo(400);
        assertThat(utente.put("/api/me/pin", "{\"passwordAttuale\":\"passwordSicura123\",\"pin\":\"123\"}").statusCode()).isEqualTo(400);
        assertThat(utente.put("/api/me/pin", "{\"passwordAttuale\":\"passwordSicura123\",\"pin\":\"12ab\"}").statusCode()).isEqualTo(400);
        assertThat(utente.put("/api/me/pin", "{\"passwordAttuale\":\"passwordSicura123\",\"pin\":\"567890\"}").statusCode()).isEqualTo(204);
        assertThat(json(utente.get("/api/me")).get("haPin")).isEqualTo(true);

        // Abbina un dispositivo per testare PIN e rate-limit dedicato
        var creato = crea(admin, "/api/dispositivi-registrati", "{\"nome\":\"Tablet rate pin\"}");
        String dispId = (String) mappa(creato.get("dispositivo")).get("id");
        String codice = (String) creato.get("codice");

        try {
            assertThat(utente.post("/api/dispositivi-registrati/abbina", "{\"codice\":\"" + codice + "\"}").statusCode()).isEqualTo(200);

            // 5 PIN errati -> al 6° (anche col PIN giusto) 429
            for (int i = 0; i < 5; i++) {
                assertThat(utente.post("/api/dispositivi-registrati/cambia-operatore",
                    "{\"accountId\":\"" + accId + "\",\"pin\":\"0000\"}").statusCode()).isEqualTo(401);
            }
            assertThat(utente.post("/api/dispositivi-registrati/cambia-operatore",
                "{\"accountId\":\"" + accId + "\",\"pin\":\"567890\"}").statusCode()).isEqualTo(429);

            // Azzeramento lato admin (solo chi ha ACCOUNT)
            assertThat(come("staff@demo.leone").post("/api/account/" + accId + "/azzera-pin", "{}").statusCode()).isEqualTo(403);
            assertThat(admin.post("/api/account/" + accId + "/azzera-pin", "{}").statusCode()).isEqualTo(204);
            assertThat(json(utente.get("/api/me")).get("haPin")).isEqualTo(false);

            // Reimposta e rimuove il proprio PIN
            assertThat(utente.put("/api/me/pin", "{\"passwordAttuale\":\"passwordSicura123\",\"pin\":\"4321\"}").statusCode()).isEqualTo(204);
            assertThat(utente.post("/api/dispositivi-registrati/cambia-operatore",
                "{\"accountId\":\"" + accId + "\",\"pin\":\"4321\"}").statusCode()).isEqualTo(200);
            assertThat(utente.post("/api/me/pin/rimuovi", "{\"passwordAttuale\":\"sbagliata\"}").statusCode()).isEqualTo(400);
            assertThat(utente.post("/api/me/pin/rimuovi", "{\"passwordAttuale\":\"passwordSicura123\"}").statusCode()).isEqualTo(204);
            assertThat(json(utente.get("/api/me")).get("haPin")).isEqualTo(false);

            // Impostazione bloccoInattivitaMinuti (0..60)
            assertThat(admin.put("/api/dispositivi-registrati/impostazioni",
                "{\"richiediDispositivoSchedaCompleta\":false,\"durataCodiceOre\":1,\"bloccoInattivitaMinuti\":-1}").statusCode()).isEqualTo(400);
            assertThat(admin.put("/api/dispositivi-registrati/impostazioni",
                "{\"richiediDispositivoSchedaCompleta\":false,\"durataCodiceOre\":1,\"bloccoInattivitaMinuti\":61}").statusCode()).isEqualTo(400);
            var okImp = admin.put("/api/dispositivi-registrati/impostazioni",
                "{\"richiediDispositivoSchedaCompleta\":false,\"durataCodiceOre\":1,\"bloccoInattivitaMinuti\":15}");
            assertThat(okImp.statusCode()).isEqualTo(200);
            assertThat(json(okImp).get("bloccoInattivitaMinuti")).isEqualTo(15);
            assertThat(json(utente.get("/api/me")).get("bloccoInattivitaMinuti")).isEqualTo(15);
        } finally {
            admin.put("/api/dispositivi-registrati/impostazioni",
                "{\"richiediDispositivoSchedaCompleta\":false,\"durataCodiceOre\":1,\"bloccoInattivitaMinuti\":10}");
            admin.delete("/api/dispositivi-registrati/" + dispId);
            admin.post("/api/account/" + accId + "/disattiva", "{}");
        }
    }
}
