package it.leonexiii.gestionale.campagne;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Le forme JSON dell'API delle campagne (contratto della fase 1). Orari «HH:MM», date «AAAA-MM-GG». */
final class Dto {

    private Dto() {}

    // ── Comuni ──────────────────────────────────────────────────────────────

    /** posti = il limite della campagna in quel turno (i posti del turno se non l'ha cambiato), postiTurno = i posti del turno; null = senza limite (liberi null); stessoOrario: stesso giorno e ora del turno di provenienza; preferenza: 1 = la prima. */
    record TurnoBreve(UUID lezioneId, int giornoSettimana,
                      @JsonFormat(pattern = "HH:mm") LocalTime inizio, @JsonFormat(pattern = "HH:mm") LocalTime fine,
                      Integer posti, int occupati, Integer liberi, boolean stessoOrario, Integer preferenza, Integer postiTurno) {}

    /** Un turno del corso con i posti contati come nel 409 POSTO_NON_LIBERO: liberi = posti - iscritti - posti tenuti (null se senza limite); posti è il limite della campagna, postiTurno quello del turno. */
    record TurnoPosti(UUID lezioneId, int giornoSettimana,
                      @JsonFormat(pattern = "HH:mm") LocalTime inizio, @JsonFormat(pattern = "HH:mm") LocalTime fine,
                      Integer posti, int iscritti, int postiTenuti, Integer liberi, Integer postiTurno) {}

    record Contatori(int totale, int daProporre, int daChiamare, int proposte, int scadute, int accettate, int iscritte, int rinunciate, int annullate) {}

    record Persona(UUID personaId, String nome) {}

    // ── Graduatoria (fase 2) ────────────────────────────────────────────────

    /** Una categoria della graduatoria. {@code motivo} è solo per lo staff (mai nella ricevuta); {@code corretta}: corretta a mano. */
    record Categoria(int indice, TipoCategoria tipo, String nome, String motivo, boolean corretta) {}

    /** Dove andrebbe la richiesta se i gruppi dichiarati e non ancora verificati lo fossero. */
    record SeVerificato(Categoria categoria, int posizione) {}

    record GruppoDichiarato(UUID appartenenzaId, UUID gruppoId, String nome, boolean verificata) {}

    record NuoveContatori(int totale, int inGraduatoria, int proposte, int accettate, int iscritte, int scadute, int rinunciate) {}

    record Evento(UUID id, TipoEvento tipo, Instant registratoIl, Persona registratoDa, LocalDate giorno, Canale canale, String nota,
                  boolean perContoDellaFamiglia) {}

    record PropostaDto(UUID id, TipoProposta tipo, StatoProposta stato, List<TurnoBreve> turni, Instant inviataIl, LocalDate scadeIl,
                       Instant avvisataIl, String avvisataCome) {}

    // ── Impostazioni ────────────────────────────────────────────────────────

    record Criterio(TipoCriterio tipo, UUID gruppoId, String gruppoNome) {}

    record Testo(String oggetto, String testo) {}

    /** {@code scorrimentoNonScelto}: lo scorrimento su un turno che la famiglia non aveva scelto (fase 4); ha {@code {motivo}} e {@code {codice}}. */
    record Testi(Testo riconferma, Testo proposta, Testo scorrimento, Testo scadenza, Testo scorrimentoNonScelto) {}

    /** {@code acconto}/{@code accontoImporto} (fase 4): vuoti nel salvataggio = invariati. */
    record Impostazioni(Integer durataRiconferma, Integer durataNuova, Integer durataScorrimento, Boolean scadenzaAutomatica, String rifiutoTurno,
                        Boolean fratelliStessoTurno, String prefisso, List<Criterio> criteri, Testi testi, Boolean acconto, BigDecimal accontoImporto) {}

    // ── Campagne ────────────────────────────────────────────────────────────

