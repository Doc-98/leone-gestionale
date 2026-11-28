package it.leonexiii.gestionale.staff;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;
import org.hibernate.annotations.NotFound;
import org.hibernate.annotations.NotFoundAction;

/**
 * Una postazione coperta in un giorno, da un'ora a un'altra (ora locale, fuso Europe/Rome).
 * Senza persona il turno è «scoperto»: c'è da assegnarlo.
 *
 * Se la postazione (o la sua mansione) viene eliminata il turno resta nello storico (ADR 0030): mansione e impianto sono
 * copiati nel turno come id, e i nomi si copiano all'eliminazione. Un turno senza postazione si legge e non si modifica.
 */
@Entity
@Table(name = "turno")
class Turno {

    @Id
    private UUID id;

    @Column(name = "persona_id")
    private UUID personaId;

    /** Null dopo l'eliminazione della postazione: resta la copia del nome. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "postazione_id")
    private Postazione postazione;

    /** La mansione e l'impianto della postazione di allora (riferimenti semplici: restano dopo l'eliminazione). */
    @Column(name = "mansione_id", nullable = false)
    private UUID mansioneId;

    @Column(name = "impianto_id", nullable = false)
    private UUID impiantoId;

    /** La mansione, se esiste ancora (dopo l'eliminazione il riferimento non trova niente). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "mansione_id", insertable = false, updatable = false)
    @NotFound(action = NotFoundAction.IGNORE)
    private Mansione mansioneViva;

    /** Copie scritte all'eliminazione della postazione o della mansione. */
    @Column(name = "postazione_nome")
    private String postazioneNome;

    @Column(name = "mansione_nome")
    private String mansioneNome;

    @Column(name = "voce_foglio_ore")
    private String voceFoglioOre;

    @Column(nullable = false)
    private LocalDate data;

    @Column(nullable = false)
    private LocalTime inizio;

    @Column(nullable = false)
    private LocalTime fine;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private StatoTurno stato;

    private String note;

    @Column(name = "modello_riga_id")
    private UUID modelloRigaId;

    @Column(name = "creato_il", nullable = false, insertable = false, updatable = false)
    private Instant creatoIl;

    @Column(name = "aggiornato_il")
    private Instant aggiornatoIl;

    protected Turno() {}

    Turno(Postazione postazione, LocalDate data, LocalTime inizio, LocalTime fine, UUID personaId, String note, UUID modelloRigaId) {
        this.id = UUID.randomUUID();
        this.stato = StatoTurno.PIANIFICATO;
        this.modelloRigaId = modelloRigaId;
        modifica(postazione, data, inizio, fine, personaId, note);
    }

    void modifica(Postazione postazione, LocalDate data, LocalTime inizio, LocalTime fine, UUID personaId, String note) {
        if (!fine.isAfter(inizio)) throw new IllegalArgumentException("La fine del turno deve essere dopo l'inizio.");
        this.postazione = postazione;
        this.mansioneId = postazione.getMansione().getId();
        this.impiantoId = postazione.getMansione().getImpiantoId();
        this.mansioneViva = postazione.getMansione();
        this.data = data;
        this.inizio = inizio;
        this.fine = fine;
        this.personaId = personaId;
        this.note = note == null || note.isBlank() ? null : note.trim();
        this.aggiornatoIl = Instant.now();
    }

    void cambiaOrario(LocalTime inizio, LocalTime fine) {
        modifica(postazione, data, inizio, fine, personaId, note);
    }

    void assegna(UUID personaId) {
        this.personaId = personaId;
        this.aggiornatoIl = Instant.now();
    }

    void annulla() {
        this.stato = StatoTurno.ANNULLATO;
        this.aggiornatoIl = Instant.now();
    }

    UUID getId() { return id; }
    UUID getPersonaId() { return personaId; }
    Postazione getPostazione() { return postazione; }
    UUID impiantoId() { return impiantoId; }
    UUID getMansioneId() { return mansioneId; }

    /** La mansione esiste ancora? */
    boolean mansioneEsiste() { return mansioneViva != null; }

    /** La postazione c'è ancora? Se no il turno è nello storico e non si modifica. */
    boolean haPostazione() { return postazione != null; }

    /** Il nome della postazione: quello di adesso, o la copia se è stata eliminata. */
    String nomePostazione() { return postazione != null ? postazione.getNome() : postazioneNome; }

    /** Il nome della mansione: quello di adesso, o la copia se è stata eliminata. */
    String nomeMansione() { return mansioneViva != null ? mansioneViva.getNome() : mansioneNome; }

    /** La colonna del foglio ore: quella della mansione di adesso (o il suo nome), o la copia se è stata eliminata. */
    String voceFoglioOre() {
        if (mansioneViva == null) return voceFoglioOre;
        return mansioneViva.getVoceFoglioOre() != null ? mansioneViva.getVoceFoglioOre() : mansioneViva.getNome();
    }

    /** La persona può lavorare qui? Una postazione eliminata non pone limiti (il turno non si assegna più). */
    boolean ammette(String sesso) { return postazione == null || postazione.ammette(sesso); }
    LocalDate getData() { return data; }
    LocalTime getInizio() { return inizio; }
    LocalTime getFine() { return fine; }
    StatoTurno getStato() { return stato; }
    boolean pianificato() { return stato == StatoTurno.PIANIFICATO; }
    String getNote() { return note; }

    /** Ore del turno con due decimali (15:00–19:15 → 4,25). */
    BigDecimal ore() {
        return BigDecimal.valueOf(Duration.between(inizio, fine).toMinutes())
            .divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP);
    }
}
