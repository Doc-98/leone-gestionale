package it.leonexiii.gestionale.notifiche;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** Un avviso letto da un account (per account, non per persona). Si scrive solo con SQL (inserimento idempotente). */
@Entity
@Table(name = "avviso_staff_lettura")
class LetturaAvviso {

    @Embeddable
    static class Chiave implements Serializable {
        @Column(name = "avviso_id")
        UUID avvisoId;
        @Column(name = "account_id")
        UUID accountId;

        protected Chiave() {}

        @Override public boolean equals(Object o) {
            return o instanceof Chiave c && Objects.equals(avvisoId, c.avvisoId) && Objects.equals(accountId, c.accountId);
        }

        @Override public int hashCode() { return Objects.hash(avvisoId, accountId); }
    }

    @EmbeddedId
    private Chiave id;
    @Column(name = "letto_il", nullable = false)
    private Instant lettoIl;

    protected LetturaAvviso() {}
}
