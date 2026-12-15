<script lang="ts">
  import Azione from '../components/Azione.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import BarraSelezione from '../components/BarraSelezione.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import MenuAltro from '../components/MenuAltro.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import Scheletro from '../components/Scheletro.svelte';
  import { api, messaggioErrore, type Scadenze, type VoceScadenza } from '../lib/api';
  import {
    nelFiltro, perGiornoScadenze, promemoriaPossibile, quando, RIMEDI, settimane, tipoBreve, urgenza, URGENZE,
    type FiltroTipo, type TipoBreve, type VistaScadenze,
  } from '../lib/cassa';
  import { eta } from '../lib/attesa';
  import { aggiungiGiorni, dataBreve, dataDi, daIso, giornoEsteso, giornoTitolo, iso, MESI, periodoBreve } from '../lib/date';
  import { nomeFile, scaricaTesto, testoCsv } from '../lib/file';
  import type { NomeIcona } from '../lib/icone';
  import { impila } from '../lib/impila';
  import {
    apriGruppo, AVVISO_POSTA, eAltre, ENTRO_PARTENZA, ENTRO_SCADENZE, notaSelezione, quanteScadenze, RIGHE_VISIBILI, scadenzeSelezionate, VISTE_SCADENZE,
  } from '../lib/scadenze';
  import { tick, untrack } from 'svelte';
  import { leggiPreferenza } from '../lib/preferenze';
  import { schermo } from '../lib/schermo.svelte';
  import { CARICO } from '../lib/testi';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';

  /**
   * Le scadenze per la segreteria: chi frequenta e ha il certificato, l'abbonamento, il carnet o il tesseramento
   * scaduto, mancante o in scadenza, e chi ha pagamenti scaduti e non saldati (ADR 0018, parte 6). Due viste a scelta (si ricorda per account): l'elenco per urgenza, con la scelta
   * di più persone per mandare i promemoria insieme, e il calendario delle prossime cinque settimane.
   */
  let vista = $state<VistaScadenze>(leggiPreferenza<VistaScadenze>('scadenze.vista', 'elenco', ['elenco', 'calendario']));

  let entro = $state<number>(ENTRO_PARTENZA);
  let dati = $state<Scadenze | null>(null);
  let filtro = $state<FiltroTipo>('tutti');
  let cerca = $state('');
  /** Un solo messaggio per pagina (errore o «fatto»), nella card dove si è agito: il più recente toglie il precedente */
  let msg = $state<MessaggioPagina | null>(null);
  /** Al posto dei numeri finché i dati non ci sono: «Carico…» mentre si carica, «—» se il caricamento è fallito */
  const segnaposto = $derived(msg?.tipo === 'err' && !dati ? '—' : CARICO);
  let inviando = $state('');
  let scelte = $state<Record<string, boolean>>({});
  /** i gruppi lunghi mostrano le prime righe e si aprono a richiesta («Mostra tutte le 38») */
  let aperti = $state<Record<string, boolean>>({});

  // il calendario mostra cinque settimane: chiede le scadenze fino alla fine dell'ultima
  const giorniRichiesti = $derived(vista === 'calendario' ? 36 : entro);
  /** `true` se ha caricato */
  async function carica(): Promise<boolean> {
    try {
      dati = await api.scadenze(giorniRichiesti);
      if (msg?.dove === 'pagina' && msg.tipo === 'err') msg = null;
      return true;
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare le scadenze.') };
      return false;
    }
  }
  $effect(() => {
    void giorniRichiesti;
    carica();
  });

  const chiave = (v: VoceScadenza) => `${v.tipo}|${v.personaId}|${v.riferimento}`;
  const tutte = $derived(dati ? [...dati.certificati, ...dati.abbonamenti, ...dati.tesseramento, ...(dati.pagamenti ?? [])] : []);
  const cercate = $derived.by(() => {
    const q = cerca.trim().toLowerCase();
    return tutte.filter((v) => !q || `${v.nome} ${v.cognome}`.toLowerCase().includes(q) || `${v.cognome} ${v.nome}`.toLowerCase().includes(q));
  });
  const filtrate = $derived(cercate.filter((v) => nelFiltro(v, filtro)).sort((a, b) => (a.giorni ?? -9999) - (b.giorni ?? -9999)));
  const gruppi = $derived(URGENZE.map((u) => ({ ...u, voci: filtrate.filter((v) => urgenza(v) === u.id) })).filter((g) => g.voci.length));
  /** Dove si disegna il messaggio: se il gruppo della riga non c'è più (la riga è cambiata gruppo) passa sopra l'elenco */
  const dove = $derived(msg?.dove.startsWith('gruppo:') && !gruppi.some((g) => `gruppo:${g.id}` === msg?.dove) ? 'pagina' : msg?.dove);
  const conta = (u: string) => tutte.filter((v) => urgenza(v) === u).length;
  const FILTRI: { id: FiltroTipo; nome: string }[] = [
    { id: 'tutti', nome: 'Tutte' }, { id: 'cert', nome: 'Certificati' }, { id: 'abb', nome: 'Abbonamenti e carnet' }, { id: 'tess', nome: 'Tesseramento' },
    { id: 'pag', nome: 'Pagamenti' },
  ];
  const ICONE: Record<TipoBreve, NomeIcona> = { cert: 'certificato', abb: 'euro', carnet: 'carnet', tess: 'tesserino', pag: 'incassi' };

  // ── selezione e promemoria ──
  const selezionate = $derived(tutte.filter((v) => scelte[chiave(v)]));
  const daInviare = $derived(selezionate.filter(promemoriaPossibile));
  /** La selezione non resta su righe nascoste: cambiando ricerca o filtro si tolgono quelle che non si vedono più, così l'invio parte solo per righe visibili. */
  $effect(() => {
    const visibili = new Set(filtrate.map(chiave));
    untrack(() => {
      const scelteOra = Object.keys(scelte).filter((k) => scelte[k]);
      const restano = scelteOra.filter((k) => visibili.has(k));
      if (restano.length !== scelteOra.length) scelte = Object.fromEntries(restano.map((k) => [k, true]));
    });
  });
  function scegli(v: VoceScadenza) {
    scelte = { ...scelte, [chiave(v)]: !scelte[chiave(v)] };
  }
  /** La barra sparisce con il pulsante che aveva il fuoco: il fuoco va alla prima casella dell'elenco. */
  async function fuocoSullaPrimaCasella() {
    await tick();
    document.querySelector<HTMLElement>('.elenco .casella input')?.focus({ preventScroll: true });
  }
  function togliSelezione() {
    scelte = {};
    fuocoSullaPrimaCasella();
  }
  function scegliGruppo(voci: VoceScadenza[]) {
    const s = { ...scelte };
    voci.forEach((v) => (s[chiave(v)] = true));
    scelte = s;
  }

  /** Dove compare il messaggio di una riga: sotto il suo gruppo (elenco) o nella card del giorno (calendario) */
  const doveRiga = (v: VoceScadenza) => (vista === 'calendario' ? 'dettaglio' : `gruppo:${urgenza(v)}`);
  function esito(v: VoceScadenza, stato: string, err: string | null): Omit<MessaggioPagina, 'dove'> {
    return stato === 'INVIATA' ? { tipo: 'ok', testo: `Promemoria inviato a ${v.email}.` }
      : stato === 'NON_INVIATA' ? { tipo: 'ok', testo: '1 promemoria registrato.' }
      : stato === 'SENZA_EMAIL' ? { tipo: 'err', testo: `${v.nome} ${v.cognome} non ha un'email nella scheda.\nAggiungila dalla scheda del cliente, poi riprova.` }
      : { tipo: 'err', testo: `Invio non riuscito: ${err ?? 'errore del server di posta'}.` };
  }
  async function invia(v: VoceScadenza) {
    inviando = chiave(v);
    const dove = doveRiga(v);
    msg = null;
    try {
      const r = await api.inviaPromemoria({ personaId: v.personaId, tipo: v.tipo, riferimento: v.riferimento });
      if (await carica()) msg = { dove, ...esito(v, r.stato, r.errore) };
    } catch (e) {
      msg = { dove, tipo: 'err', testo: messaggioErrore(e) };
    } finally {
      inviando = '';
    }
  }
  async function inviaScelte() {
    const lista = daInviare;
    inviando = 'tutte';
    msg = null;
    let ok = 0, ko = 0;
    const voci = lista.map((v) => ({ personaId: v.personaId, tipo: v.tipo, riferimento: v.riferimento }));
    if (typeof api.inviaPromemoriaBatch === 'function') {
      try {
        const r = await api.inviaPromemoriaBatch(voci);
        ok = r.inviati + r.registrati;
        ko = r.senzaEmail + r.falliti;
      } catch {
        ko = voci.length;
      }
    } else {
      for (const v of voci) {
        try {
          const r = await api.inviaPromemoria(v);
          if (r.stato === 'INVIATA' || r.stato === 'NON_INVIATA') ok++; else ko++;
        } catch {
          ko++;
        }
      }
    }
    const registrati = ok === 1 ? '1 promemoria registrato' : `${ok} promemoria registrati`;
    const righe = [
      ko ? `${ko === 1 ? 'Promemoria non riuscito' : 'Promemoria non riusciti'}: ${ko} su ${ok + ko}.` : `${registrati}.`,
      ...(ko && ok ? [`${registrati}.`] : []),
    ];
    // con la posta spenta l'avviso fisso in cima basta: l'esito dice solo cosa è stato registrato
    const tipo = ko ? 'avviso' : 'ok';
    scelte = {};
    inviando = '';
    if (vista === 'elenco') fuocoSullaPrimaCasella();
    if (await carica()) msg = { dove: vista === 'calendario' ? 'dettaglio' : 'pagina', tipo, testo: righe.join('\n') };
  }

  /** L'elenco mostrato in CSV (per le telefonate, o per Excel): `leone-scadenze-<oggi>.csv`, nome e formato di `lib/file.ts`. */
  function scarica() {
    const righe = [['Cognome', 'Nome', 'Età', 'Cosa', 'Scadenza', 'Email', 'Ultimo promemoria']];
    for (const v of filtrate)
      righe.push([v.cognome, v.nome, v.eta == null ? '' : String(v.eta), v.descrizione, v.scadenza ? dataBreve(v.scadenza) : '', v.email ?? '',
        v.ultimoPromemoria ? dataBreve(dataDi(v.ultimoPromemoria)) : '']);
    scaricaTesto(nomeFile('scadenze', dati?.oggi ?? iso(new Date()), 'csv'), testoCsv(righe));
  }

  // ── calendario ──
  const oggi = $derived(dati?.oggi ?? '');
  const righe = $derived(oggi ? settimane(oggi, 5) : []);
  const perGiorno = $derived(perGiornoScadenze(filtrate));
  let giorno = $state('');
  const giornoScelto = $derived(giorno || oggi);
  const vociGiorno = $derived(perGiorno.get(giornoScelto) ?? []);
  const scadute = $derived(filtrate.filter((v) => urgenza(v) === 'scaduti'));
  const numero = (d: string) => String(daIso(d).getDate());
  /** il mese, scritto solo sul primo del mese (sotto i 480 px la cella è stretta: lo dice il dettaglio) */
  const meseSe1 = (d: string) => { const x = daIso(d); return x.getDate() === 1 ? MESI[x.getMonth()].slice(0, 3) : ''; };
