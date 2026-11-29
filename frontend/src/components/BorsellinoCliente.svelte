<script lang="ts">
  import ErroreCampo from './ErroreCampo.svelte';
  import Foglio from './Foglio.svelte';
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import CreditiChip from './CreditiChip.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import ModuloFoglio from './ModuloFoglio.svelte';
  import StatoVuoto from './StatoVuoto.svelte';
  import { untrack } from 'svelte';
  import { conAvvisoAggiornamento } from '../lib/scheda';
  import { api, messaggioErrore, type MetodoPagamento, type SchedaBorsellino, type StatoCreditiBraccialetto, type Utilizzo } from '../lib/api';
  import { dataBreve, dataDi, dataOra } from '../lib/date';
  import { impila } from '../lib/impila';
  import { euro, euroColonna, numeroDa, perCampo } from '../lib/numeri';
  import { crediti as nCrediti } from '../lib/plurali';
  import { ESITI_MACCHINA, tonoEsitoMacchina } from '../lib/macchine';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Il borsellino di un cliente (ADR 0018, parti 7–9): credito in euro (rimborsi, si usa per pagare, può scadere, si
   * trasferisce ai familiari) e crediti di phon e docce, che si ricaricano qui senza bisogno del braccialetto in mano.
   * Se i crediti stanno sul braccialetto (macchine non collegate, ADR 0025) la ricarica passa dal lettore (CreditiChip).
   */
  let { personaId, versione = 0, cambiato, inizio, attivo, conRiassunto = false }: {
    personaId: string; versione?: number; cambiato?: () => void | Promise<boolean | void>;
    /** Nella scheda cliente il riassunto in cima ha già credito, crediti e «Ricarica i crediti…»: qui non si ripetono. Altrove (il banco phon e docce) sì. */
    conRiassunto?: boolean;
    /** Chiamata all'inizio di ogni azione, con il nome di chi agisce: la pagina madre azzera il messaggio delle altre card, così in tutta la pagina ce n'è uno solo. */
    inizio?: (chi: string) => void;
    /** Chi ha il messaggio in questo momento (la pagina madre): se non sono io, il mio sparisce. */
    attivo?: string;
  } = $props();
  const id = untrack(() => personaId);

  let dati = $state<SchedaBorsellino | null>(null);
  let utilizzi = $state<Utilizzo[]>([]);
  let metodi = $state<MetodoPagamento[]>([]);
  let errore = $state('');
  let messaggio = $state('');
  /** Falso se l'azione è riuscita ma la scheda non si è ricaricata: il messaggio diventa un avviso. */
  let aggiornato = $state(true);
  $effect(() => {
    if (attivo && attivo !== 'borsellino') untrack(() => { messaggio = ''; if (dati) errore = ''; });
  });
  let tutti = $state(false);
  let chip = $state<StatoCreditiBraccialetto | null>(null);
  let pannelloChip = $state<ReturnType<typeof CreditiChip> | null>(null);
  api.statoCreditiBraccialetto().then((s) => (chip = s)).catch(() => {});
  const sulBraccialetto = $derived(!!chip?.sulBraccialetto);

  const puoRicaricare = $derived(sessione.puo('BORSELLINO'));
  const puoRimborsare = $derived(sessione.puo('BORSELLINO_RIMBORSI'));

  async function carica() {
    try {
      [dati, utilizzi] = await Promise.all([api.borsellino(id), api.utilizzi({ personaId: id, quanti: 10 }).catch(() => [])]);
      if (daAprire) {
        daAprire = false;
        apriRicarica();
      }
    } catch (e) {
      // un ricaricamento (dopo un'azione, o perché la pagina si aggiorna) non aggiunge errori: lo dice chi ha agito, una volta sola
      if (!dati) errore = messaggioErrore(e, 'Non riesco a caricare il borsellino.');
      return false;
    }
    return true;
  }
  $effect(() => {
    void versione;
    untrack(carica);
  });
  api.metodiPagamento().then((m) => (metodi = m.filter((x) => x.attivo))).catch(() => {});
  const perPagare = $derived(metodi.filter((m) => !m.daIncassare));
  const perRestituire = $derived(metodi.filter((m) => !m.borsellino && !m.daIncassare));

  /**
   * Fa l'azione, ricarica il borsellino e scrive il «fatto» nella card. Con `nelFoglio` un errore dell'azione risale al
   * foglio (che lo mostra e resta aperto); altrimenti sta nella card. Se l'azione è riuscita ma il ricaricamento no, lo dice la card.
   */
  async function esegui(azione: () => Promise<unknown>, fatto: string, nelFoglio = false) {
    inizio?.('borsellino');
    errore = '';
    messaggio = '';
    aggiornato = true;
    try {
      await azione();
    } catch (e) {
      if (nelFoglio) throw e;
      errore = messaggioErrore(e);
      return false;
    }
    try {
      const mio = await carica();
      const resto = await cambiato?.();
      messaggio = fatto;
      aggiornato = mio && resto !== false;
    } catch (e) {
      errore = messaggioErrore(e);
      return nelFoglio;
    }
    return true;
  }

  type Azione =
    | { tipo: 'ricarica'; importo: string; metodoId: string; paganteId: string }
    | { tipo: 'trasferisci'; a: string; importo: string }
    | { tipo: 'restituisci'; importo: string; metodoId: string }
    | { tipo: 'correggi'; saldo: 'EURO' | 'CREDITI'; quantita: string; motivo: string };
  let azione = $state<Azione | null>(null);

  /** L'importo scritto nel campo (con la virgola o col punto), 0 se è vuoto o non si capisce. */
  const importoN = (s: string) => numeroDa(s) ?? 0;
  const crediti = (imp: string) => (dati && importoN(imp) > 0 ? Math.floor(Math.round(importoN(imp) * 100) / Math.round(dati.regole.valoreCredito * 100)) : 0);
  const multiplo = (imp: string) => !!dati && Math.round(importoN(imp) * 100) % Math.round(dati.regole.valoreCredito * 100) === 0;

  /** Il salvataggio del foglio: l'errore resta nel foglio, a buon fine il foglio si chiude da sé (`azione = null`). */
  function conferma() {
    const a = azione!;
    if (a.tipo === 'ricarica')
      return esegui(() => api.ricarica(id, { paganteId: a.paganteId, importo: importoN(a.importo), metodi: [{ metodoId: a.metodoId, importo: importoN(a.importo) }] }),
        `Ricarica di ${euro(importoN(a.importo))}: ${nCrediti(crediti(a.importo))}.`, true);
    if (a.tipo === 'trasferisci')
      return esegui(() => api.trasferisci(id, a.a, importoN(a.importo)), `${euro(importoN(a.importo))} trasferiti a ${dati!.trasferibileA.find((f) => f.personaId === a.a)?.nome}.`, true);
    if (a.tipo === 'restituisci')
      return esegui(() => api.restituisci(id, importoN(a.importo), a.metodoId || null), `${euro(importoN(a.importo))} restituiti.`, true);
    return esegui(() => api.correggi(id, a.saldo, Number(a.quantita), a.motivo.trim()), 'Saldo corretto.', true);
  }

  /** Il pulsante che conferma: verbo e oggetto («Ricarica i crediti»), con l'importo dopo il «·» quando ci sta. */
  const dettaglioConferma = (a: Azione) => (a.tipo === 'correggi' || importoN(a.importo) <= 0 ? '' : euro(importoN(a.importo)));
  const verboConferma = (a: Azione) => (a.tipo === 'ricarica' ? 'Ricarica i crediti' : a.tipo === 'trasferisci' ? 'Trasferisci i crediti' : a.tipo === 'restituisci' ? 'Restituisci i crediti' : 'Correggi il saldo');
  const chiudiFoglio = () => (azione = null);

  const movimenti = $derived(tutti ? dati?.movimenti ?? [] : (dati?.movimenti ?? []).slice(0, 8));
  const segno = (n: number) => (n > 0 ? '+' : '−');

  function apriRicarica() {
    if (!dati) return;
    if (sulBraccialetto) {
      pannelloChip?.ricaricaPrimo();
      return;
    }
    azione = { tipo: 'ricarica', importo: String(Math.max(dati.regole.ricaricaMinima, 5)), metodoId: perPagare.find((m) => !m.borsellino)?.id ?? '', paganteId: id };
  }
  /** Dal riassunto della scheda: apre la ricarica appena il borsellino è caricato. */
  let daAprire = false;
  export function avviaRicarica() {
    if (dati) apriRicarica();
    else daAprire = true;
  }
