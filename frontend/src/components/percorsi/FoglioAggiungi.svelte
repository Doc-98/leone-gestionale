<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import { impila } from '../../lib/impila';
  import { aggiungiRamo, inserisci, type Collegamento, type CorsoPercorso, type Percorso } from '../../lib/percorsi';

  /**
   * Il foglio «Aggiungi un corso…» (dentro un percorso) e «Aggiungi «X» a un percorso…» (dalla card Senza percorso):
   * un corso senza percorso e un percorso, poi «Dove»: in fondo (di base), all'inizio o «arriva anche in…» una fermata.
   * Quello che è già deciso (`corsoId` o `percorsoId`) si vede nel titolo e non si sceglie.
   */
  let { titolo, corsi, senzaPercorso, percorsi, corsoId = null, percorsoId = null, onsalva, chiudi }: {
    titolo: string;
    corsi: CorsoPercorso[];
    senzaPercorso: string[];
    percorsi: Percorso[];
    corsoId?: string | null;
    percorsoId?: string | null;
    onsalva: (cambi: Collegamento[]) => Promise<unknown>;
    chiudi: () => void;
  } = $props();

  type Dove = 'fondo' | 'inizio' | 'ramo';
  const nomeDi = (id: string) => corsi.find((c) => c.id === id)?.nome ?? '';
  // i valori di partenza si leggono una volta sola, all'apertura del foglio
  let scelto = $state(untrack(() => corsoId ?? senzaPercorso[0] ?? ''));
  let sceltoPercorso = $state(untrack(() => percorsoId ?? percorsi[0]?.id ?? ''));
  let dove = $state<Dove>('fondo');
  const percorso = $derived(percorsi.find((p) => p.id === sceltoPercorso) ?? null);
  /** Le fermate in cui può arrivare: tutte tranne la prima (arrivare nella prima è mettere il corso all'inizio). */
  const fermate = $derived(percorso ? percorso.binario.slice(1) : []);
  let fermata = $state('');
  $effect(() => {
    if (!fermate.includes(fermata)) fermata = fermate[0] ?? '';
  });

  const cambi = $derived.by((): Collegamento[] => {
    if (!percorso || !scelto) return [];
    if (dove === 'fondo') return inserisci(corsi, percorso, scelto, percorso.binario.length);
    if (dove === 'inizio') return inserisci(corsi, percorso, scelto, 0);
    return fermata ? aggiungiRamo(corsi, scelto, fermata) : [];
  });
  const nulla = $derived(!senzaPercorso.length && !corsoId);
  const DOVE: { id: Dove; testo: string }[] = [
    { id: 'fondo', testo: 'In fondo' },
    { id: 'inizio', testo: "All'inizio" },
    { id: 'ramo', testo: 'Arriva anche in…' },
  ];
</script>

<Foglio {titolo} {chiudi} troncaTitolo>
  <ModuloFoglio primario="Aggiungi il corso" lavoroTesto="Aggiungo…" {chiudi} onsalva={() => onsalva(cambi)} disabilitato={!cambi.length} senzaPrimario={nulla}>
    {#if nulla}
      <StatoVuoto testo="Nessun corso senza percorso." />
    {:else}
      {#if !corsoId}
        <label class="field"><span class="lbl">Corso</span>
          <select class="inp" bind:value={scelto}>{#each senzaPercorso as id (id)}<option value={id}>{nomeDi(id)}</option>{/each}</select>
        </label>
      {/if}
      {#if !percorsoId}
        <label class="field"><span class="lbl">Percorso</span>
          <select class="inp" bind:value={sceltoPercorso}>{#each percorsi as p (p.id)}<option value={p.id}>{p.titolo}</option>{/each}</select>
        </label>
      {/if}
      <div class="field"><span class="lbl" id="dove-lbl">Dove</span>
        <div class="seg" style:--n={DOVE.length} use:impila role="group" aria-labelledby="dove-lbl">
          {#each DOVE as d (d.id)}
            <button type="button" aria-pressed={dove === d.id} onclick={() => (dove = d.id)}>{d.testo}</button>
          {/each}
        </div>
      </div>
      {#if dove === 'ramo'}
        <label class="field"><span class="lbl">Fermata</span>
          <select class="inp" bind:value={fermata}>{#each fermate as id (id)}<option value={id}>{nomeDi(id)}</option>{/each}</select>
        </label>
      {/if}
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  select.inp { appearance: auto; }
</style>