</script>

{#snippet vistaBarra()}
  <SceltaVista opzioni={VISTE_SCADENZE} bind:valore={() => vista, (v) => { vista = v as VistaScadenze; msg = null; }} etichetta="Come mostrare le scadenze" preferenza="scadenze.vista" />
{/snippet}
{#snippet azioniBarra()}
  <Azione cornice icona="scarica" etichetta="Scarica l'elenco (.csv)" disabled={!filtrate.length} onclick={scarica} />
  <MenuAltro voci={[{ testo: 'Promemoria email', icona: 'promemoria', onclick: () => { location.hash = '#/promemoria'; } }]} />
{/snippet}

<div class="pagina">
  <BarraPagina titolo="Scadenze" vista={vistaBarra} azioni={azioniBarra} />
  {#if vista === 'elenco'}
    <div class="riga-imp entro-riga">
      <span class="lbl">Entro quanti giorni</span>
      <div class="seg entro" style:--n={ENTRO_SCADENZE.length} use:impila role="group" aria-label="Entro quanti giorni">
        {#each ENTRO_SCADENZE as g (g)}<button type="button" aria-pressed={entro === g} onclick={() => (entro = g)}>{g} giorni</button>{/each}
      </div>
    </div>
  {/if}

  {#if dati && !dati.postaConfigurata}
    <MessaggioBlocco testo={AVVISO_POSTA} tipo="avviso" />
  {/if}

  {#if vista === 'elenco'}
    <div class="riep">
      <div class="tile" class:t-ferma={dati && conta('scaduti') > 0}><span class="lbl">Scaduti</span><span class="v">{dati ? conta('scaduti') : segnaposto}</span><span class="n">o mancanti</span></div>
      <div class="tile" class:t-warn={dati && conta('oggi') > 0}><span class="lbl">Scadono oggi</span><span class="v">{dati ? conta('oggi') : segnaposto}</span><span class="n">poi rossi al tornello</span></div>
      <div class="tile"><span class="lbl">Entro 7 giorni</span><span class="v">{dati ? conta('settimana') : segnaposto}</span><span class="n">{oggi ? periodoBreve(oggi, aggiungiGiorni(oggi, 7)) : ''}</span></div>
      <div class="tile"><span class="lbl">Più avanti</span><span class="v">{dati ? conta('avanti') : segnaposto}</span><span class="n">entro {entro} giorni</span></div>
    </div>
  {/if}

  <div class="barra">
    <div class="filtri" role="group" aria-label="Quali scadenze">
      {#each FILTRI as f (f.id)}
        <button type="button" class="chip" aria-pressed={filtro === f.id} onclick={() => (filtro = f.id)}>{f.nome}<span class="m conto">{dati ? cercate.filter((v) => nelFiltro(v, f.id)).length : ''}</span></button>
      {/each}
    </div>
    <span class="grow"></span>
    <input class="inp cerca" type="search" bind:value={cerca} placeholder="Cerca per nome" aria-label="Cerca per nome" />
  </div>

  {#if !dati}
    {#if msg?.dove === 'pagina'}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />
    {:else}<Scheletro variante="righe" righe={5} />{/if}
  {:else if vista === 'elenco'}
    {#if dove === 'pagina' && msg}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}
    {#if selezionate.length}
      <BarraSelezione etichetta="Azioni sulle scadenze scelte" conto={scadenzeSelezionate(selezionate.length)} nota={notaSelezione(selezionate.length, daInviare.length)} ondeseleziona={togliSelezione}>
        <button type="button" class="b-chiaro" disabled={!daInviare.length || inviando === 'tutte'} onclick={inviaScelte}>
          <Icona nome="promemoria" />{inviando === 'tutte' ? 'Mando…' : `Manda ${daInviare.length} promemoria`}</button>
      </BarraSelezione>
    {/if}

    {#each gruppi as g (g.id)}
      <section class="gruppo">
        <div class="g-testa">
          <h2 class="lbl {g.id}">{g.nome} · {g.voci.length}</h2>
          {#if g.spiega}<span class="muted small">{g.spiega}</span>{/if}
          <span class="grow"></span>
          <button type="button" class="btn btn-secondary btn-sm" onclick={() => scegliGruppo(g.voci)}><Icona nome="check" />Scegli il gruppo</button>
        </div>
        <ul class="card elenco">
          {#each g.voci.slice(0, aperti[g.id] ? g.voci.length : RIGHE_VISIBILI) as v (chiave(v))}
            {@const q = quando(v)}
            {@const t = tipoBreve(v.tipo)}
            <li class="riga-scadenza" class:largo={schermo.larga} class:scelta={scelte[chiave(v)]}>
              <label class="casella"><input type="checkbox" checked={!!scelte[chiave(v)]} onchange={() => scegli(v)} aria-label="Scegli {v.nome} {v.cognome}" /><span class="quadro" aria-hidden="true"></span></label>
              <span class="ico-t {t}" aria-hidden="true"><Icona nome={ICONE[t]} /></span>
              <span class="col">
                <a href={`#/clienti/${v.personaId}`} class="nome">{v.nome} {v.cognome}</a>
                <span class="sotto">{[eta(v.eta), v.corso].filter(Boolean).join(' · ')}</span>
              </span>
              <span class="col">
                <span class="cosa">{v.descrizione}</span>
                <span class="sotto">{v.scadenza ? `${(v.giorni ?? 0) < 0 ? 'scaduto' : 'scade'} il ${dataBreve(v.scadenza)}` : v.tipo === 'CARNET' ? 'finito' : 'mai registrato'}</span>
              </span>
              <span><span class="quando {q.classe}">{q.testo}</span></span>
              <span class="col contatto">
                {#if v.email}<span class="tronca">{v.email}</span>{:else}<span class="manca">Nessuna email</span>{/if}
                <span class="sotto">{v.ultimoPromemoria ? `promemoria il ${dataBreve(dataDi(v.ultimoPromemoria))}` : 'nessun promemoria'}</span>
              </span>
              <span class="azioni">
                <a class="btn btn-secondary btn-sm" class:rimedio={urgenza(v) === 'scaduti'} href={`#/clienti/${v.personaId}`} aria-label="{RIMEDI[t]}: {v.nome} {v.cognome}"><Icona nome="freccia" />{RIMEDI[t]}</a>
                <Azione icona="promemoria" etichetta={promemoriaPossibile(v) ? `Manda un promemoria a ${v.nome} ${v.cognome}` : v.email ? 'Per il certificato mai consegnato non c’è un promemoria' : "Aggiungi l'email nella scheda"}
                        disabled={!promemoriaPossibile(v) || inviando === chiave(v)} onclick={() => invia(v)} />
              </span>
            </li>
          {/each}
        </ul>
        {#if messaggioIn(msg, `gruppo:${g.id}`)}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}
        {#if g.voci.length > RIGHE_VISIBILI}
          <button type="button" class="btn btn-quieto btn-sm altri-btn" aria-expanded={!!aperti[g.id]} onclick={() => (aperti = { ...aperti, [g.id]: !aperti[g.id] })}>
            <Icona nome={aperti[g.id] ? 'su' : 'giu'} />{apriGruppo(!!aperti[g.id], g.voci.length)}</button>
        {/if}
      </section>
    {:else}
      <div class="card"><StatoVuoto testo={cerca ? 'Nessuno con questo nome.' : 'Nessuna scadenza nel periodo.'} /></div>
    {/each}
    <p class="muted small nomargin riga-corta">Promemoria automatici ogni mattina<Fumetto tema="i promemoria automatici">Partono ogni mattina (Impostazioni › Promemoria email). Quelli inviati da qui si vedono nella scheda del cliente.</Fumetto></p>
  {:else}
    {#if dove === 'pagina' && msg}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}
    <div class="calendario">
      <section class="scadute">
        <h2 class="lbl scaduti">Già scaduti o mancanti · {scadute.length}</h2>
        <ul class="card mini">
          {#each scadute.slice(0, 12) as v (chiave(v))}
            {@const t = tipoBreve(v.tipo)}
            <li>
              <span class="ico-t {t} piccola" aria-hidden="true"><Icona nome={ICONE[t]} /></span>
              <span class="col"><a href={`#/clienti/${v.personaId}`} class="nome">{v.nome} {v.cognome}</a><span class="rosso-t">{v.descrizione} · {quando(v).testo.toLowerCase()}</span></span>
            </li>
          {:else}
            <StatoVuoto come="li" testo="Nessuno." />
          {/each}
          {#if scadute.length > 12}<li><button type="button" class="btn btn-secondary btn-sm" onclick={() => (vista = 'elenco')}><Icona nome="freccia" />{scadute.length - 12 === 1 ? "Vedi l'altra nell'elenco" : `Vedi le altre ${scadute.length - 12} nell'elenco`}</button></li>{/if}
        </ul>
        <p class="muted small nomargin riga-corta">Chi dà rosso al tornello<Fumetto tema="il rosso al tornello">Certificati e tesseramenti scaduti danno rosso al tornello; i pagamenti scaduti solo se la regola «Pagamenti scaduti» è accesa.</Fumetto></p>
      </section>

      <section class="mese">
        <div class="legenda">
          <span><i class="cert"></i>Certificati</span><span><i class="abb"></i>Abbonamenti</span><span><i class="carnet"></i>Carnet</span><span><i class="tess"></i>Tesseramento</span><span><i class="pag"></i>Pagamenti</span>
        </div>
        <div class="griglia intest" aria-hidden="true">{#each ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'] as d (d)}<span class="lbl">{d}</span>{/each}</div>
        {#each righe as s (s[0])}
          <div class="griglia">
            {#each s as d, i (d)}
              {@const voci = perGiorno.get(d) ?? []}
              <button type="button" class="giorno" class:passato={d < oggi} class:oggi={d === oggi} aria-pressed={d === giornoScelto}
                      aria-label="{d === oggi ? 'Oggi, ' : ''}{giornoEsteso(d)}: {quanteScadenze(voci.length)}" onclick={() => { giorno = d; msg = null; }}>
                <span class="g-testa"><span class="m num" class:festivo={i >= 5}>{numero(d)}{#if meseSe1(d)}<span class="mese-n"> {meseSe1(d)}</span>{/if}</span>{#if d === oggi}<span class="oggi-t">oggi</span>{/if}
                  <span class="grow"></span>{#if voci.length}<span class="m conto">{voci.length}</span>{/if}</span>
                {#each voci.slice(0, 3) as v (chiave(v))}<span class="nome-g {tipoBreve(v.tipo)}"><i></i>{v.nome} {v.cognome}</span>{/each}
                {#if voci.length > 3}<span class="altri">{eAltre(voci.length - 3)}</span>{/if}
              </button>
            {/each}
          </div>
        {/each}

        <div class="card dettaglio">
          <div class="d-testa">
            <h2>{giornoScelto ? giornoTitolo(giornoScelto) : ''}</h2>
            <span class="muted small">{quanteScadenze(vociGiorno.length)}</span>
            <span class="grow"></span>
            {#if vociGiorno.filter(promemoriaPossibile).length > 1}
              <button class="btn btn-secondary btn-sm" disabled={inviando === 'tutte'}
                      onclick={() => { const s: Record<string, boolean> = {}; vociGiorno.forEach((v) => (s[chiave(v)] = true)); scelte = s; inviaScelte(); }}>
                <Icona nome="promemoria" />Manda un promemoria a tutti</button>
            {/if}
          </div>
          {#if messaggioIn(msg, 'dettaglio')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}
          {#each vociGiorno as v (chiave(v))}
            {@const t = tipoBreve(v.tipo)}
            <div class="d-riga">
              <span class="ico-t {t}" aria-hidden="true"><Icona nome={ICONE[t]} /></span>
              <span class="col"><a href={`#/clienti/${v.personaId}`} class="nome">{v.nome} {v.cognome}</a><span class="sotto">{eta(v.eta)}</span></span>
              <span class="cosa">{v.descrizione}</span>
              <span class="azioni">
                <a class="btn btn-secondary btn-sm" class:rimedio={urgenza(v) === 'scaduti'} href={`#/clienti/${v.personaId}`} aria-label="{RIMEDI[t]}: {v.nome} {v.cognome}"><Icona nome="freccia" />{RIMEDI[t]}</a>
                <Azione icona="promemoria" etichetta={promemoriaPossibile(v) ? `Manda un promemoria a ${v.nome} ${v.cognome}` : "Aggiungi l'email nella scheda"}
                        disabled={!promemoriaPossibile(v) || inviando === chiave(v)} onclick={() => invia(v)} />
              </span>
            </div>
          {:else}
            <StatoVuoto testo="Niente in scadenza questo giorno." />
          {/each}
        </div>
      </section>
    </div>
  {/if}
</div>

<style>
  .pagina { display: flex; flex-direction: column; gap: var(--space-16); }
  .barra { display: flex; flex-wrap: wrap; gap: var(--space-10); align-items: center; }
  .entro-riga { border-top: none; padding: 0; }
  .entro button { padding: 0 var(--space-12); }
  .filtri { display: flex; gap: var(--space-6); flex-wrap: wrap; }
  .conto { margin-left: var(--space-6); opacity: 0.65; }
  .cerca { width: 240px; }

  .gruppo { gap: var(--space-8); } /* più largo del .gruppo globale (6px) */
  .g-testa { display: flex; align-items: center; gap: var(--space-10); min-height: 28px; }
  .gruppo > .g-testa { flex-wrap: wrap; }
  .g-testa h2 { margin: 0; white-space: nowrap; }
  .lbl.scaduti { color: var(--ferma); }
  .lbl.oggi { color: var(--warn); }
  .elenco { list-style: none; margin: 0; padding: 0; overflow: hidden; }
  .riga-scadenza { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8) var(--space-12); padding: var(--space-10) var(--space-14); border-top: 1px solid var(--line-soft); }
  .riga-scadenza.largo { display: grid; grid-template-columns: 24px 32px minmax(0, 1.3fr) minmax(0, 1.2fr) 150px minmax(0, 1fr) 300px; gap: var(--space-14); }
  .riga-scadenza:first-child { border-top: none; }
  .riga-scadenza.scelta { background: var(--cloro-soft); }
  /* l'area di tocco è da 44px ma la riga non cresce: margini negativi, il quadro resta da 20px */
  .riga-scadenza > .casella { margin: calc(-1 * var(--space-10)); }
  .col { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .nome { font-weight: 700; color: var(--ink); text-decoration: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nome:hover { text-decoration: underline; }
  .sotto { font-size: var(--text-xs); color: var(--muted); }
  .cosa { font-size: var(--text-md); font-weight: 600; }
  .contatto { font-size: var(--text-xs); }
  .tronca { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .manca { color: var(--warn); font-weight: 600; }
  .azioni { display: flex; align-items: center; gap: var(--space-12); }
  .azioni > a.btn-sm { flex: 1; min-width: 0; text-decoration: none; }
  /* il rimedio di chi è già fermato al tornello (gruppo «Scaduti o mancanti»): bordato di `ferma`; negli altri gruppi resta secondario */
  .rimedio { color: var(--ferma); border-color: color-mix(in srgb, var(--ferma) 45%, transparent); text-decoration: none; }
  .rimedio :global(.ic) { color: inherit; }
  .riga-corta { display: flex; align-items: center; gap: var(--space-4); }
  .quando { display: inline-flex; align-items: center; height: 24px; padding: 0 var(--space-10); border-radius: var(--radius-pill); font-size: var(--text-xs); font-weight: 700; white-space: nowrap; }
  .quando.rosso { background: var(--ferma-bg); color: var(--ferma-fg); }
  .quando.arancio { background: var(--warn-bg); color: var(--warn); }
  .quando.neutro { background: var(--surface-sunken); color: var(--seg-fg); }
  .altri-btn { align-self: center; }

  .ico-t { width: 32px; height: 32px; border-radius: var(--radius-sm); display: grid; place-items: center; flex-shrink: 0; }
  .ico-t :global(.ic) { width: 17px; height: 17px; }
  .ico-t.piccola { width: 28px; height: 28px; border-radius: var(--radius-xs); }
  .cert { --t-bg: var(--area-m-bg); --t-fg: var(--area-m-fg); --t: var(--area-m); }
  .abb { --t-bg: var(--cloro-soft); --t-fg: var(--cloro-ink); --t: var(--cloro); }
  .carnet { --t-bg: var(--area-p-bg); --t-fg: var(--area-p-fg); --t: var(--area-p); }
  .tess { --t-bg: var(--area-a-bg); --t-fg: var(--area-a-fg); --t: var(--area-a); }
  .pag { --t-bg: var(--area-x-bg); --t-fg: var(--area-x-fg); --t: var(--area-x); } /* neutro: l'ambra è un avviso, non una categoria */
  .ico-t { background: var(--t-bg); color: var(--t-fg); }

  /* calendario */
  .calendario { display: flex; flex-wrap: wrap; gap: var(--space-20); align-items: flex-start; }
  .scadute { flex: 1 1 260px; max-width: 320px; display: flex; flex-direction: column; gap: var(--space-8); }
  .scadute h2 { margin: 0; min-height: 28px; display: flex; align-items: center; }
  .mini { list-style: none; margin: 0; padding: 4px var(--space-14); }
  .mini li { display: flex; align-items: center; gap: var(--space-10); padding: 9px 0; border-top: 1px solid var(--line-soft); }
  .mini li:first-child { border-top: none; }
  .rosso-t { font-size: var(--text-xs); color: var(--ferma); font-weight: 600; }
  .mese { flex: 999 1 620px; min-width: 0; display: flex; flex-direction: column; gap: var(--space-6); }
  .legenda { display: flex; flex-wrap: wrap; gap: var(--space-6) var(--space-16); min-height: 28px; align-items: center; }
  .legenda span { display: inline-flex; align-items: center; gap: var(--space-6); font-size: var(--text-sm); }
  .legenda i { width: 10px; height: 10px; border-radius: 3px; background: var(--t); }
  .griglia { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--space-6); }
  .griglia.intest .lbl { padding: 0 6px; }
  .giorno { min-height: 100px; display: flex; flex-direction: column; align-items: stretch; gap: 4px; padding: 7px 7px 8px; border: none; border-radius: var(--radius-md);
    background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); font: inherit; text-align: left; cursor: pointer; min-width: 0; }
  .giorno.passato { background: transparent; opacity: 0.5; }
  .giorno.oggi { box-shadow: inset 0 0 0 2px var(--hero); }
  .giorno[aria-pressed='true'] { background: var(--cloro-soft); box-shadow: inset 0 0 0 2px var(--cloro); opacity: 1; }
  .giorno .g-testa { display: flex; align-items: center; gap: var(--space-6); min-height: 0; }
  .num { font-size: var(--text-sm); font-weight: 700; white-space: nowrap; }
  .num.festivo { color: var(--muted); }
  .oggi-t { font-size: var(--text-2xs); font-weight: 700; color: var(--cloro); }
  .giorno .conto { font-size: var(--text-2xs); color: var(--muted); margin: 0; opacity: 1; }
  .nome-g { display: flex; align-items: center; gap: 5px; padding: 2px 6px; border-radius: var(--radius-xs); background: var(--t-bg); color: var(--t-fg); font-size: var(--text-2xs); font-weight: 600;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nome-g i { width: 6px; height: 6px; border-radius: 2px; flex-shrink: 0; background: var(--t); }
  .altri { font-size: var(--text-2xs); color: var(--muted); font-weight: 600; }
  .dettaglio { padding: var(--space-14) var(--space-16); display: flex; flex-direction: column; gap: var(--space-10); margin-top: var(--space-6); }
  .d-testa { display: flex; align-items: center; gap: var(--space-10); }
  .d-testa h2 { margin: 0; font-size: var(--text-lg); }
  .d-riga { display: grid; grid-template-columns: 32px minmax(0, 1fr) minmax(0, 1fr) 300px; gap: var(--space-12); align-items: center; padding-top: var(--space-10); border-top: 1px solid var(--line-soft); }

  @media (max-width: 480px) {
    .gruppo > .g-testa > .small { order: 3; flex-basis: 100%; }
    .mese-n, .oggi-t, .altri { display: none; }
    .giorno { padding-inline: var(--space-4); }
  }
  @media (max-width: 900px) {
    .riep { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .cerca { width: 100%; }
    .scadute { max-width: none; }
    .d-riga { grid-template-columns: 32px minmax(0, 1fr); }
    .giorno { min-height: 64px; }
    .nome-g { display: none; }
  }
</style>
