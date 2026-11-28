package it.leonexiii.gestionale.staff;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface ModelloRepository extends JpaRepository<ModelloSettimanale, UUID> {

    @Query("select m from ModelloSettimanale m where m.impiantoId in :impianti order by m.validoDal desc")
    List<ModelloSettimanale> diImpianti(Collection<UUID> impianti);

    /** Per postazione: [id, quante righe delle settimane tipo la usano]. */
    @Query("select r.postazione.id, count(r) from ModelloRiga r where r.postazione.id in :postazioni group by r.postazione.id")
    List<Object[]> righePerPostazione(Collection<UUID> postazioni);

    /** Le righe delle settimane tipo non sono storico: eliminando la postazione spariscono. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from ModelloRiga r where r.postazione.id in :postazioni")
    int eliminaRighe(Collection<UUID> postazioni);
}
