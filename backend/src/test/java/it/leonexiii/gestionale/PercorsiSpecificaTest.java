package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Percorsi dei corsi (ADR 0033), scritti dalla specifica (ADR 0033, ADR 0026 «Livelli dei corsi», contratto del brief)
 * e non dall'implementazione: {@code PUT /api/corsi/percorsi} (tutto o niente, stato finale, confluenza, giri, impianto,
 * validazione, permessi, risposta con tutti i corsi) e il 409 {@code LIVELLI_IN_TONDO} dal foglio del corso.
 *
 * Ogni test crea i suoi corsi con nomi unici. I corsi non si cancellano (regola «niente si cancella»): restano
 * innocui, collegati solo tra loro. Il secondo impianto, creato col JdbcTemplate, si toglie a fine test.
 */
@SuppressWarnings("unchecked")
class PercorsiSpecificaTest extends ProvaApi {

    private static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    private static final String SEDE = "00000000-0000-0000-0000-0000000000a1";
    private static final String DISCIPLINA = "00000000-0000-0000-0000-0000000000d1";
    private static final String PERCORSI = "/api/corsi/percorsi";

    @Autowired
    JdbcTemplate db;

    // ── Aiuti ─────────────────────────────────────────────────────────────────────────────────────────────────────

    private static String sfx() {
        return UUID.randomUUID().toString().substring(0, 6);
    }

    private static String nuovoCorso(String nome) {
        return "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"" + nome + "\",\"tipo\":\"SCUOLA_NUOTO\"}";
    }

    private String corso(ClientApi c, String nome) throws Exception {
        return creaId(c, "/api/corsi", nuovoCorso(nome));
    }

    private static String voce(String corso, String successivo) {
        return "{\"corsoId\":\"" + corso + "\",\"successivoId\":" + (successivo == null ? "null" : "\"" + successivo + "\"") + "}";
    }

    private static String richiesta(String impianto, String... voci) {
        return "{" + (impianto == null ? "" : "\"impiantoId\":\"" + impianto + "\",")
            + "\"collegamenti\":[" + String.join(",", voci) + "]}";
    }

    /** id del corso -> id del successivo (o null), per tutti i corsi dell'impianto demo, come li dà GET /api/corsi. */
    private Map<String, String> stato(ClientApi c) throws Exception {
        var r = c.get("/api/corsi");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        Map<String, String> m = new HashMap<>();
        for (Object o : lista(r)) {
            var corso = mappa(o);
            if (IMPIANTO.equals(corso.get("impiantoId"))) m.put((String) corso.get("id"), (String) corso.get("livelloSuccessivoId"));
        }
        return m;
    }

    private static Map<String, String> coppie(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        Map<String, String> m = new HashMap<>();
        for (Object o : (List<Object>) json(r).get("collegamenti")) {
            var v = mappa(o);
            m.put((String) v.get("corsoId"), (String) v.get("successivoId"));
        }
        return m;
    }

    private static void assertErrore400DueRighe(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(400);
        String[] righe = String.valueOf(json(r).get("detail")).split("\n");
        assertThat(righe).as(r.body()).hasSize(2);
        assertThat(righe[0]).contains(":");
        assertThat(righe[1]).isNotBlank();
    }

