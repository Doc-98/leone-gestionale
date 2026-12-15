<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';
  import { creaConferma, etichettaArmata } from '../lib/conferma';

  /**
   * Pulsante **con testo** per le azioni che non si annullano: la stessa conferma in due tocchi di `Azione` (design
   * system, «Azioni»). Il primo tocco arma il pulsante, che al posto del contenuto mostra la domanda («Elimina?»); il
   * secondo esegue. Si disarma da solo dopo 5 secondi o uscendo dal pulsante.
   * - `class`: le classi di pulsante di sempre (`btn btn-danger`, `btn btn-secondary btn-sm`…): a riposo l'aspetto non cambia.
   * - `domanda`: breve, in forma di domanda («Elimina?», «Rimuovi?», «Annulla?»).
   * - `tono`: il colore da armato, come in `Azione`: `danger` (di norma: eliminare, togliere, annullare) o `cloro` per le
   *   azioni che non distruggono niente ma non si annullano («Nuova chiave?»).
   * - `etichetta`: il nome per lo screen reader a riposo, per i pulsanti senza testo a vista (la X).
   * - `onarma`: riceve ogni cambio (armato sì/no), per chi mette accanto un «Torna indietro» finché la domanda è aperta;
   * - `tieniSu`: un selettore; se il fuoco passa a un elemento che lo rispetta (il «Torna indietro» accanto) il pulsante non si
   *   disarma da solo, così quel pulsante si raggiunge con Tab e si tocca. Resta armato al più i soliti 5 secondi.
   *   `disarma()` (con `bind:this`) riporta il pulsante a riposo dal di fuori.
   * Armato si capisce dal testo e dal bordo pieno (`.conf-armata` in app.css), non solo dal colore. A riposo il pulsante è
   * quello di sempre; armato tiene almeno la stessa larghezza, così non «salta».
   */
  let {
    domanda,
    onclick,
    children,
    class: classe = '',
    etichetta,
    title,
    disabled = false,
    type = 'button',
    role,
    tono = 'danger',
    onarma,
    tieniSu,
  }: {
    domanda: string;
    onclick: () => unknown;
    children: Snippet;
    class?: string;
    etichetta?: string;
    title?: string;
    disabled?: boolean;
    type?: 'button' | 'submit';
    role?: 'menuitem';
    tono?: 'danger' | 'cloro';
    onarma?: (armata: boolean) => void;
    tieniSu?: string;
  } = $props();

  let armata = $state(false);
  const due = creaConferma((v) => {
    armata = v;
    onarma?.(v);
  });
  onDestroy(due.disarma);
  /** Riporta il pulsante a riposo (il «Torna indietro» accanto). */
  export function disarma() {
    due.disarma();
  }

  /** Esc disarma il pulsante armato e basta: il foglio o il pannello che lo contiene non si chiudono (in cattura, prima di loro) */
  function tasto(e: KeyboardEvent) {
    if (armata && e.key === 'Escape') {
      e.preventDefault();
      due.disarma();
    }
  }

  function clic(e: MouseEvent) {
    if (!due.tocca()) {
      e.preventDefault();
      return;
    }
    onclick();
  }
</script>

<svelte:window onkeydowncapture={tasto} />

<button
  {type}
  {role}
  class="{classe} conf"
  class:conf-armata={armata}
  class:conf-cloro={tono === 'cloro'}
  aria-label={armata ? etichettaArmata(domanda) : etichetta}
  title={armata ? undefined : title}
  {disabled}
  onclick={clic}
  onblur={(e) => { if (!(tieniSu && e.relatedTarget instanceof Element && e.relatedTarget.closest(tieniSu))) due.disarma(); }}
>
  <!-- armato, la domanda sta nella stessa cella del contenuto (che resta, invisibile): a riposo il pulsante è quello di sempre, armato non diventa mai più stretto -->
  <span class="conf-w">
    <span class="conf-c" class:conf-nascosto={armata} aria-hidden={armata}>{@render children()}</span>
    {#if armata}<span class="conf-c">{domanda}</span>{/if}
  </span>
</button>
