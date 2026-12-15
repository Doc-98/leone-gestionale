<script lang="ts">
  import Azione from '../components/Azione.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { onDestroy, onMount, tick } from 'svelte';
  import { api, messaggioErrore, type EsitoTornello, type GiornataBanco, type Passaggio, type Verso } from '../lib/api';
  import { quanti as nQuanti } from '../lib/plurali';
  import { esitoDi, VISTE_PASSAGGI, VISTE_SISTEMARE, type VistaPassaggi, type VistaSistemare } from '../lib/banco';
  import { oraDi } from '../lib/date';
  import { codiceValido, leggiConNfc, motivoNfcAssente, nfcDisponibile, normalizzaCodice } from '../lib/nfc';
  import { leggiPreferenza, salvaPreferenza } from '../lib/preferenze';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';
  import EsitoTornelloView from '../components/EsitoTornello.svelte';
  import LettoreTelefonoPc from '../components/LettoreTelefonoPc.svelte';
  import LineaGiornata from '../components/banco/LineaGiornata.svelte';
  import PassaggiOggi from '../components/banco/PassaggiOggi.svelte';
  import DaSistemare from '../components/banco/DaSistemare.svelte';
  import RiepilogoCliente from '../components/banco/RiepilogoCliente.svelte';
  import QuickDrawerCliente from '../components/banco/QuickDrawerCliente.svelte';
  import { lettoreTelefono } from '../lib/lettore.svelte';
  import { adattaCifra } from '../lib/adattaCifra';
  import { impila } from '../lib/impila';

  /**
   * Il banco del tornello. Sul telefono Android si leggono i braccialetti con l'NFC; sul PC un lettore da scrivania
   * scrive il codice nel campo come una tastiera (seguito da Invio). Ogni lettura è un passaggio registrato.
   *
   * In alto la linea della giornata (si può nascondere); a sinistra l'esito dell'ultimo letto (o del passaggio
   * riaperto), il riepilogo del cliente e chi è da sistemare; a destra i numeri della giornata e i passaggi di oggi.
   * Come mostrare i passaggi e i «da sistemare» lo sceglie ognuno (preferenze dell'account, su questo dispositivo).
   */
  let codice = $state('');
  let esito = $state<EsitoTornello | null>(null);
  let scelto = $state<string | null>(null);
  let drawerAperto = $state(false);
  let errore = $state('');
  let inCorso = $state(false);
  let giornata = $state<GiornataBanco | null>(null);
  /** La giornata non è arrivata (e non ce n'è una vecchia da mostrare): al posto di «Carico…» una riga che lo dice */
  let giornataNonArrivata = $state(false);
  let quanti = $state(60);
  let nfcAttivo = $state(false);
  let campo = $state<HTMLInputElement | null>(null);
  let fermaNfc: AbortController | null = null;
  let adesso = $state(new Date());

  // Il lato del tornello di questa postazione (il lettore d'uscita è un secondo lettore): si ricorda sul dispositivo
  let lato = $state<Verso>(leggiLato());
  function leggiLato(): Verso {
    try {
      return localStorage.getItem('tornello.lato') === 'USCITA' ? 'USCITA' : 'ENTRATA';
    } catch {
      return 'ENTRATA';
    }
  }
  function cambiaLato(v: Verso) {
    lato = v;
    esito = null;
    scelto = null;
    try {
      localStorage.setItem('tornello.lato', v);
    } catch {
      /* resta per questa sessione */
    }
  }

  // ── le viste a scelta ──
  let vistaPassaggi = $state<VistaPassaggi>(leggiPreferenza<VistaPassaggi>('tornello.passaggi', 'tessere', VISTE_PASSAGGI.map((v) => v.id)));
  let vistaSistemare = $state<VistaSistemare>(leggiPreferenza<VistaSistemare>('tornello.sistemare', 'schede', VISTE_SISTEMARE.map((v) => v.id)));
  let lineaAperta = $state(leggiPreferenza<'aperta' | 'chiusa'>('tornello.linea', 'aperta', ['aperta', 'chiusa']) === 'aperta');
  $effect(() => salvaPreferenza('tornello.linea', lineaAperta ? 'aperta' : 'chiusa'));

  const nfc = nfcDisponibile();
  const soloEssenziale = $derived(!sessione.puo('CLIENTI', 'BRACCIALETTI') && sessione.puo('CLIENTI_ESSENZIALE') && !!sessione.utente?.dispositivo);
  const vedeSchede = $derived(sessione.puo('CLIENTI', 'BRACCIALETTI') || soloEssenziale);

  async function caricaGiornata() {
    try {
      giornata = await api.giornataBanco(quanti);
      giornataNonArrivata = false;
      adesso = new Date();
    } catch {
      /* la giornata è un di più: il tornello funziona anche senza */
      giornataNonArrivata = !giornata;
    }
  }

  async function leggi(grezzo: string) {
    const c = normalizzaCodice(grezzo);
    if (!codiceValido(c)) {
      errore = 'Codice non valido.';
      return;
    }
    errore = '';
    inCorso = true;
    try {
      esito = await api.passa(c, lato);
      scelto = esito.passaggioId;
      if (navigator.vibrate) navigator.vibrate(esito.verde ? 60 : [80, 60, 80]);
      caricaGiornata();
    } catch (e) {
      errore = messaggioErrore(e, 'Non riesco a controllare il braccialetto.');
    } finally {
      inCorso = false;
      codice = '';
      await tick();
      if (schermo.larga) campo?.focus();
    }
  }

  /** Riapre l'esito di un passaggio della giornata (dai passaggi, dalla linea, dai «da sistemare»). */
  function apri(p: Passaggio) {
    esito = esitoDi(p);
    scelto = p.id;
  }
  async function apriId(id: string) {
    const trova = () => giornata?.passaggi.find((p) => p.id === id);
    let p = trova();
    if (!p && giornata) {
      const d = giornata.daSistemare.find((x) => x.passaggioId === id);
      if (d) {
        esito = { passaggioId: id, istante: d.istante, codice: d.codice, verso: 'ENTRATA', verde: false, persona: d.persona, statoBraccialetto: null, goldenPass: false, motivi: d.motivi, carnet: null };
        scelto = id;
        return;
      }
      quanti = 200; // più indietro nella giornata
      await caricaGiornata();
      p = trova();
    }
    if (p) apri(p);
  }

  // I braccialetti letti dal telefono abbinato arrivano qui come da un lettore da scrivania
  onMount(() => lettoreTelefono.ascolta((c) => leggi(c)));

  async function avviaNfc() {
    errore = '';
    fermaNfc = new AbortController();
    try {
      await leggiConNfc((c) => leggi(c), fermaNfc.signal);
      nfcAttivo = true;
    } catch (e) {
      nfcAttivo = false;
      errore = e instanceof DOMException && e.name === 'NotAllowedError'
        ? "Permesso NFC negato: consentilo nelle impostazioni del sito."
        : "Non riesco ad avviare l'NFC. Controlla che sia acceso.";
    }
  }

  function fermaLettura() {
    fermaNfc?.abort();
    fermaNfc = null;
    nfcAttivo = false;
  }

  onMount(() => {
    caricaGiornata();
    if (schermo.larga) campo?.focus();
    // la giornata si aggiorna da sola: altre postazioni leggono braccialetti, la segreteria sistema
    const t = setInterval(caricaGiornata, 30_000);
    return () => clearInterval(t);
  });
  onDestroy(fermaLettura);

  const href = (personaId: string | undefined) => (vedeSchede && personaId ? (soloEssenziale ? `#/clienti/${personaId}/essenziale` : `#/clienti/${personaId}`) : null);
  const conti = $derived(giornata?.conteggi);
