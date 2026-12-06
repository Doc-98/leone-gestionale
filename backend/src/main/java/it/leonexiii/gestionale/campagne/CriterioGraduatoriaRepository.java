package it.leonexiii.gestionale.campagne;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface CriterioGraduatoriaRepository extends JpaRepository<CriterioGraduatoria, UUID> {

    List<CriterioGraduatoria> findByCampagnaIdOrderByPosizione(UUID campagnaId);
}
