package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** Percorsi dei corsi (ADR 0033): più collegamenti «livello successivo» salvati insieme; giri rifiutati dal server (409). */
class PercorsiTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";

    @Autowired
    JdbcTemplate db;

    private static String sfx() {
        return UUID.randomUUID().toString().substring(0, 6);
    }

    private String corso(ClientApi c, String nome) throws Exception {
        return creaId(c, "/api/corsi", "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"" + nome + "\",\"tipo\":\"SCUOLA_NUOTO\"}");
    }

    /** Coppie corso → successivo (null = nessuno) nel corpo della richiesta. */
    private static String corpo(String impianto, String... coppie) {
        List<String> voci = new ArrayList<>();
        for (int i = 0; i < coppie.length; i += 2)
            voci.add("{\"corsoId\":\"" + coppie[i] + "\",\"successivoId\":" + (coppie[i + 1] == null ? "null" : "\"" + coppie[i + 1] + "\"") + "}");
        return "{\"impiantoId\":" + (impianto == null ? "null" : "\"" + impianto + "\"") + ",\"collegamenti\":[" + String.join(",", voci) + "]}";
    }

    private static String detail(HttpResponse<String> r) {
        return String.valueOf(json(r).get("detail"));
    }

    /** Il successivo di ogni corso dell'impianto, da GET /api/corsi. */
    private Map<String, String> stato(ClientApi c) throws Exception {
        Map<String, String> m = new LinkedHashMap<>();
        for (Object o : lista(c.get("/api/corsi"))) {
            var x = mappa(o);
            m.put((String) x.get("id"), (String) x.get("livelloSuccessivoId"));
        }
        return m;
    }

    private static Map<String, String> dalla(Map<String, Object> risposta) {
        Map<String, String> m = new LinkedHashMap<>();
        for (var x : elenco(risposta.get("collegamenti"))) m.put((String) x.get("corsoId"), (String) x.get("successivoId"));
        return m;
    }

    @Test
    void riordinoDiUnaCatenaInUnaRichiesta() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Perc A " + s), b = corso(coord, "Perc B " + s), c = corso(coord, "Perc C " + s), d = corso(coord, "Perc D " + s);
        assertThat(coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, b, b, c, c, d)).statusCode()).isEqualTo(200);
        // sposto C in mezzo tra A e B: A→C, C→B, B→D (tre coppie)
        var r = coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, c, c, b, b, d));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        var risposta = json(r);
        assertThat(risposta).containsEntry("impiantoId", IMPIANTO);
        assertThat(dalla(risposta)).containsEntry(a, c).containsEntry(c, b).containsEntry(b, d).containsEntry(d, null);
        assertThat(stato(coord)).containsEntry(a, c).containsEntry(c, b).containsEntry(b, d);
        // staccare un corso: successivoId null
        assertThat(coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, null)).statusCode()).isEqualTo(200);
        assertThat(stato(coord)).containsEntry(a, null).containsEntry(c, b);
    }

    @Test
    void laConfluenzaEPermessa() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Conf A " + s), b = corso(coord, "Conf B " + s), c = corso(coord, "Conf C " + s);
        var r = coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, c, b, c));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        assertThat(stato(coord)).containsEntry(a, c).containsEntry(b, c);
    }

    @Test
    void ilGiroEUn409ENullaESalvato() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Giro A " + s), b = corso(coord, "Giro B " + s), c = corso(coord, "Giro C " + s), d = corso(coord, "Giro D " + s);
        assertThat(coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, b)).statusCode()).isEqualTo(200);
        // la coppia valida (d→a) è nella stessa richiesta del giro (b→c, c→a→b): non deve restare salvata
        var r = coord.put("/api/corsi/percorsi", corpo(IMPIANTO, d, a, b, c, c, a));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(409);
        assertThat(json(r)).containsEntry("codice", "LIVELLI_IN_TONDO");
        String prima = detail(r).split("\n")[0];
        assertThat(prima).contains("in tondo").contains("«Giro A " + s + "»").contains("«Giro B " + s + "»").contains("«Giro C " + s + "»");
        assertThat(detail(r)).contains("\n");
        assertThat(stato(coord)).containsEntry(a, b).containsEntry(b, null).containsEntry(c, null).containsEntry(d, null);
    }

    @Test
    void ilGiroDalFoglioDelCorsoEUn409() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String verde = corso(coord, "Foglio Verde " + s);
        String giallo = creaId(coord, "/api/corsi", "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Foglio Giallo " + s + "\",\"tipo\":\"SCUOLA_NUOTO\",\"livelloSuccessivoId\":\"" + verde + "\"}");
        var r = coord.put("/api/corsi/" + verde, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Foglio Verde " + s + "\",\"tipo\":\"SCUOLA_NUOTO\",\"livelloSuccessivoId\":\"" + giallo + "\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(409);
        assertThat(json(r)).containsEntry("codice", "LIVELLI_IN_TONDO");
        assertThat(detail(r).split("\n")[0]).contains("in tondo");
        assertThat(stato(coord)).containsEntry(verde, null);
        // il corso uguale al suo successivo resta 400
        assertThat(coord.put("/api/corsi/" + verde, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Foglio Verde " + s + "\",\"tipo\":\"SCUOLA_NUOTO\",\"livelloSuccessivoId\":\"" + verde + "\"}").statusCode()).isEqualTo(400);
    }

    @Test
    void impiantoDiversoEDatiNonValidi() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Err A " + s), b = corso(coord, "Err B " + s);
        // un secondo impianto con un suo corso
        UUID sede = UUID.randomUUID(), altro = UUID.randomUUID(), corsoAltro = UUID.randomUUID();
        db.update("insert into sede (id, nome) values (?, ?)", sede, "Sede prova " + s);
        db.update("insert into impianto (id, sede_id, disciplina_id, nome) select ?, ?, disciplina_id, ? from impianto where id = ?::uuid",
            altro, sede, "Impianto prova " + s, IMPIANTO);
        db.update("insert into corso (id, impianto_id, nome, tipo) values (?, ?, ?, 'ALTRO')", corsoAltro, altro, "Corso altrove " + s);

        var r = coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, corsoAltro.toString()));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(400);
        assertThat(detail(r)).contains("\n");
        assertThat(coord.put("/api/corsi/percorsi", corpo(IMPIANTO, corsoAltro.toString(), a)).statusCode()).isEqualTo(400);
        // il successivo o il corso non esistono
        assertThat(coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, UUID.randomUUID().toString())).statusCode()).isEqualTo(400);
        assertThat(coord.put("/api/corsi/percorsi", corpo(IMPIANTO, UUID.randomUUID().toString(), a)).statusCode()).isEqualTo(400);
        // corso ripetuto, corso uguale al successivo
        assertThat(coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, b, a, null)).statusCode()).isEqualTo(400);
        assertThat(coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, a)).statusCode()).isEqualTo(400);
        // impianto o collegamenti mancanti
        assertThat(coord.put("/api/corsi/percorsi", corpo(null, a, b)).statusCode()).isEqualTo(400);
        assertThat(coord.put("/api/corsi/percorsi", "{\"impiantoId\":\"" + IMPIANTO + "\"}").statusCode()).isEqualTo(400);
        // più di 500 voci
        StringBuilder sb = new StringBuilder("{\"impiantoId\":\"" + IMPIANTO + "\",\"collegamenti\":[");
        for (int i = 0; i < 501; i++) sb.append(i == 0 ? "" : ",").append("{\"corsoId\":\"").append(UUID.randomUUID()).append("\",\"successivoId\":null}");
        sb.append("]}");
        assertThat(coord.put("/api/corsi/percorsi", sb.toString()).statusCode()).isEqualTo(400);
        // niente è stato salvato
        assertThat(stato(coord)).containsEntry(a, null).containsEntry(b, null);
    }

    @Test
    void senzaPermessoEVietato() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Perm A " + s), b = corso(coord, "Perm B " + s);
        var staff = come("staff@demo.leone");
        assertThat(staff.put("/api/corsi/percorsi", corpo(IMPIANTO, a, b)).statusCode()).isEqualTo(403);
        assertThat(come("giulia@demo.leone").put("/api/corsi/percorsi", corpo(IMPIANTO, a, b)).statusCode()).isEqualTo(403);
        assertThat(stato(coord)).containsEntry(a, null);
        // e non finisce in PUT /api/corsi/{id}: il coordinatore riceve la risposta dei percorsi, non un 400/404 da «id» non valido
        var r = coord.put("/api/corsi/percorsi", corpo(IMPIANTO, a, b));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        assertThat(json(r)).containsKey("collegamenti");
    }

    @Test
    void listaVuotaDaLoStatoConTuttiICorsiDelPianoOrdinatiPerNome() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String spento = corso(coord, "Spento " + s);
        coord.put("/api/corsi/" + spento, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Spento " + s + "\",\"tipo\":\"SCUOLA_NUOTO\",\"attivo\":false}");
        var r = coord.put("/api/corsi/percorsi", corpo(IMPIANTO));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        var risposta = json(r);
        assertThat(dalla(risposta)).isEqualTo(stato(coord).entrySet().stream()
            .filter(e -> db.queryForObject("select impianto_id::text from corso where id = ?::uuid", String.class, e.getKey()).equals(IMPIANTO))
            .collect(LinkedHashMap::new, (m, e) -> m.put(e.getKey(), e.getValue()), Map::putAll));
        assertThat(dalla(risposta)).containsKey(spento);
        List<String> attesi = db.queryForList("select id::text from corso where impianto_id = ?::uuid order by nome", String.class, IMPIANTO);
        assertThat(elenco(risposta.get("collegamenti"))).extracting(x -> (String) x.get("corsoId")).containsExactlyElementsOf(attesi);
    }

    /** Due salvataggi insieme che chiuderebbero un giro (A→B e B→A): uno passa, l'altro è 409; mai un 500 da deadlock. */
    @Test
    void duePiuSalvataggiContemporaneiNonCreanoUnGiro() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var coord2 = come("coordinatore@demo.leone");
        for (int giro = 0; giro < 5; giro++) {
            String s = sfx();
            String a = corso(coord, "Para A " + s), b = corso(coord, "Para B " + s);
            String corpoA = "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Para A " + s + "\",\"tipo\":\"SCUOLA_NUOTO\",\"livelloSuccessivoId\":\"" + b + "\"}";
            String corpoB = "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Para B " + s + "\",\"tipo\":\"SCUOLA_NUOTO\",\"livelloSuccessivoId\":\"" + a + "\"}";
            var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
            var via = new java.util.concurrent.CountDownLatch(1);
            var f1 = pool.submit(() -> { via.await(); return coord.put("/api/corsi/" + a, corpoA); });
            var f2 = pool.submit(() -> { via.await(); return coord2.put("/api/corsi/" + b, corpoB); });
            via.countDown();
            int s1 = f1.get().statusCode(), s2 = f2.get().statusCode();
            pool.shutdown();
            assertThat(List.of(s1, s2)).containsExactlyInAnyOrder(200, 409);
            var st = stato(coord);
            assertThat(st.get(a) == null || st.get(b) == null).isTrue();
        }
    }
}
