<script lang="ts">
  import Azione from './Azione.svelte';
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import { api } from '../lib/api';
  import { oraDi } from '../lib/date';
  import { nelProgramma } from '../lib/dispositivi';
  import { indirizzoPerTelefono, lettoreTelefono as l } from '../lib/lettore.svelte';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * I lettori di questo PC (ADR 0017, 0025, 0037): un'etichetta che dice com'è il lettore e, aperta, l'elenco — il
   * lettore da scrivania (PC/SC nel programma Windows e cattura tastiera globale opzionale), il telefono Android come
   * lettore (con il QR e il codice di 6 cifre) e, se i crediti di phon e docce stanno sul braccialetto, il lettore
   * della memoria. Tutti i codici letti vanno alla pagina che li sta ascoltando.
   */
  let { compatto = false }: { compatto?: boolean } = $props();

  let aperto = $state(false);
  let qr = $state('');
  let adesso = $state(Date.now());
  let sulBraccialetto = $state(false);
  const inProgramma = $derived(nelProgramma());
  // Lo stato dei crediti lo vede solo chi ha uno di questi permessi (gli stessi che chiede il server): senza, non si chiede
  if (sessione.puo('IMPOSTAZIONI', 'BORSELLINO', 'CLIENTI'))
    api.statoCreditiBraccialetto().then((s) => (sulBraccialetto = s.sulBraccialetto)).catch(() => {});

  const indirizzo = $derived(indirizzoPerTelefono());
  const link = $derived(l.abbinamento ? `${indirizzo.url}/#/lettore/${l.abbinamento.token}` : '');
  const collegato = $derived(adesso > 0 && l.collegato);
  const inAttesa = $derived(!!l.abbinamento && !collegato);
  const lettoriPcsc = $derived(l.scrivania?.lettori ?? []);
  const scrivaniaAttiva = $derived(inProgramma && l.scrivaniaAttiva);
  const scrivaniaCollegata = $derived(inProgramma && l.scrivaniaCollegata);
  let mostraQr = $state(true);
  let chip = $state<HTMLButtonElement>();

  /** Esc chiude il pannello e il fuoco torna al pulsante «Lettori». */
  function tasto(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !aperto) return;
    aperto = false;
    chip?.focus();
  }

  $effect(() => {
    if (inProgramma) void l.inizializzaScrivania();
  });

  $effect(() => {
    if (!link) return void (qr = '');
    // la libreria del QR si scarica solo quando serve
    import('qrcode').then((m) => m.default.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })).then((s) => (qr = s)).catch(() => (qr = ''));
  });
  // lo stato «collegato» dipende dal tempo che passa
  $effect(() => {
    const t = setInterval(() => (adesso = Date.now()), 5000);
    return () => clearInterval(t);
  });
  // appena il telefono si collega il QR si chiude (si riapre a mano)
  $effect(() => {
    if (collegato) mostraQr = false;
  });

  async function collega() {
    aperto = true;
    mostraQr = true;
    if (!l.abbinamento) await l.abbina();
  }

  const codice = $derived(l.abbinamento ? `${l.abbinamento.codice.slice(0, 3)} ${l.abbinamento.codice.slice(3)}` : '');
  const chipOk = $derived(scrivaniaCollegata || collegato || l.catturaTastiera);
  const chipAttesa = $derived(!chipOk && (scrivaniaAttiva || inAttesa));
  const riassunto = $derived(
    scrivaniaCollegata && collegato
      ? 'Lettori collegati'
      : scrivaniaCollegata
        ? 'Lettore collegato'
        : collegato
          ? 'Telefono collegato'
          : scrivaniaAttiva
            ? 'In attesa del lettore…'
            : inAttesa
              ? 'In attesa del telefono…'
              : l.catturaTastiera
                ? 'Lettore tastiera attivo'
                : 'Lettori',
  );
</script>

<svelte:window onkeydown={tasto} />

