package it.leonexiii.gestionale.staff;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface MansioneRepository extends JpaRepository<Mansione, UUID> {

    List<Mansione> findByImpiantoIdInOrderByNome(Collection<UUID> impianti);

    boolean existsByImpiantoIdAndCodice(UUID impiantoId, String codice);

    /** La mansione bloccata finché non finisce la transazione: postazioni e righe nuove aspettano. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select m from Mansione m where m.id = :id")
    Optional<Mansione> bloccata(UUID id);
}
