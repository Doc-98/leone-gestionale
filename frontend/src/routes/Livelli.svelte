<script lang="ts">
  import { api, ErroreApi, messaggioErrore, type DettaglioLivelli, type EsitoLivello, type PaginaLivelli, type BambinoLivelli } from '../lib/api';
  import { quanti } from '../lib/plurali';
  import {
    accodaEsitoLivello, chiaveRivedere, conteggi, corsiDi, leggiCodaLivelli, leggiDaRivedere,
    prossimoDaCompletare, quandoBreve, salvaCodaLivelli, salvaDaRivedere, sottotitoloBambino, statoTurno, tuttiPassano,
    type VoceCodaLivelli,
  } from '../lib/livelli';
  import { turnoSettimanale } from '../lib/date';
  import { schedaDopoTasto } from '../lib/schede';
  import { leggiPreferenza } from '../lib/preferenze';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { toast } from '../lib/toast.svelte';
  import { onMount, tick } from 'svelte';
  import Icona from '../components/Icona.svelte';
  import Avatar from '../components/Avatar.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import Scheletro from '../components/Scheletro.svelte';
  import Conferma from '../components/Conferma.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';

  /**
   * Esiti di fine stagione e passaggi di livello (ADR 0026, mockup A3). L'istruttore vede i suoi turni; chi ha il permesso
   * «Livelli» sceglie anche un corso qualsiasi. Ogni scelta si salva subito.
   */
  /** `titolo`: «I miei corsi» per chi insegna, «Livelli dei corsi» per chi ha solo il permesso (lo decide la barra laterale). */
  let { titolo = 'I miei corsi' }: { titolo?: string } = $props();

  let pagina = $state<PaginaLivelli | null>(null);
  let dettaglio = $state<DettaglioLivelli | null>(null);
  let aperto = $state<string | null>(null);
  /** Non riesco a caricare i corsi: sta al posto della pagina, non è l'esito di un'azione */
  let erroreCarico = $state('');
  /** Un solo messaggio per pagina (errore, «fatto»), nella card dove si è agito («pagina»); cambiando turno o vista sparisce. */
  let msg = $state<MessaggioPagina | null>(null);
  let lavoro = $state(false);
  type Vista = 'fine' | 'anno';
  const VISTE = [{ id: 'fine', nome: 'Fine stagione' }, { id: 'anno', nome: "Durante l'anno" }];
  let vista = $state<Vista>(leggiPreferenza<Vista>('livelli.vista', 'fine', ['fine', 'anno']));
  function cambiaVista(v: string) {
    vista = v as Vista;
    msg = null;
  }
  /** «miei» o l'id di un corso (solo per chi vede tutti) */
  let filtro = $state('miei');
  let codaOffline = $state<VoceCodaLivelli[]>(leggiCodaLivelli());
  let daRivedere = $state<Record<string, true>>(leggiDaRivedere());
  let sincronizzando = $state(false);

  const eDaRivedere = (personaId: string) => (aperto ? !!daRivedere[chiaveRivedere(aperto, personaId)] : false);
  function impostaRivedere(personaId: string, attivoVal: boolean) {
    if (!aperto) return;
    const k = chiaveRivedere(aperto, personaId);
    const copia = { ...daRivedere };
    if (attivoVal) copia[k] = true;
    else delete copia[k];
    daRivedere = copia;
    salvaDaRivedere(copia);
  }

  /** Applica ottimisticamente un esito nella lista locale (utile a bordo vasca anche offline). */
  function applicaLocale(lezioneId: string, personaId: string, esitoNuovo: EsitoLivello | null) {
    if (dettaglio && dettaglio.turno.lezioneId === lezioneId) {
      const bambini = dettaglio.bambini.map((b) => (b.personaId === personaId ? { ...b, esito: esitoNuovo } : b));
      const c = conteggi(bambini);
      const turnoAgg = { ...dettaglio.turno, passano: c.passano, continuano: c.continuano };
      aggiorna({ ...dettaglio, turno: turnoAgg, bambini });
    }
  }

  async function sincronizzaCoda() {
    if (sincronizzando || !codaOffline.length) return;
    sincronizzando = true;
    const residua: VoceCodaLivelli[] = [];
    const perLezione = new Map<string, { personaId: string; esito: EsitoLivello | null }[]>();
    for (const v of codaOffline) {
      const arr = perLezione.get(v.lezioneId) ?? [];
      arr.push({ personaId: v.personaId, esito: v.esito });
      perLezione.set(v.lezioneId, arr);
    }
    let salvate = 0;
    for (const [lezioneId, voci] of perLezione) {
      try {
        const d = await api.esitiLivello(lezioneId, voci);
        if (lezioneId === aperto) aggiorna(d);
        salvate += voci.length;
      } catch {
        for (const v of voci) residua.push({ lezioneId, ...v });
      }
    }
    codaOffline = residua;
    salvaCodaLivelli(residua);
    sincronizzando = false;
    if (salvate > 0) {
      toast.mostra(quanti(salvate, 'valutazione sincronizzata.', 'valutazioni sincronizzate.'), { tono: 'ok' });
    }
  }

  onMount(() => {
    const alRitorno = () => { void sincronizzaCoda(); };
    window.addEventListener('online', alRitorno);
    return () => window.removeEventListener('online', alRitorno);
  });

  const miei = $derived(pagina?.turni.filter((t) => t.mio) ?? []);
  const corsi = $derived(pagina ? corsiDi(pagina.turni) : []);
  const elenco = $derived(!pagina ? [] : filtro === 'miei' ? miei : pagina.turni.filter((t) => t.corsoId === filtro));
  const turno = $derived(dettaglio?.turno ?? null);
  const conti = $derived(dettaglio ? conteggi(dettaglio.bambini) : { passano: 0, continuano: 0, mancano: 0 });
  const prossimo = $derived(prossimoDaCompletare(elenco, aperto));
  const completi = $derived(elenco.filter((t) => statoTurno(t).completo).length);

  async function carica() {
    try {
      pagina = await api.livelli();
      if (!miei.length && pagina.tutti) filtro = corsi[0]?.id ?? 'miei';
      const primo = elenco.find((t) => !statoTurno(t).completo && t.iscritti > 0) ?? elenco[0];
      if (primo) await apri(primo.lezioneId);
    } catch (e) {
      erroreCarico = messaggioErrore(e, 'Non riesco a caricare i corsi.');
    }
  }
  carica();

  async function apri(id: string) {
    aperto = id;
    msg = null;
    try {
      dettaglio = await api.turnoLivelli(id);
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e) };
    }
  }

  /** La scheda che si può raggiungere con Tab (una sola, come in ogni tablist): quella aperta, o la prima. */
  const attivo = $derived(elenco.some((t) => t.lezioneId === aperto) ? aperto : (elenco[0]?.lezioneId ?? null));
  /** Frecce, Inizio e Fine spostano da un turno all'altro (design system, «Schede lunghe»). */
  async function tastoTurni(e: KeyboardEvent) {
    const i = elenco.findIndex((t) => t.lezioneId === attivo);
    const j = schedaDopoTasto(e.key, Math.max(i, 0), elenco.length);
    if (j < 0) return;
    e.preventDefault();
    const id = elenco[j].lezioneId;
    const fatto = apri(id);
    await tick();
    document.getElementById(`liv-tab-${id}`)?.focus();
    await fatto;
  }

  function scegliFiltro(f: string) {
    filtro = f;
    const primo = elenco[0];
    if (primo) apri(primo.lezioneId);
    else {
      aperto = null;
      dettaglio = null;
    }
  }

  /** Dopo ogni modifica il dettaglio torna dal server; i numeri della scheda del turno si aggiornano qui. */
  function aggiorna(d: DettaglioLivelli) {
    dettaglio = d;
    if (pagina) pagina.turni = pagina.turni.map((t) => (t.lezioneId === d.turno.lezioneId ? d.turno : t));
  }

  async function esegui(azione: () => Promise<DettaglioLivelli>, fatto = '') {
    msg = null;
    lavoro = true;
    try {
      aggiorna(await azione());
      if (fatto) msg = { dove: 'pagina', tipo: 'ok', testo: fatto };
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e) };
    } finally {
      lavoro = false;
    }
  }

  const erroreDiRete = (e: unknown) => !(e instanceof ErroreApi) || e.status === 0 || e.status >= 502;

  async function registraEsito(b: BambinoLivelli, nuovoEsito: EsitoLivello | null, rivedere = false) {
    if (!aperto) return;
    impostaRivedere(b.personaId, rivedere);
    const lezioneId = aperto;
    msg = null;
    lavoro = true;
    try {
      aggiorna(await api.esitiLivello(lezioneId, [{ personaId: b.personaId, esito: nuovoEsito }]));
    } catch (e) {
      if (erroreDiRete(e)) {
        applicaLocale(lezioneId, b.personaId, nuovoEsito);
        codaOffline = accodaEsitoLivello(codaOffline, { lezioneId, personaId: b.personaId, esito: nuovoEsito });
        salvaCodaLivelli(codaOffline);
        toast.mostra(`Salvato offline per ${b.nome}: verrà inviato appena torna la rete.`, { tono: 'avviso' });
      } else {
        msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e) };
      }
    } finally {
      lavoro = false;
    }
  }

  const esito = (b: BambinoLivelli, e: EsitoLivello) =>
    registraEsito(b, b.esito === e ? null : e, false);
  const segnaDaRivedere = (b: BambinoLivelli) => {
    const attivoOra = !b.esito && eDaRivedere(b.personaId);
    if (b.esito) {
      void registraEsito(b, null, true);
    } else {
      impostaRivedere(b.personaId, !attivoOra);
    }
  };
  const tutti = () => esegui(() => api.esitiLivello(aperto!, tuttiPassano(dettaglio!.bambini)));
  const passa = (b: BambinoLivelli) =>
    esegui(() => api.passaDiLivello(b.iscrizioneId), `${b.nome} è in lista d'attesa in ${turno?.successivo}, davanti a chi aspetta: intanto resta nel suo turno.`);
  const annulla = (b: BambinoLivelli) =>
    esegui(() => api.annullaPassaggio(b.passaggio!.id), `${b.nome} resta in ${turno?.corso}: rimosso dalle liste d'attesa di ${turno?.successivo}.`);

  const iniziali = (b: BambinoLivelli) => `${b.nome.charAt(0)}${b.cognome.charAt(0)}`.toUpperCase();
  const colore = (c: string | null) => c ?? 'var(--line-strong)';
