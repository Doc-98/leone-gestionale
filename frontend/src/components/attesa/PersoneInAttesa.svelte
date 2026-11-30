<script lang="ts">
  import { tick } from 'svelte';
  import MenuAltro from '../MenuAltro.svelte';
  import Fumetto from '../Fumetto.svelte';
  import Icona from '../Icona.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import MessaggioAttesa from './MessaggioAttesa.svelte';
  import AvvisoPosto from './AvvisoPosto.svelte';
  import ChiediInteresse from './ChiediInteresse.svelte';
  import BarraSelezione from '../BarraSelezione.svelte';
  import { api, type PaginaAttesa, type TurnoPosti, type VoceAttesa } from '../../lib/api';
  import { quanti as nQuanti } from '../../lib/plurali';
  import {
    azionePersona, eta, FILTRI_PERSONE, nelFiltro, ordinaPersone, personeInAttesa, personeSelezionate, postiDaAssegnare, principale, quandoTurnoBreve, statoPersona, statoVoce,
    type AzioniAttesa, type FiltroPersone, type OrdinePersone, type PersonaInAttesa,
  } from '../../lib/attesa';
  import { colore } from '../../lib/piano';
  import { leggiPreferenza, salvaPreferenza } from '../../lib/preferenze';
  import type { VoceMenu } from '../../lib/menu';
  import type { MessaggioPagina } from '../../lib/messaggio';

  /**
   * Vista «Persone in attesa» (variante C del mockup): una riga per persona con tutti i turni che aspetta e la posizione,
   * da quanto aspetta, un'azione dove serve e le altre nel menu. Si ordina per nome, corso o attesa; selezionando più
   * persone si chiede a tutte se aspettano ancora.
   */
  let { pagina, cerca, schede, azioni, messaggio = null, soprannumero = null }: {
    pagina: PaginaAttesa; cerca: string; schede: boolean; azioni: AzioniAttesa;
    /** Il messaggio della pagina: lo disegna la riga della persona dove si è agito */
    messaggio?: MessaggioPagina | null;
    soprannumero?: { voce: VoceAttesa; turno: TurnoPosti } | null;
  } = $props();

  let filtro = $state<FiltroPersone>('tutti');
  let ordine = $state<OrdinePersone>(leggiPreferenza<OrdinePersone>('attesa.ordine', 'attesa', ['nome', 'corso', 'attesa']));
  $effect(() => salvaPreferenza('attesa.ordine', ordine));
  let scelti = $state<Set<string>>(new Set());
  let quanti = $state(40);
  let avviso = $state<{ personaId: string; voce: VoceAttesa; turno: TurnoPosti } | null>(null);
  /** Il foglio «Chiedi se sono interessati» è aperto */
  let chiedeInteresse = $state(false);

  const tutte = $derived(personeInAttesa(pagina));
  const q = $derived(cerca.trim().toLowerCase());
  const visibili = $derived(ordinaPersone(tutte.filter((p) => nelFiltro(p, filtro, pagina.oggi)
    && (!q || `${p.nome} ${p.cognome} ${p.cognome} ${p.nome}`.toLowerCase().includes(q) || p.turni.some((t) => t.turno.corso.toLowerCase().includes(q)))), ordine));
  const conteggi = $derived(Object.fromEntries(FILTRI_PERSONE.map((f) => [f.id, tutte.filter((p) => nelFiltro(p, f.id, pagina.oggi)).length])));
  const conPosto = $derived(conteggi.posto ?? 0);
  const personaDi = (p: { personaId: string }) => `persona:${p.personaId}`;
  /** Il messaggio di una riga che non c'è più (o fuori dal filtro) passa sopra la tabella */
  const inCima = $derived.by(() => {
    const d = messaggio?.dove;
    if (!messaggio || !d) return null;
    return d === 'pagina' || !visibili.slice(0, quanti).some((p) => personaDi(p) === d) ? { ...messaggio, dove: 'pagina' } : null;
  });
  // le voci dei selezionati (una persona può aspettare più turni: si chiede una volta sola)
  const vociScelte = $derived(tutte.filter((p) => scelti.has(p.personaId)).flatMap((p) => p.turni.map((t) => t.voce.id)));

  $effect(() => {
    // chi non è più in lista esce dalla selezione
    const ids = new Set(tutte.map((p) => p.personaId));
    if ([...scelti].some((id) => !ids.has(id))) scelti = new Set([...scelti].filter((id) => ids.has(id)));
  });

  const nome = (p: { nome: string; cognome: string }) => `${p.nome} ${p.cognome}`;
  function scegli(id: string) {
    const s = new Set(scelti);
    if (s.has(id)) s.delete(id); else s.add(id);
    scelti = s;
  }

  function apriAvviso(p: PersonaInAttesa, voce: VoceAttesa, turno: TurnoPosti) {
    avviso = { personaId: p.personaId, voce, turno };
  }

  /** Le voci del menu «⋯» per un turno in cui la persona aspetta (le stesse di sempre); la rimozione è l'ultima, a due tocchi. */
  function vociTurno(p: PersonaInAttesa, t: PersonaInAttesa['turni'][number]): VoceMenu[] {
    const s = statoVoce(t.voce, pagina.oggi);
    return [
      ...(t.tocca && s !== 'saltata'
        ? [{ testo: s === 'nuovo' ? 'Avvisa del posto…' : 'Avvisa di nuovo…', icona: 'campana', onclick: () => apriAvviso(p, t.voce, t.turno) } satisfies VoceMenu]
        : []),
      { testo: 'Iscrivi al turno', icona: 'persona-piu', onclick: () => azioni.iscrivi(t.voce, t.turno, personaDi(p)) },
      { testo: 'Aspetta ancora', icona: 'check', onclick: () => azioni.esegui(() => api.confermataAttesa(t.voce.id), `${nome(p)} aspetta ancora: segnato.`, personaDi(p)) },
      { testo: 'Rimuovi dalla lista', icona: 'cestino', elimina: 'Rimuovi?',
        onclick: () => azioni.esegui(() => api.rinunciaAttesa(t.voce.id), `${nome(p)} rimosso dalla lista di ${t.turno.corso}.`, personaDi(p)) },
    ];
  }

  async function azione(p: PersonaInAttesa) {
    const t = principale(p);
    const a = azionePersona(p, pagina.oggi);
    if (!a) return;
    if (a.tipo === 'avvisa') apriAvviso(p, t.voce, t.turno);
    else if (a.tipo === 'iscrivi') await azioni.iscrivi(t.voce, t.turno, personaDi(p));
    else {
      const ok = await azioni.esegui(() => api.senzaRisposta(t.voce.id), `${nome(p)} resta in lista; il posto passa al prossimo.`, personaDi(p));
      const prossimo = ok ? postiDaAssegnare(pagina).find((x) => x.turno.lezioneId === t.turno.lezioneId)?.tocca : null;
      if (prossimo) {
        const turno = pagina.turni.find((x) => x.lezioneId === t.turno.lezioneId)!;
        avviso = { personaId: prossimo.personaId, voce: prossimo, turno };
      }
    }
  }

  /** Chiude il foglio (se è ancora quello), scrive il messaggio nella riga e porta il fuoco sulla riga: il pulsante da cui si era aperto può non esserci più. */
  async function fattoNella(dove: string, m: string, tipo: 'ok' | 'avviso' | undefined, voceId: string) {
    if (avviso?.voce.id === voceId) avviso = null;
    await azioni.fatto(m, dove, tipo);
    await tick();
    [...document.querySelectorAll<HTMLElement>('[data-card]')].find((e) => e.dataset.card === dove)?.focus({ preventScroll: true });
  }

  /** La barra sparisce con il pulsante che aveva il fuoco: il fuoco va alla prima casella della tabella. */
  async function fuocoSullaTabella() {
    await tick();
    document.querySelector<HTMLElement>('.tabella .spunta')?.focus({ preventScroll: true });
  }

  function togliSelezione() {
    scelti = new Set();
    chiedeInteresse = false;
    fuocoSullaTabella();
  }

  /** Mandate le email, il foglio si chiude, la selezione si toglie e il messaggio sta sopra la tabella. */
  async function chiesto(messaggio: string, tipo?: 'ok' | 'avviso') {
    chiedeInteresse = false;
    scelti = new Set();
    const fine = azioni.fatto(messaggio, 'pagina', tipo);
    fuocoSullaTabella();
    await fine;
  }
