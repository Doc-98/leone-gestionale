<script lang="ts">
  import Icona from '../Icona.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import { api, messaggioErrore, type Anteprima, type Campagna, type EsitoPreparazione, type RigaAnteprima } from '../../lib/api';
  import { eta } from '../../lib/attesa';
  import { frasiAnteprima, turnoBreve } from '../../lib/campagne';
  import { dataBreve } from '../../lib/date';
  import { quanti } from '../../lib/plurali';

  /**
   * L'anteprima delle riconferme (ADR 0026, fase 1): chi sta frequentando i corsi della campagna nel giorno di riferimento
   * e in quale corso verrebbe riconfermato. In alto i contatori degli avvisi; sotto, l'elenco per corso con la tendina del
   * corso proposto dove serve (senza esito, senza livello successivo, fuori dalla campagna). «Prepara N riconferme» crea le
   * richieste da proporre: l'invio alle famiglie è un passo a parte. È una pagina e non un foglio perché l'elenco è lungo.
   */
  let { campagna, preparate, segnala }: {
    campagna: Campagna; preparate: (e: EsitoPreparazione) => void;
    /** Un errore (anteprima o preparazione): lo mostra la pagina, che ha un solo messaggio. */
    segnala: (testo: string) => void;
  } = $props();

  let anteprima = $state<Anteprima | null>(null);
  let lavoro = $state(false);
  let caricataKo = $state(false);
  /** Il corso scelto a mano per una riga (iscrizione → corso). */
  let scelte = $state<Record<string, string>>({});
  /** I corsi aperti: di base tutti chiusi (le righe possono essere centinaia). */
  let aperti = $state<Set<string>>(new Set());
  const alterna = (id: string) => { const n = new Set(aperti); if (n.has(id)) n.delete(id); else n.add(id); aperti = n; };

  $effect(() => {
    const id = campagna.id;
    anteprima = null;
    caricataKo = false;
    api.anteprimaRiconferme(id).then((a) => (anteprima = a)).catch((e) => { caricataKo = true; segnala(messaggioErrore(e, 'Non riesco a preparare l\'anteprima.')); });
  });

  const nomeCorso = (id: string) => campagna.corsi.find((c) => c.corsoId === id)?.nome ?? '';
  /** Il corso con cui la riga verrebbe preparata: quello scelto a mano, altrimenti quello proposto se sta nella campagna. */
  const corsoDi = (r: RigaAnteprima): string | null => scelte[r.iscrizioneId] ?? (r.avvisi.includes('FUORI_CAMPAGNA') ? null : r.corsoPropostoId);
  const inclusa = (r: RigaAnteprima) => !r.avvisi.includes('GIA_PREPARATA') && (r.preparabile || !!scelte[r.iscrizioneId]);
  const incluse = $derived((anteprima?.righe ?? []).filter(inclusa));
  const conTendina = (r: RigaAnteprima) => !r.avvisi.includes('GIA_PREPARATA') && (r.avvisi.includes('FUORI_CAMPAGNA') || r.avvisi.includes('SENZA_LIVELLO_SUCCESSIVO') || r.avvisi.includes('SENZA_ESITO'));

  /** Le righe per corso di provenienza, nell'ordine del server. */
  const perCorso = $derived.by(() => {
    const gruppi: { corsoId: string; nome: string; righe: RigaAnteprima[] }[] = [];
    for (const r of anteprima?.righe ?? []) {
      let g = gruppi.find((x) => x.corsoId === r.daCorsoId);
      if (!g) gruppi.push((g = { corsoId: r.daCorsoId, nome: r.daCorso, righe: [] }));
      g.righe.push(r);
    }
    return gruppi;
  });

  const NOME_AVVISO: Record<string, string> = {
    SENZA_ESITO: 'Senza esito', SENZA_LIVELLO_SUCCESSIVO: 'Nessun livello successivo', FUORI_CAMPAGNA: 'Fuori dalla campagna', PASSAGGIO: 'Passaggio di livello', GIA_PREPARATA: 'Già preparata',
  };

  async function prepara() {
    lavoro = true;
    try {
      const voci = incluse.map((r) => ({ iscrizioneId: r.iscrizioneId, corsoId: corsoDi(r)! }));
      preparate(await api.preparaRiconferme(campagna.id, voci));
    } catch (e) {
      segnala(messaggioErrore(e));
    } finally {
      lavoro = false;
    }
  }
</script>

