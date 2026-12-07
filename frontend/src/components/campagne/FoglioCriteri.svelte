<script lang="ts">
  import { untrack } from 'svelte';
  import ElencoModificabile from '../ElencoModificabile.svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type Campagna, type CriterioCampagna, type GruppoClienti, type TipoCriterio } from '../../lib/api';
  import { nomeCriterio } from '../../lib/campagne';
  import { impila } from '../../lib/impila';

  /**
   * «Criteri della graduatoria» di una campagna (ADR 0026, 5; permesso «Campagne»): l'elenco in ordine, come in Impostazioni ›
   * Campagne di iscrizione. Si riordina con la maniglia, si toglie un criterio, si aggiunge «Frequentava», «Fratello» o un
   * gruppo; «Ordine di arrivo» è sempre in fondo e non si sposta. Dalla prima richiesta nuova i criteri non cambiano più
   * (il server risponde 409 `CRITERI_BLOCCATI` e la pagina non offre più «Modifica…»).
   */
  let { campagna, chiudi, fatto }: { campagna: Campagna; chiudi: () => void; fatto: (criteri: CriterioCampagna[]) => void } = $props();

  interface Criterio { id: string; tipo: TipoCriterio; gruppoId: string | null; gruppoNome: string | null }
  const idCriterio = (c: { tipo: TipoCriterio; gruppoId: string | null; gruppoNome: string | null }) => `${c.tipo}:${c.gruppoId ?? c.gruppoNome ?? ''}`;
  let criteri = $state<Criterio[]>(untrack(() => campagna.criteri.map((c) => ({ ...c, id: idCriterio(c) }))));
  let gruppi = $state<GruppoClienti[]>([]);
  let aggiunta = $state<{ tipo: TipoCriterio; gruppoId: string } | null>(null);
  api.gruppi().then((g) => (gruppi = Array.isArray(g) ? g : [])).catch(() => (gruppi = []));

  const eliminato = (c: Criterio) => c.tipo === 'GRUPPO' && c.gruppoId == null;
  function riordina(ids: string[]) {
    criteri = ids.map((id) => criteri.find((c) => c.id === id)!).filter(Boolean);
  }
  const togli = (c: Criterio) => { criteri = criteri.filter((x) => x.id !== c.id); };
  const haFreq = $derived(criteri.some((c) => c.tipo === 'FREQUENTAVA'));
  const haFratello = $derived(criteri.some((c) => c.tipo === 'FRATELLO'));
  const gruppiLiberi = $derived(gruppi.filter((g) => !criteri.some((c) => c.tipo === 'GRUPPO' && c.gruppoId === g.id)));
  function apriAggiunta() {
    aggiunta = { tipo: !haFreq ? 'FREQUENTAVA' : !haFratello ? 'FRATELLO' : 'GRUPPO', gruppoId: gruppiLiberi[0]?.id ?? '' };
  }
  const aggiuntaOk = $derived(!!aggiunta && (aggiunta.tipo === 'GRUPPO' ? !!aggiunta.gruppoId : aggiunta.tipo === 'FREQUENTAVA' ? !haFreq : !haFratello));
  function aggiungi() {
    if (!aggiunta || !aggiuntaOk) return;
    const g = gruppi.find((x) => x.id === aggiunta!.gruppoId);
    const c = { tipo: aggiunta.tipo, gruppoId: aggiunta.tipo === 'GRUPPO' ? aggiunta.gruppoId : null, gruppoNome: aggiunta.tipo === 'GRUPPO' ? (g?.nome ?? null) : null };
    criteri = [...criteri, { ...c, id: idCriterio(c) }];
    aggiunta = null;
  }

  async function salva() {
    // un criterio con un gruppo eliminato non dà più precedenza a nessuno: non si rimanda al server
    fatto(await api.salvaCriteriCampagna(campagna.id, criteri.filter((c) => !eliminato(c)).map(({ tipo, gruppoId }) => ({ tipo, gruppoId }))));
  }
</script>

<Foglio titolo="Criteri della graduatoria" {chiudi}>
  <ModuloFoglio primario="Salva i criteri" {chiudi} onsalva={salva}>
    <p class="muted small nomargin nome-c">{campagna.nome}<Fumetto tema="l'ordine dei criteri">Chi soddisfa il primo criterio passa davanti: trascina per cambiare l'ordine.</Fumetto></p>
    <div class="elenco">
      <ElencoModificabile elementi={criteri} nome={(c) => nomeCriterio(c)} nomeElemento="criterio" conferma="Rimuovi?" haInterruttore={() => false} soloCestino
        riga={rigaCriterio} onriordina={riordina} onaggiungi={apriAggiunta} onelimina={togli} />
      <div class="arrivo" aria-label="Ordine di arrivo, sempre ultimo">
        <b>Ordine di arrivo</b><span class="muted small">sempre in fondo: a parità, chi ha chiesto prima</span>
      </div>
      {#if aggiunta}
        <div class="aggiunta" role="group" aria-label="Aggiungi un criterio">
          <div class="seg" style:--n="3" use:impila role="group" aria-label="Tipo di criterio">
            <button type="button" aria-pressed={aggiunta.tipo === 'FREQUENTAVA'} disabled={haFreq} onclick={() => (aggiunta!.tipo = 'FREQUENTAVA')}>Frequentava</button>
            <button type="button" aria-pressed={aggiunta.tipo === 'FRATELLO'} disabled={haFratello} onclick={() => (aggiunta!.tipo = 'FRATELLO')}>Fratello</button>
            <button type="button" aria-pressed={aggiunta.tipo === 'GRUPPO'} disabled={!gruppiLiberi.length} onclick={() => (aggiunta!.tipo = 'GRUPPO')}>Gruppo</button>
          </div>
          {#if aggiunta.tipo === 'GRUPPO'}
            <select class="inp" bind:value={aggiunta.gruppoId} aria-label="Gruppo">
              {#each gruppiLiberi as g (g.id)}<option value={g.id}>{g.nome}</option>{/each}
            </select>
          {/if}
          <div class="azioni-a">
            <button type="button" class="btn btn-ghost btn-sm" onclick={() => (aggiunta = null)}>Annulla</button>
            <button type="button" class="btn btn-secondary btn-sm" disabled={!aggiuntaOk} onclick={aggiungi}>Aggiungi il criterio</button>
          </div>
        </div>
      {/if}
    </div>
  </ModuloFoglio>
</Foglio>

{#snippet rigaCriterio(c: Criterio)}
  <span class="crit"><b>{nomeCriterio(c)}</b>{#if eliminato(c)}<span class="tag t-altro">Eliminato</span>{/if}</span>
{/snippet}

<style>
  .nomargin { margin: 0; }
  .nome-c { display: flex; align-items: center; gap: var(--space-4); }
  .elenco { display: flex; flex-direction: column; gap: var(--space-10); }
  .crit { display: inline-flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .arrivo { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-10) var(--space-12); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .aggiunta { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-12); border: 1px dashed var(--line-dashed); border-radius: var(--radius-md); }
  .aggiunta select.inp { appearance: auto; height: 44px; }
  .azioni-a { display: flex; justify-content: flex-end; gap: var(--space-8); }
  .aggiunta :global(.seg button) { min-height: 44px; }
</style>
