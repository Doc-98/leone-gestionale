package it.leonexiii.gestionale.clienti;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/** Un gruppo di clienti (es. «Alunni dell'Istituto»): prezzi diversi (ADR 0018) e vantaggi nelle campagne (ADR 0026). */
@Entity
@Table(name = "gruppo_clienti")
class GruppoClienti {

    @Id
    private UUID id;
    @Column(nullable = false)
    private String nome;
    private String descrizione;
    @Column(nullable = false)
    private boolean attivo;
    /**
     * Giorni in più per rispondere a una proposta nelle campagne (ADR 0026): la durata è la più lunga tra quella di base e
     * questa. Le colonne vecchie {@code giorni_per_pagare} e {@code precedenza} restano nello schema e non si usano più.
     */
    @Column(name = "giorni_per_rispondere")
    private Integer giorniPerRispondere;
    @Column(nullable = false)
    private boolean dichiarabile;
    /** Posizione nell'elenco (la maniglia): è anche l'ordine delle precedenze tra i gruppi che ne hanno una. */
    @Column(nullable = false)
    private int ordine;
    @Column(name = "frase_dichiarazione")
    private String fraseDichiarazione;

    protected GruppoClienti() {}

    GruppoClienti(String nome, String descrizione) {
        this.id = UUID.randomUUID();
        this.attivo = true;
        modifica(nome, descrizione, true);
    }

    void modifica(String nome, String descrizione, boolean attivo) {
        if (nome == null || nome.isBlank() || nome.strip().length() > 80) throw new IllegalArgumentException("Dai un nome al gruppo (al massimo 80 caratteri).");
        if (descrizione != null && descrizione.length() > 300) throw new IllegalArgumentException("La descrizione è troppo lunga (al massimo 300 caratteri).");
        this.nome = nome.strip();
        this.descrizione = descrizione == null || descrizione.isBlank() ? null : descrizione.strip();
        this.attivo = attivo;
    }

    /** I vantaggi nelle campagne di iscrizione (ADR 0026); la precedenza sta nei criteri della graduatoria. */
    void vantaggi(Integer giorniPerRispondere, boolean dichiarabile, String fraseDichiarazione) {
        if (giorniPerRispondere != null && (giorniPerRispondere < 1 || giorniPerRispondere > 60))
            throw new IllegalArgumentException("I giorni per rispondere vanno da 1 a 60 (vuoto = quelli di base).");
        String frase = fraseDichiarazione == null || fraseDichiarazione.isBlank() ? null : fraseDichiarazione.strip();
        if (dichiarabile && frase == null)
            throw new IllegalArgumentException("Scrivi la frase che le famiglie vedono (es. «Frequenta la scuola dell'Istituto»).");
        if (frase != null && frase.length() > 160) throw new IllegalArgumentException("La frase è troppo lunga (al massimo 160 caratteri).");
        this.giorniPerRispondere = giorniPerRispondere;
        this.dichiarabile = dichiarabile;
        this.fraseDichiarazione = dichiarabile ? frase : null;
    }

    void ordina(int posizione) { this.ordine = posizione; }

    UUID getId() { return id; }
    String getNome() { return nome; }
    String getDescrizione() { return descrizione; }
    boolean isAttivo() { return attivo; }
    int getOrdine() { return ordine; }
    Integer getGiorniPerRispondere() { return giorniPerRispondere; }
    boolean isDichiarabile() { return dichiarabile; }
    String getFraseDichiarazione() { return fraseDichiarazione; }
}