<section class="card anteprima" aria-label="Anteprima delle riconferme">
  <div class="testa">
    <h2>Anteprima delle riconferme</h2>
    {#if anteprima}<span class="muted small">iscritti al {dataBreve(anteprima.dataRiferimento)} · {quanti(anteprima.righe.length, 'persona', 'persone')}</span>{/if}
    <span class="grow"></span>
    <button type="button" class="btn btn-primary" disabled={!incluse.length || lavoro} onclick={prepara}>{lavoro ? 'Preparo…' : `Prepara ${quanti(incluse.length, 'riconferma', 'riconferme')}`}</button>
  </div>

  {#if !anteprima && !caricataKo}<StatoVuoto caricamento />{/if}

  {#if anteprima}
    {@const avvisi = frasiAnteprima(anteprima.quanti)}
    {#if avvisi.length}
      <div class="avvisi" role="list" aria-label="Da guardare prima di preparare">{#each avvisi as a (a)}<span class="pill warn" role="listitem">{a}</span>{/each}</div>
    {/if}
    {#each perCorso as g (g.corsoId)}
      {@const aperto = aperti.has(g.corsoId)}
      {@const daGuardare = g.righe.filter((x) => conTendina(x)).length}
      <h3 class="corso-h">
        <button type="button" class="corso-t" aria-expanded={aperto} aria-controls="corso-{g.corsoId}" onclick={() => alterna(g.corsoId)}>
          <Icona nome={aperto ? 'su' : 'giu'} />
          <span class="lbl">{g.nome} · {g.righe.length}</span>
          {#if daGuardare}<span class="pill warn">{daGuardare} da guardare</span>{/if}
        </button>
      </h3>
      <ul class="righe" id="corso-{g.corsoId}" hidden={!aperto}>
        {#each g.righe as r (r.iscrizioneId)}
          <li class="riga" class:esclusa={!inclusa(r) && !conTendina(r)}>
            <div class="chi">
              <b>{r.nome} {r.cognome}</b>
              <span class="muted small">{[eta(r.eta), r.avvisi.includes('GIA_PREPARATA') ? '' : `${r.daCorso} → ${r.corsoProposto}`].filter(Boolean).join(' · ')}{r.daTurno ? ` · ${turnoBreve(r.daTurno)}` : ''}</span>
            </div>
            <div class="avv">
              {#if r.esito}<span class="tag t-altro">{r.esito === 'PASSA' ? 'passa' : 'continua'}</span>{/if}
              {#each r.avvisi as a (a)}<span class="pill" class:warn={a !== 'PASSAGGIO'}>{NOME_AVVISO[a]}</span>{/each}
            </div>
            {#if conTendina(r)}
              <select class="inp corso-s" aria-label="Corso proposto per {r.nome} {r.cognome}" value={scelte[r.iscrizioneId] ?? (r.avvisi.includes('FUORI_CAMPAGNA') ? '' : r.corsoPropostoId)}
                      onchange={(e) => { scelte = { ...scelte, [r.iscrizioneId]: e.currentTarget.value }; }}>
                {#if r.avvisi.includes('FUORI_CAMPAGNA')}<option value="">Scegli il corso</option>{/if}
                {#each campagna.corsi as c (c.corsoId)}<option value={c.corsoId}>{c.nome}</option>{/each}
                {#if !campagna.corsi.some((c) => c.corsoId === r.corsoPropostoId) && !r.avvisi.includes('FUORI_CAMPAGNA')}<option value={r.corsoPropostoId}>{nomeCorso(r.corsoPropostoId) || r.corsoProposto}</option>{/if}
              </select>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <StatoVuoto testo="Nessuno frequenta i corsi della campagna nel giorno di riferimento." />
    {/each}
  {/if}
</section>

<style>
  .anteprima { overflow: hidden; }
  .testa { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-12) var(--space-16); min-height: 64px; flex-wrap: wrap; }
  .testa h2 { margin: 0; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 800; white-space: nowrap; }
  .grow { flex: 1 1 auto; }
  .avvisi { display: flex; flex-wrap: wrap; gap: var(--space-8); padding: 0 var(--space-16) var(--space-12); }
  .corso-h { margin: 0; border-top: 1px solid var(--line-soft); font: inherit; }
  .corso-t { display: flex; align-items: center; gap: var(--space-8); width: 100%; min-height: 48px; padding: var(--space-6) var(--space-16); border: none; background: none; font: inherit; color: var(--ink); text-align: left; cursor: pointer; }
  .corso-t:hover { background: var(--surface-sunken); }
  .corso-t :global(.ic) { width: 16px; height: 16px; flex-shrink: 0; color: var(--muted); }
  .righe { list-style: none; margin: 0; padding: 0; }
  .righe[hidden] { display: none; }
  .riga { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-8) var(--space-12); padding: var(--space-8) var(--space-16); min-height: 56px; border-top: 1px solid var(--line-soft); }
  .riga.esclusa { opacity: 0.6; }
  .chi { display: flex; flex-direction: column; flex: 1 1 220px; min-width: 0; }
  .chi b, .chi .small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .avv { display: flex; flex-wrap: wrap; gap: var(--space-6); }
  .corso-s { width: 200px; max-width: 100%; height: 40px; appearance: auto; }
  @media (max-width: 639px) { .corso-s { width: 100%; } }
</style>
