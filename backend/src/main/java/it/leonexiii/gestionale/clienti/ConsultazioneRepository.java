package it.leonexiii.gestionale.clienti;

import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

interface ConsultazioneRepository extends JpaRepository<ConsultazioneScheda, UUID> {

    List<ConsultazioneScheda> findAllByOrderByIstanteDesc(Pageable pageable);

    List<ConsultazioneScheda> findByDispositivoIdOrderByIstanteDesc(UUID dispositivoId, Pageable pageable);

    List<ConsultazioneScheda> findByPersonaIdOrderByIstanteDesc(UUID personaId, Pageable pageable);

    List<ConsultazioneScheda> findByDispositivoIdAndPersonaIdOrderByIstanteDesc(UUID dispositivoId, UUID personaId, Pageable pageable);
}
