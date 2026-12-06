package it.leonexiii.gestionale.pianovasca;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface LezioneRepository extends JpaRepository<Lezione, UUID> {

    /** Le lezioni dei corsi attivi degli impianti, con spazi ed eccezioni. */
    @Query("""
        select distinct l from Lezione l join fetch l.corso c left join fetch l.spazi left join fetch l.eccezioni
        where c.impiantoId in :impianti and c.attivo = true
        """)
    List<Lezione> deiCorsiAttivi(Collection<UUID> impianti);

    @Query("select distinct l from Lezione l join fetch l.corso c left join fetch l.spazi left join fetch l.istruttori where c.id in :corsi")
    List<Lezione> deiCorsi(Collection<UUID> corsi);

    /** Prende il lock sulle righe (in ordine di id). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select l from Lezione l where l.id in :ids order by l.id")
    List<Lezione> bloccate(Collection<UUID> ids);

    @Query("select l from Lezione l join fetch l.corso left join fetch l.spazi left join fetch l.eccezioni where l.id = :id")
    Optional<Lezione> completa(UUID id);
}
