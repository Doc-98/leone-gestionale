<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import RigaSwitch from '../RigaSwitch.svelte';
  import ConfermaPeggiorano from './ConfermaPeggiorano.svelte';
  import RicevutaDomanda from './RicevutaDomanda.svelte';
  import TessereTurni from './TessereTurni.svelte';
  import {
    api, eCodice, ePeggiorano, type AnteprimaNuova, type Campagna, type CanaleCampagna, type GruppoNuovaRichiesta, type NuovaRichiestaInput, type PersonaScheda,
    type PostoCampagna, type RichiestaCampagna,
  } from '../../lib/api';
  import { turnoBreve } from '../../lib/campagne';
  import { dataBreve } from '../../lib/date';
  import {
    arrivataIlBreve, avvisoNuova, daCampoDataOra, mancaPerRegistrare, nelPassato, perCampoDataOra, testoAnteprima, testoPeggiorano, testoPosizione, testoSeVerificato,
  } from '../../lib/graduatoria';
  import { sessione } from '../../lib/sessione.svelte';

  /**
   * «Nuova richiesta» (ADR 0026, fase 2; mockup 3B) e, con `richiesta`, «Modifica la richiesta» (stessi campi, senza persona e
   * corso). La segreteria registra per conto della famiglia: chi frequenta (una persona nota o «Nuova persona»), corso,
   * volte a settimana, turni come tessere da toccare in ordine («Qualsiasi turno» le spegne), il fratello nello stesso turno,
   * i gruppi dichiarati (con «Clienti» anche «verificato ora»), canale, quando è arrivata (adesso; nel passato vuole la
   * nota) e la nota. In fondo, dall'anteprima del server, dove andrebbe la richiesta: «Posti per i nuovi: 15 · sarebbe 7ª».
   * Dopo il 201 si apre la ricevuta (PDF) e il foglio mostra il codice in grande con «Manda per email».
   * L'anteprima si rifà (dopo ~300 ms) a ogni cambio. Gli avvisi che il server darebbe come 409 si vedono prima di registrare.
   */
  let { campagna, richiesta = null, corsoIniziale = '', chiudi, fatto }: {
    campagna: Campagna;
    /** la richiesta da modificare; senza, è una richiesta nuova */
    richiesta?: RichiestaCampagna | null;
    corsoIniziale?: string;
    chiudi: () => void;
    /** la richiesta è stata registrata o modificata (con «Nuova richiesta» il foglio resta aperto sul codice) */
    fatto: (r: RichiestaCampagna) => void;
  } = $props();

  const modifica = untrack(() => richiesta);
  const puoCampagne = $derived(sessione.puo('CAMPAGNE'));
  const puoClienti = $derived(sessione.puo('CLIENTI'));

  // ── chi frequenta ──
  let cerca = $state('');
  let trovate = $state<PersonaScheda[]>([]);
  let persona = $state<PersonaScheda | null>(null);
  let creaPersona = $state(false);
  let nome = $state('');
  let cognome = $state('');
  let nascita = $state('');
  let ultimaRicerca = 0;
  async function ricerca() {
    const q = cerca.trim();
    const n = ++ultimaRicerca;
    if (q.length < 2) return void (trovate = []);
    try {
      const r = await api.cercaPersone(q);
      if (n === ultimaRicerca) trovate = Array.isArray(r) ? r : [];
    } catch {
      /* la ricerca riprova al prossimo tasto */
    }
  }
  function scegliPersona(p: PersonaScheda) {
    persona = p;
    trovate = [];
    cerca = '';
    azzeraLegami();
  }
  function cambiaPersona() {
    persona = null;
    azzeraLegami();
  }
  /** Fratelli e gruppi dipendono dalla persona: cambiandola si ricomincia. */
  function azzeraLegami() {
    stessoTurnoDi = '';
    gruppi = [];
    anteprima = null;
  }
  const haPersona = $derived(!!modifica || !!persona || (creaPersona && !!nome.trim() && !!cognome.trim()));

  // ── corso, volte, turni ──
  let corsoId = $state(untrack(() => modifica?.corsoId ?? (campagna.corsi.some((c) => c.corsoId === corsoIniziale) ? corsoIniziale : (campagna.corsi[0]?.corsoId ?? ''))));
  let volte = $state(untrack(() => modifica?.volte ?? 1));
  let turni = $state<PostoCampagna[] | null>(null);
  let scelti = $state<string[]>(untrack(() => modifica?.preferenze.map((t) => t.lezioneId) ?? []));
  let qualsiasi = $state(untrack(() => modifica?.qualsiasiTurno ?? false));
  let ultimiTurni = 0;
  $effect(() => {
    const c = corsoId;
    const n = ++ultimiTurni;
    turni = null;
    if (!c) return;
    api.postiCampagna(campagna.id, c)
      .then((t) => { if (n === ultimiTurni) turni = Array.isArray(t) ? t : []; })
      .catch(() => { if (n === ultimiTurni) turni = []; });
  });
  function cambiaCorso(id: string) {
    if (id === corsoId) return;
    corsoId = id;
    scelti = [];
  }

  // ── fratello, gruppi, canale, arrivo, nota ──
  let stessoTurnoDi = $state(untrack(() => modifica?.stessoTurnoDi?.richiestaId ?? ''));
  let gruppi = $state<GruppoNuovaRichiesta[]>([]);
  let canale = $state<CanaleCampagna | ''>('');
  let arrivoManuale = $state(false);
  let arrivoValore = $state(perCampoDataOra(new Date()));
  let nota = $state('');
  const adessoTesto = arrivataIlBreve(new Date().toISOString());
  const raccoltaMin = $derived(campagna.raccoltaDal ? `${campagna.raccoltaDal}T00:00` : undefined);

  /** L'istante di arrivo: `null` = adesso. */
  const arrivoIstante = $derived<Date | null>(arrivoManuale && arrivoValore ? daCampoDataOra(arrivoValore) : null);
  const arrivoIso = $derived(arrivoIstante && !Number.isNaN(arrivoIstante.getTime()) ? arrivoIstante.toISOString() : null);
  const nelFuturo = $derived(!!arrivoIstante && arrivoIstante.getTime() > Date.now() + 60_000);
  const nelPassatoOra = $derived(!!arrivoIstante && !nelFuturo && nelPassato(arrivoIstante, new Date()));
  const puoCambiareArrivo = $derived(!modifica || puoCampagne);

  const gruppoScelto = (id: string) => gruppi.find((g) => g.gruppoId === id);
  function alternaGruppo(id: string) {
    gruppi = gruppoScelto(id) ? gruppi.filter((g) => g.gruppoId !== id) : [...gruppi, { gruppoId: id, verificato: false }];
  }
  const impostaVerificato = (id: string, v: boolean) => (gruppi = gruppi.map((g) => (g.gruppoId === id ? { ...g, verificato: v } : g)));

  // ── l'anteprima del server ──
  let anteprima = $state<AnteprimaNuova | null>(null);
  let erroreAnteprima = $state('');
  const corpo = (): NuovaRichiestaInput => ({
    persona: modifica ? { personaId: modifica.personaId } : persona ? { personaId: persona.id } : { nuovaPersona: { nome: nome.trim(), cognome: cognome.trim(), dataNascita: nascita || null } },
    richiedenteId: null, corsoId, volte, preferenze: [...scelti], qualsiasiTurno: qualsiasi, stessoTurnoDi: stessoTurnoDi || null, gruppi: gruppi.map((g) => ({ ...g })),
    canale: canale || modifica?.canale || 'SPORTELLO', arrivataIl: arrivoIso, nota: nota.trim() || null,
  });
  // ogni cambio dei campi toglie la conferma e l'errore del server: valgono per i dati di prima
  $effect(() => {
    JSON.stringify(corpo());
    untrack(() => { peggiorano = null; bloccoServer = ''; });
  });
  let ultimaAnteprima = 0;
  $effect(() => {
    const pronto = haPersona && !!corsoId && turni !== null;
    const c = pronto ? corpo() : null;
    const n = ++ultimaAnteprima;
    if (!c) {
      anteprima = null;
      return;
    }
    const t = setTimeout(async () => {
      try {
        const a = await api.anteprimaNuova(campagna.id, c);
        if (n !== ultimaAnteprima) return;
        anteprima = a;
        erroreAnteprima = '';
      } catch (e) {
        if (n !== ultimaAnteprima) return;
        anteprima = null;
        erroreAnteprima = e instanceof Error ? e.message : '';
      }
    }, 300);
    return () => clearTimeout(t);
  });

  const fratelli = $derived(campagna.fratelliStessoTurno ? (anteprima?.fratelli ?? []) : []);
  const dichiarabili = $derived(anteprima?.gruppiDichiarabili ?? []);
  const avvisi = $derived(anteprima ? anteprima.avvisi.map((a) => avvisoNuova(a, campagna.raccoltaDal)) : []);
  const avvisoBloccante = $derived(!modifica && avvisi.some((a) => a.blocca));

  // ── cosa manca ──
  const cambiaData = $derived(!!modifica && !!arrivoIso);
  const manca = $derived.by(() => {
    if (modifica) {
      if (!qualsiasi && scelti.length < volte) return volte > 1 ? `Tocca almeno ${volte} turni, o scegli «Qualsiasi turno».` : 'Tocca almeno 1 turno, o scegli «Qualsiasi turno».';
      if (cambiaData && !nota.trim()) return 'Scrivi una nota: la data di arrivo cambia.';
      if (nota.length > 300) return 'La nota è troppo lunga (massimo 300 caratteri).';
      return nelFuturo ? 'La data di arrivo non può essere nel futuro.' : null;
    }
    const m = mancaPerRegistrare({ persona: haPersona, corsoId: corsoId || null, volte, preferenze: scelti, qualsiasiTurno: qualsiasi, canale: canale || null, arrivataNelPassato: nelPassatoOra, nota });
    if (m) return m;
    if (arrivoManuale && (!arrivoIso || nelFuturo)) return 'La data di arrivo non può essere nel futuro.';
    return null;
  });

  // ── registrare ──
  let registrata = $state<RichiestaCampagna | null>(null);
  let peggiorano = $state<number | null>(null);
  let bloccoServer = $state('');
  async function salva(confermaPeggiorano = false): Promise<false | undefined> {
    bloccoServer = '';
    try {
      if (modifica) {
        const r = await api.modificaRichiesta(modifica.id, {
          volte, preferenze: [...scelti], qualsiasiTurno: qualsiasi, stessoTurnoDi: stessoTurnoDi || null, richiedenteId: null,
          gruppi: gruppi.map((g) => ({ ...g })), arrivataIl: puoCampagne ? arrivoIso : null, nota: nota.trim() || null, ...(confermaPeggiorano ? { confermaPeggiorano: true } : {}),
        });
        fatto(r);
        return undefined;
      }
      const r = await api.nuovaRichiesta(campagna.id, { ...corpo(), canale: canale as CanaleCampagna, ...(confermaPeggiorano ? { confermaPeggiorano: true } : {}) });
      peggiorano = null;
      registrata = r;
      // il foglio resta aperto sul codice, con «Apri la ricevuta»: il browser blocca le finestre aperte dopo una chiamata
      fatto(r);
      return false;
    } catch (e) {
      const p = ePeggiorano(e);
      if (p != null) {
        peggiorano = p;
        return false;
      }
      if (eCodice(e, 'GIA_RICHIESTA') || eCodice(e, 'HA_RICONFERMA') || eCodice(e, 'RACCOLTA_NON_APERTA')) {
        bloccoServer = e.message;
        return false;
      }
      throw e;
    }
  }

  /** Un solo messaggio per volta, in quest'ordine: errore del server, posizioni che peggiorano, avvisi dell'anteprima, cosa manca. */
  const unico = $derived<'errore' | 'peggiorano' | 'avvisi' | 'manca' | null>(
    bloccoServer || erroreAnteprima ? 'errore' : peggiorano != null ? 'peggiorano' : avvisi.length && !modifica ? 'avvisi' : manca ? 'manca' : null,
  );
  const titolo = $derived(registrata ? 'Domanda registrata' : modifica ? 'Modifica la richiesta' : 'Nuova richiesta');
  const posizioneRegistrata = $derived(registrata
    ? testoPosizione(registrata.posizione, registrata.totaleInGraduatoria ?? registrata.posizione ?? 0, !!campagna.precedenzeFotografateIl, campagna.chiusuraPrecedenze)
    : '');
  const nomeRegistrata = $derived(registrata ? `${registrata.nome} ${registrata.cognome}` : '');
  const piccoloAnteprima = $derived(anteprima && !modifica ? testoAnteprima(anteprima) : '');