<div class="lettori-pc" class:compatto>
  <button type="button" bind:this={chip} class="chip-l" class:ok={chipOk} class:attesa={chipAttesa} aria-expanded={aperto} onclick={() => (aperto = !aperto)}>
    <i></i>{riassunto}<Icona nome={aperto ? 'su' : 'giu'} />
  </button>

  {#if aperto}
    <section class="card pannello-l" aria-label="I lettori di questo PC">
      <div class="riga-l">
        <span class="ico-l"><Icona nome="nfc" /></span>
        <span class="t"><b>Lettore da scrivania</b>
          <span class="corta"><span class="t-c">
            {#if inProgramma}
              {#if scrivaniaCollegata}
                Attivo su {l.scrivania?.lettore}{#if l.scrivaniaUltimo} · ultimo letto <span class="m">{l.scrivaniaUltimo.codice}</span> alle {oraDi(new Date(l.scrivaniaUltimo.quando).toISOString())}{/if}
              {:else if scrivaniaAttiva}
                In ascolto · collega un lettore NFC alla porta USB
              {:else if lettoriPcsc.length === 1}
                {lettoriPcsc[0]} · fermo
              {:else if lettoriPcsc.length > 1}
                {lettoriPcsc.length} lettori USB rilevati · fermo
              {:else}
                Nessun lettore NFC USB rilevato
              {/if}
            {:else}
              Il lettore USB accanto alla cassa{#if l.scrivaniaUltimo} · ultimo letto <span class="m">{l.scrivaniaUltimo.codice}</span> alle {oraDi(new Date(l.scrivaniaUltimo.quando).toISOString())}{/if}
            {/if}
          </span>
          <Fumetto tema="il lettore da scrivania">
            {#if inProgramma}
              I lettori USB Smart Card (PC/SC) leggono i braccialetti anche senza cursore nei campi. I lettori che emulano la tastiera funzionano nei campi di testo oppure con l'interruttore qui sotto.
            {:else}
              Si passa il braccialetto e il codice compare nel campo, come scritto dalla tastiera.
            {/if}
          </Fumetto></span>
        </span>
        {#if inProgramma}
          <span class="azioni-l">
            <Azione cornice icona="aggiorna" etichetta="Aggiorna i lettori collegati" onclick={() => l.aggiornaLettoriScrivania()} />
            {#if scrivaniaAttiva}
              <button type="button" class="btn btn-danger btn-sm" onclick={() => l.fermaScrivania()}>Ferma</button>
            {:else}
              <button type="button" class="btn btn-secondary btn-sm" onclick={() => l.attivaScrivania()}>Attiva</button>
            {/if}
          </span>
        {/if}
      </div>

      {#if inProgramma}
        <div class="opzioni-s">
          {#if lettoriPcsc.length > 1}
            <label class="field campo-l">
              <span class="lbl">Lettore USB</span>
              <select
                class="inp"
                value={l.lettoreScelto || lettoriPcsc[0]}
                onchange={(e) => l.impostaLettoreScelto(e.currentTarget.value)}
              >
                {#each lettoriPcsc as nome (nome)}
                  <option value={nome}>{nome}</option>
                {/each}
              </select>
            </label>
          {/if}
          <div class="campo-ordine">
            <span class="lbl">Ordine dei byte</span>
            <div class="seg" style="--n: 2" role="group" aria-label="Ordine dei byte del lettore NFC">
              <button type="button" aria-pressed={l.ordineByte === 'standard'} onclick={() => l.impostaOrdineByte('standard')}>Standard</button>
              <button type="button" aria-pressed={l.ordineByte === 'invertito'} onclick={() => l.impostaOrdineByte('invertito')}>Invertito</button>
            </div>
          </div>
        </div>
        {#if l.scrivaniaErrore}<div class="riga-e"><MessaggioBlocco testo={l.scrivaniaErrore} /></div>{/if}
      {/if}

      <div class="riga-l riga-t">
        <span class="t"><b>Cattura tastiera fuori dai campi</b>
          <span class="corta"><span class="t-c">{l.catturaTastiera ? 'Attiva per i lettori USB a tastiera' : 'Spenta · legge solo dentro i campi'}</span>
            <Fumetto tema="la cattura tastiera">Per i lettori USB che scrivono come una tastiera: riconosce le letture rapide seguite da Invio anche quando il cursore è fuori dai campi di testo, senza disturbare chi scrive a mano.</Fumetto></span></span>
        <button
          type="button"
          role="switch"
          class="switch"
          aria-checked={l.catturaTastiera}
          aria-label="Cattura tastiera fuori dai campi"
          onclick={() => l.impostaCatturaTastiera(!l.catturaTastiera)}
        ><span></span></button>
      </div>

      <div class="riga-l">
        <span class="ico-l"><Icona nome="telefono" /></span>
        <span class="t"><b>Telefono come lettore</b>
          <span class="corta"><span class="t-c">{#if collegato}Collegato{#if l.ultimo} · ultimo letto <span class="m">{l.ultimo.codice}</span> alle {oraDi(new Date(l.ultimo.quando).toISOString())}{/if}
            {:else if inAttesa}Inquadra il QR con il telefono
            {:else}Un telefono Android con NFC{/if}</span>
            {#if !collegato && !inAttesa}<Fumetto tema="il telefono come lettore">Legge i braccialetti e li manda qui, se il lettore da scrivania non c'è. I codici vanno nel foglio «Assegna un braccialetto…».</Fumetto>{/if}</span></span>
        {#if !l.abbinamento}
          <button type="button" class="btn btn-secondary btn-sm" onclick={collega}>Collega un telefono</button>
        {:else}
          <span class="azioni-l">
            {#if collegato}<button type="button" class="btn btn-secondary btn-sm" aria-pressed={mostraQr} onclick={() => (mostraQr = !mostraQr)}>{mostraQr ? 'Nascondi il QR' : 'Mostra il QR'}</button>{/if}
            <button type="button" class="btn btn-danger btn-sm" onclick={() => l.scollega()}>Scollega il telefono</button>
          </span>
        {/if}
      </div>

      {#if l.abbinamento && mostraQr}
        <div class="abbina">
          {#if qr}<div class="qr" role="img" aria-label="QR da inquadrare con il telefono">{@html qr}</div>{/if}
          <div class="passi-c">
            <ol class="passi small">
              <li>Sul telefono Android apri la fotocamera e <strong>inquadra il QR</strong>.</li>
              <li>Oppure in Chrome apri <span class="m">{indirizzo.url}/#/lettore</span> e scrivi il codice.</li>
              <li>Sul telefono tocca <strong>Inizia a leggere</strong> e appoggia i braccialetti.</li>
            </ol>
            <span class="codice-c"><span class="lbl">Codice</span><span class="codice-g m">{codice}</span></span>
            {#if !collegato}<span class="attesa-t" role="status"><i></i>In attesa del telefono…</span>{/if}
            {#if indirizzo.localhost}
              <p class="hint nomargin titolo-c"><span>Il telefono non raggiunge «localhost».</span>
                <Fumetto tema="localhost">Questo PC è aperto su «localhost»: apri il gestionale dall'indirizzo di rete del PC.</Fumetto></p>
            {:else if indirizzo.sviluppo}
              <p class="muted small nomargin titolo-c"><span>Solo per lo sviluppo.</span>
                <Fumetto tema="il telefono in sviluppo">Perché il telefono raggiunga il PC, il frontend va avviato con «npm run dev:telefono» e in Chrome sul telefono l'indirizzo va segnato come sicuro (vedi README).</Fumetto></p>
            {/if}
          </div>
        </div>
      {/if}
      {#if l.errore}<div class="riga-e"><MessaggioBlocco testo={l.errore} /></div>{/if}

      {#if sulBraccialetto}
        <div class="riga-l">
          <span class="ico-l spento"><Icona nome="braccialetto" /></span>
          <span class="t"><b>Lettore della memoria del braccialetto</b><span class="corta"><span class="t-c">Per scrivere i crediti sul braccialetto</span>
            <Fumetto tema="il lettore della memoria">Serve per i crediti di phon e docce. Si collega quando sapremo che chip sono e come sono scritti i crediti.</Fumetto></span></span>
          <span class="pill">Non ancora collegato</span>
        </div>
      {/if}
    </section>
  {/if}
</div>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
  /* l'etichetta sta nella riga di chi la usa; il pannello va a capo, largo quanto la riga */
  .lettori-pc { display: contents; }
  .chip-l { display: inline-flex; align-items: center; gap: var(--space-8); min-height: 44px; padding: 0 var(--space-14); border-radius: var(--radius-pill); border: 1px solid var(--line);
    background: var(--surface); font: inherit; font-size: var(--text-md); font-weight: 600; color: var(--ink); cursor: pointer; white-space: nowrap; align-self: flex-start; }
  .chip-l :global(.ic) { width: 16px; height: 16px; color: var(--muted); }
  .chip-l i { width: 9px; height: 9px; border-radius: 50%; background: var(--line-strong); }
  .chip-l.ok i { background: var(--passa); box-shadow: 0 0 0 3px var(--passa-bg); }
  .chip-l.attesa i { background: var(--warn); }
  .chip-l[aria-expanded='true'] { border-color: var(--cloro); box-shadow: 0 0 0 3px var(--cloro-soft); }
  .pannello-l { flex-basis: 100%; width: 100%; padding: 0; overflow: hidden; display: flex; flex-direction: column; }
  .riga-l { display: flex; align-items: center; gap: var(--space-14); padding: var(--space-14) var(--space-16); border-top: 1px solid var(--line-soft); flex-wrap: wrap; }
  .riga-l:first-child { border-top: none; }
  .riga-t { background: var(--carta); padding-left: calc(var(--space-16) + 54px); }
  @media (max-width: 520px) { .riga-t { padding-left: var(--space-16); } }
  .opzioni-s { display: flex; align-items: flex-end; gap: var(--space-16); flex-wrap: wrap; padding: var(--space-12) var(--space-16) var(--space-14) calc(var(--space-16) + 54px); border-top: 1px solid var(--line-soft); background: var(--carta); }
  @media (max-width: 520px) { .opzioni-s { padding-left: var(--space-16); } }
  .campo-l { flex: 1 1 220px; min-width: 0; }
  .campo-ordine { display: flex; flex-direction: column; gap: var(--space-6); }
  .ico-l { width: 40px; height: 40px; border-radius: var(--radius-sm); display: grid; place-items: center; background: var(--cloro-soft); color: var(--cloro-ink); flex-shrink: 0; }
  .ico-l.spento { background: var(--surface-sunken); color: var(--muted); }
  .t { flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .t b { font-size: var(--text-base); }
  .t > span { font-size: var(--text-sm); color: var(--muted); }
  .azioni-l { display: flex; align-items: center; gap: var(--space-6); flex-wrap: wrap; }
  .abbina { display: flex; gap: var(--space-20); align-items: center; flex-wrap: wrap; padding: var(--space-16) var(--space-20); border-top: 1px solid var(--line-soft); background: var(--carta); }
  .qr { width: 176px; height: 176px; background: var(--qr-bg); padding: 8px; border-radius: var(--radius-md); border: 1px solid var(--line); flex-shrink: 0; box-sizing: border-box; }
  .qr :global(svg) { width: 100%; height: 100%; display: block; }
  .passi-c { flex: 1 1 260px; display: flex; flex-direction: column; gap: var(--space-12); }
  .passi { margin: 0; padding-left: 1.2em; display: flex; flex-direction: column; gap: var(--space-6); }
  .codice-c { display: flex; flex-direction: column; gap: var(--space-4); }
  .codice-g { font-size: var(--text-4xl); font-weight: 500; letter-spacing: 0.08em; line-height: 1; }
  .attesa-t { display: inline-flex; align-items: center; gap: var(--space-8); color: var(--muted); font-size: var(--text-md); font-weight: 600; }
  .attesa-t i { width: 10px; height: 10px; border-radius: 50%; background: var(--warn); animation: lampeggia 1.4s ease-in-out infinite; }
  @keyframes lampeggia { 50% { opacity: 0.3; } }
  @media (prefers-reduced-motion: reduce) { .attesa-t i { animation: none; } }
  .riga-e { margin: 0 var(--space-16) var(--space-14); }
  .corta { display: flex; align-items: center; gap: var(--space-4); }
</style>
