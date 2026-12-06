<script lang="ts">
  import { untrack } from 'svelte';
  import Conferma from '../Conferma.svelte';
  import Foglio from '../Foglio.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, ErroreApi, messaggioErrore, type Campagna, type PersonaScheda, type PostoCampagna, type TurnoFrequentato } from '../../lib/api';
  import { dataBreve, turnoSettimanale } from '../../lib/date';
  import { quanti } from '../../lib/plurali';

  /**
   * La riconferma tardiva (ADR 0026): una persona che si riconferma a periodo già iniziato, finché la campagna è aperta.
   * Persona, corso della campagna, turno con i posti liberi (o «Posto nel livello, turno da assegnare»), nota obbligatoria.
   * Se il turno non ha posto il server risponde 409 `POSTO_NON_LIBERO`: si propone «Aggiungi in soprannumero» a due tocchi.
   */
  let { campagna, chiudi, fatto }: { campagna: Campagna; chiudi: () => void; fatto: () => void } = $props();

  const NOTA_MAX = 300;
  let cerca = $state('');
  let trovate = $state<PersonaScheda[]>([]);
  let persona = $state<PersonaScheda | null>(null);
  let frequentati = $state<TurnoFrequentato[]>([]);
  let provenienzaId = $state('');
  let corsoId = $state(untrack(() => campagna.corsi[0]?.corsoId ?? ''));
  let turni = $state<PostoCampagna[] | null>(null);
  let lezioneId = $state('');
  let nota = $state('');
  let pieno = $state(false);
  let erroreCarica = $state('');

  let ultima = 0;
  async function ricerca() {
    const q = cerca.trim();
    const n = ++ultima;
    if (q.length < 2) return void (trovate = []);
    try {
      const r = await api.cercaPersone(q);
      if (n === ultima) trovate = Array.isArray(r) ? r : [];
    } catch {
      /* la ricerca riprova al prossimo tasto */
    }
  }

  async function scegli(p: PersonaScheda) {
    persona = p;
    trovate = [];
    cerca = '';
    provenienzaId = '';
    frequentati = [];
    erroreCarica = '';
    try {
      const s = await api.schedaCliente(p.id);
      // il corso da cui viene: i turni che frequenta adesso (senza fine, o con fine dopo il giorno di riferimento)
      frequentati = (s.turni ?? []).filter((t) => !t.al || t.al >= campagna.dataRiferimento);
      provenienzaId = frequentati[0]?.iscrizioneId ?? '';
    } catch (e) {
      erroreCarica = messaggioErrore(e, 'Non riesco a leggere i turni della persona.');
    }
  }

  // i turni del corso scelto, con i posti liberi
  $effect(() => {
    const c = corsoId;
    turni = null;
    lezioneId = '';
    pieno = false;
    if (!c) return;
    api.postiCampagna(campagna.id, c).then((t) => { if (c === corsoId) turni = Array.isArray(t) ? t : []; }).catch(() => { if (c === corsoId) turni = []; });
  });

  const turnoScelto = $derived(turni?.find((t) => t.lezioneId === lezioneId) ?? null);
  const notaOk = $derived(nota.trim().length >= 1 && nota.trim().length <= NOTA_MAX);
  const pronta = $derived(!!persona && !!corsoId && notaOk);
  const testoTurno = (t: PostoCampagna) => `${turnoSettimanale(t.giornoSettimana, t.inizio, t.fine)} · ${t.liberi == null ? 'posti liberi' : t.liberi > 0 ? quanti(t.liberi, 'posto libero', 'posti liberi') : 'completo'}`;

  async function aggiungi(soprannumero: boolean) {
    try {
      await api.riconfermaTardiva(campagna.id, {
        personaId: persona!.id, corsoId, iscrizioneId: provenienzaId || null, lezioneId: lezioneId || null, nota: nota.trim(), ...(soprannumero ? { soprannumero: true } : {}),
      });
      fatto();
    } catch (e) {
      if (e instanceof ErroreApi && e.status === 409 && e.codice === 'POSTO_NON_LIBERO') {
        pieno = true;
        return false;
      }
      throw e;
    }
  }

  let erroreSoprannumero = $state('');
  async function inSoprannumero() {
    erroreSoprannumero = '';
    try {
      await aggiungi(true);
      chiudi();
    } catch (e) {
      erroreSoprannumero = messaggioErrore(e);
    }
  }
