<script lang="ts">
  import Fumetto from '../../Fumetto.svelte';
  import Icona from '../../Icona.svelte';
  import type { Scorrimento } from '../../../lib/api';
  import { dividiPoi, rigaPoi, testoAltre, testoAspettano, testoSenzaCandidati } from '../../../lib/scorrimentoCampagna';

  /**
   * A lato della persona corrente (sotto, sul telefono): «Poi» con le prossime tre righe, «e altre N persone» e le saltate; «Aspettano risposta»
   * (le proposte aperte, con quante scadono oggi, apre le riconferme in attesa) e «Posti senza candidati» (turni con posto che nessuno in coda ha scelto,
   * apre la griglia del corso). «Passa alla prossima» non cambia la graduatoria: la riga saltata dice «torna dopo gli altri» e conserva la sua posizione.
   */
  let { scorrimento, aspettanoHref, grigliaHref }: {
    scorrimento: Scorrimento;
    /** dove porta «Aspettano risposta» (le proposte che aspettano di una campagna) */
    aspettanoHref: string;
    /** dove porta «Posti senza candidati» (la griglia del corso dei turni) */
    grigliaHref: (corsoId: string) => string;
  } = $props();

  const poi = $derived(dividiPoi(scorrimento.poi));
  const senza = $derived(scorrimento.postiSenzaCandidati);
  const nome = (r: { nome: string; cognome: string }) => `${r.nome} ${r.cognome}`;
</script>

<section class="card poi" aria-label="Poi">
  <h2 class="ttl">Poi<Fumetto tema="chi si salta resta in coda">Chi viene saltato resta in coda, in fondo, con il segno «saltata»: la sua posizione in graduatoria non cambia. Con «Metti in lista d'attesa…» esce dalla coda.</Fumetto></h2>
  <ul class="righe">
    {#each poi.prossime as r (r.richiestaId)}
      <li class="r"><b>{nome(r)}</b><span>{rigaPoi(r)}</span></li>
    {:else}
      {#if !poi.saltate.length}<li class="r"><span>Nessun altro in coda.</span></li>{/if}
    {/each}
    {#if poi.altre > 0}<li class="r"><span>{testoAltre(poi.altre)}</span></li>{/if}
    {#each poi.saltate as r (r.richiestaId)}
      <li class="r"><span class="nm"><b>{nome(r)}</b><span class="pill">saltata</span></span><span>{rigaPoi(r)}</span></li>
    {/each}
  </ul>
</section>

<a class="poi-btn" href={aspettanoHref}>
  <span class="t"><b>Aspettano risposta</b><span>{testoAspettano(scorrimento.aspettano)}</span></span>
  <span class="pill" class:warn={scorrimento.aspettano.scadonoOggi > 0}>{scorrimento.aspettano.proposte}</span>
  <Icona nome="dx" />
</a>

<section class="poi-blocco" aria-label="Posti senza candidati">
  {#if senza.length}
    <a class="poi-btn" href={grigliaHref(senza[0].corsoId)}>
      <span class="t"><b>Posti senza candidati</b><span>{senza.length === 1 ? testoSenzaCandidati(senza[0]) : `${testoSenzaCandidati(senza[0])} e altri ${senza.length - 1}`}</span></span>
      <span class="pill">{senza.length}</span>
      <Icona nome="dx" />
    </a>
  {:else}
    <div class="poi-btn spento"><span class="t"><b>Posti senza candidati</b><span>Nessuno: ogni posto ha qualcuno in coda.</span></span><span class="pill">0</span></div>
  {/if}
</section>

<style>
  .poi { display: flex; flex-direction: column; padding: var(--space-14) var(--space-16) var(--space-6); min-width: 0; }
  .ttl { display: flex; align-items: center; gap: var(--space-6); margin: 0 0 var(--space-4); font-size: var(--text-xl); }
  .righe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .r { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-10) 0; border-top: 1px solid var(--line-soft); min-width: 0; }
  .r:first-child { border-top: none; }
  .r b { font-weight: 600; font-size: var(--text-md); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .r > span { font-size: var(--text-sm); color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nm { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .nm b { min-width: 0; }
  .poi-btn { display: flex; align-items: center; gap: var(--space-10); min-height: 52px; width: 100%; box-sizing: border-box; padding: var(--space-8) var(--space-8) var(--space-8) var(--space-14); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface); text-align: left; color: var(--ink); text-decoration: none; }
  a.poi-btn:hover { background: var(--surface-sunken); }
  .poi-btn.spento { color: var(--muted); }
  .poi-btn .t { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .poi-btn b { font-weight: 600; font-size: var(--text-md); white-space: nowrap; }
  .poi-btn .t > span { font-size: var(--text-sm); color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .poi-btn :global(.ic) { width: 18px; height: 18px; color: var(--chevron); flex-shrink: 0; }
  .poi-blocco { display: contents; }
</style>
