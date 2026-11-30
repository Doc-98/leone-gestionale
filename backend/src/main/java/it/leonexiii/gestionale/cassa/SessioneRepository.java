package it.leonexiii.gestionale.cassa;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface SessioneRepository extends JpaRepository<Sessione, UUID> {

    Optional<Sessione> findByCassaIdAndChiusaIlIsNull(UUID cassaId);

    /** L'ultima chiusura di una cassa (da lì riparte la sessione dopo, con il fondo lasciato). */
    Optional<Sessione> findFirstByCassaIdAndChiusaIlIsNotNullOrderByChiusaIlDesc(UUID cassaId);

    boolean existsByChiusaIlIsNull();

    /** Le sessioni chiuse di una cassa che si sovrappongono all'intervallo (dal &lt; fine, chiusa il &ge; inizio). */
    List<Sessione> findByCassaIdAndDalLessThanAndChiusaIlGreaterThanEqual(UUID cassaId, Instant fine, Instant inizio);

    /** Una sessione chiusa di quella cassa contiene l'istante: dal &lt; istante &le; chiusa il. */
    boolean existsByCassaIdAndDalLessThanAndChiusaIlGreaterThanEqual(UUID cassaId, Instant dal, Instant chiusaIl);

    /** Quante volte una cassa è stata aperta (le sessioni dello storico, anche quella in corso). */
    long countByCassaId(UUID cassaId);

    /** Le chiusure di una cassa nello storico (senza quella in corso). */
    long countByCassaIdAndChiusaIlIsNotNull(UUID cassaId);

    /** All'eliminazione di una cassa: il suo nome si copia in tutte le sue sessioni. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Sessione s set s.cassaNome = :nome where s.cassaId = :cassaId")
    int copiaNomeCassa(UUID cassaId, String nome);

    List<Sessione> findByChiusaIlIsNull();

    long countByDaControllareTrueAndControllataIlIsNullAndChiusaIlIsNotNull();

    /** In cassaforte: chiuse dopo «dal», con qualcosa messo da parte e non ancora portate in banca. */
    List<Sessione> findByChiusaIlGreaterThanEqualAndVersamentoIdIsNullAndPerCassaforteGreaterThanOrderByChiusaIl(Instant dal, java.math.BigDecimal zero);

    List<Sessione> findByVersamentoId(UUID versamento);

    /** Le chiusure tra «da» (compreso) e «a» (escluso), le più recenti per prime. */
    List<Sessione> findByChiusaIlGreaterThanEqualAndChiusaIlLessThanOrderByChiusaIlDesc(Instant da, Instant a);
}
