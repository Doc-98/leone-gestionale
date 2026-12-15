<script lang="ts">
  import Avatar from '../components/Avatar.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Icona from '../components/Icona.svelte';
  import Azione from '../components/Azione.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import Scheletro from '../components/Scheletro.svelte';
  import Tabella, { type ColonnaTabella } from '../components/Tabella.svelte';
  import ToggleDensita from '../components/ToggleDensita.svelte';
  import { onDestroy, onMount, tick } from 'svelte';
  import { api, messaggioErrore, type ElencoClienti, type FiltroElencoClienti, type GiornataBanco, type PersonaRicerca, type VoceElencoClienti, type VoceScadenza } from '../lib/api';
  import { scaricaCsvClienti } from '../lib/csvClienti';
  import { toast } from '../lib/toast.svelte';
  import { motivoBreve } from '../lib/banco';
  import { aggiungiGiorni, dataAgenda, dataBreve, iso, oraDi } from '../lib/date';
  import { eta } from '../lib/attesa';
  import { euro } from '../lib/numeri';
  import { codiceValido, normalizzaCodice } from '../lib/nfc';
  import { lettoreTelefono } from '../lib/lettore.svelte';
  import { recenti, type Recente } from '../lib/recenti';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';
  import SchedaCliente from './SchedaCliente.svelte';
  import SchedaEssenziale from './SchedaEssenziale.svelte';

  /**
   * I clienti (#/clienti/<id> apre la scheda): segreteria, coordinatori, admin.
   *
   * Senza nessuno aperto, la ricerca sta al centro (si raggiunge da ovunque con «/», e il lettore dei braccialetti apre
   * la scheda di chi lo porta), con sotto tre elenchi: aperti di recente, al banco oggi, in scadenza questa settimana;
   * in fondo i numeri della giornata. Con un cliente aperto la ricerca passa a lato della scheda.
   */
  const leggiId = () => location.hash.replace('#/', '').split('?')[0].split('/')[1] ?? '';
  const leggiEssenziale = () => location.hash.replace('#/', '').split('?')[0].split('/')[2] === 'essenziale';
  const leggiNuovoDaHash = () => location.hash.includes('nuovo=1');
  let scelto = $state(leggiId());
  let hashEssenziale = $state(leggiEssenziale());
  const soloEssenziale = $derived(!sessione.puo('CLIENTI') && sessione.puo('CLIENTI_ESSENZIALE'));
  const mostraEssenziale = $derived(soloEssenziale || hashEssenziale);
  const LIMITE_RICERCA = 20;
  const LIMITE_ELENCO = 25;
  let cerca = $state('');
  let trovate = $state<PersonaRicerca[]>([]);
  let totale = $state(0);
  let cercato = $state(false);
  let caricamentoAltri = $state(false);
  let attivo = $state(0);
  let nuovo = $state<{ nome: string; cognome: string; dataNascita: string } | null>(leggiNuovoDaHash() ? { nome: '', cognome: '', dataNascita: '' } : null);
  let errore = $state('');
  let campo = $state<HTMLInputElement | null>(null);
  const oggi = iso(new Date());

  // ── Directory filtrabile (Ondata 2, scalabile su 8.000+ anagrafiche) ──
  const FILTRI_DIR: { id: FiltroElencoClienti; nome: string }[] = [
    { id: 'tutti', nome: 'Tutti' },
    { id: 'attivi', nome: 'Attivi' },
    { id: 'debito', nome: 'Con debito' },
    { id: 'certificato', nome: 'Certificato scaduto' },
    { id: 'minori', nome: 'Minori' },
  ];
  let filtroDir = $state<FiltroElencoClienti>('tutti');
  let paginaDir = $state<ElencoClienti | null>(null);
  let caricaDir = $state(false);
  let esportaDir = $state(false);
  let seqDir = 0;

  async function caricaDirectory(offset = 0) {
    if (!sessione.puo('CLIENTI') || typeof api.elencoClienti !== 'function') return;
    const mio = ++seqDir;
    caricaDir = true;
    try {
      const r = await api.elencoClienti(cerca.trim(), filtroDir, LIMITE_ELENCO, offset);
      if (mio === seqDir) paginaDir = r;
    } catch {
      /* la directory è opzionale: non blocca la ricerca */
    } finally {
      if (mio === seqDir) caricaDir = false;
    }
  }

  function scegliFiltroDir(f: FiltroElencoClienti) {
    filtroDir = f;
    void caricaDirectory(0);
  }

  async function esportaDirectoryCsv() {
    if (esportaDir || !sessione.puo('CLIENTI') || typeof api.elencoClienti !== 'function') return;
    esportaDir = true;
    try {
      const r = await api.elencoClienti(cerca.trim(), filtroDir, 200, 0);
      scaricaCsvClienti(r.risultati, `clienti-${filtroDir}-${oggi}.csv`);
      toast.mostra(`Esportati ${r.risultati.length} clienti in CSV.`, { tono: 'ok' });
    } catch (e) {
      toast.mostra(messaggioErrore(e, 'Non riesco a esportare il CSV.'), { tono: 'avviso' });
    } finally {
      esportaDir = false;
    }
  }

  onMount(() => {
    const f = () => {
      const prima = scelto;
      scelto = leggiId();
      hashEssenziale = leggiEssenziale();
      // aprendo un'altra scheda (anche dal clic su un risultato) il modulo «Nuovo cliente» si chiude
      if (scelto && scelto !== prima) nuovo = null;
      if (!scelto && leggiNuovoDaHash()) nuovo = { nome: '', cognome: '', dataNascita: '' };
      if (!scelto) caricaHome();
    };
    window.addEventListener('hashchange', f);
    // «/» porta alla ricerca da qualsiasi punto della pagina, tranne quando si sta già scrivendo
    const tasto = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role=dialog][aria-modal=true]')) return; // con un foglio aperto «/» non fa niente
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      e.preventDefault();
      campo?.focus();
      campo?.select();
    };
    window.addEventListener('keydown', tasto);
    const smettiLettore = lettoreTelefono.ascolta((codice) => {
      if (document.querySelector('[role=dialog][aria-modal=true]')) return;
      void apriDaBraccialetto(codice);
    });
    return () => {
      window.removeEventListener('hashchange', f);
      window.removeEventListener('keydown', tasto);
      smettiLettore();
    };
  });

  let ultima = 0;
  let timerRicerca: ReturnType<typeof setTimeout> | null = null;

  function annullaTimerRicerca() {
    if (timerRicerca) {
      clearTimeout(timerRicerca);
      timerRicerca = null;
    }
  }
  onDestroy(annullaTimerRicerca);

  async function eseguiRicerca(q: string, offset: number) {
    const n = offset === 0 ? ++ultima : ultima;
    if (offset > 0) caricamentoAltri = true;
    try {
      if (typeof api.cercaPersonePaginata === 'function') {
        const r = await api.cercaPersonePaginata(q, LIMITE_RICERCA, offset);
        if (n === ultima) {
          trovate = offset === 0 ? r.risultati : [...trovate, ...r.risultati];
          totale = r.totale;
          cercato = true;
          errore = '';
        }
      } else {
        const r = await api.cercaPersone(q);
        if (n === ultima) {
          trovate = r.map((p) => ({ ...p, email: null, telefono: null }));
          totale = r.length;
          cercato = true;
          errore = '';
        }
      }
    } catch (e) {
      if (n === ultima) errore = messaggioErrore(e);
    } finally {
      if (offset > 0) caricamentoAltri = false;
    }
  }

  function cercaPersone() {
    annullaTimerRicerca();
    const q = cerca.trim();
    attivo = 0;
    if (q.length < 2) {
      ultima++;
      trovate = [];
      totale = 0;
      cercato = false;
      caricamentoAltri = false;
      return;
    }
    timerRicerca = setTimeout(() => {
      timerRicerca = null;
      void eseguiRicerca(q, 0);
    }, 200);
  }

  function mostraAltri() {
    const q = cerca.trim();
    if (q.length < 2 || caricamentoAltri) return;
    void eseguiRicerca(q, trovate.length);
  }

  const apriNuovo = () => (nuovo = { nome: '', cognome: '', dataNascita: '' });

  function apri(id: string) {
    annullaTimerRicerca();
    ultima++;
    nuovo = null;
    cerca = '';
    trovate = [];
    totale = 0;
    cercato = false;
    caricamentoAltri = false;
    errore = '';
    location.hash = `#/clienti/${id}`;
  }

  async function apriDaBraccialetto(grezzo: string) {
    const c = normalizzaCodice(grezzo);
    if (!codiceValido(c)) return;
    try {
      const r = await api.braccialettoDiChi(c);
      if (r.personaId) return apri(r.personaId);
      errore = `Braccialetto sconosciuto: il ${c} non è di nessun cliente.\nCerca per nome: oppure assegnalo dalla scheda.`;
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }

  /** Frecce per scegliere, Invio per aprire; un codice di braccialetto (dal lettore) apre la scheda di chi lo porta. */
  async function tasti(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' && trovate.length) { e.preventDefault(); attivo = (attivo + 1) % trovate.length; }
    else if (e.key === 'ArrowUp' && trovate.length) { e.preventDefault(); attivo = (attivo - 1 + trovate.length) % trovate.length; }
    else if (e.key === 'Escape') { annullaTimerRicerca(); ultima++; cerca = ''; trovate = []; totale = 0; cercato = false; caricamentoAltri = false; }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const c = normalizzaCodice(cerca);
      if (/\d/.test(c) && codiceValido(c)) {
        try {
          const r = await api.braccialettoDiChi(c);
          if (r.personaId) return apri(r.personaId);
          errore = `Braccialetto sconosciuto: il ${c} non è di nessun cliente.\nCerca per nome: oppure assegnalo dalla scheda.`;
          return;
        } catch {
          /* non era un braccialetto: si cerca per nome */
        }
      }
      if (trovate[attivo]) apri(trovate[attivo].id);
    }
  }

  /** Crea il cliente e ne apre la scheda. Un errore resta nel foglio, che lo mostra. */
  async function crea() {
    if (!nuovo) return;
    const p = await api.nuovoCliente({ nome: nuovo.nome, cognome: nuovo.cognome, dataNascita: nuovo.dataNascita || null });
    nuovo = null;
    location.hash = `#/clienti/${p.id}`;
  }

  // ── la pagina senza nessuno aperto ──
  let aperti = $state<Recente[]>([]);
  let giornata = $state<GiornataBanco | null>(null);
  let scadenze = $state<VoceScadenza[] | null>(null);
  let incassato = $state<{ totale: number; pagamenti: number } | null>(null);
  function caricaHome() {
    aperti = recenti();
    api.giornataBanco(12).then((g) => (giornata = g)).catch(() => {});
    if (sessione.puo('CLIENTI'))
      api.scadenze(7, 6).then((s) => {
        scadenze = [...s.certificati, ...s.abbonamenti, ...s.tesseramento]
          .filter((v) => v.giorni != null && v.giorni >= 0 && v.giorni <= 7)
          .sort((a, b) => (a.giorni ?? 0) - (b.giorni ?? 0));
      }).catch(() => {});
    if (sessione.puo('PAGAMENTI'))
      api.incassi(oggi, oggi).then((i) => (incassato = { totale: i.totale, pagamenti: i.pagamenti.length })).catch(() => {});
    if (sessione.puo('CLIENTI')) void caricaDirectory(0);
  }
  onMount(async () => {
    if (!scelto) caricaHome();
    await tick();
    if (!scelto && schermo.larga) campo?.focus();
  });

  /** Una persona per riga nel «al banco oggi»: il passaggio più recente di ognuno. */
  const alBanco = $derived.by(() => {
    if (!giornata) return [];
    const visti = new Set<string>();
    return giornata.passaggi.filter((p) => p.persona && !visti.has(p.persona.id) && visti.add(p.persona.id)).slice(0, 6);
  });
  const iniziali = (nome: string, cognome: string) => `${nome[0] ?? ''}${cognome[0] ?? ''}`.toUpperCase();
  function etaDaNascita(dataNascita: string | null): number | null {
    if (!dataNascita) return null;
    const [a, m, g] = dataNascita.split('-').map(Number);
    if (!a || !m || !g) return null;
    const [oa, om, og] = oggi.split('-').map(Number);
    let anni = oa - a;
    if (om < m || (om === m && og < g)) anni--;
    return anni >= 0 ? anni : null;
  }
  function dettaglioRisultato(p: PersonaRicerca): string {
    const parti: string[] = [];
    if (p.dataNascita) {
      const anni = etaDaNascita(p.dataNascita);
      parti.push(anni != null ? `${dataBreve(p.dataNascita)} (${eta(anni)})` : dataBreve(p.dataNascita));
    }
    if (p.email) parti.push(p.email);
    if (p.telefono) parti.push(p.telefono);
    return parti.join(' · ');
  }
  function quando(v: VoceScadenza): string {
    if (v.giorni === 0) return 'oggi';
    if (!v.scadenza) return '';
    return dataAgenda(v.scadenza);
  }
  function apertoIl(r: Recente): string {
    const giorno = r.quando.slice(0, 10);
    const d = new Date(r.quando).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
    if (d === oggi) return `aperto alle ${oraDi(r.quando)}`;
    if (d === aggiungiGiorni(oggi, -1)) return 'ieri';
    return dataBreve(d || giorno);
  }
