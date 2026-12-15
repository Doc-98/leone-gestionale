package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import it.leonexiii.gestionale.campagne.ScadenzeCampagne;
import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.net.http.HttpResponse;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Test in scatola nera per Campagne di iscrizione, fase 4 (docs/brief/campagne-fase-4.md, ADR 0026 §7c/§8/§9/§10/§13,
 * ADR 0015, ADR 0018 parte 4, ADR 0031): coda e bozza/invio dello scorrimento, salta, liste d'attesa da campagna e uscita
 * automatica alla data, rinuncia dopo accettazione (recesso con scaglioni e correzione), acconto («Pagare per confermare»),
 * chiusura della campagna, permessi e concorrenza.
 *
 * Scritti esclusivamente dal brief e dagli ADR, senza leggere il codice di produzione.
 * Isolamento: stagioni dal 2100 in su, mai un 1° settembre di mercoledì, nomi entro 20 caratteri, lezioni valide solo nella
 * loro stagione sulla vasca piccola, persone inventate, permessi e impostazioni ripristinati in {@code finally}; per i lavori
 * pianificati l'orologio resta nel passato (2025) per non toccare i dati demo.
 */
@SuppressWarnings("unchecked")
class CampagneF4ScatolaNeraTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String VASCA_PICCOLA = "00000000-0000-0000-0000-0000000000c2";
    static final ZoneId ROMA = ZoneId.of("Europe/Rome");
    static final Random CASO = new Random();
    static final AtomicInteger ORARIO = new AtomicInteger(CASO.nextInt(64));
    static final ObjectMapper OM = new ObjectMapper();

    @Autowired
    AmbienteDiProva.CasellaFinta casella;
    @Autowired
    ScadenzeCampagne scadenze;
    @Autowired
    ApplicationContext contesto;

    ClientApi coord, segr, admin, staff;

    @BeforeEach
    void entro() throws Exception {
        coord = come("coordinatore@demo.leone");
        segr = come("segreteria@demo.leone");
        admin = come("admin@demo.leone");
        staff = come("staff@demo.leone");
    }

    // ── Aiuti generici ────────────────────────────────────────────────────────────────────────────────────────

    private interface Prova { void esegui() throws Exception; }

    private static String sfx() { return UUID.randomUUID().toString().substring(0, 6); }

    private static LocalDate oggi() { return LocalDate.now(ROMA); }

    private static String js(Object o) {
        try {
            return OM.writeValueAsString(o);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static Map<String, Object> m(Object... kv) {
        Map<String, Object> r = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) r.put((String) kv[i], kv[i + 1]);
        return r;
    }

    private static List<Map<String, Object>> mappe(HttpResponse<String> r) { return lista(r).stream().map(ProvaApi::mappa).toList(); }

    private static Map<String, Object> ok(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private static Map<String, Object> creato(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return json(r);
    }

    private static void assertErrore(HttpResponse<String> r, int stato, String codice) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(stato);
        if (codice != null) assertThat(json(r)).as(r.body()).containsEntry("codice", codice);
        String[] righe = String.valueOf(json(r).get("detail")).split("\n");
        assertThat(righe).as(r.body()).hasSize(2);
        assertThat(righe[0]).as(r.body()).isNotBlank();
        if (stato == 409) {
            assertThat(righe[0].indexOf(':')).as("l'attacco non e vuoto: " + r.body()).isGreaterThan(0);
        }
        assertThat(righe[1]).as(r.body()).isNotBlank();
    }

    private static void assert403(HttpResponse<?> r) {
        assertThat(r.statusCode()).as(String.valueOf(r.body())).isEqualTo(403);
    }

    private static int num(Object o) { return ((Number) o).intValue(); }

    private static BigDecimal dec(Object o) { return new BigDecimal(String.valueOf(o)); }

    private static String qd(LocalDate d, int ora, int minuti) {
        return ZonedDateTime.of(d, LocalTime.of(ora, minuti), ROMA).toInstant().toString();
    }

    private static String arr(int giorniFa, int ora) { return qd(LocalDate.of(2025, 1, 10).plusDays(30 - giorniFa), ora, 0); }

    private void senzaPermesso(String ruolo, String permesso, Prova p) throws Exception {
        var r = elenco(json(admin.get("/api/ruoli")).get("ruoli")).stream().filter(x -> ruolo.equals(x.get("codice"))).findFirst().orElseThrow();
        List<String> prima = new ArrayList<>((List<String>) r.get("permessi"));
        assertThat(prima).as("«" + ruolo + "» deve avere «" + permesso + "» di partenza").contains(permesso);
        modificaPermessi(ruolo, r, prima.stream().filter(x -> !x.equals(permesso)).toList());
        try {
            p.esegui();
        } finally {
            modificaPermessi(ruolo, r, prima);
        }
    }

    private void modificaPermessi(String ruolo, Map<String, Object> r, List<String> permessi) throws Exception {
        var risposta = admin.put("/api/ruoli/" + ruolo, js(m("nome", r.get("nome"), "descrizione", r.get("descrizione"), "permessi", permessi)));
        assertThat(risposta.statusCode()).as(risposta.body()).isEqualTo(204);
    }

    /** Esegue il lavoro pianificato di uscita automatica dalle liste d'attesa (ADR 0015 / ADR 0026 §7c) senza leggere il sorgente. */
    private void eseguiUsciteAttesa() throws Exception {
        Object bean = contesto.getBeansOfType(Object.class).values().stream()
            .filter(b -> b.getClass().getName().contains("UsciteAttesa"))
            .findFirst().orElseThrow(() -> new AssertionError("Bean UsciteAttesa non trovato nel contesto"));
        Method schedulato = null;
        for (Class<?> c = bean.getClass(); c != null && schedulato == null; c = c.getSuperclass()) {
            for (Method method : c.getDeclaredMethods()) {
                if (method.isAnnotationPresent(Scheduled.class) && method.getParameterCount() == 0) {
                    schedulato = method;
                    break;
                }
            }
        }
        assertThat(schedulato).as("Metodo @Scheduled su UsciteAttesa").isNotNull();
        schedulato.setAccessible(true);
        schedulato.invoke(bean);
    }

    // ── Stagioni, corsi, turni, persone, iscrizioni, listino ──────────────────────────────────────────────────

    private record Stg(String id, int anno, LocalDate dal, LocalDate al) {}

    private Stg stagione() throws Exception {
        for (int tentativo = 0; tentativo < 120; tentativo++) {
            int anno = 2100 + CASO.nextInt(5800);
            LocalDate dal = LocalDate.of(anno, 9, 1), al = dal.plusDays(363);
            if (dal.getDayOfWeek() == DayOfWeek.WEDNESDAY) continue;
            var x = admin.post("/api/stagioni", js(m("nome", "F4-" + anno + "-" + sfx().substring(0, 4), "dal", dal.toString(), "al", al.toString(), "quota", 35)));
            if (x.statusCode() == 201) return new Stg((String) json(x).get("id"), anno, dal, al);
            assertThat(x.statusCode()).as(x.body()).isEqualTo(409);
        }
        throw new AssertionError("Nessun anno libero per le stagioni di prova");
    }

    private String periodo(Stg st, String nome, LocalDate dal, LocalDate al) throws Exception {
        return creaId(admin, "/api/stagioni/" + st.id() + "/periodi", js(m("nome", nome, "dal", dal.toString(), "al", al.toString())));
    }

    private String corso(String nome) throws Exception {
        return creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", nome + " " + sfx(), "tipo", "SCUOLA_NUOTO")));
    }

    private String corsoCon(String nome, String successivo) throws Exception {
        return creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", nome + " " + sfx(), "tipo", "SCUOLA_NUOTO", "livelloSuccessivoId", successivo)));
    }

    private String corsoEta(String nome, int da, int a) throws Exception {
        return creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", nome + " " + sfx(), "tipo", "SCUOLA_NUOTO", "etaDa", da, "etaA", a)));
    }

    private String turno(String corso, Stg st, Integer posti) throws Exception {
        int n = ORARIO.getAndIncrement();
        String ora = String.format("%02d:%02d", 6 + (n / 4) % 16, (n % 4) * 15);
        return turnoAlle(corso, st.dal().getDayOfWeek().getValue(), st.dal(), st.al(), ora, 10, posti);
    }

    private String turnoAlle(String corso, int giornoSettimana, LocalDate dal, LocalDate al, String inizio, int minuti, Integer posti) throws Exception {
        Map<String, Object> corpo = m("giornoSettimana", giornoSettimana, "inizio", inizio, "fine", LocalTime.parse(inizio).plusMinutes(minuti).toString(),
            "validaDal", dal.toString(), "validaAl", al.toString(), "spazi", List.of(VASCA_PICCOLA));
        if (posti != null) corpo.put("posti", posti);
        return (String) mappa(crea(coord, "/api/corsi/" + corso + "/lezioni", js(corpo)).get("valore")).get("id");
    }

    private String persona(String nome) throws Exception { return persona(nome, "Provaf4"); }

    private String persona(String nome, String cognome) throws Exception { return personaNata(nome, cognome, "2016-05-01"); }

    private String personaNata(String nome, String cognome, String dataNascita) throws Exception {
        Map<String, Object> c = m("nome", nome, "cognome", cognome);
        if (dataNascita != null) c.put("dataNascita", dataNascita);
        return creaId(segr, "/api/clienti", js(c));
    }

    private String tutoreDi(String figlio, String email) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", js(m("nome", "Tutore", "cognome", "Provaf4", "email", email, "relazione", "MADRE", "comunicazioni", true)));
        var scheda = ok(segr.get("/api/clienti/" + figlio));
        return (String) elenco(mappa(scheda.get("famiglia")).get("tutori")).getFirst().get("personaId");
    }

    private void legaTutore(String tutore, String figlio) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", js(m("tutoreId", tutore, "relazione", "MADRE")));
    }

    private String iscrivi(String turno, String persona, LocalDate dal) throws Exception {
        return (String) crea(segr, "/api/lezioni/" + turno + "/iscritti", js(m("personaId", persona, "dal", dal.toString()))).get("iscrizioneId");
    }

    private String offerta(Stg st, String corso, int prezzo1) throws Exception {
        return creaId(admin, "/api/listino/offerte", js(m("stagioneId", st.id(), "nome", "Offerta " + sfx(), "tipo", "CORSO",
            "corsi", List.of(corso), "riduzioneTardiva", false, "prezzi", List.of(m("volte", 1, "importo", prezzo1)))));
    }

    private record Grp(String id, String nome) {}

    private Grp gruppo(int giorniPerRispondere) throws Exception {
        String nome = "GrpF4 " + sfx();
        return new Grp(creaId(admin, "/api/gruppi", js(m("nome", nome, "giorniPerRispondere", giorniPerRispondere, "dichiarabile", false))), nome);
    }

    private void eliminaGruppi(Grp... gruppi) {
        for (Grp g : gruppi) {
            try { admin.delete("/api/gruppi/" + g.id() + "?pesante=true"); } catch (Exception ignorata) {}
        }
    }

    // ── Campagne e richieste ──────────────────────────────────────────────────────────────────────────────────

    private static String prefisso() { return "F" + sfx().substring(0, 5).toUpperCase(); }

    private Map<String, Object> campagna(Stg st, Map<String, Object> extra, String... corsi) throws Exception {
        Map<String, Object> c = m("nome", "Campagna " + sfx(), "impiantoId", IMPIANTO, "stagioneId", st.id(), "periodoId", null,
            "corsi", List.of(corsi), "durataRiconferma", 7, "durataNuova", 3, "durataScorrimento", 2,
            "scadenzaAutomatica", true, "rifiutoTurno", "RESTA", "fratelliStessoTurno", true, "prefisso", prefisso(),
            "acconto", false, "accontoImporto", null);
        if (extra != null) c.putAll(extra);
        return creato(coord.post("/api/campagne", js(c)));
    }

    private Map<String, Object> apri(String camp) throws Exception { return ok(coord.post("/api/campagne/" + camp + "/apri", "{}")); }

    private record Rq(String id, String persona, String codice) {}

    private Rq nuova(String camp, String corso, String persona, int k, int volte, boolean qualsiasi, String... preferenze) throws Exception {
        Map<String, Object> in = m("persona", m("personaId", persona), "richiedenteId", null, "corsoId", corso, "volte", volte,
            "preferenze", List.of(preferenze), "qualsiasiTurno", qualsiasi, "stessoTurnoDi", null, "gruppi", List.of(),
            "canale", "SPORTELLO", "arrivataIl", arr(30 - k, 9), "nota", "Email letta il giorno dopo", "confermaPeggiorano", null);
        var r = creato(segr.post("/api/campagne/" + camp + "/richieste", js(in)));
        return new Rq((String) r.get("id"), persona, (String) r.get("codice"));
    }

    private Rq riconferma(String camp, String corso, String turnoProv, String nome) throws Exception {
        String p = persona(nome, "Riconf");
        String isc = iscrivi(turnoProv, p, LocalDate.now(orologio).minusDays(30));
        ok(coord.post("/api/campagne/" + camp + "/riconferme", js(m("voci", List.of(m("iscrizioneId", isc, "corsoId", corso))))));
        var r = mappe(coord.get("/api/campagne/" + camp + "/richieste")).stream().filter(x -> p.equals(x.get("personaId"))).findFirst().orElseThrow();
        return new Rq((String) r.get("id"), p, (String) r.get("codice"));
    }

    private Map<String, Object> rich(String id) throws Exception { return ok(coord.get("/api/campagne/richieste/" + id)); }

    private String stato(String id) throws Exception { return (String) rich(id).get("stato"); }

    private List<Map<String, Object>> storico(String id) throws Exception { return elenco(rich(id).get("storico")); }

    private Map<String, Object> scorrimento(ClientApi c, String camp, String query) throws Exception {
        return ok(c.get("/api/campagne/" + camp + "/scorrimento" + (query == null || query.isEmpty() ? "" : "?" + query)));
    }

    private List<String> idsInCoda(Map<String, Object> sc) {
        List<String> out = new ArrayList<>();
        if (sc.get("corrente") != null) out.add((String) mappa(sc.get("corrente")).get("richiestaId"));
        for (var r : elenco(sc.get("poi"))) out.add((String) r.get("richiestaId"));
        return out;
    }

    private HttpResponse<String> risposta(ClientApi c, String id, String esito, Map<String, Object> extra) throws Exception {
        Map<String, Object> corpo = m("esito", esito, "canale", "SPORTELLO", "giorno", null, "nota", null);
        if (extra != null) corpo.putAll(extra);
        return c.post("/api/campagne/richieste/" + id + "/risposta", js(corpo));
    }

    private List<Map<String, Object>> addebitiAbbonamento(String persona, String abbonamentoId) throws Exception {
        return elenco(json(segr.get("/api/pagamenti/persone/" + persona)).get("addebiti")).stream()
            .filter(a -> abbonamentoId.equals(a.get("riferimentoId")))
            .toList();
    }

    private String pagaAddebito(String addebitoId, String metodoId, double importo) throws Exception {
        return creaId(segr, "/api/pagamenti", js(m("addebiti", List.of(addebitoId), "metodi", List.of(m("metodoId", metodoId, "importo", importo)))));
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // R1 · Coda dello scorrimento, ordine (D1), salta, turni e scelte piene
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void codaFiltraChiEntraEChiRestaFuoriESiAggiornaQuandoSiLiberaUnPosto() throws Exception {
        Stg st = stagione();
        String cA = corso("Nuoto A");
        String cPieno = corso("Nuoto Pieno");
        String tA = turno(cA, st, 2);
        String tPieno = turno(cPieno, st, 1);

        String camp = (String) campagna(st, null, cA, cPieno).get("id");
        apri(camp);

        // Riconferma su cA (occupa 1 dei 2 posti in bozza): NON deve entrare in coda
        Rq ric = riconferma(camp, cA, tA, "Riconfermata");

        // Richieste nuove su cA
        Rq inCoda = nuova(camp, cA, persona("Libera"), 1, 1, true);
        Rq conBozza = nuova(camp, cA, persona("ConBozza"), 2, 1, true);
        Rq rifiutato = nuova(camp, cA, persona("Rifiutato"), 3, 1, false, tA);
        Rq rinunciata = nuova(camp, cA, persona("Rinunciata"), 4, 1, true);
        Rq annullata = nuova(camp, cA, persona("Annullata"), 5, 1, true);
        Rq inAttesa = nuova(camp, cA, persona("InAttesa"), 6, 1, true);

        // Corso pieno: occupato da una proposta aperta, quindi 0 liberi -> la seconda richiesta resta fuori dalla coda
        Rq occupaPieno = nuova(camp, cPieno, persona("OccupaPieno"), 1, 1, true);
        Rq aspettaPieno = nuova(camp, cPieno, persona("AspettaPieno"), 2, 1, true);
        ok(segr.post("/api/campagne/richieste/" + occupaPieno.id() + "/proposta",
            js(m("turni", List.of(tPieno), "modo", "A_VOCE", "canale", "TELEFONO"))));

        // Metti bozza a conBozza (occupa l'ultimo posto di tA: ora tA ha 0 liberi!)
        ok(segr.put("/api/campagne/richieste/" + conBozza.id() + "/bozza", js(m("turni", List.of(tA)))));

        // Fai rifiutare tA a rifiutato (proponi in soprannumero, poi rifiuta il turno -> torna IN_GRADUATORIA ma con tA escluso)
        ok(segr.post("/api/campagne/richieste/" + rifiutato.id() + "/proposta",
            js(m("turni", List.of(tA), "modo", "A_VOCE", "canale", "TELEFONO", "soprannumero", true))));
        ok(risposta(segr, rifiutato.id(), "RIFIUTA_TURNO", null));
        assertThat(stato(rifiutato.id())).isEqualTo("IN_GRADUATORIA");

        // Rinuncia, annulla, metti in attesa
        ok(risposta(segr, rinunciata.id(), "RINUNCIA", null));
        ok(segr.post("/api/campagne/richieste/" + annullata.id() + "/annulla", js(m("motivo", "Errore"))));
        ok(segr.post("/api/campagne/richieste/" + inAttesa.id() + "/attesa", js(m("turni", List.of(tA)))));

        // Ora sia cA che cPieno hanno 0 posti liberi -> coda vuota
        var scVuota = scorrimento(segr, camp, null);
        assertThat(scVuota).containsEntry("campagnaId", camp).containsEntry("statoCampagna", "APERTA")
            .containsEntry("modificabile", true).containsEntry("totale", 0);
        assertThat(scVuota.get("corrente")).isNull();
        assertThat(elenco(scVuota.get("poi"))).isEmpty();
        assertThat(num(mappa(scVuota.get("aspettano")).get("proposte"))).isEqualTo(1);

        // Alza i posti di tA da 2 a 3 (o metti campagna_turno.posti null / aggiungi un posto? Alziamo il turno via bozza tolta o rinuncia)
        // Togliamo la bozza a conBozza -> ora tA ha 1 posto libero: entrano SOLO inCoda e conBozza (rifiutato ha tA escluso!)
        ok(segr.delete("/api/campagne/richieste/" + conBozza.id() + "/bozza"));
        var scDopo = scorrimento(segr, camp, null);
        assertThat(idsInCoda(scDopo)).containsExactly(inCoda.id(), conBozza.id());
        assertThat(idsInCoda(scDopo)).doesNotContain(ric.id(), rifiutato.id(), rinunciata.id(), annullata.id(), inAttesa.id(), occupaPieno.id(), aspettaPieno.id());

        // Rinuncia su occupaPieno libera il posto di cPieno -> aspettaPieno entra subito in coda!
        ok(risposta(segr, occupaPieno.id(), "RINUNCIA", null));
        var scConPieno = scorrimento(segr, camp, null);
        assertThat(idsInCoda(scConPieno)).containsExactly(inCoda.id(), conBozza.id(), aspettaPieno.id());
        assertThat(num(scConPieno.get("totale"))).isEqualTo(3);

        // Abbassare i posti della campagna su tPieno a 0 toglie aspettaPieno dalla coda; rialzarli a 1 la fa rientrare
        ok(coord.put("/api/campagne/" + camp + "/turni/" + tPieno + "/posti", js(m("posti", 0))));
        assertThat(idsInCoda(scorrimento(segr, camp, null))).doesNotContain(aspettaPieno.id());
        ok(coord.put("/api/campagne/" + camp + "/turni/" + tPieno + "/posti", js(m("posti", 1))));
        assertThat(idsInCoda(scorrimento(segr, camp, null))).contains(aspettaPieno.id());
    }

    @Test
    void codaOrdineCorsoPerCorsoD1SaltaInFondoENonCambiaLaGraduatoria() throws Exception {
        Stg st = stagione();
        String c1 = corso("Alfa");
        String c2 = corso("Beta");
        String t1 = turno(c1, st, 5);
        String t2 = turno(c2, st, 5);
        String camp = (String) campagna(st, null, c1, c2).get("id");
        apri(camp);

        // Verifica l'ordine dei corsi restituito dalla campagna
        List<String> ordineCorsi = elenco(ok(coord.get("/api/campagne/" + camp)).get("corsi")).stream()
            .map(c -> (String) c.get("corsoId")).toList();
        String primoCorso = ordineCorsi.get(0);
        String secondoCorso = ordineCorsi.get(1);

        // 2 richieste nel primo corso (k=2 e k=4) e 2 nel secondo corso (k=1 e k=3, arrivate prima ma in un altro corso!)
        Rq p1a = nuova(camp, primoCorso, persona("A1"), 2, 1, true);
        Rq p1b = nuova(camp, primoCorso, persona("A2"), 4, 1, true);
        Rq p2a = nuova(camp, secondoCorso, persona("B1"), 1, 1, true);
        Rq p2b = nuova(camp, secondoCorso, persona("B2"), 3, 1, true);

        // D1: con "Tutti i corsi" si va corso per corso nell'ordine dei corsi della campagna, dentro il corso in graduatoria
        var scTutti = scorrimento(segr, camp, null);
        assertThat(scTutti.get("corsoId")).isNull();
        assertThat(idsInCoda(scTutti)).containsExactly(p1a.id(), p1b.id(), p2a.id(), p2b.id());

        // Filtro per corso
        var scSecondo = scorrimento(segr, camp, "corso=" + secondoCorso);
        assertThat(scSecondo).containsEntry("corsoId", secondoCorso).containsEntry("totale", 2);
        assertThat(idsInCoda(scSecondo)).containsExactly(p2a.id(), p2b.id());

        // ?richiesta= su una in coda la mette come corrente
        var scSel = scorrimento(segr, camp, "richiesta=" + p2a.id());
        assertThat(mappa(scSel.get("corrente"))).containsEntry("richiestaId", p2a.id());

        // ?richiesta= su una NON in coda: corrente e' la prima, nessun errore (200)
        Rq nonInCoda = nuova(camp, primoCorso, persona("Fuori"), 5, 1, true);
        ok(risposta(segr, nonInCoda.id(), "RINUNCIA", null));
        var scNonInCoda = scorrimento(segr, camp, "richiesta=" + nonInCoda.id());
        assertThat(mappa(scNonInCoda.get("corrente"))).containsEntry("richiestaId", p1a.id());

        // Fotografia della graduatoria prima di saltare
        List<String> gradPrima = elenco(ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + primoCorso)).get("righe")).stream()
            .map(r -> (String) r.get("personaId")).toList();

        // Salta p1a poi p2a (con timestamp distinti)
        orologio.alle("2025-05-01T10:00");
        var rSalta1 = segr.post("/api/campagne/richieste/" + p1a.id() + "/salta", js(m("nota", "Non risponde al telefono")));
        assertThat(rSalta1.statusCode()).as(rSalta1.body()).isEqualTo(204);

        orologio.alle("2025-05-01T10:05");
        assertThat(segr.post("/api/campagne/richieste/" + p2a.id() + "/salta", "{}").statusCode()).isEqualTo(204);

        // Le saltate vanno in fondo a tutto, in ordine di saltata_il (p1a prima di p2a); posizione invariata!
        var scSaltate = scorrimento(segr, camp, null);
        assertThat(idsInCoda(scSaltate)).containsExactly(p1b.id(), p2b.id(), p1a.id(), p2a.id());
        var rigaP1a = elenco(scSaltate.get("poi")).stream().filter(r -> p1a.id().equals(r.get("richiestaId"))).findFirst().orElseThrow();
        assertThat(rigaP1a).containsEntry("saltata", true).containsEntry("posizione", 1);
        assertThat(rigaP1a.get("saltataIl")).isNotNull();

        // La graduatoria NON e' cambiata
        List<String> gradDopo = elenco(ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + primoCorso)).get("righe")).stream()
            .map(r -> (String) r.get("personaId")).toList();
        assertThat(gradDopo).isEqualTo(gradPrima);

        // Evento SALTATA nello storico con la nota
        var evSalta = storico(p1a.id()).stream().filter(e -> "SALTATA".equals(e.get("tipo"))).findFirst().orElseThrow();
        assertThat(String.valueOf(evSalta.get("nota"))).contains("Non risponde al telefono");

        // Saltare di nuovo p1a la manda DOPO p2a
        orologio.alle("2025-05-01T10:10");
        assertThat(segr.post("/api/campagne/richieste/" + p1a.id() + "/salta", "{}").statusCode()).isEqualTo(204);
        assertThat(idsInCoda(scorrimento(segr, camp, null))).containsExactly(p1b.id(), p2b.id(), p2a.id(), p1a.id());

        // Proporre a una saltata le toglie il segno saltataIl
        String turnoP1a = primoCorso.equals(c1) ? t1 : t2;
        ok(segr.post("/api/campagne/richieste/" + p1a.id() + "/scorrimento",
            js(m("turni", List.of(turnoP1a), "modo", "A_VOCE", "canale", "TELEFONO", "giorno", "2025-05-01"))));
        assertThat(rich(p1a.id()).get("saltataIl")).isNull();

        // Salta su una richiesta NON in coda (PROPOSTA o RINUNCIATA) -> 409 STATO_NON_VALIDO
        assertErrore(segr.post("/api/campagne/richieste/" + p1a.id() + "/salta", "{}"), 409, "STATO_NON_VALIDO");
        assertErrore(segr.post("/api/campagne/richieste/" + nonInCoda.id() + "/salta", "{}"), 409, "STATO_NON_VALIDO");

        // Se in coda c'e' solo una persona e la si salta, resta la corrente con saltata = true
        Stg stSolo = stagione();
        String cSolo = corso("Solo");
        turno(cSolo, stSolo, 2);
        String campSolo = (String) campagna(stSolo, null, cSolo).get("id");
        apri(campSolo);
        Rq unica = nuova(campSolo, cSolo, persona("Unica"), 1, 1, true);
        assertThat(segr.post("/api/campagne/richieste/" + unica.id() + "/salta", "{}").statusCode()).isEqualTo(204);
        var scUnica = scorrimento(segr, campSolo, null);
        assertThat(mappa(scUnica.get("corrente"))).containsEntry("richiestaId", unica.id()).containsEntry("saltata", true);
        assertThat(elenco(scUnica.get("poi"))).isEmpty();
    }

    @Test
    void personaCorrenteTurniOrdinePreferenzeSceltePieneFratelloEPostiSenzaCandidati() throws Exception {
        Stg st = stagione();
        String c = corsoEta("Delfino", 6, 10);
        // 4 turni in giorni/orari precisi
        String tPieno = turnoAlle(c, 1, st.dal(), st.al(), "15:00", 45, 1); // lun 15:00 (pieno)
        String tScelta2 = turnoAlle(c, 4, st.dal(), st.al(), "17:00", 45, 3); // gio 17:00 (2a scelta)
        String tScelta1 = turnoAlle(c, 3, st.dal(), st.al(), "17:00", 45, 3); // mer 17:00 (1a scelta)
        String tNonScelto = turnoAlle(c, 2, st.dal(), st.al(), "16:00", 45, 3); // mar 16:00 (non scelto -> nessuno candidato)

        String camp = (String) campagna(st, null, c).get("id");
        apri(camp);

        // Riempi tPieno con un iscritto che continua
        iscrivi(tPieno, persona("Occupante"), st.dal());

        // Fratello iscritto nello stesso orario di tScelta1 (mer 17:00) in un altro corso
        String cAltro = corso("AltroCorso");
        String tFratello = turnoAlle(cAltro, 3, st.dal(), st.al(), "17:00", 45, 5);
        String bimbo = personaNata("Bimbo", "Frat", "2000-05-01"); // fuori fascia 6-10 al 1° giorno della stagione -> avviso eta!
        String fratello = persona("Sorella", "Frat");
        String tut = tutoreDi(bimbo, "famiglia.frat@example.org");
        legaTutore(tut, fratello);
        iscrivi(tFratello, fratello, st.dal());

        // Preferenze: [tPieno (pieno), tScelta1 (mer), tScelta2 (gio)]; tNonScelto non scelto
        Rq r = nuova(camp, c, bimbo, 1, 1, false, tPieno, tScelta1, tScelta2);

        var sc = scorrimento(segr, camp, null);
        var corr = mappa(sc.get("corrente"));
        assertThat(corr).containsEntry("richiestaId", r.id()).containsEntry("conEmail", true);

        // Turni con posto: prima le scelte in ordine di preferenza (tScelta1, tScelta2), poi i non scelti (tNonScelto)
        var turni = elenco(corr.get("turni"));
        assertThat(turni).extracting(t -> t.get("lezioneId")).containsExactly(tScelta1, tScelta2, tNonScelto);
        assertThat(turni.get(0)).containsEntry("scelto", true).containsEntry("stessoOrarioFratello", true);
        assertThat(turni.get(1)).containsEntry("scelto", true).containsEntry("stessoOrarioFratello", false);
        assertThat(turni.get(2)).containsEntry("scelto", false);
        assertThat(turni.get(2).get("preferenza")).isNull();
        // Avviso eta fuori fascia presente sui turni
        assertThat(elenco(turni.get(0).get("avvisi"))).isNotEmpty();

        // Scelte piene contiene tPieno
        assertThat(elenco(corr.get("sceltePiene"))).extracting(t -> t.get("lezioneId")).containsExactly(tPieno);

        // Posti senza candidati contiene tNonScelto (nessuno in coda lo ha scelto ne' ha qualsiasiTurno)
        assertThat(elenco(sc.get("postiSenzaCandidati"))).extracting(t -> t.get("lezioneId")).containsExactly(tNonScelto);

        // Se arriva una richiesta con qualsiasiTurno, tNonScelto non e' piu' senza candidati
        Rq qualsiasi = nuova(camp, c, persona("Flessibile"), 2, 1, true);
        var sc2 = scorrimento(segr, camp, "richiesta=" + qualsiasi.id());
        assertThat(elenco(sc2.get("postiSenzaCandidati"))).isEmpty();
        assertThat(elenco(mappa(sc2.get("corrente")).get("turni"))).allSatisfy(t -> assertThat(t).containsEntry("scelto", true));

        // Un turno rifiutato non compare nei turni della persona corrente (mentre gli altri turni liberi si')
        ok(segr.post("/api/campagne/richieste/" + qualsiasi.id() + "/proposta",
            js(m("turni", List.of(tNonScelto), "modo", "A_VOCE", "canale", "TELEFONO"))));
        ok(risposta(segr, qualsiasi.id(), "RIFIUTA_TURNO", null));
        var scDopoRif = scorrimento(segr, camp, "richiesta=" + qualsiasi.id());
        assertThat(elenco(mappa(scDopoRif.get("corrente")).get("turni")))
            .extracting(t -> t.get("lezioneId"))
            .doesNotContain(tNonScelto)
            .contains(tScelta1, tScelta2);
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // R2 & D2 · Bozza/anteprima, invio (email e a voce), scadenze, errori e concorrenza
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void anteprimaEInvioScorrimentoTurnoSceltoENonSceltoEPiuVolte() throws Exception {
        Stg st = stagione();
        String c = corso("Rana");
        String t1 = turno(c, st, 3);
        String t2 = turno(c, st, 3);
        String t3 = turno(c, st, 3);
        String camp = (String) campagna(st, null, c).get("id");
        apri(camp);

        String p1 = persona("Nina");
        String mail1 = "nina." + sfx() + "@example.org";
        tutoreDi(p1, mail1);
        Rq r1 = nuova(camp, c, p1, 1, 1, false, t1);

        String p2 = persona("Davide");
        String mail2 = "davide." + sfx() + "@example.org";
        tutoreDi(p2, mail2);
        Rq r2 = nuova(camp, c, p2, 2, 1, false, t1);

        // Anteprima turno scelto: sola lettura, nonScelto=false, serveMotivo=false, poi punta a Davide
        var ant1 = ok(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento/anteprima", js(m("turni", List.of(t1)))));
        assertThat(ant1).containsEntry("nonScelto", false).containsEntry("serveMotivo", false);
        assertThat(mappa(ant1.get("poi"))).containsEntry("richiestaId", r2.id());
        assertThat(stato(r1.id())).isEqualTo("IN_GRADUATORIA"); // sola lettura

        // Anteprima turno non scelto senza motivo -> serveMotivo=true, testo del template non scelto
        var antNsVuoto = ok(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento/anteprima", js(m("turni", List.of(t2)))));
        assertThat(antNsVuoto).containsEntry("nonScelto", true).containsEntry("serveMotivo", true);
        assertThat(String.valueOf(antNsVuoto.get("testo"))).contains(r1.codice());

        // Anteprima turno non scelto con motivo -> motivo e codice nel testo
        String motivo = "I turni che avevate scelto sono pieni ma qui c'e' subito posto";
        var antNs = ok(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento/anteprima", js(m("turni", List.of(t2), "motivo", motivo))));
        assertThat(antNs).containsEntry("nonScelto", true).containsEntry("serveMotivo", true);
        assertThat(String.valueOf(antNs.get("testo"))).contains(motivo).contains(r1.codice());

        // Validazioni invio:
        // 1) turno non scelto senza motivo -> 400
        assertErrore(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento", js(m("turni", List.of(t2), "modo", "EMAIL"))), 400, null);
        // 2) turno non scelto con testo personalizzato ma senza motivo -> 400 (motivo resta obbligatorio!)
        assertErrore(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento",
            js(m("turni", List.of(t2), "modo", "EMAIL", "oggetto", "Oggetto custom", "testo", "Testo custom"))), 400, null);
        // 3) motivo > 300 caratteri -> 400
        assertErrore(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento",
            js(m("turni", List.of(t2), "modo", "EMAIL", "motivo", "x".repeat(301)))), 400, null);
        // 4) motivo mandato con tutti i turni scelti -> 400
        assertErrore(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento",
            js(m("turni", List.of(t1), "modo", "EMAIL", "motivo", "Motivo non dovuto"))), 400, null);
        // 5) solo oggetto senza testo -> 400
        assertErrore(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento",
            js(m("turni", List.of(t1), "modo", "EMAIL", "oggetto", "Solo oggetto"))), 400, null);
        // 6) nota > 300 caratteri -> 400
        assertErrore(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento",
            js(m("turni", List.of(t1), "modo", "EMAIL", "nota", "n".repeat(301)))), 400, null);

        // Invio turno scelto via email -> 200, proposta SCORRIMENTO APERTA, email inviata, occupati +1 nella griglia
        var esito1 = ok(segr.post("/api/campagne/richieste/" + r1.id() + "/scorrimento", js(m("turni", List.of(t1), "modo", "EMAIL"))));
        assertThat(esito1).containsEntry("richiestaId", r1.id()).containsEntry("modo", "EMAIL").containsEntry("email", "INVIATA");
        assertThat(casella.per(mail1)).hasSize(1);
        assertThat(stato(r1.id())).isEqualTo("PROPOSTA");
        var prop1 = mappa(elenco(rich(r1.id()).get("proposte")).getFirst());
        assertThat(prop1).containsEntry("tipo", "SCORRIMENTO").containsEntry("stato", "APERTA");
        assertThat(idsInCoda(scorrimento(segr, camp, null))).doesNotContain(r1.id());
        var turnoGriglia = elenco(ok(segr.get("/api/campagne/" + camp + "/assegnazione?corso=" + c)).get("turni")).stream()
            .filter(t -> t1.equals(t.get("lezioneId"))).findFirst().orElseThrow();
        assertThat(num(turnoGriglia.get("occupati"))).isEqualTo(1);

        // Invio turno non scelto con motivo e nota interna -> email contiene motivo e codice (NON la nota interna); storico contiene entrambi
        var esito2 = ok(segr.post("/api/campagne/richieste/" + r2.id() + "/scorrimento",
            js(m("turni", List.of(t2), "modo", "EMAIL", "motivo", motivo, "nota", "Nota interna segreteria"))));
        assertThat(esito2).containsEntry("email", "INVIATA");
        var mailRicevuta2 = casella.per(mail2).getLast();
        assertThat(mailRicevuta2.getText()).contains(motivo).contains(r2.codice()).doesNotContain("Nota interna segreteria");
        var ev2 = storico(r2.id()).getFirst();
        assertThat(ev2).containsEntry("tipo", "INVIATA");
        assertThat(String.valueOf(ev2.get("nota"))).contains("Turno non scelto: " + motivo).contains("Nota interna segreteria");

        // Richiesta con volte = 2: 1 turno -> 400; 2 volte lo stesso turno -> 400; 2 turni diversi -> 200
        String p3 = persona("Bis");
        Rq r3 = nuova(camp, c, p3, 3, 2, true);
        assertErrore(segr.post("/api/campagne/richieste/" + r3.id() + "/scorrimento",
            js(m("turni", List.of(t2), "modo", "A_VOCE", "canale", "TELEFONO"))), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + r3.id() + "/scorrimento",
            js(m("turni", List.of(t2, t2), "modo", "A_VOCE", "canale", "TELEFONO"))), 400, null);
        ok(segr.post("/api/campagne/richieste/" + r3.id() + "/scorrimento",
            js(m("turni", List.of(t2, t3), "modo", "A_VOCE", "canale", "TELEFONO"))));
        assertThat(stato(r3.id())).isEqualTo("PROPOSTA");
    }

    @Test
    void scorrimentoScadenzeGruppoD2AVoceErrori409ScadenzaAutomaticaRipristinoEConcorrenza() throws Exception {
        orologio.alle("2025-05-10T10:00");
        LocalDate oggiTest = LocalDate.of(2025, 5, 10);

        Stg st = stagione();
        String c = corso("Stile");
        String t1 = turno(c, st, 2);
        String t2 = turno(c, st, 1);

        // Campagna A con durataScorrimento = 2 (default) e gruppo da 7 giorni (D2)
        String campA = (String) campagna(st, m("durataScorrimento", 2), c).get("id");
        apri(campA);
        Grp grp7 = gruppo(7);
        try {
            String pNorm = persona("Normale");
            String pGrp = persona("AlunnoGrp");
            creaId(segr, "/api/clienti/" + pGrp + "/gruppi", js(m("gruppoId", grp7.id())));
            String pNoMail = persona("SenzaMail");
            String pEscluso = persona("Escluso");

            Rq rNorm = nuova(campA, c, pNorm, 1, 1, true);
            Rq rGrp = nuova(campA, c, pGrp, 2, 1, true);
            Rq rNoMail = nuova(campA, c, pNoMail, 3, 1, true);
            Rq rEscluso = nuova(campA, c, pEscluso, 4, 1, true);

            // Verifica scadenza di base: oggi+2 per normale, oggi+7 per gruppo (D2)
            var scNorm = scorrimento(segr, campA, "richiesta=" + rNorm.id());
            assertThat(mappa(scNorm.get("corrente"))).containsEntry("durataGiorni", 2).containsEntry("scadenzaDiBase", oggiTest.plusDays(2).toString());

            var scGrp = scorrimento(segr, campA, "richiesta=" + rGrp.id());
            assertThat(mappa(scGrp.get("corrente"))).containsEntry("durataGiorni", 7).containsEntry("scadenzaDiBase", oggiTest.plusDays(7).toString());
            assertThat(mappa(mappa(scGrp.get("corrente")).get("gruppo"))).containsEntry("nome", grp7.nome()).containsEntry("giorni", 7);

            // scadeIl nel passato -> 400
            assertErrore(segr.post("/api/campagne/richieste/" + rNorm.id() + "/scorrimento",
                js(m("turni", List.of(t1), "modo", "A_VOCE", "canale", "TELEFONO", "scadeIl", oggiTest.minusDays(1).toString()))), 400, null);

            // A_VOCE senza canale, o con EMAIL, o con giorno nel futuro -> 400
            assertErrore(segr.post("/api/campagne/richieste/" + rNorm.id() + "/scorrimento",
                js(m("turni", List.of(t1), "modo", "A_VOCE"))), 400, null);
            assertErrore(segr.post("/api/campagne/richieste/" + rNorm.id() + "/scorrimento",
                js(m("turni", List.of(t1), "modo", "A_VOCE", "canale", "EMAIL"))), 400, null);
            assertErrore(segr.post("/api/campagne/richieste/" + rNorm.id() + "/scorrimento",
                js(m("turni", List.of(t1), "modo", "A_VOCE", "canale", "TELEFONO", "giorno", oggiTest.plusDays(1).toString()))), 400, null);

            // EMAIL senza indirizzo -> 409 SENZA_EMAIL prima di salvare (resta in coda)
            assertErrore(segr.post("/api/campagne/richieste/" + rNoMail.id() + "/scorrimento",
                js(m("turni", List.of(t1), "modo", "EMAIL"))), 409, "SENZA_EMAIL");
            assertThat(stato(rNoMail.id())).isEqualTo("IN_GRADUATORIA");
            assertThat(idsInCoda(scorrimento(segr, campA, null))).contains(rNoMail.id());

            // TURNO_ESCLUSO: rEscluso rifiuta t1 -> poi provare a proporgli t1 da' 409 TURNO_ESCLUSO con lezioneId
            ok(segr.post("/api/campagne/richieste/" + rEscluso.id() + "/proposta",
                js(m("turni", List.of(t1), "modo", "A_VOCE", "canale", "TELEFONO"))));
            ok(risposta(segr, rEscluso.id(), "RIFIUTA_TURNO", null));
            var errEscl = segr.post("/api/campagne/richieste/" + rEscluso.id() + "/scorrimento",
                js(m("turni", List.of(t1), "modo", "A_VOCE", "canale", "TELEFONO")));
            assertErrore(errEscl, 409, "TURNO_ESCLUSO");
            assertThat(json(errEscl)).containsEntry("lezioneId", t1);

            // Invio valido a voce su rNorm (scade oggi+2 = 2025-05-12) e su rGrp (scade oggi+7 = 2025-05-17)
            var esNorm = ok(segr.post("/api/campagne/richieste/" + rNorm.id() + "/scorrimento",
                js(m("turni", List.of(t2), "modo", "A_VOCE", "canale", "SPORTELLO", "giorno", oggiTest.toString()))));
            assertThat(esNorm).containsEntry("scadeIl", oggiTest.plusDays(2).toString()).containsEntry("modo", "A_VOCE");
            assertThat(storico(rNorm.id()).getFirst()).containsEntry("tipo", "AVVISATA");

            var esGrp = ok(segr.post("/api/campagne/richieste/" + rGrp.id() + "/scorrimento",
                js(m("turni", List.of(t1), "modo", "A_VOCE", "canale", "TELEFONO"))));
            assertThat(esGrp).containsEntry("scadeIl", oggiTest.plusDays(7).toString());

            // t2 ora e' pieno (1/1): provare a proporre t2 a rNoMail -> 409 TURNO_PIENO con lezioneId; con soprannumero=true -> 200
            var errPieno = segr.post("/api/campagne/richieste/" + rNoMail.id() + "/scorrimento",
                js(m("turni", List.of(t2), "modo", "A_VOCE", "canale", "TELEFONO")));
            assertErrore(errPieno, 409, "TURNO_PIENO");
            assertThat(json(errPieno)).containsEntry("lezioneId", t2);
            ok(segr.post("/api/campagne/richieste/" + rNoMail.id() + "/scorrimento",
                js(m("turni", List.of(t2), "modo", "A_VOCE", "canale", "TELEFONO", "soprannumero", true))));

            // Invio su richiesta gia' in PROPOSTA -> 409 STATO_NON_VALIDO
            assertErrore(segr.post("/api/campagne/richieste/" + rNorm.id() + "/scorrimento",
                js(m("turni", List.of(t1), "modo", "A_VOCE", "canale", "TELEFONO"))), 409, "STATO_NON_VALIDO");

            // Verifica aspettano.scadonoOggi il giorno 12/05 (rNorm e rNoMail scadono oggi = 2, rGrp il 17/05)
            orologio.alle("2025-05-12T10:00");
            var scOggi = scorrimento(segr, campA, null);
            assertThat(mappa(scOggi.get("aspettano"))).containsEntry("proposte", 3).containsEntry("scadonoOggi", 2);

            // Scadenza automatica sulla proposta di scorrimento (rNorm e rNoMail scadono il 12/05 -> al 13/05 scadono, rGrp no!)
            orologio.alle("2025-05-13T00:15");
            scadenze.scadiOggi();
            assertThat(stato(rNorm.id())).isEqualTo("SCADUTA");
            assertThat(stato(rNoMail.id())).isEqualTo("SCADUTA");
            assertThat(stato(rGrp.id())).isEqualTo("PROPOSTA");

            // Ripristino di una scaduta da scorrimento: crea proposta NUOVA con durataNuova (3 giorni -> 16/05)
            var rip = ok(segr.post("/api/campagne/richieste/" + rNorm.id() + "/ripristina", "{}"));
            assertThat(rip).containsEntry("stato", "PROPOSTA");
            var propRip = mappa(elenco(rip.get("proposte")).getFirst());
            assertThat(propRip).containsEntry("tipo", "NUOVA").containsEntry("scadeIl", "2025-05-16");

            // Campagna con durataScorrimento = 5 -> scadenza di base = oggi + 5
            String c5 = corso("Dorso");
            turno(c5, st, 2);
            String camp5 = (String) campagna(st, m("durataScorrimento", 5), c5).get("id");
            apri(camp5);
            nuova(camp5, c5, persona("Cinque"), 1, 1, true);
            assertThat(mappa(scorrimento(segr, camp5, null).get("corrente")))
                .containsEntry("durataGiorni", 5)
                .containsEntry("scadenzaDiBase", LocalDate.of(2025, 5, 13).plusDays(5).toString());

            // Concorrenza: 2 invii in parallelo sull'ultimo posto dello stesso turno -> 1 ok (200), 1 409 TURNO_PIENO
            String cConc = corso("Concorrenza");
            String tConc = turno(cConc, st, 1);
            String campConc = (String) campagna(st, null, cConc).get("id");
            apri(campConc);
            Rq rc1 = nuova(campConc, cConc, persona("Uno"), 1, 1, true);
            Rq rc2 = nuova(campConc, cConc, persona("Due"), 2, 1, true);
            ClientApi s1 = come("segreteria@demo.leone");
            ClientApi s2 = come("segreteria@demo.leone");
            CountDownLatch via = new CountDownLatch(1);
            ExecutorService pool = Executors.newFixedThreadPool(2);
            try {
                Callable<HttpResponse<String>> task1 = () -> {
                    via.await(5, TimeUnit.SECONDS);
                    return s1.post("/api/campagne/richieste/" + rc1.id() + "/scorrimento",
                        js(m("turni", List.of(tConc), "modo", "A_VOCE", "canale", "TELEFONO")));
                };
                Callable<HttpResponse<String>> task2 = () -> {
                    via.await(5, TimeUnit.SECONDS);
                    return s2.post("/api/campagne/richieste/" + rc2.id() + "/scorrimento",
                        js(m("turni", List.of(tConc), "modo", "A_VOCE", "canale", "TELEFONO")));
                };
                Future<HttpResponse<String>> f1 = pool.submit(task1);
                Future<HttpResponse<String>> f2 = pool.submit(task2);
                via.countDown();
                List<HttpResponse<String>> esiti = List.of(f1.get(15, TimeUnit.SECONDS), f2.get(15, TimeUnit.SECONDS));
                assertThat(esiti).extracting(HttpResponse::statusCode).containsExactlyInAnyOrder(200, 409);
                var fallita = esiti.stream().filter(r -> r.statusCode() == 409).findFirst().orElseThrow();
                assertThat(json(fallita)).containsEntry("codice", "TURNO_PIENO").containsEntry("lezioneId", tConc);
            } finally {
                pool.shutdownNow();
            }
        } finally {
            eliminaGruppi(grp7);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // R3, R4, D4, D6 · Liste d'attesa da campagna, ordine e uscita automatica alla data
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void mettiInListaDAttesaValidazioniNonDuplicazioneOrdineD6EUscitaAllaData() throws Exception {
        LocalDate ieri = oggi().minusDays(1);
        LocalDate oggiReale = oggi();
        orologio.alle(ieri + "T10:00");

        Stg st = stagione();
        String cBase = corso("Base");
        String cSucc = corso("Avanzato");
        // Impostiamo cBase -> cSucc per poter fare un passaggio di livello su tSucc
        ok(coord.put("/api/corsi/" + cBase, js(m("impiantoId", IMPIANTO, "nome", "BaseLiv " + sfx(), "tipo", "SCUOLA_NUOTO", "livelloSuccessivoId", cSucc))));
        String tBase = turno(cBase, st, 5);
        String tSucc = turno(cSucc, st, 1); // 1 solo posto per rendere il turno pieno!
        String tAltro = turno(cBase, st, 3); // turno di un altro corso (cBase)

        String camp = (String) campagna(st, null, cSucc).get("id");
        apri(camp);

        // Occupiamo l'unico posto di tSucc così è pieno per lista d'attesa e passaggio
        iscrivi(tSucc, persona("Titolare"), st.dal());

        // 1) Voce NORMALE aggiunta per prima su tSucc
        String pNormale = persona("NormaleAtt");
        crea(segr, "/api/lezioni/" + tSucc + "/attesa", js(m("personaId", pNormale, "note", "Arrivato per primo fuori campagna")));

        // 2) Una persona GIA' in lista d'attesa normale su tSucc, che entra anche dalla campagna (non deve duplicarsi!)
        String pGia = persona("GiaInLista");
        crea(segr, "/api/lezioni/" + tSucc + "/attesa", js(m("personaId", pGia)));

        // Creiamo 9 richieste nuove in campagna per avere posizioni 1..9 in graduatoria
        List<Rq> rqs = new ArrayList<>();
        for (int i = 1; i <= 9; i++) {
            String p = (i == 2) ? pGia : persona("Cand" + i);
            rqs.add(nuova(camp, cSucc, p, i, 1, false, tSucc));
        }
        Rq pos2Gia = rqs.get(1); // pos 2 (gia' in lista!)
        Rq pos3 = rqs.get(2);    // pos 3 (senza finoAl -> non esce mai)
        Rq pos9 = rqs.get(8);    // pos 9 (finoAl = oggiTest -> esce domani!)

        // Richiesta scaduta (nuova): puo' andare in attesa! (proposta creata due giorni fa con scadenza due giorni fa, poi ieri si segna scaduta)
        Rq rScad = rqs.get(4); // pos 5
        orologio.alle(ieri.minusDays(1) + "T10:00");
        ok(segr.post("/api/campagne/richieste/" + rScad.id() + "/proposta",
            js(m("turni", List.of(tSucc), "modo", "A_VOCE", "canale", "TELEFONO", "scadeIl", ieri.minusDays(1).toString(), "soprannumero", true))));
        orologio.alle(ieri + "T10:00");
        ok(segr.post("/api/campagne/richieste/" + rScad.id() + "/segna-scaduta", "{}"));
        assertThat(stato(rScad.id())).isEqualTo("SCADUTA");

        // Richiesta con proposta aperta: 409 STATO_NON_VALIDO
        Rq rProp = rqs.get(5); // pos 6
        ok(segr.post("/api/campagne/richieste/" + rProp.id() + "/proposta",
            js(m("turni", List.of(tSucc), "modo", "A_VOCE", "canale", "TELEFONO", "soprannumero", true))));
        assertErrore(segr.post("/api/campagne/richieste/" + rProp.id() + "/attesa", js(m("turni", List.of(tSucc)))), 409, "STATO_NON_VALIDO");

        // Riconferma -> 409 STATO_NON_VALIDO (riconferma tardiva su cSucc)
        String pRic = persona("RicNoAtt", "Riconf");
        String ricId = (String) creato(segr.post("/api/campagne/" + camp + "/riconferme/tardiva",
            js(m("personaId", pRic, "corsoId", cSucc, "iscrizioneId", null, "lezioneId", tSucc, "nota", "Riconferma di prova", "soprannumero", true)))).get("id");
        assertErrore(segr.post("/api/campagne/richieste/" + ricId + "/attesa", js(m("turni", List.of(tSucc)))), 409, "STATO_NON_VALIDO");

        // Validazioni 400: turni vuoti, turno altro corso, finoAl passato, nota > 300
        assertErrore(segr.post("/api/campagne/richieste/" + pos9.id() + "/attesa", js(m("turni", List.of()))), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + pos9.id() + "/attesa", js(m("turni", List.of(tAltro)))), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + pos9.id() + "/attesa",
            js(m("turni", List.of(tSucc), "finoAl", ieri.minusDays(1).toString()))), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + pos9.id() + "/attesa",
            js(m("turni", List.of(tSucc), "nota", "z".repeat(301)))), 400, null);

        // Metti pos9 in attesa PRIMA di pos3, con finoAl = ieri
        // Prima mettiamo una bozza a pos9 per verificare che la bozza sparisca passando in attesa!
        ok(segr.put("/api/campagne/richieste/" + pos9.id() + "/bozza", js(m("turni", List.of(tSucc), "soprannumero", true))));
        var detPos9 = ok(segr.post("/api/campagne/richieste/" + pos9.id() + "/attesa",
            js(m("turni", List.of(tSucc), "finoAl", ieri.toString(), "nota", "Aspetta il turno del pomeriggio"))));
        assertThat(detPos9).containsEntry("stato", "IN_ATTESA").containsEntry("aspettaFinoAl", ieri.toString());
        assertThat(elenco(detPos9.get("proposte")).stream().filter(p -> "BOZZA".equals(p.get("stato"))).toList()).isEmpty();
        assertThat(storico(pos9.id()).getFirst()).containsEntry("tipo", "IN_ATTESA");

        // Metti pos3 in attesa DOPO pos9, con finoAl = null (vuoto: resta per sempre)
        var detPos3 = ok(segr.post("/api/campagne/richieste/" + pos3.id() + "/attesa", js(m("turni", List.of(tSucc), "finoAl", null))));
        assertThat(detPos3).containsEntry("stato", "IN_ATTESA");
        assertThat(detPos3.get("aspettaFinoAl")).isNull();

        // Metti rScad (SCADUTA) in attesa -> 200
        var detScad = ok(segr.post("/api/campagne/richieste/" + rScad.id() + "/attesa", js(m("turni", List.of(tSucc)))));
        assertThat(detScad).containsEntry("stato", "IN_ATTESA");

        // Metti pos2Gia (gia' in lista normale su tSucc) in attesa -> nessuna voce doppia, la voce prende codice e finoAl!
        ok(segr.post("/api/campagne/richieste/" + pos2Gia.id() + "/attesa", js(m("turni", List.of(tSucc), "finoAl", ieri.plusDays(10).toString()))));

        // 4) Passaggio di livello aggiunto PER ULTIMO su tSucc (richiede una stagione attiva al giorno corrente)
        String pPass = persona("Passaggio");
        orologio.vero();
        String iscBase = iscrivi(tBase, pPass, oggiReale.minusDays(5));
        ok(coord.post("/api/livelli/passaggi", js(m("iscrizioneId", iscBase))));
        orologio.alle(ieri + "T10:00");

        // Verifica ordine D6 su GET /api/lezioni/{tSucc}/attesa:
        // Passaggio (1) -> pos2Gia (2) -> pos3 (3) -> rScad/pos5 (4) -> pos9 (5) -> NormaleAtt (6)
        List<Map<String, Object>> lista = mappe(segr.get("/api/lezioni/" + tSucc + "/attesa"));
        assertThat(lista).extracting(v -> (String) v.get("personaId"))
            .containsExactly(pPass, pGia, pos3.persona(), rScad.persona(), pos9.persona(), pNormale);
        // Nessuna voce duplicata per pGia
        assertThat(lista.stream().filter(v -> pGia.equals(v.get("personaId"))).count()).isEqualTo(1);

        // Verifica campi DTO nuovi su VoceAttesa e AttesaDiPersona (scheda cliente)
        var vocePos9 = lista.stream().filter(v -> pos9.persona().equals(v.get("personaId"))).findFirst().orElseThrow();
        assertThat(vocePos9).containsEntry("richiestaId", pos9.id()).containsEntry("codiceDomanda", pos9.codice())
            .containsEntry("finoAl", ieri.toString()).containsEntry("daCampagna", true);
        var voceNorm = lista.stream().filter(v -> pNormale.equals(v.get("personaId"))).findFirst().orElseThrow();
        assertThat(voceNorm).containsEntry("daCampagna", false);
        assertThat(segr.get("/api/clienti/" + pos9.persona()).body()).contains("\"finoAl\":\"" + ieri + "\"");

        // La richiesta in attesa mantiene la sua posizione nella graduatoria
        var rigaGradPos9 = elenco(ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + cSucc)).get("righe")).stream()
            .filter(r -> pos9.persona().equals(r.get("personaId"))).findFirst().orElseThrow();
        assertThat(rigaGradPos9).containsEntry("stato", "IN_ATTESA").containsEntry("posizione", 9);

        // Uscita automatica alla data:
        // Giorno = fino_al (ieri) -> il giro NON la chiude
        eseguiUsciteAttesa();
        assertThat(mappe(segr.get("/api/lezioni/" + tSucc + "/attesa"))).extracting(v -> v.get("personaId")).contains(pos9.persona());

        // Giorno dopo (oggiReale) -> fino_al < oggi -> pos9 esce con stato USCITA; pos3 (senza finoAl) e pos2Gia (+10g) restano!
        orologio.vero();
        eseguiUsciteAttesa();
        List<Map<String, Object>> dopoUscita = mappe(segr.get("/api/lezioni/" + tSucc + "/attesa"));
        assertThat(dopoUscita).extracting(v -> v.get("personaId"))
            .doesNotContain(pos9.persona())
            .contains(pPass, pGia, pos3.persona(), rScad.persona(), pNormale);

        // Rifare il giro non cambia niente (idempotente)
        eseguiUsciteAttesa();
        assertThat(mappe(segr.get("/api/lezioni/" + tSucc + "/attesa"))).hasSameSizeAs(dopoUscita);

        // La richiesta della campagna resta IN_ATTESA (con aspettaFinoAl passato)
        assertThat(stato(pos9.id())).isEqualTo("IN_ATTESA");
        // Nello storico della lista d'attesa c'e' un evento USCITA senza autore
        var paginaAttesa = ok(segr.get("/api/attesa"));
        var evUscita = elenco(paginaAttesa.get("storico")).stream()
            .filter(e -> "USCITA".equals(e.get("tipo")) && String.valueOf(e).contains("Cand9"))
            .findFirst();
        assertThat(evUscita).as("storico: " + paginaAttesa.get("storico")).isPresent();
        assertThat(evUscita.get().get("da")).isNull();
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // R5 & D7 · Rinuncia dopo accettazione = recesso
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void rinunciaConRecessoScaglioniPagatoBorsellinoDenaroD7EPostoLiberato() throws Exception {
        Stg st = stagione();
        int anno = st.anno(); // stagione dal anno-09-01 al (anno+1)-08-30
        String c = corso("Recesso");
        String t = turno(c, st, 1);
        String off = offerta(st, c, 375);

        // Regola RECESSO con scaglioni: 100% fino al 31/07, 70% fino al 30/09, 40% fino al 31/12 (nel borsellino)
        ok(admin.put("/api/listino/regole/" + st.id() + "/RECESSO", js(m("attiva", true, "parametri", m(
            "rimborso", "BORSELLINO",
            "scaglioni", List.of(
                m("finoAl", anno + "-07-31", "percentuale", 100),
                m("finoAl", anno + "-09-30", "percentuale", 70),
                m("finoAl", anno + "-12-31", "percentuale", 40)
            ))))));

        String camp = (String) campagna(st, null, c).get("id");
        apri(camp);

        String p1 = persona("Recedente");
        Rq r1 = nuova(camp, c, p1, 1, 1, true);
        Rq r2 = nuova(camp, c, persona("AspettaPosto"), 2, 1, true);

        // Proponi e iscrivi r1 con abbonamento da 375 €
        ok(segr.post("/api/campagne/richieste/" + r1.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO"))));
        ok(risposta(segr, r1.id(), "CONFERMA", m("iscrivi", m("turni", List.of(t), "soprannumero", false,
            "abbonamento", m("offertaId", off, "volteASettimana", 1, "importo", null)))));
        assertThat(stato(r1.id())).isEqualTo("ISCRITTA");
        String abb1 = (String) rich(r1.id()).get("abbonamentoId");
        assertThat(abb1).isNotBlank();

        // Con t pieno (1/1), r2 e' fuori dalla coda dello scorrimento
        assertThat(idsInCoda(scorrimento(segr, camp, null))).doesNotContain(r2.id());

        // Risposta RINUNCIA classica su ISCRITTA -> 409 SERVE_RECESSO
        assertErrore(risposta(segr, r1.id(), "RINUNCIA", null), 409, "SERVE_RECESSO");

        // Nulla pagato -> anteprima propone 0 € (orologio dopo l'ultimo scaglione per interrogare tutte le date di confine; nessun lavoro pianificato!)
        orologio.alle((anno + 1) + "-02-01T10:00");
        var antZero = ok(segr.get("/api/campagne/richieste/" + r1.id() + "/rinuncia/anteprima?giorno=" + anno + "-07-31"));
        assertThat(dec(antZero.get("pagato"))).isEqualByComparingTo("0");
        assertThat(dec(antZero.get("proposto"))).isEqualByComparingTo("0");

        // Paga 150 € su 375 € (percentuale sul pagato, non sul prezzo!)
        String contanti = metodoPagamento(segr, "Contanti");
        String add1 = (String) addebitiAbbonamento(p1, abb1).getFirst().get("id");
        pagaAddebito(add1, contanti, 150.00);

        // Verifica tutti i confini degli scaglioni: 31/07 (100%), 01/08 (70%), 30/09 (70%), 01/10 (40%), 31/12 (40%), 01/01 (0%)
        assertThat(ok(segr.get("/api/campagne/richieste/" + r1.id() + "/rinuncia/anteprima?giorno=" + anno + "-07-31")))
            .containsEntry("percentuale", 100).satisfies(x -> assertThat(dec(x.get("proposto"))).isEqualByComparingTo("150.00"));
        assertThat(ok(segr.get("/api/campagne/richieste/" + r1.id() + "/rinuncia/anteprima?giorno=" + anno + "-08-01")))
            .containsEntry("percentuale", 70).satisfies(x -> assertThat(dec(x.get("proposto"))).isEqualByComparingTo("105.00"));
        assertThat(ok(segr.get("/api/campagne/richieste/" + r1.id() + "/rinuncia/anteprima?giorno=" + anno + "-09-30")))
            .containsEntry("percentuale", 70).satisfies(x -> assertThat(dec(x.get("proposto"))).isEqualByComparingTo("105.00"));
        assertThat(ok(segr.get("/api/campagne/richieste/" + r1.id() + "/rinuncia/anteprima?giorno=" + anno + "-10-01")))
            .containsEntry("percentuale", 40).satisfies(x -> assertThat(dec(x.get("proposto"))).isEqualByComparingTo("60.00"));
        assertThat(ok(segr.get("/api/campagne/richieste/" + r1.id() + "/rinuncia/anteprima?giorno=" + anno + "-12-31")))
            .containsEntry("percentuale", 40).satisfies(x -> assertThat(dec(x.get("proposto"))).isEqualByComparingTo("60.00"));
        assertThat(ok(segr.get("/api/campagne/richieste/" + r1.id() + "/rinuncia/anteprima?giorno=" + (anno + 1) + "-01-01")))
            .containsEntry("percentuale", 0).satisfies(x -> assertThat(dec(x.get("proposto"))).isEqualByComparingTo("0.00"));
        orologio.vero();

        // Recesso PRIMA dell'inizio (D7: oggi reale 2026 < anno-09-01):
        // 100% di 150 € = 150 € nel borsellino; iscrizione tolta; posto libero; r2 entra in coda!
        var antPrimaInizio = ok(segr.get("/api/campagne/richieste/" + r1.id() + "/rinuncia/anteprima"));
        assertThat(antPrimaInizio).containsEntry("iscrizioneIniziata", false).containsEntry("modo", "BORSELLINO")
            .containsEntry("ultimoGiorno", st.dal().minusDays(1).toString());

        var dopoRec = ok(segr.post("/api/campagne/richieste/" + r1.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "rimborso", m("importo", null)))));
        assertThat(dopoRec).containsEntry("stato", "RINUNCIATA");
        assertThat(storico(r1.id()).getFirst()).containsEntry("tipo", "RECESSO");
        assertThat(elenco(dopoRec.get("proposte")).getFirst()).containsEntry("stato", "RIFIUTATA");

        // Esce dalla graduatoria
        assertThat(elenco(ok(coord.get("/api/campagne/" + camp + "/graduatoria?corso=" + c)).get("righe")))
            .extracting(r -> r.get("personaId")).doesNotContain(p1);

        // Iscrizione tolta e r2 entra subito in coda!
        assertThat(elenco(ok(segr.get("/api/lezioni/" + t + "/iscritti?data=" + st.dal())).get("iscritti"))).isEmpty();
        assertThat(idsInCoda(scorrimento(segr, camp, null))).containsExactly(r2.id());

        // Abbonamento termina al giorno prima dell'inizio (D7) e residuo non pagato annullato
        var scheda1 = ok(segr.get("/api/clienti/" + p1));
        var abbs1 = elenco(scheda1.get("abbonamenti")).stream().filter(a -> abb1.equals(a.get("id"))).findFirst().orElseThrow();
        assertThat(abbs1).containsEntry("al", st.dal().minusDays(1).toString());

        // Rimborso accreditato nel borsellino in euro con descrizione
        var bors1 = ok(segr.get("/api/borsellino/persone/" + p1));
        assertThat(dec(mappa(bors1.get("saldo")).get("euro"))).isEqualByComparingTo("150.00");
        assertThat(bors1.toString()).contains("Rimborso per recesso");

        // Caso B: regola A_SCELTA + iscrizione GIA' INIZIATA + rimborso in DENARO
        ok(admin.put("/api/listino/regole/" + st.id() + "/RECESSO", js(m("attiva", true, "parametri", m(
            "rimborso", "A_SCELTA",
            "scaglioni", List.of(m("finoAl", anno + "-12-31", "percentuale", 40)))))));

        String p2 = r2.persona();
        ok(segr.post("/api/campagne/richieste/" + r2.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO"))));
        ok(risposta(segr, r2.id(), "CONFERMA", m("iscrivi", m("turni", List.of(t), "soprannumero", false,
            "abbonamento", m("offertaId", off, "volteASettimana", 1, "importo", null)))));
        String abb2 = (String) rich(r2.id()).get("abbonamentoId");
        pagaAddebito((String) addebitiAbbonamento(p2, abb2).getFirst().get("id"), contanti, 200.00);

        // Spostiamo l'orologio dentro la stagione (senza chiamare lavori pianificati!)
        LocalDate giornoIniziata = LocalDate.of(anno, 10, 15);
        orologio.alle(giornoIniziata + "T10:00");
        var antIniziata = ok(segr.get("/api/campagne/richieste/" + r2.id() + "/rinuncia/anteprima"));
        assertThat(antIniziata).containsEntry("iscrizioneIniziata", true).containsEntry("modo", "A_SCELTA")
            .containsEntry("ultimoGiorno", giornoIniziata.toString());

        // A_SCELTA con importo > 0 senza modo -> 400
        var rSenzaModo = segr.post("/api/campagne/richieste/" + r2.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "rimborso", m("importo", null))));
        assertThat(rSenzaModo.statusCode()).as(rSenzaModo.body()).isEqualTo(400);

        // Con modo = DENARO -> addebito negativo RIMBORSO («Da restituire in denaro»), iscrizione finisce al giorno della rinuncia
        ok(segr.post("/api/campagne/richieste/" + r2.id() + "/rinuncia",
            js(m("canale", "TELEFONO", "rimborso", m("importo", null, "modo", "DENARO")))));
        assertThat(segr.get("/api/pagamenti/persone/" + p2).body()).contains("Da restituire in denaro");
        var isc2 = elenco(ok(segr.get("/api/lezioni/" + t + "/iscritti?data=" + giornoIniziata)).get("iscritti")).stream()
            .filter(i -> p2.equals(i.get("personaId"))).findFirst().orElseThrow();
        assertThat(isc2).containsEntry("al", giornoIniziata.toString());
        assertThat(elenco(ok(segr.get("/api/lezioni/" + t + "/iscritti?data=" + giornoIniziata.plusDays(1))).get("iscritti"))).isEmpty();
    }

    @Test
    void rinunciaConRegolaASceltaSenzaModoRisponde400SuDueRighe() throws Exception {
        Stg st = stagione();
        int anno = st.anno();
        String c = corso("RecAScelta");
        String t = turno(c, st, 2);
        String off = offerta(st, c, 200);
        ok(admin.put("/api/listino/regole/" + st.id() + "/RECESSO", js(m("attiva", true, "parametri", m(
            "rimborso", "A_SCELTA",
            "scaglioni", List.of(m("finoAl", anno + "-12-31", "percentuale", 50)))))));

        String camp = (String) campagna(st, null, c).get("id");
        apri(camp);
        String p = persona("SenzaModo");
        Rq r = nuova(camp, c, p, 1, 1, true);
        ok(segr.post("/api/campagne/richieste/" + r.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO"))));
        ok(risposta(segr, r.id(), "CONFERMA", m("iscrivi", m("turni", List.of(t), "soprannumero", false,
            "abbonamento", m("offertaId", off, "volteASettimana", 1, "importo", null)))));
        String abb = (String) rich(r.id()).get("abbonamentoId");
        pagaAddebito((String) addebitiAbbonamento(p, abb).getFirst().get("id"), metodoPagamento(segr, "Contanti"), 100.00);

        // Contratto del brief: "Errori: 400 = dati non validi (testo su due righe)"
        var resp = segr.post("/api/campagne/richieste/" + r.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "rimborso", m("importo", null))));
        assertErrore(resp, 400, null);
    }

    @Test
    void rinunciaConRecessoRegolaSpentaCorrezioneImportoScontiEValidazioni() throws Exception {
        Stg st = stagione();
        String c = corso("RecessoCorr");
        String t = turno(c, st, 3);
        String off = offerta(st, c, 200);
        // Regola RECESSO spenta
        ok(admin.put("/api/listino/regole/" + st.id() + "/RECESSO", js(m("attiva", false, "parametri", m("rimborso", "BORSELLINO", "scaglioni", List.of())))));

        String camp = (String) campagna(st, null, c).get("id");
        apri(camp);

        // Richiesta ACCETTATA senza abbonamento: risposta RINUNCIA classica va come prima; anteprima recesso -> 409 STATO_NON_VALIDO
        Rq rAccSenzaAbb = nuova(camp, c, persona("SenzaAbb"), 1, 1, true);
        ok(segr.post("/api/campagne/richieste/" + rAccSenzaAbb.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO"))));
        ok(risposta(segr, rAccSenzaAbb.id(), "CONFERMA", null));
        assertThat(stato(rAccSenzaAbb.id())).isEqualTo("ACCETTATA");
        assertErrore(segr.get("/api/campagne/richieste/" + rAccSenzaAbb.id() + "/rinuncia/anteprima"), 409, "STATO_NON_VALIDO");
        ok(risposta(segr, rAccSenzaAbb.id(), "RINUNCIA", null));
        assertThat(stato(rAccSenzaAbb.id())).isEqualTo("RINUNCIATA");

        // Richiesta ISCRITTA con pagamento 100 € e regola spenta
        String p = persona("Corretta");
        Rq r = nuova(camp, c, p, 2, 1, true);
        ok(segr.post("/api/campagne/richieste/" + r.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO"))));
        ok(risposta(segr, r.id(), "CONFERMA", m("iscrivi", m("turni", List.of(t), "soprannumero", false,
            "abbonamento", m("offertaId", off, "volteASettimana", 1, "importo", null)))));
        String abb = (String) rich(r.id()).get("abbonamentoId");
        pagaAddebito((String) addebitiAbbonamento(p, abb).getFirst().get("id"), metodoPagamento(segr, "Contanti"), 100.00);

        // Anteprima con regola spenta: proposto 0 €, modo BORSELLINO, regolaAccesa false
        var ant = ok(segr.get("/api/campagne/richieste/" + r.id() + "/rinuncia/anteprima"));
        assertThat(ant).containsEntry("regolaAccesa", false).containsEntry("modo", "BORSELLINO");
        assertThat(dec(ant.get("proposto"))).isEqualByComparingTo("0");

        // Validazioni 400: canale APP, giorno futuro, importo < 0, importo > pagato, correzione senza nota
        assertErrore(segr.post("/api/campagne/richieste/" + r.id() + "/rinuncia",
            js(m("canale", "APP", "rimborso", m("importo", 0)))), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + r.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "giorno", oggi().plusDays(1).toString(), "rimborso", m("importo", 0)))), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + r.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "rimborso", m("importo", -5, "nota", "Negativo")))), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + r.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "rimborso", m("importo", 150, "nota", "Oltre pagato")))), 400, null);
        assertErrore(segr.post("/api/campagne/richieste/" + r.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "rimborso", m("importo", 20)))), 400, null);

        // Correzione senza permesso SCONTI -> 403 e niente salvato
        senzaPermesso("SEGRETERIA", "SCONTI", () -> {
            ClientApi s2 = come("segreteria@demo.leone");
            assert403(s2.post("/api/campagne/richieste/" + r.id() + "/rinuncia",
                js(m("canale", "SPORTELLO", "rimborso", m("importo", 20, "nota", "Accordo direzione")))));
        });
        assertThat(stato(r.id())).isEqualTo("ISCRITTA");

        // Correzione a 20 € con SCONTI e nota -> 200, accredito nel borsellino con nota nella descrizione e nello storico
        ok(segr.post("/api/campagne/richieste/" + r.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "rimborso", m("importo", 20, "nota", "Accordo direzione")))));
        assertThat(stato(r.id())).isEqualTo("RINUNCIATA");
        var bors = ok(segr.get("/api/borsellino/persone/" + p));
        assertThat(dec(mappa(bors.get("saldo")).get("euro"))).isEqualByComparingTo("20.00");
        assertThat(bors.toString()).contains("Accordo direzione");
        assertThat(String.valueOf(storico(r.id()).getFirst().get("nota"))).contains("Accordo direzione");
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // R6 & D3 · Acconto («Pagare per confermare») e impostazioni
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void impostazioniAccontoETestoScorrimentoNonScelto() throws Exception {
        String originale = admin.get("/api/impostazioni/campagne").body();
        Map<String, Object> origMap = json(admin.get("/api/impostazioni/campagne"));
        try {
            // Campi nuovi presenti di base
            assertThat(origMap).containsKey("acconto").containsKey("accontoImporto");
            assertThat(mappa(origMap.get("testi"))).containsKey("scorrimentoNonScelto");

            // Permesso: solo IMPOSTAZIONI puo' modificare
            assert403(segr.put("/api/impostazioni/campagne", originale));
            assert403(coord.put("/api/impostazioni/campagne", originale));

            // Acconto acceso senza importo o <= 0 -> 400
            Map<String, Object> senzaImp = new LinkedHashMap<>(origMap);
            senzaImp.put("acconto", true);
            senzaImp.put("accontoImporto", null);
            assertErrore(admin.put("/api/impostazioni/campagne", js(senzaImp)), 400, null);
            senzaImp.put("accontoImporto", 0);
            assertErrore(admin.put("/api/impostazioni/campagne", js(senzaImp)), 400, null);

            // Testo scorrimentoNonScelto senza {motivo} -> 400
            Map<String, Object> senzaMotivo = new LinkedHashMap<>(origMap);
            Map<String, Object> testi = new LinkedHashMap<>(mappa(origMap.get("testi")));
            testi.put("scorrimentoNonScelto", m("oggetto", "Posto per {nome}", "testo", "Buongiorno, posto per {nome} senza segnaposto."));
            senzaMotivo.put("testi", testi);
            assertErrore(admin.put("/api/impostazioni/campagne", js(senzaMotivo)), 400, null);

            // Acconto valido si salva
            Map<String, Object> valido = new LinkedHashMap<>(origMap);
            valido.put("acconto", true);
            valido.put("accontoImporto", 45.00);
            var salvato = ok(admin.put("/api/impostazioni/campagne", js(valido)));
            assertThat(salvato).containsEntry("acconto", true);
            assertThat(dec(salvato.get("accontoImporto"))).isEqualByComparingTo("45.00");
        } finally {
            assertThat(admin.put("/api/impostazioni/campagne", originale).statusCode()).isEqualTo(200);
        }

        // Campagna con acconto = true senza importo -> 400
        Stg st = stagione();
        String c = corso("AccImp");
        turno(c, st, 2);
        Map<String, Object> badCamp = m("nome", "CampBad " + sfx(), "impiantoId", IMPIANTO, "stagioneId", st.id(), "periodoId", null,
            "corsi", List.of(c), "durataRiconferma", 7, "durataNuova", 3, "durataScorrimento", 2,
            "scadenzaAutomatica", true, "rifiutoTurno", "RESTA", "fratelliStessoTurno", true, "prefisso", prefisso(),
            "acconto", true, "accontoImporto", null);
        assertErrore(coord.post("/api/campagne", js(badCamp)), 400, null);
    }

    @Test
    void accontoConfermaRateD3PagamentoParzialeECompletoEAnnulloDopoIscrizione() throws Exception {
        Stg st = stagione();
        String c = corso("Acconto");
        String t = turno(c, st, 3);
        String off = offerta(st, c, 300);

        // Regola RATE spenta inizialmente (D3: senza regola -> rata 1 = acconto, rata 2 = residuo al 1° giorno)
        ok(admin.put("/api/listino/regole/" + st.id() + "/RATE", js(m("attiva", false, "parametri", m("numero", 2, "primaPercentuale", 50, "scadenze", List.of())))));

        String camp = (String) campagna(st, m("acconto", true, "accontoImporto", 50), c).get("id");
        apri(camp);

        String p1 = persona("AccontoUno");
        Rq r1 = nuova(camp, c, p1, 1, 1, true);
        ok(segr.post("/api/campagne/richieste/" + r1.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO", "scadeIl", oggi().plusDays(5).toString()))));

        // Conferma con acconto SENZA abbonamento -> 400
        assertErrore(risposta(segr, r1.id(), "CONFERMA", null), 400, null);

        // Conferma con acconto e abbonamento -> richiesta ACCETTATA, nessuna iscrizione ancora, posto occupato, rate 50 + 250
        var conf1 = ok(risposta(segr, r1.id(), "CONFERMA", m("abbonamento", m("offertaId", off, "volteASettimana", 1, "importo", null))));
        assertThat(conf1).containsEntry("stato", "ACCETTATA");
        String abb1 = (String) conf1.get("abbonamentoId");
        assertThat(abb1).isNotBlank();
        assertThat(mappa(conf1.get("acconto"))).containsEntry("stato", "DA_PAGARE").containsEntry("scadenza", oggi().plusDays(5).toString());
        assertThat(dec(mappa(conf1.get("acconto")).get("importo"))).isEqualByComparingTo("50.00");

        // Nessuna iscrizione ancora sul turno, ma nella griglia il posto e' occupato!
        assertThat(elenco(ok(segr.get("/api/lezioni/" + t + "/iscritti?data=" + st.dal())).get("iscritti"))).isEmpty();
        var trnGriglia = elenco(ok(segr.get("/api/campagne/" + camp + "/assegnazione?corso=" + c)).get("turni")).getFirst();
        assertThat(num(trnGriglia.get("occupati"))).isEqualTo(1);

        // Controlla rate: rata 1 = 50 € scadenza proposta, rata 2 = 250 € scadenza primo giorno stagione
        var rate1 = addebitiAbbonamento(p1, abb1);
        assertThat(rate1).hasSize(2);
        var rata1 = rate1.stream().filter(a -> num(a.get("rata")) == 1).findFirst().orElseThrow();
        var rata2 = rate1.stream().filter(a -> num(a.get("rata")) == 2).findFirst().orElseThrow();
        assertThat(dec(rata1.get("importo"))).isEqualByComparingTo("50.00");
        assertThat(rata1).containsEntry("scadenza", oggi().plusDays(5).toString());
        assertThat(dec(rata2.get("importo"))).isEqualByComparingTo("250.00");
        assertThat(rata2).containsEntry("scadenza", st.dal().toString());

        // Pagamento PARZIALE della rata 1 (20 € su 50 €) -> resta ACCETTATA, stato IN_PARTE, nessuna iscrizione
        String contanti = metodoPagamento(segr, "Contanti");
        pagaAddebito((String) rata1.get("id"), contanti, 20.00);
        var dopoParz = rich(r1.id());
        assertThat(dopoParz).containsEntry("stato", "ACCETTATA");
        assertThat(mappa(dopoParz.get("acconto"))).containsEntry("stato", "IN_PARTE");
        assertThat(elenco(ok(segr.get("/api/lezioni/" + t + "/iscritti?data=" + st.dal())).get("iscritti"))).isEmpty();

        // Secondo pagamento che salda la rata 1 (altri 30 €) -> automaticamente ISCRITTA + iscrizione ai turni!
        String pagSaldo = pagaAddebito((String) rata1.get("id"), contanti, 30.00);
        var dopoSaldo = rich(r1.id());
        assertThat(dopoSaldo).containsEntry("stato", "ISCRITTA");
        assertThat(mappa(dopoSaldo.get("acconto"))).containsEntry("stato", "PAGATO");
        var evIscr = storico(r1.id()).getFirst();
        assertThat(evIscr).containsEntry("tipo", "ISCRITTA");
        assertThat(String.valueOf(evIscr.get("nota"))).contains("Acconto pagato");
        assertThat(elenco(ok(segr.get("/api/lezioni/" + t + "/iscritti?data=" + st.dal())).get("iscritti")))
            .extracting(i -> i.get("personaId")).contains(p1);

        // Annullare il pagamento dopo che e' gia' ISCRITTA non cambia la richiesta
        assertThat(coord.post("/api/pagamenti/" + pagSaldo + "/annulla", annullo(coord, "PAGAMENTO")).statusCode()).isEqualTo(204);
        assertThat(stato(r1.id())).isEqualTo("ISCRITTA");

        // Caso 2: regola RATE accesa (3 rate -> 2 scadenze dopo la prima) -> residuo 250 € diviso in parti uguali (125 + 125)
        ok(admin.put("/api/listino/regole/" + st.id() + "/RATE", js(m("attiva", true, "parametri", m(
            "numero", 3, "primaPercentuale", 40,
            "scadenze", List.of(st.dal().plusDays(30).toString(), st.dal().plusDays(90).toString()))))));
        String p2 = persona("AccontoRate");
        Rq r2 = nuova(camp, c, p2, 2, 1, true);
        ok(segr.post("/api/campagne/richieste/" + r2.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO", "scadeIl", oggi().plusDays(4).toString()))));
        var conf2 = ok(risposta(segr, r2.id(), "CONFERMA", m("abbonamento", m("offertaId", off, "volteASettimana", 1, "importo", null))));
        var rate2 = addebitiAbbonamento(p2, (String) conf2.get("abbonamentoId"));
        assertThat(rate2).hasSize(3);
        assertThat(rate2).extracting(a -> dec(a.get("importo")))
            .usingElementComparator(BigDecimal::compareTo)
            .containsExactlyInAnyOrder(new BigDecimal("50.00"), new BigDecimal("125.00"), new BigDecimal("125.00"));

        // Caso 3: acconto piu' alto del totale (400 € su offerta da 300 €) -> una rata sola del totale (300 €)
        String campAlto = (String) campagna(st, m("acconto", true, "accontoImporto", 400), corso("AccAlto")).get("id");
        String cAlto = (String) elenco(ok(coord.get("/api/campagne/" + campAlto)).get("corsi")).getFirst().get("corsoId");
        String tAlto = turno(cAlto, st, 2);
        String offAlto = offerta(st, cAlto, 300);
        apri(campAlto);
        String p3 = persona("AccontoAlto");
        Rq r3 = nuova(campAlto, cAlto, p3, 1, 1, true);
        ok(segr.post("/api/campagne/richieste/" + r3.id() + "/proposta",
            js(m("turni", List.of(tAlto), "modo", "A_VOCE", "canale", "TELEFONO"))));
        var conf3 = ok(risposta(segr, r3.id(), "CONFERMA", m("abbonamento", m("offertaId", offAlto, "volteASettimana", 1, "importo", null))));
        var rate3 = addebitiAbbonamento(p3, (String) conf3.get("abbonamentoId"));
        assertThat(rate3).hasSize(1);
        assertThat(dec(rate3.getFirst().get("importo"))).isEqualByComparingTo("300.00");
    }

    @Test
    void accontoNonPagatoAllaScadenzaAutomaticaParzialeESpenta() throws Exception {
        orologio.alle("2025-04-01T10:00");
        LocalDate scad = LocalDate.of(2025, 4, 3);

        Stg st = stagione();
        String cAuto = corso("AccAuto");
        String tAuto = turno(cAuto, st, 2);
        String offAuto = offerta(st, cAuto, 300);
        String campAuto = (String) campagna(st, m("acconto", true, "accontoImporto", 50, "scadenzaAutomatica", true), cAuto).get("id");
        apri(campAuto);

        // Richiesta A: rata 1 NON pagata per niente -> verra' annullata dal giro notturno
        String pA = persona("NonPaga");
        Rq rA = nuova(campAuto, cAuto, pA, 1, 1, true);
        ok(segr.post("/api/campagne/richieste/" + rA.id() + "/proposta",
            js(m("turni", List.of(tAuto), "modo", "A_VOCE", "canale", "TELEFONO", "scadeIl", scad.toString()))));
        var confA = ok(risposta(segr, rA.id(), "CONFERMA", m("abbonamento", m("offertaId", offAuto, "volteASettimana", 1, "importo", null))));
        String abbA = (String) confA.get("abbonamentoId");

        // Richiesta B: rata 1 pagata IN PARTE (10 € su 50 €) -> NON deve essere annullata da sola (D3)!
        String pB = persona("PagaMeta");
        Rq rB = nuova(campAuto, cAuto, pB, 2, 1, true);
        ok(segr.post("/api/campagne/richieste/" + rB.id() + "/proposta",
            js(m("turni", List.of(tAuto), "modo", "A_VOCE", "canale", "TELEFONO", "scadeIl", scad.toString()))));
        var confB = ok(risposta(segr, rB.id(), "CONFERMA", m("abbonamento", m("offertaId", offAuto, "volteASettimana", 1, "importo", null))));
        String abbB = (String) confB.get("abbonamentoId");
        var rata1B = addebitiAbbonamento(pB, abbB).stream().filter(a -> num(a.get("rata")) == 1).findFirst().orElseThrow();
        pagaAddebito((String) rata1B.get("id"), metodoPagamento(segr, "Contanti"), 10.00);

        // Campagna C con scadenzaAutomatica SPENTA
        String cSpenta = corso("AccSpenta");
        String tSpenta = turno(cSpenta, st, 2);
        String offSpenta = offerta(st, cSpenta, 300);
        String campSpenta = (String) campagna(st, m("acconto", true, "accontoImporto", 50, "scadenzaAutomatica", false), cSpenta).get("id");
        apri(campSpenta);
        String pC = persona("Manuale");
        Rq rC = nuova(campSpenta, cSpenta, pC, 1, 1, true);
        ok(segr.post("/api/campagne/richieste/" + rC.id() + "/proposta",
            js(m("turni", List.of(tSpenta), "modo", "A_VOCE", "canale", "TELEFONO", "scadeIl", scad.toString()))));
        ok(risposta(segr, rC.id(), "CONFERMA", m("abbonamento", m("offertaId", offSpenta, "volteASettimana", 1, "importo", null))));

        // Il giorno dopo la scadenza (2025-04-04, ancora nel 2025!) gira scadenze.scadiOggi()
        orologio.alle("2025-04-04T00:15");
        scadenze.scadiOggi();

        // A: SCADUTA, evento SCADUTA con "Acconto non pagato", addebiti non pagati annullati, posto liberato!
        assertThat(stato(rA.id())).isEqualTo("SCADUTA");
        var evA = storico(rA.id()).getFirst();
        assertThat(evA).containsEntry("tipo", "SCADUTA");
        assertThat(String.valueOf(evA.get("nota"))).contains("Acconto non pagato");
        assertThat(addebitiAbbonamento(pA, abbA)).allSatisfy(a -> assertThat(a.get("stato")).isEqualTo("ANNULLATO"));
        assertThat(segr.get("/api/clienti/" + pA).body()).contains("Acconto non pagato");
        var trnAuto = elenco(ok(segr.get("/api/campagne/" + campAuto + "/assegnazione?corso=" + cAuto)).get("turni")).getFirst();
        assertThat(num(trnAuto.get("occupati"))).isEqualTo(1); // resta solo B

        // B (pagata in parte): resta ACCETTATA, abbonamento NON annullato; risposta RINUNCIA classica da' 409 SERVE_RECESSO, recesso funziona!
        assertThat(stato(rB.id())).isEqualTo("ACCETTATA");
        assertThat(addebitiAbbonamento(pB, abbB)).noneSatisfy(a -> assertThat(a.get("stato")).isEqualTo("ANNULLATO"));
        assertErrore(risposta(segr, rB.id(), "RINUNCIA", null), 409, "SERVE_RECESSO");
        ok(segr.get("/api/campagne/richieste/" + rB.id() + "/rinuncia/anteprima"));
        ok(segr.post("/api/campagne/richieste/" + rB.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "rimborso", m("importo", null)))));
        assertThat(stato(rB.id())).isEqualTo("RINUNCIATA");

        // C (scadenza automatica spenta): resta ACCETTATA finche' la segreteria non chiama segna-scaduta
        assertThat(stato(rC.id())).isEqualTo("ACCETTATA");
        ok(segr.post("/api/campagne/richieste/" + rC.id() + "/segna-scaduta", "{}"));
        assertThat(stato(rC.id())).isEqualTo("SCADUTA");
    }

    @Test
    void accontoPagatoSuPropostaSenzaTurnoRestaAccettataEIscriviNonVendeSecondoAbbonamento() throws Exception {
        Stg st = stagione();
        String c = corso("LivPostoAcc");
        String t = turno(c, st, 3);
        String off = offerta(st, c, 300);

        String camp = (String) campagna(st, m("acconto", true, "accontoImporto", 50), c).get("id");
        apri(camp);

        // Riconferma preparata su c, poi svuotiamo i turni della bozza dalla griglia (= «posto nel livello, turno da assegnare»)
        Rq ric = riconferma(camp, c, t, "SenzaTurno");
        String p = ric.persona();
        String rid = ric.id();
        ok(segr.put("/api/campagne/richieste/" + rid + "/bozza", js(m("turni", List.of()))));

        // Invia proposta a voce (senza turni!) e conferma con abbonamento -> ACCETTATA con acconto DA_PAGARE
        ok(segr.post("/api/campagne/" + camp + "/proposte/invio",
            js(m("richieste", List.of(rid), "modo", "A_VOCE", "canale", "TELEFONO"))));
        var conf = ok(risposta(segr, rid, "CONFERMA", m("abbonamento", m("offertaId", off, "volteASettimana", 1, "importo", null))));
        assertThat(conf).containsEntry("stato", "ACCETTATA");
        String abb = (String) conf.get("abbonamentoId");
        assertThat(abb).isNotBlank();

        // Paga tutta la rata 1 (50 €): senza turni la richiesta RESTA ACCETTATA con acconto PAGATO!
        var rata1 = addebitiAbbonamento(p, abb).stream().filter(a -> num(a.get("rata")) == 1).findFirst().orElseThrow();
        pagaAddebito((String) rata1.get("id"), metodoPagamento(segr, "Contanti"), 50.00);
        var dopoPag = rich(rid);
        assertThat(dopoPag).containsEntry("stato", "ACCETTATA");
        assertThat(mappa(dopoPag.get("acconto"))).containsEntry("stato", "PAGATO");

        // Ora «Iscrivi» dalla griglia sul turno t: diventa ISCRITTA e NON vende un secondo abbonamento!
        int abbonamentiPrima = elenco(ok(segr.get("/api/clienti/" + p)).get("abbonamenti")).size();
        var iscr = ok(segr.post("/api/campagne/richieste/" + rid + "/iscrivi",
            js(m("turni", List.of(t), "soprannumero", false, "abbonamento", null))));
        assertThat(iscr).containsEntry("stato", "ISCRITTA").containsEntry("abbonamentoId", abb);
        int abbonamentiDopo = elenco(ok(segr.get("/api/clienti/" + p)).get("abbonamenti")).size();
        assertThat(abbonamentiDopo).isEqualTo(abbonamentiPrima);
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // R7 & D5 · Chiusura della campagna
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void chiusuraCampagnaProposteAperteAttesaD5ChiudiSolaLetturaEPermessoAttesa() throws Exception {
        Stg st = stagione();
        LocalDate pDal = st.dal(), pAl = st.dal().plusDays(120);
        String per = periodo(st, "1° ciclo", pDal, pAl);
        String c = corso("Chiusura");
        String t = turnoAlle(c, st.dal().getDayOfWeek().getValue(), pDal, pAl, "14:00", 45, 3);

        String camp = (String) campagna(st, m("periodoId", per), c).get("id");
        apri(camp);

        // 1 riconferma DA_PROPORRE (ha la sua bozza), 1 nuova IN_GRADUATORIA con bozza, 1 nuova SCADUTA, 1 nuova PROPOSTA, 1 nuova ACCETTATA
        Rq ric = riconferma(camp, c, t, "RicRimasta");
        Rq nGrad = nuova(camp, c, persona("GradRim"), 1, 1, false, t);
        Rq nScad = nuova(camp, c, persona("ScadRim"), 2, 1, false, t);
        Rq nProp = nuova(camp, c, persona("PropAperta"), 3, 1, true);
        Rq nAcc = nuova(camp, c, persona("AccAperta"), 4, 1, true);

        ok(segr.put("/api/campagne/richieste/" + nGrad.id() + "/bozza", js(m("turni", List.of(t), "soprannumero", true))));
        orologio.alle("2025-06-01T10:00");
        ok(segr.post("/api/campagne/richieste/" + nScad.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO", "scadeIl", "2025-06-01", "soprannumero", true))));
        orologio.alle("2025-06-02T10:00");
        ok(segr.post("/api/campagne/richieste/" + nScad.id() + "/segna-scaduta", "{}"));
        orologio.vero();
        ok(segr.post("/api/campagne/richieste/" + nProp.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO", "soprannumero", true))));
        ok(segr.post("/api/campagne/richieste/" + nAcc.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO", "soprannumero", true))));
        ok(risposta(segr, nAcc.id(), "CONFERMA", null));

        // Anteprima chiusura elenca proposteAperte (PROPOSTA + ACCETTATA = 2), bozze, rimaste e finoAlDiBase = pAl
        var ant = ok(coord.get("/api/campagne/" + camp + "/chiusura/anteprima"));
        assertThat(elenco(ant.get("proposteAperte"))).extracting(r -> r.get("id")).containsExactlyInAnyOrder(nProp.id(), nAcc.id());
        assertThat(num(ant.get("bozze"))).isGreaterThanOrEqualTo(2);
        assertThat(mappa(ant.get("rimaste"))).containsEntry("nuoveInGraduatoria", 1).containsEntry("nuoveScadute", 1).containsEntry("riconferme", 1);
        assertThat(ant).containsEntry("finoAlDiBase", pAl.toString());

        // Chiudere con proposte aperte/accettate -> 409 PROPOSTE_APERTE con quante = 2
        var errAperte = coord.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "ATTESA")));
        assertErrore(errAperte, 409, "PROPOSTE_APERTE");
        assertThat(num(json(errAperte).get("quante"))).isEqualTo(2);

        // Chiudiamo nProp e nAcc con rinuncia
        ok(risposta(segr, nProp.id(), "RINUNCIA", null));
        ok(risposta(segr, nAcc.id(), "RINUNCIA", null));

        // Validazioni 400: rimaste mancante, finoAl passato
        assertErrore(coord.post("/api/campagne/" + camp + "/chiudi", "{}"), 400, null);
        assertErrore(coord.post("/api/campagne/" + camp + "/chiudi",
            js(m("rimaste", "ATTESA", "finoAl", oggi().minusDays(1).toString()))), 400, null);

        // Permesso speciale R7 (decisione 14/12): chi ha CAMPAGNE ma NON ISCRIZIONI riceve 403 con rimaste=ATTESA!
        senzaPermesso("COORDINATORE", "ISCRIZIONI", () -> {
            ClientApi soloCamp = come("coordinatore@demo.leone");
            assert403(soloCamp.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "ATTESA", "finoAl", pAl.toString()))));
        });

        // Chiudi con ATTESA (coord ha sia CAMPAGNE sia ISCRIZIONI)
        var chiusa = ok(coord.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "ATTESA", "finoAl", pAl.toString()))));
        assertThat(chiusa).containsEntry("stato", "CHIUSA");
        assertThat(chiusa.get("chiusaIl")).isNotNull();

        // D5: nuove in graduatoria e scadute -> IN_ATTESA con voci in lista; riconferma rimasta -> CHIUSA!
        assertThat(stato(nGrad.id())).isEqualTo("IN_ATTESA");
        assertThat(stato(nScad.id())).isEqualTo("IN_ATTESA");
        assertThat(stato(ric.id())).isEqualTo("CHIUSA");
        // Bozze tolte
        assertThat(elenco(rich(nGrad.id()).get("proposte")).stream().filter(p -> "BOZZA".equals(p.get("stato"))).toList()).isEmpty();
        assertThat(elenco(rich(ric.id()).get("proposte")).stream().filter(p -> "BOZZA".equals(p.get("stato"))).toList()).isEmpty();

        // Voci create nella lista d'attesa di t nell'ordine della graduatoria (nGrad pos 1, nScad pos 2)
        var listaT = mappe(segr.get("/api/lezioni/" + t + "/attesa"));
        assertThat(listaT).extracting(v -> v.get("personaId")).containsExactly(nGrad.persona(), nScad.persona());

        // Dopo la chiusura ogni azione risponde 409 CAMPAGNA_NON_APERTA
        assertErrore(coord.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "CHIUDI"))), 409, "CAMPAGNA_NON_APERTA");
        assertErrore(segr.post("/api/campagne/richieste/" + nGrad.id() + "/scorrimento",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO"))), 409, "CAMPAGNA_NON_APERTA");
        assertErrore(segr.post("/api/campagne/richieste/" + nGrad.id() + "/salta", "{}"), 409, "CAMPAGNA_NON_APERTA");
        assertErrore(segr.post("/api/campagne/richieste/" + nGrad.id() + "/attesa", js(m("turni", List.of(t)))), 409, "CAMPAGNA_NON_APERTA");
        assertErrore(segr.post("/api/campagne/richieste/" + nGrad.id() + "/rinuncia",
            js(m("canale", "SPORTELLO", "rimborso", m("importo", 0)))), 409, "CAMPAGNA_NON_APERTA");

        // Seconda campagna: chiusura con rimaste = CHIUDI (anche con solo CAMPAGNE senza ISCRIZIONI!)
        String c2 = corso("ChiudiTutte");
        String t2 = turno(c2, st, 2);
        String camp2 = (String) campagna(st, null, c2).get("id");
        apri(camp2);
        Rq n2 = nuova(camp2, c2, persona("ChiusaNuova"), 1, 1, true);
        Rq r2 = riconferma(camp2, c2, t2, "ChiusaRic");

        senzaPermesso("COORDINATORE", "ISCRIZIONI", () -> {
            ClientApi soloCamp = come("coordinatore@demo.leone");
            var esito2 = ok(soloCamp.post("/api/campagne/" + camp2 + "/chiudi", js(m("rimaste", "CHIUDI"))));
            assertThat(esito2).containsEntry("stato", "CHIUSA");
        });
        assertThat(stato(n2.id())).isEqualTo("CHIUSA");
        assertThat(stato(r2.id())).isEqualTo("CHIUSA");
        assertThat(storico(n2.id()).getFirst()).containsEntry("tipo", "CHIUSA");
        assertThat(mappe(segr.get("/api/lezioni/" + t2 + "/attesa"))).isEmpty();
    }

    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
    // R9 · Matrice completa dei permessi delle rotte nuove
    // ═══════════════════════════════════════════════════════════════════════════════════════════════════════════

    @Test
    void permessiDiTutteLeRotteFase4() throws Exception {
        Stg st = stagione();
        String c = corso("PermessiF4");
        String t = turno(c, st, 3);
        String off = offerta(st, c, 200);
        String camp = (String) campagna(st, null, c).get("id");
        apri(camp);

        Rq rCoda = nuova(camp, c, persona("PermCoda"), 1, 1, true);
        Rq rIscr = nuova(camp, c, persona("PermIscr"), 2, 1, true);
        ok(segr.post("/api/campagne/richieste/" + rIscr.id() + "/proposta",
            js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO"))));
        ok(risposta(segr, rIscr.id(), "CONFERMA", m("iscrivi", m("turni", List.of(t), "soprannumero", false,
            "abbonamento", m("offertaId", off, "volteASettimana", 1, "importo", null)))));

        // 1) Istruttore (senza ISCRIZIONI ne' CAMPAGNE): 403 ovunque (anche lettura coda e anteprime)
        assert403(staff.get("/api/campagne/" + camp + "/scorrimento"));
        assert403(staff.get("/api/campagne/richieste/" + rIscr.id() + "/rinuncia/anteprima"));
        assert403(staff.get("/api/campagne/" + camp + "/chiusura/anteprima"));
        assert403(staff.post("/api/campagne/richieste/" + rCoda.id() + "/scorrimento/anteprima", js(m("turni", List.of(t)))));
        assert403(staff.post("/api/campagne/richieste/" + rCoda.id() + "/scorrimento", js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO"))));
        assert403(staff.post("/api/campagne/richieste/" + rCoda.id() + "/salta", "{}"));
        assert403(staff.post("/api/campagne/richieste/" + rCoda.id() + "/attesa", js(m("turni", List.of(t)))));
        assert403(staff.post("/api/campagne/richieste/" + rIscr.id() + "/rinuncia", js(m("canale", "SPORTELLO", "rimborso", m("importo", 0)))));
        assert403(staff.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "CHIUDI"))));

        // 2) Solo CAMPAGNE (togliamo ISCRIZIONI a COORDINATORE): legge coda/anteprime (modificabile=false), ma 403 su azioni ISCRIZIONI
        senzaPermesso("COORDINATORE", "ISCRIZIONI", () -> {
            ClientApi soloCamp = come("coordinatore@demo.leone");
            assertThat(ok(soloCamp.get("/api/campagne/" + camp + "/scorrimento"))).containsEntry("modificabile", false);
            ok(soloCamp.get("/api/campagne/richieste/" + rIscr.id() + "/rinuncia/anteprima"));
            ok(soloCamp.get("/api/campagne/" + camp + "/chiusura/anteprima"));
            assert403(soloCamp.post("/api/campagne/richieste/" + rCoda.id() + "/scorrimento/anteprima", js(m("turni", List.of(t)))));
            assert403(soloCamp.post("/api/campagne/richieste/" + rCoda.id() + "/scorrimento",
                js(m("turni", List.of(t), "modo", "A_VOCE", "canale", "TELEFONO"))));
            assert403(soloCamp.post("/api/campagne/richieste/" + rCoda.id() + "/salta", "{}"));
            assert403(soloCamp.post("/api/campagne/richieste/" + rCoda.id() + "/attesa", js(m("turni", List.of(t)))));
            assert403(soloCamp.post("/api/campagne/richieste/" + rIscr.id() + "/rinuncia",
                js(m("canale", "SPORTELLO", "rimborso", m("importo", 0)))));
        });

        // 3) Solo ISCRIZIONI (togliamo CAMPAGNE a SEGRETERIA): legge coda (modificabile=true) e anteprime, ma 403 su chiudi e cambio acconto campagna
        senzaPermesso("SEGRETERIA", "CAMPAGNE", () -> {
            ClientApi soloIscr = come("segreteria@demo.leone");
            assertThat(ok(soloIscr.get("/api/campagne/" + camp + "/scorrimento"))).containsEntry("modificabile", true);
            ok(soloIscr.get("/api/campagne/richieste/" + rIscr.id() + "/rinuncia/anteprima"));
            ok(soloIscr.get("/api/campagne/" + camp + "/chiusura/anteprima"));
            assert403(soloIscr.post("/api/campagne/" + camp + "/chiudi", js(m("rimaste", "CHIUDI"))));
            var campMap = ok(coord.get("/api/campagne/" + camp));
            Map<String, Object> putBody = m("nome", campMap.get("nome"), "impiantoId", IMPIANTO, "stagioneId", st.id(), "periodoId", null,
                "corsi", List.of(c), "durataRiconferma", 7, "durataNuova", 3, "durataScorrimento", 2,
                "scadenzaAutomatica", true, "rifiutoTurno", "RESTA", "fratelliStessoTurno", true, "prefisso", campMap.get("prefisso"),
                "acconto", true, "accontoImporto", 50);
            assert403(soloIscr.put("/api/campagne/" + camp, js(putBody)));
        });
    }
}
