package it.leonexiii.gestionale.campagne;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Un passaggio di stato o un avviso nello storico di una richiesta, anche «per conto della famiglia» (ADR 0026, §4). */
@Entity
@Table(name = "richiesta_evento")
class RichiestaEvento {

    @Id
    private UUID id;
    /** L'ordine di scrittura (colonna identity): serve a ordinare gli eventi dello stesso istante. */
    @Column(insertable = false, updatable = false)
    private Long numero;
    @Column(name = "richiesta_id", nullable = false)
    private UUID richiestaId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TipoEvento tipo;
    @Column(name = "registrato_il", nullable = false)
    private Instant registratoIl;
    /** Vuoto = fatto dal gestionale (la scadenza automatica), non da una persona. */
    @Column(name = "registrato_da")
    private UUID registratoDa;
    private LocalDate giorno;
    @Enumerated(EnumType.STRING)
    private Canale canale;
    private String nota;
    @Column(name = "per_conto", nullable = false)
    private boolean perConto;

    protected RichiestaEvento() {}

    RichiestaEvento(UUID richiestaId, TipoEvento tipo, Instant ora, UUID da, LocalDate giorno, Canale canale, String nota, boolean perConto) {
        this.id = UUID.randomUUID();
        this.richiestaId = richiestaId;
        this.tipo = tipo;
        this.registratoIl = ora;
        this.registratoDa = da;
        this.giorno = giorno;
        this.canale = canale;
        this.nota = nota;
        this.perConto = perConto;
    }

    UUID getId() { return id; }
    Long getNumero() { return numero; }
    UUID getRichiestaId() { return richiestaId; }
    TipoEvento getTipo() { return tipo; }
    Instant getRegistratoIl() { return registratoIl; }
    UUID getRegistratoDa() { return registratoDa; }
    LocalDate getGiorno() { return giorno; }
    Canale getCanale() { return canale; }
    String getNota() { return nota; }
    boolean isPerConto() { return perConto; }
}
