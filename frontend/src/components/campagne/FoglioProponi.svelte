<script lang="ts">
  import { untrack } from 'svelte';
  import Conferma from '../Conferma.svelte';
  import Foglio from '../Foglio.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, eCodice, messaggioErrore, type Campagna, type PostoCampagna, type RichiestaCampagna, type TestoCampagna } from '../../lib/api';
  import { turnoBreve } from '../../lib/campagne';
  import { aggiungiGiorni, iso, turnoSettimanale } from '../../lib/date';
  import { ordinale, testoLiberi, toccaTurno, turnoPieno } from '../../lib/graduatoria';
  import { quanti } from '../../lib/plurali';

  /**
   * «Proponi un turno…» a una richiesta nuova in graduatoria (ADR 0026, 6a): la proposta nasce aperta, subito, senza bozza.
   * I turni del corso con i posti; le preferenze della famiglia sono segnate «1ª scelta…», i turni già rifiutati sono spenti
   * («rifiutato»); se ne scelgono esattamente `volte`. La scadenza parte da oggi più la durata delle proposte nuove (se non la
   * si cambia, il server aggiunge i giorni dei gruppi verificati). Email o a voce, come per le riconferme. Un turno pieno si
   * propone solo «in soprannumero…», a due tocchi. Senza indirizzo email il server risponde `SENZA_EMAIL` e si passa ad «A voce».
   */
  let { campagna, richiesta, testo = null, chiudi, fatto }: {
    campagna: Campagna;
    richiesta: RichiestaCampagna;
    /** il testo «proposta» delle impostazioni, se la pagina lo conosce: se non si tocca il server usa il suo */
    testo?: TestoCampagna | null;
    chiudi: () => void;
    fatto: (r: RichiestaCampagna) => void;
  } = $props();

  const oggi = iso(new Date());
  const scadenzaBase = untrack(() => aggiungiGiorni(oggi, campagna.durataNuova));
  const volte = untrack(() => richiesta.volte);
  const esclusi = $derived(new Set(richiesta.turniEsclusi.map((t) => t.lezioneId)));
  const ordineFamiglia = (id: string) => richiesta.preferenze.findIndex((p) => p.lezioneId === id) + 1 || null;

  let turni = $state<PostoCampagna[] | null>(null);
  let scelti = $state<string[]>([]);
  let erroreCarica = $state('');
  let modo = $state<'EMAIL' | 'A_VOCE'>(untrack(() => (richiesta.conEmail ? 'EMAIL' : 'A_VOCE')));
  let oggetto = $state(untrack(() => testo?.oggetto ?? ''));
  let corpo = $state(untrack(() => testo?.testo ?? ''));
  let scadeIl = $state(scadenzaBase);
  let canale = $state<'TELEFONO' | 'SPORTELLO'>('TELEFONO');
  let giorno = $state(oggi);
  let avviso = $state('');
  let pieno = $state(false);

  $effect(() => {
    let vivo = true;
    api.postiCampagna(campagna.id, richiesta.corsoId)
      .then((t) => {
        if (!vivo) return;
        turni = Array.isArray(t) ? t : [];
        // di partenza: le preferenze della famiglia che hanno posto e non sono rifiutate, nell'ordine in cui le ha date
        const ok = richiesta.preferenze.map((p) => p.lezioneId).filter((id) => !esclusi.has(id) && turni!.some((t) => t.lezioneId === id && !turnoPieno(t)));
        scelti = ok.slice(0, volte);
      })
      .catch((e) => { if (vivo) { turni = []; erroreCarica = messaggioErrore(e, 'Non riesco a leggere i turni del corso.'); } });
    return () => { vivo = false; };
  });

  function tocca(id: string) {
    avviso = '';
    pieno = false;
    if (volte <= 1) return void (scelti = scelti[0] === id ? [] : [id]);
    scelti = scelti.includes(id) ? toccaTurno(scelti, id) : scelti.length < volte ? toccaTurno(scelti, id) : scelti;
  }
  const dei = $derived(scelti.map((id) => turni?.find((t) => t.lezioneId === id)).filter((t): t is PostoCampagna => !!t));
  const serveSoprannumero = $derived(dei.some(turnoPieno));
  const sceltiOk = $derived(dei.length === volte);
  const scadenzaOk = $derived(!!scadeIl && scadeIl >= oggi);
  const valido = $derived(sceltiOk && scadenzaOk && (modo === 'A_VOCE' ? !!giorno && giorno <= oggi : richiesta.conEmail));

  const corpoProposta = (soprannumero: boolean) => ({
    turni: [...scelti],
    // la scadenza di base la decide il server (più lunga per i gruppi verificati): si manda solo se la segreteria l'ha cambiata
    scadeIl: scadeIl === scadenzaBase ? null : scadeIl,
    modo,
    ...(modo === 'EMAIL' ? { oggetto: oggetto.trim() || null, testo: corpo.trim() || null } : { canale, giorno }),
    ...(soprannumero ? { soprannumero: true } : {}),
  });

  async function proponi(soprannumero = false): Promise<false | undefined> {
    avviso = '';
    try {
      fatto(await api.proponiTurno(richiesta.id, corpoProposta(soprannumero)));
      return undefined;
    } catch (e) {
      if (eCodice(e, 'TURNO_PIENO')) {
        pieno = true;
        avviso = e.message;
        return false;
      }
      if (eCodice(e, 'SENZA_EMAIL')) {
        // la email non è partita e non si è salvato niente: si passa ad «A voce»
        modo = 'A_VOCE';
        avviso = `${e.message}\nSegna la proposta a voce: telefono o sportello.`;
        return false;
      }
      throw e;
    }
  }

  let erroreSoprannumero = $state('');
  async function inSoprannumero() {
    erroreSoprannumero = '';
    try {
      if ((await proponi(true)) === undefined) chiudi();
    } catch (e) {
      erroreSoprannumero = messaggioErrore(e);
    }
  }

  const sottotitolo = $derived([`${richiesta.nome} ${richiesta.cognome}`, richiesta.codice ?? '', `${richiesta.corso}${volte > 1 ? ` · ${quanti(volte, 'volta', 'volte')} a settimana` : ''}`].filter(Boolean).join(' · '));
  const scegliTesto = $derived(volte > 1 ? `Turni in ${richiesta.corso} · scegline ${volte}` : `Turno in ${richiesta.corso}`);
