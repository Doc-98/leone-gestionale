<script lang="ts">
  import Azione from '../../Azione.svelte';
  import Conferma from '../../Conferma.svelte';
  import Icona from '../../Icona.svelte';
  import MessaggioBlocco from '../../MessaggioBlocco.svelte';
  import type { RigaAssegnazione, TurnoAssegnazione } from '../../../lib/api';
  import {
    avvisiDellaRiga, avvisiVisibili, letteraOccupante, senzaSpezzare, segmentiPosti, sceltaDelTurno, serveSoprannumero, testoLiberi, testoSottoTurno, testoTenuti,
  } from '../../../lib/assegnazione';
  import { turnoBreve } from '../../../lib/campagne';
  import { ordinale } from '../../../lib/graduatoria';
  import type { MessaggioPagina } from '../../../lib/messaggio';

  /**
   * Un turno della griglia (mockup 4A): giorno e ora, la barra dei posti (continuano · riconferme e proposte · bozze · liberi ·
   * tenuti), «1 libero» e «di 8 · 5 continuano», chi occupa i posti per la campagna (R riconferma, P proposta, B bozza, con «Rimuovi»)
   * e, con una richiesta scelta, «Assegna» con gli avvisi del server sopra. Se la richiesta l'aveva scelto il turno si accende con
   * «1ª scelta». Un turno pieno chiede il soprannumero a due tocchi («Assegna in soprannumero?»): mai implicito. La matita cambia i
   * posti per i nuovi (solo con il permesso). Tutto quello che si vede viene dal server: la scheda non fa conti.
   */
  let { turno, riga = null, richieste, fratelli, modificabile, postiModificabili, soprannumero = false, lavoro = false, messaggio = null, postiLiberati = null, assegna, togli, cambiaPosti }: {
    turno: TurnoAssegnazione;
    /** la richiesta scelta */
    riga?: RigaAssegnazione | null;
    /** tutte le richieste del corso: da qui si sa quali bozze si possono togliere */
    richieste: RigaAssegnazione[];
    fratelli: boolean;
    modificabile: boolean;
    postiModificabili: boolean;
    /** il server ha risposto che il turno è pieno anche se gli avvisi non lo dicevano: «Assegna» chiede il soprannumero */
    soprannumero?: boolean;
    /** una scrittura è in corso: i pulsanti «Assegna» sono spenti e dicono «Assegno…» */
    lavoro?: boolean;
    messaggio?: MessaggioPagina | null;
    /** dove porta «Posti liberati» (lo scorrimento del corso): c'è solo con posti liberi e nessuna bozza che li prenda */
    postiLiberati?: string | null;
    assegna: () => void;
    togli: (richiestaId: string) => void;
    cambiaPosti: () => void;
  } = $props();

  const quando = $derived(turnoBreve(turno, true));
  const barra = $derived(segmentiPosti(turno));
  const scelta = $derived(riga ? sceltaDelTurno(riga, turno.lezioneId) : null);
  const tuttiAvvisi = $derived(riga ? avvisiVisibili(riga.avvisiPerTurno?.[turno.lezioneId] ?? [], fratelli) : []);
  // il testo sui fratelli sta una volta sola nella riga della richiesta; il server lo mette sui turni che NON si accavallano con
  // quelli del fratello: nella card resta un segno positivo sui turni compatibili (senza quell'avviso)
  const avvisi = $derived(tuttiAvvisi.filter((a) => a.tipo !== 'FRATELLI_ORARI'));
  const rigaConFratelli = $derived(!!riga && fratelli && avvisiDellaRiga(riga.avvisi, riga.avvisiPerTurno, true).some((a) => a.tipo === 'FRATELLI_ORARI'));
  const stessoOrarioFratello = $derived(rigaConFratelli && !tuttiAvvisi.some((a) => a.tipo === 'FRATELLI_ORARI'));
  const pieno = $derived(turno.liberi != null && turno.liberi <= 0);
  // una riconferma accettata si iscrive dal foglio, che chiede lui il soprannumero: niente doppia conferma
  const chiedeSopra = $derived(!riga?.daIscrivere && (serveSoprannumero(avvisi) || soprannumero));
  const tenuti = $derived(testoTenuti(turno));
  const nome = $derived(riga ? `${riga.nome} ${riga.cognome}` : '');
  const giaQui = $derived(!!riga?.proposta?.turni.includes(turno.lezioneId));
  const rifiutato = $derived(!!riga?.turniEsclusi.includes(turno.lezioneId));
  const puoAssegnare = $derived(!!riga && modificabile && (riga.assegnabile || riga.daIscrivere) && !giaQui && !rifiutato);
  const tolgibile = (richiestaId: string) => modificabile && richieste.some((r) => r.richiestaId === richiestaId && r.assegnabile && r.proposta?.stato === 'BOZZA');

  /** Chi occupa: «Marco Prova · 6ª», una riconferma in bozza «Sofia Fittizia · riconf.». */
  function testoOccupante(o: TurnoAssegnazione['occupanti'][number]): string {
    const base = `${o.nome} ${o.cognome}`;
    if (o.posizione != null) return `${base} · ${ordinale(o.posizione)}`;
    return o.statoProposta === 'BOZZA' && o.tipo === 'RICONFERMA' ? `${base} · riconf.` : base;
  }
  const parolaLettera = { R: 'riconferma', P: 'proposta', B: 'bozza' } as const;
  const altre = $derived(turno.altreCampagne ?? 0);
  const solo = $derived([
    turno.continuano ? `${turno.continuano} continuano` : '', turno.proposte ? `${turno.proposte} tra riconferme e proposte` : '', turno.bozze ? `${turno.bozze} ${turno.bozze === 1 ? 'bozza' : 'bozze'}` : '', altre ? `${altre} da altre campagne` : '',
  ].filter(Boolean).join(', '));
