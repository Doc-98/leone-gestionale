package it.leonexiii.gestionale.identita;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Un dispositivo registrato della società (tablet, PC) autorizzato per il Livello 2 (ADR 0003, ADR 0036). */
@Entity
@Table(name = "dispositivo_registrato")
class DispositivoRegistrato {

    static final String IN_ATTESA = "IN_ATTESA";
    static final String ATTIVO = "ATTIVO";
    static final String REVOCATO = "REVOCATO";

    @Id
    private UUID id;

    @Column(nullable = false, length = 120)
    private String nome;

    @Column(length = 160)
    private String postazione;

    @Column(name = "impianto_id")
    private UUID impiantoId;

    @Column(nullable = false, length = 16)
    private String stato;

    @Column(name = "codice_abbinamento_hash", length = 64)
    private String codiceAbbinamentoHash;

    @Column(name = "codice_scade_il")
    private Instant codiceScadeIl;

    @Column(name = "token_hash", length = 64, unique = true)
    private String tokenHash;

    @Column(name = "creato_il", nullable = false)
    private Instant creatoIl;

    @Column(name = "creato_da")
    private UUID creatoDa;

    @Column(name = "abbinato_il")
    private Instant abbinatoIl;

    @Column(name = "ultimo_uso_il")
    private Instant ultimoUsoIl;

    @Column(name = "revocato_il")
    private Instant revocatoIl;

    @Column(name = "revocato_da")
    private UUID revocatoDa;

    @Column(name = "motivo_revoca", length = 250)
    private String motivoRevoca;

    protected DispositivoRegistrato() {}

    DispositivoRegistrato(String nome, String postazione, UUID impiantoId, String codiceHash, Instant scadeIl, Instant creatoIl, UUID creatoDa) {
        this.id = UUID.randomUUID();
        this.nome = nome;
        this.postazione = postazione;
        this.impiantoId = impiantoId;
        this.stato = IN_ATTESA;
        this.codiceAbbinamentoHash = codiceHash;
        this.codiceScadeIl = scadeIl;
        this.creatoIl = creatoIl;
        this.creatoDa = creatoDa;
    }

    void modifica(String nome, String postazione, UUID impiantoId) {
        this.nome = nome;
        this.postazione = postazione;
        this.impiantoId = impiantoId;
    }

    void preparaNuovoCodice(String codiceHash, Instant scadeIl) {
        this.stato = IN_ATTESA;
        this.codiceAbbinamentoHash = codiceHash;
        this.codiceScadeIl = scadeIl;
        this.tokenHash = null;
        this.revocatoIl = null;
        this.revocatoDa = null;
        this.motivoRevoca = null;
    }

    void attiva(String tokenHash, Instant adesso) {
        this.stato = ATTIVO;
        this.tokenHash = tokenHash;
        this.codiceAbbinamentoHash = null;
        this.codiceScadeIl = null;
        this.abbinatoIl = adesso;
        this.ultimoUsoIl = adesso;
        this.revocatoIl = null;
        this.revocatoDa = null;
        this.motivoRevoca = null;
    }

    void revoca(Instant adesso, UUID da, String motivo) {
        this.stato = REVOCATO;
        this.tokenHash = null;
        this.codiceAbbinamentoHash = null;
        this.codiceScadeIl = null;
        this.revocatoIl = adesso;
        this.revocatoDa = da;
        this.motivoRevoca = motivo;
    }

    void segnaUso(Instant adesso) {
        this.ultimoUsoIl = adesso;
    }

    UUID getId() { return id; }
    String getNome() { return nome; }
    String getPostazione() { return postazione; }
    UUID getImpiantoId() { return impiantoId; }
    String getStato() { return stato; }
    String getCodiceAbbinamentoHash() { return codiceAbbinamentoHash; }
    Instant getCodiceScadeIl() { return codiceScadeIl; }
    String getTokenHash() { return tokenHash; }
    Instant getCreatoIl() { return creatoIl; }
    UUID getCreatoDa() { return creatoDa; }
    Instant getAbbinatoIl() { return abbinatoIl; }
    Instant getUltimoUsoIl() { return ultimoUsoIl; }
    Instant getRevocatoIl() { return revocatoIl; }
    UUID getRevocatoDa() { return revocatoDa; }
    String getMotivoRevoca() { return motivoRevoca; }
}
