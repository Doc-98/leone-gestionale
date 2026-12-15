<script lang="ts">
  import { tick } from 'svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import CardTurno from '../components/campagne/assegnazione/CardTurno.svelte';
  import FoglioBozze from '../components/campagne/assegnazione/FoglioBozze.svelte';
  import FoglioPostiCampagna from '../components/campagne/assegnazione/FoglioPostiCampagna.svelte';
  import RichiesteInOrdine from '../components/campagne/assegnazione/RichiesteInOrdine.svelte';
  import UnTurnoAllaVolta from '../components/campagne/assegnazione/UnTurnoAllaVolta.svelte';
  import FoglioInvio from '../components/campagne/FoglioInvio.svelte';
  import FoglioRisposta from '../components/campagne/FoglioRisposta.svelte';
  import PannelloRichiesta from '../components/campagne/PannelloRichiesta.svelte';
  import {
    api, eTurnoPieno, messaggioErrore, type Assegnazione, type Campagna, type EsitoInvio, type RichiestaCampagna, type RigaAssegnazione, type TestoCampagna, type TurnoAssegnazione,
  } from '../lib/api';
  import {
    daInviare, indirizzoAssegnazione, leggiIndirizzoAssegnazione, riepilogoAssegnazione, riepilogoBreve, testoDelloInvio, testoEsitoInvio, testoInvia, testoPostiSalvati, turniDopoAssegna, turniDopoTogli,
  } from '../lib/assegnazione';
  import { turnoBreve } from '../lib/campagne';
  import type { MessaggioPagina } from '../lib/messaggio';
  import { quanti } from '../lib/plurali';
  import { indirizzoScorrimento } from '../lib/scorrimentoCampagna';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * La griglia di assegnazione (ADR 0026, fase 3; mockup «4A» computer e tablet, «4C» telefono): pagina figlia di «Campagne»
   * (`#/campagne/<id>/assegnazione?corso=&richiesta=`). A sinistra le richieste in ordine, a destra i turni come card; si sceglie
   * una richiesta e poi il turno («Assegna»): il risultato è una bozza, che non iscrive e non scrive a nessuno finché non si
   * invia («Invia N proposte…»). Sotto i 768 px c'è «un turno alla volta». Niente trascinamento. Ogni scrittura risponde con
   * l'assegnazione aggiornata e la pagina usa quella: il client non fa conti. Gli avvisi li scrive il server e non bloccano; solo il
   * turno pieno chiede il soprannumero a due tocchi. Niente stampa né esportazione: l'elenco ha i nomi.
   */
  let indirizzo = $state(leggiIndirizzoAssegnazione(location.hash));
  const id = $derived(indirizzo?.id ?? '');

  let campagna = $state<Campagna | null>(null);
  let ass = $state<Assegnazione | null>(null);
  let caricato = $state(false);
  /** Un solo messaggio per pagina: `pagina`, `richieste` o `turno:<lezioneId>` (la card dove si è agito). */
  let msg = $state<MessaggioPagina | null>(null);
  type FoglioAperto =
    | { tipo: 'posti'; turno: TurnoAssegnazione }
    | { tipo: 'invio'; testo: TestoCampagna | null }
    | { tipo: 'bozze' }
    | { tipo: 'pannello'; richiesta: RichiestaCampagna }
    | { tipo: 'iscrivi'; richiesta: RichiestaCampagna; lezioneId: string };
  let foglio = $state<FoglioAperto | null>(null);
  /** Le coppie richiesta · turno che il server ha detto pieni anche se gli avvisi non lo dicevano: «Assegna» chiede il soprannumero. */
  let pieni = $state<string[]>([]);
  /** Una scrittura è in corso: «Assegna» è spento e dice «Assegno…». */
  let lavoro = $state(false);

  const corsoId = $derived(indirizzo?.corso ?? campagna?.corsi.find((c) => c.nuove > 0)?.corsoId ?? campagna?.corsi[0]?.corsoId ?? '');
  const nomeCampagna = $derived(campagna?.nome ?? '');
  const sceltaId = $derived(indirizzo?.richiesta ?? null);
  const sceltaRiga = $derived(ass?.richieste.find((r) => r.richiestaId === sceltaId) ?? null);
  const modificabile = $derived(!!ass?.modificabile);
  const fratelli = $derived(!!ass?.fratelliStessoTurno);
  const idDaInviare = $derived(ass ? daInviare(ass.richieste) : []);

  let ultimaCampagna = 0;
  async function caricaCampagna() {
    const n = ++ultimaCampagna;
    if (!id) return;
    try {
      const c = await api.campagna(id);
      if (n === ultimaCampagna) campagna = c;
    } catch (e) {
      if (n === ultimaCampagna) msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare la campagna.') };
    }
  }
  let ultimaAss = 0;
  async function caricaAssegnazione() {
    const n = ++ultimaAss;
    const c = corsoId;
    if (!id || !c) return;
    try {
      const a = await api.assegnazione(id, c);
      if (n !== ultimaAss) return;
      ass = a;
      if (msg?.dove === 'pagina' && msg.tipo === 'err') msg = null;
    } catch (e) {
      if (n !== ultimaAss) return;
      ass = null;
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare l\'assegnazione.') };
    } finally {
      if (n === ultimaAss) caricato = true;
    }
  }
  $effect(() => {
    void id;
    void caricaCampagna();
  });
  $effect(() => {
    void id;
    void corsoId;
    void caricaAssegnazione();
  });

  const vai = (h: string) => { location.hash = h; indirizzo = leggiIndirizzoAssegnazione(h); };
  const cambiaCorso = (c: string) => vai(indirizzoAssegnazione(id, { corso: c }));
  /** Sceglie la richiesta (o, ritoccandola, la lascia). */
  const scegli = (rid: string) => vai(indirizzoAssegnazione(id, { corso: corsoId, ...(rid !== sceltaId ? { richiesta: rid } : {}) }));

  /** Ogni scrittura risponde con l'assegnazione del corso: la pagina usa quella. */
  function applica(a: Assegnazione) {
    if (a.corsoId === corsoId) ass = a;
  }
  /** Il fuoco torna dove si è agito: la richiesta (Canc, «Togli la bozza») o la card del turno. */
  async function fuoco(dove: string, richiestaId?: string) {
    await tick();
    const el = dove === 'richieste' && richiestaId
      ? document.querySelector<HTMLElement>(`button[data-richiesta="${richiestaId}"]`)
      : [...document.querySelectorAll<HTMLElement>('[data-card]')].find((e) => e.dataset.card === dove);
    el?.focus({ preventScroll: true });
  }
  const chi = (r: { nome: string; cognome: string }) => `${r.nome} ${r.cognome}`;
  const chiave = (rid: string, lezioneId: string) => `${rid}|${lezioneId}`;
  const dopoPieno = (rid: string, lezioneId: string) => pieni.includes(chiave(rid, lezioneId));

  // ── assegnare e togliere ──
  async function assegna(riga: RigaAssegnazione, turno: TurnoAssegnazione) {
    const dove = `turno:${turno.lezioneId}`;
    msg = null;
    if (riga.daIscrivere) {
      // una riconferma accettata senza turno: si iscrive subito, dal foglio della risposta con il turno già segnato
      try {
        foglio = { tipo: 'iscrivi', richiesta: await api.richiesta(riga.richiestaId), lezioneId: turno.lezioneId };
      } catch (e) {
        msg = { dove, tipo: 'err', testo: messaggioErrore(e, 'Non riesco ad aprire la richiesta.') };
        await fuoco(dove);
      }
      return;
    }
    const t = turniDopoAssegna(riga, turno.lezioneId);
    if ('errore' in t) {
      msg = { dove, tipo: 'err', testo: t.errore };
      return void (await fuoco(dove));
    }
    const sopra = (riga.avvisiPerTurno?.[turno.lezioneId] ?? []).some((a) => a.tipo === 'TURNO_PIENO') || dopoPieno(riga.richiestaId, turno.lezioneId);
    lavoro = true;
    try {
      applica(await api.salvaBozza(riga.richiestaId, { turni: t.turni, ...(sopra ? { soprannumero: true } : {}) }));
      pieni = pieni.filter((k) => k !== chiave(riga.richiestaId, turno.lezioneId));
      msg = { dove, tipo: 'ok', testo: `${chi(riga)}: bozza in ${turnoBreve(turno)}${sopra ? ', in soprannumero' : ''}.` };
    } catch (e) {
      if (eTurnoPieno(e)) {
        // il turno si è riempito dopo l'ultima lettura: si torna a «Assegna in soprannumero?» e si ricarica la griglia
        pieni = [...pieni, chiave(riga.richiestaId, turno.lezioneId)];
        msg = { dove, tipo: 'avviso', testo: e.message };
        void caricaAssegnazione();
      } else msg = { dove, tipo: 'err', testo: messaggioErrore(e) };
    } finally {
      lavoro = false;
    }
    await fuoco(dove);
  }

  /** Rimuove la bozza (o un turno solo della bozza). Torna `''` se è andata bene, altrimenti il testo dell'errore. */
  async function togli(riga: RigaAssegnazione, o: { lezioneId?: string; dove: string; foglio?: boolean }): Promise<string> {
    const p = riga.proposta;
    if (!p || p.stato !== 'BOZZA') return '';
    const dove = o.foglio ? 'pagina' : o.dove;
    if (!o.foglio) msg = null;
    try {
      let a: Assegnazione;
      if (o.lezioneId) {
        const resto = turniDopoTogli(p.turni, o.lezioneId);
        // una richiesta nuova non ha bozze vuote: senza più turni la bozza sparisce
        a = resto.length === 0 && riga.tipo === 'NUOVA' ? await api.togliBozza(riga.richiestaId) : await api.salvaBozza(riga.richiestaId, { turni: resto });
      } else a = await api.togliBozza(riga.richiestaId);
      applica(a);
      const turno = o.lezioneId ? ass?.turni.find((t) => t.lezioneId === o.lezioneId) : undefined;
      msg = { dove, tipo: 'ok', testo: turno ? `${chi(riga)}: rimosso ${turnoBreve(turno)} dalla bozza.` : `Bozza di ${chi(riga)} rimossa.` };
      if (!o.foglio) await fuoco(o.dove, riga.richiestaId);
      return '';
    } catch (e) {
      const testo = messaggioErrore(e);
      if (!o.foglio) {
        msg = { dove, tipo: 'err', testo };
        await fuoco(o.dove, riga.richiestaId);
      }
      return testo;
    }
  }

  /** Esc toglie la scelta (non con un foglio aperto, un campo in uso o una conferma armata: loro hanno già preso l'Esc). */
  function esc(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented || foglio || !sceltaId) return;
    if ((e.target as HTMLElement | null)?.closest('input, select, textarea, [role=dialog]')) return;
    scegli(sceltaId);
  }

  // ── fogli ──
  async function apriRichiesta(rid: string) {
    try {
      foglio = { tipo: 'pannello', richiesta: await api.richiesta(rid) };
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco ad aprire la richiesta.') };
    }
  }
  async function apriInvio() {
    if (!ass || !idDaInviare.length) return;
    // il testo di partenza sta nelle impostazioni (permesso «Impostazioni»); con richieste di tipi diversi non si modifica
    const tipi = ass.richieste.filter((r) => idDaInviare.includes(r.richiestaId)).map((r) => r.tipo);
    const tipo = testoDelloInvio(tipi);
    let testo: TestoCampagna | null = null;
    if (tipo !== 'misto' && sessione.puo('IMPOSTAZIONI')) testo = await api.impostazioniCampagne().then((i) => i.testi[tipo === 'proposta' ? 'proposta' : 'riconferma']).catch(() => null);
    foglio = { tipo: 'invio', testo };
  }
  function esitoInvio(e: EsitoInvio, modo: 'EMAIL' | 'A_VOCE') {
    const inviate = ass?.richieste.filter((r) => idDaInviare.includes(r.richiestaId)) ?? [];
    const bambini = Object.fromEntries(ass?.richieste.map((r) => [r.richiestaId, `${r.nome} ${r.cognome}`]) ?? []);
    const esito = testoEsitoInvio(e, modo, inviate.length, testoDelloInvio(inviate.map((r) => r.tipo)), bambini);
    // nella card delle richieste (come gli altri esiti), non sopra la griglia: la pagina non si sposta
    msg = { dove: schermo.media ? 'richieste' : 'pagina', tipo: esito.tipo, testo: esito.testo };
    foglio = null;
    void Promise.all([caricaAssegnazione(), caricaCampagna()]);
  }

  const rigaDi = (rid: string) => ass?.richieste.find((r) => r.richiestaId === rid);
  const messaggioDi = (dove: string) => (msg && msg.dove === dove ? msg : null);
  /** In cima i messaggi della pagina (errori di caricamento, esito dell'invio, bozze tolte dal foglio); gli altri stanno nella card dove si è agito. */
  const inCima = $derived(msg?.dove === 'pagina' ? msg : null);