    record CampagnaInput(String nome, UUID impiantoId, UUID stagioneId, UUID periodoId, List<UUID> corsi, LocalDate dataRiferimento,
                         Integer durataRiconferma, Integer durataNuova, Integer durataScorrimento, Boolean scadenzaAutomatica, String rifiutoTurno,
                         Boolean fratelliStessoTurno, String prefisso, LocalDate raccoltaDal, LocalDate chiusuraPrecedenze, Boolean acconto, BigDecimal accontoImporto) {}

    record CampagnaBreve(UUID id, String nome, UUID impiantoId, UUID stagioneId, UUID periodoId, String periodoNome, LocalDate dal, LocalDate al,
                         StatoCampagna stato, int corsi, Instant apertaIl, Instant chiusaIl, Contatori contatori,
                         NuoveContatori contatoriNuove, Instant precedenzeFotografateIl, boolean criteriBloccati) {}

    record RigaCorso(UUID corsoId, String nome, String colore, int iscrittiAlRiferimento, int confermati, int rinunce, int daProporre,
                     Integer posti, int occupati, Integer liberi, int nuove, Integer postiPerINuovi, int bozze) {}

    /** {@code scorrimento}: c'è qualcuno in coda e si ha «Iscrizioni»; {@code chiudi}: campagna aperta e «Campagne» (fase 4). */
    record Azioni(boolean modifica, boolean elimina, boolean apri, boolean prepara, boolean invia, boolean nuovaRichiesta, boolean criteri, boolean assegna,
                  boolean scorrimento, boolean chiudi) {}

    record Campagna(UUID id, String nome, UUID impiantoId, UUID stagioneId, UUID periodoId, String periodoNome, LocalDate dal, LocalDate al,
                    StatoCampagna stato, Instant apertaIl, Instant chiusaIl, Contatori contatori,
                    NuoveContatori contatoriNuove, Instant precedenzeFotografateIl, boolean criteriBloccati,
                    String stagioneNome, LocalDate dataRiferimento, int durataRiconferma, int durataNuova, int durataScorrimento,
                    boolean scadenzaAutomatica, RifiutoTurno rifiutoTurno, boolean fratelliStessoTurno, String prefisso,
                    LocalDate raccoltaDal, LocalDate chiusuraPrecedenze, List<Criterio> criteri, List<RigaCorso> corsi,
                    LocalDate prossimaScadenza, int quantiAllaProssimaScadenza, Azioni azioni, boolean acconto, BigDecimal accontoImporto) {}

    // ── Riconferme ──────────────────────────────────────────────────────────

    enum AvvisoAnteprima { SENZA_ESITO, SENZA_LIVELLO_SUCCESSIVO, FUORI_CAMPAGNA, PASSAGGIO, GIA_PREPARATA }

    record DaTurno(UUID lezioneId, int giornoSettimana, @JsonFormat(pattern = "HH:mm") LocalTime inizio, @JsonFormat(pattern = "HH:mm") LocalTime fine) {}

    record RigaAnteprima(UUID iscrizioneId, UUID personaId, String nome, String cognome, Integer eta, UUID daCorsoId, String daCorso, DaTurno daTurno,
                         String esito, UUID corsoPropostoId, String corsoProposto, UUID turnoPropostoId, List<AvvisoAnteprima> avvisi, boolean preparabile) {}

    record Quanti(int righe, int preparabili, int senzaEsito, int senzaLivelloSuccessivo, int fuoriCampagna, int passaggi, int giaPreparate) {}

    record Anteprima(LocalDate dataRiferimento, List<RigaAnteprima> righe, Quanti quanti) {}

    record Voce(UUID iscrizioneId, UUID corsoId) {}

    record PreparaInput(List<Voce> voci) {}

    record Saltata(UUID iscrizioneId, String motivo) {}

    record Preparate(int preparate, List<Saltata> saltate) {}

    record TardivaInput(UUID personaId, UUID corsoId, UUID iscrizioneId, UUID lezioneId, String nota, Boolean soprannumero) {}

