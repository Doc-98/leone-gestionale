package it.leonexiii.gestionale.campagne;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/** Una proposta di posto a una richiesta: turni offerti (nessuno = «posto nel livello, turno da assegnare»), scadenza, avviso. */
@Entity
@Table(name = "proposta")
class Proposta {

    @Id
    private UUID id;
    @Column(name = "richiesta_id", nullable = false)
    private UUID richiestaId;
    @Column(nullable = false)
    private int numero;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TipoProposta tipo;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private StatoProposta stato;
    @Column(name = "inviata_il")
    private Instant inviataIl;
    @Column(name = "scade_il")
    private LocalDate scadeIl;
    @Column(name = "avvisata_il")
    private Instant avvisataIl;
    @Column(name = "avvisata_come")
    private String avvisataCome;
    @Column(name = "creata_il", nullable = false)
    private Instant creataIl;
    @Column(name = "creata_da")
    private UUID creataDa;

    @ElementCollection
    @CollectionTable(name = "proposta_turno", joinColumns = @JoinColumn(name = "proposta_id"))
    @Column(name = "lezione_id")
    private Set<UUID> turni = new LinkedHashSet<>();

    protected Proposta() {}

    Proposta(UUID richiestaId, int numero, TipoProposta tipo, StatoProposta stato, Set<UUID> turni, UUID da, Instant ora) {
        this.id = UUID.randomUUID();
        this.richiestaId = richiestaId;
        this.numero = numero;
        this.tipo = tipo;
        this.stato = stato;
        this.turni = new LinkedHashSet<>(turni);
        this.creataDa = da;
        this.creataIl = ora;
    }

    /** Da bozza ad aperta: inviata ora, con la scadenza. */
    void apri(LocalDate scadeIl, Instant ora) {
        this.stato = StatoProposta.APERTA;
        this.scadeIl = scadeIl;
        this.inviataIl = ora;
    }

    void stato(StatoProposta s) { this.stato = s; }
    void scadenza(LocalDate d) { this.scadeIl = d; }
    void avvisata(Instant ora, String come) {
        this.avvisataIl = ora;
        this.avvisataCome = come;
    }
    void turni(Set<UUID> nuovi) {
        this.turni.clear();
        this.turni.addAll(nuovi);
    }

    UUID getId() { return id; }
    UUID getRichiestaId() { return richiestaId; }
    int getNumero() { return numero; }
    TipoProposta getTipo() { return tipo; }
    StatoProposta getStato() { return stato; }
    Instant getInviataIl() { return inviataIl; }
    LocalDate getScadeIl() { return scadeIl; }
    Instant getAvvisataIl() { return avvisataIl; }
    String getAvvisataCome() { return avvisataCome; }
    Set<UUID> getTurni() { return turni; }
}
