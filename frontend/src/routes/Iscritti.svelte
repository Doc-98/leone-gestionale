<script lang="ts">
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import Icona from '../components/Icona.svelte';
  import Azione from '../components/Azione.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import { untrack } from 'svelte';
  import { api, eTurnoPieno, messaggioErrore, type ElencoIscritti, type PersonaScheda, type VoceAttesa } from '../lib/api';
  import { dataBreve, dataDi } from '../lib/date';
  import { eta } from '../lib/attesa';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { quanti } from '../lib/plurali';
  import { testoPostiTenuti } from '../lib/campagne';
  import { giornoEsteso, iso, ora } from '../lib/date';

  /**
   * Gli iscritti a un turno del corso in una data: per l'istruttore il registro delle presenze, per la segreteria
   * le iscrizioni (nuove, soprannumero, lista d'attesa, ritiri). Si mostrano solo nome ed età: niente contatti.
   * «Iscrivi qualcuno…» apre il modulo (`ModuloFoglio`) al posto dell'elenco, dentro lo stesso foglio. Il messaggio è uno solo
   * per pagina (`messaggio` e `segnala` della pagina); da soli resta qui.
   */
  let { lezioneId, data, cambiato, principale = true, messaggio = null, segnala }: {
    lezioneId: string;
    data: string;
    cambiato?: () => void;
    /** Il messaggio della pagina (uno solo): qui si vede quello della card «iscritti» */
    messaggio?: MessaggioPagina | null;
    segnala?: (m: MessaggioPagina | null) => void;
    /** Falso se nello stesso foglio c'è un altro principale (le impostazioni del turno aperte): «Salva le presenze» è secondario. */
    principale?: boolean;
  } = $props();

  const DOVE = 'iscritti';
  /** Senza `segnala` (gli iscritti da soli) il messaggio resta qui; con la pagina ce n'è uno solo */
  let locale = $state<MessaggioPagina | null>(null);
  const msg = $derived(messaggioIn(segnala ? messaggio : locale, DOVE));
  function imposta(tipo: MessaggioPagina['tipo'] | null, testo = '') {
    const m = tipo ? { dove: DOVE, tipo, testo } : null;
    if (segnala) segnala(m);
    else locale = m;
  }
  const errore = (e: unknown, predefinito?: string) => imposta('err', messaggioErrore(e, predefinito));

  let elenco = $state<ElencoIscritti | null>(null);
  /** Non si riescono a caricare gli iscritti: sta al posto dell'elenco, non è l'esito di un'azione */
  let erroreCarico = $state('');
  /** Un errore del modulo «Iscrivi» che non passa dal salvataggio (la scelta di una persona trovata) */
  let erroreModulo = $state('');
  let presenze = $state<Record<string, boolean>>({});
  let salvando = $state(false);
  /** Il modulo «Iscrivi» sta lavorando (salvataggio, persona trovata, lista d'attesa) */
  let lavoroModulo = $state(false);

  // iscrizione
  let aperta = $state(false);
  let cerca = $state('');
  let trovate = $state<PersonaScheda[]>([]);
  let nuova = $state({ nome: '', cognome: '', dataNascita: '' });
  let completo = $state<null | { soprannumero: () => Promise<void>; attesa?: () => Promise<void> }>(null);
  let attesa = $state<VoceAttesa[]>([]);

  const giorno = untrack(() => data);
  const oggi = iso(new Date());

  async function carica() {
    try {
      elenco = await api.iscritti(lezioneId, giorno);
      presenze = Object.fromEntries(elenco.iscritti.filter((i) => i.presente != null).map((i) => [i.personaId, i.presente!]));
      attesa = elenco.puoIscrivere ? await api.attesaDelTurno(lezioneId) : [];
    } catch (e) {
      erroreCarico = messaggioErrore(e, 'Non riesco a caricare gli iscritti.');
    }
  }
  carica();

  const modificate = $derived(
    elenco ? elenco.iscritti.filter((i) => presenze[i.personaId] !== undefined && presenze[i.personaId] !== i.presente).length : 0,
  );
  const presenti = $derived(Object.values(presenze).filter(Boolean).length);

  async function salvaPresenze() {
    if (!elenco) return;
    salvando = true;
    imposta(null);
    try {
      const lista = elenco.iscritti.filter((i) => presenze[i.personaId] !== undefined).map((i) => ({ personaId: i.personaId, presente: presenze[i.personaId] }));
      elenco = await api.segnaPresenze(lezioneId, giorno, lista);
      imposta('ok', `Presenze salvate: ${presenti} su ${elenco.iscritti.length}.`);
    } catch (e) {
      errore(e);
    } finally {
      salvando = false;
    }
  }

  function tuttiPresenti() {
    if (elenco) presenze = Object.fromEntries(elenco.iscritti.map((i) => [i.personaId, true]));
  }

  let ultimaRicerca = 0;
  async function cercaPersone() {
    const q = cerca.trim();
    const n = ++ultimaRicerca;
    if (q.length < 2) return (trovate = []);
    try {
      const r = await api.cercaPersone(q);
      if (n === ultimaRicerca) trovate = r;
    } catch {
      trovate = [];
    }
  }

  type Chi = { personaId?: string; nuovaPersona?: { nome: string; cognome: string; dataNascita: string | null } };
  const dal = () => (giorno < oggi ? oggi : giorno);

  function chiudiModulo() {
    aperta = false;
    cerca = '';
    trovate = [];
    nuova = { nome: '', cognome: '', dataNascita: '' };
    erroreModulo = '';
  }

  /** Esegue un'azione dell'elenco: un errore è il messaggio del foglio. */
  async function corri(azione: () => Promise<unknown>) {
    try {
      await azione();
    } catch (e) {
      errore(e);
    }
  }

  /**
   * Iscrive. Se il turno è pieno il messaggio dice le due strade (soprannumero o lista d'attesa) e le propone come pulsanti
   * (`completo`): non è un errore da ripetere, e si torna all'elenco. Ogni altro errore sale a chi ha chiamato.
   */
  async function iscrivi(chi: Chi, forza = false) {
    imposta(null);
    completo = null;
    try {
      const i = await api.iscrivi(lezioneId, { ...chi, dal: dal(), forza });
      imposta('ok', `${i.nome} ${i.cognome} iscritto${forza ? ' in soprannumero' : ''}.`);
      chiudiModulo();
      await carica();
      cambiato?.();
    } catch (e) {
      if (!eTurnoPieno(e)) throw e;
      imposta('err', e.message);
      completo = { soprannumero: () => corri(() => iscrivi(chi, true)), attesa: () => corri(() => inAttesa(chi)) };
      chiudiModulo();
    }
  }

  async function inAttesa(chi: Chi) {
    imposta(null);
    completo = null;
    const v = await api.aggiungiAttesa(lezioneId, chi);
    imposta('ok', `${v.nome} ${v.cognome} in lista d'attesa (${v.posizione}° in ordine di arrivo).`);
    chiudiModulo();
    await carica();
  }

  async function daAttesa(v: VoceAttesa, forza = false) {
    imposta(null);
    completo = null;
    try {
      await api.iscriviDaAttesa(v.id, { dal: dal(), forza });
      imposta('ok', `${v.nome} ${v.cognome} iscritto dalla lista d'attesa${forza ? ' in soprannumero' : ''}.`);
      await carica();
      cambiato?.();
    } catch (e) {
      if (eTurnoPieno(e)) {
        imposta('err', e.message);
        completo = { soprannumero: () => daAttesa(v, true) };
      } else errore(e);
    }
  }

  const rinuncia = (v: VoceAttesa) => corri(async () => {
    await api.rinunciaAttesa(v.id);
    imposta('ok', `${v.nome} ${v.cognome} rimosso dalla lista d'attesa.`);
    await carica();
  });

  const ritira = (iscrizioneId: string) => corri(async () => {
    await api.terminaIscrizione(iscrizioneId, oggi);
    imposta('ok', 'Ritirato: da domani non risulta più iscritto.');
    await carica();
    cambiato?.();
  });

  const nuovaPersona = () => ({ nuovaPersona: { nome: nuova.nome, cognome: nuova.cognome, dataNascita: nuova.dataNascita || null } });
  /** Una persona trovata nell'anagrafica: si iscrive subito; un errore resta nel modulo */
  async function iscriviTrovata(id: string) {
    if (lavoroModulo) return;
    erroreModulo = '';
    lavoroModulo = true;
    try {
      await iscrivi({ personaId: id });
    } catch (e) {
      erroreModulo = messaggioErrore(e);
    } finally {
      lavoroModulo = false;
    }
  }
  /** «Metti in lista d'attesa» dal modulo (turno al completo) */
  async function attesaDalModulo() {
    if (lavoroModulo) return;
    erroreModulo = '';
    lavoroModulo = true;
    try {
      await inAttesa(nuovaPersona());
    } catch (e) {
      erroreModulo = messaggioErrore(e);
    } finally {
      lavoroModulo = false;
    }
  }
  /** Il salvataggio del modulo passa dallo stesso stato di lavoro: né un secondo invio né la chiusura mentre lavora */
  async function iscriviDalModulo() {
    if (lavoroModulo) return;
    lavoroModulo = true;
    try {
      await iscrivi(nuovaPersona());
    } finally {
      lavoroModulo = false;
    }
  }
