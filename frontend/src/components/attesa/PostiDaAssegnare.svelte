<script lang="ts">
  import { tick } from 'svelte';
  import Azione from '../Azione.svelte';
  import Icona from '../Icona.svelte';
  import Conferma from '../Conferma.svelte';
  import Fumetto from '../Fumetto.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import MessaggioAttesa from './MessaggioAttesa.svelte';
  import AvvisoPosto from './AvvisoPosto.svelte';
  import { api, type PaginaAttesa, type TurnoPosti, type VoceAttesa } from '../../lib/api';
  import {
    alCompleto, descriviEvento, eta, giorniDiAttesa, inTurni, nonHannoRisposto, notaVoce, postiDaAssegnare, quandoTurno, riepilogo, rigaDaCampagna, statoVoce, testoPoi, type AzioniAttesa,
  } from '../../lib/attesa';
  import { colore } from '../../lib/piano';
  import { daGiorni, quanti } from '../../lib/plurali';
  import type { MessaggioPagina } from '../../lib/messaggio';

  /**
   * Vista «Posti da assegnare» (variante A del mockup): i quattro numeri, i turni dove c'è un posto con chi tocca e cosa
   * fare, i turni al completo in righe che si aprono, e a destra l'avviso da mandare e le ultime azioni.
   */
  let { pagina, cerca, schede, azioni, messaggio = null, soprannumero = null }: {
    pagina: PaginaAttesa; cerca: string; schede: boolean; azioni: AzioniAttesa;
    /** Il messaggio della pagina: lo disegna la card dove si è agito */
    messaggio?: MessaggioPagina | null;
    soprannumero?: { voce: VoceAttesa; turno: TurnoPosti } | null;
  } = $props();

  let avviso = $state<{ voce: VoceAttesa; turno: TurnoPosti } | null>(null);
  let aperto = $state<string | null>(null);
  let tuttoStorico = $state(false);

  const q = $derived(cerca.trim().toLowerCase());
  const corrisponde = (t: TurnoPosti) => !q || t.corso.toLowerCase().includes(q)
    || t.attesa.some((v) => `${v.nome} ${v.cognome} ${v.cognome} ${v.nome}`.toLowerCase().includes(q));
  const posti = $derived(postiDaAssegnare(pagina).filter((p) => corrisponde(p.turno)));
  const pieni = $derived(alCompleto(pagina).filter(corrisponde));
  const kpi = $derived(riepilogo(pagina));
  const storico = $derived(pagina.storico.slice(0, tuttoStorico ? 30 : 4).map((e) => descriviEvento(e, pagina.oggi)));

  // se la pagina si ricarica e chi si stava avvisando non tocca più, il modulo si chiude
  $effect(() => {
    if (avviso && !postiDaAssegnare(pagina).some((p) => p.tocca?.id === avviso!.voce.id)) avviso = null;
  });

  /** Il messaggio di una card che non c'è più (il posto si è riempito) passa sopra le card */
  const inCima = $derived.by(() => {
    const d = messaggio?.dove;
    if (!messaggio || !d || d === 'completo') return null;
    return d === 'pagina' || !posti.some((p) => `turno:${p.turno.lezioneId}` === d) ? { ...messaggio, dove: 'pagina' } : null;
  });
  const turnoDi = (t: TurnoPosti) => `turno:${t.lezioneId}`;
  const nome = (v: VoceAttesa) => `${v.nome} ${v.cognome}`;

  /** Chiude il foglio (se è ancora quello), scrive il messaggio nella card e porta il fuoco sulla card: il pulsante da cui si era aperto può non esserci più. */
  async function fattoNella(dove: string, m: string, tipo: 'ok' | 'avviso' | undefined, voceId: string) {
    if (avviso?.voce.id === voceId) avviso = null;
    await azioni.fatto(m, dove, tipo);
    await tick();
    [...document.querySelectorAll<HTMLElement>('[data-card]')].find((e) => e.dataset.card === dove)?.focus({ preventScroll: true });
  }

  /** Chi non ha risposto resta in lista; il posto si propone al prossimo, con l'avviso già aperto. */
  async function proponi(v: VoceAttesa, t: TurnoPosti, prossimo: VoceAttesa) {
    const ok = await azioni.esegui(() => api.senzaRisposta(v.id), `${nome(v)} resta in lista; il posto ora è per ${nome(prossimo)}.`, turnoDi(t));
    if (ok) {
      const nuovo = pagina.turni.find((x) => x.lezioneId === t.lezioneId);
      const voce = nuovo?.attesa.find((x) => x.id === prossimo.id);
      if (nuovo && voce) avviso = { voce, turno: nuovo };
    }
  }
