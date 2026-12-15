package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.annotation.DirtiesContext;

/**
 * Cambio operatore con PIN e blocco per inattività (ADR 0040), in scatola nera: scritto dal brief
 * {@code docs/brief/pin-cambio-operatore.md} senza guardare l'implementazione.
 */
// I tentativi di PIN errati restano in memoria: si riparte da un contesto nuovo.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class CambioOperatorePinScatolaNeraTest extends ProvaApi {

    static final String BASE = "/api/dispositivi-registrati";
    static final String PIN = "4821";
    static final String ADMIN_ID = "00000000-0000-0000-0000-000000000201";

    /** Un account creato dal test: email, id, password definitiva. */
    record Prova(String email, String id, String password) {}

    // ------------------------------------------------------------------ aiuti

    /** Crea un account STAFF con password definitiva (non temporanea). */
    private Prova nuovoAccount(ClientApi admin, String nome) throws Exception {
        String email = "pin." + UUID.randomUUID().toString().substring(0, 8) + "@demo.leone";
        var r = admin.post("/api/account", "{\"nome\":\"" + nome + "\",\"cognome\":\"Provapin\",\"email\":\"" + email + "\",\"ruolo\":\"STAFF\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        String id = (String) json(r).get("accountId");
        String temporanea = (String) json(r).get("password");
        var c = come(email, temporanea);
        String definitiva = "passwordProva" + UUID.randomUUID().toString().substring(0, 6);
        assertThat(c.put("/api/me/password", "{\"attuale\":\"" + temporanea + "\",\"nuova\":\"" + definitiva + "\"}").statusCode()).isEqualTo(204);
        return new Prova(email, id, definitiva);
    }

    /** Crea un account con PIN già impostato. */
    private Prova nuovoConPin(ClientApi admin, String nome, String pin) throws Exception {
        var p = nuovoAccount(admin, nome);
        var c = come(p.email(), p.password());
        var r = c.put("/api/me/pin", "{\"passwordAttuale\":\"" + p.password() + "\",\"pin\":\"" + pin + "\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(204);
        return p;
    }

    private void disattiva(ClientApi admin, Prova p) throws Exception {
        admin.post("/api/account/" + p.id() + "/disattiva", "{}");
    }

    /** Un dispositivo attivo abbinato al client (già entrato); restituisce l'id. */
    private String dispositivoAttivo(ClientApi admin, ClientApi browser, String nome) throws Exception {
        var r = admin.post(BASE, "{\"nome\":\"" + nome + "\",\"postazione\":\"Atrio PIN\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        var c = json(r);
        var ab = browser.post(BASE + "/abbina", "{\"codice\":\"" + c.get("codice") + "\"}");
        assertThat(ab.statusCode()).as(ab.body()).isEqualTo(200);
        return (String) mappa(c.get("dispositivo")).get("id");
    }

    private void smaltisci(ClientApi admin, String id) throws Exception {
        admin.post(BASE + "/" + id + "/revoca", "{}");
        admin.delete(BASE + "/" + id);
    }

    private void logout(ClientApi c) throws Exception {
        assertThat(c.post("/api/auth/logout", "{}").statusCode()).isIn(200, 204);
    }

    private HttpResponse<String> cambia(ClientApi c, String accountId, String pin) throws Exception {
        return c.post(BASE + "/cambia-operatore", "{\"accountId\":\"" + accountId + "\",\"pin\":\"" + pin + "\"}");
    }

    private List<Map<String, Object>> operatori(ClientApi c) throws Exception {
        var r = c.get(BASE + "/operatori");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return elenco(json(r).get("operatori"));
    }

    private boolean compare(ClientApi c, String accountId) throws Exception {
        return operatori(c).stream().anyMatch(o -> accountId.equals(o.get("accountId")));
    }

    private Map<String, Object> accountDto(ClientApi admin, String id) throws Exception {
        var r = admin.get("/api/account");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return lista(r).stream().map(ProvaApi::mappa).filter(a -> id.equals(a.get("id")) || id.equals(a.get("accountId"))).findFirst().orElseThrow();
    }

    private String idAccountDemo(ClientApi admin, String email) throws Exception {
        var a = lista(admin.get("/api/account")).stream().map(ProvaApi::mappa)
            .filter(x -> email.equals(x.get("email"))).findFirst().orElseThrow();
        return String.valueOf(a.containsKey("id") ? a.get("id") : a.get("accountId"));
    }

    // ------------------------------------------------------------------ 1. senza dispositivo

    @Test
    void senzaDispositivoRegistratoGliEndpointDanno403ADaAnonimiEAutenticati() throws Exception {
        var admin = come("admin@demo.leone");
        var p = nuovoConPin(admin, "Senzadisp", PIN);
        try {
            assertThat(anonimo().get(BASE + "/operatori").statusCode()).isEqualTo(403);
            assertThat(cambia(anonimo(), p.id(), PIN).statusCode()).isEqualTo(403);
            var staff = come("staff@demo.leone");
            assertThat(staff.get(BASE + "/operatori").statusCode()).isEqualTo(403);
            assertThat(cambia(staff, p.id(), PIN).statusCode()).isEqualTo(403);
            assertThat(staff.get("/api/me").body()).contains("staff@demo.leone");
        } finally {
            disattiva(admin, p);
        }
    }

    @Test
    void dopoLaRevocaIlDispositivoNonServePiu() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);
        var p = nuovoConPin(admin, "Revocato", PIN);
        String id = dispositivoAttivo(admin, browser, "Tablet PIN revoca");
        try {
            assertThat(browser.get(BASE + "/operatori").statusCode()).isEqualTo(200);
            assertThat(admin.post(BASE + "/" + id + "/revoca", "{}").statusCode()).isEqualTo(200);
            assertThat(browser.get(BASE + "/operatori").statusCode()).isEqualTo(403);
            assertThat(cambia(browser, p.id(), PIN).statusCode()).isEqualTo(403);
            logout(browser);
            assertThat(browser.get(BASE + "/operatori").statusCode()).isEqualTo(403);
            assertThat(cambia(browser, p.id(), PIN).statusCode()).isEqualTo(403);
        } finally {
            smaltisci(admin, id);
            disattiva(admin, p);
        }
    }

    // ------------------------------------------------------------------ 2. cambio riuscito

    @Test
    void ilCambioOperatoreSostituisceLaSessioneDaAutenticatoEDaAnonimo() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);
        var p = nuovoConPin(admin, "Cambiato", PIN);
        String id = dispositivoAttivo(admin, browser, "Tablet PIN cambio");
        try {
            var r = cambia(browser, p.id(), PIN);
            assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
            assertThat(r.body()).contains(p.email());
            var me = browser.get("/api/me");
            assertThat(me.body()).contains(p.email()).doesNotContain("staff@demo.leone");
            assertThat(json(me).get("dispositivo")).as("il cookie dispositivo resta attivo").isNotNull();
            assertThat(browser.get("/api/account").statusCode()).as("permessi dello staff, non dell'admin").isEqualTo(403);

            logout(browser);
            assertThat(browser.get("/api/me").statusCode()).isEqualTo(401);
            var r2 = cambia(browser, p.id(), PIN);
            assertThat(r2.statusCode()).as(r2.body()).isEqualTo(200);
            assertThat(browser.get("/api/me").body()).contains(p.email());
            assertThat(json(browser.get("/api/me")).get("dispositivo")).isNotNull();
        } finally {
            smaltisci(admin, id);
            disattiva(admin, p);
        }
    }

    @Test
    void daStaffASegreteriaConIlPinDemoELaConsultazioneVieneRegistrataASuoNome() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);
        String idSegr = idAccountDemo(admin, "segreteria@demo.leone");
        String persona = creaId(segr, "/api/clienti", "{\"nome\":\"Pinprova\",\"cognome\":\"Consultata\",\"dataNascita\":\"2015-05-05\"}");
        String id = dispositivoAttivo(admin, browser, "Tablet PIN demo");
        try {
            // riferimento: come viene registrata una consultazione fatta da segreteria con la sua sessione
            assertThat(segr.get("/api/clienti/" + persona).statusCode()).isEqualTo(200);
            assertThat(compare(browser, idSegr)).isTrue();
            var r = cambia(browser, idSegr, "1234");
            assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
            assertThat(browser.get("/api/me").body()).contains("segreteria@demo.leone");
            var scheda = browser.get("/api/clienti/" + persona);
            assertThat(scheda.statusCode()).as(scheda.body()).isEqualTo(200);
            var registro = lista(admin.get("/api/clienti/consultazioni?personaId=" + persona)).stream().map(ProvaApi::mappa).toList();
            assertThat(registro).hasSize(2);
            var daDispositivo = registro.stream().filter(x -> id.equals(x.get("dispositivoId"))).findFirst().orElseThrow();
            var diretta = registro.stream().filter(x -> !id.equals(x.get("dispositivoId"))).findFirst().orElseThrow();
            assertThat(daDispositivo.get("consultataDaId")).as("a nome di segreteria, non di staff").isEqualTo(diretta.get("consultataDaId"));
            assertThat(daDispositivo.get("consultataDaNome")).isEqualTo(diretta.get("consultataDaNome"));
        } finally {
            smaltisci(admin, id);
        }
    }

    // ------------------------------------------------------------------ 3. filtro operatori

    @Test
    void gliOperatoriElencatiSonoSoloQuelliAmmessiESenzaEmail() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);
        var buono = nuovoConPin(admin, "Elencato", PIN);
        var disattivo = nuovoConPin(admin, "Disattivo", PIN);
        var senzaPin = nuovoAccount(admin, "Senzapin");
        var temporanea = nuovoConPin(admin, "Temporanea", PIN);
        assertThat(admin.post("/api/account/" + temporanea.id() + "/password", "{}").statusCode()).isEqualTo(200);
        assertThat(admin.post("/api/account/" + disattivo.id() + "/disattiva", "{}").statusCode()).isEqualTo(204);
        String idGiulia = idAccountDemo(admin, "giulia@demo.leone");
        String id = dispositivoAttivo(admin, browser, "Tablet PIN filtro");
        try {
            var r = browser.get(BASE + "/operatori");
            assertThat(r.statusCode()).isEqualTo(200);
            var corpo = json(r);
            assertThat(corpo).containsKeys("dispositivo", "bloccoInattivitaMinuti", "operatori");
            assertThat(mappa(corpo.get("dispositivo"))).containsKeys("id", "nome", "postazione", "impiantoId");
            assertThat(r.body()).doesNotContain("@");
            var ammesso = elenco(corpo.get("operatori")).stream().filter(o -> buono.id().equals(o.get("accountId"))).findFirst().orElseThrow();
            assertThat(ammesso).containsKeys("accountId", "nome", "cognome", "iniziali", "ruolo");
            assertThat(ammesso).containsEntry("nome", "Elencato").containsEntry("cognome", "Provapin");
            assertThat(compare(browser, disattivo.id())).isFalse();
            assertThat(compare(browser, senzaPin.id())).isFalse();
            assertThat(compare(browser, temporanea.id())).isFalse();
            assertThat(compare(browser, idGiulia)).isFalse();
            logout(browser);
            var anon = browser.get(BASE + "/operatori");
            assertThat(anon.statusCode()).isEqualTo(200);
            assertThat(anon.body()).doesNotContain("@");

            for (var x : List.of(disattivo, senzaPin, temporanea)) {
                assertThat(cambia(browser, x.id(), PIN).statusCode()).as(x.email()).isEqualTo(401);
            }
            var giulia = cambia(browser, idGiulia, "1234");
            assertThat(giulia.statusCode()).isEqualTo(401);
            assertThat(giulia.body()).contains("PIN non valido");
            assertThat(cambia(browser, UUID.randomUUID().toString(), PIN).statusCode()).isEqualTo(401);
            assertThat(browser.get("/api/me").statusCode()).as("nessuna sessione è nata").isEqualTo(401);
        } finally {
            smaltisci(admin, id);
            for (var x : List.of(buono, senzaPin, temporanea)) disattiva(admin, x);
        }
    }

    // ------------------------------------------------------------------ 4. gestione del PIN

    @Test
    void impostareCambiareERimuovereIlPinConLeValidazioni() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);
        var p = nuovoAccount(admin, "Gestione");
        var c = come(p.email(), p.password());
        String id = dispositivoAttivo(admin, browser, "Tablet PIN gestione");
        try {
            assertThat(json(c.get("/api/me"))).containsEntry("haPin", false).containsKey("bloccoInattivitaMinuti");
            String ok = p.password();
            assertThat(c.put("/api/me/pin", "{\"passwordAttuale\":\"sbagliata123\",\"pin\":\"" + PIN + "\"}").statusCode()).isEqualTo(400);
            assertThat(c.put("/api/me/pin", "{\"pin\":\"" + PIN + "\"}").statusCode()).isEqualTo(400);
            for (String male : List.of("123", "1234567", "12ab", "12 34", "", "-1234", "12.4")) {
                assertThat(c.put("/api/me/pin", "{\"passwordAttuale\":\"" + ok + "\",\"pin\":\"" + male + "\"}").statusCode()).as("«" + male + "»").isEqualTo(400);
            }
            assertThat(json(c.get("/api/me"))).containsEntry("haPin", false);
            assertThat(c.put("/api/me/pin", "{\"passwordAttuale\":\"" + ok + "\",\"pin\":\"123456\"}").statusCode()).isEqualTo(204);
            assertThat(c.put("/api/me/pin", "{\"passwordAttuale\":\"" + ok + "\",\"pin\":\"" + PIN + "\"}").statusCode()).isEqualTo(204);
            assertThat(json(c.get("/api/me"))).containsEntry("haPin", true);
            assertThat(accountDto(admin, p.id())).containsEntry("haPin", true);
            assertThat(c.get("/api/me").body()).doesNotContainIgnoringCase("hash").doesNotContain("bcrypt");
            assertThat(admin.get("/api/account").body()).doesNotContainIgnoringCase("pinHash").doesNotContain("{bcrypt}");

            logout(browser);
            assertThat(cambia(browser, p.id(), PIN).statusCode()).isEqualTo(200);
            logout(browser);

            // cambio: il vecchio non vale più, il nuovo sì
            assertThat(c.put("/api/me/pin", "{\"passwordAttuale\":\"" + ok + "\",\"pin\":\"9073\"}").statusCode()).isEqualTo(204);
            assertThat(cambia(browser, p.id(), PIN).statusCode()).isEqualTo(401);
            assertThat(cambia(browser, p.id(), "9073").statusCode()).isEqualTo(200);
            logout(browser);

            // rimozione
            assertThat(c.post("/api/me/pin/rimuovi", "{\"passwordAttuale\":\"sbagliata123\"}").statusCode()).isEqualTo(400);
            assertThat(c.post("/api/me/pin/rimuovi", "{}").statusCode()).isEqualTo(400);
            assertThat(json(c.get("/api/me"))).containsEntry("haPin", true);
            assertThat(c.post("/api/me/pin/rimuovi", "{\"passwordAttuale\":\"" + ok + "\"}").statusCode()).isEqualTo(204);
            assertThat(c.post("/api/me/pin/rimuovi", "{\"passwordAttuale\":\"" + ok + "\"}").statusCode()).as("idempotente").isEqualTo(204);
            assertThat(json(c.get("/api/me"))).containsEntry("haPin", false);
            assertThat(cambia(browser, p.id(), "9073").statusCode()).isEqualTo(401);
            assertThat(compare(browser, p.id())).isFalse();
        } finally {
            smaltisci(admin, id);
            disattiva(admin, p);
        }
    }

    @Test
    void gliAnonimiNonGestisconoIlPin() throws Exception {
        assertThat(anonimo().put("/api/me/pin", "{\"passwordAttuale\":\"demo1234\",\"pin\":\"" + PIN + "\"}").statusCode()).isEqualTo(401);
        assertThat(anonimo().post("/api/me/pin/rimuovi", "{\"passwordAttuale\":\"demo1234\"}").statusCode()).isEqualTo(401);
        assertThat(anonimo().post("/api/account/" + ADMIN_ID + "/azzera-pin", "{}").statusCode()).isEqualTo(401);
    }

    @Test
    void lAdminAzzeraIlPinDiUnCollega() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);
        var p = nuovoConPin(admin, "Dimenticato", PIN);
        String id = dispositivoAttivo(admin, browser, "Tablet PIN azzera");
        try {
            assertThat(come("segreteria@demo.leone").post("/api/account/" + p.id() + "/azzera-pin", "{}").statusCode()).isEqualTo(403);
            assertThat(come("staff@demo.leone").post("/api/account/" + p.id() + "/azzera-pin", "{}").statusCode()).isEqualTo(403);
            assertThat(accountDto(admin, p.id())).containsEntry("haPin", true);
            assertThat(admin.post("/api/account/" + UUID.randomUUID() + "/azzera-pin", "{}").statusCode()).isEqualTo(404);
            assertThat(admin.post("/api/account/" + p.id() + "/azzera-pin", "{}").statusCode()).isEqualTo(204);
            assertThat(admin.post("/api/account/" + p.id() + "/azzera-pin", "{}").statusCode()).isEqualTo(204);
            assertThat(accountDto(admin, p.id())).containsEntry("haPin", false);
            assertThat(cambia(browser, p.id(), PIN).statusCode()).isEqualTo(401);
            assertThat(compare(browser, p.id())).isFalse();
        } finally {
            smaltisci(admin, id);
            disattiva(admin, p);
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void unNonAdminConAccountNonAzzeraIlPinDiUnAdmin() throws Exception {
        var admin = come("admin@demo.leone");
        var ruolo = elenco(json(admin.get("/api/ruoli")).get("ruoli")).stream().filter(x -> "SEGRETERIA".equals(x.get("codice"))).findFirst().orElseThrow();
        List<String> prima = new ArrayList<>((List<String>) ruolo.get("permessi"));
        assertThat(prima).doesNotContain("ACCOUNT");
        List<String> dopo = new ArrayList<>(prima);
        dopo.add("ACCOUNT");
        modifica(admin, ruolo, dopo);
        try {
            var segr = come("segreteria@demo.leone");
            var p = nuovoConPin(admin, "Collega", PIN);
            try {
                assertThat(segr.post("/api/account/" + p.id() + "/azzera-pin", "{}").statusCode()).isEqualTo(204);
                assertThat(segr.post("/api/account/" + ADMIN_ID + "/azzera-pin", "{}").statusCode()).isEqualTo(403);
                assertThat(accountDto(admin, ADMIN_ID)).containsEntry("haPin", true);
            } finally {
                disattiva(admin, p);
            }
        } finally {
            modifica(admin, ruolo, prima);
        }
    }

    private void modifica(ClientApi admin, Map<String, Object> ruolo, List<String> permessi) throws Exception {
        Map<String, Object> corpo = new LinkedHashMap<>();
        corpo.put("nome", ruolo.get("nome"));
        corpo.put("descrizione", ruolo.get("descrizione"));
        corpo.put("permessi", permessi);
        var r = admin.put("/api/ruoli/" + ruolo.get("codice"), new ObjectMapper().writeValueAsString(corpo));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(204);
    }

    // ------------------------------------------------------------------ 5. rate limit

    @Test
    void dopoCinquePinErratiIlSestoTentativoDa429EAltriAccountContinuano() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);
        var bloccato = nuovoConPin(admin, "Bloccato", PIN);
        var libero = nuovoConPin(admin, "Libero", PIN);
        String id = dispositivoAttivo(admin, browser, "Tablet PIN limite");
        try {
            for (int i = 0; i < 5; i++) {
                assertThat(cambia(browser, bloccato.id(), "000" + i).statusCode()).as("tentativo " + i).isEqualTo(401);
            }
            var sesto = cambia(browser, bloccato.id(), PIN);
            assertThat(sesto.statusCode()).as(sesto.body()).isEqualTo(429);
            assertThat(sesto.body()).contains("Troppi tentativi di PIN");
            assertThat(cambia(browser, libero.id(), PIN).statusCode()).isEqualTo(200);
            logout(browser);
            assertThat(cambia(browser, bloccato.id(), PIN).statusCode()).isEqualTo(429);
            var c = come(bloccato.email(), bloccato.password());
            assertThat(c.put("/api/me/pin", "{\"passwordAttuale\":\"" + bloccato.password() + "\",\"pin\":\"7305\"}").statusCode()).isEqualTo(204);
            assertThat(cambia(browser, bloccato.id(), "7305").statusCode()).isEqualTo(200);
        } finally {
            smaltisci(admin, id);
            disattiva(admin, bloccato);
            disattiva(admin, libero);
        }
    }

    @Test
    void azzerareIlPinSbloccaEUnAccessoRiuscitoAzzeraIlContatore() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);
        var a = nuovoConPin(admin, "Contatore", PIN);
        var b = nuovoConPin(admin, "Azzerato", PIN);
        String id = dispositivoAttivo(admin, browser, "Tablet PIN contatore");
        try {
            for (int i = 0; i < 4; i++) assertThat(cambia(browser, a.id(), "111" + i).statusCode()).isEqualTo(401);
            assertThat(cambia(browser, a.id(), PIN).statusCode()).isEqualTo(200);
            logout(browser);
            for (int i = 0; i < 4; i++) assertThat(cambia(browser, a.id(), "222" + i).statusCode()).isEqualTo(401);
            assertThat(cambia(browser, a.id(), PIN).statusCode()).as("solo 4 errori dopo il successo").isEqualTo(200);
            logout(browser);

            for (int i = 0; i < 5; i++) cambia(browser, b.id(), "333" + i);
            assertThat(cambia(browser, b.id(), PIN).statusCode()).isEqualTo(429);
            assertThat(admin.post("/api/account/" + b.id() + "/azzera-pin", "{}").statusCode()).isEqualTo(204);
            var c = come(b.email(), b.password());
            assertThat(c.put("/api/me/pin", "{\"passwordAttuale\":\"" + b.password() + "\",\"pin\":\"" + PIN + "\"}").statusCode()).isEqualTo(204);
            assertThat(cambia(browser, b.id(), PIN).statusCode()).isEqualTo(200);
        } finally {
            smaltisci(admin, id);
            disattiva(admin, a);
            disattiva(admin, b);
        }
    }

    // ------------------------------------------------------------------ 6. impostazione blocco inattività

    @Test
    void ilBloccoPerInattivitaAccettaDaZeroASessanta() throws Exception {
        var admin = come("admin@demo.leone");
        var attuale = json(admin.get(BASE + "/impostazioni"));
        assertThat(attuale).containsKey("bloccoInattivitaMinuti");
        int originale = ((Number) attuale.get("bloccoInattivitaMinuti")).intValue();
        try {
            for (int v : new int[] {0, 60, 25}) {
                var r = admin.put(BASE + "/impostazioni", corpo(attuale, "" + v));
                assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
                assertThat(json(admin.get(BASE + "/impostazioni"))).containsEntry("bloccoInattivitaMinuti", v);
                assertThat(json(admin.get("/api/me"))).containsEntry("bloccoInattivitaMinuti", v);
            }
            for (int v : new int[] {-1, 61, 1000}) {
                assertThat(admin.put(BASE + "/impostazioni", corpo(attuale, "" + v)).statusCode()).as("" + v).isEqualTo(400);
            }
            assertThat(json(admin.get(BASE + "/impostazioni"))).as("i rifiuti non cambiano nulla").containsEntry("bloccoInattivitaMinuti", 25);
            assertThat(admin.put(BASE + "/impostazioni", corpo(attuale, null)).statusCode()).isEqualTo(200);
            assertThat(json(admin.get(BASE + "/impostazioni"))).containsEntry("bloccoInattivitaMinuti", 25);
            assertThat(admin.put(BASE + "/impostazioni", corpo(attuale, "null")).statusCode()).isEqualTo(200);
            assertThat(json(admin.get(BASE + "/impostazioni"))).containsEntry("bloccoInattivitaMinuti", 25);
        } finally {
            var r = admin.put(BASE + "/impostazioni", corpo(attuale, "" + originale));
            assertThat(r.statusCode()).isEqualTo(200);
        }
    }

    @Test
    void soloChiHaIlPermessoDispositiviCambiaIlBlocco() throws Exception {
        var staff = come("staff@demo.leone");
        var admin = come("admin@demo.leone");
        var attuale = json(admin.get(BASE + "/impostazioni"));
        assertThat(staff.put(BASE + "/impostazioni", corpo(attuale, "5")).statusCode()).isEqualTo(403);
        assertThat(anonimo().put(BASE + "/impostazioni", corpo(attuale, "5")).statusCode()).isIn(401, 403);
        assertThat(json(admin.get(BASE + "/impostazioni")).get("bloccoInattivitaMinuti")).isEqualTo(attuale.get("bloccoInattivitaMinuti"));
    }

    @Test
    void ilBloccoImpostatoSiVedeNelleRispostePerIlDispositivo() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = comeNuovo("staff@demo.leone", PASSWORD_DEMO);
        var attuale = json(admin.get(BASE + "/impostazioni"));
        int originale = ((Number) attuale.get("bloccoInattivitaMinuti")).intValue();
        String id = dispositivoAttivo(admin, browser, "Tablet PIN blocco");
        try {
            assertThat(admin.put(BASE + "/impostazioni", corpo(attuale, "7")).statusCode()).isEqualTo(200);
            assertThat(json(browser.get(BASE + "/operatori"))).containsEntry("bloccoInattivitaMinuti", 7);
        } finally {
            admin.put(BASE + "/impostazioni", corpo(attuale, "" + originale));
            smaltisci(admin, id);
        }
    }

    /** Il corpo del PUT impostazioni: il blocco è omesso se {@code blocco} è null, altrimenti scritto così com'è. */
    private static String corpo(Map<String, Object> attuale, String blocco) {
        String base = "\"richiediDispositivoSchedaCompleta\":" + attuale.get("richiediDispositivoSchedaCompleta")
            + ",\"durataCodiceOre\":" + attuale.get("durataCodiceOre");
        return "{" + base + (blocco == null ? "" : ",\"bloccoInattivitaMinuti\":" + blocco) + "}";
    }
}
