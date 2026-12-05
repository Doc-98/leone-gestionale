<script lang="ts">
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import { messaggioErrore } from '../lib/api';
  import { getContext, onDestroy, type Snippet } from 'svelte';
  import { CHIAVE_FOGLIO, lavoroFoglio, type StatoFoglio } from '../lib/foglio';

  /**
   * Il modulo dentro un `Foglio` (design system, «Foglio» e «Uscita dai moduli»): i campi, un solo pulsante principale in
   * fondo, l'uscita accanto e, sopra i pulsanti, il messaggio d'errore del salvataggio (il foglio resta aperto, con ciò
   * che si era scritto). Se `onsalva` riesce il foglio si chiude da sé (`chiudi`); il «fatto» lo scrive chi ha salvato,
   * nella card da cui il foglio si era aperto.
   *   <Foglio titolo="Registra un pagamento" {chiudi}>
   *     <ModuloFoglio primario="Registra il pagamento" {chiudi} onsalva={salva}>…campi…</ModuloFoglio>
   *   </Foglio>
   * - `importo`: sta nel pulsante da 480 px in su (`.solo-largo`), sotto va in una riga a parte (`.solo-stretto`); l'`aria-label` lo porta sempre.
   * - `pericolo`: il pulsante è rosso (un'azione che toglie): pieno quando si può premere, con il bordo (spento, come ogni pulsante
   *   disabilitato) finché manca qualcosa.
   * - `uscita`: «Annulla»; accanto a un pulsante rosso che comincia con «Annulla…» e nei fogli «Termina l'abbonamento» e «Riapri la cassa» è «Torna indietro».
   * - `senzaPrimario`: nessun pulsante principale (il foglio dei turni: ogni turno ha il suo pulsante).
   * - `inCorso`: dal di fuori, per i fogli che lavorano anche prima del salvataggio (leggere un braccialetto): il principale dice che lavora.
   */
  let { onsalva, chiudi, primario = '', importo = '', lavoroTesto = 'Salvo…', disabilitato = false, pericolo = false, uscita = 'Annulla', senzaPrimario = false,
    errore = '', inCorso = false, escAnnulla = false, children, sotto }: {
    /** Se risolve `false` il foglio resta aperto senza messaggio (chi salva ha già mostrato altro, es. un avviso da confermare). */
    onsalva?: () => Promise<unknown>;
    chiudi: () => void;
    primario?: string;
    importo?: string;
    lavoroTesto?: string;
    disabilitato?: boolean;
    pericolo?: boolean;
    uscita?: string;
    senzaPrimario?: boolean;
    /** Un errore che arriva da fuori (non dal salvataggio): si mostra nello stesso posto. */
    errore?: string;
    inCorso?: boolean;
    /** Esc fa quello che fa «Annulla» (e non chiude il foglio da sé): per il modulo che sta al posto dell'elenco dentro lo stesso foglio. */
    escAnnulla?: boolean;
    children: Snippet;
    /** Un pezzo sotto i pulsanti (un'azione secondaria del foglio). */
    sotto?: Snippet;
  } = $props();

  let lavoro = $state(false);
  let erroreSalva = $state('');
  const mostra = $derived(erroreSalva || errore);
  const occupato = $derived(lavoro || inCorso);
  // finché lavora il foglio non si chiude (Esc, velo, «Chiudi»): un errore dopo la chiusura andrebbe perso
  const foglio = getContext<StatoFoglio | undefined>(CHIAVE_FOGLIO);
  const segnale = lavoroFoglio(foglio);
  $effect(() => segnale.imposta(occupato));
  onDestroy(() => segnale.imposta(false));

  /** Esc con `escAnnulla`: torna indietro come «Annulla» (se sta lavorando non fa niente) e il foglio resta aperto. */
  function escape(e: KeyboardEvent) {
    if (!escAnnulla || e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    if (!occupato) chiudi();
  }

  async function invia(e: SubmitEvent) {
    e.preventDefault();
    if (senzaPrimario || disabilitato || occupato || !onsalva) return;
    lavoro = true;
    erroreSalva = '';
    let esito: unknown;
    try {
      esito = await onsalva();
    } catch (err) {
      erroreSalva = messaggioErrore(err);
      lavoro = false;
      return;
    }
    lavoro = false;
    if (esito === false) return;
    chiudi();
  }
</script>

<svelte:window onkeydowncapture={escape} />

<form class="modulo" onsubmit={invia}>
  {@render children()}
  {#if mostra}<MessaggioBlocco testo={mostra} />{/if}
  <div class="row a-capo azioni-foglio">
    <button type="button" class="btn btn-secondary" disabled={occupato} onclick={chiudi}>{uscita}</button>
    {#if !senzaPrimario}
      <!-- sotto i 480 px l'importo sta sotto il pulsante principale, nella sua colonna -->
      <div class="princ grow">
        <button class="btn {pericolo ? 'btn-danger' : 'btn-accent'}" class:pieno={pericolo && !disabilitato} disabled={disabilitato || occupato} aria-label={importo && !occupato ? `${primario} · ${importo}` : undefined}>
          {#if lavoro}{lavoroTesto}{:else}{primario}{#if importo}<span class="solo-largo"> · {importo}</span>{/if}{/if}
        </button>
        {#if importo && !occupato}<span class="muted small solo-stretto importo-sotto">{importo}</span>{/if}
      </div>
    {/if}
  </div>
  {#if sotto}{@render sotto()}{/if}
</form>

<style>
  .modulo { display: flex; flex-direction: column; gap: var(--space-14); }
  .modulo :global(select.inp) { appearance: auto; }
  .azioni-foglio :global(.btn) { white-space: nowrap; }
  .azioni-foglio { align-items: flex-start; }
  .azioni-foglio > .btn { flex: 0 0 auto; }
  .princ { display: flex; flex-direction: column; gap: var(--space-4); min-width: 0; }
  .princ .btn { width: 100%; }
  .importo-sotto { text-align: center; }
  /* a 320px «Torna indietro» e un verbo con l'oggetto lungo («Annulla il certificato») stanno in una riga solo con meno aria nei pulsanti: il testo non va a capo e non esce */
  @media (max-width: 359px) {
    .azioni-foglio { gap: var(--space-6); }
    .azioni-foglio :global(.btn) { padding-inline: var(--space-6); font-size: var(--text-sm); }
  }
  .princ .btn-danger.pieno { background: var(--danger); color: var(--on-danger); border-color: var(--danger); }
</style>
