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
 * Il recesso applica la regola «Recesso» della stagione; chi ha «Cambiare l'importo proposto» può correggere il rimborso con una nota
 * (fase 4). L'acconto (ADR 0026, fase 4) fa della prima rata una somma da pagare per confermare il posto.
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
     * {@code acconto} e {@code accontoScadenza}: con l'acconto la rata 1 è l'acconto (al massimo il totale) con quella scadenza
     * (oggi se è già passata) e le altre rate seguono la regola «Rate» sul residuo (vedi {@link Listino#rate}); null = come sempre.
     */
    public record Vendita(UUID offertaId, UUID corsoId, Integer volteASettimana, LocalDate dal, LocalDate al, BigDecimal importo,
                          String motivoImporto, String note, BigDecimal importoProposto, BigDecimal acconto, LocalDate accontoScadenza) {
        /** Una vendita senza acconto. */
        public Vendita(UUID offertaId, UUID corsoId, Integer volteASettimana, LocalDate dal, LocalDate al, BigDecimal importo,
                       String motivoImporto, String note, BigDecimal importoProposto) {
            this(offertaId, corsoId, volteASettimana, dal, al, importo, motivoImporto, note, importoProposto, null, null);
        }

        /** Una vendita all'importo proposto dal listino. */
        public Vendita(UUID offertaId, UUID corsoId, Integer volteASettimana, LocalDate dal, LocalDate al, BigDecimal importo,
                       String motivoImporto, String note) {
            this(offertaId, corsoId, volteASettimana, dal, al, importo, motivoImporto, note, null, null, null);
        }
    }

    /**
     * Il recesso. {@code giornoRegola}: il giorno a cui si applica la regola «Recesso» (il giorno della rinuncia; se manca, l'ultimo
     * giorno, e se mancano entrambi oggi). {@code ultimoGiorno}: l'ultimo giorno di validità; può essere il giorno prima dell'inizio
     * (rinuncia prima di cominciare: zero giorni). {@code importo}: null = il rimborso proposto; un importo diverso richiede
     * «Cambiare l'importo proposto», la {@code nota} (1–300) e che stia tra 0 e il pagato. {@code modo}: BORSELLINO o DENARO, solo se
     * la regola lascia scegliere (A_SCELTA) e c'è qualcosa da rimborsare.
     */
    public record Recesso(LocalDate giornoRegola, LocalDate ultimoGiorno, BigDecimal importo, String nota, String modo) {}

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
            v.al(), v.importo(), v.note(), v.offertaId(), v.motivoImporto()), v.importoProposto(), v.acconto(), v.accontoScadenza());
    }

    /** Il rimborso proposto se si recede in quella data (oggi se manca); vuoto se l'abbonamento non viene dal listino o la regola è spenta. */
    @Transactional(readOnly = true)
    public Optional<Listino.Rimborso> rimborsoProposto(UUID abbonamentoId, LocalDate data) {
        return schede.recesso(abbonamentoId, data);
    }

    /** Quanto è stato pagato davvero sull'abbonamento (la base del rimborso del recesso). */
    @Transactional(readOnly = true)
    public BigDecimal pagatoDi(UUID abbonamentoId) {
        return schede.pagatoDi(abbonamentoId);
    }

    /** Il primo giorno di validità dell'abbonamento. */
    @Transactional(readOnly = true)
    public LocalDate inizioDi(UUID abbonamentoId) {
        return schede.inizioDi(abbonamentoId);
    }

    /**
     * Il recesso: l'abbonamento finisce all'ultimo giorno (anche il giorno prima dell'inizio), le rate non pagate non sono più
     * dovute e il rimborso va dove dice la regola (vedi {@link Recesso} per l'importo corretto e la scelta del modo).
     */
    @Transactional
    public EsitoRecesso recedi(Utente u, UUID impiantoId, UUID abbonamentoId, Recesso r) {
        richiedi(u, impiantoId);
        var e = schede.recedi(u, abbonamentoId, r == null ? new Recesso(null, null, null, null, null) : r);
        return new EsitoRecesso(e.annullato(), e.rimborso());
    }

    /**
     * Annullo automatico, senza utente né permesso: l'abbonamento è segnato annullato a catena con la voce di sistema «Acconto non
     * pagato» e il {@code testo} (es. «Proposta scaduta il 12/09/2100»), e i suoi addebiti non pagati si annullano con lui (ADR 0031).
     * Con pagamenti registrati no (409): lo decide chi lo chiama, che non lo usa se l'acconto è pagato in parte.
     */
    @Transactional
    public void annullaDalGestionale(UUID abbonamentoId, String testo) {
        schede.annullaDalGestionale(abbonamentoId, testo);
    }
}
