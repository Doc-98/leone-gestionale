package it.leonexiii.gestionale.clienti;

import it.leonexiii.gestionale.annullamenti.MotiviAnnullamento;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Certificato medico: valido fino al giorno di scadenza compreso, o fino al giorno prima di «non più valido» (sospeso o
 * revocato dal medico, ADR 0031). Il «provvisorio» è una dichiarazione firmata di breve
 * durata (dall'interessato o da un genitore) in attesa del certificato vero: vale al massimo per i giorni fissati
 * nella regola del tornello.
 */
@Entity
@Table(name = "certificato_medico")
class CertificatoMedico {

    @Id
    private UUID id;
    @Column(name = "persona_id", nullable = false)
    private UUID personaId;
    @Column(nullable = false)
    private String tipo;
    @Column(name = "rilasciato_il")
    private LocalDate rilasciatoIl;
    @Column(nullable = false)
    private LocalDate scadenza;
    private String note;
    @Column(name = "firmato_da")
    private String firmatoDa;
    @Column(name = "registrato_da")
    private UUID registratoDa;
    @Column(name = "registrato_il", nullable = false)
    private Instant registratoIl;
    @Column(name = "annullato_il")
    private Instant annullatoIl;
    @Column(name = "annullato_da")
    private UUID annullatoDa;
    @Column(name = "motivo_id")
    private UUID motivoId;
    @Column(name = "motivo_voce")
    private String motivoVoce;
    /** Sospeso o revocato dal medico: da questo giorno il certificato non vale più (non è un annullamento). */
    @Column(name = "non_valido_dal")
    private LocalDate nonValidoDal;
    @Column(name = "non_valido_perche")
    private String nonValidoPerche;
    @Column(name = "non_valido_segnato_da")
    private UUID nonValidoSegnatoDa;
    @Column(name = "non_valido_segnato_il")
    private Instant nonValidoSegnatoIl;

    /** Chi ha tolto lo stato (segnato per errore) e quando: lo stato torna vuoto, la traccia resta. */
    @Column(name = "non_valido_tolto_da")
    private UUID nonValidoToltoDa;
    @Column(name = "non_valido_tolto_il")
    private Instant nonValidoToltoIl;

    static final String SOSPESO = "SOSPESO";
    static final String REVOCATO = "REVOCATO";

    protected CertificatoMedico() {}

    CertificatoMedico(UUID personaId, String tipo, LocalDate rilasciatoIl, LocalDate scadenza, String note, String firmatoDa, UUID registratoDa, Instant ora) {
        if (scadenza == null) throw new IllegalArgumentException("Indica la scadenza del certificato.");
        if (!"NON_AGONISTICO".equals(tipo) && !"AGONISTICO".equals(tipo) && !"PROVVISORIO".equals(tipo))
            throw new IllegalArgumentException("Tipo di certificato non valido.");
        if ("PROVVISORIO".equals(tipo)) {
            if (rilasciatoIl == null) throw new IllegalArgumentException("Indica quando è stata firmata la dichiarazione.");
            if (firmatoDa == null || firmatoDa.isBlank()) throw new IllegalArgumentException("Indica chi ha firmato la dichiarazione.");
        }
        this.firmatoDa = Testo.breve(firmatoDa, 120);
        if (rilasciatoIl != null && rilasciatoIl.isAfter(scadenza)) throw new IllegalArgumentException("Il certificato scade prima di essere rilasciato.");
        this.id = UUID.randomUUID();
        this.personaId = personaId;
        this.tipo = tipo;
        this.rilasciatoIl = rilasciatoIl;
        this.scadenza = scadenza;
        this.note = Testo.breve(note, 300);
        this.registratoDa = registratoDa;
        this.registratoIl = ora;
    }

    /** Annulla (registrato per errore) con chi e la voce scelta; senza testo libero, mai. Un secondo annullo non cambia niente. */
    void annulla(Instant ora, UUID da, MotiviAnnullamento.Copia motivo) {
        if (annullatoIl != null) return;
        annullatoIl = ora;
        annullatoDa = da;
        motivoId = motivo.motivoId();
        motivoVoce = motivo.voce();
    }

    /** Il medico lo ha sospeso o revocato: dal giorno {@code dal} non vale più, e non torna valido. */
    void segnaNonValido(LocalDate dal, String perche, UUID da, Instant ora) {
        this.nonValidoDal = dal;
        this.nonValidoPerche = perche;
        this.nonValidoSegnatoDa = da;
        this.nonValidoSegnatoIl = ora;
    }

    /** Lo stato era segnato per errore. */
    void togliNonValido(UUID da, Instant ora) {
        if (nonValidoDal == null) return;
        nonValidoToltoDa = da;
        nonValidoToltoIl = ora;
        nonValidoDal = null;
        nonValidoPerche = null;
        nonValidoSegnatoDa = null;
        nonValidoSegnatoIl = null;
    }

    boolean nonValido() {
        return nonValidoDal != null;
    }

    /** Non annullato, non scaduto e non «non più valido» da quel giorno. */
    boolean validoIl(LocalDate g) {
        return annullatoIl == null && !g.isAfter(scadenza) && (nonValidoDal == null || g.isBefore(nonValidoDal));
    }

    /** L'ultimo giorno in cui conta: la scadenza, o il giorno prima di «non più valido» se viene prima. */
    LocalDate validoFino() {
        return nonValidoDal != null && nonValidoDal.minusDays(1).isBefore(scadenza) ? nonValidoDal.minusDays(1) : scadenza;
    }

    UUID getId() { return id; }
    UUID getPersonaId() { return personaId; }
    String getTipo() { return tipo; }
    LocalDate getRilasciatoIl() { return rilasciatoIl; }
    LocalDate getScadenza() { return scadenza; }
    String getNote() { return note; }
    String getFirmatoDa() { return firmatoDa; }
    Instant getAnnullatoIl() { return annullatoIl; }
    UUID getAnnullatoDa() { return annullatoDa; }
    String getMotivoVoce() { return motivoVoce; }
    LocalDate getNonValidoDal() { return nonValidoDal; }
    String getNonValidoPerche() { return nonValidoPerche; }
    UUID getNonValidoSegnatoDa() { return nonValidoSegnatoDa; }
    Instant getNonValidoSegnatoIl() { return nonValidoSegnatoIl; }
    UUID getNonValidoToltoDa() { return nonValidoToltoDa; }
    Instant getNonValidoToltoIl() { return nonValidoToltoIl; }
}
