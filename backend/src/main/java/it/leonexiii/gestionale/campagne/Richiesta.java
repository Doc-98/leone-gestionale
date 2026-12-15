package it.leonexiii.gestionale.campagne;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.List;
import java.util.UUID;

/** Una richiesta: una persona, un corso, una campagna (ADR 0026, §4). In fase 1 solo riconferme. */
@Entity
@Table(name = "richiesta")
class Richiesta {

    @Id
    private UUID id;
    @Column(name = "campagna_id", nullable = false)
    private UUID campagnaId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private TipoRichiesta tipo;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private StatoRichiesta stato;
    @Column(name = "persona_id", nullable = false)
    private UUID personaId;
    @Column(name = "richiedente_id")
    private UUID richiedenteId;
    @Column(name = "corso_id", nullable = false)
    private UUID corsoId;
    @Column(nullable = false)
    private int volte;
    @Column(name = "qualsiasi_turno", nullable = false)
    private boolean qualsiasiTurno;
    @Column(name = "stesso_turno", nullable = false)
    private boolean stessoTurno;
    private String codice;
    @Column(name = "arrivata_il", nullable = false)
    private Instant arrivataIl;
    @Enumerated(EnumType.STRING)
    private Canale canale;
    private String nota;
    @Column(nullable = false)
    private boolean tardiva;
    @Column(name = "da_corso_id")
    private UUID daCorsoId;
    @Column(name = "esito_usato")
    private String esitoUsato;
    @Column(name = "iscrizione_provenienza_id")
    private UUID iscrizioneProvenienzaId;
    @Column(name = "iscrizione_id")
    private UUID iscrizioneId;
    @Column(name = "abbonamento_id")
    private UUID abbonamentoId;
    @Column(name = "motivo_annullo")
    private String motivoAnnullo;
    @Column(name = "creata_il", nullable = false)
    private Instant creataIl;
    @Column(name = "creata_da")
    private UUID creataDa;

    @Column(name = "categoria_manuale")
    private Integer categoriaManuale;
    @Column(name = "categoria_corretta_da")
    private UUID categoriaCorrettaDa;
    @Column(name = "categoria_corretta_il")
    private Instant categoriaCorrettaIl;
    @Column(name = "categoria_nota")
    private String categoriaNota;
    @Column(name = "categoria_foto")
    private Integer categoriaFoto;
    @Column(name = "posizione_foto")
    private Integer posizioneFoto;
    @Column(name = "stesso_turno_di")
    private UUID stessoTurnoDi;
    @Column(name = "da_richiesta_id")
    private UUID daRichiestaId;
    /** Quando è stata «passata alla prossima» nello scorrimento (fase 4); vuoto = non saltata. Si azzera a ogni cambio di stato. */
    @Column(name = "saltata_il")
    private Instant saltataIl;
    /** «Aspetta fino al» della lista d'attesa (fase 4); vuoto = finché non la si toglie. */
    @Column(name = "aspetta_fino_al")
    private LocalDate aspettaFinoAl;

    /** I turni rifiutati dalla famiglia: non le si propongono più (finché non li rimette tra le preferenze). */
    @ElementCollection
    @CollectionTable(name = "richiesta_turno_escluso", joinColumns = @JoinColumn(name = "richiesta_id"))
    @Column(name = "lezione_id")
    private Set<UUID> turniEsclusi = new LinkedHashSet<>();

    /** I turni preferiti, in ordine (la prima preferenza è la posizione 0). */
    @ElementCollection
    @CollectionTable(name = "richiesta_preferenza", joinColumns = @JoinColumn(name = "richiesta_id"))
    @OrderColumn(name = "posizione")
    @Column(name = "lezione_id")
    private List<UUID> preferenze = new ArrayList<>();

    protected Richiesta() {}

    Richiesta(UUID campagnaId, TipoRichiesta tipo, UUID personaId, UUID corsoId, UUID creataDa, Instant ora) {
        this.id = UUID.randomUUID();
        this.campagnaId = campagnaId;
        this.tipo = tipo;
        this.stato = StatoRichiesta.DA_PROPORRE;
        this.personaId = personaId;
        this.corsoId = corsoId;
        this.volte = 1;
        this.arrivataIl = ora;
        this.creataIl = ora;
        this.creataDa = creataDa;
    }

    /** Una richiesta nuova: in graduatoria, con il suo codice di domanda. */
    static Richiesta nuova(UUID campagnaId, UUID personaId, UUID corsoId, String codice, Instant arrivataIl, Canale canale, UUID creataDa, Instant ora) {
        Richiesta r = new Richiesta(campagnaId, TipoRichiesta.NUOVA, personaId, corsoId, creataDa, ora);
        r.stato = StatoRichiesta.IN_GRADUATORIA;
        r.codice = codice;
        r.arrivataIl = arrivataIl;
        r.canale = canale;
        return r;
    }

