package it.leonexiii.gestionale.campagne;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/** Una categoria della graduatoria di una campagna: la copia di quelle della società alla creazione (ADR 0026, §5). */
@Entity
@Table(name = "criterio_graduatoria")
class CriterioGraduatoria {

    @Id
    private UUID id;
    @Column(name = "campagna_id", nullable = false)
    private UUID campagnaId;
    @Column(nullable = false)
    private int posizione;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TipoCriterio tipo;
    @Column(name = "gruppo_id")
    private UUID gruppoId;
    @Column(name = "gruppo_nome")
    private String gruppoNome;

    protected CriterioGraduatoria() {}

    CriterioGraduatoria(UUID campagnaId, CriterioPredefinito c) {
        this.id = UUID.randomUUID();
        this.campagnaId = campagnaId;
        this.posizione = c.getPosizione();
        this.tipo = c.getTipo();
        this.gruppoId = c.getGruppoId();
        this.gruppoNome = c.getGruppoNome();
    }

    UUID getCampagnaId() { return campagnaId; }
    int getPosizione() { return posizione; }
    TipoCriterio getTipo() { return tipo; }
    UUID getGruppoId() { return gruppoId; }
    String getGruppoNome() { return gruppoNome; }
}
