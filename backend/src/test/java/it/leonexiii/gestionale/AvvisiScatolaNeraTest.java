package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import it.leonexiii.gestionale.cassa.AvvisiCassa;
import it.leonexiii.gestionale.notifiche.Avvisi;
import it.leonexiii.gestionale.notifiche.TipoAvviso;
import it.leonexiii.gestionale.staff.AvvisiTurniScoperti;
import java.lang.reflect.Method;
import java.net.http.HttpResponse;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Test in scatola nera per Notifiche fase 1: campanella per lo staff (brief di lavoro §2–§3–§7, eliminato dopo l'unione nella PR #82;
 * docs/adr/0039-notifiche.md). Scritti esclusivamente dal brief e dall'ADR, senza leggere l'implementazione.
 *
 * Isolamento: ogni test usa turni in date dedicate (2029+), braccialetti/persone/account propri, e ripristina in
 * {@code finally} ogni impostazione, ruolo, assegnazione o impianto temporaneo.
 */
@SuppressWarnings("unchecked")
class AvvisiScatolaNeraTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String SEDE = "00000000-0000-0000-0000-0000000000a1";
    static final String DISCIPLINA = "00000000-0000-0000-0000-0000000000d1";
    static final String ATRIO = "00000000-0000-0000-0000-000000000405";
    static final String SPOGL_M_1 = "00000000-0000-0000-0000-000000000401";
    static final String PAOLO = "00000000-0000-0000-0000-000000000102";
    static final String LUCA = "00000000-0000-0000-0000-000000000103";
    static final String GIULIA = "00000000-0000-0000-0000-000000000104";
    static final String MARTA = "00000000-0000-0000-0000-000000000105";
    static final String ACCOUNT_GIULIA = "00000000-0000-0000-0000-000000000204";
    static final String ACCOUNT_MARTA = "00000000-0000-0000-0000-000000000205";

    private static final AtomicInteger GIORNO_TURNO = new AtomicInteger(1);

    @Autowired
    Avvisi avvisi;
    @Autowired
    AvvisiTurniScoperti avvisiTurniScoperti;
    @Autowired
    AvvisiCassa avvisiCassa;
    @Autowired
    ApplicationContext contesto;
    @Autowired
    JdbcTemplate db;

    ClientApi admin, coord, segr, staff, giulia, marta;

    @BeforeEach
    void entro() throws Exception {
        admin = come("admin@demo.leone");
        coord = come("coordinatore@demo.leone");
        segr = come("segreteria@demo.leone");
        staff = come("staff@demo.leone");
        giulia = come("giulia@demo.leone");
        marta = come("marta@demo.leone");
    }

    // ── Aiuti generici ────────────────────────────────────────────────────────────────────────────────────────

    private static String giornoFuturoUnico() {
        return LocalDate.of(2029, 1, 1).plusDays(GIORNO_TURNO.getAndIncrement()).toString();
    }

    private static String nuovoCodice() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase();
    }

    private static int num(Object o) { return ((Number) o).intValue(); }

    private String creaTurno(String postazione, String data, String inizio, String fine, String persona) throws Exception {
        return creaId(coord, "/api/turni", js(m("postazioneId", postazione, "data", data, "inizio", inizio, "fine", fine, "personaId", persona)));
    }

    private Map<String, Object> elencoAvvisi(ClientApi c) throws Exception {
        return ok(c.get("/api/avvisi"));
    }

    private Map<String, Object> riepilogo(ClientApi c) throws Exception {
        return ok(c.get("/api/avvisi/riepilogo"));
    }

    private Map<String, Object> riepilogoDopo(ClientApi c, String dopo) throws Exception {
        return ok(c.get("/api/avvisi/riepilogo?dopo=" + dopo));
    }

    private List<Map<String, Object>> daLeggere(ClientApi c) throws Exception {
        return elenco(elencoAvvisi(c).get("daLeggere"));
    }

    private List<Map<String, Object>> giaLetti(ClientApi c) throws Exception {
        return elenco(elencoAvvisi(c).get("giaLetti"));
    }

    private List<Map<String, Object>> tuttiVisibili(ClientApi c) throws Exception {
        var r = elencoAvvisi(c);
        List<Map<String, Object>> out = new ArrayList<>();
        out.addAll(elenco(r.get("daLeggere")));
        out.addAll(elenco(r.get("giaLetti")));
        return out;
    }

    private static List<Map<String, Object>> perTipoERif(List<Map<String, Object>> lista, String tipo, String rif) {
        return lista.stream().filter(a -> tipo.equals(a.get("tipo"))
            && a.get("collegamento") != null
            && rif.equals(mappa(a.get("collegamento")).get("rif"))).toList();
    }

    private static List<Map<String, Object>> perTipoETitolo(List<Map<String, Object>> lista, String tipo, String pezzoTitolo) {
        return lista.stream().filter(a -> tipo.equals(a.get("tipo"))
            && String.valueOf(a.get("titolo")).contains(pezzoTitolo)).toList();
    }

    /** Esegue il lavoro pianificato PuliziaAvvisi tramite @Scheduled senza leggere il sorgente. */
    private void eseguiPuliziaAvvisi() throws Exception {
        Object bean = contesto.getBeansOfType(Object.class).values().stream()
            .filter(b -> b.getClass().getName().contains("PuliziaAvvisi"))
            .findFirst().orElseThrow(() -> new AssertionError("Bean PuliziaAvvisi non trovato nel contesto"));
        Method schedulato = null;
        for (Class<?> c = bean.getClass(); c != null && schedulato == null; c = c.getSuperclass()) {
            for (Method method : c.getDeclaredMethods()) {
                if (method.isAnnotationPresent(Scheduled.class) && method.getParameterCount() == 0) {
                    schedulato = method;
                    break;
                }
            }
        }
        assertThat(schedulato).as("Metodo @Scheduled su PuliziaAvvisi").isNotNull();
        schedulato.setAccessible(true);
        schedulato.invoke(bean);
    }

    private record RuoloTemp(String codice, String assegnazioneId) {}

    private RuoloTemp assegnaRuoloTemp(String accountId, String impiantoId, List<String> permessi) throws Exception {
        String codice = (String) creato(admin.post("/api/ruoli", js(m("nome", "TempAvv " + sfx())))).get("codice");
        assertThat(admin.put("/api/ruoli/" + codice, js(m("nome", "TempAvv " + sfx(), "permessi", permessi))).statusCode()).isEqualTo(204);
        Map<String, Object> body = m("accountId", accountId);
        if (impiantoId != null) body.put("impiantoId", impiantoId);
        String assId = creaId(admin, "/api/ruoli/" + codice + "/assegnazioni", js(body));
        return new RuoloTemp(codice, assId);
    }

    private void rimuoviRuoloTemp(RuoloTemp rt) {
        if (rt == null) return;
        try { admin.delete("/api/assegnazioni/" + rt.assegnazioneId()); } catch (Exception ignored) {}
        try { admin.delete("/api/ruoli/" + rt.codice()); } catch (Exception ignored) {}
    }

    private record UtenteNuovo(ClientApi client, String accountId, String personaId) {}

    private UtenteNuovo creaAccountStaff(String nome) throws Exception {
        String email = nome.toLowerCase() + "." + sfx() + "@example.org";
        var creato = creato(admin.post("/api/account", js(m("nome", nome, "cognome", "AvvProva", "email", email, "ruolo", "STAFF"))));
        String accountId = (String) creato.get("accountId");
        String tempPwd = (String) creato.get("password");
        ClientApi c = comeNuovo(email, tempPwd);
        assertThat(c.put("/api/me/password", js(m("attuale", tempPwd, "nuova", "PasswordAvvisi123"))).statusCode()).isEqualTo(204);
        String personaId = (String) ok(c.get("/api/me")).get("personaId");
        return new UtenteNuovo(c, accountId, personaId);
    }

    private void modificaImpostazioniAvvisi(Map<String, Object> imp) throws Exception {
        ok(admin.put("/api/avvisi/impostazioni", js(imp)));
    }

    private Map<String, Object> copiaImpostazioni(Map<String, Object> orig) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("conservazioneGiorni", orig.get("conservazioneGiorni"));
        List<Map<String, Object>> tipi = new ArrayList<>();
        for (var t : elenco(orig.get("tipi"))) {
            tipi.add(m("tipo", t.get("tipo"), "acceso", t.get("acceso"), "permesso", t.get("permesso"), "giorni", t.get("giorni")));
        }
        out.put("tipi", tipi);
        return out;
    }

    private Map<String, Object> tipoIn(Map<String, Object> imp, String tipo) {
        return elenco(imp.get("tipi")).stream().filter(t -> tipo.equals(t.get("tipo"))).findFirst().orElseThrow();
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.1 · Richiesta nuova -> coordinatore, ambito impianto, ADMIN sì, solo TURNI no
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void richiestaNuovaVisibilePerPermessoEAmbitoImpianto() throws Exception {
        String altroImpianto = UUID.randomUUID().toString();
        db.update("insert into impianto (id, sede_id, disciplina_id, nome) values (?::uuid, ?::uuid, ?::uuid, ?)",
            altroImpianto, SEDE, DISCIPLINA, "Impianto Y " + sfx());
        RuoloTemp ruoloY = null;
        try {
            ruoloY = assegnaRuoloTemp(ACCOUNT_GIULIA, altroImpianto, List.of("APPROVAZIONI"));
            int primaCoord = num(riepilogo(coord).get("daLeggere"));

            String giorno = giornoFuturoUnico();
            String t = creaTurno(ATRIO, giorno, "09:00", "11:00", LUCA);
            String rid = creaId(staff, "/api/richieste",
                js(m("tipo", "CAMBIO_ORARIO", "turnoId", t, "nuovoInizio", "10:00", "nuovoFine", "12:00")));

            // Coordinatore con APPROVAZIONI su Piscina: vede l'avviso e daLeggere cresce di 1
            assertThat(num(riepilogo(coord).get("daLeggere"))).isEqualTo(primaCoord + 1);
            var avvCoord = perTipoERif(daLeggere(coord), "RICHIESTA_DA_GESTIRE", rid);
            assertThat(avvCoord).hasSize(1);
            assertThat(mappa(avvCoord.getFirst().get("collegamento"))).containsEntry("sezione", "approva").containsEntry("rif", rid);
            assertThat(String.valueOf(avvCoord.getFirst().get("titolo"))).contains("cambio orario");
            assertThat(String.valueOf(avvCoord.getFirst().get("testo"))).contains("10:00");

            // ADMIN (ambito pieno): vede lo stesso avviso
            assertThat(perTipoERif(daLeggere(admin), "RICHIESTA_DA_GESTIRE", rid)).hasSize(1);

            // Staff con solo TURNI: non lo vede
            assertThat(perTipoERif(tuttiVisibili(staff), "RICHIESTA_DA_GESTIRE", rid)).isEmpty();

            // Coordinatore con APPROVAZIONI solo sull'impianto Y: non lo vede
            assertThat(perTipoERif(tuttiVisibili(giulia), "RICHIESTA_DA_GESTIRE", rid)).isEmpty();
        } finally {
            rimuoviRuoloTemp(ruoloY);
            db.update("delete from impianto where id = ?::uuid", altroImpianto);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.2 · Autore escluso (R4)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void autoreEsclusoNonVedeProprioAvvisoPerPermesso() throws Exception {
        RuoloTemp ruoloMarta = null;
        try {
            ruoloMarta = assegnaRuoloTemp(ACCOUNT_MARTA, IMPIANTO, List.of("APPROVAZIONI"));
            String giorno = giornoFuturoUnico();
            String tPaolo = creaTurno(ATRIO, giorno, "09:00", "11:00", PAOLO);
            String rid = creaId(coord, "/api/richieste",
                js(m("tipo", "CAMBIO_ORARIO", "turnoId", tPaolo, "nuovoInizio", "10:00", "nuovoFine", "12:00")));

            // Paolo (coord, autore della richiesta) NON vede il proprio avviso
            assertThat(perTipoERif(tuttiVisibili(coord), "RICHIESTA_DA_GESTIRE", rid)).isEmpty();
            // Marta (altro coordinatore con APPROVAZIONI su Piscina) e admin lo vedono
            assertThat(perTipoERif(daLeggere(marta), "RICHIESTA_DA_GESTIRE", rid)).hasSize(1);
            assertThat(perTipoERif(daLeggere(admin), "RICHIESTA_DA_GESTIRE", rid)).hasSize(1);
        } finally {
            rimuoviRuoloTemp(ruoloMarta);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.3, §7.4, §7.5 · Fasi sostituzione, rivolta a te, annullata e ritiri (S1, R12)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void fasiSostituzioneApertaAccettazioneApprovazioneERitiroAncheDaiGiaLetti() throws Exception {
        String giorno = giornoFuturoUnico();
        String t = creaTurno(ATRIO, giorno, "09:00", "11:00", LUCA);

        // 1) Sostituzione aperta -> "cerca un sostituto"
        String rid = creaId(staff, "/api/richieste", js(m("tipo", "SOSTITUZIONE", "turnoId", t)));
        var fase1 = perTipoERif(daLeggere(coord), "RICHIESTA_DA_GESTIRE", rid);
        assertThat(fase1).hasSize(1);
        assertThat(String.valueOf(fase1.getFirst().get("titolo"))).contains("cerca un sostituto");

        // Coord lo segna letto: al ritiro dovra' sparire anche da giaLetti (R12)
        String idAvvFase1 = (String) fase1.getFirst().get("id");
        assertThat(coord.post("/api/avvisi/" + idAvvFase1 + "/letto", "{}").statusCode()).isEqualTo(204);
        assertThat(giaLetti(coord)).extracting(a -> a.get("id")).contains(idAvvFase1);

        // 2) Marta accetta -> fase1 sparisce (anche da giaLetti!), nasce "prende il turno"
        ok(marta.post("/api/richieste/" + rid + "/accetta", ""));
        assertThat(tuttiVisibili(coord)).extracting(a -> a.get("id")).doesNotContain(idAvvFase1);
        var fase2 = perTipoERif(daLeggere(coord), "RICHIESTA_DA_GESTIRE", rid);
        assertThat(fase2).hasSize(1);
        assertThat(String.valueOf(fase2.getFirst().get("titolo"))).contains("prende il turno");
        String idAvvFase2 = (String) fase2.getFirst().get("id");
        assertThat(coord.post("/api/avvisi/" + idAvvFase2 + "/letto", "{}").statusCode()).isEqualTo(204);

        // 3) Coord approva -> nessun RICHIESTA_DA_GESTIRE resta (neanche tra i letti); Luca riceve RICHIESTA_DECISA
        ok(coord.post("/api/richieste/" + rid + "/approva", js(m("nota", "Ok"))));
        assertThat(perTipoERif(tuttiVisibili(coord), "RICHIESTA_DA_GESTIRE", rid)).isEmpty();
        var decisa = perTipoERif(daLeggere(staff), "RICHIESTA_DECISA", rid);
        assertThat(decisa).hasSize(1);
        assertThat(decisa.getFirst()).containsEntry("titolo", "La tua richiesta è stata approvata");
        assertThat(mappa(decisa.getFirst().get("collegamento"))).containsEntry("sezione", "richieste");
    }

    @Test
    void sostituzioneRivoltaACollegaRifiutoPropostaEAnnullamento() throws Exception {
        // 1) Rivolta a Marta: solo Marta ha RICHIESTA_PER_TE, nessun coordinatore ha RICHIESTA_DA_GESTIRE
        String giorno1 = giornoFuturoUnico();
        String t1 = creaTurno(ATRIO, giorno1, "09:00", "11:00", LUCA);
        String rid1 = creaId(staff, "/api/richieste", js(m("tipo", "SOSTITUZIONE", "turnoId", t1, "collegaId", MARTA)));

        var perMarta = perTipoERif(daLeggere(marta), "RICHIESTA_PER_TE", rid1);
        assertThat(perMarta).hasSize(1);
        assertThat(String.valueOf(perMarta.getFirst().get("titolo"))).contains("sostituzione");
        assertThat(perTipoERif(tuttiVisibili(coord), "RICHIESTA_DA_GESTIRE", rid1)).isEmpty();
        assertThat(perTipoERif(tuttiVisibili(giulia), "RICHIESTA_PER_TE", rid1)).isEmpty();

        // Marta rifiuta -> il suo RICHIESTA_PER_TE sparisce, coord riceve "cerca un sostituto"
        ok(marta.post("/api/richieste/" + rid1 + "/rifiuta", ""));
        assertThat(perTipoERif(tuttiVisibili(marta), "RICHIESTA_PER_TE", rid1)).isEmpty();
        var aCoord = perTipoERif(daLeggere(coord), "RICHIESTA_DA_GESTIRE", rid1);
        assertThat(aCoord).hasSize(1);
        assertThat(String.valueOf(aCoord.getFirst().get("titolo"))).contains("cerca un sostituto");

        // Coordinatore propone a Giulia -> Giulia riceve "Ti è proposta una sostituzione"
        ok(coord.post("/api/richieste/" + rid1 + "/proponi", js(m("collegaId", GIULIA))));
        var perGiulia = perTipoERif(daLeggere(giulia), "RICHIESTA_PER_TE", rid1);
        assertThat(perGiulia).hasSize(1);
        assertThat(perGiulia.getFirst()).containsEntry("titolo", "Ti è proposta una sostituzione");

        // 2) Annullata dal richiedente -> spariscono gli avvisi della richiesta, nessun RICHIESTA_DECISA
        String giorno2 = giornoFuturoUnico();
        String t2 = creaTurno(ATRIO, giorno2, "10:00", "12:00", LUCA);
        String rid2 = creaId(staff, "/api/richieste",
            js(m("tipo", "CAMBIO_ORARIO", "turnoId", t2, "nuovoInizio", "11:00", "nuovoFine", "13:00")));
        assertThat(perTipoERif(daLeggere(coord), "RICHIESTA_DA_GESTIRE", rid2)).hasSize(1);

        ok(staff.post("/api/richieste/" + rid2 + "/annulla", ""));
        assertThat(perTipoERif(tuttiVisibili(coord), "RICHIESTA_DA_GESTIRE", rid2)).isEmpty();
        assertThat(perTipoERif(tuttiVisibili(staff), "RICHIESTA_DECISA", rid2)).isEmpty();
    }

    @Test
    void scambioTraColleghiAccettazioneERifiutoEPassaggioFermatoAlTornello() throws Exception {
        // 1) Scambio rifiutato dal collega -> RICHIESTA_PER_TE ("ti propone uno scambio") -> sparisce e nasce RICHIESTA_DECISA ("ha rifiutato lo scambio")
        String g1 = giornoFuturoUnico();
        String tLuca1 = creaTurno(ATRIO, g1, "09:00", "10:00", LUCA);
        String tGiulia1 = creaTurno(ATRIO, g1, "11:00", "12:00", GIULIA);
        String ridRif = creaId(staff, "/api/richieste", js(m("tipo", "SCAMBIO", "turnoId", tLuca1, "turnoCollegaId", tGiulia1)));

        var perGiulia = perTipoERif(daLeggere(giulia), "RICHIESTA_PER_TE", ridRif);
        assertThat(perGiulia).hasSize(1);
        assertThat(String.valueOf(perGiulia.getFirst().get("titolo"))).contains("ti propone uno scambio");

        ok(giulia.post("/api/richieste/" + ridRif + "/rifiuta", ""));
        assertThat(perTipoERif(tuttiVisibili(giulia), "RICHIESTA_PER_TE", ridRif)).isEmpty();
        var decRif = perTipoERif(daLeggere(staff), "RICHIESTA_DECISA", ridRif);
        assertThat(decRif).hasSize(1);
        assertThat(String.valueOf(decRif.getFirst().get("titolo"))).contains("ha rifiutato lo scambio");

        // 2) Scambio accettato dal collega -> sparisce RICHIESTA_PER_TE e i coordinatori ricevono "chiedono uno scambio"
        String g2 = giornoFuturoUnico();
        String tLuca2 = creaTurno(ATRIO, g2, "09:00", "10:00", LUCA);
        String tMarta2 = creaTurno(ATRIO, g2, "11:00", "12:00", MARTA);
        String ridAcc = creaId(staff, "/api/richieste", js(m("tipo", "SCAMBIO", "turnoId", tLuca2, "turnoCollegaId", tMarta2)));
        assertThat(perTipoERif(daLeggere(marta), "RICHIESTA_PER_TE", ridAcc)).hasSize(1);

        ok(marta.post("/api/richieste/" + ridAcc + "/accetta", ""));
        assertThat(perTipoERif(tuttiVisibili(marta), "RICHIESTA_PER_TE", ridAcc)).isEmpty();
        var aCoord = perTipoERif(daLeggere(coord), "RICHIESTA_DA_GESTIRE", ridAcc);
        assertThat(aCoord).hasSize(1);
        assertThat(String.valueOf(aCoord.getFirst().get("titolo"))).contains("chiedono uno scambio");
        ok(coord.post("/api/richieste/" + ridAcc + "/approva", js(m("nota", "Ok"))));
        assertThat(perTipoERif(tuttiVisibili(coord), "RICHIESTA_DA_GESTIRE", ridAcc)).isEmpty();

        // 3) Passaggio sotto controllo fermato dal tornello (rosso) -> titolo "· non passato"
        String pRosso = creaId(segr, "/api/clienti", js(m("nome", "Fermato", "cognome", "Rosso", "dataNascita", "1995-01-01")));
        String codRosso = nuovoCodice();
        creaId(segr, "/api/accessi/persone/" + pRosso + "/braccialetti", js(m("codice", codRosso, "cauzione", false)));
        creaId(segr, "/api/accessi/ban", js(m("tipo", "SORVEGLIANZA", "personaId", pRosso, "motivo", "Quota da saldare")));

        var esitoRosso = ok(staff.post("/api/accessi/passaggi", js(m("codice", codRosso))));
        assertThat(esitoRosso).containsEntry("verde", false);
        var avvRosso = perTipoERif(daLeggere(segr), "PERSONA_SOTTO_CONTROLLO", pRosso);
        assertThat(avvRosso).hasSize(1);
        assertThat(String.valueOf(avvRosso.getFirst().get("titolo"))).contains("Fermato Rosso").contains("· non passato");
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.6 & §7.7 · Senza sostituto e turni scoperti (S1, S2, allineamento, giorni)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void senzaSostitutoETurnoScopertoAllineamentoEGiorni() throws Exception {
        Map<String, Object> impOrig = ok(admin.get("/api/avvisi/impostazioni"));
        // Usiamo un orologio fisso nel futuro isolato (2029-11-10) solo per questo test, poi torna vero
        LocalDate base = LocalDate.of(2029, 11, 10);
        String fra2 = base.plusDays(2).toString();
        String fra5 = base.plusDays(5).toString();
        String t2 = null, t5 = null;
        try {
            orologio.alle(base + "T08:00");

            // Turno tra 2 giorni: sostituzione chiusa "senza sostituto" -> RICHIESTA_DECISA a Luca + turno scoperto
            t2 = creaTurno(ATRIO, fra2, "14:00", "16:00", LUCA);
            String rid = creaId(staff, "/api/richieste", js(m("tipo", "SOSTITUZIONE", "turnoId", t2)));
            ok(coord.post("/api/richieste/" + rid + "/senza-sostituto", ""));

            var decisa = perTipoERif(daLeggere(staff), "RICHIESTA_DECISA", rid);
            assertThat(decisa).hasSize(1);
            assertThat(decisa.getFirst()).containsEntry("titolo", "Nessun sostituto: il turno resta da assegnare");

            // Turno scoperto tra 5 giorni (fuori dalla finestra di default = 3 giorni)
            t5 = creaTurno(SPOGL_M_1, fra5, "15:00", "17:00", null);

            // controlla() con giorni = 3: crea avviso per fra2, NON per fra5
            avvisiTurniScoperti.controlla();
            assertThat(perTipoERif(daLeggere(coord), "TURNO_SCOPERTO", fra2)).hasSize(1);
            assertThat(perTipoERif(tuttiVisibili(coord), "TURNO_SCOPERTO", fra5)).isEmpty();

            // Secondo controlla(): non duplica
            avvisiTurniScoperti.controlla();
            assertThat(perTipoERif(daLeggere(coord), "TURNO_SCOPERTO", fra2)).hasSize(1);

            // Con giorni = 7: compare anche fra5!
            Map<String, Object> con7 = copiaImpostazioni(impOrig);
            tipoIn(con7, "TURNO_SCOPERTO").put("giorni", 7);
            modificaImpostazioniAvvisi(con7);
            avvisiTurniScoperti.controlla();
            assertThat(perTipoERif(daLeggere(coord), "TURNO_SCOPERTO", fra5)).hasSize(1);

            // Assegnando il turno t2 a Luca e rilanciando controlla(): l'avviso su fra2 viene ritirato!
            ok(coord.put("/api/turni/" + t2, js(m("postazioneId", ATRIO, "data", fra2, "inizio", "14:00", "fine", "16:00", "personaId", LUCA))));
            avvisiTurniScoperti.controlla();
            assertThat(perTipoERif(tuttiVisibili(coord), "TURNO_SCOPERTO", fra2)).isEmpty();
        } finally {
            modificaImpostazioniAvvisi(copiaImpostazioni(impOrig));
            if (t2 != null) try { coord.post("/api/turni/" + t2 + "/annulla", ""); } catch (Exception ignored) {}
            if (t5 != null) try { coord.post("/api/turni/" + t5 + "/annulla", ""); } catch (Exception ignored) {}
            orologio.vero();
            avvisiTurniScoperti.controlla();
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.8 & §7.9 · Sotto controllo, 404 su non visibile, fumetto (R19) e aggiornaTraSecondi (R18)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void personaSottoControlloPassaggiFumetto404EAggiornaTraSecondi() throws Exception {
        // aggiornaTraSecondi: 15 per chi ha CLIENTI, 30 per chi ha solo TURNI
        var riepSegr0 = riepilogo(segr);
        assertThat(riepSegr0).containsEntry("aggiornaTraSecondi", 15);
        assertThat(elenco(riepSegr0.get("nuoviUrgenti"))).isEmpty(); // senza dopo -> []
        String oraPrima = (String) riepSegr0.get("ora");

        assertThat(riepilogo(staff)).containsEntry("aggiornaTraSecondi", 30);

        // Crea persona + braccialetto + golden pass (cosi passa verde -> "entrata") + blocco SORVEGLIANZA
        String p = creaId(segr, "/api/clienti", js(m("nome", "Sotto", "cognome", "Controllo" + sfx().substring(0, 3), "dataNascita", "1990-01-01")));
        String codice = nuovoCodice();
        creaId(segr, "/api/accessi/persone/" + p + "/braccialetti", js(m("codice", codice, "cauzione", false)));
        creaId(coord, "/api/accessi/persone/" + p + "/golden-pass", js(m("motivo", "Prova avvisi")));
        creaId(segr, "/api/accessi/ban", js(m("tipo", "SORVEGLIANZA", "personaId", p, "motivo", "Chiedere documento")));

        // Passaggio 1
        ok(staff.post("/api/accessi/passaggi", js(m("codice", codice))));

        // Segreteria (CLIENTI): vede PERSONA_SOTTO_CONTROLLO URGENTE con collegamento clienti/{p}
        var avvisiP = perTipoERif(daLeggere(segr), "PERSONA_SOTTO_CONTROLLO", p);
        assertThat(avvisiP).hasSize(1);
        var avv1 = avvisiP.getFirst();
        assertThat(avv1).containsEntry("categoria", "URGENTE");
        assertThat(String.valueOf(avv1.get("titolo"))).contains("Sotto").contains("· entrata");
        assertThat(String.valueOf(avv1.get("testo"))).contains("Chiedere documento");
        assertThat(mappa(avv1.get("collegamento"))).containsEntry("sezione", "clienti").containsEntry("rif", p);
        String idAvv1 = (String) avv1.get("id");

        // Staff (solo TURNI): NON lo vede e POST /{id}/letto da' 404 (non 403!)
        assertThat(perTipoERif(tuttiVisibili(staff), "PERSONA_SOTTO_CONTROLLO", p)).isEmpty();
        assertThat(staff.post("/api/avvisi/" + idAvv1 + "/letto", "{}").statusCode()).isEqualTo(404);

        // Fumetto (R19): con dopo = oraPrima -> contiene avv1; dopo letto -> sparisce da nuoviUrgenti
        var conDopo = riepilogoDopo(segr, oraPrima);
        assertThat(elenco(conDopo.get("nuoviUrgenti"))).extracting(a -> a.get("id")).contains(idAvv1);
        assertThat(segr.post("/api/avvisi/" + idAvv1 + "/letto", "{}").statusCode()).isEqualTo(204);
        assertThat(elenco(riepilogoDopo(segr, oraPrima).get("nuoviUrgenti"))).extracting(a -> a.get("id")).doesNotContain(idAvv1);

        // Passaggio 2 -> un secondo avviso (due passaggi = due avvisi)
        ok(staff.post("/api/accessi/passaggi", js(m("codice", codice))));
        assertThat(perTipoERif(tuttiVisibili(segr), "PERSONA_SOTTO_CONTROLLO", p)).hasSize(2);
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.10 · Cassa aperta da troppo (S4, allineamento, ore_avviso = 0)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void cassaApertaDaTroppoAllineamentoChiusuraEOreZero() throws Exception {
        var paginaCassa0 = ok(segr.get("/api/cassa"));
        Map<String, Object> impCassaOrig = mappa(paginaCassa0.get("impostazioni"));
        String cassaId = (String) elenco(paginaCassa0.get("casse")).stream()
            .filter(c -> Boolean.TRUE.equals(c.get("principale"))).findFirst().orElseThrow().get("id");

        try {
            // Imposta oreAvviso = 2 (mantenendo le altre impostazioni)
            Map<String, Object> imp2 = new LinkedHashMap<>(impCassaOrig);
            imp2.put("oreAvviso", 2);
            ok(admin.put("/api/cassa/impostazioni", js(imp2)));

            // Chiudi eventuale sessione aperta e aprine una nuova alle 08:00 del 2031-03-10
            orologio.alle("2031-03-10T07:50");
            var conf = ok(segr.post("/api/cassa/casse/" + cassaId + "/confronta", js(m("contati", 0))));
            double attesi = ((Number) mappa(mappa(conf.get("sessione")).get("conti")).get("attesi")).doubleValue();
            ok(segr.post("/api/cassa/casse/" + cassaId + "/chiudi", js(m("contati", attesi, "lasciato", Math.min(100, attesi)))));

            orologio.alle("2031-03-10T08:00");
            ok(segr.post("/api/cassa/casse/" + cassaId + "/apri", "{}"));

            // Dopo 3 ore (11:00) -> AvvisiCassa.controlla() crea l'avviso per PAGAMENTI
            orologio.alle("2031-03-10T11:00");
            avvisiCassa.controlla();
            var avvCassa = elenco(elencoAvvisi(segr).get("daLeggere")).stream()
                .filter(a -> "CASSA_APERTA_DA_TROPPO".equals(a.get("tipo"))).toList();
            assertThat(avvCassa).isNotEmpty();
            assertThat(String.valueOf(avvCassa.getFirst().get("titolo"))).contains("2 ore");
            assertThat(mappa(avvCassa.getFirst().get("collegamento"))).containsEntry("sezione", "incassi");
            // Staff senza PAGAMENTI non lo vede
            assertThat(tuttiVisibili(staff).stream().filter(a -> "CASSA_APERTA_DA_TROPPO".equals(a.get("tipo"))).toList()).isEmpty();

            // oreAvviso = 0 -> nessun avviso
            Map<String, Object> imp0 = new LinkedHashMap<>(impCassaOrig);
            imp0.put("oreAvviso", 0);
            ok(admin.put("/api/cassa/impostazioni", js(imp0)));
            avvisiCassa.controlla();
            assertThat(tuttiVisibili(segr).stream().filter(a -> "CASSA_APERTA_DA_TROPPO".equals(a.get("tipo"))).toList()).isEmpty();

            // Ripristina oreAvviso = 2 -> riappare; poi chiudi la cassa -> sparisce!
            ok(admin.put("/api/cassa/impostazioni", js(imp2)));
            avvisiCassa.controlla();
            assertThat(tuttiVisibili(segr).stream().filter(a -> "CASSA_APERTA_DA_TROPPO".equals(a.get("tipo"))).toList()).isNotEmpty();

            var conf2 = ok(segr.post("/api/cassa/casse/" + cassaId + "/confronta", js(m("contati", 0))));
            double attesi2 = ((Number) mappa(mappa(conf2.get("sessione")).get("conti")).get("attesi")).doubleValue();
            ok(segr.post("/api/cassa/casse/" + cassaId + "/chiudi", js(m("contati", attesi2, "lasciato", Math.min(100, attesi2)))));
            avvisiCassa.controlla();
            assertThat(tuttiVisibili(segr).stream().filter(a -> "CASSA_APERTA_DA_TROPPO".equals(a.get("tipo"))).toList()).isEmpty();
        } finally {
            ok(admin.put("/api/cassa/impostazioni", js(impCassaOrig)));
            orologio.vero();
            avvisiCassa.controlla();
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.11 · Da fare: conteggi dal vivo e indipendenti dalle letture (R17)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void daFareConteggiDalVivoEIndipendentiDalleLetture() throws Exception {
        // Staff senza APPROVAZIONI ne' PAGAMENTI: daFare vuoto
        assertThat(elenco(riepilogo(staff).get("daFare"))).isEmpty();

        // Segreteria: contiene CASSA
        assertThat(elenco(riepilogo(segr).get("daFare"))).extracting(v -> v.get("codice")).contains("CASSA");

        // Coordinatore: contiene RICHIESTE_TURNI; creando una sostituzione aperta il numero sale di 1
        var vocePrima = elenco(riepilogo(coord).get("daFare")).stream()
            .filter(v -> "RICHIESTE_TURNI".equals(v.get("codice"))).findFirst().orElseThrow();
        int nPrima = num(vocePrima.get("numero"));

        String giorno = giornoFuturoUnico();
        String t = creaTurno(ATRIO, giorno, "09:00", "11:00", LUCA);
        String rid = creaId(staff, "/api/richieste", js(m("tipo", "SOSTITUZIONE", "turnoId", t)));

        var voceDopo = elenco(riepilogo(coord).get("daFare")).stream()
            .filter(v -> "RICHIESTE_TURNI".equals(v.get("codice"))).findFirst().orElseThrow();
        assertThat(num(voceDopo.get("numero"))).isEqualTo(nPrima + 1);

        // Segnare tutti gli avvisi letti NON cambia daFare (R17)!
        ok(coord.post("/api/avvisi/letti", "{}"));
        var voceDopoLetti = elenco(riepilogo(coord).get("daFare")).stream()
            .filter(v -> "RICHIESTE_TURNI".equals(v.get("codice"))).findFirst().orElseThrow();
        assertThat(num(voceDopoLetti.get("numero"))).isEqualTo(nPrima + 1);

        // Annullando la richiesta il conteggio cala di nuovo
        ok(staff.post("/api/richieste/" + rid + "/annulla", ""));
        var voceFinale = elenco(riepilogo(coord).get("daFare")).stream()
            .filter(v -> "RICHIESTE_TURNI".equals(v.get("codice"))).findFirst().orElseThrow();
        assertThat(num(voceFinale.get("numero"))).isEqualTo(nPrima);
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.12 · Letture per account (R6), idempotenza (R8) e segna tutti fino a istante (R9)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void letturePerAccountIdempotenzaEFino() throws Exception {
        RuoloTemp ruoloMarta = null;
        try {
            ruoloMarta = assegnaRuoloTemp(ACCOUNT_MARTA, IMPIANTO, List.of("APPROVAZIONI"));
            // Puliamo eventuali vecchi da leggere di marta per avere un conteggio pulito
            ok(marta.post("/api/avvisi/letti", "{}"));

            // Creiamo 2 avvisi con un piccolo intervallo temporale reale (o orologio esplicito)
            orologio.alle("2026-12-15T10:00:00");
            String k1 = "TEST_LETTURA_1:" + sfx();
            avvisi.crea(TipoAvviso.RICHIESTA_DA_GESTIRE, new Avvisi.NuovoAvviso(
                k1, UUID.randomUUID(), "Avviso uno " + k1, "Testo 1", "Piscina",
                new Avvisi.Collegamento("approva", "r1"), UUID.fromString(IMPIANTO), null, null, null));

            String oraDopoUno = (String) riepilogo(marta).get("ora");

            orologio.alle("2026-12-15T10:05:00");
            String k2 = "TEST_LETTURA_2:" + sfx();
            avvisi.crea(TipoAvviso.RICHIESTA_DA_GESTIRE, new Avvisi.NuovoAvviso(
                k2, UUID.randomUUID(), "Avviso due " + k2, "Testo 2", "Piscina",
                new Avvisi.Collegamento("approva", "r2"), UUID.fromString(IMPIANTO), null, null, null));

            String id1 = (String) perTipoETitolo(daLeggere(coord), "RICHIESTA_DA_GESTIRE", k1).getFirst().get("id");
            String id2 = (String) perTipoETitolo(daLeggere(coord), "RICHIESTA_DA_GESTIRE", k2).getFirst().get("id");

            // Coord segna letto id1 -> per Marta resta da leggere (R6)
            assertThat(coord.post("/api/avvisi/" + id1 + "/letto", "{}").statusCode()).isEqualTo(204);
            String lettoIl1 = (String) giaLetti(coord).stream().filter(a -> id1.equals(a.get("id"))).findFirst().orElseThrow().get("lettoIl");
            assertThat(lettoIl1).isNotBlank();
            assertThat(daLeggere(marta)).extracting(a -> a.get("id")).contains(id1, id2);

            // Idempotenza (R8): rileggere id1 con orologio avanti da' 204 e NON cambia lettoIl
            orologio.alle("2026-12-15T10:20:00");
            assertThat(coord.post("/api/avvisi/" + id1 + "/letto", "{}").statusCode()).isEqualTo(204);
            String lettoIl2 = (String) giaLetti(coord).stream().filter(a -> id1.equals(a.get("id"))).findFirst().orElseThrow().get("lettoIl");
            assertThat(lettoIl2).isEqualTo(lettoIl1);

            // Avviso inesistente -> 404
            assertThat(coord.post("/api/avvisi/" + UUID.randomUUID() + "/letto", "{}").statusCode()).isEqualTo(404);

            // Segna tutti con fino = oraDopoUno (R9): segna id1 ma lascia id2 da leggere!
            var segnati = ok(marta.post("/api/avvisi/letti", js(m("fino", oraDopoUno))));
            assertThat(num(segnati.get("segnati"))).isEqualTo(1);
            assertThat(daLeggere(marta)).extracting(a -> a.get("id")).contains(id2).doesNotContain(id1);
            assertThat(giaLetti(marta)).extracting(a -> a.get("id")).contains(id1);

            // Pulizia avvisi creati nel test
            avvisi.ritira(TipoAvviso.RICHIESTA_DA_GESTIRE, k1);
            avvisi.ritira(TipoAvviso.RICHIESTA_DA_GESTIRE, k2);
        } finally {
            rimuoviRuoloTemp(ruoloMarta);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.13 · Permesso tolto e ridato (R3)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void permessoToltoFaSparireAvvisiLettiENonLettiERidatoLiFaRicomparire() throws Exception {
        String kLetto = "TEST_PERM_L:" + sfx();
        String kNonLetto = "TEST_PERM_NL:" + sfx();
        try {
            avvisi.crea(TipoAvviso.RICHIESTA_DA_GESTIRE, new Avvisi.NuovoAvviso(
                kLetto, UUID.randomUUID(), "Perm letto " + kLetto, "t", "Piscina",
                new Avvisi.Collegamento("approva", "r1"), UUID.fromString(IMPIANTO), null, null, null));
            avvisi.crea(TipoAvviso.RICHIESTA_DA_GESTIRE, new Avvisi.NuovoAvviso(
                kNonLetto, UUID.randomUUID(), "Perm non letto " + kNonLetto, "t", "Piscina",
                new Avvisi.Collegamento("approva", "r2"), UUID.fromString(IMPIANTO), null, null, null));

            String idL = (String) perTipoETitolo(daLeggere(coord), "RICHIESTA_DA_GESTIRE", kLetto).getFirst().get("id");
            String idNL = (String) perTipoETitolo(daLeggere(coord), "RICHIESTA_DA_GESTIRE", kNonLetto).getFirst().get("id");
            assertThat(coord.post("/api/avvisi/" + idL + "/letto", "{}").statusCode()).isEqualTo(204);

            senzaPermesso(admin, "COORDINATORE", "APPROVAZIONI", () -> {
                // Spariscono sia il non letto sia il gia' letto, e segnare letto da' 404
                assertThat(tuttiVisibili(coord)).extracting(a -> a.get("id")).doesNotContain(idL, idNL);
                assertThat(coord.post("/api/avvisi/" + idNL + "/letto", "{}").statusCode()).isEqualTo(404);
            });

            // Ripristinato APPROVAZIONI: ricompaiono entrambi nello stato originale
            assertThat(daLeggere(coord)).extracting(a -> a.get("id")).contains(idNL);
            assertThat(giaLetti(coord)).extracting(a -> a.get("id")).contains(idL);
        } finally {
            avvisi.ritira(TipoAvviso.RICHIESTA_DA_GESTIRE, kLetto);
            avvisi.ritira(TipoAvviso.RICHIESTA_DA_GESTIRE, kNonLetto);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.14 & §7.15 · Tipo spento (R14) e destinatario cambiato (R15)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void tipoSpentoERiaccesoEDestinatarioCambiato() throws Exception {
        Map<String, Object> impOrig = ok(admin.get("/api/avvisi/impostazioni"));
        RuoloTemp ruoloSoloAppr = null;
        RuoloTemp ruoloSoloPian = null;
        String kVecchio = "TEST_DEST_V:" + sfx();
        String kNuovo = "TEST_DEST_N:" + sfx();
        try {
            // --- R14: tipo spento (PERSONA_SOTTO_CONTROLLO) ---
            String p = creaId(segr, "/api/clienti", js(m("nome", "Spento", "cognome", "Prova", "dataNascita", "1992-01-01")));
            String codice = nuovoCodice();
            creaId(segr, "/api/accessi/persone/" + p + "/braccialetti", js(m("codice", codice, "cauzione", false)));
            creaId(segr, "/api/accessi/ban", js(m("tipo", "SORVEGLIANZA", "personaId", p, "motivo", "Test spento")));

            // Passaggio 1 a tipo acceso -> nasce avv1
            ok(staff.post("/api/accessi/passaggi", js(m("codice", codice))));
            assertThat(perTipoERif(daLeggere(segr), "PERSONA_SOTTO_CONTROLLO", p)).hasSize(1);

            // Spegni PERSONA_SOTTO_CONTROLLO -> sparisce, aggiornaTraSecondi diventa 30, passaggio 2 non crea nulla
            Map<String, Object> spenta = copiaImpostazioni(impOrig);
            tipoIn(spenta, "PERSONA_SOTTO_CONTROLLO").put("acceso", false);
            modificaImpostazioniAvvisi(spenta);

            assertThat(perTipoERif(tuttiVisibili(segr), "PERSONA_SOTTO_CONTROLLO", p)).isEmpty();
            assertThat(riepilogo(segr)).containsEntry("aggiornaTraSecondi", 30);
            ok(staff.post("/api/accessi/passaggi", js(m("codice", codice))));

            // Riaccendi -> ricompare solo il primo avviso (non quello del passaggio a tipo spento!)
            modificaImpostazioniAvvisi(copiaImpostazioni(impOrig));
            assertThat(perTipoERif(daLeggere(segr), "PERSONA_SOTTO_CONTROLLO", p)).hasSize(1);
            assertThat(riepilogo(segr)).containsEntry("aggiornaTraSecondi", 15);

            // --- R15: destinatario cambiato (TURNO_SCOPERTO: PIANIFICAZIONE -> APPROVAZIONI) ---
            UtenteNuovo soloAppr = creaAccountStaff("SoloAppr");
            UtenteNuovo soloPian = creaAccountStaff("SoloPian");
            ruoloSoloAppr = assegnaRuoloTemp(soloAppr.accountId(), IMPIANTO, List.of("APPROVAZIONI"));
            ruoloSoloPian = assegnaRuoloTemp(soloPian.accountId(), IMPIANTO, List.of("PIANIFICAZIONE"));

            // Vecchio avviso creato con destinatario PIANIFICAZIONE
            avvisi.crea(TipoAvviso.TURNO_SCOPERTO, new Avvisi.NuovoAvviso(
                kVecchio, UUID.randomUUID(), "Turno vecchio " + kVecchio, "10:00", "Piscina",
                new Avvisi.Collegamento("pianifica", "2029-12-01"), UUID.fromString(IMPIANTO), null, null, null));

            // Cambia destinatario TURNO_SCOPERTO -> APPROVAZIONI e crea un nuovo avviso
            Map<String, Object> cambiata = copiaImpostazioni(impOrig);
            tipoIn(cambiata, "TURNO_SCOPERTO").put("permesso", "APPROVAZIONI");
            modificaImpostazioniAvvisi(cambiata);

            avvisi.crea(TipoAvviso.TURNO_SCOPERTO, new Avvisi.NuovoAvviso(
                kNuovo, UUID.randomUUID(), "Turno nuovo " + kNuovo, "11:00", "Piscina",
                new Avvisi.Collegamento("pianifica", "2029-12-02"), UUID.fromString(IMPIANTO), null, null, null));

            // soloPian vede il vecchio ma NON il nuovo; soloAppr vede il nuovo ma NON il vecchio!
            assertThat(perTipoETitolo(daLeggere(soloPian.client()), "TURNO_SCOPERTO", kVecchio)).hasSize(1);
            assertThat(perTipoETitolo(tuttiVisibili(soloPian.client()), "TURNO_SCOPERTO", kNuovo)).isEmpty();
            assertThat(perTipoETitolo(daLeggere(soloAppr.client()), "TURNO_SCOPERTO", kNuovo)).hasSize(1);
            assertThat(perTipoETitolo(tuttiVisibili(soloAppr.client()), "TURNO_SCOPERTO", kVecchio)).isEmpty();
        } finally {
            modificaImpostazioniAvvisi(copiaImpostazioni(impOrig));
            avvisi.ritira(TipoAvviso.TURNO_SCOPERTO, kVecchio);
            avvisi.ritira(TipoAvviso.TURNO_SCOPERTO, kNuovo);
            rimuoviRuoloTemp(ruoloSoloAppr);
            rimuoviRuoloTemp(ruoloSoloPian);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.16 · Validazione impostazioni (400 su due righe e 403 senza IMPOSTAZIONI)
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void impostazioniPermessi403EValidazioni400SuDueRighe() throws Exception {
        // Anonimo -> 401
        assertThat(anonimo().get("/api/avvisi").statusCode()).isEqualTo(401);
        assertThat(anonimo().get("/api/avvisi/riepilogo").statusCode()).isEqualTo(401);

        // 403 senza IMPOSTAZIONI su GET e PUT
        for (ClientApi c : List.of(coord, segr, staff)) {
            assert403(c.get("/api/avvisi/impostazioni"));
            assert403(c.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 90, "tipi", List.of()))));
        }

        // GET da admin: 6 tipi nell'ordine della §3.1 e permessi ammessi chiusi
        var orig = ok(admin.get("/api/avvisi/impostazioni"));
        assertThat(num(orig.get("conservazioneGiorni"))).isEqualTo(90);
        assertThat(elenco(orig.get("tipi"))).extracting(t -> t.get("tipo")).containsExactly(
            "RICHIESTA_DA_GESTIRE", "RICHIESTA_PER_TE", "RICHIESTA_DECISA",
            "TURNO_SCOPERTO", "PERSONA_SOTTO_CONTROLLO", "CASSA_APERTA_DA_TROPPO");
        assertThat(elenco(tipoIn(orig, "PERSONA_SOTTO_CONTROLLO").get("permessiAmmessi")))
            .extracting(p -> p.get("codice")).containsExactly("CLIENTI", "BRACCIALETTI");
        assertThat(tipoIn(orig, "RICHIESTA_PER_TE")).containsEntry("destinatario", "PERSONA");
        assertThat(elenco(tipoIn(orig, "RICHIESTA_PER_TE").get("permessiAmmessi"))).isEmpty();

        // Tipo mancante nel PUT resta invariato
        try {
            var parziale = ok(admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 60,
                "tipi", List.of(m("tipo", "TURNO_SCOPERTO", "acceso", true, "permesso", "PIANIFICAZIONE", "giorni", 5))))));
            assertThat(num(parziale.get("conservazioneGiorni"))).isEqualTo(60);
            assertThat(num(tipoIn(parziale, "TURNO_SCOPERTO").get("giorni"))).isEqualTo(5);
            assertThat(tipoIn(parziale, "PERSONA_SOTTO_CONTROLLO")).containsEntry("acceso", true).containsEntry("permesso", "CLIENTI");
        } finally {
            modificaImpostazioniAvvisi(copiaImpostazioni(orig));
        }

        // 1) Tipo sconosciuto -> 400 su due righe
        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 90,
            "tipi", List.of(m("tipo", "TIPO_INESISTENTE", "acceso", true))))), 400, null);

        // 2) Permesso non ammesso (es. TURNI su PERSONA_SOTTO_CONTROLLO) -> 400 su due righe
        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 90,
            "tipi", List.of(m("tipo", "PERSONA_SOTTO_CONTROLLO", "acceso", true, "permesso", "TURNI"))))), 400, null);

        // 3) Permesso su tipo a persona (RICHIESTA_PER_TE) -> 400 su due righe
        var rPersona = admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 90,
            "tipi", List.of(m("tipo", "RICHIESTA_PER_TE", "acceso", true, "permesso", "APPROVAZIONI")))));
        assertThat(rPersona.statusCode()).as(rPersona.body()).isEqualTo(400);
        assertThat(String.valueOf(json(rPersona).get("detail")).split("\n")).as(rPersona.body()).hasSize(2);

        // 4) Giorni fuori 1-14 su TURNO_SCOPERTO -> 400 su due righe
        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 90,
            "tipi", List.of(m("tipo", "TURNO_SCOPERTO", "acceso", true, "permesso", "PIANIFICAZIONE", "giorni", 0))))), 400, null);
        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 90,
            "tipi", List.of(m("tipo", "TURNO_SCOPERTO", "acceso", true, "permesso", "PIANIFICAZIONE", "giorni", 15))))), 400, null);

        // 5) Conservazione fuori 7-365 -> 400 su due righe
        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 6, "tipi", List.of()))), 400, null);
        assertErrore(admin.put("/api/avvisi/impostazioni", js(m("conservazioneGiorni", 366, "tipi", List.of()))), 400, null);
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // §7.17, §7.18, §7.19, §7.20 · Doppioni, operazione 409, limiti tendina, conservazione e scadenza
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void doppioniOperazioneFallita409LimitiTendinaConservazioneEScadenza() throws Exception {
        UtenteNuovo u = creaAccountStaff("Limiti");
        UUID personaU = UUID.fromString(u.personaId());

        // --- §7.17: Niente doppioni (R10) ---
        String chiaveDoppia = "TEST_DOPPIONE:" + sfx();
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, new Avvisi.NuovoAvviso(
            chiaveDoppia, UUID.randomUUID(), "Titolo originale", "Testo 1", null,
            new Avvisi.Collegamento("richieste", "x1"), null, personaU, null, null));
        String idOriginale = (String) daLeggere(u.client()).getFirst().get("id");
        assertThat(u.client().post("/api/avvisi/" + idOriginale + "/letto", "{}").statusCode()).isEqualTo(204);

        // Seconda creazione con stessa chiave: non duplica, non aggiorna il titolo, non riporta a "da leggere"!
        avvisi.crea(TipoAvviso.RICHIESTA_DECISA, new Avvisi.NuovoAvviso(
            chiaveDoppia, UUID.randomUUID(), "Titolo aggiornato", "Testo 2", null,
            new Avvisi.Collegamento("richieste", "x1"), null, personaU, null, null));
        assertThat(daLeggere(u.client())).isEmpty();
        assertThat(giaLetti(u.client())).hasSize(1);
        assertThat(giaLetti(u.client()).getFirst()).containsEntry("id", idOriginale).containsEntry("titolo", "Titolo originale");
        avvisi.ritira(TipoAvviso.RICHIESTA_DECISA, chiaveDoppia);

        // --- §7.18: Operazione che fallisce in 409 non crea ne' ritira avvisi (R11) ---
        String giorno = giornoFuturoUnico();
        String t = creaTurno(ATRIO, giorno, "09:00", "11:00", LUCA);
        String rid = creaId(staff, "/api/richieste", js(m("tipo", "SOSTITUZIONE", "turnoId", t)));
        // Su una sostituzione ancora IN_ATTESA_COLLEGA, approva/respingi fallisce in 409!
        var fail409 = coord.post("/api/richieste/" + rid + "/respingi", "{}");
        assertThat(fail409.statusCode()).as(fail409.body()).isEqualTo(409);
        assertThat(perTipoERif(daLeggere(coord), "RICHIESTA_DA_GESTIRE", rid)).hasSize(1);
        assertThat(perTipoERif(tuttiVisibili(staff), "RICHIESTA_DECISA", rid)).isEmpty();
        ok(staff.post("/api/richieste/" + rid + "/annulla", ""));

        // --- §7.19: Limiti tendina (55 da leggere -> 50 + altriDaLeggere 5; 12 letti -> 10; letto 20gg fa escluso) ---
        List<String> chiaviCreate = new ArrayList<>();
        try {
            // 1) 1 avviso creato e letto 20 giorni fa -> escluso da giaLetti (finestra 14 giorni)
            LocalDateTime ventiGiorniFa = LocalDateTime.now(ROMA).minusDays(20);
            orologio.alle(ventiGiorniFa.toString());
            String kVecchioLetto = "TEST_20GG:" + sfx();
            chiaviCreate.add(kVecchioLetto);
            avvisi.crea(TipoAvviso.RICHIESTA_DECISA, new Avvisi.NuovoAvviso(
                kVecchioLetto, UUID.randomUUID(), "Letto 20gg fa", null, null, null, null, personaU, null, null));
            String id20 = (String) daLeggere(u.client()).getFirst().get("id");
            assertThat(u.client().post("/api/avvisi/" + id20 + "/letto", "{}").statusCode()).isEqualTo(204);

            // 2) 1 avviso creato e letto 100 giorni fa -> verra' cancellato da PuliziaAvvisi (conservazione 90gg)
            LocalDateTime centoGiorniFa = LocalDateTime.now(ROMA).minusDays(100);
            orologio.alle(centoGiorniFa.toString());
            String k100 = "TEST_100GG:" + sfx();
            chiaviCreate.add(k100);
            avvisi.crea(TipoAvviso.RICHIESTA_DECISA, new Avvisi.NuovoAvviso(
                k100, UUID.randomUUID(), "Vecchio 100gg", null, null, null, null, personaU, null, null));
            String id100 = (String) daLeggere(u.client()).stream()
                .filter(a -> "Vecchio 100gg".equals(a.get("titolo"))).findFirst().orElseThrow().get("id");
            assertThat(u.client().post("/api/avvisi/" + id100 + "/letto", "{}").statusCode()).isEqualTo(204);

            // 3) Torniamo ad oggi: creiamo 12 avvisi e li leggiamo tutti -> giaLetti massimo 10 (e non include id20!)
            orologio.vero();
            for (int i = 0; i < 12; i++) {
                String k = "TEST_LETTO_" + i + ":" + sfx();
                chiaviCreate.add(k);
                avvisi.crea(TipoAvviso.RICHIESTA_DECISA, new Avvisi.NuovoAvviso(
                    k, UUID.randomUUID(), "Letto recente " + i, null, null, null, null, personaU, null, null));
            }
            ok(u.client().post("/api/avvisi/letti", "{}"));

            // 4) Creiamo 55 avvisi da leggere -> daLeggere 50, altriDaLeggere 5
            for (int i = 0; i < 55; i++) {
                String k = "TEST_DL_" + i + ":" + sfx();
                chiaviCreate.add(k);
                avvisi.crea(TipoAvviso.RICHIESTA_DECISA, new Avvisi.NuovoAvviso(
                    k, UUID.randomUUID(), "Da leggere " + i, null, null, null, null, personaU, null, null));
            }

            // 5) Un avviso scaduto (scade_il nel passato, R13) -> non compare ne' in daLeggere ne' nel conteggio!
            String kScaduto = "TEST_SCADUTO:" + sfx();
            chiaviCreate.add(kScaduto);
            avvisi.crea(TipoAvviso.RICHIESTA_DECISA, new Avvisi.NuovoAvviso(
                kScaduto, UUID.randomUUID(), "Gia scaduto", null, null, null, null, personaU, null,
                ZonedDateTime.now(ROMA).minusMinutes(5).toInstant()));

            var pagina = elencoAvvisi(u.client());
            assertThat(elenco(pagina.get("daLeggere"))).hasSize(50);
            assertThat(num(pagina.get("altriDaLeggere"))).isEqualTo(5);
            assertThat(elenco(pagina.get("giaLetti"))).hasSize(10);
            assertThat(elenco(pagina.get("giaLetti"))).extracting(a -> a.get("id")).doesNotContain(id20);
            assertThat(num(riepilogo(u.client()).get("daLeggere"))).isEqualTo(55); // scaduto escluso!

            // --- §7.20: Conservazione (R16) ---
            assertThat(db.queryForObject("select count(*) from avviso_staff where id = ?::uuid", Integer.class, id100)).isEqualTo(1);
            assertThat(db.queryForObject("select count(*) from avviso_staff_lettura where avviso_id = ?::uuid", Integer.class, id100)).isEqualTo(1);
            eseguiPuliziaAvvisi();
            // L'avviso di 100 giorni fa (e la sua lettura) sono cancellati; quello di 20 giorni fa e i recenti restano!
            assertThat(db.queryForObject("select count(*) from avviso_staff where id = ?::uuid", Integer.class, id100)).isZero();
            assertThat(db.queryForObject("select count(*) from avviso_staff_lettura where avviso_id = ?::uuid", Integer.class, id100)).isZero();
            assertThat(db.queryForObject("select count(*) from avviso_staff where id = ?::uuid", Integer.class, id20)).isEqualTo(1);
        } finally {
            orologio.vero();
            for (String k : chiaviCreate) {
                avvisi.ritira(TipoAvviso.RICHIESTA_DECISA, k);
            }
        }
    }
}
