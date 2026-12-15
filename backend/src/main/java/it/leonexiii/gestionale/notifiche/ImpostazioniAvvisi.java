package it.leonexiii.gestionale.notifiche;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Quanto si conservano gli avvisi (una riga sola). */
@Entity
@Table(name = "impostazioni_avvisi_staff")
class ImpostazioniAvvisi {

    @Id
    private int id = 1;
    @Column(name = "conservazione_giorni", nullable = false)
    private int conservazioneGiorni = 90;

    protected ImpostazioniAvvisi() {}

    int getConservazioneGiorni() { return conservazioneGiorni; }
    void conservazioneGiorni(int g) { this.conservazioneGiorni = g; }
}
