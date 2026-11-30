<script lang="ts">
  import { onMount, tick, type Snippet } from 'svelte';
  import Foglio from './Foglio.svelte';
  import ModuloFoglio from './ModuloFoglio.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import { api, messaggioErrore } from '../lib/api';
  import type { NomeIcona } from '../lib/icone';
  import {
    ammetteTesto, chiedeTesto, corpoAnnullo, MAX_TESTO, motivoObbligatorio, mostraContatore, PULSANTE_ANNULLO, sceltaValida,
    type Ambito, type CorpoAnnullo, type Scelta, type VoceScelta,
  } from '../lib/annullo';

  /**
   * Il foglio «Annulla…» comune a tutti gli annullamenti con motivo (design system, «Foglio di annullo»; ADR 0031).
   * Dall'alto: la domanda intera nel titolo (su due righe al massimo), i motivi come tessere a tutta larghezza, il campo
   * di testo con «Altro», la conseguenza in una riga con il resto nel fumetto, un pezzo del tipo (`extra`), «Torna indietro»
   * e il pulsante rosso.
   *   <FoglioAnnulla ambito="PAGAMENTO" titolo="Annullare il pagamento di 45,00 €, contanti, 12/11?" {chiudi}
   *     conseguenza={{ testo: 'Escono 45 € dalla cassa di oggi.', icona: 'incassi' }} onannulla={(corpo) => api.…} />
   * - `ambito`: da qui le voci (`GET /api/annullamenti/motivi`) e le regole: motivo obbligatorio per pagamento, addebito e
   *   ricevuta; facoltativo per gli altri (con «facoltativo» accanto a «Motivo» e un secondo tocco sulla tessera che toglie
   *   la scelta); per il certificato niente «Altro» e niente testo.
   * - `blocco`: il messaggio del limite di tempo (`bloccoAnnullo`, due righe): prende il posto del motivo e il pulsante resta spento.
   * - `onannulla(corpo)`: `{motivoId, testo}`; se la promessa fallisce l'errore sta dentro il foglio, che resta aperto.
   *   Se riesce il foglio si chiude da sé.
   * - `primario`: il testo del pulsante rosso, se non basta «Annulla il pagamento» (es. «Annulla e rifai»).
   */
  interface Conseguenza { testo: string; dettaglio?: string; icona?: NomeIcona }
  let { ambito, titolo, chiudi, onannulla, conseguenza, obbligatorio = motivoObbligatorio(ambito), blocco = '', primario = PULSANTE_ANNULLO[ambito], extra }: {
    ambito: Ambito;
    titolo: string;
    chiudi: () => void;
    onannulla: (corpo: CorpoAnnullo) => Promise<unknown>;
    conseguenza?: Conseguenza | Conseguenza[];
    /** Di partenza quello dell'ambito. */
    obbligatorio?: boolean;
    blocco?: string;
    primario?: string;
    /** Un pezzo del tipo, sopra i pulsanti («Rifalla subito» della ricevuta). */
    extra?: Snippet;
  } = $props();

  let voci = $state<VoceScelta[] | null>(null);
  let erroreCarica = $state('');
  let scelta = $state<Scelta>({ motivoId: null, testo: '' });
  let campo = $state<HTMLTextAreaElement>();

  onMount(() => {
    if (blocco) return; // col blocco il motivo non serve
    api.motiviAnnullamento(ambito).then((v) => (voci = v)).catch((e) => (erroreCarica = messaggioErrore(e)));
  });

  const righe = $derived(conseguenza ? (Array.isArray(conseguenza) ? conseguenza : [conseguenza]) : []);
  /** Senza voci e senza obbligo (l'elenco è vuoto per questo tipo) il foglio non chiede il motivo. */
  const chiedeMotivo = $derived(!blocco && (voci === null || voci.length > 0 || obbligatorio));
  const conTesto = $derived(voci ? chiedeTesto(ambito, voci, scelta) : false);
  const valido = $derived(!blocco && voci !== null && sceltaValida(ambito, voci, scelta) && (!obbligatorio || scelta.motivoId !== null));

  async function tocca(v: VoceScelta) {
    // dove il motivo è facoltativo un secondo tocco toglie la scelta
    if (scelta.motivoId === v.id) {
      if (!obbligatorio) scelta = { motivoId: null, testo: '' };
      return;
    }
    scelta = { motivoId: v.id, testo: v.conTesto ? scelta.testo : '' };
    if (v.conTesto && ammetteTesto(ambito)) {
      await tick();
      campo?.focus({ preventScroll: false });
    }
  }

  const annulla = () => onannulla(corpoAnnullo(ambito, voci ?? [], scelta));
  const idCampo = $props.id();