</script>

<section class="card blocco largo">
  <div class="testa">
    <h3>Borsellino</h3>
    {#if dati && !conRiassunto}
      {@const s = dati.saldo}
      <div class="totali">
        <span class="tot"><span class="lbl">Credito</span><strong class="m">{euro(s.euro)}</strong>
          {#if s.prossimaScadenza && s.inScadenza > 0}<span class="small muted">{euro(s.inScadenza)} scadono il {dataBreve(s.prossimaScadenza)}</span>{/if}</span>
        <span class="tot"><span class="lbl">Phon e docce{sulBraccialetto ? ' · ultimo visto' : ''}</span><strong class="m">{nCrediti(s.crediti)}</strong><span class="small muted">= {euro(s.valoreCrediti)}</span></span>
      </div>
    {:else if dati?.saldo.prossimaScadenza && dati.saldo.inScadenza > 0}
      <!-- credito e crediti stanno già nel riassunto: qui solo ciò che il riassunto non dice -->
      <span class="small muted">{euro(dati.saldo.inScadenza)} scadono il {dataBreve(dati.saldo.prossimaScadenza)}</span>
    {/if}
  </div>
  {#if messaggio}<MessaggioBlocco testo={conAvvisoAggiornamento(messaggio, aggiornato)} tipo={aggiornato ? 'ok' : 'avviso'} righeNormali={1} />{/if}
  {#if errore}<MessaggioBlocco testo={errore} />{/if}

  {#if dati}
    {@const r = dati.regole}
      <!-- con il riassunto «Ricarica i crediti…» è quella del riassunto (stessa azione, stesso foglio): qui restano le altre, tutte secondarie -->
      {#if puoRimborsare || (puoRicaricare && (!conRiassunto && !sulBraccialetto || (r.trasferibile && dati.trasferibileA.length && dati.saldo.euro > 0)))}
        <div class="azioni">
          {#if puoRicaricare && !conRiassunto && !sulBraccialetto}<button class="btn btn-primary" onclick={apriRicarica}><Icona nome="macchine" />Ricarica i crediti…</button>{/if}          {#if puoRicaricare && r.trasferibile && dati.trasferibileA.length && dati.saldo.euro > 0}
            <button class="btn btn-secondary btn-sm" onclick={() => (azione = { tipo: 'trasferisci', a: dati!.trasferibileA[0].personaId, importo: '' })}>Trasferisci i crediti…</button>
          {/if}
          {#if puoRimborsare && r.restituibile && dati.saldo.euro > 0}
            <button class="btn btn-secondary btn-sm" onclick={() => (azione = { tipo: 'restituisci', importo: perCampo(dati!.saldo.euro), metodoId: perRestituire[0]?.id ?? '' })}>Restituisci i crediti…</button>
          {/if}
          {#if puoRimborsare}<button class="btn btn-secondary btn-sm" onclick={() => (azione = { tipo: 'correggi', saldo: 'CREDITI', quantita: '', motivo: '' })}>Correggi il saldo…</button>{/if}
        </div>
      {/if}

    {#if azione}
      <Foglio titolo={verboConferma(azione)} chiudi={chiudiFoglio}>
        <ModuloFoglio primario={verboConferma(azione)} importo={dettaglioConferma(azione)} lavoroTesto={azione.tipo === 'ricarica' ? 'Ricarico…' : azione.tipo === 'correggi' ? 'Correggo…' : azione.tipo === 'trasferisci' ? 'Trasferisco…' : 'Restituisco…'}
                      chiudi={chiudiFoglio} onsalva={conferma}
                      disabilitato={azione.tipo === 'ricarica' ? !(importoN(azione.importo) >= r.ricaricaMinima && importoN(azione.importo) > 0 && multiplo(azione.importo) && azione.metodoId)
                        : azione.tipo === 'correggi' ? !(Number(azione.quantita) !== 0 && azione.motivo.trim()) : !(importoN(azione.importo) > 0 && importoN(azione.importo) <= dati.saldo.euro)}>
          {#if azione.tipo === 'ricarica'}
            <div class="field">
              <span class="lbl titolo-c">Quanto <Fumetto tema="la ricarica">Un credito vale {euro(r.valoreCredito)}; la ricarica minima è di {euro(r.ricaricaMinima)}.</Fumetto></span>
              <div class="riga">
                <div class="chips">
                  {#each [...new Set([Math.max(r.ricaricaMinima, 5), 10, 20])] as v (v)}
                    <button type="button" class="chip" aria-pressed={importoN(azione.importo) === v} onclick={() => azione!.tipo === 'ricarica' && (azione!.importo = perCampo(v))}>{euro(v)}</button>
                  {/each}
                </div>
                <input class="inp m importo" inputmode="decimal" bind:value={azione.importo} aria-label="Importo della ricarica" aria-invalid={importoN(azione.importo) > 0 && !multiplo(azione.importo)} aria-describedby={importoN(azione.importo) > 0 && !multiplo(azione.importo) ? 'err-ricarica' : undefined} />
                <span class="small">= <strong>{nCrediti(crediti(azione.importo))}</strong></span>
              </div>
              {#if importoN(azione.importo) > 0 && !multiplo(azione.importo)}<ErroreCampo id="err-ricarica">Deve essere un multiplo di {euro(r.valoreCredito)}.</ErroreCampo>{/if}
            </div>
            <div class="due">
              <label class="field"><span class="lbl">Come si paga</span>
                <select class="inp" bind:value={azione.metodoId}>{#each perPagare as m (m.id)}<option value={m.id}>{m.borsellino ? `Borsellino (credito: ${euro(dati.saldo.euro)})` : m.nome}</option>{/each}</select>
              </label>
              <label class="field"><span class="lbl">Chi paga</span>
                <select class="inp" bind:value={azione.paganteId}>
                  <option value={id}>Lui o lei</option>
                  {#each dati.trasferibileA as f (f.personaId)}<option value={f.personaId}>{f.nome}{f.relazione ? ` (${f.relazione.toLowerCase()})` : ''}</option>{/each}
                </select>
              </label>
            </div>
          {:else if azione.tipo === 'trasferisci'}
            <div class="due">
              <div class="field"><span class="lbl titolo-c">A chi <Fumetto tema="il trasferimento">Le scadenze passano con il credito.</Fumetto></span>
                <select class="inp" aria-label="A chi" bind:value={azione.a}>{#each dati.trasferibileA as f (f.personaId)}<option value={f.personaId}>{f.nome}{f.relazione ? ` (${f.relazione.toLowerCase()})` : ''}</option>{/each}</select>
              </div>
              <label class="field"><span class="lbl">Quanto (max {euro(dati.saldo.euro)})</span>
                <input class="inp m" inputmode="decimal" bind:value={azione.importo} /></label>
            </div>
          {:else if azione.tipo === 'restituisci'}
            <div class="due">
              <label class="field"><span class="lbl">Quanto (max {euro(dati.saldo.euro)})</span>
                <input class="inp m" inputmode="decimal" bind:value={azione.importo} /></label>
              <label class="field"><span class="lbl">Con</span>
                <select class="inp" bind:value={azione.metodoId}>{#each perRestituire as m (m.id)}<option value={m.id}>{m.nome}</option>{/each}</select>
              </label>
            </div>
          {:else}
            <div class="seg" style:--n={2} use:impila role="group" aria-label="Quale saldo">
              <button type="button" aria-pressed={azione.saldo === 'CREDITI'} onclick={() => azione!.tipo === 'correggi' && (azione!.saldo = 'CREDITI')}>Crediti</button>
              <button type="button" aria-pressed={azione.saldo === 'EURO'} onclick={() => azione!.tipo === 'correggi' && (azione!.saldo = 'EURO')}>Credito in euro</button>
            </div>
            <div class="due">
              <div class="field"><span class="lbl titolo-c">Di quanto <Fumetto tema="la correzione">Un numero negativo toglie.</Fumetto></span>
                <input class="inp m" type="number" step={azione.saldo === 'CREDITI' ? 1 : 0.01} bind:value={azione.quantita} aria-label="Di quanto" /></div>
              <label class="field"><span class="lbl">Perché</span><input class="inp" bind:value={azione.motivo} maxlength="150" placeholder="Es. la macchina ha scalato due volte" /></label>
            </div>
          {/if}
        </ModuloFoglio>
      </Foglio>
    {/if}

    {#if chip?.sulBraccialetto}
      <CreditiChip bind:this={pannelloChip} personaId={id} stato={chip} regole={r} metodi={perPagare} pagantiPossibili={dati.trasferibileA} euroDisponibili={dati.saldo.euro}
        inizio={() => inizio?.('chip')} {attivo} cambiato={async () => { const mio = await carica(); const resto = await cambiato?.(); return mio && resto !== false; }} />
    {/if}

    <div class="due-col">
      <div class="col">
        <div class="lbl">Movimenti</div>
        <ul class="righe">
          {#each movimenti as m (m.id)}
            <li>
              <span class="m imp" class:piu={m.quantita > 0}>{segno(m.quantita)}{m.saldo === 'EURO' ? euroColonna(Math.abs(m.quantita)) : nCrediti(Math.abs(m.quantita))}</span>
              <span class="grow small">{m.descrizione}{m.scadenza ? ` · fino al ${dataBreve(m.scadenza)}` : ''}<span class="muted">{' · '}{dataBreve(dataDi(m.creatoIl))}{m.creatoDa ? ` · ${m.creatoDa}` : ''}</span></span>
            </li>
          {:else}
            <StatoVuoto come="li" testo="Nessun movimento." />
          {/each}
        </ul>
        {#if dati.movimenti.length > 8}<button class="btn btn-quieto btn-sm sx" aria-expanded={tutti} onclick={() => (tutti = !tutti)}><Icona nome={tutti ? 'su' : 'giu'} />{tutti ? 'Solo gli ultimi' : `Tutti i movimenti (${dati.movimenti.length})`}</button>{/if}
      </div>
      <div class="col">
        <div class="lbl titolo-c">Ultimi utilizzi di phon e docce
          {#if sulBraccialetto}<Fumetto tema="gli utilizzi">Le macchine non sono collegate: i loro utilizzi non arrivano al gestionale. I crediti consumati si vedono tra i movimenti, a ogni lettura del braccialetto.</Fumetto>{/if}</div>
        <ul class="righe">
          {#each utilizzi as u (u.id)}
            <li>
              <span class="small grow">{u.servizio ?? u.dispositivo}{u.postazione ? ` ${u.postazione}` : ''} <span class="muted">· {dataOra(u.istante)}{u.simulato ? ' · simulato' : ''}</span></span>
              <span class="pill {tonoEsitoMacchina(u.esito)}">{ESITI_MACCHINA[u.esito] ?? u.esito}{u.crediti ? ` · ${nCrediti(u.crediti)}` : ''}</span>
            </li>
          {:else}
            <StatoVuoto come="li" testo="Nessun utilizzo." />
          {/each}
        </ul>
      </div>
    </div>
  {:else if !errore}
    <StatoVuoto caricamento />
  {/if}
</section>

<style>
  .blocco { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-16); }
  h3 { margin: 0; font-size: var(--text-xl); }
  .testa { display: flex; align-items: center; justify-content: space-between; gap: var(--space-12); flex-wrap: wrap; }
  .totali { display: flex; gap: var(--space-8); flex-wrap: wrap; }
  .tot { display: flex; flex-direction: column; padding: var(--space-4) var(--space-10); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .tot strong { font-size: var(--text-lg); }
  .azioni { display: flex; gap: var(--space-10); flex-wrap: wrap; align-items: center; }
  .riga { display: flex; gap: var(--space-8); align-items: center; flex-wrap: wrap; }
  .importo { width: 110px; }
  .due-col { display: grid; grid-template-columns: 1fr; gap: var(--space-14); padding-top: var(--space-8); border-top: 1px solid var(--line); }
  @media (min-width: 900px) { .due-col { grid-template-columns: 1fr 1fr; } }
  .col { display: flex; flex-direction: column; gap: var(--space-4); }
  .righe { list-style: none; margin: 0; padding: 0; }
  .righe li { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-6) 0; border-top: 1px solid var(--line-soft); }
  .righe li:first-child { border-top: none; }
  .imp { min-width: 72px; font-weight: 700; color: var(--muted); }
  .imp.piu { color: var(--cloro-ink); }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); }
</style>
