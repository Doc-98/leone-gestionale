package it.leonexiii.gestionale.identita;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface PersonaRepository extends JpaRepository<Persona, UUID> {

    /** Ricerca per nome/cognome, codice fiscale (anche parziale) e, se consentito, email o telefono. */
    @Query(value = """
        select * from persona p
        where lower(p.nome || ' ' || p.cognome) like :testo
           or lower(p.cognome || ' ' || p.nome) like :testo
           or upper(coalesce(p.codice_fiscale, '')) like :codiceFiscaleLike
           or (:conContatti and (lower(coalesce(p.email, '')) like :testo or lower(coalesce(p.telefono, '')) like :testo))
        order by p.cognome, p.nome, p.id
        limit :limite offset :offset
        """, nativeQuery = true)
    List<Persona> cerca(String testo, String codiceFiscaleLike, boolean conContatti, int limite, int offset);

    @Query(value = """
        select count(*) from persona p
        where lower(p.nome || ' ' || p.cognome) like :testo
           or lower(p.cognome || ' ' || p.nome) like :testo
           or upper(coalesce(p.codice_fiscale, '')) like :codiceFiscaleLike
           or (:conContatti and (lower(coalesce(p.email, '')) like :testo or lower(coalesce(p.telefono, '')) like :testo))
        """, nativeQuery = true)
    long contaCerca(String testo, String codiceFiscaleLike, boolean conContatti);

    /** Elenco paginato per la directory clienti, con ricerca testuale facoltativa e filtro minori. */
    @Query(value = """
        select * from persona p
        where (:filtraTesto = false
               or lower(p.nome || ' ' || p.cognome) like :testo
               or lower(p.cognome || ' ' || p.nome) like :testo
               or upper(coalesce(p.codice_fiscale, '')) like :codiceFiscaleLike
               or lower(coalesce(p.email, '')) like :testo
               or lower(coalesce(p.telefono, '')) like :testo)
          and (:soloMinori = false or (p.data_nascita is not null and p.data_nascita > :sogliaMinori))
        order by p.cognome, p.nome, p.id
        limit :limite offset :offset
        """, nativeQuery = true)
    List<Persona> elenco(boolean filtraTesto, String testo, String codiceFiscaleLike, boolean soloMinori, LocalDate sogliaMinori, int limite, int offset);

    @Query(value = """
        select count(*) from persona p
        where (:filtraTesto = false
               or lower(p.nome || ' ' || p.cognome) like :testo
               or lower(p.cognome || ' ' || p.nome) like :testo
               or upper(coalesce(p.codice_fiscale, '')) like :codiceFiscaleLike
               or lower(coalesce(p.email, '')) like :testo
               or lower(coalesce(p.telefono, '')) like :testo)
          and (:soloMinori = false or (p.data_nascita is not null and p.data_nascita > :sogliaMinori))
        """, nativeQuery = true)
    long contaElenco(boolean filtraTesto, String testo, String codiceFiscaleLike, boolean soloMinori, LocalDate sogliaMinori);

    @Query(value = """
        select * from persona p
        where p.id in (:ids)
          and (:filtraTesto = false
               or lower(p.nome || ' ' || p.cognome) like :testo
               or lower(p.cognome || ' ' || p.nome) like :testo
               or upper(coalesce(p.codice_fiscale, '')) like :codiceFiscaleLike
               or lower(coalesce(p.email, '')) like :testo
               or lower(coalesce(p.telefono, '')) like :testo)
          and (:soloMinori = false or (p.data_nascita is not null and p.data_nascita > :sogliaMinori))
        order by p.cognome, p.nome, p.id
        limit :limite offset :offset
        """, nativeQuery = true)
    List<Persona> elencoTraIds(java.util.Collection<UUID> ids, boolean filtraTesto, String testo, String codiceFiscaleLike, boolean soloMinori, LocalDate sogliaMinori, int limite, int offset);

    @Query(value = """
        select count(*) from persona p
        where p.id in (:ids)
          and (:filtraTesto = false
               or lower(p.nome || ' ' || p.cognome) like :testo
               or lower(p.cognome || ' ' || p.nome) like :testo
               or upper(coalesce(p.codice_fiscale, '')) like :codiceFiscaleLike
               or lower(coalesce(p.email, '')) like :testo
               or lower(coalesce(p.telefono, '')) like :testo)
          and (:soloMinori = false or (p.data_nascita is not null and p.data_nascita > :sogliaMinori))
        """, nativeQuery = true)
    long contaElencoTraIds(java.util.Collection<UUID> ids, boolean filtraTesto, String testo, String codiceFiscaleLike, boolean soloMinori, LocalDate sogliaMinori);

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
