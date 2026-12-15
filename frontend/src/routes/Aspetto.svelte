<script lang="ts">
  import { tema, type SceltaTema } from '../lib/tema.svelte';
  import { densita, type SceltaDensita } from '../lib/densita.svelte';

  /**
   * L'aspetto (ADR 0024): chiaro, scuro o come il sistema, e densità delle tabelle (comoda o compatta).
   * Sono scelte di chi usa questo dispositivo, non della società: cambiano subito e non passano dalla barra «Salva».
   */
  const SCELTE: { id: SceltaTema; nome: string; spiega: string }[] = [
    { id: 'sistema', nome: 'Come il sistema', spiega: 'Segue il dispositivo: chiaro di giorno, scuro di sera, se lo fa anche lui' },
    { id: 'chiaro', nome: 'Chiaro', spiega: 'Sempre chiaro' },
    { id: 'scuro', nome: 'Scuro', spiega: 'Sempre scuro: riposa gli occhi con poca luce' },
  ];

  const DENSITA: { id: SceltaDensita; nome: string; spiega: string }[] = [
    { id: 'comoda', nome: 'Comoda', spiega: 'Righe ariose, facile da leggere e toccare su schermo grande e tablet' },
    { id: 'compatta', nome: 'Compatta', spiega: 'Righe più fitte nelle tabelle: entrano più clienti e movimenti insieme' },
  ];
</script>

<section class="card sez" id="imp-tema" aria-label="Tema">
  <div class="sez-t"><h2 class="grow">Tema</h2><span class="spiega">vale su questo dispositivo, per chiunque lo usi</span></div>
  <div class="scelte" role="radiogroup" aria-label="Tema">
    {#each SCELTE as s (s.id)}
      <button type="button" class="scelta" class:scelto={tema.scelta === s.id} role="radio" aria-checked={tema.scelta === s.id} onclick={() => tema.imposta(s.id)}>
        <!-- un'anteprima in miniatura, con i colori fissi del tema che mostra -->
        <span class="anteprima {s.id}" aria-hidden="true">
          <span class="meta chiaro"><i class="barra"></i><i class="riga"></i><i class="riga corta"></i><i class="pillola"></i></span>
          <span class="meta scuro"><i class="barra"></i><i class="riga"></i><i class="riga corta"></i><i class="pillola"></i></span>
        </span>
        <span class="testo"><b>{s.nome}</b></span>
        <span class="muted small">{s.spiega}</span>
      </button>
    {/each}
  </div>
  <p class="muted small nomargin ora">Ora si vede <b>{tema.effettivo === 'scuro' ? 'scuro' : 'chiaro'}</b>{tema.scelta === 'sistema' ? ', come il dispositivo' : ''}.</p>
</section>

<section class="card sez" id="imp-densita" aria-label="Densità">
  <div class="sez-t"><h2 class="grow">Densità</h2><span class="spiega">righe delle tabelle su questo dispositivo</span></div>
  <div class="scelte due-col" role="radiogroup" aria-label="Densità">
    {#each DENSITA as d (d.id)}
      <button type="button" class="scelta" class:scelto={densita.scelta === d.id} role="radio" aria-checked={densita.scelta === d.id} onclick={() => densita.imposta(d.id)}>
        <span class="anteprima-d {d.id}" aria-hidden="true">
          <i></i><i></i><i></i><i></i>
        </span>
        <span class="testo"><b>{d.nome}</b></span>
        <span class="muted small">{d.spiega}</span>
      </button>
    {/each}
  </div>
  <p class="muted small nomargin ora">Tabelle in modalità <b>{densita.scelta === 'compatta' ? 'compatta' : 'comoda'}</b>.</p>
</section>

<style>
  .scelte { display: grid; grid-template-columns: repeat(3, minmax(0, 240px)); gap: var(--space-14); padding: var(--space-16); }
  .scelte.due-col { grid-template-columns: repeat(2, minmax(0, 280px)); }
  /* fondo, bordo e colore di una tessera non scelta: quella scelta li prende da `.scelto` (app.css) */
  .scelta { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-10); border-radius: var(--radius-md); border-width: 1.5px; border-style: solid;
    font: inherit; text-align: left; cursor: pointer; }
  .scelta:not(.scelto) { border-color: var(--line); background: var(--surface); color: var(--ink); }
  .scelta:hover:not(.scelto) { border-color: var(--line-strong); }
  .anteprima { display: flex; height: 96px; border-radius: var(--radius-sm); overflow: hidden; border: 1px solid var(--line); }
  .meta { flex: 1; display: flex; flex-direction: column; gap: 7px; padding: 10px; }
  /* colori fissi da token: l'anteprima mostra il tema, non quello attuale */
  .meta.chiaro { background: var(--anteprima-chiaro-bg); --b: var(--anteprima-chiaro-ink); --r: var(--anteprima-chiaro-line); --p: var(--anteprima-chiaro-accent); }
  .meta.scuro { background: var(--anteprima-scuro-bg); --b: var(--anteprima-scuro-ink); --r: var(--anteprima-scuro-line); --p: var(--anteprima-scuro-accent); }
  .anteprima.chiaro .scuro, .anteprima.scuro .chiaro { display: none; }
  .barra { display: block; width: 55%; height: 8px; border-radius: 4px; background: var(--b); }
  .riga { display: block; height: 6px; border-radius: 3px; background: var(--r); }
  .riga.corta { width: 70%; }
  .pillola { display: block; width: 38%; height: 12px; border-radius: 999px; background: var(--p); margin-top: auto; }
  .anteprima-d { display: flex; flex-direction: column; justify-content: center; height: 72px; padding: var(--space-10); border-radius: var(--radius-sm); border: 1px solid var(--line); background: var(--carta); }
  .anteprima-d.comoda { gap: var(--space-8); }
  .anteprima-d.compatta { gap: var(--space-4); }
  .anteprima-d i { display: block; height: 6px; border-radius: 3px; background: var(--line-strong); }
  .anteprima-d.comoda i:last-child { display: none; }
  .anteprima-d i:nth-child(2) { width: 82%; }
  .anteprima-d i:nth-child(3) { width: 68%; }
  .anteprima-d i:nth-child(4) { width: 76%; }
  .testo { display: flex; align-items: center; gap: var(--space-8); }
  .ora { padding: 0 var(--space-16) var(--space-16); }
  @media (max-width: 700px) {
    .scelte, .scelte.due-col { grid-template-columns: 1fr; }
    .anteprima { height: 64px; }
  }
</style>
