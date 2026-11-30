<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, ErroreApi, messaggioErrore, type PaginaAttesa, type TurnoPosti, type VoceAttesa } from '../../lib/api';
  import { erroreAvviso, erroreAVoce, esitoAVoce, esitoAvviso, testoAvviso, titoloAvviso } from '../../lib/attesa';

  /**
   * L'avviso a chi tocca un posto, nel foglio (design system, «Foglio» e «Modulo nel foglio»), uguale dalle due viste:
   * l'email già scritta, da cambiare se serve, oppure «Avvisato a voce» (nello spazio `sotto`) per chi telefona. In
   * tutti e due i casi parte il conto dei giorni per rispondere (impostazione della società).
   * - Riuscito: il foglio si chiude e il «fatto» va nella card della riga (`onfatto`). Se la posta non è configurata
   *   (`NON_INVIATA`) l'avviso è registrato ma non partito: si chiude lo stesso, con l'ambra nella card.
   * - Non riuscito (errore del server, senza email, invio fallito): niente è registrato, il foglio resta aperto col testo
   *   scritto e l'errore, su due righe, sta nel foglio. L'errore è uno solo (`errore`): il più recente.
   * - Finché lavora (`inviando`, email o voce) «Avvisato a voce», «Manda l'avviso» e «Annulla» sono spenti e il foglio non si chiude.
   */
  let { voce, turno, pagina, onfatto, onchiudi }: {
    voce: VoceAttesa;
    turno: TurnoPosti;
    pagina: PaginaAttesa;
    onfatto: (messaggio: string, tipo?: 'ok' | 'avviso') => void;
    onchiudi: () => void;
  } = $props();

  // il testo di partenza si scrive una volta: poi è di chi lo modifica (il foglio si ricrea per ogni persona)
  const iniziale = untrack(() => testoAvviso(voce, turno, pagina));
  let oggetto = $state(iniziale.oggetto);
  let testo = $state(iniziale.testo);
  let errore = $state('');
  let inviando = $state(false);
  /** Dice a `chiudiDopo` che il salvataggio non è riuscito: `ModuloFoglio` chiama `chiudi` quando `onsalva` finisce, e qui non deve chiudersi */
  let fallito = false;
  const chi = $derived(`${voce.nome} ${voce.cognome}`);
  const senzaEmail = $derived(!voce.contatti.length);
  const avvisata = $derived(!!voce.avvisataIl);

  /** Due righe con l'attacco in grassetto, se il server non le ha già mandate così. */
  function dueRighe(e: unknown, comporre: (motivo: string) => string): string {
    const m = messaggioErrore(e, 'il server non risponde.');
    return m.includes('\n') ? m : comporre(m);
  }

  async function invia() {
    errore = '';
    fallito = false;
    inviando = true;
    try {
      const r = await api.avvisaAttesa(voce.id, { oggetto, testo });
      const e = esitoAvviso(r, { chi, contatti: voce.contatti, giorniRisposta: pagina.giorniRisposta, avvisata });
      if (e.tipo === 'err') {
        errore = e.testo;
        fallito = true;
        return;
      }
      onfatto(e.testo, e.tipo);
    } catch (e) {
      errore = dueRighe(e, erroreAvviso);
      fallito = true;
    } finally {
      inviando = false;
    }
  }

  async function aVoce() {
    inviando = true;
    try {
      await api.avvisataAVoce(voce.id);
    } catch (e) {
      errore = dueRighe(e, erroreAVoce);
      inviando = false;
      return;
    }
    inviando = false;
    onfatto(esitoAVoce(chi, pagina.giorniRisposta));
  }

  /** `ModuloFoglio` chiude da sé quando `onsalva` finisce; se è finita con un errore il foglio resta aperto. */
  function chiudiDopo() {
    if (fallito) {
      fallito = false;
      return;
    }
    onchiudi();
  }
</script>

<Foglio titolo={titoloAvviso(chi)} chiudi={onchiudi} troncaTitolo>
  <ModuloFoglio primario="Manda l'avviso" lavoroTesto="Mando…" chiudi={chiudiDopo} onsalva={invia} {errore} inCorso={inviando}
    disabilitato={senzaEmail || !oggetto.trim() || !testo.trim()}>
    <span class="muted small">{senzaEmail ? (avvisata ? 'Nessun indirizzo email: telefona alla famiglia.' : 'Nessun indirizzo email: telefona e segna «Avvisato a voce».') : `a ${voce.contatti.join(', ')}`}</span>
    <label class="field"><span class="lbl">Oggetto</span><input class="inp" bind:value={oggetto} /></label>
    <label class="field"><span class="lbl">Testo</span><textarea class="inp testo" rows="9" bind:value={testo}></textarea></label>
    {#snippet sotto()}
      <button type="button" class="btn btn-quieto btn-sm sx" disabled={inviando} onclick={aVoce}>Avvisato a voce</button>
    {/snippet}
  </ModuloFoglio>
</Foglio>

<style>
  .muted { overflow-wrap: anywhere; }
  .testo { min-height: 190px; font-family: var(--font-body); line-height: 1.45; resize: vertical; }
</style>
