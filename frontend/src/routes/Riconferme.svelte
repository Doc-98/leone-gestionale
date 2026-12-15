<script lang="ts">
  import BarraPagina from '../components/BarraPagina.svelte';
  import BarraSelezione from '../components/BarraSelezione.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Icona from '../components/Icona.svelte';
  import MenuAltro from '../components/MenuAltro.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import PannelloLaterale from '../components/PannelloLaterale.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import AnteprimaRiconferme from '../components/campagne/AnteprimaRiconferme.svelte';
  import FoglioAnnullaRichiesta from '../components/campagne/FoglioAnnullaRichiesta.svelte';
  import FoglioAvvisata from '../components/campagne/FoglioAvvisata.svelte';
  import FoglioCambiaCorso from '../components/campagne/FoglioCambiaCorso.svelte';
  import FoglioInvio from '../components/campagne/FoglioInvio.svelte';
  import FoglioRinuncia from '../components/campagne/FoglioRinuncia.svelte';
  import FoglioNota from '../components/campagne/FoglioNota.svelte';
  import FoglioRientra from '../components/campagne/FoglioRientra.svelte';
  import FoglioRipristina from '../components/campagne/FoglioRipristina.svelte';
  import FoglioRisposta from '../components/campagne/FoglioRisposta.svelte';
  import FoglioTardiva from '../components/campagne/FoglioTardiva.svelte';
  import PannelloRichiesta from '../components/campagne/PannelloRichiesta.svelte';
  import {
    api, messaggioErrore, type Campagna, type EsitoInvio, type RichiestaCampagna, type RigaRichiesta, type TestoCampagna,
  } from '../lib/api';
  import {
    CODE, contaCode, ETICHETTE_STATO, giornoScadenza, gruppiPerScadenza, haPosto, indirizzoRiconferme, inCoda, leggiIndirizzoCampagne, scadenza, scadenzaAgenda, sottoRiga, turnoBreve,
    type Coda, type RigaCoda,
  } from '../lib/campagne';
  import { iso } from '../lib/date';
  import { indirizzoGraduatoria } from '../lib/graduatoria';
  import type { VoceMenu } from '../lib/menu';
  import type { MessaggioPagina } from '../lib/messaggio';
  import { quanti } from '../lib/plurali';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Le riconferme di una campagna (ADR 0026, mockup «2B»): pagina figlia di «Campagne» (`#/campagne/<id>/riconferme`).
   * Riquadri-filtro per coda, elenco per gruppi di scadenza, pannello della richiesta a destra (sotto i 1024 px in un foglio),
   * selezione multipla per inviare o segnare avvisate. Con `?prepara=1` al posto dell'elenco c'è l'anteprima da cui si
   * preparano le riconferme. Le azioni di una riga dipendono dallo stato e dalla campagna aperta; le secondarie, nel «⋯»
   * del pannello, dipendono da `azioni.*` della richiesta.
   */
  const oggi = iso(new Date());
  let indirizzo = $state(leggiIndirizzoCampagne(location.hash));

  let campagna = $state<Campagna | null>(null);
  let righe = $state<RigaRichiesta[]>([]);
  let dettaglio = $state<RichiestaCampagna | null>(null);
  let caricato = $state(false);
  let msg = $state<MessaggioPagina | null>(null);
  let selezionate = $state<Set<string>>(new Set());
  let testi = $state<TestoCampagna | null>(null);
  type FoglioAperto =
    | { tipo: 'risposta'; richiesta: RichiestaCampagna; inizio: 'CONFERMA' | 'RINUNCIA' }
    | { tipo: 'invio'; righe: RigaRichiesta[] }
    | { tipo: 'avvisata'; righe: RigaRichiesta[] }
    | { tipo: 'cambia' | 'ripristina' | 'annulla' | 'nota' | 'rientra' | 'rinuncia'; richiesta: RichiestaCampagna }
    | { tipo: 'tardiva' };
  let foglio = $state<FoglioAperto | null>(null);

  const puoIscrizioni = $derived(sessione.puo('ISCRIZIONI'));
  const aperta = $derived(campagna?.stato === 'APERTA');
  const puoAgire = $derived(aperta && puoIscrizioni);

  let ultima = 0;
  async function carica() {
    const id = indirizzo.id;
    if (!id) return;
    const n = ++ultima;
    try {
      const [c, r] = await Promise.all([api.campagna(id), api.richiesteCampagna(id, { tipo: 'RICONFERMA', corso: indirizzo.corso ?? undefined })]);
      if (n !== ultima) return;
      campagna = c;
      righe = Array.isArray(r) ? r : [];
      if (msg?.dove === 'pagina' && msg.tipo === 'err') msg = null;
    } catch (e) {
      if (n !== ultima) return;
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare le riconferme.') };
    } finally {
      if (n === ultima) caricato = true;
    }
  }
  $effect(() => {
    void indirizzo.id;
    void indirizzo.corso;
    void carica();
  });

  // la richiesta aperta nel pannello
  let ultimaDettaglio = 0;
  async function caricaDettaglio() {
    const id = indirizzo.richiesta;
    const n = ++ultimaDettaglio;
    if (!id) return void (dettaglio = null);
    try {
      const d = await api.richiesta(id);
      if (n === ultimaDettaglio) dettaglio = d;
    } catch (e) {
      if (n === ultimaDettaglio) {
        dettaglio = null;
        msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco ad aprire la richiesta.') };
      }
    }
  }
  $effect(() => {
    void indirizzo.richiesta;
    void caricaDettaglio();
  });

  const conti = $derived(contaCode(righe as RigaCoda[], oggi));
  const codaAttiva = $derived<Coda>(indirizzo.coda ?? (conti.aspettano > 0 ? 'aspettano' : conti.daInviare > 0 ? 'daInviare' : 'tutte'));
  $effect(() => {
    void codaAttiva;
    selezionate = new Set();
  });

  const NOME_CODA: Record<Coda, string> = {
    tutte: 'Tutte le riconferme', daInviare: 'Da inviare', daChiamare: 'Da chiamare', aspettano: 'Aspettano risposta', scadute: 'Scadute', confermate: 'Confermate',
  };
  const filtrate = $derived(righe.filter((r) => inCoda(r, codaAttiva, oggi)));
  const conScadenza = $derived(codaAttiva === 'aspettano' || codaAttiva === 'scadute');
  const gruppi = $derived.by(() => {
    if (conScadenza) return gruppiPerScadenza(filtrate, oggi);
    const ordinate = [...filtrate].sort((a, b) => a.cognome.localeCompare(b.cognome, 'it') || a.nome.localeCompare(b.nome, 'it'));
    return ordinate.length ? [{ chiave: 'tutte', titolo: '', righe: ordinate }] : [];
  });
  const selezionabile = $derived(codaAttiva === 'daInviare' || codaAttiva === 'daChiamare');
  const vuoti: Record<Coda, string> = {
    tutte: 'Nessuna riconferma in questa campagna.', daInviare: 'Nessuna riconferma da inviare.', daChiamare: 'Nessuna famiglia da chiamare.',
    aspettano: 'Nessuna famiglia aspetta una risposta.', scadute: 'Nessuna proposta scaduta.', confermate: 'Nessuna riconferma confermata.',
  };

  const hash = (opz: { coda?: Coda | null; corso?: string | null; richiesta?: string | null } = {}) =>
    indirizzoRiconferme(campagna?.id ?? indirizzo.id ?? '', {
      coda: opz.coda === undefined ? (indirizzo.coda ?? undefined) : (opz.coda ?? undefined),
      corso: opz.corso === undefined ? (indirizzo.corso ?? undefined) : (opz.corso ?? undefined),
      richiesta: opz.richiesta === undefined ? (indirizzo.richiesta ?? undefined) : (opz.richiesta ?? undefined),
    });
  const vai = (h: string) => { location.hash = h; indirizzo = leggiIndirizzoCampagne(h); };
  const apriPannello = (id: string) => vai(hash({ richiesta: id }));
  const chiudiPannello = () => vai(hash({ richiesta: null }));

  async function ricarica() {
    await Promise.all([carica(), caricaDettaglio()]);
  }
  function fatto(testo: string, tipo: 'ok' | 'avviso' = 'ok') {
    foglio = null;
    msg = { dove: 'pagina', tipo, testo };
    void ricarica();
  }

  // ── azioni ──
  async function apriRisposta(r: RigaRichiesta, inizio: 'CONFERMA' | 'RINUNCIA' = 'CONFERMA') {
    msg = null;
    try {
      foglio = { tipo: 'risposta', richiesta: await api.richiesta(r.id), inizio };
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e) };
    }
  }
  async function apriInvio(daInviare: RigaRichiesta[]) {
    msg = null;
    if (!testi) testi = await api.impostazioniCampagne().then((i) => i.testi.riconferma).catch(() => null);
    foglio = { tipo: 'invio', righe: daInviare };
  }
  const scelte = $derived(righe.filter((r) => selezionate.has(r.id)));
  function esitoInvio(e: EsitoInvio, modo: 'EMAIL' | 'A_VOCE') {
    const parti: string[] = [];
    if (e.inviate) parti.push(`${quanti(e.inviate, 'email inviata', 'email inviate')}.`);
    if (e.aVoce) parti.push(`${quanti(e.aVoce, 'famiglia avvisata', 'famiglie avvisate')} a voce.`);
    if (!parti.length && modo === 'EMAIL') parti.push('Nessuna email è partita.');
    selezionate = new Set();
    if (e.daChiamare.length) {
      parti.push(`Da chiamare: ${e.daChiamare.map((d) => d.nome).join(', ')}.`);
      fatto(parti.join('\n'), 'avviso');
    } else fatto(parti.join(' '));
  }
  async function segnaScaduta(r: RichiestaCampagna) {
    try {
      await api.segnaScaduta(r.id);
      fatto(`La proposta di ${r.nome} ${r.cognome} è segnata come scaduta.`);
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e) };
    }
  }

  const come = (r: RichiestaCampagna): RigaRichiesta => r;
  const vociPannello = $derived.by((): VoceMenu[] => {
    const d = dettaglio;
    if (!d) return [];
    const a = d.azioni;
    const v: VoceMenu[] = [];
    if (a.avvisata) v.push({ testo: 'Segna avvisata…', icona: 'telefono', onclick: () => (foglio = { tipo: 'avvisata', righe: [come(d)] }) });
    if (a.cambiaCorso) v.push({ testo: 'Cambia il corso…', icona: 'matita', onclick: () => (foglio = { tipo: 'cambia', richiesta: d }) });
    if (a.ripristina) v.push({ testo: 'Ripristina…', icona: 'annulla', onclick: () => (foglio = { tipo: 'ripristina', richiesta: d }) });
    if (a.rientraNuova) v.push({ testo: 'Rientra tra le richieste nuove…', icona: 'persone', onclick: () => (foglio = { tipo: 'rientra', richiesta: d }) });
    if (a.segnaScaduta) v.push({ testo: 'Segna scaduta', icona: 'storico', elimina: 'Segna scaduta?', onclick: () => segnaScaduta(d) });
    if (a.rinunciaConRimborso) v.push({ testo: 'Rinuncia con rimborso…', icona: 'borsellino', rossa: true, onclick: () => (foglio = { tipo: 'rinuncia', richiesta: d }) });
    if (a.annulla) v.push({ testo: 'Annulla la richiesta…', icona: 'cestino', rossa: true, onclick: () => (foglio = { tipo: 'annulla', richiesta: d }) });
    return v;
  });

  const vociPagina = $derived.by((): VoceMenu[] => (puoAgire ? [{ testo: 'Aggiungi una riconferma tardiva…', icona: 'piu', onclick: () => (foglio = { tipo: 'tardiva' }) }] : []));

  function alterna(id: string) {
    const s = new Set(selezionate);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    selezionate = s;
  }
  const tutteScelte = (rs: RigaRichiesta[]) => rs.length > 0 && rs.every((r) => selezionate.has(r.id));
  function alternaGruppo(rs: RigaRichiesta[]) {
    const s = new Set(selezionate);
    if (tutteScelte(rs)) rs.forEach((r) => s.delete(r.id));
    else rs.forEach((r) => s.add(r.id));
    selezionate = s;
  }

  /** La scadenza nella riga: la data, o «scaduta da N giorni» (con la scadenza automatica spenta restano proposte oltre la data). */
  function testoScadenza(r: RigaRichiesta): string {
    if (!r.scadeIl || r.stato === 'ISCRITTA' || r.stato === 'ACCETTATA' || r.stato === 'DA_PROPORRE') return '';
    if (r.scadeIl < oggi) return scadenza(r.scadeIl, oggi)?.testo ?? '';
    return scadenzaAgenda(r.scadeIl);
  }
  const mostraStato = (r: RigaRichiesta) => codaAttiva === 'tutte' || codaAttiva === 'confermate' || (codaAttiva === 'scadute' && r.stato === 'PROPOSTA');

  const nomeCampagna = $derived(campagna?.nome ?? '');
  const note = $derived({
    daInviare: conti.daChiamare ? `${conti.daChiamare} senza email` : 'proposte non partite',
    daChiamare: 'senza email',
    aspettano: conti.prossimaScadenza ? `${conti.allaProssima} scadono ${giornoScadenza(conti.prossimaScadenza, oggi)}` : 'nessuna scadenza',
    scadute: 'ripristinabili',
    confermate: `${conti.iscritte} già iscritte`,
  } as Record<string, string>);
  const TILE: Coda[] = ['daInviare', 'daChiamare', 'aspettano', 'scadute', 'confermate'];
  const preparaAperto = $derived(indirizzo.prepara && !!campagna);
