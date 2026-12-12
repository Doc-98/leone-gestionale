package it.leonexiii.gestionale.campagne;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface PropostaRepository extends JpaRepository<Proposta, UUID> {

    List<Proposta> findByRichiestaIdInOrderByNumeroDesc(Collection<UUID> richieste);

    List<Proposta> findByRichiestaIdOrderByNumeroDesc(UUID richiestaId);

    /** Le proposte aperte della campagna oltre la scadenza (scade a fine giornata: il giorno dopo è «oltre»). */
    @Query("select p from Proposta p, Richiesta r where r.id = p.richiestaId and r.campagnaId = :campagna and p.stato = 'APERTA' and p.scadeIl < :oggi")
    List<Proposta> scaduteDa(@Param("campagna") UUID campagna, @Param("oggi") LocalDate oggi);

    /**
     * Chi occupa un turno con una proposta in bozza, aperta o accettata (in una campagna aperta; chi è già iscritto dalla campagna non tiene più un posto: lo occupa l'iscrizione): turno, persona, campagna.
     * Le tabelle sono del modulo.
     */
    @Query(value = """
        select pt.lezione_id, r.persona_id, c.id
        from proposta p join richiesta r on r.id = p.richiesta_id join campagna c on c.id = r.campagna_id
             join proposta_turno pt on pt.proposta_id = p.id
        where p.stato in ('BOZZA', 'APERTA', 'ACCETTATA') and r.stato <> 'ISCRITTA' and c.stato = 'APERTA' and pt.lezione_id in (:lezioni)
        """, nativeQuery = true)
    List<Object[]> occupantiDeiTurni(@Param("lezioni") Collection<UUID> lezioni);

    /** Come sopra, solo campagne aperte (i posti tenuti fuori dalla campagna). */
    @Query(value = """
        select pt.lezione_id, r.persona_id, c.id
        from proposta p join richiesta r on r.id = p.richiesta_id join campagna c on c.id = r.campagna_id
             join proposta_turno pt on pt.proposta_id = p.id
        where p.stato in ('BOZZA', 'APERTA', 'ACCETTATA') and r.stato <> 'ISCRITTA' and c.stato = 'APERTA' and pt.lezione_id in (:lezioni)
        """, nativeQuery = true)
    List<Object[]> occupantiNelleAperte(@Param("lezioni") Collection<UUID> lezioni);

    /** Le proposte che occupano un posto nel corso della campagna senza un turno («posto nel livello»): corso, persona. */
    @Query(value = """
        select r.corso_id, r.persona_id
        from proposta p join richiesta r on r.id = p.richiesta_id
        where r.campagna_id = :campagna and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA') and r.stato <> 'ISCRITTA'
              and not exists (select 1 from proposta_turno pt where pt.proposta_id = p.id)
        """, nativeQuery = true)
    List<Object[]> senzaTurno(@Param("campagna") UUID campagna);

    /** Quante richieste (non annullate o annullate: restano nello storico) usano il turno, come preferenza o in una proposta. */
    @Query(value = """
        select count(distinct x.richiesta_id) from (
            select richiesta_id from richiesta_preferenza where lezione_id = :lezione
            union all
            select p.richiesta_id from proposta p join proposta_turno pt on pt.proposta_id = p.id where pt.lezione_id = :lezione
        ) x
        """, nativeQuery = true)
    int richiesteDelTurno(@Param("lezione") UUID lezione);

    /** Chi ha una proposta di RICONFERMA in bozza, aperta o accettata (in questa campagna) sui turni indicati: turno, persona. */
    @Query(value = """
        select pt.lezione_id, r.persona_id
        from proposta p join richiesta r on r.id = p.richiesta_id join proposta_turno pt on pt.proposta_id = p.id
        where r.campagna_id = :campagna and r.tipo = 'RICONFERMA' and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA') and pt.lezione_id in (:lezioni)
        """, nativeQuery = true)
    List<Object[]> riconfermeSuiTurni(@Param("campagna") UUID campagna, @Param("lezioni") Collection<UUID> lezioni);

    /** Le persone con una proposta di RICONFERMA senza turno nel corso (posto nel livello): corso, persona. */
    @Query(value = """
        select r.corso_id, r.persona_id
        from proposta p join richiesta r on r.id = p.richiesta_id
        where r.campagna_id = :campagna and r.tipo = 'RICONFERMA' and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA')
              and not exists (select 1 from proposta_turno pt where pt.proposta_id = p.id)
        """, nativeQuery = true)
    List<Object[]> riconfermeSenzaTurno(@Param("campagna") UUID campagna);

    // ── Fase 3: griglia di assegnazione ─────────────────────────────────────

    /**
     * Chi occupa un posto in questa campagna sui turni indicati (bozza, aperta o accettata; chi è già iscritto è nelle iscrizioni):
     * turno, richiesta, persona, stato della proposta.
     */
    @Query(value = """
        select pt.lezione_id, r.id, r.persona_id, p.stato
        from proposta p join richiesta r on r.id = p.richiesta_id join proposta_turno pt on pt.proposta_id = p.id
        where r.campagna_id = :campagna and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA') and r.stato <> 'ISCRITTA' and pt.lezione_id in (:lezioni)
        """, nativeQuery = true)
    List<Object[]> occupantiDellaCampagna(@Param("campagna") UUID campagna, @Param("lezioni") Collection<UUID> lezioni);

    /** Come sopra, per tutta la campagna (anche le proposte che occupano senza turno): richiesta, persona, lezione (null se senza turno). */
    @Query(value = """
        select r.id, r.persona_id, pt.lezione_id
        from proposta p join richiesta r on r.id = p.richiesta_id left join proposta_turno pt on pt.proposta_id = p.id
        where r.campagna_id = :campagna and p.stato in ('BOZZA', 'APERTA', 'ACCETTATA') and r.stato <> 'ISCRITTA'
        """, nativeQuery = true)
    List<Object[]> turniChiTieneLaCampagna(@Param("campagna") UUID campagna);

    /** Quante richieste hanno una bozza, per corso. */
    @Query(value = """
        select r.corso_id, count(distinct r.id)
        from proposta p join richiesta r on r.id = p.richiesta_id
        where r.campagna_id = :campagna and p.stato = 'BOZZA'
        group by r.corso_id
        """, nativeQuery = true)
    List<Object[]> richiesteConBozzaPerCorso(@Param("campagna") UUID campagna);
}
