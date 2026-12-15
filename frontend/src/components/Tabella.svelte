<script lang="ts" module>
  import type { Snippet } from 'svelte';

  /** Una colonna di `Tabella`. */
  export interface ColonnaTabella<R> {
    /** Lo stesso `id` di una colonna dell'`Ordine`, se la colonna si ordina */
    id: string;
    titolo: string;
    /** Il titolo sulla scheda, se quello della tabella è troppo lungo per mezza riga («Aspetta» per «Aspetta · per corso») */
    breve?: string;
    /** Come si disegna il valore di questa colonna in una riga */
    cella: Snippet<[R]>;
    /** Il valore a destra (importi, cifre): vale nella tabella */
    allinea?: 'dx';
    /** Il nome della riga: in alto nella scheda, senza etichetta. Senza nessuna colonna `principale` è la prima. */
    principale?: boolean;
    /** Nella scheda il valore occupa tutte e due le colonne (un elenco, un testo lungo) */
    larga?: boolean;
    /** Solo nella tabella: la scheda non la mostra */
    soloTabella?: boolean;
    /** Solo nella scheda: la tabella non ha questa colonna (un «Importo» unico dove la tabella ha «Entrata» e «Uscita») */
    soloScheda?: boolean;
    /** Nella scheda il valore (con la sua etichetta) c'è solo se questa dà `true`: niente etichette con accanto il vuoto */
    mostraSe?: (r: R) => boolean;
    /** Una riga di spiegazione al passaggio del mouse sull'intestazione («Contanti entrati meno restituiti fino a questa riga») */
    suggerimento?: string;
    /** La larghezza della colonna nella tabella (`170px`, `30%`); senza, la decide il contenuto */
    larghezza?: string;
  }
</script>

<script lang="ts" generics="R">
  import Icona from './Icona.svelte';
  import StatoVuoto from './StatoVuoto.svelte';
  import type { Ordine } from '../lib/ordine.svelte';
  import { schermo } from '../lib/schermo.svelte';

  /**
   * Tabella larga che sul telefono diventa un elenco di schede (ADR 0034, design system «Tabelle e schede»).
   * - Da 768 px (`schermo.media`) è una tabella; sotto, ogni riga è una scheda: il nome (la colonna `principale`) in alto,
   *   gli altri valori sotto su due colonne, ciascuno con la sua etichetta (le colonne `larga` per ultime, a tutta riga).
   *   `schede={false}`: resta sempre una tabella (una tabella piccola dentro una card, come «Chi ha chiuso»), e con
   *   `cornice={false}` senza la card intorno. Le `azioni` della riga stanno in fondo alla riga
   *   nella tabella e in alto a destra nella scheda; `prima` (una casella di selezione) davanti a tutto; `sotto` è una
   *   riga a tutta larghezza sotto la riga (un messaggio, un dettaglio che si apre).
   * - Con un `ordine` che ha più di una colonna le intestazioni si toccano: è un `<button>` dentro il `th` (tocco da 44 px,
   *   focus, `aria-sort`), la freccia dice il verso e un secondo tocco lo inverte. Con le schede l'ordine si sceglie dal menu
   *   «Ordina per» (`MenuOrdina`) nella barra della pagina.
   * - Le righe arrivano già in ordine: la pagina le passa per `ordine.ordina()` (deve farlo prima di tagliare l'elenco).
   * - Senza righe, con `testoVuoto` o `vuoto` disegna lo stato vuoto (nella tabella resta l'intestazione).
   * Il Listino non lo usa: scorre di lato con la prima colonna ferma.
   */
  let {
    colonne, righe, chiave, etichetta, ordine, azioni, prima, sotto, haSotto, idRiga, scelta, attenuata, testoVuoto, vuoto, zebra = true, schede = true, cornice = true,
  }: {
    colonne: ColonnaTabella<R>[];
    righe: readonly R[];
    /** Un valore che non cambia mai per la stessa riga (l'id) */
    chiave: (r: R) => string;
    /** Il nome della tabella per lo screen reader («Persone in attesa») */
    etichetta: string;
    ordine?: Ordine<R>;
    azioni?: Snippet<[R]>;
    prima?: Snippet<[R]>;
    sotto?: Snippet<[R]>;
    /** Se la riga `sotto` c'è per questa riga (senza, c'è per tutte quando `sotto` è dato) */
    haSotto?: (r: R) => boolean;
    /** Mette `data-card` sulla riga (e la rende raggiungibile col fuoco da codice): per riportare il fuoco dove si è agito */
    idRiga?: (r: R) => string;
    /** La riga è scelta (selezionata con la casella) */
    scelta?: (r: R) => boolean;
    /** La riga è annullata o spenta: opacità 0,6 (il tag che lo dice lo mette la cella) */
    attenuata?: (r: R) => boolean;
    testoVuoto?: string;
    vuoto?: Snippet;
    /** Le righe pari con il fondo appena colorato (default sì) */
    zebra?: boolean;
    /** Sotto i 768 px le righe diventano schede (default sì) */
    schede?: boolean;
    /** La tabella dentro la sua card (default sì); senza, sta nel contenitore che la ospita */
    cornice?: boolean;
  } = $props();

  const ordinabile = $derived(!!ordine && ordine.colonne.length > 1);
  const siOrdina = (id: string) => ordinabile && !!ordine!.colonne.some((c) => c.id === id);
  /** Le colonne della tabella (senza quelle solo della scheda) */
  const dellaTabella = $derived(colonne.filter((c) => !c.soloScheda));
  const dellaScheda = $derived(colonne.filter((c) => !c.soloTabella));
  const principale = $derived(dellaScheda.find((c) => c.principale) ?? dellaScheda[0] ?? colonne[0]);
  /** Gli altri valori della scheda: quelli a mezza riga prima, poi quelli a tutta riga */
  const altre = $derived([...dellaScheda.filter((c) => c !== principale && !c.larga), ...dellaScheda.filter((c) => c !== principale && c.larga)]);
  const nColonne = $derived(dellaTabella.length + (prima ? 1 : 0) + (azioni ? 1 : 0));
  const conSotto = (r: R) => !!sotto && (haSotto ? haSotto(r) : true);
  const attributi = (r: R) => (idRiga ? { 'data-card': idRiga(r), tabindex: -1 } : {});
