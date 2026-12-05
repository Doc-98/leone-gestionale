<script lang="ts">
  import AvvisoConferma from '../AvvisoConferma.svelte';
  import Icona from '../Icona.svelte';
  import Conferma from '../Conferma.svelte';
  import Fumetto from '../Fumetto.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import MostraOccupati from './MostraOccupati.svelte';
  import { getContext, onDestroy } from 'svelte';
  import { CHIAVE_FOGLIO, lavoroFoglio, type StatoFoglio } from '../../lib/foglio';
  import { api, eAvviso, messaggioErrore, type PersonaStaff, type Postazione, type Richiesta, type Turno } from '../../lib/api';
  import { ora } from '../../lib/date';
  import { accavallato, candidati, formatH, gruppoDi, riservataBreve, testoPostazioneEliminata, testoRiservata, type TurnoBreve } from '../../lib/gestione';
  import { areaDi } from '../../lib/turni';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';
  import { descriviRichiestaSulTurno } from '../../lib/richieste';

  /**
   * Il turno scelto nella pianificazione: orario, chi lo fa (un tocco su «Assegna»), annulla o lascia scoperto.
   * Con turno null è un turno nuovo su una postazione libera. Sta dentro un `PannelloLaterale` (computer) o un `Foglio`
   * (telefono), che portano titolo, «Chiudi», Esc e il fuoco; qui ci sono i campi e i pulsanti. Mentre salva dice al
   * contenitore di non chiudersi (contesto `CHIAVE_FOGLIO`), così l'errore non va perso.
   */
  let { turno, nuovo, postazioni, personale, turni, richiesta, sceltaPostazione = false, lavorando = $bindable(false), fatto, messaggio = null, segnala, chiudi }: {
    turno: Turno | null;
    nuovo?: { postazioneId: string; data: string; inizio?: string; fine?: string };
    postazioni: Postazione[];
    personale: PersonaStaff[];
    /** i turni pianificati della settimana, per le ore e gli accavallamenti */
    turni: Turno[];
    richiesta?: Richiesta;
    /** un turno nuovo senza postazione già scelta (il «Nuovo turno…» del telefono): la postazione si sceglie qui */
    sceltaPostazione?: boolean;
    /** Sta salvando: la pagina non apre un altro turno finché non finisce (l'errore andrebbe perso) */
    lavorando?: boolean;
    /** Il turno è cambiato: la pagina mostra il «fatto» (e `chiude` se il pannello si chiude subito dopo) */
    fatto: (messaggio: string, chiude?: boolean) => void;
    /** Il messaggio della pagina (uno solo per tutta la pagina): qui si vede quello della card «pannello» */
    messaggio?: MessaggioPagina | null;
    segnala?: (m: MessaggioPagina | null) => void;
    chiudi: () => void;
  } = $props();

  const DOVE = 'pannello';
  /** Senza `segnala` (il pannello da solo) il messaggio resta qui; con la pagina ce n'è uno solo */
  let locale = $state<MessaggioPagina | null>(null);
  const msg = $derived(messaggioIn(segnala ? messaggio : locale, DOVE));
  function imposta(m: MessaggioPagina | null) {
    if (segnala) segnala(m);
    else locale = m;
  }

  // svelte-ignore state_referenced_locally
  const iniziale = { inizio: ora(turno?.inizio ?? nuovo?.inizio ?? '16:00'), fine: ora(turno?.fine ?? nuovo?.fine ?? '19:00') };
  let inizio = $state(iniziale.inizio);
  let fine = $state(iniziale.fine);
  let mostraOccupati = $state(false);
  let lavoro = $state(false);
  const contenitore = getContext<StatoFoglio | undefined>(CHIAVE_FOGLIO);
  const segnale = lavoroFoglio(contenitore);
  $effect(() => segnale.imposta(lavoro));
  $effect(() => { lavorando = lavoro; });
  onDestroy(() => { segnale.imposta(false); lavorando = false; });
  let avviso = $state<{ testo: string; riprova: () => void } | null>(null);
  // svelte-ignore state_referenced_locally
  let postazioneScelta = $state(nuovo?.postazioneId ?? '');

  /** Il turno è di una postazione eliminata (ADR 0030): si legge, non si modifica. */
  const eliminata = $derived(!!turno && turno.postazioneId == null);
  const postazioneId = $derived(turno ? (turno.postazioneId ?? '') : postazioneScelta);
  const data = $derived(turno?.data ?? nuovo?.data ?? '');
  const postazione = $derived(postazioni.find((p) => p.id === postazioneId));
  const nomePost = $derived(postazione ? gruppoDi(postazione) : { nome: turno?.mansione ?? '', etichetta: turno?.postazione ?? '' });
  const area = $derived(areaDi(postazione?.nome ?? turno?.postazione ?? ''));
  const breve = (t: Turno): TurnoBreve => ({ id: t.id, giorno: t.data, inizio: ora(t.inizio), fine: ora(t.fine), postazioneId: t.postazioneId, persona: t.persona });
  const tutti = $derived(turni.map(breve));
  const questo = $derived<TurnoBreve>({ id: turno?.id ?? '', giorno: data, inizio, fine, postazioneId, persona: turno?.persona ?? null });
  const elenco = $derived(candidati(questo, postazione, personale, tutti));
  const occupati = $derived(elenco.filter((c) => c.occupato && !c.attuale).length);
  const visibili = $derived(mostraOccupati ? elenco : elenco.filter((c) => !c.occupato || c.attuale));
  const conflitto = $derived(turno?.persona ? accavallato(turno.persona.id, questo, tutti) : undefined);
  const orarioCambiato = $derived(!!turno && (inizio !== iniziale.inizio || fine !== iniziale.fine));
  const nomePostazioneDi = (t: TurnoBreve) => {
    const p = postazioni.find((x) => x.id === t.postazioneId);
    return p ? `${gruppoDi(p).nome} · ${gruppoDi(p).etichetta}` : (turni.find((x) => x.id === t.id)?.postazione ?? '');
  };

  async function salva(personaId: string | null, forza: boolean, testoFatto: string) {
    if (eliminata) return;
    imposta(null);
    avviso = null;
    lavoro = true;
    try {
      const input = { postazioneId, data, inizio, fine, personaId, note: turno?.note ?? null, forza };
      if (turno) await api.modificaTurno(turno.id, input);
      else await api.creaTurno(input);
      if (!turno) {
        // un turno nuovo è nato: il pannello si chiude, altrimenti un secondo tocco ne creerebbe un doppione
        fatto(testoFatto, true);
        chiudi();
        return;
      }
      if (!segnala) locale = { dove: DOVE, tipo: 'ok', testo: testoFatto };
      fatto(testoFatto);
    } catch (e) {
      if (eAvviso(e)) avviso = { testo: e.message, riprova: () => salva(personaId, true, testoFatto) };
      else imposta({ dove: DOVE, tipo: 'err', testo: messaggioErrore(e) });
    } finally {
      lavoro = false;
    }
  }

  const assegna = (p: PersonaStaff, forza: boolean) => salva(p.id, forza, `${turno ? 'Assegnato' : 'Turno creato e assegnato'} a ${p.nome}.`);

  async function annulla() {
    if (!turno || eliminata) return;
    lavoro = true;
    try {
      await api.annullaTurno(turno.id);
      fatto('Turno annullato.', true);
      chiudi();
    } catch (e) {
      imposta({ dove: DOVE, tipo: 'err', testo: messaggioErrore(e) });
    } finally {
      lavoro = false;
    }
  }
