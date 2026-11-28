package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** Ruoli come dati: permessi modificabili, ruoli nuovi, assegnazioni che valgono subito (ADR 0010). */
class RuoliTest extends ProvaApi {

    static final String ACCOUNT_LUCA = "00000000-0000-0000-0000-000000000203";
    static final String ACCOUNT_ADMIN = "00000000-0000-0000-0000-000000000201";
    static final String ACCOUNT_GIULIA = "00000000-0000-0000-0000-000000000204";
    static final String ACCOUNT_MARTA = "00000000-0000-0000-0000-000000000205";
    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final LocalDate OGGI = LocalDate.now(ZoneId.of("Europe/Rome"));

    @Autowired
    JdbcTemplate db;

    @Test
    void laSegreteriaGestisceTuttoTranneRuoliERegole() throws Exception {
        var segr = come("segreteria@demo.leone");
        var me = segr.get("/api/me").body();
        assertThat(me).contains("\"PIANIFICAZIONE\"").contains("\"GOLDEN_PASS\"").contains("\"CLIENTI\"").contains("\"admin\":false")
            .doesNotContain("\"RUOLI\"").doesNotContain("\"REGOLE_TORNELLO\"");
        LocalDate oggi = LocalDate.now(ZoneId.of("Europe/Rome"));
        assertThat(segr.get("/api/turni?da=" + oggi + "&a=" + oggi.plusDays(6)).statusCode()).isEqualTo(200);
        assertThat(segr.get("/api/riepilogo?mese=" + oggi.toString().substring(0, 7)).statusCode()).isEqualTo(200);
        assertThat(segr.get("/api/ruoli").statusCode()).isEqualTo(403);
        assertThat(segr.put("/api/accessi/regole/FASCIA_ORARIA", "{\"attiva\":true}").statusCode()).isEqualTo(403);
        assertThat(come("coordinatore@demo.leone").get("/api/ruoli").statusCode()).isEqualTo(403);
        assertThat(come("admin@demo.leone").get("/api/me").body()).contains("\"admin\":true").contains("\"RUOLI\"");
    }

    @Test
    void unRuoloNuovoConIlSuoPermessoValeSubito() throws Exception {
        var admin = come("admin@demo.leone");
        var luca = come("staff@demo.leone");
        var pagina = json(admin.get("/api/ruoli"));
        assertThat(pagina.get("ruoli").toString()).contains("codice=ADMIN").contains("codice=SEGRETERIA");
        assertThat(pagina.get("permessi").toString()).contains("codice=PRESENZE");

        // un turno di un altro istruttore (Delfino Verde, l'ultimo lunedì): Luca non ne vede la lista
        LocalDate lunedi = LocalDate.now(ZoneId.of("Europe/Rome")).with(TemporalAdjusters.previous(DayOfWeek.MONDAY));
        @SuppressWarnings("unchecked")
        var verde = ((List<Object>) json(luca.get("/api/piano?da=" + lunedi + "&a=" + lunedi)).get("occorrenze")).stream().map(ProvaApi::mappa)
            .filter(o -> "Delfino Verde".equals(o.get("titolo"))).findFirst().orElseThrow();
        String lista = "/api/lezioni/" + verde.get("lezioneId") + "/iscritti?data=" + lunedi;
        assertThat(luca.get(lista).statusCode()).isEqualTo(403);

        var r = admin.post("/api/ruoli", "{\"nome\":\"Istruttore senior\",\"descrizione\":\"Segna le presenze di tutti\",\"copiaDa\":\"STAFF\"}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        String codice = (String) json(r).get("codice");
        assertThat(codice).startsWith("ISTRUTTORE_SENIOR");
        assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"Istruttore senior\",\"permessi\":[\"TURNI\",\"PRESENZE\"]}").statusCode()).isEqualTo(204);
        var a = admin.post("/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"" + ACCOUNT_LUCA + "\"}");
        assertThat(a.statusCode()).as(a.body()).isEqualTo(201);
        assertThat(admin.post("/api/ruoli/" + codice + "/assegnazioni", "{\"accountId\":\"" + ACCOUNT_LUCA + "\"}").statusCode()).isEqualTo(409);

