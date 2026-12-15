<script lang="ts">
  import { onMount } from 'svelte';
  import Accesso from './Accesso.svelte';
  import Avatar from './Avatar.svelte';
  import Icona from './Icona.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import { api, messaggioErrore, type ElencoOperatoriPin } from '../lib/api';
  import { PIN_MAX_CIFRE, PIN_MIN_CIFRE, pinValido } from '../lib/inattivita';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Cambio operatore rapido con PIN su un dispositivo registrato della società (ADR 0040 · Variante A).
   * - `modale = false`: schermata intera di accesso rapido (dopo logout, blocco per inattività o riapertura browser).
   * - `modale = true`: contenuto compatto dentro un Foglio per passare il turno al collega senza prima uscire.
   */
  let {
    modale = false,
    inizialiOperatori = null,
    societa = '',
    suLoginClassico,
    suAccesso,
  }: {
    modale?: boolean;
    inizialiOperatori?: ElencoOperatoriPin | null;
    societa?: string;
    suLoginClassico?: () => void;
    suAccesso?: () => void;
  } = $props();

  let dati = $state<ElencoOperatoriPin | null>(null);
  let carico = $state(false);
  let sceltoId = $state<string | null>(null);
  let pin = $state('');
  let errore = $state('');
  let lavoro = $state(false);

  const operatori = $derived(dati?.operatori ?? []);
  const scelto = $derived(operatori.find((o) => o.accountId === sceltoId) ?? operatori[0] ?? null);
  const prontoInvio = $derived(!!scelto && pinValido(pin) && !lavoro);

  function scegliPredefinito(elenco: ElencoOperatoriPin) {
    if (elenco.operatori.length === 0) {
      sceltoId = null;
      return;
    }
    if (modale && sessione.utente?.accountId) {
      const altro = elenco.operatori.find((o) => o.accountId !== sessione.utente?.accountId);
      sceltoId = (altro ?? elenco.operatori[0]).accountId;
      return;
    }
    sceltoId = elenco.operatori[0].accountId;
  }

  onMount(async () => {
    if (inizialiOperatori) {
      dati = inizialiOperatori;
      scegliPredefinito(inizialiOperatori);
      return;
    }
    carico = true;
    try {
      const r = await api.operatoriDispositivo();
      dati = r;
      scegliPredefinito(r);
    } catch (e) {
      errore = messaggioErrore(e, 'Impossibile caricare gli operatori di questo dispositivo.');
    } finally {
      carico = false;
    }
  });

  function scegliOperatore(id: string) {
    sceltoId = id;
    pin = '';
    errore = '';
  }

  function aggiungiCifra(c: string) {
    if (lavoro || pin.length >= PIN_MAX_CIFRE) return;
    errore = '';
    pin += c;
  }

  function cancellaCifra() {
    if (lavoro || !pin.length) return;
    pin = pin.slice(0, -1);
  }

  async function entra() {
    if (!scelto || !pinValido(pin) || lavoro) return;
    lavoro = true;
    errore = '';
    try {
      await sessione.cambiaOperatore(scelto.accountId, pin);
      pin = '';
      suAccesso?.();
    } catch (e) {
      pin = '';
      errore = messaggioErrore(e, 'PIN non valido.');
    } finally {
      lavoro = false;
    }
  }

  function tastiera(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      aggiungiCifra(e.key);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      cancellaCifra();
    } else if (e.key === 'Enter' && prontoInvio) {
      e.preventDefault();
      void entra();
    }
  }

  const TASTI_SUPERIORI = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
</script>

<svelte:window onkeydown={tastiera} />