    /** I dati che la famiglia sceglie e la segreteria può cambiare. */
    void scelte(int volte, boolean qualsiasiTurno, UUID richiedenteId, UUID stessoTurnoDi) {
        this.volte = volte;
        this.qualsiasiTurno = qualsiasiTurno;
        this.richiedenteId = richiedenteId;
        this.stessoTurnoDi = stessoTurnoDi;
    }

    void arrivataIl(Instant v) { this.arrivataIl = v; }
    void daRichiesta(UUID id) { this.daRichiestaId = id; }
    void foto(Integer categoria, Integer posizione) {
        this.categoriaFoto = categoria;
        this.posizioneFoto = posizione;
    }
    void categoriaCorretta(Integer indice, UUID da, Instant il, String nota) {
        this.categoriaManuale = indice;
        this.categoriaCorrettaDa = indice == null ? null : da;
        this.categoriaCorrettaIl = indice == null ? null : il;
        this.categoriaNota = indice == null ? null : nota;
    }

    /** Da qui in poi lo stato cambia solo da questo metodo: la macchina degli stati. */
    void passaA(StatoRichiesta nuovo, String azione) {
        stato.controllaPassaggio(nuovo, azione);
        this.stato = nuovo;
        this.saltataIl = null; // il segno «saltata» vale solo finché la richiesta resta dov'era
    }

    /** «Passa alla prossima»: torna in fondo alla coda dello scorrimento; non cambia stato né posizione in graduatoria. */
    void saltata(Instant ora) { this.saltataIl = ora; }

    void aspettaFinoAl(LocalDate giorno) { this.aspettaFinoAl = giorno; }

    /** L'abbonamento dell'acconto: la richiesta è accettata ma l'iscrizione ai turni arriva a rata pagata. */
    void abbonamento(UUID abbonamentoId) { this.abbonamentoId = abbonamentoId; }

    void provenienza(UUID daCorsoId, String esito, UUID iscrizioneProvenienzaId, int volte, boolean tardiva) {
        this.daCorsoId = daCorsoId;
        this.esitoUsato = esito;
        this.iscrizioneProvenienzaId = iscrizioneProvenienzaId;
        this.volte = Math.max(1, volte);
        this.tardiva = tardiva;
    }

    void nota(String nota) { this.nota = nota; }
    void corso(UUID corsoId) { this.corsoId = corsoId; }
    void stessoTurno(boolean v) { this.stessoTurno = v; }
    void iscritta(UUID iscrizioneId, UUID abbonamentoId) {
        this.iscrizioneId = iscrizioneId;
        this.abbonamentoId = abbonamentoId;
    }
    void annullata(String motivo) { this.motivoAnnullo = motivo; }

    Instant getSaltataIl() { return saltataIl; }
    LocalDate getAspettaFinoAl() { return aspettaFinoAl; }
    String getCodice() { return codice; }
    Canale getCanale() { return canale; }
    UUID getRichiedenteId() { return richiedenteId; }
    boolean isQualsiasiTurno() { return qualsiasiTurno; }
    String getCategoriaNota() { return categoriaNota; }
    Integer getCategoriaManuale() { return categoriaManuale; }
    Integer getCategoriaFoto() { return categoriaFoto; }
    Integer getPosizioneFoto() { return posizioneFoto; }
    UUID getStessoTurnoDi() { return stessoTurnoDi; }
    UUID getDaRichiestaId() { return daRichiestaId; }
    Set<UUID> getTurniEsclusi() { return turniEsclusi; }
    UUID getId() { return id; }
    UUID getCampagnaId() { return campagnaId; }
    TipoRichiesta getTipo() { return tipo; }
    StatoRichiesta getStato() { return stato; }
    UUID getPersonaId() { return personaId; }
    UUID getCorsoId() { return corsoId; }
    int getVolte() { return volte; }
    boolean isStessoTurno() { return stessoTurno; }
    Instant getArrivataIl() { return arrivataIl; }
    String getNota() { return nota; }
    boolean isTardiva() { return tardiva; }
    UUID getDaCorsoId() { return daCorsoId; }
    String getEsitoUsato() { return esitoUsato; }
    UUID getIscrizioneProvenienzaId() { return iscrizioneProvenienzaId; }
    UUID getIscrizioneId() { return iscrizioneId; }
    UUID getAbbonamentoId() { return abbonamentoId; }
    String getMotivoAnnullo() { return motivoAnnullo; }
    Instant getCreataIl() { return creataIl; }
    List<UUID> getPreferenze() { return preferenze; }
}