    // ── Richieste ───────────────────────────────────────────────────────────

    record GruppoRichiesta(String nome, int giorni) {}

    record UltimoEvento(TipoEvento tipo, Instant registratoIl) {}

    record RigaRichiesta(UUID id, UUID campagnaId, String campagna, StatoCampagna campagnaStato, TipoRichiesta tipo, StatoRichiesta stato,
                         UUID personaId, String nome, String cognome, Integer eta, UUID daCorsoId, String daCorso, UUID corsoId, String corso,
                         String esito, int volte, TurnoBreve turno, LocalDate scadeIl, Long scadutaDaGiorni, Instant avvisataIl, String avvisataCome,
                         boolean conEmail, GruppoRichiesta gruppo, boolean tardiva, UltimoEvento ultimoEvento,
                         String codice, Integer posizione, Acconto acconto, Instant saltataIl, LocalDate aspettaFinoAl) {}

    /** L'acconto della conferma (fase 4): l'importo, la scadenza della prima rata e a che punto è. */
    record Acconto(BigDecimal importo, LocalDate scadenza, String stato) {}

    record Tutore(UUID personaId, String nome, String cognome, String relazione, boolean comunicazioni, String email, String telefono) {}

    record AzioniRichiesta(boolean invia, boolean avvisata, boolean rispondi, boolean iscrivi, boolean ripristina, boolean segnaScaduta,
                           boolean cambiaCorso, boolean annulla, boolean nota,
                           boolean proponi, boolean modifica, boolean categoria, boolean rientraNuova, boolean ricevuta,
                           boolean rinunciaConRimborso, boolean attesa, boolean salta) {}

    record StessoTurnoDi(UUID richiestaId, String nome) {}

    record Richiesta(UUID id, UUID campagnaId, String campagna, StatoCampagna campagnaStato, TipoRichiesta tipo, StatoRichiesta stato,
                     UUID personaId, String nome, String cognome, Integer eta, UUID daCorsoId, String daCorso, UUID corsoId, String corso,
                     String esito, int volte, TurnoBreve turno, LocalDate scadeIl, Long scadutaDaGiorni, Instant avvisataIl, String avvisataCome,
                     boolean conEmail, GruppoRichiesta gruppo, boolean tardiva, UltimoEvento ultimoEvento,
                     List<Tutore> tutori, List<TurnoBreve> preferenze, boolean stessoTurno, PropostaDto proposta, List<PropostaDto> proposte,
                     List<Evento> storico, String nota, UUID iscrizioneId, UUID abbonamentoId, String motivoAnnullo, AzioniRichiesta azioni,
                     String codice, Instant arrivataIl, Canale canale, boolean qualsiasiTurno, Categoria categoria, Integer posizione,
                     Integer totaleInGraduatoria, SeVerificato seVerificato, StessoTurnoDi stessoTurnoDi, List<GruppoDichiarato> gruppiDichiarati,
                     List<TurnoBreve> turniEsclusi, UUID daRichiestaId, UUID versoRichiestaId, RichiestaCollegata daRichiesta, RichiestaCollegata versoRichiesta,
                     Acconto acconto, Instant saltataIl, LocalDate aspettaFinoAl) {}

    /** La richiesta all'altro capo di un rientro: l'id e il suo codice di domanda (null se è una riconferma, che il codice non ce l'ha). */
    record RichiestaCollegata(UUID id, String codice) {}

    // ── Azioni ──────────────────────────────────────────────────────────────

    record InvioInput(List<UUID> richieste, LocalDate scadeIl, String modo, String oggetto, String testo, Canale canale, LocalDate giorno) {}

    record DaChiamare(UUID richiestaId, String nome) {}

    record EsitoInvio(int inviate, int aVoce, int nonInviate, List<DaChiamare> daChiamare) {}

    record AvvisataInput(Canale canale, LocalDate giorno, LocalDate scadeIl, String nota) {}