</script>

<MessaggioAttesa messaggio={inCima} dove="pagina" {soprannumero} {azioni} />

<div class="riep">
  <div class="tile t-hero"><span class="lbl">Posti da assegnare</span><span class="v">{kpi.posti}</span><span class="n">{inTurni(kpi.turniConPosto)}</span></div>
  <div class="tile"><span class="lbl">In attesa</span><span class="v">{kpi.persone}</span><span class="n">{kpi.turniPieni ? inTurni(kpi.turniPieni) : kpi.persone === 1 ? 'persona' : 'persone'}</span></div>
  <div class="tile" class:t-warn={kpi.scaduti > 0}><span class="lbl">Senza risposta</span><span class="v">{kpi.avvisi}</span>
    <span class="n">{kpi.scaduti ? `${kpi.scaduti} scaduti` : `entro ${quanti(pagina.giorniRisposta, 'giorno', 'giorni')}`}</span></div>
  <div class="tile"><span class="lbl">Attesa media</span><span class="v">{quanti(kpi.attesaMedia, 'giorno', 'giorni')}</span><span class="n">la più lunga: {quanti(kpi.attesaMassima, 'giorno', 'giorni')}</span></div>
</div>

<div class="corpo">
  <div class="principale">
    <section class="sezione">
      <div class="titolo-s"><h2 class="lbl">Da assegnare</h2>
        <Fumetto tema="i posti da assegnare">Un turno compare qui quando ha un posto libero e qualcuno in lista. Chi tocca è il primo della lista che non ha già un avviso.</Fumetto></div>
      {#each posti as p (p.turno.lezioneId)}
        {@const t = p.turno}
        <article class="card posto" tabindex="-1" data-card={turnoDi(t)}>
          <header class="testa-t">
            <span class="pallino-l {colore(t.tipo ?? 'ALTRO')}" style:background={t.colore ?? 'var(--c-line)'} aria-hidden="true"></span>
            <b class="corso">{t.corso}</b><span class="muted ora">{quandoTurno(t)}</span>
            {#if !p.tocca}<Fumetto tema="chi non ha risposto">Chi resta in lista non ha risposto agli avvisi: nessuno da avvisare finché qualcuno non rinuncia.</Fumetto>{/if}
            <span class="grow"></span>
            <span class="libero">{p.posto.testo}</span>
          </header>
          {#if p.tocca}
            {@const v = p.tocca}
            {@const s = statoVoce(v, pagina.oggi)}
            {@const nota = notaVoce(v, pagina.oggi)}
            <div class="tocca">
              <span class="chi">
                <span><span class="muted">Tocca a&nbsp;</span>{#if schede}<a class="nome" href={`#/clienti/${v.personaId}`}>{nome(v)}</a>{:else}<b>{nome(v)}</b>{/if}{#if v.eta != null}<span class="muted">, {eta(v.eta)}</span>{/if}</span>
                <span class="nota {nota.tono}">{nota.testo}</span>
                {#if rigaDaCampagna(v)}<span class="nota muted" data-testid="da-campagna">{rigaDaCampagna(v)}</span>{/if}
              </span>
              <span class="bottoni">
                {#if s === 'nuovo'}
                  <button class="btn btn-quieto btn-sm" aria-label={`Iscrivi ${nome(v)}`} onclick={() => azioni.iscrivi(v, t)}>Iscrivi</button>
                  <button class="btn btn-secondary btn-sm" aria-haspopup="dialog" onclick={() => (avviso = { voce: v, turno: t })}>Avvisa del posto…</button>
                {:else if s === 'avvisata'}
                  <Conferma class="btn btn-quieto btn-sm" domanda="Rimuovi?" onclick={() => azioni.esegui(() => api.rinunciaAttesa(v.id), `${nome(v)} ha rinunciato: rimosso dalla lista.`, turnoDi(t))}>Ha rinunciato</Conferma>
                  <button class="btn btn-secondary btn-sm" aria-label={`Iscrivi ${nome(v)}`} onclick={() => azioni.iscrivi(v, t)}>Iscrivi</button>
                {:else if p.poi.length}
                  <button class="btn btn-quieto btn-sm" aria-label={`Iscrivi ${nome(v)}`} onclick={() => azioni.iscrivi(v, t)}>Iscrivi</button>
                  <button class="btn btn-secondary btn-sm" onclick={() => proponi(v, t, p.poi[0])}>Proponi a {p.poi[0].nome}</button>
                {:else}
                  <Conferma class="btn btn-quieto btn-sm" domanda="Rimuovi?" onclick={() => azioni.esegui(() => api.rinunciaAttesa(v.id), `${nome(v)} rimosso dalla lista.`, turnoDi(t))}>Ha rinunciato</Conferma>
                  <button class="btn btn-secondary btn-sm" aria-label={`Iscrivi ${nome(v)}`} onclick={() => azioni.iscrivi(v, t)}>Iscrivi</button>
                {/if}
              </span>
            </div>
            <span class="poi muted">{testoPoi(p.poi)}{p.saltati.length ? ` · ${nonHannoRisposto(p.saltati.length)}` : ''}</span>
          {:else}
            <StatoVuoto testo="Nessuno da avvisare." />
          {/if}
          <MessaggioAttesa {messaggio} dove={turnoDi(t)} {soprannumero} {azioni} />
        </article>
      {:else}
        <div class="card"><StatoVuoto testo={q ? 'Nessun posto libero con questa ricerca.' : 'Nessun posto libero.'} /></div>
      {/each}
    </section>

    <section class="sezione">
      <div class="titolo-s"><h2 class="lbl">Al completo</h2>
        <Fumetto tema="i turni al completo">I turni pieni con qualcuno in lista d'attesa: un tocco sul turno mostra chi aspetta, in ordine di arrivo.</Fumetto></div>
      {#if pieni.length}
        <div class="card pieni">
          {#each pieni as t (t.lezioneId)}
            {@const primo = t.attesa[0]}
            <div class="riga-p">
              <button type="button" class="apri" aria-expanded={aperto === t.lezioneId} onclick={() => (aperto = aperto === t.lezioneId ? null : t.lezioneId)}>
                <span class="c"><span class="pallino-l {colore(t.tipo ?? 'ALTRO')}" style:background={t.colore ?? 'var(--c-line)'} aria-hidden="true"></span><span class="cn"><b>{t.corso}</b><span class="muted">{quandoTurno(t)}</span></span></span>
                <span class="n-att">{t.attesa.length} in attesa</span>
                <span class="muted small">{primo ? `il primo ${daGiorni(giorniDiAttesa(primo, pagina.oggi))}` : ''}</span>
                <Icona nome="dx" />
              </button>
              {#if aperto === t.lezioneId}
                <ol class="lista">
                  {#each t.attesa as v (v.id)}
                    <li>
                      <span class="grow">{#if schede}<a class="nome" href={`#/clienti/${v.personaId}`}>{nome(v)}</a>{:else}<b>{nome(v)}</b>{/if}<span class="muted">{v.eta != null ? `, ${eta(v.eta)}` : ''} · {daGiorni(giorniDiAttesa(v, pagina.oggi))}{v.note ? ` · ${v.note}` : ''}</span></span>
                      <Azione icona="cestino" tono="danger" etichetta={`Rimuovi ${nome(v)} dalla lista d'attesa`} conferma="Rimuovi?"
                        onclick={() => azioni.esegui(() => api.rinunciaAttesa(v.id), `${nome(v)} rimosso dalla lista d'attesa.`, 'completo')} />
                    </li>
                  {/each}
                </ol>
              {/if}
            </div>
          {/each}
        </div>
      {:else}
        <div class="card"><StatoVuoto testo="Nessun turno al completo." /></div>
      {/if}
      <MessaggioAttesa {messaggio} dove="completo" {soprannumero} {azioni} />
    </section>
  </div>

  <aside class="lato">
    <section class="storico">
      <h2 class="lbl">Ultime azioni</h2>
      {#each storico as s, i (i)}
        <span class="evento"><b>{s.chi}</b> {s.cosa} <span class="muted">· {s.quando}</span></span>
      {:else}
        <StatoVuoto testo="Ancora niente." />
      {/each}
      {#if pagina.storico.length > 4}
        <button type="button" class="btn btn-quieto btn-sm" aria-expanded={tuttoStorico} onclick={() => (tuttoStorico = !tuttoStorico)}><Icona nome={tuttoStorico ? 'su' : 'giu'} />{tuttoStorico ? 'Solo gli ultimi' : 'Mostra tutto'}</button>
      {/if}
    </section>
  </aside>
</div>

{#if avviso}
  <!-- turno e persona si fissano all'apertura: quando l'invio finisce `avviso` può essere già cambiato -->
  {@const a = avviso}
  {#key a.voce.id}
    <AvvisoPosto voce={a.voce} turno={a.turno} {pagina} onchiudi={() => { if (avviso?.voce.id === a.voce.id) avviso = null; }}
      onfatto={(m, tipo) => fattoNella(turnoDi(a.turno), m, tipo, a.voce.id)} />
  {/key}
{/if}

<style>
  .titolo-s { display: flex; align-items: center; gap: var(--space-6); min-height: 28px; }

  .corpo { display: flex; flex-wrap: wrap; gap: var(--space-20) 24px; align-items: flex-start; }
  .principale { flex: 7 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 28px; }
  .lato { flex: 4 1 320px; min-width: 0; display: flex; flex-direction: column; gap: var(--space-14); position: sticky; top: var(--space-16); }
  .sezione { display: flex; flex-direction: column; gap: var(--space-10); }
  .sezione h2 { margin: 0; }

  .posto:focus { outline: none; }
  .posto { padding: var(--space-16); display: flex; flex-direction: column; gap: var(--space-12); }
  .testa-t { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .corso { font-size: var(--text-lg); min-width: 0; overflow-wrap: anywhere; }
  .ora { white-space: nowrap; }
  .libero { font-size: var(--text-sm); font-weight: 700; color: var(--cloro-ink); }
  .pallino-l { width: 9px; height: 9px; border-radius: 3px; flex-shrink: 0; }
  .tocca { display: flex; align-items: center; gap: var(--space-16); flex-wrap: wrap; }
  .chi { flex: 1 1 260px; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .nome { font-weight: 700; color: var(--ink); text-decoration: none; }
  .nome:hover { text-decoration: underline; }
  .nota { font-size: var(--text-sm); color: var(--muted); }
  .nota.warn { color: var(--warn); font-weight: 600; }
  .bottoni { display: flex; gap: var(--space-8); }
  .poi { font-size: var(--text-sm); }

  .pieni { padding: 0 var(--space-16); }
  .riga-p + .riga-p { border-top: 1px solid var(--line-soft); }
  .apri { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) 120px 150px 20px; gap: var(--space-16); align-items: center; padding: var(--space-12) 0;
    border: none; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; }
  .apri .c { display: flex; align-items: center; gap: var(--space-10); min-width: 0; }
  .apri .c b { font-weight: 600; }
  /* l'etichetta della riga non va a capo: il nome si accorcia con «…», l'orario resta intero; sotto 480px il nome può stare su due righe e l'orario va sotto */
  .apri .cn { display: flex; align-items: baseline; gap: var(--space-10); min-width: 0; }
  .apri .cn b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .apri .cn .muted, .n-att { white-space: nowrap; flex-shrink: 0; }
  .apri > .small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .apri :global(.ic) { width: 18px; height: 18px; color: var(--muted); transition: transform 0.15s; }
  .apri[aria-expanded='true'] :global(.ic) { transform: rotate(90deg); }
  .lista { margin: 0 0 var(--space-14); padding: 0 0 0 var(--space-20); display: flex; flex-direction: column; gap: 2px; font-size: var(--text-md); }
  .lista li { display: flex; align-items: center; gap: var(--space-8); }

  .storico { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-4) 2px; }
  .storico h2 { margin: 0; }
  .evento { font-size: var(--text-sm); line-height: 1.35; }

  @media (max-width: 900px) { .lato { position: static; } }
  @media (max-width: 480px) {
    /* il nome del corso sta su due righe, poi «…»; l'orario va a capo intero */
    .corso { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .apri { gap: var(--space-10); }
    .apri .cn { flex-direction: column; gap: 0; align-items: flex-start; }
    .apri .cn b { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  }
  @media (max-width: 600px) {
    .apri { grid-template-columns: minmax(0, 1fr) auto 20px; }
    .apri > .small { display: none; }
    .bottoni { width: 100%; } .bottoni .btn { flex: 1; }
  }
</style>