</script>

{#snippet selezioneVolte()}
  <div class="field"><span class="lbl">Volte a settimana</span>
    {#if volte > 3}
      <select class="inp" bind:value={volte} aria-label="Volte a settimana">
        {#each [1, 2, 3, 4, 5, 6, 7] as n (n)}<option value={n}>{n}</option>{/each}
      </select>
    {:else}
      <div class="seg" style:--n="3" role="group" aria-label="Volte a settimana">
        {#each [1, 2, 3] as n (n)}<button type="button" aria-pressed={volte === n} onclick={() => (volte = n)}>{n}</button>{/each}
      </div>
    {/if}
  </div>
{/snippet}

<Foglio {titolo} {chiudi}>
  {#if registrata}
    <div class="registrata">
      <span class="lbl">Il codice di domanda</span>
      <div class="codice-grande m" data-testid="codice-domanda">{registrata.codice}</div>
      <p class="nomargin"><b>{nomeRegistrata}</b>{#if posizioneRegistrata}<span class="muted"> · {posizioneRegistrata}</span>{/if}</p>
      <p class="muted small nomargin">Apri la ricevuta, stampala o mandala per email. Dai il codice alla famiglia: serve per sapere a che punto è.</p>
      <div class="lbl">Ricevuta della domanda</div>
      <RicevutaDomanda richiestaId={registrata.id} codice={registrata.codice} />
      <button type="button" class="btn btn-accent" onclick={chiudi}>Chiudi</button>
    </div>
  {:else}
    <ModuloFoglio primario={modifica ? 'Salva le modifiche' : 'Registra e stampa la ricevuta'} {chiudi} onsalva={() => salva(false)} disabilitato={!!manca || avvisoBloccante || peggiorano != null}
      errore={unico === 'errore' ? bloccoServer || erroreAnteprima : ''}>
      {#if !modifica}
        <div class="field">
          <span class="lbl">Chi frequenta</span>
          {#if persona}
            <div class="scelta"><span class="inp pers"><b>{persona.nome} {persona.cognome}</b>{#if persona.dataNascita}<span class="small muted nascita">nata/o il {dataBreve(persona.dataNascita)}</span>{/if}</span>
              <button type="button" class="btn btn-secondary" onclick={cambiaPersona}>Cambia</button></div>
          {:else if creaPersona}
            <div class="due">
              <label class="field"><span class="muted small">Nome</span><input class="inp" bind:value={nome} autocomplete="off" aria-label="Nome" /></label>
              <label class="field"><span class="muted small">Cognome</span><input class="inp" bind:value={cognome} autocomplete="off" aria-label="Cognome" /></label>
            </div>
            <label class="field"><span class="muted small">Data di nascita</span><input class="inp m" type="date" bind:value={nascita} max={new Date().toISOString().slice(0, 10)} aria-label="Data di nascita" /></label>
            <button type="button" class="btn btn-sm btn-secondary sx" onclick={() => (creaPersona = false)}>Cerca tra le persone</button>
          {:else}
            <input class="inp" bind:value={cerca} oninput={ricerca} placeholder="Cerca per nome o cognome" autocomplete="off" aria-label="Cerca la persona" />
            {#if trovate.length}
              <ul class="trovate" aria-label="Persone trovate">
                {#each trovate as p (p.id)}
                  <li><button type="button" class="trovata" onclick={() => scegliPersona(p)}><b>{p.nome} {p.cognome}</b>{#if p.dataNascita}<span class="muted small">nata/o il {dataBreve(p.dataNascita)}</span>{/if}</button></li>
                {/each}
              </ul>
            {/if}
            <button type="button" class="btn btn-sm btn-secondary sx" onclick={() => (creaPersona = true)}>Nuova persona</button>
          {/if}
        </div>

        <div class="due-uno">
          <label class="field"><span class="lbl">Corso</span>
            <select class="inp" value={corsoId} onchange={(e) => cambiaCorso(e.currentTarget.value)} aria-label="Corso">
              {#each campagna.corsi as c (c.corsoId)}<option value={c.corsoId}>{c.nome}</option>{/each}
            </select>
          </label>
          {@render selezioneVolte()}
        </div>
      {:else}
        <p class="muted small nomargin">{modifica.nome} {modifica.cognome} · {modifica.corso}{modifica.codice ? ` · ${modifica.codice}` : ''}</p>
        {@render selezioneVolte()}
      {/if}

      <TessereTurni turni={turni ?? []} bind:scelti bind:qualsiasi caricamento={turni === null} />

      {#if fratelli.length}
        <label class="field"><span class="lbl">Fratello nello stesso turno</span>
          <select class="inp" bind:value={stessoTurnoDi} aria-label="Fratello nello stesso turno">
            <option value="">Nessuno</option>
            {#each fratelli as f (f.richiestaId)}<option value={f.richiestaId}>{f.nome} · {f.corso}{f.turno ? ` · ${turnoBreve(f.turno)}` : ''}</option>{/each}
          </select>
        </label>
      {/if}

      {#if dichiarabili.length}
        <div class="field">
          <span class="lbl">Gruppi dichiarati</span>
          <div class="chips" role="group" aria-label="Gruppi dichiarati">
            {#each dichiarabili as g (g.gruppoId)}
              {@const bloccato = !!g.appartenenza}
              <button type="button" class="chip" aria-pressed={bloccato || !!gruppoScelto(g.gruppoId)} disabled={bloccato} onclick={() => alternaGruppo(g.gruppoId)}>
                {g.nome}{#if g.appartenenza}<span class="piccolo"> · {g.appartenenza.verificata ? 'verificato' : 'da verificare'}</span>{/if}
              </button>
            {/each}
          </div>
          {#each dichiarabili.filter((g) => gruppoScelto(g.gruppoId)) as g (g.gruppoId)}
            <span class="muted small">{g.frase}</span>
            {#if puoClienti}
              <RigaSwitch etichetta="«{g.nome}» verificato ora" acceso={!!gruppoScelto(g.gruppoId)?.verificato} onchange={(v) => impostaVerificato(g.gruppoId, v)} />
            {/if}
          {/each}
        </div>
      {/if}

      <div class="due">
        {#if !modifica}
          <label class="field"><span class="lbl">Canale</span>
            <select class="inp" bind:value={canale} aria-label="Canale">
              <option value="" disabled>Scegli…</option>
              <option value="SPORTELLO">Sportello</option>
              <option value="TELEFONO">Telefono</option>
              <option value="EMAIL">Email</option>
              <option value="MODULO">Modulo</option>
            </select>
          </label>
        {/if}
        <div class="field"><span class="lbl">Arrivata il</span>
          {#if arrivoManuale}
            <input class="inp m" type="datetime-local" bind:value={arrivoValore} max={perCampoDataOra(new Date())} min={raccoltaMin} aria-label="Quando è arrivata" aria-invalid={nelFuturo} />
            <button type="button" class="btn btn-secondary sx" onclick={() => (arrivoManuale = false)}>{modifica ? 'Lascia com\'è' : 'Adesso'}</button>
          {:else}
            <span class="inp m arrivo">{modifica ? arrivataIlBreve(modifica.arrivataIl) : adessoTesto}</span>
            {#if puoCambiareArrivo}<button type="button" class="btn btn-secondary sx" onclick={() => { arrivoManuale = true; arrivoValore = perCampoDataOra(new Date(modifica?.arrivataIl ?? Date.now())); }}>Cambia la data</button>{/if}
          {/if}
        </div>
      </div>

      <label class="field"><span class="lbl">Nota{#if nelPassatoOra || cambiaData}{' '}<span class="muted small">obbligatoria</span>{/if}</span>
        <textarea class="inp nota" rows="3" maxlength="300" bind:value={nota} aria-label="Nota" aria-invalid={(nelPassatoOra || cambiaData) && !nota.trim()}></textarea>
        <span class="muted small conta">{nota.length}/300</span>
      </label>

      {#if piccoloAnteprima}
        <div class="anteprima small" role="status"><b>{piccoloAnteprima.slice(0, piccoloAnteprima.indexOf(' · '))}</b>{piccoloAnteprima.slice(piccoloAnteprima.indexOf(' · '))}
          {#if anteprima?.seVerificato}<br /><span class="se-verificato">{testoSeVerificato(anteprima.seVerificato.posizione, anteprima.gruppiDichiarabili.filter((g) => gruppoScelto(g.gruppoId)).length || 1)}</span>{/if}</div>
      {/if}
      {#if unico === 'peggiorano'}
        {#if puoCampagne}
          <ConfermaPeggiorano quante={peggiorano!} azione={modifica ? 'Salva comunque' : 'Registra comunque'} conferma={() => salva(true)} />
        {:else}
          <MessaggioBlocco tipo="avviso" chiave={peggiorano} testo="{testoPeggiorano(peggiorano!)}:\nSolo chi gestisce le campagne può confermare. Cambia i dati e riprova, oppure chiedi a chi ha il permesso." />
        {/if}
      {:else if unico === 'avvisi'}<MessaggioBlocco testo={avvisi.map((a) => a.testo).join('\n')} tipo="avviso" chiave={avvisi.length} />
      {:else if unico === 'manca'}<p class="muted small nomargin" data-testid="manca">{manca}</p>{/if}
    </ModuloFoglio>
  {/if}
</Foglio>

<style>
  .nomargin { margin: 0; }
  .sx { align-self: flex-start; }
  .scelta { display: flex; align-items: center; gap: var(--space-8); }
  .pers { flex: 1 1 auto; display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); min-width: 0; }
  .nascita { white-space: nowrap; }
  .trovate { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line-soft); border-radius: var(--radius-md); overflow: hidden; }
  .trovata { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-2); width: 100%; min-height: 44px; padding: var(--space-8) var(--space-12); background: none; border: none; border-top: 1px solid var(--line-soft); text-align: left; cursor: pointer; font: inherit; color: inherit; }
  li:first-child .trovata { border-top: none; }
  .trovata:hover { background: var(--surface-sunken); }
  .due-uno { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: var(--space-10); }
  @media (max-width: 479px) { .due-uno { grid-template-columns: minmax(0, 1fr); } }
  .chips { display: flex; flex-wrap: wrap; gap: var(--space-6); }
  .piccolo { font-weight: 500; opacity: 0.8; }
  .arrivo { display: flex; align-items: center; }
  .nota { min-height: 64px; resize: vertical; font: inherit; }
  .conta { text-align: right; white-space: nowrap; }
  .anteprima { padding: var(--space-8) var(--space-12); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .se-verificato { color: var(--cloro-ink); font-weight: 600; }
  .registrata { display: flex; flex-direction: column; gap: var(--space-10); }
  .codice-grande { font-family: var(--font-mono); font-size: var(--text-4xl); font-weight: 500; letter-spacing: 0.04em; overflow-wrap: anywhere; padding: var(--space-12) var(--space-14); border: 2px solid var(--ink); border-radius: var(--radius-md); }
</style>
