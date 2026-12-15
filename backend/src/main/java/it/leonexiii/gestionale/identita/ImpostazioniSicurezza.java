package it.leonexiii.gestionale.identita;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Impostazioni di sicurezza della società per i dispositivi registrati (una sola riga, id = 1). */
@Entity
@Table(name = "impostazioni_sicurezza")
class ImpostazioniSicurezza {

    static final int ID_UNICO = 1;

    @Id
    private Integer id = ID_UNICO;

    @Column(name = "richiedi_dispositivo_scheda_completa", nullable = false)
    private boolean richiediDispositivoSchedaCompleta;

    @Column(name = "durata_codice_ore", nullable = false)
    private int durataCodiceOre = 1;

    @Column(name = "blocco_inattivita_minuti", nullable = false)
    private int bloccoInattivitaMinuti = 10;

    protected ImpostazioniSicurezza() {}

    ImpostazioniSicurezza(boolean richiediDispositivoSchedaCompleta, int durataCodiceOre, int bloccoInattivitaMinuti) {
        this.id = ID_UNICO;
        this.richiediDispositivoSchedaCompleta = richiediDispositivoSchedaCompleta;
        this.durataCodiceOre = durataCodiceOre;
        this.bloccoInattivitaMinuti = bloccoInattivitaMinuti;
    }

    void aggiorna(boolean richiediDispositivoSchedaCompleta, int durataCodiceOre, int bloccoInattivitaMinuti) {
        this.richiediDispositivoSchedaCompleta = richiediDispositivoSchedaCompleta;
        this.durataCodiceOre = durataCodiceOre;
        this.bloccoInattivitaMinuti = bloccoInattivitaMinuti;
    }

    boolean isRichiediDispositivoSchedaCompleta() { return richiediDispositivoSchedaCompleta; }
    int getDurataCodiceOre() { return durataCodiceOre; }
    int getBloccoInattivitaMinuti() { return bloccoInattivitaMinuti; }
}