</script>

{#snippet corsoBarra()}
  {#if campagna && campagna.corsi.length > 1}
    <select class="inp scelta-corso" aria-label="Corso" value={indirizzo.corso ?? ''} onchange={(e) => vai(hash({ corso: e.currentTarget.value || null, richiesta: null }))}>
      <option value="">Tutti i corsi</option>
      {#each campagna.corsi as c (c.corsoId)}<option value={c.corsoId}>{c.nome}</option>{/each}
    </select>
  {/if}
{/snippet}
{#snippet azioniBarra()}
  {#if vociPagina.length}<MenuAltro voci={vociPagina} etichetta="Altre azioni delle riconferme" />{/if}
{/snippet}

{#snippet pannello()}
  {#if dettaglio}
    <PannelloRichiesta richiesta={dettaglio} voci={vociPannello} nota={() => (foglio = { tipo: 'nota', richiesta: dettaglio! })}
      rispondi={() => apriRisposta(dettaglio!)} iscrivi={() => apriRisposta(dettaglio!)} />
  {:else}
    <StatoVuoto caricamento />
  {/if}
{/snippet}

<section class="pagina">
  <BarraPagina titolo={preparaAperto ? 'Prepara le riconferme' : 'Riconferme'} sopra={nomeCampagna} periodo={corsoBarra} azioni={azioniBarra}
    indietro={{ etichetta: `Torna a ${nomeCampagna || 'la campagna'}`, href: `#/campagne/${indirizzo.id}` }} />

  {#if msg}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} righeNormali={msg.tipo === 'avviso' ? 1 : 0} />{/if}

  {#if !caricato}
    <div class="card"><StatoVuoto caricamento /></div>
  {:else if !campagna}
    <div class="card"><StatoVuoto testo="Campagna non trovata." /></div>
  {:else if preparaAperto}
    <AnteprimaRiconferme {campagna} segnala={(testo) => (msg = { dove: 'pagina', tipo: 'err', testo })} preparate={(e) => {
      msg = { dove: 'pagina', tipo: e.saltate.length ? 'avviso' : 'ok', testo: `${quanti(e.preparate, 'riconferma preparata', 'riconferme preparate')}.${e.saltate.length ? `\n${quanti(e.saltate.length, 'saltata', 'saltate')}.` : ''}` };
      vai(indirizzoRiconferme(campagna!.id, { coda: 'daInviare' }));
      void carica();
    }} />
  {:else}
    <div class="colonne-p">
      <div class="princ">
        <div class="riep cinque" role="group" aria-label="Filtra per stato">
          {#each TILE as t (t)}
            <button type="button" class="tile" class:scelto={codaAttiva === t} aria-pressed={codaAttiva === t} onclick={() => vai(hash({ coda: t, richiesta: null }))}>
              <span class="lbl">{NOME_CODA[t]}</span><span class="v">{conti[t]}</span><span class="n">{note[t]}</span>
            </button>
          {/each}
        </div>

        {#if selezionabile && scelte.length}
          <BarraSelezione etichetta="Azioni sulle riconferme scelte" conto={quanti(scelte.length, 'selezionata', 'selezionate')} ondeseleziona={() => (selezionate = new Set())}>
            {#if puoAgire}
              <button type="button" class="b-chiaro" onclick={() => apriInvio(scelte)}>Invia {quanti(scelte.length, 'riconferma', 'riconferme')}…</button>
              <button type="button" class="b-chiaro" onclick={() => (foglio = { tipo: 'avvisata', righe: scelte })}>Segna avvisate…</button>
            {/if}
          </BarraSelezione>
        {/if}

        <section class="card elenco" aria-label={NOME_CODA[codaAttiva]}>
          <div class="testa"><h2>{NOME_CODA[codaAttiva]} · {filtrate.length}{conScadenza ? ' · in ordine di scadenza' : ''}</h2></div>
          {#each gruppi as g (g.chiave)}
            {#if g.titolo}<div class="lbl gruppo-t">{g.titolo} · {g.righe.length}</div>
            {:else if selezionabile && puoAgire}<div class="gruppo-t sel-tutte">
              <label class="casella"><input type="checkbox" checked={tutteScelte(g.righe)} onchange={() => alternaGruppo(g.righe)} aria-label="Seleziona tutte le riconferme dell'elenco" /><span class="quadro" aria-hidden="true"></span></label>
              <span class="muted small">Seleziona tutte</span></div>{/if}
            <ul class="righe">
              {#each g.righe as r (r.id)}
                {@const sc = testoScadenza(r)}
                <li class="riga" class:aperta={r.id === indirizzo.richiesta}>
                  {#if selezionabile && puoAgire}
                    <label class="casella"><input type="checkbox" checked={selezionate.has(r.id)} onchange={() => alterna(r.id)} aria-label="Seleziona {r.nome} {r.cognome}" /><span class="quadro" aria-hidden="true"></span></label>
                  {/if}
                  <button type="button" class="chi" aria-label="Apri la riconferma di {r.nome} {r.cognome}" aria-current={r.id === indirizzo.richiesta ? 'true' : undefined} onclick={() => apriPannello(r.id)}>
                    <span class="nome-r"><b>{r.nome} {r.cognome}</b>{#if r.tardiva}<span class="tag t-altro">Tardiva</span>{/if}{#if mostraStato(r)}<span class="pill" class:cloro={r.stato === 'ACCETTATA' || r.stato === 'ISCRITTA'}>{ETICHETTE_STATO[r.stato]}</span>{/if}</span>
                    <span class="muted small sotto">{sottoRiga(r)}</span>
                  </button>
                  {#if sc}<span class="scad m small" class:oltre={r.scadeIl != null && r.scadeIl < oggi}>{sc}</span>{/if}
                  {#if puoAgire && r.stato !== 'ISCRITTA' && r.stato !== 'ANNULLATA' && r.stato !== 'RINUNCIATA'}
                    <div class="az">
                      {#if r.stato === 'PROPOSTA' && r.turno && haPosto(r.turno)}<button type="button" class="btn btn-sm btn-secondary" aria-label="Conferma e iscrivi {r.nome} {r.cognome} a {turnoBreve(r.turno)}" onclick={() => apriRisposta(r)}>Conferma e iscrivi…</button>{/if}
                      {#if r.stato === 'ACCETTATA'}<button type="button" class="btn btn-sm btn-secondary" aria-label="Iscrivi {r.nome} {r.cognome}" onclick={() => apriRisposta(r)}>Iscrivi…</button>
                      {:else}<button type="button" class="btn btn-sm btn-secondary" aria-label="Altra risposta di {r.nome} {r.cognome}" onclick={() => apriRisposta(r)}>Altra risposta…</button>{/if}
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
          {:else}
            <StatoVuoto testo={vuoti[codaAttiva]} />
          {/each}
        </section>
      </div>

      {#if schermo.larga && indirizzo.richiesta}
        <aside class="lato-p">
          <PannelloLaterale titolo={dettaglio ? `${dettaglio.nome} ${dettaglio.cognome}` : 'Richiesta'} chiudi={chiudiPannello}>
            {@render pannello()}
          </PannelloLaterale>
        </aside>
      {/if}
    </div>
  {/if}
</section>

{#if !schermo.larga && indirizzo.richiesta && !foglio && campagna}
  <Foglio titolo={dettaglio ? `${dettaglio.nome} ${dettaglio.cognome}` : 'Richiesta'} chiudi={chiudiPannello}>
    {@render pannello()}
  </Foglio>
{/if}

{#if campagna}
  {#if foglio?.tipo === 'risposta'}
    <FoglioRisposta richiesta={foglio.richiesta} inizio={foglio.inizio} acconto={campagna.acconto ? { importo: campagna.accontoImporto ?? null } : false} chiudi={() => (foglio = null)} fatto={(_, testo) => fatto(testo)} />
  {:else if foglio?.tipo === 'invio'}
    <FoglioInvio {campagna} richieste={foglio.righe} testo={testi} chiudi={() => (foglio = null)} fatto={esitoInvio} />
  {:else if foglio?.tipo === 'avvisata'}
    <FoglioAvvisata {campagna} richieste={foglio.righe} chiudi={() => (foglio = null)}
      fatto={(e, n) => { selezionate = new Set(); if (e?.daChiamare.length) fatto(`${quanti(n - e.daChiamare.length, 'famiglia avvisata', 'famiglie avvisate')}.\nDa chiamare: ${e.daChiamare.map((d) => d.nome).join(', ')}.`, 'avviso'); else fatto(`${quanti(n, 'famiglia avvisata', 'famiglie avvisate')}.`); }} />
  {:else if foglio?.tipo === 'cambia'}
    <FoglioCambiaCorso {campagna} richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(r) => fatto(`Corso di ${r.nome} ${r.cognome} cambiato in ${r.corso}.`)} />
  {:else if foglio?.tipo === 'ripristina'}
    <FoglioRipristina richiesta={foglio.richiesta} giorni={campagna.durataRiconferma} chiudi={() => (foglio = null)} fatto={(r) => fatto(`Proposta di ${r.nome} ${r.cognome} ripristinata.`)} />
  {:else if foglio?.tipo === 'annulla'}
    <FoglioAnnullaRichiesta richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(r) => fatto(`Richiesta di ${r.nome} ${r.cognome} annullata.`)} />
  {:else if foglio?.tipo === 'rientra'}
    <FoglioRientra richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(nuova) => {
      foglio = null;
      // la nuova richiesta si apre nella graduatoria del suo corso, con il pannello aperto
      location.hash = indirizzoGraduatoria(campagna!.id, { corso: nuova.corsoId, richiesta: nuova.id });
    }} />
  {:else if foglio?.tipo === 'rinuncia'}
    <FoglioRinuncia richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(_, testo) => fatto(testo)} />
  {:else if foglio?.tipo === 'nota'}
    <FoglioNota richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={() => fatto('Nota aggiunta.')} />
  {:else if foglio?.tipo === 'tardiva'}
    <FoglioTardiva {campagna} chiudi={() => (foglio = null)} fatto={() => fatto('Riconferma tardiva aggiunta.')} />
  {/if}
{/if}

<svelte:window onhashchange={() => (indirizzo = leggiIndirizzoCampagne(location.hash))} />

<style>
  .pagina { display: flex; flex-direction: column; gap: var(--space-16); }
  .scelta-corso { height: 40px; width: 200px; max-width: 100%; appearance: auto; }
  .elenco { overflow: hidden; }
  .testa { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-12) var(--space-16); min-height: 56px; border-bottom: 1px solid var(--line-soft); }
  .testa h2 { margin: 0; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 800; }
  .gruppo-t { padding: var(--space-10) var(--space-16) var(--space-4); }
  .sel-tutte { display: flex; align-items: center; gap: var(--space-8); padding-bottom: 0; }
  .righe { list-style: none; margin: 0; padding: 0; }
  .riga { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-6) var(--space-12); padding: var(--space-6) var(--space-16); min-height: 60px; border-top: 1px solid var(--line-soft); }
  .riga.aperta { background: var(--cloro-soft); }
  .chi { display: flex; flex-direction: column; flex: 1 1 260px; min-width: 0; padding: var(--space-6) 0; border: none; background: none; font: inherit; color: var(--ink); text-align: left; cursor: pointer; min-height: 44px; justify-content: center; }
  .nome-r { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-6); }
  .sotto { overflow-wrap: anywhere; }
  .scad { white-space: nowrap; color: var(--muted); }
  .scad.oltre { color: var(--warn); }
  .az { display: flex; flex-wrap: wrap; gap: var(--space-6); }
  @media (max-width: 639px) {
    .az { width: 100%; }
    .az :global(.btn) { flex: 1 1 auto; }
    .scelta-corso { width: 100%; }
  }
</style>
