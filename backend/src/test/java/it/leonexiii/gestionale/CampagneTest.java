package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import it.leonexiii.gestionale.clienti.AbbonamentiListino;
import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.userdetails.UserDetailsService;

/**
 * Campagne di iscrizione, base fase 1 e facciate pubbliche di fase 0 (ADR 0026): la campagna demo, le impostazioni,
 * i periodi, i permessi, i posti e le facciate {@code pianovasca.Iscrizioni}, {@code clienti.AbbonamentiListino} e
 * {@code clienti.Clienti.vantaggi}. I casi lunghi (macchina degli stati, preparazione, posti, scadenza, prezzo,
 * revisione) li prova {@code CampagneRiconfermeTest}; le regole pure stanno in {@code campagne.RegoleCampagneTest}.
 */
@SuppressWarnings("unchecked")
class CampagneTest extends ProvaCampagne {

    static final UUID IMPIANTO_ID = UUID.fromString(IMPIANTO);

    @Autowired
    Iscrizioni iscrizioni;
    @Autowired
    AbbonamentiListino abbonamenti;
    @Autowired
    Clienti clienti;
    @Autowired
    UserDetailsService utenti;

    private Utente utente(String email) {
        return (Utente) utenti.loadUserByUsername(email);
    }

    private String turnoFacciata(String corso, int giorno, String inizio, String fine, int posti) throws Exception {
        var r = crea(coord, "/api/corsi/" + corso + "/lezioni", js(m(
            "giornoSettimana", giorno,
            "inizio", inizio,
            "fine", fine,
            "validaDal", "2026-01-04",
            "spazi", List.of(CORSIA_5),
            "posti", posti)));
        return (String) mappa(r.get("valore")).get("id");
    }

    private UUID personaFacciata(String nome) throws Exception {
        return UUID.fromString(personaNata(nome, "Facciate", "2018-05-01"));
    }

    @Test
    void laCampagnaDemoSiVedeConLeRichiesteNeiSuoiStati() throws Exception {
        var stagioni = mappe(segr.get("/api/stagioni"));
        String prossima = stagioni.stream().filter(x -> LocalDate.parse((String) x.get("dal")).isAfter(oggi()))
            .min((x, y) -> ((String) x.get("dal")).compareTo((String) y.get("dal"))).orElseThrow().get("id").toString();
        List<Map<String, Object>> campagne = mappe(segr.get("/api/campagne?stagione=" + prossima));
        var demo = campagne.stream().filter(c -> "Piscina · 1° periodo".equals(c.get("nome"))).findFirst().orElseThrow();
        assertThat(demo).containsEntry("stato", "APERTA");
        assertThat(campagne).anyMatch(c -> "Piscina · 2° periodo".equals(c.get("nome")) && "BOZZA".equals(c.get("stato")));
        assertThat(ok(coord.get("/api/campagne/" + demo.get("id")))).containsKeys("azioni", "criteri", "corsi", "contatori");

        List<Map<String, Object>> richieste = mappe(segr.get("/api/campagne/" + demo.get("id") + "/richieste"));
        assertThat(richieste).extracting(r -> r.get("stato")).contains("DA_PROPORRE", "PROPOSTA", "ACCETTATA", "ISCRITTA", "SCADUTA", "RINUNCIATA");
        // la scadenza automatica della demo (evento senza autore) non è visibile come persona
        var scaduta = richieste.stream().filter(r -> "SCADUTA".equals(r.get("stato"))).findFirst().orElseThrow();
        var scheda = ok(segr.get("/api/campagne/richieste/" + scaduta.get("id")));
        assertThat(elenco(scheda.get("storico"))).extracting(e -> e.get("tipo")).contains("SCADUTA", "PREPARATA");

        // lo staff non entra: niente «Iscrizioni» né «Campagne»
        assert403(staff.get("/api/campagne"));
        assert403(staff.get("/api/campagne?stagione=" + prossima));
        assert403(staff.get("/api/campagne/" + demo.get("id")));
    }

