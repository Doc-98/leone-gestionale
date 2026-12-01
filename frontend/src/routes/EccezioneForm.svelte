<script lang="ts">
  import { untrack } from 'svelte';
  import { api, ErroreApi, type Occorrenza } from '../lib/api';
  import { giornoEsteso, ora } from '../lib/date';
  import Fumetto from '../components/Fumetto.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';

  /** Salta o sposta una sola data di una lezione ricorrente, in un `Foglio` (`ModuloFoglio`). */
  let { occorrenza, fatto, chiudi }: { occorrenza: Occorrenza; fatto: (messaggio: string, avvisi: string[]) => void | Promise<unknown>; chiudi: () => void } = $props();

  const o = untrack(() => $state.snapshot(occorrenza));
  let tipo = $state<'SALTATA' | 'SPOSTATA'>('SALTATA');
  let nuovaData = $state(o.data);
  let nuovoInizio = $state(ora(o.inizio));
  let nuovoFine = $state(ora(o.fine));
  let motivo = $state('');

  async function salva() {
    if (!o.lezioneId) throw new ErroreApi(400, 'Questa attività non è un turno ricorrente: non ha date da saltare o spostare.\nApri il turno dal corso: poi riprova.');
    const esito = await api.aggiungiEccezione(o.lezioneId, {
      data: o.data, tipo, motivo: motivo || null,
      ...(tipo === 'SPOSTATA' ? { nuovaData, nuovoInizio, nuovoFine } : {}),
    });
    await fatto(tipo === 'SALTATA' ? `${o.titolo}: ${giornoEsteso(o.data)} non si tiene.` : `${o.titolo} spostata a ${giornoEsteso(nuovaData)} alle ${nuovoInizio}.`, esito.avvisi);
  }
</script>

<ModuloFoglio primario={tipo === 'SALTATA' ? 'Segna come non tenuta' : 'Sposta la lezione'} {chiudi} onsalva={salva}>
  <div class="solo"><span class="muted small">Solo per {giornoEsteso(o.data)}.</span><Fumetto tema="la modifica">Le altre settimane restano come sono.</Fumetto></div>
  <div class="seg" style="grid-template-columns: 1fr 1fr" role="group" aria-label="Cosa succede">
    <button type="button" aria-pressed={tipo === 'SALTATA'} onclick={() => (tipo = 'SALTATA')}>Non si tiene</button>
    <button type="button" aria-pressed={tipo === 'SPOSTATA'} onclick={() => (tipo = 'SPOSTATA')}>Si sposta</button>
  </div>
  {#if tipo === 'SPOSTATA'}
    <label class="field"><span class="lbl">Nuovo giorno</span><input class="inp" type="date" bind:value={nuovaData} required /></label>
    <div class="due">
      <label class="field"><span class="lbl">Inizio</span><input class="inp m" type="time" bind:value={nuovoInizio} required /></label>
      <label class="field"><span class="lbl">Fine</span><input class="inp m" type="time" bind:value={nuovoFine} required /></label>
    </div>
  {/if}
  <label class="field"><span class="lbl">Motivo (facoltativo)</span><input class="inp" bind:value={motivo} maxlength="300" placeholder="Es. gara, assenza dell'istruttore" /></label>
</ModuloFoglio>

<style>
  .solo { display: flex; align-items: center; gap: var(--space-4); }
</style>
