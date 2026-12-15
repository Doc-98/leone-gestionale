package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Percorsi dei corsi (ADR 0033 e ADR 0026): {@code PUT /api/corsi/percorsi} (riordino atomico, confluenza,
 * valutazione sullo stato finale, giri rifiutati con 409 {@code LIVELLI_IN_TONDO}, vincolo di impianto,
 * validazione a due righe, permessi, risposta completa anche con corsi spenti in ordine di nome),
 * 409 dal foglio del singolo corso e salvataggi contemporanei senza giri né deadlock.
 */
class PercorsiTest extends ProvaApi {

    private static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    private static final String SEDE = "00000000-0000-0000-0000-0000000000a1";
    private static final String DISCIPLINA = "00000000-0000-0000-0000-0000000000d1";
    private static final String PERCORSI = "/api/corsi/percorsi";

    @Autowired
    JdbcTemplate db;

    private String corso(ClientApi c, String nome) throws Exception {
        return creaId(c, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", nome, "tipo", "SCUOLA_NUOTO")));
    }

    /** Coppie corso → successivo (null = nessuno) nel corpo della richiesta. */
    private static String corpo(String impianto, String... coppie) {
        List<Map<String, Object>> voci = new ArrayList<>();
        for (int i = 0; i < coppie.length; i += 2)
            voci.add(m("corsoId", coppie[i], "successivoId", coppie[i + 1]));
        return js(m("impiantoId", impianto, "collegamenti", voci));
    }

    /** Il successivo di ogni corso dell'impianto demo, da GET /api/corsi. */
    private Map<String, String> stato(ClientApi c) throws Exception {
        Map<String, String> out = new LinkedHashMap<>();
        for (var x : mappe(c.get("/api/corsi"))) {
            if (IMPIANTO.equals(x.get("impiantoId"))) out.put((String) x.get("id"), (String) x.get("livelloSuccessivoId"));
        }
        return out;
    }

    private static Map<String, String> dalla(Map<String, Object> risposta) {
        Map<String, String> out = new LinkedHashMap<>();
        for (var x : elenco(risposta.get("collegamenti"))) out.put((String) x.get("corsoId"), (String) x.get("successivoId"));
        return out;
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

    @Test
    void riordinoDiUnaCatenaInUnaRichiesta() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Perc A " + s), b = corso(coord, "Perc B " + s), c = corso(coord, "Perc C " + s), d = corso(coord, "Perc D " + s);
        ok(coord.put(PERCORSI, corpo(IMPIANTO, a, b, b, c, c, d)));
        assertThat(stato(coord)).containsEntry(a, b).containsEntry(b, c).containsEntry(c, d).containsEntry(d, null);

        // sposto C in mezzo tra A e B: A→C, C→B, B→D (tre coppie)
        var risposta = ok(coord.put(PERCORSI, corpo(IMPIANTO, a, c, c, b, b, d)));
        assertThat(risposta).containsEntry("impiantoId", IMPIANTO);
        assertThat(dalla(risposta)).containsEntry(a, c).containsEntry(c, b).containsEntry(b, d).containsEntry(d, null);
        assertThat(stato(coord)).containsEntry(a, c).containsEntry(c, b).containsEntry(b, d).containsEntry(d, null);

        // staccare un corso (successivoId null): cambiano solo i corsi elencati
        ok(coord.put(PERCORSI, corpo(IMPIANTO, a, null)));
        assertThat(stato(coord)).containsEntry(a, null).containsEntry(c, b).containsEntry(b, d);
    }

    @Test
    void laConfluenzaEPermessa() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Conf A " + s), b = corso(coord, "Conf B " + s), c = corso(coord, "Conf C " + s);
        var risposta = ok(coord.put(PERCORSI, corpo(IMPIANTO, a, c, b, c)));
        assertThat(dalla(risposta)).containsEntry(a, c).containsEntry(b, c);
        assertThat(stato(coord)).containsEntry(a, c).containsEntry(b, c);
    }

