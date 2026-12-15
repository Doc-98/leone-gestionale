<script lang="ts">
  import { untrack } from 'svelte';
  import Conferma from '../../Conferma.svelte';
  import Foglio from '../../Foglio.svelte';
  import Fumetto from '../../Fumetto.svelte';
  import Icona from '../../Icona.svelte';
  import MessaggioBlocco from '../../MessaggioBlocco.svelte';
  import ModuloFoglio from '../../ModuloFoglio.svelte';
  import { api, eCodice, type AnteprimaScorrimento, type EsitoScorrimento, type PersonaScorrimento } from '../../../lib/api';
  import { ordinale } from '../../../lib/graduatoria';
  import { iso, turnoSettimanale } from '../../../lib/date';
  import {
    avanzamentoTurni, contaMotivo, corpoAnteprima, corpoProposta, eNonScelto, etichettaScelta, manca, MAX_MOTIVO, MAX_NOTA, ordinaTurni, sottoPannello, testoAvevaScelto, testoDiBase,
    testoPostiTurno, testoPrincipale, titoloPannello,
  } from '../../../lib/scorrimentoCampagna';

  /**
   * Il pannello della bozza della proposta di scorrimento (brief «campagne-fase-4», mockup «B · La bozza della proposta»): si apre da «Proponi»
   * e **non salva niente**: nessun posto è tenuto finché non si invia («Invia la proposta» con l'email, «Segna avvisata» a voce). A destra su computer,
   * foglio dal basso sotto i 1024 px. Con più volte a settimana il pannello raccoglie i turni («1 di 2 turni») e il pulsante si accende solo con tutti.
   * Un turno che la famiglia non aveva scelto chiede il motivo (obbligatorio, va nel messaggio); l'anteprima del messaggio la rende il server.
   * Un turno pieno nel frattempo (409 `TURNO_PIENO`) si propone solo in soprannumero, a due tocchi; senza indirizzo (`SENZA_EMAIL`) si passa ad «Avvisata a voce».
   */
  let { persona, campagna, scelti, chiudi, aggiungi, togli, fatto }: {
    persona: PersonaScorrimento;
    /** il nome della campagna, per la riga sotto il titolo */
    campagna: string;
    /** i turni in bozza, nell'ordine in cui sono stati proposti */
    scelti: string[];
    chiudi: () => void;
    aggiungi: (lezioneId: string) => void;
    togli: (lezioneId: string) => void;
    fatto: (e: EsitoScorrimento) => void;
  } = $props();

  const oggi = iso(new Date());
  const RELAZIONI: Record<string, string> = { MADRE: 'madre', PADRE: 'padre', TUTORE: 'tutore', NONNO: 'nonno/a', ALTRO: 'altro' };
  const p0 = untrack(() => persona);

  let modo = $state<'EMAIL' | 'A_VOCE'>(p0.conEmail ? 'EMAIL' : 'A_VOCE');
  let scadeIl = $state(p0.scadenzaDiBase);
  let canale = $state<'TELEFONO' | 'SPORTELLO'>('TELEFONO');
  let giorno = $state(oggi);
  let motivo = $state('');
  let modifica = $state(false);
  let oggetto = $state('');
  let testo = $state('');
  let conNota = $state(false);
  let nota = $state('');
  let anteprima = $state<AnteprimaScorrimento | null>(null);
  let erroreAnteprima = $state('');
  let avviso = $state('');
  let pieno = $state(false);
  let erroreSoprannumero = $state('');

  const dei = $derived(scelti.map((id) => persona.turni.find((t) => t.lezioneId === id)).filter((t): t is NonNullable<typeof t> => !!t));
  const altri = $derived(ordinaTurni(persona.turni.filter((t) => !scelti.includes(t.lezioneId))));
  const serveMotivo = $derived(dei.some(eNonScelto));
  const unico = $derived(dei.length === 1 ? dei[0] : null);
  const avanzamento = $derived(avanzamentoTurni(dei.length, persona.volte));

  const dati = $derived({
    turni: scelti, volte: persona.volte, serveMotivo, motivo, modo, conEmail: persona.conEmail, scadeIl, oggi, canale, giorno,
    testoModificato: modifica, oggetto, testo, nota: conNota ? nota : '',
  });
  const mancante = $derived(manca(dati));

  // l'anteprima del messaggio la rende il server; si rifà quando cambiano i turni, il motivo o la scadenza (non controlla i posti)
  $effect(() => {
    if (modo !== 'EMAIL' || scelti.length !== persona.volte) { anteprima = null; return; }
    const corpo = corpoAnteprima({ turni: [...scelti], serveMotivo, motivo, scadeIl }, persona.scadenzaDiBase);
    let vivo = true;
    const attesa = setTimeout(() => {
      api.anteprimaScorrimento(persona.richiestaId, corpo)
        .then((a) => { if (vivo) { anteprima = a; erroreAnteprima = ''; } })
        .catch((e) => { if (vivo) erroreAnteprima = e instanceof Error ? e.message : 'Non riesco a preparare l\'anteprima.'; });
    }, 250);
    return () => { vivo = false; clearTimeout(attesa); };
  });

  function iniziaModifica() {
    oggetto = anteprima?.oggetto ?? '';
    testo = anteprima?.testo ?? '';
    modifica = true;
  }

  async function invia(soprannumero = false): Promise<false | undefined> {
    avviso = '';
    erroreSoprannumero = '';
    try {
      fatto(await api.proponiScorrimento(persona.richiestaId, corpoProposta({ ...dati, scadenzaDiBase: persona.scadenzaDiBase, soprannumero })));
      return undefined;
    } catch (e) {
      if (eCodice(e, 'TURNO_PIENO')) {
        pieno = true;
        avviso = e.message;
        return false;
      }
      if (eCodice(e, 'SENZA_EMAIL')) {
        // l'email non è partita e non si è salvato niente: si passa ad «Avvisata a voce»
        modo = 'A_VOCE';
        avviso = `${e.message}\nSegna la proposta avvisata a voce: telefono o sportello.`;
        return false;
      }
      throw e;
    }
  }
  async function inSoprannumero() {
    try {
      await invia(true);
    } catch (e) {
      erroreSoprannumero = e instanceof Error ? e.message : 'Non riesco a registrare la proposta.';
    }
  }
