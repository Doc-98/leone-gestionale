<script lang="ts">
  import Fumetto from '../Fumetto.svelte';
  import Icona from '../Icona.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import type { DaIncassare } from '../../lib/api';
  import { attesaLunga, giorniInAttesa, testoAttesa } from '../../lib/cassa';
  import { dataBreve } from '../../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';
  import { euroColonna } from '../../lib/numeri';

  /**
   * I pagamenti con un metodo «da incassare» (bonifici) non ancora arrivati: si segnano incassati quando arrivano sul conto.
   * In attesa da 3 giorni o più la riga è ambra (un avviso, mai rossa: il rosso è l'esito del tornello).
   */
  let { aperti, oggi, onincassa, messaggio = null }: {
    aperti: DaIncassare[]; oggi: string; onincassa: (x: DaIncassare) => void | Promise<unknown>;
    /** Il messaggio della pagina, se è per questa card («segnato incassato», errore): compare sotto il titolo */
    messaggio?: MessaggioPagina | null;
  } = $props();

  const PRIMI = 5;
  let tutti = $state(false);
  /** Il pagamento che si sta segnando: il suo pulsante dice «Segno…» e il resto dell'elenco resta com'è */
  let inCorso = $state<string | null>(null);
  async function segna(x: DaIncassare) {
    if (inCorso) return; // un secondo tocco mentre lavora non rifà la chiamata
    inCorso = x.id;
    try { await onincassa(x); } finally { inCorso = null; }
  }
  const mio = $derived(messaggioIn(messaggio, 'da-incassare'));
  const totale = $derived(aperti.reduce((t, x) => t + Math.round(x.importo * 100), 0) / 100);
</script>

<section class="blocco">
  <div class="testa"><h2 class="lbl">Da incassare{aperti.length ? ` · ${aperti.length}` : ''}</h2>
    <Fumetto tema="i pagamenti da incassare">Bonifici e simili registrati come «da incassare»: si segnano incassati quando i soldi sono sul conto. Dopo 3 giorni di attesa la riga diventa ambra.</Fumetto>
    <span class="grow"></span>
    {#if aperti.length}<span class="m tot">{euroColonna(totale)}</span>{/if}</div>
  {#if mio}<MessaggioBlocco testo={mio.testo} tipo={mio.tipo} chiave={mio} />{/if}
  {#if !aperti.length}
    <div class="card"><StatoVuoto testo="Niente da incassare." /></div>
  {:else}
  <ul class="lista">
    {#each tutti ? aperti : aperti.slice(0, PRIMI) as x (x.id)}
      {@const g = giorniInAttesa(oggi, x.data)}
      <li class="card" class:lunga={attesaLunga(g)}>
        <span class="riga"><strong class="grow">{x.pagante}</strong><span class="m imp">{euroColonna(x.importo)}</span></span>
        <span class="muted small">{x.metodo} del {dataBreve(x.data)}{x.riferimento ? ` · ${x.riferimento}` : ''}{x.per.length ? ` · ${x.per.join(' · ')}` : ''}</span>
        <span class="riga">
          <span class="quando">{testoAttesa(g)}</span><span class="grow"></span>
          <button class="btn btn-secondary btn-sm" disabled={inCorso !== null} onclick={() => segna(x)}><Icona nome="incassato" />{inCorso === x.id ? 'Segno…' : 'Segna incassato'}</button>
        </span>
      </li>
    {/each}
  </ul>
  {/if}
  {#if aperti.length > PRIMI}<button type="button" class="btn btn-quieto btn-sm sx" aria-expanded={tutti} onclick={() => (tutti = !tutti)}><Icona nome={tutti ? 'su' : 'giu'} />{tutti ? 'Mostra meno' : 'Mostra tutto'}</button>{/if}
</section>

<style>
  .blocco { display: flex; flex-direction: column; gap: var(--space-8); }
  .testa { display: flex; align-items: center; gap: var(--space-6); min-height: 28px; }
  .testa h2 { margin: 0; }
  .tot { font-weight: 700; color: var(--warn); font-size: var(--text-md); }
  .lista { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-8); }
  .lista .card { padding: var(--space-12) var(--space-14); display: flex; flex-direction: column; gap: var(--space-6); box-shadow: inset 4px 0 0 var(--line); }
  .lista .card.lunga { box-shadow: inset 4px 0 0 var(--warn); }
  .riga { display: flex; align-items: center; gap: var(--space-8); }
  .imp { font-weight: 700; }
  .quando { font-size: var(--text-xs); font-weight: 700; color: var(--muted); }
  .lunga .quando { color: var(--warn); }
</style>