{#snippet contenuto()}
  {#if dati}
    <div class="badge-disp">
      <Icona nome="qr" />
      <span class="grow minw tronca">
        <strong>{dati.dispositivo.nome}</strong>
        {#if dati.dispositivo.postazione} · {dati.dispositivo.postazione}{/if}
      </span>
      <span class="pill passa">Registrato</span>
    </div>
  {/if}

  {#if errore}
    <MessaggioBlocco testo={errore} tipo="err" chiave={errore} />
  {/if}

  {#if carico}
    <p class="muted nomargin">Carico gli operatori…</p>
  {:else if operatori.length === 0}
    <div class="vuoto-pin">
      <p class="nomargin"><strong>Nessun operatore ha ancora impostato un PIN su questo dispositivo.</strong></p>
      <p class="muted small nomargin">Entra con email e password e imposta il tuo PIN in «Il mio account».</p>
      {#if suLoginClassico}
        <button type="button" class="btn btn-primary" onclick={suLoginClassico}>Accedi con email e password</button>
      {/if}
    </div>
  {:else}
    <div class="blocco-scelta">
      <span class="lbl">Chi lavora adesso</span>
      <div class="griglia-op" role="group" aria-label="Scegli l'operatore">
        {#each operatori as op (op.accountId)}
          <button
            type="button"
            class="op-card"
            class:scelto={scelto?.accountId === op.accountId}
            aria-pressed={scelto?.accountId === op.accountId}
            onclick={() => scegliOperatore(op.accountId)}
          >
            <Avatar iniziali={op.iniziali} misura={38} />
            <span class="op-txt">
              <strong class="tronca">{op.nome} {op.cognome}</strong>
              <span class="muted small tronca">{op.ruolo}</span>
            </span>
          </button>
        {/each}
      </div>
    </div>

    <div class="blocco-pin">
      <div class="pin-testa">
        <span class="lbl">PIN di {scelto ? `${scelto.nome} ${scelto.cognome}` : 'accesso'}</span>
        <span class="muted small">4–6 cifre</span>
      </div>

      <div class="pallini" role="status" aria-live="polite" aria-label={`${pin.length} cifre inserite`}>
        {#each [0, 1, 2, 3, 4, 5] as i (i)}
          <span
            class="pallino"
            class:pieno={i < pin.length}
            class:facoltativo={i >= PIN_MIN_CIFRE && i >= pin.length}
          ></span>
        {/each}
      </div>

      <div class="tastierino" role="group" aria-label="Tastierino PIN">
        {#each TASTI_SUPERIORI as c (c)}
          <button type="button" class="tasto mono" onclick={() => aggiungiCifra(c)} disabled={lavoro || pin.length >= PIN_MAX_CIFRE}>
            {c}
          </button>
        {/each}
        <button type="button" class="tasto tasto-azione" onclick={cancellaCifra} disabled={lavoro || pin.length === 0} aria-label="Cancella cifra">
          Canc
        </button>
        <button type="button" class="tasto mono" onclick={() => aggiungiCifra('0')} disabled={lavoro || pin.length >= PIN_MAX_CIFRE}>
          0
        </button>
        <button type="button" class="btn btn-primary tasto-entra" onclick={entra} disabled={!prontoInvio}>
          {lavoro ? '…' : 'Entra'}
        </button>
      </div>
    </div>
  {/if}

  {#if suLoginClassico && operatori.length > 0}
    <button type="button" class="link-classico" onclick={suLoginClassico}>
      Accedi con email e password
      <Icona nome="freccia" />
    </button>
  {/if}
{/snippet}

{#if modale}
  <div class="wrap-modale">
    {@render contenuto()}
  </div>
{:else}
  <Accesso
    {societa}
    titolo="Cambio operatore."
    testo="Questo dispositivo è registrato per la società: scegli il tuo nome e digita il PIN da 4 a 6 cifre per riprendere il turno."
    piede={dati ? `${dati.dispositivo.nome}${dati.bloccoInattivitaMinuti > 0 ? ` · blocco automatico dopo ${dati.bloccoInattivitaMinuti} min` : ''}` : 'Leone Gestionale'}
  >
    <h1 class="titolo-pin">Chi accede?</h1>
    <div class="card corpo-pin">
      {@render contenuto()}
    </div>
  </Accesso>
{/if}

<style>
  .titolo-pin { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: var(--text-4xl); line-height: 1.1; letter-spacing: -0.01em; }
  .corpo-pin { display: flex; flex-direction: column; gap: var(--space-16); padding: var(--space-20); }
  .wrap-modale { display: flex; flex-direction: column; gap: var(--space-16); }
  .badge-disp {
    display: flex; align-items: center; gap: var(--space-8); padding: var(--space-10) var(--space-12);
    border-radius: var(--radius-md); background: var(--surface-sunken); font-size: var(--text-sm);
  }
  .badge-disp :global(.ic) { color: var(--cloro); flex-shrink: 0; }
  .minw { min-width: 0; }
  .tronca { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .vuoto-pin { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-10); padding: var(--space-12); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .blocco-scelta { display: flex; flex-direction: column; gap: var(--space-8); }
  .griglia-op { display: grid; grid-template-columns: repeat(auto-fill, minmax(155px, 1fr)); gap: var(--space-8); }
  .op-card {
    display: flex; align-items: center; gap: var(--space-10); min-height: 54px; padding: var(--space-8) var(--space-10);
    border: 1.5px solid var(--line); border-radius: var(--radius-md); background: var(--surface); color: var(--ink);
    font: inherit; text-align: left; cursor: pointer; min-width: 0;
  }
  .op-card:hover { background: var(--carta); }
  .op-card.scelto { border-color: var(--cloro); background: var(--cloro-soft); color: var(--cloro-ink); }
  .op-txt { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
  .blocco-pin { display: flex; flex-direction: column; gap: var(--space-12); padding-top: var(--space-8); border-top: 1px solid var(--line-soft); }
  .pin-testa { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); }
  .pallini { display: flex; justify-content: center; gap: var(--space-12); padding: var(--space-6) 0; }
  .pallino { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--line-strong); background: transparent; transition: background 0.1s ease, border-color 0.1s ease; }
  .pallino.facoltativo { border-style: dashed; opacity: 0.55; }
  .pallino.pieno { background: var(--cloro); border-color: var(--cloro); border-style: solid; opacity: 1; }
  .tastierino { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-8); }
  .tasto {
    min-height: 56px; border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface); color: var(--ink);
    font-size: var(--text-2xl); font-weight: 700; cursor: pointer; touch-action: manipulation;
  }
  .tasto:hover:not(:disabled) { background: var(--surface-sunken); }
  .tasto:active:not(:disabled) { background: var(--cloro-soft); border-color: var(--cloro); }
  .tasto:disabled { opacity: 0.45; cursor: not-allowed; }
  .tasto-azione { font-family: inherit; font-size: var(--text-md); font-weight: 600; color: var(--muted); }
  .tasto-entra { min-height: 56px; justify-content: center; font-size: var(--text-md); }
  .link-classico {
    align-self: flex-start; min-height: 44px; padding: 0; border: none; background: none; color: var(--cloro);
    font: inherit; font-size: var(--text-md); font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; gap: var(--space-6);
  }
  .link-classico :global(.ic) { width: 16px; height: 16px; }
</style>
