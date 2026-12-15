<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import Avatar from '../components/Avatar.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import Aspetto from './Aspetto.svelte';
  import CambioPassword from './CambioPassword.svelte';
  import { api, messaggioErrore } from '../lib/api';
  import { formattaCodiceAbbinamento, leggiCodiceDaHash } from '../lib/dispositiviRegistrati';
  import { filtraCifrePin, pinValido } from '../lib/inattivita';
  import { nomiRuoli } from '../lib/navigazione';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * «Il mio account»: ciò che riguarda chi sta usando il programma e non la società. Si apre dall'avatar (telefono e computer)
   * e può stare nella barra in basso. Raccoglie «Cambia password», l'aspetto (tema chiaro o scuro, di questo dispositivo),
   * la registrazione di questo dispositivo (ADR 0036) ed «Esci».
   */
  const utente = $derived(sessione.utente);
  const nome = $derived(utente ? `${utente.nome} ${utente.cognome}`.trim() : '');
  const iniziali = $derived(utente ? ((utente.nome[0] ?? '') + (utente.cognome[0] ?? '')).toUpperCase() : '');
  const dispositivo = $derived(utente?.dispositivo ?? null);
  let cambiata = $state(false);

  let codice = $state(leggiCodiceDaHash(typeof location !== 'undefined' ? location.hash : ''));
  let abbinaInCorso = $state(false);
  let confermaScollega = $state(false);
  let esitoDisp = $state<{ testo: string; tipo: 'ok' | 'err' } | null>(null);

  // PIN personale per il cambio operatore rapido (ADR 0040)
  let pinNuovo = $state('');
  let pinConferma = $state('');
  let passwordPin = $state('');
  let salvaPinInCorso = $state(false);
  let rimuoviPinAperto = $state(false);
  let passwordRimuoviPin = $state('');
  let esitoPin = $state<{ testo: string; tipo: 'ok' | 'err' } | null>(null);

  const pinCoincide = $derived(pinNuovo.length > 0 && pinNuovo === pinConferma);
  const pinPronto = $derived(pinValido(pinNuovo) && pinCoincide && passwordPin.length > 0 && !salvaPinInCorso);

  async function salvaPin(e: SubmitEvent) {
    e.preventDefault();
    if (!pinPronto) return;
    salvaPinInCorso = true;
    esitoPin = null;
    try {
      await api.impostaProprioPin(passwordPin, pinNuovo);
      pinNuovo = '';
      pinConferma = '';
      passwordPin = '';
      rimuoviPinAperto = false;
      await sessione.aggiorna();
      esitoPin = { testo: 'PIN salvato: ora puoi cambiare operatore rapidamente sui dispositivi registrati.', tipo: 'ok' };
    } catch (err) {
      esitoPin = { testo: messaggioErrore(err), tipo: 'err' };
    } finally {
      salvaPinInCorso = false;
    }
  }

  async function rimuoviPin(e: SubmitEvent) {
    e.preventDefault();
    if (!passwordRimuoviPin || salvaPinInCorso) return;
    salvaPinInCorso = true;
    esitoPin = null;
    try {
      await api.rimuoviProprioPin(passwordRimuoviPin);
      passwordRimuoviPin = '';
      rimuoviPinAperto = false;
      await sessione.aggiorna();
      esitoPin = { testo: 'PIN rimosso: sui dispositivi condivisi accedi con email e password.', tipo: 'ok' };
    } catch (err) {
      esitoPin = { testo: messaggioErrore(err), tipo: 'err' };
    } finally {
      salvaPinInCorso = false;
    }
  }

  async function abbina(e: SubmitEvent) {
    e.preventDefault();
    if (!codice.trim()) return;
    abbinaInCorso = true;
    esitoDisp = null;
    try {
      const d = await api.abbinaDispositivo(codice);
      codice = '';
      await sessione.aggiorna();
      esitoDisp = { testo: `Dispositivo registrato come «${d.nome}»: resta attivo fino a revoca.`, tipo: 'ok' };
    } catch (err) {
      esitoDisp = { testo: messaggioErrore(err), tipo: 'err' };
    } finally {
      abbinaInCorso = false;
    }
  }

  async function scollega() {
    confermaScollega = false;
    esitoDisp = null;
    try {
      await api.scollegaQuestoDispositivo();
      await sessione.aggiorna();
      esitoDisp = { testo: 'Questo browser non è più collegato come dispositivo registrato.', tipo: 'ok' };
    } catch (err) {
      esitoDisp = { testo: messaggioErrore(err), tipo: 'err' };
    }
  }
