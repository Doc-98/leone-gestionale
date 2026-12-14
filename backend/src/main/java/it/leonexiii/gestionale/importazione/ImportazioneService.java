package it.leonexiii.gestionale.importazione;

import it.leonexiii.gestionale.accessi.Braccialetti;
import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.societa.Societa;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Orchestratore dell'importazione guidata da CSV (ADR 0038): anteprima a secco ed esecuzione isolata per riga.
 */
@Service
class ImportazioneService {

    static final int MAX_RIGHE = 5000;

    enum StrategiaDuplicati { SALTA, COMPLETA_VUOTI }

    enum StatoRiga { NUOVO, AGGIORNA, SALTA, ERRORE }

    record RigaIngresso(int numeroRiga, Map<String, String> valori) {}

    record RichiestaImportazione(
        List<RigaIngresso> righe,
        Map<String, String> mappatura,
        String duplicati,
        UUID stagioneId
    ) {}

    record EsitoRiga(
        int numeroRiga,
        StatoRiga stato,
        String persona,
        String dettaglio,
        String errore,
        Map<String, String> valori
    ) {}

    record EsitoImportazione(
        boolean anteprima,
        int totaleRighe,
        int nuovi,
        int aggiornati,
        int saltati,
        int errori,
        int braccialetti,
        int certificati,
        int tesseramenti,
        int gruppi,
        List<EsitoRiga> righe
    ) {}

    private final Persone persone;
    private final Braccialetti braccialetti;
    private final Clienti clienti;
    private final Societa societa;
    private final ScritturaRigaImportazione scrittura;
    private final Clock orologio;

    ImportazioneService(Persone persone, Braccialetti braccialetti, Clienti clienti, Societa societa,
                        ScritturaRigaImportazione scrittura, Clock orologio) {
        this.persone = persone;
        this.braccialetti = braccialetti;
        this.clienti = clienti;
        this.societa = societa;
        this.scrittura = scrittura;
        this.orologio = orologio;
    }

    /** Anteprima a secco: valida tutto e calcola cosa succederebbe senza scrivere nulla nel database. */
    @Transactional(readOnly = true)
    EsitoImportazione anteprima(RichiestaImportazione in) {
        return elabora(in, true, null);
    }

    /** Esegue l'importazione riga per riga in transazioni isolate (una riga errata non blocca le altre). */
    EsitoImportazione esegui(RichiestaImportazione in, UUID operatoreId) {
        return elabora(in, false, operatoreId);
    }

