package it.leonexiii.gestionale.clienti;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface CertificatoRepository extends JpaRepository<CertificatoMedico, UUID> {
    List<CertificatoMedico> findByPersonaIdOrderByScadenzaDesc(UUID personaId);

    /** Annullati dal «da» (compreso) all'«a» (escluso): per l'elenco «Annullamenti». */
    List<CertificatoMedico> findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(java.time.Instant da, java.time.Instant a);

    /** Persone con almeno un certificato non annullato ancora valido oggi. */
    @Query("select distinct c.personaId from CertificatoMedico c where c.annullatoIl is null and c.scadenza >= :oggi and (c.nonValidoDal is null or c.nonValidoDal > :oggi)")
    List<UUID> personeConCertificatoValido(LocalDate oggi);

    /** Tutti i certificati non annullati di un insieme di persone (per arricchire la pagina della directory). */
    List<CertificatoMedico> findByPersonaIdInAndAnnullatoIlIsNull(Collection<UUID> ids);
}
