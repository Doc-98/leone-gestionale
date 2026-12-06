package it.leonexiii.gestionale.campagne;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface RichiesteCampagnaRepository extends JpaRepository<Richiesta, UUID> {

    List<Richiesta> findByCampagnaId(UUID campagnaId);

    /** Solo l'id della campagna, senza caricare la richiesta: si blocca prima la campagna, poi si legge la richiesta (così lo stato è fresco). */
    @Query("select r.campagnaId from Richiesta r where r.id = :id")
    Optional<UUID> campagnaDi(@Param("id") UUID id);

    List<Richiesta> findByPersonaId(UUID personaId);

    /** Le riconferme non annullate della campagna per queste persone. */
    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.tipo = 'RICONFERMA' and r.stato <> 'ANNULLATA' and r.personaId in :persone")
    List<Richiesta> riconfermeDi(@Param("campagna") UUID campagna, @Param("persone") Collection<UUID> persone);

    @Query("select count(r) from Richiesta r where r.campagnaId = :campagna and r.corsoId = :corso and r.stato <> 'ANNULLATA'")
    long nonAnnullatePerCorso(@Param("campagna") UUID campagna, @Param("corso") UUID corso);

    @Query("select count(r) from Richiesta r where r.campagnaId = :campagna and r.stato <> 'ANNULLATA'")
    long nonAnnullate(@Param("campagna") UUID campagna);

    /** Richieste per stato. */
    @Query("select r.stato, count(r) from Richiesta r where r.campagnaId = :campagna group by r.stato")
    List<Object[]> contaPerStato(@Param("campagna") UUID campagna);

    /** Richieste per corso e stato. */
    @Query("select r.corsoId, r.stato, count(r) from Richiesta r where r.campagnaId = :campagna group by r.corsoId, r.stato")
    List<Object[]> contaPerCorsoEStato(@Param("campagna") UUID campagna);

    /** Chi ha un'iscrizione di provenienza tra quelle indicate, nella campagna (per chiuderle all'apertura). */
    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.tipo = 'RICONFERMA' and r.stato <> 'ANNULLATA' and r.iscrizioneProvenienzaId is not null")
    List<Richiesta> conProvenienza(@Param("campagna") UUID campagna);
}
