package it.leonexiii.gestionale.staff;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface TariffaRepository extends JpaRepository<Tariffa, UUID> {
    List<Tariffa> findByMansioneIdIn(Collection<UUID> mansioni);

    /** Eliminando la mansione le sue tariffe restano nello storico dei compensi, con il nome di allora. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Tariffa t set t.mansioneNome = :nome where t.mansioneId = :mansioneId")
    int copiaNomeMansione(UUID mansioneId, String nome);
}