    record AbbonamentoIscrivi(UUID offertaId, Integer volteASettimana, BigDecimal importo, String motivoImporto) {}

    record Iscrivi(List<UUID> turni, Boolean soprannumero, AbbonamentoIscrivi abbonamento) {}

    /** {@code abbonamento}: con l'acconto la conferma porta l'abbonamento anche senza {@code iscrivi} (fase 4). */
    record RispostaInput(String esito, Canale canale, LocalDate giorno, String nota, List<UUID> turni, Boolean stessoTurno, Iscrivi iscrivi,
                         AbbonamentoIscrivi abbonamento) {}

    record RipristinaInput(LocalDate scadeIl) {}

    record CorsoInput(UUID corsoId) {}

    record NotaInput(String nota, Canale canale, LocalDate giorno, Boolean perContoDellaFamiglia) {}

    record AnnullaInput(String motivo) {}

    // ── Iscrizione (foglio «Conferma e iscrivi») ────────────────────────────

    record Offerta(UUID id, String nome) {}

    record Rata(int numero, LocalDate scadenza, BigDecimal importo) {}

    record AbbonamentoProposto(UUID offertaId, String offerta, Integer volte, BigDecimal listino, BigDecimal prezzoStagione, Integer percentualePeriodo,
                               Integer settimane, Integer settimaneStagione, BigDecimal proposto, int riduzionePercentuale, List<Rata> rate, LocalDate al) {}

    record AbbonamentoIscrizione(List<Offerta> offerte, AbbonamentoProposto proposta) {}

    record DatiIscrizione(LocalDate dal, LocalDate al, int volte, List<TurnoBreve> turni, AbbonamentoIscrizione abbonamento) {}

    // ── Fase 2: richieste nuove, graduatoria, ricevuta, proposta ────────────

    record GruppoInput(UUID gruppoId, boolean verificato) {}

    /** Una persona esistente ({@code personaId}) oppure nuova ({@code nuovaPersona}). */
    record NuovaPersona(String nome, String cognome, LocalDate dataNascita) {}

    record PersonaInput(UUID personaId, NuovaPersona nuovaPersona) {}

    record NuovaRichiestaInput(PersonaInput persona, UUID richiedenteId, UUID corsoId, Integer volte, List<UUID> preferenze, Boolean qualsiasiTurno,
                               UUID stessoTurnoDi, List<GruppoInput> gruppi, Canale canale, Instant arrivataIl, String nota, Boolean confermaPeggiorano) {}

    record ModificaRichiestaInput(Integer volte, List<UUID> preferenze, Boolean qualsiasiTurno, UUID stessoTurnoDi, UUID richiedenteId,
                                  List<GruppoInput> gruppi, Instant arrivataIl, String nota, Boolean confermaPeggiorano, Boolean togliStessoTurnoDi, Boolean togliRichiedente) {}

    record CategoriaInput(Integer indice, String nota, Boolean confermaPeggiorano) {}

    enum AvvisoNuova { GIA_RICHIESTA, HA_RICONFERMA, RACCOLTA_NON_APERTA, PRECEDENZE_CHIUSE }

    record FratelloRichiesta(UUID richiestaId, UUID personaId, String nome, String corso, TurnoBreve turno) {}

    record GruppoDichiarabile(UUID gruppoId, String nome, String frase, GruppoDichiarato appartenenza) {}

    record AnteprimaNuova(Categoria categoria, int posizione, int totale, Integer postiPerINuovi, SeVerificato seVerificato,
                          List<FratelloRichiesta> fratelli, List<GruppoDichiarabile> gruppiDichiarabili, List<AvvisoNuova> avvisi) {}

    record BandoCategoria(int indice, TipoCategoria tipo, String nome, int quante) {}

