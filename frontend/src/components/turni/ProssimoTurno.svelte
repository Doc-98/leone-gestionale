<script lang="ts">
  import Icona from '../Icona.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import type { Turno } from '../../lib/api';
  import { areaDi, conMe, nomiCon, orario, traQuanto } from '../../lib/turni';
  import { formatOre } from '../../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';

  /** Il prossimo turno in evidenza (fondo `hero`): tra quanto, dove, con chi, e il pulsante chiaro per chiedere un cambio (`.btn-su-hero`). */
  let { turno, staff, oggi, adesso, nota, onchiedi, messaggio = null }: {
    turno: Turno;
    staff: Turno[];
    oggi: string;
    adesso: number;
    nota: string | null;
    onchiedi: () => void;
    /** Il messaggio della pagina, se è per questa card («prossimo») */
    messaggio?: MessaggioPagina | null;
  } = $props();

  let conChi = $state(false);
  const colleghi = $derived(conMe(turno, staff));
  const mio = $derived(messaggioIn(messaggio, 'prossimo'));
</script>

<section class="prossimo">
  <span class="riga intesta"><span class="lbl">Il prossimo turno</span><span class="grow"></span><span class="tag quando">{traQuanto(turno, oggi, adesso)}</span></span>
  <span class="riga base"><span class="m orario">{orario(turno)}</span><span class="ore">{formatOre(Number(turno.ore))} h</span></span>
  <span class="riga ar-{areaDi(turno.postazione)}"><span class="segno-area"></span><b>{turno.postazione}</b></span>
  {#if nota}<span class="nota">{nota}</span>{/if}
  {#if conChi}
    <span class="con">{nomiCon(colleghi, 6)}</span>
  {/if}
  {#if mio}<MessaggioBlocco testo={mio.testo} tipo={mio.tipo} chiave={mio} />{/if}
  <span class="bottoni">
    <button type="button" class="btn btn-sm btn-su-hero" aria-haspopup="dialog" onclick={onchiedi}><Icona nome="scambio" />Chiedi un cambio…</button>
    <button type="button" class="btn btn-sm btn-su-hero-vuoto" aria-pressed={conChi} onclick={() => (conChi = !conChi)}>Chi c'è con me</button>
  </span>
</section>

<style>
  .prossimo { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-16); border-radius: var(--radius); background: var(--hero); color: var(--on-ink); }
  .riga { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .riga b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .base { align-items: baseline; gap: var(--space-10); }
  /* l'etichetta non va a capo: a 320 px il tag «tra quanto» scende sotto, a destra */
  .intesta { flex-wrap: wrap; row-gap: var(--space-6); }
  .lbl { color: var(--on-ink-muted); white-space: nowrap; }
  .quando { background: var(--on-ink-track); color: var(--on-ink); margin-left: auto; }
  .orario { font-size: var(--text-3xl); font-weight: 600; letter-spacing: -0.02em; white-space: nowrap; }
  .ore { color: var(--on-ink-soft); font-size: var(--text-md); white-space: nowrap; }
  .nota, .con { font-size: var(--text-sm); color: var(--on-ink-soft); }
  /* i due pulsanti vanno uno sotto l'altro se non stanno in fila (320 px); il testo di un pulsante non va mai a capo */
  .bottoni { display: flex; flex-wrap: wrap; gap: var(--space-8); }
</style>