</script>

<BarraPagina titolo="Il mio account" />

{#if utente}
  <section class="card chi" aria-label="Chi sei">
    <Avatar {iniziali} misura={44} grande />
    <span class="dati"><b class="tronca" title={nome}>{nome}</b><span class="muted small tronca" title={utente.email}>{utente.email}</span><span class="muted small tronca">{nomiRuoli(utente.ruoli)}</span></span>
  </section>
{/if}

<section class="card sez" id="imp-dispositivo" aria-labelledby="mio-dispositivo">
  <div class="sez-t">
    <h2 id="mio-dispositivo" class="grow">Questo dispositivo</h2>
    <Fumetto tema="la registrazione del dispositivo">
      I dispositivi registrati della società abilitano la scheda cliente essenziale al banco e restano attivi anche cambiando operatore, fino a revoca dell'amministratore.
    </Fumetto>
  </div>
  <div class="sez-c">
    {#if esitoDisp}
      <MessaggioBlocco testo={esitoDisp.testo} tipo={esitoDisp.tipo} chiave={esitoDisp} />
    {/if}
    {#if dispositivo}
      <div class="disp-attivo">
        <div class="grow">
          <div class="riga-stato">
            <b>{dispositivo.nome}</b>
            <span class="pill passa">Registrato</span>
          </div>
          <span class="muted small">{dispositivo.postazione ?? 'Dispositivo della società'} · attivo fino a revoca</span>
        </div>
        {#if confermaScollega}
          <button type="button" class="btn btn-sm btn-scollega-arm" onclick={scollega}>Scollega?</button>
        {:else}
          <button type="button" class="btn btn-secondary btn-sm" onclick={() => (confermaScollega = true)}>
            <Icona nome="scollega" />Scollega questo browser
          </button>
        {/if}
      </div>
    {:else}
      <form class="abbina-form" onsubmit={abbina}>
        <label class="campo-codice">
          <span class="lbl">Codice di abbinamento</span>
          <input
            type="text"
            class="inp mono codice-inp"
            placeholder="Es. K7M4-P9X2"
            autocomplete="off"
            value={codice}
            oninput={(e) => (codice = formattaCodiceAbbinamento((e.currentTarget as HTMLInputElement).value))}
          />
        </label>
        <button type="submit" class="btn btn-primary sx" disabled={abbinaInCorso || codice.replace('-', '').length < 8}>
          <Icona nome="qr" />{abbinaInCorso ? 'Registro…' : 'Registra questo dispositivo'}
        </button>
      </form>
    {/if}
  </div>
</section>

<section class="card sez" id="imp-pin" aria-labelledby="mio-pin">
  <div class="sez-t">
    <h2 id="mio-pin" class="grow">PIN per dispositivi condivisi</h2>
    <span class={`pill ${utente?.haPin ? 'passa' : 'spento'}`}>{utente?.haPin ? 'Impostato' : 'Non impostato'}</span>
    <Fumetto tema="il PIN personale">
      Serve per cambiare operatore in due secondi sui tablet e PC registrati della società. Scegli da 4 a 6 cifre: viene salvato in forma protetta e non è mai leggibile, nemmeno agli amministratori.
    </Fumetto>
  </div>
  <div class="sez-c pin-sez">
    {#if esitoPin}
      <MessaggioBlocco testo={esitoPin.testo} tipo={esitoPin.tipo} chiave={esitoPin} />
    {/if}
    <form class="pin-form" onsubmit={salvaPin}>
      <div class="pin-due">
        <label class="campo-pin">
          <span class="lbl">{utente?.haPin ? 'Nuovo PIN (4–6 cifre)' : 'PIN (4–6 cifre)'}</span>
          <input
            type="password"
            inputmode="numeric"
            maxlength="6"
            class="inp mono"
            autocomplete="off"
            placeholder="4–6 cifre"
            value={pinNuovo}
            oninput={(e) => (pinNuovo = filtraCifrePin((e.currentTarget as HTMLInputElement).value))}
          />
        </label>
        <label class="campo-pin">
          <span class="lbl">Ripeti il PIN</span>
          <input
            type="password"
            inputmode="numeric"
            maxlength="6"
            class="inp mono"
            autocomplete="off"
            placeholder="Ripeti le cifre"
            value={pinConferma}
            oninput={(e) => (pinConferma = filtraCifrePin((e.currentTarget as HTMLInputElement).value))}
          />
        </label>
      </div>
      {#if pinConferma.length > 0 && !pinCoincide}
        <p class="muted small nomargin">I due PIN non coincidono.</p>
      {/if}
      <label class="campo-pin campo-pw">
        <span class="lbl">Password attuale per confermare</span>
        <input type="password" class="inp" autocomplete="current-password" bind:value={passwordPin} />
      </label>
      <div class="pin-azioni">
        <button type="submit" class="btn btn-accent" disabled={!pinPronto}>
          <Icona nome="chiave" />{salvaPinInCorso ? 'Salvo…' : utente?.haPin ? 'Aggiorna il PIN' : 'Imposta il PIN'}
        </button>
        {#if utente?.haPin && !rimuoviPinAperto}
          <button type="button" class="btn btn-secondary" onclick={() => ((rimuoviPinAperto = true), (esitoPin = null))}>
            Rimuovi il PIN
          </button>
        {/if}
      </div>
    </form>

    {#if utente?.haPin && rimuoviPinAperto}
      <form class="rimuovi-pin" onsubmit={rimuoviPin}>
        <label class="campo-pin campo-pw">
          <span class="lbl">Conferma con la password attuale per rimuovere il PIN</span>
          <input type="password" class="inp" autocomplete="current-password" bind:value={passwordRimuoviPin} />
        </label>
        <div class="pin-azioni">
          <button type="submit" class="btn btn-sm btn-scollega-arm" disabled={!passwordRimuoviPin || salvaPinInCorso}>
            Rimuovi il PIN
          </button>
          <button type="button" class="btn btn-secondary btn-sm" onclick={() => ((rimuoviPinAperto = false), (passwordRimuoviPin = ''))}>
            Annulla
          </button>
        </div>
      </form>
    {/if}
  </div>
</section>

<section class="card sez" id="imp-password" aria-labelledby="mio-password">
  <div class="sez-t"><h2 id="mio-password" class="grow">Cambia password</h2></div>
  <div class="sez-c">
    {#if cambiata}<p class="msg ok nomargin" data-testid="messaggio" use:annunciando={{ testo: 'Password cambiata.', tipo: 'ok' }}>Password cambiata.</p>{/if}
    <CambioPassword fatto={() => (cambiata = true)} />
  </div>
</section>

<Aspetto />

<section class="card sez" id="imp-esci" aria-labelledby="mio-esci">
  <div class="sez-t"><h2 id="mio-esci" class="grow">Esci</h2><span class="spiega">da questo dispositivo</span></div>
  <div class="sez-c">
    <button type="button" class="btn btn-secondary sx" onclick={() => sessione.esci()}><Icona nome="esci" />Esci</button>
  </div>
</section>

<style>
  .chi { display: flex; align-items: center; gap: var(--space-12); padding: var(--space-14) var(--space-16); }
  .dati { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .tronca { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sx { align-self: flex-start; }
  .disp-attivo { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-10); }
  .riga-stato { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .abbina-form { display: flex; flex-direction: column; gap: var(--space-10); }
  .campo-codice { display: flex; flex-direction: column; gap: var(--space-6); max-width: 260px; }
  .codice-inp { letter-spacing: 0.1em; text-transform: uppercase; }
  .btn-scollega-arm { background: var(--ferma-bg); color: var(--ferma-fg); border: 1px solid var(--danger); font-weight: 700; }
  .pin-sez { display: flex; flex-direction: column; gap: var(--space-14); }
  .pin-form { display: flex; flex-direction: column; gap: var(--space-12); }
  .pin-due { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--space-10); max-width: 420px; }
  .campo-pin { display: flex; flex-direction: column; gap: var(--space-6); }
  .campo-pw { max-width: 320px; }
  .pin-azioni { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8); }
  .rimuovi-pin { display: flex; flex-direction: column; gap: var(--space-10); padding-top: var(--space-12); border-top: 1px solid var(--line-soft); }
</style>
