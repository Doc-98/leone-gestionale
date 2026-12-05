package it.leonexiii.gestionale.pianovasca;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.JpaRepository;

interface CorsoRepository extends JpaRepository<Corso, UUID> {
    List<Corso> findByImpiantoIdInOrderByNome(Collection<UUID> impianti);

    /** Tutti i corsi dell'impianto con le righe bloccate fino a fine transazione: serve a controllare i livelli senza gare. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from Corso c where c.impiantoId = :impianto order by c.nome")
    List<Corso> bloccaDelImpianto(@Param("impianto") UUID impianto);
}
