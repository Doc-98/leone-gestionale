package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import it.leonexiii.gestionale.campagne.ScadenzeCampagne;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Base condivisa per i test API delle campagne di iscrizione (fasi 1, 2 e 3).
 *
 * Isolamento: ogni test crea stagioni su anni progressivi da 2100 in su (mai con un 1° settembre di mercoledì), corsi e
 * turni propri sulla vasca piccola dentro quella stagione, persone inventate e la propria campagna. I permessi si
 * modificano solo tramite l'API dei ruoli e si ripristinano sempre in {@code finally}.
 */
@SuppressWarnings("unchecked")
abstract class ProvaCampagne extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String CORSIA_4 = "00000000-0000-0000-0000-000000000104";
    static final String CORSIA_5 = "00000000-0000-0000-0000-000000000105";
    static final String VASCA_PICCOLA = "00000000-0000-0000-0000-0000000000c2";
    static final String SEDE = "00000000-0000-0000-0000-0000000000a1";
    static final String DISCIPLINA = "00000000-0000-0000-0000-0000000000d1";
    static final String ALUNNI = "00000000-0000-0000-0000-000000000901";
    static final String DELFINO_GIALLO = "00000000-0000-0000-0000-000000000614";
    static final String ALFABETO = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
    static final String[] GIORNI = {"", "lun", "mar", "mer", "gio", "ven", "sab", "dom"};
    static final DateTimeFormatter GG_MM = DateTimeFormatter.ofPattern("dd/MM");
    static final DateTimeFormatter GG_MM_AAAA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    /** Anni progressivi da 2120 in su: evita collisioni casuali e lascia liberi gli anni fissi 20xx e la fascia 2100-2119 per i test di età. */
    private static final AtomicInteger PROSSIMO_ANNO = new AtomicInteger(2120);
    private static final AtomicInteger PROSSIMO_ANNO_ETA = new AtomicInteger(2100);
    protected static final AtomicInteger ORARIO = new AtomicInteger(0);
    protected static final Map<String, String> NOMI_CORSI = new ConcurrentHashMap<>();

    @Autowired
    protected JdbcTemplate db;
    @Autowired
    protected AmbienteDiProva.CasellaFinta casella;
    @Autowired
    protected ScadenzeCampagne scadenze;

    protected ClientApi coord, segr, admin, staff;

    /** Ultima stagione creata nel test corrente (usata dagli helper di turno che non la ricevono come parametro). */
    protected Stg ultimaStagione;

    @BeforeEach
    void entroCampagne() throws Exception {
        coord = come("coordinatore@demo.leone");
        segr = come("segreteria@demo.leone");
        admin = come("admin@demo.leone");
        staff = come("staff@demo.leone");
    }

    protected record Stg(String id, LocalDate dal, LocalDate al) {}

    protected record Grp(String id, String nome) {}

    protected static int num(Object o) {
        return ((Number) o).intValue();
    }

    /** L'istante di un giorno e un'ora di Roma, come testo ISO per i corpi JSON. */
    protected static String qd(LocalDate d, int ora, int minuti) {
        return ZonedDateTime.of(d, LocalTime.of(ora, minuti), ROMA).toInstant().toString();
    }

    /** Arrivato {@code giorniFa} giorni fa all'ora indicata (ora di Roma). */
    protected static String arr(int giorniFa, int ora) {
        return qd(oggi().minusDays(giorniFa), ora, 0);
    }

    protected static String giorno(Stg st) {
        return GIORNI[st.dal().getDayOfWeek().getValue()];
    }

    protected static String testoPdf(byte[] pdf) throws Exception {
        var reader = new com.lowagie.text.pdf.PdfReader(pdf);
        try {
            var estrattore = new com.lowagie.text.pdf.parser.PdfTextExtractor(reader);
            var sb = new StringBuilder();
            for (int i = 1; i <= reader.getNumberOfPages(); i++) sb.append(estrattore.getTextFromPage(i)).append(' ');
            return sb.toString().replaceAll("\\s+", " ");
        } finally {
            reader.close();
        }
    }

    protected void senzaPermesso(String ruolo, String permesso, Prova p) throws Exception {
        senzaPermesso(admin, ruolo, permesso, p);
    }

    /** Una stagione nuova (364 giorni = 52 settimane) in un anno lontano libero. */
    protected Stg stagione() throws Exception {
        return stagioni(1)[0];
    }

    /** Una stagione in un anno vicino (2100-2119) per i test con fasce di età entro i limiti del corso. */
    protected Stg stagioneVicina() throws Exception {
        return stagioniDa(1, PROSSIMO_ANNO_ETA)[0];
    }

    /**
     * {@code n} stagioni consecutive in anni progressivi da 2120 in su: {@code r[0]} è la più recente (corrente),
     * {@code r[1]} la precedente e così via. Mai un 1° settembre di mercoledì (le fasce demo hanno 5 corsie quel giorno).
     */
    protected Stg[] stagioni(int n) throws Exception {
        return stagioniDa(n, PROSSIMO_ANNO);
    }

    private Stg[] stagioniDa(int n, AtomicInteger contatore) throws Exception {
        for (int tentativo = 0; tentativo < 200; tentativo++) {
            int base = prossimoBloccoAnni(n, contatore);
            int annoCorrente = base + n - 1;
            Stg[] r = new Stg[n];
            boolean fatte = true;
            for (int k = n - 1; k >= 0 && fatte; k--) {
                int anno = annoCorrente - k;
                LocalDate dal = LocalDate.of(anno, 9, 1), al = dal.plusDays(363);
                var x = admin.post("/api/stagioni", js(m("nome", "P" + anno + "-" + sfx(), "dal", dal.toString(), "al", al.toString(), "quota", 35)));
                if (x.statusCode() == 201) r[k] = new Stg((String) json(x).get("id"), dal, al);
                else {
                    assertThat(x.statusCode()).as(x.body()).isEqualTo(409);
                    fatte = false;
                }
            }
            if (fatte) {
                ultimaStagione = r[0];
                return r;
            }
        }
        throw new AssertionError("Nessun blocco di " + n + " anni liberi per le stagioni di prova");
    }

    private static int prossimoBloccoAnni(int n, AtomicInteger contatore) {
        while (true) {
            int base = contatore.getAndAdd(n);
            boolean mercoledi = false;
            for (int i = 0; i < n; i++) {
                if (LocalDate.of(base + i, 9, 1).getDayOfWeek() == DayOfWeek.WEDNESDAY) {
                    mercoledi = true;
                    break;
                }
            }
            if (!mercoledi) return base;
        }
    }

    protected String periodo(Stg st, String nome, LocalDate dal, LocalDate al) throws Exception {
        return creaId(admin, "/api/stagioni/" + st.id() + "/periodi", js(m("nome", nome, "dal", dal.toString(), "al", al.toString())));
    }

    protected String corso(String nome) throws Exception {
        return corsoCon(nome, null);
    }

    protected String corsoCon(String nome, String successivo) throws Exception {
        String n = nome + " " + sfx();
        Map<String, Object> corpo = m("impiantoId", IMPIANTO, "nome", n, "tipo", "SCUOLA_NUOTO");
        if (successivo != null) corpo.put("livelloSuccessivoId", successivo);
        String id = creaId(coord, "/api/corsi", js(corpo));
        NOMI_CORSI.put(id, n);
        return id;
    }

    protected String corsoEta(String nome, Integer da, Integer a) throws Exception {
        String n = nome + " " + sfx();
        String id = creaId(coord, "/api/corsi", js(m("impiantoId", IMPIANTO, "nome", n, "tipo", "SCUOLA_NUOTO", "etaDa", da, "etaA", a)));
        NOMI_CORSI.put(id, n);
        return id;
    }

    protected String turno(String corso, Stg st, Integer posti) throws Exception {
        return turnoDal(corso, st.dal(), st.al(), posti);
    }

    protected String turnoDal(String corso, LocalDate dal, LocalDate al, Integer posti) throws Exception {
        int n = ORARIO.getAndIncrement();
        String ora = String.format("%02d:%02d", 6 + (n / 4) % 16, (n % 4) * 15);
        return turnoAlle(corso, dal, al, ora, 10, posti);
    }

    protected String turnoAlle(String corso, Stg st, String inizio, int minuti, Integer posti) throws Exception {
        return turnoAlle(corso, st.dal(), st.al(), inizio, minuti, posti);
    }

    protected String turnoAlle(String corso, LocalDate dal, LocalDate al, String inizio, int minuti, Integer posti) throws Exception {
        Map<String, Object> corpo = m(
            "giornoSettimana", dal.getDayOfWeek().getValue(),
            "inizio", inizio,
            "fine", LocalTime.parse(inizio).plusMinutes(minuti).toString(),
            "validaDal", dal.toString(),
            "validaAl", al.toString(),
            "spazi", List.of(VASCA_PICCOLA));
        if (posti != null) corpo.put("posti", posti);
        return (String) mappa(crea(coord, "/api/corsi/" + corso + "/lezioni", js(corpo)).get("valore")).get("id");
    }

    protected String turnoGiorno(String corso, int giorno, String inizio, Integer posti) throws Exception {
        ORARIO.getAndIncrement();
        Map<String, Object> corpo = m(
            "giornoSettimana", giorno,
            "inizio", inizio,
            "fine", LocalTime.parse(inizio).plusMinutes(10).toString(),
            "validaDal", ultimaStagione == null ? "2026-01-04" : ultimaStagione.dal().toString(),
            "spazi", List.of(VASCA_PICCOLA));
        if (ultimaStagione != null) corpo.put("validaAl", ultimaStagione.al().toString());
        if (posti != null) corpo.put("posti", posti);
        return (String) mappa(crea(coord, "/api/corsi/" + corso + "/lezioni", js(corpo)).get("valore")).get("id");
    }

    protected String turnoGiorno(String corso, int giorno, Integer posti) throws Exception {
        int n = ORARIO.getAndIncrement();
        String ora = String.format("%02d:%02d", 6 + (n / 4) % 16, (n % 4) * 15);
        return turnoGiorno(corso, giorno, ora, posti);
    }

    protected String persona(String nome) throws Exception {
        return persona(nome, "Provacampagna");
    }

    protected String persona(String nome, String cognome) throws Exception {
        return personaNata(nome, cognome, "2016-05-01");
    }

    protected String personaNata(String nome, String cognome, String dataNascita) throws Exception {
        Map<String, Object> c = m("nome", nome, "cognome", cognome);
        if (dataNascita != null) c.put("dataNascita", dataNascita);
        return creaId(segr, "/api/clienti", js(c));
    }

    protected String iscrivi(String turno, String persona, LocalDate dal) throws Exception {
        return iscrivi(turno, persona, dal, null);
    }

    protected String iscrivi(String turno, String persona, LocalDate dal, LocalDate al) throws Exception {
        String id = (String) crea(segr, "/api/lezioni/" + turno + "/iscritti", js(m("personaId", persona, "dal", dal.toString()))).get("iscrizioneId");
        if (al != null) {
            var r = segr.post("/api/iscrizioni/" + id + "/termina", js(m("al", al.toString())));
            assertThat(r.statusCode()).as(r.body()).isBetween(200, 299);
        }
        return id;
    }

    protected String iscriviOggiMenoTrenta(String turno, String persona) throws Exception {
        return iscrivi(turno, persona, oggi().minusDays(30), null);
    }

    protected void esito(String turno, String persona, String esito) throws Exception {
        ok(coord.put("/api/livelli/turni/" + turno + "/esiti", js(m("esiti", List.of(m("personaId", persona, "esito", esito))))));
    }

    protected void conEmail(String persona, String email) throws Exception {
        assertThat(segr.put("/api/clienti/" + persona + "/contatti", js(m("email", email))).statusCode()).isEqualTo(200);
    }

    protected void tutore(String figlio, String nome, String email, boolean comunicazioni) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", js(m(
            "nome", nome,
            "cognome", "Tutoreprova",
            "email", email,
            "relazione", "MADRE",
            "comunicazioni", comunicazioni)));
    }

    protected String tutoreDi(String figlio) throws Exception {
        return tutoreDi(figlio, "t" + sfx() + "@example.org");
    }

    protected String tutoreDi(String figlio, String email) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", js(m(
            "nome", "Tutrice",
            "cognome", "Provatutore",
            "email", email,
            "relazione", "MADRE",
            "comunicazioni", true)));
        var scheda = ok(segr.get("/api/clienti/" + figlio));
        return (String) elenco(mappa(scheda.get("famiglia")).get("tutori")).getFirst().get("personaId");
    }

    protected void legaTutore(String tutore, String figlio) throws Exception {
        creaId(segr, "/api/clienti/" + figlio + "/tutori", js(m("tutoreId", tutore, "relazione", "MADRE")));
    }

    protected Grp gruppo(int giorniPerRispondere, boolean dichiarabile) throws Exception {
        String nome = "Gruppo prova " + sfx();
        Map<String, Object> c = m(
            "nome", nome,
            "giorniPerRispondere", giorniPerRispondere,
            "dichiarabile", dichiarabile);
        if (dichiarabile) c.put("fraseDichiarazione", "Faccio parte del gruppo di prova");
        return new Grp(creaId(admin, "/api/gruppi", js(c)), nome);
    }

    protected void eliminaGruppi(Grp... gruppi) {
        for (Grp g : gruppi) {
            try {
                admin.delete("/api/gruppi/" + g.id() + "?pesante=true");
            } catch (Exception ignorata) {
                // pulizia al meglio
            }
        }
    }
}
