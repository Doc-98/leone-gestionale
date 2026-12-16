package it.leonexiii.gestionale.notifiche;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Un avviso per lo staff: a un permesso (con ambito) o a una persona. Si ritira cancellandolo. */
@Entity
@Table(name = "avviso_staff")
class AvvisoStaff {

    @Id
    private UUID id;
    @Column(nullable = false)
    private String tipo;
    @Column(nullable = false)
    private String categoria;
    @Column(nullable = false)
    private String chiave;
    @Column(name = "oggetto_id")
    private UUID oggettoId;
    @Column(nullable = false)
    private String titolo;
    private String testo;
    private String luogo;
    @Column(name = "collegamento_sezione")
    private String collegamentoSezione;
    @Column(name = "collegamento_rif")
    private String collegamentoRif;
    @Column(name = "per_permesso")
    private String perPermesso;
    @Column(name = "ambito_impianto_id")
    private UUID ambitoImpiantoId;
    @Column(name = "per_persona_id")
    private UUID perPersonaId;
    @Column(name = "autore_persona_id")
    private UUID autorePersonaId;
    @Column(name = "creato_il", nullable = false)
    private Instant creatoIl;
    @Column(name = "scade_il")
    private Instant scadeIl;

    protected AvvisoStaff() {}

    AvvisoStaff(TipoAvviso tipo, Avvisi.NuovoAvviso a, String permesso, Instant ora) {
        this.id = UUID.randomUUID();
        this.tipo = tipo.name();
        this.categoria = tipo.categoria().name();
        this.chiave = a.chiave();
        this.oggettoId = a.oggettoId();
        this.titolo = taglia(a.titolo(), 160);
        this.testo = taglia(a.testo(), 300);
        this.luogo = taglia(a.luogo(), 120);
        if (a.collegamento() != null) {
            this.collegamentoSezione = a.collegamento().sezione();
            this.collegamentoRif = a.collegamento().rif();
        }
        if (tipo.destinatario() == TipoAvviso.Destinatario.PERMESSO) {
            this.perPermesso = permesso;
            this.ambitoImpiantoId = a.ambitoImpiantoId();
        } else {
            this.perPersonaId = a.perPersonaId();
        }
        this.autorePersonaId = a.autorePersonaId();
        this.creatoIl = ora;
        this.scadeIl = a.scadeIl();
    }

    private static String taglia(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }

    UUID getId() { return id; }
    String getTipo() { return tipo; }
    String getCategoria() { return categoria; }
    String getTitolo() { return titolo; }
    String getTesto() { return testo; }
    String getLuogo() { return luogo; }
    String getCollegamentoSezione() { return collegamentoSezione; }
    String getCollegamentoRif() { return collegamentoRif; }
    Instant getCreatoIl() { return creatoIl; }
}