    @Test
    void leImpostazioniSiLeggonoEdIlAdminLeCambiaEleRimette() throws Exception {
        var prima = ok(admin.get("/api/impostazioni/campagne"));
        assertThat(prima).containsEntry("durataRiconferma", 7).containsEntry("rifiutoTurno", "RESTA");
        assertThat(coord.get("/api/impostazioni/campagne").statusCode()).isEqualTo(200); // lo vede chi ha «Campagne»
        assert403(coord.put("/api/impostazioni/campagne", "{}")); // ma non le cambia

        Map<String, Object> corpo = new LinkedHashMap<>(prima);
        corpo.put("durataRiconferma", 61);
        var troppo = admin.put("/api/impostazioni/campagne", js(corpo));
        assertThat(troppo.statusCode()).isEqualTo(400);
        assertThat(String.valueOf(json(troppo).get("detail")).split("\n")).hasSize(2);
        try {
            corpo.put("durataRiconferma", 10);
            assertThat(ok(admin.put("/api/impostazioni/campagne", js(corpo)))).containsEntry("durataRiconferma", 10);
        } finally {
            ok(admin.put("/api/impostazioni/campagne", js(prima)));
        }
        assertThat(ok(admin.get("/api/impostazioni/campagne"))).containsEntry("durataRiconferma", 7);
    }

    @Test
    void iPeriodiNonSiAccavallanoEFuoriStagioneDa400() throws Exception {
        var st = stagione();
        LocalDate dal = st.dal();
        String primo = periodo(st, "1° periodo", dal, dal.plusDays(150));

        var accavalla = admin.post("/api/stagioni/" + st.id() + "/periodi",
            js(m("nome", "Doppio", "dal", dal.plusDays(100).toString(), "al", dal.plusDays(200).toString())));
        assertThat(accavalla.statusCode()).isEqualTo(409);
        assertThat(json(accavalla)).containsEntry("codice", "PERIODI_ACCAVALLATI");
        assertBloccoADueRighe(accavalla);
        assertThat(admin.post("/api/stagioni/" + st.id() + "/periodi",
            js(m("nome", "Fuori", "dal", dal.plusDays(300).toString(), "al", dal.plusDays(400).toString()))).statusCode()).isEqualTo(400);

        // un periodo si legge da chi è collegato, si cambia solo con «Impostazioni»
        assertThat(mappe(segr.get("/api/stagioni/" + st.id() + "/periodi"))).hasSize(1);
        assert403(segr.post("/api/stagioni/" + st.id() + "/periodi",
            js(m("nome", "X", "dal", dal.plusDays(160).toString(), "al", dal.plusDays(170).toString()))));
        assertThat(admin.delete("/api/stagioni/" + st.id() + "/periodi/" + primo).statusCode()).isEqualTo(204);
        assertThat(mappe(admin.get("/api/stagioni/" + st.id() + "/periodi"))).isEmpty();
    }

    @Test
    void ilPermessoCampagneEDiCoordinatoreESegreteria() throws Exception {
        assertThat(coord.get("/api/campagne").statusCode()).isEqualTo(200);
        assert403(staff.get("/api/impostazioni/campagne"));
        assert403(staff.get("/api/persone/00000000-0000-0000-0000-000000000102/richieste-campagne"));
    }

    @Test
    void leImpostazioniSiLeggonoAncheConIscrizioniSenzaCampagne() throws Exception {
        senzaPermesso("SEGRETERIA", "CAMPAGNE", () -> {
            assertThat(segr.get("/api/impostazioni/campagne").statusCode()).isEqualTo(200); // serve per l'invio a chi risponde
            assert403(segr.put("/api/impostazioni/campagne", "{}"));
        });
    }

    @Test
    void iPostiDelCorsoContanoIscrittiEPostiTenuti() throws Exception {
        var demo = mappe(segr.get("/api/campagne")).stream().filter(c -> "Piscina · 1° periodo".equals(c.get("nome"))).findFirst().orElseThrow();
        String campagna = (String) demo.get("id");
        int tenutiTotali = 0, turni = 0;
        for (String corso : List.of("614", "615", "616", "617")) {
            for (var t : mappe(segr.get("/api/campagne/" + campagna + "/posti?corsoId=00000000-0000-0000-0000-000000000" + corso))) {
                turni++;
                assertThat(t).containsKeys("lezioneId", "giornoSettimana", "inizio", "fine", "posti", "iscritti", "postiTenuti", "liberi");
                assertThat((String) t.get("inizio")).matches("\\d\\d:\\d\\d");
                int iscritti = num(t.get("iscritti")), tenuti = num(t.get("postiTenuti"));
                tenutiTotali += tenuti;
                if (t.get("posti") == null) assertThat(t.get("liberi")).isNull();
                else assertThat(num(t.get("liberi"))).isEqualTo(num(t.get("posti")) - iscritti - tenuti);
            }
        }
        assertThat(turni).isPositive();
        assertThat(tenutiTotali).as("le proposte della demo tengono dei posti").isPositive();
        // un corso fuori campagna: 400 su due righe; senza ISCRIZIONI né CAMPAGNE: 403
        var fuori = segr.get("/api/campagne/" + campagna + "/posti?corsoId=00000000-0000-0000-0000-000000000630");
        assertThat(fuori.statusCode()).isEqualTo(400);
        assertThat(String.valueOf(json(fuori).get("detail")).split("\n")).hasSize(2);
        assert403(staff.get("/api/campagne/" + campagna + "/posti?corsoId=00000000-0000-0000-0000-000000000614"));
    }

