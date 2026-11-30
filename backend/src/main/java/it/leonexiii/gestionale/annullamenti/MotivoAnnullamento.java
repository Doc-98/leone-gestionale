package it.leonexiii.gestionale.annullamenti;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** Una voce tra cui scegliere il motivo di un annullamento (ADR 0031). */
@Entity
@Table(name = "motivo_annullamento")
class MotivoAnnullamento {

    @Id
    private UUID id;
    @Column(nullable = false)
    private String testo;
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(nullable = false, columnDefinition = "varchar(20)[]")
    private String[] ambiti;
    @Column(name = "con_testo", nullable = false)
    private boolean conTesto;
    @Column(name = "di_sistema", nullable = false)
    private boolean diSistema;
    @Column(nullable = false)
    private int ordine;
    @Column(nullable = false)
    private boolean attivo;

    protected MotivoAnnullamento() {}

    MotivoAnnullamento(String testo, List<MotiviAnnullamento.Ambito> ambiti, boolean conTesto, boolean attivo, int ordine) {
        this.id = UUID.randomUUID();
        this.attivo = attivo;
        this.ordine = ordine;
        modifica(testo, ambiti, conTesto);
    }

    void modifica(String testo, List<MotiviAnnullamento.Ambito> ambiti, boolean conTesto) {
        if (testo == null || testo.isBlank() || testo.strip().length() > 80) throw new IllegalArgumentException("Scrivi il nome della voce (al massimo 80 caratteri).");
        if (ambiti == null || ambiti.isEmpty()) throw new IllegalArgumentException("Scegli per quali annullamenti vale la voce.");
        if (conTesto && ambiti.contains(MotiviAnnullamento.Ambito.CERTIFICATO))
            throw new IllegalArgumentException("Per il certificato non si scrive un motivo: togli «Chiede di scrivere il motivo» o il certificato dagli ambiti.");
        this.testo = testo.strip();
        this.ambiti = ambiti.stream().distinct().map(Enum::name).toArray(String[]::new);
        this.conTesto = conTesto;
    }

    boolean vale(MotiviAnnullamento.Ambito a) { return Arrays.asList(ambiti).contains(a.name()); }

    List<MotiviAnnullamento.Ambito> ambitiLista() { return Arrays.stream(ambiti).map(MotiviAnnullamento.Ambito::valueOf).toList(); }

    void attiva(boolean attivo) { this.attivo = attivo; }

    void ordina(int ordine) { this.ordine = ordine; }

    UUID getId() { return id; }
    String getTesto() { return testo; }
    boolean isConTesto() { return conTesto; }
    boolean isDiSistema() { return diSistema; }
    int getOrdine() { return ordine; }
    boolean isAttivo() { return attivo; }
}
