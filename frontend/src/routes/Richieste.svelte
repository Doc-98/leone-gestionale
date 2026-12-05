<script lang="ts">
  import BarraPagina from '../components/BarraPagina.svelte';
  import Conferma from '../components/Conferma.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import MostraTutto from '../components/MostraTutto.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import Schede from '../components/Schede.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { api, messaggioErrore, type Richiesta, type Turno } from '../lib/api';
  import { dataAgenda, formatOre, ora } from '../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { leggiPreferenza } from '../lib/preferenze';
  import {
    aperta, classePill, cosaCambia, esito, NOMI_TIPO, ordinaDaCoprire, passi, schedeRichieste, SPIEGA_RICHIESTE, VISTE_RICHIESTE,
    type SchedaRichieste, type VistaRichieste,
  } from '../lib/richieste';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';
  import { areaDi } from '../lib/turni';

  /**
   * Le richieste (ADR 0022) in due viste a scelta nella barra: tutto in una pagina, o a schede (Per te, Da coprire, Le mie,
   * Storico). «Per te» sono le richieste rivolte proprio a te; i turni da coprire che si sovrappongono a un tuo turno stanno
   * in fondo, in piccolo; le richieste concluse si riducono a tipo, giorno e cosa è cambiato.
   * Un solo messaggio per pagina, nella card dove si è agito (`r:<id>`); se la richiesta non c'è più nell'elenco, sopra.
   */
  let mie = $state<Richiesta[]>([]);
  let aperte = $state<Richiesta[]>([]);
  let mieiTurni = $state<Turno[]>([]);
  let caricamento = $state(true);
  /** Ha caricato almeno una volta: senza, un errore lascia solo il messaggio (non un elenco vuoto che direbbe «Nessuna richiesta») */
  let pronto = $state(false);
  let msg = $state<MessaggioPagina | null>(null);
  let lavoro = $state<string | null>(null);
  let vista = $state<VistaRichieste>(leggiPreferenza<VistaRichieste>('richieste.vista', 'pagina', ['pagina', 'schede']));
  let scheda = $state<SchedaRichieste>('perte');
  let aperto = $state<string | null>(null);
  let tutteConcluse = $state(false);
  /** La richiesta con la conferma «Annulla?» aperta: accanto compare «Torna indietro» */
  let armata = $state<string | null>(null);
  const conferme: Record<string, Conferma | undefined> = {};

  // cambiando scheda il messaggio dell'azione di prima non c'entra più
  $effect(() => { void scheda; msg = null; });

  const io = $derived(sessione.utente?.personaId);

  /** `true` se ha caricato */
  async function carica(): Promise<boolean> {
    try {
      [mie, aperte] = await Promise.all([api.richiesteMie(), api.richiesteAperte()]);
      const date = aperte.map((r) => r.turno.data).sort();
      mieiTurni = date.length ? await api.turniMiei(date[0], date.at(-1)!).catch(() => []) : [];
      pronto = true;
      return true;
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare le richieste.') };
      return false;
    } finally {
      caricamento = false;
    }
  }
  carica();

  async function azione(id: string, fn: () => Promise<unknown>, ok: string) {
    msg = null;
    lavoro = id;
    try {
      await fn();
      // l'azione è riuscita: l'esito resta in ogni caso; se il ricaricamento fallisce l'errore è una riga in più (avviso)
      msg = (await carica()) ? { dove: `r:${id}`, tipo: 'ok', testo: ok } : { dove: `r:${id}`, tipo: 'avviso', testo: `${ok}\nNon riesco a ricaricare le richieste.` };
    } catch (e) {
      msg = { dove: `r:${id}`, tipo: 'err', testo: messaggioErrore(e) };
    } finally {
      lavoro = null;
    }
  }

  /** Il mio turno che si accavalla con quello da coprire. */
  const mioInTurno = (r: Richiesta) =>
    mieiTurni.find((t) => t.stato === 'PIANIFICATO' && t.data === r.turno.data && t.inizio < r.turno.fine && t.fine > r.turno.inizio) ?? null;

  const perTe = $derived(mie.filter((r) => r.stato === 'IN_ATTESA_COLLEGA' && r.collega?.id === io));
  const daCoprire = $derived(ordinaDaCoprire(aperte.filter((r) => r.richiedente.id !== io), (r) => !!mioInTurno(r)));
  const mieAperte = $derived(mie.filter((r) => r.richiedente.id === io && aperta(r)));
  const concluse = $derived(mie.filter((r) => !aperta(r) && !(r.stato === 'IN_ATTESA_COLLEGA' && r.collega?.id === io))
    .sort((a, b) => (b.decisaIl ?? b.creataIl).localeCompare(a.decisaIl ?? a.creataIl)));
  const concluseMie = $derived(concluse.filter((r) => r.richiedente.id === io));
  const recenti = $derived(concluseMie.slice(0, 3));
  const segni = $derived(schedeRichieste({ perTe: perTe.length, daCoprire: daCoprire.liberi.length, mie: mieAperte.length }));

  const righeScheda = (s: SchedaRichieste) => s === 'perte' ? perTe : s === 'coprire' ? [...daCoprire.liberi, ...daCoprire.occupati] : s === 'mie' ? mieAperte : concluse;
  /** Le richieste disegnate ora: un messaggio per una che non c'è più passa sopra l'elenco */
  const visibili = $derived(new Set(
    vista === 'pagina'
      ? [...perTe, ...daCoprire.liberi, ...daCoprire.occupati, ...mieAperte, ...(tutteConcluse ? concluseMie : recenti)].map((r) => r.id)
      : righeScheda(scheda).map((r) => r.id),
  ));
  const messaggioSopra = $derived(msg && (msg.dove === 'pagina' || !visibili.has(msg.dove.slice(2))) ? msg : null);

  const iniziali = (n: string) => n.split(' ').map((x) => x[0]).join('').slice(0, 2);
  const cosaChiede = (r: Richiesta) => (r.tipo === 'SCAMBIO' ? 'ti propone uno scambio' : r.propostaDa ? `ti propone di sostituire ${r.richiedente.nome}`
    : r.collega?.id === io ? 'ti chiede di sostituirlo' : 'chiede una sostituzione');
  // chi «parla» nella scheda: il coordinatore, se la sostituzione l'ha proposta lui
  const chiChiede = (r: Richiesta) => r.propostaDa ?? r.richiedente;
  const ICONA = { SOSTITUZIONE: 'persona', SCAMBIO: 'scambio', CAMBIO_ORARIO: 'ore' } as const;
