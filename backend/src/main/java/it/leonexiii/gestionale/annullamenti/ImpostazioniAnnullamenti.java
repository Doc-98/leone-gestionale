package it.leonexiii.gestionale.annullamenti;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Le scelte della società sugli annullamenti (una riga sola): fino a quando si può annullare un pagamento. */
@Entity
@Table(name = "impostazioni_annullamenti")
class ImpostazioniAnnullamenti {

    @Id
    private short id;
    @Column(name = "limite_pagamenti", nullable = false)
    private String limitePagamenti;

    protected ImpostazioniAnnullamenti() {}

    MotiviAnnullamento.Limite getLimite() { return MotiviAnnullamento.Limite.valueOf(limitePagamenti); }

    void setLimite(MotiviAnnullamento.Limite limite) { this.limitePagamenti = limite.name(); }
}
