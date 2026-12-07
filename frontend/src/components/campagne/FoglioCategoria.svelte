<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import ConfermaPeggiorano from './ConfermaPeggiorano.svelte';
  import { api, ePeggiorano, type Campagna, type RichiestaCampagna } from '../../lib/api';
  import { nomeCriterio } from '../../lib/campagne';

  /**
   * «Correggi la categoria…» (ADR 0026, 5 e 6a; permesso «Campagne»): una richiesta nuova arrivata entro la chiusura delle
   * precedenze passa a mano a un'altra categoria (un criterio o «Ordine di arrivo»), o torna al calcolo. La nota è obbligatoria
   * e resta nello storico. Dopo la fotografia delle precedenze può far scendere altre richieste: il server risponde 409
   * `POSIZIONI_PEGGIORANO` e il foglio chiede la conferma a due tocchi, con il numero.
   */
  let { campagna, richiesta, chiudi, fatto }: {
    campagna: Campagna; richiesta: RichiestaCampagna; chiudi: () => void; fatto: (r: RichiestaCampagna) => void;
  } = $props();

  const categorie = $derived([...campagna.criteri.map((c, i) => ({ indice: i + 1, nome: nomeCriterio(c) })), { indice: campagna.criteri.length + 1, nome: 'Ordine di arrivo' }]);
  const attuale = untrack(() => richiesta.categoria?.indice ?? campagna.criteri.length + 1);
  let scelta = $state(String(attuale));
  let nota = $state('');
  let peggiorano = $state<number | null>(null);

  const cambia = $derived(scelta === 'calcolo' || scelta !== String(attuale));
  const valido = $derived(cambia && nota.trim().length >= 1 && nota.trim().length <= 300);

  async function correggi(confermaPeggiorano = false): Promise<false | undefined> {
    try {
      fatto(await api.categoriaRichiesta(richiesta.id, { indice: scelta === 'calcolo' ? null : Number(scelta), nota: nota.trim(), ...(confermaPeggiorano ? { confermaPeggiorano: true } : {}) }));
      return undefined;
    } catch (e) {
      const p = ePeggiorano(e);
      if (p == null) throw e;
      peggiorano = p;
      return false;
    }
  }
  const ora = $derived(richiesta.categoria ? `${richiesta.categoria.indice} · ${richiesta.categoria.nome}${richiesta.categoria.corretta ? ' (corretta a mano)' : ''}` : '');
</script>

<Foglio titolo="Correggi la categoria" {chiudi}>
  <ModuloFoglio primario="Correggi la categoria" {chiudi} onsalva={() => correggi(false)} disabilitato={!valido || peggiorano != null}>
    <p class="muted small nomargin">{richiesta.nome} {richiesta.cognome}{richiesta.codice ? ` · ${richiesta.codice}` : ''}{ora ? ` · ora ${ora}` : ''}</p>
    <label class="field"><span class="lbl">Categoria</span>
      <select class="inp" bind:value={scelta} aria-label="Categoria" onchange={() => (peggiorano = null)}>
        {#each categorie as c (c.indice)}<option value={String(c.indice)}>{c.indice} · {c.nome}</option>{/each}
        <option value="calcolo">Torna al calcolo</option>
      </select>
    </label>
    <label class="field"><span class="lbl">Perché</span>
      <textarea class="inp nota" rows="3" maxlength="300" bind:value={nota} aria-label="Perché la correggi" aria-invalid={!nota.trim()}></textarea>
      <span class="muted small conta">{nota.length}/300</span>
    </label>
    {#if peggiorano != null}<ConfermaPeggiorano quante={peggiorano} azione="Correggi comunque" conferma={() => correggi(true)} />{/if}
  </ModuloFoglio>
</Foglio>

<style>
  .nomargin { margin: 0; }
  .nota { min-height: 88px; resize: vertical; font: inherit; }
  .conta { text-align: right; white-space: nowrap; }
</style>
