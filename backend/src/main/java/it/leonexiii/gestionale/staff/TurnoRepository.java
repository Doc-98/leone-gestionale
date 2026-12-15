package it.leonexiii.gestionale.staff;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface TurnoRepository extends JpaRepository<Turno, UUID> {

    /** Id che non corrisponde a nessun turno, per «non escludere niente» in {@link #sovrapposto}. */
    UUID NESSUNO = new UUID(0, 0);

    @Query("""
        select t from Turno t left join fetch t.postazione left join fetch t.mansioneViva
        where t.personaId = :personaId and t.data between :da and :a
        order by t.data, t.inizio
        """)
    List<Turno> diPersona(UUID personaId, LocalDate da, LocalDate a);

    @Query("""
        select t from Turno t left join fetch t.postazione p left join fetch t.mansioneViva
        where t.data between :da and :a and t.impiantoId in :impianti
        order by t.data, t.inizio, p.ordine
        """)
    List<Turno> nelPeriodo(LocalDate da, LocalDate a, Collection<UUID> impianti);

    /** Turni pianificati della persona che si accavallano con l'orario indicato (escluso un turno, per le modifiche: altrimenti NESSUNO). */
    @Query("""
        select count(t) > 0 from Turno t
        where t.personaId = :personaId and t.stato = 'PIANIFICATO' and t.data = :data
          and t.inizio < :fine and t.fine > :inizio and t.id <> :escluso
        """)
    boolean sovrapposto(UUID personaId, LocalDate data, LocalTime inizio, LocalTime fine, UUID escluso);

    /** Un altro turno pianificato sulla stessa postazione che si accavalla (una postazione = una persona alla volta). */
    @Query("""
        select t from Turno t
        where t.postazione.id = :postazioneId and t.stato = 'PIANIFICATO' and t.data = :data
          and t.inizio < :fine and t.fine > :inizio and t.id <> :escluso
        order by t.inizio
        """)
    List<Turno> sullaPostazione(UUID postazioneId, LocalDate data, LocalTime inizio, LocalTime fine, UUID escluso);

    @Query("select count(t) > 0 from Turno t where t.postazione.id = :postazioneId and t.data = :data and t.inizio = :inizio and t.stato = 'PIANIFICATO'")
    boolean esisteGia(UUID postazioneId, LocalDate data, LocalTime inizio);

    @Query("select count(t) from Turno t where t.postazione.id = :postazioneId and t.data >= :da and t.stato = 'PIANIFICATO'")
    long futuriSuPostazione(UUID postazioneId, LocalDate da);

    /** Turni pianificati di una postazione da adesso in poi (oggi dopo l'ora indicata): sono quelli «in corso» (ADR 0030). */
    @Query("""
        select t from Turno t
        where t.postazione.id = :postazioneId and t.stato = 'PIANIFICATO'
          and (t.data > :oggi or (t.data = :oggi and t.inizio > :ora))
        order by t.data, t.inizio
        """)
    List<Turno> futuriPianificati(UUID postazioneId, LocalDate oggi, LocalTime ora);

    /** Per postazione: [id, tutti i turni, quelli futuri pianificati, quelli futuri pianificati e assegnati]. */
    @Query("""
        select t.postazione.id, count(t),
               coalesce(sum(case when t.stato = 'PIANIFICATO' and (t.data > :oggi or (t.data = :oggi and t.inizio > :ora)) then 1 else 0 end), 0),
               coalesce(sum(case when t.stato = 'PIANIFICATO' and t.personaId is not null and (t.data > :oggi or (t.data = :oggi and t.inizio > :ora)) then 1 else 0 end), 0),
               coalesce(sum(case when t.data < :oggi or (t.data = :oggi and t.inizio <= :ora) then 1 else 0 end), 0)
        from Turno t where t.postazione.id in :postazioni group by t.postazione.id
        """)
    List<Object[]> contiPerPostazione(Collection<UUID> postazioni, LocalDate oggi, LocalTime ora);

    /** Per mansione: [id, tutti i turni (anche di postazioni già eliminate), quelli futuri pianificati, quelli già passati]. */
    @Query("""
        select t.mansioneId, count(t),
               coalesce(sum(case when t.stato = 'PIANIFICATO' and (t.data > :oggi or (t.data = :oggi and t.inizio > :ora)) then 1 else 0 end), 0),
               coalesce(sum(case when t.data < :oggi or (t.data = :oggi and t.inizio <= :ora) then 1 else 0 end), 0)
        from Turno t where t.mansioneId in :mansioni group by t.mansioneId
        """)
    List<Object[]> contiPerMansione(Collection<UUID> mansioni, LocalDate oggi, LocalTime ora);

    /** Eliminando la postazione, i suoi turni ne tengono il nome di allora. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Turno t set t.postazioneNome = :nome where t.postazione.id = :postazioneId")
    int copiaNomePostazione(UUID postazioneId, String nome);

    /** Eliminando la mansione, i suoi turni ne tengono il nome e la colonna del foglio ore di allora. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Turno t set t.mansioneNome = :nome, t.voceFoglioOre = :voce where t.mansioneId = :mansioneId")
    int copiaMansione(UUID mansioneId, String nome, String voce);

    /** Ci sono turni di quella mansione (forse eliminata) negli impianti indicati? */
    boolean existsByMansioneIdAndImpiantoIdIn(UUID mansioneId, Collection<UUID> impianti);

    /** Turni in programma senza persona, con la postazione ancora viva, nel periodo (per gli avvisi dei turni scoperti). */
    @Query("""
        select t from Turno t join fetch t.postazione p
        where t.personaId is null and t.stato = 'PIANIFICATO' and t.data between :da and :a
        order by t.data, t.inizio, p.ordine
        """)
    List<Turno> scopertiTra(LocalDate da, LocalDate a);
}
