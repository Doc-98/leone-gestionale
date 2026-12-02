<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from './Foglio.svelte';
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import { alternaVoce, bozzaValida, stessaBarra, VOCI_BARRA, type VoceNav } from '../lib/barraBasso';

  /**
   * «Personalizza la barra»: l'elenco delle voci che l'account può vedere, come chip con la ✓ sulle scelte. Ne servono
   * esattamente quattro e l'ordine nella barra è quello in cui si scelgono. «Ripristina» torna alle predefinite del ruolo
   * (nella bozza: conta solo con «Salva la barra»). Annulla, Esc, il tocco fuori e «Chiudi» chiudono senza salvare.
   */
  let { voci, attuale, predefinite, salva, chiudi }: {
    /** Le voci permesse, nell'ordine dell'elenco. */
    voci: VoceNav[];
    /** Le voci che sono ora nella barra, nel loro ordine. */
    attuale: string[];
    /** Le predefinite del ruolo (già filtrate per i permessi). */
    predefinite: string[];
    salva: (voci: string[]) => void;
    chiudi: () => void;
  } = $props();

  // la bozza parte dalla barra com'è adesso
  let bozza = $state<string[]>(untrack(() => [...attuale]));
  const permesse = $derived(voci.map((v) => v.id));
  const valida = $derived(bozzaValida(bozza, permesse));
  const cambiata = $derived(!stessaBarra(bozza, attuale));
  const piena = $derived(bozza.length >= VOCI_BARRA);
  const perId = $derived(new Map(voci.map((v) => [v.id, v])));
  const celle = $derived(Array.from({ length: VOCI_BARRA }, (_, i) => perId.get(bozza[i] ?? '') ?? null));
</script>

<Foglio titolo="Personalizza la barra" {chiudi} dalBasso>
  <p class="muted small nomargin riga-s"><span class="t-s">Scegli le {VOCI_BARRA} voci della barra in basso.</span><Fumetto tema="la barra in basso">Nella barra le voci stanno nell'ordine in cui le scegli. Con {VOCI_BARRA} voci scelte, togli un segno per sceglierne un'altra. Le altre voci restano in «Altro».</Fumetto></p>

  <div class="chips" role="group" aria-label="Voci della barra">
    {#each voci as v (v.id)}
      {@const scelta = bozza.includes(v.id)}
      <button type="button" class="chip" aria-pressed={scelta} aria-disabled={piena && !scelta ? 'true' : undefined}
              onclick={() => (bozza = alternaVoce(bozza, v.id, permesse))}>
        {#if scelta}<Icona nome="check" />{/if}{v.breve}
      </button>
    {/each}
  </div>

  <div class="anteprima" role="status" aria-label="La barra">
    <span class="sr">{valida ? `Nella barra: ${bozza.map((id) => perId.get(id)?.breve).join(', ')}.` : `Scelte ${bozza.length} voci su ${VOCI_BARRA}.`}</span>
    {#each celle as c, i (i)}
      <span class="cella" class:vuota={!c} aria-hidden="true">
        {#if c}<Icona nome={c.icona} /><span class="nome">{c.breve}</span>{:else}<span class="nome">{i + 1}</span>{/if}
      </span>
    {/each}
  </div>

  <button type="button" class="btn btn-sm btn-quieto sx" onclick={() => (bozza = [...predefinite])}><Icona nome="annulla" />Ripristina</button>

  <div class="azioni">
    <button type="button" class="btn btn-secondary" onclick={chiudi}>Annulla</button>
    <button type="button" class="btn btn-primary grow" disabled={!valida || !cambiata} onclick={() => { salva([...bozza]); chiudi(); }}>Salva la barra</button>
  </div>
</Foglio>

<style>
  .riga-s { display: flex; align-items: center; gap: var(--space-6); }
  .t-s { min-width: 0; }
  .anteprima { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-6); }
  .cella { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-2); min-height: 56px; min-width: 0; padding: 0 var(--space-2);
    border-radius: var(--radius-sm); background: var(--surface); border: 1px solid var(--line); color: var(--cloro-ink); font-size: var(--text-2xs); font-weight: 600; }
  .cella.vuota { background: transparent; border-style: dashed; border-color: var(--line-dashed); color: var(--muted); }
  .cella :global(.ic) { width: 20px; height: 20px; }
  .nome { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .azioni { display: flex; gap: var(--space-8); }
</style>
