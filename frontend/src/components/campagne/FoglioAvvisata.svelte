<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type Campagna, type CanaleCampagna, type EsitoInvio, type RigaRichiesta } from '../../lib/api';
  import { iso } from '../../lib/date';
  import { quanti } from '../../lib/plurali';

  /**
   * «Segna avvisata…»: la segreteria ha avvisato a voce (telefono, sportello) una o più famiglie, senza passare dall'email.
   * Registra canale, giorno e, se serve, la nota, e fa partire la scadenza.
   */
  let { campagna, richieste, chiudi, fatto }: { campagna: Campagna; richieste: RigaRichiesta[]; chiudi: () => void; fatto: (e: EsitoInvio | null, quante: number) => void } = $props();

  const oggi = iso(new Date());
  let canale = $state<CanaleCampagna>('TELEFONO');
  let giorno = $state(oggi);
  /** Vuoto = la durata di base di ogni persona. Su una richiesta già PROPOSTA la scadenza non si sposta da qui. */
  let scadeIl = $state('');
  const giaProposta = $derived(richieste.length === 1 && richieste[0].stato === 'PROPOSTA');
  let nota = $state('');

  async function segna() {
    // una richiesta alla volta: `avvisata` è per singola richiesta; per più richieste si usa l'invio «a voce»
    if (richieste.length > 1) {
      const e = await api.inviaProposte(campagna.id, { richieste: richieste.map((r) => r.id), scadeIl: scadeIl || null, modo: 'A_VOCE', canale: canale === 'SPORTELLO' ? 'SPORTELLO' : 'TELEFONO', giorno });
      fatto(e, richieste.length);
      return;
    }
    await api.avvisata(richieste[0].id, { canale, giorno, ...(!giaProposta && scadeIl ? { scadeIl } : {}), nota: nota.trim() || null });
    fatto(null, 1);
  }
</script>

<Foglio titolo={richieste.length === 1 ? `Avvisata: ${richieste[0].nome} ${richieste[0].cognome}` : `Segna ${quanti(richieste.length, 'avvisata', 'avvisate')}`} {chiudi}>
  <ModuloFoglio primario="Segna avvisata" {chiudi} onsalva={segna} disabilitato={!giorno || giorno > oggi || (!!scadeIl && scadeIl < oggi)}>
    <div class="due">
      <label class="field"><span class="lbl">Come</span>
        <select class="inp" bind:value={canale} aria-label="Canale dell'avviso">
          <option value="TELEFONO">Telefono</option>
          <option value="SPORTELLO">Sportello</option>
        </select>
      </label>
      <label class="field"><span class="lbl">Avvisata il</span>
        <input class="inp m" type="date" bind:value={giorno} max={oggi} aria-label="Giorno dell'avviso" />
      </label>
    </div>
    {#if !giaProposta}
      <label class="field"><span class="lbl">Risponde entro il <span class="muted small">facoltativo</span></span>
        <input class="inp m" type="date" bind:value={scadeIl} min={oggi} aria-label="Scadenza della proposta" />
        <span class="muted small">Vuoto: {quanti(campagna.durataRiconferma, 'giorno', 'giorni')} dall'avviso, più per i gruppi che ne hanno di più.</span>
      </label>
    {/if}
    {#if richieste.length === 1}
      <label class="field"><span class="lbl">Nota <span class="muted small">facoltativa</span></span>
        <textarea class="inp" rows="3" maxlength="300" bind:value={nota} aria-label="Nota sull'avviso"></textarea>
      </label>
    {/if}
  </ModuloFoglio>
</Foglio>
