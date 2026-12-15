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

    /** Riconferme per stato (le richieste nuove hanno i loro contatori). */
    @Query("select r.stato, count(r) from Richiesta r where r.campagnaId = :campagna and r.tipo = 'RICONFERMA' group by r.stato")
    List<Object[]> contaPerStato(@Param("campagna") UUID campagna);

    /** Riconferme per corso e stato. */
    @Query("select r.corsoId, r.stato, count(r) from Richiesta r where r.campagnaId = :campagna and r.tipo = 'RICONFERMA' group by r.corsoId, r.stato")
    List<Object[]> contaPerCorsoEStato(@Param("campagna") UUID campagna);

    /** Chi ha un'iscrizione di provenienza tra quelle indicate, nella campagna (per chiuderle all'apertura). */
    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.tipo = 'RICONFERMA' and r.stato <> 'ANNULLATA' and r.iscrizioneProvenienzaId is not null")
    List<Richiesta> conProvenienza(@Param("campagna") UUID campagna);

    // ── Richieste nuove (fase 2) ────────────────────────────────────────────

    /** Le richieste nuove per stato. */
    @Query("select r.stato, count(r) from Richiesta r where r.campagnaId = :campagna and r.tipo = 'NUOVA' group by r.stato")
    List<Object[]> nuoveContaPerStato(@Param("campagna") UUID campagna);

    /** Le richieste nuove non annullate, per corso. */
    @Query("select r.corsoId, count(r) from Richiesta r where r.campagnaId = :campagna and r.tipo = 'NUOVA' and r.stato <> 'ANNULLATA' group by r.corsoId")
    List<Object[]> nuovePerCorso(@Param("campagna") UUID campagna);

    @Query("select count(r) from Richiesta r where r.campagnaId = :campagna and r.tipo = 'NUOVA' and r.stato <> 'ANNULLATA'")
    long nuoveNonAnnullate(@Param("campagna") UUID campagna);

    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.tipo = 'NUOVA' and r.stato <> 'ANNULLATA'")
    List<Richiesta> nuove(@Param("campagna") UUID campagna);

    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.corsoId = :corso and r.tipo = 'NUOVA' and r.stato <> 'ANNULLATA'")
    List<Richiesta> nuoveDelCorso(@Param("campagna") UUID campagna, @Param("corso") UUID corso);

    /** Le riconferme del corso che la griglia di assegnazione può mostrare (da proporre, proposte o accettate). */
    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.corsoId = :corso and r.tipo = 'RICONFERMA' and r.stato in ('DA_PROPORRE', 'PROPOSTA', 'ACCETTATA')")
    List<Richiesta> riconfermeAttiveDelCorso(@Param("campagna") UUID campagna, @Param("corso") UUID corso);

    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.personaId = :persona and r.tipo = 'NUOVA' and r.stato not in ('ANNULLATA', 'RINUNCIATA', 'CHIUSA')")
    List<Richiesta> nuoveAttiveDi(@Param("campagna") UUID campagna, @Param("persona") UUID persona);

    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.personaId = :persona and r.tipo = 'RICONFERMA' and r.stato not in ('ANNULLATA', 'RINUNCIATA', 'CHIUSA', 'SCADUTA')")
    List<Richiesta> riconfermeValideDi(@Param("campagna") UUID campagna, @Param("persona") UUID persona);

    /** Le richieste della campagna per queste persone (qualsiasi tipo e stato, annullate escluse). */
    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.personaId in :persone and r.stato <> 'ANNULLATA'")
    List<Richiesta> diPersone(@Param("campagna") UUID campagna, @Param("persone") Collection<UUID> persone);

    boolean existsByCodice(String codice);

    List<Richiesta> findByCodice(String codice);

    @Query("select r from Richiesta r where r.tipo = 'NUOVA' and r.codice like concat('%', :finale)")
    List<Richiesta> conFinale(@Param("finale") String finale);

    List<Richiesta> findByDaRichiestaId(UUID daRichiestaId);

    // ── Fase 4 ──────────────────────────────────────────────────────────────

    /** La richiesta di un abbonamento (l'acconto pagato cerca la richiesta dall'abbonamento). */
    List<Richiesta> findByAbbonamentoId(UUID abbonamentoId);

    /** Le richieste accettate con un abbonamento (acconto) della campagna. */
    @Query("select r from Richiesta r where r.campagnaId = :campagna and r.stato = 'ACCETTATA' and r.abbonamentoId is not null")
    List<Richiesta> accettateConAbbonamento(@Param("campagna") UUID campagna);
}
