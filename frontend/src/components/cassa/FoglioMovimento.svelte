<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import AvvisoConferma from '../AvvisoConferma.svelte';
  import { eOltreAttesi, messaggioErrore, type TipoMovimentoCassa } from '../../lib/api';
  import type { MOVIMENTI } from '../../lib/cassa';
  import { numeroDa } from '../../lib/numeri';

  /**
   * «Registra un movimento» (soldi tolti o messi a mano nel cassetto) nel foglio, come ogni modulo con più di un campo:
   * il tipo (segmentato fino a tre), l'importo e una nota. Se `onregistra` fallisce l'errore sta nel foglio, sopra i
   * pulsanti, con i campi già scritti; se riesce il foglio si chiude da sé e il «fatto» lo scrive la card della cassa.
   * Un versamento o una spesa oltre i contanti attesi (ADR 0035) il server li rifiuta con un avviso: qui compare l'`AvvisoConferma`
   * con il suo testo; «Registra comunque» ripete con `forza`, «Lascia stare» lo toglie e lascia il foglio com'è. Cambiare tipo o
   * importo lo toglie (non vale più per il movimento nuovo).
   */
  let { tipi, chiudi, onregistra }: {
    tipi: typeof MOVIMENTI;
    chiudi: () => void;
    onregistra: (tipo: TipoMovimentoCassa, importo: number, descrizione: string, forza?: boolean) => Promise<unknown>;
  } = $props();

  let tipo = $state<TipoMovimentoCassa>('VERSAMENTO');
  let importo = $state('');
  let descrizione = $state('');
  const idCampo = $props.id();
  const scelto = $derived(tipi.find((t) => t.id === tipo) ?? tipi[0]);
  const valido = $derived((numeroDa(importo) ?? 0) > 0);

  /** Il testo dell'avviso del server, se c'è; `forzando`: la ripetizione con «Registra comunque» è in corso; `erroreForza`: se fallisce. */
  let avviso = $state('');
  let forzando = $state(false);
  let erroreForza = $state('');

  /** «Registra il movimento»: se il server avvisa, il foglio resta aperto con l'avviso (`false`: il foglio resta aperto, senza messaggio). */
  async function salva() {
    erroreForza = '';
    avviso = '';
    try {
      await onregistra(tipo, numeroDa(importo)!, descrizione.trim());
    } catch (e) {
      if (!eOltreAttesi(e)) throw e;
      avviso = e.message;
      return false;
    }
  }

  async function registraComunque() {
    forzando = true;
    erroreForza = '';
    try {
      await onregistra(tipo, numeroDa(importo)!, descrizione.trim(), true);
      chiudi();
    } catch (e) {
      avviso = '';
      erroreForza = messaggioErrore(e);
    } finally {
      forzando = false;
    }
  }
</script>

<Foglio titolo="Registra un movimento" {chiudi}>
  <ModuloFoglio primario="Registra il movimento" lavoroTesto="Registro…" {chiudi} disabilitato={!valido} inCorso={forzando} errore={erroreForza} onsalva={salva}>
    <div class="field">
      <span class="lbl" id="{idCampo}-tipo">Che movimento</span>
      <span class="seg" style:grid-template-columns={`repeat(${tipi.length}, minmax(0, 1fr))`} role="group" aria-labelledby="{idCampo}-tipo">
        {#each tipi as t (t.id)}<button type="button" aria-pressed={tipo === t.id} onclick={() => { tipo = t.id; avviso = ''; }}>{t.nome}</button>{/each}
      </span>
      <span class="muted small">{scelto.spiega}</span>
    </div>
    <label class="field"><span class="lbl">Importo</span>
      <input class="inp m" inputmode="decimal" bind:value={importo} oninput={() => (avviso = '')} placeholder="0,00" autocomplete="off" /></label>
    <label class="field"><span class="lbl">{tipo === 'SPESA' ? 'Per cosa' : 'Nota'}{#if tipo !== 'SPESA'}&nbsp;<span class="facolt">facoltativa</span>{/if}</span>
      <input class="inp" bind:value={descrizione} maxlength="200" autocomplete="off" placeholder={tipo === 'SPESA' ? 'Es. cancelleria' : ''} /></label>
    {#if avviso}<AvvisoConferma testo={avviso} conferma="Registra comunque" lavoro={forzando} onconferma={registraComunque} onlascia={() => (avviso = '')} />{/if}
  </ModuloFoglio>
</Foglio>

<style>
  .lbl { white-space: nowrap; }
  .facolt { font-size: var(--text-sm); color: var(--muted); font-weight: 500; text-transform: none; letter-spacing: 0; }
</style>
