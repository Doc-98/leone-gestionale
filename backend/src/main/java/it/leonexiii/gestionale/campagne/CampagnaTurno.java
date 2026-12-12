package it.leonexiii.gestionale.campagne;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;

/**
 * I posti della campagna in un turno (ADR 0026, §7b): il limite che la campagna usa per quel turno al posto dei posti del turno.
 * I posti del turno meno questo limite sono i «tenuti per i passaggi». Nessuna riga = la campagna usa i posti del turno.
 */
@Entity
@Table(name = "campagna_turno")
class CampagnaTurno {

    @Embeddable
    record Chiave(@Column(name = "campagna_id") UUID campagnaId, @Column(name = "lezione_id") UUID lezioneId) implements Serializable {}

    @EmbeddedId
    private Chiave chiave;
    @Column(nullable = false)
    private int posti;
    @Column(name = "cambiato_da")
    private UUID cambiatoDa;
    @Column(name = "cambiato_il", nullable = false)
    private Instant cambiatoIl;

    protected CampagnaTurno() {}

    CampagnaTurno(UUID campagnaId, UUID lezioneId, int posti, UUID da, Instant ora) {
        this.chiave = new Chiave(campagnaId, lezioneId);
        cambia(posti, da, ora);
    }

    void cambia(int posti, UUID da, Instant ora) {
        this.posti = posti;
        this.cambiatoDa = da;
        this.cambiatoIl = ora;
    }

    UUID getCampagnaId() { return chiave.campagnaId(); }
    UUID getLezioneId() { return chiave.lezioneId(); }
    int getPosti() { return posti; }
}
