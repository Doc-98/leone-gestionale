package it.leonexiii.gestionale.pagamenti;

import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface AddebitoRepository extends JpaRepository<Addebito, UUID> {
    List<Addebito> findByPersonaIdInOrderByScadenzaAscCreatoIlAsc(Collection<UUID> persone);

    List<Addebito> findByOrigineAndRiferimentoId(Pagamenti.Origine origine, UUID riferimentoId);

    /** Da pagare e già scaduti: non annullati, non crediti, con la scadenza prima di quel giorno (il saldo si guarda dopo). */
    @Query("select a from Addebito a where a.annullatoIl is null and a.importo > 0 and a.scadenza < :giorno")
    List<Addebito> scadutiPrima(LocalDate giorno);

    @Query("select a from Addebito a where a.personaId = :persona and a.annullatoIl is null and a.importo > 0 and a.scadenza < :giorno")
    List<Addebito> scadutiDiPrima(UUID persona, LocalDate giorno);

    /** Bloccati fino alla fine della transazione: due pagamenti dello stesso addebito non si accavallano. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Addebito a where a.id in :ids")
    List<Addebito> bloccati(Collection<UUID> ids);

    /** Per ogni offerta, quanti addebiti di quell'origine la citano (anche annullati). */
    @Query("select a.offertaId, count(a) from Addebito a where a.offertaId in :offerte and a.origine = :origine group by a.offertaId")
    List<Object[]> contaPerOfferta(Collection<UUID> offerte, Pagamenti.Origine origine);

    /** Annullati dal «da» (compreso) all'«a» (escluso): per l'elenco «Annullamenti». */
    List<Addebito> findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(java.time.Instant da, java.time.Instant a);
}