</script>

{#snippet vistaBarra()}
  <SceltaVista opzioni={VISTE} bind:valore={() => vista, cambiaVista} etichetta="Quando" preferenza="livelli.vista" />
{/snippet}

<section class="page">
<BarraPagina {titolo} vista={pagina && elenco.length ? vistaBarra : undefined} />
{#if pagina}
  <div class="testa">
    <p class="muted small">Stagione {pagina.stagione}</p>
    {#if pagina.tutti}
      <label class="scelta">
        <span class="lbl">Turni</span>
        <select class="inp" value={filtro} onchange={(e) => scegliFiltro(e.currentTarget.value)}>
          {#if miei.length}<option value="miei">I miei turni</option>{/if}
          {#each corsi as c (c.id)}<option value={c.id}>{c.nome}</option>{/each}
        </select>
      </label>
    {/if}
  </div>

  {#if !elenco.length}
    <div class="card"><StatoVuoto testo={pagina.tutti ? 'Nessun turno: scegli un corso.' : 'Nessun turno con un livello successivo.'} /></div>
  {:else}
    <div class="miei" role="tablist" aria-label="Turni" tabindex="-1" onkeydown={tastoTurni}>
      {#each elenco as t (t.lezioneId)}
        {@const s = statoTurno(t)}
        <button type="button" role="tab" id="liv-tab-{t.lezioneId}" class="mio" class:scelto={t.lezioneId === aperto} aria-selected={t.lezioneId === aperto}
                aria-controls="liv-pannello" tabindex={t.lezioneId === attivo ? 0 : -1} style="--c: {colore(t.colore)}" onclick={() => apri(t.lezioneId)}>
          <span class="r1"><i></i><b class="nome-2r">{t.corso}</b></span>
          <span class="r2">{quandoBreve(t)} · {quanti(t.iscritti, 'iscritto', 'iscritti')}</span>
          <span class="r3"><span class="mini-barra"><em style="width: {s.perc}%"></em></span><span class="pill" class:warn={!s.completo}>{#if s.completo}<Icona nome="check" />{/if}{s.testo}</span></span>
        </button>
      {/each}
    </div>

    {#if messaggioIn(msg, 'pagina')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}
    {#if codaOffline.length}
      <div class="coda-offline" role="status">
        <Icona nome="avviso" />
        <span class="grow">{quanti(codaOffline.length, 'valutazione salvata offline in attesa di rete', 'valutazioni salvate offline in attesa di rete')}.</span>
        <button type="button" class="btn btn-secondary btn-sm" disabled={sincronizzando} onclick={sincronizzaCoda}>
          <Icona nome="aggiorna" />{sincronizzando ? 'Sincronizzo…' : 'Sincronizza ora'}
        </button>
      </div>
    {/if}

    <div id="liv-pannello" role="tabpanel" aria-labelledby={attivo ? `liv-tab-${attivo}` : undefined}>
    {#if turno && dettaglio}
      <div class="cols">
        <div class="sx">
          <div class="card livello">
            <i style="background: {colore(turno.colore)}"></i><b>{turno.corso}</b>
            <span class="muted quando">{turnoSettimanale(turno.giornoSettimana, turno.inizio, null, true)}</span>
            <Icona nome="dx" />
            <i style="background: {colore(turno.coloreSuccessivo)}"></i><b>{turno.successivo}</b>
            <span class="grow"></span>
            {#if vista === 'fine' && conti.mancano > 0}
              <button type="button" class="btn btn-secondary btn-sm" disabled={lavoro} onclick={tutti}><Icona nome="check" />Fai passare tutti</button>
            {/if}
          </div>
          {#if !dettaglio.bambini.length}
            <div class="card"><StatoVuoto testo="Nessun iscritto in questo turno." /></div>
          {:else}
            <ul class="card bimbi">
              {#each dettaglio.bambini as b (b.iscrizioneId)}
                {@const rev = !b.esito && eDaRivedere(b.personaId)}
                <li class:manca={vista === 'fine' && !b.esito && !rev} class:rivedere={vista === 'fine' && rev}>
                  <Avatar iniziali={iniziali(b)} misura={36} />
                  <span class="chi">
                    <b class="nome-2r">{b.nome} {b.cognome}</b>
                    <small class:sotto-passa={vista === 'fine' && b.esito === 'PASSA'} class:sotto-rev={vista === 'fine' && rev}>
                      {sottotitoloBambino(b, turno, rev, vista)}
                    </small>
                  </span>
                  {#if vista === 'fine'}
                    <span class="seg esito" role="group" aria-label="Esito di {b.nome} {b.cognome}">
                      <button type="button" class="passa" aria-pressed={b.esito === 'PASSA'} disabled={lavoro} onclick={() => esito(b, 'PASSA')}><span class="lungo">Passa a {turno.successivo}</span><span class="breve">Passa</span></button>
                      <button type="button" aria-pressed={b.esito === 'CONTINUA'} disabled={lavoro} onclick={() => esito(b, 'CONTINUA')}><span class="lungo">Continua in {turno.corso}</span><span class="breve">Continua</span></button>
                      <button type="button" class="rev" aria-pressed={rev} disabled={lavoro} onclick={() => segnaDaRivedere(b)}>Da rivedere</button>
                    </span>
                  {:else if b.passaggio}
                    <span class="pill">In attesa di un posto in {turno.successivo}{b.passaggio.posizione ? ` · ${b.passaggio.posizione}°` : ''}</span>
                    <Conferma class="btn btn-quieto btn-sm" disabled={lavoro} domanda="Annulla?" onclick={() => annulla(b)}><Icona nome="annulla" />Annulla l'esito</Conferma>
                  {:else}
                    <button type="button" class="btn btn-secondary btn-sm" disabled={lavoro} onclick={() => passa(b)}><Icona nome="su" />Passa adesso a {turno.successivo}</button>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        </div>

        <div class="dx">
          <section class="card pann">
            <span class="lbl">Il turno</span>
            {#if vista === 'fine'}
              <div class="barra-e" role="img" aria-label="{conti.passano} su {dettaglio.bambini.length} passano">
                <i style="width: {dettaglio.bambini.length ? Math.round((conti.passano / dettaglio.bambini.length) * 100) : 0}%"></i>
              </div>
              <div class="leg">
                <span><i class="p"></i><b>{conti.passano}</b> passano a {turno.successivo}</span>
                <span><i></i><b>{conti.continuano}</b> continuano in {turno.corso}</span>
                {#if conti.mancano}<span><i class="m"></i><b>{conti.mancano}</b> senza esito</span>{/if}
              </div>
              {#if !conti.mancano && dettaglio.bambini.length}<span class="muted small">Tutti i bambini di questo turno hanno un esito.</span>{/if}
            {:else}
              {@const inPassaggio = dettaglio.bambini.filter((b) => b.passaggio).length}
              <div class="leg">
                <span><i class="p"></i><b>{inPassaggio}</b> in attesa di un posto in {turno.successivo}</span>
              </div>
            {/if}
          </section>
          {#if vista === 'fine'}
            <section class="card pann">
              <span class="lbl">{filtro === 'miei' ? 'I tuoi turni' : 'I turni del corso'}</span>
              <p class="completi"><b>{completi} su {elenco.length}</b> completi</p>
              {#if prossimo}
                {@const p = prossimo}
                {@const dove = `${p.corsoId === turno.corsoId ? '' : `${p.corso} · `}${quandoBreve(p)}`}
                <span class="muted small nome-2r">Il prossimo da completare: {dove}</span>
                <button type="button" class="btn btn-secondary btn-sm prossimo" aria-label="Vai al prossimo: {dove}" onclick={() => apri(p.lezioneId)}><Icona nome="freccia" />Vai al prossimo</button>
              {/if}
            </section>
          {/if}
        </div>
      </div>
    {/if}
    </div>
  {/if}
{:else if erroreCarico}
  <MessaggioBlocco testo={erroreCarico} />
{:else}
  <Scheletro variante="righe" righe={5} />
{/if}
</section>

<style>
  .testa { display: flex; flex-wrap: wrap; gap: var(--space-12); align-items: flex-end; justify-content: space-between; }
  .testa p { margin: 0; }
  .scelta { display: flex; flex-direction: column; gap: var(--space-6); min-width: 240px; }
  select.inp { appearance: auto; }

  .miei { display: flex; flex-wrap: wrap; gap: var(--space-10); }
  .mio { flex: 1 1 210px; max-width: 300px; display: flex; flex-direction: column; gap: var(--space-6); padding: var(--space-12) var(--space-14); border: 1px solid var(--line);
    border-radius: var(--radius-md); background: var(--surface); text-align: left; cursor: pointer; color: var(--ink); font: inherit; }
  .mio:hover { border-color: var(--c); }
  .mio.scelto { background: var(--cloro-soft); border-color: var(--cloro); color: var(--cloro-ink); }
  .r1 { display: flex; align-items: center; gap: var(--space-8); font-size: var(--text-md); padding-right: var(--space-20); }
  .r1 i { width: 12px; height: 12px; border-radius: var(--radius-xs); background: var(--c); flex-shrink: 0; }
  .r2 { font-size: var(--text-sm); color: var(--muted); }
  .r3 { display: flex; align-items: center; gap: var(--space-8); }
  .mini-barra { flex: 1; height: 6px; border-radius: var(--radius-pill); background: var(--surface-sunken); overflow: hidden; }
  .mini-barra em { display: block; height: 100%; background: var(--ink); border-radius: var(--radius-pill); }
  .r3 .pill :global(.ic) { width: 14px; height: 14px; }

  .cols { display: flex; flex-wrap: wrap; gap: var(--space-20); align-items: flex-start; }
  .sx { flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: var(--space-12); }
  .dx { flex: 1 1 300px; max-width: 380px; display: flex; flex-direction: column; gap: var(--space-14); }
  .livello { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-10); padding: var(--space-12) var(--space-16); font-size: var(--text-md); }
  .livello i { width: 14px; height: 14px; border-radius: var(--radius-xs); flex-shrink: 0; }
  .livello > :global(.ic) { color: var(--muted); }

  .coda-offline { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; padding: var(--space-10) var(--space-14); border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn); border: 1px solid var(--warn-line); font-size: var(--text-sm); font-weight: 600; }
  .bimbi { list-style: none; margin: 0; padding: 0; }
  .bimbi li { display: flex; align-items: center; gap: var(--space-14); flex-wrap: wrap; padding: var(--space-12) var(--space-16); border-top: 1px solid var(--line); }
  .bimbi li:first-child { border-top: none; }
  .bimbi li.manca { background: var(--warn-bg); }
  .bimbi li.rivedere { background: color-mix(in srgb, var(--warn-bg) 55%, var(--surface)); }
  .chi { flex: 1 1 160px; min-width: 0; display: flex; flex-direction: column; }
  .chi small { font-size: var(--text-xs); color: var(--muted); }
  .chi small.sotto-passa { color: var(--cloro-ink); font-weight: 600; }
  .chi small.sotto-rev { color: var(--warn); font-weight: 600; }
  .esito { grid-template-columns: repeat(3, auto); }
  .esito button { min-height: 46px; padding: 0 var(--space-12); white-space: nowrap; }
  .esito button.passa[aria-pressed='true'] { background: var(--cloro-soft); color: var(--cloro-ink); }
  .esito button.rev[aria-pressed='true'] { background: var(--warn-bg); color: var(--warn); }

  .barra-e { height: 12px; border-radius: var(--radius-pill); background: var(--surface-sunken); overflow: hidden; }
  .barra-e i { display: block; height: 100%; border-radius: var(--radius-pill); background: var(--cloro); transition: width 0.2s; }
  .leg { display: flex; flex-direction: column; gap: var(--space-6); font-size: var(--text-md); }
  .leg span { display: flex; align-items: center; gap: var(--space-8); }
  .leg b { font-family: var(--font-display); font-size: var(--text-2xl); font-weight: 800; min-width: 18px; font-variant-numeric: tabular-nums; }
  .leg i { width: 12px; height: 12px; border-radius: var(--radius-xs); background: var(--surface-sunken); border: 1px solid var(--line); box-sizing: border-box; }
  .leg i.p { background: var(--cloro); border-color: transparent; }
  .leg i.m { background: transparent; border: 2px dashed var(--warn); }
  .completi { margin: 0; font-size: var(--text-md); }
  .prossimo { align-self: flex-start; max-width: 100%; }
  .breve { display: none; }
  @media (max-width: 700px) {
    /* sul telefono i turni scorrono in orizzontale, così la lista dei bambini resta vicina */
    .miei { flex-wrap: nowrap; overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: var(--space-16); margin: 0 calc(-1 * var(--space-16)); padding: 2px var(--space-16) var(--space-4); }
    .mio { flex: 0 0 200px; max-width: none; scroll-snap-align: start; }
    .esito { width: 100%; grid-template-columns: 1fr 1fr; }
    .lungo { display: none; }
    .breve { display: inline; }
    .quando { display: none; }
    .dx { max-width: none; }
  }
</style>