</script>

<Foglio titolo="Proponi un turno" {chiudi}>
  <ModuloFoglio primario={modo === 'EMAIL' ? 'Manda la proposta' : 'Segna la proposta'} senzaPrimario={serveSoprannumero} {chiudi} onsalva={() => proponi(false)} disabilitato={!valido}
    errore={erroreCarica || erroreSoprannumero} lavoroTesto="Mando…">
    <p class="muted small nomargin sotto-titolo">{sottotitolo}</p>

    <fieldset class="field">
      <legend class="lbl">{scegliTesto}</legend>
      {#if turni === null && !erroreCarica}<span class="muted small">Carico i turni…</span>{/if}
      {#if turni && !turni.length}<span class="muted small">Nessun turno del corso è valido nel periodo.</span>{/if}
      <div class="tessere" role="group" aria-label="Turni del corso">
        {#each turni ?? [] as t (t.lezioneId)}
          {@const on = scelti.includes(t.lezioneId)}
          {@const escluso = esclusi.has(t.lezioneId)}
          {@const scelta = ordineFamiglia(t.lezioneId)}
          <button type="button" class="tessera" class:scelto={on} class:escluso aria-pressed={on} disabled={escluso} onclick={() => tocca(t.lezioneId)}
            aria-label="{turnoSettimanale(t.giornoSettimana, t.inizio, t.fine, true)}{scelta ? `, ${ordinale(scelta)} scelta` : ''}, {escluso ? 'rifiutato' : testoLiberi(t)}">
            <span class="turno"><b>{turnoBreve(t, true)}</b>
              <span class="muted small">{[scelta ? `${ordinale(scelta)} scelta della famiglia` : '', escluso ? 'rifiutato' : testoLiberi(t)].filter(Boolean).join(' · ')}</span></span>
          </button>
        {/each}
      </div>
    </fieldset>

    <div class="seg" style:--n="2" role="group" aria-label="Come proporre">
      <button type="button" aria-pressed={modo === 'EMAIL'} onclick={() => (modo = 'EMAIL')}>Email</button>
      <button type="button" aria-pressed={modo === 'A_VOCE'} onclick={() => (modo = 'A_VOCE')}>A voce</button>
    </div>

    {#if modo === 'EMAIL'}
      {#if !richiesta.conEmail}<p class="muted small nomargin" role="status">Nessun indirizzo email: segna la proposta a voce.</p>{/if}
      <label class="field"><span class="lbl">Oggetto <span class="muted small">facoltativo</span></span>
        <input class="inp" bind:value={oggetto} maxlength="200" aria-label="Oggetto dell'email" autocomplete="off" placeholder="Vuoto: il testo delle impostazioni" /></label>
      <label class="field"><span class="lbl">Testo <span class="muted small">facoltativo</span></span>
        <textarea class="inp testo" bind:value={corpo} rows="6" aria-label="Testo dell'email" placeholder="Vuoto: il testo delle impostazioni"></textarea></label>
    {:else}
      <div class="due">
        <label class="field"><span class="lbl">Come</span>
          <select class="inp" bind:value={canale} aria-label="Canale dell'avviso">
            <option value="TELEFONO">Telefono</option>
            <option value="SPORTELLO">Sportello</option>
          </select></label>
        <label class="field"><span class="lbl">Avvisata il</span>
          <input class="inp m" type="date" bind:value={giorno} max={oggi} aria-label="Giorno dell'avviso" /></label>
      </div>
    {/if}

    <label class="field"><span class="lbl">Risponde entro il</span>
      <input class="inp m" type="date" bind:value={scadeIl} min={oggi} aria-label="Scadenza della proposta" aria-invalid={!scadenzaOk} />
      <span class="muted small">Di base {quanti(campagna.durataNuova, 'giorno', 'giorni')} da oggi, più per i gruppi che ne hanno di più.</span></label>

    {#if avviso && !erroreCarica && !erroreSoprannumero}<MessaggioBlocco testo={avviso} tipo="avviso" chiave={avviso} />{/if}

    {#if serveSoprannumero || pieno}
      <Conferma class="btn btn-secondary" tono="cloro" domanda="Proponi?" onclick={inSoprannumero} disabled={!valido}>Proponi in soprannumero…</Conferma>
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  .nomargin { margin: 0; }
  .sotto-titolo { overflow-wrap: anywhere; }
  fieldset { border: none; padding: 0; margin: 0; min-width: 0; }
  fieldset legend { padding: 0; margin-bottom: var(--space-6); }
  .tessere { display: flex; flex-direction: column; gap: var(--space-6); }
  .tessera { position: relative; display: flex; align-items: center; min-height: 52px; padding: var(--space-6) 40px var(--space-6) var(--space-14); border: 1px solid var(--line-strong);
    border-radius: var(--radius-md); background: var(--surface); font: inherit; color: var(--ink); text-align: left; cursor: pointer; min-width: 0; }
  .tessera.escluso { opacity: 0.5; background: var(--surface-sunken); border-style: dashed; cursor: default; }
  .turno { display: flex; flex-direction: column; min-width: 0; }
  .testo { min-height: 120px; resize: vertical; font: inherit; }
</style>