</script>

<section class="card turno" class:punta={scelta != null} class:pieno data-card="turno:{turno.lezioneId}" tabindex="-1" aria-label={quando}>
  <div class="th">
    <b>{quando}</b>
    {#if postiModificabili}<Azione icona="matita" etichetta="Cambia i posti per i nuovi di {quando}" onclick={cambiaPosti} />{/if}
  </div>
  {#if scelta != null}<span class="pill cloro badge">{ordinale(scelta)} scelta</span>{/if}

  {#if barra}
    <div class="posti" aria-hidden="true" data-testid="barra-posti">
      {#each { length: barra.continuano } as _, k (`c${k}`)}<i class="c"></i>{/each}
      {#each { length: barra.proposte } as _, k (`r${k}`)}<i class="r"></i>{/each}
      {#each { length: barra.bozze } as _, k (`b${k}`)}<i class="b"></i>{/each}
      {#each { length: altre } as _, k (`a${k}`)}<i class="a"></i>{/each}
      {#each { length: barra.liberi } as _, k (`l${k}`)}<i></i>{/each}
      {#each { length: barra.tenuti } as _, k (`x${k}`)}<i class="x"></i>{/each}
      {#each { length: barra.oltre } as _, k (`o${k}`)}<i class="o"></i>{/each}
    </div>
    {#if solo}<span class="sr">{solo}</span>{/if}
  {/if}
  <div class="riga-p">
    {#if pieno}<span class="pill nw" class:warn={(turno.liberi ?? 0) < 0}>{testoLiberi(turno)}</span>{:else}<span class="small nw forte">{testoLiberi(turno)}</span>{/if}
    <span class="small muted nw">{senzaSpezzare(testoSottoTurno(turno))}</span>
  </div>
  {#if postiLiberati && !pieno && turno.bozze === 0}<a class="btn btn-quieto btn-sm sx-l" href={postiLiberati}>Posti liberati</a>{/if}
  {#if altre > 0}<span class="small muted altre">{altre} da altre campagne</span>{/if}
  {#if tenuti}<span class="small muted tenuti">{tenuti}</span>{/if}

  {#if turno.occupanti.length}
    <ul class="occ" aria-label="Chi ha un posto in {quando}">
      {#each turno.occupanti as o (o.richiestaId)}
        {@const l = letteraOccupante(o)}
        <li>
          <span class="k" aria-hidden="true">{l}</span><span class="sr">{parolaLettera[l]}: </span>
          <span class="chi" class:bozza={l === 'B'}>{testoOccupante(o)}</span>
          {#if l === 'B' && tolgibile(o.richiestaId)}
            <button type="button" class="btn btn-quieto btn-sm togli" aria-label="Rimuovi {o.nome} {o.cognome} da {quando}" onclick={() => togli(o.richiestaId)}>Rimuovi</button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if riga && modificabile && (riga.assegnabile || riga.daIscrivere)}
    {#if avvisi.length}
      <ul class="avvisi" aria-label="Avvisi per {nome}">
        {#each avvisi as a, k (k)}<li class="small"><Icona nome="avviso" /><span>{a.testo}</span></li>{/each}
      </ul>
    {/if}
    {#if stessoOrarioFratello}<span class="small fratello">Stesso orario del fratello</span>{/if}
    {#if rifiutato}
      <span class="small muted">{nome} ha rifiutato questo turno.</span>
    {:else if giaQui}
      <span class="small muted">{nome} ha già questo turno.</span>
    {:else if puoAssegnare}
      <div class="az">
        {#if chiedeSopra}
          <Conferma tono="cloro" class="btn btn-sm btn-secondary" domanda="Assegna in soprannumero?" etichetta="Assegna {nome} a {quando} in soprannumero" disabled={lavoro} onclick={assegna}>{lavoro ? 'Assegno…' : 'Assegna'}</Conferma>
        {:else}
          <button type="button" class="btn btn-sm btn-secondary" aria-label="Assegna {nome} a {quando}" disabled={lavoro} onclick={assegna}>{lavoro ? 'Assegno…' : 'Assegna'}</button>
        {/if}
      </div>
    {/if}
  {/if}

  {#if messaggio}<MessaggioBlocco testo={messaggio.testo} tipo={messaggio.tipo} chiave={messaggio} />{/if}
</section>

<style>
  .sx-l { align-self: flex-start; }
  /* su tablet, telefono e schermi a tocco il pulsante è alto 44 px davvero, non solo nell'area invisibile */
  @media (max-width: 1023px), (pointer: coarse) { .sx-l { height: 44px; } }
  .turno { padding: var(--space-12) var(--space-14); display: flex; flex-direction: column; gap: var(--space-8); min-width: 0; }
  .turno:focus { outline: none; }
  .turno:focus-visible { outline: 2px solid var(--cloro); outline-offset: 2px; }
  .turno.punta { border: 2px solid var(--cloro); padding: calc(var(--space-12) - 1px) calc(var(--space-14) - 1px); }
  .turno.pieno { background: var(--surface-sunken); }
    .th { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); min-height: 44px; margin-block: calc(-1 * var(--space-6)); }
  .th b { flex: 1 1 auto; min-width: 0; font-family: var(--font-mono); font-weight: 500; font-size: var(--text-md); white-space: nowrap; }
  .th :global(.azione) { width: 44px; height: 44px; margin-right: calc(-1 * var(--space-8)); }
  .badge { align-self: flex-start; }
  .nw { white-space: nowrap; }
  .forte { font-weight: 700; }
  .posti { display: flex; gap: 2px; height: 10px; }
  .posti i { flex: 1; border-radius: 2px; background: var(--surface-sunken); border: 1px solid var(--line); }
  .turno.pieno .posti i:not(.c, .r, .b, .a, .x, .o) { background: var(--surface); }
  .posti i.c { background: var(--fill); border-color: var(--fill); }
  .posti i.r { background: var(--cloro); border-color: var(--cloro); }
  .posti i.b { background: repeating-linear-gradient(45deg, var(--cloro) 0 2px, var(--cloro-soft) 2px 5px); border-color: var(--cloro); }
  .posti i.a { background: var(--line-strong); border-color: var(--line-strong); }
  .posti i.x { background: transparent; border-style: dashed; border-color: var(--line-strong); }
  .posti i.o { background: var(--warn-bg); border-color: var(--warn); }
  .riga-p { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .tenuti, .altre { overflow-wrap: anywhere; }
  .occ { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; font-size: var(--text-sm); }
  .occ li { display: flex; align-items: center; gap: var(--space-6); min-height: 26px; min-width: 0; }
  .occ .k { font-size: var(--text-2xs); font-weight: 700; color: var(--muted); width: 20px; flex-shrink: 0; }
  .occ .chi { min-width: 0; flex: 1 1 auto; overflow-wrap: anywhere; }
  .occ .chi.bozza { font-weight: 600; }
  .togli { flex-shrink: 0; }
  .avvisi { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-4); color: var(--warn); }
  .avvisi li { display: flex; align-items: flex-start; gap: var(--space-6); }
  .avvisi :global(.ic) { width: 16px; height: 16px; margin-top: 2px; flex-shrink: 0; }
  .fratello { color: var(--muted); font-weight: 600; }
  .az { display: flex; justify-content: flex-end; margin-top: auto; }
  .az :global(.btn), .togli { height: 44px; }
  .turno { height: 100%; box-sizing: border-box; }
</style>
