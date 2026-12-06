<script lang="ts">
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import Conferma from './Conferma.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import type { Occorrenza, SpazioPiano } from '../lib/api';
  import { testoPostiTenuti } from '../lib/campagne';
  import { giornoEsteso, ora } from '../lib/date';
  import { colore, etichettaSpazi, nomeCategoria, STATI } from '../lib/piano';

  let { occorrenza: o, spazi, gestore, vediIscritti = false, azioni }: {
    occorrenza: Occorrenza;
    spazi: SpazioPiano[];
    gestore: boolean;
    vediIscritti?: boolean;
    azioni: {
      iscritti: () => void;
      saltaOSposta: () => void;
      ripristina: () => void;
      modificaEvento: () => void;
      apriCorso: () => void;
    };
  } = $props();

  const lezione = $derived(o.tipo === 'LEZIONE');
  const modificata = $derived(!!o.eccezioneId);
</script>

<div class="dett {colore(o.categoria)}">
  <div class="testa">
    <span class="tag cat">{nomeCategoria(o)}</span>
    {#if STATI[o.stato]}<span class="pill warn">{STATI[o.stato]}</span>{/if}
  </div>
  <h3>{o.titolo}</h3>
  {#if o.dettaglio}<p class="muted nomargin">{o.dettaglio}</p>{/if}

  <dl>
    <dt>Quando</dt>
    <dd><span class="cap">{giornoEsteso(o.data)}</span> · <span class="m">{o.categoria === 'CHIUSURA' && ora(o.inizio) === '00:00' ? 'tutto il giorno' : `${ora(o.inizio)}–${ora(o.fine)}`}</span></dd>
    <dt>Dove</dt>
    <dd>{etichettaSpazi(o.spazi, spazi)}</dd>
    {#if o.istruttore}<dt>Istruttore</dt><dd>{o.istruttore.nome}</dd>{/if}
    {#if o.iscritti != null}<dt>Iscritti</dt><dd>{o.iscritti}{o.posti != null ? ` su ${o.posti} posti` : ''}{#if o.postiTenuti}{' · '}{testoPostiTenuti(o.postiTenuti)} <Fumetto tema="i posti tenuti">Posti tenuti dalle riconferme della campagna finché la famiglia risponde.</Fumetto>{/if}</dd>{/if}
    {#if o.nota}<dt>Nota</dt><dd>{o.nota}</dd>{/if}
  </dl>

  {#if o.conflitti.length}
    <!-- la sovrapposizione non è un errore: l'attività c'è, ma divide gli spazi con un'altra -->
    <MessaggioBlocco tipo="avviso" testo={`Si sovrappone: ${o.conflitti.join(', ')}.\nCosa fare: sposta o salta una delle ${o.conflitti.length > 1 ? 'attività' : 'due'}, se non è voluto.`} />
  {/if}

  {#if vediIscritti}
    <div class="azioni"><button class="btn btn-accent" onclick={azioni.iscritti}><Icona nome="persone" />Apri iscritti e presenze</button></div>
  {/if}
  {#if gestore}
    <div class="azioni">
      {#if lezione}
        {#if modificata}
          {#if o.stato === 'SALTATA'}
            <Conferma class="btn btn-secondary" tono="cloro" domanda="Si tiene?" onclick={azioni.ripristina}>Si tiene regolarmente</Conferma>
          {:else}
            <Conferma class="btn btn-secondary" domanda="Annulla?" onclick={azioni.ripristina}>Annulla lo spostamento</Conferma>
          {/if}
        {:else if o.stato === 'REGOLARE'}
          <button class="btn btn-secondary" onclick={azioni.saltaOSposta}><Icona nome="oggi" />Salta o sposta questa lezione…</button>
        {/if}
        <button class="btn btn-secondary" onclick={azioni.apriCorso}><Icona nome="corsi" />Apri il corso</button>
      {:else if o.stato !== 'ANNULLATO'}
        <button class="btn btn-secondary" onclick={azioni.modificaEvento}><Icona nome="matita" />Modifica o annulla l'evento…</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .dett { display: flex; flex-direction: column; gap: var(--space-8); }
  .testa { display: flex; gap: var(--space-6); flex-wrap: wrap; }
  .cat { background: var(--c-bg); color: var(--c-fg); }
  h3 { margin: 0; font-family: var(--font-display); font-size: var(--text-2xl); font-weight: 800; line-height: 1.15; }
  dl { display: grid; grid-template-columns: 96px 1fr; gap: var(--space-6) var(--space-12); margin: var(--space-4) 0 0; }
  dt { font-size: var(--text-xs); font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); padding-top: 2px; }
  dd { margin: 0; }
  .cap::first-letter { text-transform: uppercase; }
  .azioni { display: flex; flex-direction: column; gap: var(--space-8); margin-top: var(--space-8); }
</style>
