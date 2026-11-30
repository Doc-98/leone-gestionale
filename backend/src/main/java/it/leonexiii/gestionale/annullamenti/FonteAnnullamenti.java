package it.leonexiii.gestionale.annullamenti;

import java.time.Instant;
import java.util.List;

/**
 * Chi ha registrazioni annullabili racconta i suoi annullamenti (ADR 0031): lo implementano {@code pagamenti},
 * {@code ricevute} e {@code clienti} sui propri dati, così il modulo {@code annullamenti} compone l'elenco senza leggere le
 * loro tabelle e senza dipendere da loro (le fonti si trovano da sole: nessun ciclo tra i moduli).
 */
public interface FonteAnnullamenti {

    /**
     * Gli annullamenti fatti dal {@code dal} (compreso) all'{@code al} (escluso). Una riga per registrazione annullata, anche
     * se annullata a catena (con {@code automatico} e {@code causaId}); non decide cosa può vedere chi chiede, lo fa il
     * modulo {@code annullamenti} (la scheda solo a chi ha «Clienti»).
     */
    List<RigaAnnullo> righe(Instant dal, Instant al);
}
