package it.leonexiii.gestionale.pianovasca;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Comparator;
import java.time.LocalDate;
import java.util.UUID;

/** Una persona in lista d'attesa per un turno del corso pieno: chi arriva prima, passa prima. */
@Entity
@Table(name = "attesa")
class Attesa {

    enum Stato { IN_ATTESA, ISCRITTA, RINUNCIA, USCITA }

    @Id
    private UUID id;

    @Column(name = "lezione_id", nullable = false)
    private UUID lezioneId;

    @Column(name = "persona_id", nullable = false)
    private UUID personaId;

    @Column(name = "aggiunta_il", nullable = false)
    private Instant aggiuntaIl;

    @Column(name = "aggiunta_da")
    private UUID aggiuntaDa;

    private String note;

    @Column(name = "avvisata_il")
    private Instant avvisataIl;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Stato stato;

    @Column(name = "chiusa_il")
    private Instant chiusaIl;

    /** L'ultimo avviso è stato una telefonata (o di persona) e non un'email. */
    @Column(name = "avviso_a_voce", nullable = false)
    private boolean avvisoAVoce;

    /** Entro quando deve rispondere all'ultimo avviso. */
    @Column(name = "risposta_entro")
    private LocalDate rispostaEntro;

    /** Avvisata, non ha risposto in tempo: resta in lista, ma il posto si propone al prossimo. */
    @Column(name = "senza_risposta_il")
    private Instant senzaRispostaIl;

    @Column(name = "conferma_chiesta_il")
    private Instant confermaChiestaIl;

    /** Ha detto che aspetta ancora (dopo la domanda della segreteria o di sua iniziativa). */
    @Column(name = "confermata_il")
    private Instant confermataIl;

    /** Nata da un passaggio di livello durante l'anno (ADR 0026): viene prima di chi aspetta senza essere passato. */
    @Column(name = "passaggio_id")
    private UUID passaggioId;

    /** Arrivata da una richiesta di una campagna (ADR 0026, fase 4): nessuna chiave esterna, pianovasca non dipende da campagne. */
    @Column(name = "richiesta_id")
    private UUID richiestaId;

    /** Copia del codice di domanda della richiesta, per mostrarlo senza leggere le tabelle delle campagne. */
    @Column(name = "codice_domanda")
    private String codiceDomanda;

    /** La posizione in graduatoria della richiesta al momento del passaggio in lista. */
    @Column(name = "ordine_campagna")
    private Integer ordineCampagna;

    /** «Aspetta fino al»: vale fino a fine giornata; il giorno dopo la voce esce (stato USCITA). Vuoto = resta finché non la si toglie. */
    @Column(name = "fino_al")
    private LocalDate finoAl;

    /**
     * L'ordine della lista (ADR 0026 §8): prima chi è passato di livello; poi chi viene da una campagna, per posizione in
     * graduatoria e poi per arrivo; infine gli altri, in ordine di arrivo.
     */
    static final Comparator<Attesa> ORDINE = Comparator.comparingInt(Attesa::fascia)
        .thenComparingInt(a -> a.fascia() == 1 ? a.ordineCampagna : 0)
        .thenComparing(Attesa::getAggiuntaIl).thenComparing(Attesa::getId);

    protected Attesa() {}

    Attesa(UUID lezioneId, UUID personaId, String note, UUID aggiuntaDa, Instant adesso) {
        this.id = UUID.randomUUID();
        this.lezioneId = lezioneId;
        this.personaId = personaId;
        this.note = note == null || note.isBlank() ? null : note.strip();
        if (this.note != null && this.note.length() > 300) throw new IllegalArgumentException("Non si può salvare la nota: è troppo lunga.\nAccorcia la nota: al massimo 300 caratteri.");
        this.aggiuntaDa = aggiuntaDa;
        this.aggiuntaIl = adesso;
        this.stato = Stato.IN_ATTESA;
    }

    /** 0 = passaggio di livello, 1 = da una campagna, 2 = le altre. */
    private int fascia() {
        return passaggioId != null ? 0 : richiestaId != null && ordineCampagna != null ? 1 : 2;
    }

    /** Arrivata (o già in lista) da una richiesta di campagna: la voce prende richiesta, codice, ordine e «fino al». */
    void daCampagna(UUID richiestaId, String codice, int ordine, LocalDate finoAl) {
        this.richiestaId = richiestaId;
        this.codiceDomanda = codice;
        this.ordineCampagna = ordine;
        this.finoAl = finoAl;
    }

    void chiudi(Stato come, Instant adesso) {
        if (stato != Stato.IN_ATTESA) throw new IllegalStateException("Non si può chiudere la voce: non è più in lista d'attesa.\nAggiorna la pagina: la lista è già cambiata.");
        this.stato = come;
        this.chiusaIl = adesso;
    }

    void avvisata(Instant adesso, boolean aVoce, LocalDate entro) {
        this.avvisataIl = adesso;
        this.avvisoAVoce = aVoce;
        this.rispostaEntro = entro;
        this.senzaRispostaIl = null;
    }

    void senzaRisposta(Instant adesso) {
        if (avvisataIl == null) throw new IllegalStateException("Non si può segnare la mancata risposta: la persona non è stata avvisata.\nAvvisala prima: poi segna che non ha risposto.");
        this.senzaRispostaIl = adesso;
    }

    void confermaChiesta(Instant adesso) {
        this.confermaChiestaIl = adesso;
    }

    void confermata(Instant adesso) {
        this.confermataIl = adesso;
    }

    UUID getId() { return id; }
    UUID getLezioneId() { return lezioneId; }
    UUID getPersonaId() { return personaId; }
    Instant getAggiuntaIl() { return aggiuntaIl; }
    String getNote() { return note; }
    Instant getAvvisataIl() { return avvisataIl; }
    Stato getStato() { return stato; }
    boolean isAvvisoAVoce() { return avvisoAVoce; }
    LocalDate getRispostaEntro() { return rispostaEntro; }
    Instant getSenzaRispostaIl() { return senzaRispostaIl; }
    Instant getConfermaChiestaIl() { return confermaChiestaIl; }
    Instant getConfermataIl() { return confermataIl; }
    Instant getChiusaIl() { return chiusaIl; }
    boolean inAttesa() { return stato == Stato.IN_ATTESA; }
    UUID getPassaggioId() { return passaggioId; }
    UUID getRichiestaId() { return richiestaId; }
    String getCodiceDomanda() { return codiceDomanda; }
    Integer getOrdineCampagna() { return ordineCampagna; }
    LocalDate getFinoAl() { return finoAl; }

    void perPassaggio(UUID passaggioId) {
        this.passaggioId = passaggioId;
    }
}
