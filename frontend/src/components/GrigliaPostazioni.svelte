<script lang="ts">
  import Icona from './Icona.svelte';
  import StatoVuoto from './StatoVuoto.svelte';
  import type { PersonaBreve, Postazione } from '../lib/api';
  import { formatH, gruppi, nomeCorto, type Gruppo } from '../lib/gestione';
  import { oreTra } from '../lib/date';
  import { segnaScorrimento } from '../lib/scorrimento';

  /**
   * La settimana per postazione: una riga per postazione, raggruppate per area (con la fascia colorata), una colonna
   * per giorno. Una postazione è una persona alla volta: il «+» compare solo nelle caselle libere e, per una persona in
   * più, si aggiunge una postazione al gruppo. Serve alla pianificazione e alla settimana tipo.
   */
  export interface Colonna {
    chiave: string;
    /** «lun» */
    giorno: string;
    /** il numero del giorno (nella settimana tipo non c'è) */
    numero?: number;
    oggi?: boolean;
  }
  export interface Blocco {
    id: string;
    /** null = la postazione è stata eliminata (ADR 0030): il blocco sta nella fascia «Postazioni eliminate», in sola lettura */
    postazioneId: string | null;
    /** il nome (copiato) della postazione: serve ai blocchi di una postazione eliminata */
    postazione?: string;
    colonna: string;
    inizio: string;
    fine: string;
    persona: PersonaBreve | null;
    /** C'è una richiesta aperta su questo turno: un pallino da notifica sull'angolo. */
    notifica?: string;
  }

  let { colonne, postazioni, blocchi, scelto = '', evidenzia = '', oreRiga = false, caricamento = false, etichetta, apri, nuovo, nuovaPostazione }: {
    colonne: Colonna[];
    postazioni: Postazione[];
    blocchi: Blocco[];
    scelto?: string;
    /** Id della persona da evidenziare: gli altri turni si spengono. */
    evidenzia?: string;
    /** Le ore della settimana sotto il nome della postazione (e quante ne servono, se la postazione lo dice). */
    oreRiga?: boolean;
    /** Le postazioni non sono ancora arrivate: «…» al posto di «Nessuna postazione». */
    caricamento?: boolean;
    etichetta: string;
    apri: (id: string) => void;
    nuovo: (postazioneId: string, colonna: string) => void;
    nuovaPostazione?: (g: Gruppo) => void;
  } = $props();

  const elenco = $derived(gruppi(postazioni));
  const perCella = $derived.by(() => {
    const m = new Map<string, Blocco[]>();
    for (const b of blocchi) {
      if (b.postazioneId == null) continue;
      const k = `${b.postazioneId}|${b.colonna}`;
      m.set(k, [...(m.get(k) ?? []), b].sort((x, y) => x.inizio.localeCompare(y.inizio)));
    }
    return m;
  });
  /** I turni di postazioni eliminate, una riga per nome copiato, solo nelle settimane in cui ce ne sono. */
  const eliminate = $derived.by(() => {
    const m = new Map<string, Blocco[]>();
    for (const b of blocchi) {
      if (b.postazioneId != null) continue;
      const nome = b.postazione?.trim() || 'Postazione eliminata';
      m.set(nome, [...(m.get(nome) ?? []), b]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'it')).map(([nome, bl]) => ({
      nome,
      perCella: bl.reduce((c, b) => c.set(b.colonna, [...(c.get(b.colonna) ?? []), b].sort((x, y) => x.inizio.localeCompare(y.inizio))), new Map<string, Blocco[]>()),
    }));
  });
  const hhmm = (s: string) => s.slice(0, 5);
  const oreDi = (l: Blocco[]) => l.reduce((s, b) => s + oreTra(b.inizio, b.fine), 0);
  const oreColonna = (c: string) => oreDi(blocchi.filter((b) => b.colonna === c));
  const orePostazione = (id: string) => oreDi(blocchi.filter((b) => b.postazioneId === id));
  const ariaBlocco = (nome: string, c: Colonna, b: Blocco) =>
    `${nome}, ${c.giorno} ${c.numero ?? ''}, ${hhmm(b.inizio)}–${hhmm(b.fine)}, ${b.persona?.nome ?? 'scoperto'}${b.notifica ? `, ${b.notifica}` : ''}`;
