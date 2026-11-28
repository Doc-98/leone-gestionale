package it.leonexiii.gestionale.staff;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

interface CoordinatoreSenzaGruppiRepository extends JpaRepository<CoordinatoreSenzaGruppi, CoordinatoreSenzaGruppi.Chiave> {

    List<CoordinatoreSenzaGruppi> findByPersonaIdAndImpiantoIdIn(java.util.UUID personaId, Collection<java.util.UUID> impianti);

    List<CoordinatoreSenzaGruppi> findByImpiantoIdAndPersonaIdIn(java.util.UUID impiantoId, Collection<java.util.UUID> persone);
}
