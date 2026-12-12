<script lang="ts">
  import { untrack } from 'svelte';
  import Conferma from '../../Conferma.svelte';
  import Foglio from '../../Foglio.svelte';
  import MessaggioBlocco from '../../MessaggioBlocco.svelte';
  import ModuloFoglio from '../../ModuloFoglio.svelte';
  import { api, eCodice, messaggioErrore, type Assegnazione, type TurnoAssegnazione } from '../../../lib/api';
  import { mancaNeiPosti, testoPostiSottoOccupati, testoTenuti } from '../../../lib/assegnazione';
  import { turnoBreve } from '../../../lib/campagne';

  /**
   * I posti per i nuovi di un turno (mockup 4A, la matita): un numero da 0 ai posti del turno; vuoto = tornano i posti del turno.
   * Sotto, «6 per la campagna, 2 tenuti per i passaggi» cambia mentre si scrive (è solo la differenza, il server rifà i conti).
   * Se i posti scendono sotto gli occupati il server risponde 409 `POSTI_SOTTO_OCCUPATI`: nessuno perde il posto, e il salvataggio
   * si ripete a due tocchi («Salva comunque?») con `confermaOltre`.
   */
  let { campagnaId, turno, chiudi, fatto }: {
    campagnaId: string;
    turno: TurnoAssegnazione;
    chiudi: () => void;
    fatto: (a: Assegnazione) => void;
  } = $props();

  const t0 = untrack(() => turno);
  let valore = $state(t0.postiCambiati && t0.postiCampagna != null ? String(t0.postiCampagna) : '');
  /** Il 409: quanti sono già occupati e la frase del server. */
  let oltre = $state<{ occupati: number; testo: string } | null>(null);
  let errore = $state('');
  let lavoro = $state(false);

  const quando = turnoBreve(t0, true);
  const manca = $derived(mancaNeiPosti(valore, t0.postiTurno));
  const numero = $derived(valore.trim() === '' ? t0.postiTurno : Number(valore));
  /** I tenuti che risulterebbero: solo con un valore valido e un turno con limite. */
  const anteprima = $derived.by(() => {
    if (manca || valore.trim() === '' || t0.postiTurno == null || numero == null) return '';
    const tenuti = t0.postiTurno - numero;
    return tenuti > 0 ? testoTenuti({ postiCampagna: numero, tenuti }) : 'Nessun posto tenuto per i passaggi.';
  });

  async function salva(confermaOltre: boolean) {
    errore = '';
    const posti = valore.trim() === '' ? null : Number(valore);
    try {
      const a = await api.salvaPostiCampagna(campagnaId, t0.lezioneId, { posti, ...(confermaOltre ? { confermaOltre: true } : {}) });
      fatto(a);
      return true;
    } catch (e) {
      if (eCodice(e, 'POSTI_SOTTO_OCCUPATI')) {
        const n = typeof e.dati?.occupati === 'number' ? e.dati.occupati : Number(/\d+/.exec(e.message)?.[0] ?? 0);
        oltre = { occupati: n, testo: testoPostiSottoOccupati(e.message || `Sono già occupati ${n} posti.\nConferma per salvare lo stesso: nessuno perde il posto.`) };
        return false;
      }
      throw e;
    }
  }
  const dopoSi = async () => {
    lavoro = true;
    try {
      if (await salva(true)) chiudi();
    } catch (e) {
      errore = messaggioErrore(e);
    } finally {
      lavoro = false;
    }
  };
</script>

<Foglio titolo="Posti per i nuovi" {chiudi} dalBasso>
  <ModuloFoglio primario="Salva" {chiudi} onsalva={() => salva(false)} disabilitato={!!manca || !!oltre || lavoro}>
    <p class="muted small nomargin">{quando}{t0.postiTurno != null ? ` · ${t0.postiTurno} posti nel turno` : ' · senza limite di posti'}</p>
    <label class="field"><span class="lbl">Posti per la campagna</span>
      <input class="inp m" inputmode="numeric" bind:value={valore} oninput={() => (oltre = null)} placeholder={t0.postiTurno != null ? String(t0.postiTurno) : 'senza limite'}
        aria-label="Posti per i nuovi in {quando}" aria-invalid={!!manca} autocomplete="off" />
      {#if manca}
        <span class="small errore" role="alert">{manca}</span>
      {:else}
        <span class="muted small" aria-live="polite">{anteprima || (t0.postiTurno != null ? `Vuoto: tornano i posti del turno (${t0.postiTurno}).` : 'Vuoto: nessun limite.')}</span>
      {/if}
    </label>
    {#if oltre}
      <MessaggioBlocco testo={oltre.testo} tipo="avviso" chiave={oltre} />
      <Conferma tono="cloro" class="btn btn-secondary" domanda="Salva comunque?" disabled={lavoro} onclick={dopoSi}>Salva comunque</Conferma>
    {/if}
    {#if errore}<MessaggioBlocco testo={errore} chiave={errore} />{/if}
  </ModuloFoglio>
</Foglio>

<style>
  .nomargin { margin: 0; }
  .errore { color: var(--warn); font-weight: 600; }
</style>
