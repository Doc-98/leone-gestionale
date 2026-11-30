package it.leonexiii.gestionale.annullamenti;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface MotivoRepository extends JpaRepository<MotivoAnnullamento, UUID> {
    List<MotivoAnnullamento> findAllByOrderByOrdineAscTestoAsc();
}
