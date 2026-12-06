package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.societa.Societa;
import it.leonexiii.gestionale.societa.UsiPeriodo;
import it.leonexiii.gestionale.societa.UsiStagione;
import java.util.List;
import java.util.UUID;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/** Ciò che le campagne usano della società: una campagna usa la stagione (storico) e, se c'è, il periodo (ADR 0029). */
@Component
@Order(40)
class UsiCampagne implements UsiStagione, UsiPeriodo {

    private final CampagnaRepository campagne;

    UsiCampagne(CampagnaRepository campagne) {
        this.campagne = campagne;
    }

    @Override
    public List<Uso> usi(Societa.Stagione stagione) {
        long n = campagne.countByStagioneId(stagione.id());
        return n == 0 ? List.of() : List.of(new Uso(n == 1 ? "1 campagna di iscrizione" : n + " campagne di iscrizione", true));
    }

    @Override
    public int campagne(UUID periodoId) {
        return (int) campagne.countByPeriodoId(periodoId);
    }

    @Override
    public int campagneAperteOChiuse(UUID periodoId) {
        return (int) campagne.countByPeriodoIdAndStatoNot(periodoId, StatoCampagna.BOZZA);
    }
}