</script>

{#if schermo.media || !schede}
  <div class="tabella" class:card={cornice} class:piatta={!cornice}>
    <table aria-label={etichetta}>
      <thead>
        <tr>
          {#if prima}<th class="c-prima" scope="col"><span class="sr">Selezione</span></th>{/if}
          {#each dellaTabella as c (c.id)}
            <th scope="col" class:dx={c.allinea === 'dx'} style:width={c.larghezza} title={c.suggerimento} aria-sort={siOrdina(c.id) ? ordine!.ariaSort(c.id) : undefined}>
              {#if siOrdina(c.id)}
                <button type="button" class="ord lbl" class:attiva={ordine!.colonna === c.id} onclick={() => ordine!.tocca(c.id)}>
                  {c.titolo}{#if ordine!.colonna === c.id}<Icona nome={ordine!.verso === 'su' ? 'su' : 'giu'} />{/if}
                </button>
              {:else}
                <span class="lbl nw">{c.titolo}</span>
              {/if}
            </th>
          {/each}
          {#if azioni}<th class="c-azioni" scope="col"><span class="sr">Azioni</span></th>{/if}
        </tr>
      </thead>
      <!-- un <tbody> per riga: la riga e il suo «sotto» formano un blocco solo (il fuoco, il messaggio, la classe di riga) -->
      {#each righe as r, i (chiave(r))}
        <tbody class="riga" class:pari={zebra && i % 2 === 1} class:scelta={scelta?.(r)} class:attenuata={attenuata?.(r)} {...attributi(r)}>
          <tr>
            {#if prima}<td class="c-prima">{@render prima(r)}</td>{/if}
            {#each dellaTabella as c (c.id)}
              <td class:dx={c.allinea === 'dx'}>{@render c.cella(r)}</td>
            {/each}
            {#if azioni}<td class="c-azioni"><span class="azioni-t">{@render azioni(r)}</span></td>{/if}
          </tr>
          {#if conSotto(r)}
            <tr class="sotto"><td colspan={nColonne}>{@render sotto!(r)}</td></tr>
          {/if}
        </tbody>
      {:else}
        {#if testoVuoto || vuoto}
          <tbody class="vuoto">
            {#if vuoto}<tr><td colspan={nColonne}>{@render vuoto()}</td></tr>{:else}<StatoVuoto come="tr" colonne={nColonne} testo={testoVuoto!} />{/if}
          </tbody>
        {/if}
      {/each}
    </table>
  </div>
{:else if righe.length}
  <ul class="schede" aria-label={etichetta}>
    {#each righe as r, i (chiave(r))}
      <li class="riga scheda" class:scelta={scelta?.(r)} class:attenuata={attenuata?.(r)} {...attributi(r)}>
        <div class="testa-s">
          {#if prima}<span class="prima-s">{@render prima(r)}</span>{/if}
          <div class="nome-s">{@render principale.cella(r)}</div>
          {#if azioni}<span class="azioni-s">{@render azioni(r)}</span>{/if}
        </div>
        {#if altre.some((c) => !c.mostraSe || c.mostraSe(r))}
          <div class="valori">
            {#each altre as c (c.id)}
              {#if !c.mostraSe || c.mostraSe(r)}
                <div class="valore" class:larga={c.larga}>
                  <span class="lbl etichetta-s">{c.breve ?? c.titolo}</span>
                  <div class="cella-s">{@render c.cella(r)}</div>
                </div>
              {/if}
            {/each}
          </div>
        {/if}
        {#if conSotto(r)}<div class="sotto-s">{@render sotto!(r)}</div>{/if}
      </li>
    {/each}
  </ul>
{:else if testoVuoto || vuoto}
  <div class="card">{#if vuoto}{@render vuoto()}{:else}<StatoVuoto testo={testoVuoto!} />{/if}</div>
{/if}

<style>
  /* tabella, da 768 px */
  .tabella { padding: 0; overflow-x: auto; }
  /* senza card: dentro un riquadro che ha già il suo margine, la tabella parte dal bordo e usa il carattere piccolo */
  .piatta table { font-size: var(--text-sm); }
  .piatta th, .piatta td { padding-inline: var(--space-6); }
  .piatta th:first-child, .piatta td:first-child { padding-left: 0; }
  .piatta th:last-child, .piatta td:last-child { padding-right: 0; }
  .piatta td.dx { white-space: nowrap; }
  table { width: 100%; border-collapse: collapse; font-size: var(--text-md); }
  th { text-align: left; padding: 0 var(--space-12); border-bottom: 1px solid var(--line); vertical-align: middle; }
  th.dx, td.dx { text-align: right; }
  .nw { white-space: nowrap; display: inline-block; padding: var(--space-12) 0; }
  /* l'intestazione che si tocca: un pulsante da 44px, senza cornice, con la freccia accanto al nome */
  .ord { display: inline-flex; align-items: center; gap: var(--space-4); min-height: 44px; border: none; background: none; padding: 0; margin: 0;
    font-family: inherit; cursor: pointer; text-align: inherit; color: var(--muted); white-space: nowrap; }
  .ord.attiva { color: var(--ink); }
  .ord :global(.ic) { width: 14px; height: 14px; flex-shrink: 0; }
  th.dx .ord { flex-direction: row-reverse; }
  td { padding: var(--tab-pad-y) var(--space-12); border-top: 1px solid var(--line-soft); vertical-align: middle; }
  tbody.riga:first-of-type td { border-top: none; }
  th:first-child, td:first-child { padding-left: var(--space-16); }
  th:last-child, td:last-child { padding-right: var(--space-16); }
  .c-prima { width: 24px; }
  /* l'area di tocco è da 44px ma la riga non cresce: margini negativi, il quadro della casella resta da 20px */
  td.c-prima :global(.casella) { margin: calc(-1 * var(--space-10)); }
  .c-azioni { width: 1%; white-space: nowrap; }
  .azioni-t { display: flex; justify-content: flex-end; align-items: center; gap: var(--space-4); }
  tbody.riga:focus, .scheda:focus { outline: none; }
  tbody.pari td { background: color-mix(in srgb, var(--cloro) 7%, var(--surface)); }
  tbody.scelta td { background: var(--cloro-soft); }
  tbody.attenuata tr:not(.sotto) td { opacity: 0.6; }
  /* la riga «sotto» continua la sua: niente filo in mezzo */
  tr.sotto td { border-top: none; padding-top: 0; }
  tbody.vuoto td { padding: 0; border-top: none; }

  /* schede, sotto 768 px */
  .schede { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-8); }
  .scheda { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-md); padding: var(--space-12) var(--space-14); display: flex; flex-direction: column; gap: var(--space-8); min-width: 0; }
  .scheda.scelta { background: var(--cloro-soft); }
  .scheda.attenuata > :not(.sotto-s) { opacity: 0.6; }
  .testa-s { display: flex; align-items: center; gap: var(--space-12); min-width: 0; }
  .prima-s { flex: none; display: inline-flex; margin: calc(-1 * var(--space-10)) 0; }
  .nome-s { flex: 1 1 0; min-width: 0; font-weight: 700; }
  .azioni-s { flex: none; display: flex; align-items: center; gap: var(--space-4); margin: calc(-1 * var(--space-6)) 0; }
  .valori { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-8) var(--space-12); }
  .valore { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; }
  .valore.larga { grid-column: 1 / -1; }
  .etichetta-s { white-space: nowrap; overflow: hidden; }
  .cella-s { min-width: 0; font-size: var(--text-md); overflow-wrap: anywhere; }
  .sotto-s { min-width: 0; }
</style>