    // ═══ Facciate pubbliche (fase 0) ════════════════════════════════════════════════════════════════════════════

    @Test
    void facciataPianovasca() throws Exception {
        Utente segreteria = utente("segreteria@demo.leone");
        LocalDate oggi = oggi();
        LocalDate unMeseFa = oggi.minusDays(30);

        // Giallo (8 posti) → Verde (1 posto), turni la domenica alle 16 e alle 17, per non toccare quelli degli altri test
        String verde = corso("Facciate Verde");
        String giallo = corsoCon("Facciate Giallo", verde);
        UUID corsoGiallo = UUID.fromString(giallo), corsoVerde = UUID.fromString(verde);
        String tGiallo = turnoFacciata(giallo, 7, "16:00", "16:45", 8);
        String tVerde = turnoFacciata(verde, 7, "17:00", "17:45", 1);
        UUID gina = personaFacciata("Gina"), marco = personaFacciata("Marco");
        String iscrizioneGina = iscrivi(tGiallo, gina.toString(), unMeseFa);
        iscrivi(tGiallo, marco.toString(), unMeseFa);

        // turniDelCorso: posti, iscritti al giorno X e occupati; fuori dal periodo di validità non c'è niente
        var turni = iscrizioni.turniDelCorso(corsoGiallo, oggi, oggi.plusDays(30), oggi);
        assertThat(turni).hasSize(1);
        var t = turni.getFirst();
        assertThat(t.lezioneId()).hasToString(tGiallo);
        assertThat(t.corsoId()).isEqualTo(corsoGiallo);
        assertThat(t.giornoSettimana()).isEqualTo(7);
        assertThat(t.posti()).isEqualTo(8);
        assertThat(t.occupati()).isEqualTo(2);
        assertThat(t.liberi()).isEqualTo(6);
        assertThat(t.iscritti()).containsExactlyInAnyOrder(gina, marco);
        assertThat(iscrizioni.turniDelCorso(corsoGiallo, oggi, oggi.plusDays(30), unMeseFa.minusDays(1)).getFirst().iscritti()).isEmpty();
        assertThat(iscrizioni.turniDelCorso(corsoGiallo, LocalDate.of(2025, 1, 1), LocalDate.of(2025, 12, 31), oggi)).isEmpty();
        // un corso spento non ha turni
        String spento = corso("Facciate Spento");
        turnoFacciata(spento, 7, "15:00", "15:45", 4);
        assertThat(iscrizioni.turniDelCorso(UUID.fromString(spento), oggi, oggi, oggi)).hasSize(1);
        ok(coord.put("/api/corsi/" + spento, js(m("impiantoId", IMPIANTO, "nome", NOMI_CORSI.get(spento), "tipo", "SCUOLA_NUOTO", "attivo", false))));
        assertThat(iscrizioni.turniDelCorso(UUID.fromString(spento), oggi, oggi, oggi)).isEmpty();

        // esiti di una stagione e livello successivo
        String stagione = (String) ok(coord.put("/api/livelli/turni/" + tGiallo + "/esiti", js(m("esiti", List.of(
            m("personaId", gina.toString(), "esito", "PASSA"),
            m("personaId", marco.toString(), "esito", "CONTINUA")))))).get("stagioneId");
        var esiti = iscrizioni.esiti(UUID.fromString(stagione), List.of(corsoGiallo));
        assertThat(esiti).extracting(e -> e.personaId() + ":" + e.esito()).containsExactlyInAnyOrder(gina + ":PASSA", marco + ":CONTINUA");
        assertThat(esiti).allMatch(e -> e.corsoId().equals(corsoGiallo));
        assertThat(iscrizioni.esiti(UUID.fromString(stagione), List.of())).isEmpty();
        assertThat(iscrizioni.esiti(UUID.fromString(stagione), List.of(corsoVerde))).isEmpty();
        assertThat(iscrizioni.livelliSuccessivi(List.of(corsoGiallo, corsoVerde))).containsExactly(Map.entry(corsoGiallo, corsoVerde));
        assertThat(iscrizioni.livelliSuccessivi(List.of())).isEmpty();

        // passaggi in attesa: prima nessuno, poi Gina passa adesso
        assertThat(iscrizioni.passaggiInAttesa(List.of(gina, marco))).isEmpty();
        assertThat(iscrizioni.passaggiInAttesa(List.of())).isEmpty();
        ok(coord.post("/api/livelli/passaggi", js(m("iscrizioneId", iscrizioneGina))));
        var passaggi = iscrizioni.passaggiInAttesa(List.of(gina, marco));
        assertThat(passaggi).hasSize(1);
        assertThat(passaggi.getFirst().personaId()).isEqualTo(gina);
        assertThat(passaggi.getFirst().daCorsoId()).isEqualTo(corsoGiallo);
        assertThat(passaggi.getFirst().aCorsoId()).isEqualTo(corsoVerde);
        assertThat(passaggi.getFirst().iscrizioneId()).hasToString(iscrizioneGina);

        // aggiungiInAttesa: in coda dopo Gina (passata di livello); due volte no; senza «Iscrizioni» no
        UUID altro = personaFacciata("Altro");
        var voce = iscrizioni.aggiungiInAttesa(segreteria, altro, UUID.fromString(tVerde), "Solo la domenica alle 17");
        assertThat(voce.lezioneId()).hasToString(tVerde);
        assertThat(voce.personaId()).isEqualTo(altro);
        assertThat(voce.posizione()).isEqualTo(2);
        assertThat(segr.get("/api/lezioni/" + tVerde + "/attesa").body()).contains("Solo la domenica alle 17");
        assertThatThrownBy(() -> iscrizioni.aggiungiInAttesa(segreteria, altro, UUID.fromString(tVerde), null)).isInstanceOf(Conflitto.class);
        assertThatThrownBy(() -> iscrizioni.aggiungiInAttesa(utente("staff@demo.leone"), marco, UUID.fromString(tVerde), null)).isInstanceOf(AccessDeniedException.class);

        // iscrivi: un posto solo; il secondo senza soprannumero confermato è «turno pieno»
        UUID pieno = personaFacciata("Pieno");
        UUID lezioneVerde = UUID.fromString(tVerde);
        var fatta = iscrizioni.iscrivi(segreteria, lezioneVerde, pieno, unMeseFa, false);
        assertThat(fatta.lezioneId()).isEqualTo(lezioneVerde);
        assertThat(fatta.personaId()).isEqualTo(pieno);
        assertThat(fatta.dal()).isEqualTo(unMeseFa);
        assertThat(iscrizioni.turniDelCorso(corsoVerde, oggi, oggi, oggi).getFirst().liberi()).isZero();
        assertThatThrownBy(() -> iscrizioni.iscrivi(segreteria, lezioneVerde, altro, null, false))
            .isInstanceOfSatisfying(Conflitto.class, c -> assertThat(c.getCodice()).isEqualTo("TURNO_PIENO"));
        assertThatThrownBy(() -> iscrizioni.iscrivi(utente("staff@demo.leone"), lezioneVerde, altro, null, true)).isInstanceOf(AccessDeniedException.class);
        // con il soprannumero confermato si iscrive, esce dalla lista d'attesa e, se è il passaggio di Gina, lo chiude
        var inPiu = iscrizioni.iscrivi(segreteria, lezioneVerde, altro, null, true);
        assertThat(inPiu.dal()).isEqualTo(oggi);
        assertThat(segr.get("/api/lezioni/" + tVerde + "/attesa").body()).doesNotContain("Solo la domenica alle 17");
        assertThat(iscrizioni.turniDelCorso(corsoVerde, oggi, oggi, oggi).getFirst().liberi()).isEqualTo(-1);
        iscrizioni.iscrivi(segreteria, lezioneVerde, gina, oggi, true);
        assertThat(iscrizioni.passaggiInAttesa(List.of(gina))).isEmpty();

        // togliIscrizioneNonIniziata: una che inizia tra dieci giorni sparisce e libera il posto; una già iniziata no
        UUID futuro = personaFacciata("Futuro");
        var tra10 = iscrizioni.iscrivi(segreteria, lezioneVerde, futuro, oggi.plusDays(10), true);
        assertThat(iscrizioni.turniDelCorso(corsoVerde, oggi, oggi.plusDays(10), oggi.plusDays(10)).getFirst().iscritti()).contains(futuro);
        assertThatThrownBy(() -> iscrizioni.togliIscrizioneNonIniziata(utente("staff@demo.leone"), tra10.iscrizioneId())).isInstanceOf(AccessDeniedException.class);
        iscrizioni.togliIscrizioneNonIniziata(segreteria, tra10.iscrizioneId());
        assertThat(iscrizioni.turniDelCorso(corsoVerde, oggi, oggi.plusDays(10), oggi.plusDays(10)).getFirst().iscritti()).doesNotContain(futuro);
        assertThatThrownBy(() -> iscrizioni.togliIscrizioneNonIniziata(segreteria, tra10.iscrizioneId())).isInstanceOf(NonTrovato.class);
        assertThatThrownBy(() -> iscrizioni.togliIscrizioneNonIniziata(segreteria, fatta.iscrizioneId()))
            .isInstanceOf(Conflitto.class).hasMessageContaining("già iniziata");
        assertThatThrownBy(() -> iscrizioni.togliIscrizioneNonIniziata(segreteria, inPiu.iscrizioneId()))
            .isInstanceOf(Conflitto.class).hasMessageContaining("già iniziata");
    }