</script>

<MessaggioAttesa messaggio={inCima} dove="pagina" {soprannumero} {azioni} />

<div class="barra">
  <div class="chips" role="group" aria-label="Chi mostrare">
    {#each FILTRI_PERSONE as f (f.id)}
      <button type="button" class="chip" aria-pressed={filtro === f.id} onclick={() => (filtro = f.id)}>{f.nome}<span class="m n">{conteggi[f.id]}</span></button>
    {/each}
  </div>
</div>

{#if scelti.size}
  <BarraSelezione etichetta="Azioni sulle persone scelte" conto={personeSelezionate(scelti.size)} ondeseleziona={togliSelezione}>
    <button type="button" class="b-chiaro" onclick={() => (chiedeInteresse = true)}>Chiedi se sono interessati</button>
  </BarraSelezione>
{/if}

{#if chiedeInteresse}
  <ChiediInteresse ids={vociScelte} persone={scelti.size} {pagina} onfatto={chiesto} onchiudi={() => (chiedeInteresse = false)} />
{/if}

<div class="card tabella">
  <div class="griglia testa">
    <span></span>
    <button type="button" class="ord lbl" aria-pressed={ordine === 'nome'} onclick={() => (ordine = 'nome')}>Persona{#if ordine === 'nome'}<Icona nome="su" /><span class="sr">, in ordine</span>{/if}</button>
    <button type="button" class="ord lbl" aria-pressed={ordine === 'corso'} onclick={() => (ordine = 'corso')}>Aspetta · per corso{#if ordine === 'corso'}<Icona nome="su" /><span class="sr">, in ordine</span>{/if}</button>
    <button type="button" class="ord lbl" aria-pressed={ordine === 'attesa'} onclick={() => (ordine = 'attesa')}>Da quanto{#if ordine === 'attesa'}<Icona nome="giu" /><span class="sr">, dal più lungo</span>{/if}</button>
    <span></span>
  </div>
  {#each visibili.slice(0, quanti) as p, i (p.personaId)}
    {@const st = statoPersona(p, pagina.oggi)}
    {@const a = azionePersona(p, pagina.oggi)}
    <div class="riga" tabindex="-1" data-card={personaDi(p)} class:pari={i % 2 === 1} class:scelta={scelti.has(p.personaId)}>
      <div class="griglia">
        <label class="casella"><input class="spunta" type="checkbox" checked={scelti.has(p.personaId)} onchange={() => scegli(p.personaId)} aria-label={`Seleziona ${nome(p)}`} /><span class="quadro" aria-hidden="true"></span></label>
        <span class="chi">
          {#if schede}<a class="nome" href={`#/clienti/${p.personaId}`}>{nome(p)}</a>{:else}<b class="nome">{nome(p)}</b>{/if}
          <span class="muted small">{eta(p.eta)}{p.eta != null && !p.contatti.length ? ' · ' : ''}{p.contatti.length ? '' : 'solo telefono'}</span>
        </span>
        <span class="turni">
          {#each p.turni as t (t.voce.id)}
            <span class="turno">
              <span class="turno-testo">
                <span class="corso-t">
                  <span class="pallino-l {colore(t.turno.tipo ?? 'ALTRO')}" style:background={t.turno.colore ?? 'var(--c-line)'} aria-hidden="true"></span>
                  <span class="cn"><b>{t.turno.corso}</b><span class="muted ora">{quandoTurnoBreve(t.turno)}</span></span>
                </span>
                <span class="pos" class:posto={t.tocca}>{t.tocca ? `${t.voce.posizione}° · c'è posto` : `${t.voce.posizione}° di ${t.di}`}</span>
              </span>
              {#if p.turni.length > 1}
                <!-- più turni: ognuno ha il suo menu (al massimo sette voci per menu) -->
                <span class="menu-turno"><MenuAltro voci={vociTurno(p, t)} etichetta={`${nome(p)} · ${t.turno.corso} ${quandoTurnoBreve(t.turno)}`} pulsante={`Altre azioni per ${nome(p)}, ${t.turno.corso} ${quandoTurnoBreve(t.turno)}`} /></span>
              {/if}
            </span>
          {/each}
        </span>
        <span class="quanto">
          <span class:lunga={p.giorni > 45}>{nQuanti(p.giorni, 'giorno', 'giorni')}</span>
          <span class="stato {st.tono}">{st.testo}</span>
        </span>
        <span class="azioni">
          {#if a}<button type="button" class="btn btn-secondary btn-sm" onclick={() => azione(p)}>{a.testo}</button>{/if}
          {#if p.turni.length === 1}<MenuAltro voci={vociTurno(p, p.turni[0])} etichetta={`Azioni per ${nome(p)}`} pulsante={`Altre azioni per ${nome(p)}`} />{/if}
        </span>
      </div>
      {#if messaggio?.dove === personaDi(p)}
        <div class="msg-riga"><MessaggioAttesa {messaggio} dove={personaDi(p)} {soprannumero} {azioni} /></div>
      {/if}
    </div>
  {:else}
    <div class="vuoto-riga">
      <div class="grow"><StatoVuoto testo={tutte.length ? 'Nessuno con questi filtri.' : "Nessuno in lista d'attesa."} /></div>
      {#if !tutte.length}<Fumetto tema="la lista d'attesa">Quando un turno è pieno, dalla lista degli iscritti si può mettere in attesa.</Fumetto>{/if}
    </div>
  {/each}
  <div class="piede">
    <span class="muted small">{visibili.length === tutte.length ? nQuanti(tutte.length, 'persona', 'persone') : `${visibili.length} di ${nQuanti(tutte.length, 'persona', 'persone')}`}{conPosto ? ` · ${conPosto} con un posto libero` : ''}</span>
    <span class="grow"></span>
    {#if visibili.length > quanti}<button type="button" class="btn btn-quieto btn-sm" onclick={() => (quanti = visibili.length)}>Mostra tutte le {visibili.length}</button>{/if}
  </div>
</div>

{#if avviso}
  <!-- persona e turno si fissano all'apertura: quando l'invio finisce `avviso` può essere già cambiato -->
  {@const a = avviso}
  {#key a.voce.id}
    <AvvisoPosto voce={a.voce} turno={a.turno} {pagina} onchiudi={() => { if (avviso?.voce.id === a.voce.id) avviso = null; }}
      onfatto={(m, tipo) => fattoNella(`persona:${a.personaId}`, m, tipo, a.voce.id)} />
  {/key}
{/if}

<style>
  .barra { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-10); }
  .chips { gap: var(--space-6); } /* più stretto del .chips globale (8px) */
  .chip .n { margin-left: var(--space-6); opacity: 0.6; }

  .tabella { padding: 0; overflow: visible; }
  .griglia { display: grid; grid-template-columns: 24px minmax(0, 1fr) minmax(0, 1.3fr) 170px 220px; gap: var(--space-20); align-items: center; padding: var(--space-14) var(--space-16); }
  .testa { padding-top: var(--space-12); padding-bottom: var(--space-12); border-bottom: 1px solid var(--line); }
  .ord { display: inline-flex; align-items: center; gap: var(--space-4); border: none; background: none; padding: 0; font-family: inherit; cursor: pointer; text-align: left; color: var(--muted); }
  .ord[aria-pressed='true'] { color: var(--ink); }
  .riga { background: var(--surface); }
  .riga:focus { outline: none; }
  .riga + .riga { border-top: 1px solid var(--line); }
  .riga.pari { background: color-mix(in srgb, var(--cloro) 7%, var(--surface)); }
  .riga.scelta { background: var(--cloro-soft); }
  .riga:last-of-type { border-bottom: 1px solid var(--line-soft); }
  /* l'area di tocco è da 44px ma la riga non cresce: margini negativi, il quadro resta da 20px */
  .griglia > .casella { margin: calc(-1 * var(--space-10)); }
  .chi { display: flex; flex-direction: column; min-width: 0; line-height: 1.35; }
  .nome { font-weight: 700; color: var(--ink); text-decoration: none; }
  a.nome:hover { text-decoration: underline; }
  .turni { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .turno { display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); font-size: var(--text-md); }
  .turno-testo { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; min-width: 0; }
  .turno b { font-weight: 600; }
  /* il nome del corso e l'orario: l'orario non va a capo («sab 11:50» resta intero); sotto 480px il nome sta su due righe, poi «…» */
  .cn { display: flex; align-items: baseline; gap: var(--space-8); min-width: 0; }
  .cn b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ora { white-space: nowrap; flex-shrink: 0; }
  /* il pallino resta accanto al nome, anche quando è lungo: se non c'è posto va a capo la posizione, non il pallino */
  .corso-t { display: flex; align-items: flex-start; gap: var(--space-8); min-width: 0; }
  .pallino-l { width: 8px; height: 8px; border-radius: 3px; flex-shrink: 0; margin-top: 0.45em; }
  .pos { font-size: var(--text-xs); color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .pos.posto { color: var(--cloro-ink); font-weight: 700; }
  .quanto { display: flex; flex-direction: column; line-height: 1.35; font-size: var(--text-md); }
  .quanto .lunga { color: var(--warn); }
  .stato { font-size: var(--text-xs); color: var(--muted); }
  .stato.warn { color: var(--warn); font-weight: 600; }
  .stato.cloro { color: var(--cloro-ink); font-weight: 600; }
  .azioni { display: flex; justify-content: flex-end; align-items: center; gap: var(--space-4); }
  .azioni .btn { white-space: nowrap; }
  .msg-riga { display: flex; flex-direction: column; gap: var(--space-8); padding: 0 var(--space-16) var(--space-14) 60px; max-width: 760px; }

  .menu-turno { margin-block: calc(var(--space-6) * -1); flex-shrink: 0; }

  .vuoto-riga { display: flex; align-items: center; gap: var(--space-8); background: var(--surface-sunken); padding-right: var(--space-14); }
  .piede { display: flex; align-items: center; padding: var(--space-10) var(--space-16); }

  @media (max-width: 900px) {
    .griglia { grid-template-columns: 24px minmax(0, 1fr) minmax(0, 1.2fr); }
    .testa > :nth-child(4), .testa > :nth-child(5) { display: none; }
    .quanto { grid-column: 2; }
    .azioni { grid-column: 3; justify-content: flex-start; }
    .msg-riga { padding-left: var(--space-16); }
  }
  @media (max-width: 480px) {
    .cn { flex-direction: column; gap: 0; align-items: flex-start; }
    .cn b { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; white-space: normal; overflow-wrap: anywhere; }
  }
  @media (max-width: 600px) {
    .griglia { grid-template-columns: 24px minmax(0, 1fr); gap: var(--space-8) var(--space-12); }
    .testa > :nth-child(3) { display: none; }
    .turni, .quanto, .azioni { grid-column: 2; }
  }
</style>
