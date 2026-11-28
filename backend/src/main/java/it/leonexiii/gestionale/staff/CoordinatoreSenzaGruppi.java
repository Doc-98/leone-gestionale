package it.leonexiii.gestionale.staff;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;

/**
 * Una persona che in un impianto ha smesso di coordinare l'ultima mansione: lì non vede nessuna ora dello staff, finché
 * non torna coordinatore di qualche mansione (ADR 0022).
 */
@Entity
@Table(name = "coordinatore_senza_gruppi")
@IdClass(CoordinatoreSenzaGruppi.Chiave.class)
class CoordinatoreSenzaGruppi {

    record Chiave(UUID impiantoId, UUID personaId) implements Serializable {}

    @Id
    @Column(name = "impianto_id")
    private UUID impiantoId;

    @Id
    @Column(name = "persona_id")
    private UUID personaId;

    @Column(nullable = false, insertable = false, updatable = false)
    private Instant dal;

    protected CoordinatoreSenzaGruppi() {}

    CoordinatoreSenzaGruppi(UUID impiantoId, UUID personaId) {
        this.impiantoId = impiantoId;
        this.personaId = personaId;
    }

    UUID getImpiantoId() { return impiantoId; }
    UUID getPersonaId() { return personaId; }
}