</script>

<div class="banco" class:largo={schermo.larga}>
  <BarraPagina titolo="Tornello" />
  <form class="card lettore" onsubmit={(e) => { e.preventDefault(); leggi(codice); }}>
    <div class="seg lati" style:--n={2} use:impila role="group" aria-label="Lato del tornello">
      <button type="button" aria-pressed={lato === 'ENTRATA'} onclick={() => cambiaLato('ENTRATA')}>Entrata</button>
      <button type="button" aria-pressed={lato === 'USCITA'} onclick={() => cambiaLato('USCITA')}>Uscita</button>
    </div>
    {#if nfc}
      {#if nfcAttivo}
        <div class="nfc on" role="status"><span class="onda" aria-hidden="true"></span>Avvicina il braccialetto al telefono</div>
        <button type="button" class="btn btn-secondary" onclick={fermaLettura}>Ferma la lettura</button>
      {:else}
        <button type="button" class="btn btn-accent grande" onclick={avviaNfc}>Leggi i braccialetti con NFC</button>
      {/if}
    {:else if !schermo.larga || /Android/i.test(navigator.userAgent)}
      <p class="muted small nomargin riga-fum">NFC non disponibile. <Fumetto tema="l'NFC">{motivoNfcAssente()}</Fumetto></p>
    {/if}
    <div class="campo-codice">
      <Icona nome="braccialetto" />
      <input class="inp m grow" bind:this={campo} bind:value={codice} autocomplete="off" autocapitalize="characters" spellcheck="false"
             placeholder={schermo.larga ? 'Passa il braccialetto o scrivi il codice' : schermo.stretta ? 'Codice' : 'Codice del braccialetto'} aria-label="Codice del braccialetto" />
      <button class="btn btn-primary invia-codice" disabled={inCorso || !codice.trim()}>Controlla il codice</button>
    </div>
    {#if !nfc}<LettoreTelefonoPc />{/if}
    {#if errore}<div class="msg-lettore"><MessaggioBlocco testo={errore} /></div>{/if}
  </form>
  {#if giornata && schermo.larga}
    <section class="blocco">
      <div class="blocco-testa">
        <h2 class="lbl titolo-linea">La giornata · {conti?.entrati} entrati · {conti?.fermati} rossi
          <Azione icona={lineaAperta ? 'occhio' : 'occhio-no'} etichetta={lineaAperta ? 'Nascondi la linea della giornata' : 'Mostra la linea della giornata'}
                  onclick={() => (lineaAperta = !lineaAperta)} /></h2>
        {#if lineaAperta && conti?.fermati}<span class="muted small riga-fum">Tocca un segno rosso <Fumetto tema="i segni rossi">Un clic su un segno rosso della linea ne riapre l'esito.</Fumetto></span>{/if}
      </div>
      {#if lineaAperta}<LineaGiornata linea={giornata.linea} {adesso} onapri={apriId} />{/if}
    </section>
  {/if}

  <div class="colonne">
    <div class="sx">
      {#if esito}
        <EsitoTornelloView {esito} schedaHref={href(esito.persona?.id)} />
        {#if esito.persona && vedeSchede}
          <RiepilogoCliente personaId={esito.persona.id} turni={giornata?.turni[esito.persona.id] ?? []} />
          <div class="qd-riga">
            <button type="button" class="btn btn-secondary btn-sm" onclick={() => (drawerAperto = true)}>
              <Icona nome="occhio" />Anteprima rapida nel pannello
            </button>
          </div>
        {/if}
        <p class="muted small nomargin riga-fum">Letto alle {oraDi(esito.istante)}.
          <Fumetto tema="l'ultimo letto">Resta l'ultimo letto finché non ne passa un altro; un clic su un passaggio ne riapre l'esito.</Fumetto></p>
      {:else}
        <div class="attesa card">
          <Icona nome="telefono" />
          <span>In attesa di un braccialetto</span>
        </div>
      {/if}

      {#if giornata}
        <section class="blocco">
          <div class="blocco-testa">
            <div class="titolo-fum"><h2 class="lbl">Da sistemare · {giornata.daSistemare.length ? `${nQuanti(giornata.daSistemare.length, 'rimasto', 'rimasti')} fuori` : 'nessuno'}</h2>
              <Fumetto tema="i da sistemare">Chi prende un rosso compare qui finché non ripassa in verde.</Fumetto></div>
            <SceltaVista opzioni={VISTE_SISTEMARE} bind:valore={() => vistaSistemare, (v) => (vistaSistemare = v as VistaSistemare)} etichetta="Come mostrare i da sistemare" preferenza="tornello.sistemare" />
          </div>
          <DaSistemare fuori={giornata.daSistemare} sistemati={giornata.sistemati} vista={vistaSistemare} {scelto} {adesso} onapri={apriId} schede={vedeSchede} />
        </section>
      {/if}
    </div>

    <aside class="dx">
      {#if conti}
        <div class="riep-cont"><div class="riep riep-t">
          <div class="tile"><span class="lbl" use:adattaCifra>Entrati oggi</span><span class="v">{conti.entrati}</span><span class="n" use:adattaCifra>{conti.conCarnet ? `di cui ${conti.conCarnet} col carnet` : 'persone diverse'}</span></div>
          <div class="tile"><span class="lbl" use:adattaCifra>Dentro ora</span><span class="v">{conti.dentro ?? '–'}</span><span class="n" use:adattaCifra>{conti.dentro == null ? 'uscita non registrata' : 'entrati e non usciti'}</span></div>
          <div class="tile" class:t-warn={giornata!.daSistemare.length > 0}><span class="lbl" use:adattaCifra>Da sistemare</span><span class="v">{giornata!.daSistemare.length}</span><span class="n" use:adattaCifra>rimasti fuori oggi</span></div>
        </div></div>
      {/if}
      <section class="blocco">
        <div class="blocco-testa">
          <h2 class="lbl">Passaggi di oggi</h2>
          <span class="comandi-s">
            <SceltaVista opzioni={VISTE_PASSAGGI} bind:valore={() => vistaPassaggi, (v) => (vistaPassaggi = v as VistaPassaggi)} etichetta="Come mostrare i passaggi di oggi" preferenza="tornello.passaggi" />
            <Azione icona="aggiorna" etichetta="Aggiorna i passaggi" onclick={caricaGiornata} />
          </span>
        </div>
        {#if giornata}
          <PassaggiOggi {giornata} vista={vistaPassaggi} {scelto} {adesso} onapri={apri}
                        altri={giornata.passaggi.length >= quanti && quanti < 200 ? () => { quanti = 200; caricaGiornata(); } : null} />
        {:else}
          <div class="card"><StatoVuoto testo="Non riesco a caricare i passaggi." caricamento={!giornataNonArrivata} /></div>
        {/if}
      </section>
    </aside>
  </div>
</div>

{#if drawerAperto && esito?.persona && vedeSchede}
  <QuickDrawerCliente
    personaId={esito.persona.id}
    nome={`${esito.persona.nome} ${esito.persona.cognome}`}
    {esito}
    turni={giornata?.turni[esito.persona.id] ?? []}
    chiudi={() => (drawerAperto = false)}
  />
{/if}

<style>
  .qd-riga { display: flex; justify-content: flex-start; }
  .banco { display: flex; flex-direction: column; gap: var(--space-16); }
  .lettore { display: flex; flex-direction: column; gap: var(--space-12); padding: var(--space-14) var(--space-16); }
  .largo .lettore { flex-direction: row; align-items: center; flex-wrap: wrap; }
  .lati { min-width: 200px; }
  /* con `use:impila` le due voci riempiono la riga; se non ci stanno, `data-impilato` le mette una sotto l'altra */
  .lati:not([data-impilato]) { grid-template-columns: repeat(2, minmax(var(--col, 0px), 1fr)); }
  .campo-codice { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-10); min-width: 0; }
  .largo .campo-codice { flex: 1 1 320px; }
  .campo-codice .inp { flex: 1 1 0; min-width: 0; }
  /* sul telefono il campo prende tutta la riga e «Controlla il codice» va sotto, largo quanto la riga */
  @media (max-width: 479px) { .campo-codice .invia-codice { flex: 1 1 100%; } }
  .campo-codice > :global(.ic) { color: var(--muted); flex-shrink: 0; }
  .campo-codice .inp { font-size: var(--text-lg); letter-spacing: 0.04em; }
  .grande { min-height: 56px; font-size: var(--text-lg); }
  .nfc { display: flex; align-items: center; gap: var(--space-10); font-weight: 600; color: var(--cloro-ink); background: var(--cloro-soft);
    padding: var(--space-12) var(--space-14); border-radius: var(--radius-md); }
  .onda { width: 14px; height: 14px; border-radius: 50%; background: var(--cloro); animation: pulsa 1.4s ease-out infinite; }
  @keyframes pulsa { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--cloro) 60%, transparent); } 100% { box-shadow: 0 0 0 14px transparent; } }
  @media (prefers-reduced-motion: reduce) { .onda { animation: none; } }

  .blocco { display: flex; flex-direction: column; gap: var(--space-8); }
  .blocco-testa { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); min-height: 36px; flex-wrap: wrap; row-gap: var(--space-4); }
  .blocco-testa h2 { margin: 0; }
  .comandi-s { display: inline-flex; align-items: center; gap: var(--space-4); min-width: 0; }
  .blocco-testa h2 { white-space: nowrap; }
  .titolo-linea { display: flex; align-items: center; gap: var(--space-6); }

  .colonne { display: flex; flex-direction: column; gap: var(--space-20); }
  .largo .colonne { display: grid; grid-template-columns: minmax(0, 7fr) minmax(340px, 5fr); align-items: start; gap: var(--space-20); }
  .sx, .dx { display: flex; flex-direction: column; gap: var(--space-14); min-width: 0; }
  /* il posto fermo dove compare l'esito: resta grande (160px) apposta, ma con lo sfondo tenue dei riquadri comuni, senza tratteggio */
  .attesa { display: flex; align-items: center; justify-content: center; gap: var(--space-10); min-height: 160px; color: var(--muted); background: var(--surface-sunken); }
  .attesa :global(.ic) { width: 26px; height: 26px; }
  .msg-lettore { flex: 1 1 100%; min-width: 0; }
  .riga-fum { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
  .titolo-fum { display: flex; align-items: center; gap: var(--space-6); min-width: 0; }

  /* tre riquadri comuni in fila; sul telefono tre righe: etichetta e nota a sinistra, la cifra a destra */
  .riep-t { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-8); }
  .riep-t .tile { padding-inline: var(--space-12); }
  /* la colonna di destra, a 1024–1279 px, è larga 340: tre riquadri in fila lascerebbero 82 px alle etichette, che finirebbero nei
     puntini. Sotto i 400 px di colonna due per riga e il terzo (che può essere «Da sistemare» in ambra) largo quanto la riga. */
  .riep-cont { container-type: inline-size; }
  @container (min-width: 200px) and (max-width: 399px) {
    .riep-t { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .riep-t .tile:last-child { grid-column: 1 / -1; }
  }
  @media (max-width: 640px) {
    .riep-t { grid-template-columns: minmax(0, 1fr); }
    .riep-t .tile { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--space-12); align-items: center; padding: var(--space-8) var(--space-14); }
    .riep-t .tile .lbl, .riep-t .tile .n { grid-column: 1; }
    .riep-t .tile .v { grid-column: 2; grid-row: 1 / span 2; }
  }
</style>
