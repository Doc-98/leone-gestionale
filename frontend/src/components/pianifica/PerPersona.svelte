<script lang="ts">
  import Avatar from '../Avatar.svelte';
  import AvvisoConferma from '../AvvisoConferma.svelte';
  import Fumetto from '../Fumetto.svelte';
  import GuidaScelta from './GuidaScelta.svelte';
  import Icona from '../Icona.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import ToggleDensita from '../ToggleDensita.svelte';
  import type { PersonaStaff, Postazione, Turno } from '../../lib/api';
  import { ora } from '../../lib/date';
  import { ammessa, formatH, gruppoDi, orePerPersona, nomiBrevi, senzaPostazione, siAccavallano, testoRiservata } from '../../lib/gestione';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';
  import type { EsitoAssegna } from '../../lib/gestione';
  import { quanti } from '../../lib/plurali';
  import { areaDi, giornoBreve } from '../../lib/turni';

  /**
   * La settimana per persona: una riga a testa, dal più carico al meno carico, e in cima i turni scoperti. Si tocca
   * un turno scoperto e poi «Assegna qui» sulla persona; chi ha già un turno alla stessa ora ha un «+» tratteggiato
   * accanto a quel turno, per assegnare comunque.
   */
  let { giorni, turni, personale, postazioni, assegna, messaggio = null }: {
    giorni: string[];
    turni: Turno[];
    personale: PersonaStaff[];
    postazioni: Postazione[];
    /** `true` se è andata, `false` se no (l'errore è il messaggio della pagina), `{ avviso }` se il server chiede conferma (accavallamento) */
    assegna: (t: Turno, p: PersonaStaff, forza: boolean) => Promise<EsitoAssegna>;
    /** Il messaggio della pagina (uno solo): qui si vede quello della card «persona» */
    messaggio?: MessaggioPagina | null;
  } = $props();

  const PASSO_RIGHE = 40;
  let sceltoId = $state('');
  /** L'accavallamento da confermare, nella card dove si è agito */
  let avviso = $state<{ testo: string; conferma: () => void } | null>(null);
  let lavoro = $state(false);
  let cerca = $state('');
  let soloConTurni = $state(false);
  let perMansione = $state(false);
  let gruppiChiusi = $state<Record<string, boolean>>({});
  let limiteRighe = $state(PASSO_RIGHE);

  const postazioniPerId = $derived.by(() => new Map(postazioni.map((p) => [p.id, p])));
  const turniPerCella = $derived.by(() => {
    const m = new Map<string, Turno[]>();
    for (const t of turni) {
      if (!t.persona) continue;
      const k = `${t.persona.id}|${t.data}`;
      const lista = m.get(k);
      if (lista) lista.push(t);
      else m.set(k, [t]);
    }
    return m;
  });
  const scoperti = $derived(turni.filter((t) => !t.persona));
  const scopertiPerGiorno = $derived.by(() => {
    const m = new Map<string, Turno[]>();
    for (const t of scoperti) {
      const lista = m.get(t.data);
      if (lista) lista.push(t);
      else m.set(t.data, [t]);
    }
    return m;
  });
  const scelto = $derived(scoperti.find((t) => t.id === sceltoId));
  const postDi = (t: Turno) => (t.postazioneId ? postazioniPerId.get(t.postazioneId) : undefined);
  const breve = (t: Turno) => ({ giorno: t.data, inizio: ora(t.inizio), fine: ora(t.fine) });
  const ore = $derived(orePerPersona(turni.map((t) => ({ id: t.id, giorno: t.data, inizio: t.inizio, fine: t.fine, postazioneId: t.postazioneId, persona: t.persona }))));
  const righe = $derived([...personale].sort((a, b) => (ore.get(b.id)?.ore ?? 0) - (ore.get(a.id)?.ore ?? 0) || a.nome.localeCompare(b.nome)));
  const righeFiltrate = $derived.by(() => {
    const q = cerca.trim().toLowerCase();
    return righe.filter((p) => (!soloConTurni || (ore.get(p.id)?.ore ?? 0) > 0) && (!q || p.nome.toLowerCase().includes(q)));
  });
  const righeVisibili = $derived(righeFiltrate.slice(0, limiteRighe));
  const restanti = $derived(righeFiltrate.length - righeVisibili.length);
  /** Mansione principale della settimana (quella con più turni) per raggruppare elenchi numerosi (es. 300 staff). */
  const mansioneDi = $derived.by(() => {
    const conta = new Map<string, Map<string, number>>();
    for (const t of turni) {
      if (!t.persona) continue;
      let m = conta.get(t.persona.id);
      if (!m) { m = new Map(); conta.set(t.persona.id, m); }
      const chiave = t.mansione || 'Altro';
      m.set(chiave, (m.get(chiave) ?? 0) + 1);
    }
    const out = new Map<string, string>();
    for (const [pid, m] of conta) {
      let best = 'Altro';
      let max = -1;
      for (const [k, n] of m) {
        if (n > max) { max = n; best = k; }
      }
      out.set(pid, best);
    }
    return out;
  });
  const gruppiMansione = $derived.by(() => {
    if (!perMansione) return [] as { nome: string; persone: PersonaStaff[] }[];
    const mappa = new Map<string, PersonaStaff[]>();
    for (const p of righeVisibili) {
      const g = mansioneDi.get(p.id) ?? 'Senza turni questa settimana';
      const arr = mappa.get(g);
      if (arr) arr.push(p);
      else mappa.set(g, [p]);
    }
    return [...mappa.entries()]
      .sort(([a], [b]) => {
        if (a === 'Senza turni questa settimana') return 1;
        if (b === 'Senza turni questa settimana') return -1;
        return a.localeCompare(b, 'it');
      })
      .map(([nome, persone]) => ({ nome, persone }));
  });
  const invertiGruppo = (nome: string) => {
    gruppiChiusi = { ...gruppiChiusi, [nome]: !gruppiChiusi[nome] };
  };
  $effect(() => {
    void cerca;
    void soloConTurni;
    limiteRighe = PASSO_RIGHE;
  });
  const dove = (t: Turno) => {
    const p = postDi(t);
    return p ? `${gruppoDi(p).nome} · ${gruppoDi(p).etichetta}` : t.postazione;
  };
  const breve_ = $derived(nomiBrevi(postazioni.map((p) => p.nome)));
  const iniziali = (n: string) => n.split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase();

  /** Cosa fare ora, in una riga: il turno scelto e chi può farlo (design system: una riga corta, il resto nel fumetto) */
  const guida = $derived(scelto
    ? `${giornoBreve(scelto.data).l} ${giornoBreve(scelto.data).n}, ${ora(scelto.inizio)}–${ora(scelto.fine)} · ${dove(scelto)}: scegli chi lo fa${testoRiservata(postDi(scelto)) ? ` (${testoRiservata(postDi(scelto)).trim().replace('.', '').toLowerCase()})` : ''}.`
    : '');

  function stato(p: PersonaStaff): { spenta: boolean; perche: string } {
    if (!scelto) return { spenta: false, perche: '' };
    if (!ammessa(postDi(scelto), p)) return { spenta: true, perche: `${testoRiservata(postDi(scelto)).trim()}` };
    const delGiorno = turniPerCella.get(`${p.id}|${scelto.data}`) ?? [];
    const s = delGiorno.find((t) => siAccavallano(breve(t), breve(scelto)));
    if (s) return { spenta: true, perche: `Ha già un turno alla stessa ora (${ora(s.inizio)}–${ora(s.fine)}): usa il + accanto per assegnare comunque` };
    return { spenta: false, perche: '' };
  }

  async function qui(p: PersonaStaff, forza: boolean) {
    if (!scelto) return;
    const t = scelto;
    avviso = null;
    lavoro = true;
    try {
      const r = await assegna(t, p, forza);
      if (typeof r === 'object') avviso = { testo: r.avviso, conferma: () => qui(p, true) };
      else if (r) sceltoId = '';
    } finally {
      lavoro = false;
    }
  }
