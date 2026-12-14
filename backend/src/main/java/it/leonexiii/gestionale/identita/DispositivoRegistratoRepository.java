package it.leonexiii.gestionale.identita;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface DispositivoRegistratoRepository extends JpaRepository<DispositivoRegistrato, UUID> {

    Optional<DispositivoRegistrato> findByTokenHashAndStato(String tokenHash, String stato);

    Optional<DispositivoRegistrato> findByCodiceAbbinamentoHash(String codiceAbbinamentoHash);

    List<DispositivoRegistrato> findAllByOrderByNomeAsc();
}
