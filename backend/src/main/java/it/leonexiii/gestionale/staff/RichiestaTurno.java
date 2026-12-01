package it.leonexiii.gestionale.staff;

import it.leonexiii.gestionale.condiviso.Conflitto;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalTime;
import java.util.UUID;

/** Richiesta di cambio orario, sostituzione o scambio su un turno, con il suo percorso di approvazione. */
@Entity
@Table(name = "richiesta_turno")
class RichiestaTurno {

    @Id
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TipoRichiesta tipo;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "turno_id", nullable = false)
    private Turno turno;

    @Column(name = "richiedente_id", nullable = false)
    private UUID richiedenteId;

    @Column(name = "collega_id")
    private UUID collegaId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "turno_collega_id")
    private Turno turnoCollega;

    @Column(name = "nuovo_inizio")
    private LocalTime nuovoInizio;

    @Column(name = "nuovo_fine")
    private LocalTime nuovoFine;

    private String messaggio;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private StatoRichiesta stato;

    @Column(name = "creata_il", nullable = false)
    private Instant creataIl;

    @Column(name = "decisa_da")
    private UUID decisaDa;

    @Column(name = "decisa_il")
    private Instant decisaIl;

    @Column(name = "nota_decisione")
    private String notaDecisione;

    /** Sostituzione proposta dal coordinatore a un collega preciso (ADR 0022): accettandola è già approvata. */
    @Column(name = "proposta_da")
    private UUID propostaDa;

    protected RichiestaTurno() {}

    private RichiestaTurno(TipoRichiesta tipo, Turno turno, UUID richiedenteId, String messaggio, StatoRichiesta stato) {
        this.id = UUID.randomUUID();
        this.tipo = tipo;
        this.turno = turno;
        this.richiedenteId = richiedenteId;
        this.messaggio = messaggio == null || messaggio.isBlank() ? null : messaggio.trim();
        this.stato = stato;
        this.creataIl = Instant.now();
    }

    static RichiestaTurno cambioOrario(Turno turno, UUID richiedente, LocalTime inizio, LocalTime fine, String messaggio) {
        if (inizio == null || fine == null || !fine.isAfter(inizio)) throw new IllegalArgumentException("Indica il nuovo orario: la fine deve essere dopo l'inizio.");
        if (inizio.equals(turno.getInizio()) && fine.equals(turno.getFine())) throw new IllegalArgumentException("Il nuovo orario è uguale a quello attuale.");
        RichiestaTurno r = new RichiestaTurno(TipoRichiesta.CAMBIO_ORARIO, turno, richiedente, messaggio, StatoRichiesta.IN_ATTESA_APPROVAZIONE);
        r.nuovoInizio = inizio;
        r.nuovoFine = fine;
        return r;
    }

    /** collega null = sostituzione «aperta»: la può accettare chiunque dello staff dell'impianto. */
    static RichiestaTurno sostituzione(Turno turno, UUID richiedente, UUID collega, String messaggio) {
        RichiestaTurno r = new RichiestaTurno(TipoRichiesta.SOSTITUZIONE, turno, richiedente, messaggio, StatoRichiesta.IN_ATTESA_COLLEGA);
        r.collegaId = collega;
        return r;
    }

    static RichiestaTurno scambio(Turno turno, UUID richiedente, Turno turnoCollega, String messaggio) {
        RichiestaTurno r = new RichiestaTurno(TipoRichiesta.SCAMBIO, turno, richiedente, messaggio, StatoRichiesta.IN_ATTESA_COLLEGA);
        r.turnoCollega = turnoCollega;
        r.collegaId = turnoCollega.getPersonaId();
        return r;
    }

    void accettaDa(UUID collega) {
        richiedi(StatoRichiesta.IN_ATTESA_COLLEGA);
        this.collegaId = collega;
        this.stato = StatoRichiesta.IN_ATTESA_APPROVAZIONE;
    }

    /** Chi rifiuta uno scambio lo chiude; chi non può fare una sostituzione la rimette aperta a tutti (l'assenza resta). */
    void rifiutaDalCollega(UUID collega) {
        richiedi(StatoRichiesta.IN_ATTESA_COLLEGA);
        if (tipo == TipoRichiesta.SOSTITUZIONE) {
            this.collegaId = null;
            this.propostaDa = null;
            return;
        }
        chiudi(StatoRichiesta.RESPINTA, collega, "Rifiutata dal collega.");
    }

    /** Il coordinatore propone la sostituzione a un collega preciso, anche se era aperta o già presa da un altro. */
    void proponiA(UUID collega, UUID coordinatore) {
        if (tipo != TipoRichiesta.SOSTITUZIONE) throw new Conflitto("Non si può proporre: si propongono a un collega solo le sostituzioni.\nApprova la richiesta: cambi orario e scambi si confermano, non si propongono a un altro.");
        if (!stato.aperta()) throw giaChiusa("proporre");
        this.collegaId = collega;
        this.propostaDa = coordinatore;
        this.stato = StatoRichiesta.IN_ATTESA_COLLEGA;
    }

    /** Nessuno può sostituire: la sostituzione si chiude e il turno resta da assegnare. */
    void lasciaScoperto(UUID decisore, String nota) {
        if (tipo != TipoRichiesta.SOSTITUZIONE) throw new Conflitto("Non si può lasciare scoperto: solo per una sostituzione il turno può restare da assegnare.\nApprova la richiesta: per gli altri tipi il turno cambia orario o persona.");
        if (!stato.aperta()) throw giaChiusa("lasciare scoperto");
        this.collegaId = null;
        chiudi(StatoRichiesta.APPROVATA, decisore, nota);
    }

    void annulla() {
        if (!stato.aperta()) throw giaChiusa("annullare");
        this.stato = StatoRichiesta.ANNULLATA;
        this.decisaIl = Instant.now();
    }

    /** Chiusa dal programma (es. la postazione del turno è stata eliminata): nessuno l'ha decisa. */
    void chiudiDaSistema(String nota) {
        if (!stato.aperta()) throw giaChiusa("chiudere");
        this.stato = StatoRichiesta.ANNULLATA;
        this.decisaIl = Instant.now();
        this.notaDecisione = nota;
    }

    void approva(UUID decisore, String nota) {
        richiedi(StatoRichiesta.IN_ATTESA_APPROVAZIONE);
        chiudi(StatoRichiesta.APPROVATA, decisore, nota);
    }

    /**
     * Nessuna richiesta si respinge (ADR 0022, 0023): chi chiede una sostituzione o un cambio orario ha avvisato che
     * non ci sarà, e uno scambio l'hanno già concordato i due colleghi. Il coordinatore conferma, o per una
     * sostituzione la propone a un altro o lascia il turno scoperto. Lo stato RESPINTA resta per le richieste vecchie.
     */
    void respingi(UUID decisore, String nota) {
        throw new Conflitto(switch (tipo) {
            case SOSTITUZIONE -> "Non si può respingere: chi chiede una sostituzione ha avvisato che sarà assente.\nProponila a un collega o lascia il turno scoperto: così il turno resta da coprire.";
            case CAMBIO_ORARIO -> "Non si può respingere: chi chiede un cambio orario ha avvisato che non ci sarà.\nApprovalo: puoi creare un turno per l'orario che resta scoperto o lasciarlo scoperto.";
            case SCAMBIO -> "Non si può respingere: i due colleghi hanno già concordato lo scambio.\nConfermalo: approvandolo i due turni si scambiano.";
        });
    }

    private void richiedi(StatoRichiesta atteso) {
        if (stato != atteso)
            throw new Conflitto("Non si può procedere: la richiesta ora è " + descrizione(stato) + ".\nAggiorna l'elenco: qualcuno l'ha già fatta avanzare o chiusa.");
    }

    private static Conflitto giaChiusa(String verbo) {
        return new Conflitto("Non si può " + verbo + ": la richiesta è già chiusa.\nAggiorna l'elenco: è già stata decisa o annullata.");
    }

    private static String descrizione(StatoRichiesta s) {
        return switch (s) {
            case IN_ATTESA_COLLEGA -> "in attesa del collega";
            case IN_ATTESA_APPROVAZIONE -> "in attesa di approvazione";
            case APPROVATA -> "approvata";
            case RESPINTA -> "respinta";
            case ANNULLATA -> "annullata";
        };
    }

    private void chiudi(StatoRichiesta esito, UUID decisore, String nota) {
        this.stato = esito;
        this.decisaDa = decisore;
        this.decisaIl = Instant.now();
        this.notaDecisione = nota == null || nota.isBlank() ? null : nota.trim();
    }

    UUID getId() { return id; }
    TipoRichiesta getTipo() { return tipo; }
    Turno getTurno() { return turno; }
    UUID getRichiedenteId() { return richiedenteId; }
    UUID getCollegaId() { return collegaId; }
    Turno getTurnoCollega() { return turnoCollega; }
    LocalTime getNuovoInizio() { return nuovoInizio; }
    LocalTime getNuovoFine() { return nuovoFine; }
    String getMessaggio() { return messaggio; }
    StatoRichiesta getStato() { return stato; }
    Instant getCreataIl() { return creataIl; }
    Instant getDecisaIl() { return decisaIl; }
    String getNotaDecisione() { return notaDecisione; }
    UUID getPropostaDa() { return propostaDa; }
}
