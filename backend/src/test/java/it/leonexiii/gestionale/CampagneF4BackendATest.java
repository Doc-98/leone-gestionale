package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import it.leonexiii.gestionale.clienti.AbbonamentiListino;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pagamenti.Pagamenti;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import it.leonexiii.gestionale.pianovasca.UsciteAttesa;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.userdetails.UserDetailsService;

/**
 * Campagne, fase 4, lotto backend A (brief docs/brief/campagne-fase-4.md): le parti degli altri moduli che il modulo campagne
 * userà: liste d'attesa da campagna (ordine, «fino al», uscita alla data), acconto come prima rata e rata pagata, recesso con
 * importo corretto e prima dell'inizio, annullo automatico dell'abbonamento.
 *
 * Isolato: stagioni in un anno lontano e casuale (mai con il 1° settembre di mercoledì), corsi e persone proprie; i permessi
 * si cambiano con l'API dei ruoli e si rimettono in {@code finally}.
 */
@SuppressWarnings("unchecked")
class CampagneF4BackendATest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final UUID IMPIANTO_ID = UUID.fromString(IMPIANTO);
    static final String VASCA_PICCOLA = "00000000-0000-0000-0000-0000000000c2";
    static final String DELFINO_GIALLO = "00000000-0000-0000-0000-000000000615";
    static final ZoneId ROMA = ZoneId.of("Europe/Rome");
    static final Random CASO = new Random();
    static final AtomicInteger ORARIO = new AtomicInteger(CASO.nextInt(60));
    static final ObjectMapper OM = new ObjectMapper();

    @Autowired
    Iscrizioni iscrizioni;
    @Autowired
    AbbonamentiListino abbonamenti;
    @Autowired
    Pagamenti pagamenti;
    @Autowired
    UsciteAttesa usciteAttesa;
    @Autowired
    UserDetailsService utenti;
    @Autowired
    AmbienteDiProva.RateCatturate rate;

    private static String sfx() { return UUID.randomUUID().toString().substring(0, 5); }

    private static LocalDate oggi() { return LocalDate.now(ROMA); }

    private Utente utente(String email) { return (Utente) utenti.loadUserByUsername(email); }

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

    /** Stagione in un anno lontano e casuale, mai con il 1° settembre di mercoledì: {id, dal, al}. */
    private String[] stagione(ClientApi admin) throws Exception {
        for (int t = 0; t < 80; t++) {
            int anno = 2100 + CASO.nextInt(5800);
            if (LocalDate.of(anno, 9, 1).getDayOfWeek() == DayOfWeek.WEDNESDAY) continue;
            LocalDate dal = LocalDate.of(anno, 9, 1), al = dal.plusDays(363);
            var x = admin.post("/api/stagioni", js(m("nome", "F4A-" + anno + "-" + sfx(), "dal", dal.toString(), "al", al.toString(), "quota", 35)));
            if (x.statusCode() == 201) return new String[] {(String) json(x).get("id"), dal.toString(), al.toString()};
            assertThat(x.statusCode()).as(x.body()).isEqualTo(409);
        }
        throw new AssertionError("Nessun anno libero");
    }

    private String offerta(ClientApi admin, String stagione) throws Exception {
        return (String) json(admin.post("/api/listino/offerte", js(m("stagioneId", stagione, "nome", "Offerta F4A " + sfx(), "tipo", "CORSO",
            "corsi", List.of(DELFINO_GIALLO), "prezzi", List.of(m("volte", 1, "importo", 500)))))).get("id");
    }

    private void regola(ClientApi admin, String stagione, String tipo, boolean attiva, Map<String, Object> parametri) throws Exception {
        var r = admin.put("/api/listino/regole/" + stagione + "/" + tipo, js(m("attiva", attiva, "parametri", parametri)));
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    private String persona(ClientApi segr, String nome) throws Exception {
        return creaId(segr, "/api/clienti", js(m("nome", nome, "cognome", "Provaf4a", "dataNascita", "2016-05-01")));
    }

    /** Un turno solo dentro la stagione indicata e sulla vasca piccola, a un orario che cambia a ogni chiamata. */
    private String turno(ClientApi coord, String corso, String[] st) throws Exception {
        int n = ORARIO.getAndIncrement();
        String ora = String.format("%02d:%02d", 4 + (n / 4) % 19, (n % 4) * 15);
        LocalDate dal = LocalDate.parse(st[1]);
        var corpo = m("giornoSettimana", dal.getDayOfWeek().getValue(), "inizio", ora, "fine", LocalTime.parse(ora).plusMinutes(10).toString(),
            "validaDal", st[1], "validaAl", st[2], "spazi", List.of(VASCA_PICCOLA), "posti", 5);
        return (String) mappa(crea(coord, "/api/corsi/" + corso + "/lezioni", js(corpo)).get("valore")).get("id");
    }

    private String corso(ClientApi coord, String nome, String successivo) throws Exception {
        var corpo = m("impiantoId", IMPIANTO, "nome", nome, "tipo", "SCUOLA_NUOTO");
        if (successivo != null) corpo.put("livelloSuccessivoId", successivo);
        return creaId(coord, "/api/corsi", js(corpo));
    }

    private List<Map<String, Object>> lista(ClientApi c, String lezione) throws Exception {
        var r = c.get("/api/lezioni/" + lezione + "/attesa");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return ProvaApi.lista(r).stream().map(ProvaApi::mappa).toList();
    }

    private static Iscrizioni.OrigineCampagna da(int ordine, LocalDate finoAl) {
        return new Iscrizioni.OrigineCampagna(UUID.randomUUID(), "ISC-" + sfx().toUpperCase(), ordine, finoAl);
    }

    // ── Liste d'attesa ───────────────────────────────────────────────────────

    @Test
    void laListaDAttesaDaCampagnaHaOrdineCodiceEFinoAl() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        Utente segreteria = utente("segreteria@demo.leone");
        LocalDate oggi = oggi();
        String[] st = stagione(admin);
        String corso = corso(coord, "F4A Verde " + sfx(), null);
        String turno = turno(coord, corso, st);
        String bea = persona(segr, "Bea"), cino = persona(segr, "Cino"), dado = persona(segr, "Dado"), eva = persona(segr, "Eva");

        // Dado è in lista per primo, senza campagna
        var vDado = crea(segr, "/api/lezioni/" + turno + "/attesa", "{\"personaId\":\"" + dado + "\"}");

        // due voci da campagna aggiunte nell'ordine «9» poi «3»: stanno prima di Dado, per posizione in graduatoria e non per arrivo
        var origineBea = da(9, oggi.plusDays(40));
        var origineCino = da(3, null);
        var voceBea = iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(bea), UUID.fromString(turno), "Solo la domenica", origineBea);
        iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(cino), UUID.fromString(turno), null, origineCino);
        assertThat(voceBea.lezioneId()).hasToString(turno);
        var voci = lista(segr, turno);
        assertThat(voci).extracting(v -> v.get("personaId")).containsExactly(cino, bea, dado);
        assertThat(voci).extracting(v -> v.get("posizione")).containsExactly(1, 2, 3);
        assertThat(voci).extracting(v -> v.get("daCampagna")).containsExactly(true, true, false);
        var vBea = voci.get(1);
        assertThat(vBea).containsEntry("richiestaId", origineBea.richiestaId().toString()).containsEntry("codiceDomanda", origineBea.codice())
            .containsEntry("finoAl", oggi.plusDays(40).toString()).containsEntry("note", "Solo la domenica");
        assertThat(voci.get(0)).containsEntry("finoAl", null).containsEntry("codiceDomanda", origineCino.codice());
        assertThat(voci.get(2)).containsEntry("richiestaId", null).containsEntry("codiceDomanda", null).containsEntry("finoAl", null);

        // la scheda del cliente mostra «fino al»
        assertThat(segr.get("/api/clienti/" + bea).body()).contains("\"finoAl\":\"" + oggi.plusDays(40) + "\"").contains("\"posizione\":2");

        // Dado era già in lista per il turno: nessuna voce doppia, la voce prende il codice, la posizione e «fino al»
        var origineDado = da(5, oggi.plusDays(10));
        var vecchia = iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(dado), UUID.fromString(turno), null, origineDado);
        assertThat(vecchia.attesaId()).hasToString((String) vDado.get("id"));
        voci = lista(segr, turno);
        assertThat(voci).extracting(v -> v.get("personaId")).containsExactly(cino, dado, bea);
        assertThat(voci.get(1)).containsEntry("codiceDomanda", origineDado.codice()).containsEntry("finoAl", oggi.plusDays(10).toString());
        // a parità di posizione in graduatoria passa chi è arrivato in lista prima
        iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(eva), UUID.fromString(turno), null, da(5, null));
        assertThat(lista(segr, turno)).extracting(v -> v.get("personaId")).containsExactly(cino, dado, eva, bea);
        // senza campagna una persona già in lista resta un conflitto, come sempre
        assertThatThrownBy(() -> iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(dado), UUID.fromString(turno), null)).isInstanceOf(Conflitto.class);

        // dati non validi e permessi
        assertThatThrownBy(() -> iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(dado), UUID.fromString(turno), null, da(0, null)))
            .isInstanceOf(IllegalArgumentException.class);
        String altra = persona(segr, "Elsa");
        assertThatThrownBy(() -> iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(altra), UUID.fromString(turno), null, da(2, oggi.minusDays(1))))
            .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("già passato");
        assertThatThrownBy(() -> iscrizioni.aggiungiInAttesa(utente("staff@demo.leone"), UUID.fromString(altra), UUID.fromString(turno), null, da(2, null)))
            .isInstanceOf(AccessDeniedException.class);
        assertThat(lista(segr, turno)).hasSize(4);
    }

    @Test
    void ilGiroDiMezzanotteFaUscireLeVociAllaData() throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        Utente segreteria = utente("segreteria@demo.leone");
        LocalDate oggi = oggi();
        String corso = corso(coord, "F4A Uscita " + sfx(), null);
        String turno = turno(coord, corso, stagione(admin));
        String scade = persona(segr, "Scade"), resta = persona(segr, "Resta"), normale = persona(segr, "Normale"), futura = persona(segr, "Futura");
        iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(scade), UUID.fromString(turno), null, da(1, oggi));
        iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(resta), UUID.fromString(turno), null, da(2, null));
        iscrizioni.aggiungiInAttesa(segreteria, UUID.fromString(futura), UUID.fromString(turno), null, da(3, oggi.plusDays(30)));
        crea(segr, "/api/lezioni/" + turno + "/attesa", "{\"personaId\":\"" + normale + "\"}");

        // «fino al» = oggi: vale fino a fine giornata, il giro di stanotte (e quello di oggi) non la chiude
        orologio.alle(oggi + "T23:50:00");
        usciteAttesa.chiudiScadute();
        assertThat(lista(segr, turno)).extracting(v -> v.get("personaId")).contains(scade, resta, futura, normale);

        // il giorno dopo la chiude; ripeterlo non cambia niente; chi non ha «fino al» o ce l'ha più avanti resta
        orologio.alle(oggi.plusDays(1) + "T00:15:00");
        assertThat(usciteAttesa.chiudiScadute()).isGreaterThanOrEqualTo(1);
        assertThat(usciteAttesa.chiudiScadute()).isZero();
        assertThat(lista(segr, turno)).extracting(v -> v.get("personaId")).containsExactly(resta, futura, normale);
        assertThat(lista(segr, turno)).extracting(v -> v.get("posizione")).containsExactly(1, 2, 3);
        // lo storico lo dice «dal gestionale»: l'evento non ha autore
        var storico = elenco(json(segr.get("/api/attesa")).get("storico")).stream().filter(e -> "USCITA".equals(e.get("tipo"))).toList();
        assertThat(storico).anySatisfy(e -> assertThat(e).containsEntry("personaId", scade).containsEntry("da", null));
        // la scheda non la mostra più tra le liste d'attesa
        assertThat(mappa(json(segr.get("/api/clienti/" + scade))).get("attesa")).isEqualTo(List.of());

        // tre giorni dopo il turno di «Futura» è ancora lì; a 31 giorni esce anche lei
        orologio.alle(oggi.plusDays(31) + "T00:15:00");
        assertThat(usciteAttesa.chiudiScadute()).isGreaterThanOrEqualTo(1);
        assertThat(lista(segr, turno)).extracting(v -> v.get("personaId")).containsExactly(resta, normale);
    }

    // ── Acconto come prima rata ──────────────────────────────────────────────

    private AbbonamentiListino.Vendita vendita(String offerta, LocalDate dal, String acconto, LocalDate accontoScadenza) {
        return new AbbonamentiListino.Vendita(UUID.fromString(offerta), null, 1, dal, null, null, null, null, null,
            acconto == null ? null : new BigDecimal(acconto), accontoScadenza);
    }

    /** Gli addebiti di un abbonamento (anche annullati), in ordine di descrizione: «… · rata 1 di 3», «… · rata 2 di 3». */
    private List<Map<String, Object>> addebitiDi(ClientApi c, String persona, UUID abb) throws Exception {
        return elenco(json(c.get("/api/pagamenti/persone/" + persona)).get("addebiti")).stream()
            .filter(x -> abb.toString().equals(x.get("riferimentoId"))).sorted(java.util.Comparator.comparing(x -> (String) x.get("descrizione"))).toList();
    }

    private void paga(ClientApi c, Map<String, Object> addebito, String importo) throws Exception {
        creaId(c, "/api/pagamenti", js(m("addebiti", List.of(addebito.get("id")), "metodi", List.of(m("metodoId", metodoPagamento(c, "Contanti"), "importo", new BigDecimal(importo))))));
    }

    @Test
    void conLAccontoLaPrimaRataEUnAccontoELeAltreSeguonoLaRegola() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        Utente segreteria = utente("segreteria@demo.leone");
        String[] st = stagione(admin);
        String offerta = offerta(admin, st[0]);
        LocalDate dal = LocalDate.parse(st[1]).plusDays(10);
        // regola «Rate»: 3 rate, prima 50% (con l'acconto non conta), le altre scadono tra 5 e 35 giorni dopo l'inizio
        regola(admin, st[0], "RATE", true, m("numero", 3, "primaPercentuale", 50, "scadenze", List.of(dal.plusDays(5).toString(), dal.plusDays(35).toString())));

        // rata 1 = acconto con la sua scadenza; le altre sono quelle della regola sul residuo (400 in parti uguali)
        String p1 = persona(segr, "Acconto");
        UUID abb = abbonamenti.vendi(segreteria, IMPIANTO_ID, UUID.fromString(p1), vendita(offerta, dal, "100", oggi().plusDays(3)));
        var rate1 = addebitiDi(segr, p1, abb);
        assertThat(rate1).hasSize(3);
        assertThat(rate1.get(0)).containsEntry("importo", 100.0).containsEntry("scadenza", oggi().plusDays(3).toString());
        assertThat((String) rate1.get(0).get("descrizione")).endsWith("rata 1 di 3");
        assertThat(rate1.get(1)).containsEntry("importo", 200.0).containsEntry("scadenza", dal.plusDays(5).toString());
        assertThat(rate1.get(2)).containsEntry("importo", 200.0).containsEntry("scadenza", dal.plusDays(35).toString());

        // una scadenza dell'acconto già passata diventa oggi: non si ricorda un giorno finito
        String p2 = persona(segr, "Acconto2");
        UUID scaduto = abbonamenti.vendi(segreteria, IMPIANTO_ID, UUID.fromString(p2), vendita(offerta, dal, "100", LocalDate.of(2000, 1, 1)));
        assertThat(addebitiDi(segr, p2, scaduto).get(0)).containsEntry("scadenza", oggi().toString());

        // un acconto più alto del totale: una rata sola del totale
        String p3 = persona(segr, "Acconto3");
        UUID intero = abbonamenti.vendi(segreteria, IMPIANTO_ID, UUID.fromString(p3), vendita(offerta, dal, "600", oggi().plusDays(1)));
        var unica = addebitiDi(segr, p3, intero);
        assertThat(unica).hasSize(1);
        assertThat(unica.getFirst()).containsEntry("importo", 500.0);
        assertThat((String) unica.getFirst().get("descrizione")).endsWith("rata 1 di 1");

        // senza la regola «Rate» (spenta): l'acconto e una seconda rata con il residuo, che scade il primo giorno dell'abbonamento
        regola(admin, st[0], "RATE", false, m("numero", 3, "primaPercentuale", 50, "scadenze", List.of()));
        String p4 = persona(segr, "Acconto4");
        UUID senzaRegola = abbonamenti.vendi(segreteria, IMPIANTO_ID, UUID.fromString(p4), vendita(offerta, dal, "100", oggi().plusDays(2)));
        var due = addebitiDi(segr, p4, senzaRegola);
        assertThat(due).hasSize(2);
        assertThat(due.get(0)).containsEntry("importo", 100.0).containsEntry("scadenza", oggi().plusDays(2).toString());
        assertThat(due.get(1)).containsEntry("importo", 400.0).containsEntry("scadenza", dal.toString());

        // acconto non valido
        assertThatThrownBy(() -> abbonamenti.vendi(segreteria, IMPIANTO_ID, UUID.fromString(p4), vendita(offerta, dal, "0", null)))
            .isInstanceOf(IllegalArgumentException.class);

        // lo stato della rata e l'evento «rata pagata»: pagata in parte non basta, del tutto sì (anche in due volte)
        var rata1 = rate1.get(0);
        assertThat(pagamenti.statoRata(Pagamenti.Origine.ABBONAMENTO, abb, 1)).isEqualTo(Pagamenti.StatoRata.NON_PAGATA);
        paga(admin, rata1, "40");
        assertThat(pagamenti.statoRata(Pagamenti.Origine.ABBONAMENTO, abb, 1)).isEqualTo(Pagamenti.StatoRata.IN_PARTE);
        assertThat(rate.viste).noneMatch(e -> e.riferimentoId().equals(abb));
        paga(admin, rata1, "60");
        assertThat(pagamenti.statoRata(Pagamenti.Origine.ABBONAMENTO, abb, 1)).isEqualTo(Pagamenti.StatoRata.PAGATA);
        assertThat(rate.viste).filteredOn(e -> e.riferimentoId().equals(abb)).singleElement()
            .isEqualTo(new Pagamenti.RataPagata(Pagamenti.Origine.ABBONAMENTO, abb, 1, oggi()));
        assertThat(pagamenti.statoRata(Pagamenti.Origine.ABBONAMENTO, abb, 2)).isEqualTo(Pagamenti.StatoRata.NON_PAGATA);
        assertThat(pagamenti.statoRata(Pagamenti.Origine.ABBONAMENTO, abb, 9)).isEqualTo(Pagamenti.StatoRata.NON_PAGATA);
        // un abbonamento pagato in un colpo solo (rata 1 di 1) dice «rata pagata» al pagamento
        paga(admin, unica.getFirst(), "500");
        assertThat(rate.viste).anyMatch(e -> e.riferimentoId().equals(intero) && e.rata() == 1);
    }

    // ── Recesso ──────────────────────────────────────────────────────────────

    private UUID vendiEPaga(ClientApi segr, Utente segreteria, String persona, String offerta, LocalDate dal) throws Exception {
        UUID abb = abbonamenti.vendi(segreteria, IMPIANTO_ID, UUID.fromString(persona), vendita(offerta, dal, null, null));
        paga(segr, addebitiDi(segr, persona, abb).getFirst(), "500");
        return abb;
    }

    private void recesso(ClientApi admin, String stagione, LocalDate dal, String rimborso) throws Exception {
        regola(admin, stagione, "RECESSO", true, m("rimborso", rimborso, "scaglioni", List.of(
            m("finoAl", dal.plusDays(30).toString(), "percentuale", 100), m("finoAl", dal.plusDays(60).toString(), "percentuale", 70),
            m("finoAl", dal.plusDays(90).toString(), "percentuale", 40))));
    }

    private void impostaPermessi(ClientApi admin, Map<String, Object> r, List<String> permessi) throws Exception {
        var x = admin.put("/api/ruoli/SEGRETERIA", js(m("nome", r.get("nome"), "descrizione", r.get("descrizione"), "permessi", permessi)));
        assertThat(x.statusCode()).as(x.body()).isEqualTo(204);
    }

    @Test
    void ilRecessoPercentualeCorrezioneDoveVaEPrimaDellInizio() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        Utente segreteria = utente("segreteria@demo.leone");
        String[] st = stagione(admin);
        String offerta = offerta(admin, st[0]);
        LocalDate dal = LocalDate.parse(st[1]).plusDays(10);
        recesso(admin, st[0], dal, "BORSELLINO");

        // la regola: il giorno della rinuncia decide la percentuale, sul pagato; oltre l'ultimo scaglione 0%
        String p1 = persona(segr, "Recesso1");
        UUID abb1 = vendiEPaga(segr, segreteria, p1, offerta, dal);
        assertThat(abbonamenti.pagatoDi(abb1)).isEqualByComparingTo("500");
        assertThat(abbonamenti.inizioDi(abb1)).isEqualTo(dal);
        for (var caso : List.of(new Object[] {30, 100, "500"}, new Object[] {31, 70, "350"}, new Object[] {60, 70, "350"}, new Object[] {61, 40, "200"},
            new Object[] {90, 40, "200"}, new Object[] {91, 0, "0"})) {
            var r = abbonamenti.rimborsoProposto(abb1, dal.plusDays((int) caso[0])).orElseThrow();
            assertThat(r.percentuale()).as("giorno " + caso[0]).isEqualTo((int) caso[1]);
            assertThat(r.importo()).as("giorno " + caso[0]).isEqualByComparingTo((String) caso[2]);
            assertThat(r.modo()).isEqualTo("BORSELLINO");
        }
        var esito = abbonamenti.recedi(segreteria, IMPIANTO_ID, abb1, new AbbonamentiListino.Recesso(dal.plusDays(61), dal.plusDays(61), null, null, null));
        assertThat(esito.rimborso().importo()).isEqualByComparingTo("200");
        assertThat(esito.rimborso().percentuale()).isEqualTo(40);
        assertThat(segr.get("/api/clienti/" + p1).body()).contains("\"al\":\"" + dal.plusDays(61) + "\"");
        String borsellino = segr.get("/api/borsellino/persone/" + p1).body();
        assertThat(borsellino).contains("Rimborso per recesso (40% di 500");

        // correggere l'importo: senza «Cambiare l'importo proposto» no; senza nota no; fuori da 0…pagato no; poi sì
        String p2 = persona(segr, "Recesso2");
        UUID abb2 = vendiEPaga(segr, segreteria, p2, offerta, dal);
        var ruolo = elenco(json(admin.get("/api/ruoli")).get("ruoli")).stream().filter(x -> "SEGRETERIA".equals(x.get("codice"))).findFirst().orElseThrow();
        List<String> prima = new ArrayList<>((List<String>) ruolo.get("permessi"));
        assertThat(prima).contains("SCONTI");
        LocalDate g = dal.plusDays(61);
        try {
            impostaPermessi(admin, ruolo, prima.stream().filter(x -> !x.equals("SCONTI")).toList());
            assertThatThrownBy(() -> abbonamenti.recedi(segreteria, IMPIANTO_ID, abb2, new AbbonamentiListino.Recesso(g, g, new BigDecimal("100"), "Cortesia", null)))
                .isInstanceOf(AccessDeniedException.class).hasMessageContaining("Cambiare l'importo proposto");
            // l'importo uguale al proposto non è una correzione: va senza il permesso e senza nota
            assertThat(abbonamenti.rimborsoProposto(abb2, g).orElseThrow().importo()).isEqualByComparingTo("200");
        } finally {
            impostaPermessi(admin, ruolo, prima);
        }
        assertThatThrownBy(() -> abbonamenti.recedi(segreteria, IMPIANTO_ID, abb2, new AbbonamentiListino.Recesso(g, g, new BigDecimal("100"), null, null)))
            .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("scrivi il motivo");
        assertThatThrownBy(() -> abbonamenti.recedi(segreteria, IMPIANTO_ID, abb2, new AbbonamentiListino.Recesso(g, g, new BigDecimal("100"), "   ", null)))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> abbonamenti.recedi(segreteria, IMPIANTO_ID, abb2, new AbbonamentiListino.Recesso(g, g, new BigDecimal("500.01"), "Troppo", null)))
            .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("più di quanto è stato pagato");
        assertThatThrownBy(() -> abbonamenti.recedi(segreteria, IMPIANTO_ID, abb2, new AbbonamentiListino.Recesso(g, g, new BigDecimal("-1"), "Meno", null)))
            .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> abbonamenti.recedi(segreteria, IMPIANTO_ID, abb2, new AbbonamentiListino.Recesso(g, g, new BigDecimal("100"), "x".repeat(301), null)))
            .isInstanceOf(IllegalArgumentException.class);
        // i rifiuti non hanno cambiato niente: l'abbonamento non è terminato
        assertThat(segr.get("/api/clienti/" + p2).body()).contains("\"al\":\"" + st[2] + "\"");
        var corretto = abbonamenti.recedi(segreteria, IMPIANTO_ID, abb2, new AbbonamentiListino.Recesso(g, g, new BigDecimal("100"), "Cortesia della segreteria", null));
        assertThat(corretto.rimborso().importo()).isEqualByComparingTo("100");
        assertThat(corretto.rimborso().percentuale()).as("la percentuale proposta resta quella della regola").isEqualTo(40);
        borsellino = segr.get("/api/borsellino/persone/" + p2).body();
        assertThat(borsellino).contains("invece di 200").contains("Cortesia della segreteria");

        // prima dell'inizio: l'abbonamento finisce il giorno prima dell'inizio (zero giorni); anche con un giorno ancora più indietro
        String p3 = persona(segr, "Recesso3");
        UUID abb3 = vendiEPaga(segr, segreteria, p3, offerta, dal);
        var prima3 = abbonamenti.recedi(segreteria, IMPIANTO_ID, abb3, new AbbonamentiListino.Recesso(dal.minusDays(5), dal.minusDays(1), null, null, null));
        assertThat(prima3.rimborso().importo()).isEqualByComparingTo("500");
        assertThat(segr.get("/api/clienti/" + p3).body()).contains("\"al\":\"" + dal.minusDays(1) + "\"").contains("\"valido\":false");
        String p3b = persona(segr, "Recesso3b");
        UUID abb3b = vendiEPaga(segr, segreteria, p3b, offerta, dal);
        abbonamenti.recedi(segreteria, IMPIANTO_ID, abb3b, new AbbonamentiListino.Recesso(dal.minusDays(20), dal.minusDays(20), null, null, null));
        assertThat(segr.get("/api/clienti/" + p3b).body()).contains("\"al\":\"" + dal.minusDays(1) + "\"");

        // «a scelta»: con qualcosa da rimborsare bisogna dire dove; in denaro nasce un addebito negativo da restituire
        recesso(admin, st[0], dal, "A_SCELTA");
        String p4 = persona(segr, "Recesso4");
        UUID abb4 = vendiEPaga(segr, segreteria, p4, offerta, dal);
        assertThatThrownBy(() -> abbonamenti.recedi(segreteria, IMPIANTO_ID, abb4, new AbbonamentiListino.Recesso(g, g, null, null, null)))
            .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("Scegli «Nel borsellino» o «In denaro».");
        abbonamenti.recedi(segreteria, IMPIANTO_ID, abb4, new AbbonamentiListino.Recesso(g, g, null, null, "DENARO"));
        String conto = segr.get("/api/pagamenti/persone/" + p4).body();
        assertThat(conto).contains("Da restituire in denaro").contains("-200.0");
        // con niente da rimborsare (oltre l'ultimo scaglione) non serve scegliere
        String p4b = persona(segr, "Recesso4b");
        UUID abb4b = vendiEPaga(segr, segreteria, p4b, offerta, dal);
        assertThat(abbonamenti.recedi(segreteria, IMPIANTO_ID, abb4b, new AbbonamentiListino.Recesso(dal.plusDays(95), dal.plusDays(95), null, null, null)).rimborso().importo())
            .isEqualByComparingTo("0");

        // regola spenta: proposto 0, ma chi ha il permesso può dare un rimborso con la nota (nel borsellino)
        regola(admin, st[0], "RECESSO", false, m("rimborso", "BORSELLINO", "scaglioni", List.of(m("finoAl", dal.plusDays(30).toString(), "percentuale", 100))));
        String p5 = persona(segr, "Recesso5");
        UUID abb5 = vendiEPaga(segr, segreteria, p5, offerta, dal);
        assertThat(abbonamenti.rimborsoProposto(abb5, g)).isEmpty();
        var gesto = abbonamenti.recedi(segreteria, IMPIANTO_ID, abb5, new AbbonamentiListino.Recesso(g, g, new BigDecimal("20"), "Gesto commerciale", null));
        assertThat(gesto.rimborso().importo()).isEqualByComparingTo("20");
        assertThat(gesto.rimborso().modo()).isEqualTo("BORSELLINO");
        assertThat(segr.get("/api/borsellino/persone/" + p5).body()).contains("Gesto commerciale");
        String p6 = persona(segr, "Recesso6");
        UUID abb6 = vendiEPaga(segr, segreteria, p6, offerta, dal);
        assertThat(abbonamenti.recedi(segreteria, IMPIANTO_ID, abb6, new AbbonamentiListino.Recesso(g, g, null, null, null)).rimborso()).isNull();

        // senza permessi sull'impianto no
        assertThatThrownBy(() -> abbonamenti.recedi(utente("staff@demo.leone"), IMPIANTO_ID, abb6, new AbbonamentiListino.Recesso(g, g, null, null, null)))
            .isInstanceOf(AccessDeniedException.class);
    }

    // ── Annullo automatico ───────────────────────────────────────────────────

    @Test
    void lAbbonamentoDiUnAccontoNonPagatoSiAnnullaDaSolo() throws Exception {
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        Utente segreteria = utente("segreteria@demo.leone");
        String[] st = stagione(admin);
        String offerta = offerta(admin, st[0]);
        LocalDate dal = LocalDate.parse(st[1]).plusDays(10);

        String p1 = persona(segr, "Annullo1");
        UUID abb = abbonamenti.vendi(segreteria, IMPIANTO_ID, UUID.fromString(p1), vendita(offerta, dal, "100", oggi().plusDays(2)));
        assertThat(addebitiDi(segr, p1, abb)).hasSize(2);
        abbonamenti.annullaDalGestionale(abb, "Proposta scaduta il 01/01/2100");
        String scheda = segr.get("/api/clienti/" + p1).body();
        var annullati = elenco(json(segr.get("/api/clienti/" + p1)).get("annullati"));
        assertThat(annullati).singleElement().satisfies(a -> assertThat(a).containsEntry("tipo", "ABBONAMENTO").containsEntry("id", abb.toString())
            .containsEntry("motivoVoce", "Acconto non pagato").containsEntry("motivoTesto", "Proposta scaduta il 01/01/2100").containsEntry("annullatoDa", null));
        assertThat(elenco(json(segr.get("/api/clienti/" + p1)).get("abbonamenti"))).isEmpty();
        // gli addebiti non pagati si sono annullati con lui, con il suo testo
        var addebiti = addebitiDi(segr, p1, abb);
        assertThat(addebiti).allSatisfy(x -> assertThat(x.get("annullatoIl")).as(scheda).isNotNull());
        assertThat(segr.get("/api/pagamenti/persone/" + p1).body()).contains("Proposta scaduta il 01/01/2100");
        // l'elenco «Annullamenti» lo segna automatico
        var elencoAnnulli = admin.get("/api/annullamenti?dal=" + oggi() + "&al=" + oggi().plusDays(1));
        assertThat(elencoAnnulli.statusCode()).as(elencoAnnulli.body()).isEqualTo(200);
        // un secondo annullo non cambia niente
        abbonamenti.annullaDalGestionale(abb, "Altro testo");
        assertThat(segr.get("/api/clienti/" + p1).body()).contains("Proposta scaduta il 01/01/2100").doesNotContain("Altro testo");

        // pagato in parte: c'è già un pagamento, l'annullo automatico non è permesso
        String p2 = persona(segr, "Annullo2");
        UUID abb2 = abbonamenti.vendi(segreteria, IMPIANTO_ID, UUID.fromString(p2), vendita(offerta, dal, "100", oggi().plusDays(2)));
        paga(admin, addebitiDi(segr, p2, abb2).getFirst(), "40");
        assertThatThrownBy(() -> abbonamenti.annullaDalGestionale(abb2, "Proposta scaduta"))
            .isInstanceOf(Conflitto.class);
        assertThat(elenco(json(segr.get("/api/clienti/" + p2)).get("abbonamenti"))).hasSize(1);
    }
}
