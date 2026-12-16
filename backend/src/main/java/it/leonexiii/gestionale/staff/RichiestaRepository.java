package it.leonexiii.gestionale.staff;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface RichiestaRepository extends JpaRepository<RichiestaTurno, UUID> {

    String CON_TURNI = "select r from RichiestaTurno r join fetch r.turno t left join fetch t.postazione p left join fetch t.mansioneViva "
        + "left join fetch r.turnoCollega tc left join fetch tc.postazione pc left join fetch tc.mansioneViva ";

    /** Le richieste che ho fatto o che mi riguardano come collega, dalle più recenti. */
    @Query(CON_TURNI + "where r.richiedenteId = :persona or r.collegaId = :persona order by r.creataIl desc")
    List<RichiestaTurno> diPersona(UUID persona);

    /** Sostituzioni aperte (nessun collega ancora) negli impianti indicati. */
    @Query(CON_TURNI + "where r.tipo = 'SOSTITUZIONE' and r.stato = 'IN_ATTESA_COLLEGA' and r.collegaId is null and t.impiantoId in :impianti order by t.data, t.inizio")
    List<RichiestaTurno> sostituzioniAperte(Collection<UUID> impianti);

    @Query(CON_TURNI + "where r.stato in :stati and t.impiantoId in :impianti order by r.creataIl")
    List<RichiestaTurno> perStato(Collection<StatoRichiesta> stati, Collection<UUID> impianti);

    @Query(CON_TURNI + "where r.id = :id")
    java.util.Optional<RichiestaTurno> conTurni(UUID id);

    /** Sostituzioni approvate sui turni del periodo: nel foglio ore si indica chi è stato sostituito. */
    @Query("select r from RichiestaTurno r join fetch r.turno t where r.tipo = 'SOSTITUZIONE' and r.stato = 'APPROVATA' and t.data between :da and :a")
    List<RichiestaTurno> sostituzioniApprovate(java.time.LocalDate da, java.time.LocalDate a);

    /** Le richieste ancora aperte su un turno delle postazioni indicate (come turno o come turno del collega in uno scambio). */
    @Query("""
        select distinct r from RichiestaTurno r join r.turno t left join r.turnoCollega tc
        where r.stato in :aperte and (t.postazione.id in :postazioni or tc.postazione.id in :postazioni)
        """)
    List<RichiestaTurno> apertePerPostazioni(Collection<UUID> postazioni, Collection<StatoRichiesta> aperte);

    /** Per ogni postazione, le richieste aperte che la toccano: [postazione, richiesta] (come turno). */
    @Query("select t.postazione.id, r.id from RichiestaTurno r join r.turno t where r.stato in :aperte and t.postazione.id in :postazioni")
    List<Object[]> apertePerTurno(Collection<UUID> postazioni, Collection<StatoRichiesta> aperte);

    /** Come {@link #apertePerTurno}, ma come turno del collega in uno scambio. */
    @Query("select tc.postazione.id, r.id from RichiestaTurno r join r.turnoCollega tc where r.stato in :aperte and tc.postazione.id in :postazioni")
    List<Object[]> apertePerTurnoCollega(Collection<UUID> postazioni, Collection<StatoRichiesta> aperte);

    /** Da gestire: in attesa di approvazione, più le sostituzioni aperte a tutti (nessun collega), negli impianti indicati. */
    @Query("select count(r) from RichiestaTurno r join r.turno t where t.impiantoId in :impianti and (r.stato = 'IN_ATTESA_APPROVAZIONE' "
        + "or (r.tipo = 'SOSTITUZIONE' and r.stato = 'IN_ATTESA_COLLEGA' and r.collegaId is null))")
    long contaDaGestire(Collection<UUID> impianti);
}