    private EsitoImportazione elabora(RichiestaImportazione in, boolean soloAnteprima, UUID operatoreId) {
        if (in == null || in.righe() == null || in.righe().isEmpty()) {
            throw new IllegalArgumentException("Il file non contiene righe da importare.");
        }
        if (in.righe().size() > MAX_RIGHE) {
            throw new IllegalArgumentException("Troppe righe in un solo file (massimo " + MAX_RIGHE + "): dividilo in due file.");
        }
        Map<String, String> mappatura = validaMappatura(in.mappatura());
        StrategiaDuplicati strategia = leggiStrategia(in.duplicati());
        LocalDate oggi = LocalDate.now(orologio);
        Instant ora = orologio.instant();

        Optional<Societa.Stagione> stagioneOpt = in.stagioneId() != null
            ? societa.stagione(in.stagioneId())
            : societa.stagioneIl(oggi);
        if (in.stagioneId() != null && stagioneOpt.isEmpty()) {
            throw new IllegalArgumentException("La stagione scelta per i tesseramenti non esiste.");
        }
        Societa.Stagione stagione = stagioneOpt.orElse(null);

        Map<String, UUID> gruppiPerNome = clienti.gruppiAttiviPerNome();

        Map<String, Integer> cfVisti = new HashMap<>();
        Map<String, Integer> braccialettiVisti = new HashMap<>();
        Set<UUID> personeGiaElaborate = new HashSet<>();

        List<EsitoRiga> esiti = new ArrayList<>(in.righe().size());
        int nuovi = 0, aggiornati = 0, saltati = 0, errori = 0;
        int nBraccialetti = 0, nCertificati = 0, nTesseramenti = 0, nGruppi = 0;

        for (RigaIngresso riga : in.righe()) {
            Map<String, String> valori = riga.valori() == null ? Map.of() : riga.valori();
            Map<String, String> campi = estraiCampi(valori, mappatura);
            int num = riga.numeroRiga();

            try {
                Risoluzione r = risolviRiga(campi, strategia, oggi, stagione, gruppiPerNome, cfVisti, braccialettiVisti, personeGiaElaborate, num);
                if (r.stato() == StatoRiga.SALTA) {
                    saltati++;
                    esiti.add(new EsitoRiga(num, StatoRiga.SALTA, r.etichettaPersona(), r.dettaglio(), null, valori));
                    continue;
                }

                ScritturaRigaImportazione.DatiRigaValidati dati = r.dati();
                if (soloAnteprima) {
                    if (dati.nuova()) nuovi++; else aggiornati++;
                    if (r.braccialettoPrevisto()) nBraccialetti++;
                    if (r.certificatoPrevisto()) nCertificati++;
                    if (r.tesseramentoPrevisto()) nTesseramenti++;
                    if (r.gruppoPrevisto()) nGruppi++;
                    esiti.add(new EsitoRiga(num, dati.nuova() ? StatoRiga.NUOVO : StatoRiga.AGGIORNA,
                        r.etichettaPersona(), r.dettaglio(), null, valori));
                } else {
                    var scritto = scrittura.applica(dati, operatoreId, ora);
                    if (dati.nuova()) nuovi++; else aggiornati++;
                    if (scritto.braccialettoCreato()) nBraccialetti++;
                    if (scritto.certificatoCreato()) nCertificati++;
                    if (scritto.tesseramentoCreato()) nTesseramenti++;
                    if (scritto.gruppoCreato()) nGruppi++;
                    esiti.add(new EsitoRiga(num, dati.nuova() ? StatoRiga.NUOVO : StatoRiga.AGGIORNA,
                        r.etichettaPersona(), r.dettaglio(), null, valori));
                }

                if (dati.codiceFiscale() != null) cfVisti.putIfAbsent(dati.codiceFiscale(), num);
                if (dati.braccialettoNormalizzato() != null) braccialettiVisti.putIfAbsent(dati.braccialettoNormalizzato(), num);
                if (dati.personaEsistenteId() != null) personeGiaElaborate.add(dati.personaEsistenteId());
            } catch (IllegalArgumentException | Conflitto e) {
                errori++;
                String chi = etichettaGrezzza(campi);
                esiti.add(new EsitoRiga(num, StatoRiga.ERRORE, chi, null, e.getMessage(), valori));
            }
        }

        return new EsitoImportazione(
            soloAnteprima, in.righe().size(), nuovi, aggiornati, saltati, errori,
            nBraccialetti, nCertificati, nTesseramenti, nGruppi, esiti
        );
    }

    private record Risoluzione(
        StatoRiga stato,
        String etichettaPersona,
        String dettaglio,
        ScritturaRigaImportazione.DatiRigaValidati dati,
        boolean braccialettoPrevisto,
        boolean certificatoPrevisto,
        boolean tesseramentoPrevisto,
        boolean gruppoPrevisto
    ) {}

