package it.leonexiii.gestionale.societa;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.UUID;

/** Un periodo della stagione (es. «1° periodo», da settembre a gennaio): ADR 0026, §2. */
@Entity
@Table(name = "periodo")
class PeriodoStagione {

    @Id
    private UUID id;
    @Column(name = "stagione_id", nullable = false)
    private UUID stagioneId;
    @Column(nullable = false)
    private String nome;
    @Column(nullable = false)
    private LocalDate dal;
    @Column(nullable = false)
    private LocalDate al;

    protected PeriodoStagione() {}

    PeriodoStagione(UUID stagioneId) {
        this.id = UUID.randomUUID();
        this.stagioneId = stagioneId;
    }

    void modifica(String nome, LocalDate dal, LocalDate al) {
        this.nome = nome;
        this.dal = dal;
        this.al = al;
    }

    void nome(String nome) { this.nome = nome; }

    Societa.Periodo dto() { return new Societa.Periodo(id, stagioneId, nome, dal, al); }

    UUID getId() { return id; }
    UUID getStagioneId() { return stagioneId; }
    LocalDate getDal() { return dal; }
    LocalDate getAl() { return al; }
}
