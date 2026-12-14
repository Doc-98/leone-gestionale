package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** Importazione guidata da CSV (ADR 0038): permessi, modello, anteprima a secco, esecuzione e duplicati. */
class ImportazioneTest extends ProvaApi {

    @Test
    void permessiModelloAnteprimaEsecuzioneEDuplicati() throws Exception {
        var admin = come("admin@demo.leone", "demo1234");
        var segreteria = come("segreteria@demo.leone", "demo1234");

        // Solo chi ha IMPOSTAZIONI può usare l'importazione
        assertThat(segreteria.get("/api/importazione/modello").statusCode()).isEqualTo(403);
        assertThat(segreteria.post("/api/importazione/anteprima", "{}").statusCode()).isEqualTo(403);

        // Modello CSV Excel italiano
        var mod = admin.get("/api/importazione/modello");
        assertThat(mod.statusCode()).isEqualTo(200);
        assertThat(mod.headers().firstValue("Content-Disposition").orElse("")).contains("importazione-modello-").contains(".csv");
        assertThat(mod.body()).startsWith("\uFEFFCognome;Nome;Codice Fiscale;");

        // Anteprima a secco: 2 righe valide + 1 riga con errore (senza cognome)
        String cf1 = "PRVMRC85A01F205W";
        String cf2 = "SMPELN90B42F205I"; // calcoliamolo valido? Usiamo un CF senza bisogno se vogliamo, oppure verifichiamo:
        // Usiamo solo cf1 (verificato) sulla riga 2 e nessun CF sulla riga 3 (con nome+cognome+data) per testare entrambi i criteri!
        String corpoAnteprima = """
            {
              "mappatura": {
                "Cognome": "cognome",
                "Nome": "nome",
                "CF": "codiceFiscale",
                "Nascita": "dataNascita",
                "Email": "email",
                "Badge": "braccialetto",
                "ScadCert": "certificatoScadenza",
                "Tess": "tesseramento"
              },
              "duplicati": "SALTA",
              "righe": [
                { "numeroRiga": 2, "valori": { "Cognome": "ImportProva", "Nome": "Marco", "CF": "%s", "Nascita": "01/01/1985", "Email": "marco.import@esempio.test", "Badge": "0983503556", "ScadCert": "30/06/2027", "Tess": "SI" } },
                { "numeroRiga": 3, "valori": { "Cognome": "ImportSeconda", "Nome": "Elena", "Nascita": "1990-02-10" } },
                { "numeroRiga": 4, "valori": { "Cognome": "", "Nome": "SenzaCognome" } }
              ]
            }
            """.formatted(cf1);

        var ant = admin.post("/api/importazione/anteprima", corpoAnteprima);
        assertThat(ant.statusCode()).as(ant.body()).isEqualTo(200);
        var jAnt = json(ant);
        assertThat(jAnt.get("anteprima")).isEqualTo(true);
        assertThat(jAnt.get("nuovi")).isEqualTo(2);
        assertThat(jAnt.get("errori")).isEqualTo(1);
        assertThat(jAnt.get("braccialetti")).isEqualTo(1);
        assertThat(jAnt.get("certificati")).isEqualTo(1);
        assertThat(jAnt.get("tesseramenti")).isEqualTo(1);

        // Anteprima non ha scritto nulla nel DB
        assertThat(admin.get("/api/persone?q=ImportProva").body()).doesNotContain("ImportProva");

        // Esecuzione reale: crea i 2 clienti validi e isola la riga 4
        var es = admin.post("/api/importazione/esegui", corpoAnteprima);
        assertThat(es.statusCode()).as(es.body()).isEqualTo(200);
        var jEs = json(es);
        assertThat(jEs.get("anteprima")).isEqualTo(false);
        assertThat(jEs.get("nuovi")).isEqualTo(2);
        assertThat(jEs.get("errori")).isEqualTo(1);
        assertThat(jEs.get("braccialetti")).isEqualTo(1);
        assertThat(jEs.get("certificati")).isEqualTo(1);
        assertThat(jEs.get("tesseramenti")).isEqualTo(1);

        // Il braccialetto decimale 0983503556 è stato normalizzato in 3A9F12C4
        var chi = admin.get("/api/accessi/braccialetti?codice=3A9F12C4");
        assertThat(chi.statusCode()).isEqualTo(200);
        String personaIdDaBraccialetto = (String) json(chi).get("personaId");
        assertThat(personaIdDaBraccialetto).isNotBlank();

        // Seconda passata con SALTA: chi esiste già viene saltato
        var salta = admin.post("/api/importazione/esegui", corpoAnteprima);
        assertThat(salta.statusCode()).isEqualTo(200);
        assertThat(json(salta).get("saltati")).isEqualTo(2);
        assertThat(json(salta).get("nuovi")).isEqualTo(0);

        // Passata con COMPLETA_VUOTI solo per CF: aggiunge telefono e città, NON sovrascrive l'email esistente
        String corpoCompleta = """
            {
              "mappatura": { "CF": "codiceFiscale", "Email": "email", "Tel": "telefono", "Citta": "citta" },
              "duplicati": "COMPLETA_VUOTI",
              "righe": [
                { "numeroRiga": 2, "valori": { "CF": "%s", "Email": "nuova.diversa@esempio.test", "Tel": "3339998877", "Citta": "Milano" } }
              ]
            }
            """.formatted(cf1);
        var comp = admin.post("/api/importazione/esegui", corpoCompleta);
        assertThat(comp.statusCode()).as(comp.body()).isEqualTo(200);
        assertThat(json(comp).get("aggiornati")).isEqualTo(1);

        // Verifica scheda: email originale intatta, telefono e città compilati
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> trovati = (List<Map<String, Object>>) new com.fasterxml.jackson.databind.ObjectMapper()
            .readValue(admin.get("/api/persone?q=ImportProva").body(), List.class);
        String personaId = (String) trovati.getFirst().get("id");
        String scheda = admin.get("/api/clienti/" + personaId).body();
        assertThat(scheda).contains("marco.import@esempio.test")
            .doesNotContain("nuova.diversa@esempio.test")
            .contains("3339998877")
            .contains("Milano");
    }
}
