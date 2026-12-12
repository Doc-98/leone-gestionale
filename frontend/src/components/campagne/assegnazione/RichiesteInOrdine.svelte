<script lang="ts">
  import Azione from '../../Azione.svelte';
  import Icona from '../../Icona.svelte';
  import MessaggioBlocco from '../../MessaggioBlocco.svelte';
  import type { RigaAssegnazione, TurnoAssegnazione } from '../../../lib/api';
  import { avvisiDellaRiga, testoBozza } from '../../../lib/assegnazione';
  import { ETICHETTE_STATO, turnoBreve } from '../../../lib/campagne';
  import { ordinale } from '../../../lib/graduatoria';
  import type { MessaggioPagina } from '../../../lib/messaggio';

  /**
   * «Richieste in ordine» (mockup 4A): a sinistra della griglia, prima «Riconferme senza turno», poi la «Graduatoria», nell'ordine
   * del server. Ogni riga è un pulsante che sceglie la richiesta (`aria-pressed`): i turni che aveva scelto si accendono nella griglia.
   * Sotto il nome la pillola (bozza, proposta, accettata), la categoria, i turni scelti (in verde quelli già nella sua bozza) e,
   * in ambra, gli avvisi del server accanto alla bozza. Accanto alla riga: «Apri la domanda» (il pannello) e, se c'è una bozza che
   * si può rimuovere, il cestino («Rimuovi?», due tocchi).
   * Tastiera: frecce su e giù spostano il fuoco da una richiesta all'altra, Invio sceglie, Canc rimuove la bozza della riga
   * che ha il fuoco (se il fuoco non è su una riga non fa niente). Una sola riga sta nel giro di Tab (la scelta, o la prima): Tab porta
   * dall'elenco ai turni, le frecce muovono tra le richieste (Home e Fine vanno alla prima e all'ultima). Esc, dalla pagina, toglie la scelta. Niente trascinamento, niente stampa: l'elenco ha i nomi.
   */
  let { richieste, turni, scelta, fratelli, modificabile, messaggio = null, scegli, apri, togli }: {
    richieste: RigaAssegnazione[];
    turni: TurnoAssegnazione[];
    scelta: string | null;
    /** la campagna ha acceso «fratelli nello stesso turno»: gli avvisi sui fratelli si vedono solo così */
    fratelli: boolean;
    modificabile: boolean;
    /** il messaggio di quest'azione (Canc, «Togli la bozza»), nella card */
    messaggio?: MessaggioPagina | null;
    scegli: (richiestaId: string) => void;
    apri: (richiestaId: string) => void;
    togli: (riga: RigaAssegnazione) => void;
  } = $props();

  const riconferme = $derived(richieste.filter((r) => r.sezione === 'RICONFERME'));
  const graduatoria = $derived(richieste.filter((r) => r.sezione === 'GRADUATORIA'));
  const sezioni = $derived([
    { chiave: 'riconferme', titolo: 'Riconferme senza turno', righe: riconferme },
    { chiave: 'graduatoria', titolo: 'Graduatoria', righe: graduatoria },
  ].filter((s) => s.righe.length));

  const turnoDi = (id: string) => turni.find((t) => t.lezioneId === id);
  const chi = (r: RigaAssegnazione) => `${r.nome} ${r.cognome}`;
  const toglibile = (r: RigaAssegnazione) => modificabile && r.assegnabile && r.proposta?.stato === 'BOZZA';
  /** La pillola: bozza, proposta, accettata; per gli altri stati (iscritta, scaduta…) il nome dello stato, spento. */
  function pillola(r: RigaAssegnazione): { testo: string; cloro: boolean } | null {
    const t = testoBozza(r);
    if (t) return { testo: t, cloro: true };
    if (r.stato === 'IN_GRADUATORIA' || r.stato === 'DA_PROPORRE') return null;
    return { testo: ETICHETTE_STATO[r.stato].toLowerCase(), cloro: false };
  }
  const etichetta = (r: RigaAssegnazione) => [chi(r), r.posizione != null ? `${ordinale(r.posizione)} in graduatoria` : 'riconferma', pillola(r)?.testo].filter(Boolean).join(', ');

  let lista = $state<HTMLElement>();
  /** La riga che sta nel giro di Tab: quella scelta, altrimenti l'ultima su cui è stato il fuoco, altrimenti la prima. */
  let ultimaConFuoco = $state<string | null>(null);
  const attiva = $derived([scelta, ultimaConFuoco].find((x) => x && richieste.some((r) => r.richiestaId === x)) ?? richieste[0]?.richiestaId ?? null);
  const righeFuoco = () => [...(lista?.querySelectorAll<HTMLButtonElement>('button[data-richiesta]') ?? [])];
  function tasti(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const tutte = righeFuoco();
      const i = tutte.findIndex((b) => b === document.activeElement);
      if (i < 0 && !tutte.length) return;
      e.preventDefault();
      const prossima = e.key === 'ArrowDown' ? Math.min(tutte.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
      tutte[prossima]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      const tutte = righeFuoco();
      if (!tutte.length || !(e.target as HTMLElement).closest('.riga')) return;
      e.preventDefault();
      (e.key === 'Home' ? tutte[0] : tutte[tutte.length - 1]).focus();
    } else if (e.key === 'Delete') {
      const su = (e.target as HTMLElement).closest<HTMLElement>('.riga')?.dataset.riga;
      const r = richieste.find((x) => x.richiestaId === su);
      if (r && toglibile(r)) {
        e.preventDefault();
        togli(r);
      }
    }
  }
