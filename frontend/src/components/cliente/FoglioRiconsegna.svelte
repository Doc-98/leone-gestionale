<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import Icona from '../Icona.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import RigaSwitch from '../RigaSwitch.svelte';
  import { api, ErroreApi, messaggioErrore, type Braccialetto, type MetodoPagamento, type RegoleBorsellino, type StatoCreditiBraccialetto } from '../../lib/api';
  import { lettoreChip, lettoreSimulato } from '../../lib/chip.svelte';
  import { impila } from '../../lib/impila';
  import { euro } from '../../lib/numeri';
  import { crediti as nCrediti } from '../../lib/plurali';
  import { scelteRiconsegna, type Salva } from '../../lib/scheda';

  /**
   * Il foglio della riconsegna di un braccialetto (ADR 0025): la cauzione (in denaro, nel borsellino o trattenuta), i crediti di
   * phon e docce se è l'ultimo braccialetto attivo (prima si leggono, dal lettore o dal display della macchina) e con cosa si
   * restituiscono i soldi. Dopo la riconsegna il braccialetto si azzera, perché chi lo riceverà non trovi i crediti di un altro.
   */
  let { braccialetto: b, regole, metodi, chip, ultimoAttivo, salva, chiudi }: {
    braccialetto: Braccialetto; regole: RegoleBorsellino | null; metodi: MetodoPagamento[]; chip: StatoCreditiBraccialetto | null; ultimoAttivo: boolean;
    salva: Salva;
    chiudi: () => void;
  } = $props();

  const lettore = $derived(lettoreChip(chip).lettore);
  let r = $state({
    ...untrack(() => scelteRiconsegna(regole, ultimoAttivo, !!chip?.sulBraccialetto, metodi[0]?.id ?? '')),
    display: '', letti: null as number | null,
  });
  let erroreLettura = $state('');

  const nCauz = $derived((regole?.cauzioneRiconsegna !== 'BORSELLINO' ? 1 : 0) + (regole?.cauzioneRiconsegna !== 'DENARO' ? 1 : 0) + 1);
  const dove = (m: string | null) => (m === 'DENARO' ? 'in denaro' : 'nel borsellino');

  /** Legge i crediti del braccialetto (dal lettore, o quelli scritti dal display): il registro si allinea. */
  async function leggi(daDisplay: boolean) {
    erroreLettura = '';
    try {
      if (lettore?.tipo === 'simulato') lettoreSimulato.appoggia(b.codice);
      const e = daDisplay ? await api.leggiChip(b.id, { crediti: Number(r.display) })
        : await api.leggiChip(b.id, { memoria: await lettore!.leggi(chip!.accesso!) });
      if (e.inSospeso) throw new Error("Ricarica in sospeso: su questo braccialetto ce n'è una non registrata.\nRegistrala o annullala: dal borsellino, prima della riconsegna.");
      r.letti = e.crediti;
      r.saldoChip = 'letto';
    } catch (e) {
      erroreLettura = e instanceof ErroreApi || !(e instanceof Error) ? messaggioErrore(e) : e.message;
    }
  }

  /** Dopo la riconsegna il braccialetto si azzera: dice com'è andata, e cosa fare se non è riuscito. */
  async function azzera(): Promise<string> {
    if (!chip?.sulBraccialetto) return '';
    if (!lettore) return ' Azzera i crediti sul braccialetto prima di darlo a qualcun altro.';
    try {
      if (lettore.tipo === 'simulato') lettoreSimulato.appoggia(b.codice);
      const memoria = await lettore.leggi(chip.accesso!);
      const a = await api.azzeraChip(b.id, memoria);
      await lettore.scrivi(memoria.uid, a.scrivi, chip.accesso!);
      await api.leggiChip(b.id, { memoria: await lettore.leggi(chip.accesso!) });
      return ' Braccialetto azzerato.';
    } catch (e) {
      return ` Non sono riuscito ad azzerarlo (${e instanceof Error ? e.message : e}): fallo prima di darlo a qualcun altro.`;
    }
  }

  function conferma() {
    return salva(async () => {
      const esito = await api.riconsegnaBraccialetto(b.id, { cauzione: r.cauzione, crediti: r.crediti ? r.modoCrediti : null,
        metodoId: r.cauzione === 'DENARO' || (r.crediti && r.modoCrediti === 'DENARO') ? r.metodoId || null : null });
      return { esito, azzerato: await azzera() };
    }, ({ esito, azzerato }) => {
      const parti = [esito.cauzione > 0 ? `cauzione di ${euro(esito.cauzione)} restituita ${dove(esito.modoCauzione)}` : esito.modoCauzione === 'TRATTIENI' ? 'cauzione trattenuta' : '',
        esito.crediti > 0 ? `${nCrediti(esito.crediti)} rimborsati ${dove(esito.modoCrediti)} (${euro(esito.valoreCrediti)})` : ''].filter(Boolean);
      return `${b.codice} riconsegnato${parti.length ? ': ' + parti.join(', ') : ''}.${azzerato}`;
    });
  }
