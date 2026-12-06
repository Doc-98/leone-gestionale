package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Correzioni della revisione delle campagne: posti dopo l'iscrizione, iscrizioni con fine, eliminazione di un turno usato. */
@SuppressWarnings("unchecked")
class CampagneRevisioneTest extends ProvaApi {

    static final String IMPIANTO = "00000000-0000-0000-0000-0000000000b1";
    static final String CORSIA_4 = "00000000-0000-0000-0000-0000000000c2"; // la vasca piccola: le fasce della grande restano agli altri test
    static final Random CASO = new Random();
    static int ora = 0;

    private static String sfx() { return UUID.randomUUID().toString().substring(0, 6); }

    /** Una stagione in un anno lontano che inizia di lunedì o di martedì, con due periodi. */
    private record Scena(ClientApi admin, ClientApi coord, ClientApi segr, String stagione, LocalDate dal, LocalDate al2, String periodo, String periodo2,
                         String corso, String turno) {}

    private Scena scena(Integer posti) throws Exception {
        var admin = come("admin@demo.leone");
        var coord = come("coordinatore@demo.leone");
        var segr = come("segreteria@demo.leone");
        String stagione = null;
        LocalDate dal = null;
        for (int i = 0; i < 100 && stagione == null; i++) {
            LocalDate d = LocalDate.of(2200 + CASO.nextInt(5000), 9, 1);
            if (d.getDayOfWeek().getValue() > 2) continue;
            var r = admin.post("/api/stagioni", "{\"nome\":\"Rev " + d.getYear() + "-" + sfx().substring(0, 3) + "\",\"dal\":\"" + d + "\",\"al\":\"" + d.plusDays(363) + "\",\"quota\":35}");
            if (r.statusCode() == 201) { stagione = (String) json(r).get("id"); dal = d; }
        }
        assertThat(stagione).isNotNull();
        String p1 = creaId(admin, "/api/stagioni/" + stagione + "/periodi", "{\"nome\":\"1° periodo\",\"dal\":\"" + dal + "\",\"al\":\"" + dal.plusDays(99) + "\"}");
        String p2 = creaId(admin, "/api/stagioni/" + stagione + "/periodi", "{\"nome\":\"2° periodo\",\"dal\":\"" + dal.plusDays(110) + "\",\"al\":\"" + dal.plusDays(200) + "\"}");
        String corso = creaId(coord, "/api/corsi", "{\"impiantoId\":\"" + IMPIANTO + "\",\"nome\":\"Rev corso " + sfx() + "\",\"tipo\":\"SCUOLA_NUOTO\"}");
        String turno = nuovoTurno(coord, corso, dal.getDayOfWeek().getValue(), posti, dal);
        return new Scena(admin, coord, segr, stagione, dal, dal.plusDays(99), p1, p2, corso, turno);
    }

    /** Un turno di sera (dopo le 21:15 non ci sono fasce con assetto): ogni turno ha il suo orario. */
    private String nuovoTurno(ClientApi coord, String corso, int giorno, Integer posti, LocalDate dal) throws Exception {
        return nuovoTurno(coord, corso, giorno, posti, dal.toString(), dal.plusDays(363).toString());
    }

    private String nuovoTurno(ClientApi coord, String corso, int giorno, Integer posti, String validaDal, String validaAl) throws Exception {
        int n = ora++;
        String inizio = String.format("%02d:%02d", 22 + (n / 12) % 2, (n % 12) * 5);
        String fine = String.format("%02d:%02d", 22 + (n / 12) % 2, (n % 12) * 5 + 4);
        var r = crea(coord, "/api/corsi/" + corso + "/lezioni", "{\"giornoSettimana\":" + giorno + ",\"inizio\":\"" + inizio + "\",\"fine\":\"" + fine
            + "\",\"validaDal\":\"" + validaDal + "\",\"validaAl\":\"" + validaAl + "\",\"spazi\":[\"" + CORSIA_4 + "\"]" + (posti == null ? "" : ",\"posti\":" + posti) + "}");
        return (String) mappa(r.get("valore")).get("id");
    }

    private String persona(ClientApi segr) throws Exception {
        return creaId(segr, "/api/clienti", "{\"nome\":\"Rev" + sfx() + "\",\"cognome\":\"Provarevisione\",\"dataNascita\":\"2016-05-01\"}");
    }

    private String iscrivi(ClientApi segr, String turno, String persona, LocalDate dal) throws Exception {
        return (String) crea(segr, "/api/lezioni/" + turno + "/iscritti", "{\"personaId\":\"" + persona + "\",\"dal\":\"" + dal + "\"}").get("iscrizioneId");
    }

    private String campagnaAperta(Scena s) throws Exception {
        String c = creaId(s.coord(), "/api/campagne", "{\"nome\":\"Rev " + sfx() + "\",\"impiantoId\":\"" + IMPIANTO + "\",\"stagioneId\":\"" + s.stagione()
            + "\",\"periodoId\":\"" + s.periodo() + "\",\"corsi\":[\"" + s.corso() + "\"],\"durataRiconferma\":7,\"scadenzaAutomatica\":true}");
        assertThat(s.coord().post("/api/campagne/" + c + "/apri", "{}").statusCode()).isEqualTo(200);
        return c;
    }

