<script lang="ts">
  import { onMount } from 'svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import {
    api,
    messaggioErrore,
    type EsitoImportazioneCsv,
    type Stagione,
    type StrategiaDuplicatiImportazione,
  } from '../lib/api';
  import { iso } from '../lib/date';
  import { nomeFile, scarica, scaricaTesto } from '../lib/file';
  import {
    CAMPI_IMPORTAZIONE,
    csvRigheScartate,
    decodificaFileCsv,
    esempiColonna,
    parsaCsv,
    proponiMappatura,
    type CampoImportazione,
    type CsvParsato,
  } from '../lib/importazioneCsv';

  /**
   * Importazione guidata da CSV in 4 passi (ADR 0038, Variante A):
   * 1. Carica file CSV · 2. Abbina colonne e duplicati · 3. Anteprima a secco · 4. Riepilogo.
   */
  const MAX_BYTES = 5 * 1024 * 1024;
  const oggi = iso(new Date());

  type Passo = 1 | 2 | 3 | 4;
  type FiltroAnteprima = 'tutte' | 'valide' | 'errori';
  const PASSI: readonly [Passo, string][] = [
    [1, 'Carica il CSV'],
    [2, 'Abbina le colonne'],
    [3, 'Anteprima'],
    [4, 'Riepilogo'],
  ];

  let passo = $state<Passo>(1);
  let trascinamento = $state(false);
  let nomeFileCaricato = $state('');
  let codifica = $state<'UTF-8' | 'Windows-1252'>('UTF-8');
  let testoGrezzo = $state('');
  let parsato = $state<CsvParsato | null>(null);
  let mappatura = $state<Record<string, CampoImportazione | ''>>({});
  let autoRiconosciute = $state<Record<string, boolean>>({});
  let duplicati = $state<StrategiaDuplicatiImportazione>('SALTA');
  let stagioni = $state<Stagione[]>([]);
  let stagioneId = $state('');
  let anteprima = $state<EsitoImportazioneCsv | null>(null);
  let esito = $state<EsitoImportazioneCsv | null>(null);
  let filtro = $state<FiltroAnteprima>('tutte');
  let lavoro = $state(false);
  let errore = $state('');
  let inputFile = $state<HTMLInputElement | null>(null);

  onMount(() => {
    api
      .stagioni()
      .then((lista) => {
        stagioni = lista;
        const corrente = lista.find((s) => s.dal <= oggi && oggi <= s.al) ?? lista[0];
        if (corrente && !stagioneId) stagioneId = corrente.id;
      })
      .catch(() => {});
  });

  const campiAssegnati = $derived(
    new Set(Object.values(mappatura).filter((v): v is CampoImportazione => Boolean(v))),
  );
  const riconosciuteCount = $derived(
    parsato ? parsato.intestazioni.filter((h) => Boolean(mappatura[h])).length : 0,
  );
  const mappaturaValida = $derived(
    (campiAssegnati.has('nome') && campiAssegnati.has('cognome')) || campiAssegnati.has('codiceFiscale'),
  );
  const righeAnteprimaFiltrate = $derived.by(() => {
    if (!anteprima) return [];
    if (filtro === 'errori') return anteprima.righe.filter((r) => r.stato === 'ERRORE');
    if (filtro === 'valide') return anteprima.righe.filter((r) => r.stato === 'NUOVO' || r.stato === 'AGGIORNA');
    return anteprima.righe;
  });
  const importabili = $derived(anteprima ? anteprima.nuovi + anteprima.aggiornati : 0);

  async function leggiFile(file: File | null | undefined) {
    if (!file) return;
    errore = '';
    if (file.size > MAX_BYTES) {
      errore = 'Il file supera i 5 MB: dividilo in due file CSV più piccoli.';
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const dec = decodificaFileCsv(buffer);
      const p = parsaCsv(dec.testo);
      nomeFileCaricato = file.name;
      codifica = dec.codifica;
      testoGrezzo = dec.testo;
      parsato = p;
      const proposta = proponiMappatura(p.intestazioni);
      mappatura = proposta;
      autoRiconosciute = Object.fromEntries(p.intestazioni.map((h) => [h, Boolean(proposta[h])]));
      anteprima = null;
      esito = null;
      filtro = 'tutte';
      passo = 2;
    } catch (e) {
      errore = e instanceof Error ? e.message : 'Non riesco a leggere questo file CSV.';
    }
  }

  function cambiaSeparatore(sep: ';' | ',') {
    if (!testoGrezzo || !parsato || parsato.separatore === sep) return;
    errore = '';
    try {
      const p = parsaCsv(testoGrezzo, sep);
      parsato = p;
      const proposta = proponiMappatura(p.intestazioni);
      mappatura = proposta;
      autoRiconosciute = Object.fromEntries(p.intestazioni.map((h) => [h, Boolean(proposta[h])]));
      anteprima = null;
    } catch (e) {
      errore = e instanceof Error ? e.message : 'Separatore non compatibile con questo file.';
    }
  }

  function impostaColonna(colonna: string, valore: CampoImportazione | '') {
    const prossima = { ...mappatura };
    if (valore) {
      for (const [k, v] of Object.entries(prossima)) {
        if (k !== colonna && v === valore) prossima[k] = '';
      }
    }
    prossima[colonna] = valore;
    mappatura = prossima;
    anteprima = null;
  }

  function mappaturaPulita(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(mappatura)) {
      if (v) out[k] = v;
    }
    return out;
  }

  async function caricaAnteprima() {
    if (!parsato || !mappaturaValida || lavoro) return;
    errore = '';
    lavoro = true;
    try {
      anteprima = await api.anteprimaImportazione({
        righe: parsato.righe,
        mappatura: mappaturaPulita(),
        duplicati,
        stagioneId: stagioneId || null,
      });
      filtro = anteprima.errori > 0 && anteprima.nuovi + anteprima.aggiornati === 0 ? 'errori' : 'tutte';
      passo = 3;
    } catch (e) {
      errore = messaggioErrore(e);
    } finally {
      lavoro = false;
    }
  }

  async function confermaImportazione() {
    if (!parsato || !anteprima || importabili === 0 || lavoro) return;
    errore = '';
    lavoro = true;
    try {
      esito = await api.eseguiImportazione({
        righe: parsato.righe,
        mappatura: mappaturaPulita(),
        duplicati,
        stagioneId: stagioneId || null,
      });
      passo = 4;
    } catch (e) {
      errore = messaggioErrore(e);
    } finally {
      lavoro = false;
    }
  }

  function scaricaScarti(origine: EsitoImportazioneCsv | null) {
    if (!parsato || !origine) return;
    const scartate = origine.righe.filter((r) => r.stato === 'ERRORE');
    if (!scartate.length) return;
    const csv = csvRigheScartate(parsato.intestazioni, scartate);
    scaricaTesto(nomeFile('importazione-scarti', oggi, 'csv'), csv);
  }

  function ricomincia() {
    passo = 1;
    nomeFileCaricato = '';
    testoGrezzo = '';
    parsato = null;
    mappatura = {};
    autoRiconosciute = {};
    anteprima = null;
    esito = null;
    filtro = 'tutte';
    errore = '';
    if (inputFile) inputFile.value = '';
  }

  function gestisciDrop(e: DragEvent) {
    e.preventDefault();
    trascinamento = false;
    void leggiFile(e.dataTransfer?.files?.[0]);
  }

  const puoAndareAlPasso = (n: Passo): boolean => {
    if (n === 1) return true;
    if (n === 2) return !!parsato;
    if (n === 3) return !!anteprima;
    return !!esito;
  };