    record RigaGraduatoria(UUID richiestaId, Integer posizione, Categoria categoria, String codice, UUID personaId, String nome, String cognome, Integer eta,
                           Instant arrivataIl, Canale canale, int volte, List<TurnoBreve> preferenze, boolean qualsiasiTurno, StatoRichiesta stato,
                           LocalDate scadeIl, boolean entroIPosti, List<String> daVerificare) {}

    record GraduatoriaDto(UUID campagnaId, UUID corsoId, String corso, LocalDate chiusuraPrecedenze, Instant precedenzeFotografateIl, boolean definitiva,
                          Integer postiPerINuovi, int totale, List<BandoCategoria> categorie, List<RigaGraduatoria> righe, List<RigaGraduatoria> fuori) {}

    record PropostaInput(List<UUID> turni, LocalDate scadeIl, String modo, String oggetto, String testo, Canale canale, LocalDate giorno, Boolean soprannumero) {}

    record RientraInput(Canale canale, String nota) {}

    record EsitoRicevutaEmail(String stato, List<String> destinatari) {}

    // ── Fase 3: griglia di assegnazione, bozze, posti della campagna ────────

    record Avviso(TipoAvviso tipo, String testo, UUID lezioneId, UUID altraRichiestaId) {}

    /** Chi ha una proposta della campagna (bozza, aperta o accettata) sul turno. */
    record Occupante(UUID richiestaId, UUID personaId, String nome, String cognome, TipoRichiesta tipo, StatoProposta statoProposta, Integer posizione) {}

    /**
     * Un turno nella griglia. occupati = continuano + proposte + bozze; liberi = postiCampagna - occupati (null se senza limite, negativo se oltre i posti);
     * tenuti = postiTurno - postiCampagna (i posti tenuti per i passaggi).
     */
    record TurnoAssegnazione(UUID lezioneId, int giornoSettimana,
                             @JsonFormat(pattern = "HH:mm") LocalTime inizio, @JsonFormat(pattern = "HH:mm") LocalTime fine,
                             Integer postiTurno, Integer postiCampagna, int tenuti, boolean postiCambiati, int continuano, int proposte, int bozze,
                             int altreCampagne, int occupati, Integer liberi, List<Occupante> occupanti) {}

    /** La proposta che occupa un posto per la richiesta (bozza, aperta o accettata). */
    record PropostaAssegnazione(UUID id, StatoProposta stato, List<UUID> turni, LocalDate scadeIl) {}

    record RigaAssegnazione(UUID richiestaId, Sezione sezione, TipoRichiesta tipo, StatoRichiesta stato, UUID personaId, String nome, String cognome, Integer eta,
                            Integer posizione, Categoria categoria, String codice, int volte, List<UUID> preferenze, boolean qualsiasiTurno, List<UUID> turniEsclusi,
                            boolean conEmail, PropostaAssegnazione proposta, boolean bozzaCompleta, boolean assegnabile, boolean daIscrivere,
                            List<Avviso> avvisi, Map<UUID, List<Avviso>> avvisiPerTurno) {}

    record RiepilogoAssegnazione(Integer liberi, int turniConPosto, int turni, int bozze, int daInviare, int senzaPosto) {}

    record Assegnazione(UUID campagnaId, UUID corsoId, String corso, String colore, Integer etaDa, Integer etaA, StatoCampagna statoCampagna,
                        boolean modificabile, boolean postiModificabili, boolean fratelliStessoTurno, RiepilogoAssegnazione riepilogo,
                        List<TurnoAssegnazione> turni, List<RigaAssegnazione> richieste) {}

    record BozzaInput(List<UUID> turni, Boolean soprannumero) {}

    record PostiTurnoInput(Integer posti, Boolean confermaOltre) {}

    // ── Fase 4: scorrimento, attesa, rinuncia con recesso, chiusura ─────────

    record TurnoCoda(UUID lezioneId, int giornoSettimana, @JsonFormat(pattern = "HH:mm") LocalTime inizio, @JsonFormat(pattern = "HH:mm") LocalTime fine) {}

