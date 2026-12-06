package it.leonexiii.gestionale.campagne;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface CampagnaRepository extends JpaRepository<Campagna, UUID> {

    /**
     * La campagna con la riga bloccata fino a fine transazione: ogni azione che cambia gli occupati comincia da qui, così due
     * persone che lavorano insieme sull'ultimo posto si mettono in fila (ADR 0026, «Conseguenze»).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from Campagna c where c.id = :id")
    Optional<Campagna> bloccata(@Param("id") UUID id);

    List<Campagna> findByStagioneIdOrderByCreataIlDesc(UUID stagioneId);

    List<Campagna> findAllByOrderByCreataIlDesc();

    List<Campagna> findByStatoAndScadenzaAutomaticaTrue(StatoCampagna stato);

    long countByPeriodoId(UUID periodoId);

    long countByPeriodoIdAndStatoNot(UUID periodoId, StatoCampagna stato);

    long countByStagioneId(UUID stagioneId);

    /** Le campagne aperte della stagione che hanno uno di questi corsi (tranne la campagna indicata). */
    @Query("select distinct c from Campagna c join c.corsi k where k in :corsi and c.stato = 'APERTA' and c.stagioneId = :stagione and c.id <> :escludi")
    List<Campagna> apertePerCorsi(@Param("corsi") Collection<UUID> corsi, @Param("stagione") UUID stagione, @Param("escludi") UUID escludi);
}
