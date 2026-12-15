package it.leonexiii.gestionale.identita;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface PersonaRepository extends JpaRepository<Persona, UUID> {

    /** Ricerca per nome e cognome (anche «cognome nome»), senza distinguere maiuscole e accenti di base. */
    @Query("""
        select p from Persona p
        where lower(concat(p.nome, ' ', p.cognome)) like :testo or lower(concat(p.cognome, ' ', p.nome)) like :testo
           or p.codiceFiscale = :codiceFiscale
        order by p.cognome, p.nome
        """)
    List<Persona> cerca(String testo, String codiceFiscale, org.springframework.data.domain.Pageable pagina);

    java.util.Optional<Persona> findByCodiceFiscale(String codiceFiscale);

    @Query("""
        select p from Persona p
        where lower(p.nome) = lower(:nome) and lower(p.cognome) = lower(:cognome) and p.dataNascita = :dataNascita
        """)
    List<Persona> perNomeCognomeData(String nome, String cognome, LocalDate dataNascita);

    /**
     * Persone con un account attivo e un ruolo valido oggi che ha il permesso (esplicito, non quello implicito di
     * ADMIN), nell'impianto indicato o in tutta la società.
     */
    @Query("""
        select distinct p from Persona p, Account a, AssegnazioneRuolo r, RuoloPermesso rp
        where a.persona = p and r.accountId = a.id and a.attivo = true
          and rp.chiave.ruolo = r.ruolo and rp.chiave.permesso = :permesso
          and (r.impiantoId is null or r.impiantoId = :impiantoId)
          and r.dal <= :giorno and (r.al is null or r.al >= :giorno)
        order by p.cognome, p.nome
        """)
    List<Persona> conPermesso(String permesso, UUID impiantoId, LocalDate giorno);

    /** La persona ha oggi un account attivo con il ruolo di sistema ADMIN (vale in tutta la società). */
    @Query("""
        select count(r) > 0 from Account a, AssegnazioneRuolo r
        where a.persona.id = :personaId and r.accountId = a.id and a.attivo = true and r.ruolo = 'ADMIN'
          and r.dal <= :giorno and (r.al is null or r.al >= :giorno)
        """)
    boolean haRuoloAdmin(UUID personaId, LocalDate giorno);
}
