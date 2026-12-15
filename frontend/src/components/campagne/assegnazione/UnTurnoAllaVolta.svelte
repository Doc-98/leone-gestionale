<script lang="ts">
  import Azione from '../../Azione.svelte';
  import Conferma from '../../Conferma.svelte';
  import Icona from '../../Icona.svelte';
  import MessaggioBlocco from '../../MessaggioBlocco.svelte';
  import type { Assegnazione, RigaAssegnazione, TurnoAssegnazione } from '../../../lib/api';
  import { avvisiVisibili, senzaSpezzare, serveSoprannumero, testoLiberi, testoSottoTurno, testoTenuti, toccaA } from '../../../lib/assegnazione';
  import { turnoBreve } from '../../../lib/campagne';
  import { ordinale } from '../../../lib/graduatoria';
  import type { MessaggioPagina } from '../../../lib/messaggio';
  import { quanti } from '../../../lib/plurali';

  /**
   * «Un turno alla volta» (mockup 4C, telefono; domani anche lo scorrimento sul computer): i riquadri (Liberi su hero, Bozze,
   * Senza posto), poi una scheda per ogni turno con posti liberi: «Tocca a» con i primi due che l'avevano scelto (posizione, nome,
   * «1ª scelta», gli avvisi del server, «Assegna» che fa la coppia in un tocco) e «e altri N che lo avevano scelto». I turni
   * pieni sono righe chiuse in fondo: aperte danno lo stesso elenco, e «Assegna» chiede il soprannumero a due tocchi.
   * Il componente non chiama il server: le azioni le fa la pagina.
   */
  let { ass, fratelli = ass.fratelliStessoTurno, soprannumero, postiLiberati = null, lavoro = false, messaggio = null, assegna, cambiaPosti, apriBozze }: {
    ass: Assegnazione;
    fratelli?: boolean;
    /** il server ha già detto «pieno» per questa coppia: «Assegna» chiede il soprannumero */
    soprannumero: (richiestaId: string, lezioneId: string) => boolean;
    /** dove porta «Posti liberati» (lo scorrimento del corso): come nella card del turno, solo con posti liberi e nessuna bozza che li prenda */
    postiLiberati?: string | null;
    /** il messaggio dell'ultima azione: lo scrive la scheda del turno in cui si è agito (`turno:<id>`) */
    /** una scrittura è in corso: «Assegna» è spento e dice «Assegno…» */
    lavoro?: boolean;
    messaggio?: MessaggioPagina | null;
    assegna: (riga: RigaAssegnazione, turno: TurnoAssegnazione) => void;
    cambiaPosti: (turno: TurnoAssegnazione) => void;
    apriBozze: () => void;
  } = $props();

  const r = $derived(ass.riepilogo);
  const conPosto = $derived(ass.turni.filter((t) => t.liberi == null || t.liberi > 0));
  const pieni = $derived(ass.turni.filter((t) => t.liberi != null && t.liberi <= 0));
  let aperto = $state<string | null>(null);
  const dove = (t: TurnoAssegnazione) => `turno:${t.lezioneId}`;
  const msgDi = (t: TurnoAssegnazione) => (messaggio && messaggio.dove === dove(t) ? messaggio : null);
  /** Un messaggio per un turno che qui non c'è (la scheda è sparita perché il posto è finito) va in cima. */
  const inCima = $derived(messaggio && messaggio.dove.startsWith('turno:') && !ass.turni.some((t) => dove(t) === messaggio!.dove) ? messaggio : null);
  const nome = (x: RigaAssegnazione) => `${x.nome} ${x.cognome}`;
</script>

