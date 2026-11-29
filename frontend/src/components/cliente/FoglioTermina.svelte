<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import RigaSwitch from '../RigaSwitch.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import { api, type Abbonamento, type Rimborso } from '../../lib/api';
  import { iso } from '../../lib/date';
  import { impila } from '../../lib/impila';
  import { euro } from '../../lib/numeri';
  import { calcoloRimborso, nomeAbbonamento, testoRimborso, type Salva } from '../../lib/scheda';

  /**
   * Il foglio «Termina l'abbonamento»: con il recesso (di base sì) le rate non ancora pagate non sono più dovute e quanto
   * spetta si rimborsa; se la regola lascia scegliere, si sceglie dove (borsellino o denaro). Il rimborso si calcola
   * all'apertura; se il calcolo non arriva la riga lo dice e si può riprovare. «Torna indietro» è l'uscita (non «Annulla»,
   * che qui sarebbe ambiguo). Il «fatto» dice cosa è successo: rate non più dovute e rimborso.
   */
  let { abbonamento: a, salva, chiudi }: { abbonamento: Abbonamento; salva: Salva; chiudi: () => void } = $props();

  const oggi = iso(new Date());
  /** Il calcolo del rimborso: in corso, riuscito (anche «niente da rimborsare», che è `undefined`) o non arrivato. */
  let calcolo = $state<'in-corso' | 'fatto' | 'errore'>('in-corso');
  let rimborso = $state<Rimborso | undefined>();
  let recesso = $state(true);
  let modo = $state<'BORSELLINO' | 'DENARO'>('BORSELLINO');
  const scegli = $derived(!!rimborso && rimborso.modo === 'A_SCELTA' && rimborso.importo > 0);

  async function calcola() {
    calcolo = 'in-corso';
    try {
      rimborso = await api.recesso(a.id, oggi);
      calcolo = 'fatto';
    } catch {
      rimborso = undefined;
      calcolo = 'errore';
    }
  }
  untrack(calcola);

  function termina() {
    const conRecesso = recesso;
    const scelta = conRecesso && scegli ? modo : null;
    return salva(() => api.terminaAbbonamento(a.id, oggi, conRecesso, scelta), (esito) => {
      if (!conRecesso) return 'Abbonamento terminato oggi.';
      const r = esito.rimborso;
      const testo = r && r.importo > 0 ? (r.modo === 'DENARO' ? `${euro(r.importo)} da restituire in denaro` : `${euro(r.importo)} di credito nel borsellino`) : '';
      const parti = [esito.annullato > 0 ? `${euro(esito.annullato)} di rate non più dovute` : '', testo].filter(Boolean);
      return parti.length ? `Abbonamento terminato oggi con il recesso: ${parti.join(' e ')}.` : 'Abbonamento terminato oggi.';
    });
  }
</script>

<Foglio titolo={`Termina l'abbonamento ${nomeAbbonamento(a)}`} {chiudi} troncaTitolo>
  <ModuloFoglio primario="Termina l'abbonamento" pericolo uscita="Torna indietro" {chiudi} onsalva={termina} lavoroTesto="Termino…" disabilitato={recesso && calcolo === 'in-corso'}>
    <RigaSwitch etichetta="Recesso" bind:acceso={recesso}>
      {#snippet spiega()}Le rate non ancora pagate non sono più dovute.{/snippet}
    </RigaSwitch>
    {#if recesso}
      {#if calcolo === 'in-corso'}
        <StatoVuoto caricamento />
      {:else}
        <p class="small nomargin titolo-c">{calcolo === 'errore' ? 'Rimborso non calcolato' : testoRimborso(rimborso)}
          {#if calcolo === 'errore'}<button type="button" class="btn btn-secondary btn-sm" onclick={calcola}>Riprova</button>{/if}
          {#if rimborso && rimborso.importo > 0}<Fumetto tema="il rimborso">{calcoloRimborso(rimborso)}.</Fumetto>{/if}</p>
        {#if scegli}
          <div class="field">
            <span class="lbl">Dove va il rimborso</span>
            <div class="seg" style:--n={2} use:impila role="group" aria-label="Dove va il rimborso">
              <button type="button" aria-pressed={modo === 'BORSELLINO'} onclick={() => (modo = 'BORSELLINO')}>Nel borsellino</button>
              <button type="button" aria-pressed={modo === 'DENARO'} onclick={() => (modo = 'DENARO')}>In denaro</button>
            </div>
          </div>
        {/if}
      {/if}
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-8); }
</style>
