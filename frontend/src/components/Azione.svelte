<script lang="ts">
  import { onDestroy } from 'svelte';
  import Icona from './Icona.svelte';
  import type { NomeIcona } from '../lib/icone';
  import { creaConferma, etichettaArmata } from '../lib/conferma';

  /**
   * Pulsante-icona: l'azione di una riga o di un'intestazione, senza testo a vista.
   * - `etichetta` dice cosa succede («Modifica la lezione»): diventa il nome per lo screen reader e il suggerimento al
   *   passaggio del mouse. L'icona è sempre aria-hidden.
   * - `conferma`: per le azioni che non si annullano. Il primo tocco arma il pulsante, che mostra la domanda a parole
   *   («Elimina?»); il secondo esegue. Si disarma da solo dopo 5 secondi o uscendo dal pulsante.
   * - `premuto`: per gli interruttori (QR mostrato, metodo da incassare): aggiunge aria-pressed e lo stato pieno.
   * - `href`: diventa un link (scaricare un file, aprire una scheda) con lo stesso aspetto. Con `disabled` resta un pulsante
   *   spento (un link non si spegne): il file da scaricare c'è sempre, spento se non c'è niente (ADR 0034).
   */
  let {
    icona,
    etichetta,
    onclick,
    href,
    download,
    target,
    disabled = false,
    tono,
    conferma,
    premuto,
    type = 'button',
    cornice = false,
    tabindex,
  }: {
    icona: NomeIcona;
    etichetta: string;
    onclick?: () => unknown;
    href?: string;
    download?: boolean | string;
    /** Per i link: `_blank` apre in un'altra scheda (con `rel="noopener"`). */
    target?: '_blank';
    disabled?: boolean;
    tono?: 'danger' | 'cloro';
    conferma?: string;
    premuto?: boolean;
    type?: 'button' | 'submit';
    cornice?: boolean;
    /** `-1` toglie il pulsante dal giro di Tab (le righe di un elenco con una riga sola nel giro) */
    tabindex?: number;
  } = $props();

  let armata = $state(false);
  const due = creaConferma((v) => (armata = v));
  onDestroy(due.disarma);

  /** Esc disarma il pulsante armato e basta: il foglio o il pannello che lo contiene non si chiudono (in cattura, prima di loro) */
  function tasto(e: KeyboardEvent) {
    if (armata && e.key === 'Escape') {
      e.preventDefault();
      due.disarma();
    }
  }

  function clic(e: MouseEvent) {
    if (conferma && !due.tocca()) {
      e.preventDefault();
      return;
    }
    onclick?.();
  }
</script>

<svelte:window onkeydowncapture={tasto} />

{#if href && !disabled}
  <a class="azione" class:cornice class:danger={tono === 'danger'} class:cloro={tono === 'cloro'} {href} {download} {target} rel={target === '_blank' ? 'noopener' : undefined} aria-label={etichetta} title={etichetta} {tabindex} onclick={() => onclick?.()}>
    <Icona nome={icona} />
  </a>
{:else}
  <button
    {type}
    class="azione"
    class:cornice
    class:danger={tono === 'danger'}
    class:cloro={tono === 'cloro'}
    class:armata
    aria-label={armata && conferma ? etichettaArmata(conferma) : etichetta}
    title={armata ? undefined : etichetta}
    aria-pressed={premuto}
    {disabled}
    {tabindex}
    onclick={clic}
    onblur={due.disarma}
  >
    {#if armata}<span>{conferma}</span>{:else}<Icona nome={icona} />{/if}
  </button>
{/if}
