<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, messaggioErrore, type Campagna, type PostoCampagna, type RichiestaCampagna } from '../../lib/api';
  import { turnoBreve } from '../../lib/campagne';
  import { iso, turnoSettimanale } from '../../lib/date';
  import { ordinale, testoLiberi, toccaTurno } from '../../lib/graduatoria';
  import { attesaValida, finoAlProposto, MAX_NOTA, turniPerAttesa } from '../../lib/scorrimentoCampagna';

  /**
   * «Metti in lista d'attesa…» (ADR 0026, brief fase 4, R3): una richiesta nuova in graduatoria o scaduta passa alle liste d'attesa dei turni scelti.
   * I turni di partenza sono le sue preferenze non rifiutate (con «qualsiasi turno», tutti quelli del corso); se ne può togliere, ma ne serve almeno uno.
   * «Aspetta fino al» è facoltativo: di base l'ultimo giorno del periodo della campagna; vuoto = resta in lista finché non la si toglie. Nota facoltativa.
   * La richiesta tiene la sua posizione in graduatoria ed esce dalla coda dello scorrimento. Si chiude da sola se riesce.
   */
  let { campagna, richiesta, chiudi, fatto }: {
    campagna: Campagna;
    richiesta: RichiestaCampagna;
    chiudi: () => void;
    fatto: (r: RichiestaCampagna, finoAl: string) => void;
  } = $props();

  const oggi = iso(new Date());
  const esclusi = $derived(new Set(richiesta.turniEsclusi.map((t) => t.lezioneId)));
  const ordineFamiglia = (id: string) => richiesta.preferenze.findIndex((p) => p.lezioneId === id) + 1 || null;

  let turni = $state<PostoCampagna[] | null>(null);
  let scelti = $state<string[]>([]);
  let erroreCarica = $state('');
  let finoAl = $state(untrack(() => finoAlProposto(campagna.al, oggi)));
  let nota = $state('');

  $effect(() => {
    let vivo = true;
    api.postiCampagna(campagna.id, richiesta.corsoId)
      .then((t) => {
        if (!vivo) return;
        turni = Array.isArray(t) ? t : [];
        scelti = turniPerAttesa(richiesta, turni);
      })
      .catch((e) => { if (vivo) { turni = []; erroreCarica = messaggioErrore(e, 'Non riesco a leggere i turni del corso.'); } });
    return () => { vivo = false; };
  });

  const valido = $derived(attesaValida(scelti, finoAl, oggi, nota));
  const nome = $derived(`${richiesta.nome} ${richiesta.cognome}`);
  const sottotitolo = $derived([nome, richiesta.codice ?? '', richiesta.corso, richiesta.posizione ? `${ordinale(richiesta.posizione)} in graduatoria` : ''].filter(Boolean).join(' · '));

  async function salva() {
    const r = await api.mettiInAttesa(richiesta.id, { turni: [...scelti], finoAl: finoAl || null, nota: nota.trim() || null });
    fatto(r, finoAl);
  }
</script>

<Foglio titolo="Metti in lista d'attesa" {chiudi}>
  <ModuloFoglio primario="Metti in lista d'attesa" lavoroTesto="Salvo…" {chiudi} onsalva={salva} disabilitato={!valido} errore={erroreCarica}>
    <p class="muted small nomargin sotto-titolo">{sottotitolo}</p>
    <p class="muted small nomargin">Esce dalla coda dello scorrimento e aspetta un posto nei turni scelti. Resta in graduatoria, con la sua posizione.</p>

    <fieldset class="field">
      <legend class="lbl titolo-c">Turni in cui aspetta <Fumetto tema="i turni dell'attesa">Parte dalle scelte della famiglia (con «qualsiasi turno», tutti i turni del corso). Un turno rifiutato non si può scegliere. Ne serve almeno uno.</Fumetto></legend>
      {#if turni === null && !erroreCarica}<span class="muted small">Carico i turni…</span>{/if}
      {#if turni && !turni.length}<span class="muted small">Nessun turno del corso è valido nel periodo.</span>{/if}
      <div class="tessere" role="group" aria-label="Turni del corso">
        {#each turni ?? [] as t (t.lezioneId)}
          {@const on = scelti.includes(t.lezioneId)}
          {@const escluso = esclusi.has(t.lezioneId)}
          {@const scelta = ordineFamiglia(t.lezioneId)}
          <button type="button" class="tessera" class:scelto={on} class:escluso aria-pressed={on} disabled={escluso} onclick={() => (scelti = toccaTurno(scelti, t.lezioneId))}
            aria-label="{turnoSettimanale(t.giornoSettimana, t.inizio, t.fine, true)}{scelta ? `, ${ordinale(scelta)} scelta` : ''}, {escluso ? 'rifiutato' : testoLiberi(t)}">
            <span class="turno"><b>{turnoBreve(t, true)}</b>
              <span class="muted small">{[scelta ? `${ordinale(scelta)} scelta della famiglia` : '', escluso ? 'rifiutato' : testoLiberi(t)].filter(Boolean).join(' · ')}</span></span>
          </button>
        {/each}
      </div>
    </fieldset>

    <label class="field"><span class="lbl">Aspetta fino al <span class="muted obbl">facoltativo</span></span>
      <input class="inp m" type="date" bind:value={finoAl} min={oggi} aria-label="Aspetta fino al" aria-invalid={!!finoAl && finoAl < oggi} />
      <span class="muted small">Vuoto: resta in lista finché non la si toglie. Dopo questa data esce da sola dalle liste.</span></label>

    <label class="field"><span class="lbl">Nota <span class="muted obbl">facoltativa</span></span>
      <textarea class="inp area" rows="3" maxlength={MAX_NOTA} bind:value={nota} aria-label="Nota sull'attesa"></textarea>
      <span class="muted small conta">{nota.length}/{MAX_NOTA}</span></label>
  </ModuloFoglio>
</Foglio>

<style>
  .nomargin { margin: 0; }
  .sotto-titolo { overflow-wrap: anywhere; }
  fieldset { border: none; padding: 0; margin: 0; min-width: 0; }
  fieldset legend { padding: 0; margin-bottom: var(--space-6); }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-6); }
  .obbl { text-transform: none; letter-spacing: 0; font-weight: 500; }
  .tessere { display: flex; flex-direction: column; gap: var(--space-6); }
  .tessera { position: relative; display: flex; align-items: center; min-height: 52px; padding: var(--space-6) 40px var(--space-6) var(--space-14); border: 1px solid var(--line-strong);
    border-radius: var(--radius-md); background: var(--surface); font: inherit; color: var(--ink); text-align: left; cursor: pointer; min-width: 0; }
  .tessera.escluso { opacity: 0.5; background: var(--surface-sunken); border-style: dashed; cursor: default; }
  .turno { display: flex; flex-direction: column; min-width: 0; }
  .area { min-height: 80px; resize: vertical; font: inherit; }
  .conta { text-align: right; white-space: nowrap; }
</style>
