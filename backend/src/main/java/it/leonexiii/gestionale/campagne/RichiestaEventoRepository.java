package it.leonexiii.gestionale.campagne;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface RichiestaEventoRepository extends JpaRepository<RichiestaEvento, UUID> {

    List<RichiestaEvento> findByRichiestaIdOrderByNumeroDesc(UUID richiestaId);

    List<RichiestaEvento> findByRichiestaIdIn(Collection<UUID> richieste);
}
