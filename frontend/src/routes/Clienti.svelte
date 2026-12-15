<script lang="ts">
  import BarraPagina from '../components/BarraPagina.svelte';
  import Icona from '../components/Icona.svelte';
  import Azione from '../components/Azione.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { onMount, tick } from 'svelte';
  import { api, messaggioErrore, type GiornataBanco, type PersonaScheda, type VoceScadenza } from '../lib/api';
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
  let scelto = $state(leggiId());
  let hashEssenziale = $state(leggiEssenziale());
  const soloEssenziale = $derived(!sessione.puo('CLIENTI') && sessione.puo('CLIENTI_ESSENZIALE'));
  const mostraEssenziale = $derived(soloEssenziale || hashEssenziale);
  let cerca = $state('');
  let trovate = $state<PersonaScheda[]>([]);
  let cercato = $state(false);
  let attivo = $state(0);
  let nuovo = $state<{ nome: string; cognome: string; dataNascita: string } | null>(null);
  let errore = $state('');
  let campo = $state<HTMLInputElement | null>(null);
  const oggi = iso(new Date());

  onMount(() => {
    const f = () => {
      const prima = scelto;
      scelto = leggiId();
      hashEssenziale = leggiEssenziale();
      // aprendo un'altra scheda (anche dal clic su un risultato) il modulo «Nuovo cliente» si chiude
      if (scelto && scelto !== prima) nuovo = null;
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
  async function cercaPersone() {
    const q = cerca.trim();
    const n = ++ultima;
    attivo = 0;
    if (q.length < 2) {
      trovate = [];
      cercato = false;
      return;
    }
    try {
      const r = await api.cercaPersone(q);
      if (n === ultima) {
        trovate = r;
        cercato = true;
      }
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }

  const apriNuovo = () => (nuovo = { nome: '', cognome: '', dataNascita: '' });

  function apri(id: string) {
    nuovo = null;
    cerca = '';
    trovate = [];
    cercato = false;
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
    else if (e.key === 'Escape') { cerca = ''; trovate = []; cercato = false; }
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
      api.scadenze(7).then((s) => {
        scadenze = [...s.certificati, ...s.abbonamenti, ...s.tesseramento]
          .filter((v) => v.giorni != null && v.giorni >= 0 && v.giorni <= 7)
          .sort((a, b) => (a.giorni ?? 0) - (b.giorni ?? 0));
      }).catch(() => {});
    if (sessione.puo('PAGAMENTI'))
      api.incassi(oggi, oggi).then((i) => (incassato = { totale: i.totale, pagamenti: i.pagamenti.length })).catch(() => {});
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
    <ul class="card risultati" role="listbox" aria-label="Risultati">
      {#each trovate as p, i (p.id)}
        <li role="option" aria-selected={i === attivo}><a href={`#/clienti/${p.id}`} class:on={p.id === scelto || i === attivo} onmouseenter={() => (attivo = i)}>
          <span class="nome nome-2r">{p.cognome} {p.nome}</span>
          <span class="muted small">{p.dataNascita ? dataBreve(p.dataNascita) : ''}</span>
        </a></li>
      {/each}
    </ul>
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
            <li><a href={`#/clienti/${r.id}`} class="persona"><span class="av" aria-hidden="true">{iniziali(r.nome, r.cognome)}</span>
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
            <li><a href={`#/clienti/${p.persona!.id}`} class="persona"><span class="av" class:r={!p.verde} aria-hidden="true">{iniziali(p.persona!.nome, p.persona!.cognome)}</span>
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
              <li><a href={`#/clienti/${v.personaId}`} class="persona"><span class="av w" aria-hidden="true">{iniziali(v.nome, v.cognome)}</span>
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
  </div>
{/if}
</section>

<style>
  .clienti { display: flex; flex-direction: column; gap: var(--space-16); }
  .clienti.largo { display: grid; grid-template-columns: 300px minmax(0, 1fr); align-items: start; gap: var(--space-20); }
  .ricerca { display: flex; flex-direction: column; gap: var(--space-12); }
  .largo .ricerca { position: sticky; top: 28px; }
  .ricerca kbd { margin-left: var(--space-6); }
  kbd { display: inline-grid; place-items: center; min-width: 22px; height: 22px; padding: 0 var(--space-6); border-radius: var(--radius-sm); border: 1px solid var(--line-strong);
    border-bottom-width: 2px; font-family: var(--font-mono); font-size: var(--text-xs); color: var(--muted); background: var(--surface); }
  .risultati { list-style: none; margin: 0; padding: 0; overflow: hidden; }
  .risultati a { display: flex; justify-content: space-between; gap: var(--space-8); padding: var(--space-10) var(--space-12); color: var(--ink);
    text-decoration: none; border-top: 1px solid var(--line-soft); }
  .risultati li:first-child a { border-top: none; }
  .risultati a.on { background: var(--cloro-soft); color: var(--cloro-ink); }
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
  .av { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; flex-shrink: 0; background: var(--cloro-soft); color: var(--cloro-ink); font-size: var(--text-2xs); font-weight: 700; }
  .av.r { background: var(--ferma-bg); color: var(--ferma); }
  .av.w { background: var(--warn-bg); color: var(--warn); }
  .chi { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
  .n { font-weight: 600; font-size: var(--text-sm); }
  /* da 480 px in su il nome sta su una riga con i puntini; sotto va su due righe (`.nome-2r`) */
  @media (min-width: 480px) { .n { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } }
  .perche { font-size: var(--text-xs); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .perche.rosso { color: var(--ferma); }
  .scad { font-size: var(--text-xs); font-weight: 600; color: var(--muted); white-space: nowrap; }
  .scad.oggi { color: var(--warn); }

  .riep-oggi { width: 100%; max-width: 960px; align-self: center; }
</style>
