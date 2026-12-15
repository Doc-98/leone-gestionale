package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.json.JsonParserFactory;
import org.springframework.boot.test.web.server.LocalServerPort;

/**
 * La base dei test che parlano con le API: entra con gli account demo, legge il JSON delle risposte, crea risorse.
 * Dopo ogni test l'orologio torna all'ora vera, così un test che ferma il tempo non sposta quelli dopo.
 */
@TestGestionale
abstract class ProvaApi {

    static final String PASSWORD_DEMO = "demo1234";
    static final ZoneId ROMA = ZoneId.of("Europe/Rome");
    static final ObjectMapper OM = new ObjectMapper();

    @FunctionalInterface
    protected interface Prova {
        void esegui() throws Exception;
    }

    /**
     * Sessioni riutilizzate per gli account demo (chiave {@code porta|email}): i permessi si rileggono dal database a
     * ogni richiesta e {@link ClientApi#dallaCassa} è immutabile, quindi riusare la sessione evita oltre 1.000 login
     * BCrypt ripetuti nella suite senza alterare l'isolamento tra i test.
     */
    private static final ConcurrentHashMap<String, ClientApi> SESSIONI_DEMO = new ConcurrentHashMap<>();

    @LocalServerPort
    protected int porta;

    @Autowired
    protected AmbienteDiProva.OrologioDiProva orologio;

    @AfterEach
    void tempoVero() {
        orologio.vero();
    }

    /** Un client già entrato con l'account demo indicato (sessione riusata con cookie jar isolato per ogni chiamata). */
    protected ClientApi come(String email) throws Exception {
        String chiave = porta + "|" + email.toLowerCase(Locale.ROOT);
        ClientApi modello = SESSIONI_DEMO.get(chiave);
        if (modello == null) {
            ClientApi creato = comeNuovo(email, PASSWORD_DEMO);
            ClientApi precedente = SESSIONI_DEMO.putIfAbsent(chiave, creato);
            modello = precedente != null ? precedente : creato;
        }
        return modello.copia();
    }

    protected ClientApi come(String email, String password) throws Exception {
        if (PASSWORD_DEMO.equals(password)) return come(email);
        return comeNuovo(email, password);
    }

    /** Un client nuovo che esegue sempre un login vero (per test su password, disattivazione o logout). */
    protected ClientApi comeNuovo(String email, String password) throws Exception {
        var c = new ClientApi(porta);
        var r = c.login(email, password);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return c;
    }

    /** Un client senza accesso. */
    protected ClientApi anonimo() {
        return new ClientApi(porta);
    }

    /** POST che deve creare (201): la risorsa creata. */
    protected static Map<String, Object> crea(ClientApi c, String path, String corpo) throws Exception {
        var r = c.post(path, corpo);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return json(r);
    }

    /** POST che deve creare (201): l'id della risorsa creata. */
    protected static String creaId(ClientApi c, String path, String corpo) throws Exception {
        return (String) crea(c, path, corpo).get("id");
    }

    /** L'id del metodo di pagamento con quel nome (es. «Contanti», «Borsellino»). */
    protected static String metodoPagamento(ClientApi c, String nome) throws Exception {
        return (String) lista(c.get("/api/pagamenti/metodi")).stream().map(ProvaApi::mappa)
            .filter(m -> nome.equals(m.get("nome"))).findFirst().orElseThrow().get("id");
    }

    /** Il corpo di un annullo con la prima voce senza testo dell'ambito (es. «PAGAMENTO», «ADDEBITO», «RICEVUTA»): {@code {motivoId}}. */
    protected static String annullo(ClientApi c, String ambito) throws Exception {
        return "{\"motivoId\":\"" + voceSenzaTesto(c, ambito) + "\"}";
    }

    /** Il corpo di un annullo con la voce «Altro» dell'ambito e il suo testo: {@code {motivoId, testo}}. */
    protected static String annulloAltro(ClientApi c, String ambito, String testo) throws Exception {
        var r = c.get("/api/annullamenti/motivi?ambito=" + ambito);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        String id = (String) lista(r).stream().map(ProvaApi::mappa).filter(v -> Boolean.TRUE.equals(v.get("conTesto"))).findFirst().orElseThrow().get("id");
        return "{\"motivoId\":\"" + id + "\",\"testo\":\"" + testo + "\"}";
    }

    /** Come {@link #annullo}, per la ricevuta, con «rifai». */
    protected static String annulloRicevuta(ClientApi c, boolean rifai) throws Exception {
        return "{\"motivoId\":\"" + voceSenzaTesto(c, "RICEVUTA") + "\",\"rifai\":" + rifai + "}";
    }

