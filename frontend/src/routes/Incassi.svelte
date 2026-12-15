<script lang="ts">
  import Azione from '../components/Azione.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Periodo from '../components/Periodo.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import PeriodoIncassi from '../components/cassa/PeriodoIncassi.svelte';
  import ElencoAnnullamenti from '../components/cassa/ElencoAnnullamenti.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MenuOrdina from '../components/MenuOrdina.svelte';
  import Tabella, { type ColonnaTabella } from '../components/Tabella.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import Scheletro from '../components/Scheletro.svelte';
  import CassaOggi from '../components/cassa/CassaOggi.svelte';
  import ChiusuraRiga from '../components/cassa/ChiusuraRiga.svelte';
  import CassaforteBox from '../components/cassa/Cassaforte.svelte';
  import DaIncassareLista from '../components/cassa/DaIncassare.svelte';
  import { api, messaggioErrore, type AvvisiCassa, type DaIncassare, type Incassi, type SessioneCassa } from '../lib/api';
  import { COLONNE_ANNULLAMENTI, type RigaAnnullamento } from '../lib/annullamenti';
  import { andamento, annullatoDopo, chiaveMetodo, COLONNE_CHI_HA_CHIUSO, COLONNE_PAGAMENTI, coloreMetodo, conSegno, contanti, fattoIncasso, importoUscita, motivoDelPagamento, perPagamento, PILLOLA_ANNULLATO_DOPO, righeCsvChiusure, righeCsvPagamenti, perPersona, registro, statoChiusura, testoUscita, traLeEntrate, visteIncassiPer, type RigaRegistro, type VistaIncassi } from '../lib/cassa';
  import { aggiungiGiorni, dataBreve, giornoEsteso, giornoTitolo, iso, oraDi, periodoBreve } from '../lib/date';
  import { adattaCifra } from '../lib/adattaCifra';
  import type { MessaggioPagina } from '../lib/messaggio';
  import { euro, euroColonna } from '../lib/numeri';
  import { nomeFile, periodoFile, scaricaTesto, testoCsv } from '../lib/file';
  import { creaOrdine } from '../lib/ordine.svelte';
  import { quanti as nQuanti } from '../lib/plurali';
  import { leggiPreferenza, salvaPreferenza } from '../lib/preferenze';
  import { sessione } from '../lib/sessione.svelte';
  import { avvisiStato } from '../lib/avvisi.svelte';

  /**
   * Gli incassi, in cinque viste a scelta (dalla tendina; si ricorda per account): la cassa del giorno con la
   * chiusura (oggi) o le chiusure fatte (un altro giorno), il periodo con l'andamento giorno per giorno, il registro di
   * entrate e uscite come un libro cassa, lo storico delle chiusure di cassa e, per chi ha «Vedere gli annullamenti»,
   * l'elenco degli annullamenti. Nelle prime tre ci sono i pagamenti da
   * incassare (bonifici) da segnare quando arrivano.
   */
  type Pagamento = Incassi['pagamenti'][number];
  const oggi = iso(new Date());
  /** «Annullamenti» c'è solo con il permesso: senza, una scelta salvata torna alla vista di partenza */
  const viste = $derived(visteIncassiPer(sessione.puo('ANNULLAMENTI_ELENCO')));
  let vista = $state<VistaIncassi>(leggiPreferenza<VistaIncassi>('incassi.vista', 'cassa', visteIncassiPer(sessione.puo('ANNULLAMENTI_ELENCO')).map((v) => v.id)));
  $effect(() => { if (!viste.some((v) => v.id === vista)) vista = 'cassa'; });
  $effect(() => salvaPreferenza('incassi.vista', vista));
  let filtroOperatore = $state('');
  let filtroTipo = $state('');
  let quanteAnnullamenti = $state(0);

  let da = $state(oggi);
  let a = $state(oggi);
  let dati = $state<Incassi | null>(null);
  let aperti = $state<DaIncassare[]>([]);
  let chiusure = $state<SessioneCassa[]>([]);
  let avvisi = $state<AvvisiCassa | null>(null);
  let soloDaControllare = $state(false);
  let versioneCassa = $state(0);
  /** Un solo messaggio per pagina, nella card dove si è agito («da-incassare») o sopra il contenuto («pagina»): il più recente toglie il precedente */
  let msg = $state<MessaggioPagina | null>(null);

  function cambiaVista(v: VistaIncassi) {
    vista = v;
    msg = null;
    if (v === 'cassa') da = a; // la cassa è di un giorno: l'ultimo del periodo
  }

  /** Le card della cassa (cassa di oggi, cassaforte, chiusure) cambiano il messaggio della pagina: il più recente toglie il precedente */
  const segnala = (m: MessaggioPagina | null) => { msg = m; };

  /** `true` se ha caricato */
  async function carica(): Promise<boolean> {
    const conChiusure = vista === 'chiusure' || (vista === 'cassa' && da !== oggi);
    try {
      [dati, aperti, chiusure] = await Promise.all([
        vista === 'chiusure' ? Promise.resolve(dati ?? { da, a, totale: 0, perMetodo: [], pagamenti: [], uscite: [] }) : api.incassi(da, a),
        api.daIncassare(),
        conChiusure ? api.chiusureCassa(da, a) : Promise.resolve([]),
      ]);
      if (vista === 'chiusure') avvisi = await api.avvisiCassa().catch(() => null);
      versioneCassa++;
      void avvisiStato.aggiorna(); // i numerini della barra e la riga «Da fare» seguono la cassa
      if (msg?.dove === 'pagina' && msg.tipo === 'err') msg = null;
      return true;
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare gli incassi.') };
      return false;
    }
  }
  $effect(() => {
    void vista;
    if (vista === 'annullamenti') return; // l'elenco si carica da solo, con il suo periodo (fino a 366 giorni)
    if (da && a && a >= da) {
      msg = null; // un messaggio di prima (altra vista, altro giorno o periodo) non vale più
      carica();
    }
  });

  /** CSV delle chiusure per l'amministrazione: una per riga (`<prefisso>-incassi-chiusure-<periodo>.csv`). */
  function esportaChiusure() {
    scaricaTesto(nomeFile('incassi-chiusure', periodoFile(da, a), 'csv'), testoCsv(righeCsvChiusure(chiusure)));
  }
  const differenze = $derived(chiusure.reduce((t, s) => t + Math.round((s.differenza ?? 0) * 100), 0) / 100);
  const nonTornano = $derived(chiusure.filter((s) => Math.round((s.differenza ?? 0) * 100) !== 0).length);
  const versato = $derived(chiusure.reduce((t, s) => t + Math.round((s.versato ?? 0) * 100), 0) / 100);
  const piuCasse = $derived(new Set(chiusure.map((s) => s.cassaId)).size > 1);
  const daControllare = $derived(chiusure.filter((s) => statoChiusura(s).tono === 'warn'));
  const visteChiusure = $derived(soloDaControllare ? daControllare : chiusure);
  const persone = $derived(perPersona(chiusure));
  /** «Chi ha chiuso» resta una tabella piccola nella sua card: le intestazioni ordinano, niente schede */
  const ordineChi = creaOrdine<(typeof persone)[number]>('incassi.chiHaChiuso', COLONNE_CHI_HA_CHIUSO, { colonna: 'chiusure' });
  const colonneChi: ColonnaTabella<(typeof persone)[number]>[] = [
    { id: 'persona', titolo: 'Persona', cella: cChiPersona },
    { id: 'chiusure', titolo: 'Chiusure', cella: cChiChiusure, allinea: 'dx' },
    { id: 'differenze', titolo: 'Differenze', cella: cChiDifferenze, allinea: 'dx' },
  ];
  function chiusuraCambiata(n: SessioneCassa) {
    chiusure = chiusure.map((s) => (s.id === n.id ? { ...s, ...n, contanti: null, movimenti: null } : s));
    api.avvisiCassa().then((x) => (avvisi = x)).catch(() => {});
  }

  async function incassa(x: DaIncassare) {
    msg = null;
    try {
      await api.incassa(x.id);
      if (await carica()) msg = { dove: 'da-incassare', tipo: 'ok', testo: fattoIncasso(x, euro) };
    } catch (e) {
      msg = { dove: 'da-incassare', tipo: 'err', testo: messaggioErrore(e) };
    }
  }

  /** CSV per l'amministrazione: un pagamento per riga, con i metodi e per chi (`<prefisso>-incassi-<periodo>.csv`). */
  function esporta() {
    const d = dati!;
    scaricaTesto(nomeFile('incassi', periodoFile(d.da, d.a), 'csv'), testoCsv(righeCsvPagamenti(d)));
  }

  // ── comuni ──
  const metodi = $derived(dati ? dati.perMetodo.filter((m) => m.importo > 0 || m.uscite > 0) : []);
  const colore = (chiave: string) => coloreMetodo(Math.max(0, dati?.perMetodo.findIndex((m) => chiaveMetodo(m) === chiave) ?? 0));
  /** I pagamenti che contano tra le entrate (come i totali del server): quelli annullati con i contanti restituiti restano */
  const validi = $derived(dati?.pagamenti.filter((p) => traLeEntrate(p)) ?? []);
  const dataPagamento = (pagamentoId: string | null | undefined) => (pagamentoId ? dati?.pagamenti.find((p) => p.id === pagamentoId) ?? null : null);
  const cassa = $derived(dati ? contanti(dati) : { entrati: 0, usciti: 0 });
  const restituiti = $derived(dati?.uscite.reduce((t, u) => t + Math.round(u.importo * 100), 0) ?? 0);
  const daIncassareTot = $derived(aperti.reduce((t, x) => t + Math.round(x.importo * 100), 0) / 100);
  const per = perPagamento;
  const periodo = $derived(da === a ? giornoTitolo(da) : `dal ${dataBreve(da)} al ${dataBreve(a)}`);
  /** L'etichetta del primo riquadro: corta, «Dal 01/11 al 29/11», così non finisce nei puntini */
  const periodoTile = $derived(periodoBreve(da, a));
  const periodoFrase = $derived(da === a ? giornoEsteso(da) : `dal ${dataBreve(da)} al ${dataBreve(a)}`);

  // ── cassa del giorno ──
  let filtroMetodo = $state('');
  const pagamentiFiltrati = $derived(dati ? dati.pagamenti.filter((p) => !filtroMetodo || p.metodi.some((m) => chiaveMetodo(m) === filtroMetodo)) : []);
  function sposta(n: number) {
    const d = aggiungiGiorni(da, n);
    if (d > oggi) return;
    da = a = d;
  }

  // ── periodo ──
  let raggruppa = $state<'giorno' | 'settimana'>('giorno');
  const colonne = $derived(dati && da !== a ? andamento(dati.pagamenti, dati.perMetodo.map((m) => chiaveMetodo(m)), da, a, raggruppa) : []);
  const massimo = $derived(Math.max(1, ...colonne.map((c) => c.totale)));
  const clienti = $derived(new Set(validi.map((p) => p.paganteId)).size);
  const PRIMI_PAGAMENTI = 50;
  let tuttiPagamenti = $state(false);
  let cercaPagamenti = $state('');
  /** I pagamenti del periodo si ordinano dalle intestazioni (o dal menu «Ordina per» con le schede); parte dai più recenti */
  const ordinePagamenti = creaOrdine<Pagamento>('incassi.pagamenti', COLONNE_PAGAMENTI, { colonna: 'data' });
  const pagamentiOrdinati = $derived(dati ? ordinePagamenti.ordina(dati.pagamenti) : []);
  function corrispondePagamento(p: Pagamento, q: string): boolean {
    const numeroRic = (p as Pagamento & { numeroRicevuta?: string | null }).numeroRicevuta;
    const testi = [
      p.pagante,
      numeroRic,
      p.note,
      ...p.metodi.map((m) => m.riferimento),
      ...p.voci.flatMap((v) => [v.persona, v.descrizione]),
    ];
    return testi.some((t) => t?.toLowerCase().includes(q));
  }
  const pagamentiPeriodoFiltrati = $derived.by(() => {
    const q = cercaPagamenti.trim().toLowerCase();
    return q ? pagamentiOrdinati.filter((p) => corrispondePagamento(p, q)) : pagamentiOrdinati;
  });
  const colonnePagamenti: ColonnaTabella<Pagamento>[] = [
    { id: 'data', titolo: 'Data', cella: cData },
    { id: 'chi', titolo: 'Chi paga', cella: cChi, principale: true },
    { id: 'per', titolo: 'Per', cella: cPer, larga: true },
    { id: 'metodo', titolo: 'Metodo', cella: cMetodo },
    { id: 'importo', titolo: 'Importo', cella: cImporto, allinea: 'dx' },
  ];
  /** Gli annullamenti: l'ordine sta qui perché il menu «Ordina per» è nella barra di pagina */
  const ordineAnnullamenti = creaOrdine<RigaAnnullamento>('incassi.annullamenti', COLONNE_ANNULLAMENTI, { colonna: 'quando' });

  // ── registro ──
  let filtroRegistro = $state<'tutto' | 'entrate' | 'uscite'>('tutto');
  const PRIME_RIGHE = 150;
  let tutteRighe = $state(false);
  /** Il registro è in ordine di tempo (i contanti sono progressivi): si legge e basta, non si ordina */
  const colonneRegistro = $derived<ColonnaTabella<RigaRegistro>[]>([
    { id: 'quando', titolo: da === a ? 'Ora' : 'Quando', cella: cQuandoR },
    { id: 'cosa', titolo: 'Cosa', cella: cCosaR, principale: true },
    { id: 'metodo', titolo: 'Metodo', cella: cMetodoR },
    { id: 'entrata', titolo: 'Entrata', cella: cEntrataR, allinea: 'dx', soloTabella: true },
    { id: 'uscita', titolo: 'Uscita', cella: cUscitaR, allinea: 'dx', soloTabella: true },
    { id: 'importo', titolo: 'Importo', cella: cImportoR, soloScheda: true },
    { id: 'contanti', titolo: 'Contanti', cella: cContantiR, allinea: 'dx', suggerimento: 'Contanti entrati meno restituiti fino a questa riga', mostraSe: (r) => r.contanti != null },
  ]);
  const righeRegistro = $derived(dati ? registro(dati).filter((r) => filtroRegistro === 'tutto' || (filtroRegistro === 'entrate' ? r.entrata != null : r.uscita != null)) : []);
