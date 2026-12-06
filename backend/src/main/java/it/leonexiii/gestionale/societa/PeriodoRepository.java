package it.leonexiii.gestionale.societa;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface PeriodoRepository extends JpaRepository<PeriodoStagione, UUID> {

    List<PeriodoStagione> findByStagioneIdOrderByDal(UUID stagioneId);
}
