package it.leonexiii.gestionale.cassa;

import it.leonexiii.gestionale.pagamenti.ChiusureCassa;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Dice ai pagamenti se un movimento sta già dentro una chiusura di cassa (ADR 0031). */
@Component
class ChiusureDellaCassa implements ChiusureCassa {

    private final CassaService cassa;

    ChiusureDellaCassa(CassaService cassa) {
        this.cassa = cassa;
    }

    @Override
    public java.util.Set<Integer> inChiusura(java.util.List<Movimento> movimenti) {
        return cassa.inChiusura(movimenti);
    }

    @Override
    public void bloccaCasse(java.util.Collection<UUID> casseCoinvolte) {
        cassa.bloccaCasse(casseCoinvolte);
    }

    @Override
    public boolean inUnaChiusura(UUID cassaId, Instant registratoIl) {
        return cassa.inUnaChiusura(cassaId, registratoIl);
    }
}
