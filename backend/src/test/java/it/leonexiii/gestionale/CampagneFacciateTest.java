package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import it.leonexiii.gestionale.clienti.AbbonamentiListino;
import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.pianovasca.Iscrizioni;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.userdetails.UserDetailsService;

/**
 * Le facciate pubbliche che il modulo {@code campagne} userà al posto delle tabelle degli altri (ADR 0026, fase 0):
 * {@code pianovasca.Iscrizioni}, {@code clienti.AbbonamentiListino} e {@code clienti.Clienti.vantaggi}. Le regole sono quelle
 * dei servizi di sempre; qui si controlla che la facciata le attraversi senza cambiarle.
 */
class CampagneFacciateTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String CORSIA_5 = "00000000-0000-0000-0000-000000000105";
    static final String DELFINO_GIALLO = "00000000-0000-0000-0000-000000000615";
    static final String ALUNNI = "00000000-0000-0000-0000-000000000901";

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

    @SuppressWarnings("unchecked")
    private String turno(ClientApi coord, String corso, int giorno, String inizio, String fine, int posti) throws Exception {
        var r = crea(coord, "/api/corsi/" + corso + "/lezioni", """
            {"giornoSettimana":%d,"inizio":"%s","fine":"%s","validaDal":"2026-01-04","spazi":["%s"],"posti":%d}"""
            .formatted(giorno, inizio, fine, CORSIA_5, posti));
        return (String) ((Map<String, Object>) r.get("valore")).get("id");
    }

    private static String corso(String nome, String successivo) {
        return "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"" + nome + "\",\"tipo\":\"SCUOLA_NUOTO\""
            + (successivo == null ? "" : ",\"livelloSuccessivoId\":\"" + successivo + "\"") + "}";
    }

    private static UUID persona(ClientApi segr, String nome) throws Exception {
        return UUID.fromString(creaId(segr, "/api/clienti", "{\"nome\":\"" + nome + "\",\"cognome\":\"Facciate\",\"dataNascita\":\"2018-05-01\"}"));
    }

    @Test
    void facciataPianovasca() throws Exception {
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        Utente segreteria = utente("segreteria@demo.leone");
        LocalDate oggi = LocalDate.now(ZoneId.of("Europe/Rome"));
        LocalDate unMeseFa = oggi.minusDays(30);

        // Giallo (8 posti) → Verde (1 posto), turni la domenica alle 16 e alle 17, per non toccare quelli degli altri test
        String verde = creaId(coord, "/api/corsi", corso("Facciate Verde", null));
        String giallo = creaId(coord, "/api/corsi", corso("Facciate Giallo", verde));
        UUID corsoGiallo = UUID.fromString(giallo), corsoVerde = UUID.fromString(verde);
        String tGiallo = turno(coord, giallo, 7, "16:00", "16:45", 8);
        String tVerde = turno(coord, verde, 7, "17:00", "17:45", 1);
        UUID gina = persona(segr, "Gina"), marco = persona(segr, "Marco");
        var iscrizioneGina = crea(segr, "/api/lezioni/" + tGiallo + "/iscritti", "{\"personaId\":\"" + gina + "\",\"dal\":\"" + unMeseFa + "\"}");
        crea(segr, "/api/lezioni/" + tGiallo + "/iscritti", "{\"personaId\":\"" + marco + "\",\"dal\":\"" + unMeseFa + "\"}");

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
        String spento = creaId(coord, "/api/corsi", corso("Facciate Spento", null));
        turno(coord, spento, 7, "15:00", "15:45", 4);
        assertThat(iscrizioni.turniDelCorso(UUID.fromString(spento), oggi, oggi, oggi)).hasSize(1);
        assertThat(coord.put("/api/corsi/" + spento, "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Facciate Spento\",\"tipo\":\"SCUOLA_NUOTO\",\"attivo\":false}").statusCode()).isEqualTo(200);
        assertThat(iscrizioni.turniDelCorso(UUID.fromString(spento), oggi, oggi, oggi)).isEmpty();

        // esiti di una stagione e livello successivo
        String stagione = (String) json(coord.put("/api/livelli/turni/" + tGiallo + "/esiti",
            "{\"esiti\":[{\"personaId\":\"%s\",\"esito\":\"PASSA\"},{\"personaId\":\"%s\",\"esito\":\"CONTINUA\"}]}".formatted(gina, marco))).get("stagioneId");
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
        var passa = coord.post("/api/livelli/passaggi", "{\"iscrizioneId\":\"" + iscrizioneGina.get("iscrizioneId") + "\"}");
        assertThat(passa.statusCode()).as(passa.body()).isEqualTo(200);
        var passaggi = iscrizioni.passaggiInAttesa(List.of(gina, marco));
        assertThat(passaggi).hasSize(1);
        assertThat(passaggi.getFirst().personaId()).isEqualTo(gina);
        assertThat(passaggi.getFirst().daCorsoId()).isEqualTo(corsoGiallo);
        assertThat(passaggi.getFirst().aCorsoId()).isEqualTo(corsoVerde);
        assertThat(passaggi.getFirst().iscrizioneId()).hasToString((String) iscrizioneGina.get("iscrizioneId"));

        // aggiungiInAttesa: in coda dopo Gina (passata di livello); due volte no; senza «Iscrizioni» no
        UUID altro = persona(segr, "Altro");
        var voce = iscrizioni.aggiungiInAttesa(segreteria, altro, UUID.fromString(tVerde), "Solo la domenica alle 17");
        assertThat(voce.lezioneId()).hasToString(tVerde);
        assertThat(voce.personaId()).isEqualTo(altro);
        assertThat(voce.posizione()).isEqualTo(2);
        assertThat(segr.get("/api/lezioni/" + tVerde + "/attesa").body()).contains("Solo la domenica alle 17");
        assertThatThrownBy(() -> iscrizioni.aggiungiInAttesa(segreteria, altro, UUID.fromString(tVerde), null)).isInstanceOf(Conflitto.class);
        assertThatThrownBy(() -> iscrizioni.aggiungiInAttesa(utente("staff@demo.leone"), marco, UUID.fromString(tVerde), null)).isInstanceOf(AccessDeniedException.class);

        // iscrivi: un posto solo; il secondo senza soprannumero confermato è «turno pieno»
        UUID pieno = persona(segr, "Pieno");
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
        UUID futuro = persona(segr, "Futuro");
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
        var admin = come("admin@demo.leone");
        var segr = come("segreteria@demo.leone");
        Utente segreteria = utente("segreteria@demo.leone");
        String stagione = creaId(admin, "/api/stagioni", "{\"nome\":\"2060/61\",\"dal\":\"2060-09-01\",\"al\":\"2061-08-31\",\"quota\":35}");
        String offerta = (String) json(admin.post("/api/listino/offerte", """
            {"stagioneId":"%s","nome":"Facciate listino","tipo":"CORSO","corsi":["%s"],
             "prezzi":[{"volte":1,"importo":500},{"volte":1,"gruppoId":"%s","importo":450}]}""".formatted(stagione, DELFINO_GIALLO, ALUNNI))).get("id");
        assertThat(admin.put("/api/listino/regole/" + stagione + "/RATE",
            "{\"attiva\":true,\"parametri\":{\"numero\":2,\"primaPercentuale\":50,\"scadenze\":[\"2060-09-15\"]}}").statusCode()).isEqualTo(200);
        assertThat(admin.put("/api/listino/regole/" + stagione + "/RECESSO",
            "{\"attiva\":true,\"parametri\":{\"nelBorsellino\":true,\"scaglioni\":[{\"finoAl\":\"2060-09-30\",\"percentuale\":90},{\"finoAl\":\"2060-12-31\",\"percentuale\":50}]}}").statusCode()).isEqualTo(200);
        UUID persona = persona(segr, "Vendita");
        LocalDate inizio = LocalDate.of(2060, 9, 10);

        // vantaggi: gli «Alunni dell'Istituto» (demo) hanno la precedenza 1 e 7 giorni per rispondere, se verificati dalla segreteria
        assertThat(clienti.vantaggi(persona, LocalDate.now(ZoneId.of("Europe/Rome")))).isEqualTo(Clienti.Vantaggi.NESSUNO);
        creaId(segr, "/api/clienti/" + persona + "/gruppi", "{\"gruppoId\":\"" + ALUNNI + "\"}");
        var v = clienti.vantaggi(persona, LocalDate.now(ZoneId.of("Europe/Rome")));
        assertThat(v.precedenza()).isEqualTo(1);
        assertThat(v.gruppoPrecedenza()).isEqualTo("Alunni dell'Istituto");
        assertThat(v.giorniPerRispondere()).isEqualTo(7);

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
        @SuppressWarnings("unchecked")
        var rate = ((List<Map<String, Object>>) json(segr.get("/api/pagamenti/persone/" + persona)).get("addebiti")).stream()
            .filter(x -> abb.toString().equals(x.get("riferimentoId"))).toList();
        assertThat(rate).hasSize(2);
        assertThat(rate.get(1)).containsEntry("importo", 225.00).containsEntry("scadenza", "2060-09-15");

        // rimborsoProposto e recedi: la regola «Recesso» della stagione, su quanto è stato pagato
        assertThat(abbonamenti.rimborsoProposto(abb, LocalDate.of(2060, 10, 15)).orElseThrow().importo()).isEqualByComparingTo("0");
        String contanti = metodoPagamento(segr, "Contanti");
        creaId(segr, "/api/pagamenti", "{\"addebiti\":[\"" + rate.get(0).get("id") + "\"],\"metodi\":[{\"metodoId\":\"" + contanti + "\",\"importo\":225}]}");
        var proposto = abbonamenti.rimborsoProposto(abb, LocalDate.of(2060, 10, 15)).orElseThrow();
        assertThat(proposto.percentuale()).isEqualTo(50);
        assertThat(proposto.importo()).isEqualByComparingTo("112.50");
        assertThat(proposto.modo()).isEqualTo("BORSELLINO");
        assertThat(abbonamenti.rimborsoProposto(abb, LocalDate.of(2061, 2, 1)).orElseThrow().percentuale()).isZero();
        var recesso = abbonamenti.recedi(segreteria, IMPIANTO_ID, abb, LocalDate.of(2060, 10, 15), null);
        assertThat(recesso.annullato()).isEqualByComparingTo("225");
        assertThat(recesso.rimborso().importo()).isEqualByComparingTo("112.50");
        assertThat(json(segr.get("/api/borsellino/persone/" + persona)).get("saldo").toString()).contains("euro=112.5");
        assertThatThrownBy(() -> abbonamenti.recedi(segreteria, IMPIANTO_ID, UUID.randomUUID(), null, null)).isInstanceOf(NonTrovato.class);
        assertThatThrownBy(() -> abbonamenti.recedi(utente("staff@demo.leone"), IMPIANTO_ID, scontato, null, null)).isInstanceOf(AccessDeniedException.class)
            .hasMessageContaining("ti manca il permesso");
        // senza il listino dietro, non c'è un rimborso da proporre
        UUID aMano = UUID.fromString(creaId(segr, "/api/clienti/" + persona + "/abbonamenti",
            "{\"tipo\":\"CARNET\",\"ingressi\":5,\"dal\":\"2060-09-10\",\"importo\":0}"));
        assertThat(abbonamenti.rimborsoProposto(aMano, LocalDate.of(2060, 10, 15))).isEmpty();
        assertThat(scontato).isNotEqualTo(abb);
    }

    /** La vendita di prova: offerta (testo, o null), inizio, importo (testo, o null) e motivo. */
    private record AbbonamentoVendita(String offerta, LocalDate dal, String importo, String motivo) {
        AbbonamentiListino.Vendita v() {
            return new AbbonamentiListino.Vendita(offerta == null ? null : UUID.fromString(offerta), null, 1, dal, null,
                importo == null ? null : new java.math.BigDecimal(importo), motivo, null);
        }
    }
}