    /** Un turno con posto per la persona corrente: preferenza 1 = prima scelta; scelto = tra le scelte o «qualsiasi turno». */
    record TurnoScorrimento(UUID lezioneId, int giornoSettimana, @JsonFormat(pattern = "HH:mm") LocalTime inizio, @JsonFormat(pattern = "HH:mm") LocalTime fine,
                            Integer posti, Integer liberi, Integer preferenza, boolean scelto, boolean stessoOrarioFratello, List<Avviso> avvisi) {}

    record DestinatarioScorrimento(UUID personaId, String nome, String relazione, String email) {}

    record PersonaScorrimento(UUID richiestaId, UUID personaId, String nome, String cognome, Integer eta, String codice, int posizione, Categoria categoria,
                              UUID corsoId, String corso, String colore, int volte, boolean qualsiasiTurno, boolean saltata, Instant saltataIl,
                              List<TurnoScorrimento> turni, List<TurnoCoda> sceltePiene, List<DestinatarioScorrimento> destinatari, boolean conEmail,
                              int durataGiorni, LocalDate scadenzaDiBase, GruppoRichiesta gruppo) {}

    record RigaCoda(UUID richiestaId, UUID personaId, String nome, String cognome, int posizione, UUID corsoId, String corso, String colore,
                    TurnoCoda primaSceltaConPosto, boolean sceltePiene, boolean saltata, Instant saltataIl) {}

    record CorsoScorrimento(UUID corsoId, String nome, String colore, int inCoda, Integer liberi) {}

    record Aspettano(int proposte, int scadonoOggi) {}

    record PostoSenzaCandidati(UUID lezioneId, UUID corsoId, String corso, int giornoSettimana, @JsonFormat(pattern = "HH:mm") LocalTime inizio,
                               @JsonFormat(pattern = "HH:mm") LocalTime fine, Integer liberi) {}

    record Scorrimento(UUID campagnaId, UUID corsoId, StatoCampagna statoCampagna, boolean modificabile, int totale, List<CorsoScorrimento> corsi,
                       PersonaScorrimento corrente, List<RigaCoda> poi, Aspettano aspettano, List<PostoSenzaCandidati> postiSenzaCandidati) {}

    record ChiPoi(UUID richiestaId, String nome, int posizione) {}

    record AnteprimaScorrimentoInput(List<UUID> turni, LocalDate scadeIl, String motivo) {}

    record AnteprimaScorrimento(String oggetto, String testo, boolean nonScelto, boolean serveMotivo, LocalDate scadeIl, List<String> destinatari, ChiPoi poi) {}

    record ProponiScorrimento(List<UUID> turni, String modo, Canale canale, LocalDate giorno, LocalDate scadeIl, String oggetto, String testo, String motivo,
                              String nota, Boolean soprannumero) {}

    record EsitoScorrimento(UUID richiestaId, String nome, LocalDate scadeIl, String modo, String email, List<String> destinatari) {}

    record SaltaInput(String nota) {}

    record AttesaInput(List<UUID> turni, LocalDate finoAl, String nota) {}

    record AnteprimaRinuncia(UUID abbonamentoId, BigDecimal pagato, int percentuale, LocalDate scaglioneFinoAl, BigDecimal proposto, String modo, boolean regolaAccesa,
                             boolean iscrizioneIniziata, LocalDate ultimoGiorno, boolean puoCorreggere) {}

    record RimborsoInput(BigDecimal importo, String nota, String modo) {}

    record RinunciaInput(Canale canale, LocalDate giorno, String nota, RimborsoInput rimborso) {}

    record Rimaste(int nuoveInGraduatoria, int nuoveScadute, int riconferme) {}

    record AnteprimaChiusura(List<RigaRichiesta> proposteAperte, int bozze, Rimaste rimaste, LocalDate finoAlDiBase) {}

    record ChiudiInput(String rimaste, LocalDate finoAl) {}
}
