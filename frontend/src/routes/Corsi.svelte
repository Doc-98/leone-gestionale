<script lang="ts">
  import Icona from '../components/Icona.svelte';
  import Azione from '../components/Azione.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import Foglio from '../components/Foglio.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { onMount } from 'svelte';
  import { api, messaggioErrore, type Corso, type FasciaOraria, type PersonaBreve, type SpazioPiano, type TipoCorso } from '../lib/api';
  import { GIORNI_BREVI, GIORNI_ESTESI, iso } from '../lib/date';
  import { quanti } from '../lib/plurali';
  import { colore, eta, TIPI_CORSO } from '../lib/piano';
  import { doveBreve, riempimento, turniAttivi, turniPerGiorno } from '../lib/corsi';
  import { leggiPreferenza } from '../lib/preferenze';
  import { schermo } from '../lib/schermo.svelte';
  import CorsoForm from './CorsoForm.svelte';
  import SchedaCorso from './SchedaCorso.svelte';

  /** L'elenco dei corsi, in schede per categoria o in righe; «#/corsi/<id>» apre la scheda del corso. */

  type Vista = 'categorie' | 'elenco';
  type Ordine = 'nome' | 'pieni' | 'liberi';

  let corsi = $state<Corso[]>([]);
  let spazi = $state<SpazioPiano[]>([]);
  let fasce = $state<FasciaOraria[]>([]);
  let personale = $state<PersonaBreve[]>([]);
  let gestiti = $state<string[]>([]);
  let caricamento = $state(true);
  /** Non riesco a caricare i corsi: sta al posto dell'elenco, non è l'esito di un'azione */
  let erroreCarico = $state('');
  /** Dopo «Nuovo corso» si apre la scheda: il messaggio si vede lì. */
  let messaggioScheda = $state('');
  let nuovo = $state(false);

  const VISTE = [{ id: 'categorie', nome: 'Categorie' }, { id: 'elenco', nome: 'Elenco' }];
  let vista = $state<Vista>(leggiPreferenza<Vista>('corsi.vista', 'categorie', ['categorie', 'elenco']));
  let soloAttivi = $state(true);
  let cerca = $state('');
  let categoria = $state<TipoCorso | ''>('');
  let istruttore = $state('');
  let soloAttesa = $state(false);
  let ordine = $state<Ordine>('nome');

  const oggi = iso(new Date());
  const ORDINE_CATEGORIE: TipoCorso[] = ['SCUOLA_NUOTO', 'ACQUATICITA', 'MASTER', 'AGONISMO', 'ACQUAGYM', 'CURRICOLARE', 'NUOTO_LIBERO', 'ALTRO'];
  const iniziale = (i: number) => GIORNI_BREVI[i + 1][0].toUpperCase();

  // ── Corso aperto dall'indirizzo ──
  const daIndirizzo = () => location.hash.split('/')[2] ?? null;
  let apertoId = $state<string | null>(daIndirizzo());
  onMount(() => {
    const f = () => {
      apertoId = daIndirizzo();
      if (!apertoId) messaggioScheda = '';
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  });
  const aperto = $derived(apertoId ? corsi.find((c) => c.id === apertoId) ?? null : null);
  const apri = (c: Corso) => (location.hash = `#/corsi/${c.id}`);

  function carica() {
    return api.corsi().then((c) => (corsi = c));
  }

  onMount(() => {
    Promise.all([carica(), api.piano(oggi, oggi), api.personale()])
      .then(([, p, s]) => {
        spazi = p.spazi;
        fasce = p.fasce;
        gestiti = p.impiantiGestiti;
        personale = s;
      })
      .catch((e) => (erroreCarico = messaggioErrore(e)))
      .finally(() => (caricamento = false));
  });

  // ── Riassunto di ogni corso ──
  interface Riga {
    corso: Corso;
    giorni: number[];
    turni: number;
    iscritti: number;
    posti: number | null;
    percentuale: number | null;
    inAttesa: number;
    dove: string;
    istruttori: string;
    dettaglio: string;
  }

  const righe = $derived<Riga[]>(corsi.map((c) => {
    const attivi = turniAttivi(c.lezioni, oggi);
    const r = riempimento(attivi);
    const ist = c.istruttori.length ? c.istruttori : c.istruttore ? [c.istruttore] : [];
    return {
      corso: c, giorni: turniPerGiorno(attivi), turni: attivi.length, iscritti: r.iscritti, posti: r.posti, percentuale: r.percentuale,
      inAttesa: r.inAttesa, dove: doveBreve([...new Set(attivi.flatMap((l) => l.spazi))], spazi),
      istruttori: ist.length > 2 ? `${ist[0].nome} e altri ${ist.length - 1}` : ist.map((p) => p.nome).join(' e '),
      dettaglio: [c.livello, eta(c.etaDa, c.etaA)].filter(Boolean).join(' · '),
    };
  }));

  const istruttoriTutti = $derived.by(() => {
    const m = new Map<string, string>();
    corsi.forEach((c) => [...c.istruttori, ...(c.istruttore ? [c.istruttore] : [])].forEach((p) => m.set(p.id, p.nome)));
    return [...m].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome));
  });

  const filtrate = $derived.by(() => {
    const t = cerca.trim().toLowerCase();
    return righe.filter((r) => {
      const c = r.corso;
      if (soloAttivi && !c.attivo) return false;
      if (istruttore && !c.istruttori.some((p) => p.id === istruttore) && c.istruttore?.id !== istruttore) return false;
      if (soloAttesa && !r.inAttesa) return false;
      if (t && ![c.nome, c.livello ?? '', r.istruttori, TIPI_CORSO[c.tipo]].some((x) => x.toLowerCase().includes(t))) return false;
      return true;
    });
  });

  const conteggi = $derived.by(() => {
    const m = new Map<TipoCorso, number>();
    filtrate.forEach((r) => m.set(r.corso.tipo, (m.get(r.corso.tipo) ?? 0) + 1));
    return m;
  });

  const ordina = (a: Riga, b: Riga) =>
    ordine === 'pieni' ? (b.percentuale ?? -1) - (a.percentuale ?? -1)
      : ordine === 'liberi' ? (a.percentuale ?? 101) - (b.percentuale ?? 101)
        : a.corso.nome.localeCompare(b.corso.nome);

  const gruppi = $derived(ORDINE_CATEGORIE
    .filter((t) => !categoria || t === categoria)
    .map((t) => ({ tipo: t, righe: filtrate.filter((r) => r.corso.tipo === t).sort(ordina) }))
    .filter((g) => g.righe.length));

  const totale = $derived.by(() => {
    const attivi = righe.filter((r) => r.corso.attivo);
    return { corsi: attivi.length, turni: attivi.reduce((a, r) => a + r.turni, 0), iscritti: attivi.reduce((a, r) => a + r.iscritti, 0) };
  });
  const conAttesa = $derived(righe.filter((r) => (!soloAttivi || r.corso.attivo) && r.inAttesa).length);
  const impiantoNuovo = $derived(gestiti[0] ?? '');
  const vistaEffettiva = $derived<Vista>(schermo.larga ? vista : 'categorie');

  const nuovoCorso = () => (nuovo = true);
  const quantiCorsi = (n: number) => quanti(n, 'corso', 'corsi');
  const settimanaTesto = (g: number[]) => g.map((n, i) => (n ? `${GIORNI_ESTESI[i + 1]} ${n}` : null)).filter(Boolean).join(', ') || 'nessun turno';
