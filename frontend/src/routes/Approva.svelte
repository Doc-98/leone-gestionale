<script lang="ts">
  import AvvisoConferma from '../components/AvvisoConferma.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Icona from '../components/Icona.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import MostraOccupati from '../components/pianifica/MostraOccupati.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { api, eAvviso, messaggioErrore, type Candidato, type Postazione, type Richiesta, type Turno } from '../lib/api';
  import { aggiungiGiorni, dataAgenda, giornoEsteso, giornoTitolo, iso, lunedi, ora } from '../lib/date';
  import { formatH, gruppoDi, orePerPersona } from '../lib/gestione';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { CARICO } from '../lib/testi';
  import { asse, buchi, classeGruppo, conteggioRichieste, effettoCambioOrario, effettoScambio, gruppoRichiesta, prendeScambio, quandoInviata, sceltaCollega as testiSceltaCollega, tagRichiesta, titoloDecisione, type GruppoRichieste } from '../lib/richieste';
  import { areaDi, giornoBreve, traQuanto } from '../lib/turni';
  import { sessione } from '../lib/sessione.svelte';
  import { schermo } from '../lib/schermo.svelte';

  /**
   * Le richieste per il coordinatore (ADR 0022, 0023). Sostituzioni e cambi d'orario non si respingono: chi li chiede
   * ha avvisato che non ci sarà. Una sostituzione si propone a un collega (accettando è già approvata), si conferma
   * chi l'ha presa o si lascia scoperta; un cambio orario si approva creando un turno per l'orario lasciato libero
   * («Approva e crea il turno») o senza turno («Approva senza turno»). Nemmeno gli scambi si respingono: i due colleghi li hanno concordati, si confermano.
   */
  let { cambiate }: { cambiate?: (n: number) => void } = $props();
  const oggi = iso(new Date());
  const GRUPPI: GruppoRichieste[] = ['Da coprire', 'Da decidere', 'Aspettano il collega'];

  let richieste = $state<Richiesta[]>([]);
  let turni = $state<Turno[]>([]);
  let postazioni = $state<Postazione[]>([]);
  let caricamento = $state(true);
  /**
   * Un solo messaggio per pagina, nella card dove si è agito; il più recente toglie il precedente e scegliere un'altra
   * richiesta lo fa sparire. `dove`: «pagina» (l'elenco), «dettaglio» (la richiesta aperta, anche nel foglio) e
   * `richiesta:<id>` (la card di una richiesta, sul telefono).
   */
  let msg = $state<MessaggioPagina | null>(null);
  let lavoro = $state(false);
  let sceltaId = $state('');
  let nota = $state('');
  let candidati = $state<Candidato[] | null>(null);
  let collega = $state('');
  let mostraOccupati = $state(false);
  let avviso = $state<{ testo: string; conferma: () => void } | null>(null);
  let foglio = $state(false);

  api.postazioni().then((p) => (postazioni = p)).catch(() => {});

  /** `true` se ha caricato */
  async function carica(segnalaErrore = true): Promise<boolean> {
    caricamento = true;
    try {
      richieste = (await api.richiesteDaGestire()).sort((a, b) => a.turno.data.localeCompare(b.turno.data) || a.turno.inizio.localeCompare(b.turno.inizio));
      cambiate?.(richieste.filter((r) => gruppoRichiesta(r) !== 'Aspettano il collega').length);
      const daLink = location.hash.split('/')[2];
      if (daLink && richieste.some((r) => r.id === daLink) && !sceltaId) {
        scegli(daLink);
        // tablet: non c'è il dettaglio a lato, il link apre subito il foglio della richiesta
        if (schermo.media && !schermo.larga) foglio = true;
      }
      else if (!richieste.some((r) => r.id === sceltaId)) scegli(richieste.find((r) => gruppoRichiesta(r) !== 'Aspettano il collega')?.id ?? richieste[0]?.id ?? '');
      const date = richieste.flatMap((r) => [r.turno.data, r.turnoCollega?.data]).filter((d): d is string => !!d).sort();
      if (date.length) {
        const da = lunedi(date[0]);
        const a = [aggiungiGiorni(lunedi(date.at(-1)!), 6), aggiungiGiorni(da, 90)].sort()[0];
        turni = (await api.turniTutti(da, a)).filter((t) => t.stato === 'PIANIFICATO');
      }
      return true;
    } catch (e) {
      if (segnalaErrore) msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e) };
      return false;
    } finally {
      caricamento = false;
    }
  }
  carica();

  /** Un tocco dell'utente su un'altra richiesta: il messaggio della precedente non c'entra più */
  function scegliTu(id: string) {
    msg = null;
    scegli(id);
  }
  function scegli(id: string) {
    sceltaId = id;
    nota = '';
    collega = '';
    mostraOccupati = false;
    avviso = null;
    candidati = null;
    const r = richieste.find((x) => x.id === id);
    if (r?.tipo === 'SOSTITUZIONE') api.candidati(id).then((c) => sceltaId === id && (candidati = c.filter((x) => x.persona.id !== r.collega?.id))).catch(() => (candidati = []));
  }

  const scelta = $derived(richieste.find((r) => r.id === sceltaId));
  const gruppi = $derived(GRUPPI.map((g) => ({ nome: g, voci: richieste.filter((r) => gruppoRichiesta(r) === g) })).filter((g) => g.voci.length));
  const nDecidere = $derived(richieste.filter((r) => gruppoRichiesta(r) === 'Da decidere').length);
  const nCoprire = $derived(richieste.filter((r) => gruppoRichiesta(r) === 'Da coprire').length);
  const nome1 = (n: string) => n.split(' ')[0];
  const postDi = (t: Turno) => postazioni.find((p) => p.id === t.postazioneId);
  const dove = (t: Turno) => {
    const p = postDi(t);
    return p ? `${gruppoDi(p).nome} · ${gruppoDi(p).etichetta}` : t.postazione;
  };
  const doveBreve = (t: Turno) => {
    const p = postDi(t);
    return p ? `${gruppoDi(p).nome} ${gruppoDi(p).etichetta.replace(/^postazione\s*/i, '')}` : t.postazione;
  };
  const oreSettimana = (personaId: string, giorno: string) => {
    const da = lunedi(giorno), a = aggiungiGiorni(da, 6);
    return orePerPersona(turni.filter((t) => t.data >= da && t.data <= a).map((t) => ({ id: t.id, giorno: t.data, inizio: t.inizio, fine: t.fine, postazioneId: t.postazioneId, persona: t.persona }))).get(personaId)?.ore ?? 0;
  };

  function titolo(r: Richiesta): string {
    switch (r.tipo) {
      case 'SOSTITUZIONE':
        return r.stato === 'IN_ATTESA_APPROVAZIONE' && r.collega ? `${r.collega.nome} copre ${r.richiedente.nome}`
          : r.collega ? `${r.collega.nome} per ${r.richiedente.nome}` : `${r.richiedente.nome} sarà assente`;
      case 'CAMBIO_ORARIO':
        return ora(r.nuovoInizio!) !== ora(r.turno.inizio) ? `${r.richiedente.nome} inizierà alle ${ora(r.nuovoInizio!)}` : `${r.richiedente.nome} finirà alle ${ora(r.nuovoFine!)}`;
      case 'SCAMBIO':
        return `${r.richiedente.nome} scambia con ${r.collega?.nome ?? '?'}`;
    }
  }
  function breve(r: Richiesta): string {
    if (r.tipo === 'SCAMBIO') return `${nome1(r.richiedente.nome)} e ${nome1(r.collega?.nome ?? '?')}`;
    if (r.tipo === 'SOSTITUZIONE' && r.collega) return `${r.richiedente.nome} → ${r.collega.nome}`;
    return r.richiedente.nome;
  }
  /** Una fascia oraria che non si spezza a capo: il trattino è legato alle due ore (U+2060) */
  const fascia = (da: string, a: string) => `${ora(da)}\u2060–\u2060${ora(a)}`;
  function sotto(r: Richiesta): string {
    const t = r.turno;
    if (r.tipo === 'CAMBIO_ORARIO') return `${dataAgenda(t.data)} · ${fascia(t.inizio, t.fine)} → ${fascia(r.nuovoInizio!, r.nuovoFine!)}`;
    if (r.tipo === 'SCAMBIO' && r.turnoCollega) return `${dataAgenda(t.data)} per ${dataAgenda(r.turnoCollega.data)}`;
    if (r.propostaDa && r.collega) return `${dataAgenda(t.data)} · proposta da ${r.propostaDa.id === sessione.utente?.personaId ? 'te' : r.propostaDa.nome}`;
    return `${dataAgenda(t.data)} · ${fascia(t.inizio, t.fine)} · ${doveBreve(t)}`;
  }
  function inviata(r: Richiesta): string {
    if (r.stato === 'IN_ATTESA_APPROVAZIONE' && r.collega && r.tipo !== 'CAMBIO_ORARIO') return `${nome1(r.collega.nome)} ha accettato`;
    return quandoInviata(r.creataIl, oggi, r.propostaDa ? 'proposta' : 'chiesta');
  }

  /** Linea del tempo dell'area del turno, in quel giorno, come sarebbe con la richiesta. */
  function linea(r: Richiesta) {
    const t = r.turno;
    const p = postDi(t);
    const g = p ? gruppoDi(p).nome : t.mansione;
    // un turno di una postazione eliminata non ha id: la riga si riconosce dal nome copiato
    const chiave = (x: Turno) => x.postazioneId ?? `eliminata|${x.postazione}`;
    const righe = postazioni.filter((x) => (p ? gruppoDi(x).nome === g && x.mansione === p.mansione : x.id === chiave(t)));
    if (!righe.length) righe.push({ id: chiave(t), nome: t.postazione, mansione: t.mansione, impiantoId: t.impiantoId });
    const delGiorno = turni.filter((x) => x.data === t.data && righe.some((y) => y.id === chiave(x)));
    if (!delGiorno.some((x) => x.id === t.id)) delGiorno.push(t);
    const segmenti = righe.map((x) => {
      const seg: { da: string; a: string; testo: string; cls: string }[] = [];
      for (const y of delGiorno.filter((z) => chiave(z) === x.id)) {
        const [i, f] = [ora(y.inizio), ora(y.fine)];
        if (y.id !== t.id) { seg.push({ da: i, a: f, testo: y.persona?.nome ?? 'scoperto', cls: y.persona ? '' : 'buco' }); continue; }
        if (r.tipo === 'SOSTITUZIONE') {
          if (r.stato === 'IN_ATTESA_APPROVAZIONE' && r.collega) seg.push({ da: i, a: f, testo: `${r.collega.nome}, al posto di ${nome1(r.richiedente.nome)}`, cls: 'questo' });
          else seg.push({ da: i, a: f, testo: r.collega ? `${r.propostaDa ? 'proposto' : 'chiesto'} a ${nome1(r.collega.nome)}` : `${nome1(r.richiedente.nome)} · assente`, cls: 'buco' });
        } else if (r.tipo === 'CAMBIO_ORARIO') {
          for (const [a, b] of buchi(y.inizio, y.fine, r.nuovoInizio!, r.nuovoFine!)) seg.push({ da: a, a: b, testo: 'scoperta', cls: 'buco' });
          seg.push({ da: ora(r.nuovoInizio!), a: ora(r.nuovoFine!), testo: r.richiedente.nome, cls: 'questo' });
        } else seg.push({ da: i, a: f, testo: `${r.collega?.nome ?? '?'} (era di ${nome1(r.richiedente.nome)})`, cls: 'questo' });
      }
      return { nome: p ? gruppoDi(x).etichetta : x.nome, seg };
    }).filter((x) => x.seg.length || righe.length <= 4);
    const tutti = segmenti.flatMap((x) => x.seg.map((s) => [s.da, s.a] as [string, string]));
    return { titolo: `${g}, ${dataAgenda(t.data)}${r.tipo !== 'SOSTITUZIONE' ? ' · se approvi' : ''}`, righe: segmenti, asse: asse(tutti.length ? tutti : [[ora(t.inizio), ora(t.fine)]]), area: areaDi(t.postazione) };
  }

  /** L'effetto della richiesta in una riga corta e, se serve, la spiegazione per il fumetto. */
  function effetto(r: Richiesta): { riga: string; spiega: string } | null {
    if (r.tipo === 'CAMBIO_ORARIO') {
      const p = postDi(r.turno);
      const post = p && /^postazione/i.test(gruppoDi(p).etichetta) ? gruppoDi(p).etichetta.toLowerCase() : 'postazione';
      return effettoCambioOrario(buchi(r.turno.inizio, r.turno.fine, r.nuovoInizio!, r.nuovoFine!), post);
    }
    if (r.tipo === 'SCAMBIO' && r.turnoCollega) {
      const c = r.turnoCollega;
      return effettoScambio(r, giornoEsteso(c.data), `${doveBreve(c)}, ${ora(c.inizio)}–${ora(c.fine)}`);
    }
    return null;
  }

  /** Dove si scrive un errore: nel dettaglio (computer e foglio), sul telefono nella card della richiesta */
  const doveErrore = (r: Richiesta) => (schermo.larga || foglio ? 'dettaglio' : `richiesta:${r.id}`);

  /**
   * L'esito di un'azione riuscita, dopo aver ricaricato l'elenco. Se la richiesta c'è ancora (una proposta) resta nel suo
   * dettaglio; se è uscita dall'elenco (approvata, lasciata scoperta) la scelta è passata a un'altra e il «fatto» sta in cima
   * alla pagina, visibile anche con l'elenco vuoto. Se l'azione è andata ma l'elenco non si è aggiornato, lo dice come avviso.
   */
  function esito(r: Richiesta, ok: string, ricaricato: boolean) {
    if (!ricaricato) return void (msg = { dove: 'pagina', tipo: 'avviso', testo: `${ok}\nNon riesco ad aggiornare l'elenco: ricarica la pagina.` });
    msg = { dove: schermo.larga && richieste.some((x) => x.id === r.id) ? 'dettaglio' : 'pagina', tipo: 'ok', testo: ok };
  }

  async function esegui(r: Richiesta, fai: () => Promise<unknown>, ok: string) {
    msg = null;
    avviso = null;
    lavoro = true;
    try {
      await fai();
      foglio = false;
      esito(r, ok, await carica(false));
    } catch (e) {
      msg = { dove: doveErrore(r), tipo: 'err', testo: messaggioErrore(e) };
    } finally {
      lavoro = false;
    }
  }

  async function proponi(r: Richiesta, forza = false) {
    const c = candidati?.find((x) => x.persona.id === collega);
    if (!c) return void (msg = { dove: doveErrore(r), tipo: 'err', testo: 'Scegli a chi proporla.' });
    msg = null;
    lavoro = true;
    try {
      await api.proponi(r.id, c.persona.id, forza);
      avviso = null;
      foglio = false;
      const ricaricato = await carica(false);
      if (ricaricato) scegli(r.id);
      esito(r, `Proposta inviata a ${nome1(c.persona.nome)}: se accetta, la sostituzione è già confermata.`, ricaricato);
    } catch (e) {
      if (eAvviso(e)) avviso = { testo: e.message, conferma: () => proponi(r, true) };
      else msg = { dove: doveErrore(r), tipo: 'err', testo: messaggioErrore(e) };
    } finally {
      lavoro = false;
    }
  }

  const scoperto = (r: Richiesta) => esegui(r, () => api.senzaSostituto(r.id, nota || undefined), 'Il turno resta da assegnare: lo trovi scoperto in Pianificazione.');
  const notaPredefinita = $derived(`Va bene · ${sessione.utente?.nome ?? ''}`);

  /** Le due azioni della richiesta: [testo, cosa fa, serve scegliere un collega?] */
  function azioni(r: Richiesta): { t: string; f: () => void; collega?: boolean; lascia?: boolean }[] {
    const sceltoNome = candidati?.find((x) => x.persona.id === collega)?.persona.nome;
    // senza i puntini: qui non si apre un modulo, si sceglie dall'elenco e il pulsante si accende (i puntini restano sul telefono, dove apre il foglio)
    const proponiT = sceltoNome ? `Proponi a ${nome1(sceltoNome)}` : 'Proponi a un collega';
    if (r.tipo === 'SOSTITUZIONE') {
      if (r.stato === 'IN_ATTESA_APPROVAZIONE' && r.collega)
        return [{ t: `Conferma ${nome1(r.collega.nome)}`, f: () => esegui(r, () => api.approva(r.id, nota || undefined), `Confermata: il turno passa a ${r.collega!.nome}.`) },
          { t: sceltoNome ? proponiT : 'Proponi a un altro', f: () => proponi(r), collega: true }];
      return [{ t: proponiT, f: () => proponi(r), collega: true }, { t: 'Lascia scoperto', f: () => scoperto(r), lascia: true }];
    }
    if (r.tipo === 'CAMBIO_ORARIO') {
      const b = buchi(r.turno.inizio, r.turno.fine, r.nuovoInizio!, r.nuovoFine!);
      const chi = nome1(r.richiedente.nome);
      if (!b.length) return [{ t: 'Approva il cambio', f: () => esegui(r, () => api.approva(r.id, nota || undefined), 'Approvato: l’orario è aggiornato.') }];
      return [{ t: 'Approva e crea il turno', f: () => esegui(r, () => api.approva(r.id, nota || undefined, true), `Approvato: ${chi} ha il nuovo orario e ${b.map(([a, c]) => `${a}–${c}`).join(', ')} è un turno da assegnare in Pianificazione.`) },
        { t: 'Approva senza turno', f: () => esegui(r, () => api.approva(r.id, nota || undefined), `Approvato: ${chi} ha il nuovo orario e ${b.map(([a, c]) => `dalle ${a} alle ${c}`).join(', ')} la postazione resta scoperta.`) }];
    }
    if (r.stato === 'IN_ATTESA_APPROVAZIONE')
      return [{ t: 'Conferma lo scambio', f: () => esegui(r, () => api.approva(r.id, nota || undefined), 'Scambio confermato: i turni sono aggiornati.') }];
    return [];
  }

  const statoCand = (c: Candidato, r: Richiesta) => (r.collega?.id === c.persona.id ? 'proposta inviata' : c.occupato ? `in turno ${c.occupato}` : 'libero');
  // prima chi è libero, dal meno carico
  const ordinati = $derived(scelta && candidati ? [...candidati].sort((a, b) => Number(!!a.occupato) - Number(!!b.occupato)
    || oreSettimana(a.persona.id, scelta.turno.data) - oreSettimana(b.persona.id, scelta.turno.data) || a.persona.nome.localeCompare(b.persona.nome)) : []);
  const visibili = $derived(mostraOccupati ? ordinati : ordinati.filter((c) => !c.occupato));
  const nOccupati = $derived(candidati?.filter((c) => c.occupato).length ?? 0);
