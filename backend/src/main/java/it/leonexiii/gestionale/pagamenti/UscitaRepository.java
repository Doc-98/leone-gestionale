package it.leonexiii.gestionale.pagamenti;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface UscitaRepository extends JpaRepository<Uscita, UUID> {
    List<Uscita> findByDataBetweenOrderByDataDescRegistratoIlDesc(LocalDate da, LocalDate a);

    /** Registrati dopo «da» e fino ad «a» (compreso), per la cassa. */
    List<Uscita> findByRegistratoIlGreaterThanAndRegistratoIlLessThanEqualOrderByRegistratoIl(java.time.Instant da, java.time.Instant a);

    /** Quante uscite non annullate sono state registrate su una cassa dopo «dal». */
    long countByCassaIdAndRegistratoIlGreaterThanAndAnnullatoIlIsNull(java.util.UUID cassaId, java.time.Instant dal);

    /** Le uscite non annullate che restituiscono i contanti di quei pagamenti. */
    List<Uscita> findByPagamentoIdInAndAnnullatoIlIsNull(java.util.Collection<java.util.UUID> pagamenti);
}