    @Test
    void facciataClienti() throws Exception {
        Utente segreteria = utente("segreteria@demo.leone");
        String stagione = creaId(admin, "/api/stagioni", js(m("nome", "2060/61", "dal", "2060-09-01", "al", "2061-08-31", "quota", 35)));
        String offerta = (String) json(admin.post("/api/listino/offerte", js(m(
            "stagioneId", stagione,
            "nome", "Facciate listino",
            "tipo", "CORSO",
            "corsi", List.of(DELFINO_GIALLO),
            "prezzi", List.of(m("volte", 1, "importo", 500), m("volte", 1, "gruppoId", ALUNNI, "importo", 450)))))).get("id");
        ok(admin.put("/api/listino/regole/" + stagione + "/RATE", js(m(
            "attiva", true, "parametri", m("numero", 2, "primaPercentuale", 50, "scadenze", List.of("2060-09-15"))))));
        ok(admin.put("/api/listino/regole/" + stagione + "/RECESSO", js(m(
            "attiva", true, "parametri", m("nelBorsellino", true, "scaglioni", List.of(
                m("finoAl", "2060-09-30", "percentuale", 90),
                m("finoAl", "2060-12-31", "percentuale", 50)))))));
        UUID persona = personaFacciata("Vendita");
        LocalDate inizio = LocalDate.of(2060, 9, 10);

        // vantaggi: gli «Alunni dell'Istituto» (demo) hanno 7 giorni per rispondere, se verificati dalla segreteria
        assertThat(clienti.vantaggi(persona, oggi())).isEqualTo(Clienti.Vantaggi.NESSUNO);
        creaId(segr, "/api/clienti/" + persona + "/gruppi", js(m("gruppoId", ALUNNI)));
        var v = clienti.vantaggi(persona, oggi());
        assertThat(v.giorniPerRispondere()).isEqualTo(7);
        assertThat(v.gruppo()).isEqualTo("Alunni dell'Istituto");

        // proponi: il prezzo del gruppo, con le rate della stagione
        var p = abbonamenti.proponi(persona, UUID.fromString(offerta), 1, inizio);
        assertThat(p.proposto()).isEqualByComparingTo("450");
        assertThat(p.prezzoBase()).isEqualByComparingTo("500");
        assertThat(p.rate()).hasSize(2);

        // vendi: l'importo proposto; uno diverso chiede il motivo e il permesso «Cambiare l'importo proposto»
        assertThatThrownBy(() -> abbonamenti.vendi(segreteria, IMPIANTO_ID, persona, new AbbonamentoVendita(null, inizio, null, null).v()))
            .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("manca l'offerta");
        assertThatThrownBy(() -> abbonamenti.vendi(segreteria, IMPIANTO_ID, persona, new AbbonamentoVendita(offerta, inizio, "400", null).v()))
            .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("scrivi il motivo");
        assertThatThrownBy(() -> abbonamenti.vendi(utente("staff@demo.leone"), IMPIANTO_ID, persona, new AbbonamentoVendita(offerta, inizio, "400", "Sconto").v()))
            .isInstanceOf(AccessDeniedException.class);
        UUID abb = abbonamenti.vendi(segreteria, IMPIANTO_ID, persona, new AbbonamentoVendita(offerta, inizio, null, null).v());
        UUID scontato = abbonamenti.vendi(segreteria, IMPIANTO_ID, persona, new AbbonamentoVendita(offerta, inizio, "400", "Fratello iscritto").v());
        String scheda = segr.get("/api/clienti/" + persona).body();
        assertThat(scheda).contains("\"id\":\"" + abb + "\"").contains("\"importoListino\":450.00").contains("\"motivoImporto\":\"Fratello iscritto\"")
            .contains("\"al\":\"2061-08-31\"");
        var rate = elenco(ok(segr.get("/api/pagamenti/persone/" + persona)).get("addebiti")).stream()
            .filter(x -> abb.toString().equals(x.get("riferimentoId"))).toList();
        assertThat(rate).hasSize(2);
        assertThat(rate.get(1)).containsEntry("importo", 225.00).containsEntry("scadenza", "2060-09-15");

        // rimborsoProposto e recedi: la regola «Recesso» della stagione, su quanto è stato pagato
        assertThat(abbonamenti.rimborsoProposto(abb, LocalDate.of(2060, 10, 15)).orElseThrow().importo()).isEqualByComparingTo("0");
        String contanti = metodoPagamento(segr, "Contanti");
        creaId(segr, "/api/pagamenti", js(m("addebiti", List.of(rate.get(0).get("id")), "metodi", List.of(m("metodoId", contanti, "importo", 225)))));
        var proposto = abbonamenti.rimborsoProposto(abb, LocalDate.of(2060, 10, 15)).orElseThrow();
        assertThat(proposto.percentuale()).isEqualTo(50);
        assertThat(proposto.importo()).isEqualByComparingTo("112.50");
        assertThat(proposto.modo()).isEqualTo("BORSELLINO");
        assertThat(abbonamenti.rimborsoProposto(abb, LocalDate.of(2061, 2, 1)).orElseThrow().percentuale()).isZero();
        var recesso = abbonamenti.recedi(segreteria, IMPIANTO_ID, abb, new AbbonamentiListino.Recesso(null, LocalDate.of(2060, 10, 15), null, null, null));
        assertThat(recesso.annullato()).isEqualByComparingTo("225");
        assertThat(recesso.rimborso().importo()).isEqualByComparingTo("112.50");
        assertThat(json(segr.get("/api/borsellino/persone/" + persona)).get("saldo").toString()).contains("euro=112.5");
        assertThatThrownBy(() -> abbonamenti.recedi(segreteria, IMPIANTO_ID, UUID.randomUUID(), null)).isInstanceOf(NonTrovato.class);
        assertThatThrownBy(() -> abbonamenti.recedi(utente("staff@demo.leone"), IMPIANTO_ID, scontato, null)).isInstanceOf(AccessDeniedException.class)
            .hasMessageContaining("ti manca il permesso");
        // senza il listino dietro, non c'è un rimborso da proporre
        UUID aMano = UUID.fromString(creaId(segr, "/api/clienti/" + persona + "/abbonamenti",
            js(m("tipo", "CARNET", "ingressi", 5, "dal", "2060-09-10", "importo", 0))));
        assertThat(abbonamenti.rimborsoProposto(aMano, LocalDate.of(2060, 10, 15))).isEmpty();
        assertThat(scontato).isNotEqualTo(abb);
    }

    /** La vendita di prova: offerta (testo, o null), inizio, importo (testo, o null) e motivo. */
    private record AbbonamentoVendita(String offerta, LocalDate dal, String importo, String motivo) {
        AbbonamentiListino.Vendita v() {
            return new AbbonamentiListino.Vendita(offerta == null ? null : UUID.fromString(offerta), null, 1, dal, null,
                importo == null ? null : new BigDecimal(importo), motivo, null);
        }
    }
}