</script>

{#snippet tipo(r: Richiesta, conDaCoprire = true)}
  {#each tagRichiesta(r) as t (t.testo)}{#if conDaCoprire || t.classe === 't-neutro'}<span class="tag {t.classe}">{t.testo}</span>{/if}{/each}
{/snippet}

{#snippet effettoRiga(e: { riga: string; spiega: string }, conIcona = false)}
  <span class="effetto">{#if conIcona}<Icona nome="avviso" />{/if}<span class="riga-e">{e.riga}</span>{#if e.spiega}<Fumetto tema="cosa cambia">{e.spiega}</Fumetto>{/if}</span>
{/snippet}

{#snippet sceltaCollega(r: Richiesta)}
  {@const t = testiSceltaCollega(r)}
  {#if t.riga}<span class="muted small nomargin">{t.riga}</span>{/if}
  <h3 class="titolo-card">{t.titolo}</h3>
  <div class="cand" role="radiogroup" aria-label="A chi proporla">
    {#if !candidati}<StatoVuoto caricamento />{/if}
    {#each visibili as c (c.persona.id)}
      {@const o = oreSettimana(c.persona.id, r.turno.data)}
      <button type="button" role="radio" aria-checked={collega === c.persona.id} class:scelto={collega === c.persona.id} class:occ={!!c.occupato} onclick={() => ((collega = c.persona.id), (avviso = null))}>
        <span class="n">{c.persona.nome}</span>
        <span class="ore-b"><i style="width: {Math.min(100, (o / 20) * 100)}%"></i></span><span class="m s muted ore">{formatH(o)}</span>
        <span class="s stato" class:libero={!c.occupato}>{statoCand(c, r)}</span>
      </button>
    {:else}
      {#if candidati}<StatoVuoto testo="Nessuno è libero." spiega={{ tema: 'chi può coprire', testo: 'Tutti quelli che possono lavorare qui sono già in turno: con «Mostra anche chi è già in turno» li vedi comunque.' }} />{/if}
    {/each}
  </div>
  {#if nOccupati}<MostraOccupati bind:aperto={mostraOccupati} conto={nOccupati} />{/if}
  {#if avviso}<AvvisoConferma testo={avviso.testo} conferma="Proponi comunque" {lavoro} onconferma={avviso.conferma} onlascia={() => (avviso = null)} />{/if}
  <span class="muted small riga-corta">Se accetta, è approvata da sola<Fumetto tema="la proposta">Se la proposta viene accettata, la sostituzione è approvata da sola; altrimenti torna aperta a tutti.</Fumetto></span>
{/snippet}

{#snippet dettaglio(r: Richiesta)}
  {@const l = linea(r)}
  {@const e = effetto(r)}
  {@const az = azioni(r)}
  <header class="testa-d">
    <span class="riga">{@render tipo(r)}<span class="grow"></span><span class="muted small">{inviata(r)}</span></span>
    <h2>{titolo(r)}</h2>
    <span class="m sotto-d">{giornoTitolo(r.turno.data)} · <span class="nowrap">{ora(r.turno.inizio)}–{ora(r.turno.fine)}</span> · {dove(r.turno)}</span>
  </header>
  {#if r.messaggio}<span class="muted citazione">«{r.messaggio}»</span>{/if}
  <div class="tl-box ar-{l.area}">
    <h3 class="titolo-card" title={l.titolo}>{l.titolo}</h3>
    <div class="tl">
      <div class="asse-t"><span></span><span class="ore-t" class:molte={l.asse.ore.length > 5}>{#each l.asse.ore as o, k (o)}<span class:alt={k % 2 === 1} style="left: {l.asse.pos(o)}%">{o}</span>{/each}</span></div>
      {#each l.righe as riga, i (i)}
        <div class="r"><span class="nome-t">{riga.nome}</span>
          <span class="barra-t">{#each riga.seg as s, j (j)}<span class="seg-t {s.cls}" style="left: {l.asse.pos(s.da)}%; width: {l.asse.pos(s.a) - l.asse.pos(s.da)}%" title={`${s.da}–${s.a} · ${s.testo}`}>{s.testo}</span>{/each}</span></div>
      {/each}
    </div>
  </div>
  {#if e}{@render effettoRiga(e)}{/if}
  {#if r.tipo === 'SCAMBIO' && r.turnoCollega}<span class="small presa">{prendeScambio(r, doveBreve(r.turnoCollega))}</span>{/if}
  {#if r.tipo === 'SOSTITUZIONE'}{@render sceltaCollega(r)}{/if}
  {#if r.stato === 'IN_ATTESA_APPROVAZIONE' || r.tipo === 'CAMBIO_ORARIO'}
    <label class="field"><span class="lbl">Nota per lo staff (facoltativa)</span><input class="inp" placeholder={notaPredefinita} bind:value={nota} maxlength="500" /></label>
  {/if}
  {#if messaggioIn(msg, 'dettaglio')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} righeNormali={msg!.tipo === 'avviso' ? 1 : 0} />{/if}
  {#if az.length}
    <div class="azioni">
      {#each az as a, i (i)}
        {#if a.lascia}<button class="btn btn-sm btn-secondary" type="button" disabled={lavoro} onclick={a.f}><Icona nome="persona-meno" />{a.t}</button>
        {:else}<button class="btn {i === 0 ? (foglio ? 'btn-accent' : 'btn-primary') : 'btn-secondary'}" type="button" disabled={lavoro || (!!a.collega && !collega)} onclick={a.f}>{a.t}</button>{/if}
      {/each}
    </div>
  {:else}
    <span class="muted small riga-corta">Aspetta la risposta di {r.collega?.nome ?? 'un collega'}<Fumetto tema="la risposta del collega">Non c’è niente da fare per ora.</Fumetto></span>
  {/if}
{/snippet}

<section class="page">
  <BarraPagina titolo="Richieste" />
  <p class="muted small nomargin">{caricamento ? CARICO : conteggioRichieste(nDecidere, nCoprire)}</p>
  {#if messaggioIn(msg, 'pagina')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} righeNormali={msg!.tipo === 'avviso' ? 1 : 0} />{/if}

  {#if schermo.media}
    {#if !richieste.length}
      <div class="card"><StatoVuoto testo="Nessuna richiesta." caricamento={caricamento} /></div>
    {:else}
      <div class="colonne-p">
        <div class="card elenco" class:piena={!schermo.larga}>
          {#each gruppi as g (g.nome)}
            <div class="gruppo-t lbl">{#if classeGruppo(g.nome)}<span class="tag {classeGruppo(g.nome)}">{g.nome}</span>{:else}{g.nome}{/if}</div>
            {#each g.voci as r (r.id)}
              <button type="button" aria-pressed={schermo.larga ? sceltaId === r.id : undefined} class:scelto={schermo.larga && sceltaId === r.id} onclick={() => (scegliTu(r.id), schermo.larga || (foglio = true))}>
                <span class="t"><b>{breve(r)}</b><span>{sotto(r)}</span></span>{@render tipo(r, false)}{#if !schermo.larga}<Icona nome="dx" class="chev" />{/if}
              </button>
            {/each}
          {/each}
        </div>
        {#if schermo.larga}
          <section class="card pann dettaglio">
            {#if scelta}{@render dettaglio(scelta)}
            {:else}<StatoVuoto testo="Niente da decidere." />{/if}
          </section>
        {/if}
      </div>
    {/if}
  {:else}
    {#each richieste.filter((r) => gruppoRichiesta(r) !== 'Aspettano il collega') as r (r.id)}
      {@const az = azioni(r)}
      <article class="card ri">
        <span class="testa">{@render tipo(r)}<span class="grow"></span><span class="quando-b">{traQuanto(r.turno, oggi, 0)}</span></span>
        <b class="titolo-r">{titolo(r)}</b>
        <span class="mini-t ar-{areaDi(r.turno.postazione)}"><span class="di">{giornoBreve(r.turno.data).l} {giornoBreve(r.turno.data).n}</span>
          {#if r.tipo === 'CAMBIO_ORARIO'}<b><s class="prima">{ora(r.turno.inizio)}</s> {ora(r.nuovoInizio!)}–{ora(r.nuovoFine!)}</b>{:else}<b>{ora(r.turno.inizio)}–{ora(r.turno.fine)}</b>{/if}
          <span class="dove-t">{doveBreve(r.turno)}</span></span>
        {#if r.tipo === 'SCAMBIO' && r.turnoCollega}
          <span class="mini-t ar-{areaDi(r.turnoCollega.postazione)}"><span class="di">{giornoBreve(r.turnoCollega.data).l} {giornoBreve(r.turnoCollega.data).n}</span><b>{ora(r.turnoCollega.inizio)}–{ora(r.turnoCollega.fine)}</b><span class="dove-t">{doveBreve(r.turnoCollega)}</span></span>
        {/if}
        {#if r.messaggio}<span class="muted citazione">«{r.messaggio}»</span>{/if}
        {#if effetto(r)}{@render effettoRiga(effetto(r)!, true)}{/if}
        {#if messaggioIn(msg, `richiesta:${r.id}`)}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} righeNormali={msg!.tipo === 'avviso' ? 1 : 0} />{/if}
        <div class="due-b">
          {#each az as a, i (i)}
            {#if a.lascia}
              <button class="btn btn-sm btn-secondary" type="button" disabled={lavoro} onclick={() => { if (sceltaId !== r.id) scegli(r.id); a.f(); }}><Icona nome="persona-meno" />{a.t}</button>
            {:else}
              <button class="btn btn-secondary" type="button" disabled={lavoro}
                onclick={() => { if (sceltaId !== r.id) scegli(r.id); if (a.collega) foglio = true; else a.f(); }}>{a.collega ? (i === 0 ? 'Proponi a…' : 'Proponi a un altro') : a.t}</button>
            {/if}
          {/each}
        </div>
      </article>
    {:else}
      <div class="card"><StatoVuoto testo={richieste.length ? 'Niente da decidere.' : 'Nessuna richiesta.'} caricamento={caricamento} /></div>
    {/each}
    {#if richieste.some((r) => gruppoRichiesta(r) === 'Aspettano il collega')}
      <section class="aspettano">
        <h2 class="titolo-card">Aspettano il collega</h2>
        <div class="card lista-a">
          {#each richieste.filter((r) => gruppoRichiesta(r) === 'Aspettano il collega') as r (r.id)}
            <button type="button" class="voce-a" onclick={() => (scegliTu(r.id), (foglio = true))}>
              <span class="t"><b>{dataAgenda(r.turno.data)} · {r.tipo === 'SCAMBIO' ? `scambio ${breve(r)}` : `${r.collega?.nome} per ${r.richiedente.nome}`}</b>
                <span>{r.propostaDa ? 'proposta da te · se accetta è già confermata' : `${nome1(r.collega?.nome ?? '?')} non ha ancora risposto`}</span></span>
              <Icona nome="dx" class="chev" />
            </button>
          {/each}
        </div>
      </section>
    {/if}
  {/if}
</section>

{#if foglio && scelta && !schermo.larga}
  <Foglio titolo={titoloDecisione(scelta)} chiudi={() => (foglio = false)} bloccato={lavoro} troncaTitolo>
    <div class="nel-foglio">{@render dettaglio(scelta)}</div>
  </Foglio>
{/if}

<style>
  .elenco.piena { max-width: none; }
  .elenco.piena > button { padding-right: var(--space-14); } /* tablet: l'elenco è a tutta larghezza e la richiesta si apre come foglio */
  .elenco { flex: 1 1 320px; max-width: 400px; padding: 0; overflow: hidden; display: flex; flex-direction: column; }
  /* a destra il posto del segno `.scelto` (✓), sempre: scegliere una riga non sposta niente */
  .elenco > button { display: flex; align-items: center; gap: var(--space-12); padding: var(--space-12) calc(var(--space-16) + var(--space-16) + var(--space-8)) var(--space-12) var(--space-14); border: none; border-top: 1px solid var(--line-soft);
    background: var(--surface); font: inherit; color: var(--ink); text-align: left; cursor: pointer; }
  .elenco > button.scelto { background: var(--cloro-soft); box-shadow: inset 0 0 0 1px var(--cloro); color: var(--cloro-ink); }
  .elenco .t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .elenco .t b { font-size: var(--text-md); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* l'orario sta intero (non si spezza), il resto va a capo */
  .elenco .t span { font-size: var(--text-xs); color: var(--muted); }
  /* titoli dei gruppi, su una fascia appena più scura */
  .gruppo-t { padding: var(--space-8) var(--space-14); background: var(--surface-sunken); color: var(--seg-fg); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .gruppo-t:first-child { border-top: none; }
  .gruppo-t .tag { text-transform: none; letter-spacing: normal; }
  .dettaglio { flex: 999 1 520px; max-width: none; padding: var(--space-20) var(--space-20); gap: var(--space-16); }
  /* intestazione del dettaglio: tipo, titolo, giorno e orario su una fascia appena più scura */
  .testa-d { display: flex; flex-direction: column; gap: var(--space-8); margin: calc(-1 * var(--space-20)) calc(-1 * var(--space-20)) var(--space-4); padding: var(--space-16) var(--space-20);
    background: var(--surface-sunken); border-bottom: 1px solid var(--line); border-radius: var(--radius) var(--radius) 0 0; }
  .nel-foglio .testa-d { margin: 0; border-radius: var(--radius-md); }
  .nel-foglio { display: flex; flex-direction: column; gap: var(--space-14); }
  .testa-d .riga { display: flex; align-items: center; gap: var(--space-10); }
  .testa-d h2 { margin: 0; font-family: var(--font-display); font-size: var(--text-2xl); font-weight: 800; line-height: 1.15; }
  .sotto-d { font-size: var(--text-md); color: var(--seg-fg); }
  .citazione { font-style: italic; }
  /* il titolo sta su una riga; sul telefono stretto al massimo su due, poi «…» */
  .tl-box h3 { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: anywhere; }
  .tl-box { display: flex; flex-direction: column; gap: var(--space-8); }
  .tl { display: flex; flex-direction: column; gap: var(--space-6); }
  .asse-t, .tl .r { display: grid; grid-template-columns: 110px 1fr; align-items: center; }
  /* le ore stanno ognuna al suo punto dell'asse; sotto i 1024 px (foglio) con molte ore se ne vede una ogni due, e mai a capo */
  .ore-t { position: relative; height: 16px; font-family: var(--font-mono); font-size: var(--text-xs); color: var(--muted); }
  .ore-t span { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
  .ore-t span:first-child { transform: none; }
  .ore-t span:last-child { transform: translateX(-100%); }
  /* sul telefono un'ora ogni due; l'ultima resta sempre e quella accanto cede il posto, così non si toccano */
  @media (max-width: 1023px) { .ore-t.molte .alt:not(:last-child), .ore-t.molte span:nth-last-child(2) { display: none; } }
  .nome-t { font-size: var(--text-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: var(--space-8); }
  .barra-t { position: relative; height: 30px; border-radius: 8px; background: var(--surface-sunken); }
  .seg-t { position: absolute; top: 3px; bottom: 3px; border-radius: 6px; background: var(--a-bg); color: var(--a-fg); font-size: var(--text-xs); font-weight: 700; display: flex; align-items: center;
    padding: 0 var(--space-8); overflow: hidden; white-space: nowrap; box-sizing: border-box; }
  .seg-t.buco { background: repeating-linear-gradient(135deg, var(--warn-bg) 0 6px, var(--surface) 6px 10px); color: var(--warn); box-shadow: inset 0 0 0 1.5px var(--warn-line); }
  .seg-t.questo { box-shadow: inset 0 0 0 2px var(--a-fg); }
  .effetto { display: flex; align-items: flex-start; gap: var(--space-8); padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn); font-size: var(--text-sm); font-weight: 600; }
  .effetto .riga-e { flex: 1; min-width: 0; }
  .riga-corta { display: flex; align-items: center; gap: var(--space-4); }
  .effetto :global(.ic) { width: 16px; height: 16px; flex-shrink: 0; margin-top: 2px; }
  .cand { display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: var(--radius-md); overflow: hidden; max-height: 340px; overflow-y: auto; }
  .cand button { display: flex; align-items: center; gap: var(--space-10); min-height: 44px; padding: var(--space-8) calc(var(--space-16) + var(--space-16) + var(--space-8)) var(--space-8) var(--space-12); border: none; border-top: 1px solid var(--line-soft);
    background: var(--surface); font: inherit; font-size: var(--text-md); color: var(--ink); text-align: left; cursor: pointer; }
  .cand button:first-child { border-top: none; }
  .cand button.scelto { background: var(--cloro-soft); box-shadow: inset 0 0 0 1px var(--cloro); color: var(--cloro-ink); }
  .cand button.occ { color: var(--muted); }
  .cand .n { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cand .s { font-size: var(--text-xs); white-space: nowrap; }
  .cand .ore { width: 46px; text-align: right; }
  .cand .stato { width: 150px; text-align: right; color: var(--muted); overflow: hidden; text-overflow: ellipsis; }
  .cand .stato.libero { color: var(--ok); }
  .ore-b { width: 44px; height: 6px; border-radius: 3px; background: var(--surface-sunken); overflow: hidden; flex-shrink: 0; }
  .ore-b i { display: block; height: 100%; background: var(--cloro); }
  .azioni { display: flex; gap: var(--space-10); flex-wrap: wrap; }
  .azioni { align-items: center; }
  .azioni .btn:not(.btn-sm) { height: 44px; padding: 0 var(--space-20); }
  /* telefono */
  .ri { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14); }
  .testa { display: flex; align-items: center; gap: var(--space-8); }
  .quando-b { font-size: var(--text-xs); font-weight: 700; color: var(--muted); white-space: nowrap; }
  .titolo-r { font-size: var(--text-lg); }
  /* giorno e orario sempre della stessa larghezza, così il luogo comincia allo stesso punto in ogni riga */
  .mini-t { display: flex; align-items: baseline; gap: var(--space-8); padding: var(--space-8) var(--space-10); white-space: nowrap; line-height: 18px; border-radius: var(--radius-sm);
    background: var(--a-bg); color: var(--a-fg); font-size: var(--text-sm); min-width: 0; }
  .mini-t b { font-family: var(--font-mono); font-weight: 500; color: var(--ink); flex-shrink: 0; }
  .mini-t .di { font-size: var(--text-2xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; width: 52px; flex-shrink: 0; }
  .mini-t .prima { color: var(--muted); text-decoration-thickness: 1.5px; }
  .dove-t { overflow: hidden; text-overflow: ellipsis; }
  .due-b { display: flex; flex-wrap: wrap; gap: var(--space-8); }
  .due-b { align-items: center; }
  .due-b .btn:not(.btn-sm) { flex: 1 1 auto; height: 44px; }
  .aspettano { display: flex; flex-direction: column; gap: var(--space-6); }
  .lista-a { padding: 0; overflow: hidden; }
  .voce-a { display: flex; align-items: center; gap: var(--space-10); width: 100%; padding: var(--space-10) var(--space-14); border: none; border-top: 1px solid var(--line-soft); background: var(--surface);
    font: inherit; color: var(--ink); text-align: left; cursor: pointer; }
  .voce-a:first-child { border-top: none; }
  .voce-a .t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .voce-a .t b { font-size: var(--text-sm); }
  .voce-a .t span { font-size: var(--text-xs); color: var(--muted); }
  @media (max-width: 599px) {
    .cand .stato { width: auto; max-width: 110px; }
    .cand .ore-b { display: none; }
    .asse-t, .tl .r { grid-template-columns: 84px 1fr; }
  }
</style>
