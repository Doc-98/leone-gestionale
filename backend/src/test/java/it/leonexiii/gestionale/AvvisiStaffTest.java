package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import it.leonexiii.gestionale.cassa.AvvisiCassa;
import it.leonexiii.gestionale.notifiche.Avvisi;
import it.leonexiii.gestionale.notifiche.TipoAvviso;
import it.leonexiii.gestionale.staff.AvvisiTurniScoperti;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** La campanella dello staff (ADR 0039): chi vede cosa, letture, ritiri, impostazioni, controlli periodici e pulizia. */
class AvvisiStaffTest extends ProvaApi {

    static final String PAOLO = "00000000-0000-0000-0000-000000000102";
    static final String LUCA = "00000000-0000-0000-0000-000000000103";
    static final String MARTA = "00000000-0000-0000-0000-000000000105";
    static final String ATRIO = "00000000-0000-0000-0000-000000000405";
    static final String SOFIA_PERSONA = "00000000-0000-0000-0000-000000000501";

    @Autowired JdbcTemplate jdbc;
    @Autowired Avvisi avvisi;
    @Autowired AvvisiTurniScoperti turniScoperti;
    @Autowired AvvisiCassa cassa;
    @Autowired org.springframework.transaction.PlatformTransactionManager transazioni;

    /** Gli avvisi nati con l'orologio fermato nel 2100 e quelli di prova non devono restare in cima agli elenchi degli altri test. */
    @AfterEach
    void pulisci() {
        jdbc.update("delete from avviso_staff where creato_il > now() + interval '1 year' or chiave like 'PROVA:%'");
    }

    private String turno(ClientApi coord, String data, String inizio, String fine, String persona) throws Exception {
        return creaId(coord, "/api/turni", js(m("postazioneId", ATRIO, "data", data, "inizio", inizio, "fine", fine, "personaId", persona)));
    }

    private Map<String, Object> elenco(ClientApi c) throws Exception {
        return ok(c.get("/api/avvisi"));
    }

    private List<Map<String, Object>> daLeggere(ClientApi c) throws Exception {
        return elenco(elenco(c).get("daLeggere"));
    }

    private Map<String, Object> con(List<Map<String, Object>> avvisi, String tipo, String collegamentoRif) {
        return avvisi.stream().filter(a -> tipo.equals(a.get("tipo")) && collegamentoRif.equals(String.valueOf(mappa(a.get("collegamento")).get("rif"))))
            .findFirst().orElse(null);
    }

