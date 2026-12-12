<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type Campagna, type EsitoInvio, type TestoCampagna } from '../../lib/api';
  import { testoDelloInvio } from '../../lib/assegnazione';
  import { SEGNAPOSTO } from '../../lib/campagne';
  import { iso } from '../../lib/date';
  import { impila } from '../../lib/impila';
  import { quanti } from '../../lib/plurali';

  /**
   * Invio delle proposte di riconferma (ADR 0026): «Email» manda il testo alle famiglie con un indirizzo; «Avvisate a voce»
   * registra che la segreteria ha già avvisato (telefono o sportello, nel giorno scelto). Il risultato dice quante sono
   * partite e chi resta da chiamare. Il testo parte dalle impostazioni della società e si può modificare qui.
   * Dalla griglia di assegnazione (fase 3) partono anche le richieste nuove: se tra le richieste ci sono sia riconferme sia nuove
   * il testo non si modifica qui («Ognuna con il testo di partenza del suo tipo») e al server arrivano `oggetto` e `testo` null.
   */
  let { campagna, richieste, testo, chiudi, fatto }: {
    campagna: Campagna;
    richieste: { id: string; conEmail: boolean; tipo: 'RICONFERMA' | 'NUOVA' }[];
    /** il testo del tipo delle richieste («riconferma» o «proposta») delle impostazioni (se non c'è, i campi partono vuoti) */
    testo: TestoCampagna | null;
    chiudi: () => void;
    fatto: (e: EsitoInvio, modo: 'EMAIL' | 'A_VOCE') => void;
  } = $props();

  const oggi = iso(new Date());
  const conEmail = $derived(richieste.filter((r) => r.conEmail).length);
  const senzaEmail = $derived(richieste.length - conEmail);
  let modo = $state<'EMAIL' | 'A_VOCE'>(untrack(() => (richieste.some((r) => r.conEmail) ? 'EMAIL' : 'A_VOCE')));
  let oggetto = $state(untrack(() => testo?.oggetto ?? ''));
  let corpo = $state(untrack(() => testo?.testo ?? ''));
  /** Vuoto = la durata di base di ogni persona (quella della campagna, o del suo gruppo): si manda solo se la segreteria sceglie una data. */
  let scadeIl = $state('');
  let canale = $state<'TELEFONO' | 'SPORTELLO'>('TELEFONO');
  let giorno = $state(oggi);

  const tipoTesto = $derived(testoDelloInvio(richieste.map((r) => r.tipo)));
  const misto = $derived(tipoTesto === 'misto');
  /** Niente campi del testo: tipi diversi, oppure il testo di partenza non c'è (manca il permesso sulle Impostazioni): al server arriva null e usa il suo */
  const senzaCampi = $derived(misto || !testo);
  const soloNuove = $derived(tipoTesto === 'proposta');
  const valido = $derived((!scadeIl || scadeIl >= oggi) && (modo === 'A_VOCE' ? !!giorno && giorno <= oggi : (senzaCampi || (!!oggetto.trim() && !!corpo.trim())) && conEmail > 0));

  async function invia() {
    const e = await api.inviaProposte(campagna.id, {
      richieste: richieste.map((r) => r.id), scadeIl: scadeIl || null, modo,
      ...(modo === 'EMAIL' ? (senzaCampi ? { oggetto: null, testo: null } : { oggetto: oggetto.trim(), testo: corpo.trim() }) : { canale, giorno }),
    });
    fatto(e, modo);
  }
</script>

<Foglio titolo={soloNuove || misto ? quanti(richieste.length, 'proposta da inviare', 'proposte da inviare') : quanti(richieste.length, 'riconferma da inviare', 'riconferme da inviare')} {chiudi}>
  <ModuloFoglio primario={modo === 'EMAIL' ? `Invia ${quanti(conEmail, 'email', 'email')}` : `Segna ${quanti(richieste.length, 'avvisata', 'avvisate')}`} {chiudi} onsalva={invia} disabilitato={!valido} lavoroTesto="Invio…">
    <div class="seg" style:--n="2" use:impila role="group" aria-label="Come avvisare">
      <button type="button" aria-pressed={modo === 'EMAIL'} onclick={() => (modo = 'EMAIL')}>Email</button>
      <button type="button" aria-pressed={modo === 'A_VOCE'} onclick={() => (modo = 'A_VOCE')}>Avvisate a voce</button>
    </div>

    {#if modo === 'EMAIL'}
      {#if senzaEmail > 0}
        <p class="muted small nomargin" role="status">{conEmail > 0 ? `${quanti(senzaEmail, 'famiglia', 'famiglie')} senza email: ${senzaEmail === 1 ? 'resta' : 'restano'} da chiamare.` : 'Nessuna famiglia ha un indirizzo email: avvisale a voce.'}</p>
      {/if}
      {#if senzaCampi}
        <p class="muted small nomargin">{misto ? 'Ognuna con il testo di partenza del suo tipo: riconferma o proposta.' : `Parte il testo di partenza ${soloNuove ? 'delle proposte' : 'delle riconferme'}, quello delle Impostazioni.`}</p>
      {:else}
        <label class="field"><span class="lbl">Oggetto</span>
          <input class="inp" bind:value={oggetto} maxlength="200" aria-label="Oggetto dell'email" autocomplete="off" />
        </label>
        <label class="field"><span class="lbl">Testo</span>
          <textarea class="inp testo" bind:value={corpo} rows="8" aria-label="Testo dell'email"></textarea>
          <span class="muted small">Nel testo: {SEGNAPOSTO.map(([n, s]) => `${s} (${n})`).join(', ')}.</span>
        </label>
      {/if}
    {:else}
      <div class="due">
        <label class="field"><span class="lbl">Come</span>
          <select class="inp" bind:value={canale} aria-label="Canale dell'avviso">
            <option value="TELEFONO">Telefono</option>
            <option value="SPORTELLO">Sportello</option>
          </select>
        </label>
        <label class="field"><span class="lbl">Avvisate il</span>
          <input class="inp m" type="date" bind:value={giorno} max={oggi} aria-label="Giorno dell'avviso" />
        </label>
      </div>
    {/if}

    <label class="field"><span class="lbl">Rispondono entro il <span class="muted small">facoltativo</span></span>
      <input class="inp m" type="date" bind:value={scadeIl} min={oggi} aria-label="Scadenza della proposta" />
      <span class="muted small">Vuoto: {misto ? `riconferme ${quanti(campagna.durataRiconferma, 'giorno', 'giorni')}, nuove ${quanti(campagna.durataNuova, 'giorno', 'giorni')}` : quanti(soloNuove ? campagna.durataNuova : campagna.durataRiconferma, 'giorno', 'giorni')} dall'invio, più per i gruppi che ne hanno di più.</span>
    </label>
  </ModuloFoglio>
</Foglio>

<style>
  .testo { min-height: 160px; resize: vertical; font: inherit; }
  .nomargin { margin: 0; }
  .seg button { min-height: 44px; }
</style>