</script>

{#snippet risultati()}
  {#if trovate.length}
    <div class="card risultati-box">
      <ul class="risultati" role="listbox" aria-label="Risultati">
        {#each trovate as p, i (p.id)}
          {@const dett = dettaglioRisultato(p)}
          <li role="option" aria-selected={i === attivo}><a href={`#/clienti/${p.id}`} class:on={p.id === scelto || i === attivo} onmouseenter={() => (attivo = i)}>
            <span class="risultato-chi">
              <span class="nome nome-2r">{p.cognome} {p.nome}</span>
              {#if dett}<span class="muted small contatto-r">{dett}</span>{/if}
            </span>
          </a></li>
        {/each}
      </ul>
      {#if totale > trovate.length}
        <div class="risultati-piede">
          <span class="muted small">Mostrati {trovate.length} di {totale} risultati</span>
          <button type="button" class="btn btn-secondary btn-sm" disabled={caricamentoAltri} onclick={mostraAltri}>{caricamentoAltri ? 'Carico…' : 'Mostra altri'}</button>
        </div>
      {/if}
    </div>
  {:else if cercato}
    <StatoVuoto testo="Nessuno con questo nome." />
  {/if}
{/snippet}

{#snippet formNuovo()}
  {#if nuovo}
    <Foglio titolo="Nuovo cliente" chiudi={() => (nuovo = null)}>
      {#snippet dopoTitolo()}<Fumetto tema="il nuovo cliente">Contatti e tutori si aggiungono poi nella scheda.</Fumetto>{/snippet}
      <ModuloFoglio primario="Crea il cliente" lavoroTesto="Creo…" chiudi={() => (nuovo = null)} onsalva={crea} disabilitato={!nuovo.nome.trim() || !nuovo.cognome.trim()}>
        <div class="due">
          <label class="field"><span class="lbl">Nome</span><input class="inp" bind:value={nuovo.nome} /></label>
          <label class="field"><span class="lbl">Cognome</span><input class="inp" bind:value={nuovo.cognome} /></label>
        </div>
        <label class="field"><span class="lbl">Data di nascita</span><input class="inp" type="date" bind:value={nuovo.dataNascita} max={oggi} /></label>
      </ModuloFoglio>
    </Foglio>
  {/if}
{/snippet}

<section class="page">
  <BarraPagina titolo="Clienti">
    {#snippet azioni()}
      {#if !soloEssenziale}
        <!-- un solo pulsante principale per vista: sulla pagina iniziale è «Nuovo cliente…», con una scheda aperta il principale è della scheda -->
        <button type="button" class="btn" class:btn-primary={!scelto} class:btn-secondary={!!scelto} onclick={apriNuovo}><Icona nome="piu" />Nuovo cliente…</button>
      {/if}
    {/snippet}
  </BarraPagina>
{#if scelto}
  <div class="clienti" class:largo={schermo.larga}>
    {#if schermo.larga}
      <aside class="ricerca">
        <label class="field">
          <span class="lbl">Cerca un cliente <kbd>/</kbd></span>
          <input class="inp" type="search" bind:this={campo} bind:value={cerca} oninput={cercaPersone} onkeydown={tasti}
                 placeholder="Nome o braccialetto" autocomplete="off" />
        </label>
        <MessaggioBlocco testo={errore} />
        {@render risultati()}
        {@render formNuovo()}
      </aside>
    {/if}
    <div class="scheda">
      {#if !schermo.larga}<span><Azione cornice icona="indietro" etichetta="Torna ai clienti" href="#/clienti" /></span>{/if}
      {#key `${scelto}-${mostraEssenziale}`}{#if mostraEssenziale}<SchedaEssenziale id={scelto} />{:else}<SchedaCliente personaId={scelto} />{/if}{/key}
    </div>
  </div>
{:else}
  <div class="home">
    <div class="centro">
      <label class="cerca-g">
        <Icona nome="cerca" />
        <input class="inp" type="search" aria-label="Cerca un cliente" bind:this={campo} bind:value={cerca} oninput={cercaPersone} onkeydown={tasti}
               placeholder="Nome o braccialetto" autocomplete="off" />
        {#if schermo.larga}<kbd title="Premi / per iniziare a cercare">/</kbd>{/if}
      </label>
      <div class="sotto-ricerca"><MessaggioBlocco testo={errore} /></div>
      <div class="sotto-ricerca">{@render risultati()}</div>
      {#if !trovate.length && !cercato}<Fumetto tema="il lettore">Funziona anche il lettore: passa il braccialetto e si apre la scheda di chi lo porta.</Fumetto>{/if}
      <div class="sotto-ricerca">{@render formNuovo()}</div>
    </div>

    <div class="tre">
      <section class="blocco">
        <div class="blocco-testa"><h2 class="lbl">Aperti di recente</h2></div>
        <ul class="card righe">
          {#each aperti as r (r.id)}
            <li><a href={`#/clienti/${r.id}`} class="persona"><Avatar iniziali={iniziali(r.nome, r.cognome)} misura={32} />
              <span class="chi"><span class="n nome-2r">{r.nome} {r.cognome}</span><span class="perche">{[eta(r.eta), apertoIl(r)].filter(Boolean).join(' · ')}</span></span></a></li>
          {:else}
            <StatoVuoto come="li" testo="Nessuna scheda aperta." />
          {/each}
        </ul>
      </section>

      <section class="blocco">
        <div class="blocco-testa"><h2 class="lbl">Al banco oggi</h2><a href="#/tornello" class="link-p">Tutti i passaggi →</a></div>
        <ul class="card righe">
          {#each alBanco as p (p.id)}
            <li><a href={`#/clienti/${p.persona!.id}`} class="persona" class:ferma={!p.verde}><Avatar iniziali={iniziali(p.persona!.nome, p.persona!.cognome)} misura={32} />
              <span class="chi"><span class="n nome-2r">{p.persona!.nome} {p.persona!.cognome}</span>
                <span class="perche" class:rosso={!p.verde}>{!p.verde ? `Fermato alle ${oraDi(p.istante)} · ${motivoBreve(p.motivi)}` : `${p.verso === 'USCITA' ? 'Uscito' : 'Entrato'} alle ${oraDi(p.istante)}${p.goldenPass ? ' · golden pass' : p.carnetScalato ? ' · carnet' : ''}`}</span></span></a></li>
          {:else}
            <StatoVuoto come="li" caricamento={!giornata} testo="Nessun passaggio oggi." />
          {/each}
        </ul>
      </section>

      {#if scadenze}
        <section class="blocco">
          <div class="blocco-testa"><h2 class="lbl">Scadono entro 7 giorni</h2><a href="#/scadenze" class="link-p">Scadenze →</a></div>
          <ul class="card righe">
            {#each scadenze.slice(0, 6) as v (v.riferimento + v.personaId)}
              <li><a href={`#/clienti/${v.personaId}`} class="persona scadenza"><Avatar iniziali={iniziali(v.nome, v.cognome)} misura={32} />
                <span class="chi"><span class="n nome-2r">{v.nome} {v.cognome}</span><span class="perche">{v.descrizione}</span></span>
                <span class="scad" class:oggi={v.giorni === 0}>{quando(v)}</span></a></li>
            {:else}
              <StatoVuoto come="li" testo="Niente in scadenza." />
            {/each}
          </ul>
        </section>
      {/if}
    </div>

    {#if giornata}
      <div class="riep riep-oggi">
        <a class="tile" href="#/tornello"><span class="lbl">Entrati oggi</span><span class="v">{giornata.conteggi.entrati}</span>
          <span class="n">{giornata.conteggi.dentro == null ? 'persone diverse' : `${giornata.conteggi.dentro} dentro ora`}</span></a>
        <a class="tile" class:t-warn={giornata.daSistemare.length > 0} href="#/tornello"><span class="lbl">Da sistemare</span><span class="v">{giornata.daSistemare.length}</span><span class="n">rimasti fuori</span></a>
        {#if incassato}<a class="tile" href="#/incassi"><span class="lbl">Incassato oggi</span><span class="v">{euro(incassato.totale)}</span><span class="n">{incassato.pagamenti === 1 ? '1 pagamento' : `${incassato.pagamenti} pagamenti`}</span></a>{/if}
        {#if scadenze}<a class="tile" href="#/scadenze"><span class="lbl">In scadenza</span><span class="v">{scadenze.length}</span><span class="n">nei prossimi 7 giorni</span></a>{/if}
      </div>
    {/if}

    {#if sessione.puo('CLIENTI') && (paginaDir || caricaDir)}
      {@const colonneDir: ColonnaTabella<VoceElencoClienti>[] = [
        { id: 'nome', titolo: 'Cliente', principale: true, cella: cellaNomeDir },
        { id: 'contatti', titolo: 'Contatti', cella: cellaContattiDir },
        { id: 'stato', titolo: 'Stato', cella: cellaStatoDir },
        { id: 'debito', titolo: 'Da pagare', allinea: 'dx', cella: cellaDebitoDir },
      ]}
      <section class="blocco dir-sez" aria-label="Elenco clienti">
        <div class="dir-testa">
          <div class="dir-tit">
            <h2 class="lbl">Elenco clienti{paginaDir ? ` · ${paginaDir.totale.toLocaleString('it-IT')}` : ''}</h2>
            <div class="chips" role="group" aria-label="Filtra clienti">
              {#each FILTRI_DIR as f (f.id)}
                <button type="button" class="chip" aria-pressed={filtroDir === f.id} onclick={() => scegliFiltroDir(f.id)}>{f.nome}</button>
              {/each}
            </div>
          </div>
          <div class="row">
            <ToggleDensita />
            <button type="button" class="btn btn-secondary btn-sm" disabled={esportaDir || !paginaDir?.totale} onclick={esportaDirectoryCsv}>
              <Icona nome="scarica" />{esportaDir ? 'Esporto…' : 'Esporta CSV'}
            </button>
          </div>
        </div>

        {#if caricaDir && !paginaDir}
          <Scheletro variante="righe" righe={5} />
        {:else if paginaDir}
          <Tabella righe={paginaDir.risultati} chiave={(r) => r.id} colonne={colonneDir} etichetta="Elenco clienti" testoVuoto="Nessun cliente con questo filtro." />
          {#if paginaDir.totale > paginaDir.limite}
            <div class="dir-pag">
              <span class="muted small">
                {paginaDir.offset + 1}–{Math.min(paginaDir.offset + paginaDir.risultati.length, paginaDir.totale)} di {paginaDir.totale.toLocaleString('it-IT')}
              </span>
              <div class="row">
                <button type="button" class="btn btn-secondary btn-sm" disabled={caricaDir || paginaDir.offset === 0} onclick={() => caricaDirectory(Math.max(0, paginaDir!.offset - LIMITE_ELENCO))}>
                  <Icona nome="sx" />Precedenti
                </button>
                <button type="button" class="btn btn-secondary btn-sm" disabled={caricaDir || paginaDir.offset + paginaDir.risultati.length >= paginaDir.totale} onclick={() => caricaDirectory(paginaDir!.offset + LIMITE_ELENCO)}>
                  Successivi<Icona nome="dx" />
                </button>
              </div>
            </div>
          {/if}
        {/if}
      </section>
    {/if}
  </div>
{/if}
</section>

{#snippet cellaNomeDir(r: VoceElencoClienti)}
  <a href={`#/clienti/${r.id}`} class="dir-nome">
    <Avatar iniziali={iniziali(r.nome, r.cognome)} misura={30} />
    <span class="dir-chi">
      <b class="nome-2r">{r.cognome} {r.nome}</b>
      {#if r.eta != null}<span class="muted small">{eta(r.eta)}</span>{/if}
    </span>
  </a>
{/snippet}
{#snippet cellaContattiDir(r: VoceElencoClienti)}
  <span class="muted small">{[r.email, r.telefono].filter(Boolean).join(' · ') || '—'}</span>
{/snippet}
{#snippet cellaStatoDir(r: VoceElencoClienti)}
  <span class="dir-pillole">
    {#if r.attivo}<span class="pill cloro">Attivo</span>{/if}
    {#if r.certificatoStato === 'SCADUTO'}<span class="pill warn">Cert. scaduto</span>{:else if r.certificatoStato === 'ASSENTE' && r.attivo}<span class="pill warn">Senza cert.</span>{/if}
    {#if r.tesserato}<span class="pill">Tesserato</span>{/if}
  </span>
{/snippet}
{#snippet cellaDebitoDir(r: VoceElencoClienti)}
  <span class="m" class:dir-deb={r.debito > 0}>{r.debito > 0 ? euro(r.debito) : '—'}</span>
{/snippet}

<style>
  .clienti { display: flex; flex-direction: column; gap: var(--space-16); }
  .clienti.largo { display: grid; grid-template-columns: 300px minmax(0, 1fr); align-items: start; gap: var(--space-20); }
  .ricerca { display: flex; flex-direction: column; gap: var(--space-12); }
  .largo .ricerca { position: sticky; top: 28px; }
  .ricerca kbd { margin-left: var(--space-6); }
  kbd { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 var(--space-6); border-radius: var(--radius-sm); border: 1px solid var(--line-strong);
    border-bottom-width: 2px; font-family: var(--font-mono); font-size: var(--text-xs); color: var(--muted); background: var(--surface); }
  .risultati-box { overflow: hidden; }
  .risultati { list-style: none; margin: 0; padding: 0; }
  .risultati a { display: flex; justify-content: space-between; align-items: center; gap: var(--space-8); padding: var(--space-10) var(--space-12); color: var(--ink);
    text-decoration: none; border-top: 1px solid var(--line-soft); min-height: 44px; }
  .risultati li:first-child a { border-top: none; }
  .risultati a.on { background: var(--cloro-soft); color: var(--cloro-ink); }
  .risultato-chi { display: flex; flex-direction: column; min-width: 0; flex: 1; line-height: 1.3; }
  .contatto-r { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .risultati-piede { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); padding: var(--space-8) var(--space-12); border-top: 1px solid var(--line-soft); background: var(--carta); flex-wrap: wrap; }
  .nome { font-weight: 600; min-width: 0; }
  .scheda { display: flex; flex-direction: column; gap: var(--space-10); min-width: 0; }

  .home { display: flex; flex-direction: column; gap: var(--space-20); }
  .centro { display: flex; flex-direction: column; align-items: center; gap: var(--space-8); padding: var(--space-8) 0; }
  .cerca-g { position: relative; width: 100%; max-width: 640px; display: flex; align-items: center; }
  .cerca-g > :global(.ic) { position: absolute; left: var(--space-16); color: var(--muted); pointer-events: none; }
  .cerca-g .inp { width: 100%; height: 56px; padding-left: 48px; padding-right: 48px; font-size: var(--text-lg); border-radius: var(--radius-lg); }
  .cerca-g kbd { position: absolute; right: var(--space-14); }
  .sotto-ricerca { width: 100%; max-width: 640px; }
  .sotto-ricerca:empty { display: none; }

  .tre { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: var(--space-16); align-items: stretch; }
  .blocco { display: flex; flex-direction: column; gap: var(--space-8); }
  .blocco-testa { display: flex; align-items: center; justify-content: space-between; height: 24px; }
  .blocco-testa h2 { margin: 0; }
  .link-p { display: inline-flex; align-items: center; font-size: var(--text-sm); font-weight: 600; color: var(--cloro); text-decoration: none; white-space: nowrap; flex-shrink: 0; }
  /* su telefono e tablet i link dell'intestazione si toccano su 44px */
  @media (max-width: 1023px) { .blocco-testa { height: auto; min-height: 44px; } .link-p { min-height: 44px; } }
  .righe { list-style: none; margin: 0; padding: var(--space-4) var(--space-14); flex: 1; }
  .righe li { border-top: 1px solid var(--line-soft); }
  .righe li:first-child { border-top: none; }
  .persona { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-10) 0; color: var(--ink); text-decoration: none; min-width: 0; }
  .persona:hover .n { text-decoration: underline; }
  .persona.ferma :global(.avatar) { background: var(--ferma-bg); color: var(--ferma); }
  .persona.scadenza :global(.avatar) { background: var(--warn-bg); color: var(--warn); }
  .chi { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
  .n { font-weight: 600; font-size: var(--text-sm); }
  /* da 480 px in su il nome sta su una riga con i puntini; sotto va su due righe (`.nome-2r`) */
  @media (min-width: 480px) { .n { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } }
  .perche { font-size: var(--text-xs); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .perche.rosso { color: var(--ferma); }
  .scad { font-size: var(--text-xs); font-weight: 600; color: var(--muted); white-space: nowrap; }
  .scad.oggi { color: var(--warn); }

  .riep-oggi { width: 100%; max-width: 960px; align-self: center; }
  .dir-sez { gap: var(--space-12); }
  .dir-testa { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--space-12); flex-wrap: wrap; }
  .dir-tit { display: flex; flex-direction: column; gap: var(--space-8); }
  .dir-tit h2 { margin: 0; }
  .dir-nome { display: inline-flex; align-items: center; gap: var(--space-10); color: var(--ink); text-decoration: none; }
  .dir-nome:hover b { text-decoration: underline; }
  .dir-chi { display: flex; flex-direction: column; line-height: 1.25; }
  .dir-pillole { display: flex; flex-wrap: wrap; gap: var(--space-4); }
  .dir-deb { color: var(--ferma); font-weight: 700; }
  .dir-pag { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); flex-wrap: wrap; }
</style>