    @Test
    void ilGiroEUn409ENullaESalvato() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();

        // giro di due corsi (A→B in DB + B→A nella richiesta): la coppia valida E→F non resta salvata
        String a2 = corso(coord, "Giro2 A " + s), b2 = corso(coord, "Giro2 B " + s), e2 = corso(coord, "Giro2 E " + s), f2 = corso(coord, "Giro2 F " + s);
        ok(coord.put(PERCORSI, corpo(IMPIANTO, a2, b2)));
        assertInTondo(coord.put(PERCORSI, corpo(IMPIANTO, e2, f2, b2, a2)), "Giro2 A " + s, "Giro2 B " + s);
        assertThat(stato(coord)).containsEntry(a2, b2).containsEntry(b2, null).containsEntry(e2, null);

        // giro di tre corsi con stato esistente: la coppia valida (d→a) nella stessa richiesta non resta salvata
        String a = corso(coord, "Giro A " + s), b = corso(coord, "Giro B " + s), c = corso(coord, "Giro C " + s), d = corso(coord, "Giro D " + s);
        ok(coord.put(PERCORSI, corpo(IMPIANTO, a, b)));
        assertInTondo(coord.put(PERCORSI, corpo(IMPIANTO, d, a, b, c, c, a)), "Giro A " + s, "Giro B " + s, "Giro C " + s);
        assertThat(stato(coord)).containsEntry(a, b).containsEntry(b, null).containsEntry(c, null).containsEntry(d, null);

