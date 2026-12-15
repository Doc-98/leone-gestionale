<script lang="ts">
  import { untrack } from 'svelte';
  import Conferma from '../Conferma.svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import {
    api, ErroreApi, eTurnoPieno, messaggioErrore, type AbbonamentoProposto, type CanaleCampagna, type IscrizioneDaRichiesta, type RichiestaCampagna, type RifiutoTurno, type TurnoBreve,
  } from '../../lib/api';
  import { haPosto, testoPeriodo, testoPosti, testoRate } from '../../lib/campagne';
  import { dataAgenda, iso, turnoSettimanale } from '../../lib/date';
  import { euro, euroColonna, importoNonValido, numeroDa, perCampo } from '../../lib/numeri';
  import { sessione } from '../../lib/sessione.svelte';

  /**
   * La risposta di una famiglia, registrata dalla segreteria (ADR 0026, variante 2A). Segmentato Conferma | Rinuncia.
   * Conferma: il turno (uno per ogni volta a settimana), il canale, il giorno in cui ha risposto, la nota e l'abbonamento
   * proposto (con l'importo in proporzione al periodo). «Conferma e iscrivi» iscrive subito; «Conferma, turno da assegnare»
   * registra solo la conferma. Un turno pieno cambia il pulsante in «Conferma e iscrivi in soprannumero…» (due tocchi).
   * Una richiesta ACCETTATA ha già la conferma: il foglio serve a iscriverla (o a registrare la rinuncia).
   * Una SCADUTA si chiude con una risposta data entro la scadenza.
   * Una richiesta NUOVA con la proposta aperta ha un terzo segmento, «Rifiuta il turno» (ADR 0026, 6a): non è la rinuncia alla
   * domanda. Il testo sotto dice cosa succede secondo `rifiutoTurno` della campagna: resta in graduatoria (fuori da quel turno)
   * oppure esce.
   */
  let { richiesta, inizio = 'CONFERMA', rifiutoTurno = 'RESTA', acconto = false, turnoIniziale, chiudi, fatto }: {
    richiesta: RichiestaCampagna;
    /** il turno già segnato quando si apre (dalla griglia di assegnazione: «Assegna» su un turno); se non è tra quelli validi si ignora */
    turnoIniziale?: string;
    inizio?: 'CONFERMA' | 'RINUNCIA' | 'RIFIUTA_TURNO';
    /** l'impostazione della campagna: cosa succede a chi rifiuta il turno */
    rifiutoTurno?: RifiutoTurno;
    /** con l'acconto (impostazione della campagna) conferma = abbonamento obbligatorio, con la prima rata pagata entro la scadenza; `null`/assente: si conferma senza pagare */
    acconto?: boolean | { importo: number | null };
    chiudi: () => void;
    fatto: (r: RichiestaCampagna, testo: string) => void;
  } = $props();

  const oggi = iso(new Date());
  // lo stato di partenza della richiesta decide che foglio è: si legge una volta sola
  const r0 = untrack(() => richiesta);
  const accettata = r0.stato === 'ACCETTATA';
  const puoRifiutare = r0.tipo === 'NUOVA' && r0.stato === 'PROPOSTA';
  const scaduta = r0.stato === 'SCADUTA';
  const ultimoGiorno = scaduta && r0.scadeIl && r0.scadeIl.slice(0, 10) < oggi ? r0.scadeIl.slice(0, 10) : oggi;
  /** Con l'acconto la conferma crea l'abbonamento: non si può non vendere. */
  const acc0 = untrack(() => acconto);
  const conAcconto = !!acc0;
  const importoAcconto = typeof acc0 === 'object' && acc0 ? acc0.importo : null;
  /** Fino a quando va pagato: la scadenza della proposta, o oggi se è già passata. */
  const entroAcconto = r0.scadeIl && r0.scadeIl.slice(0, 10) >= oggi ? r0.scadeIl.slice(0, 10) : oggi;
  /** Una richiesta già iscritta (o con l'abbonamento dell'acconto) rinuncia con il rimborso, da un altro foglio: qui il segmento «Rinuncia» non c'è. */
  const rinunciaAltrove = !!r0.azioni?.rinunciaConRimborso;
  const puoCambiare = $derived(sessione.puo('SCONTI'));

  let esito = $state<'CONFERMA' | 'RINUNCIA' | 'RIFIUTA_TURNO'>(untrack(() => (inizio === 'RIFIUTA_TURNO' && !puoRifiutare ? 'CONFERMA' : inizio === 'RINUNCIA' && rinunciaAltrove ? 'CONFERMA' : inizio)));
  let canale = $state<CanaleCampagna>('TELEFONO');
  let giorno = $state(ultimoGiorno);
  let nota = $state('');

  let dati = $state<IscrizioneDaRichiesta | null>(null);
  let erroreCarica = $state('');
  let scelti = $state<string[]>([]);
  let tuttiITurni = $state(false);
  let offertaId = $state('');
  let proposta = $state<AbbonamentoProposto | null>(null);
  let vendi = $state(true);
  let cambiaImporto = $state(false);
  let importo = $state('');
  let motivoImporto = $state('');
  let avviso = $state('');
  let erroreAzione = $state('');

  const volte = $derived(dati?.volte ?? 1);
  const turni = $derived(dati?.turni ?? []);

  async function carica(offerta?: string) {
    try {
      const d = await api.iscrizioneDaRichiesta(richiesta.id, offerta);
      const primo = !dati;
      dati = d;
      proposta = d.abbonamento.proposta;
      if (proposta) offertaId = proposta.offertaId;
      if (primo) {
        // il turno proposto, se c'è ancora; altrimenti quelli con lo stesso giorno e orario
        const proposti = richiesta.proposta?.turni.map((t) => t.lezioneId) ?? [];
        const dallaProposta = d.turni.filter((t) => proposti.includes(t.lezioneId)).map((t) => t.lezioneId);
        const base = (dallaProposta.length ? dallaProposta : d.turni.filter((t) => t.stessoOrario).map((t) => t.lezioneId));
        const segnato = turnoIniziale && d.turni.some((t) => t.lezioneId === turnoIniziale) ? [turnoIniziale] : [];
        scelti = [...segnato, ...base.filter((id) => id !== turnoIniziale)].slice(0, d.volte);
      } else {
        scelti = scelti.filter((id) => d.turni.some((t) => t.lezioneId === id));
      }
    } catch (e) {
      erroreCarica = messaggioErrore(e, 'Non riesco a leggere i turni e l\'abbonamento.');
    }
  }
  // i dati dell'iscrizione servono solo a chi conferma
  $effect(() => {
    if (esito === 'CONFERMA' && !dati && !erroreCarica) void carica();
  });

  const visibili = $derived(tuttiITurni ? turni : turni.slice(0, 3).concat(turni.slice(3).filter((t) => scelti.includes(t.lezioneId))));
  const nascosti = $derived(turni.length - visibili.length);
  function tocca(id: string) {
    avviso = '';
    if (volte <= 1) return void (scelti = [id]);
    scelti = scelti.includes(id) ? scelti.filter((x) => x !== id) : scelti.length < volte ? [...scelti, id] : scelti;
  }
  const turniScelti = $derived(scelti.map((id) => turni.find((t) => t.lezioneId === id)).filter((t): t is TurnoBreve => !!t));
  const sceltiOk = $derived(turniScelti.length === volte);
  const serveSoprannumero = $derived(turniScelti.some((t) => !haPosto(t)));

  const importoProposto = $derived(proposta?.proposto ?? null);
  const importoFinale = $derived(cambiaImporto && importo.trim() ? numeroDa(importo) : importoProposto);
  const importoOk = $derived(!cambiaImporto || (!importoNonValido(importo) && numeroDa(importo) != null && (numeroDa(importo) === importoProposto || motivoImporto.trim().length > 0)));
  const vende = $derived(!!proposta && (vendi || conAcconto));
  const giornoOk = $derived(!!giorno && giorno <= ultimoGiorno);
  const notaOk = $derived(nota.length <= 300);

  function abbonamento() {
    if (!vende || !proposta) return null;
    const diverso = cambiaImporto && numeroDa(importo) != null && numeroDa(importo) !== proposta.proposto;
    return { offertaId: proposta.offertaId, volteASettimana: proposta.volte, ...(diverso ? { importo: numeroDa(importo), motivoImporto: motivoImporto.trim() } : {}) };
  }

  /** Un 409 del server: turno pieno (si ricarica l'elenco e lo si dice) o proposta scaduta. */
  async function gestisci(e: unknown): Promise<false> {
    if (eTurnoPieno(e)) {
      await carica(offertaId || undefined);
      avviso = 'Il turno si è appena riempito: scegli un altro turno o iscrivi in soprannumero.';
      return false;
    }
    if (e instanceof ErroreApi && e.status === 409 && e.codice === 'SCADUTA') {
      avviso = e.message;
      return false;
    }
    throw e;
  }

  const risposta = () => ({ esito: 'CONFERMA' as const, canale, giorno, nota: nota.trim() || null, turni: scelti, stessoTurno: null });

  async function iscrivi(soprannumero: boolean) {
    avviso = '';
    erroreAzione = '';
    try {
      const iscr = { turni: scelti, ...(soprannumero ? { soprannumero: true } : {}), abbonamento: abbonamento() };
      const r = accettata
        ? await api.iscriviRichiesta(richiesta.id, iscr)
        : await api.rispondi(richiesta.id, { ...risposta(), iscrivi: iscr });
      fatto(r, `${richiesta.nome} ${richiesta.cognome} è iscritta${soprannumero ? ' in soprannumero' : ''}.`);
    } catch (e) {
      return gestisci(e);
    }
  }

  async function soloConferma() {
    avviso = '';
    erroreAzione = '';
    try {
      fatto(await api.rispondi(richiesta.id, { ...risposta(), iscrivi: null, ...(conAcconto ? { abbonamento: abbonamento() } : {}) }), `Conferma di ${richiesta.nome} ${richiesta.cognome} registrata: turno da assegnare.`);
    } catch (e) {
      try { await gestisci(e); } catch (x) { erroreAzione = messaggioErrore(x); }
    }
  }

  async function rinuncia() {
    avviso = '';
    try {
      const r = await api.rispondi(richiesta.id, { esito: 'RINUNCIA', canale, giorno, nota: nota.trim() || null, turni: null, stessoTurno: null, iscrivi: null });
      fatto(r, `Rinuncia di ${richiesta.nome} ${richiesta.cognome} registrata.`);
    } catch (e) {
      return gestisci(e);
    }
  }

  async function rifiuta() {
    avviso = '';
    try {
      const r = await api.rispondi(richiesta.id, { esito: 'RIFIUTA_TURNO', canale, giorno, nota: nota.trim() || null, turni: null, stessoTurno: null, iscrivi: null });
      fatto(r, rifiutoTurno === 'ESCE' ? `${richiesta.nome} ${richiesta.cognome} ha rifiutato il turno: la domanda esce dalla graduatoria.` : `${richiesta.nome} ${richiesta.cognome} ha rifiutato il turno: resta in graduatoria.`);
    } catch (e) {
      return gestisci(e);
    }
  }

  async function inSoprannumero() {
    try {
      await iscrivi(true);
    } catch (e) {
      erroreAzione = messaggioErrore(e);
    }
  }

  const sottotitolo = $derived([
    richiesta.tipo === 'RICONFERMA' ? 'Riconferma' : 'Richiesta nuova',
    `${richiesta.corso}${richiesta.esito ? ` (${richiesta.esito === 'PASSA' ? 'passa' : 'continua'})` : ''}`,
    richiesta.scadeIl && !accettata ? `${scaduta ? 'scaduta' : 'scade'} ${dataAgenda(richiesta.scadeIl.slice(0, 10))}` : '',
  ].filter(Boolean).join(' · '));

  const rate = $derived(proposta ? testoRate(proposta.rate) : null);
  const periodo = $derived(proposta ? testoPeriodo(proposta) : null);
  const tuttoPronto = $derived(!!dati && sceltiOk && giornoOk && notaOk && importoOk);
  const prezzo = $derived(vende && importoFinale != null ? ` · ${euro(importoFinale)}` : '');
  const titolo = $derived(`Risposta di ${richiesta.nome} ${richiesta.cognome}`);