    private Risoluzione risolviRiga(
        Map<String, String> campi,
        StrategiaDuplicati strategia,
        LocalDate oggi,
        Societa.Stagione stagione,
        Map<String, UUID> gruppiPerNome,
        Map<String, Integer> cfVisti,
        Map<String, Integer> braccialettiVisti,
        Set<UUID> personeGiaElaborate,
        int num
    ) {
        String nome = pulisci(campi.get("nome"), 80, "Nome");
        String cognome = pulisci(campi.get("cognome"), 80, "Cognome");
        String cf = persone.normalizzaCodiceFiscale(campi.get("codiceFiscale"));
        LocalDate dataNascita = CampiImportazione.leggiData(campi.get("dataNascita"), "Data di nascita");
        if (dataNascita != null && dataNascita.isAfter(oggi)) {
            throw new IllegalArgumentException("La data di nascita è nel futuro.");
        }
        String sesso = CampiImportazione.leggiSesso(campi.get("sesso"));
        String luogoNascita = pulisci(campi.get("luogoNascita"), 80, "Luogo di nascita");
        String indirizzo = pulisci(campi.get("indirizzo"), 150, "Indirizzo");
        String cap = pulisci(campi.get("cap"), 10, "CAP");
        String citta = pulisci(campi.get("citta"), 80, "Città");
        String provincia = pulisci(campi.get("provincia"), 2, "Provincia");
        if (provincia != null) provincia = provincia.toUpperCase(Locale.ROOT);
        String nazione = pulisci(campi.get("nazione"), 60, "Nazione");
        String note = pulisci(campi.get("note"), 1000, "Note");
        String email = validaEmail(campi.get("email"));
        String telefono = validaTelefono(campi.get("telefono"));

        // Duplicato CF nello stesso file
        if (cf != null && cfVisti.containsKey(cf)) {
            int prima = cfVisti.get(cf);
            if (strategia == StrategiaDuplicati.SALTA) {
                return new Risoluzione(StatoRiga.SALTA, etichetta(cognome, nome, cf),
                    "Codice fiscale già presente alla riga " + prima + " del file: saltata.", null, false, false, false, false);
            }
            throw new Conflitto("Codice fiscale ripetuto nel file (già alla riga " + prima + "): unisci le due righe prima di importare.");
        }

        // Ricerca persona esistente (prima per CF, poi per nome+cognome+dataNascita se univoca)
        Persone.Anagrafica esistente = null;
        String motivoTrovata = null;
        if (cf != null) {
            esistente = persone.perCodiceFiscale(cf).orElse(null);
            if (esistente != null) motivoTrovata = "Codice Fiscale";
        }
        if (esistente == null && nome != null && cognome != null && dataNascita != null) {
            List<Persone.Anagrafica> uguali = persone.perNomeCognomeData(nome, cognome, dataNascita);
            if (uguali.size() == 1) {
                esistente = uguali.getFirst();
                motivoTrovata = "nome, cognome e data di nascita";
            } else if (uguali.size() > 1) {
                throw new Conflitto("Trovate più persone con lo stesso nome, cognome e data di nascita: indica il codice fiscale.");
            }
        }

        if (esistente != null && personeGiaElaborate.contains(esistente.id())) {
            if (strategia == StrategiaDuplicati.SALTA) {
                return new Risoluzione(StatoRiga.SALTA, esistente.cognome() + " " + esistente.nome(),
                    "Persona già elaborata in una riga precedente del file: saltata.", null, false, false, false, false);
            }
            throw new Conflitto("La stessa persona compare più volte nel file: unisci le righe prima di importare.");
        }

        if (esistente != null && strategia == StrategiaDuplicati.SALTA) {
            return new Risoluzione(StatoRiga.SALTA, esistente.cognome() + " " + esistente.nome(),
                "Già presente (trovata per " + motivoTrovata + "): saltata.", null, false, false, false, false);
        }

        if (esistente == null && (nome == null || cognome == null)) {
            throw new IllegalArgumentException("Indica sia nome sia cognome.");
        }

        // Validazione collegamenti (braccialetto, certificato, tesseramento, gruppo)
        String braccialettoGrezzo = campi.get("braccialetto");
        String braccialettoNorm = null;
        boolean braccialettoNuovo = false;
        if (braccialettoGrezzo != null && !braccialettoGrezzo.isBlank()) {
            braccialettoNorm = braccialetti.normalizzaValido(braccialettoGrezzo);
            if (braccialettiVisti.containsKey(braccialettoNorm)) {
                throw new Conflitto("Braccialetto " + braccialettoNorm + " già usato alla riga " + braccialettiVisti.get(braccialettoNorm) + " del file.");
            }
            var titolare = braccialetti.titolare(braccialettoNorm);
            if (titolare.isPresent() && titolare.get().attivo()) {
                if (esistente == null || !titolare.get().personaId().equals(esistente.id())) {
                    throw new Conflitto("Braccialetto " + braccialettoNorm + " già assegnato a un'altra persona.");
                }
                braccialettoNuovo = false;
            } else {
                braccialettoNuovo = true;
            }
        }

        LocalDate certScadenza = CampiImportazione.leggiData(campi.get("certificatoScadenza"), "Scadenza certificato");
        String certTipo = certScadenza != null ? CampiImportazione.leggiTipoCertificato(campi.get("certificatoTipo")) : null;
        boolean certNuovo = certScadenza != null;

        var tessEsito = CampiImportazione.leggiTesseramento(campi.get("tesseramento"), oggi);
        boolean tessNuovo = tessEsito.presente();
        if (tessNuovo && stagione == null) {
            throw new IllegalArgumentException("Nessuna stagione selezionata o in corso per registrare il tesseramento.");
        }

        UUID gruppoId = null;
        String gruppoNome = campi.get("gruppo");
        boolean gruppoNuovo = false;
        if (gruppoNome != null && !gruppoNome.isBlank()) {
            gruppoId = gruppiPerNome.get(gruppoNome.strip().toLowerCase(Locale.ROOT));
            if (gruppoId == null) {
                throw new IllegalArgumentException("Gruppo «" + gruppoNome.strip() + "» non trovato tra i gruppi attivi.");
            }
            gruppoNuovo = true;
        }

        // Controllo se per persona esistente qualcosa cambia davvero
        if (esistente != null) {
            var sit = clienti.situazione(esistente.id());
            if (certNuovo) {
                LocalDate sc = certScadenza;
                String tp = certTipo;
                boolean haGia = sit.certificati().stream().anyMatch(c -> tp.equals(c.tipo()) && sc.equals(c.scadenza()));
                if (haGia) certNuovo = false;
            }
            if (tessNuovo) {
                String st = stagione.nome();
                boolean haGia = sit.tesseramenti().stream().anyMatch(t -> st.equals(t.stagione()));
                if (haGia) tessNuovo = false;
            }
            if (gruppoNuovo) {
                UUID gId = gruppoId;
                boolean haGia = clienti.gruppiDi(esistente.id()).stream().anyMatch(g -> gId.equals(g.gruppoId()));
                if (haGia) gruppoNuovo = false;
            }
            boolean completaCampi =
                (esistente.dataNascita() == null && dataNascita != null)
                || (esistente.sesso() == null && sesso != null)
                || (esistente.luogoNascita() == null && luogoNascita != null)
                || (esistente.codiceFiscale() == null && cf != null)
                || (esistente.indirizzo() == null && indirizzo != null)
                || (esistente.cap() == null && cap != null)
                || (esistente.citta() == null && citta != null)
                || (esistente.provincia() == null && provincia != null)
                || (esistente.nazione() == null && nazione != null)
                || (esistente.note() == null && note != null)
                || (esistente.email() == null && email != null)
                || (esistente.telefono() == null && telefono != null);

            if (!completaCampi && !braccialettoNuovo && !certNuovo && !tessNuovo && !gruppoNuovo) {
                return new Risoluzione(StatoRiga.SALTA, esistente.cognome() + " " + esistente.nome(),
                    "Già presente e completa: niente da aggiungere.", null, false, false, false, false);
            }
        }

        String chi = esistente != null ? (esistente.cognome() + " " + esistente.nome()) : (cognome + " " + nome);
        String dettaglio = costruisciDettaglio(esistente == null, braccialettoNorm, braccialettoNuovo, certScadenza, certNuovo, stagione, tessNuovo, gruppoNome, gruppoNuovo);

        var dati = new ScritturaRigaImportazione.DatiRigaValidati(
            esistente == null,
            esistente == null ? null : esistente.id(),
            esistente,
            esistente == null ? nome : esistente.nome(),
            esistente == null ? cognome : esistente.cognome(),
            dataNascita, sesso, luogoNascita, cf, indirizzo, cap, citta, provincia, nazione, note, email, telefono,
            braccialettoNuovo ? braccialettoNorm : null,
            certNuovo ? certTipo : null,
            certNuovo ? certScadenza : null,
            tessNuovo, tessEsito.pagatoIl(), stagione,
            gruppoNuovo ? gruppoId : null
        );
        return new Risoluzione(esistente == null ? StatoRiga.NUOVO : StatoRiga.AGGIORNA,
            chi, dettaglio, dati, braccialettoNuovo, certNuovo, tessNuovo, gruppoNuovo);
    }