</script>

{#snippet dopoLaChiusura(p: Incassi['pagamenti'][number])}
  {#if annullatoDopo(p)}<span class="pill dopo" title={[motivoDelPagamento(p), p.importoOriginale != null && p.importoOriginale !== p.importo ? `pagati ${euro(p.importoOriginale)}, restano i contanti` : null].filter(Boolean).join(' · ')}>{PILLOLA_ANNULLATO_DOPO}</span>{/if}
{/snippet}
{#snippet cData(p: Pagamento)}<span class="col m muted nw"><span>{dataBreve(p.data)}</span><span class="small">{oraDi(p.registratoIl)}</span></span>{/snippet}
{#snippet cChi(p: Pagamento)}<strong>{#if p.paganteId && p.pagante}<a class="link-cliente" href={`#/clienti/${p.paganteId}`}>{p.pagante}</a>{:else}{p.pagante}{/if}</strong>{/snippet}
{#snippet cPer(p: Pagamento)}
  <span class="muted">{per(p)}</span>{@render dopoLaChiusura(p)}
  {#if p.annullatoIl && !annullatoDopo(p)}<span class="tag t-neutro" title={motivoDelPagamento(p) ?? ''}>Annullato</span>{/if}
{/snippet}
{#snippet cMetodo(p: Pagamento)}{#each p.metodi as m (m.id)}<span class="pill" class:warn={m.daIncassare && !m.incassatoIl}><i style:background={colore(chiaveMetodo(m))}></i>{m.metodo}</span> {/each}{/snippet}
{#snippet cImporto(p: Pagamento)}<span class="m imp">{euroColonna(p.importo)}</span>{/snippet}
{#snippet cQuandoR(r: RigaRegistro)}
  <span class="col m muted nw">{#if da !== a}<span>{dataBreve(r.istante.slice(0, 10))}</span>{/if}<span class:small={da !== a}>{oraDi(r.istante)}</span></span>
{/snippet}
{#snippet cCosaR(r: RigaRegistro)}
  <span class="col"><strong>{r.chi}</strong><span class="muted small">{r.per}{r.annullato && r.motivo ? ` · ${r.motivo}` : ''}</span>{#if r.annullato}<span class="tag t-neutro">Annullato</span>{/if}{#if r.annullatoDopo}<span class="pill dopo">{PILLOLA_ANNULLATO_DOPO}</span>{/if}</span>
{/snippet}
{#snippet cMetodoR(r: RigaRegistro)}<span class="pill"><i style:background={colore(r.chiave)}></i>{r.metodo}</span>{/snippet}
{#snippet cEntrataR(r: RigaRegistro)}<span class="m imp">{r.entrata != null ? euroColonna(r.entrata) : ''}</span>{/snippet}
{#snippet cUscitaR(r: RigaRegistro)}<span class="m imp">{r.uscita != null ? importoUscita(r.uscita, euroColonna) : ''}</span>{/snippet}
{#snippet cImportoR(r: RigaRegistro)}<span class="m imp">{r.entrata != null ? euroColonna(r.entrata) : r.uscita != null ? importoUscita(r.uscita, euroColonna) : ''}</span>{/snippet}
{#snippet cContantiR(r: RigaRegistro)}<span class="m muted">{r.contanti != null ? euroColonna(r.contanti) : ''}</span>{/snippet}
{#snippet cChiPersona(x: (typeof persone)[number])}{x.chi}{/snippet}
{#snippet cChiChiusure(x: (typeof persone)[number])}<span class="num-ch">{x.chiusure}</span>{/snippet}
{#snippet cChiDifferenze(x: (typeof persone)[number])}<span class="num-ch" class:meno={x.differenze < 0}>{conSegno(x.differenze, euro)}</span>{/snippet}
{#snippet periodoBarra()}
  {#if vista === 'cassa'}
    <Periodo bind:inizio={() => da, (v) => { da = a = v; }} passo="giorno" {oggi} max={oggi} />
  {:else}
    <PeriodoIncassi bind:da bind:a {oggi} />
  {/if}
{/snippet}
{#snippet vistaBarra()}
  <SceltaVista opzioni={viste} bind:valore={() => vista, (v) => cambiaVista(v as VistaIncassi)} etichetta="Come mostrare gli incassi" preferenza="incassi.vista" />
{/snippet}
{#snippet azioniBarra()}
  <!-- il file principale della vista, sempre nella barra: spento se non c'è niente (ADR 0034) -->
  {#if vista === 'annullamenti'}
    <MenuOrdina ordine={ordineAnnullamenti} quante={quanteAnnullamenti} />
    <Azione cornice icona="scarica" etichetta="Scarica gli annullamenti (.csv)" href={api.urlCsvAnnullamenti({ dal: da, al: a, operatore: filtroOperatore, tipo: filtroTipo })} download disabled={!quanteAnnullamenti} />
  {:else if vista === 'chiusure'}
    <Azione cornice icona="scarica" etichetta="Scarica le chiusure (.csv)" disabled={!chiusure.length} onclick={esportaChiusure} />
  {:else}
    {#if vista === 'periodo'}<MenuOrdina ordine={ordinePagamenti} quante={dati?.pagamenti.length ?? 0} />{/if}
    <Azione cornice icona="scarica" etichetta="Scarica i pagamenti (.csv)" disabled={!dati?.pagamenti.length && !dati?.uscite.length} onclick={esporta} />
  {/if}
{/snippet}

<div class="pagina">
  <BarraPagina titolo="Incassi" periodo={periodoBarra} vista={vistaBarra} azioni={azioniBarra} />
  {#if vista === 'registro'}
    <div class="barra">
      <div class="seg tre" role="group" aria-label="Cosa mostrare">
        <button type="button" aria-pressed={filtroRegistro === 'tutto'} onclick={() => (filtroRegistro = 'tutto')}>Tutto</button>
        <button type="button" aria-pressed={filtroRegistro === 'entrate'} onclick={() => (filtroRegistro = 'entrate')}>Entrate</button>
        <button type="button" aria-pressed={filtroRegistro === 'uscite'} onclick={() => (filtroRegistro = 'uscite')}>Uscite</button>
      </div>
    </div>
  {/if}
  {#if msg?.dove === 'pagina'}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}

  {#if vista === 'annullamenti'}
    <ElencoAnnullamenti {da} {a} {oggi} ordine={ordineAnnullamenti} bind:operatore={filtroOperatore} bind:tipo={filtroTipo} bind:quante={quanteAnnullamenti} />
  {:else if !dati}
    {#if msg?.dove !== 'pagina'}<Scheletro variante="righe" righe={4} />{/if}
  {:else if vista === 'cassa'}
    <div class="colonne">
      <div class="col-sx">
        <div class="hero">
          <div class="hero-testa">
            <span class="col"><span class="lbl chiaro">Incassato {da === oggi ? 'oggi' : giornoEsteso(da)}</span><span class="grande">{euro(dati.totale)}</span></span>
            <span class="chiaro small">{nQuanti(validi.length, 'pagamento', 'pagamenti')}{restituiti ? ` · ${euro(restituiti / 100)} restituiti` : ''}</span>
          </div>
          {#if dati.totale > 0}
            <div class="barra-metodi" role="img" aria-label={metodi.map((m) => `${m.metodo} ${euro(m.importo)}`).join(', ')}>
              {#each metodi as m (chiaveMetodo(m))}<span style:width="{(m.importo / dati.totale) * 100}%" style:background={colore(chiaveMetodo(m))}></span>{/each}
            </div>
            <div class="legenda chiaro">
              {#each metodi as m (chiaveMetodo(m))}<span><i style:background={colore(chiaveMetodo(m))}></i>{m.metodo} <b class="m">{euro(m.importo)}</b>{#if m.daIncassare}<span class="tenue"> · {euro(m.daIncassare)} da incassare</span>{/if}</span>{/each}
            </div>
          {/if}
        </div>

        <section class="blocco">
          <div class="b-testa">
            <h2 class="lbl">Pagamenti · i più recenti per primi</h2>
            <span class="grow"></span>
            {#if metodi.length > 1}
              <div class="chips" role="group" aria-label="Quali pagamenti">
                <button type="button" class="chip" aria-pressed={!filtroMetodo} onclick={() => (filtroMetodo = '')}>Tutti</button>
                {#each metodi as m (chiaveMetodo(m))}<button type="button" class="chip" aria-pressed={filtroMetodo === chiaveMetodo(m)} onclick={() => (filtroMetodo = chiaveMetodo(m))}>{m.metodo}</button>{/each}
              </div>
            {/if}
          </div>
          <ul class="card pagamenti">
            {#each pagamentiFiltrati as p (p.id)}
              <li class:annullato={p.annullatoIl && !annullatoDopo(p)}>
                <span class="m ora">{oraDi(p.registratoIl)}</span>
                <span class="m imp">{euroColonna(p.importo)}</span>
                <span class="col"><strong class="tronca">{#if p.paganteId && p.pagante}<a class="link-cliente" href={`#/clienti/${p.paganteId}`}>{p.pagante}</a>{:else}{p.pagante}{/if}</strong><span class="muted small tronca">{per(p)}{p.note ? ` · ${p.note}` : ''}</span>{@render dopoLaChiusura(p)}</span>
                <span class="tags">
                  {#each p.metodi as m (m.id)}<span class="pill" class:warn={m.daIncassare && !m.incassatoIl}><i style:background={colore(chiaveMetodo(m))}></i>{m.metodo}{p.metodi.length > 1 ? ` ${euro(m.importo)}` : ''}</span>{/each}
                  {#if p.annullatoIl && !annullatoDopo(p)}<span class="tag t-neutro" title={motivoDelPagamento(p) ?? ''}>Annullato</span>{/if}
                </span>
              </li>
            {:else}
              <StatoVuoto come="li" testo={`Nessun pagamento ${da === oggi ? 'oggi' : 'in questo giorno'}.`} />
            {/each}
          </ul>
        </section>
        {#if dati.uscite.length}
          <section class="blocco">
            <h2 class="lbl">Soldi restituiti</h2>
            <ul class="card pagamenti">
              {#each dati.uscite as u (u.id)}
                <li><span class="m ora">{oraDi(u.registratoIl)}</span><span class="m imp">{importoUscita(u.importo, euroColonna)}</span>
                  <span class="col"><strong>{#if u.personaId && u.persona}<a class="link-cliente" href={`#/clienti/${u.personaId}`}>{u.persona}</a>{:else}{u.persona}{/if}</strong><span class="muted small">{testoUscita(u, dataPagamento(u.pagamentoId))}</span></span>
                  <span class="tags"><span class="pill"><i style:background={colore(chiaveMetodo(u))}></i>{u.metodo}</span></span></li>
              {/each}
            </ul>
          </section>
        {/if}
      </div>
      <aside class="dx">
        {#if da === oggi}
          <CassaOggi versione={versioneCassa} cambiata={carica} messaggio={msg} {segnala} />
        {:else}
          <section class="card chiusure-g" aria-label="Le chiusure di cassa del giorno">
            <div class="testa-ch"><h2 class="lbl">Chiusure di cassa · {giornoEsteso(da)}</h2>
              {#if !chiusure.length}<Fumetto tema="i contanti del giorno">Sono i contanti entrati meno quelli restituiti, senza il fondo cassa.</Fumetto>{/if}</div>
            {#if chiusure.length}
              <ul class="lista-ch">{#each chiusure as s (s.id)}<ChiusuraRiga chiusura={s} conCassa={piuCasse} messaggio={msg} {segnala} />{/each}</ul>
            {:else}
              <StatoVuoto testo="Nessuna chiusura in questo giorno." sotto={`Contanti del giorno: ${euro(cassa.entrati - cassa.usciti)}`} />
            {/if}
          </section>
        {/if}
        <DaIncassareLista {aperti} {oggi} onincassa={incassa} messaggio={msg} />
      </aside>
    </div>
  {:else if vista === 'periodo'}
    <div class="riep">
      <div class="tile t-hero"><span class="lbl" use:adattaCifra>{periodoTile}</span><span class="v">{euro(dati.totale)}</span><span class="n">{restituiti ? `${euro(restituiti / 100)} restituiti` : 'incassati'}</span></div>
      <div class="tile"><span class="lbl">Pagamenti</span><span class="v">{validi.length}</span><span class="n">{clienti === 1 ? 'di 1 cliente' : `di ${clienti} clienti`}</span></div>
      <div class="tile"><span class="lbl">In media</span><span class="v">{validi.length ? euro(dati.totale / validi.length) : '–'}</span><span class="n">a pagamento</span></div>
      <div class="tile" class:t-warn={aperti.length > 0}><span class="lbl">Da incassare</span><span class="v">{euro(daIncassareTot)}</span><span class="n">{aperti.length} in attesa</span></div>
      <div class="tile"><span class="lbl">Restituiti</span><span class="v">{euro(restituiti / 100)}</span><span class="n">cauzioni e crediti</span></div>
    </div>

    {#if colonne.length > 1}
      <section class="card grafico">
        <div class="g-testa">
          <h2>{raggruppa === 'giorno' ? 'Giorno per giorno' : 'Settimana per settimana'}</h2>
          <div class="legenda">{#each metodi as m (chiaveMetodo(m))}<span><i style:background={colore(chiaveMetodo(m))}></i>{m.metodo}</span>{/each}</div>
          <span class="grow"></span>
          <div class="seg due-scelte" role="group" aria-label="Raggruppa">
            <button type="button" aria-pressed={raggruppa === 'giorno'} onclick={() => (raggruppa = 'giorno')}>Per giorno</button>
            <button type="button" aria-pressed={raggruppa === 'settimana'} onclick={() => (raggruppa = 'settimana')}>Per settimana</button>
          </div>
        </div>
        <div class="barre" style:gap={colonne.length > 40 ? '2px' : '6px'} role="img" aria-label="Incassi {periodoFrase}, {raggruppa === 'giorno' ? 'per giorno' : 'per settimana'}">
          {#each colonne as c (c.da)}
            <span class="colonna" class:oggi={c.a === oggi} style:height="{(c.totale / massimo) * 100}%" title="{c.da === c.a ? dataBreve(c.da) : `${dataBreve(c.da)} – ${dataBreve(c.a)}`}: {euro(c.totale)}">
              {#each c.pezzi as x, i (i)}{#if x > 0}<span style:height="{(x / c.totale) * 100}%" style:background={coloreMetodo(i)}></span>{/if}{/each}
            </span>
          {/each}
        </div>
        <div class="etichette" style:gap={colonne.length > 40 ? '2px' : '6px'}>{#each colonne as c (c.da)}<span class="m">{colonne.length > 40 ? '' : c.etichetta}</span>{/each}</div>
      </section>
    {/if}

    <div class="colonne">
      <div class="col-sx">
        <section class="blocco">
          <div class="b-testa">
            <h2 class="lbl">Pagamenti · {cercaPagamenti.trim() ? `${pagamentiPeriodoFiltrati.length} di ${dati.pagamenti.length}` : validi.length}</h2>
            <span class="grow"></span>
            <input class="inp cerca-pag" type="search" bind:value={cercaPagamenti} placeholder="Cerca pagante o ricevuta" aria-label="Cerca pagante o ricevuta" />
          </div>
          <Tabella colonne={colonnePagamenti} righe={tuttiPagamenti ? pagamentiPeriodoFiltrati : pagamentiPeriodoFiltrati.slice(0, PRIMI_PAGAMENTI)} chiave={(p) => p.id} etichetta="Pagamenti del periodo"
            ordine={ordinePagamenti} attenuata={(p) => !!p.annullatoIl && !annullatoDopo(p)} testoVuoto={cercaPagamenti.trim() ? 'Nessun pagamento trovato.' : 'Nessun pagamento nel periodo.'} zebra={false} />
          {#if pagamentiPeriodoFiltrati.length > PRIMI_PAGAMENTI}<button type="button" class="btn btn-quieto btn-sm sx" aria-expanded={tuttiPagamenti} onclick={() => (tuttiPagamenti = !tuttiPagamenti)}><Icona nome={tuttiPagamenti ? 'su' : 'giu'} />{tuttiPagamenti ? `Solo i primi ${PRIMI_PAGAMENTI}` : 'Mostra tutto'}</button>{/if}
        </section>
      </div>
      <aside class="dx">
        <section class="card metodi">
          <h2 class="lbl">Per metodo</h2>
          {#each metodi as m (chiaveMetodo(m))}
            <div class="m-riga">
              <span class="m-nome"><i style:background={colore(chiaveMetodo(m))}></i>{m.metodo}</span>
              <span class="traccia"><span style:width="{dati.totale ? (m.importo / dati.totale) * 100 : 0}%" style:background={colore(chiaveMetodo(m))}></span></span>
              <span class="m imp">{euroColonna(m.importo)}</span>
            </div>
          {:else}
            <StatoVuoto testo="Nessun incasso." />
          {/each}
        </section>
        <DaIncassareLista {aperti} {oggi} onincassa={incassa} messaggio={msg} />
      </aside>
    </div>
  {:else if vista === 'chiusure'}
    <div class="riep">
      <div class="tile t-hero"><span class="lbl" use:adattaCifra>{periodoTile}</span><span class="v">{chiusure.length}</span><span class="n">{chiusure.length === 1 ? 'chiusura di cassa' : 'chiusure di cassa'}</span></div>
      {#if avvisi?.daControllare}
        <div class="tile t-warn"><span class="lbl">Da rivedere</span><span class="v">{avvisi.daControllare}</span><span class="n">{daControllare.length === avvisi.daControllare ? 'nel periodo' : `${daControllare.length} nel periodo`}</span></div>
      {:else}
        <div class="tile" class:t-warn={nonTornano > 0}><span class="lbl">Non tornano</span><span class="v">{nonTornano}</span><span class="n">{nonTornano ? 'con una differenza' : 'tutte tornano'}</span></div>
      {/if}
      <div class="tile"><span class="lbl">Differenze</span><span class="v">{conSegno(differenze, euro)}</span><span class="n">in totale</span></div>
      {#if avvisi?.inCassaforte != null}
        <div class="tile"><span class="lbl">In cassaforte</span><span class="v">{euro(avvisi.inCassaforte)}</span><span class="n">da portare in banca</span></div>
      {:else}
        <div class="tile"><span class="lbl">Versato</span><span class="v">{euro(versato)}</span><span class="n">alle chiusure</span></div>
      {/if}
    </div>
    <div class="colonne-ch">
      <section class="blocco princ-ch">
        <div class="filtri-ch" role="group" aria-label="Quali chiusure">
          <button type="button" class="chip" aria-pressed={!soloDaControllare} onclick={() => (soloDaControllare = false)}>Tutte</button>
          <button type="button" class="chip" aria-pressed={soloDaControllare} onclick={() => (soloDaControllare = true)}>Da controllare{#if daControllare.length}<span class="n-ch">{daControllare.length}</span>{/if}</button>
        </div>
        <ul class="card lista-ch">
          {#each visteChiusure as s (s.id)}<ChiusuraRiga chiusura={s} conCassa={piuCasse} cambiata={chiusuraCambiata} messaggio={msg} {segnala} />
          {:else}<StatoVuoto come="li" testo={soloDaControllare ? 'Niente da controllare.' : 'Nessuna chiusura nel periodo.'} />{/each}
        </ul>
        <p class="muted small nomargin riga-i">Il riepilogo si stampa da ogni chiusura. <Fumetto tema="le chiusure">Il riepilogo di ogni chiusura si stampa da firmare e conservare. Per correggere l'ultima chiusura (per esempio contati sbagliati) si riapre dalla cassa di oggi.</Fumetto></p>
      </section>
      <aside class="lato-ch">
        {#if avvisi?.aperteDaTroppo.length}
          <section class="card pann-ch">
            <span class="lbl">Avvisi</span>
            {#each avvisi.aperteDaTroppo as x (x.cassaId)}
              <p class="avviso-ch"><Icona nome="attesa" /><span>«{x.cassa}» è aperta dal {dataBreve(x.apertaIl.slice(0, 10))} alle {oraDi(x.apertaIl)}{x.apertaDa ? `, da ${x.apertaDa}` : ''}.</span></p>
            {/each}
          </section>
        {/if}
        {#if avvisi?.inCassaforte != null}<CassaforteBox cambiata={carica} messaggio={msg} {segnala} />{/if}
        {#if persone.length}
          <section class="card pann-ch">
            <span class="lbl">Chi ha chiuso · {periodo.toLowerCase()}</span>
            <Tabella colonne={colonneChi} righe={ordineChi.ordina(persone)} chiave={(x) => x.chi} etichetta="Chi ha chiuso" ordine={ordineChi} schede={false} cornice={false} zebra={false} />
            <span class="muted small riga-i">Le differenze di ciascuno. <Fumetto tema="le differenze di ciascuno">Per vedere se le differenze si ripetono: anche i soldi in più sono un segnale (un resto sbagliato a un cliente).</Fumetto></span>
          </section>
        {/if}
      </aside>
    </div>
  {:else}
    <div class="riep">
      <div class="tile"><span class="lbl">Entrate</span><span class="v">{euro(dati.totale)}</span><span class="n">{nQuanti(validi.length, 'pagamento', 'pagamenti')}</span></div>
      <div class="tile"><span class="lbl">Uscite</span><span class="v">{restituiti ? '−' : ''}{euro(restituiti / 100)}</span><span class="n">{dati.uscite.length === 1 ? '1 restituzione' : `${dati.uscite.length} restituzioni`}</span></div>
      <div class="tile t-hero"><span class="lbl">Contanti</span><span class="v">{euro(cassa.entrati - cassa.usciti)}</span><span class="n">senza fondo</span></div>
      <div class="tile" class:t-warn={aperti.length > 0}><span class="lbl">Da incassare</span><span class="v">{euro(daIncassareTot)}</span><span class="n">{aperti.length} in attesa</span></div>
    </div>
    <div class="colonne">
      <div class="col-sx">
        <section class="blocco">
          <h2 class="lbl">Registro · {periodo}</h2>
          <Tabella colonne={colonneRegistro} righe={tutteRighe ? righeRegistro : righeRegistro.slice(0, PRIME_RIGHE)} chiave={(r) => r.id} etichetta="Registro di cassa"
            attenuata={(r) => r.annullato} testoVuoto="Nessun movimento nel periodo." zebra={false} />
          {#if righeRegistro.length > PRIME_RIGHE}<button type="button" class="btn btn-quieto btn-sm sx" aria-expanded={tutteRighe} onclick={() => (tutteRighe = !tutteRighe)}><Icona nome={tutteRighe ? 'su' : 'giu'} />{tutteRighe ? 'Mostra meno' : 'Mostra tutto'}</button>{/if}
          <p class="muted small nomargin riga-i">Gli annullati restano, ma non contano. <Fumetto tema="la colonna Contanti">La colonna «Contanti» segue solo i contanti, senza il fondo cassa.</Fumetto></p>
        </section>
      </div>
      <aside class="dx">
        <DaIncassareLista {aperti} {oggi} onincassa={incassa} messaggio={msg} />
        <section class="card metodi">
          <h2 class="lbl">Per metodo</h2>
          {#each metodi as m (chiaveMetodo(m))}
            <span class="riga-m"><span class="m-nome"><i style:background={colore(chiaveMetodo(m))}></i>{m.metodo}</span><span class="m imp">{euroColonna(m.importo)}</span></span>
          {/each}
          <span class="riga-m tot"><span>Totale</span><span class="m imp">{euroColonna(dati.totale)}</span></span>
          <button type="button" class="btn btn-secondary btn-sm sx" onclick={() => { da = a = oggi; cambiaVista('cassa'); }}>Vai alla cassa di oggi<Icona nome="freccia" /></button>
        </section>
      </aside>
    </div>
  {/if}
</div>

<style>
  .pagina { display: flex; flex-direction: column; gap: var(--space-16); }
  .riga-i { display: flex; align-items: center; gap: var(--space-4); flex-wrap: wrap; }
  .barra { display: flex; flex-wrap: wrap; gap: var(--space-10); align-items: center; }
  .chips { gap: var(--space-6); } /* più stretto del .chips globale (8px) */
  .seg.tre { grid-template-columns: repeat(3, auto); }
  .seg.tre button, .seg.due-scelte button { padding: 0 var(--space-12); }
  .seg.due-scelte { grid-template-columns: 1fr 1fr; gap: var(--space-10); }
  .lbl { margin: 0; }
  .pill.dopo { align-self: flex-start; margin-top: var(--space-4); }

  .colonne { display: flex; flex-wrap: wrap; gap: var(--space-20); align-items: flex-start; }
  .col-sx { flex: 7 1 520px; min-width: 0; display: flex; flex-direction: column; gap: var(--space-16); }
  .dx { flex: 4 1 320px; min-width: 0; display: flex; flex-direction: column; gap: var(--space-16); }
  .blocco { display: flex; flex-direction: column; gap: var(--space-8); }
  .b-testa { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; min-height: 32px; }
  .col { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .link-cliente { color: inherit; text-decoration: none; }
  .link-cliente:hover { color: var(--cloro); text-decoration: underline; }
  .cerca-pag { width: 240px; max-width: 100%; }
  .tronca { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .imp { font-weight: 700; white-space: nowrap; }
  .annullato { opacity: 0.6; }

  .hero { display: flex; flex-direction: column; gap: var(--space-14); padding: var(--space-20) 22px; border-radius: var(--radius-xl); background: var(--hero); color: var(--on-ink); }
  .hero-testa { display: flex; align-items: flex-end; gap: var(--space-16); flex-wrap: wrap; }
  .chiaro { color: var(--on-ink-soft); }
  .tenue { color: var(--on-ink-faint); }
  .grande { font-family: var(--font-display); font-size: 44px; font-weight: 800; line-height: 1; color: var(--on-ink); }
  .barra-metodi { display: flex; height: 12px; border-radius: 6px; overflow: hidden; background: var(--on-ink-track); }
  .legenda { display: flex; flex-wrap: wrap; gap: var(--space-6) var(--space-16); }
  .legenda span { display: inline-flex; align-items: center; gap: var(--space-6); font-size: var(--text-sm); }
  .legenda.chiaro span { color: var(--on-ink); }
  .legenda i, .m-nome i, .pill i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; flex-shrink: 0; }

  .pagamenti { list-style: none; margin: 0; padding: 0; overflow: hidden; }
  .pagamenti li { display: grid; grid-template-columns: 48px 96px minmax(0, 1fr) auto; gap: var(--space-14); align-items: center; padding: var(--space-10) var(--space-16); border-top: 1px solid var(--line-soft); }
  .pagamenti li:first-child { border-top: none; }
  .ora { font-size: var(--text-sm); color: var(--muted); }
  .tags { display: flex; gap: var(--space-6); align-items: center; justify-content: flex-end; flex-wrap: wrap; }


  .grafico { padding: var(--space-16); display: flex; flex-direction: column; gap: var(--space-12); }
  .g-testa { display: flex; align-items: center; gap: var(--space-12); flex-wrap: wrap; }
  .g-testa h2 { margin: 0; font-size: var(--text-lg); }
  .barre { display: flex; align-items: flex-end; height: 200px; border-bottom: 1px solid var(--line); }
  .colonna { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column-reverse; border-radius: 4px 4px 0 0; overflow: hidden; }
  .colonna.oggi { box-shadow: 0 0 0 2px var(--hero); }
  .etichette { display: flex; }
  .etichette span { flex: 1 1 0; min-width: 0; text-align: center; font-size: 11px; color: var(--muted); }

  .nw { white-space: nowrap; }

  .metodi { padding: var(--space-14) var(--space-16); display: flex; flex-direction: column; gap: var(--space-10); }
  .m-riga { display: grid; grid-template-columns: 140px minmax(0, 1fr) 100px; gap: var(--space-12); align-items: center; }
  .m-nome { display: inline-flex; align-items: center; gap: var(--space-8); font-size: var(--text-md); font-weight: 600; }
  .traccia { height: 8px; border-radius: 4px; background: var(--surface-sunken); overflow: hidden; }
  .traccia span { display: block; height: 100%; }
  .m-riga .imp { text-align: right; font-size: var(--text-md); }
  .riga-m { display: flex; justify-content: space-between; font-size: var(--text-md); }
  .riga-m.tot { padding-top: var(--space-8); border-top: 1px solid var(--line); font-weight: 700; }
  .chiusure-g { padding: var(--space-14) var(--space-16); display: flex; flex-direction: column; gap: var(--space-10); }
  .testa-ch { display: flex; align-items: center; gap: var(--space-6); }
  .testa-ch h2 { margin: 0; }
  .chiusure-g .lista-ch { margin: 0 calc(-1 * var(--space-16)); }
  .lista-ch { list-style: none; margin: 0; padding: 0; overflow: hidden; }
  .colonne-ch { display: flex; flex-wrap: wrap; gap: var(--space-20); align-items: flex-start; }
  .princ-ch { flex: 999 1 600px; min-width: 0; }
  .lato-ch { flex: 1 1 300px; max-width: 380px; display: flex; flex-direction: column; gap: var(--space-14); }
  .filtri-ch { display: flex; gap: var(--space-8); flex-wrap: wrap; }
  .n-ch { margin-left: var(--space-6); min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--warn-bg); color: var(--warn); font-size: var(--text-xs); display: inline-grid; place-items: center; }
  .pann-ch { padding: var(--space-16); display: flex; flex-direction: column; gap: var(--space-10); }
  .avviso-ch { display: flex; gap: var(--space-8); align-items: flex-start; margin: 0; padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn); font-size: var(--text-sm); font-weight: 600; }
  .avviso-ch :global(.ic) { width: 18px; height: 18px; flex-shrink: 0; }
  .num-ch { font-family: var(--font-mono); }
  .num-ch.meno { color: var(--ferma-fg); }

  @media (max-width: 900px) {
    .riep { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .pagamenti li { grid-template-columns: 44px minmax(0, 1fr) auto; }
    .pagamenti li .col { grid-column: 1 / -1; grid-row: 2; }
  }
</style>
