<script lang="ts">
  import { onDestroy } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import RigaSwitch from '../RigaSwitch.svelte';
  import { api, type RegoleBorsellino } from '../../lib/api';
  import { euro } from '../../lib/numeri';
  import { lettoreTelefono } from '../../lib/lettore.svelte';
  import { leggiConNfc, motivoNfcAssente, nfcDisponibile, normalizzaCodice } from '../../lib/nfc';
  import type { Salva } from '../../lib/scheda';

  /**
   * Il foglio per assegnare un braccialetto: il codice (scritto, dal lettore, dall'NFC o dal telefono abbinato) e, se la
   * società la chiede, la cauzione da addebitare. Il telefono abbinato scrive nel campo solo mentre il foglio è aperto.
   */
  let { personaId, regole, salva, chiudi }: { personaId: string; regole: RegoleBorsellino | null; salva: Salva; chiudi: () => void } = $props();

  let codice = $state('');
  let conCauzione = $state(true);
  let nfcAttivo = $state(false);
  let erroreNfc = $state('');
  let ferma: AbortController | null = null;

  async function leggiNfc() {
    if (nfcAttivo) return; // un secondo tocco non avvia un secondo lettore
    nfcAttivo = true;
    ferma?.abort();
    const mio = (ferma = new AbortController());
    erroreNfc = '';
    try {
      await leggiConNfc((c) => {
        codice = c;
        mio.abort();
        nfcAttivo = false;
      }, mio.signal);
    } catch {
      nfcAttivo = false;
      erroreNfc = "L'NFC non parte: non riesco ad avviarlo.\nScrivi il codice: o usa il lettore.";
    }
  }
  onDestroy(() => ferma?.abort());
  onDestroy(lettoreTelefono.ascolta((c) => (codice = c)));

  const cauzione = $derived(!!regole && regole.cauzione > 0 && conCauzione);
  const assegna = () => {
    const c = normalizzaCodice(codice);
    return salva(() => api.assegnaBraccialetto(personaId, c, undefined, cauzione), `Braccialetto ${c} assegnato${cauzione ? `: cauzione di ${euro(regole!.cauzione)} tra i pagamenti` : ''}.`);
  };
</script>

<Foglio titolo="Assegna un braccialetto" {chiudi}>
  <ModuloFoglio primario="Assegna il braccialetto" {chiudi} onsalva={assegna} disabilitato={normalizzaCodice(codice).length < 4} errore={erroreNfc}>
    <div class="field">
      <span class="lbl titolo-c">Codice del braccialetto
        <Fumetto tema="i braccialetti smarriti">Se uno è smarrito resta suo: se si ritrova basta segnarlo come ritrovato.</Fumetto></span>
      <input class="inp m" bind:value={codice} placeholder="Codice o lettore" aria-label="Codice del braccialetto" autocomplete="off" />
    </div>
    {#if regole && regole.cauzione > 0}
      <RigaSwitch etichetta="Addebita la cauzione" bind:acceso={conCauzione}>
        {#snippet spiega()}Sono {euro(regole!.cauzione)}: si restituiscono alla riconsegna.{/snippet}
      </RigaSwitch>
    {/if}
    {#if nfcDisponibile()}
      <button type="button" class="btn btn-secondary" onclick={leggiNfc} disabled={nfcAttivo}>{nfcAttivo ? 'Avvicina…' : 'Leggi con NFC'}</button>
    {:else if /Android/i.test(navigator.userAgent)}
      <p class="muted small nomargin titolo-c">NFC non disponibile. <Fumetto tema="l'NFC">{motivoNfcAssente()}</Fumetto></p>
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
</style>