    private static void assertInTondo(HttpResponse<String> r, String... nomi) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(409);
        var corpo = json(r);
        assertThat(corpo).containsEntry("codice", "LIVELLI_IN_TONDO");
        String[] righe = String.valueOf(corpo.get("detail")).split("\n");
        assertThat(righe).as(r.body()).hasSize(2);
        assertThat(righe[0]).contains("in tondo");
        assertThat(righe[1]).isNotBlank();
        for (String n : nomi) assertThat(righe[0]).contains("«" + n + "»");
    }

    // ── Riordino, confluenza ──────────────────────────────────────────────────────────────────────────────────

    @Test
    void riordinoDiUnaCatenaConTreCoppieInUnaRichiesta() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String d = corso(coord, "Rio D " + s), c = corso(coord, "Rio C " + s), b = corso(coord, "Rio B " + s), a = corso(coord, "Rio A " + s);
        // A→B→C→D
        assertThat(coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, b), voce(b, c), voce(c, d))).statusCode()).isEqualTo(200);
        var prima = stato(coord);
        assertThat(prima).containsEntry(a, b).containsEntry(b, c).containsEntry(c, d);
        assertThat(prima.get(d)).isNull();

        // A→C→B→D: A→C, C→B, B→D
        var r = coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, c), voce(c, b), voce(b, d)));
        var risposta = coppie(r);
        assertThat(risposta).containsEntry(a, c).containsEntry(c, b).containsEntry(b, d);
        assertThat(risposta.get(d)).isNull();
        var dopo = stato(coord);
        assertThat(dopo).containsEntry(a, c).containsEntry(c, b).containsEntry(b, d);
        assertThat(dopo.get(d)).isNull();
    }

    @Test
    void laConfluenzaEPermessa() throws Exception {
        var coord = come("segreteria@demo.leone");
        String s = sfx();
        String x = corso(coord, "Conf X " + s), y = corso(coord, "Conf Y " + s), z = corso(coord, "Conf Z " + s);
        var r = coord.put(PERCORSI, richiesta(IMPIANTO, voce(x, z), voce(y, z)));
        assertThat(coppie(r)).containsEntry(x, z).containsEntry(y, z);
        assertThat(stato(coord)).containsEntry(x, z).containsEntry(y, z);
    }

    @Test
    void cambianoSoloICorsiElencatiEUnCollegamentoSiToglieConNull() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Sol A " + s), b = corso(coord, "Sol B " + s), c = corso(coord, "Sol C " + s), d = corso(coord, "Sol D " + s);
        assertThat(coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, b), voce(c, d))).statusCode()).isEqualTo(200);
        // si tocca solo A: C→D non cambia
        assertThat(coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, null))).statusCode()).isEqualTo(200);
        var st = stato(coord);
        assertThat(st.get(a)).isNull();
        assertThat(st).containsEntry(c, d);
    }

    // ── Giri ──────────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    void giroDiDueCorsiRifiutatoENienteSalvatoNemmenoLeCoppieValide() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Giro2 A " + s), b = corso(coord, "Giro2 B " + s), e = corso(coord, "Giro2 E " + s), f = corso(coord, "Giro2 F " + s);
        assertThat(coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, b))).statusCode()).isEqualTo(200);

        // B→A chiude il giro; E→F è valida ma non deve restare
        var r = coord.put(PERCORSI, richiesta(IMPIANTO, voce(e, f), voce(b, a)));
        assertInTondo(r, "Giro2 A " + s, "Giro2 B " + s);
        var st = stato(coord);
        assertThat(st.get(e)).as("coppia valida della stessa richiesta non salvata").isNull();
        assertThat(st).containsEntry(a, b);
        assertThat(st.get(b)).isNull();
    }

    @Test
    void giroDiTreCorsiRifiutatoENienteSalvato() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Giro3 A " + s), b = corso(coord, "Giro3 B " + s), c = corso(coord, "Giro3 C " + s), e = corso(coord, "Giro3 E " + s), f = corso(coord, "Giro3 F " + s);
        // A→B, B→C ; C→A chiude un giro di tre
        assertThat(coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, b), voce(b, c))).statusCode()).isEqualTo(200);
        var r = coord.put(PERCORSI, richiesta(IMPIANTO, voce(c, a), voce(e, f)));
        assertInTondo(r, "Giro3 A " + s, "Giro3 B " + s, "Giro3 C " + s);
        var st = stato(coord);
        assertThat(st.get(c)).isNull();
        assertThat(st.get(e)).isNull();

        // anche un giro tutto dentro la richiesta
        String p = corso(coord, "Giro3 P " + s), q = corso(coord, "Giro3 Q " + s), t = corso(coord, "Giro3 T " + s);
        var r2 = coord.put(PERCORSI, richiesta(IMPIANTO, voce(p, q), voce(q, t), voce(t, p)));
        assertInTondo(r2, "Giro3 P " + s, "Giro3 Q " + s, "Giro3 T " + s);
        var st2 = stato(coord);
        assertThat(st2.get(p)).isNull();
        assertThat(st2.get(q)).isNull();
        assertThat(st2.get(t)).isNull();
    }

    @Test
    void valeLoStatoFinaleTogliereUnCollegamentoEvitaIlGiro() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Fin A " + s), b = corso(coord, "Fin B " + s), c = corso(coord, "Fin C " + s);
        assertThat(coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, b), voce(b, c))).statusCode()).isEqualTo(200);
        // C→A da sola farebbe un giro (A→B→C→A); insieme a B→null no: resta C→A→B
        var r = coord.put(PERCORSI, richiesta(IMPIANTO, voce(c, a), voce(b, null)));
        assertThat(coppie(r)).containsEntry(c, a).containsEntry(a, b);
        var st = stato(coord);
        assertThat(st).containsEntry(c, a).containsEntry(a, b);
        assertThat(st.get(b)).isNull();
    }

    @Test
    void giroDalFoglioDelCorsoDa409() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String verde = corso(coord, "Foglio Verde " + s);
        String giallo = creaId(coord, "/api/corsi", "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Foglio Giallo " + s
            + "\",\"tipo\":\"SCUOLA_NUOTO\",\"livelloSuccessivoId\":\"" + verde + "\"}");
        // PUT di Verde → Giallo chiude il giro
        var put = coord.put("/api/corsi/" + verde, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Foglio Verde " + s
            + "\",\"tipo\":\"SCUOLA_NUOTO\",\"livelloSuccessivoId\":\"" + giallo + "\"}");
        assertInTondo(put, "Foglio Verde " + s, "Foglio Giallo " + s);
        assertThat(stato(coord).get(verde)).isNull();

        // un corso che indica sé stesso come successivo: 400
        var asé = coord.put("/api/corsi/" + verde, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Foglio Verde " + s
            + "\",\"tipo\":\"SCUOLA_NUOTO\",\"livelloSuccessivoId\":\"" + verde + "\"}");
        assertThat(asé.statusCode()).isEqualTo(400);
    }

    // ── Impianto ──────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    void corsoOSuccessivoDiUnAltroImpiantoDa400() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String mio = corso(coord, "Imp Mio " + s), mio2 = corso(coord, "Imp Mio2 " + s);
        String altroImpianto = UUID.randomUUID().toString();
        String corsoAltro = UUID.randomUUID().toString();
        db.update("insert into impianto (id, sede_id, disciplina_id, nome) values (?::uuid, ?::uuid, ?::uuid, ?)", altroImpianto, SEDE, DISCIPLINA, "Altro impianto " + s);
        db.update("insert into corso (id, impianto_id, nome, tipo) values (?::uuid, ?::uuid, ?, 'SCUOLA_NUOTO')", corsoAltro, altroImpianto, "Estraneo " + s);
        try {
            // successivo di un altro impianto
            var r1 = coord.put(PERCORSI, richiesta(IMPIANTO, voce(mio2, mio), voce(mio, corsoAltro)));
            assertErrore400DueRighe(r1);
            // corso di un altro impianto
            var r2 = coord.put(PERCORSI, richiesta(IMPIANTO, voce(mio2, mio), voce(corsoAltro, mio)));
            assertErrore400DueRighe(r2);
            var st = stato(coord);
            assertThat(st.get(mio2)).as("nulla salvato").isNull();
            assertThat(st.get(mio)).isNull();
            assertThat(db.queryForObject("select livello_successivo_id from corso where id = ?::uuid", String.class, corsoAltro)).isNull();
        } finally {
            db.update("delete from corso where impianto_id = ?::uuid", UUID.fromString(altroImpianto));
            db.update("delete from impianto where id = ?::uuid", UUID.fromString(altroImpianto));
        }
    }

    // ── Richieste non valide ──────────────────────────────────────────────────────────────────────────────────

    @Test
    void richiesteNonValideDanno400ADueRigheENienteSalvato() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Inv A " + s), b = corso(coord, "Inv B " + s), c = corso(coord, "Inv C " + s);

        // corso ripetuto
        assertErrore400DueRighe(coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, b), voce(a, c))));
        // corso uguale al suo successivo
        assertErrore400DueRighe(coord.put(PERCORSI, richiesta(IMPIANTO, voce(b, c), voce(a, a))));
        // corso inesistente
        String fantasma = UUID.randomUUID().toString();
        assertErrore400DueRighe(coord.put(PERCORSI, richiesta(IMPIANTO, voce(b, c), voce(fantasma, a))));
        // successivo inesistente
        assertErrore400DueRighe(coord.put(PERCORSI, richiesta(IMPIANTO, voce(b, c), voce(a, fantasma))));
        // impiantoId mancante
        assertErrore400DueRighe(coord.put(PERCORSI, richiesta(null, voce(a, b))));
        // collegamenti mancanti
        assertErrore400DueRighe(coord.put(PERCORSI, "{\"impiantoId\":\"" + IMPIANTO + "\"}"));

        // 501 voci (tutti id distinti): oltre il limite
        List<String> voci = new ArrayList<>();
        for (int i = 0; i < 501; i++) voci.add(voce(UUID.randomUUID().toString(), null));
        assertErrore400DueRighe(coord.put(PERCORSI, richiesta(IMPIANTO, voci.toArray(String[]::new))));

        var st = stato(coord);
        assertThat(st.get(a)).isNull();
        assertThat(st.get(b)).isNull();
    }

    // ── Permessi ──────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    void senzaModificaDelPianoDa403ENienteSalvato() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var staff = come("staff@demo.leone");
        String s = sfx();
        String a = corso(coord, "Perm A " + s), b = corso(coord, "Perm B " + s);
        assertThat(staff.put(PERCORSI, richiesta(IMPIANTO, voce(a, b))).statusCode()).isEqualTo(403);
        assertThat(stato(coord).get(a)).isNull();
        // anche con una richiesta vuota
        assertThat(staff.put(PERCORSI, richiesta(IMPIANTO)).statusCode()).isEqualTo(403);
        // senza entrare: non autenticato
        assertThat(anonimo().put(PERCORSI, richiesta(IMPIANTO, voce(a, b))).statusCode()).isIn(401, 403);
    }

    @Test
    void ilCoordinatoreELaSegreteriaPossonoSalvare() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String s = sfx();
        String a = corso(coord, "Ok A " + s), b = corso(coord, "Ok B " + s);
        assertThat(segr.put(PERCORSI, richiesta(IMPIANTO, voce(a, b))).statusCode()).isEqualTo(200);
        assertThat(coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, null))).statusCode()).isEqualTo(200);
        assertThat(stato(coord).get(a)).isNull();
    }

    // ── Risposta ──────────────────────────────────────────────────────────────────────────────────────────────

    @Test
    void listaVuotaDa200ConTuttiICorsiDellImpiantoSenzaCambiare() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Vuo A " + s), b = corso(coord, "Vuo B " + s);
        assertThat(coord.put(PERCORSI, richiesta(IMPIANTO, voce(a, b))).statusCode()).isEqualTo(200);
        var prima = stato(coord);
        var r = coord.put(PERCORSI, richiesta(IMPIANTO));
        var risposta = coppie(r);
        assertThat(risposta).isEqualTo(prima);
        assertThat(json(r)).containsEntry("impiantoId", IMPIANTO);
        assertThat(stato(coord)).isEqualTo(prima);
    }

    @Test
    void laRispostaHaTuttiICorsiDellImpiantoAncheSpentiInOrdineDiNome() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String zeta = corso(coord, "Ris Zeta " + s), alfa = corso(coord, "Ris Alfa " + s), spento = corso(coord, "Ris Beta spento " + s);
        var off = coord.put("/api/corsi/" + spento, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Ris Beta spento " + s + "\",\"tipo\":\"SCUOLA_NUOTO\",\"attivo\":false}");
        assertThat(off.statusCode()).as(off.body()).isEqualTo(200);

        var r = coord.put(PERCORSI, richiesta(IMPIANTO, voce(alfa, zeta)));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        var voci = (List<Object>) json(r).get("collegamenti");
        List<String> ids = voci.stream().map(o -> (String) mappa(o).get("corsoId")).toList();
        // tutti i corsi dell'impianto, anche lo spento, e solo quelli
        assertThat(ids).containsExactlyInAnyOrderElementsOf(stato(coord).keySet());
        assertThat(ids).contains(alfa, zeta, spento);
        // ordine di nome: Alfa, Beta spento, Zeta
        assertThat(ids.indexOf(alfa)).isLessThan(ids.indexOf(spento));
        assertThat(ids.indexOf(spento)).isLessThan(ids.indexOf(zeta));
        // i corsi spenti si collegano come gli altri
        assertThat(coord.put(PERCORSI, richiesta(IMPIANTO, voce(spento, alfa))).statusCode()).isEqualTo(200);
        assertThat(stato(coord)).containsEntry(spento, alfa);
    }
}
