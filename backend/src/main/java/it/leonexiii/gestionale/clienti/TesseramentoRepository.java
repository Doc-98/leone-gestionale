package it.leonexiii.gestionale.clienti;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface TesseramentoRepository extends JpaRepository<Tesseramento, UUID> {
    List<Tesseramento> findByPersonaIdOrderByDalDesc(UUID personaId);

    /** I tesseramenti di una stagione (per nome), anche annullati. */
    long countByStagione(String stagione);

    /** Annullati dal «da» (compreso) all'«a» (escluso): per l'elenco «Annullamenti». */
    List<Tesseramento> findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(java.time.Instant da, java.time.Instant a);

    /** Tra le persone indicate, quelle con un tesseramento non annullato valido oggi. */
    @Query("select distinct t.personaId from Tesseramento t where t.personaId in :ids and t.annullatoIl is null and t.dal <= :oggi and t.al >= :oggi")
    List<UUID> personeTesserateTra(Collection<UUID> ids, LocalDate oggi);
}