</script>

<Foglio titolo={titoloPannello(persona)} {chiudi} troncaTitolo>
  <ModuloFoglio primario={testoPrincipale(modo)} lavoroTesto={modo === 'EMAIL' ? 'Invio…' : 'Segno…'} uscita="Annulla" {chiudi} onsalva={() => invia(false)} disabilitato={!!mancante || pieno}
    errore={erroreSoprannumero}>
    <div class="riep" aria-label="Proposta di scorrimento">
      <span class="lbl">Proposta di scorrimento</span>
      {#if unico}
        <div class="l1"><span class="ora">{turnoSettimanale(unico.giornoSettimana, unico.inizio, unico.fine)}</span>
          {#if unico.preferenza != null}<span class="pill cloro">{etichettaScelta(unico)}</span>{:else if unico.scelto}<span class="pill">{etichettaScelta(unico)}</span>{:else}<span class="pill">non scelto</span>{/if}</div>
      {:else if dei.length}
        <ul class="turni-scelti" aria-label="Turni della proposta">
          {#each dei as t (t.lezioneId)}
            <li><span class="ora">{turnoSettimanale(t.giornoSettimana, t.inizio, t.fine)}</span>
              <span class="pill" class:cloro={t.preferenza === 1}>{eNonScelto(t) ? 'non scelto' : etichettaScelta(t)}</span>
              <button type="button" class="btn btn-quieto btn-sm togli" aria-label="Togli {turnoSettimanale(t.giornoSettimana, t.inizio, t.fine)} dalla proposta" onclick={() => togli(t.lezioneId)}>Togli</button></li>
          {/each}
        </ul>
      {/if}
      <span class="s">{sottoPannello(persona, campagna)}</span>
      {#if avanzamento}<span class="s forte" data-testid="avanzamento">{avanzamento}</span>{/if}
    </div>

    {#if persona.volte > 1 && scelti.length < persona.volte && altri.length}
      <fieldset class="field">
        <legend class="lbl">Aggiungi un altro turno</legend>
        <ul class="altri" aria-label="Altri turni con posto">
          {#each altri as t (t.lezioneId)}
            <li><span class="ora">{turnoSettimanale(t.giornoSettimana, t.inizio, t.fine)}</span><span class="muted small">{testoPostiTurno(t.liberi)} · {etichettaScelta(t)}</span>
              <button type="button" class="btn btn-secondary btn-sm" aria-label="Aggiungi {turnoSettimanale(t.giornoSettimana, t.inizio, t.fine)} alla proposta" onclick={() => aggiungi(t.lezioneId)}>Aggiungi</button></li>
          {/each}
        </ul>
      </fieldset>
    {/if}

    {#if serveMotivo}
      <div class="non-scelto" role="note">
        <Icona nome="avviso" />
        <span class="t"><b>Non era tra le sue scelte</b><span>{testoAvevaScelto(persona)}</span></span>
      </div>
    {/if}

    <div class="field">
      <span class="lbl titolo-c">A chi <Fumetto tema="a chi va la proposta">Le comunicazioni vanno ai tutori che le ricevono. Se non c'è un indirizzo email, la proposta si segna avvisata a voce.</Fumetto></span>
      {#each persona.destinatari as d (d.personaId)}
        <div class="chi"><b>{d.nome} · {RELAZIONI[d.relazione] ?? d.relazione.toLowerCase()}</b><span class="muted small">{d.email ?? 'senza email'}</span></div>
      {:else}
        <span class="muted small">Nessun tutore: i contatti sono quelli della persona.</span>
      {/each}
    </div>

    <div class="field">
      <span class="lbl">Come avvisare</span>
      <div class="seg" style:--n="2" role="group" aria-label="Come avvisare">
        <button type="button" aria-pressed={modo === 'EMAIL'} onclick={() => (modo = 'EMAIL')}>Email</button>
        <button type="button" aria-pressed={modo === 'A_VOCE'} onclick={() => (modo = 'A_VOCE')}>Avvisata a voce</button>
      </div>
      {#if modo === 'EMAIL' && !persona.conEmail}<p class="muted small nomargin" role="status">Nessun indirizzo email: segna la proposta avvisata a voce.</p>{/if}
    </div>

    {#if modo === 'A_VOCE'}
      <div class="due">
        <label class="field"><span class="lbl">Come</span>
          <select class="inp" bind:value={canale} aria-label="Canale dell'avviso">
            <option value="TELEFONO">Telefono</option>
            <option value="SPORTELLO">Sportello</option>
          </select></label>
        <label class="field"><span class="lbl">Avvisata il</span>
          <input class="inp m" type="date" bind:value={giorno} max={oggi} aria-label="Giorno dell'avviso" aria-invalid={!giorno || giorno > oggi} /></label>
      </div>
    {/if}

    <label class="field"><span class="lbl">Risponde entro il</span>
      <input class="inp m" type="date" bind:value={scadeIl} min={oggi} aria-label="Scadenza della proposta" aria-invalid={!scadeIl || scadeIl < oggi} />
      <span class="muted small">{testoDiBase(persona)}</span></label>

    {#if serveMotivo}
      <label class="field"><span class="lbl titolo-c">Perché questo turno <span class="muted obbl">obbligatorio</span></span>
        <textarea class="inp area" rows="3" maxlength={MAX_MOTIVO} bind:value={motivo} aria-label="Perché questo turno" aria-invalid={!motivo.trim()}></textarea>
        <span class="riga-c"><span class="muted small">Va nel messaggio alla famiglia</span><span class="muted small conta" data-testid="conta-motivo">{contaMotivo(motivo)}</span></span></label>
    {/if}

    {#if modo === 'EMAIL'}
      <div class="field">
        <span class="lbl">Anteprima del messaggio</span>
        {#if modifica}
          <input class="inp" bind:value={oggetto} maxlength="200" aria-label="Oggetto dell'email" autocomplete="off" />
          <textarea class="inp area" rows="8" bind:value={testo} aria-label="Testo dell'email"></textarea>
          <button type="button" class="btn btn-quieto btn-sm sx" onclick={() => (modifica = false)}>Torna al testo di base</button>
        {:else}
          <div class="anteprima" data-testid="anteprima">
            {#if anteprima}
              <p class="ogg">{anteprima.oggetto}</p>
              <p class="corpo-a">{anteprima.testo}</p>
            {:else if erroreAnteprima}
              <p class="muted nomargin">{erroreAnteprima}</p>
            {:else}
              <p class="muted nomargin">{scelti.length === persona.volte ? 'Preparo l\'anteprima…' : 'L\'anteprima compare con tutti i turni.'}</p>
            {/if}
          </div>
          {#if anteprima}<button type="button" class="btn btn-quieto btn-sm sx" onclick={iniziaModifica}><Icona nome="matita" />Modifica il testo</button>{/if}
        {/if}
      </div>
    {/if}

    {#if conNota}
      <label class="field"><span class="lbl titolo-c">Nota <span class="muted obbl">interna</span></span>
        <textarea class="inp area" rows="2" maxlength={MAX_NOTA} bind:value={nota} aria-label="Nota interna"></textarea>
        <span class="muted small">Resta nello storico: non va alla famiglia.</span></label>
    {:else}
      <button type="button" class="btn btn-quieto btn-sm sx" onclick={() => (conNota = true)}><Icona nome="piu" />Aggiungi una nota</button>
    {/if}

    {#if avviso}<MessaggioBlocco testo={avviso} tipo="avviso" chiave={avviso} />{/if}
    {#if pieno}
      <Conferma class="btn btn-secondary" tono="cloro" domanda="Proponi?" onclick={inSoprannumero} disabled={!!mancante}>Proponi in soprannumero…</Conferma>
    {/if}

    {#if anteprima?.poi}<span class="muted small" data-testid="poi-arriva">Poi arriva {anteprima.poi.nome}, {ordinale(anteprima.poi.posizione)} in graduatoria</span>{/if}
    {#if mancante}<span class="muted small" role="status">{mancante}</span>{/if}
  </ModuloFoglio>
</Foglio>

<style>
  .nomargin { margin: 0; }
  .riep { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-12) var(--space-14); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface); }
  .l1 { display: flex; align-items: center; gap: var(--space-10); min-width: 0; flex-wrap: wrap; }
  .ora { font-family: var(--font-mono); font-weight: 500; font-size: var(--text-xl); white-space: nowrap; }
  .s { font-size: var(--text-sm); color: var(--muted); }
  .s.forte { font-weight: 600; color: var(--ink); }
  .turni-scelti, .altri { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-6); }
  .turni-scelti li, .altri li { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; min-width: 0; }
  .altri .ora { font-size: var(--text-base); }
  .turni-scelti .ora { font-size: var(--text-lg); }
  .togli { margin-left: auto; }
  .altri button { margin-left: auto; }
  fieldset { border: none; padding: 0; margin: 0; min-width: 0; }
  fieldset legend { padding: 0; margin-bottom: var(--space-6); }
  .non-scelto { display: flex; align-items: flex-start; gap: var(--space-8); padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn); }
  .non-scelto :global(.ic) { width: 18px; height: 18px; margin-top: 2px; flex-shrink: 0; }
  .non-scelto .t { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; font-size: var(--text-md); }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-6); }
  .obbl { text-transform: none; letter-spacing: 0; font-weight: 500; }
  .chi { display: flex; flex-direction: column; padding: var(--space-8) var(--space-12); border: 1px solid var(--line-strong); border-radius: var(--radius-md); background: var(--surface); min-width: 0; overflow-wrap: anywhere; }
  .due { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-10); }
  .area { min-height: 80px; resize: vertical; font: inherit; }
  .riga-c { display: flex; justify-content: space-between; gap: var(--space-8); }
  .conta { white-space: nowrap; }
  .anteprima { display: flex; flex-direction: column; gap: var(--space-6); padding: var(--space-12) var(--space-14); border-radius: var(--radius-md); background: var(--surface-sunken); font-size: var(--text-sm); line-height: 1.45; }
  .anteprima p { margin: 0; }
  .anteprima .ogg { font-weight: 600; overflow-wrap: anywhere; }
  .corpo-a { white-space: pre-line; overflow-wrap: anywhere; }
  .sx { align-self: flex-start; }
</style>
