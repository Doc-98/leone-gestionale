package it.leonexiii.gestionale.pianovasca;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface AttesaRepository extends JpaRepository<Attesa, UUID> {

    /** Chi aspetta nei turni indicati, nell'ordine della lista (vedi {@link Attesa#ORDINE}). */
    @Query("select a from Attesa a where a.stato = 'IN_ATTESA' and a.lezioneId in :lezioni order by case when a.passaggioId is not null then 0 when a.richiestaId is not null and a.ordineCampagna is not null then 1 else 2 end, case when a.passaggioId is null and a.richiestaId is not null and a.ordineCampagna is not null then a.ordineCampagna else 0 end, a.aggiuntaIl, a.id")
    List<Attesa> inAttesa(Collection<UUID> lezioni);

    @Query("select distinct a.lezioneId from Attesa a where a.stato = 'IN_ATTESA'")
    List<UUID> turniConAttesa();

    @Query("select a from Attesa a where a.stato = 'IN_ATTESA' and a.personaId = :personaId order by a.aggiuntaIl")
    List<Attesa> inAttesaDi(UUID personaId);

    @Query("select a from Attesa a where a.stato = 'IN_ATTESA' and a.lezioneId = :lezioneId and a.personaId = :personaId")
    Optional<Attesa> inAttesa(UUID lezioneId, UUID personaId);

    /** Le voci con «fino al» già passato (vale fino a fine giornata: il giorno dopo escono). */
    @Query("select a.id from Attesa a where a.stato = 'IN_ATTESA' and a.finoAl is not null and a.finoAl < :oggi order by a.finoAl, a.id")
    List<UUID> scadute(java.time.LocalDate oggi);

    @Query("select a from Attesa a where a.stato = 'IN_ATTESA' and a.passaggioId = :passaggioId")
    List<Attesa> delPassaggio(UUID passaggioId);
}
