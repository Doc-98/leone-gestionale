package it.leonexiii.gestionale.campagne;

import com.fasterxml.jackson.annotation.JsonFormat;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

/** Le forme JSON dell'API delle campagne (contratto della fase 1). Orari «HH:MM», date «AAAA-MM-GG». */
final class Dto {

    private Dto() {}

    // ── Comuni ──────────────────────────────────────────────────────────────

    /** posti null = senza limite (liberi null); stessoOrario: stesso giorno e ora del turno di provenienza; preferenza: 1 = la prima. */
    record TurnoBreve(UUID lezioneId, int giornoSettimana,
                      @JsonFormat(pattern = "HH:mm") LocalTime inizio, @JsonFormat(pattern = "HH:mm") LocalTime fine,
                      Integer posti, int occupati, Integer liberi, boolean stessoOrario, Integer preferenza) {}

    /** Un turno del corso con i posti contati come nel 409 POSTO_NON_LIBERO: liberi = posti - iscritti - posti tenuti (null se senza limite). */
    record TurnoPosti(UUID lezioneId, int giornoSettimana,
                      @JsonFormat(pattern = "HH:mm") LocalTime inizio, @JsonFormat(pattern = "HH:mm") LocalTime fine,
                      Integer posti, int iscritti, int postiTenuti, Integer liberi) {}

    record Contatori(int totale, int daProporre, int daChiamare, int proposte, int scadute, int accettate, int iscritte, int rinunciate, int annullate) {}

    record Persona(UUID personaId, String nome) {}

    record Evento(UUID id, TipoEvento tipo, Instant registratoIl, Persona registratoDa, LocalDate giorno, Canale canale, String nota,
                  boolean perContoDellaFamiglia) {}

    record PropostaDto(UUID id, TipoProposta tipo, StatoProposta stato, List<TurnoBreve> turni, Instant inviataIl, LocalDate scadeIl,
                       Instant avvisataIl, String avvisataCome) {}

    // ── Impostazioni ────────────────────────────────────────────────────────

    record Criterio(TipoCriterio tipo, UUID gruppoId, String gruppoNome) {}

    record Testo(String oggetto, String testo) {}

    record Testi(Testo riconferma, Testo proposta, Testo scorrimento, Testo scadenza) {}

    record Impostazioni(Integer durataRiconferma, Integer durataNuova, Integer durataScorrimento, Boolean scadenzaAutomatica, String rifiutoTurno,
                        Boolean fratelliStessoTurno, String prefisso, List<Criterio> criteri, Testi testi) {}

    // ── Campagne ────────────────────────────────────────────────────────────

    record CampagnaInput(String nome, UUID impiantoId, UUID stagioneId, UUID periodoId, List<UUID> corsi, LocalDate dataRiferimento,
                         Integer durataRiconferma, Integer durataNuova, Integer durataScorrimento, Boolean scadenzaAutomatica, String rifiutoTurno,
                         Boolean fratelliStessoTurno, String prefisso, LocalDate raccoltaDal, LocalDate chiusuraPrecedenze) {}

    record CampagnaBreve(UUID id, String nome, UUID impiantoId, UUID stagioneId, UUID periodoId, String periodoNome, LocalDate dal, LocalDate al,
                         StatoCampagna stato, int corsi, Instant apertaIl, Instant chiusaIl, Contatori contatori) {}

    record RigaCorso(UUID corsoId, String nome, String colore, int iscrittiAlRiferimento, int confermati, int rinunce, int daProporre,
                     Integer posti, int occupati, Integer liberi) {}

    record Azioni(boolean modifica, boolean elimina, boolean apri, boolean prepara, boolean invia) {}

    record Campagna(UUID id, String nome, UUID impiantoId, UUID stagioneId, UUID periodoId, String periodoNome, LocalDate dal, LocalDate al,
                    StatoCampagna stato, Instant apertaIl, Instant chiusaIl, Contatori contatori,
                    String stagioneNome, LocalDate dataRiferimento, int durataRiconferma, int durataNuova, int durataScorrimento,
                    boolean scadenzaAutomatica, RifiutoTurno rifiutoTurno, boolean fratelliStessoTurno, String prefisso,
                    LocalDate raccoltaDal, LocalDate chiusuraPrecedenze, List<Criterio> criteri, List<RigaCorso> corsi,
                    LocalDate prossimaScadenza, int quantiAllaProssimaScadenza, Azioni azioni) {}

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
                         boolean conEmail, GruppoRichiesta gruppo, boolean tardiva, UltimoEvento ultimoEvento) {}

    record Tutore(UUID personaId, String nome, String cognome, String relazione, boolean comunicazioni, String email, String telefono) {}

    record AzioniRichiesta(boolean invia, boolean avvisata, boolean rispondi, boolean iscrivi, boolean ripristina, boolean segnaScaduta,
                           boolean cambiaCorso, boolean annulla, boolean nota) {}

    record Richiesta(UUID id, UUID campagnaId, String campagna, StatoCampagna campagnaStato, TipoRichiesta tipo, StatoRichiesta stato,
                     UUID personaId, String nome, String cognome, Integer eta, UUID daCorsoId, String daCorso, UUID corsoId, String corso,
                     String esito, int volte, TurnoBreve turno, LocalDate scadeIl, Long scadutaDaGiorni, Instant avvisataIl, String avvisataCome,
                     boolean conEmail, GruppoRichiesta gruppo, boolean tardiva, UltimoEvento ultimoEvento,
                     List<Tutore> tutori, List<TurnoBreve> preferenze, boolean stessoTurno, PropostaDto proposta, List<PropostaDto> proposte,
                     List<Evento> storico, String nota, UUID iscrizioneId, UUID abbonamentoId, String motivoAnnullo, AzioniRichiesta azioni) {}

    // ── Azioni ──────────────────────────────────────────────────────────────

    record InvioInput(List<UUID> richieste, LocalDate scadeIl, String modo, String oggetto, String testo, Canale canale, LocalDate giorno) {}

    record DaChiamare(UUID richiestaId, String nome) {}

    record EsitoInvio(int inviate, int aVoce, int nonInviate, List<DaChiamare> daChiamare) {}

    record AvvisataInput(Canale canale, LocalDate giorno, LocalDate scadeIl, String nota) {}

    record AbbonamentoIscrivi(UUID offertaId, Integer volteASettimana, BigDecimal importo, String motivoImporto) {}

    record Iscrivi(List<UUID> turni, Boolean soprannumero, AbbonamentoIscrivi abbonamento) {}

    record RispostaInput(String esito, Canale canale, LocalDate giorno, String nota, List<UUID> turni, Boolean stessoTurno, Iscrivi iscrivi) {}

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
}
