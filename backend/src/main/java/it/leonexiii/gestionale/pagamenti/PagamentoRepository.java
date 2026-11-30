package it.leonexiii.gestionale.pagamenti;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface PagamentoRepository extends JpaRepository<Pagamento, UUID> {
    @Query("select distinct p from Pagamento p join p.voci v where v.addebitoId in :addebiti")
    List<Pagamento> diAddebiti(Collection<UUID> addebiti);

    List<Pagamento> findByPaganteId(UUID paganteId);

    List<Pagamento> findByDataBetweenOrderByDataDescRegistratoIlDesc(LocalDate da, LocalDate a);

    /** Registrati dopo «da» e fino ad «a» (compreso), per la cassa. */
    List<Pagamento> findByRegistratoIlGreaterThanAndRegistratoIlLessThanEqualOrderByRegistratoIl(java.time.Instant da, java.time.Instant a);

    @Query("select distinct p from Pagamento p join p.metodi m where m.incassatoIl is null and p.annullatoIl is null")
    List<Pagamento> conDaIncassare();

    @Query("select p from Pagamento p join p.metodi m where m.id = :metodoUsato")
    Optional<Pagamento> conMetodoUsato(UUID metodoUsato);

    /** Per ogni metodo: quanti pagamenti non annullati hanno ancora una parte da incassare. Righe [metodoId, quanti]. */
    @Query("select m.metodoId, count(distinct p.id) from Pagamento p join p.metodi m "
        + "where m.metodoId is not null and m.incassatoIl is null and p.annullatoIl is null group by m.metodoId")
    List<Object[]> daIncassarePerMetodo();

    /** Quanti pagamenti non annullati sono stati registrati su una cassa dopo «dal». */
    long countByCassaIdAndRegistratoIlGreaterThanAndAnnullatoIlIsNull(UUID cassaId, java.time.Instant dal);

    /** Il pagamento bloccato finché non finisce la transazione: due annulli insieme non si pestano i piedi. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Pagamento p where p.id = :id")
    Optional<Pagamento> bloccato(UUID id);

    /** Annullati dal «da» (compreso) all'«a» (escluso): per l'elenco «Annullamenti». */
    List<Pagamento> findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(java.time.Instant da, java.time.Instant a);
}
