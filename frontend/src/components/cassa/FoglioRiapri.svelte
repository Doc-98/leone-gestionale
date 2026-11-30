<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import Icona from '../Icona.svelte';
  import { mostraContatore } from '../../lib/annullo';
  import { CONSEGUENZA_RIAPERTURA, MAX_MOTIVO_RIAPERTURA, titoloRiapertura } from '../../lib/cassa';

  /**
   * «Riapri la cassa» nel foglio, sul modello del foglio dell'annullamento (design system): la domanda intera nel titolo
   * («Riaprire la chiusura del 12/11 delle 18:37?»), il motivo (l'API vuole un testo libero: campo con contatore), la
   * conseguenza in una riga con il resto nel fumetto «i», «Torna indietro» e il pulsante rosso, pieno quando c'è il motivo.
   * Se l'API avrà le voci come per gli annullamenti, si passerà a `FoglioAnnulla`.
   * Se `onriapri` fallisce l'errore sta nel foglio; se riesce il foglio si chiude da sé e il «fatto» lo scrive la card della cassa.
   */
  let { chiusaIl, chiudi, onriapri }: {
    chiusaIl: string;
    chiudi: () => void;
    onriapri: (motivo: string) => Promise<unknown>;
  } = $props();

  let motivo = $state('');
  const idCampo = $props.id();
  const titolo = $derived(titoloRiapertura(chiusaIl));
</script>

<Foglio {titolo} {chiudi} troncaTitolo>
  <ModuloFoglio primario="Riapri la cassa" pericolo uscita="Torna indietro" lavoroTesto="Riapro…" {chiudi} disabilitato={!motivo.trim()} onsalva={() => onriapri(motivo.trim())}>
    <div class="field">
      <label class="lbl" for="{idCampo}-motivo">Motivo</label>
      <input id="{idCampo}-motivo" class="inp" bind:value={motivo} maxlength={MAX_MOTIVO_RIAPERTURA} autocomplete="off" placeholder="Es. contati sbagliati" aria-describedby="{idCampo}-nota" />
      <div class="conta">
        <span id="{idCampo}-nota">Resta nella nota della cassa</span>
        <span aria-live="polite">{mostraContatore(motivo) ? `${motivo.length}/${MAX_MOTIVO_RIAPERTURA}` : ''}</span>
      </div>
    </div>
    <div class="conseg">
      <div class="rc">
        <Icona nome="info" />
        <span class="tx" title={CONSEGUENZA_RIAPERTURA.testo}>{CONSEGUENZA_RIAPERTURA.testo}</span>
        <Fumetto tema="la riapertura">{CONSEGUENZA_RIAPERTURA.dettaglio}</Fumetto>
      </div>
    </div>
  </ModuloFoglio>
</Foglio>

<style>
  .conta { display: flex; justify-content: space-between; gap: var(--space-8); font-size: var(--text-xs); color: var(--muted); white-space: nowrap; }
  .conseg { padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--surface); border: 1px solid var(--line); }
  .rc { display: flex; align-items: center; gap: var(--space-8); font-size: var(--text-md); min-height: 28px; }
  .rc :global(.ic) { width: 18px; height: 18px; color: var(--muted); flex-shrink: 0; }
  /* a 320px la riga va su due righe al massimo, poi «…» (come nel foglio dell'annullamento) */
  .tx { min-width: 0; flex: 1 1 auto; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
</style>
