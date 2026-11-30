package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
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

    @LocalServerPort
    protected int porta;

    @Autowired
    protected AmbienteDiProva.OrologioDiProva orologio;

    @AfterEach
    void tempoVero() {
        orologio.vero();
    }

    /** Un client nuovo, già entrato con l'account demo indicato. */
    protected ClientApi come(String email) throws Exception {
        return come(email, PASSWORD_DEMO);
    }

    protected ClientApi come(String email, String password) throws Exception {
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
}