</script>

<div class="card cornice-s">
<div class="scorre" use:segnaScorrimento>
  <div class="gr" role="grid" aria-label={etichetta} style="--n: {colonne.length}">
    <div class="riga-gr" role="row">
      <span class="th primo" role="columnheader"><span class="lbl">Postazione</span></span>
      {#each colonne as c (c.chiave)}
        <span class="th" class:oggi={c.oggi} role="columnheader">
          {#if c.numero}<span class="lbl">{c.giorno}</span><b>{c.numero}</b>{:else}<b class="solo">{c.giorno}</b>{/if}
          <span class="muted m ore-g">{formatH(oreColonna(c.chiave))}</span>
        </span>
      {/each}
    </div>
    {#each elenco as g (g.chiave)}
      <div class="area-t ar-{g.area}" role="row"><span role="rowheader"><i></i>{g.nome}</span></div>
      {#each g.righe as r (r.postazione.id)}
        <div class="riga-gr" role="row">
          <div class="nome-r" role="rowheader" title={r.postazione.nome}>
            <span><b>{r.etichetta}</b></span>
            {#if oreRiga}
              {@const fatte = orePostazione(r.postazione.id)}
              {@const servono = r.postazione.oreSettimanali}
              {#if servono}
                <span class="m ore-r" class:sotto={fatte < servono} title={fatte < servono ? `Mancano ${formatH(servono - fatte)} alle ${formatH(servono)} a settimana` : `Coperte le ${formatH(servono)} a settimana`}>{formatH(fatte).replace(' h', '')} / {formatH(servono)}</span>
              {:else}<span class="muted m ore-r">{formatH(fatte)}</span>{/if}
            {/if}
          </div>
          {#each colonne as c (c.chiave)}
            {@const qui = perCella.get(`${r.postazione.id}|${c.chiave}`) ?? []}
            <div class="cella" class:oggi={c.oggi} role="gridcell">
              {#each qui as b (b.id)}
                <button type="button" class="blk ar-{g.area}" data-blocco={b.id} class:vuoto={!b.persona} class:scelto={scelto === b.id}
                  class:spento={!!evidenzia && b.persona?.id !== evidenzia} onclick={() => apri(b.id)}
                  aria-label={ariaBlocco(r.postazione.nome, c, b)}>
                  <span class="o">{hhmm(b.inizio)}–{hhmm(b.fine)}</span>
                  <span class="p">{b.persona ? nomeCorto(b.persona.nome) : 'Scoperto'}</span>
                  {#if b.notifica}<span class="notifica" title={b.notifica}></span>{/if}
                </button>
              {/each}
              {#if !qui.length}
                <button type="button" class="piu-c" aria-label={`Nuovo turno: ${r.postazione.nome}, ${c.giorno} ${c.numero ?? ''}`} onclick={() => nuovo(r.postazione.id, c.chiave)}><Icona nome="piu" /></button>
              {/if}
            </div>
          {/each}
        </div>
      {/each}
      {#if nuovaPostazione}
        <div class="riga-gr nuova" role="row">
          <button type="button" class="nuova-post" aria-label={`Aggiungi una postazione a «${g.nome}»`} title={`Aggiungi una postazione a «${g.nome}»`} onclick={() => nuovaPostazione(g)}><b><Icona nome="piu" /></b><span class="t-np">Aggiungi una postazione</span></button>
        </div>
      {/if}
    {:else}
      {#if !eliminate.length}<StatoVuoto {caricamento} testo="Nessuna postazione." spiega={{ tema: 'le postazioni', testo: 'Aggiungile da «Mansioni e postazioni», nelle impostazioni.' }} />{/if}
    {/each}
    {#if eliminate.length}
      <div class="area-t eliminate" role="row"><span role="rowheader"><i></i>Postazioni eliminate</span></div>
      {#each eliminate as e (e.nome)}
        <div class="riga-gr" role="row">
          <div class="nome-r" role="rowheader" title={e.nome}>
            <span class="nome-e"><b>{e.nome}</b></span>
            <span class="elim-r"><span class="tag t-soft">eliminata</span></span>
          </div>
          {#each colonne as c (c.chiave)}
            <div class="cella" class:oggi={c.oggi} role="gridcell">
              {#each e.perCella.get(c.chiave) ?? [] as b (b.id)}
                <button type="button" class="blk elim" data-blocco={b.id} class:vuoto={!b.persona} class:scelto={scelto === b.id}
                  class:spento={!!evidenzia && b.persona?.id !== evidenzia} onclick={() => apri(b.id)} aria-label={ariaBlocco(`${e.nome} (eliminata)`, c, b)}>
                  <span class="o">{hhmm(b.inizio)}–{hhmm(b.fine)}</span>
                  <span class="p">{b.persona ? nomeCorto(b.persona.nome) : 'Scoperto'}</span>
                </button>
              {/each}
            </div>
          {/each}
        </div>
      {/each}
    {/if}
  </div>
</div>
</div>

<style>
  /* la griglia sta nello spazio che c'è (prima colonna da 104 px, giorni da 84 px: a 1024 px stanno nei 694 px della colonna principale); se non basta scorre dentro la card e un'ombra al bordo lo dice (`data-sx` / `data-dx`) */
  .cornice-s { position: relative; overflow: hidden; }
  .cornice-s::before, .cornice-s::after { content: ''; position: absolute; top: 0; bottom: 0; width: var(--space-16); pointer-events: none; opacity: 0; transition: opacity 0.15s; z-index: 2; }
  .cornice-s::before { left: 0; background: linear-gradient(to right, color-mix(in srgb, var(--ink) 22%, transparent), transparent); }
  .cornice-s::after { right: 0; background: linear-gradient(to left, color-mix(in srgb, var(--ink) 22%, transparent), transparent); }
  .cornice-s:global([data-sx])::before, .cornice-s:global([data-dx])::after { opacity: 1; }
  .scorre { padding: 0; overflow-x: auto; }
  .gr { min-width: calc(104px + var(--n) * 84px); }
  .riga-gr { display: grid; grid-template-columns: 104px repeat(var(--n), minmax(0, 1fr)); }
  .th { padding: var(--space-10) var(--space-8); display: flex; flex-direction: column; align-items: center; line-height: 1.15; border-bottom: 1px solid var(--line); }
  /* se la griglia scorre, la prima colonna (e il nome dell'area) restano fermi a sinistra */
  .th.primo, .nome-r { position: sticky; left: 0; z-index: 1; background: var(--surface); }
  .area-t > span { position: sticky; left: var(--space-12); }
  .th.primo { align-items: flex-start; justify-content: flex-end; padding-left: var(--space-10); }
  .th b { font-family: var(--font-display); font-size: 20px; font-weight: 800; }
  .th b.solo { font-size: var(--text-lg); }
  .th.oggi { background: var(--cloro-soft); color: var(--cloro-ink); }
  .th.oggi .lbl { color: var(--cloro-ink); }
  .ore-g { font-size: var(--text-2xs); }
  /* fascia dell'area: tinta del suo colore, con il filo a sinistra */
  .area-t { display: flex; align-items: center; padding: var(--space-10) var(--space-12) var(--space-6); font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.06em;
    text-transform: uppercase; color: var(--a-fg); background: var(--a-bg); border-top: 1px solid var(--line); box-shadow: inset 4px 0 0 var(--a); }
  .area-t span { display: inline-flex; align-items: center; gap: var(--space-8); }
  .area-t i { width: 10px; height: 10px; border-radius: 3px; background: var(--a); display: inline-block; }
  .nome-r { padding: var(--griglia-pad) var(--space-6) var(--griglia-pad) var(--space-10); font-size: var(--text-md); display: flex; flex-direction: column; justify-content: center; gap: 1px; border-top: 1px solid var(--line-soft); min-width: 0; }
  /* il nome sta su due righe al massimo, poi «…» solo se proprio non ci sta; le ore sotto non si tagliano */
  .nome-r > span:first-child { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: anywhere; }
  .nome-r .ore-r { white-space: nowrap; }
  .ore-r { font-size: var(--text-xs); color: var(--muted); }
  .ore-r.sotto { color: var(--warn); font-weight: 700; }
  .cella { padding: 3px; border-top: 1px solid var(--line-soft); border-left: 1px solid var(--line-soft); display: flex; flex-direction: column; gap: 4px; min-height: var(--griglia-min-h); min-width: 0; }
  .cella.oggi { background: color-mix(in srgb, var(--cloro) 5%, transparent); }
  .blk { position: relative; display: flex; flex-direction: column; gap: 1px; padding: 5px 3px; border-radius: 8px; border: none; background: var(--a-bg); color: var(--a-fg);
    font: inherit; text-align: left; cursor: pointer; min-width: 0; }
  .blk .o { font-family: var(--font-mono); font-size: var(--text-2xs); letter-spacing: -0.04em; white-space: nowrap; overflow: hidden; }
  .blk .p { font-size: var(--text-xs); font-weight: 700; letter-spacing: -0.02em; color: var(--ink); overflow: hidden; white-space: nowrap; }
  /* scoperto: bianco a righe rosse con il bordo rosso, per non confondersi con nessun colore di area */
  .blk.vuoto { background: repeating-linear-gradient(135deg, var(--surface) 0 7px, var(--ferma-bg) 7px 10px); color: var(--ferma-fg); box-shadow: inset 0 0 0 2px var(--ferma); }
  .blk.vuoto .p { color: var(--ferma-fg); }
  .blk.scelto { box-shadow: inset 0 0 0 2px var(--a-fg); }
  .blk.scelto::after { content: none; } /* il ✓ di `.scelto` coprirebbe l'orario: nel blocco basta il bordo */
  .blk.vuoto.scelto { box-shadow: inset 0 0 0 3px var(--ferma); }
  .blk.spento { opacity: 0.28; }
  .notifica { position: absolute; top: -4px; right: -4px; width: 11px; height: 11px; border-radius: 50%; background: var(--warn); box-shadow: 0 0 0 2px var(--surface); }
  .piu-c :global(.ic) { width: 16px; height: 16px; }
  .piu-c { flex: 1; min-height: 20px; border: 1px dashed transparent; border-radius: 8px; background: none; color: transparent; font: inherit; cursor: pointer; display: grid; place-items: center; }
  .cella:hover .piu-c, .piu-c:focus-visible { border-color: var(--line-dashed); color: var(--muted); }
  /* postazioni eliminate: fascia e blocchi grigi, in sola lettura */
  .area-t.eliminate { color: var(--muted); background: var(--surface-sunken); box-shadow: inset 4px 0 0 var(--line-dashed); }
  .area-t.eliminate i { background: var(--line-dashed); }
  .nome-r .nome-e { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; word-break: break-word; }
  .nome-r .elim-r { display: flex; align-items: center; gap: var(--space-8); overflow: visible; }
  .blk.elim { background: var(--surface-sunken); color: var(--muted); box-shadow: inset 0 0 0 1px var(--line); }
  .blk.elim.vuoto { background: var(--surface-sunken); color: var(--muted); box-shadow: inset 0 0 0 1px var(--line); }
  .blk.elim .p, .blk.elim.vuoto .p { color: var(--ink); }
  .blk.elim.scelto { box-shadow: inset 0 0 0 2px var(--muted); }
  .riga-gr.nuova { display: block; }
  .nuova-post { display: inline-flex; align-items: center; gap: var(--space-6); margin: var(--space-6) var(--space-12) var(--space-10); padding: 5px 12px 5px 8px;
    border: 1px dashed color-mix(in srgb, var(--cloro) 55%, transparent); border-radius: var(--radius-pill); background: var(--surface); font: inherit; font-size: var(--text-sm);
    font-weight: 600; color: var(--cloro); cursor: pointer; white-space: nowrap; max-width: calc(100% - 2 * var(--space-12)); min-width: 0; box-sizing: border-box; }
  .t-np { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .nuova-post { position: relative; }
  .nuova-post::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 44px; transform: translateY(-50%); } /* area di tocco da 44 px */
  .nuova-post:hover { background: var(--cloro-soft); border-style: solid; }
  .nuova-post b { width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; background: var(--cloro-soft); }
  .nuova-post b :global(.ic) { width: 14px; height: 14px; }
</style>