{#snippet tocca(t: TurnoAssegnazione)}
  {@const quando = turnoBreve(t, true)}
  {@const { primi, altri } = toccaA(t.lezioneId, ass.richieste)}
  {#if ass.modificabile}
    {#if primi.length}
      <div class="lbl">Tocca a</div>
      {#each primi as { riga, scelta } (riga.richiestaId)}
        {@const avvisi = avvisiVisibili([...riga.avvisi, ...(riga.avvisiPerTurno?.[t.lezioneId] ?? [])], fratelli)}
        <div class="riga">
          <span class="m small muted pos" aria-hidden="true">{riga.posizione != null ? ordinale(riga.posizione) : 'R'}</span>
          <div class="nome">
            <b>{nome(riga)}</b>
            <span>{scelta != null ? `${ordinale(scelta)} scelta` : 'qualsiasi turno'}{riga.daIscrivere ? ' · riconferma accettata' : ''}</span>
            {#each avvisi as a, k (k)}<span class="avv"><Icona nome="avviso" />{a.testo}</span>{/each}
          </div>
          <!-- una riconferma accettata si iscrive dal foglio, che chiede lui il soprannumero: niente doppia conferma -->
          {#if !riga.daIscrivere && (serveSoprannumero(avvisi) || soprannumero(riga.richiestaId, t.lezioneId))}
            <Conferma tono="cloro" class="btn btn-sm btn-secondary" domanda="Assegna in soprannumero?" etichetta="Assegna {nome(riga)} a {quando} in soprannumero" disabled={lavoro} onclick={() => assegna(riga, t)}>{lavoro ? 'Assegno…' : 'Assegna'}</Conferma>
          {:else}
            <button type="button" class="btn btn-sm btn-secondary" aria-label="Assegna {nome(riga)} a {quando}" disabled={lavoro} onclick={() => assegna(riga, t)}>{lavoro ? 'Assegno…' : 'Assegna'}</button>
          {/if}
        </div>
      {/each}
      {#if altri > 0}<div class="small muted">e {altri === 1 ? 'un altro che lo aveva scelto' : `altri ${altri} che lo avevano scelto`}</div>{/if}
    {:else}
      <div class="small muted">Nessuno da assegnare lo aveva scelto.</div>
    {/if}
  {/if}
{/snippet}

{#if inCima}<MessaggioBlocco testo={inCima.testo} tipo={inCima.tipo} chiave={inCima} />{/if}

<div class="riep in-riga" data-testid="riquadri">
  <div class="tile t-hero"><span class="lbl">Liberi</span><span class="v">{r.liberi ?? '—'}</span><span class="n">{r.liberi == null ? 'senza limite' : `in ${quanti(r.turniConPosto, 'turno', 'turni')}`}</span></div>
  <button type="button" class="tile" aria-haspopup="dialog" aria-label="Bozze: {r.bozze}. Apri l'elenco" disabled={r.bozze === 0} onclick={apriBozze}><span class="lbl">Bozze</span><span class="v">{r.bozze}</span><span class="n">{r.daInviare ? `${r.daInviare} da inviare` : 'da inviare: nessuna'}</span></button>
  <div class="tile" class:t-warn={r.senzaPosto > 0}><span class="lbl">Senza posto</span><span class="v">{r.senzaPosto}</span><span class="n">in graduatoria</span></div>
</div>

<div class="schede">
  {#each conPosto as t (t.lezioneId)}
    {@const quando = turnoBreve(t, true)}
    <section class="card scheda" data-card={dove(t)} tabindex="-1" aria-label={quando}>
      <div class="th">
        <b class="m">{quando}</b>
        <span class="grow"></span>
        <span class="d">{t.liberi ?? '∞'}</span><span class="small muted">{t.liberi == null ? 'senza limite' : t.liberi === 1 ? 'libero' : 'liberi'}</span>
        {#if ass.postiModificabili}<Azione icona="matita" etichetta="Cambia i posti per i nuovi di {quando}" onclick={() => cambiaPosti(t)} />{/if}
      </div>
      {#if testoTenuti(t)}<div class="small muted">{testoTenuti(t)}</div>{/if}
      {#if (t.altreCampagne ?? 0) > 0}<div class="small muted">{t.altreCampagne} da altre campagne</div>{/if}
      {#if postiLiberati && t.bozze === 0}<a class="btn btn-quieto btn-sm sx-l" href={postiLiberati}>Posti liberati</a>{/if}
      {@render tocca(t)}
      {#if msgDi(t)}<MessaggioBlocco testo={msgDi(t)!.testo} tipo={msgDi(t)!.tipo} chiave={msgDi(t)} />{/if}
    </section>
  {/each}
  {#if !conPosto.length}<div class="card vuoto"><p class="muted small nomargin">Nessun turno con posti liberi.</p></div>{/if}
</div>

{#if pieni.length}
  <section class="card pieni" aria-label="Turni pieni">
    <div class="lbl intest">Turni pieni · {pieni.length}</div>
    {#each pieni as t (t.lezioneId)}
      {@const quando = turnoBreve(t, true)}
      <div class="riga-p" data-card={dove(t)} tabindex="-1">
        <button type="button" class="apri" aria-expanded={aperto === t.lezioneId} aria-label="{quando}, {testoLiberi(t)}" onclick={() => (aperto = aperto === t.lezioneId ? null : t.lezioneId)}>
          <span class="m ora">{quando}</span>
          <span class="small muted sotto">{senzaSpezzare(`${testoLiberi(t)} · ${testoSottoTurno(t)}`)}</span>
          <Icona nome="dx" />
        </button>
        {#if aperto === t.lezioneId || msgDi(t)}
          <div class="dentro">
            {#if aperto === t.lezioneId}
              {#if testoTenuti(t)}<div class="small muted">{testoTenuti(t)}</div>{/if}
              {#if ass.postiModificabili}<div><button type="button" class="btn btn-sm btn-quieto" aria-label="Cambia i posti per i nuovi di {quando}" onclick={() => cambiaPosti(t)}><Icona nome="matita" />Cambia i posti</button></div>{/if}
              {@render tocca(t)}
            {/if}
            {#if msgDi(t)}<MessaggioBlocco testo={msgDi(t)!.testo} tipo={msgDi(t)!.tipo} chiave={msgDi(t)} />{/if}
          </div>
        {/if}
      </div>
    {/each}
  </section>
{/if}

<style>
  .riep { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .riep .t-hero { grid-column: span 2; }
  @media (max-width: 479px) { .riep.in-riga { grid-template-columns: minmax(0, 1fr); } .riep .t-hero { grid-column: 1 / -1; } }
  button.tile { font: inherit; color: inherit; text-align: left; cursor: pointer; min-height: 44px; }
  button.tile:disabled { cursor: default; opacity: 0.6; }
  .sx-l { align-self: flex-start; height: 44px; }
  .schede { display: flex; flex-direction: column; gap: var(--space-10); }
  .scheda { padding: var(--space-12) var(--space-16); display: flex; flex-direction: column; gap: var(--space-6); }
  .scheda:focus, .riga-p:focus { outline: none; }
  .th { display: flex; align-items: center; gap: var(--space-8); min-height: 44px; margin-block: calc(-1 * var(--space-6)); }
  .th b { font-weight: 500; font-size: var(--text-base); white-space: nowrap; }
  .grow { flex: 1 1 auto; }
  .riga :global(.btn), .th :global(.azione) { height: 44px; }
  .th :global(.azione) { width: 44px; }
  .d { font-family: var(--font-display); font-weight: 800; letter-spacing: -0.01em; font-size: var(--text-xl); }
  .vuoto { padding: var(--space-12) var(--space-16); }
  .nomargin { margin: 0; }
  .riga { display: flex; align-items: center; gap: var(--space-10); min-height: 52px; padding: var(--space-6) 0; border-top: 1px solid var(--line-soft); }
  .pos { width: 30px; flex-shrink: 0; }
  .nome { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .nome b { font-weight: 600; overflow-wrap: anywhere; }
  .nome span { font-size: var(--text-sm); color: var(--muted); }
  .nome .avv { display: flex; align-items: flex-start; gap: var(--space-6); color: var(--warn); }
  .nome .avv :global(.ic) { width: 16px; height: 16px; margin-top: 2px; }
  .pieni { overflow: hidden; }
  .intest { padding: var(--space-12) var(--space-16) var(--space-4); white-space: nowrap; }
  .riga-p { border-top: 1px solid var(--line-soft); }
  .apri { width: 100%; display: flex; align-items: center; gap: var(--space-12); min-height: 52px; padding: var(--space-8) var(--space-16); border: none; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; }
  .apri .ora { font-size: var(--text-base); white-space: nowrap; flex-shrink: 0; }
  .apri .sotto { flex: 1 1 0; min-width: 0; }
  .apri :global(.ic) { width: 18px; height: 18px; color: var(--muted); transition: transform 0.15s; }
  .apri[aria-expanded='true'] :global(.ic) { transform: rotate(90deg); }
  .dentro { display: flex; flex-direction: column; gap: var(--space-6); padding: 0 var(--space-16) var(--space-12); }
</style>
