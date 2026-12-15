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
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;

/** Una campagna di iscrizione (ADR 0026, §3): impianto, stagione, periodo facoltativo, corsi, stato e le sue impostazioni. */
@Entity
@Table(name = "campagna")
class Campagna {

    @Id
    private UUID id;
    @Column(nullable = false)
    private String nome;
    @Column(name = "impianto_id", nullable = false)
    private UUID impiantoId;
    @Column(name = "stagione_id", nullable = false)
    private UUID stagioneId;
    @Column(name = "periodo_id")
    private UUID periodoId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private StatoCampagna stato;
    @Column(name = "data_riferimento", nullable = false)
    private LocalDate dataRiferimento;
    @Column(name = "durata_riconferma", nullable = false)
    private int durataRiconferma;
    @Column(name = "durata_nuova", nullable = false)
    private int durataNuova;
    @Column(name = "durata_scorrimento", nullable = false)
    private int durataScorrimento;
    @Column(name = "scadenza_automatica", nullable = false)
    private boolean scadenzaAutomatica;
    @Enumerated(EnumType.STRING)
    @Column(name = "rifiuto_turno", nullable = false)
    private RifiutoTurno rifiutoTurno;
    @Column(name = "fratelli_stesso_turno", nullable = false)
    private boolean fratelliStessoTurno;
    @Column(nullable = false)
    private String prefisso;
    /** Pagare per confermare (fase 4): con l'acconto la prima rata dell'abbonamento è l'acconto. */
    @Column(nullable = false)
    private boolean acconto;
    @Column(name = "acconto_importo")
    private BigDecimal accontoImporto;
    @Column(name = "raccolta_dal")
    private LocalDate raccoltaDal;
    @Column(name = "chiusura_precedenze")
    private LocalDate chiusuraPrecedenze;
    @Column(name = "precedenze_fotografate_il")
    private Instant precedenzeFotografateIl;
    @Column(name = "creata_il", nullable = false)
    private Instant creataIl;
    @Column(name = "creata_da")
    private UUID creataDa;
    @Column(name = "aperta_il")
    private Instant apertaIl;
    @Column(name = "aperta_da")
    private UUID apertaDa;
    @Column(name = "chiusa_il")
    private Instant chiusaIl;
    @Column(name = "chiusa_da")
    private UUID chiusaDa;

    @ElementCollection
    @CollectionTable(name = "campagna_corso", joinColumns = @JoinColumn(name = "campagna_id"))
    @Column(name = "corso_id")
    private Set<UUID> corsi = new LinkedHashSet<>();

    protected Campagna() {}

    Campagna(UUID creataDa, Instant ora) {
        this.id = UUID.randomUUID();
        this.stato = StatoCampagna.BOZZA;
        this.creataDa = creataDa;
        this.creataIl = ora;
    }

    void dati(String nome, UUID impiantoId, UUID stagioneId, UUID periodoId, LocalDate dataRiferimento, LocalDate raccoltaDal, LocalDate chiusuraPrecedenze) {
        this.nome = nome;
        this.impiantoId = impiantoId;
        this.stagioneId = stagioneId;
        this.periodoId = periodoId;
        this.dataRiferimento = dataRiferimento;
        this.raccoltaDal = raccoltaDal;
        this.chiusuraPrecedenze = chiusuraPrecedenze;
    }

    void impostazioni(int riconferma, int nuova, int scorrimento, boolean automatica, RifiutoTurno rifiuto, boolean fratelli, String prefisso) {
        this.durataRiconferma = riconferma;
        this.durataNuova = nuova;
        this.durataScorrimento = scorrimento;
        this.scadenzaAutomatica = automatica;
        this.rifiutoTurno = rifiuto;
        this.fratelliStessoTurno = fratelli;
        this.prefisso = prefisso;
    }

    void acconto(boolean acceso, BigDecimal importo) {
        this.acconto = acceso;
        this.accontoImporto = acceso ? importo : null;
    }

    void chiudi(UUID da, Instant ora) {
        this.stato = StatoCampagna.CHIUSA;
        this.chiusaDa = da;
        this.chiusaIl = ora;
    }

    void apri(UUID da, Instant ora) {
        this.stato = StatoCampagna.APERTA;
        this.apertaDa = da;
        this.apertaIl = ora;
    }

    void fotografata(Instant ora) { this.precedenzeFotografateIl = ora; }

    Instant getPrecedenzeFotografateIl() { return precedenzeFotografateIl; }
    UUID getId() { return id; }
    String getNome() { return nome; }
    UUID getImpiantoId() { return impiantoId; }
    UUID getStagioneId() { return stagioneId; }
    UUID getPeriodoId() { return periodoId; }
    StatoCampagna getStato() { return stato; }
    LocalDate getDataRiferimento() { return dataRiferimento; }
    int getDurataRiconferma() { return durataRiconferma; }
    int getDurataNuova() { return durataNuova; }
    int getDurataScorrimento() { return durataScorrimento; }
    boolean isScadenzaAutomatica() { return scadenzaAutomatica; }
    RifiutoTurno getRifiutoTurno() { return rifiutoTurno; }
    boolean isFratelliStessoTurno() { return fratelliStessoTurno; }
    String getPrefisso() { return prefisso; }
    boolean isAcconto() { return acconto; }
    BigDecimal getAccontoImporto() { return accontoImporto; }
    LocalDate getRaccoltaDal() { return raccoltaDal; }
    LocalDate getChiusuraPrecedenze() { return chiusuraPrecedenze; }
    Instant getCreataIl() { return creataIl; }
    Instant getApertaIl() { return apertaIl; }
    Instant getChiusaIl() { return chiusaIl; }
    Set<UUID> getCorsi() { return corsi; }
}