</script>

<Foglio titolo="Aggiungi una riconferma tardiva" {chiudi}>
  <ModuloFoglio primario="Aggiungi la riconferma" {chiudi} onsalva={() => aggiungi(false)} disabilitato={!pronta || pieno} errore={erroreCarica || erroreSoprannumero || (pieno ? (turnoScelto ? 'Il turno non ha posti liberi:\nPuoi aggiungere la persona in soprannumero.' : 'Il livello non ha posti liberi:\nPuoi aggiungere la persona in soprannumero.') : '')}>
    {#if persona}
      <div class="field">
        <span class="lbl">Persona</span>
        <div class="scelta"><b>{persona.nome} {persona.cognome}</b><button type="button" class="btn btn-ghost" onclick={() => { persona = null; frequentati = []; provenienzaId = ''; }}>Cambia</button></div>
      </div>
      {#if frequentati.length}
        <label class="field"><span class="lbl">Viene da</span>
          <select class="inp" bind:value={provenienzaId} aria-label="Corso di provenienza">
            {#each frequentati as t (t.iscrizioneId)}<option value={t.iscrizioneId}>{t.corso} · {turnoSettimanale(t.giornoSettimana, t.inizio, t.fine)}</option>{/each}
            <option value="">Nessun corso di provenienza</option>
          </select>
        </label>
      {/if}
    {:else}
      <label class="field"><span class="lbl">Persona</span>
        <input class="inp" bind:value={cerca} oninput={ricerca} placeholder="Cerca per nome o cognome" autocomplete="off" aria-label="Cerca la persona" />
      </label>
      {#if trovate.length}
        <ul class="trovate" aria-label="Persone trovate">
          {#each trovate as p (p.id)}
            <li><button type="button" class="trovata" onclick={() => scegli(p)}><b>{p.nome} {p.cognome}</b>{#if p.dataNascita}<span class="muted small">nata/o il {dataBreve(p.dataNascita)}</span>{/if}</button></li>
          {/each}
        </ul>
      {/if}
    {/if}

    <label class="field"><span class="lbl">Corso</span>
      <select class="inp" bind:value={corsoId} aria-label="Corso della campagna">
        {#each campagna.corsi as c (c.corsoId)}<option value={c.corsoId}>{c.nome}</option>{/each}
      </select>
    </label>

    <label class="field"><span class="lbl">Turno</span>
      <select class="inp" bind:value={lezioneId} aria-label="Turno" onchange={() => (pieno = false)}>
        <option value="">Posto nel livello, turno da assegnare</option>
        {#each turni ?? [] as t (t.lezioneId)}<option value={t.lezioneId}>{testoTurno(t)}</option>{/each}
      </select>
    </label>

    <label class="field"><span class="lbl">Nota</span>
      <textarea class="inp nota" bind:value={nota} maxlength={NOTA_MAX} rows="3" aria-label="Perché la aggiungi" aria-describedby="nota-aiuto"></textarea>
      <span id="nota-aiuto" class="muted small">Il periodo è già iniziato: scrivi perché la aggiungi. <span class="conta">{nota.length}/{NOTA_MAX}</span></span>
    </label>

    {#if pieno}
      <Conferma class="btn btn-secondary" tono="cloro" domanda="Aggiungi?" onclick={inSoprannumero} disabled={!pronta}>Aggiungi in soprannumero…</Conferma>
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  .scelta { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); min-height: 44px; }
  .trovate { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line-soft); border-radius: var(--radius-md); overflow: hidden; }
  .trovata { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-2); width: 100%; min-height: 44px; padding: var(--space-8) var(--space-12); background: none; border: none; border-top: 1px solid var(--line-soft); text-align: left; cursor: pointer; font: inherit; color: inherit; }
  li:first-child .trovata { border-top: none; }
  .trovata:hover { background: var(--surface-sunken); }
  .nota { min-height: 88px; resize: vertical; font: inherit; }
  .conta { margin-left: var(--space-8); white-space: nowrap; }
</style>
