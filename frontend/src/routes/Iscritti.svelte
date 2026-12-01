<script lang="ts">
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import Icona from '../components/Icona.svelte';
  import Azione from '../components/Azione.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { untrack } from 'svelte';
  import { api, eTurnoPieno, messaggioErrore, type ElencoIscritti, type PersonaScheda, type VoceAttesa } from '../lib/api';
  import { dataBreve, dataDi } from '../lib/date';
  import { eta } from '../lib/attesa';
  import { quanti } from '../lib/plurali';
  import { giornoEsteso, iso, ora } from '../lib/date';

  /**
   * Gli iscritti a un turno del corso in una data: per l'istruttore il registro delle presenze, per la segreteria
   * le iscrizioni (nuove, soprannumero, lista d'attesa, ritiri). Si mostrano solo nome ed età: niente contatti.
   */
  let { lezioneId, data, cambiato, principale = true }: {
    lezioneId: string;
    data: string;
    cambiato?: () => void;
    /** Falso se nello stesso foglio c'è un altro principale (le impostazioni del turno aperte): «Salva le presenze» è secondario. */
    principale?: boolean;
  } = $props();

  let elenco = $state<ElencoIscritti | null>(null);
  let errore = $state('');
  let messaggio = $state('');
  let presenze = $state<Record<string, boolean>>({});
  let salvando = $state(false);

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
      errore = messaggioErrore(e, 'Non riesco a caricare gli iscritti.');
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
    errore = '';
    try {
      const lista = elenco.iscritti.filter((i) => presenze[i.personaId] !== undefined).map((i) => ({ personaId: i.personaId, presente: presenze[i.personaId] }));
      elenco = await api.segnaPresenze(lezioneId, giorno, lista);
      messaggio = `Presenze salvate: ${presenti} su ${elenco.iscritti.length}.`;
    } catch (e) {
      errore = messaggioErrore(e);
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
  }

  async function iscrivi(chi: Chi, forza = false) {
    errore = '';
    completo = null;
    try {
      const i = await api.iscrivi(lezioneId, { ...chi, dal: dal(), forza });
      messaggio = `${i.nome} ${i.cognome} iscritto${forza ? ' in soprannumero' : ''}.`;
      chiudiModulo();
      await carica();
      cambiato?.();
    } catch (e) {
      if (eTurnoPieno(e)) {
        errore = e.message;
        completo = { soprannumero: () => iscrivi(chi, true), attesa: () => inAttesa(chi) };
      } else errore = messaggioErrore(e);
    }
  }

  async function inAttesa(chi: Chi) {
    errore = '';
    completo = null;
    try {
      const v = await api.aggiungiAttesa(lezioneId, chi);
      messaggio = `${v.nome} ${v.cognome} in lista d'attesa (${v.posizione}° in ordine di arrivo).`;
      chiudiModulo();
      await carica();
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }

  async function daAttesa(v: VoceAttesa, forza = false) {
    errore = '';
    completo = null;
    try {
      await api.iscriviDaAttesa(v.id, { dal: dal(), forza });
      messaggio = `${v.nome} ${v.cognome} iscritto dalla lista d'attesa${forza ? ' in soprannumero' : ''}.`;
      await carica();
      cambiato?.();
    } catch (e) {
      if (eTurnoPieno(e)) {
        errore = e.message;
        completo = { soprannumero: () => daAttesa(v, true) };
      } else errore = messaggioErrore(e);
    }
  }

  async function rinuncia(v: VoceAttesa) {
    try {
      await api.rinunciaAttesa(v.id);
      messaggio = `${v.nome} ${v.cognome} rimosso dalla lista d'attesa.`;
      await carica();
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }

  async function ritira(iscrizioneId: string) {
    try {
      await api.terminaIscrizione(iscrizioneId, oggi);
      messaggio = 'Ritirato: da domani non risulta più iscritto.';
      await carica();
      cambiato?.();
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }

</script>

{#if elenco}
  {@const pieno = elenco.posti != null && elenco.iscritti.length >= elenco.posti}
  <div class="testa">
    <div>
      <div class="cap">{giornoEsteso(elenco.data)} · <span class="m">{ora(elenco.inizio)}–{ora(elenco.fine)}</span></div>
      <div class="muted small">{elenco.posti != null ? `${elenco.iscritti.length} su ${elenco.posti} posti` : quanti(elenco.iscritti.length, 'iscritto', 'iscritti')}{pieno ? ' · al completo' : ''}</div>
    </div>
    {#if elenco.puoSegnarePresenze}<span class="pill">{quanti(presenti, 'presente', 'presenti')}</span>{/if}
  </div>

  {#if !elenco.siTiene}<p class="hint nomargin">In questa data il turno non si tiene: le presenze non si segnano.</p>
  {:else if !elenco.puoSegnarePresenze && elenco.data > oggi}<p class="muted small nomargin">Le presenze si segnano il giorno della lezione.</p>{/if}
  {#if messaggio}<p class="msg ok" role="status">{messaggio}</p>{/if}
  {#if errore}
    <MessaggioBlocco testo={errore} />
    {#if completo}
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
      <button class="btn grow {aperta || !principale ? 'btn-secondary' : 'btn-accent'}" disabled={salvando || !modificate} onclick={salvaPresenze}>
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
    {#if !aperta}
      <button type="button" class="aggiungi-riga" onclick={() => ((aperta = true), (messaggio = ''))}><Icona nome="piu" /><span>Iscrivi a questo turno…</span></button>
    {:else}
      <div class="card iscrivi">
        <label class="field"><span class="lbl">Cerca nell'anagrafica</span>
          <input class="inp" bind:value={cerca} oninput={cercaPersone} placeholder="Nome e cognome" autocomplete="off" />
        </label>
        {#each trovate as p (p.id)}
          <button class="trovata" onclick={() => iscrivi({ personaId: p.id })}>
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
        <button class="btn btn-accent" disabled={!nuova.nome.trim() || !nuova.cognome.trim()}
                onclick={() => iscrivi({ nuovaPersona: { nome: nuova.nome, cognome: nuova.cognome, dataNascita: nuova.dataNascita || null } })}>Iscrivi al turno</button>
        {#if pieno}
          <button class="btn btn-secondary" disabled={!nuova.nome.trim() || !nuova.cognome.trim()}
                  onclick={() => inAttesa({ nuovaPersona: { nome: nuova.nome, cognome: nuova.cognome, dataNascita: nuova.dataNascita || null } })}>Metti in lista d'attesa</button>
        {/if}
      </div>
    {/if}
  {/if}
{:else if errore}
  <MessaggioBlocco testo={errore} />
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
  .iscrivi { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-12); }
  .trovata { display: flex; justify-content: space-between; align-items: center; gap: var(--space-8); min-height: 44px; padding: var(--space-8) var(--space-10); border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font: inherit; cursor: pointer; text-align: left; }
  .trovata:hover { border-color: var(--cloro); }
  .sep { display: flex; align-items: center; gap: var(--space-4); margin-top: var(--space-6); }
  .attesa { display: flex; flex-direction: column; gap: var(--space-6); }
  .pos { width: 26px; height: 26px; border-radius: 50%; background: var(--surface-sunken); display: inline-flex; align-items: center; justify-content: center;
    font-size: var(--text-sm); font-weight: 700; flex-shrink: 0; }
</style>