    private static String costruisciDettaglio(boolean nuovo, String br, boolean brNuovo, LocalDate cert, boolean certNuovo,
                                              Societa.Stagione st, boolean tessNuovo, String grp, boolean grpNuovo) {
        List<String> parti = new ArrayList<>();
        parti.add(nuovo ? "Nuovo cliente" : "Completa campi mancanti");
        if (brNuovo && br != null) parti.add("braccialetto " + br);
        if (certNuovo && cert != null) parti.add("certificato fino al " + cert);
        if (tessNuovo && st != null) parti.add("tesseramento " + st.nome());
        if (grpNuovo && grp != null) parti.add("gruppo «" + grp.strip() + "»");
        return String.join(" · ", parti);
    }

    private static Map<String, String> validaMappatura(Map<String, String> raw) {
        if (raw == null || raw.isEmpty()) throw new IllegalArgumentException("Abbina almeno le colonne Nome e Cognome (o Codice Fiscale).");
        Map<String, String> pulita = new HashMap<>();
        Set<String> campiUsati = new HashSet<>();
        for (var e : raw.entrySet()) {
            if (e.getKey() == null || e.getValue() == null || e.getValue().isBlank()) continue;
            String campo = e.getValue().strip();
            if (!CampiImportazione.CAMPI_AMMESSI.contains(campo)) {
                throw new IllegalArgumentException("Campo di destinazione non riconosciuto: " + campo);
            }
            if (!campiUsati.add(campo)) {
                throw new IllegalArgumentException("Il campo «" + campo + "» è abbinato a più colonne: scegline una sola.");
            }
            pulita.put(e.getKey(), campo);
        }
        boolean haNomeCognome = campiUsati.contains("nome") && campiUsati.contains("cognome");
        boolean haCf = campiUsati.contains("codiceFiscale");
        if (!haNomeCognome && !haCf) {
            throw new IllegalArgumentException("Abbina almeno Nome e Cognome, oppure Codice Fiscale per completare clienti esistenti.");
        }
        return pulita;
    }

