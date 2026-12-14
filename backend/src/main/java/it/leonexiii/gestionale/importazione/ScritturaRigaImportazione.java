package it.leonexiii.gestionale.importazione;

import it.leonexiii.gestionale.accessi.Braccialetti;
import it.leonexiii.gestionale.clienti.Clienti;
import it.leonexiii.gestionale.identita.Persone;
import it.leonexiii.gestionale.societa.Societa;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Esegue la scrittura atomica di una singola riga validata in una transazione isolata ({@code REQUIRES_NEW}),
 * così un errore su una riga non annulla le righe valide dello stesso file (ADR 0038).
 */
@Service
class ScritturaRigaImportazione {

    record DatiRigaValidati(
        boolean nuova,
        UUID personaEsistenteId,
        Persone.Anagrafica esistente,
        String nome,
        String cognome,
        LocalDate dataNascita,
        String sesso,
        String luogoNascita,
        String codiceFiscale,
        String indirizzo,
        String cap,
        String citta,
        String provincia,
        String nazione,
        String note,
        String email,
        String telefono,
        String braccialettoNormalizzato,
        String certificatoTipo,
        LocalDate certificatoScadenza,
        boolean registraTesseramento,
        LocalDate tesseramentoPagatoIl,
        Societa.Stagione stagione,
        UUID gruppoId
    ) {}

    record EsitoScrittura(boolean braccialettoCreato, boolean certificatoCreato, boolean tesseramentoCreato, boolean gruppoCreato) {}

    private final Persone persone;
    private final Braccialetti braccialetti;
    private final Clienti clienti;

    ScritturaRigaImportazione(Persone persone, Braccialetti braccialetti, Clienti clienti) {
        this.persone = persone;
        this.braccialetti = braccialetti;
        this.clienti = clienti;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    EsitoScrittura applica(DatiRigaValidati d, UUID operatoreId, Instant ora) {
        UUID personaId;
        if (d.nuova()) {
            var creata = persone.crea(d.nome(), d.cognome(), d.dataNascita());
            personaId = creata.id();
            persone.aggiornaAnagrafica(personaId, new Persone.ModificaAnagrafica(
                d.nome(), d.cognome(), d.dataNascita(), d.sesso(), d.luogoNascita(), d.codiceFiscale(),
                d.indirizzo(), d.cap(), d.citta(), d.provincia(), d.nazione(), d.note()
            ));
            if (d.email() != null || d.telefono() != null) {
                persone.aggiornaContatti(personaId, d.email(), d.telefono());
            }
        } else {
            personaId = d.personaEsistenteId();
            Persone.Anagrafica e = d.esistente();
            boolean cambiaAnagrafica =
                (e.dataNascita() == null && d.dataNascita() != null)
                || (e.sesso() == null && d.sesso() != null)
                || (e.luogoNascita() == null && d.luogoNascita() != null)
                || (e.codiceFiscale() == null && d.codiceFiscale() != null)
                || (e.indirizzo() == null && d.indirizzo() != null)
                || (e.cap() == null && d.cap() != null)
                || (e.citta() == null && d.citta() != null)
                || (e.provincia() == null && d.provincia() != null)
                || (e.nazione() == null && d.nazione() != null)
                || (e.note() == null && d.note() != null);
            if (cambiaAnagrafica) {
                persone.aggiornaAnagrafica(personaId, new Persone.ModificaAnagrafica(
                    e.nome(),
                    e.cognome(),
                    e.dataNascita() != null ? e.dataNascita() : d.dataNascita(),
                    e.sesso() != null ? e.sesso() : d.sesso(),
                    e.luogoNascita() != null ? e.luogoNascita() : d.luogoNascita(),
                    e.codiceFiscale() != null ? e.codiceFiscale() : d.codiceFiscale(),
                    e.indirizzo() != null ? e.indirizzo() : d.indirizzo(),
                    e.cap() != null ? e.cap() : d.cap(),
                    e.citta() != null ? e.citta() : d.citta(),
                    e.provincia() != null ? e.provincia() : d.provincia(),
                    e.nazione() != null ? e.nazione() : d.nazione(),
                    e.note() != null ? e.note() : d.note()
                ));
            }
            boolean cambiaContatti = (e.email() == null && d.email() != null) || (e.telefono() == null && d.telefono() != null);
            if (cambiaContatti) {
                persone.aggiornaContatti(
                    personaId,
                    e.email() != null ? e.email() : d.email(),
                    e.telefono() != null ? e.telefono() : d.telefono()
                );
            }
        }

        boolean br = d.braccialettoNormalizzato() != null
            && braccialetti.assegnaImportato(personaId, d.braccialettoNormalizzato(), ora);
        boolean cert = d.certificatoScadenza() != null
            && clienti.registraCertificatoImportato(personaId, d.certificatoTipo(), d.certificatoScadenza(), operatoreId);
        boolean tess = d.registraTesseramento() && d.stagione() != null
            && clienti.registraTesseramentoImportato(
                personaId, d.stagione().nome(), d.stagione().dal(), d.stagione().al(),
                d.stagione().quota(), d.tesseramentoPagatoIl(), operatoreId);
        boolean grp = d.gruppoId() != null && clienti.aggiungiAGruppoImportato(personaId, d.gruppoId());

        return new EsitoScrittura(br, cert, tess, grp);
    }
}