</script>

{#if apertoId}
  {#if aperto}
    <SchedaCorso corso={aperto} {corsi} {spazi} {fasce} {personale} gestore={gestiti.includes(aperto.impiantoId)} ricarica={carica} messaggioIniziale={messaggioScheda} />
  {:else}
    <section class="page">
      <BarraPagina titolo="Corso" indietro={{ etichetta: 'Torna ai corsi', href: '#/corsi' }} />
      <div class="card"><StatoVuoto caricamento={caricamento} testo="Corso non trovato." /></div>
    </section>
  {/if}
{:else}
{#snippet vistaBarra()}
  <SceltaVista opzioni={VISTE} bind:valore={vista} etichetta="Come mostrare i corsi" preferenza="corsi.vista" />
{/snippet}
{#snippet azioniBarra()}
  {#if schermo.larga}
    <a class="btn btn-secondary" href="#/percorsi"><Icona nome="percorsi" />Percorsi dei corsi</a>
    {#if impiantoNuovo}<button class="btn btn-primary" onclick={nuovoCorso}><Icona nome="piu" />Nuovo corso…</button>{/if}
  {:else}
    <Azione cornice icona="percorsi" etichetta="Percorsi dei corsi" href="#/percorsi" />
    {#if impiantoNuovo}<Azione cornice icona="piu" etichetta="Nuovo corso…" onclick={nuovoCorso} />{/if}
  {/if}
{/snippet}

<section class="page larga-c">
  <BarraPagina titolo="Corsi" vista={schermo.larga ? vistaBarra : undefined} azioni={azioniBarra} />
  {#if !caricamento && !erroreCarico}
    <p class="muted nomargin">{quanti(totale.corsi, 'corso attivo', 'corsi attivi')} · {quanti(totale.turni, 'turno', 'turni')} · {quanti(totale.iscritti, 'iscrizione', 'iscrizioni')}</p>
  {/if}
  {#if erroreCarico}<MessaggioBlocco testo={erroreCarico} />{/if}

  <div class="strumenti">
    <label class="cerca">
      <span class="sr">Cerca un corso</span>
      <Icona nome="cerca" />
      <input class="inp" type="search" placeholder="Corso, livello o istruttore" bind:value={cerca} />
    </label>
    <select class="sel" aria-label="Istruttore" bind:value={istruttore}>
      <option value="">Tutti gli istruttori</option>
      {#each istruttoriTutti as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}
    </select>
    <span class="grow"></span>
    {#if schermo.larga && vista === 'elenco'}
      <label class="ordina muted">Ordina per
        <select class="sel" bind:value={ordine}><option value="nome">nome</option><option value="pieni">i più pieni</option><option value="liberi">i più liberi</option></select>
      </label>
    {/if}
  </div>

  <div class="filtri" role="group" aria-label="Filtri">
    <button class="chip" aria-pressed={soloAttivi} onclick={() => (soloAttivi = !soloAttivi)}>{#if soloAttivi}<Icona nome="check" />{/if}Solo attivi</button>
    <span class="sep" aria-hidden="true"></span>
    <button class="chip" aria-pressed={!categoria} onclick={() => (categoria = '')}>{#if !categoria}<Icona nome="check" />{/if}Tutte{#if !caricamento} <span class="quanti">{filtrate.length}</span>{/if}</button>
    {#each ORDINE_CATEGORIE.filter((t) => conteggi.get(t)) as t (t)}
      <button class="chip {colore(t)}" aria-pressed={categoria === t} onclick={() => (categoria = categoria === t ? '' : t)}>
        {#if categoria === t}<Icona nome="check" />{:else}<span class="pallino"></span>{/if}{TIPI_CORSO[t]} <span class="quanti">{conteggi.get(t)}</span>
      </button>
    {/each}
    {#if conAttesa}
      <span class="sep" aria-hidden="true"></span>
      <button class="chip" aria-pressed={soloAttesa} onclick={() => (soloAttesa = !soloAttesa)}><Icona nome={soloAttesa ? 'check' : 'attesa'} />Con lista d'attesa <span class="quanti">{conAttesa}</span></button>
    {/if}
  </div>

  {#if vistaEffettiva === 'categorie'}
    {#each gruppi as g (g.tipo)}
      <section class="gruppo-c">
        <h2 class="lbl">{TIPI_CORSO[g.tipo]} <span class="m">{quantiCorsi(g.righe.length)}</span></h2>
        <div class="schede-c">
          {#each g.righe as r (r.corso.id)}
            <button class="corso-c {colore(r.corso.tipo)}" class:spento={!r.corso.attivo} onclick={() => apri(r.corso)}>
              <span class="testa-c">
                {#if r.corso.colore}<span class="livello" style="background: {r.corso.colore}"></span>{/if}
                <span class="nome"><span class="nome-2r">{r.corso.nome}</span></span>
                {#if r.inAttesa}<span class="pill warn"><Icona nome="attesa" />{r.inAttesa} in attesa</span>{/if}
                {#if !r.corso.attivo}<span class="pill">non attivo</span>{/if}
              </span>
              <span class="sub"><span>{r.dettaglio || TIPI_CORSO[r.corso.tipo]}</span>{#if r.istruttori}<span>{r.istruttori}</span>{/if}</span>
              <span class="sett7" aria-label="Turni: {settimanaTesto(r.giorni)}">
                {#each r.giorni as n, i (i)}<span class="g" class:no={!n}><span class="d">{iniziale(i)}</span><span class="n">{n || '–'}</span></span>{/each}
              </span>
              {#if r.posti != null}
                <span class="riemp"><span class="barra-r"><span class:quasi={(r.percentuale ?? 0) >= 95} style="width: {Math.min(100, r.percentuale ?? 0)}%"></span></span><span class="m">{r.iscritti}/{r.posti}</span> {r.iscritti === 1 ? 'iscritto' : 'iscritti'}</span>
              {:else if r.turni}
                <span class="riemp">Senza limite di posti{r.iscritti ? ` · ${quanti(r.iscritti, 'iscritto', 'iscritti')}` : ''}</span>
              {/if}
              <span class="piede-c"><span>{quanti(r.turni, 'turno', 'turni')}</span><span>{r.dove}</span></span>
            </button>
          {/each}
        </div>
      </section>
    {:else}
      <div class="card"><StatoVuoto caricamento={caricamento} testo="Nessun corso con questi filtri." /></div>
    {/each}
  {:else}
    <div class="card tabella">
      <table class="tab-c">
        <thead>
          <tr>
            <th class="lbl" scope="col">Corso</th><th class="lbl" scope="col">Istruttori</th>
            <th class="lbl" scope="col"><span class="testa-g">{#each [0, 1, 2, 3, 4, 5, 6] as i (i)}<span>{iniziale(i)}</span>{/each}</span></th>
            <th class="lbl num" scope="col">Turni</th><th class="lbl" scope="col">Iscritti</th><th class="lbl" scope="col">In attesa</th><th scope="col"><span class="sr">Apri</span></th>
          </tr>
        </thead>
        <tbody>
          {#each gruppi as g (g.tipo)}
            <tr class="cat {colore(g.tipo)}"><td colspan="7"><span class="etichetta-c">{TIPI_CORSO[g.tipo]} · {quantiCorsi(g.righe.length)}</span></td></tr>
            {#each g.righe as r, i (r.corso.id)}
              <tr class="riga {colore(r.corso.tipo)}" class:alt={i % 2 === 1} class:spento={!r.corso.attivo} onclick={() => apri(r.corso)}>
                <td>
                  <a class="nome-r" href="#/corsi/{r.corso.id}">{#if r.corso.colore}<span class="livello" style="background: {r.corso.colore}"></span>{/if}{r.corso.nome}</a>
                  <div class="sub-r">{[r.dettaglio, r.dove].filter(Boolean).join(' · ')}</div>
                </td>
                <td>{r.istruttori || '—'}</td>
                <td><span class="sett7r" aria-label="Turni: {settimanaTesto(r.giorni)}">{#each r.giorni as n, i (i)}<span class:no={!n} title="{GIORNI_ESTESI[i + 1]}: {n ? quanti(n, 'turno', 'turni') : 'nessun turno'}">{n || '–'}</span>{/each}</span></td>
                <td class="m num">{r.turni}</td>
                <td>
                  {#if r.posti != null}
                    <span class="mini-r"><span class="barra-r"><span class:quasi={(r.percentuale ?? 0) >= 95} style="width: {Math.min(100, r.percentuale ?? 0)}%"></span></span><span class="m">{r.iscritti}/{r.posti}</span></span>
                  {:else}<span class="muted small">senza limite</span>{/if}
                </td>
                <td>{#if r.inAttesa}<span class="pill warn">{r.inAttesa} in attesa</span>{/if}</td>
                <td class="chev"><Icona nome="dx" /></td>
              </tr>
            {/each}
          {:else}
            <StatoVuoto come="tr" colonne={7} caricamento={caricamento} testo="Nessun corso con questi filtri." />
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>
{/if}

{#if nuovo}
  <Foglio titolo="Nuovo corso" chiudi={() => (nuovo = false)}>
    <CorsoForm corso={null} impiantoId={impiantoNuovo} {personale} {corsi} chiudi={() => (nuovo = false)}
      fatto={async (c, testo) => { await carica(); nuovo = false; messaggioScheda = testo; apri(c); }} />
  </Foglio>
{/if}

<style>
  .larga-c { gap: var(--space-14); }

  .strumenti { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8) var(--space-12); }
  .cerca { position: relative; flex: 0 1 340px; min-width: 220px; }
  .cerca :global(.ic) { position: absolute; left: var(--space-14); top: 50%; transform: translateY(-50%); width: 18px; height: 18px; color: var(--muted); pointer-events: none; }
  .cerca .inp { padding-left: 42px; height: 44px; }
  .sel { appearance: auto; height: 44px; padding: 0 var(--space-10); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface); font: inherit; font-size: var(--text-sm); color: var(--ink); }
  .ordina { display: inline-flex; align-items: center; gap: var(--space-8); font-size: var(--text-sm); }
  .filtri { display: flex; flex-wrap: wrap; gap: var(--space-6); align-items: center; }
  .filtri .chip { display: inline-flex; align-items: center; gap: var(--space-6); }
  /* le scelte accese sono chiare, con la ✓ (il pieno scuro è dei pulsanti d'azione): «Solo attivi» e «Tutte» non sembrano due pulsanti */
  .filtri .chip[aria-pressed='true'] { background: var(--cloro-soft); border-color: var(--cloro); color: var(--cloro-ink); }
  .quanti { font-family: var(--font-mono); font-size: var(--text-2xs); opacity: 0.8; }
  .filtri .pallino { width: 9px; height: 9px; }
  .sep { width: 1px; height: 24px; background: var(--line); margin: 0 var(--space-4); }

  .gruppo-c { display: flex; flex-direction: column; gap: var(--space-10); }
  .gruppo-c h2 { margin: var(--space-4) 0 0; display: flex; align-items: baseline; gap: var(--space-8); }
  .gruppo-c h2 .m { text-transform: none; letter-spacing: 0; }
  .schede-c { display: grid; grid-template-columns: repeat(auto-fill, minmax(268px, 1fr)); gap: var(--space-10); }
  .corso-c { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-14) var(--space-12); border: none; border-radius: var(--radius); background: var(--c-bg); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
  .corso-c:hover { box-shadow: inset 0 0 0 1.5px var(--c-line); }
  .testa-c { display: flex; align-items: flex-start; gap: var(--space-8); }
  .testa-c .livello { margin-top: var(--space-4); }
  .corso-c .nome { flex: 1; min-width: 0; font-size: var(--text-lg); font-weight: 700; line-height: 1.25; }
  .corso-c .sub { display: flex; flex-direction: column; font-size: var(--text-sm); color: var(--c-fg); line-height: 1.35; }
  .livello { display: inline-block; width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; border: 1px solid var(--line-strong); box-sizing: border-box; }
  .testa-c .pill { flex-shrink: 0; }
  .pill :global(.ic) { width: 14px; height: 14px; }
  .sett7 { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--space-4); }
  .sett7 .g { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 34px; border-radius: var(--radius-xs); background: var(--surface); }
  .sett7 .d { font-size: var(--text-2xs); font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted); line-height: 1.2; }
  .sett7 .n { font-family: var(--font-mono); font-size: var(--text-sm); font-weight: 500; line-height: 1.2; }
  .sett7 .g.no { background: none; box-shadow: inset 0 0 0 1px var(--line-strong); opacity: 0.6; }
  .riemp { display: flex; align-items: center; gap: var(--space-8); font-size: var(--text-xs); color: var(--c-fg); }
  .riemp .m { color: var(--ink); white-space: nowrap; }
  .barra-r { flex: 1; height: 6px; border-radius: var(--radius-pill); background: color-mix(in srgb, var(--ink) 12%, transparent); overflow: hidden; }
  .barra-r span { display: block; height: 100%; border-radius: inherit; background: var(--c-line); }
  .barra-r span.quasi { background: var(--warn); }
  .piede-c { display: flex; justify-content: space-between; gap: var(--space-8); font-size: var(--text-xs); color: var(--c-fg); }
  .spento { opacity: 0.6; }

  .tabella { padding: var(--space-4) var(--space-8) var(--space-8); overflow-x: auto; }
  .tab-c { width: 100%; border-collapse: separate; border-spacing: 0; font-size: var(--text-md); }
  .tab-c th { text-align: left; padding: var(--space-10) var(--space-12); border-bottom: 1px solid var(--line); white-space: nowrap; }
  .tab-c td { padding: var(--tab-pad-y) var(--space-12); border-bottom: 1px solid var(--line-soft); vertical-align: middle; }
  .tab-c .num { text-align: right; }
  tr.riga { cursor: pointer; }
  /* righe alternate (bianco e cloro al 7%) dentro ogni gruppo; il passaggio del mouse le scurisce */
  tr.riga.alt td { background: color-mix(in srgb, var(--cloro) 7%, var(--surface)); }
  tr.riga:hover td { background: var(--carta); }
  tr.cat td { padding: var(--space-14) var(--space-12) var(--space-6); border-bottom: none; }
  .etichetta-c { display: inline-flex; padding: var(--space-4) var(--space-10); border-radius: var(--radius-pill); background: var(--c-bg); color: var(--c-fg); font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
  .nome-r { display: inline-flex; align-items: center; gap: var(--space-8); font-weight: 600; color: var(--ink); text-decoration: none; }
  .sub-r { font-size: var(--text-xs); color: var(--muted); margin-left: 18px; }
  .sett7r, .testa-g { display: grid; grid-template-columns: repeat(7, 26px); gap: var(--space-4); }
  .testa-g span { text-align: center; }
  .sett7r span { display: grid; place-items: center; height: 26px; border-radius: var(--radius-xs); font-family: var(--font-mono); font-size: var(--text-xs); font-weight: 500; background: var(--c-bg); color: var(--c-fg); }
  .sett7r span.no { background: var(--surface-sunken); color: var(--muted); }
  .mini-r { display: flex; align-items: center; gap: var(--space-8); min-width: 150px; }
  .mini-r .barra-r { background: var(--line-soft); }
  .mini-r .m { font-size: var(--text-xs); white-space: nowrap; }
  .chev { width: 24px; } /* più larga del .chev globale (18px) */
  .chev :global(.ic) { width: 18px; height: 18px; }

  @media (max-width: 1023px) {
    .cerca { flex: 1 1 100%; }
  }
</style>
