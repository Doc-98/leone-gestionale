<script lang="ts">
  import Icona from '../Icona.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import type { Turno } from '../../lib/api';
  import { formatOre, giornoEsteso } from '../../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';
  import { quanti } from '../../lib/plurali';
  import { areaDi, attivo, caselleMese, conMe, modificabile, nomiCon, NOMI_AREA, orario, type Area } from '../../lib/turni';

  /**
   * Il mese (variante B del mockup): il calendario con una barretta colorata nei giorni di turno e le ore; toccando un
   * giorno compare il dettaglio, con il «Chiedi un cambio…» di ogni turno futuro. Il giorno scelto ha `.scelto` senza il
   * segno check (`.senza-segno`): nella cella stretta coprirebbe il numero.
   */
  let { mese, turni, staff, oggi, nota, onchiedi, onscegli, messaggio = null, caricamento = false }: {
    mese: string;
    turni: Turno[];
    staff: Turno[];
    oggi: string;
    nota: (t: Turno) => string | null;
    onchiedi: (t: Turno, dove: string) => void;
    /** Si è toccato un altro giorno */
    onscegli?: () => void;
    /** Il messaggio della pagina, se è per la card di un turno di questo giorno */
    messaggio?: MessaggioPagina | null;
    caricamento?: boolean;
  } = $props();

  let scelto = $state<string | null>(null);
  const caselle = $derived(caselleMese(mese));
  const delGiorno = (g: string) => turni.filter((t) => t.data === g && attivo(t));
  // il giorno scelto: quello toccato, altrimenti oggi se è nel mese, altrimenti il primo con un turno
  const giorno = $derived(scelto && scelto.slice(0, 7) === mese ? scelto
    : oggi.slice(0, 7) === mese ? oggi : (turni.filter(attivo).map((t) => t.data).sort()[0] ?? `${mese}-01`));
  const delScelto = $derived(delGiorno(giorno).sort((a, b) => a.inizio.localeCompare(b.inizio)));
  const aree: Area[] = ['m', 'f', 'p', 'a', 'x'];
</script>

<div class="card calendario">
  <div class="intest">{#each ['L', 'M', 'M', 'G', 'V', 'S', 'D'] as l, i (i)}<span class="lbl">{l}</span>{/each}</div>
  <div class="griglia">
    {#each caselle as g, i (g ?? `v${i}`)}
      {#if g}
        {@const suoi = delGiorno(g)}
        <button type="button" class="cella ar-{suoi[0] ? areaDi(suoi[0].postazione) : 'x'}" class:oggi={g === oggi} class:scelto={g === giorno} class:senza-segno={g === giorno}
          class:passato={g < oggi} class:vuoto={!suoi.length} aria-pressed={g === giorno} onclick={() => { scelto = g; onscegli?.(); }}
          aria-label={`${giornoEsteso(g)}${suoi.length ? `, ${quanti(suoi.length, 'turno', 'turni')}` : ', libero'}`}>
          <span class="n">{Number(g.slice(8))}</span><span class="b"></span>
          <span class="h">{suoi.length ? `${formatOre(suoi.reduce((s, t) => s + Number(t.ore), 0))} h` : ''}</span>
        </button>
      {:else}
        <span></span>
      {/if}
    {/each}
  </div>
  <div class="legenda">
    {#each aree as a (a)}<span class="ar-{a}"><span class="segno-area"></span>{NOMI_AREA[a]}</span>{/each}
  </div>
</div>

<section class="giorno">
  <h2 class="titolo-card">{giornoEsteso(giorno)}{giorno === oggi ? ' · oggi' : ''}</h2>
  {#each delScelto as t (t.id)}
    {@const con = conMe(t, staff)}
    {@const n = nota(t)}
    {@const dove = `turno:${t.id}`}
    {@const mio = messaggioIn(messaggio, dove)}
    <div class="card dett ar-{areaDi(t.postazione)}" class:passato={t.data < oggi}>
      <span class="sopra"><span class="m orario">{orario(t)}</span><span class="muted">{formatOre(Number(t.ore))} h</span></span>
      <span class="dove"><span class="segno-area"></span><b>{t.postazione}</b></span>
      <span class="muted small">{nomiCon(con)}</span>
      {#if n}<span class="nota">{n}</span>{/if}
      {#if mio}<MessaggioBlocco testo={mio.testo} tipo={mio.tipo} chiave={mio} />{/if}
      {#if modificabile(t, oggi)}
        <button type="button" class="btn btn-secondary btn-sm sx" aria-haspopup="dialog" aria-label={`Chiedi un cambio · ${giornoEsteso(t.data)}, ${orario(t)}`} onclick={() => onchiedi(t, dove)}><Icona nome="scambio" />Chiedi un cambio…</button>
      {/if}
    </div>
  {:else}
    <div class="card vuoto"><StatoVuoto {caricamento} testo="Nessun turno." /></div>
  {/each}
</section>

<style>
  .calendario { padding: var(--space-8) var(--space-6); }
  .intest, .griglia { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); text-align: center; }
  .intest { padding-bottom: var(--space-4); }
  .griglia { gap: var(--space-2); }
  /* il fondo e il bordo del giorno scelto sono di `.scelto` (app.css); gli altri giorni non hanno né l'uno né l'altro */
  .cella { display: flex; flex-direction: column; align-items: center; gap: var(--space-2); min-height: 58px; padding: var(--space-6) 0 var(--space-4); border-width: 1px; border-style: solid; border-radius: var(--radius-sm);
    font: inherit; color: var(--ink); cursor: pointer; }
  .cella:not(.scelto) { border-color: transparent; background: none; }
  .cella .n { font-size: var(--text-md); font-weight: 600; }
  .cella .b { width: 70%; height: var(--space-6); border-radius: var(--radius-pill); background: var(--a); }
  .cella.vuoto .b { background: transparent; }
  .cella .h { font-size: var(--text-2xs); color: var(--muted); white-space: nowrap; }
  .cella.oggi { box-shadow: inset 0 0 0 1px var(--cloro); }
  .cella.oggi .n { color: var(--cloro-ink); }
  .cella.passato { opacity: 0.6; }
  .legenda { display: flex; flex-wrap: wrap; gap: var(--space-6) var(--space-14); padding: var(--space-8) var(--space-8) var(--space-2); font-size: var(--text-xs); color: var(--muted); }
  .legenda span { display: inline-flex; align-items: center; gap: var(--space-6); }
  .giorno { display: flex; flex-direction: column; gap: var(--space-8); }
  .vuoto { overflow: hidden; }
  .dett.passato { opacity: 0.6; }
  .dett { padding: var(--space-14); display: flex; flex-direction: column; gap: var(--space-8); }
  .sopra { display: flex; align-items: baseline; gap: var(--space-10); }
  .orario { font-size: var(--text-2xl); font-weight: 600; white-space: nowrap; }
  .dove { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .dove b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nota { font-size: var(--text-xs); font-weight: 700; color: var(--warn); }
</style>
