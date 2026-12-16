package it.leonexiii.gestionale.notifiche;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Le scelte di un tipo di avviso: acceso o spento, permesso destinatario (tipi a permesso), giorni (turno scoperto). */
@Entity
@Table(name = "impostazione_avviso_staff")
class ImpostazioneAvviso {

    @Id
    private String tipo;
    @Column(nullable = false)
    private boolean acceso = true;
    private String permesso;
    private Integer giorni;

    protected ImpostazioneAvviso() {}

    ImpostazioneAvviso(String tipo) { this.tipo = tipo; }

    String getTipo() { return tipo; }
    boolean isAcceso() { return acceso; }
    String getPermesso() { return permesso; }
    Integer getGiorni() { return giorni; }
    void acceso(boolean a) { this.acceso = a; }
    void permesso(String p) { this.permesso = p; }
    void giorni(Integer g) { this.giorni = g; }
}
