package it.leonexiii.gestionale.clienti;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface TesseramentoRepository extends JpaRepository<Tesseramento, UUID> {
    List<Tesseramento> findByPersonaIdOrderByDalDesc(UUID personaId);

    /** I tesseramenti di una stagione (per nome), anche annullati. */
    long countByStagione(String stagione);

    /** Annullati dal «da» (compreso) all'«a» (escluso): per l'elenco «Annullamenti». */
    List<Tesseramento> findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(java.time.Instant da, java.time.Instant a);
}
