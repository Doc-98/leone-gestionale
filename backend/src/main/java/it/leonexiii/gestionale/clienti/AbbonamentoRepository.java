package it.leonexiii.gestionale.clienti;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface AbbonamentoRepository extends JpaRepository<Abbonamento, UUID> {
    List<Abbonamento> findByPersonaIdOrderByDalDesc(UUID personaId);

    /** Per scalare un ingresso senza che due passaggi simultanei lo scalino due volte. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Abbonamento a where a.id = :id")
    Optional<Abbonamento> bloccato(UUID id);

    /** Per ogni offerta, quanti abbonamenti la citano (anche annullati). */
    @Query("select a.offertaId, count(a) from Abbonamento a where a.offertaId in :offerte group by a.offertaId")
    List<Object[]> contaPerOfferta(Collection<UUID> offerte);

    /** Annullati dal «da» (compreso) all'«a» (escluso): per l'elenco «Annullamenti». */
    List<Abbonamento> findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(java.time.Instant da, java.time.Instant a);

    /** Persone con almeno un abbonamento non annullato valido oggi. */
    @Query("select distinct a.personaId from Abbonamento a where a.annullatoIl is null and a.dal <= :oggi and (a.al is null or a.al >= :oggi)")
    List<UUID> personeAttive(java.time.LocalDate oggi);

    /** Tra le persone indicate, quelle con almeno un abbonamento non annullato valido oggi. */
    @Query("select distinct a.personaId from Abbonamento a where a.personaId in :ids and a.annullatoIl is null and a.dal <= :oggi and (a.al is null or a.al >= :oggi)")
    List<UUID> personeAttiveTra(Collection<UUID> ids, java.time.LocalDate oggi);
}
