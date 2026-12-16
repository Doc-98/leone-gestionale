<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { api, type ElencoOperatoriPin } from './lib/api';
  import { creaControlloInattivita } from './lib/inattivita';
  import { sessione } from './lib/sessione.svelte';
  import { schermo } from './lib/schermo.svelte';
  import { ambiente } from './lib/ambiente.svelte';
  import { barraLato } from './lib/barraLato.svelte';
  import { leggiPreferenza, rimuoviPreferenza, salvaPreferenza } from './lib/preferenze';
  import {
    leggiScelta, PREFERENZA_BARRA, ruoloBarra, scriviScelta, stessaBarra, vociInBasso, type VoceNav,
  } from './lib/barraBasso';
  import { fuocoAlTitolo, nomiRuoli, portaInVista, segnaScorrimento } from './lib/navigazione';
  import { avvisiStato } from './lib/avvisi.svelte';
  import { numerinoSezione, type NumerinoSezione } from './lib/avvisi';
  import { CARICO } from './lib/testi';
  import { PERMESSI_MANSIONI } from './lib/postazioni';
  import {
    cambiaServer, cercaAggiornamento, infoProgramma, installaAggiornamento, type AggiornamentoProgramma, type InfoProgramma,
  } from './lib/dispositivi';
  import LettoreTelefono from './routes/LettoreTelefono.svelte';
  import Listino from './routes/Listino.svelte';
  import Login from './routes/Login.svelte';
  import Oggi from './routes/Oggi.svelte';
  import Turni from './routes/Turni.svelte';
  import Richieste from './routes/Richieste.svelte';
  import Ore from './routes/Ore.svelte';
  import Pianifica from './routes/Pianifica.svelte';
  import Approva from './routes/Approva.svelte';
  import Modelli from './routes/Modelli.svelte';
  import Postazioni from './routes/Postazioni.svelte';
  import Percorsi from './routes/Percorsi.svelte';
  import PianoVasca from './routes/PianoVasca.svelte';
  import Corsi from './routes/Corsi.svelte';
  import Tornello from './routes/Tornello.svelte';
  import Clienti from './routes/Clienti.svelte';
  import Regole from './routes/Regole.svelte';
  import Segnalazioni from './components/Segnalazioni.svelte';
  import Campanella from './components/Campanella.svelte';
  import Avvisi from './routes/Avvisi.svelte';
  import ImpostazioniNotifiche from './routes/ImpostazioniNotifiche.svelte';
  import Toast from './components/Toast.svelte';
  import CommandPalette from './components/CommandPalette.svelte';
  import Scorciatoie from './components/Scorciatoie.svelte';
  import Annunciatore from './components/Annunciatore.svelte';
  import BarraBasso from './components/BarraBasso.svelte';
  import AltroBasso from './components/AltroBasso.svelte';
  import PersonalizzaBarra from './components/PersonalizzaBarra.svelte';
  import SaltaAlContenuto from './components/SaltaAlContenuto.svelte';
  import BarraPagina from './components/BarraPagina.svelte';
  import Avatar from './components/Avatar.svelte';
  import Numerino from './components/Numerino.svelte';
  import Fumetto from './components/Fumetto.svelte';
  import CambioPassword from './routes/CambioPassword.svelte';
  import Accesso from './components/Accesso.svelte';
  import CambioOperatorePin from './components/CambioOperatorePin.svelte';
  import Foglio from './components/Foglio.svelte';
  import Marchio from './components/Marchio.svelte';
  import ListaAttesa from './routes/ListaAttesa.svelte';
  import Campagne from './routes/Campagne.svelte';
  import Riconferme from './routes/Riconferme.svelte';
  import Assegnazione from './routes/Assegnazione.svelte';
  import Scorrimento from './routes/Scorrimento.svelte';
  import Graduatoria from './routes/Graduatoria.svelte';
  import CriteriCampagna from './routes/CriteriCampagna.svelte';
  import ImpostazioniCampagne from './routes/ImpostazioniCampagne.svelte';
  import { leggiIndirizzoCampagne } from './lib/campagne';
  import { leggiIndirizzoAssegnazione } from './lib/assegnazione';
  import { leggiIndirizzoScorrimento } from './lib/scorrimentoCampagna';
  import { leggiIndirizzoGraduatoria } from './lib/graduatoria';
  import Livelli from './routes/Livelli.svelte';
  import Scadenze from './routes/Scadenze.svelte';
  import Societa from './routes/Societa.svelte';
  import Calendario from './routes/Calendario.svelte';
  import Promemoria from './routes/Promemoria.svelte';
  import AccountRuoli from './routes/AccountRuoli.svelte';
  import DispositiviRegistrati from './routes/DispositiviRegistrati.svelte';
  import Incassi from './routes/Incassi.svelte';
  import MetodiPagamento from './routes/MetodiPagamento.svelte';
  import Annullamenti from './routes/Annullamenti.svelte';
  import ImpostazioniRicevute from './routes/ImpostazioniRicevute.svelte';
  import ImpostazioniCassa from './routes/ImpostazioniCassa.svelte';
  import Macchine from './routes/Macchine.svelte';
  import PhonDocce from './routes/PhonDocce.svelte';
  import RegolePrezzo from './routes/RegolePrezzo.svelte';
  import Aspetto from './routes/Aspetto.svelte';
  import ImportazioneDati from './routes/ImportazioneDati.svelte';
  import MioAccount from './routes/MioAccount.svelte';
  import CercaImpostazioni from './components/impostazioni/CercaImpostazioni.svelte';
  import PanoramicaImpostazioni from './components/impostazioni/PanoramicaImpostazioni.svelte';
  import type { Permesso } from './lib/api';
  import type { NomeIcona } from './lib/icone';
  import Icona from './components/Icona.svelte';
  import Azione from './components/Azione.svelte';

  type Scheda = 'oggi' | 'turni' | 'richieste' | 'ore' | 'livelli' | 'piano' | 'corsi' | 'percorsi' | 'tornello' | 'clienti' | 'pianifica' | 'approva' | 'modelli' | 'postazioni' | 'tariffe' | 'regole' | 'ruoli' | 'scadenze' | 'promemoria' | 'account' | 'dispositivi-registrati' | 'importazione' | 'attesa' | 'campagne' | 'campagne-impostazioni' | 'societa' | 'calendario' | 'listino' | 'metodi' | 'ricevute' | 'annullamenti' | 'cassa' | 'incassi' | 'macchine' | 'servizi' | 'prezzi' | 'aspetto' | 'mio-account' | 'impostazioni' | 'avvisi' | 'notifiche-impostazioni';
  type AreaImpostazioni = 'La società' | 'Prezzi e pagamenti' | 'Clienti e accessi' | 'Staff' | 'Sistema';
  interface Sezione {
    id: Scheda;
    nome: string;
    /** Nome nella barra in basso (corto: con cinque celle su 320 px non va a capo); senza, la voce non può starci (le impostazioni). */
    breve?: string;
    titolo: string;
    /** Titolo corto sotto i 480 px, dove quello intero andrebbe in ellissi. */
    titoloBreve?: string;
    gruppo: 'Il mio lavoro' | 'Piscina' | 'Accessi' | 'Gestione' | 'Impostazioni' | 'Account';
    /** Le impostazioni stanno tutte sotto un'unica voce, divise per area (con una riga di spiegazione per l'elenco). */
    area?: AreaImpostazioni;
    spiega?: string;
    /** Il resto della spiegazione: sta nel fumetto accanto alla riga corta (`spiega`) sotto il titolo. */
    dettaglio?: string;
    /** Visibile a chi ha almeno uno di questi permessi; senza, a tutti. */
    permessi?: Permesso[];
    /** In alternativa ai permessi: visibile se questa condizione è vera (es. chi insegna in un corso con livelli). */
    anche?: () => boolean;
    larga?: boolean;
    /** La pagina disegna da sola la sua barra (titolo, periodo, vista, azioni): `App` non mette l'intestazione (ADR 0028). */
    barra?: boolean;
    icona: NomeIcona;
  }

  // Icone a tratto, 24×24
  const SEZIONI: Sezione[] = [
    { id: 'oggi', nome: 'Oggi in piscina', breve: 'Oggi', titolo: 'Oggi in piscina', gruppo: 'Il mio lavoro',
      permessi: ['CLIENTI', 'BRACCIALETTI', 'APPROVAZIONI', 'PIANIFICAZIONE', 'PAGAMENTI'], larga: true, barra: true, icona: 'oggi' },
    { id: 'turni', nome: 'I miei turni', breve: 'Turni', titolo: 'I miei turni', gruppo: 'Il mio lavoro', larga: true, barra: true, icona: 'turni' },
    { id: 'richieste', nome: 'Le mie richieste', breve: 'Richieste', titolo: 'Le mie richieste', gruppo: 'Il mio lavoro', barra: true, icona: 'richieste' },
    { id: 'ore', nome: 'Ore e compensi', breve: 'Ore', titolo: 'Ore e compensi', gruppo: 'Il mio lavoro', larga: true, barra: true, icona: 'ore' },
    { id: 'livelli', nome: 'I miei corsi', breve: 'Miei corsi', titolo: 'I miei corsi', gruppo: 'Il mio lavoro', permessi: ['LIVELLI'],
      anche: () => insegnaConLivelli === true, larga: true, barra: true, icona: 'livelli' },
    { id: 'piano', nome: 'Piano vasca', breve: 'Piano', titolo: 'Piano vasca', gruppo: 'Piscina', larga: true, barra: true, icona: 'piano' },
    { id: 'campagne', nome: 'Campagne', breve: 'Campagne', titolo: 'Campagne', gruppo: 'Piscina', permessi: ['ISCRIZIONI', 'CAMPAGNE'], larga: true, barra: true, icona: 'campagne' },
    { id: 'attesa', nome: 'Liste d\'attesa', breve: 'Attesa', titolo: 'Liste d\'attesa', gruppo: 'Piscina', permessi: ['ISCRIZIONI'], larga: true, barra: true, icona: 'attesa' },
    { id: 'corsi', nome: 'Corsi', breve: 'Corsi', titolo: 'Corsi', gruppo: 'Piscina', permessi: ['PIANO_MODIFICA'], larga: true, barra: true, icona: 'corsi' },
    { id: 'percorsi', nome: 'Percorsi dei corsi', breve: 'Percorsi', titolo: 'Percorsi dei corsi', gruppo: 'Piscina', permessi: ['PIANO_MODIFICA'], larga: true, barra: true, icona: 'percorsi' },
    { id: 'tornello', nome: 'Tornello', breve: 'Tornello', titolo: 'Tornello', gruppo: 'Accessi', larga: true, barra: true, icona: 'tornello' },
    { id: 'clienti', nome: 'Clienti', breve: 'Clienti', titolo: 'Clienti', gruppo: 'Accessi', permessi: ['CLIENTI', 'BRACCIALETTI'],
      anche: () => sessione.puo('CLIENTI_ESSENZIALE') && !!sessione.utente?.dispositivo, larga: true, barra: true, icona: 'clienti' },
    { id: 'scadenze', nome: 'Scadenze', breve: 'Scadenze', titolo: 'Scadenze', gruppo: 'Accessi', permessi: ['CLIENTI'], larga: true, barra: true, icona: 'scadenze' },
    { id: 'incassi', nome: 'Incassi', breve: 'Incassi', titolo: 'Incassi', gruppo: 'Accessi', permessi: ['PAGAMENTI'], larga: true, barra: true, icona: 'incassi' },
    { id: 'macchine', nome: 'Phon e docce', breve: 'Phon', titolo: 'Phon e docce', gruppo: 'Accessi', permessi: ['BORSELLINO', 'IMPOSTAZIONI'], larga: true, barra: true, icona: 'macchine' },
    { id: 'pianifica', nome: 'Pianificazione', breve: 'Pianifica', titolo: 'Pianificazione', gruppo: 'Gestione', permessi: ['PIANIFICAZIONE'], larga: true, barra: true, icona: 'pianifica' },
    { id: 'approva', nome: 'Richieste', breve: 'Da gestire', titolo: 'Richieste', gruppo: 'Gestione', permessi: ['APPROVAZIONI'], larga: true, barra: true, icona: 'approva' },
    { id: 'modelli', nome: 'Settimana tipo', breve: 'Settimana', titolo: 'Settimana tipo', gruppo: 'Gestione', permessi: ['PIANIFICAZIONE'], larga: true, barra: true, icona: 'modelli' },
    // ── Impostazioni: tutte sotto una voce, per area (ADR 0024) ──
    { id: 'societa', nome: 'Dati, stagioni e gruppi', titolo: 'Dati, stagioni e gruppi', gruppo: 'Impostazioni', area: 'La società', permessi: ['IMPOSTAZIONI'], larga: true, icona: 'societa',
      spiega: 'Chi siamo, stagioni e gruppi', dettaglio: 'Chi è la società (compare su ricevute ed email), le sue stagioni con la quota associativa e i gruppi di clienti.' },
    { id: 'campagne-impostazioni', nome: 'Campagne di iscrizione', titolo: 'Campagne di iscrizione', titoloBreve: 'Campagne', gruppo: 'Impostazioni', area: 'La società', permessi: ['IMPOSTAZIONI'], larga: true, icona: 'campagne',
      spiega: 'Durate, scadenze, criteri, testi', dettaglio: 'Quanto tempo hanno le famiglie per rispondere, se le proposte scadono da sole, i criteri della graduatoria e i testi delle email delle campagne di iscrizione.' },
    { id: 'calendario', nome: 'Calendario della stagione', titolo: 'Calendario della stagione', gruppo: 'Impostazioni', area: 'La società', permessi: ['IMPOSTAZIONI', 'PIANO_MODIFICA'], larga: true, icona: 'calendario',
      spiega: 'Giorni di chiusura', dettaglio: 'Giorni di chiusura e a orario ridotto: niente turni dello staff né lezioni in quei giorni.' },
    { id: 'listino', nome: 'Listino', titolo: 'Listino', gruppo: 'Impostazioni', area: 'Prezzi e pagamenti', permessi: ['IMPOSTAZIONI', 'CLIENTI'], larga: true, icona: 'listino',
      spiega: 'Le offerte e i loro prezzi', dettaglio: 'Le offerte di ogni stagione con i loro prezzi.' },
    { id: 'prezzi', nome: 'Regole di prezzo', titolo: 'Regole di prezzo', gruppo: 'Impostazioni', area: 'Prezzi e pagamenti', permessi: ['IMPOSTAZIONI', 'CLIENTI'], larga: true, icona: 'prezzi',
      spiega: 'Riduzioni, rate e recesso', dettaglio: 'Come cambia il prezzo durante la stagione: la riduzione per chi si iscrive tardi, le rate e quanto si rimborsa a chi recede.' },
    { id: 'metodi', nome: 'Metodi di pagamento', titolo: 'Metodi di pagamento', gruppo: 'Impostazioni', area: 'Prezzi e pagamenti', permessi: ['IMPOSTAZIONI', 'PAGAMENTI'], larga: true, icona: 'metodi',
      spiega: 'Come si paga e si incassa', dettaglio: 'Contanti, carta, bonifico…: quali si usano, quali si segnano incassati a mano, e come paga una famiglia.' },
    { id: 'ricevute', nome: 'Ricevute', titolo: 'Ricevute', gruppo: 'Impostazioni', area: 'Prezzi e pagamenti', permessi: ['IMPOSTAZIONI', 'PAGAMENTI'], larga: true, icona: 'ricevuta',
      spiega: 'Numeri, testo e consegna', dettaglio: 'Come si numerano, cosa c\'è scritto e come arrivano a chi paga.' },
    { id: 'annullamenti', nome: 'Annullamenti', titolo: 'Annullamenti', gruppo: 'Impostazioni', area: 'Prezzi e pagamenti', permessi: ['IMPOSTAZIONI'], larga: true, icona: 'annulla',
      spiega: 'Motivi e limite di tempo', dettaglio: 'Le voci tra cui si sceglie il motivo di un annullo e fino a quando si può annullare un pagamento. Una voce eliminata o rinominata non cambia gli annulli passati.' },
    { id: 'cassa', nome: 'Cassa', titolo: 'Cassa', gruppo: 'Impostazioni', area: 'Prezzi e pagamenti', permessi: ['IMPOSTAZIONI', 'PAGAMENTI'], larga: true, icona: 'incassi',
      spiega: 'Casse, fondo e chiusura', dettaglio: 'Una cassa o una per postazione, il fondo per il resto e quando si chiude.' },
    { id: 'regole', nome: 'Regole del tornello', titolo: 'Regole del tornello', gruppo: 'Impostazioni', area: 'Clienti e accessi', permessi: ['REGOLE_TORNELLO', 'BRACCIALETTI'], larga: true, icona: 'regole',
      spiega: 'Cosa controlla il tornello', dettaglio: 'Cosa controlla il tornello a ogni passaggio, e quali regole fanno diventare rosso.' },
    { id: 'promemoria', nome: 'Promemoria email', titolo: 'Promemoria email', gruppo: 'Impostazioni', area: 'Clienti e accessi', permessi: ['CLIENTI', 'PROMEMORIA'], larga: true, icona: 'promemoria',
      spiega: 'Email e lista d\'attesa', dettaglio: 'Le email che partono da sole prima (o dopo) una scadenza, e gli avvisi della lista d\'attesa.' },
    { id: 'servizi', nome: 'Macchine e crediti', titolo: 'Macchine e crediti', gruppo: 'Impostazioni', area: 'Clienti e accessi', permessi: ['IMPOSTAZIONI'], larga: true, icona: 'macchine',
      spiega: 'Crediti, braccialetto, macchine', dettaglio: 'Crediti e servizi, il borsellino, il braccialetto e le macchine.' },
    { id: 'postazioni', nome: 'Mansioni e tariffe', titolo: 'Mansioni e tariffe', gruppo: 'Impostazioni', area: 'Staff', permessi: PERMESSI_MANSIONI, larga: true, icona: 'postazioni',
      spiega: 'Mansioni, tariffe, postazioni', dettaglio: 'Ogni mansione è un ruolo pagato, con la sua tariffa e la sua colonna nel foglio ore; le postazioni sono le righe della pianificazione, divise per area, e il loro ordine qui è quello della pianificazione. Si eliminano sempre: i turni passati restano nello storico con il nome; se ci sono turni da oggi in poi o richieste aperte, prima compare l\'elenco di cosa succede.' },
    { id: 'account', nome: 'Account e ruoli', titolo: 'Account e ruoli', gruppo: 'Impostazioni', area: 'Sistema', permessi: ['ACCOUNT', 'RUOLI'], larga: true, icona: 'ruoli',
      spiega: 'Chi accede e cosa può fare', dettaglio: 'Chi accede al gestionale e cosa può fare, con i ruoli e i permessi.' },
    { id: 'dispositivi-registrati', nome: 'Dispositivi registrati', titolo: 'Dispositivi registrati', titoloBreve: 'Dispositivi', gruppo: 'Impostazioni', area: 'Sistema', permessi: ['DISPOSITIVI'], larga: true, icona: 'qr',
      spiega: 'Tablet e PC della società', dettaglio: 'Dispositivi registrati per la scheda essenziale (Livello 2), revoca immediata e regole di accesso alle schede complete.' },
    { id: 'notifiche-impostazioni', nome: 'Notifiche', titolo: 'Notifiche', gruppo: 'Impostazioni', area: 'Sistema', permessi: ['IMPOSTAZIONI'], larga: true, icona: 'campana',
      spiega: 'Quali avvisi arrivano e a chi', dettaglio: 'Gli avvisi della campanella dello staff: quali tipi accendere, chi riceve ciascuno, quanti giorni prima arriva un turno scoperto e per quanto tempo si conservano.' },
    { id: 'importazione', nome: 'Importazione dati', titolo: 'Importazione dati', gruppo: 'Impostazioni', area: 'Sistema', permessi: ['IMPOSTAZIONI'], larga: true, icona: 'scarica',
      spiega: 'Clienti e braccialetti da CSV', dettaglio: 'Porta clienti, braccialetti, certificati e tesseramenti da un file CSV esportato dal vecchio gestionale o da Excel, con anteprima prima di salvare.' },
    // di chi usa il dispositivo, non della società: la vedono tutti
    { id: 'aspetto', nome: 'Aspetto', titolo: 'Aspetto', gruppo: 'Impostazioni', area: 'Sistema', larga: true, icona: 'aspetto',
      spiega: 'Tema chiaro o scuro', dettaglio: 'Tema chiaro, scuro o come il sistema, su questo dispositivo.' },
    // di chi sta usando il programma: password, aspetto, uscita. Si apre dall'avatar e può stare nella barra in basso
    // gli avvisi dello staff (telefono e tablet; sul computer sono la tendina della campanella): si apre dalla campanella
    { id: 'avvisi', nome: 'Avvisi', titolo: 'Avvisi', gruppo: 'Account', barra: true, icona: 'campana' },
    { id: 'mio-account', nome: 'Il mio account', breve: 'Account', titolo: 'Il mio account', gruppo: 'Account', barra: true, icona: 'persona' },
  ];
  const ID = SEZIONI.map((s) => s.id);

  const AREE: AreaImpostazioni[] = ['La società', 'Prezzi e pagamenti', 'Clienti e accessi', 'Staff', 'Sistema'];
  /** Gli indirizzi di prima della riorganizzazione portano alla pagina che ora contiene quella impostazione. */
  const VECCHI: Record<string, Scheda> = { borsellino: 'servizi', tariffe: 'postazioni', ruoli: 'account', 'registra-dispositivo': 'mio-account' };

  const hashVuoto = () => !location.hash || location.hash === '#' || location.hash === '#/';
  const leggiScheda = (): Scheda => {
    const parte = location.hash.replace('#/', '').split('?')[0].split('/')[0];
    const h = (VECCHI[parte] ?? parte) as Scheda;
    if (ID.includes(h) || h === 'impostazioni') return h;
    return 'turni';
  };
  let scheda = $state<Scheda>(leggiScheda());
  let paletteAperta = $state(false);
  let scorciatoieAperte = $state(false);
  /** Atterraggio contestuale: su `#/` chi ha il Cockpit «Oggi in piscina» apre quello, lo staff resta su «I miei turni». */
  $effect(() => {
    if (!sessione.utente) return;
    if (hashVuoto() && visibili.some((s) => s.id === 'oggi')) scheda = 'oggi';
  });
  /** `#/campagne/<id>/riconferme?…`: dentro «Campagne» la pagina figlia cambia senza cambiare voce di menu. */
  let indirizzoCampagne = $state(leggiIndirizzoCampagne(location.hash));
  /** `#/campagne/<id>/graduatoria?…` e `#/campagne/<id>/criteri` (fase 2): altre pagine figlie di «Campagne». */
  let indirizzoGraduatoria = $state(leggiIndirizzoGraduatoria(location.hash));
  /** `#/campagne/<id>/assegnazione?…` (fase 3): la griglia di assegnazione. */
  let indirizzoAssegnazione = $state(leggiIndirizzoAssegnazione(location.hash));
  let indirizzoScorrimento = $state(leggiIndirizzoScorrimento(location.hash));
  // Il telefono come lettore NFC di un PC: pagina a sé, senza accesso (ADR 0017)
  let paginaLettore = $state(location.hash.startsWith('#/lettore'));
  let programma = $state<InfoProgramma | null>(null);
  // Programma per Windows: versione nuova disponibile e stato del controllo («Cerca aggiornamenti»)
  let aggiornamento = $state<AggiornamentoProgramma | null>(null);
  let statoAggiornamento = $state('');

  async function controllaAggiornamento(aMano: boolean) {
    statoAggiornamento = aMano ? 'Controllo…' : '';
    try {
      aggiornamento = await cercaAggiornamento();
      if (aMano) statoAggiornamento = aggiornamento ? '' : 'Il programma è aggiornato.';
    } catch (e) {
      if (aMano) statoAggiornamento = String(e);
    }
  }

  async function aggiorna() {
    statoAggiornamento = 'Scarico e installo: il programma si chiuderà e si riaprirà da solo.';
    try {
      await installaAggiornamento();
    } catch (e) {
      statoAggiornamento = String(e);
    }
  }

  onMount(() => {
    sessione.carica();
    infoProgramma().then((i) => {
      programma = i;
      if (i) controllaAggiornamento(false);
    });
    const f = () => {
      scheda = leggiScheda();
      indirizzoCampagne = leggiIndirizzoCampagne(location.hash);
      indirizzoGraduatoria = leggiIndirizzoGraduatoria(location.hash);
      indirizzoAssegnazione = leggiIndirizzoAssegnazione(location.hash);
      indirizzoScorrimento = leggiIndirizzoScorrimento(location.hash);
      paginaLettore = location.hash.startsWith('#/lettore');
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  });

  /** Chi tiene turni di corsi con un livello successivo vede «I miei corsi» anche senza il permesso «Livelli». */
  /** `null` finché non si sa: la voce non compare prima, così non cambia nome sotto gli occhi. */
  let insegnaConLivelli = $state<boolean | null>(null);
  $effect(() => {
    if (!sessione.utente) return;
    api.livelli().then((p) => (insegnaConLivelli = p.turni.some((t) => t.mio))).catch(() => (insegnaConLivelli = false));
  });
  /** Voce e titolo di «Livelli» sono uguali: «I miei corsi» per chi insegna, «Livelli dei corsi» per chi ha solo il permesso. */
  const nomeLivelli = $derived(insegnaConLivelli ? 'I miei corsi' : 'Livelli dei corsi');
  const visibili = $derived(
    SEZIONI.filter((s) => (s.id !== 'livelli' || insegnaConLivelli !== null) && (!s.permessi || sessione.puo(...s.permessi) || (s.anche?.() ?? false))).map((s) => (s.id === 'livelli' ? { ...s, nome: nomeLivelli, titolo: nomeLivelli, breve: insegnaConLivelli ? 'Miei corsi' : 'Livelli' } : s)),
  );
  // le sezioni di lavoro (nella barra) e le impostazioni (sotto un'unica voce)
  const lavoro = $derived(visibili.filter((s) => s.gruppo !== 'Impostazioni' && s.gruppo !== 'Account'));
  const impostazioni = $derived(visibili.filter((s) => s.gruppo === 'Impostazioni'));
  const areeImpostazioni = $derived(AREE.map((a) => ({ nome: a, voci: impostazioni.filter((s) => s.area === a) })).filter((a) => a.voci.length));
  /** «#/impostazioni»: l'elenco delle impostazioni (sul telefono); sul PC si apre la prima. */
  const elencoImpostazioni = $derived(scheda === 'impostazioni');
  const corrente = $derived(visibili.find((s) => s.id === scheda) ?? (elencoImpostazioni ? impostazioni[0] : undefined) ?? SEZIONI[0]);
  const inImpostazioni = $derived(elencoImpostazioni || corrente.gruppo === 'Impostazioni');
  // Sul PC la barra mostra le sezioni di lavoro o, scorrendo, le impostazioni: dipende dalla pagina aperta.
  // «← Impostazioni» torna all'ultima pagina di lavoro.
  let ultimaLavoro = $state<Scheda>('turni');
  $effect(() => {
    if (!inImpostazioni && lavoro.some((s) => s.id === corrente.id)) ultimaLavoro = corrente.id;
  });
  const tornaAlLavoro = () => (location.hash = `#/${lavoro.some((s) => s.id === ultimaLavoro) ? ultimaLavoro : (lavoro[0]?.id ?? 'turni')}`);
  // «#/societa/stagioni»: dopo una ricerca si scorre al riquadro dell'impostazione
  $effect(() => {
    void scheda;
    const ancora = location.hash.replace('#/', '').split('/')[1];
    if ((!inImpostazioni && scheda !== 'mio-account') || !ancora) return;
    let prove = 0;
    const cerca = () => {
      const el = document.getElementById(`imp-${ancora}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else if (prove++ < 20) setTimeout(cerca, 100);
    };
    setTimeout(cerca, 50);
  });
  /** Le pagine dove porta la ricerca: le impostazioni e «Il mio account» (Cambia password, Esci). */
  const sezioniImpostazioni = $derived([...impostazioni.map((s) => s.id), 'mio-account']);
  const gruppi = $derived(
    (['Il mio lavoro', 'Piscina', 'Accessi', 'Gestione'] as const)
      .map((g) => ({ nome: g, voci: lavoro.filter((s) => s.gruppo === g) }))
      .filter((g) => g.voci.length),
  );
  // il nome della società (il gestionale serve a qualsiasi società)
  let nomeSocieta = $state('');
  $effect(() => {
    if (sessione.utente) api.ambiente().then((d) => ((nomeSocieta = d.societa), (ambiente.societa = d.societa))).catch(() => {});
  });

  // Cambio operatore rapido con PIN e blocco automatico per inattività sui dispositivi registrati (ADR 0040)
  let cambioOperatore = $state(false);
  let operatoriPin = $state<ElencoOperatoriPin | null>(null);
  let controlloPinFatto = $state(false);
  let usaLoginClassico = $state(false);

  $effect(() => {
    if (!sessione.pronto) return;
    if (sessione.utente) {
      usaLoginClassico = false;
      operatoriPin = null;
      controlloPinFatto = false;
      return;
    }
    let attivo = true;
    controlloPinFatto = false;
    api.operatoriDispositivo()
      .then((r) => {
        if (!attivo) return;
        operatoriPin = r;
        controlloPinFatto = true;
        if (!nomeSocieta) api.ambiente().then((d) => ((nomeSocieta = d.societa), (ambiente.societa = d.societa))).catch(() => {});
      })
      .catch(() => {
        if (!attivo) return;
        operatoriPin = null;
        controlloPinFatto = true;
      });
    return () => {
      attivo = false;
    };
  });

  $effect(() => {
    const dispId = sessione.utente?.dispositivo?.id ?? null;
    const minuti = sessione.utente?.bloccoInattivitaMinuti ?? 0;
    if (!dispId || minuti <= 0) return;
    const controllo = creaControlloInattivita(minuti, () => {
      cambioOperatore = false;
      void sessione.esci();
    });
    const tocca = () => controllo.segnalaAttivita();
    controllo.avvia();
    window.addEventListener('pointerdown', tocca, { passive: true });
    window.addEventListener('keydown', tocca, { passive: true });
    window.addEventListener('touchstart', tocca, { passive: true });
    return () => {
      controllo.ferma();
      window.removeEventListener('pointerdown', tocca);
      window.removeEventListener('keydown', tocca);
      window.removeEventListener('touchstart', tocca);
    };
  });
  const iniziali = $derived(((sessione.utente?.nome ?? ' ')[0] + (sessione.utente?.cognome ?? ' ')[0]).toUpperCase());
  const ruolo = $derived(nomiRuoli(sessione.utente?.ruoli ?? []));

  // ── Barra in basso (telefono e tablet) ──
  // Quattro voci con icona e nome, più «Altro»: le predefinite del ruolo o quelle scelte da «Personalizza la barra»
  // (salvate su questo dispositivo, per account). Le voci possibili sono quelle che l'account vede, «Il mio account» compreso.
  const mioAccount = $derived(visibili.find((s) => s.id === 'mio-account'));
  const comeVoce = (s: Sezione): VoceNav => ({ id: s.id, nome: s.nome, breve: s.breve ?? s.nome, icona: s.icona });
  const vociNav = $derived<VoceNav[]>([...lavoro, ...(mioAccount ? [mioAccount] : [])].map(comeVoce));
  const permesse = $derived(vociNav.map((v) => v.id));
  const ruoloB = $derived(ruoloBarra((sessione.utente?.ruoli ?? []).map((r) => r.ruolo), sessione.utente?.admin === true, sessione.utente?.permessi ?? [], insegnaConLivelli === true));
  let sceltaBarra = $state<string[] | null>(null);
  $effect(() => {
    void sessione.utente?.accountId;
    sceltaBarra = leggiScelta(leggiPreferenza<string>(PREFERENZA_BARRA, ''));
  });
  const idInBasso = $derived(vociInBasso(permesse, ruoloB, sceltaBarra));
  const inBasso = $derived(idInBasso.map((id) => vociNav.find((v) => v.id === id)).filter((v): v is VoceNav => !!v));
  const predefinite = $derived(vociInBasso(permesse, ruoloB, null));
  /** Il menu «Altro»: le voci che non stanno nella barra, poi le impostazioni e (se non è nella barra) «Il mio account». */
  const vociAltro = $derived<VoceNav[]>([
    ...vociNav.filter((v) => v.id !== 'mio-account' && !idInBasso.includes(v.id)),
    ...(impostazioni.length ? [{ id: 'impostazioni', nome: 'Impostazioni', breve: 'Impostazioni', icona: 'impostazioni' as NomeIcona }] : []),
    ...vociNav.filter((v) => v.id === 'mio-account' && !idInBasso.includes(v.id)),
  ]);
  type Numerino = NumerinoSezione;
  /** Il numerino di una voce (richieste da gestire su «Da gestire», avvisi della cassa su «Incassi»): lo stesso conto della riga «Da fare» della campanella. */
  const numerinoDi = (id: string): Numerino | null => numerinoSezione(avvisiStato.riepilogo?.daFare ?? [], id);
  /** Un solo numerino su «Altro»: la somma di ciò che sta nel suo menu (richieste da gestire e avvisi della cassa). */
  const nelAltro = $derived.by((): Numerino | null => {
    const dentro = vociAltro.map((v) => numerinoDi(v.id)).filter((x): x is Numerino => !!x);
    if (!dentro.length) return null;
    return { n: dentro.reduce((t, x) => t + x.n, 0), testo: dentro.map((x) => x.testo).join(', '), avviso: dentro.some((x) => x.avviso) };
  });
  const altroAttivo = $derived(inImpostazioni ? vociAltro.some((v) => v.id === 'impostazioni') : vociAltro.some((v) => v.id === scheda));
  let barra = $state<{ fuocoAltro: () => void }>();
  let personalizza = $state(false);
  /** Le barre laterali (lavoro e impostazioni) hanno ancora altro sotto: allora una sfumatura in fondo lo dice. */
  let sottoLavoro = $state(false);
  let sottoImp = $state(false);
  const altroSotto = $derived(inImpostazioni ? sottoImp : sottoLavoro);
  /** Alla chiusura dei fogli che si aprono da «Altro» il fuoco torna al suo pulsante (se nessuno l'ha preso altrove). */
  const rimettiFuocoAltro = () =>
    tick().then(() => {
      if (!document.activeElement || document.activeElement === document.body) barra?.fuocoAltro();
    });
  const chiudiAltro = () => {
    ambiente.menuAltro = false;
    rimettiFuocoAltro();
  };
  const apriPersonalizza = () => {
    ambiente.menuAltro = false;
    personalizza = true;
  };
  const chiudiPersonalizza = () => {
    personalizza = false;
    rimettiFuocoAltro();
  };
  function salvaBarra(lista: string[]) {
    // com'è già con le predefinite: non si salva niente, così se cambiano le predefinite valgono anche per lui
    if (stessaBarra(lista, predefinite)) rimuoviPreferenza(PREFERENZA_BARRA);
    else salvaPreferenza(PREFERENZA_BARRA, scriviScelta(lista));
    sceltaBarra = leggiScelta(leggiPreferenza<string>(PREFERENZA_BARRA, ''));
  }
  $effect(() => {
    void scheda;
    ambiente.menuAltro = false;
  });

  // La voce attiva della barra laterale si porta in vista (all'avvio e a ogni cambio di pagina), così, con la finestra
  // bassa, non resta nascosta sotto le altre. Solo in verticale e solo nel pannello che si vede.
  $effect(() => {
    void scheda;
    void inImpostazioni;
    if (!schermo.larga) return;
    tick().then(() => {
      const el = document.querySelector<HTMLElement>('.lato .pannello:not([inert]) [aria-current="page"]');
      const pannello = el?.closest<HTMLElement>('.pannello');
      // l'intestazione di gruppo resta ferma in cima alla lista: la voce non deve finirle sotto
      const riserva = pannello?.querySelector<HTMLElement>('.gruppo-nav > .lbl')?.offsetHeight ?? 0;
      if (el && pannello) portaInVista(el, pannello, riserva);
    });
  });

  // Al cambio di pagina il fuoco va al titolo della pagina nuova (non al primo disegno: lì non si ruba il fuoco a nessuno).
  let paginaDiPrima = untrack(() => scheda);
  $effect(() => {
    const ora = scheda;
    if (ora === paginaDiPrima) return;
    paginaDiPrima = ora;
    const main = untrack(() => document.getElementById('contenuto'));
    return main ? fuocoAlTitolo(main) : undefined;
  });

  // gli avvisi: il riepilogo parte con la sessione e si rinnova a ogni cambio di pagina (R18)
  $effect(() => {
    if (sessione.utente && !sessione.utente.deveCambiarePassword) avvisiStato.avvia(sessione.utente.accountId);
    else avvisiStato.ferma();
  });
  $effect(() => {
    void scheda;
    untrack(() => void avvisiStato.aggiorna());
  });

  // Sul PC: Ctrl+K / ⌘K apre la Command Palette, `[` comprime/espande la barra laterale, Alt + numero cambia sezione
  function tasto(e: KeyboardEvent) {
    if (!sessione.utente || sessione.utente.deveCambiarePassword) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      if (!paletteAperta && document.querySelector('[role=dialog][aria-modal=true]')) return;
      e.preventDefault();
      paletteAperta = !paletteAperta;
      return;
    }
    if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (paletteAperta || (!scorciatoieAperte && document.querySelector('[role=dialog][aria-modal=true]'))) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      e.preventDefault();
      scorciatoieAperte = !scorciatoieAperte;
      return;
    }
    if (e.key === '[' && !e.ctrlKey && !e.metaKey && !e.altKey && schermo.larga) {
      if (paletteAperta || document.querySelector('[role=dialog][aria-modal=true]')) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      e.preventDefault();
      barraLato.inverti();
      return;
    }
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const n = Number(e.key);
    if (n >= 1 && n <= lavoro.length) {
      e.preventDefault();
      location.hash = `#/${lavoro[n - 1].id}`;
    }
  }
</script>

<svelte:window onkeydown={tasto} />

{#snippet icona(nome: NomeIcona)}
  <Icona {nome} />
{/snippet}

{#snippet pagina()}
  {#key corrente.id}
    {#if corrente.id === 'oggi'}<Oggi />
    {:else if corrente.id === 'turni'}<Turni />
    {:else if corrente.id === 'richieste'}<Richieste />
    {:else if corrente.id === 'ore'}<Ore />
    {:else if corrente.id === 'livelli'}<Livelli titolo={nomeLivelli} />
    {:else if corrente.id === 'pianifica'}<Pianifica />
    {:else if corrente.id === 'approva'}<Approva cambiate={() => void avvisiStato.aggiorna()} />
    {:else if corrente.id === 'modelli'}<Modelli />
    {:else if corrente.id === 'postazioni'}<Postazioni />
    {:else if corrente.id === 'piano'}<PianoVasca />
    {:else if corrente.id === 'corsi'}<Corsi />
    {:else if corrente.id === 'percorsi'}<Percorsi />
    {:else if corrente.id === 'tornello'}<Tornello />
    {:else if corrente.id === 'clienti'}<Clienti />
    {:else if corrente.id === 'regole'}<Regole />
    {:else if corrente.id === 'scadenze'}<Scadenze />
    {:else if corrente.id === 'attesa'}<ListaAttesa />
    {:else if corrente.id === 'campagne'}{#if indirizzoScorrimento}<Scorrimento />{:else if indirizzoAssegnazione}<Assegnazione />{:else if indirizzoGraduatoria?.pagina === 'graduatoria'}<Graduatoria />{:else if indirizzoGraduatoria?.pagina === 'criteri'}<CriteriCampagna />{:else if indirizzoCampagne.id && indirizzoCampagne.riconferme}<Riconferme />{:else}<Campagne />{/if}
    {:else if corrente.id === 'campagne-impostazioni'}<ImpostazioniCampagne />
    {:else if corrente.id === 'societa'}<Societa />
    {:else if corrente.id === 'calendario'}<Calendario />
    {:else if corrente.id === 'listino'}<Listino />
    {:else if corrente.id === 'metodi'}<MetodiPagamento />
    {:else if corrente.id === 'ricevute'}<ImpostazioniRicevute />
    {:else if corrente.id === 'annullamenti'}<Annullamenti />
    {:else if corrente.id === 'cassa'}<ImpostazioniCassa />
    {:else if corrente.id === 'incassi'}<Incassi />
    {:else if corrente.id === 'macchine'}<Macchine />
    {:else if corrente.id === 'servizi'}<PhonDocce />
    {:else if corrente.id === 'prezzi'}<RegolePrezzo />
    {:else if corrente.id === 'promemoria'}<Promemoria />
    {:else if corrente.id === 'account'}<AccountRuoli />
    {:else if corrente.id === 'dispositivi-registrati'}<DispositiviRegistrati />
    {:else if corrente.id === 'importazione'}<ImportazioneDati />
    {:else if corrente.id === 'aspetto'}<Aspetto />
    {:else if corrente.id === 'notifiche-impostazioni'}<ImpostazioniNotifiche />
    {:else if corrente.id === 'avvisi'}<Avvisi />
    {:else if corrente.id === 'mio-account'}<MioAccount />{/if}
  {/key}
{/snippet}

{#snippet badge(s: Sezione)}
  {@const b = numerinoDi(s.id)}
  {#if b}<Numerino n={b.n} avviso={b.avviso} />{/if}
{/snippet}

{#if paginaLettore}
  <LettoreTelefono />
{:else if !sessione.pronto}
  <p class="muted centro">{CARICO}</p>
{:else if !sessione.utente}
  {#if !controlloPinFatto}
    <p class="muted centro">{CARICO}</p>
  {:else if operatoriPin && !usaLoginClassico}
    <CambioOperatorePin inizialiOperatori={operatoriPin} societa={nomeSocieta} suLoginClassico={() => (usaLoginClassico = true)} />
  {:else}
    <Login tornaAlPin={operatoriPin ? () => (usaLoginClassico = false) : undefined} />
  {/if}
{:else if sessione.utente.deveCambiarePassword}
  <!-- primo accesso: la password temporanea va cambiata prima di tutto -->
  <Accesso societa={nomeSocieta} testoSempre titolo="Ciao {sessione.utente.nome}. Prima di iniziare, una password tua."
    testo="Sei entrato con la password temporanea che ti ha dato la segreteria. Scegline una che conosci solo tu: serve una volta, poi si entra sempre con questa.">
    <h1 class="titolo-acc">Nuova password</h1>
    <CambioPassword obbligatorio />
  </Accesso>
{:else}
  <div class="guscio" class:desktop={schermo.larga} class:ridotta={schermo.larga && barraLato.ridotta}>
    <SaltaAlContenuto />
    {#if schermo.larga}
      <aside class="lato" class:ridotta={barraLato.ridotta}>
        <div class="marchio">
          <Marchio misura={34} />
          {#if !barraLato.ridotta}
            <span class="nome-m"><span class="logo">Leone</span><span class="lbl">{nomeSocieta || 'Gestionale'}</span></span>
          {/if}
          <button
            type="button"
            class="azione toggle-lato"
            aria-label={barraLato.ridotta ? 'Espandi la barra laterale' : 'Comprimi la barra laterale'}
            aria-expanded={!barraLato.ridotta}
            title={barraLato.ridotta ? 'Espandi la barra ([)' : 'Comprimi la barra ([)'}
            onclick={() => barraLato.inverti()}
          ><Icona nome="pannello-lato" /></button>
        </div>
        <div class="riga-cerca">
        <button
          type="button"
          class="cerca-pal"
          aria-label="Cerca ovunque (Ctrl+K)"
          title="Cerca ovunque (Ctrl+K)"
          onclick={() => (paletteAperta = true)}
        >
          <Icona nome="cerca" />
          {#if !barraLato.ridotta}<span class="grow">Cerca…</span><kbd>Ctrl+K</kbd>{/if}
        </button>
          <span class="camp-m"><Campanella /></span>
        </div>
        <div class="scorrevole" class:sotto={altroSotto}>
          <div class="traccia" class:imp={inImpostazioni}>
            <nav aria-label="Sezioni" class="pannello" inert={inImpostazioni} use:segnaScorrimento={(v) => (sottoLavoro = v)}>
              {#each gruppi as g (g.nome)}
                <div class="gruppo-nav">
                  <div class="lbl">{g.nome}</div>
                  {#each g.voci as s (s.id)}
                    {@const i = lavoro.indexOf(s)}
                    <a href={`#/${s.id}`} class="voce-nav" class:on={scheda === s.id} aria-current={scheda === s.id ? 'page' : undefined}
                       title={i >= 0 && i < 9 ? `${s.nome} (Alt+${i + 1})` : s.nome} aria-label={numerinoDi(s.id) ? `${s.nome}, ${numerinoDi(s.id)?.testo}` : undefined}>
                      {@render icona(s.icona)}<span class="grow">{s.nome}</span>{@render badge(s)}
                    </a>
                  {/each}
                </div>
              {/each}
              <span class="grow"></span>
              {#if impostazioni.length}
                <a href="#/impostazioni" class="voce-nav impostazioni" aria-label="Apri le impostazioni">
                  {@render icona('impostazioni')}<span class="grow">Impostazioni</span>
                  <Icona nome="dx" class="freccia-nav" />
                </a>
              {/if}
            </nav>
            <nav aria-label="Impostazioni" class="pannello" inert={!inImpostazioni} use:segnaScorrimento={(v) => (sottoImp = v)}>
              <button class="indietro-nav" onclick={tornaAlLavoro}>
                <Icona nome="sx" />
                <span class="grow">Torna al lavoro</span>
              </button>
              <div class="gruppo-nav">
                <a href="#/impostazioni" class="voce-nav" class:on={elencoImpostazioni} aria-current={elencoImpostazioni ? 'page' : undefined}>
                  {@render icona('impostazioni')}<span class="grow">Panoramica</span>
                </a>
              </div>
              {#each areeImpostazioni as a (a.nome)}
                <div class="gruppo-nav">
                  <div class="lbl">{a.nome}</div>
                  {#each a.voci as s (s.id)}
                    <a href={`#/${s.id}`} class="voce-nav" class:on={!elencoImpostazioni && corrente.id === s.id} aria-current={!elencoImpostazioni && corrente.id === s.id ? 'page' : undefined}>
                      {@render icona(s.icona)}<span class="grow">{s.nome}</span>
                    </a>
                  {/each}
                </div>
              {/each}
            </nav>
          </div>
        </div>
        <div class="io">
          <a class="io-riga" class:on={scheda === 'mio-account'} href="#/mio-account" aria-current={scheda === 'mio-account' ? 'page' : undefined} aria-label="Il mio account: {sessione.utente.nome} {sessione.utente.cognome}">
            <Avatar {iniziali} misura={34} grande />
            <span class="io-chi"><span class="io-nome">{sessione.utente.nome} {sessione.utente.cognome}</span><span class="muted small io-ruolo">{ruolo}</span></span>
          </a>
          <div class="io-azioni">
            <Azione icona="chiave" etichetta="Cambia password" href="#/mio-account/password" />
            {#if programma}
              <Azione icona="server" etichetta="Cambia server" onclick={cambiaServer} />
              <Azione icona="aggiorna" etichetta="Cerca aggiornamenti del programma" onclick={() => controllaAggiornamento(true)} />
            {/if}
            {#if sessione.utente.dispositivo}
              <Azione icona="scambio" etichetta="Cambia operatore" onclick={() => (cambioOperatore = true)} />
            {/if}
            <Azione icona="esci" etichetta="Esci" onclick={() => sessione.esci()} />
          </div>
          {#if programma}
            <div class="programma muted">Programma {programma.versione} · {location.host}</div>
            {#if statoAggiornamento && !aggiornamento}<div class="programma muted">{statoAggiornamento}</div>{/if}
          {/if}
        </div>
      </aside>
    {/if}

    <main id="contenuto" tabindex="-1" class:larga={corrente.larga} class:con-nav={!schermo.larga}>
      {#if aggiornamento}
        <div class="aggiornamento" role="status">
          <span class="grow">{statoAggiornamento || `È disponibile la versione ${aggiornamento.versione} del programma (ora hai la ${aggiornamento.attuale}).`}</span>
          <button class="btn btn-primary" onclick={aggiorna}>Aggiorna e riavvia</button>
          <button class="btn btn-secondary" onclick={() => (aggiornamento = null)}>Più tardi</button>
        </div>
      {/if}
      {#if inImpostazioni && schermo.larga}
        <!-- intestazione condivisa: la ricerca in cima a ogni pagina delle impostazioni, ferma mentre si scorre -->
        <div class="testa-cerca"><CercaImpostazioni sezioni={sezioniImpostazioni} /></div>
        {#if elencoImpostazioni}
          <header class="testa">
            <div>
              <div class="briciole lbl">{nomeSocieta || 'Impostazioni'}</div>
              <h1 class="page-title">Impostazioni</h1>
              <p class="muted nomargin spiega">Come lavora la società<Fumetto tema="le impostazioni">Prezzi, regole del tornello, promemoria, staff e accessi. Cerca un'impostazione dalla barra in alto, o apri un'area.</Fumetto></p>
            </div>
          </header>
          <PanoramicaImpostazioni aree={areeImpostazioni} />
        {:else}
          <header class="testa">
            <div>
              <div class="briciole lbl">Impostazioni · {corrente.area}</div>
              <h1 class="page-title">{schermo.stretta ? (corrente.titoloBreve ?? corrente.titolo) : corrente.titolo}</h1>
              {#if corrente.spiega}<p class="muted nomargin spiega">{corrente.spiega}{#if corrente.dettaglio}<Fumetto tema="questa pagina">{corrente.dettaglio}</Fumetto>{/if}</p>{/if}
            </div>
          </header>
          {@render pagina()}
        {/if}
      {:else if elencoImpostazioni}
        <BarraPagina titolo="Impostazioni">
          {#snippet dopoTitolo()}<Fumetto tema="le impostazioni">Prezzi, regole del tornello, promemoria, staff e accessi. Cerca un'impostazione dalla barra in alto, o apri un'area.</Fumetto>{/snippet}
        </BarraPagina>
        <CercaImpostazioni sezioni={sezioniImpostazioni} telefono />
        <PanoramicaImpostazioni aree={areeImpostazioni} telefono />
        {#each areeImpostazioni as a (a.nome)}
          <section class="elenco-imp">
            <div class="lbl">{a.nome}</div>
            <div class="card voci-imp">
              {#each a.voci as s (s.id)}
                <a href={`#/${s.id}`}>{@render icona(s.icona)}<span class="grow"><span class="nome-imp">{s.nome}</span><span class="muted small">{s.spiega}</span></span><Icona nome="dx" class="chev" /></a>
              {/each}
            </div>
          </section>
        {/each}
      {:else}
        {#if !corrente.barra}
          <!-- la testata a tre righe anche per le impostazioni: avatar, «Torna alle impostazioni» come pulsante-icona e il fumetto accanto al titolo -->
          <BarraPagina titolo={schermo.stretta ? (corrente.titoloBreve ?? corrente.titolo) : corrente.titolo} indietro={inImpostazioni ? { etichetta: 'Torna alle impostazioni', href: '#/impostazioni' } : undefined}>
            {#snippet dopoTitolo()}{#if inImpostazioni && corrente.dettaglio}<Fumetto tema="questa pagina">{corrente.dettaglio}</Fumetto>{/if}{/snippet}
          </BarraPagina>
        {/if}
        {@render pagina()}
      {/if}
    </main>

    {#if sessione.puo('CLIENTI', 'BRACCIALETTI')}<Segnalazioni />{/if}
    <Toast />
    {#if !schermo.larga}
      <BarraBasso bind:this={barra} voci={inBasso} corrente={scheda} badge={numerinoDi} {altroAttivo} altroAperto={ambiente.menuAltro} altroBadge={nelAltro}
                  onaltro={() => (ambiente.menuAltro = !ambiente.menuAltro)} />
      {#if ambiente.menuAltro}
        <AltroBasso voci={vociAltro} corrente={inImpostazioni ? 'impostazioni' : scheda} badge={numerinoDi} chiudi={chiudiAltro} personalizza={apriPersonalizza}
                    cambiaOperatore={sessione.utente.dispositivo ? () => ((ambiente.menuAltro = false), (cambioOperatore = true)) : undefined}
                    esci={() => ((ambiente.menuAltro = false), sessione.esci())} />
      {/if}
      {#if personalizza}
        <PersonalizzaBarra voci={vociNav} attuale={idInBasso} {predefinite} salva={salvaBarra} chiudi={chiudiPersonalizza} />
      {/if}
    {/if}
    {#if cambioOperatore && sessione.utente.dispositivo}
      <Foglio titolo="Cambia operatore" chiudi={() => (cambioOperatore = false)}>
        <CambioOperatorePin modale suAccesso={() => (cambioOperatore = false)} />
      </Foglio>
    {/if}
    {#if paletteAperta}
      <CommandPalette
        sezioni={lavoro.map((s) => ({ id: s.id, nome: s.nome, gruppo: s.gruppo, icona: s.icona }))}
        {sezioniImpostazioni}
        chiudi={() => (paletteAperta = false)}
        apriScorciatoie={() => (scorciatoieAperte = true)}
      />
    {/if}
    {#if scorciatoieAperte}
      <Scorciatoie chiudi={() => (scorciatoieAperte = false)} />
    {/if}
  </div>
{/if}

<!-- Le regioni live dei messaggi: una volta sola, sempre nel DOM e vuote (lib/annuncia.ts). -->
<Annunciatore />

<style>
  /* Sotto i 1024 px il contenuto prende tutta la larghezza (con il margine laterale del design system); le pagine non larghe
     tengono la colonna leggibile del computer (760 px), centrata. */
  main {
    width: 100%;
    max-width: 760px;
    margin: 0 auto;
    box-sizing: border-box;
    padding: calc(env(safe-area-inset-top, 0px) + var(--space-20)) var(--space-16) calc(env(safe-area-inset-bottom, 0px) + var(--space-20));
    display: flex; flex-direction: column; gap: var(--space-16);
  }
  main:focus { outline: none; }
  /* il titolo riceve il fuoco al cambio di pagina (si annuncia) ma non è un controllo: niente cornice */
  :global(h1[tabindex='-1']:focus) { outline: none; }
  main.larga { max-width: none; }
  main.con-nav { padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 96px); }
  @media (min-width: 640px) { main { padding-left: var(--space-20); padding-right: var(--space-20); } }
  .centro { text-align: center; margin-top: 40vh; }
  .testa { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-12); }

  /* ── Desktop ─────────────────────────────────────────────── */
  .guscio.desktop { display: grid; grid-template-columns: 248px minmax(0, 1fr); min-height: 100vh; transition: grid-template-columns var(--dur-mid) var(--ease-corsia); }
  .guscio.desktop.ridotta { grid-template-columns: 68px minmax(0, 1fr); }
  .desktop main { max-width: 760px; padding: 28px 40px 48px; margin: 0; }
  .desktop main.larga { max-width: 1440px; }
  .lato {
    position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; gap: var(--space-14);
    padding: var(--space-16) var(--space-12); background: var(--surface); border-right: 1px solid var(--line); overflow-y: auto; overflow-x: hidden;
  }
  .marchio { display: flex; align-items: center; gap: var(--space-10); padding: 0 var(--space-4) 0 var(--space-8); }
  .toggle-lato { margin-left: auto; }
  /* la campanella sta sulla riga della ricerca: il nome della società in cima resta intero */
  .riga-cerca { display: flex; align-items: center; gap: var(--space-6); flex-shrink: 0; }
  .riga-cerca .cerca-pal { flex: 1; min-width: 0; }
  .camp-m { flex-shrink: 0; display: inline-flex; }
  .cerca-pal {
    display: flex; align-items: center; gap: var(--space-8); min-height: 38px; padding: 0 var(--space-10);
    border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--carta); color: var(--muted);
    font: inherit; font-size: var(--text-sm); cursor: pointer; text-align: left; flex-shrink: 0;
  }
  .cerca-pal:hover { border-color: var(--line-strong); color: var(--ink); }
  .cerca-pal :global(.ic) { width: 16px; height: 16px; }
  .cerca-pal kbd {
    padding: 1px 5px; border-radius: var(--radius-xs); border: 1px solid var(--line); background: var(--surface);
    font-family: var(--font-mono); font-size: var(--text-2xs); color: var(--muted);
  }
  /* Modalità Icon Rail (ridotta) */
  .lato.ridotta { padding-inline: var(--space-8); align-items: stretch; }
  .lato.ridotta .marchio { flex-direction: column; gap: var(--space-6); padding: 0; }
  .lato.ridotta .toggle-lato { margin-left: 0; }
  .lato.ridotta .riga-cerca { flex-direction: column; gap: var(--space-6); }
  .lato.ridotta .cerca-pal { justify-content: center; padding: 0; width: 44px; min-height: 40px; margin-inline: auto; }
  .lato.ridotta .gruppo-nav > .lbl { display: none; }
  .lato.ridotta .gruppo-nav + .gruppo-nav { border-top: 1px solid var(--line-soft); padding-top: var(--space-8); }
  .lato.ridotta .voce-nav { position: relative; justify-content: center; padding: 0; width: 44px; min-height: 40px; margin-inline: auto; }
  .lato.ridotta .voce-nav .grow, .lato.ridotta .voce-nav :global(.freccia-nav), .lato.ridotta .indietro-nav .grow { display: none; }
  .lato.ridotta .voce-nav :global(.num) { position: absolute; top: 3px; right: 3px; min-width: 16px; height: 16px; padding: 0 4px; font-size: 10px; }
  .lato.ridotta .indietro-nav { justify-content: center; padding: 0; width: 44px; margin-inline: auto; }
  .lato.ridotta .io { padding-inline: 0; align-items: center; }
  .lato.ridotta .io-riga { justify-content: center; margin: 0; padding: 0; width: 44px; }
  .lato.ridotta .io-chi, .lato.ridotta .io-azioni, .lato.ridotta .programma { display: none; }
  @media (prefers-reduced-motion: reduce) { .guscio.desktop { transition: none; } }
  .nome-m { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; }
  .nome-m .lbl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .logo { font-family: var(--font-display); font-size: 24px; font-weight: 800; color: var(--ink); line-height: 1; letter-spacing: -0.01em; }
  .titolo-acc { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: var(--text-4xl); line-height: 1.1; letter-spacing: -0.01em; }
  .gruppo-nav { display: flex; flex-direction: column; gap: var(--space-2); }
  /* l'intestazione resta in cima alla lista mentre il suo gruppo scorre (su fondo pieno): non rimane mai sola sul bordo in basso */
  .gruppo-nav > .lbl { position: sticky; top: 0; z-index: 1; padding: var(--space-4) var(--space-10); font-size: var(--text-2xs); background: var(--surface); }
  .voce-nav {
    display: flex; align-items: center; gap: var(--space-10); min-height: 38px; padding: 0 var(--space-10);
    border-radius: var(--radius-sm); color: var(--ink); text-decoration: none; font-size: var(--text-md); font-weight: 500;
  }
  .voce-nav .grow { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } /* rete: i nomi corti stanno, un nome lungo non va a capo */
  .voce-nav :global(.ic) { width: 18px; height: 18px; color: var(--muted); }
  .voce-nav:hover { background: var(--carta); }
  .voce-nav.on { background: var(--cloro-soft); color: var(--cloro-ink); font-weight: 600; }
  .voce-nav.on :global(.ic) { color: var(--cloro); }
  .voce-nav.impostazioni { border-top: 1px solid var(--line-soft); border-radius: 0; min-height: 46px; flex-shrink: 0; }
  .io { border-top: 1px solid var(--line-soft); padding: var(--space-12) var(--space-10) 0; display: flex; flex-direction: column; gap: var(--space-4); }
  .io-riga { display: flex; align-items: center; gap: var(--space-10); min-height: 44px; margin: 0 calc(-1 * var(--space-6)); padding: 0 var(--space-6); border-radius: var(--radius-sm); color: var(--ink); text-decoration: none; }
  .io-riga:hover { background: var(--carta); }
  .io-riga.on { background: var(--cloro-soft); }
  .io-ruolo { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .io-chi { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
  .io-nome { font-weight: 600; font-size: var(--text-md); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .io-azioni { display: flex; gap: var(--space-4); margin-left: -10px; }

  /* ── Barra che scorre: sezioni di lavoro ⇄ impostazioni ── */
  .scorrevole { position: relative; flex: 1; overflow: hidden; min-height: 0; }
  /* quando sotto c'è ancora altro, una sfumatura in fondo lo dice (e un titolo di gruppo non resta solo sul bordo) */
  .scorrevole::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 48px; pointer-events: none; opacity: 0; transition: opacity 160ms;
    background: linear-gradient(to bottom, transparent, var(--surface)); }
  .scorrevole.sotto::after { opacity: 1; }
  .traccia { display: flex; width: 200%; height: 100%; transition: transform 260ms cubic-bezier(0.2, 0.7, 0.2, 1); }
  .traccia.imp { transform: translateX(-50%); }
  @media (prefers-reduced-motion: reduce) { .traccia { transition: none; } }
  .pannello { width: 50%; height: 100%; display: flex; flex-direction: column; gap: var(--space-16); overflow-y: auto; box-sizing: border-box; }
  .voce-nav :global(.freccia-nav) { width: 16px; height: 16px; }
  .indietro-nav { display: flex; align-items: center; gap: var(--space-8); min-height: 44px; padding: 0 var(--space-8); border: none; border-radius: var(--radius-sm);
    background: var(--carta); color: var(--ink); font: inherit; font-size: var(--text-lg); font-weight: 700; cursor: pointer; text-align: left; flex-shrink: 0; }
  .indietro-nav :global(.ic) { width: 20px; height: 20px; color: var(--cloro); }
  .indietro-nav:hover { background: var(--surface-sunken); }
  .briciole { color: var(--cloro-ink); }
  /* la ricerca: fascia traslucida con un filo sotto, così si stacca dal fondo carta della pagina */
  .testa-cerca { position: sticky; top: 0; z-index: 15; margin: -28px -40px 0; padding: 12px 40px; background: var(--glass, var(--surface)); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line); }
  .spiega { margin-top: var(--space-4); display: flex; align-items: center; gap: var(--space-6); flex-wrap: wrap; }

  /* ── Elenco delle impostazioni (telefono) ── */
  .elenco-imp { display: flex; flex-direction: column; gap: var(--space-6); }
  .voci-imp { display: flex; flex-direction: column; overflow: hidden; padding: 0; }
  .voci-imp a { display: flex; align-items: center; gap: var(--space-12); min-height: 60px; padding: var(--space-8) var(--space-14); color: var(--ink);
    text-decoration: none; border-top: 1px solid var(--line-soft); }
  .voci-imp a:first-child { border-top: none; }
  .voci-imp :global(.ic) { width: 20px; height: 20px; color: var(--cloro); flex-shrink: 0; }
  .voci-imp :global(.chev) { width: 18px; height: 18px; color: var(--chevron); }
  .voci-imp .grow { display: flex; flex-direction: column; min-width: 0; }
  .nome-imp { font-weight: 600; }
  .programma { font-size: var(--text-2xs); margin-top: var(--space-6); }
  .aggiornamento { display: flex; align-items: center; gap: var(--space-12); flex-wrap: wrap; padding: var(--space-10) var(--space-14);
    border-radius: var(--radius-md); background: var(--cloro-soft); color: var(--cloro-ink); border: 1px solid var(--cloro); margin-bottom: var(--space-12); }

</style>