</script>

<div class="pannello ar-{area}">
  {#if !turno && sceltaPostazione}
    <label class="field"><span class="lbl">Postazione</span>
      <select class="inp" bind:value={postazioneScelta}>{#each postazioni as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}</select>
    </label>
  {:else}
    <span class="dove"><i></i><b>{eliminata && turno ? turno.postazione : `${nomePost.nome} · ${nomePost.etichetta}`}</b></span>
  {/if}
  <div class="due">
    <label class="field"><span class="lbl">Inizio</span><input class="inp" type="time" bind:value={inizio} disabled={eliminata} /></label>
    <label class="field"><span class="lbl">Fine</span><input class="inp" type="time" bind:value={fine} disabled={eliminata} /></label>
  </div>
  {#if eliminata && turno}
    <p class="sola-lettura" role="note"><Icona nome="info" /><span>{testoPostazioneEliminata(turno.postazione)}</span></p>
  {/if}
  {#if orarioCambiato && !eliminata}
    <button class="btn btn-accent" type="button" disabled={lavoro} onclick={() => salva(turno?.persona?.id ?? null, false, 'Orario aggiornato.')}>Salva il nuovo orario</button>
  {/if}

  {#if richiesta}
    <div class="richiesta">
      <span>{descriviRichiestaSulTurno(richiesta)}</span>
      <a class="btn btn-secondary btn-sm sx" href={`#/approva/${richiesta.id}`}><Icona nome="freccia" />Apri la richiesta</a>
    </div>
  {/if}

  <span class="lbl">Chi lo fa</span>
  {#if eliminata && turno}
    <div class="cand" role="list" aria-label="Chi lo faceva"><div class="riga-c" role="listitem"><span class="n">{turno.persona?.nome ?? 'Scoperto'}</span></div></div>
  {:else}
  <div class="cand" role="list" aria-label="Chi può fare il turno">
    {#each visibili as c (c.persona.id)}
      <div class="riga-c" role="listitem">
        <span class="n" title={c.occupato ? `Ha già un turno ${c.occupato.inizio}–${c.occupato.fine} · ${nomePostazioneDi(c.occupato)}` : undefined}>{c.persona.nome}</span>
        <span class="ore-b" title="ore nella settimana"><i style="width: {Math.min(100, (c.ore / 20) * 100)}%"></i></span>
        <span class="m s muted ore">{formatH(c.ore).replace(' h', '')}</span>
        {#if c.attuale}<span class="azione-c ora">assegnato ora</span>
        {:else if c.occupato}<button type="button" class="azione-c comunque" disabled={lavoro} title={`Si accavalla con ${c.occupato.inizio}–${c.occupato.fine}`} aria-label={`Assegna comunque a ${c.persona.nome}`} onclick={() => assegna(c.persona, true)}>Assegna comunque</button>
        {:else}<button type="button" class="azione-c" disabled={lavoro} aria-label={`Assegna a ${c.persona.nome}`} onclick={() => assegna(c.persona, false)}>Assegna</button>{/if}
      </div>
    {:else}
      <p class="muted small nessuno">Nessuno dello staff può lavorare qui.</p>
    {/each}
  </div>
  {#if occupati || turno?.persona}
    <div class="piccoli">
      {#if occupati}<MostraOccupati bind:aperto={mostraOccupati} conto={occupati} />{/if}
      {#if turno?.persona}
        <button type="button" class="btn btn-secondary btn-sm" disabled={lavoro} onclick={() => salva(null, false, 'Il turno ora è scoperto.')}><Icona nome="persona-meno" />Lascia scoperto</button>
      {/if}
    </div>
  {/if}
  {#if conflitto && turno?.persona}
    <span class="avviso">{turno.persona.nome} ha anche un turno che si accavalla: {nomePostazioneDi(conflitto)}, {conflitto.inizio}–{conflitto.fine}.</span>
  {/if}
  {#if avviso}
    <AvvisoConferma testo={avviso.testo} conferma="Assegna comunque" {lavoro} onconferma={avviso.riprova} onlascia={() => (avviso = null)} />
  {/if}
  <span class="muted small riga-corta">{riservataBreve(postazione) ? `${riservataBreve(postazione)} · prima` : 'Prima'} chi è libero, dal meno carico<Fumetto tema="chi può fare il turno">La barretta sono le ore della settimana: più è piena, più la persona è carica.</Fumetto></span>
  {#if msg && !avviso}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}

  {/if}
  {#if !eliminata}
    <!-- l'uscita sta sempre a sinistra; accanto a «Annulla il turno» si chiama «Torna indietro» (design system, «Uscita dai moduli») -->
    <div class="row a-capo azioni-turno">
      <button type="button" class="btn btn-secondary" disabled={lavoro} onclick={chiudi}>{turno ? 'Torna indietro' : 'Annulla'}</button>
      {#if turno}
        <Conferma class="btn btn-danger" disabled={lavoro} domanda="Annulla?" onclick={annulla}>Annulla il turno</Conferma>
      {:else}
        <button type="button" class="btn btn-secondary" disabled={lavoro} onclick={() => salva(null, false, 'Turno scoperto creato.')}>Crea scoperto</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .pannello { display: flex; flex-direction: column; gap: var(--space-12); }
  .dove { display: flex; align-items: center; gap: var(--space-8); font-size: var(--text-md); }
  .dove i { width: 10px; height: 10px; border-radius: 3px; background: var(--a); flex-shrink: 0; }
  .sola-lettura { margin: 0; display: flex; align-items: flex-start; gap: var(--space-8); padding: var(--space-10) var(--space-12); border-radius: var(--radius-md);
    background: var(--surface-sunken); color: var(--ink); font-size: var(--text-sm); font-weight: 600; }
  .sola-lettura :global(.ic) { width: 16px; height: 16px; flex-shrink: 0; margin-top: 1px; color: var(--muted); }
  .richiesta { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn);
    font-size: var(--text-sm); font-weight: 600; }
  .cand { display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: var(--radius-md); overflow: hidden; }
  .riga-c { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-6) var(--space-10); min-height: 44px; padding: var(--space-6) var(--space-8) var(--space-6) var(--space-12); border-top: 1px solid var(--line-soft);
    background: var(--surface); font-size: var(--text-md); }
  .riga-c:first-child { border-top: none; }
  /* il nome si legge: fino a due righe, poi «…» */
  .riga-c .n { flex: 1 1 4rem; min-width: 4rem; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: break-word; line-height: 1.25; }
  .ore-b { width: 32px; height: 6px; border-radius: 3px; background: var(--surface-sunken); overflow: hidden; flex-shrink: 0; }
  .ore-b i { display: block; height: 100%; background: var(--cloro); }
  .ore { width: 34px; text-align: right; font-size: var(--text-xs); }
  /* «Assegna» sulla riga: 36 px a vista e l'area di tocco da 44 px (::after) */
  .azione-c { position: relative; flex-shrink: 0; min-width: 84px; height: 36px; padding: 0 var(--space-12); display: inline-flex; align-items: center; justify-content: center;
    white-space: nowrap; border-radius: var(--radius-sm); font: inherit; font-size: var(--text-sm); font-weight: 700; }
  button.azione-c { border: 1px solid var(--cloro); background: var(--cloro-soft); color: var(--cloro-ink); cursor: pointer; }
  button.azione-c::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 44px; transform: translateY(-50%); }
  button.azione-c:hover:not(:disabled) { background: var(--surface); }
  button.azione-c:disabled { opacity: 0.5; cursor: default; }
  button.azione-c.comunque { border-color: var(--warn-line); color: var(--warn); background: var(--warn-bg); }
  /* «Assegna comunque» sta su una riga sua, sotto il nome */
  button.azione-c.comunque { flex: 1 1 100%; }
  .azione-c.ora { color: var(--cloro-ink); font-size: var(--text-xs); }
  .riga-corta { display: flex; align-items: center; gap: var(--space-4); }
  .nessuno { padding: var(--space-12); margin: 0; }
  /* «Mostra anche…» e «Lascia scoperto»: due pulsanti piccoli, in riga se ci stanno */
  .piccoli { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8) var(--space-12); }
  .avviso { padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn); font-size: var(--text-sm); font-weight: 600; }
  /* come in ogni foglio: i due pulsanti non vanno a capo; se non ci stanno in riga vanno uno sotto l'altro */
  .azioni-turno :global(.btn) { white-space: nowrap; }
  @media (max-width: 359px) {
    .azioni-turno { gap: var(--space-6); }
    .azioni-turno :global(.btn) { padding-inline: var(--space-6); font-size: var(--text-sm); }
  }
</style>
