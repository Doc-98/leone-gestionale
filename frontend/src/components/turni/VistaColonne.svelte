<script lang="ts">
  import Icona from '../Icona.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import type { Turno } from '../../lib/api';
  import { aggiungiGiorni, formatOre, giornoEsteso, ora } from '../../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';
  import { areaDi, attivo, conMe, fasce, giornoBreve, modificabile, nomiCon, orario, posizione, postazioneBreve } from '../../lib/turni';

  /**
   * La settimana a colonne (variante C del mockup, per il PC): i turni come blocchi sull'orario (l'orario su una riga e sotto
   * la postazione in breve), la linea dell'ora attuale in `cloro`; a destra il turno scelto, con il suo «Chiedi un cambio…».
   * Il blocco scelto ha `.scelto` senza il segno check (`.senza-segno`). Il resto della colonna lo riempie la pagina (snippet «lato»).
   */
  let { lun, turni, staff, oggi, adesso, nota, onchiedi, onscegli, lato, messaggio = null, caricamento = false }: {
    lun: string;
    turni: Turno[];
    staff: Turno[];
    oggi: string;
    adesso: number;
    nota: (t: Turno) => string | null;
    onchiedi: (t: Turno, dove: string) => void;
    /** Si è toccato un altro blocco */
    onscegli?: () => void;
    lato?: import('svelte').Snippet;
    /** Il messaggio della pagina, se è per la card del turno scelto */
    messaggio?: MessaggioPagina | null;
    caricamento?: boolean;
  } = $props();

  const PX = 43;
  let sceltoId = $state<string | null>(null);
  const giorni = $derived(Array.from({ length: 7 }, (_, i) => aggiungiGiorni(lun, i)));
  const validi = $derived(turni.filter(attivo));
  const f = $derived(fasce(validi));
  const ore = $derived(Array.from({ length: f.a - f.da }, (_, i) => f.da + i));
  const altezza = $derived((f.a - f.da) * PX);
  const ordinati = $derived([...validi].sort((a, b) => a.data.localeCompare(b.data) || a.inizio.localeCompare(b.inizio)));
  const scelto = $derived(validi.find((t) => t.id === sceltoId)
    ?? ordinati.find((t) => t.data > oggi || (t.data === oggi && posizione(t.fine, 0, 60) > adesso)) ?? ordinati[0] ?? null);
  const adessoTop = $derived(((adesso - f.da * 60) / 60) * PX);
</script>

