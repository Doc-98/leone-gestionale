package it.leonexiii.gestionale.pagamenti;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Soldi restituiti a una persona (cauzione, credito in denaro): escono dalla cassa. */
@Entity
@Table(name = "uscita")
class Uscita {

    @Id
    private UUID id;
    @Column(name = "persona_id", nullable = false)
    private UUID personaId;
    @Column(nullable = false)
    private LocalDate data;
    @Column(nullable = false)
    private BigDecimal importo;
    /** Il metodo, finché esiste: se viene eliminato si svuota e resta la copia. */
    @Column(name = "metodo_id")
    private UUID metodoId;
    /** Il metodo com'era quando si sono restituiti i soldi: lo storico legge questa. */
    @jakarta.persistence.Embedded
    private CopiaMetodo copia;
    @Column(nullable = false)
    private String descrizione;
    @Column(name = "registrato_da")
    private UUID registratoDa;
    @Column(name = "registrato_il", nullable = false)
    private Instant registratoIl;
    @Column(name = "annullato_il")
    private Instant annullatoIl;
    @Column(name = "annullato_da")
    private UUID annullatoDa;
    @Column(name = "motivo_annullamento")
    private String motivoAnnullamento;
    /** Il pagamento annullato dopo la chiusura della cassa di cui questa uscita restituisce i contanti (ADR 0031). */
    @Column(name = "pagamento_id")
    private UUID pagamentoId;
    /** La cassa da cui sono usciti i soldi (vuoto = la principale). */
    @Column(name = "cassa_id")
    private UUID cassaId;

    protected Uscita() {}

    Uscita(UUID personaId, LocalDate data, BigDecimal importo, MetodoPagamento metodo, String descrizione, UUID registratoDa, Instant ora, UUID cassaId) {
        this.cassaId = cassaId;
        this.id = UUID.randomUUID();
        this.personaId = personaId;
        this.data = data;
        this.importo = importo;
        this.metodoId = metodo.getId();
        this.copia = new CopiaMetodo(metodo);
        this.descrizione = descrizione;
        this.registratoDa = registratoDa;
        this.registratoIl = ora;
    }

    /**
     * I contanti di un pagamento annullato dopo la chiusura della sua cassa: escono dalla cassa di oggi. Il metodo è quello
     * della copia (il metodo vero può essere stato eliminato: allora «metodoId» è vuoto).
     */
    Uscita(UUID personaId, LocalDate data, BigDecimal importo, UUID metodoId, CopiaMetodo copia, String descrizione, UUID registratoDa, Instant ora,
           UUID cassaId, UUID pagamentoId) {
        this.cassaId = cassaId;
        this.id = UUID.randomUUID();
        this.personaId = personaId;
        this.data = data;
        this.importo = importo;
        this.metodoId = metodoId;
        this.copia = new CopiaMetodo(copia);
        this.descrizione = descrizione;
        this.registratoDa = registratoDa;
        this.registratoIl = ora;
        this.pagamentoId = pagamentoId;
    }

    /** Annulla l'uscita (a oggi solo alla riapertura della cassa che conteneva il pagamento): esce dai conti. */
    void annulla(Instant ora, UUID da, String motivo) {
        this.annullatoIl = ora;
        this.annullatoDa = da;
        this.motivoAnnullamento = motivo;
    }

    UUID getId() { return id; }
    UUID getPersonaId() { return personaId; }
    LocalDate getData() { return data; }
    BigDecimal getImporto() { return importo; }
    UUID getMetodoId() { return metodoId; }
    CopiaMetodo getCopia() { return copia; }
    String getDescrizione() { return descrizione; }
    UUID getRegistratoDa() { return registratoDa; }
    Instant getRegistratoIl() { return registratoIl; }
    Instant getAnnullatoIl() { return annullatoIl; }
    UUID getCassaId() { return cassaId; }
    UUID getPagamentoId() { return pagamentoId; }
}
