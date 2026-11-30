<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, ErroreApi, messaggioErrore, type PaginaAttesa } from '../../lib/api';
  import { erroreConferme, esitoConferme, sottotitoloConferme, testoConferma } from '../../lib/attesa';

  /**
   * «Chiedi se sono interessati», nel foglio come l'avviso (design system, «Foglio»): una domanda uguale per tutte le
   * persone scelte nella vista «Persone in attesa». «{nome}» diventa il nome; chi non ha un'email finisce nell'elenco
   * da chiamare, che compare nel «fatto» (`onfatto`). Un errore resta nel foglio, col testo scritto.
   */
  let { ids, persone, pagina, onfatto, onchiudi }: {
    /** Le voci d'attesa delle persone scelte (una persona che aspetta più turni è chiesta una volta sola, dal chiamante) */
    ids: string[];
    persone: number;
    pagina: PaginaAttesa;
    onfatto: (messaggio: string, tipo?: 'ok' | 'avviso') => void;
    onchiudi: () => void;
  } = $props();

  const iniziale = untrack(() => testoConferma(pagina.societa));
  let oggetto = $state(iniziale.oggetto);
  let testo = $state(iniziale.testo);

  async function chiedi() {
    let r;
    try {
      r = await api.chiediConfermaAttesa({ ids, oggetto, testo });
    } catch (e) {
      const m = messaggioErrore(e, 'il server non risponde.');
      throw new ErroreApi(e instanceof ErroreApi ? e.status : 0, m.includes('\n') ? m : erroreConferme(m));
    }
    const e = esitoConferme(r);
    onfatto(e.testo, e.tipo);
  }
</script>

<Foglio titolo="Chiedi se sono interessati" chiudi={onchiudi}>
  <ModuloFoglio primario="Manda le email" lavoroTesto="Mando…" chiudi={onchiudi} onsalva={chiedi} disabilitato={!ids.length || !oggetto.trim() || !testo.trim()}>
    <span class="riga-i muted small">{sottotitoloConferme(persone)}
      <Fumetto tema="le email">Un'email per persona, anche se aspetta più turni. «{'{nome}'}» diventa il nome. Chi non ha un'email finisce nell'elenco da chiamare.</Fumetto></span>
    <label class="field"><span class="lbl">Oggetto</span><input class="inp" bind:value={oggetto} /></label>
    <label class="field"><span class="lbl">Testo</span><textarea class="inp testo" rows="6" bind:value={testo}></textarea></label>
  </ModuloFoglio>
</Foglio>

<style>
  .riga-i { display: flex; align-items: center; gap: var(--space-6); }
  .testo { min-height: 150px; font-family: var(--font-body); line-height: 1.45; resize: vertical; }
</style>
