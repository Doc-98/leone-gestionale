<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, ErroreApi, messaggioErrore, type RichiestaCampagna } from '../../lib/api';

  /**
   * «Verifica il gruppo…» (permesso «Clienti»; ADR 0026, 6a): una richiesta nuova dichiara un gruppo che dà precedenza
   * («Alunni dell'Istituto»); finché non è verificato non conta. Qui chi ha controllato segna l'appartenenza come verificata
   * (stessa azione di Clienti › Gruppi da verificare): la categoria e la posizione si ricalcolano. Il backend verifica una
   * appartenenza per volta: se una fallisce il foglio dice quali sono andate e lascia da riprovare le altre.
   */
  let { richiesta, chiudi, fatto }: { richiesta: RichiestaCampagna; chiudi: () => void; fatto: (r: RichiestaCampagna) => void } = $props();

  const gruppi = $derived(richiesta.gruppiDichiarati.filter((g) => !g.verificata));
  // di partenza sono tutti da verificare: la segreteria ne toglie uno solo se non l'ha controllato (si legge una volta sola)
  let scelti = $state<string[]>(untrack(() => gruppi.map((g) => g.appartenenzaId)));
  let fatte = $state<string[]>([]);
  const alterna = (id: string) => (scelti = scelti.includes(id) ? scelti.filter((x) => x !== id) : [...scelti, id]);
  const nomeDi = (id: string) => gruppi.find((g) => g.appartenenzaId === id)?.nome ?? '';

  async function verifica() {
    for (const id of [...scelti]) {
      try {
        await api.verificaAppartenenza(id);
      } catch (e) {
        if (!fatte.length) throw e;
        throw new ErroreApi(e instanceof ErroreApi ? e.status : 500, `Verifica incompleta: ${fatte.map((x) => `«${nomeDi(x)}»`).join(', ')} verificat${fatte.length === 1 ? 'o' : 'i'}, «${nomeDi(id)}» no.\n${messaggioErrore(e)} Riprova per gli altri.`);
      }
      fatte = [...fatte, id];
      scelti = scelti.filter((x) => x !== id);
    }
    fatto(await api.richiesta(richiesta.id));
  }
</script>

<Foglio titolo="Verifica il gruppo" {chiudi}>
  <ModuloFoglio primario={scelti.length > 1 ? 'Verifica i gruppi' : 'Verifica il gruppo'} {chiudi} onsalva={verifica} disabilitato={scelti.length === 0}>
    <p class="muted small nomargin">{richiesta.nome} {richiesta.cognome}{richiesta.codice ? ` · ${richiesta.codice}` : ''}</p>
    <ul class="gruppi">
      {#each gruppi as g (g.appartenenzaId)}
        <li><div class="riga-g"><label class="casella"><input type="checkbox" checked={scelti.includes(g.appartenenzaId) || fatte.includes(g.appartenenzaId)} disabled={fatte.includes(g.appartenenzaId)} onchange={() => alterna(g.appartenenzaId)} aria-label="Verifica «{g.nome}»" /><span class="quadro" aria-hidden="true"></span></label>
          <span>«{g.nome}» {fatte.includes(g.appartenenzaId) ? 'verificato ora' : 'dichiarato'}</span></div></li>
      {/each}
    </ul>
  </ModuloFoglio>
</Foglio>

<style>
  .nomargin { margin: 0; }
  .gruppi { list-style: none; margin: 0; padding: 0; }
  .riga-g { display: flex; align-items: center; gap: var(--space-8); min-height: 44px; }
</style>