</script>

{#snippet corsoBarra()}
  <span class="corso-riga">
  {#if campagna && campagna.corsi.length > 1}
    <label class="corso-sel"><span class="lbl">Corso</span>
      <select class="inp scelta-corso" value={corsoId} onchange={(e) => cambiaCorso(e.currentTarget.value)}>
        {#each campagna.corsi as c (c.corsoId)}<option value={c.corsoId}>{c.nome}</option>{/each}
      </select>
    </label>
  {/if}
  <!-- sul tablet (come nel mockup) accanto al corso c'è la sintesi breve; sul computer la riga intera sta sotto il titolo -->
  {#if ass && schermo.media && !schermo.larga}<span class="muted small nw">{riepilogoBreve(ass.riepilogo)}</span>{/if}
  </span>
{/snippet}
{#snippet azioniBarra()}
  {#if modificabile && idDaInviare.length}
    <button type="button" class="btn btn-primary" aria-haspopup="dialog" aria-label={testoInvia(idDaInviare.length)} onclick={apriInvio}>{schermo.stretta ? `Invia ${idDaInviare.length}…` : testoInvia(idDaInviare.length)}</button>
  {/if}
{/snippet}
{#snippet infoBarra()}
  <Fumetto tema="l'assegnazione">Scegli una richiesta, poi il turno: «Assegna» ne fa una bozza, che non iscrive e non scrive a nessuno finché non invii le proposte. I posti, gli occupati e gli avvisi li calcola il programma: gli avvisi non bloccano, solo un turno pieno chiede il soprannumero. L'elenco non si stampa e non si esporta.</Fumetto>
{/snippet}
{#snippet legenda()}
  <div class="legenda" aria-label="Legenda della barra dei posti">
    <span><span class="posti" aria-hidden="true"><i class="c"></i></span>continuano</span>
    <span><span class="posti" aria-hidden="true"><i class="r"></i></span>riconferme e proposte</span>
    <span><span class="posti" aria-hidden="true"><i class="b"></i></span>bozze</span>
    <span><span class="posti" aria-hidden="true"><i></i></span>liberi</span>
    <span><span class="posti" aria-hidden="true"><i class="x"></i></span>tenuti</span>
    {#if ass?.turni.some((t) => (t.altreCampagne ?? 0) > 0)}<span><span class="posti" aria-hidden="true"><i class="a"></i></span>da altre campagne</span>{/if}
  </div>
{/snippet}

<section class="pagina">
  <BarraPagina titolo="Assegnazione" sopra={nomeCampagna} periodo={corsoBarra} azioni={azioniBarra} dopoTitolo={schermo.stretta ? undefined : infoBarra}
    indietro={{ etichetta: 'Torna alla campagna', href: `#/campagne/${id}` }} />

  {#if inCima}<MessaggioBlocco testo={inCima.testo} tipo={inCima.tipo} chiave={inCima} />{/if}

  {#if !caricato}
    <div class="card"><StatoVuoto caricamento /></div>
  {:else if !ass}
    <div class="card"><StatoVuoto testo="Assegnazione non disponibile." /></div>
  {:else if !schermo.media}
    <UnTurnoAllaVolta {ass} soprannumero={dopoPieno} postiLiberati={modificabile && campagna?.azioni.scorrimento ? indirizzoScorrimento(id, { corso: corsoId }) : null} {lavoro} messaggio={msg} assegna={assegna} cambiaPosti={(t) => (foglio = { tipo: 'posti', turno: t })} apriBozze={() => (foglio = { tipo: 'bozze' })} />
  {:else}
    <div class="sotto-titolo">
      {#if schermo.larga}<p class="muted riepilogo nw">{riepilogoAssegnazione(ass.riepilogo)}</p>{/if}
      <span class="grow"></span>
      {#if schermo.larga}{@render legenda()}{/if}
    </div>
    {#if !schermo.larga}{@render legenda()}{/if}

    <div class="corpo" data-colonne={schermo.larga ? 3 : 2}>
      <div class="a-sinistra" class:stretta={!schermo.larga}>
        <RichiesteInOrdine richieste={ass.richieste} turni={ass.turni} scelta={sceltaId} {fratelli} {modificabile} messaggio={messaggioDi('richieste')}
          scegli={scegli} apri={apriRichiesta} togli={(r) => togli(r, { dove: 'richieste' })} />
      </div>
      <div class="turni" style:--n={schermo.larga ? 3 : 2}>
        {#each ass.turni as t (t.lezioneId)}
          <CardTurno turno={t} riga={sceltaRiga} richieste={ass.richieste} {fratelli} {modificabile} postiModificabili={ass.postiModificabili}
            soprannumero={!!sceltaRiga && dopoPieno(sceltaRiga.richiestaId, t.lezioneId)} {lavoro} messaggio={messaggioDi(`turno:${t.lezioneId}`)}
            postiLiberati={modificabile && campagna?.azioni.scorrimento ? indirizzoScorrimento(id, { corso: corsoId }) : null}
            assegna={() => sceltaRiga && assegna(sceltaRiga, t)}
            togli={(rid) => { const r = rigaDi(rid); if (r) void togli(r, { lezioneId: t.lezioneId, dove: `turno:${t.lezioneId}` }); }}
            cambiaPosti={() => (foglio = { tipo: 'posti', turno: t })} />
        {:else}
          <div class="card"><StatoVuoto testo="Nessun turno valido nel periodo." /></div>
        {/each}
      </div>
    </div>
  {/if}
</section>

{#if ass}
  {#if foglio?.tipo === 'posti'}
    <FoglioPostiCampagna campagnaId={id} turno={foglio.turno} chiudi={() => (foglio = null)} fatto={(a) => {
      const t = foglio?.tipo === 'posti' ? foglio.turno : null;
      applica(a);
      if (t) {
        const ora = a.turni.find((x) => x.lezioneId === t.lezioneId);
        msg = { dove: `turno:${t.lezioneId}`, tipo: 'ok', testo: ora ? testoPostiSalvati(turnoBreve(t), ora) : `${turnoBreve(t)}: posti salvati.` };
        void fuoco(`turno:${t.lezioneId}`);
      }
    }} />
  {:else if foglio?.tipo === 'bozze'}
    <FoglioBozze richieste={ass.richieste} turni={ass.turni} {modificabile} chiudi={() => (foglio = null)} togli={(r) => togli(r, { dove: 'pagina', foglio: true })} />
  {:else if foglio?.tipo === 'invio' && campagna}
    <FoglioInvio {campagna} richieste={ass.richieste.filter((r) => idDaInviare.includes(r.richiestaId)).map((r) => ({ id: r.richiestaId, conEmail: r.conEmail, tipo: r.tipo }))}
      testo={foglio.testo} chiudi={() => (foglio = null)} fatto={esitoInvio} />
  {:else if foglio?.tipo === 'pannello'}
    <Foglio titolo={chi(foglio.richiesta)} chiudi={() => (foglio = null)}>
      <PannelloRichiesta richiesta={foglio.richiesta} voci={[]} contesto={undefined} />
    </Foglio>
  {:else if foglio?.tipo === 'iscrivi' && campagna}
    {@const l = foglio.lezioneId}
    <FoglioRisposta richiesta={foglio.richiesta} rifiutoTurno={campagna.rifiutoTurno} acconto={campagna.acconto ? { importo: campagna.accontoImporto ?? null } : false} turnoIniziale={l} chiudi={() => (foglio = null)} fatto={(r, testo) => {
      foglio = null;
      msg = { dove: `turno:${l}`, tipo: 'ok', testo };
      void caricaAssegnazione();
      void fuoco(`turno:${l}`);
    }} />
  {/if}
{/if}

<svelte:window onhashchange={() => (indirizzo = leggiIndirizzoAssegnazione(location.hash) ?? indirizzo)} onkeydown={esc} />

<style>
  /* l'elenco ha i nomi: in stampa la pagina non c'è */
  @media print { .pagina, :global(.velo), :global(.foglio) { display: none; } }
  .pagina { display: flex; flex-direction: column; gap: var(--space-16); }
  .scelta-corso { height: 44px; width: 200px; max-width: 100%; appearance: auto; }
  .corso-riga { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-8) var(--space-12); }
  .corso-sel { display: inline-flex; align-items: center; gap: var(--space-8); }
  .corso-sel .lbl { white-space: nowrap; }
  .sotto-titolo { display: flex; align-items: center; gap: var(--space-16); margin-top: calc(-1 * var(--space-8)); flex-wrap: wrap; }
  .riepilogo { margin: 0; }
  .nw { white-space: nowrap; }
  .grow { flex: 1 1 auto; }
  .legenda { display: flex; flex-wrap: wrap; gap: var(--space-4) var(--space-14); font-size: var(--text-xs); color: var(--muted); white-space: nowrap; align-items: center; }
  .legenda > span { display: inline-flex; align-items: center; gap: var(--space-6); }
  .legenda .posti { display: flex; width: 12px; height: 10px; }
  .legenda .posti i { flex: 1; border-radius: 2px; background: var(--surface-sunken); border: 1px solid var(--line); }
  .legenda .posti i.c { background: var(--fill); border-color: var(--fill); }
  .legenda .posti i.r { background: var(--cloro); border-color: var(--cloro); }
  .legenda .posti i.b { background: repeating-linear-gradient(45deg, var(--cloro) 0 2px, var(--cloro-soft) 2px 5px); border-color: var(--cloro); }
  .legenda .posti i.a { background: var(--line-strong); border-color: var(--line-strong); }
  .legenda .posti i.x { background: transparent; border-style: dashed; border-color: var(--line-strong); }

  .corpo { display: flex; gap: var(--space-16); align-items: flex-start; }
  .a-sinistra { width: 340px; flex-shrink: 0; position: sticky; top: var(--space-16); max-height: calc(100dvh - 2 * var(--space-16)); overflow-y: auto; border-radius: var(--radius-lg); }
  .a-sinistra.stretta { width: 300px; }
  /* al più `--n` colonne, ma mai card sotto i 210 px: con poco posto le colonne scendono */
  .turni { flex: 1 1 0; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(max(210px, calc((100% - (var(--n) - 1) * var(--space-12)) / var(--n))), 1fr)); gap: var(--space-12); align-items: stretch; }
</style>