    /** L'id della prima voce attiva dell'ambito che non chiede il testo. */
    protected static String voceSenzaTesto(ClientApi c, String ambito) throws Exception {
        var r = c.get("/api/annullamenti/motivi?ambito=" + ambito);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return (String) lista(r).stream().map(ProvaApi::mappa).filter(v -> Boolean.FALSE.equals(v.get("conTesto"))).findFirst().orElseThrow().get("id");
    }

    /** Un corpo di annullo ben formato per chi non ha il permesso (non può leggere le voci): deve dare 403 prima di tutto. */
    protected static final String ANNULLO_SENZA_PERMESSO = "{\"motivoId\":\"00000000-0000-0000-0000-000000000000\"}";

    protected static Map<String, Object> json(HttpResponse<String> r) {
        return JsonParserFactory.getJsonParser().parseMap(r.body());
    }

    protected static List<Object> lista(HttpResponse<String> r) {
        return JsonParserFactory.getJsonParser().parseList(r.body());
    }

    @SuppressWarnings("unchecked")
    /** Un messaggio di blocco: 409 con due righe separate da \n e il «:» nell'attacco della prima (design system, «Messaggi di blocco»). */
    protected static void assertBloccoADueRighe(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(409);
        String[] righe = String.valueOf(json(r).get("detail")).split("\n");
        assertThat(righe).as(r.body()).hasSize(2);
        assertThat(righe[0]).contains(":");
        assertThat(righe[0].indexOf(':')).as("l'attacco non è vuoto").isGreaterThan(0);
        assertThat(righe[1]).isNotBlank();
    }

    protected static Map<String, Object> mappa(Object o) {
        return (Map<String, Object>) o;
    }

    /** Un elenco di oggetti dentro una risposta (es. gli addebiti di un conto). */
    @SuppressWarnings("unchecked")
    protected static List<Map<String, Object>> elenco(Object o) {
        return (List<Map<String, Object>>) o;
    }

    protected static String sfx() {
        return UUID.randomUUID().toString().substring(0, 6);
    }

    protected static LocalDate oggi() {
        return LocalDate.now(ROMA);
    }

    protected static String js(Object o) {
        try {
            return OM.writeValueAsString(o);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** Una mappa ordinata da coppie chiave, valore (i valori possono essere null). */
    protected static Map<String, Object> m(Object... kv) {
        Map<String, Object> r = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) r.put((String) kv[i], kv[i + 1]);
        return r;
    }

    protected static List<Map<String, Object>> mappe(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return lista(r).stream().map(ProvaApi::mappa).toList();
    }

    protected static Map<String, Object> ok(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    protected static Map<String, Object> creato(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return json(r);
    }

    /** Errore con stato, codice opzionale e messaggio su due righe con attacco prima dei due punti. */
    protected static void assertErrore(HttpResponse<String> r, int stato, String codice) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(stato);
        if (codice != null) assertThat(json(r)).as(r.body()).containsEntry("codice", codice);
        String[] righe = String.valueOf(json(r).get("detail")).split("\n");
        assertThat(righe).as(r.body()).hasSize(2);
        assertThat(righe[0].indexOf(':')).as("l'attacco non è vuoto: " + r.body()).isGreaterThan(0);
        assertThat(righe[1]).as(r.body()).isNotBlank();
    }

    protected static void assert403(HttpResponse<?> r) {
        assertThat(r.statusCode()).as(String.valueOf(r.body())).isEqualTo(403);
    }

    protected static void assertDate(Object valore, LocalDate atteso) {
        assertThat(String.valueOf(valore)).startsWith(atteso.toString());
    }

    /** Toglie un permesso a un ruolo passando dall'API dei ruoli, esegue e alla fine lo rimette. */
    @SuppressWarnings("unchecked")
    protected static void senzaPermesso(ClientApi admin, String ruolo, String permesso, Prova p) throws Exception {
        var r = elenco(json(admin.get("/api/ruoli")).get("ruoli")).stream()
            .filter(x -> ruolo.equals(x.get("codice")))
            .findFirst().orElseThrow();
        List<String> prima = new ArrayList<>((List<String>) r.get("permessi"));
        assertThat(prima).as("«" + ruolo + "» deve avere «" + permesso + "» di partenza").contains(permesso);
        impostaPermessi(admin, ruolo, r, prima.stream().filter(x -> !x.equals(permesso)).toList());
        try {
            p.esegui();
        } finally {
            impostaPermessi(admin, ruolo, r, prima);
        }
    }

    protected static void impostaPermessi(ClientApi admin, String ruolo, Map<String, Object> r, List<String> permessi) throws Exception {
        var risposta = admin.put("/api/ruoli/" + ruolo, js(m("nome", r.get("nome"), "descrizione", r.get("descrizione"), "permessi", permessi)));
        assertThat(risposta.statusCode()).as(risposta.body()).isEqualTo(204);
    }
}
