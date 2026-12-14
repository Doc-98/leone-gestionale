package it.leonexiii.gestionale.clienti;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Chi ha aperto la scheda di un cliente, quando, con quale livello e da quale dispositivo (ADR 0003, ADR 0036). */
@Entity
@Table(name = "consultazione_scheda")
class ConsultazioneScheda {

    static final String COMPLETA = "COMPLETA";
    static final String ESSENZIALE = "ESSENZIALE";

    @Id
    private UUID id;
    @Column(name = "persona_id", nullable = false)
    private UUID personaId;
    @Column(name = "consultata_da", nullable = false)
    private UUID consultataDa;
    @Column(nullable = false)
    private Instant istante;
    @Column(name = "dispositivo_id")
    private UUID dispositivoId;
    @Column(name = "dispositivo_nome", length = 120)
    private String dispositivoNome;
    @Column(nullable = false, length = 16)
    private String livello = COMPLETA;

    protected ConsultazioneScheda() {}

    ConsultazioneScheda(UUID personaId, UUID consultataDa, Instant istante) {
        this(personaId, consultataDa, istante, COMPLETA, null, null);
    }

    ConsultazioneScheda(UUID personaId, UUID consultataDa, Instant istante, String livello, UUID dispositivoId, String dispositivoNome) {
        this.id = UUID.randomUUID();
        this.personaId = personaId;
        this.consultataDa = consultataDa;
        this.istante = istante;
        this.livello = livello;
        this.dispositivoId = dispositivoId;
        this.dispositivoNome = dispositivoNome;
    }

    UUID getId() { return id; }
    UUID getPersonaId() { return personaId; }
    UUID getConsultataDa() { return consultataDa; }
    Instant getIstante() { return istante; }
    UUID getDispositivoId() { return dispositivoId; }
    String getDispositivoNome() { return dispositivoNome; }
    String getLivello() { return livello; }
}