</script>

{#snippet vistaBarra()}
  <SceltaVista opzioni={VISTE_RICHIESTE} bind:valore={() => vista, (v) => { vista = v as VistaRichieste; msg = null; }} etichetta="Come mostrare le richieste" preferenza="richieste.vista" />
{/snippet}

{#snippet mess(id: string)}
  {#if messaggioIn(msg, `r:${id}`)}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} righeNormali={msg!.tipo === 'avviso' ? 1 : 0} />{/if}
{/snippet}

{#snippet miniTurno(t: Turno, di: string)}
  <span class="mini ar-{areaDi(t.postazione)}">{#if di}<span class="lbl di">{di}</span>{/if}<span class="quando"><span class="segno-area"></span><b class="m">{dataAgenda(t.data)} · {ora(t.inizio)}–{ora(t.fine)}</b></span><span class="muted nome">{t.postazione}</span></span>
{/snippet}

{#snippet passiDi(r: Richiesta)}
  <span class="passi">
    {#each passi(r) as p, i (i)}{#if i}<b></b>{/if}<span class={p.stato}><i></i> {p.nome}</span>{/each}
  </span>
{/snippet}

{#snippet pulsantiPerTe(r: Richiesta)}
  <div class="bottoni">
    <button class="btn btn-secondary btn-sm" disabled={lavoro === r.id} onclick={() => azione(r.id, () => api.rifiuta(r.id),
      r.tipo === 'SOSTITUZIONE' ? 'Hai risposto che non puoi: la richiesta torna aperta agli altri.' : 'Hai risposto che non puoi.')}>Non posso</button>
    <button class="btn btn-accent btn-sm" disabled={lavoro === r.id} onclick={() => azione(r.id, () => api.accetta(r.id),
      r.propostaDa ? 'Accettata: il turno ora è tuo.' : 'Accettata: ora decide il coordinatore.')}>Accetto</button>
  </div>
{/snippet}

{#snippet copro(r: Richiesta)}
  <button class="btn btn-accent btn-sm" disabled={lavoro === r.id} onclick={() => azione(r.id, () => api.accetta(r.id), 'Grazie! Ora decide il coordinatore.')}>Lo copro io</button>
{/snippet}

{#snippet annulla(r: Richiesta)}
  <div class="bottoni">
    <Conferma bind:this={conferme[r.id]} class="btn btn-secondary btn-sm" disabled={lavoro === r.id} domanda="Annulla?"
      tieniSu="[data-torna-indietro]" onarma={(a) => { armata = a ? r.id : armata === r.id ? null : armata; }}
      onclick={() => azione(r.id, () => api.annullaRichiesta(r.id), 'Richiesta annullata.')}><Icona nome="annulla" />Annulla la richiesta</Conferma>
    {#if armata === r.id}<button type="button" class="btn btn-secondary btn-sm" data-torna-indietro onclick={() => { conferme[r.id]?.disarma(); }}>Torna indietro</button>{/if}
  </div>
{/snippet}

{#snippet schedaPerTe(r: Richiesta)}
  <article class="card scheda">
    <span class="riga"><span class="av" aria-hidden="true">{iniziali(chiChiede(r).nome)}</span><span class="grow testo-c"><b>{chiChiede(r).nome}</b>{r.propostaDa ? ' (coordinatore)' : ''} {cosaChiede(r)}</span><span class="tag t-neutro">{NOMI_TIPO[r.tipo]}</span></span>
    {#if r.tipo === 'SCAMBIO' && r.turnoCollega}
      {@render miniTurno(r.turno, 'il suo')}{@render miniTurno(r.turnoCollega, 'il tuo')}
    {:else}
      {@render miniTurno(r.turno, '')}
    {/if}
    {#if r.messaggio}<span class="muted citazione">«{r.messaggio}»</span>{/if}
    {@render pulsantiPerTe(r)}
    {@render mess(r.id)}
  </article>
{/snippet}

{#snippet schedaDaCoprire(r: Richiesta)}
  <article class="card scheda ar-{areaDi(r.turno.postazione)}">
    <span class="riga"><b class="m nowrap">{dataAgenda(r.turno.data)} · {ora(r.turno.inizio)}–{ora(r.turno.fine)}</b><span class="grow"></span><span class="m muted small nowrap">{formatOre(Number(r.turno.ore))} h</span></span>
    <span class="riga small"><span class="segno-area"></span>{r.turno.postazione}</span>
    <span class="muted small">Lo chiede {r.richiedente.nome}{r.messaggio ? ` · «${r.messaggio}»` : ''}</span>
    <span class="riga"><span class="pill cloro">Sei libero</span><span class="grow"></span>{@render copro(r)}</span>
    {@render mess(r.id)}
  </article>
{/snippet}

{#snippet rigaOccupato(r: Richiesta)}
  <div class="occupato ar-{areaDi(r.turno.postazione)}">
    <span class="segno-area"></span><span class="m nowrap">{dataAgenda(r.turno.data)} {ora(r.turno.inizio)}–{ora(r.turno.fine)}</span>
    <span class="grow nome">· {r.richiedente.nome}</span><span class="nowrap">sei in turno</span>
  </div>
{/snippet}

{#snippet schedaMia(r: Richiesta)}
  {@const e = esito(r, io)}
  <article class="card scheda">
    <span class="riga"><span class="tag t-neutro">{NOMI_TIPO[r.tipo]}</span><span class="grow"></span><span class="pill {classePill(e.tono)}">{e.testo}</span></span>
    {@render miniTurno(r.turno, '')}
    {@render passiDi(r)}
    {#if r.messaggio}<span class="muted small">«{r.messaggio}»</span>{/if}
    {@render annulla(r)}
    {@render mess(r.id)}
  </article>
{/snippet}

{#snippet conclusa(r: Richiesta)}
  {@const e = esito(r, io)}
  <div class="conclusa ar-{areaDi(r.turno.postazione)}">
    <span class="riga"><Icona nome={e.tono === 'ok' ? 'check' : 'chiudi'} /><b class="grow">{NOMI_TIPO[r.tipo]}</b><span class="pill {classePill(e.tono)}">{e.testo}</span></span>
    <span class="riga dopo"><span class="segno-area"></span><span class="nome">{cosaCambia(r, io)}</span></span>
    {#if r.notaDecisione}<span class="muted small dopo">Nota: {r.notaDecisione}</span>{/if}
    {@render mess(r.id)}
  </div>
{/snippet}

{#snippet titolo(s: SchedaRichieste, testo: string, n: number, warn = false)}
  <div class="titolo-s">
    <h2 class="titolo-card">{testo}</h2>
    {#if n}<span class="tag" class:t-warn={warn} class:t-neutro={!warn}>{n}</span>{/if}
    <Fumetto tema={SPIEGA_RICHIESTE[s].tema}>{SPIEGA_RICHIESTE[s].testo}</Fumetto>
  </div>
{/snippet}

{#snippet vuoto(testo: string)}
  <div class="card vuota"><StatoVuoto {testo} /></div>
{/snippet}

{#snippet nuova()}
  <a class="btn btn-secondary btn-sm sx" href="#/turni" aria-label="Nuova richiesta dai miei turni"><Icona nome="freccia" />Dai miei turni</a>
{/snippet}

<section class="page">
  <!-- sul telefono stretto il titolo intero non sta accanto alla vista: «Richieste», come nella barra in basso -->
  <BarraPagina titolo={schermo.stretta ? 'Richieste' : 'Le mie richieste'} vista={vistaBarra} />

  {#if messaggioSopra}<MessaggioBlocco testo={messaggioSopra.testo} tipo={messaggioSopra.tipo} chiave={messaggioSopra} />{/if}

  {#if caricamento}
    <div class="card vuota"><StatoVuoto caricamento /></div>
  {:else if !pronto}
    <!-- l'errore di caricamento è già il messaggio in cima -->
  {:else if vista === 'pagina'}
    <section class="sezione">
      {@render titolo('perte', 'Per te', perTe.length, true)}
      {#each perTe as r (r.id)}{@render schedaPerTe(r)}{:else}{@render vuoto('Nessuna richiesta.')}{/each}
    </section>

    <section class="sezione">
      {@render titolo('coprire', 'Turni da coprire', daCoprire.liberi.length)}
      {#each daCoprire.liberi as r (r.id)}{@render schedaDaCoprire(r)}{/each}
      {#each daCoprire.occupati as r (r.id)}{@render rigaOccupato(r)}{/each}
      {#if !daCoprire.liberi.length && !daCoprire.occupati.length}{@render vuoto('Nessuna richiesta.')}{/if}
    </section>

    <section class="sezione">
      {@render titolo('mie', 'Le tue richieste', mieAperte.length)}
      {#each mieAperte as r (r.id)}{@render schedaMia(r)}{/each}
      {#each tutteConcluse ? concluseMie : recenti as r (r.id)}{@render conclusa(r)}{/each}
      {#if !mieAperte.length && !recenti.length}{@render vuoto('Nessuna richiesta.')}{/if}
      {#if concluseMie.length > recenti.length}<MostraTutto bind:aperto={tutteConcluse} />{/if}
      {@render nuova()}
    </section>
  {:else}
    <Schede schede={segni} bind:attiva={scheda} etichetta="Quali richieste" id="richieste">
      {#snippet children(s)}
        <div class="pannello">
          <p class="muted small nomargin riga-corta">{SPIEGA_RICHIESTE[s].corta}<Fumetto tema={SPIEGA_RICHIESTE[s].tema}>{SPIEGA_RICHIESTE[s].testo}</Fumetto></p>
          <div class="card elenco">
            {#each righeScheda(s) as r (r.id)}
              {@const occ = s === 'coprire' && !!mioInTurno(r)}
              {@const e = esito(r, io)}
              <div class="richiesta" class:spento={occ}>
                <button type="button" class="riga-r" aria-expanded={aperto === r.id} onclick={() => (aperto = aperto === r.id ? null : r.id)}>
                  <span class="ico" class:cloro-i={s === 'coprire' && !occ}><Icona nome={s === 'coprire' ? 'piu' : ICONA[r.tipo]} /></span>
                  <span class="grow testo">
                    <b class:nowrap={s !== 'perte'}>{s === 'perte' ? `${chiChiede(r).nome.split(' ')[0]} ${cosaChiede(r)}` : s === 'coprire' ? `${dataAgenda(r.turno.data)} · ${ora(r.turno.inizio)}–${ora(r.turno.fine)}` : NOMI_TIPO[r.tipo]}</b>
                    <span class="muted small">{s === 'coprire' ? `${r.turno.postazione} · chiede ${r.richiedente.nome}` : cosaCambia(r, io)}</span>
                  </span>
                  <span class="pill {occ ? '' : s === 'coprire' ? 'cloro' : classePill(e.tono)}">{occ ? 'Sei in turno' : s === 'coprire' ? 'Sei libero' : e.testo}</span>
                </button>
                {#if aperto === r.id}
                  <div class="dett">
                    {@render miniTurno(r.turno, r.tipo === 'SCAMBIO' ? (r.richiedente.id === io ? 'il tuo' : 'il suo') : '')}
                    {#if r.tipo === 'SCAMBIO' && r.turnoCollega}{@render miniTurno(r.turnoCollega, r.richiedente.id === io ? 'il suo' : 'il tuo')}{/if}
                    {#if r.messaggio}<span class="muted small">«{r.messaggio}»</span>{/if}
                    {#if r.notaDecisione}<span class="muted small">Nota: {r.notaDecisione}</span>{/if}
                    {#if s === 'mie' || (s === 'storico' && r.richiedente.id === io)}{@render passiDi(r)}{/if}
                    {#if s === 'perte'}{@render pulsantiPerTe(r)}
                    {:else if s === 'coprire'}
                      {#if occ}<span class="muted small">Quell'orario si sovrappone al tuo turno delle {ora(mioInTurno(r)!.inizio)}.</span>
                      {:else}{@render copro(r)}{/if}
                    {:else if s === 'mie'}{@render annulla(r)}{/if}
                  </div>
                {/if}
                {#if messaggioIn(msg, `r:${r.id}`)}<div class="mess-r">{@render mess(r.id)}</div>{/if}
              </div>
            {:else}
              <StatoVuoto testo="Nessuna richiesta." />
            {/each}
          </div>
          {#if s === 'mie'}{@render nuova()}{/if}
        </div>
      {/snippet}
    </Schede>
  {/if}
</section>

<style>
  .sezione { display: flex; flex-direction: column; gap: var(--space-8); }
  .titolo-s { display: flex; align-items: center; gap: var(--space-8); min-height: 28px; }
  .titolo-s .titolo-card { white-space: nowrap; }
  .pannello { display: flex; flex-direction: column; gap: var(--space-8); }
  .riga-corta { display: flex; align-items: center; gap: var(--space-4); padding: 0 var(--space-2); }
  .vuota { overflow: hidden; }
  .scheda { padding: var(--space-14); display: flex; flex-direction: column; gap: var(--space-10); }
  .riga { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .riga :global(.ic) { width: 16px; height: 16px; }
  .av { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-sunken); color: var(--ink); font-size: var(--text-2xs); font-weight: 700; flex-shrink: 0; }
  .testo-c { min-width: 0; }
  .mini { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-8); padding: var(--space-8) var(--space-10); border-radius: var(--radius-sm); background: var(--carta); font-size: var(--text-sm); min-width: 0; }
  .mini .di { min-width: 34px; }
  .quando { display: inline-flex; align-items: center; gap: var(--space-8); white-space: nowrap; }
  .mini b { font-weight: 600; white-space: nowrap; }
  .nome { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .mini .nome { white-space: normal; overflow-wrap: anywhere; flex: 1 1 auto; }
  .nowrap { white-space: nowrap; }
  .citazione { font-size: var(--text-sm); font-style: italic; }
  .bottoni { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8); }
  .occupato { display: flex; align-items: center; gap: var(--space-8); padding: var(--space-8) var(--space-12); border-radius: var(--radius-md); border: 1px dashed var(--line);
    font-size: var(--text-sm); color: var(--muted); }
  .occupato .segno-area { opacity: 0.6; }
  .passi { display: flex; align-items: center; gap: var(--space-6); font-size: var(--text-xs); font-weight: 600; color: var(--muted); flex-wrap: wrap; }
  .passi i { width: 8px; height: 8px; border-radius: 50%; background: var(--line-strong); display: inline-block; }
  .passi .fatto i { background: var(--cloro); }
  .passi .ora { color: var(--ink); }
  .passi .ora i { background: var(--warn); box-shadow: 0 0 0 3px var(--warn-bg); }
  .passi .no i { background: var(--muted); }
  .passi > b { flex: 0 0 14px; height: 1px; background: var(--line-strong); }
  .conclusa { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--surface); border: 1px solid var(--line-soft); }
  .conclusa b { font-weight: 600; font-size: var(--text-md); }
  .conclusa .riga :global(.ic) { color: var(--muted); }
  .conclusa .dopo { padding-left: calc(16px + var(--space-8)); font-size: var(--text-sm); }
  .elenco { padding: 0; overflow: hidden; }
  .scheda b.m { font-size: var(--text-md); }
  /* la riga è il pulsante .riga-r (con i suoi margini); il dettaglio si apre sotto */
  .richiesta + .richiesta { border-top: 1px solid var(--line-soft); }
  .richiesta.spento .riga-r { opacity: 0.6; }
  .riga-r { width: 100%; min-height: 56px; display: grid; grid-template-columns: 36px minmax(0, 1fr) auto; align-items: center; column-gap: var(--space-12); padding: var(--space-12) var(--space-14); border: none; background: none; font: inherit; color: var(--ink);
    text-align: left; cursor: pointer; }
  .ico { width: 36px; height: 36px; border-radius: var(--radius-sm); display: grid; place-items: center; flex-shrink: 0; background: var(--surface-sunken); color: var(--seg-fg); }
  .ico.cloro-i { background: var(--cloro-soft); color: var(--cloro-ink); }
  .testo { min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
  .testo b { font-size: var(--text-md); }
  /* sotto i 480px l'esito va sotto il testo, non accanto: il tipo e il giorno restano interi */
  @media (max-width: 479px) {
    .riga-r .pill { grid-column: 2; grid-row: 2; justify-self: start; margin-top: var(--space-6); }
    .riga-r .ico { grid-row: 1 / span 2; align-self: start; }
  }
  .dett { padding: 0 var(--space-14) var(--space-14) calc(var(--space-14) + 36px + var(--space-12)); display: flex; flex-direction: column; gap: var(--space-10); }
  .dett > :global(.btn.sx), .dett > .bottoni { align-self: flex-start; }
  .mess-r { padding: 0 var(--space-14) var(--space-14); }
</style>
