package it.leonexiii.gestionale.pianovasca;

import java.util.UUID;

/**
 * Chi usa un turno oltre agli iscritti (per ora le richieste e le proposte delle campagne di iscrizione): finché c'è un uso, il
 * turno non si elimina (si dà un 409 che dice cosa fare, non il vincolo del database). Lo dichiara {@code pianovasca}, lo implementa
 * {@code campagne}.
 */
public interface UsiTurno {

    /** Quante richieste usano il turno (come turno preferito o in una proposta). */
    int richieste(UUID lezioneId);
}
