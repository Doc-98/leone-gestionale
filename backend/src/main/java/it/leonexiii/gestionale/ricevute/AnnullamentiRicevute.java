package it.leonexiii.gestionale.ricevute;

import it.leonexiii.gestionale.annullamenti.FonteAnnullamenti;
import it.leonexiii.gestionale.annullamenti.RigaAnnullo;
import it.leonexiii.gestionale.annullamenti.TipoAnnullo;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Le ricevute annullate, per l'elenco «Annullamenti» (ADR 0031). Una annullata col suo pagamento cita il pagamento come causa. */
@Component
class AnnullamentiRicevute implements FonteAnnullamenti {

    private final RicevutaRepository ricevute;

    AnnullamentiRicevute(RicevutaRepository ricevute) {
        this.ricevute = ricevute;
    }

    @Override
    @Transactional(readOnly = true)
    public List<RigaAnnullo> righe(Instant dal, Instant al) {
        return ricevute.findByAnnullataIlGreaterThanEqualAndAnnullataIlLessThan(dal, al).stream()
            .map(r -> new RigaAnnullo(r.getId(), r.getAnnullataIl(), r.getAnnullataDa(), TipoAnnullo.RICEVUTA, "Ricevuta " + r.getNumeroTesto(), r.getTotale(),
                r.getIntestatario().id(), r.getMotivoVoce(), r.getMotivoAnnullamento(), r.isAnnulloAutomatico(),
                r.isAnnulloAutomatico() ? r.getPagamentoId() : null, null)).toList();
    }
}
