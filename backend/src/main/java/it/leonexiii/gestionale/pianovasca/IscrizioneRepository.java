package it.leonexiii.gestionale.pianovasca;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface IscrizioneRepository extends JpaRepository<Iscrizione, UUID> {

    /** Le iscrizioni ai turni indicati che toccano il periodo. */
    @Query("select i from Iscrizione i where i.lezioneId in :lezioni and i.dal <= :a and (i.al is null or i.al >= :da)")
    List<Iscrizione> nelPeriodo(Collection<UUID> lezioni, LocalDate da, LocalDate a);

    List<Iscrizione> findByLezioneIdOrderByDal(UUID lezioneId);

    List<Iscrizione> findByPersonaIdOrderByDal(UUID personaId);

    List<Iscrizione> findByPersonaIdIn(Collection<UUID> persone);

    /** Persona e corso delle iscrizioni a turni dei corsi dell'impianto che toccano il periodo, per le persone indicate. */
    @Query("select i.personaId, l.corso.id from Iscrizione i, Lezione l where l.id = i.lezioneId and l.corso.impiantoId = :impianto "
        + "and i.personaId in :persone and i.dal <= :a and (i.al is null or i.al >= :da)")
    List<Object[]> nellImpianto(UUID impianto, Collection<UUID> persone, LocalDate da, LocalDate a);

    /** Persona, turno, corso (id e nome), giorno e orario delle iscrizioni a turni dei corsi dell'impianto che toccano il periodo, per le persone indicate. */
    @Query("select i.personaId, l.id, l.corso.id, l.corso.nome, l.giornoSettimana, l.inizio, l.fine from Iscrizione i, Lezione l where l.id = i.lezioneId "
        + "and l.corso.impiantoId = :impianto and i.personaId in :persone and i.dal <= :a and (i.al is null or i.al >= :da)")
    List<Object[]> turniNellImpianto(UUID impianto, Collection<UUID> persone, LocalDate da, LocalDate a);
}
