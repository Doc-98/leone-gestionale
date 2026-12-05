<script lang="ts">
  import Icona from '../Icona.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import type { Turno } from '../../lib/api';
  import { aggiungiGiorni, formatOre } from '../../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';
  import { areaDi, attivo, giornoBreve, modificabile, orario } from '../../lib/turni';

  /**
   * La settimana (variante A del mockup): la striscia dei sette giorni colorati per area con le ore, poi solo i giorni in
   * cui si lavora; i giorni liberi in una riga sola. Un turno futuro ha il suo «Chiedi un cambio…»; un turno annullato
   * porta il tag «Annullato», e passati e annullati sono a opacità 0,6.
   */
  let { lun, turni, oggi, nota, onchiedi, messaggio = null, caricamento = false }: {
    lun: string;
    turni: Turno[];
    oggi: string;
    nota: (t: Turno) => string | null;
    onchiedi: (t: Turno, dove: string) => void;
    /** Il messaggio della pagina, se è per la card di un turno di questa settimana */
    messaggio?: MessaggioPagina | null;
    caricamento?: boolean;
  } = $props();

  const giorni = $derived(Array.from({ length: 7 }, (_, i) => aggiungiGiorni(lun, i)));
  const delGiorno = (g: string) => turni.filter((t) => t.data === g);
  const ordinati = $derived([...turni].sort((a, b) => a.data.localeCompare(b.data) || a.inizio.localeCompare(b.inizio)));
  const liberi = $derived(giorni.filter((g) => !delGiorno(g).some(attivo)));
</script>

<div class="card striscia">
  {#each giorni as g (g)}
    {@const suoi = delGiorno(g).filter(attivo)}
    {@const b = giornoBreve(g)}
    <span class="giorno ar-{suoi[0] ? areaDi(suoi[0].postazione) : 'x'}" class:oggi={g === oggi} class:passato={g < oggi} class:vuoto={!suoi.length}>
      <span class="l">{b.l}</span><span class="n">{b.n}</span><span class="t"></span>
      <span class="h">{suoi.length ? `${formatOre(suoi.reduce((s, t) => s + Number(t.ore), 0))} h` : ''}</span>
    </span>
  {/each}
</div>

<div class="lista" role="list">
  {#each ordinati as t (t.id)}
    {@const b = giornoBreve(t.data)}
    {@const n = nota(t)}
    {@const dove = `turno:${t.id}`}
    {@const mio = messaggioIn(messaggio, dove)}
    <div class="card riga ar-{areaDi(t.postazione)}" class:passato={t.data < oggi || !attivo(t)} role="listitem">
      <span class="data"><span>{b.l}</span><b>{b.n}</b></span>
      <span class="dett">
        <span class="sopra"><span class="m orario" class:annullato={!attivo(t)}>{orario(t)}</span><span class="grow"></span>
          {#if attivo(t)}<span class="m muted ore">{formatOre(Number(t.ore))} h</span>{:else}<span class="tag t-neutro">Annullato</span>{/if}</span>
        <span class="dove"><span class="segno-area"></span><span class="nome">{t.postazione}</span></span>
        {#if t.data === oggi && attivo(t)}<span class="nota cloro">Oggi</span>{/if}
        {#if n}<span class="nota warn">{n}</span>{/if}
        {#if mio}<MessaggioBlocco testo={mio.testo} tipo={mio.tipo} chiave={mio} />{/if}
        {#if modificabile(t, oggi)}
          <button type="button" class="btn btn-secondary btn-sm sx chiedi" aria-haspopup="dialog" aria-label={`Chiedi un cambio · ${b.l} ${b.n}, ${orario(t)}`} onclick={() => onchiedi(t, dove)}><Icona nome="scambio" />Chiedi un cambio…</button>
        {/if}
      </span>
    </div>
  {:else}
    <div class="card vuoto"><StatoVuoto {caricamento} testo="Nessun turno." /></div>
  {/each}
  {#if liberi.length && ordinati.length}
    <span class="liberi muted small">Libero: {liberi.map((g) => `${giornoBreve(g).l} ${giornoBreve(g).n}`).join(', ')}</span>
  {/if}
</div>

<style>
  .striscia { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--space-2); padding: var(--space-4); }
  .giorno { display: flex; flex-direction: column; align-items: center; gap: var(--space-4); padding: var(--space-8) 0; border-radius: var(--radius-md); }
  .giorno .l { font-size: var(--text-2xs); font-weight: 700; color: var(--muted); text-transform: uppercase; }
  .giorno .n { font-family: var(--font-display); font-size: var(--text-xl); font-weight: 800; line-height: 1; }
  .giorno .t { width: var(--space-20); height: var(--space-4); border-radius: var(--radius-pill); background: var(--a); }
  .giorno.vuoto .t { background: transparent; }
  .giorno .h { font-size: var(--text-2xs); color: var(--muted); min-height: var(--space-14); white-space: nowrap; }
  .giorno.oggi { background: var(--cloro-soft); box-shadow: inset 0 0 0 2px var(--cloro); }
  .giorno.passato { opacity: 0.6; }
  .lista { display: flex; flex-direction: column; gap: var(--space-8); }
  .riga { display: flex; align-items: center; gap: var(--space-12); padding: var(--space-12) var(--space-14); width: 100%; text-align: left; color: var(--ink); font: inherit; }
  .riga.passato { opacity: 0.6; }
  .vuoto { overflow: hidden; }
  .data { display: flex; flex-direction: column; align-items: center; width: 38px; flex-shrink: 0; line-height: 1.1; }
  .data b { font-family: var(--font-display); font-size: var(--text-2xl); font-weight: 800; }
  .data span { font-size: var(--text-2xs); font-weight: 700; color: var(--muted); text-transform: uppercase; }
  .dett { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--space-2); }
  .sopra { display: flex; align-items: center; gap: var(--space-8); }
  .orario { font-size: var(--text-base); font-weight: 600; white-space: nowrap; }
  .annullato { text-decoration: line-through; color: var(--muted); }
  .ore { font-size: var(--text-sm); white-space: nowrap; }
  .dove { display: flex; align-items: center; gap: var(--space-6); font-size: var(--text-md); min-width: 0; }
  .nome { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nota { font-size: var(--text-xs); font-weight: 700; }
  .nota.cloro { color: var(--cloro-ink); }
  .nota.warn { color: var(--warn); }
  .chiedi { margin-top: var(--space-6); }
  .liberi { padding: var(--space-2) var(--space-4); }
</style>