    private Map<String, Object> voceRichieste(ClientApi c) {
        try {
            return elenco(ok(c.get("/api/avvisi/riepilogo")).get("daFare")).stream().filter(v -> "RICHIESTE_TURNI".equals(v.get("codice"))).findFirst().orElseThrow();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private long contati(ClientApi c) throws Exception {
        return ((Number) ok(c.get("/api/avvisi/riepilogo")).get("daLeggere")).longValue();
    }

    @Test
    void cambioOrarioAvvisaChiApprovaNonChiLoChiedeEAlleDecisioneSparisce() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        var luca = come("staff@demo.leone");
        String t = turno(coord, "2100-02-01", "09:00", "10:00", LUCA);
        long prima = contati(coord);
        String id = creaId(luca, "/api/richieste", js(m("tipo", "CAMBIO_ORARIO", "turnoId", t, "nuovoInizio", "10:00", "nuovoFine", "11:00")));

        var avviso = con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id);
        assertThat(avviso).isNotNull();
        assertThat(avviso.get("titolo")).asString().endsWith("chiede un cambio orario");
        assertThat(avviso.get("testo")).asString().contains("nuovo orario 10:00–11:00");
        assertThat(avviso).containsEntry("letto", false).containsEntry("categoria", "SERVIZIO");
        assertThat(mappa(avviso.get("collegamento"))).containsEntry("sezione", "approva");
        assertThat(contati(coord)).isEqualTo(prima + 1);
        assertThat(con(daLeggere(admin), "RICHIESTA_DA_GESTIRE", id)).isNotNull();
        // chi ha solo «Fa i turni» non lo vede, e nemmeno chi l'ha chiesto
        assertThat(con(daLeggere(come("marta@demo.leone")), "RICHIESTA_DA_GESTIRE", id)).isNull();
        assertThat(con(daLeggere(luca), "RICHIESTA_DA_GESTIRE", id)).isNull();
        // il «Da fare» conta la richiesta, e leggere l'avviso non lo cambia
        java.util.function.Supplier<Map<String, Object>> voce = () -> voceRichieste(coord);
        int daFare = ((Number) voce.get().get("numero")).intValue();
        assertThat(daFare).isGreaterThanOrEqualTo(1);
        assertThat(coord.post("/api/avvisi/" + avviso.get("id") + "/letto", "").statusCode()).isEqualTo(204);
        assertThat(((Number) voce.get().get("numero")).intValue()).isEqualTo(daFare);
        assertThat(voce.get()).containsEntry("sezione", "approva");

        assertThat(coord.post("/api/richieste/" + id + "/approva", "{}").statusCode()).isEqualTo(200);
        assertThat(con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id)).isNull();
        assertThat(con(elenco(elenco(coord).get("giaLetti")), "RICHIESTA_DA_GESTIRE", id)).as("sparisce anche dai già letti").isNull();
        var decisa = con(daLeggere(luca), "RICHIESTA_DECISA", id);
        assertThat(decisa).isNotNull();
        assertThat(decisa.get("titolo")).isEqualTo("La tua richiesta è stata approvata");
        assertThat(((Number) voce.get().get("numero")).intValue()).isEqualTo(daFare - 1);
    }

    @Test
    void chiCausaLEventoNonSiAvvisaEUnaDecisioneNonFattaNonRitiraNiente() throws Exception {
        var coord = come("coordinatore@demo.leone");
        String t = turno(coord, "2100-02-02", "09:00", "10:00", PAOLO);
        String id = creaId(coord, "/api/richieste", js(m("tipo", "SOSTITUZIONE", "turnoId", t)));
        assertThat(con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id)).as("l'autore non lo vede").isNull();
        assertThat(con(daLeggere(come("admin@demo.leone")), "RICHIESTA_DA_GESTIRE", id)).isNotNull();
        // un'approvazione che non si può fare (nessun collega ha ancora accettato) dà 409 e non cambia gli avvisi
        assertThat(come("admin@demo.leone").post("/api/richieste/" + id + "/approva", "{}").statusCode()).isEqualTo(409);
        assertThat(con(daLeggere(come("admin@demo.leone")), "RICHIESTA_DA_GESTIRE", id)).isNotNull();
        assertThat(con(daLeggere(coord), "RICHIESTA_DECISA", id)).isNull();
    }

    @Test
    void sostituzioneAunCollegaPrecisoEPoiRifiutataTornaAperta() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var luca = come("staff@demo.leone");
        var marta = come("marta@demo.leone");
        String t = turno(coord, "2100-02-03", "09:00", "10:00", LUCA);
        String id = creaId(luca, "/api/richieste", js(m("tipo", "SOSTITUZIONE", "turnoId", t, "collegaId", MARTA)));

        var perTe = con(daLeggere(marta), "RICHIESTA_PER_TE", id);
        assertThat(perTe).isNotNull();
        assertThat(perTe.get("titolo")).asString().endsWith("ti chiede una sostituzione");
        assertThat(con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id)).isNull();
        assertThat(con(daLeggere(coord), "RICHIESTA_PER_TE", id)).isNull();

        assertThat(marta.post("/api/richieste/" + id + "/rifiuta", "").statusCode()).isEqualTo(200);
        assertThat(con(daLeggere(marta), "RICHIESTA_PER_TE", id)).isNull();
        var aperta = con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id);
        assertThat(aperta).isNotNull();
        assertThat(aperta.get("titolo")).asString().endsWith("cerca un sostituto");

        // annullata dal richiedente: sparisce tutto e nessuna decisione
        assertThat(luca.post("/api/richieste/" + id + "/annulla", "").statusCode()).isEqualTo(200);
        assertThat(con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id)).isNull();
        assertThat(con(daLeggere(luca), "RICHIESTA_DECISA", id)).isNull();
    }

    @Test
    void sostituzioneApertaPresaDaUnColleganPoiApprovata() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var luca = come("staff@demo.leone");
        String t = turno(coord, "2100-02-04", "09:00", "10:00", LUCA);
        String id = creaId(luca, "/api/richieste", js(m("tipo", "SOSTITUZIONE", "turnoId", t)));
        assertThat(con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id).get("titolo")).asString().endsWith("cerca un sostituto");

        assertThat(come("marta@demo.leone").post("/api/richieste/" + id + "/accetta", "").statusCode()).isEqualTo(200);
        var presa = con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id);
        assertThat(presa.get("titolo")).asString().startsWith("Marta Ricci prende il turno di ");
        assertThat(daLeggere(coord).stream().filter(a -> id.equals(mappa(a.get("collegamento")).get("rif")) && "RICHIESTA_DA_GESTIRE".equals(a.get("tipo")))).hasSize(1);

        assertThat(coord.post("/api/richieste/" + id + "/approva", "{}").statusCode()).isEqualTo(200);
        assertThat(con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id)).isNull();
        assertThat(con(daLeggere(luca), "RICHIESTA_DECISA", id)).isNotNull();
    }

    @Test
    void senzaSostitutoLaRichiestaSiChiudeEIlRichiedenteLoSa() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var luca = come("staff@demo.leone");
        String t = turno(coord, "2100-02-05", "09:00", "10:00", LUCA);
        String id = creaId(luca, "/api/richieste", js(m("tipo", "SOSTITUZIONE", "turnoId", t)));
        assertThat(coord.post("/api/richieste/" + id + "/senza-sostituto", "{}").statusCode()).isEqualTo(200);
        assertThat(con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id)).isNull();
        assertThat(con(daLeggere(luca), "RICHIESTA_DECISA", id).get("titolo")).isEqualTo("Nessun sostituto: il turno resta da assegnare");
    }

    @Test
    void turnoScopertoSiAllineaConIlGiorniImpostatiESparisceQuandoSiAssegna() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        orologio.alle("2100-03-01T10:00:00");
        String scoperto = turno(coord, "2100-03-03", "19:00", "20:00", null);
        String lontano = turno(coord, "2100-03-06", "19:00", "20:00", null);
        turniScoperti.controlla();
        assertThat(con(daLeggere(coord), "TURNO_SCOPERTO", "2100-03-03")).isNotNull();
        assertThat(con(daLeggere(coord), "TURNO_SCOPERTO", "2100-03-06")).as("oltre i 3 giorni").isNull();
        turniScoperti.controlla();
        assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave = ?", Long.class, "TURNO_SCOPERTO:" + scoperto)).isEqualTo(1);

        // con 7 giorni compare anche il secondo
        var imp = ok(admin.get("/api/avvisi/impostazioni"));
        try {
            assertThat(admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "TURNO_SCOPERTO", "giorni", 7))))).statusCode()).isEqualTo(200);
            turniScoperti.controlla();
            assertThat(con(daLeggere(coord), "TURNO_SCOPERTO", "2100-03-06")).isNotNull();
        } finally {
            var ripristino = admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "TURNO_SCOPERTO", "giorni", 3)))));
            assertThat(ripristino.statusCode()).isEqualTo(200);
        }
        assertThat(imp).isNotEmpty();

        // assegnato il turno, l'avviso si ritira
        assertThat(coord.put("/api/turni/" + scoperto, js(m("postazioneId", ATRIO, "data", "2100-03-03", "inizio", "19:00", "fine", "20:00", "personaId", LUCA))).statusCode()).isEqualTo(200);
        turniScoperti.controlla();
        assertThat(con(daLeggere(coord), "TURNO_SCOPERTO", "2100-03-03")).isNull();
        // a turno finito non si vede più (scade)
        orologio.alle("2100-03-07T21:00:00");
        assertThat(con(daLeggere(coord), "TURNO_SCOPERTO", "2100-03-06")).isNull();
        assertThat(lontano).isNotBlank();
    }

    @Test
    void passaggioSottoControlloEUrgenteSoloPerChiHaClientiEIlFumettoNonRipete() throws Exception {
        var segr = come("segreteria@demo.leone");
        var staff = come("staff@demo.leone");
        var riepilogo = ok(segr.get("/api/avvisi/riepilogo"));
        assertThat(riepilogo.get("nuoviUrgenti")).asList().isEmpty();
        assertThat(((Number) riepilogo.get("aggiornaTraSecondi")).intValue()).isEqualTo(15);
        assertThat(((Number) ok(staff.get("/api/avvisi/riepilogo")).get("aggiornaTraSecondi")).intValue()).isEqualTo(30);
        String dopo = (String) riepilogo.get("ora");

        assertThat(segr.post("/api/accessi/passaggi", "{\"codice\":\"D0000001\"}").statusCode()).isEqualTo(200);
        assertThat(segr.post("/api/accessi/passaggi", "{\"codice\":\"D0000001\",\"verso\":\"USCITA\"}").statusCode()).isEqualTo(200);

        var urgenti = elenco(ok(segr.get("/api/avvisi/riepilogo?dopo=" + dopo)).get("nuoviUrgenti"));
        assertThat(urgenti).hasSizeGreaterThanOrEqualTo(2);
        var a = urgenti.getFirst();
        assertThat(a).containsEntry("tipo", "PERSONA_SOTTO_CONTROLLO").containsEntry("categoria", "URGENTE");
        assertThat(a.get("testo")).asString().startsWith("Sotto controllo: ");
        assertThat(mappa(a.get("collegamento"))).containsEntry("sezione", "clienti").containsEntry("rif", SOFIA_PERSONA);
        assertThat(urgenti.stream().map(x -> String.valueOf(x.get("titolo")))).anyMatch(x -> x.endsWith(" · uscita"));

        // chi ha solo «Fa i turni» non lo vede e non lo può nemmeno leggere
        assertThat(daLeggere(staff).stream().filter(x -> "PERSONA_SOTTO_CONTROLLO".equals(x.get("tipo")))).isEmpty();
        assertThat(staff.post("/api/avvisi/" + a.get("id") + "/letto", "").statusCode()).isEqualTo(404);

        // letto, non compare più nel fumetto con lo stesso «dopo»
        assertThat(segr.post("/api/avvisi/" + a.get("id") + "/letto", "").statusCode()).isEqualTo(204);
        assertThat(elenco(ok(segr.get("/api/avvisi/riepilogo?dopo=" + dopo)).get("nuoviUrgenti")).stream().map(x -> x.get("id"))).doesNotContain(a.get("id")).isNotEmpty();
        assertThat(((Number) ok(segr.get("/api/avvisi/riepilogo")).get("urgentiDaLeggere")).intValue()).isGreaterThanOrEqualTo(1);
    }

    @Test
    void ogniAccountLeggeIPropriAvvisiEIlSegnaTuttiRispettaLIstante() throws Exception {
        var admin = come("admin@demo.leone");
        UUID persona = UUID.fromString(MARTA);
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:a", persona));
        var marta = come("marta@demo.leone");
        var a = daLeggere(marta).stream().filter(x -> "Prova PROVA:a".equals(x.get("titolo"))).findFirst().orElseThrow();
        // idempotente: il secondo segna-letto non cambia l'istante
        assertThat(marta.post("/api/avvisi/" + a.get("id") + "/letto", "").statusCode()).isEqualTo(204);
        String lettoIl = (String) elenco(elenco(marta).get("giaLetti")).stream().filter(x -> a.get("id").equals(x.get("id"))).findFirst().orElseThrow().get("lettoIl");
        assertThat(marta.post("/api/avvisi/" + a.get("id") + "/letto", "").statusCode()).isEqualTo(204);
        assertThat(elenco(elenco(marta).get("giaLetti")).stream().filter(x -> a.get("id").equals(x.get("id"))).findFirst().orElseThrow()).containsEntry("lettoIl", lettoIl);
        assertThat(marta.post("/api/avvisi/" + UUID.randomUUID() + "/letto", "").statusCode()).isEqualTo(404);
        // un avviso a una persona non è di nessun altro, nemmeno dell'admin
        assertThat(admin.post("/api/avvisi/" + a.get("id") + "/letto", "").statusCode()).isEqualTo(404);

        // «segna tutti» fino a un istante: l'avviso più nuovo resta da leggere
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:b", persona));
        String fino = (String) ok(marta.get("/api/avvisi/riepilogo")).get("ora");
        Thread.sleep(20);
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:c", persona));
        var r = ok(marta.post("/api/avvisi/letti", js(m("fino", fino))));
        assertThat(((Number) r.get("segnati")).intValue()).isGreaterThanOrEqualTo(1);
        assertThat(daLeggere(marta).stream().map(x -> x.get("titolo"))).contains("Prova PROVA:c").doesNotContain("Prova PROVA:b");
    }

    private static Avvisi.NuovoAvviso nuovo(String chiave, UUID persona) {
        return new Avvisi.NuovoAvviso(chiave, null, "Prova " + chiave, "Testo di prova", null, new Avvisi.Collegamento("richieste", null), null, persona, null, null);
    }

    @Test
    void laStessaChiaveNonCreaUnSecondoAvvisoEIlTipoSpentoNonCreaNeMostra() throws Exception {
        UUID marta = UUID.fromString(MARTA);
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:doppio", marta));
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:doppio", marta));
        assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave = 'PROVA:doppio'", Long.class)).isEqualTo(1);

        var admin = come("admin@demo.leone");
        var mc = come("marta@demo.leone");
        try {
            assertThat(admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "RICHIESTA_DECISA", "acceso", false))))).statusCode()).isEqualTo(200);
            assertThat(daLeggere(mc).stream().filter(x -> "RICHIESTA_DECISA".equals(x.get("tipo")))).isEmpty();
            avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:spento", marta));
            assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave = 'PROVA:spento'", Long.class)).isZero();
        } finally {
            assertThat(admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "RICHIESTA_DECISA", "acceso", true))))).statusCode()).isEqualTo(200);
        }
        assertThat(daLeggere(mc).stream().map(x -> x.get("titolo"))).contains("Prova PROVA:doppio");
    }

    @Test
    void ilPermessoTolto_nonFaPiuVedereGliAvvisiNeiLetti() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var admin = come("admin@demo.leone");
        String t = turno(coord, "2100-02-06", "09:00", "10:00", LUCA);
        String id = creaId(come("staff@demo.leone"), "/api/richieste", js(m("tipo", "CAMBIO_ORARIO", "turnoId", t, "nuovoInizio", "10:00", "nuovoFine", "11:00")));
        var avviso = con(daLeggere(coord), "RICHIESTA_DA_GESTIRE", id);
        assertThat(coord.post("/api/avvisi/" + avviso.get("id") + "/letto", "").statusCode()).isEqualTo(204);
        senzaPermesso(admin, "COORDINATORE", "APPROVAZIONI", () -> {
            assertThat(con(elenco(elenco(coord).get("giaLetti")), "RICHIESTA_DA_GESTIRE", id)).isNull();
            assertThat(coord.post("/api/avvisi/" + avviso.get("id") + "/letto", "").statusCode()).isEqualTo(404);
            assertThat(elenco(ok(coord.get("/api/avvisi/riepilogo")).get("daFare")).stream().filter(v -> "RICHIESTE_TURNI".equals(v.get("codice")))).isEmpty();
        });
        assertThat(con(elenco(elenco(coord).get("giaLetti")), "RICHIESTA_DA_GESTIRE", id)).isNotNull();
    }

    @Test
    void ilDestinatarioCambiatoVaSoloAgliAvvisiNuovi() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2100-04-01T10:00:00");
        String t1 = turno(coord, "2100-04-02", "19:00", "20:00", null);
        turniScoperti.controlla();
        String prima = jdbc.queryForObject("select per_permesso from avviso_staff where chiave = ?", String.class, "TURNO_SCOPERTO:" + t1);
        assertThat(prima).isEqualTo("PIANIFICAZIONE");
        try {
            assertThat(admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "TURNO_SCOPERTO", "permesso", "APPROVAZIONI"))))).statusCode()).isEqualTo(200);
            String t2 = turno(coord, "2100-04-03", "19:00", "20:00", null);
            turniScoperti.controlla();
            assertThat(jdbc.queryForObject("select per_permesso from avviso_staff where chiave = ?", String.class, "TURNO_SCOPERTO:" + t2)).isEqualTo("APPROVAZIONI");
            assertThat(jdbc.queryForObject("select per_permesso from avviso_staff where chiave = ?", String.class, "TURNO_SCOPERTO:" + t1)).isEqualTo("PIANIFICAZIONE");
        } finally {
            assertThat(admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "TURNO_SCOPERTO", "permesso", "PIANIFICAZIONE"))))).statusCode()).isEqualTo(200);
        }
    }

    @Test
    void leImpostazioniHannoErroriAdueRigheESoloPerChiHaImpostazioni() throws Exception {
        var admin = come("admin@demo.leone");
        var imp = ok(admin.get("/api/avvisi/impostazioni"));
        assertThat(elenco(imp.get("tipi")).stream().map(x -> x.get("tipo"))).containsExactly("RICHIESTA_DA_GESTIRE", "RICHIESTA_PER_TE", "RICHIESTA_DECISA",
            "TURNO_SCOPERTO", "PERSONA_SOTTO_CONTROLLO", "CASSA_APERTA_DA_TROPPO");
        assertThat(imp).containsEntry("conservazioneGiorni", 90);

        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "BOH"))))), 400, null);
        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "TURNO_SCOPERTO", "permesso", "PAGAMENTI"))))), 400, null);
        var persona = admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "RICHIESTA_DECISA", "permesso", "CLIENTI")))));
        assertThat(persona.statusCode()).isEqualTo(400);
        assertThat(String.valueOf(json(persona).get("detail")).split("\n")).hasSize(2);
        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("tipi", List.of(m("tipo", "TURNO_SCOPERTO", "giorni", 15))))), 400, null);
        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 6))), 400, null);
        assertThat(admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 366))).body()).contains("da 7 a 365");

        for (String chi : List.of("coordinatore@demo.leone", "staff@demo.leone")) {
            assert403(come(chi).get("/api/avvisi/impostazioni"));
            assert403(come(chi).put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 90))));
        }
        assertThat(anonimo().get("/api/avvisi").statusCode()).isIn(401, 403);
    }

    @Test
    void laTendinaMostraAlPiu50DaLeggereEIGiaLettiRecentiAlPiu10() throws Exception {
        UUID marta = UUID.fromString(MARTA);
        for (int i = 0; i < 55; i++) avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:n" + i, marta));
        var c = come("marta@demo.leone");
        var e = elenco(c);
        assertThat(elenco(e.get("daLeggere"))).hasSize(50);
        assertThat(((Number) e.get("altriDaLeggere")).intValue()).isGreaterThanOrEqualTo(5);
        // 12 letti di cui uno vecchio di 20 giorni
        ok(c.post("/api/avvisi/letti", "{}"));
        jdbc.update("update avviso_staff_lettura set letto_il = now() - interval '20 days' where avviso_id in (select id from avviso_staff where chiave = 'PROVA:n0')");
        var dopo = elenco(c);
        assertThat(elenco(dopo.get("daLeggere"))).isEmpty();
        assertThat(elenco(dopo.get("giaLetti"))).hasSize(10);
        assertThat(elenco(dopo.get("giaLetti")).stream().map(x -> x.get("titolo"))).doesNotContain("Prova PROVA:n0");
    }

    @Test
    void laCassaAperta_daTroppoCreaLAvvisoELaChiusuraLoRitira() throws Exception {
        String cassaId = UUID.randomUUID().toString();
        String sessione = UUID.randomUUID().toString();
        jdbc.update("insert into cassa (id, nome, attiva, principale, ordine) values (?::uuid, 'Cassa di prova', false, false, 99)", cassaId);
        jdbc.update("insert into sessione_cassa (id, cassa_id, dal, aperta_il, esplicita, fondo) values (?::uuid, ?::uuid, '2100-05-01T00:00:00Z', '2100-05-01T05:00:00Z', true, 0)", sessione, cassaId);
        Integer ore = jdbc.queryForObject("select ore_avviso from impostazioni_cassa", Integer.class);
        try {
            jdbc.update("update impostazioni_cassa set ore_avviso = 2");
            orologio.alle("2100-05-01T08:00:00");   // la sessione è aperta alle 07:00 di Roma: da 1 ora
            cassa.controlla();
            assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave = ?", Long.class, "CASSA_APERTA_DA_TROPPO:" + sessione)).isZero();
            orologio.alle("2100-05-01T10:30:00");
            cassa.controlla();
            var segr = come("segreteria@demo.leone");
            var avviso = daLeggere(segr).stream().filter(a -> a.get("titolo").toString().startsWith("Cassa aperta da più di 2 ore") && a.get("testo").toString().contains("Cassa di prova")).findFirst();
            assertThat(avviso).isPresent();
            assertThat(avviso.get().get("testo").toString()).contains("«Cassa di prova» · aperta ").contains(" alle 07:00");
            assertThat(mappa(avviso.get().get("collegamento"))).containsEntry("sezione", "incassi");
            assertThat(con(daLeggere(come("staff@demo.leone")), "CASSA_APERTA_DA_TROPPO", "null")).isNull();
            jdbc.update("update sessione_cassa set chiusa_il = '2100-05-01T09:00:00Z', contati = 0 where id = ?::uuid", sessione);
            cassa.controlla();
            assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave = ?", Long.class, "CASSA_APERTA_DA_TROPPO:" + sessione)).isZero();
            // con 0 ore (mai) non nasce niente
            jdbc.update("update sessione_cassa set chiusa_il = null, contati = null where id = ?::uuid", sessione);
            jdbc.update("update impostazioni_cassa set ore_avviso = 0");
            cassa.controlla();
            assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave = ?", Long.class, "CASSA_APERTA_DA_TROPPO:" + sessione)).isZero();
        } finally {
            jdbc.update("update impostazioni_cassa set ore_avviso = ?", ore);
            jdbc.update("delete from sessione_cassa where id = ?::uuid", sessione);
            jdbc.update("delete from cassa where id = ?::uuid", cassaId);
        }
    }

    @Test
    void laCassaDaFareEPerChiHaPagamentiEGliAvvisiVecchiSiCancellano() throws Exception {
        assertThat(elenco(ok(come("segreteria@demo.leone").get("/api/avvisi/riepilogo")).get("daFare")).stream().map(v -> v.get("codice"))).contains("CASSA");
        assertThat(elenco(ok(come("staff@demo.leone").get("/api/avvisi/riepilogo")).get("daFare"))).isEmpty();

        // un avviso di 100 giorni fa (conservazione 90) si cancella, con le sue letture
        orologio.alle(LocalDateTime.now(ROMA).minusDays(100).withNano(0).toString());
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:vecchio", UUID.fromString(MARTA)));
        orologio.vero();
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:nuovo", UUID.fromString(MARTA)));
        assertThat(avvisi.pulisci()).isGreaterThanOrEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave = 'PROVA:vecchio'", Long.class)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave = 'PROVA:nuovo'", Long.class)).isEqualTo(1);
    }

    @Test
    void ilSalvataggioDellAvvisoCheFallisceNonFaFallireLOperazione() throws Exception {
        var tx = new org.springframework.transaction.support.TransactionTemplate(transazioni);
        // la persona non esiste: il salvataggio dell'avviso va contro la chiave esterna, ma l'operazione che l'ha chiesto resta riuscita
        String esito = tx.execute(s -> {
            jdbc.update("update impostazioni_avvisi_staff set conservazione_giorni = conservazione_giorni");
            avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:fk", UUID.randomUUID()));
            return "riuscita";
        });
        assertThat(esito).isEqualTo("riuscita");
        assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave = 'PROVA:fk'", Long.class)).isZero();
        // un avviso mal formato non solleva niente a chi lo chiede
        org.assertj.core.api.Assertions.assertThatCode(() -> tx.execute(s -> {
            avvisi.crea(TipoAvviso.RICHIESTA_DECISA, new Avvisi.NuovoAvviso("PROVA:senza-persona", null, "Titolo", null, null, null, null, null, null, null));
            return null;
        })).doesNotThrowAnyException();
        // e se l'operazione fallisce (rollback) l'avviso non nasce
        try {
            tx.execute(s -> {
                avvisi.crea(TipoAvviso.RICHIESTA_DECISA, nuovo("PROVA:rollback", UUID.fromString(MARTA)));
                throw new IllegalStateException("operazione fallita");
            });
        } catch (IllegalStateException atteso) {
            // previsto
        }
        assertThat(jdbc.queryForObject("select count(*) from avviso_staff where chiave like 'PROVA:rollback' or chiave = 'PROVA:senza-persona'", Long.class)).isZero();
    }

    @Test
    void ilTurnoAssegnatoOAnnullatoNonEPiuScopertoSubito() throws Exception {
        var coord = come("coordinatore@demo.leone");
        orologio.alle("2100-06-01T10:00:00");
        String assegnato = turno(coord, "2100-06-02", "19:00", "20:00", null);
        String annullato = turno(coord, "2100-06-03", "19:00", "20:00", null);
        turniScoperti.controlla();
        assertThat(con(daLeggere(coord), "TURNO_SCOPERTO", "2100-06-02")).isNotNull();
        assertThat(con(daLeggere(coord), "TURNO_SCOPERTO", "2100-06-03")).isNotNull();
        // senza aspettare il giro orario
        assertThat(coord.put("/api/turni/" + assegnato, js(m("postazioneId", ATRIO, "data", "2100-06-02", "inizio", "19:00", "fine", "20:00", "personaId", LUCA))).statusCode()).isEqualTo(200);
        assertThat(coord.post("/api/turni/" + annullato + "/annulla", "").statusCode()).isEqualTo(200);
        assertThat(con(daLeggere(coord), "TURNO_SCOPERTO", "2100-06-02")).isNull();
        assertThat(con(daLeggere(coord), "TURNO_SCOPERTO", "2100-06-03")).isNull();
    }

    @Test
    void ilTurnoScopertoScadeAFineTurnoAncheNelGiornoDelCambioDOra() throws Exception {
        // 25/10/2026: alle 3:00 l'ora legale diventa solare; il turno 10:00–11:00 finisce alle 10:00 UTC
        String postazione = ATRIO;
        String turno = UUID.randomUUID().toString();
        jdbc.update("insert into turno (id, persona_id, postazione_id, data, inizio, fine) values (?::uuid, null, ?::uuid, '2026-10-25', '10:00', '11:00')", turno, postazione);
        try {
            orologio.alle("2026-10-25T09:30:00");
            turniScoperti.controlla();
            assertThat(jdbc.queryForObject("select to_char(scade_il at time zone 'UTC', 'YYYY-MM-DD HH24:MI') from avviso_staff where chiave = ?", String.class, "TURNO_SCOPERTO:" + turno))
                .isEqualTo("2026-10-25 10:00");
            orologio.alle("2026-10-25T10:30:00");
            assertThat(con(daLeggere(come("coordinatore@demo.leone")), "TURNO_SCOPERTO", "2026-10-25")).as("alle 10:30 il turno non è finito").isNotNull();
            orologio.alle("2026-10-25T11:30:00");
            assertThat(con(daLeggere(come("coordinatore@demo.leone")), "TURNO_SCOPERTO", "2026-10-25")).as("alle 11:30 è scaduto").isNull();
        } finally {
            jdbc.update("delete from avviso_staff where chiave = ?", "TURNO_SCOPERTO:" + turno);
            jdbc.update("delete from turno where id = ?::uuid", turno);
        }
    }
}