    private String prepara(Scena s, String campagna, String iscrizione) throws Exception {
        var r = s.coord().post("/api/campagne/" + campagna + "/riconferme", "{\"voci\":[{\"iscrizioneId\":\"" + iscrizione + "\",\"corsoId\":\"" + s.corso() + "\"}]}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        var righe = elenco(lista(s.coord().get("/api/campagne/" + campagna + "/richieste")));
        return (String) righe.getFirst().get("id");
    }

    private Map<String, Object> iscriviDallaCampagna(Scena s, String richiesta, String turno) throws Exception {
        var r = s.segr().post("/api/campagne/richieste/" + richiesta + "/risposta", "{\"esito\":\"CONFERMA\",\"canale\":\"SPORTELLO\",\"iscrivi\":{\"turni\":[\"" + turno
            + "\"],\"soprannumero\":false,\"abbonamento\":null}}");
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return json(r);
    }

    private int postiTenuti(Scena s, String turno, LocalDate giorno) throws Exception {
        var r = s.segr().get("/api/lezioni/" + turno + "/iscritti?data=" + giorno);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return ((Number) json(r).get("postiTenuti")).intValue();
    }

    @Test
    void chiESiIscrittaDallaCampagnaENonTienePiuIlPostoSeSiRitira() throws Exception {
        var s = scena(1);
        String persona = persona(s.segr());
        String isc = iscrivi(s.segr(), s.turno(), persona, LocalDate.now().minusDays(30));
        String campagna = campagnaAperta(s);
        String richiesta = prepara(s, campagna, isc);
        LocalDate dopo = s.dal().plusDays(7);
        // la proposta in bozza tiene il posto: chi non è ancora iscritto lo vede come posto tenuto
        assertThat(postiTenuti(s, s.turno(), dopo)).isEqualTo(1);
        var d = iscriviDallaCampagna(s, richiesta, s.turno());
        assertThat(d).containsEntry("stato", "ISCRITTA");
        // iscritta: il posto è dell'iscrizione, non più tenuto (una persona, un posto)
        assertThat(postiTenuti(s, s.turno(), dopo)).isZero();
        // ritirata dalla scheda (ultimo giorno = primo giorno del periodo): il posto si libera, la proposta non lo tiene più
        var termina = s.segr().post("/api/iscrizioni/" + d.get("iscrizioneId") + "/termina", "{\"al\":\"" + s.dal() + "\"}");
        assertThat(termina.statusCode()).as(termina.body()).isIn(200, 204);
        assertThat(postiTenuti(s, s.turno(), dopo)).isZero();
        var posti = elenco(lista(s.segr().get("/api/campagne/" + campagna + "/posti?corsoId=" + s.corso())));
        var t = posti.stream().filter(x -> s.turno().equals(x.get("lezioneId"))).findFirst().orElseThrow();
        assertThat(t).containsEntry("posti", 1);
    }

    @Test
    void iscrivereDallaCampagnaConUnaIscrizioneFuturaSulloStessoTurnoNonVaInConflitto() throws Exception {
        var s = scena(5);
        String persona = persona(s.segr());
        String isc = iscrivi(s.segr(), s.turno(), persona, LocalDate.now().minusDays(30));
        String campagna = campagnaAperta(s);
        String richiesta = prepara(s, campagna, isc);
        // la provenienza finisce il giorno prima del periodo: la persona ha già un'iscrizione dello stesso turno dal 2° periodo
        String futura = iscrivi(s.segr(), s.turno(), persona, s.dal().plusDays(110));
        assertThat(futura).isNotNull();
        var d = iscriviDallaCampagna(s, richiesta, s.turno());
        assertThat(d).containsEntry("stato", "ISCRITTA");
        // l'iscrizione della campagna finisce con il periodo, prima di quella futura
        var iscritti = json(s.segr().get("/api/lezioni/" + s.turno() + "/iscritti?data=" + s.dal().plusDays(5)));
        assertThat(elenco(iscritti.get("iscritti"))).extracting(x -> x.get("personaId")).contains(persona);
        var dopoPeriodo = json(s.segr().get("/api/lezioni/" + s.turno() + "/iscritti?data=" + s.dal().plusDays(105)));
        assertThat(elenco(dopoPeriodo.get("iscritti"))).extracting(x -> x.get("personaId")).doesNotContain(persona);
    }

    @Test
    void unTurnoUsatoDalleRichiesteDiUnaCampagnaNonSiEliminaConUnMessaggioChiaro() throws Exception {
        var s = scena(5);
        String persona = persona(s.segr());
        String isc = iscrivi(s.segr(), s.turno(), persona, LocalDate.now().minusDays(30));
        String campagna = campagnaAperta(s);
        prepara(s, campagna, isc);
        // un turno non ancora iniziato (valido dal primo giorno del periodo), scelto in una risposta: finisce nelle preferenze
        String futuro = nuovoTurno(s.coord(), s.corso(), s.dal().getDayOfWeek().getValue(), 5, s.dal());
        String richiesta = (String) elenco(lista(s.coord().get("/api/campagne/" + campagna + "/richieste"))).getFirst().get("id");
        var risposta = s.segr().post("/api/campagne/richieste/" + richiesta + "/risposta", "{\"esito\":\"CONFERMA\",\"canale\":\"SPORTELLO\",\"turni\":[\"" + futuro + "\"]}");
        assertThat(risposta.statusCode()).as(risposta.body()).isEqualTo(200);
        var elimina = s.coord().delete("/api/lezioni/" + futuro);
        assertThat(elimina.statusCode()).as(elimina.body()).isEqualTo(409);
        String[] righe = String.valueOf(json(elimina).get("detail")).split("\n");
        assertThat(righe).hasSize(2);
        assertThat(righe[0]).startsWith("Non si può eliminare:").contains("campagna");
        // un turno senza richieste si elimina
        String libero = nuovoTurno(s.coord(), s.corso(), s.dal().getDayOfWeek().getValue(), 5, s.dal());
        assertThat(s.coord().delete("/api/lezioni/" + libero).statusCode()).isIn(200, 204);
    }
}
