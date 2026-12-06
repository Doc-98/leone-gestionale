package it.leonexiii.gestionale.clienti;

import it.leonexiii.gestionale.identita.Autorizzazioni;
import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import it.leonexiii.gestionale.listino.Listino;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * API pubblica del modulo per le campagne di iscrizione (ADR 0026): vendere un abbonamento dal listino e recedere,
 * con le stesse regole della scheda cliente (importo proposto con i gruppi, motivo se cambia, rate, rimborso secondo la
 * regola «Recesso» della stagione).
 *
 * È una facciata su {@code SchedaClientiService}. Vendere e recedere chiedono l'impianto del corso e il permesso
 * «Iscrizioni» in quell'impianto (ADR 0026, §10) oppure «Clienti»; cambiare l'importo proposto richiede inoltre «Cambiare
 * l'importo proposto» e il motivo. Proporre e leggere il rimborso non controllano permessi: li controlla il modulo che le usa.
 *
 * Il recesso applica solo la regola «Recesso» della stagione: correggere il rimborso proposto non è ancora previsto (fase 1).
 * Se un metodo lancia un'eccezione la transazione del chiamante è già segnata da annullare: chi la intercetta e prosegue
 * riceve poi {@code UnexpectedRollbackException} al commit.
 */
@Service
public class AbbonamentiListino {

    /**
     * Una vendita dal listino. {@code importo} solo se diverso dal proposto (con {@code motivoImporto}); {@code corsoId} solo
     * se l'offerta vale per più corsi; {@code volteASettimana} per i corsi; {@code al} se diverso dalla fine proposta.
     * {@code importoProposto}: l'importo che il chiamante propone al posto di quello del listino (es. in proporzione ai mesi di
     * un periodo): la scheda lo tratta come il proposto, quindi senza permessi in più; un importo diverso da questo vuole
     * «Cambiare l'importo proposto» e il motivo, come sempre. Null = il proposto del listino.
     */
    public record Vendita(UUID offertaId, UUID corsoId, Integer volteASettimana, LocalDate dal, LocalDate al, BigDecimal importo,
                          String motivoImporto, String note, BigDecimal importoProposto) {
        /** Una vendita all'importo proposto dal listino. */
        public Vendita(UUID offertaId, UUID corsoId, Integer volteASettimana, LocalDate dal, LocalDate al, BigDecimal importo,
                       String motivoImporto, String note) {
            this(offertaId, corsoId, volteASettimana, dal, al, importo, motivoImporto, note, null);
        }
    }

    /** Quanto non è più dovuto (rate annullate) e il rimborso accreditato, se c'è. */
    public record EsitoRecesso(BigDecimal annullato, Listino.Rimborso rimborso) {}

    private final SchedaClientiService schede;
    private final Autorizzazioni autorizzazioni;

    AbbonamentiListino(SchedaClientiService schede, Autorizzazioni autorizzazioni) {
        this.schede = schede;
        this.autorizzazioni = autorizzazioni;
    }

    private void richiedi(Utente u, UUID impiantoId) {
        if (!autorizzazioni.puo(u, Permesso.ISCRIZIONI, impiantoId) && !autorizzazioni.puo(u, Permesso.CLIENTI))
            throw new AccessDeniedException("Non puoi vendere né recedere: ti manca il permesso «Iscrizioni» (o «Clienti»).\nChiedi a chi gestisce i ruoli: può dartelo.");
    }

    /** L'importo proposto dal listino per la persona (con i suoi gruppi verificati) e l'inizio, con le rate. */
    @Transactional(readOnly = true)
    public Listino.Proposta proponi(UUID personaId, UUID offertaId, Integer volteASettimana, LocalDate dal) {
        return schede.proposta(personaId, offertaId, volteASettimana, dal);
    }

    /** Vende l'abbonamento (o il carnet) dal listino e addebita l'importo, a rate se il listino le prevede: l'id dell'abbonamento. */
    @Transactional
    public UUID vendi(Utente u, UUID impiantoId, UUID personaId, Vendita v) {
        richiedi(u, impiantoId);
        if (v.offertaId() == null) throw new IllegalArgumentException("Non si può vendere: manca l'offerta del listino.\nScegli l'offerta: poi vendi di nuovo.");
        return schede.nuovoAbbonamento(u, personaId, new SchedaClientiService.NuovoAbbonamento(null, v.corsoId(), v.volteASettimana(), null, v.dal(),
            v.al(), v.importo(), v.note(), v.offertaId(), v.motivoImporto()), v.importoProposto());
    }

    /** Il rimborso proposto se si recede in quella data (oggi se manca); vuoto se l'abbonamento non viene dal listino o la regola è spenta. */
    @Transactional(readOnly = true)
    public Optional<Listino.Rimborso> rimborsoProposto(UUID abbonamentoId, LocalDate data) {
        return schede.recesso(abbonamentoId, data);
    }

    /**
     * Il recesso: l'abbonamento finisce all'{@code ultimoGiorno} (oggi se manca), le rate non pagate non sono più dovute e il
     * rimborso della regola va dove dice la regola; {@code rimborso} (BORSELLINO o DENARO) solo se la regola lascia scegliere.
     */
    @Transactional
    public EsitoRecesso recedi(Utente u, UUID impiantoId, UUID abbonamentoId, LocalDate ultimoGiorno, String rimborso) {
        richiedi(u, impiantoId);
        var e = schede.terminaAbbonamento(u, abbonamentoId, new SchedaClientiService.Termine(ultimoGiorno, true, rimborso));
        return new EsitoRecesso(e.annullato(), e.rimborso());
    }
}