        // giro di tre corsi interamente dentro la richiesta
        String p = corso(coord, "Giro3 P " + s), q = corso(coord, "Giro3 Q " + s), t = corso(coord, "Giro3 T " + s);
        assertInTondo(coord.put(PERCORSI, corpo(IMPIANTO, p, q, q, t, t, p)), "Giro3 P " + s, "Giro3 Q " + s, "Giro3 T " + s);
        assertThat(stato(coord)).containsEntry(p, null).containsEntry(q, null).containsEntry(t, null);
    }

    @Test
    void valeLoStatoFinaleTogliereUnCollegamentoEvitaIlGiro() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Fin A " + s), b = corso(coord, "Fin B " + s), c = corso(coord, "Fin C " + s);
        ok(coord.put(PERCORSI, corpo(IMPIANTO, a, b, b, c)));
        // C→A da sola farebbe un giro (A→B→C→A); insieme a B→null no: resta C→A→B
        var risposta = ok(coord.put(PERCORSI, corpo(IMPIANTO, c, a, b, null)));
        assertThat(dalla(risposta)).containsEntry(c, a).containsEntry(a, b).containsEntry(b, null);
        assertThat(stato(coord)).containsEntry(c, a).containsEntry(a, b).containsEntry(b, null);
    }

    @Test
    void ilGiroDalFoglioDelCorsoEUn409() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String verde = corso(coord, "Foglio Verde " + s);
        String giallo = creaId(coord, "/api/corsi",
            js(m("impiantoId", IMPIANTO, "nome", "Foglio Giallo " + s, "tipo", "SCUOLA_NUOTO", "livelloSuccessivoId", verde)));
        var r = coord.put("/api/corsi/" + verde,
            js(m("impiantoId", IMPIANTO, "nome", "Foglio Verde " + s, "tipo", "SCUOLA_NUOTO", "livelloSuccessivoId", giallo)));
        assertInTondo(r, "Foglio Verde " + s, "Foglio Giallo " + s);
        assertThat(stato(coord)).containsEntry(verde, null);
        // il corso uguale al suo successivo resta 400
        var aSe = coord.put("/api/corsi/" + verde,
            js(m("impiantoId", IMPIANTO, "nome", "Foglio Verde " + s, "tipo", "SCUOLA_NUOTO", "livelloSuccessivoId", verde)));
        assertThat(aSe.statusCode()).as(aSe.body()).isEqualTo(400);
    }

    @Test
    void impiantoDiversoEDatiNonValidi() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String a = corso(coord, "Err A " + s), b = corso(coord, "Err B " + s), c = corso(coord, "Err C " + s);
        // un secondo impianto con un suo corso, ripulito a fine test
        String altroImpianto = UUID.randomUUID().toString();
        String corsoAltro = UUID.randomUUID().toString();
        db.update("insert into impianto (id, sede_id, disciplina_id, nome) values (?::uuid, ?::uuid, ?::uuid, ?)",
            altroImpianto, SEDE, DISCIPLINA, "Impianto prova " + s);
        db.update("insert into corso (id, impianto_id, nome, tipo) values (?::uuid, ?::uuid, ?, 'SCUOLA_NUOTO')",
            corsoAltro, altroImpianto, "Corso altrove " + s);
        try {
            // successivo o corso di un altro impianto (con coppia valida nella stessa richiesta: nulla si salva)
            assertErrore(coord.put(PERCORSI, corpo(IMPIANTO, b, c, a, corsoAltro)), 400, null);
            assertErrore(coord.put(PERCORSI, corpo(IMPIANTO, b, c, corsoAltro, a)), 400, null);
            assertThat(db.queryForObject("select livello_successivo_id from corso where id = ?::uuid", String.class, corsoAltro)).isNull();

            // successivo o corso inesistente
            String fantasma = UUID.randomUUID().toString();
            assertErrore(coord.put(PERCORSI, corpo(IMPIANTO, b, c, a, fantasma)), 400, null);
            assertErrore(coord.put(PERCORSI, corpo(IMPIANTO, b, c, fantasma, a)), 400, null);

            // corso ripetuto, corso uguale al successivo
            assertErrore(coord.put(PERCORSI, corpo(IMPIANTO, a, b, a, null)), 400, null);
            assertErrore(coord.put(PERCORSI, corpo(IMPIANTO, a, b, a, c)), 400, null);
            assertErrore(coord.put(PERCORSI, corpo(IMPIANTO, b, c, a, a)), 400, null);

            // impianto o collegamenti mancanti
            assertErrore(coord.put(PERCORSI, corpo(null, a, b)), 400, null);
            assertErrore(coord.put(PERCORSI, js(m("collegamenti", List.of(m("corsoId", a, "successivoId", b))))), 400, null);
            assertErrore(coord.put(PERCORSI, js(m("impiantoId", IMPIANTO))), 400, null);

            // più di 500 voci
            List<Map<String, Object>> troppe = new ArrayList<>(501);
            for (int i = 0; i < 501; i++) troppe.add(m("corsoId", UUID.randomUUID().toString(), "successivoId", null));
            assertErrore(coord.put(PERCORSI, js(m("impiantoId", IMPIANTO, "collegamenti", troppe))), 400, null);

            // niente è stato salvato
            assertThat(stato(coord)).containsEntry(a, null).containsEntry(b, null).containsEntry(c, null);
        } finally {
            db.update("delete from corso where impianto_id = ?::uuid", UUID.fromString(altroImpianto));
            db.update("delete from impianto where id = ?::uuid", UUID.fromString(altroImpianto));
        }
    }

    @Test
    void senzaPermessoEVietato() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        String s = sfx();
        String a = corso(coord, "Perm A " + s), b = corso(coord, "Perm B " + s);

        // chi non modifica il piano didattico riceve 403 (anche con lista vuota); anonimo non autenticato
        assert403(staff.put(PERCORSI, corpo(IMPIANTO, a, b)));
        assert403(staff.put(PERCORSI, corpo(IMPIANTO)));
        assert403(come("giulia@demo.leone").put(PERCORSI, corpo(IMPIANTO, a, b)));
        assertThat(anonimo().put(PERCORSI, corpo(IMPIANTO, a, b)).statusCode()).isIn(401, 403);
        assertThat(stato(coord)).containsEntry(a, null);

        // segreteria e coordinatore possono salvare, e la rotta non finisce in PUT /api/corsi/{id}
        var rispostaSegr = ok(segr.put(PERCORSI, corpo(IMPIANTO, a, b)));
        assertThat(rispostaSegr).containsKey("collegamenti");
        assertThat(stato(coord)).containsEntry(a, b);
        var rispostaCoord = ok(coord.put(PERCORSI, corpo(IMPIANTO, a, null)));
        assertThat(rispostaCoord).containsKey("collegamenti");
        assertThat(stato(coord)).containsEntry(a, null);
    }

    @Test
    void listaVuotaERispostaConTuttiICorsiDellImpiantoAncheSpentiInOrdineDiNome() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String s = sfx();
        String zeta = corso(coord, "Ris Zeta " + s);
        String alfa = corso(coord, "Ris Alfa " + s);
        String spento = corso(coord, "Ris Beta spento " + s);
        ok(coord.put("/api/corsi/" + spento,
            js(m("impiantoId", IMPIANTO, "nome", "Ris Beta spento " + s, "tipo", "SCUOLA_NUOTO", "attivo", false))));

        // richiesta non vuota: risposta completa con tutti i corsi dell'impianto (anche lo spento) in ordine di nome
        var risposta = ok(coord.put(PERCORSI, corpo(IMPIANTO, alfa, zeta)));
        assertThat(risposta).containsEntry("impiantoId", IMPIANTO);
        List<String> attesi = db.queryForList("select id::text from corso where impianto_id = ?::uuid order by nome", String.class, IMPIANTO);
        List<String> ids = elenco(risposta.get("collegamenti")).stream().map(x -> (String) x.get("corsoId")).toList();
        assertThat(ids).containsExactlyElementsOf(attesi);
        assertThat(ids).contains(alfa, spento, zeta);
        assertThat(ids.indexOf(alfa)).isLessThan(ids.indexOf(spento));
        assertThat(ids.indexOf(spento)).isLessThan(ids.indexOf(zeta));

        // lista vuota: 200 con tutti i corsi dell'impianto senza cambiare nulla
        var prima = stato(coord);
        var vuota = ok(coord.put(PERCORSI, corpo(IMPIANTO)));
        assertThat(vuota).containsEntry("impiantoId", IMPIANTO);
        assertThat(dalla(vuota)).isEqualTo(prima).containsKey(spento);
        assertThat(stato(coord)).isEqualTo(prima);

        // i corsi spenti si collegano come gli altri
        ok(coord.put(PERCORSI, corpo(IMPIANTO, spento, alfa)));
        assertThat(stato(coord)).containsEntry(spento, alfa);
    }

    /** Due salvataggi insieme che chiuderebbero un giro (A→B e B→A): uno passa, l'altro è 409; mai un 500 da deadlock. */
    @Test
    void duePiuSalvataggiContemporaneiNonCreanoUnGiro() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var coord2 = come("coordinatore@demo.leone");
        for (int giro = 0; giro < 5; giro++) {
            String s = sfx();
            String a = corso(coord, "Para A " + s), b = corso(coord, "Para B " + s);
            String corpoA = js(m("impiantoId", IMPIANTO, "nome", "Para A " + s, "tipo", "SCUOLA_NUOTO", "livelloSuccessivoId", b));
            String corpoB = js(m("impiantoId", IMPIANTO, "nome", "Para B " + s, "tipo", "SCUOLA_NUOTO", "livelloSuccessivoId", a));
            var pool = Executors.newFixedThreadPool(2);
            try {
                var via = new CountDownLatch(1);
                var f1 = pool.submit(() -> { via.await(); return coord.put("/api/corsi/" + a, corpoA); });
                var f2 = pool.submit(() -> { via.await(); return coord2.put("/api/corsi/" + b, corpoB); });
                via.countDown();
                int s1 = f1.get().statusCode(), s2 = f2.get().statusCode();
                assertThat(List.of(s1, s2)).containsExactlyInAnyOrder(200, 409);
            } finally {
                pool.shutdown();
            }
            var st = stato(coord);
            assertThat(st.get(a) == null || st.get(b) == null).isTrue();
        }
    }
}
