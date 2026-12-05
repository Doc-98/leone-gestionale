<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import Avatar from '../components/Avatar.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Icona from '../components/Icona.svelte';
  import Aspetto from './Aspetto.svelte';
  import CambioPassword from './CambioPassword.svelte';
  import { nomiRuoli } from '../lib/navigazione';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * «Il mio account»: ciò che riguarda chi sta usando il programma e non la società. Si apre dall'avatar (telefono e computer)
   * e può stare nella barra in basso. Raccoglie «Cambia password», l'aspetto (tema chiaro o scuro, di questo dispositivo)
   * ed «Esci»: tre cose che prima stavano sparse nel menu «Altro» e nella barra laterale.
   */
  const utente = $derived(sessione.utente);
  const nome = $derived(utente ? `${utente.nome} ${utente.cognome}`.trim() : '');
  const iniziali = $derived(utente ? ((utente.nome[0] ?? '') + (utente.cognome[0] ?? '')).toUpperCase() : '');
  let cambiata = $state(false);
</script>

<BarraPagina titolo="Il mio account" />

{#if utente}
  <section class="card chi" aria-label="Chi sei">
    <Avatar {iniziali} misura={44} grande />
    <span class="dati"><b class="tronca" title={nome}>{nome}</b><span class="muted small tronca" title={utente.email}>{utente.email}</span><span class="muted small tronca">{nomiRuoli(utente.ruoli)}</span></span>
  </section>
{/if}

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
</style>