</script>

{#if scelto}
  <GuidaScelta testo={guida} onannulla={() => ((sceltoId = ''), (avviso = null))} />
{:else}
  <p class="muted small nomargin riga-corta">{scoperti.length ? `${quanti(scoperti.length, 'turno scoperto', 'turni scoperti')}` : 'Nessun turno scoperto.'}<Fumetto tema="la vista per persona">{scoperti.length ? 'Tocca un turno nella riga rossa, poi «Assegna qui» sulla persona.' : 'Tutti i turni della settimana hanno qualcuno.'} Le righe vanno dal più carico al meno carico; la barretta diventa arancione oltre le 18 ore.</Fumetto></p>
{/if}
{#if avviso}<AvvisoConferma testo={avviso.testo} conferma="Assegna comunque" {lavoro} onconferma={avviso.conferma} onlascia={() => (avviso = null)} />{/if}
{#if messaggioIn(messaggio, 'persona')}<MessaggioBlocco testo={messaggio!.testo} tipo={messaggio!.tipo} chiave={messaggio} />{/if}

<div class="barra-persone">
  <input class="inp cerca-p" type="search" bind:value={cerca} placeholder="Cerca per nome" aria-label="Cerca una persona" />
  <button type="button" class="chip" aria-pressed={soloConTurni} onclick={() => (soloConTurni = !soloConTurni)}>Solo con turni</button>
  <button type="button" class="chip" aria-pressed={perMansione} onclick={() => (perMansione = !perMansione)}>Per mansione</button>
  <span class="grow"></span>
  <ToggleDensita />
  <span class="muted small conto-p">Mostrate {righeVisibili.length} di {righeFiltrate.length} persone</span>
</div>

<div class="card scorre">
  <div class="gp" role="grid" aria-label="Turni della settimana per persona">
    <div class="riga" role="row">
      <span class="th primo" role="columnheader"><span class="lbl">Persona</span></span>
      {#each giorni as g (g)}<span class="th" role="columnheader"><span class="lbl">{giornoBreve(g).l}</span><b>{giornoBreve(g).n}</b></span>{/each}
      <span class="th ultimo" role="columnheader"><span class="lbl">Ore</span></span>
    </div>

    {#if scoperti.length}
      <div class="riga vuoti" role="row">
        <span class="chi" role="rowheader"><b>Scoperti</b></span>
        {#each giorni as g (g)}
          <div class="c" role="gridcell">
            {#each scopertiPerGiorno.get(g) ?? [] as t (t.id)}
              {#if senzaPostazione(t)}
                <span class="blk vuoto ar-{areaDi(t.postazione)}" title="Scoperto: {ora(t.inizio)}–{ora(t.fine)} · {dove(t)} (postazione eliminata)"><span class="o">{ora(t.inizio)}–{ora(t.fine)}</span><span class="p" aria-hidden="true">{breve_(t.postazione)}</span><span class="sr">Scoperto, {dove(t)}, postazione eliminata</span></span>
              {:else}
              <button type="button" class="blk vuoto ar-{areaDi(t.postazione)}" class:scelto={sceltoId === t.id} aria-pressed={sceltoId === t.id}
                title="Scoperto: {ora(t.inizio)}–{ora(t.fine)} · {dove(t)}" aria-label="Scoperto: {ora(t.inizio)}–{ora(t.fine)} · {dove(t)}"
                onclick={() => (sceltoId = sceltoId === t.id ? '' : t.id)}><span class="o">{ora(t.inizio)}–{ora(t.fine)}</span><span class="p">{breve_(t.postazione)}</span></button>
              {/if}
            {/each}
          </div>
        {/each}
        <span class="tot m">{scoperti.length}</span>
      </div>
    {/if}

    {#snippet rigaPersona(p: PersonaStaff)}
      {@const st = stato(p)}
      {@const o = ore.get(p.id)?.ore ?? 0}
      <div class="riga" role="row">
        <span class="chi" class:spenta={st.spenta} title={st.perche || undefined} role="rowheader"><Avatar iniziali={iniziali(p.nome)} misura={30} /><span class="nome">{p.nome}</span></span>
        {#each giorni as g (g)}
          {@const suoi = turniPerCella.get(`${p.id}|${g}`) ?? []}
          {@const quelGiorno = !!scelto && scelto.data === g && ammessa(postDi(scelto), p)}
          {@const sovr = quelGiorno ? suoi.find((t) => siAccavallano(breve(t), breve(scelto!))) : undefined}
          <div class="c" class:spenta={st.spenta && !sovr} role="gridcell">
            {#each suoi as t (t.id)}
              <div class="riga-blk">
                <span class="blk ar-{areaDi(t.postazione)}" class:spento={!!sovr} title="{ora(t.inizio)}–{ora(t.fine)} · {dove(t)}"><span class="o">{ora(t.inizio)}–{ora(t.fine)}</span><span class="p" aria-hidden="true">{breve_(t.postazione)}</span><span class="sr">{dove(t)}</span></span>
                {#if sovr === t}<button type="button" class="piu-acc" title={`Assegna comunque: si accavalla con ${ora(t.inizio)}–${ora(t.fine)} · ${dove(t)}`}
                  aria-label={`Assegna comunque a ${p.nome}: si accavalla con ${ora(t.inizio)}–${ora(t.fine)}`} onclick={() => qui(p, true)}><Icona nome="piu" /></button>{/if}
              </div>
            {/each}
            {#if quelGiorno && !sovr}<button type="button" class="qui-btn" aria-label={`Assegna qui: ${p.nome}`} onclick={() => qui(p, false)}>Assegna qui</button>{/if}
          </div>
        {/each}
        <span class="tot" class:spenta={st.spenta}><b class="m">{formatH(o)}</b><span class="ore-b"><i style="width: {Math.min(100, (o / 22) * 100)}%" class:troppe={o > 18}></i></span></span>
      </div>
    {/snippet}

    {#if perMansione}
      {#each gruppiMansione as gr (gr.nome)}
        {@const chiuso = !!gruppiChiusi[gr.nome]}
        <button type="button" class="gr-mansione" aria-expanded={!chiuso} onclick={() => invertiGruppo(gr.nome)}>
          <Icona nome={chiuso ? 'dx' : 'giu'} />
          <span>{gr.nome}</span>
          <span class="pill">{gr.persone.length}</span>
        </button>
        {#if !chiuso}
          {#each gr.persone as p (p.id)}{@render rigaPersona(p)}{/each}
        {/if}
      {:else}
        <div class="vuoto-griglia"><StatoVuoto testo={cerca.trim() || soloConTurni ? 'Nessuna persona con questi filtri.' : 'Nessuna persona nello staff.'} /></div>
      {/each}
    {:else}
      {#each righeVisibili as p (p.id)}
        {@render rigaPersona(p)}
      {:else}
        <div class="vuoto-griglia"><StatoVuoto testo={cerca.trim() || soloConTurni ? 'Nessuna persona con questi filtri.' : 'Nessuna persona nello staff.'} /></div>
      {/each}
    {/if}
  </div>
</div>

{#if restanti > 0}
  <div class="piede-lista">
    {#if restanti > PASSO_RIGHE}
      <button type="button" class="btn btn-secondary btn-sm" onclick={() => (limiteRighe += PASSO_RIGHE)}>Mostra altri {PASSO_RIGHE}</button>
    {/if}
    <button type="button" class="btn btn-quieto btn-sm" onclick={() => (limiteRighe = righeFiltrate.length)}>Mostra tutti</button>
  </div>
{/if}

<style>
  .riga-corta { display: flex; align-items: center; gap: var(--space-4); }
  .barra-persone { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .cerca-p { flex: 1 1 200px; max-width: 280px; min-width: 0; }
  .conto-p { white-space: nowrap; }
  .vuoto-griglia { border-top: 1px solid var(--line-soft); }
  .piede-lista { display: flex; justify-content: center; gap: var(--space-8); flex-wrap: wrap; }
  .scorre { padding: 0; overflow-x: auto; }
  .gp { min-width: 940px; }
  .riga { display: grid; grid-template-columns: 190px repeat(7, minmax(0, 1fr)) 92px; }
  .th { padding: var(--space-10) var(--space-8); display: flex; flex-direction: column; align-items: center; line-height: 1.15; border-bottom: 1px solid var(--line); }
  .th b { font-family: var(--font-display); font-size: 20px; font-weight: 800; }
  .th.primo { align-items: flex-start; justify-content: flex-end; padding-left: var(--space-12); }
  /* se la tabella non sta nello spazio scorre dentro la card e la colonna delle persone resta ferma */
  .th.primo, .chi { position: sticky; left: 0; z-index: 1; background: var(--surface); }
  .th.ultimo { align-items: flex-end; justify-content: flex-end; padding-right: var(--space-12); }
  .gr-mansione {
    display: flex; align-items: center; gap: var(--space-8); width: 100%; min-height: 40px;
    padding: var(--space-6) var(--space-12); border: none; border-top: 1px solid var(--line);
    background: var(--carta); color: var(--ink); font: inherit; font-size: var(--text-xs);
    font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; cursor: pointer; text-align: left;
  }
  .gr-mansione:hover { background: var(--surface-sunken); }
  .gr-mansione :global(.ic) { width: 16px; height: 16px; color: var(--muted); }
  .chi { padding: var(--griglia-pad) var(--space-12); display: flex; align-items: center; gap: var(--space-10); border-top: 1px solid var(--line-soft); min-width: 0; font-size: var(--text-md); }
  .chi .nome { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .c { padding: 4px; border-top: 1px solid var(--line-soft); border-left: 1px solid var(--line-soft); display: flex; flex-direction: column; gap: 4px; min-height: var(--griglia-min-h); min-width: 0; }
  .tot { padding: var(--griglia-pad) var(--space-12); border-top: 1px solid var(--line-soft); border-left: 1px solid var(--line-soft); display: flex; flex-direction: column; justify-content: center;
    align-items: flex-end; gap: 4px; font-size: var(--text-sm); }
  .ore-b { width: 64px; height: 6px; border-radius: 3px; background: var(--surface-sunken); overflow: hidden; }
  .ore-b i { display: block; height: 100%; background: var(--cloro); }
  .ore-b i.troppe { background: var(--warn); }
  /* la riga dei turni scoperti, in rosso tenue */
  .vuoti > * { background: var(--ferma-bg); }
  .vuoti .chi, .vuoti .tot { color: var(--ferma-fg); }
  /* chi non può coprire il turno scelto: grigio, senza cambiare l'altezza */
  .spenta { opacity: 0.7; filter: grayscale(1); } /* testo ancora leggibile (oltre 4,5:1): a dire «non adatto» bastano il grigio e la tinta */
  .blk { position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 1px; padding: 5px 6px; border-radius: 8px; border: none; background: var(--a-bg); color: var(--a-fg); font: inherit;
    text-align: left; min-width: 0; }
  button.blk { cursor: pointer; }
  .blk .o { font-family: var(--font-mono); font-size: var(--text-2xs); white-space: nowrap; overflow: hidden; }
  /* il nome breve della postazione («Femminile · 3») può andare su due righe: accanto al «+» ambra lo spazio è poco, e il numero deve leggersi */
  .blk .p { font-size: var(--text-xs); font-weight: 700; color: var(--ink); overflow: hidden; overflow-wrap: anywhere; }
  .blk.vuoto { background: repeating-linear-gradient(135deg, var(--surface) 0 7px, var(--ferma-bg) 7px 10px); color: var(--ferma-fg); box-shadow: inset 0 0 0 2px var(--ferma); }
  .blk.vuoto .p { color: var(--ferma-fg); }
  .blk.vuoto.scelto { box-shadow: inset 0 0 0 3px var(--ink); }
  .blk.scelto::after { content: none; } /* il ✓ di `.scelto` coprirebbe l'orario: nel blocco basta il bordo */
  .blk.spento { opacity: 0.7; filter: grayscale(1); }
  .riga-blk { display: flex; gap: 4px; align-items: stretch; min-width: 0; }
  .riga-blk .blk { flex: 1; }
  /* si accavalla: un piccolo + tratteggiato accanto al turno con cui si sovrappone, per assegnare comunque */
  .piu-acc { position: relative; width: 24px; flex-shrink: 0; padding: 0; border: 1.5px dashed var(--warn); border-radius: var(--radius-sm); background: var(--warn-bg); color: var(--warn); font: inherit; display: grid; place-items: center;
    font-weight: 800; line-height: 1; cursor: pointer; }
  .piu-acc::after { content: ''; position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; transform: translate(-50%, -50%); } /* area di tocco da 44 px */
  .piu-acc :global(.ic) { width: 16px; height: 16px; }
  .piu-acc:hover { border-style: solid; }
  .qui-btn { position: relative; flex: 1; min-height: 36px; border: 1.5px dashed var(--cloro); border-radius: var(--radius-sm); background: var(--cloro-soft); color: var(--cloro-ink); font: inherit; font-size: var(--text-xs);
    font-weight: 700; cursor: pointer; }
  .qui-btn::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 44px; transform: translateY(-50%); } /* area di tocco da 44 px */
</style>