</script>

<section class="card richieste" aria-label="Richieste in ordine" data-card="richieste" tabindex="-1">
  <div class="testa"><h2>Richieste in ordine</h2></div>
  {#if messaggio}<div class="msg-r"><MessaggioBlocco testo={messaggio.testo} tipo={messaggio.tipo} chiave={messaggio} /></div>{/if}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="lista" role="group" aria-label="Richieste" bind:this={lista} onkeydown={tasti}>
    {#each sezioni as s (s.chiave)}
      <div class="lbl sez">{s.titolo} · {s.righe.length}</div>
      {#each s.righe as r (r.richiestaId)}
        {@const p = pillola(r)}
        {@const avvisi = avvisiDellaRiga(r.avvisi, r.avvisiPerTurno, fratelli)}
        <div class="riga" class:sc={r.richiestaId === scelta} data-riga={r.richiestaId} onfocusin={() => (ultimaConFuoco = r.richiestaId)}>
          <div class="corpo">
            <button type="button" class="scegli" data-richiesta={r.richiestaId} tabindex={r.richiestaId === attiva ? 0 : -1} aria-pressed={r.richiestaId === scelta} aria-label={etichetta(r)} onclick={() => scegli(r.richiestaId)}>
              <span class="testa-r">
                <span class="m small pos" aria-hidden="true">{r.posizione != null ? ordinale(r.posizione) : 'R'}</span>
                <b class="nome">{chi(r)}</b>
                {#if p}<span class="pill" class:cloro={p.cloro}>{p.testo}</span>{/if}
              </span>
              <span class="sotto-r" aria-hidden="true">
                <span class="tag t-neutro">{r.categoria?.nome ?? 'Riconferma'}</span>
                {#if r.qualsiasiTurno}
                  <span class="pref">qualsiasi turno</span>
                {:else}
                  {#each r.preferenze as l, i (l)}
                    {@const t = turnoDi(l)}
                    {#if t}<span class="pref" class:ok={r.proposta?.turni.includes(l)}><i>{i + 1}</i>{turnoBreve(t)}</span>{/if}
                  {/each}
                {/if}
              </span>
            </button>
            {#if avvisi.length}
              <ul class="avvisi">
                {#each avvisi as a, k (k)}<li class="small"><Icona nome="avviso" /><span>{a.testo}</span></li>{/each}
              </ul>
            {/if}
          </div>
          <div class="az">
            <Azione icona="persone" tabindex={r.richiestaId === attiva ? 0 : -1} etichetta="Apri la domanda di {chi(r)}" onclick={() => apri(r.richiestaId)} />
            {#if toglibile(r)}<Azione icona="cestino" tabindex={r.richiestaId === attiva ? 0 : -1} conferma="Rimuovi?" etichetta="Rimuovi la bozza di {chi(r)}" onclick={() => togli(r)} />{/if}
          </div>
        </div>
      {/each}
    {:else}
      <p class="muted small vuoto">Nessuna richiesta in questo corso.</p>
    {/each}
  </div>
</section>

<style>
  .richieste { overflow: hidden; }
  .richieste:focus { outline: none; }
  .testa { background: var(--surface-sunken); border-bottom: 1px solid var(--line-soft); display: flex; align-items: center; gap: var(--space-8); min-height: 52px; padding: var(--space-8) var(--space-12) var(--space-8) var(--space-16); }
  .testa h2 { margin: 0; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 800; white-space: nowrap; }
  .msg-r { padding: 0 var(--space-12) var(--space-8); }
  .lista { display: flex; flex-direction: column; }
  .sez { padding: var(--space-8) var(--space-12) var(--space-4); white-space: nowrap; }
  .vuoto { margin: 0; padding: var(--space-12); }
  .riga { display: flex; align-items: flex-start; gap: var(--space-4); border-top: 1px solid var(--line-soft); padding-right: var(--space-4); }
  .riga.sc { background: var(--cloro-soft); box-shadow: inset 0 0 0 2px var(--cloro); }
  .corpo { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; }
  .scegli { display: flex; flex-direction: column; gap: var(--space-4); width: 100%; min-height: 44px; padding: var(--space-8) var(--space-4) var(--space-8) var(--space-12); border: none; background: none;
    font: inherit; color: var(--ink); text-align: left; cursor: pointer; }
  .testa-r { display: flex; align-items: center; gap: var(--space-8); width: 100%; min-width: 0; }
  .pos { width: 30px; flex-shrink: 0; color: var(--muted); }
  .nome { flex: 1 1 0; min-width: 0; overflow-wrap: anywhere; font-weight: 600; }
  .testa-r .pill { flex-shrink: 0; white-space: nowrap; }
  .sotto-r { display: flex; flex-wrap: wrap; gap: var(--space-4); padding-left: 38px; }
  .avvisi { list-style: none; margin: 0; padding: 0 var(--space-4) var(--space-8) 50px; display: flex; flex-direction: column; gap: var(--space-4); color: var(--warn); }
  .avvisi li { display: flex; align-items: flex-start; gap: var(--space-6); }
  .avvisi :global(.ic) { width: 16px; height: 16px; margin-top: 2px; flex-shrink: 0; }
  .az { display: flex; flex-direction: column; flex-shrink: 0; }
  .az :global(.azione) { width: 44px; height: 44px; }
  .pref { display: inline-flex; align-items: center; gap: var(--space-6); height: 28px; padding: 0 var(--space-10) 0 var(--space-4); border-radius: var(--radius-pill); border: 1px solid var(--line-strong);
    font-size: var(--text-sm); font-weight: 600; white-space: nowrap; background: var(--surface); font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .pref i { font-style: normal; width: 20px; height: 20px; border-radius: 50%; background: var(--surface-sunken); color: var(--seg-fg); display: grid; place-items: center; font-size: var(--text-2xs); font-weight: 700; }
  .pref:not(:has(i)) { padding-left: var(--space-10); }
  .pref.ok { border-color: var(--cloro); color: var(--cloro-ink); background: var(--cloro-soft); }
  .pref.ok i { background: var(--cloro); color: var(--on-cloro); }
</style>