</script>

<Foglio {titolo} {chiudi} troncaTitolo>
  <ModuloFoglio
    primario={esito === 'RINUNCIA' ? 'Registra la rinuncia' : esito === 'RIFIUTA_TURNO' ? 'Registra il rifiuto' : `${accettata ? 'Iscrivi' : 'Conferma e iscrivi'}${prezzo}`}
    senzaPrimario={esito === 'CONFERMA' && serveSoprannumero}
    pericolo={esito === 'RINUNCIA' || (esito === 'RIFIUTA_TURNO' && rifiutoTurno === 'ESCE')}
    {chiudi}
    onsalva={() => (esito === 'RINUNCIA' ? rinuncia() : esito === 'RIFIUTA_TURNO' ? rifiuta() : iscrivi(false))}
    disabilitato={esito !== 'CONFERMA' ? !giornoOk || !notaOk : !tuttoPronto}
    errore={avviso || erroreCarica || erroreAzione}
  >
    <p class="sotto-titolo muted small">{sottotitolo}</p>

    <div class="seg" style:--n={(rinunciaAltrove ? 1 : 2) + (puoRifiutare ? 1 : 0)} role="group" aria-label="Risposta">
      <button type="button" aria-pressed={esito === 'CONFERMA'} onclick={() => { esito = 'CONFERMA'; avviso = ''; }}>{accettata ? 'Iscrivi' : 'Conferma'}</button>
      {#if !rinunciaAltrove}<button type="button" aria-pressed={esito === 'RINUNCIA'} onclick={() => { esito = 'RINUNCIA'; avviso = ''; }}>Rinuncia</button>{/if}
      {#if puoRifiutare}<button type="button" aria-pressed={esito === 'RIFIUTA_TURNO'} onclick={() => { esito = 'RIFIUTA_TURNO'; avviso = ''; }}>Rifiuta il turno</button>{/if}
    </div>
    {#if esito === 'RIFIUTA_TURNO'}
      <p class="muted small nomargin" role="status">{rifiutoTurno === 'ESCE' ? 'La domanda esce dalla graduatoria.' : 'Resta in graduatoria, fuori da questo turno.'}</p>
    {/if}

    {#if esito === 'CONFERMA'}
      <fieldset class="field">
        <legend class="lbl">Turno in {richiesta.corso}{volte > 1 ? ` · scegline ${volte}` : ''}</legend>
        {#if !dati && !erroreCarica}<span class="muted small">Carico i turni…</span>{/if}
        {#if dati && !turni.length}<span class="muted small">Nessun turno del corso è valido nel periodo: conferma e assegna il turno dopo.</span>{/if}
        <div class="tessere" role="group" aria-label="Turni del corso">
          {#each visibili as t (t.lezioneId)}
            {@const on = scelti.includes(t.lezioneId)}
            <button type="button" class="tessera" class:scelto={on} aria-pressed={on} onclick={() => tocca(t.lezioneId)}>
              <span class="turno"><b>{turnoSettimanale(t.giornoSettimana, t.inizio, t.fine, true)}</b>
                <span class="muted small">{[t.stessoOrario ? 'stesso giorno e orario' : '', haPosto(t) ? (t.liberi != null ? `${t.liberi} ${t.liberi === 1 ? 'libero' : 'liberi'}` : 'senza limite') : testoPosti(t).replace(/^è /, '')].filter(Boolean).join(' · ')}</span></span>
            </button>
          {/each}
        </div>
        {#if nascosti > 0}<button type="button" class="btn btn-ghost altri" onclick={() => (tuttiITurni = true)}>Altri {nascosti} {nascosti === 1 ? 'turno' : 'turni'}</button>{/if}
      </fieldset>
    {/if}

    <div class="due">
      <label class="field"><span class="lbl">Canale</span>
        <select class="inp" bind:value={canale} aria-label="Canale della risposta">
          <option value="TELEFONO">Telefono</option>
          <option value="SPORTELLO">Sportello</option>
          <option value="EMAIL">Email</option>
          <option value="MODULO">Modulo</option>
        </select>
      </label>
      <label class="field"><span class="lbl titolo-c">Ha risposto il {#if scaduta}<Fumetto tema="il giorno della risposta">Una proposta scaduta si può chiudere solo con una risposta data entro la scadenza ({richiesta.scadeIl ? dataAgenda(richiesta.scadeIl.slice(0, 10)) : ''}).</Fumetto>{/if}</span>
        <input class="inp m" type="date" bind:value={giorno} max={ultimoGiorno} aria-label="Giorno della risposta" aria-invalid={!giornoOk} />
      </label>
    </div>

    <label class="field"><span class="lbl">Nota <span class="muted small">facoltativa</span></span>
      <textarea class="inp nota" rows="3" maxlength="300" bind:value={nota} aria-label="Nota sulla risposta"></textarea>
      <span class="muted small conta">{nota.length}/300</span>
    </label>

    {#if esito === 'CONFERMA' && dati}
      <section class="abb" aria-label="Abbonamento proposto">
        <span class="lbl">Abbonamento proposto</span>
        {#if !proposta}
          <p class="muted small nomargin">Nessuna offerta del listino per questo corso: l'abbonamento si vende dalla scheda.</p>
        {:else}
          {#if dati.abbonamento.offerte.length > 1}
            <select class="inp" bind:value={offertaId} aria-label="Offerta" onchange={() => carica(offertaId)}>
              {#each dati.abbonamento.offerte as o (o.id)}<option value={o.id}>{o.nome}</option>{/each}
            </select>
          {/if}
          <div class="riga-abb" class:spento={!vendi}>
            <span class="nome-o">{proposta.offerta}{proposta.volte ? ` · ${proposta.volte} ${proposta.volte === 1 ? 'volta' : 'volte'}` : ''}</span>
            <b class="mono">{euro(importoFinale ?? proposta.proposto)}</b>
          </div>
          {#if periodo}<span class="muted small">{periodo}</span>{/if}
          {#if rate}<span class="muted small">{rate}</span>{/if}
          {#if conAcconto}
            <span class="acconto" data-testid="acconto">Acconto {importoAcconto != null ? euroColonna(importoAcconto) : 'dalla prima rata'} entro il {dataAgenda(entroAcconto)}: senza il pagamento la proposta si annulla.</span>
          {/if}
          {#if vendi}
            {#if cambiaImporto}
              <div class="due">
                <label class="field"><span class="muted small">Importo</span><input class="inp m" inputmode="decimal" bind:value={importo} aria-label="Nuovo importo" aria-invalid={importoNonValido(importo)} /></label>
                <label class="field"><span class="muted small">Motivo</span><input class="inp" bind:value={motivoImporto} maxlength="200" aria-label="Motivo del nuovo importo" autocomplete="off" /></label>
              </div>
            {:else if puoCambiare}
              <button type="button" class="btn btn-ghost piccolo" onclick={() => { cambiaImporto = true; importo = perCampo(proposta?.proposto); }}>Cambia l'importo…</button>
            {/if}
          {/if}
          {#if !conAcconto}<button type="button" class="btn btn-ghost piccolo" aria-pressed={!vendi} onclick={() => { vendi = !vendi; if (!vendi) cambiaImporto = false; }}>{vendi ? 'Non vendere l\'abbonamento ora' : 'Vendi l\'abbonamento'}</button>{/if}
        {/if}
      </section>
    {/if}

    {#snippet sotto()}
      {#if esito === 'CONFERMA'}
        <div class="piu">
          {#if serveSoprannumero}
            <Conferma class="btn btn-primary" domanda="In soprannumero?" onclick={inSoprannumero} disabled={!tuttoPronto}>Conferma e iscrivi in soprannumero…</Conferma>
          {/if}
          {#if !accettata}
            <button type="button" class="btn btn-ghost" onclick={soloConferma} disabled={!giornoOk || !notaOk}>Conferma, turno da assegnare</button>
          {/if}
        </div>
      {/if}
    {/snippet}
  </ModuloFoglio>
</Foglio>

<style>
  .sotto-titolo { margin: 0; overflow-wrap: anywhere; }
  fieldset { border: none; padding: 0; margin: 0; min-width: 0; }
  fieldset legend { padding: 0; margin-bottom: var(--space-6); }
  .tessere { display: flex; flex-direction: column; gap: var(--space-6); }
  .tessera {
    position: relative; display: flex; align-items: center; min-height: 52px; padding: var(--space-6) 40px var(--space-6) var(--space-14);
    border: 1px solid var(--line-strong); border-radius: var(--radius-md); background: var(--surface);
    font: inherit; color: var(--ink); text-align: left; cursor: pointer; min-width: 0;
  }
  .turno { display: flex; flex-direction: column; min-width: 0; }
  .altri { align-self: flex-start; margin-top: var(--space-4); }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); white-space: nowrap; }
  .nota { min-height: 80px; resize: vertical; font: inherit; }
  .conta { text-align: right; white-space: nowrap; }
  .abb { display: flex; flex-direction: column; gap: var(--space-6); padding: var(--space-12); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .riga-abb { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-8); }
  .riga-abb.spento { opacity: 0.55; text-decoration: line-through; }
  .nome-o { font-weight: 600; min-width: 0; overflow-wrap: anywhere; }
  .piccolo { align-self: flex-start; }
  .acconto { font-size: var(--text-sm); font-weight: 600; color: var(--cloro-ink); background: var(--cloro-soft); padding: var(--space-8) var(--space-10); border-radius: var(--radius-md); }
  .piu { display: flex; flex-direction: column; align-items: stretch; gap: var(--space-8); }
  .nomargin { margin: 0; }
</style>
