package it.leonexiii.gestionale.campagne;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.UUID;

interface CampagnaTurnoRepository extends JpaRepository<CampagnaTurno, CampagnaTurno.Chiave> {

    @Query("select t from CampagnaTurno t where t.chiave.campagnaId = :campagna and t.chiave.lezioneId in :lezioni")
    List<CampagnaTurno> deiTurni(@Param("campagna") UUID campagna, @Param("lezioni") Collection<UUID> lezioni);
}
