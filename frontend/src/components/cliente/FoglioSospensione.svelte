<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import RigaSwitch from '../RigaSwitch.svelte';
  import { api, type Abbonamento, type Restituzione } from '../../lib/api';
  import { iso } from '../../lib/date';
  import { impila } from '../../lib/impila';
  import { euro } from '../../lib/numeri';
  import { giorniTesto, nomeAbbonamento, testoRestituzione, type Salva } from '../../lib/scheda';

  /**
   * Il foglio della sospensione di un abbonamento (ADR 0024): dal e fino al, il motivo e, secondo la regola della stagione,
   * cosa si restituisce (giorni in più o credito nel borsellino, a volte a scelta del cliente; dipende dal certificato).
   */
  let { abbonamento: a, salva, chiudi }: { abbonamento: Abbonamento; salva: Salva; chiudi: () => void } = $props();

  const tra = (giorni: number) => iso(new Date(Date.now() + giorni * 86400000));
  let dal = $state(iso(new Date()));
  let al = $state(untrack(() => tra(13)));
  let motivo = $state('');
  let certificato = $state(false);
  let scelta = $state<'ALLUNGA' | 'BORSELLINO' | ''>('');
  /** cosa restituisce la regola per lo stop scritto (null = non si applica: si allungano tutti i giorni) */
  let restituzione = $state<Restituzione | null>(null);

  $effect(() => {
    const chiesta = `${dal}|${al}|${certificato}`;
    if (!dal || !al || al < dal) {
      restituzione = null;
      return;
    }
    api.restituzione(a.id, dal, al, certificato)
      .then((r) => { if (chiesta === `${dal}|${al}|${certificato}`) restituzione = r ?? null; })
      .catch(() => (restituzione = null));
  });

  const periodoValido = $derived(!!dal && !!al && al >= dal);
  const testo = $derived(periodoValido ? testoRestituzione({ dal, al }, restituzione) : null);

  function sospendi() {
    const r = restituzione;
    const sceltaFinale = r?.modo === 'A_SCELTA' ? scelta || null : null;
    const fatto = !r ? 'la scadenza si allunga di altrettanti giorni'
      : r.modo === 'NESSUNA' ? 'non si restituisce niente'
      : (r.modo === 'A_SCELTA' ? sceltaFinale : r.modo) === 'BORSELLINO' ? `${euro(r.importo)} nel borsellino`
      : `l'abbonamento si allunga di ${giorniTesto(r.giorniRestituiti)}`;
    return salva(() => api.sospendi(a.id, { dal, al, motivo: motivo || null, certificato, restituzione: sceltaFinale }), `Abbonamento sospeso: ${fatto}.`);
  }
</script>

<Foglio titolo={`Sospendi l'abbonamento ${nomeAbbonamento(a)}`} {chiudi} troncaTitolo>
  <ModuloFoglio primario="Sospendi l'abbonamento" {chiudi} onsalva={sospendi} lavoroTesto="Sospendo…"
                disabilitato={!dal || !al || (restituzione?.modo === 'A_SCELTA' && !scelta)}>
    <div class="due date">
      <label class="field"><span class="lbl">Dal</span><input class="inp" type="date" bind:value={dal} /></label>
      <label class="field"><span class="lbl">Fino al</span><input class="inp" type="date" bind:value={al} min={dal} /></label>
    </div>
    <label class="field"><span class="lbl">Motivo</span><input class="inp" bind:value={motivo} placeholder="Per esempio: infortunio" /></label>
    {#if restituzione}
      <RigaSwitch etichetta={`Certificato entro ${restituzione.settimaneCertificato === 1 ? 'una settimana' : `${restituzione.settimaneCertificato} settimane`}`} bind:acceso={certificato}>
        {#snippet spiega()}Il certificato medico va consegnato entro quel termine dall'inizio dello stop: decide cosa si restituisce.{/snippet}
      </RigaSwitch>
    {/if}
    {#if testo}
      <span class="small muted titolo-c" role="status">{testo.riga}{#if testo.perche}<Fumetto tema="la restituzione">{testo.perche}</Fumetto>{/if}</span>
    {/if}
    {#if restituzione?.modo === 'A_SCELTA'}
      <div class="field">
        <span class="lbl">Come riavere le settimane</span>
        <div class="seg" style:--n={2} use:impila role="group" aria-label="Come riavere le settimane">
          <button type="button" aria-pressed={scelta === 'ALLUNGA'} onclick={() => (scelta = 'ALLUNGA')}>Allunga di {giorniTesto(restituzione.giorniRestituiti)}</button>
          <button type="button" aria-pressed={scelta === 'BORSELLINO'} onclick={() => (scelta = 'BORSELLINO')}>{euro(restituzione.importo)} nel borsellino</button>
        </div>
      </div>
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
</style>