</script>

{#if elenco && aperta}
  {@const pieno = elenco.posti != null && elenco.iscritti.length + (elenco.postiTenuti ?? 0) >= elenco.posti}
  <h3 class="iscrivi-t">Iscrivi a questo turno</h3>
  {#if msg}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}
  <ModuloFoglio primario="Iscrivi al turno" lavoroTesto="Iscrivo…" disabilitato={!nuova.nome.trim() || !nuova.cognome.trim()} chiudi={chiudiModulo}
                errore={erroreModulo} inCorso={lavoroModulo} escAnnulla onsalva={iscriviDalModulo}>
    <label class="field"><span class="lbl">Cerca nell'anagrafica</span>
      <input class="inp" bind:value={cerca} oninput={cercaPersone} placeholder="Nome e cognome" autocomplete="off" />
    </label>
    {#each trovate as p (p.id)}
      <button type="button" class="trovata" disabled={lavoroModulo} onclick={() => iscriviTrovata(p.id)}>
        <span>{p.cognome} {p.nome}</span><span class="muted small">{p.dataNascita ? dataBreve(p.dataNascita) : ''}</span>
      </button>
    {/each}
    <div class="sep"><span class="lbl">Oppure una persona nuova</span>
      <Fumetto tema="la persona nuova">Contatti, tutori e certificato si completano poi dalla scheda in «Clienti».</Fumetto></div>
    <div class="due">
      <input class="inp" bind:value={nuova.nome} placeholder="Nome" aria-label="Nome" />
      <input class="inp" bind:value={nuova.cognome} placeholder="Cognome" aria-label="Cognome" />
    </div>
    <label class="field"><span class="lbl">Data di nascita</span><input class="inp" type="date" bind:value={nuova.dataNascita} max={oggi} /></label>
    {#snippet sotto()}
      {#if pieno}
        <button type="button" class="btn btn-secondary" disabled={!nuova.nome.trim() || !nuova.cognome.trim() || lavoroModulo} onclick={attesaDalModulo}>Metti in lista d'attesa</button>
      {/if}
    {/snippet}
  </ModuloFoglio>
{:else if elenco}
  {@const pieno = elenco.posti != null && elenco.iscritti.length + (elenco.postiTenuti ?? 0) >= elenco.posti}
  <div class="testa">
    <div>
      <div class="cap">{giornoEsteso(elenco.data)} · <span class="m">{ora(elenco.inizio)}–{ora(elenco.fine)}</span></div>
      <div class="muted small">{elenco.posti != null ? `${elenco.iscritti.length} su ${elenco.posti} posti` : quanti(elenco.iscritti.length, 'iscritto', 'iscritti')}{pieno ? ' · al completo' : ''}{#if elenco.postiTenuti}{' · '}{testoPostiTenuti(elenco.postiTenuti)} <Fumetto tema="i posti tenuti">Posti tenuti dalle riconferme della campagna finché la famiglia risponde.</Fumetto>{/if}</div>
    </div>
    {#if elenco.puoSegnarePresenze}<span class="pill">{quanti(presenti, 'presente', 'presenti')}</span>{/if}
  </div>

  {#if !elenco.siTiene}<p class="hint nomargin">In questa data il turno non si tiene: le presenze non si segnano.</p>
  {:else if !elenco.puoSegnarePresenze && elenco.data > oggi}<p class="muted small nomargin">Le presenze si segnano il giorno della lezione.</p>{/if}
  {#if msg}
    <MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />
    {#if msg.tipo === 'err' && completo}
      <div class="row a-capo">
        {#if completo.attesa}<button class="btn btn-secondary grow" onclick={completo.attesa}>Metti in lista d'attesa</button>{/if}
        <button class="btn btn-secondary grow" onclick={completo.soprannumero}>Iscrivi in soprannumero</button>
      </div>
    {/if}
  {/if}

  {#if !elenco.iscritti.length}
    <div class="card"><StatoVuoto testo="Nessun iscritto." /></div>
  {:else}
  <ul class="card elenco">
    {#each elenco.iscritti as i (i.iscrizioneId)}
      <li>
        <span class="chi">
          <span class="nome"><span class="nome-2r">{i.cognome} {i.nome}</span></span>
          <span class="muted small">{eta(i.eta)}{i.al ? ` · fino al ${dataBreve(i.al)}` : ''}{i.dal > elenco.data ? ` · dal ${dataBreve(i.dal)}` : ''}</span>
        </span>
        {#if elenco.puoSegnarePresenze}
          <span class="seg pa" role="group" aria-label="Presenza di {i.nome} {i.cognome}">
            <button aria-pressed={presenze[i.personaId] === true} onclick={() => (presenze = { ...presenze, [i.personaId]: true })}>Presente</button>
            <button aria-pressed={presenze[i.personaId] === false} onclick={() => (presenze = { ...presenze, [i.personaId]: false })}>Assente</button>
          </span>
        {/if}
        {#if elenco.puoIscrivere && !i.al}
          <Azione icona="persona-meno" tono="danger" etichetta={`Ritira ${i.nome} ${i.cognome} dal corso`} conferma="Ritira?" onclick={() => ritira(i.iscrizioneId)} />
        {/if}
      </li>
    {/each}
  </ul>
  {/if}

  {#if elenco.puoSegnarePresenze && elenco.iscritti.length}
    <div class="row a-capo">
      <button class="btn btn-secondary grow" onclick={tuttiPresenti}><Icona nome="check" />Segna tutti presenti</button>
      <button class="btn grow {!principale ? 'btn-secondary' : 'btn-accent'}" disabled={salvando || !modificate} onclick={salvaPresenze}>
        {salvando ? 'Salvo…' : modificate ? `Salva le presenze (${modificate})` : elenco.iscritti.some((i) => i.presente != null) ? 'Presenze salvate' : 'Salva le presenze'}
      </button>
    </div>
  {/if}

  {#if elenco.puoIscrivere && attesa.length}
    <section class="attesa">
      <div class="lbl">Lista d'attesa · {attesa.length}</div>
      <ul class="card elenco">
        {#each attesa as v (v.id)}
          <li>
            <span class="pos m">{v.posizione}</span>
            <span class="chi">
              <span class="nome"><span class="nome-2r">{v.cognome} {v.nome}</span></span>
              <span class="muted small">{eta(v.eta)}{v.eta != null ? ' · ' : ''}dal {dataBreve(dataDi(v.aggiuntaIl))}{v.avvisataIl ? ` · avvisato il ${dataBreve(dataDi(v.avvisataIl))}` : ''}{v.note ? ` · ${v.note}` : ''}</span>
            </span>
            <span class="gruppo-azioni">
              <Azione icona="persona-piu" tono="cloro" etichetta={`Iscrivi ${v.nome} ${v.cognome}`} onclick={() => daAttesa(v)} />
              <Azione icona="cestino" tono="danger" etichetta={`Rimuovi ${v.nome} ${v.cognome} dalla lista d'attesa`} conferma="Rimuovi?" onclick={() => rinuncia(v)} />
            </span>
          </li>
        {/each}
      </ul>
      <a class="btn btn-secondary btn-sm sx" href="#/attesa"><Icona nome="freccia" />Apri le liste d'attesa</a>
    </section>
  {/if}

  {#if elenco.puoIscrivere}
    <button type="button" class="aggiungi-riga" onclick={() => (imposta(null), (aperta = true))}><Icona nome="piu" /><span>Iscrivi qualcuno…</span></button>
  {/if}
{:else if erroreCarico}
  <MessaggioBlocco testo={erroreCarico} />
{:else}
  <div class="card"><StatoVuoto caricamento /></div>
{/if}

<style>
  .testa { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-12); }
  .cap { font-weight: 600; }
  .cap::first-letter { text-transform: uppercase; }
  .elenco { list-style: none; margin: 0; padding: 0; overflow: hidden; }
  .elenco li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8) var(--space-10); padding: var(--space-8) var(--space-12); border-top: 1px solid var(--line-soft); min-height: 52px; }
  .elenco li:first-child { border-top: none; }
  .chi { flex: 1 1 140px; min-width: 0; display: flex; flex-direction: column; }
  .nome { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* Presente / Assente: un segmentato neutro (come tutti), da 44 px; senza nessuna voce scelta = non segnato */
  .pa { grid-template-columns: auto auto; flex-shrink: 0; }
  .pa button { padding: 0 var(--space-10); }
  .iscrivi-t { margin: 0; font-size: var(--text-lg); }
  .trovata { display: flex; justify-content: space-between; align-items: center; gap: var(--space-8); min-height: 44px; padding: var(--space-8) var(--space-10); border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font: inherit; cursor: pointer; text-align: left; }
  .trovata:hover { border-color: var(--cloro); }
  .trovata:disabled { opacity: 0.6; cursor: default; }
  .sep { display: flex; align-items: center; gap: var(--space-4); margin-top: var(--space-6); }
  .attesa { display: flex; flex-direction: column; gap: var(--space-6); }
  .pos { width: 26px; height: 26px; border-radius: 50%; background: var(--surface-sunken); display: inline-flex; align-items: center; justify-content: center;
    font-size: var(--text-sm); font-weight: 700; flex-shrink: 0; }
</style>
