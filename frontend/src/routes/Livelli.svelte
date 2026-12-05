<script lang="ts">
  import { api, messaggioErrore, type DettaglioLivelli, type EsitoLivello, type PaginaLivelli, type BambinoLivelli } from '../lib/api';
  import { eta } from '../lib/attesa';
  import { quanti } from '../lib/plurali';
  import { conteggi, corsiDi, prossimoDaCompletare, quandoBreve, statoTurno, tuttiPassano } from '../lib/livelli';
  import { turnoSettimanale } from '../lib/date';
  import { schedaDopoTasto } from '../lib/schede';
  import { leggiPreferenza } from '../lib/preferenze';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { tick } from 'svelte';
  import Icona from '../components/Icona.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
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

  const esito = (b: BambinoLivelli, e: EsitoLivello) =>
    esegui(() => api.esitiLivello(aperto!, [{ personaId: b.personaId, esito: b.esito === e ? null : e }]));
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
                <li class:manca={vista === 'fine' && !b.esito}>
                  <span class="av" aria-hidden="true">{iniziali(b)}</span>
                  <span class="chi"><b class="nome-2r">{b.nome} {b.cognome}</b><small>{eta(b.eta)}{vista === 'fine' && !b.esito ? ' · senza esito' : ''}</small></span>
                  {#if vista === 'fine'}
                    <span class="seg esito" role="group" aria-label="Esito di {b.nome} {b.cognome}">
                      <button type="button" class="passa" aria-pressed={b.esito === 'PASSA'} disabled={lavoro} onclick={() => esito(b, 'PASSA')}><span class="lungo">Passa a {turno.successivo}</span><span class="breve">Passa</span></button>
                      <button type="button" aria-pressed={b.esito === 'CONTINUA'} disabled={lavoro} onclick={() => esito(b, 'CONTINUA')}><span class="lungo">Continua in {turno.corso}</span><span class="breve">Continua</span></button>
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
  <div class="card"><StatoVuoto caricamento /></div>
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

  .bimbi { list-style: none; margin: 0; padding: 0; }
  .bimbi li { display: flex; align-items: center; gap: var(--space-14); flex-wrap: wrap; padding: var(--space-12) var(--space-16); border-top: 1px solid var(--line); }
  .bimbi li:first-child { border-top: none; }
  .bimbi li.manca { background: var(--warn-bg); }
  .av { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--cloro-soft); color: var(--cloro-ink);
    font-size: var(--text-xs); font-weight: 700; flex-shrink: 0; }
  .chi { flex: 1 1 160px; min-width: 0; display: flex; flex-direction: column; }
  .chi small { font-size: var(--text-xs); color: var(--muted); }
  .esito { grid-template-columns: repeat(2, auto); }
  .esito button { padding: 0 var(--space-12); white-space: nowrap; }
  .esito button.passa[aria-pressed='true'] { background: var(--cloro-soft); color: var(--cloro-ink); }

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