</script>

<Foglio {titolo} {chiudi} troncaTitolo>
  <ModuloFoglio {primario} pericolo uscita="Torna indietro" lavoroTesto="Annullo…" {chiudi} onsalva={annulla} disabilitato={!valido} errore={erroreCarica}>
    {#if blocco}
      <MessaggioBlocco testo={blocco} />
    {:else if chiedeMotivo}
      <div class="field">
        <div class="lbl-r"><span class="lbl" id="{idCampo}-motivo">Motivo</span>{#if !obbligatorio}<span class="facolt">facoltativo</span>{/if}</div>
        {#if voci === null}
          {#if !erroreCarica}<p class="muted small nomargin" role="status">Carico i motivi…</p>{/if}
        {:else}
          <div class="tessere" role="group" aria-labelledby="{idCampo}-motivo">
            {#each voci as v (v.id)}
              <button type="button" class="tessera" class:scelto={scelta.motivoId === v.id} aria-pressed={scelta.motivoId === v.id} title={v.testo} onclick={() => tocca(v)}>
                <span class="testo-t">{v.testo}</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>

      {#if conTesto}
        <div class="field">
          <label class="lbl" for="{idCampo}-testo">Scrivi il motivo</label>
          <textarea id="{idCampo}-testo" class="inp ta" bind:this={campo} bind:value={scelta.testo} maxlength={MAX_TESTO} rows="3"></textarea>
          <div class="conta">
            <span>Nota interna{ambito === 'PAGAMENTO' || ambito === 'ADDEBITO' || ambito === 'RICEVUTA' ? ': non va sulla ricevuta' : ''}</span>
            {#if mostraContatore(scelta.testo)}<span aria-live="polite">{scelta.testo.length}/{MAX_TESTO}</span>{/if}
          </div>
        </div>
      {/if}
    {/if}

    {#if !blocco && righe.length}
      <div class="conseg">
        {#each righe as r (r.testo)}
          <div class="rc">
            <Icona nome={r.icona ?? 'info'} />
            <span class="tx" title={r.testo}>{r.testo}</span>
            {#if r.dettaglio}<Fumetto tema="questa conseguenza">{r.dettaglio}</Fumetto>{/if}
          </div>
        {/each}
      </div>
    {/if}

    {#if !blocco && extra}{@render extra()}{/if}
  </ModuloFoglio>
</Foglio>

<style>
  .lbl-r { display: flex; align-items: center; gap: var(--space-6); min-height: 20px; }
  .facolt { font-size: var(--text-sm); color: var(--muted); font-weight: 500; white-space: nowrap; }
  .tessere { display: flex; flex-direction: column; gap: var(--space-6); }
  .tessera {
    position: relative; display: flex; align-items: center; min-height: 48px; padding: 0 40px 0 var(--space-14);
    border: 1px solid var(--line-strong); border-radius: var(--radius-md); background: var(--surface);
    font: inherit; font-weight: 500; color: var(--ink); text-align: left; cursor: pointer; min-width: 0;
  }
  .testo-t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tessera.scelto { font-weight: 600; }
  /* il segno ✓ sta a metà altezza, a destra */
  .tessera.scelto::after { top: 50%; right: var(--space-14); transform: translateY(-50%); }
  .ta { height: auto; min-height: 90px; padding: var(--space-10) var(--space-12); font: inherit; font-size: var(--text-lg); line-height: 1.4; resize: vertical; box-sizing: border-box; }
  .conta { display: flex; justify-content: space-between; gap: var(--space-8); font-size: var(--text-xs); color: var(--muted); white-space: nowrap; }
  .conseg { display: flex; flex-direction: column; gap: var(--space-6); padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--surface); border: 1px solid var(--line); }
  .rc { display: flex; align-items: center; gap: var(--space-8); font-size: var(--text-md); min-height: 28px; }
  .rc :global(.ic) { width: 18px; height: 18px; color: var(--muted); flex-shrink: 0; }
  /* a 320px la riga va su due righe al massimo, poi «…» */
  .tx { min-width: 0; flex: 1 1 auto; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
</style>