</script>

<section class="page imp-csv">
  <div class="barra-modello">
    <span class="muted small">Non sai che colonne usare? Scarica il file di esempio pronto per Excel.</span>
    <button type="button" class="btn btn-secondary btn-sm" onclick={() => scarica(api.urlModelloImportazione())}>
      <Icona nome="scarica" />Scarica modello CSV
    </button>
  </div>

  <nav class="passi-nav" aria-label="Passi dell'importazione">
    {#each PASSI as [num, titolo] (num)}
      <button
        type="button"
        class="passo-pill"
        class:attivo={passo === num}
        class:fatto={passo > num}
        aria-current={passo === num ? 'step' : undefined}
        disabled={!puoAndareAlPasso(num) || lavoro}
        onclick={() => (passo = num)}
      >
        <span class="num">{num}</span>
        <span>{titolo}</span>
      </button>
    {/each}
  </nav>

  <MessaggioBlocco testo={errore} />

  {#if passo === 1}
    <section class="card sez">
      <div class="sez-t">
        <h2>1. Scegli il file CSV</h2>
        <span class="spiega">Separatore e codifica Excel riconosciuti da soli</span>
      </div>
      <div class="sez-c">
        <div
          class="dropzone"
          class:attiva={trascinamento}
          role="region"
          aria-label="Area di caricamento CSV"
          ondragover={(e) => {
            e.preventDefault();
            trascinamento = true;
          }}
          ondragleave={() => (trascinamento = false)}
          ondrop={gestisciDrop}
        >
          <strong>Trascina qui il file CSV oppure sceglilo dal computer</strong>
          <p class="muted small nomargin">
            Accetta file CSV esportati da TeamSystem Wellness o da Excel (massimo 5 MB). Nessun dato sanitario viene importato.
          </p>
          <input
            bind:this={inputFile}
            id="file-importazione-csv"
            class="sr-only"
            type="file"
            accept=".csv,text/csv"
            onchange={(e) => void leggiFile(e.currentTarget.files?.[0])}
          />
          <button type="button" class="btn btn-primary" onclick={() => inputFile?.click()}>
            Scegli file CSV…
          </button>
        </div>

        {#if parsato}
          <div class="riga-imp">
            <div class="t">
              <strong>{nomeFileCaricato}</strong>
              <span class="muted small">{parsato.righe.length} righe · separatore <span class="m">{parsato.separatore}</span> · {codifica}</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" onclick={() => (passo = 2)}>
              Continua con questo file →
            </button>
          </div>
        {/if}
      </div>
    </section>
  {:else if passo === 2 && parsato}
    <section class="card sez">
      <div class="sez-t">
        <h2>2. Abbina le colonne</h2>
        <span class="spiega">{riconosciuteCount} su {parsato.intestazioni.length} colonne abbinate</span>
      </div>
      <div class="sez-c">
        <div class="riga-imp">
          <div class="t">
            <strong>File caricato</strong>
            <span class="muted small">{nomeFileCaricato} · {parsato.righe.length} righe · {codifica}</span>
          </div>
          <div class="ctl">
            <span class="lbl">Separatore</span>
            <div class="seg" style="--n: 2" role="group" aria-label="Separatore del file CSV">
              <button type="button" aria-pressed={parsato.separatore === ';'} onclick={() => cambiaSeparatore(';')}>Punto e virgola (;)</button>
              <button type="button" aria-pressed={parsato.separatore === ','} onclick={() => cambiaSeparatore(',')}>Virgola (,)</button>
            </div>
          </div>
        </div>

        <div class="riga-imp">
          <div class="t">
            <span class="titolo-f">
              <strong>Se una persona esiste già</strong>
              <Fumetto tema="i duplicati">Le persone già presenti si trovano per Codice Fiscale oppure, se manca, per nome, cognome e data di nascita. I dati già compilati a mano in segreteria non vengono mai sovrascritti.</Fumetto>
            </span>
            <span class="muted small">Scegli se saltarla o completare solo i campi vuoti</span>
          </div>
          <div class="seg" style="--n: 2" role="group" aria-label="Gestione persone già presenti">
            <button type="button" aria-pressed={duplicati === 'SALTA'} onclick={() => (duplicati = 'SALTA')}>Salta chi esiste già</button>
            <button type="button" aria-pressed={duplicati === 'COMPLETA_VUOTI'} onclick={() => (duplicati = 'COMPLETA_VUOTI')}>Completa solo campi vuoti</button>
          </div>
        </div>

        {#if stagioni.length > 0}
          <div class="riga-imp">
            <div class="t">
              <strong>Stagione per i tesseramenti nel file</strong>
              <span class="muted small">Usata solo se abbini la colonna Tesseramento</span>
            </div>
            <select class="inp sel-stagione" aria-label="Stagione per i tesseramenti" bind:value={stagioneId}>
              {#each stagioni as s (s.id)}
                <option value={s.id}>{s.nome}</option>
              {/each}
            </select>
          </div>
        {/if}

        <div class="tab-wrap">
          <table class="tab-mappa">
            <thead>
              <tr>
                <th>Colonna nel CSV</th>
                <th>Esempi dal file</th>
                <th>Campo in Leone Gestionale</th>
                <th>Stato</th>
              </tr>
            </thead>
            <tbody>
              {#each parsato.intestazioni as colonna (colonna)}
                {@const esempi = esempiColonna(parsato.righe, colonna)}
                {@const scelta = mappatura[colonna] ?? ''}
                <tr>
                  <td><strong>{colonna}</strong></td>
                  <td class="muted small">{esempi.length ? esempi.join(' · ') : '—'}</td>
                  <td>
                    <select
                      class="inp sel-col"
                      aria-label="Campo per la colonna {colonna}"
                      value={scelta}
                      onchange={(e) => impostaColonna(colonna, e.currentTarget.value as CampoImportazione | '')}
                    >
                      <option value="">Ignora colonna</option>
                      {#each ['Anagrafica', 'Contatti', 'Accessi e documenti'] as gruppo (gruppo)}
                        <optgroup label={gruppo}>
                          {#each CAMPI_IMPORTAZIONE.filter((c) => c.gruppo === gruppo) as campo (campo.chiave)}
                            <option value={campo.chiave}>{campo.etichetta}</option>
                          {/each}
                        </optgroup>
                      {/each}
                    </select>
                  </td>
                  <td>
                    {#if scelta && autoRiconosciute[colonna]}
                      <span class="tag t-ok">Automatico</span>
                    {:else if scelta}
                      <span class="tag t-soft">Scelto a mano</span>
                    {:else}
                      <span class="tag t-neutro">Ignorata</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        {#if !mappaturaValida}
          <MessaggioBlocco tipo="avviso" testo="Abbina almeno Nome e Cognome (oppure Codice fiscale per completare clienti già presenti)." />
        {/if}

        <div class="azioni-passo">
          <button type="button" class="btn btn-secondary" onclick={() => (passo = 1)}>Indietro</button>
          <button type="button" class="btn btn-accent" disabled={!mappaturaValida || lavoro} onclick={caricaAnteprima}>
            {lavoro ? 'Controllo in corso…' : 'Controlla anteprima →'}
          </button>
        </div>
      </div>
    </section>
  {:else if passo === 3 && anteprima}
    <section class="card sez">
      <div class="sez-t">
        <h2>3. Anteprima prima di salvare</h2>
        <span class="spiega">Nessun dato è ancora stato scritto nel database</span>
      </div>
      <div class="sez-c">
        <div class="riep">
          <div class="tile"><span class="lbl">Nuovi clienti</span><span class="v ok">{anteprima.nuovi}</span><span class="n">da creare</span></div>
          <div class="tile"><span class="lbl">Da completare</span><span class="v">{anteprima.aggiornati}</span><span class="n">solo campi vuoti</span></div>
          <div class="tile"><span class="lbl">Saltati</span><span class="v">{anteprima.saltati}</span><span class="n">già presenti</span></div>
          <div class="tile" class:t-warn={anteprima.errori > 0}><span class="lbl">Con errori</span><span class="v">{anteprima.errori}</span><span class="n">non bloccanti</span></div>
        </div>

        {#if anteprima.braccialetti > 0 || anteprima.certificati > 0 || anteprima.tesseramenti > 0 || anteprima.gruppi > 0}
          <p class="muted small nomargin">
            Collegamenti previsti: {[
              anteprima.braccialetti ? `${anteprima.braccialetti} braccialetti` : '',
              anteprima.certificati ? `${anteprima.certificati} certificati` : '',
              anteprima.tesseramenti ? `${anteprima.tesseramenti} tesseramenti` : '',
              anteprima.gruppi ? `${anteprima.gruppi} appartenenze a gruppi` : '',
            ].filter(Boolean).join(' · ')}.
          </p>
        {/if}

        {#if anteprima.errori > 0}
          <MessaggioBlocco
            tipo="avviso"
            testo="{anteprima.errori} {anteprima.errori === 1 ? 'riga contiene errori e verrà saltata' : 'righe contengono errori e verranno saltate'}: le altre {importabili} righe valide si possono importare subito."
          />
        {/if}

        <div class="filtri-ant">
          <div class="seg" style="--n: 3" role="group" aria-label="Filtra righe dell'anteprima">
            <button type="button" aria-pressed={filtro === 'tutte'} onclick={() => (filtro = 'tutte')}>Tutte ({anteprima.totaleRighe})</button>
            <button type="button" aria-pressed={filtro === 'valide'} onclick={() => (filtro = 'valide')}>Valide ({importabili})</button>
            <button type="button" aria-pressed={filtro === 'errori'} onclick={() => (filtro = 'errori')}>Errori ({anteprima.errori})</button>
          </div>
          {#if anteprima.errori > 0}
            <button type="button" class="btn btn-secondary btn-sm" onclick={() => scaricaScarti(anteprima)}>
              <Icona nome="scarica" />Scarica scarti (.csv)
            </button>
          {/if}
        </div>

        <div class="tab-wrap">
          <table class="tab-mappa">
            <thead>
              <tr>
                <th>Riga</th>
                <th>Persona</th>
                <th>Esito</th>
                <th>Dettaglio</th>
              </tr>
            </thead>
            <tbody>
              {#each righeAnteprimaFiltrate.slice(0, 200) as r (r.numeroRiga)}
                <tr>
                  <td class="m">{r.numeroRiga}</td>
                  <td><strong>{r.persona}</strong></td>
                  <td>
                    {#if r.stato === 'NUOVO'}
                      <span class="tag t-ok">Nuovo</span>
                    {:else if r.stato === 'AGGIORNA'}
                      <span class="tag t-soft">Completa</span>
                    {:else if r.stato === 'SALTA'}
                      <span class="tag t-neutro">Saltata</span>
                    {:else}
                      <span class="tag t-err">Errore</span>
                    {/if}
                  </td>
                  <td class="small" class:testo-err={r.stato === 'ERRORE'} class:muted={r.stato !== 'ERRORE'}>
                    {r.errore ?? r.dettaglio ?? ''}
                  </td>
                </tr>
              {:else}
                <tr><td colspan="4" class="muted small">Nessuna riga in questo filtro.</td></tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if righeAnteprimaFiltrate.length > 200}
          <p class="muted small nomargin">Mostrate le prime 200 righe su {righeAnteprimaFiltrate.length}.</p>
        {/if}

        <div class="azioni-passo">
          <button type="button" class="btn btn-secondary" disabled={lavoro} onclick={() => (passo = 2)}>Torna alle colonne</button>
          <button type="button" class="btn btn-accent" disabled={importabili === 0 || lavoro} onclick={confermaImportazione}>
            {lavoro ? 'Importo…' : `Importa ${importabili} ${importabili === 1 ? 'riga valida' : 'righe valide'}`}
          </button>
        </div>
      </div>
    </section>
  {:else if passo === 4 && esito}
    <section class="card sez">
      <div class="sez-t">
        <h2>4. Importazione completata</h2>
        <span class="spiega">Dati salvati nel gestionale</span>
      </div>
      <div class="sez-c">
        <MessaggioBlocco
          tipo="ok"
          testo="Operazione completata: {esito.nuovi} clienti creati, {esito.aggiornati} completati, {esito.braccialetti} braccialetti, {esito.certificati} certificati e {esito.tesseramenti} tesseramenti registrati."
        />

        {#if esito.errori > 0}
          <p class="muted small nomargin">
            {esito.errori} {esito.errori === 1 ? 'riga è stata scartata' : 'righe sono state scartate'} per errori: scarica il file degli scarti per sistemarle e ricaricarle.
          </p>
        {/if}

        <div class="azioni-passo sinistra">
          {#if esito.errori > 0}
            <button type="button" class="btn btn-secondary" onclick={() => scaricaScarti(esito)}>
              <Icona nome="scarica" />Scarica CSV delle righe scartate
            </button>
          {/if}
          <button type="button" class="btn btn-secondary" onclick={ricomincia}>Nuova importazione</button>
          <a class="btn btn-accent" href="#/clienti">Vai ai Clienti →</a>
        </div>
      </div>
    </section>
  {/if}
</section>

<style>
  .imp-csv { display: flex; flex-direction: column; gap: var(--space-16); }
  .barra-modello { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--space-10); }
  .passi-nav { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-8); }
  @media (max-width: 720px) { .passi-nav { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .passo-pill { display: flex; align-items: center; gap: var(--space-8); min-height: 44px; padding: var(--space-8) var(--space-12); border-radius: var(--radius-md); border: 1px solid var(--line); background: var(--surface); color: var(--muted); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer; text-align: left; }
  .passo-pill:disabled { opacity: 0.55; cursor: not-allowed; }
  .passo-pill .num { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-sunken); color: var(--seg-fg); font-size: var(--text-xs); flex-shrink: 0; }
  .passo-pill.attivo { border-color: var(--cloro); background: var(--cloro-soft); color: var(--cloro-ink); }
  .passo-pill.attivo .num { background: var(--cloro); color: var(--on-cloro); }
  .passo-pill.fatto .num { background: var(--passa); color: var(--on-passa); }
  .dropzone { border: 2px dashed var(--line-dashed); border-radius: var(--radius-md); padding: var(--space-20); text-align: center; background: var(--carta); display: flex; flex-direction: column; align-items: center; gap: var(--space-10); }
  .dropzone.attiva { border-color: var(--cloro); background: var(--cloro-soft); }
  .titolo-f { display: inline-flex; align-items: center; gap: var(--space-4); }
  .ctl { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .sel-stagione { width: auto; min-width: 200px; }
  .sel-col { min-width: 200px; max-width: 260px; }
  .tab-wrap { overflow-x: auto; border: 1px solid var(--line-soft); border-radius: var(--radius-md); }
  .tab-mappa { width: 100%; border-collapse: collapse; font-size: var(--text-md); }
  .tab-mappa th, .tab-mappa td { padding: var(--tab-pad-y) var(--space-12); border-top: 1px solid var(--line-soft); text-align: left; vertical-align: middle; }
  .tab-mappa th { font-size: var(--text-xs); text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); border-top: none; background: var(--carta); white-space: nowrap; }
  .tag.t-ok { background: var(--passa-bg); color: var(--passa-fg); }
  .tag.t-err { background: var(--ferma-bg); color: var(--ferma-fg); }
  .testo-err { color: var(--ferma); font-weight: 500; }
  .filtri-ant { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: var(--space-10); }
  .azioni-passo { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: var(--space-10); }
  .azioni-passo.sinistra { justify-content: flex-start; }
  .v.ok { color: var(--passa); }
</style>
