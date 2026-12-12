<script lang="ts">
  import Foglio from '../../Foglio.svelte';
  import MessaggioBlocco from '../../MessaggioBlocco.svelte';
  import { messaggioErrore, type RigaAssegnazione, type TurnoAssegnazione } from '../../../lib/api';
  import { testoBozza } from '../../../lib/assegnazione';
  import { turnoBreve } from '../../../lib/campagne';
  import { ordinale } from '../../../lib/graduatoria';

  /**
   * Le bozze del corso (telefono, mockup 4C: il riquadro «Bozze»): una riga per richiesta con i turni assegnati e «Rimuovi» (verbo
   * nudo, il nome intero è nell'`aria-label`). Una bozza non è ancora un'iscrizione né un'email: si rimuove con un tocco. Quando
   * non ce n'è più il foglio si chiude da solo. Niente stampa: ci sono i nomi.
   */
  let { richieste, turni, modificabile, chiudi, togli }: {
    richieste: RigaAssegnazione[];
    turni: TurnoAssegnazione[];
    modificabile: boolean;
    chiudi: () => void;
    /** Rimuove la bozza e dice com'è andata: `''` se tutto bene, altrimenti il testo dell'errore */
    togli: (riga: RigaAssegnazione) => Promise<string>;
  } = $props();

  const bozze = $derived(richieste.filter((r) => r.proposta?.stato === 'BOZZA'));
  const turnoDi = (id: string) => turni.find((t) => t.lezioneId === id);
  let errore = $state('');
  let lavoro = $state('');

  async function vai(r: RigaAssegnazione) {
    lavoro = r.richiestaId;
    errore = '';
    try {
      errore = await togli(r);
    } catch (e) {
      errore = messaggioErrore(e);
    } finally {
      lavoro = '';
    }
  }
  $effect(() => {
    if (!bozze.length) chiudi();
  });
</script>

<Foglio titolo="Bozze" {chiudi} dalBasso>
  {#if errore}<MessaggioBlocco testo={errore} chiave={errore} />{/if}
  <ul class="elenco">
    {#each bozze as r (r.richiestaId)}
      <li class="riga">
        <span class="m small muted pos" aria-hidden="true">{r.posizione != null ? ordinale(r.posizione) : 'R'}</span>
        <span class="nome">
          <b>{r.nome} {r.cognome}</b>
          <span class="small muted">{#if r.proposta?.turni.length}{r.proposta.turni.map((l) => { const t = turnoDi(l); return t ? turnoBreve(t) : ''; }).filter(Boolean).join(' · ')}{:else}turno da assegnare{/if} · {testoBozza(r)}</span>
        </span>
        {#if modificabile && r.assegnabile && r.proposta?.turni.length}
          <button type="button" class="btn btn-sm btn-secondary" disabled={lavoro === r.richiestaId} aria-label="Rimuovi la bozza di {r.nome} {r.cognome}" onclick={() => vai(r)}>Rimuovi</button>
        {/if}
      </li>
    {/each}
  </ul>
</Foglio>

<style>
  .elenco { list-style: none; margin: 0; padding: 0; }
  .riga { display: flex; align-items: center; gap: var(--space-10); min-height: 56px; padding: var(--space-6) 0; border-top: 1px solid var(--line-soft); }
  .riga:first-child { border-top: none; }
  .riga .btn { height: 44px; flex-shrink: 0; }
  .pos { width: 30px; flex-shrink: 0; }
  .nome { display: flex; flex-direction: column; flex: 1 1 0; min-width: 0; }
  .nome b { font-weight: 600; overflow-wrap: anywhere; }
</style>