<div class="colonne">
  <section class="card griglia-c">
    <div class="g" style:--h="{altezza}px">
      <span></span>
      {#each giorni as g (g)}
        {@const b = giornoBreve(g)}
        <span class="testa" class:oggi={g === oggi}><span class="lbl">{b.l}</span><b>{b.n}</b></span>
      {/each}
      <span class="ore">
        {#each ore as h, i (h)}<span class="m muted" style:top="{i * PX}px">{String(h).padStart(2, '0')}</span>{/each}
      </span>
      {#each giorni as g (g)}
        <span class="col" class:oggi={g === oggi} style:background-size="100% {PX}px">
          {#each validi.filter((t) => t.data === g) as t (t.id)}
            <button type="button" class="blocco ar-{areaDi(t.postazione)}" class:scelto={scelto?.id === t.id} class:senza-segno={scelto?.id === t.id} class:passato={g < oggi}
              style:top="{posizione(t.inizio, f.da, PX)}px" style:height="{posizione(t.fine, f.da, PX) - posizione(t.inizio, f.da, PX) - 4}px"
              aria-pressed={scelto?.id === t.id} onclick={() => { sceltoId = t.id; onscegli?.(); }} aria-label={`${giornoEsteso(t.data)}, ${orario(t)}, ${t.postazione}`}>
              <b class="m">{orario(t)}</b><span>{postazioneBreve(t.postazione)}</span>
            </button>
          {/each}
          {#if g === oggi && adessoTop >= 0 && adessoTop <= altezza}<span class="adesso" style:top="{adessoTop}px"></span>{/if}
        </span>
      {/each}
    </div>
  </section>

  <aside class="lato">
    {#if scelto}
      {@const con = conMe(scelto, staff)}
      {@const n = nota(scelto)}
      {@const dove = `turno:${scelto.id}`}
      {@const mio = messaggioIn(messaggio, dove)}
      <section class="card dett ar-{areaDi(scelto.postazione)}" class:passato={scelto.data < oggi}>
        <h2 class="titolo-card">{giornoEsteso(scelto.data)}{scelto.data === oggi ? ' · oggi' : ''}</h2>
        <span class="sopra"><span class="m orario">{orario(scelto)}</span><span class="muted">{formatOre(Number(scelto.ore))} h</span></span>
        <span class="dove"><span class="segno-area"></span><b>{scelto.postazione}</b></span>
        <span class="muted small">{nomiCon(con)}</span>
        {#if n}<span class="nota">{n}</span>{/if}
        {#if mio}<MessaggioBlocco testo={mio.testo} tipo={mio.tipo} chiave={mio} />{/if}
        {#if modificabile(scelto, oggi)}
          {@const t = scelto}
          <button type="button" class="btn btn-secondary btn-sm sx" aria-haspopup="dialog" aria-label={`Chiedi un cambio · ${giornoEsteso(t.data)}, ${orario(t)}`} onclick={() => onchiedi(t, dove)}><Icona nome="scambio" />Chiedi un cambio…</button>
        {/if}
      </section>
    {:else}
      <div class="card vuoto"><StatoVuoto {caricamento} testo="Nessun turno." /></div>
    {/if}
    {@render lato?.()}
  </aside>
</div>

<style>
  .colonne { display: flex; flex-wrap: wrap; gap: var(--space-20); align-items: flex-start; }
  .griglia-c { flex: 7 1 620px; min-width: 0; padding: var(--space-12) var(--space-12) var(--space-16); }
  .lato { flex: 3 1 300px; min-width: 0; display: flex; flex-direction: column; gap: var(--space-14); }
  .g { display: grid; grid-template-columns: 48px repeat(7, minmax(0, 1fr)); }
  .testa { display: flex; flex-direction: column; align-items: center; padding: var(--space-4) 0 var(--space-10); }
  .testa b { font-family: var(--font-display); font-size: var(--text-2xl); font-weight: 800; line-height: 1.1; }
  .testa.oggi, .testa.oggi .lbl { color: var(--cloro-ink); }
  .ore { position: relative; height: var(--h); }
  .ore span { position: absolute; right: var(--space-8); font-size: var(--text-2xs); transform: translateY(-50%); }
  .col { position: relative; height: var(--h); border-left: 1px solid var(--line-soft);
    background-image: linear-gradient(to bottom, var(--line-soft) 1px, transparent 1px); }
  .col.oggi { background-color: var(--carta); }
  /* il fondo e il bordo del blocco scelto sono di `.scelto` (app.css); gli altri blocchi hanno il colore della loro area */
  .blocco { position: absolute; left: var(--space-2); right: var(--space-2); border-radius: var(--radius-sm); padding: var(--space-6) var(--space-4); box-sizing: border-box; border-width: 1px; border-style: solid; font: inherit;
    text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: var(--space-2); overflow: hidden; }
  .blocco:not(.scelto) { border-color: transparent; background: var(--a-bg); color: var(--a-fg); }
  .blocco b, .blocco span { font-size: var(--text-2xs); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .blocco b { font-weight: 700; }
  .blocco.passato { opacity: 0.6; }
  .adesso { position: absolute; left: 0; right: 0; height: var(--space-2); background: var(--cloro); }
  .vuoto { overflow: hidden; }
  .dett.passato { opacity: 0.6; }
  .dett { padding: var(--space-16); display: flex; flex-direction: column; gap: var(--space-10); }
  .sopra { display: flex; align-items: baseline; gap: var(--space-10); }
  .orario { font-size: var(--text-2xl); font-weight: 600; white-space: nowrap; }
  .dove { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .dove b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nota { font-size: var(--text-xs); font-weight: 700; color: var(--warn); }
</style>
