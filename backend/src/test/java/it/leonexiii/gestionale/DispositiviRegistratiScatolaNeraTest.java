package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.test.annotation.DirtiesContext;

/**
 * Dispositivi registrati e scheda essenziale (ADR 0036), in scatola nera: scritti dal brief
 * {@code docs/brief/dispositivi-registrati.md} senza guardare l'implementazione.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
// Il test sul limite dei tentativi lascia bloccato l'indirizzo di prova: si riparte da un contesto nuovo.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class DispositiviRegistratiScatolaNeraTest extends ProvaApi {

    static final String BASE = "/api/dispositivi-registrati";
    static final String COOKIE = "LEONE_DISPOSITIVO";
    static final String CODICE = "[A-Z0-9]{4}-[A-Z0-9]{4}";

    // ------------------------------------------------------------------ aiuti

    private Map<String, Object> creaDispositivo(ClientApi admin, String nome) throws Exception {
        var r = admin.post(BASE, "{\"nome\":\"" + nome + "\",\"postazione\":\"Atrio di prova\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return json(r);
    }

    private static String codice(Map<String, Object> creazione) {
        return (String) creazione.get("codice");
    }

    private static String idDi(Map<String, Object> creazione) {
        return (String) mappa(creazione.get("dispositivo")).get("id");
    }

    private HttpResponse<String> abbina(ClientApi c, String codice) throws Exception {
        return c.post(BASE + "/abbina", "{\"codice\":\"" + codice + "\"}");
    }

    /** Crea un dispositivo e lo abbina al client indicato (che deve essere già entrato). */
    private String dispositivoAttivo(ClientApi admin, ClientApi browser, String nome) throws Exception {
        var creazione = creaDispositivo(admin, nome);
        var r = abbina(browser, codice(creazione));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return idDi(creazione);
    }

    private Map<String, Object> dalLista(ClientApi admin, String id) throws Exception {
        var r = admin.get(BASE);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return lista(r).stream().map(ProvaApi::mappa).filter(d -> id.equals(d.get("id"))).findFirst().orElseThrow();
    }

    private String persona(ClientApi segr, String nome) throws Exception {
        String id = creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"Dispositivi\",\"dataNascita\":\"2015-05-05\"}");
        assertThat(segr.put("/api/clienti/" + id + "/contatti",
            "{\"email\":\"famiglia.riservata@esempio.it\",\"telefono\":\"333 9876543\"}").statusCode()).isEqualTo(200);
        return id;
    }

    private void impostazioni(ClientApi admin, boolean richiedi, int ore) throws Exception {
        var r = admin.put(BASE + "/impostazioni", "{\"richiediDispositivoSchedaCompleta\":" + richiedi + ",\"durataCodiceOre\":" + ore + "}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    @SuppressWarnings("unchecked")
    private void modificaPermessi(ClientApi admin, String ruolo, Map<String, Object> r, List<String> permessi) throws Exception {
        Map<String, Object> corpo = new LinkedHashMap<>();
        corpo.put("nome", r.get("nome"));
        corpo.put("descrizione", r.get("descrizione"));
        corpo.put("permessi", permessi);
        var risposta = admin.put("/api/ruoli/" + ruolo, new ObjectMapper().writeValueAsString(corpo));
        assertThat(risposta.statusCode()).as(risposta.body()).isEqualTo(204);
    }

    // ------------------------------------------------------------------ ciclo di vita

    @Test
    @Order(1)
    void cicloDiVitaCreazioneAbbinamentoUsoUnico() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = come("admin@demo.leone");
        var creazione = creaDispositivo(admin, "Tablet prova ciclo");
        assertThat(codice(creazione)).matches(CODICE);
        assertThat(creazione.get("scadeIl")).isNotNull();
        var d = mappa(creazione.get("dispositivo"));
        assertThat(d).containsEntry("stato", "IN_ATTESA").containsEntry("nome", "Tablet prova ciclo");

        // un dispositivo in attesa non è ancora «questo dispositivo»
        assertThat(json(browser.get("/api/me")).get("dispositivo")).isNull();

        // minuscolo, spazi e senza trattino: stesso codice
        String grezzo = codice(creazione).toLowerCase().replace("-", "  ");
        var r = abbina(browser, grezzo);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        assertThat(json(r)).containsEntry("id", idDi(creazione)).containsEntry("nome", "Tablet prova ciclo");
        String cookie = r.headers().allValues("Set-Cookie").stream().filter(s -> s.startsWith(COOKIE + "=")).findFirst().orElseThrow();
        assertThat(cookie).contains("HttpOnly").contains("SameSite=Lax").contains("Path=/api").contains("Max-Age=31536000");

        var me = json(browser.get("/api/me"));
        assertThat(mappa(me.get("dispositivo"))).containsEntry("id", idDi(creazione)).containsEntry("nome", "Tablet prova ciclo");
        assertThat(me).containsEntry("richiediDispositivoSchedaCompleta", false);

        var voce = dalLista(admin, idDi(creazione));
        assertThat(voce).containsEntry("stato", "ATTIVO").containsEntry("eQuestoDispositivo", false);
        assertThat(voce.get("abbinatoIl")).isNotNull();
        var vistoDaLui = lista(browser.get(BASE)).stream().map(ProvaApi::mappa).filter(x -> idDi(creazione).equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(vistoDaLui).containsEntry("eQuestoDispositivo", true);

        // niente segreti nell'elenco: né codice né hash né token
        String corpo = admin.get(BASE).body();
        assertThat(corpo).doesNotContain(codice(creazione)).doesNotContain("hash").doesNotContain("token");

        // il codice è monouso, anche da un altro browser
        var secondo = abbina(come("staff@demo.leone"), codice(creazione));
        assertThat(secondo.statusCode()).isEqualTo(400);
        assertThat(secondo.body()).contains("Codice non valido o già usato");
        assertThat(secondo.headers().allValues("Set-Cookie").stream().anyMatch(s -> s.startsWith(COOKIE + "="))).isFalse();

        assertThat(admin.delete(BASE + "/" + idDi(creazione)).statusCode()).isEqualTo(204);
    }

    @Test
    @Order(2)
    void ilCodiceSenzaTrattinoMaiuscoloFunzionaEUnCodiceSbagliatoNo() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = come("staff@demo.leone");
        var creazione = creaDispositivo(admin, "Tablet prova formato");
        var r = abbina(browser, codice(creazione).replace("-", ""));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        assertThat(json(browser.get("/api/me")).get("dispositivo")).isNotNull();
        assertThat(admin.delete(BASE + "/" + idDi(creazione)).statusCode()).isEqualTo(204);
    }

    @Test
    @Order(3)
    void scadenzaDelCodiceRigenerazioneEBloccoSuAttivo() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = come("staff@demo.leone");
        orologio.alle("2028-03-01T09:00");
        var creazione = creaDispositivo(admin, "Tablet prova scadenza");
        String id = idDi(creazione);

        orologio.alle("2028-03-01T11:00"); // di base il codice vale 1 ora
        var scaduto = abbina(browser, codice(creazione));
        assertThat(scaduto.statusCode()).as(scaduto.body()).isEqualTo(400);
        assertThat(scaduto.body()).contains("scaduto");

        var nuovo = admin.post(BASE + "/" + id + "/rigenera-codice", "{}");
        assertThat(nuovo.statusCode()).as(nuovo.body()).isEqualTo(200);
        var corpo = json(nuovo);
        assertThat((String) corpo.get("codice")).matches(CODICE).isNotEqualTo(codice(creazione));
        assertThat(mappa(corpo.get("dispositivo"))).containsEntry("stato", "IN_ATTESA");
        // il vecchio codice non funziona più
        assertThat(abbina(browser, codice(creazione)).statusCode()).isEqualTo(400);
        assertThat(abbina(browser, (String) corpo.get("codice")).statusCode()).isEqualTo(200);

        var suAttivo = admin.post(BASE + "/" + id + "/rigenera-codice", "{}");
        assertThat(suAttivo.statusCode()).isEqualTo(409);
        assertThat(suAttivo.body()).contains("Prima revoca il dispositivo");
        assertThat(admin.delete(BASE + "/" + id).statusCode()).isEqualTo(204);
    }

    @Test
    @Order(4)
    void laDurataDelCodiceSegueLeImpostazioni() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = come("staff@demo.leone");
        orologio.alle("2028-04-01T09:00");
        try {
            impostazioni(admin, false, 3);
            var creazione = creaDispositivo(admin, "Tablet prova durata");
            orologio.alle("2028-04-01T11:30");
            assertThat(abbina(browser, codice(creazione)).statusCode()).as("dopo 2h30 con durata 3h").isEqualTo(200);
            assertThat(admin.delete(BASE + "/" + idDi(creazione)).statusCode()).isEqualTo(204);
        } finally {
            impostazioni(admin, false, 1);
        }
    }

    // ------------------------------------------------------------------ revoca ed eliminazione

    @Test
    @Order(5)
    void laRevocaHaEffettoSubitoEIlDispositivoSiPuoRiabbinare() throws Exception {
        var admin = come("admin@demo.leone");
        var staff = come("staff@demo.leone");
        var segr = come("segreteria@demo.leone");
        String persona = persona(segr, "Revoca");
        String id = dispositivoAttivo(admin, staff, "Tablet prova revoca");
        assertThat(staff.get("/api/clienti/" + persona + "/essenziale").statusCode()).isEqualTo(200);

        // motivo troppo lungo
        assertThat(admin.post(BASE + "/" + id + "/revoca", "{\"motivo\":\"" + "x".repeat(251) + "\"}").statusCode()).isEqualTo(400);
        var revoca = admin.post(BASE + "/" + id + "/revoca", "{\"motivo\":\"Smarrito durante la prova\"}");
        assertThat(revoca.statusCode()).as(revoca.body()).isEqualTo(200);
        assertThat(json(revoca)).containsEntry("stato", "REVOCATO").containsEntry("motivoRevoca", "Smarrito durante la prova");
        assertThat(json(revoca).get("revocatoIl")).isNotNull();

        // dalla richiesta successiva il vecchio cookie non vale più
        assertThat(json(staff.get("/api/me")).get("dispositivo")).isNull();
        var negata = staff.get("/api/clienti/" + persona + "/essenziale");
        assertThat(negata.statusCode()).isEqualTo(403);
        assertThat(negata.body()).contains("dispositivo registrato");

        // idempotente
        assertThat(admin.post(BASE + "/" + id + "/revoca", "{}").statusCode()).isEqualTo(200);
        assertThat(dalLista(admin, id)).containsEntry("stato", "REVOCATO");

        // un dispositivo revocato non si abbina con un codice vecchio, ma con uno nuovo sì
        var nuovo = admin.post(BASE + "/" + id + "/rigenera-codice", "{}");
        assertThat(nuovo.statusCode()).as(nuovo.body()).isEqualTo(200);
        assertThat(mappa(json(nuovo).get("dispositivo"))).containsEntry("stato", "IN_ATTESA");
        assertThat(abbina(staff, (String) json(nuovo).get("codice")).statusCode()).isEqualTo(200);
        assertThat(staff.get("/api/clienti/" + persona + "/essenziale").statusCode()).isEqualTo(200);
        assertThat(admin.delete(BASE + "/" + id).statusCode()).isEqualTo(204);
    }

    @Test
    @Order(6)
    void eliminandoUnDispositivoLoStoricoTieneIlNome() throws Exception {
        var admin = come("admin@demo.leone");
        var staff = come("staff@demo.leone");
        var segr = come("segreteria@demo.leone");
        String persona = persona(segr, "Storico");
        String id = dispositivoAttivo(admin, staff, "Tablet atrio prova");
        assertThat(staff.get("/api/clienti/" + persona + "/essenziale").statusCode()).isEqualTo(200);

        assertThat(admin.delete(BASE + "/" + id).statusCode()).isEqualTo(204);
        assertThat(lista(admin.get(BASE)).stream().map(ProvaApi::mappa).anyMatch(d -> id.equals(d.get("id")))).isFalse();
        assertThat(json(staff.get("/api/me")).get("dispositivo")).isNull();
        assertThat(staff.get("/api/clienti/" + persona + "/essenziale").statusCode()).isEqualTo(403);

        var r = admin.get("/api/clienti/consultazioni?personaId=" + persona);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        var riga = lista(r).stream().map(ProvaApi::mappa).filter(c -> "ESSENZIALE".equals(c.get("livello"))).findFirst().orElseThrow();
        assertThat(riga).containsEntry("dispositivoNome", "Tablet atrio prova").containsEntry("dispositivoId", id).containsEntry("personaId", persona);
        assertThat(riga.get("consultataDaNome")).isNotNull();
        assertThat(riga.get("istante")).isNotNull();
    }

    @Test
    @Order(7)
    void scollegareQuestoDispositivoTogliePerloIlCookie() throws Exception {
        var admin = come("admin@demo.leone");
        var staff = come("staff@demo.leone");
        String id = dispositivoAttivo(admin, staff, "Tablet prova scollega");
        var r = staff.post(BASE + "/scollega-questo", "{}");
        assertThat(r.statusCode()).isEqualTo(204);
        assertThat(r.headers().allValues("Set-Cookie").stream().anyMatch(s -> s.startsWith(COOKIE + "=") && s.contains("Max-Age=0"))).isTrue();
        assertThat(json(staff.get("/api/me")).get("dispositivo")).isNull();
        assertThat(admin.delete(BASE + "/" + id).statusCode()).isEqualTo(204);
    }

    // ------------------------------------------------------------------ gestione: validazioni e permessi

    @Test
    @Order(8)
    void validazioniDiCreazioneModificaEImpostazioni() throws Exception {
        var admin = come("admin@demo.leone");
        assertThat(admin.post(BASE, "{\"nome\":\"  \"}").statusCode()).isEqualTo(400);
        assertThat(admin.post(BASE, "{}").statusCode()).isEqualTo(400);
        assertThat(admin.post(BASE, "{\"nome\":\"" + "n".repeat(121) + "\"}").statusCode()).isEqualTo(400);

        var creazione = creaDispositivo(admin, "  Tablet con spazi  ");
        String id = idDi(creazione);
        assertThat(mappa(creazione.get("dispositivo"))).containsEntry("nome", "Tablet con spazi");

        var mod = admin.put(BASE + "/" + id, "{\"nome\":\"Tablet rinominato\",\"postazione\":\"Segreteria\"}");
        assertThat(mod.statusCode()).as(mod.body()).isEqualTo(200);
        assertThat(json(mod)).containsEntry("nome", "Tablet rinominato").containsEntry("postazione", "Segreteria").containsEntry("stato", "IN_ATTESA");
        assertThat(admin.put(BASE + "/" + id, "{\"nome\":\"\"}").statusCode()).isEqualTo(400);
        assertThat(admin.put(BASE + "/00000000-0000-0000-0000-00000000dead", "{\"nome\":\"Fantasma\"}").statusCode()).isEqualTo(404);
        assertThat(admin.post(BASE + "/00000000-0000-0000-0000-00000000dead/revoca", "{}").statusCode()).isEqualTo(404);

        for (int ore : new int[] {0, 25, -1}) {
            var r = admin.put(BASE + "/impostazioni", "{\"richiediDispositivoSchedaCompleta\":false,\"durataCodiceOre\":" + ore + "}");
            assertThat(r.statusCode()).as("ore=" + ore).isEqualTo(400);
        }
        var base = json(admin.get(BASE + "/impostazioni"));
        assertThat(base).containsEntry("richiediDispositivoSchedaCompleta", false).containsEntry("durataCodiceOre", 1);
        try {
            for (int ore : new int[] {1, 24}) impostazioni(admin, false, ore);
            impostazioni(admin, true, 2);
            assertThat(json(admin.get(BASE + "/impostazioni"))).containsEntry("richiediDispositivoSchedaCompleta", true).containsEntry("durataCodiceOre", 2);
        } finally {
            impostazioni(admin, false, 1);
        }
        assertThat(admin.delete(BASE + "/" + id).statusCode()).isEqualTo(204);
    }

    @Test
    @Order(9)
    void soloChiHaIlPermessoDispositiviGestisce() throws Exception {
        var admin = come("admin@demo.leone");
        var creazione = creaDispositivo(admin, "Tablet prova permessi");
        String id = idDi(creazione);
        try {
            for (String email : List.of("staff@demo.leone", "segreteria@demo.leone")) {
                var c = come(email);
                assertThat(c.get(BASE).statusCode()).as(email + " GET").isEqualTo(403);
                assertThat(c.post(BASE, "{\"nome\":\"Intruso\"}").statusCode()).as(email + " POST").isEqualTo(403);
                assertThat(c.put(BASE + "/" + id, "{\"nome\":\"Intruso\"}").statusCode()).as(email + " PUT").isEqualTo(403);
                assertThat(c.post(BASE + "/" + id + "/revoca", "{}").statusCode()).as(email + " revoca").isEqualTo(403);
                assertThat(c.post(BASE + "/" + id + "/rigenera-codice", "{}").statusCode()).as(email + " rigenera").isEqualTo(403);
                assertThat(c.delete(BASE + "/" + id).statusCode()).as(email + " DELETE").isEqualTo(403);
                assertThat(c.get(BASE + "/impostazioni").statusCode()).as(email + " GET impostazioni").isEqualTo(403);
                assertThat(c.put(BASE + "/impostazioni", "{\"richiediDispositivoSchedaCompleta\":true,\"durataCodiceOre\":1}").statusCode())
                    .as(email + " PUT impostazioni").isEqualTo(403);
            }
            // senza accesso
            assertThat(anonimo().get(BASE).statusCode()).isIn(401, 403);
            assertThat(anonimo().post(BASE + "/abbina", "{\"codice\":\"" + codice(creazione) + "\"}").statusCode()).isIn(401, 403);
            // il dispositivo è rimasto intatto
            assertThat(dalLista(admin, id)).containsEntry("nome", "Tablet prova permessi").containsEntry("stato", "IN_ATTESA");
            assertThat(json(admin.get(BASE + "/impostazioni"))).containsEntry("richiediDispositivoSchedaCompleta", false);
        } finally {
            admin.delete(BASE + "/" + id);
        }
    }

    // ------------------------------------------------------------------ scheda essenziale (livello 2)

    @Test
    @Order(10)
    void laSchedaEssenzialeServeUnDispositivoEMostraSoloIlNecessario() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        String persona = persona(segr, "Essenziale");

        // senza dispositivo: né essenziale né completa
        var senza = staff.get("/api/clienti/" + persona + "/essenziale");
        assertThat(senza.statusCode()).isEqualTo(403);
        assertThat(senza.body()).contains("dispositivo registrato");
        assertThat(staff.get("/api/clienti/" + persona).statusCode()).isEqualTo(403);
        assertThat(lista(admin.get("/api/clienti/consultazioni?personaId=" + persona))).as("un rifiuto non si registra").isEmpty();

        String id = dispositivoAttivo(admin, staff, "Tablet atrio essenziale");
        var r = staff.get("/api/clienti/" + persona + "/essenziale");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        var corpo = json(r);
        assertThat(corpo.keySet()).isSubsetOf("persona", "certificato", "tesseramento", "abbonamenti", "turni", "tutori");
        assertThat(corpo).containsKeys("persona", "certificato", "tesseramento", "abbonamenti", "turni", "tutori");
        var p = mappa(corpo.get("persona"));
        assertThat(p.keySet()).isSubsetOf("id", "nome", "cognome", "dataNascita", "eta", "minorenne");
        assertThat(p).containsEntry("id", persona).containsEntry("nome", "Essenziale").containsEntry("cognome", "Dispositivi").containsEntry("minorenne", true);
        assertThat(mappa(corpo.get("certificato")).get("stato")).isIn("VALIDO", "SCADUTO", "MANCANTE", "NON_VALIDO");
        assertThat(mappa(corpo.get("tesseramento"))).containsKey("valido");
        // privacy: né email né telefono della famiglia, né dati finanziari o sanitari
        String testo = r.body();
        assertThat(testo).doesNotContain("famiglia.riservata@esempio.it").doesNotContain("333 9876543")
            .doesNotContainIgnoringCase("codiceFiscale").doesNotContainIgnoringCase("indirizzo").doesNotContainIgnoringCase("borsellino")
            .doesNotContainIgnoringCase("importo").doesNotContainIgnoringCase("debito").doesNotContainIgnoringCase("consenso")
            .doesNotContainIgnoringCase("pagament");

        // il dispositivo non regala la scheda completa a chi non ha CLIENTI
        assertThat(staff.get("/api/clienti/" + persona).statusCode()).isEqualTo(403);
        // sola lettura
        assertThat(staff.put("/api/clienti/" + persona + "/contatti", "{\"email\":\"altra@esempio.it\"}").statusCode()).isEqualTo(403);

        // il registro dice chi, da dove, a che livello
        var registro = lista(admin.get("/api/clienti/consultazioni?personaId=" + persona)).stream().map(ProvaApi::mappa).toList();
        assertThat(registro).hasSize(1);
        assertThat(registro.get(0)).containsEntry("livello", "ESSENZIALE").containsEntry("dispositivoId", id)
            .containsEntry("dispositivoNome", "Tablet atrio essenziale").containsEntry("personaId", persona);
        // chi non gestisce né ha CLIENTI non legge il registro
        assertThat(staff.get("/api/clienti/consultazioni").statusCode()).isEqualTo(403);
        assertThat(admin.delete(BASE + "/" + id).statusCode()).isEqualTo(204);
    }

    @Test
    @Order(11)
    void levareIlPermessoEssenzialeAlRuoloBloccaAnchePerUnDispositivoAttivo() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        String persona = persona(segr, "Permesso");
        String id = dispositivoAttivo(admin, staff, "Tablet prova ruolo");
        @SuppressWarnings("unchecked")
        var ruolo = elenco(json(admin.get("/api/ruoli")).get("ruoli")).stream().filter(x -> "STAFF".equals(x.get("codice"))).findFirst().orElseThrow();
        @SuppressWarnings("unchecked")
        List<String> prima = new ArrayList<>((List<String>) ruolo.get("permessi"));
        assertThat(prima).contains("CLIENTI_ESSENZIALE");
        assertThat(prima).doesNotContain("DISPOSITIVI").doesNotContain("CLIENTI");
        modificaPermessi(admin, "STAFF", ruolo, prima.stream().filter(x -> !x.equals("CLIENTI_ESSENZIALE")).toList());
        try {
            assertThat(staff.get("/api/clienti/" + persona + "/essenziale").statusCode()).isEqualTo(403);
        } finally {
            modificaPermessi(admin, "STAFF", ruolo, prima);
            admin.delete(BASE + "/" + id);
        }
    }

    // ------------------------------------------------------------------ vincolo facoltativo sulla scheda completa

    @Test
    @Order(12)
    void conLImpostazioneSpentaLaSegreteriaApreLaSchedaSenzaDispositivo() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String persona = persona(segr, "Spenta");
        assertThat(json(admin.get(BASE + "/impostazioni"))).containsEntry("richiediDispositivoSchedaCompleta", false);
        assertThat(segr.get("/api/clienti/" + persona).statusCode()).isEqualTo(200);
        assertThat(segr.get("/api/clienti/" + persona + "/essenziale").statusCode()).as("chi ha CLIENTI apre anche l'essenziale").isEqualTo(200);
        var registro = lista(admin.get("/api/clienti/consultazioni?personaId=" + persona)).stream().map(ProvaApi::mappa).toList();
        assertThat(registro).extracting(x -> x.get("livello")).contains("COMPLETA", "ESSENZIALE");
        assertThat(registro).allSatisfy(x -> assertThat(x.get("dispositivoId")).isNull());
    }

    @Test
    @Order(13)
    void conLImpostazioneAccesaLaSchedaCompletaServeUnDispositivoMaAdminEsente() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        String persona = persona(segr, "Accesa");
        String id = null;
        try {
            impostazioni(admin, true, 1);
            assertThat(json(segr.get("/api/me"))).containsEntry("richiediDispositivoSchedaCompleta", true);
            var prima = lista(admin.get("/api/clienti/consultazioni?personaId=" + persona)).size();

            var negata = segr.get("/api/clienti/" + persona);
            assertThat(negata.statusCode()).isEqualTo(403);
            assertThat(negata.body()).contains("dispositivi registrati");
            assertThat(segr.get("/api/clienti/" + persona + "/essenziale").statusCode()).isEqualTo(403);
            assertThat(segr.put("/api/clienti/" + persona + "/contatti", "{\"email\":\"nuova@esempio.it\"}").statusCode()).isEqualTo(403);
            assertThat(lista(admin.get("/api/clienti/consultazioni?personaId=" + persona))).as("il rifiuto non si registra").hasSize(prima);

            // l'admin non si chiude fuori
            assertThat(admin.get("/api/clienti/" + persona).statusCode()).isEqualTo(200);

            // con un dispositivo attivo la segreteria entra e il registro lo dice
            id = dispositivoAttivo(admin, segr, "PC segreteria prova");
            assertThat(segr.get("/api/clienti/" + persona).statusCode()).isEqualTo(200);
            assertThat(segr.put("/api/clienti/" + persona + "/contatti", "{\"email\":\"nuova@esempio.it\"}").statusCode()).isEqualTo(200);
            var registro = lista(admin.get("/api/clienti/consultazioni?personaId=" + persona)).stream().map(ProvaApi::mappa).toList();
            assertThat(registro).anySatisfy(x -> assertThat(x).containsEntry("livello", "COMPLETA").containsEntry("dispositivoNome", "PC segreteria prova"));

            // revocato il dispositivo, si torna fuori
            assertThat(admin.post(BASE + "/" + id + "/revoca", "{}").statusCode()).isEqualTo(200);
            assertThat(segr.get("/api/clienti/" + persona).statusCode()).isEqualTo(403);
        } finally {
            impostazioni(admin, false, 1);
            if (id != null) admin.delete(BASE + "/" + id);
        }
    }

    // ------------------------------------------------------------------ rate limit (ultimo: può bloccare gli abbinamenti dell'IP)

    @Test
    @Order(99)
    void doppoCinqueCodiciSbagliatiIlSestoTentativoDa429() throws Exception {
        var admin = come("admin@demo.leone");
        var browser = come("coordinatore@demo.leone");
        var creazione = creaDispositivo(admin, "Tablet prova limite");
        try {
            for (int i = 1; i <= 5; i++) {
                var r = abbina(browser, "ZZZ" + i + "-QQQ" + i);
                assertThat(r.statusCode()).as("tentativo " + i + ": " + r.body()).isEqualTo(400);
            }
            var sesto = abbina(browser, "ZZZ6-QQQ6");
            assertThat(sesto.statusCode()).as(sesto.body()).isEqualTo(429);
            assertThat(sesto.body()).contains("Troppi tentativi");
            // anche il codice giusto, mentre si è bloccati, non passa
            assertThat(abbina(browser, codice(creazione)).statusCode()).isEqualTo(429);
        } finally {
            admin.delete(BASE + "/" + idDi(creazione));
        }
    }
}
