<script lang="ts">
  import { untrack } from 'svelte';
  import ErroreCampo from '../ErroreCampo.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type Corso, type SchedaCliente } from '../../lib/api';
  import { iso } from '../../lib/date';
  import { impila } from '../../lib/impila';
  import { importoNonValido, numeroDa } from '../../lib/numeri';
  import type { Salva } from '../../lib/scheda';

  /**
   * L'abbonamento registrato a mano, senza listino: un corso (con le volte a settimana) o un carnet (con gli ingressi, a
   * entrata libera o negli orari di un corso). Sta dentro `FoglioAbbonamento`; l'importo è facoltativo.
   */
  let { cliente, corsi, salva, chiudi }: { cliente: SchedaCliente; corsi: Corso[]; salva: Salva; chiudi: () => void } = $props();

  const oggi = iso(new Date());
  let a = $state(untrack(() => ({ tipo: 'CORSO' as 'CORSO' | 'CARNET', corsoId: cliente.turni[0]?.corsoId ?? '', volte: Math.max(1, Math.min(3, cliente.turni.length || 1)),
    ingressi: 10 as number | string, aOrario: false, dal: oggi, al: cliente.stagioneProposta?.al ?? '', importo: '' })));
  const importoErrato = $derived(importoNonValido(a.importo));
  const numero = (v: number | string) => (v === '' ? null : Number(v));

  const registra = () => salva(() => api.nuovoAbbonamento(cliente.persona.id, a.tipo === 'CORSO'
    ? { tipo: 'CORSO', corsoId: a.corsoId, volteASettimana: a.volte, dal: a.dal, al: a.al || null, importo: numeroDa(a.importo) }
    : { tipo: 'CARNET', ingressi: numero(a.ingressi), corsoId: a.aOrario ? a.corsoId : null, dal: a.dal, al: a.al || null, importo: numeroDa(a.importo) }), 'Abbonamento registrato.');
</script>

<ModuloFoglio primario={a.tipo === 'CARNET' ? 'Registra il carnet' : "Registra l'abbonamento"} {chiudi} onsalva={registra} lavoroTesto="Registro…"
              disabilitato={importoErrato || (a.tipo === 'CORSO' || a.aOrario ? !a.corsoId : !numero(a.ingressi))}>
  <div class="field">
    <span class="lbl">Tipo di abbonamento</span>
    <div class="seg" style:--n={2} use:impila role="group" aria-label="Tipo di abbonamento">
      <button type="button" aria-pressed={a.tipo === 'CORSO'} onclick={() => { a.tipo = 'CORSO'; a.al = cliente.stagioneProposta?.al ?? ''; }}>Corso</button>
      <button type="button" aria-pressed={a.tipo === 'CARNET'} onclick={() => { a.tipo = 'CARNET'; a.al = ''; }}>Carnet</button>
    </div>
  </div>
  {#if a.tipo === 'CORSO'}
    <label class="field"><span class="lbl">Corso</span>
      <select class="inp" bind:value={a.corsoId}>
        <option value="" disabled>Scegli il corso</option>
        {#each corsi as c (c.id)}<option value={c.id}>{c.nome}</option>{/each}
      </select>
    </label>
    <div class="field">
      <span class="lbl">Volte a settimana</span>
      <div class="seg" style:--n={3} use:impila role="group" aria-label="Volte a settimana">
        {#each [1, 2, 3] as v (v)}<button type="button" aria-pressed={a.volte === v} onclick={() => (a.volte = v)}>{v === 1 ? '1 volta' : `${v} volte`}</button>{/each}
      </div>
    </div>
  {:else}
    <label class="field"><span class="lbl">Ingressi</span><input class="inp" type="number" min="1" max="500" bind:value={a.ingressi} /></label>
    <div class="field">
      <span class="lbl titolo-c">Quando si entra
        <Fumetto tema="gli orari del carnet">Con gli orari di un corso, al tornello vale solo nella fascia dei turni di quel corso, come un abbonamento.</Fumetto></span>
      <div class="seg" style:--n={2} use:impila role="group" aria-label="Quando si entra">
        <button type="button" aria-pressed={!a.aOrario} onclick={() => (a.aOrario = false)}>Entrata libera</button>
        <button type="button" aria-pressed={a.aOrario} onclick={() => (a.aOrario = true)}>Negli orari di un corso</button>
      </div>
    </div>
    {#if a.aOrario}
      <label class="field"><span class="lbl">Corso</span>
        <select class="inp" bind:value={a.corsoId}>
          <option value="" disabled>Scegli il corso</option>
          {#each corsi as c (c.id)}<option value={c.id}>{c.nome}</option>{/each}
        </select>
      </label>
    {/if}
  {/if}
  <div class="due date">
    <label class="field"><span class="lbl">Dal</span><input class="inp" type="date" bind:value={a.dal} /></label>
    {#if a.tipo === 'CARNET'}
      <div class="field">
        <span class="lbl titolo-c">Fino al <Fumetto tema="la fine del carnet">Facoltativo: vuoto, il carnet non scade.</Fumetto></span>
        <input class="inp" type="date" bind:value={a.al} min={a.dal} aria-label="Fino al" />
      </div>
    {:else}
      <label class="field"><span class="lbl">Fino al</span><input class="inp" type="date" bind:value={a.al} min={a.dal} /></label>
    {/if}
  </div>
  <div class="field">
    <span class="lbl titolo-c">Importo (€) <Fumetto tema="l'importo">Facoltativo. Per esempio 35 o 35,50.</Fumetto></span>
    <input class="inp" inputmode="decimal" bind:value={a.importo} aria-label="Importo (€)" aria-invalid={importoErrato} aria-describedby={importoErrato ? 'err-importo-abb' : undefined} />
    {#if importoErrato}<ErroreCampo id="err-importo-abb">Scrivi l'importo in euro, per esempio 35 o 35,50.</ErroreCampo>{/if}
  </div>
</ModuloFoglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
</style>
