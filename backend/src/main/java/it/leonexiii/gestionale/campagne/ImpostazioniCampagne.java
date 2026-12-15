package it.leonexiii.gestionale.campagne;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

/** Le impostazioni delle campagne della società (una riga sola): i valori di partenza di ogni campagna nuova (ADR 0026, §13). */
@Entity
@Table(name = "impostazioni_campagne")
class ImpostazioniCampagne {

    @Id
    private short id;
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
    @Column(name = "riconferma_oggetto", nullable = false)
    private String riconfermaOggetto;
    @Column(name = "riconferma_testo", nullable = false)
    private String riconfermaTesto;
    @Column(name = "proposta_oggetto", nullable = false)
    private String propostaOggetto;
    @Column(name = "proposta_testo", nullable = false)
    private String propostaTesto;
    @Column(name = "scorrimento_oggetto", nullable = false)
    private String scorrimentoOggetto;
    @Column(name = "scorrimento_testo", nullable = false)
    private String scorrimentoTesto;
    @Column(name = "scorrimento_altro_oggetto", nullable = false)
    private String scorrimentoAltroOggetto;
    @Column(name = "scorrimento_altro_testo", nullable = false)
    private String scorrimentoAltroTesto;
    @Column(nullable = false)
    private boolean acconto;
    @Column(name = "acconto_importo")
    private BigDecimal accontoImporto;
    @Column(name = "scadenza_oggetto", nullable = false)
    private String scadenzaOggetto;
    @Column(name = "scadenza_testo", nullable = false)
    private String scadenzaTesto;

    protected ImpostazioniCampagne() {}

    void imposta(int riconferma, int nuova, int scorrimento, boolean automatica, RifiutoTurno rifiuto, boolean fratelli, String prefisso,
                 String[] riconfermaT, String[] propostaT, String[] scorrimentoT, String[] scadenzaT) {
        this.durataRiconferma = riconferma;
        this.durataNuova = nuova;
        this.durataScorrimento = scorrimento;
        this.scadenzaAutomatica = automatica;
        this.rifiutoTurno = rifiuto;
        this.fratelliStessoTurno = fratelli;
        this.prefisso = prefisso;
        this.riconfermaOggetto = riconfermaT[0];
        this.riconfermaTesto = riconfermaT[1];
        this.propostaOggetto = propostaT[0];
        this.propostaTesto = propostaT[1];
        this.scorrimentoOggetto = scorrimentoT[0];
        this.scorrimentoTesto = scorrimentoT[1];
        this.scadenzaOggetto = scadenzaT[0];
        this.scadenzaTesto = scadenzaT[1];
    }

    /** Il testo dello scorrimento su un turno non scelto e l'acconto: si cambiano a parte, perché le richieste di prima non li mandano. */
    void scorrimentoNonScelto(String[] t) {
        this.scorrimentoAltroOggetto = t[0];
        this.scorrimentoAltroTesto = t[1];
    }

    void acconto(boolean acceso, BigDecimal importo) {
        this.acconto = acceso;
        this.accontoImporto = acceso ? importo : null;
    }

    int getDurataRiconferma() { return durataRiconferma; }
    int getDurataNuova() { return durataNuova; }
    int getDurataScorrimento() { return durataScorrimento; }
    boolean isScadenzaAutomatica() { return scadenzaAutomatica; }
    RifiutoTurno getRifiutoTurno() { return rifiutoTurno; }
    boolean isFratelliStessoTurno() { return fratelliStessoTurno; }
    String getPrefisso() { return prefisso; }
    String[] riconferma() { return new String[] {riconfermaOggetto, riconfermaTesto}; }
    String[] proposta() { return new String[] {propostaOggetto, propostaTesto}; }
    String[] scorrimento() { return new String[] {scorrimentoOggetto, scorrimentoTesto}; }
    String[] scorrimentoNonScelto() { return new String[] {scorrimentoAltroOggetto, scorrimentoAltroTesto}; }
    boolean isAcconto() { return acconto; }
    BigDecimal getAccontoImporto() { return accontoImporto; }
    String[] scadenza() { return new String[] {scadenzaOggetto, scadenzaTesto}; }
}