</script>

<Foglio titolo={`Riconsegna il braccialetto ${b.codice}`} {chiudi} troncaTitolo>
  <ModuloFoglio primario="Registra la riconsegna" {chiudi} onsalva={conferma} errore={erroreLettura} lavoroTesto="Registro…"
                disabilitato={r.crediti && r.saldoChip === 'da_leggere'}>
    <div class="field">
      <span class="lbl titolo-c">La cauzione
        <Fumetto tema="la cauzione">{regole?.cauzione ? `Sono ${euro(regole.cauzione)}, se pagata.` : 'Si restituisce, se è stata pagata.'}</Fumetto></span>
      <div class="seg" style:--n={nCauz} use:impila role="group" aria-label="La cauzione">
        {#if regole?.cauzioneRiconsegna !== 'BORSELLINO'}<button type="button" aria-pressed={r.cauzione === 'DENARO'} onclick={() => (r.cauzione = 'DENARO')}>In denaro</button>{/if}
        {#if regole?.cauzioneRiconsegna !== 'DENARO'}<button type="button" aria-pressed={r.cauzione === 'BORSELLINO'} onclick={() => (r.cauzione = 'BORSELLINO')}>Nel borsellino</button>{/if}
        <button type="button" aria-pressed={r.cauzione === 'TRATTIENI'} onclick={() => (r.cauzione = 'TRATTIENI')}>Trattenuta</button>
      </div>
    </div>
    {#if ultimoAttivo}
      <RigaSwitch etichetta="Rimborsa i crediti" bind:acceso={r.crediti}>
        {#snippet spiega()}Rimborsa i crediti di phon e docce che restano.{/snippet}
      </RigaSwitch>
      {#if r.crediti && chip?.sulBraccialetto}
        <div class="chip-ric">
          {#if r.saldoChip === 'letto'}
            <span class="small">Sul braccialetto: <strong>{nCrediti(r.letti ?? 0)}</strong>, si rimborsano questi.</span>
          {:else}
            <span class="small titolo-c">Leggi i crediti prima di rimborsarli.
              <Fumetto tema="i crediti sul braccialetto">I crediti veri sono sul braccialetto: leggili con il lettore o scrivi quelli che mostra la macchina.</Fumetto></span>
            {#if lettore}<button type="button" class="btn btn-secondary btn-sm sx" onclick={() => leggi(false)}><Icona nome="nfc" />Leggi i crediti</button>{/if}
            <div class="field">
              <span class="lbl">Crediti sul display</span>
              <div class="row a-capo">
                <input class="inp m corto" type="number" min="0" step="1" bind:value={r.display} aria-label="Crediti sul display" />
                <button type="button" class="btn btn-secondary btn-sm" disabled={r.display === '' || Number(r.display) < 0} onclick={() => leggi(true)}>Usa questi crediti</button>
              </div>
            </div>
            <RigaSwitch etichetta="Non riesco a leggerlo" acceso={r.saldoChip === 'ultimo'} onchange={(v) => (r.saldoChip = v ? 'ultimo' : 'da_leggere')}>
              {#snippet spiega()}Rimborsa l'ultimo saldo visto: potrebbe essere più alto del vero.{/snippet}
            </RigaSwitch>
          {/if}
        </div>
      {/if}
      {#if r.crediti && regole?.cauzioneRiconsegna === 'A_SCELTA'}
        <div class="field">
          <span class="lbl">Dove vanno i crediti</span>
          <div class="seg" style:--n={2} use:impila role="group" aria-label="Dove vanno i crediti">
            <button type="button" aria-pressed={r.modoCrediti === 'BORSELLINO'} onclick={() => (r.modoCrediti = 'BORSELLINO')}>Nel borsellino</button>
            <button type="button" aria-pressed={r.modoCrediti === 'DENARO'} onclick={() => (r.modoCrediti = 'DENARO')}>In denaro</button>
          </div>
        </div>
      {/if}
    {:else}
      <p class="muted small nomargin titolo-c">I crediti restano al cliente.
        <Fumetto tema="i crediti">Ha altri braccialetti attivi: i crediti di phon e docce restano a lui.</Fumetto></p>
    {/if}
    {#if r.cauzione === 'DENARO' || (r.crediti && r.modoCrediti === 'DENARO')}
      <label class="field"><span class="lbl">Soldi restituiti con</span>
        <select class="inp" bind:value={r.metodoId}>{#each metodi as m (m.id)}<option value={m.id}>{m.nome}</option>{/each}</select>
      </label>
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
  .chip-ric { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-8) var(--space-10); border-radius: var(--radius-sm); border: 1px dashed var(--line-dashed); }
  .chip-ric .corto { width: 120px; height: 36px; }
</style>