    private static StrategiaDuplicati leggiStrategia(String raw) {
        if (raw == null || raw.isBlank()) return StrategiaDuplicati.SALTA;
        try {
            return StrategiaDuplicati.valueOf(raw.strip().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Strategia duplicati non valida: usa SALTA o COMPLETA_VUOTI.");
        }
    }

    private static Map<String, String> estraiCampi(Map<String, String> valori, Map<String, String> mappatura) {
        Map<String, String> out = new HashMap<>();
        for (var e : mappatura.entrySet()) {
            String v = valori.get(e.getKey());
            if (v != null && !v.isBlank()) out.put(e.getValue(), v.strip());
        }
        return out;
    }

    private static String pulisci(String s, int max, String etichetta) {
        if (s == null || s.isBlank()) return null;
        String t = s.strip();
        if (t.length() > max) throw new IllegalArgumentException(etichetta + " troppo lungo (massimo " + max + " caratteri).");
        return t;
    }

    private static String validaEmail(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String e = raw.strip();
        if (e.length() > 200 || !e.matches("[^@\\s]+@[^@\\s]+\\.[^@\\s]+")) {
            throw new IllegalArgumentException("Email non valida («" + e + "»).");
        }
        return e;
    }

    private static String validaTelefono(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String t = raw.strip();
        if (t.length() > 40 || !t.matches("[0-9+ ./()-]{5,40}")) {
            throw new IllegalArgumentException("Telefono non valido («" + t + "»).");
        }
        return t;
    }

    private static String etichettaGrezzza(Map<String, String> campi) {
        return etichetta(campi.get("cognome"), campi.get("nome"), campi.get("codiceFiscale"));
    }

    private static String etichetta(String cognome, String nome, String cf) {
        String nc = ((cognome == null ? "" : cognome.strip()) + " " + (nome == null ? "" : nome.strip())).strip();
        if (!nc.isEmpty()) return nc;
        return cf != null && !cf.isBlank() ? cf.strip() : "(senza nome)";
    }
}
