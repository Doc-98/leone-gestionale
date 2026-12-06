package it.leonexiii.gestionale.campagne;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/** Una categoria della graduatoria nelle impostazioni della società (ADR 0026, §5): da qui si copiano nelle campagne nuove. */
@Entity
@Table(name = "criterio_predefinito")
class CriterioPredefinito {

    @Id
    private UUID id;
    @Column(nullable = false)
    private int posizione;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TipoCriterio tipo;
    @Column(name = "gruppo_id")
    private UUID gruppoId;
    @Column(name = "gruppo_nome")
    private String gruppoNome;

    protected CriterioPredefinito() {}

    CriterioPredefinito(int posizione, TipoCriterio tipo, UUID gruppoId, String gruppoNome) {
        this.id = UUID.randomUUID();
        this.posizione = posizione;
        this.tipo = tipo;
        this.gruppoId = gruppoId;
        this.gruppoNome = gruppoNome;
    }

    int getPosizione() { return posizione; }
    TipoCriterio getTipo() { return tipo; }
    UUID getGruppoId() { return gruppoId; }
    String getGruppoNome() { return gruppoNome; }
}