        // vale subito, senza rifare il login
        var ora = luca.get(lista);
        assertThat(ora.statusCode()).isEqualTo(200);
        assertThat(ora.body()).contains("\"puoSegnarePresenze\":true").contains("\"puoIscrivere\":false");

        // tolto il ruolo, torna come prima; i ruoli di sistema non si eliminano
        assertThat(admin.delete("/api/assegnazioni/" + json(a).get("id")).statusCode()).isEqualTo(204);
        assertThat(luca.get(lista).statusCode()).isEqualTo(403);
        assertThat(admin.delete("/api/ruoli/STAFF").statusCode()).isEqualTo(409);

        // un ruolo senza persone si elimina con i due tocchi (senza «pesante»)
        String vuoto = (String) json(admin.post("/api/ruoli", "{\"nome\":\"Prova vuota\"}")).get("codice");
        assertThat(admin.delete("/api/ruoli/" + vuoto).statusCode()).isEqualTo(204);

        // ADMIN ha sempre tutto; nessuno toglie a se stesso il ruolo di admin
        assertThat(admin.put("/api/ruoli/ADMIN", "{\"nome\":\"Admin\",\"permessi\":[\"CLIENTI\"]}").statusCode()).isEqualTo(400);
        @SuppressWarnings("unchecked")
        var admins = ((List<Object>) json(admin.get("/api/ruoli")).get("ruoli")).stream().map(ProvaApi::mappa)
            .filter(x -> "ADMIN".equals(x.get("codice"))).findFirst().orElseThrow();
        @SuppressWarnings("unchecked")
        String mia = ((List<Object>) admins.get("persone")).stream().map(ProvaApi::mappa)
            .filter(x -> ACCOUNT_ADMIN.equals(x.get("accountId"))).map(x -> (String) x.get("assegnazioneId")).findFirst().orElseThrow();
        var tuo = admin.delete("/api/assegnazioni/" + mia);
        assertThat(tuo.statusCode()).isEqualTo(409);
        assertThat((String) json(tuo).get("detail")).isEqualTo("Non si può rimuovere: è il tuo ruolo di admin.\nChiedi a un altro admin di togliertelo.");
    }

    // ── Eliminare un ruolo (ADR 0030) ───────────────────────────────────────

    private static String suffisso() {
        return UUID.randomUUID().toString().substring(0, 6);
    }

    private static String creaRuolo(ClientApi admin, String nome, String permessi) throws Exception {
        String codice = (String) crea(admin, "/api/ruoli", "{\"nome\":\"" + nome + "\"}").get("codice");
        assertThat(admin.put("/api/ruoli/" + codice, "{\"nome\":\"" + nome + "\",\"permessi\":" + permessi + "}").statusCode()).isEqualTo(204);
        return codice;
    }

    private static String assegna(ClientApi admin, String codice, String account, String impianto) throws Exception {
        return creaId(admin, "/api/ruoli/" + codice + "/assegnazioni",
            "{\"accountId\":\"" + account + "\"" + (impianto == null ? "" : ",\"impiantoId\":\"" + impianto + "\"") + "}");
    }

    /** Fa risalire l'inizio di un'assegnazione (le API la danno sempre da oggi): serve a provare lo storico. */
    private void daGiorni(String assegnazione, int giorni) {
        assertThat(db.update("update assegnazione_ruolo set dal = ? where id = ?", OGGI.minusDays(giorni), UUID.fromString(assegnazione))).isEqualTo(1);
    }

    private static Map<String, Object> ruolo(ClientApi c, String codice) throws Exception {
        return elenco(json(c.get("/api/ruoli")).get("ruoli")).stream().filter(r -> codice.equals(r.get("codice"))).findFirst().orElse(null);
    }

    private static List<Map<String, Object>> personeDi(ClientApi c, String codice) throws Exception {
        return elenco(ruolo(c, codice).get("persone"));
    }

    @Test
    void unRuoloConPersoneSiEliminaInUnaVoltaSolaConIlSostituto() throws Exception {
        var admin = come("admin@demo.leone");
        var luca = come("staff@demo.leone");
        String sfx = suffisso();
        String nomeX = "Istruttore senior " + sfx, nomeS = "Segreteria estiva " + sfx;
        String x = creaRuolo(admin, nomeX, "[\"TURNI\",\"PRESENZE\"]");
        String s = creaRuolo(admin, nomeS, "[\"TURNI\",\"LIVELLI\"]");

        // quattro persone: una sola con quel ruolo, Luca (con anche «Staff»), Giulia nell'impianto, Marta che ha già il sostituto
        var nuovo = json(admin.post("/api/account", "{\"nome\":\"Solo\",\"cognome\":\"Ruolo" + sfx + "\",\"email\":\"solo." + sfx + "@demo.leone\"}"));
        String solo = (String) nuovo.get("accountId");
        assegna(admin, x, solo, null);
        String luca1 = assegna(admin, x, ACCOUNT_LUCA, null);
        String giulia = assegna(admin, x, ACCOUNT_GIULIA, IMPIANTO);
        String marta = assegna(admin, x, ACCOUNT_MARTA, null);
        assegna(admin, s, ACCOUNT_MARTA, null);
        // Luca aveva il ruolo anche in passato (assegnazione chiusa, quindi storico)
        String lucaVecchia = assegna(admin, x, ACCOUNT_LUCA, IMPIANTO);
        daGiorni(lucaVecchia, 40);
        assertThat(admin.delete("/api/assegnazioni/" + lucaVecchia).statusCode()).isEqualTo(204);
        daGiorni(luca1, 20);
        daGiorni(giulia, 10);
        daGiorni(marta, 5);
        assertThat(luca.get("/api/me").body()).contains("\"PRESENZE\"").doesNotContain("\"LIVELLI\"");

        // l'elenco dice quali ruoli si eliminano e come
        var voceX = ruolo(admin, x);
        assertThat(voceX).containsEntry("eliminabile", true).containsEntry("eliminazionePesante", true);
        assertThat(voceX.get("motivoBlocco")).isNull();
        assertThat(ruolo(admin, "STAFF")).containsEntry("eliminabile", false).containsEntry("eliminazionePesante", true)
            .containsEntry("motivoBlocco", "Non si può eliminare: «Staff» è un ruolo predefinito.\nPuoi cambiargli nome e permessi.");
        assertThat(ruolo(admin, s)).containsEntry("eliminabile", true);

        // le conseguenze, senza e con il sostituto (testi esatti)
        String url = "/api/ruoli/" + x;
        var senza = json(admin.get(url + "/eliminazione"));
        assertThat(senza).containsEntry("ruolo", nomeX).containsEntry("pesante", true).containsEntry("bloccata", false).containsEntry("persone", 4)
            .containsEntry("senzaRuoli", 1).containsEntry("assegnazioniPassate", 1).containsEntry("giaSostituto", 0);
        assertThat(senza.get("motivoBlocco")).isNull();
        assertThat(senza.get("conseguenze")).isEqualTo(List.of("4 persone perdono il ruolo «" + nomeX + "»",
            "1 persona resta senza nessun ruolo: non vede più il gestionale", "1 assegnazione passata resta nello storico con il nome «" + nomeX + "»"));
        var con = json(admin.get(url + "/eliminazione?sostituto=" + s));
        assertThat(con).containsEntry("persone", 4).containsEntry("giaSostituto", 1).containsEntry("senzaRuoli", 0);
        assertThat(con.get("conseguenze")).isEqualTo(List.of("3 persone passano a «" + nomeS + "»", "1 persona ha già «" + nomeS + "»: tiene quello",
            "1 assegnazione passata resta nello storico con il nome «" + nomeX + "»"));
        assertThat(json(admin.get(url + "/eliminazione?sostituto=")).get("persone")).isEqualTo(4);

        // niente a metà: con persone serve «pesante»; un sostituto che non c'è, lo stesso ruolo, o ADMIN per chi non è admin
        var senzaPesante = admin.delete(url + "?sostituto=" + s);
        assertThat(senzaPesante.statusCode()).isEqualTo(409);
        assertThat((String) json(senzaPesante).get("detail")).isEqualTo("Non si può eliminare così: «" + nomeX + "» ha 4 persone.\n"
            + "Usa di nuovo il cestino: si apre la finestra con le conseguenze.");
        assertThat(admin.delete(url + "?sostituto=NON_ESISTE&pesante=true").statusCode()).isEqualTo(404);
        assertThat(admin.get(url + "/eliminazione?sostituto=NON_ESISTE").statusCode()).isEqualTo(404);
        var stesso = admin.delete(url + "?sostituto=" + x + "&pesante=true");
        assertThat(stesso.statusCode()).isEqualTo(400);
        assertThat((String) json(stesso).get("detail")).isEqualTo("Il sostituto deve essere un altro ruolo.");
        assertThat(admin.get("/api/ruoli/NON_ESISTE/eliminazione").statusCode()).isEqualTo(404);
        assertThat(admin.delete("/api/ruoli/NON_ESISTE").statusCode()).isEqualTo(404);
        assertThat(personeDi(admin, s)).hasSize(1);
        assertThat(personeDi(admin, x)).hasSize(4);

        // chi non ha «Ruoli e permessi» non vede né elimina
        var segr = come("segreteria@demo.leone");
        assertThat(segr.get(url + "/eliminazione").statusCode()).isEqualTo(403);
        assertThat(segr.delete(url + "?pesante=true").statusCode()).isEqualTo(403);
        assertThat(anonimo().delete(url + "?pesante=true").statusCode()).isIn(401, 403);

        // l'eliminazione: una chiamata sola
        var fatto = admin.delete(url + "?sostituto=" + s + "&pesante=true");
        assertThat(fatto.statusCode()).as(fatto.body()).isEqualTo(204);
        assertThat(ruolo(admin, x)).isNull();
        assertThat(admin.delete(url + "?pesante=true").statusCode()).isEqualTo(404);

        // chi non lo aveva riceve il sostituto da oggi, nello stesso impianto; chi lo aveva già non ha un doppione
        var ricevuti = personeDi(admin, s);
        assertThat(ricevuti).hasSize(4);
        assertThat(ricevuti).allSatisfy(r -> assertThat(r.get("dal")).isEqualTo(OGGI.toString()));
        assertThat(ricevuti.stream().filter(r -> ACCOUNT_MARTA.equals(r.get("accountId")))).hasSize(1).first().satisfies(r -> assertThat(r.get("dal")).isEqualTo(OGGI.toString()));
        assertThat(ricevuti.stream().filter(r -> ACCOUNT_GIULIA.equals(r.get("accountId"))).findFirst().orElseThrow()).containsEntry("impiantoId", IMPIANTO);
        assertThat(ricevuti.stream().filter(r -> ACCOUNT_LUCA.equals(r.get("accountId"))).findFirst().orElseThrow().get("impiantoId")).isNull();
        assertThat(ricevuti).extracting(r -> r.get("accountId")).contains(solo);

        // le assegnazioni del ruolo sono chiuse (ultimo giorno ieri), senza ruolo e con il nome: quelle cominciate oggi sono sparite
        var storico = db.queryForList("select ruolo, ruolo_nome, dal, al from assegnazione_ruolo where ruolo_nome = ?", nomeX);
        assertThat(storico).hasSize(4);
        assertThat(storico).allSatisfy(r -> {
            assertThat(r.get("ruolo")).isNull();
            assertThat(r.get("al").toString()).isEqualTo(OGGI.minusDays(1).toString());
        });
        assertThat(db.queryForObject("select count(*) from assegnazione_ruolo where account_id = ? and ruolo_nome = ?", Long.class, UUID.fromString(solo), nomeX)).isZero();

        // i permessi valgono subito, senza rifare il login; l'elenco degli account regge i ruoli eliminati
        var me = luca.get("/api/me").body();
        assertThat(me).contains("\"LIVELLI\"").doesNotContain("\"PRESENZE\"");
        assertThat(admin.get("/api/account").statusCode()).isEqualTo(200);
        assertThat(admin.get("/api/ruoli").statusCode()).isEqualTo(200);

        // pulizia
        assertThat(admin.delete("/api/ruoli/" + s + "?pesante=true").statusCode()).isEqualTo(204);
    }

    @Test
    void unRuoloSenzaSostitutoLasciaChiHaSoloQuelloSenzaRuoli() throws Exception {
        var admin = come("admin@demo.leone");
        String sfx = suffisso();
        String nome = "Ospite " + sfx;
        String r = creaRuolo(admin, nome, "[\"TURNI\"]");
        var persona = json(admin.post("/api/account", "{\"nome\":\"Ospite\",\"cognome\":\"Unico" + sfx + "\",\"email\":\"ospite." + sfx + "@demo.leone\"}"));
        String account = (String) persona.get("accountId");
        String a = assegna(admin, r, account, null);
        daGiorni(a, 3);
        var e = json(admin.get("/api/ruoli/" + r + "/eliminazione"));
        assertThat(e.get("conseguenze")).isEqualTo(List.of("1 persona perde il ruolo «" + nome + "»",
            "1 persona resta senza nessun ruolo: non vede più il gestionale"));
        assertThat(admin.delete("/api/ruoli/" + r).statusCode()).isEqualTo(409);
        assertThat(admin.delete("/api/ruoli/" + r + "?pesante=true").statusCode()).isEqualTo(204);
        assertThat(ruolo(admin, r)).isNull();
        var account1 = elenco(lista(admin.get("/api/account"))).stream().filter(x -> account.equals(x.get("id"))).findFirst().orElseThrow();
        assertThat(elenco(account1.get("ruoli"))).isEmpty();
        assertThat(db.queryForObject("select count(*) from assegnazione_ruolo where ruolo_nome = ? and ruolo is null and al = ?", Long.class, nome, OGGI.minusDays(1))).isEqualTo(1);
    }

    @Test
    void unRuoloSenzaPersoneSiEliminaConIDueTocchiEAncheSeHaUnPassato() throws Exception {
        var admin = come("admin@demo.leone");
        String sfx = suffisso();
        // mai assegnato
        String vuoto = creaRuolo(admin, "Vuoto " + sfx, "[]");
        assertThat(ruolo(admin, vuoto)).containsEntry("eliminabile", true).containsEntry("eliminazionePesante", false);
        var e = json(admin.get("/api/ruoli/" + vuoto + "/eliminazione"));
        assertThat(e).containsEntry("pesante", false).containsEntry("bloccata", false).containsEntry("persone", 0);
        assertThat((List<?>) e.get("conseguenze")).isEmpty();
        assertThat(admin.delete("/api/ruoli/" + vuoto).statusCode()).isEqualTo(204);
        assertThat(admin.delete("/api/ruoli/" + vuoto).statusCode()).isEqualTo(404);

        // assegnato in passato, ora a nessuno: non è «pesante», si elimina e il passato tiene il nome
        String nome = "Di passaggio " + sfx;
        String passato = creaRuolo(admin, nome, "[\"TURNI\"]");
        String a = assegna(admin, passato, ACCOUNT_LUCA, null);
        daGiorni(a, 30);
        assertThat(admin.delete("/api/assegnazioni/" + a).statusCode()).isEqualTo(204);
        assertThat(ruolo(admin, passato)).containsEntry("eliminazionePesante", false);
        var ep = json(admin.get("/api/ruoli/" + passato + "/eliminazione"));
        assertThat(ep).containsEntry("pesante", false).containsEntry("assegnazioniPassate", 1);
        assertThat(ep.get("conseguenze")).isEqualTo(List.of("1 assegnazione passata resta nello storico con il nome «" + nome + "»"));
        assertThat(admin.delete("/api/ruoli/" + passato).statusCode()).isEqualTo(204);
        assertThat(db.queryForObject("select count(*) from assegnazione_ruolo where ruolo_nome = ? and ruolo is null", Long.class, nome)).isEqualTo(1);

        // un ruolo di sistema non si elimina, nemmeno con «pesante»
        String testo = "Non si può eliminare: «Staff» è un ruolo predefinito.\nPuoi cambiargli nome e permessi.";
        var staff = admin.delete("/api/ruoli/STAFF?pesante=true");
        assertThat(staff.statusCode()).isEqualTo(409);
        assertThat((String) json(staff).get("detail")).isEqualTo(testo);
        assertThat(json(admin.get("/api/ruoli/STAFF/eliminazione"))).containsEntry("bloccata", true).containsEntry("motivoBlocco", testo);
        assertThat(ruolo(admin, "STAFF")).isNotNull();
    }

    @Test
    void chiEliminaUnRuoloNonSiChiudeFuoriDallaGestioneDeiRuoli() throws Exception {
        var admin = come("admin@demo.leone");
        String sfx = suffisso();
        String nomeR = "Gestore ruoli " + sfx, nomeR2 = "Gestore ruoli bis " + sfx;
        String r = creaRuolo(admin, nomeR, "[\"TURNI\",\"RUOLI\"]");
        String r2 = creaRuolo(admin, nomeR2, "[\"RUOLI\"]");
        assegna(admin, r, ACCOUNT_GIULIA, null);
        var giulia = come("giulia@demo.leone");
        assertThat(giulia.get("/api/ruoli").statusCode()).isEqualTo(200);
        String blocco = "Non si può eliminare così: è il ruolo che ti fa gestire i ruoli.\n"
            + "Scegli al suo posto un ruolo con «Ruoli e permessi», o fatti dare prima un altro ruolo.";

        // senza sostituto, o con uno senza «Ruoli e permessi»: bloccata, e niente cambia
        for (String scelta : List.of("", "?sostituto=SEGRETERIA")) {
            var e = json(giulia.get("/api/ruoli/" + r + "/eliminazione" + scelta));
            assertThat(e).containsEntry("bloccata", true).containsEntry("motivoBlocco", blocco);
            var no = giulia.delete("/api/ruoli/" + r + (scelta.isEmpty() ? "?" : scelta + "&") + "pesante=true");
            assertThat(no.statusCode()).isEqualTo(409);
            assertThat((String) json(no).get("detail")).isEqualTo(blocco);
            assertThat(personeDi(admin, r)).hasSize(1);
            assertThat(giulia.get("/api/ruoli").statusCode()).isEqualTo(200);
        }
        assertThat(db.queryForObject("select count(*) from assegnazione_ruolo where account_id = ? and ruolo is null", Long.class, UUID.fromString(ACCOUNT_GIULIA))).isZero();
        // chi non è admin non nomina un admin al posto del ruolo: niente a metà
        var admin403 = giulia.delete("/api/ruoli/" + r + "?sostituto=ADMIN&pesante=true");
        assertThat(admin403.statusCode()).isEqualTo(403);
        assertThat((String) json(admin403).get("detail")).isEqualTo("Solo un admin può nominare un admin.");
        assertThat(giulia.get("/api/ruoli/" + r + "/eliminazione?sostituto=ADMIN").statusCode()).isEqualTo(403);
        assertThat(personeDi(admin, r)).hasSize(1);

        // con un sostituto che ha «Ruoli e permessi» si può, e i permessi nuovi valgono subito
        var libera = json(giulia.get("/api/ruoli/" + r + "/eliminazione?sostituto=" + r2));
        assertThat(libera).containsEntry("bloccata", false);
        assertThat(libera.get("conseguenze")).isEqualTo(List.of("1 persona passa a «" + nomeR2 + "»"));
        assertThat(giulia.delete("/api/ruoli/" + r + "?sostituto=" + r2 + "&pesante=true").statusCode()).isEqualTo(204);
        assertThat(giulia.get("/api/ruoli").statusCode()).isEqualTo(200);
        assertThat(ruolo(admin, r)).isNull();
        assertThat(personeDi(admin, r2)).extracting(x -> x.get("accountId")).containsExactly(ACCOUNT_GIULIA);

        // pulizia: Giulia torna come prima
        assertThat(admin.delete("/api/ruoli/" + r2 + "?pesante=true").statusCode()).isEqualTo(204);
        assertThat(giulia.get("/api/ruoli").statusCode()).isEqualTo(403);
    }
}
