package it.leonexiii.gestionale.campagne;

import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

/**
 * La regola unica dei posti (ADR 0026, §4 e 7b): occupati di un turno = persone iscritte nel giorno di conto più persone con una
 * proposta in bozza, aperta o accettata che include il turno, ognuna contata una volta. Una proposta senza turno occupa un posto
 * del corso. Il limite è quello della campagna ({@code campagna_turno.posti}, se c'è) e non i posti del turno: la differenza sono
 * i «tenuti per i passaggi». Classe pura, senza Spring: le regole si provano senza database.
 */
final class PostiCampagna {

    private PostiCampagna() {}

    /**
     * Un turno con chi lo occupa. {@code posti} è il limite della campagna (null = senza limite); {@code postiTurno} sono i posti del
     * turno (null = senza limite): se la campagna non ha un limite suo, i due coincidono.
     */
    record Turno(UUID lezioneId, Integer posti, Integer postiTurno, Set<UUID> occupanti) {

        int occupati() { return occupanti.size(); }

        /** I posti del turno tenuti per i passaggi: posti del turno meno il limite della campagna (0 se il turno è senza limite). */
        int tenuti() { return postiTurno == null || posti == null ? 0 : Math.max(0, postiTurno - posti); }

        /** I posti meno gli occupati (negativo se in soprannumero); null se senza limite. */
        Integer liberi() { return posti == null ? null : posti - occupanti.size(); }

        /** Lo stesso turno senza questa persona (per vedere i posti «senza contare questa richiesta»). */
        Turno senza(UUID persona) {
            if (persona == null || !occupanti.contains(persona)) return this;
            Set<UUID> altri = new HashSet<>(occupanti);
            altri.remove(persona);
            return new Turno(lezioneId, posti, postiTurno, altri);
        }
    }

    /** Iscritti e proposte, uniti: ognuno una volta sola. Senza un limite della campagna vale quello del turno. */
    static Turno turno(UUID lezioneId, Integer posti, Collection<UUID> iscritti, Collection<UUID> conProposta) {
        return turno(lezioneId, posti, null, iscritti, conProposta);
    }

    /**
     * Come sopra, con i posti del turno e il limite della campagna ({@code postiCampagna} null = la campagna usa i posti del turno).
     * Il limite non supera mai i posti del turno, se il turno ne ha.
     */
    static Turno turno(UUID lezioneId, Integer postiTurno, Integer postiCampagna, Collection<UUID> iscritti, Collection<UUID> conProposta) {
        Set<UUID> tutti = new HashSet<>(iscritti);
        tutti.addAll(conProposta);
        Integer limite = postiCampagna;
        if (postiCampagna == null) limite = postiTurno;
        else if (postiTurno != null) limite = Math.min(postiCampagna, postiTurno);
        return new Turno(lezioneId, limite, postiTurno, tutti);
    }

    /**
     * I posti liberi del corso: la somma dei liberi dei turni con limite meno le proposte senza turno; null (illimitato) se un
     * turno non ha limite. Un corso senza turni ha 0 posti meno le proposte senza turno.
     */
    static Integer liberiDelCorso(Collection<Turno> turni, int proposteSenzaTurno) {
        int somma = 0;
        for (Turno t : turni) {
            if (t.posti() == null) return null;
            somma += t.liberi();
        }
        return somma - proposteSenzaTurno;
    }

    /** Somma dei posti del corso (null se un turno è senza limite). */
    static Integer postiDelCorso(Collection<Turno> turni) {
        int somma = 0;
        for (Turno t : turni) {
            if (t.posti() == null) return null;
            somma += t.posti();
        }
        return somma;
    }
}
