<script lang="ts">
  import BarraSalva from '../components/BarraSalva.svelte';
  import ElencoModificabile from '../components/ElencoModificabile.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import RigaSwitch from '../components/RigaSwitch.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { api, messaggioErrore, type GruppoClienti, type ImpostazioniCampagne, type RifiutoTurno, type TipoCriterio } from '../lib/api';
  import { nomeCriterio, SEGNAPOSTO } from '../lib/campagne';
  import { impila } from '../lib/impila';
  import { importoNonValido, numeroDa, perCampo } from '../lib/numeri';
  import { contaModifiche, interoFra } from '../lib/salvataggio';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Impostazioni › Campagne di iscrizione (ADR 0026, ADR 0024): i valori di partenza di ogni campagna nuova. Durata delle
   * proposte, scadenza automatica, richieste nuove (rifiuto del turno, fratelli), criteri della graduatoria (l'ordine conta;
   * «Ordine di arrivo» è sempre l'ultimo e non si sposta), codice di domanda e i quattro testi delle email. Si salva tutto
   * insieme dalla barra in fondo.
   */
  interface Criterio { id: string; tipo: TipoCriterio; gruppoId: string | null; gruppoNome: string | null }
  interface Bozza {
    durataRiconferma: string; durataNuova: string; durataScorrimento: string;
    scadenzaAutomatica: boolean; rifiutoTurno: RifiutoTurno; fratelliStessoTurno: boolean; prefisso: string;
    acconto: boolean; accontoImporto: string;
    criteri: Criterio[]; testi: ImpostazioniCampagne['testi'];
  }
  const idCriterio = (c: { tipo: TipoCriterio; gruppoId: string | null; gruppoNome: string | null }) => `${c.tipo}:${c.gruppoId ?? c.gruppoNome ?? ''}`;
  const daServer = (i: ImpostazioniCampagne): Bozza => ({
    durataRiconferma: String(i.durataRiconferma), durataNuova: String(i.durataNuova), durataScorrimento: String(i.durataScorrimento),
    scadenzaAutomatica: i.scadenzaAutomatica, rifiutoTurno: i.rifiutoTurno, fratelliStessoTurno: i.fratelliStessoTurno, prefisso: i.prefisso,
    acconto: i.acconto ?? false, accontoImporto: i.accontoImporto != null ? perCampo(i.accontoImporto) : '',
    criteri: i.criteri.map((c) => ({ ...c, id: idCriterio(c) })),
    testi: structuredClone($state.snapshot(i.testi)),
  });

  const puo = $derived(sessione.puo('IMPOSTAZIONI'));
  let originale = $state<Bozza | null>(null);
  let bozza = $state<Bozza | null>(null);
  let gruppi = $state<GruppoClienti[]>([]);
  let messaggio = $state<{ tipo: 'ok' | 'err'; testo: string } | null>(null);
  let aggiunta = $state<{ tipo: TipoCriterio; gruppoId: string } | null>(null);

  async function carica() {
    try {
      const [i, g] = await Promise.all([api.impostazioniCampagne(), api.gruppi().catch(() => [])]);
      gruppi = Array.isArray(g) ? g : [];
      originale = daServer(i);
      bozza = daServer(i);
    } catch (e) {
      messaggio = { tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare le impostazioni.') };
    }
  }
  void carica();

  const modifiche = $derived(originale && bozza ? contaModifiche(originale, bozza) : 0);
  const durataOk = (v: string) => interoFra(v, 1, 60);
  const prefissoOk = $derived(!!bozza && /^[A-Z0-9]{1,8}$/.test(bozza.prefisso.trim()));
  const testiOk = $derived(!!bozza && Object.values(bozza.testi).every((t) => !t || (t.oggetto.trim() && t.testo.trim())));
  /** Il testo «scorrimento su un turno non scelto» deve avere `{motivo}`: è il motivo che la segreteria scrive per quel turno. */
  const nonSceltoOk = $derived(!bozza?.testi.scorrimentoNonScelto || bozza.testi.scorrimentoNonScelto.testo.includes('{motivo}'));
  /** Con l'acconto acceso serve un importo maggiore di zero. */
  const accontoOk = $derived(!bozza || !bozza.acconto || (!importoNonValido(bozza.accontoImporto) && (numeroDa(bozza.accontoImporto) ?? 0) > 0));
  const valida = $derived(!!bozza && durataOk(bozza.durataRiconferma) && durataOk(bozza.durataNuova) && durataOk(bozza.durataScorrimento) && prefissoOk && testiOk && nonSceltoOk && accontoOk);

  async function salva() {
    if (!bozza) return;
    messaggio = null;
    try {
      const salvate = await api.salvaImpostazioniCampagne({
        durataRiconferma: Number(bozza.durataRiconferma), durataNuova: Number(bozza.durataNuova), durataScorrimento: Number(bozza.durataScorrimento),
        scadenzaAutomatica: bozza.scadenzaAutomatica, rifiutoTurno: bozza.rifiutoTurno, fratelliStessoTurno: bozza.fratelliStessoTurno, prefisso: bozza.prefisso.trim(),
        acconto: bozza.acconto, accontoImporto: bozza.acconto ? numeroDa(bozza.accontoImporto) : null,
        // un criterio con un gruppo eliminato non dà più precedenza a nessuno: non si rimanda al server
        criteri: bozza.criteri.filter((c) => !eliminato(c)).map(({ tipo, gruppoId, gruppoNome }) => ({ tipo, gruppoId, gruppoNome })),
        testi: $state.snapshot(bozza.testi),
      });
      originale = daServer(salvate);
      bozza = daServer(salvate);
      messaggio = { tipo: 'ok', testo: 'Impostazioni salvate.' };
    } catch (e) {
      messaggio = { tipo: 'err', testo: messaggioErrore(e) };
    }
  }
  const annulla = () => { if (originale) bozza = structuredClone($state.snapshot(originale)); aggiunta = null; };

  // ── criteri ──
  const eliminato = (c: Criterio) => c.tipo === 'GRUPPO' && c.gruppoId == null;
  function riordina(ids: string[]) {
    if (!bozza) return;
    bozza.criteri = ids.map((id) => bozza!.criteri.find((c) => c.id === id)!).filter(Boolean);
  }
  function togli(c: Criterio) {
    if (bozza) bozza.criteri = bozza.criteri.filter((x) => x.id !== c.id);
  }
  const haFreq = $derived(!!bozza?.criteri.some((c) => c.tipo === 'FREQUENTAVA'));
  const haFratello = $derived(!!bozza?.criteri.some((c) => c.tipo === 'FRATELLO'));
  const gruppiLiberi = $derived(gruppi.filter((g) => !bozza?.criteri.some((c) => c.tipo === 'GRUPPO' && c.gruppoId === g.id)));
  function apriAggiunta() {
    aggiunta = { tipo: !haFreq ? 'FREQUENTAVA' : !haFratello ? 'FRATELLO' : 'GRUPPO', gruppoId: gruppiLiberi[0]?.id ?? '' };
  }
  const aggiuntaOk = $derived(!!aggiunta && (aggiunta.tipo === 'GRUPPO' ? !!aggiunta.gruppoId : aggiunta.tipo === 'FREQUENTAVA' ? !haFreq : !haFratello));
  function aggiungi() {
    if (!bozza || !aggiunta || !aggiuntaOk) return;
    const g = gruppi.find((x) => x.id === aggiunta!.gruppoId);
    const c = { tipo: aggiunta.tipo, gruppoId: aggiunta.tipo === 'GRUPPO' ? aggiunta.gruppoId : null, gruppoNome: aggiunta.tipo === 'GRUPPO' ? (g?.nome ?? null) : null };
    bozza.criteri = [...bozza.criteri, { ...c, id: idCriterio(c) }];
    aggiunta = null;
  }

  const TESTI: { chiave: 'riconferma' | 'proposta' | 'scorrimento' | 'scadenza'; titolo: string; quando: string }[] = [
    { chiave: 'riconferma', titolo: 'Proposta di riconferma', quando: 'Parte quando si invia la riconferma a una famiglia.' },
    { chiave: 'proposta', titolo: 'Proposta di un posto', quando: 'Parte quando una richiesta nuova ottiene un posto.' },
    { chiave: 'scorrimento', titolo: 'Posto che si libera', quando: 'Parte quando uno scorrimento offre un posto liberato.' },
    { chiave: 'scadenza', titolo: 'Proposta scaduta', quando: 'Parte quando la famiglia non ha risposto in tempo.' },
  ];
  /** Il quinto testo c'è solo se il server lo manda (ADR 0026, fase 4): chiede il turno che la famiglia non aveva scelto. */
  const NON_SCELTO = { titolo: 'Scorrimento su un turno non scelto', quando: 'Parte quando si propone un turno che la famiglia non aveva scelto: {motivo} è il motivo scritto dalla segreteria.' };
  const SEGNAPOSTO_CODICE: [string, string][] = [['codice della domanda', '{codice}']];
  const SEGNAPOSTO_MOTIVO: [string, string][] = [['motivo del turno', '{motivo}']];
</script>

<div class="pagina">
  {#if messaggio}<MessaggioBlocco testo={messaggio.testo} tipo={messaggio.tipo} chiave={messaggio} />{/if}

  {#if !bozza}
    {#if !messaggio}<div class="card"><StatoVuoto caricamento /></div>{/if}
  {:else}
    <section class="card sez" id="imp-durate" aria-label="Durata delle proposte">
      <div class="sez-t"><h2 class="grow">Durata delle proposte</h2><span class="spiega">giorni per rispondere</span>
        <Fumetto tema="la durata delle proposte">I giorni che una famiglia ha per rispondere. Ogni campagna parte da questi valori e li può cambiare. Un gruppo può avere più giorni (Impostazioni › Dati, stagioni e gruppi).</Fumetto></div>
      <div class="riga-imp"><span class="t"><b>Riconferma</b><span>per chi frequenta già</span></span>
        <span class="ctl"><input class="inp num" inputmode="numeric" bind:value={bozza.durataRiconferma} disabled={!puo} aria-label="Giorni per la riconferma" aria-invalid={!durataOk(bozza.durataRiconferma)} /><span class="unita">giorni</span></span></div>
      <div class="riga-imp"><span class="t"><b>Richiesta nuova</b><span>per chi chiede un posto</span></span>
        <span class="ctl"><input class="inp num" inputmode="numeric" bind:value={bozza.durataNuova} disabled={!puo} aria-label="Giorni per la richiesta nuova" aria-invalid={!durataOk(bozza.durataNuova)} /><span class="unita">giorni</span></span></div>
      <div class="riga-imp"><span class="t"><b>Scorrimento</b><span>per un posto che si libera</span></span>
        <span class="ctl"><input class="inp num" inputmode="numeric" bind:value={bozza.durataScorrimento} disabled={!puo} aria-label="Giorni per lo scorrimento" aria-invalid={!durataOk(bozza.durataScorrimento)} /><span class="unita">giorni</span></span></div>
    </section>

    <section class="card sez" id="imp-scadenza" aria-label="Scadenza automatica">
      <div class="sez-t"><h2 class="grow">Scadenza automatica</h2></div>
      <div class="sez-c">
        <RigaSwitch etichetta="Le proposte scadono da sole" bind:acceso={bozza.scadenzaAutomatica} disabled={!puo}>
          {#snippet spiega()}Accesa, le proposte senza risposta scadono a mezzanotte del giorno di scadenza. Spenta, la segreteria decide caso per caso.{/snippet}
        </RigaSwitch>
        {#if !bozza.scadenzaAutomatica}<p class="muted small nomargin">Spenta, la segreteria decide caso per caso: le righe oltre la scadenza dicono «scaduta da N giorni».</p>{/if}
      </div>
    </section>

    <section class="card sez" id="imp-nuove" aria-label="Richieste nuove">
      <div class="sez-t"><h2 class="grow">Richieste nuove</h2></div>
      <div class="riga-imp"><span class="t"><b>Chi rifiuta il turno</b><span>nelle richieste nuove</span></span>
        <span class="ctl"><div class="seg" style:--n="2" use:impila role="group" aria-label="Chi rifiuta il turno">
          <button type="button" aria-pressed={bozza.rifiutoTurno === 'RESTA'} disabled={!puo} onclick={() => (bozza!.rifiutoTurno = 'RESTA')}>Resta</button>
          <button type="button" aria-pressed={bozza.rifiutoTurno === 'ESCE'} disabled={!puo} onclick={() => (bozza!.rifiutoTurno = 'ESCE')}>Esce</button>
        </div></span></div>
      <div class="sez-c">
        <RigaSwitch etichetta="Fratelli nello stesso turno" bind:acceso={bozza.fratelliStessoTurno} disabled={!puo}>
          {#snippet spiega()}Se possibile, i fratelli si assegnano allo stesso turno.{/snippet}
        </RigaSwitch>
      </div>
    </section>

    <section class="card sez" id="imp-acconto" aria-label="Acconto per confermare">
      <div class="sez-t"><h2 class="grow">Acconto per confermare</h2>
        <Fumetto tema="l'acconto per confermare">Spento, una famiglia conferma senza pagare. Acceso, la conferma crea l'abbonamento e la prima rata è l'acconto: la richiesta diventa iscritta quando l'acconto è pagato; se non lo è entro la scadenza, tutto si annulla. Un pagamento parziale non annulla niente da solo.</Fumetto></div>
      <div class="sez-c">
        <RigaSwitch etichetta="Si conferma pagando un acconto" bind:acceso={bozza.acconto} disabled={!puo}>
          {#snippet spiega()}Ogni campagna parte da questa scelta e la può cambiare.{/snippet}
        </RigaSwitch>
      </div>
      {#if bozza.acconto}
        <div class="riga-imp"><span class="t"><b>Importo dell'acconto</b><span>è la prima rata dell'abbonamento</span></span>
          <span class="ctl"><input class="inp num" inputmode="decimal" bind:value={bozza.accontoImporto} disabled={!puo} aria-label="Importo dell'acconto" aria-invalid={!accontoOk} /><span class="unita">€</span></span></div>
      {/if}
    </section>

    <section class="card sez" id="imp-criteri" aria-label="Criteri della graduatoria">
      <div class="sez-t"><h2 class="grow">Criteri della graduatoria</h2><span class="spiega">l'ordine conta</span>
        <Fumetto tema="i criteri della graduatoria">Chi soddisfa il primo criterio passa davanti a chi soddisfa solo i successivi. Alla fine, a parità, conta l'ordine di arrivo della richiesta. Trascina un criterio per cambiarne il posto.</Fumetto></div>
      <div class="elenco">
        <ElencoModificabile
          elementi={bozza.criteri}
          modificabile={puo}
          nome={(c) => nomeCriterio(c)}
          nomeElemento="criterio"
          conferma="Rimuovi?"
          haInterruttore={() => false}
          soloCestino
          riga={rigaCriterio}
          onriordina={riordina}
          onaggiungi={apriAggiunta}
          onelimina={togli}
        />
        {#if bozza.criteri.some(eliminato)}
          <p class="hint small nomargin" role="status">Un criterio ha un gruppo eliminato: non dà più precedenza a nessuno e si toglie quando salvi.</p>
        {/if}
        <div class="arrivo" aria-label="Ordine di arrivo, sempre ultimo">
          <b>Ordine di arrivo</b><span class="muted small">sempre in fondo: a parità, chi ha chiesto prima</span>
        </div>
        {#if aggiunta && puo}
          <div class="aggiunta" role="group" aria-label="Aggiungi un criterio">
            <div class="seg" style:--n="3" use:impila role="group" aria-label="Tipo di criterio">
              <button type="button" aria-pressed={aggiunta.tipo === 'FREQUENTAVA'} disabled={haFreq} onclick={() => (aggiunta!.tipo = 'FREQUENTAVA')}>Frequentava</button>
              <button type="button" aria-pressed={aggiunta.tipo === 'FRATELLO'} disabled={haFratello} onclick={() => (aggiunta!.tipo = 'FRATELLO')}>Fratello</button>
              <button type="button" aria-pressed={aggiunta.tipo === 'GRUPPO'} disabled={!gruppiLiberi.length} onclick={() => (aggiunta!.tipo = 'GRUPPO')}>Gruppo</button>
            </div>
            {#if aggiunta.tipo === 'GRUPPO'}
              <select class="inp" bind:value={aggiunta.gruppoId} aria-label="Gruppo">
                {#each gruppiLiberi as g (g.id)}<option value={g.id}>{g.nome}</option>{/each}
              </select>
            {/if}
            <div class="azioni-a">
              <button type="button" class="btn btn-ghost btn-sm" onclick={() => (aggiunta = null)}>Annulla</button>
              <button type="button" class="btn btn-secondary btn-sm" disabled={!aggiuntaOk} onclick={aggiungi}>Aggiungi il criterio</button>
            </div>
          </div>
        {/if}
      </div>
    </section>

    <section class="card sez" id="imp-codice" aria-label="Codice di domanda">
      <div class="sez-t"><h2 class="grow">Codice di domanda</h2></div>
      <div class="riga-imp"><span class="t"><b>Prefisso</b><span>ogni campagna aggiunge l'anno: ISC27-0001</span></span>
        <span class="ctl"><input class="inp m prefisso" bind:value={bozza.prefisso} oninput={() => (bozza!.prefisso = bozza!.prefisso.toUpperCase())} maxlength="8" disabled={!puo} autocomplete="off" aria-label="Prefisso del codice di domanda" aria-invalid={!prefissoOk} /></span></div>
    </section>

    <section class="card sez" id="imp-testi" aria-label="Testi delle email">
      <div class="sez-t"><h2 class="grow">Testi delle email</h2>
        <Fumetto tema="i testi delle email">Nel testo si possono usare: {[...SEGNAPOSTO, ...SEGNAPOSTO_CODICE].map(([n, s]) => `${s} (${n})`).join(', ')}. Si sostituiscono da soli all'invio.</Fumetto></div>
      {#each TESTI as t (t.chiave)}
        <div class="riga-imp colonna">
          <span class="t"><b>{t.titolo}</b><span>{t.quando}</span></span>
          <label class="field"><span class="muted small">Oggetto</span><input class="inp" bind:value={bozza.testi[t.chiave].oggetto} disabled={!puo} maxlength="200" autocomplete="off" aria-label="Oggetto: {t.titolo}" aria-invalid={!bozza.testi[t.chiave].oggetto.trim()} /></label>
          <label class="field"><span class="muted small">Testo</span><textarea class="inp testo" rows="8" bind:value={bozza.testi[t.chiave].testo} disabled={!puo} aria-label="Testo: {t.titolo}" aria-invalid={!bozza.testi[t.chiave].testo.trim()}></textarea></label>
          <span class="muted small">Segnaposto: {[...SEGNAPOSTO, ...SEGNAPOSTO_CODICE].map(([, s]) => s).join(' ')}</span>
        </div>
      {/each}
      {#if bozza.testi.scorrimentoNonScelto}
        <div class="riga-imp colonna" id="imp-testo-non-scelto">
          <span class="t"><b>{NON_SCELTO.titolo}</b><span>{NON_SCELTO.quando}</span></span>
          <label class="field"><span class="muted small">Oggetto</span><input class="inp" bind:value={bozza.testi.scorrimentoNonScelto.oggetto} disabled={!puo} maxlength="200" autocomplete="off" aria-label="Oggetto: {NON_SCELTO.titolo}" aria-invalid={!bozza.testi.scorrimentoNonScelto.oggetto.trim()} /></label>
          <label class="field"><span class="muted small">Testo</span><textarea class="inp testo" rows="8" bind:value={bozza.testi.scorrimentoNonScelto.testo} disabled={!puo} aria-label="Testo: {NON_SCELTO.titolo}" aria-invalid={!nonSceltoOk || !bozza.testi.scorrimentoNonScelto.testo.trim()}></textarea></label>
          <span class="muted small">Segnaposto: {[...SEGNAPOSTO, ...SEGNAPOSTO_CODICE, ...SEGNAPOSTO_MOTIVO].map(([, s]) => s).join(' ')}</span>
          {#if !nonSceltoOk}<span class="errore-c small" role="alert">Nel testo serve {'{motivo}'}: è il motivo che scrivi per il turno non scelto.</span>{/if}
        </div>
      {/if}
    </section>

    {#if puo}<BarraSalva {modifiche} {valida} onannulla={annulla} onsalva={salva} />{/if}
  {/if}
</div>

{#snippet rigaCriterio(c: Criterio)}
  <span class="crit"><b>{nomeCriterio(c)}</b>{#if eliminato(c)}<span class="tag t-altro">Eliminato</span>{/if}</span>
{/snippet}

<style>
  .errore-c { color: var(--warn); }
  .pagina { display: flex; flex-direction: column; gap: var(--space-14); max-width: 760px; }
  .grow { flex: 1 1 auto; }
  .nomargin { margin: 0; }
  .elenco { padding: var(--space-6) var(--space-16) var(--space-14); display: flex; flex-direction: column; gap: var(--space-10); }
  .crit { display: inline-flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .arrivo { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-10) var(--space-12); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .aggiunta { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-12); border: 1px dashed var(--line-dashed); border-radius: var(--radius-md); }
  .aggiunta select.inp { appearance: auto; }
  .azioni-a { display: flex; justify-content: flex-end; gap: var(--space-8); }
  .prefisso { width: 120px; text-align: center; }
  /* i segmentati di questa pagina hanno il pulsante alto 44 px davvero */
  .ctl :global(.seg button), .aggiunta :global(.seg button) { min-height: 44px; }
  .aggiunta select.inp { height: 44px; }
  .colonna { flex-direction: column; align-items: stretch; }
  /* la colonna non allarga il titolo (il `flex-basis` di 240 px della riga diventerebbe un'altezza) */
  .colonna > :global(.t) { flex: 0 0 auto; }
  .testo { min-height: 160px; resize: vertical; font: inherit; }
</style>
