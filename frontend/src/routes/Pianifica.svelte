<script lang="ts">
  import BarraPagina from '../components/BarraPagina.svelte';
  import Icona from '../components/Icona.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import MenuAltro from '../components/MenuAltro.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import PannelloLaterale from '../components/PannelloLaterale.svelte';
  import Periodo from '../components/Periodo.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import GrigliaPostazioni, { type Blocco, type Colonna } from '../components/GrigliaPostazioni.svelte';
  import PannelloTurno from '../components/pianifica/PannelloTurno.svelte';
  import PerPersona from '../components/pianifica/PerPersona.svelte';
  import Pianta from '../components/pianifica/Pianta.svelte';
  import SceltaGiorno from '../components/pianifica/SceltaGiorno.svelte';
  import { api, eAvviso, messaggioErrore, type PersonaStaff, type Postazione, type Richiesta, type Turno } from '../lib/api';
  import { aggiungiGiorni, dataAgenda, giornoTitolo, iso, lunedi, ora } from '../lib/date';
  import { type EsitoAssegna, formatH, gruppi, gruppoDi, nomeNuovaPostazione, orePerPersona, scoperto, senzaPostazione, sottoSettimana, titoloTurno, tonoScoperti, type Gruppo } from '../lib/gestione';
  import { tick } from 'svelte';
  import { disposizioneGriglia } from '../lib/disposizione';
  import { impila } from '../lib/impila';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { quanti } from '../lib/plurali';
  import { conteggioRichiesteAperte, cosaDaFare } from '../lib/richieste';
  import { leggiPreferenza } from '../lib/preferenze';
  import { CARICO } from '../lib/testi';
  import { sessione } from '../lib/sessione.svelte';
  import { schermo } from '../lib/schermo.svelte';
  import { areaDi, giornoBreve } from '../lib/turni';

  type Vista = 'postazione' | 'persona' | 'pianta';
  const VISTE: { id: Vista; nome: string }[] = [{ id: 'postazione', nome: 'Per postazione' }, { id: 'persona', nome: 'Per persona' }, { id: 'pianta', nome: 'Pianta' }];

  const oggi = iso(new Date());
  let vista = $state<Vista>(leggiPreferenza('pianifica.vista', 'postazione', VISTE.map((v) => v.id)));
  /** `#/pianifica/2026-12-17` (dagli avvisi): si apre la settimana di quel giorno. */
  const giornoDaIndirizzo = (): string | null => {
    const g = location.hash.replace('#/', '').split('?')[0].split('/')[1];
    return g && /^\d{4}-\d{2}-\d{2}$/.test(g) ? g : null;
  };
  let settimana = $state(lunedi(giornoDaIndirizzo() ?? oggi));
  let turni = $state<Turno[]>([]);
  let postazioni = $state<Postazione[]>([]);
  let personale = $state<PersonaStaff[]>([]);
  let richieste = $state<Richiesta[]>([]);
  let caricamento = $state(true);
  /** postazioni e staff si caricano a parte dai turni; le richieste solo con il permesso */
  let anagrafica = $state(false);
  let richiesteCaricate = $state(!sessione.puo('APPROVAZIONI'));
  /**
   * Un solo messaggio per pagina (errore, «fatto» o avviso), nella card dove si è agito: il più recente toglie il precedente
   * e al cambio di vista, settimana o giorno sparisce. `dove`: «pagina», «pannello», «sistemare» (la card «Da sistemare»,
   * quando il pannello si è chiuso), «giorno» (telefono), «griglia», «persona» e «pianta».
   */
  let msg = $state<MessaggioPagina | null>(null);
  let evidenzia = $state('');
  // il turno aperto nel pannello (o un turno nuovo su una casella libera)
  let aperto = $state<{ id: string } | { nuovo: { postazioneId: string; data: string } } | null>(null);
  /** Il pannello sta salvando: non si apre un altro turno (distruggerebbe il pannello e l'errore) */
  let salvando = $state(false);
  /** L'ultimo turno aperto (non reattivo): alla chiusura il fuoco va al suo blocco nella griglia, se il pulsante di partenza non c'è più */
  let ultimoId = '';
  function apriTurno(a: { id: string } | { nuovo: { postazioneId: string; data: string } }) {
    if (salvando) return;
    ultimoId = 'id' in a ? a.id : '';
    aperto = a;
    msg = null;
  }
  /**
   * Chiude il foglio del turno. Il `Foglio` rida il fuoco a chi lo aveva; se quel pulsante non c'è più (il turno è appena
   * stato assegnato e la griglia si ridisegna) il fuoco va al blocco del turno nella griglia, non a `body`.
   */
  function chiudiTurno() {
    aperto = null;
    void tick().then(() => setTimeout(() => {
      const a = document.activeElement;
      if (a && a !== document.body) return;
      (ultimoId ? document.querySelector<HTMLElement>(`[data-blocco="${ultimoId}"]`) : null)?.focus({ preventScroll: true });
    }, 0));
  }
  // telefono: il giorno e il filtro
  let giornoTel = $state(giornoDaIndirizzo() ?? oggi);
  let soloScoperti = $state(false);

  Promise.all([api.postazioni(), api.personale()])
    .then(([p, s]) => ((postazioni = p), (personale = s)))
    .catch((e) => (msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e) }))
    .finally(() => (anagrafica = true));

  function carica() {
    caricamento = true;
    api.turniTutti(settimana, aggiungiGiorni(settimana, 6))
      .then((t) => (turni = t))
      .catch((e) => (msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare i turni.') }))
      .finally(() => (caricamento = false));
    if (sessione.puo('APPROVAZIONI')) api.richiesteDaGestire().then((r) => (richieste = r)).catch(() => {}).finally(() => (richiesteCaricate = true));
  }
  $effect(() => {
    void settimana;
    carica();
  });
  $effect(() => {
    if (!giorni.includes(giornoTel)) giornoTel = giorni.includes(oggi) ? oggi : giorni[0];
  });

  /** Cambiare vista, settimana o giorno toglie il messaggio e chiude il pannello */
  function cambiaVista(v: Vista) {
    if (salvando) return;
    vista = v;
    aperto = null;
    msg = null;
  }
  function cambiaSettimana(v: string) {
    if (salvando) return;
    settimana = v;
    aperto = null;
    msg = null;
  }
  // un avviso che porta a un giorno mentre la pagina è già aperta
  $effect(() => {
    const f = () => {
      const g = giornoDaIndirizzo();
      if (!g || salvando) return;
      settimana = lunedi(g);
      giornoTel = g;
      aperto = null;
      msg = null;
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  });
  function cambiaGiorno(g: string) {
    giornoTel = g;
    msg = null;
  }

  const giorni = $derived(Array.from({ length: 7 }, (_, i) => aggiungiGiorni(settimana, i)));
  const attivi = $derived(turni.filter((t) => t.stato === 'PIANIFICATO'));
  /** I turni scoperti da assegnare: quelli di una postazione eliminata restano nello storico e non si assegnano più. */
  const scoperti = $derived(attivi.filter((t) => !t.persona && !senzaPostazione(t)).sort((a, b) => a.data.localeCompare(b.data) || a.inizio.localeCompare(b.inizio)));
  const oreTot = $derived(attivi.reduce((s, t) => s + Number(t.ore), 0));
  /** Le postazioni che dicono quante ore a settimana vanno coperte e nella settimana ne hanno meno (ADR 0024). */
  const sottoOre = $derived(!caricamento ? postazioni.filter((p) => p.oreSettimanali).map((p) => ({ p, ore: attivi.filter((t) => t.postazioneId === p.id).reduce((s, t) => s + Number(t.ore), 0) }))
    .filter((x) => x.ore < x.p.oreSettimanali!) : []);
  const PASSO_ORE = 25;
  let cercaOre = $state('');
  let limiteOre = $state(PASSO_ORE);
  const perPersona = $derived(orePerPersona(attivi.map((t) => ({ id: t.id, giorno: t.data, inizio: t.inizio, fine: t.fine, postazioneId: t.postazioneId, persona: t.persona }))));
  const elencoOre = $derived([...perPersona.entries()].sort((a, b) => b[1].ore - a[1].ore || a[1].nome.localeCompare(b[1].nome)));
  const maxOre = $derived(Math.max(20, ...elencoOre.map(([, r]) => r.ore)));
  const oreFiltrate = $derived.by(() => {
    const q = cercaOre.trim().toLowerCase();
    return q ? elencoOre.filter(([, r]) => r.nome.toLowerCase().includes(q)) : elencoOre;
  });
  const oreVisibili = $derived(oreFiltrate.slice(0, limiteOre));
  $effect(() => {
    void cercaOre;
    void settimana;
    limiteOre = PASSO_ORE;
  });
  const richiestaDi = (id: string) => richieste.find((r) => r.turno.id === id || r.turnoCollega?.id === id);
  const daDecidere = $derived(richieste.filter((r) => r.stato === 'IN_ATTESA_APPROVAZIONE').length);
  const daCoprire = $derived(richieste.filter((r) => r.stato === 'IN_ATTESA_COLLEGA' && r.tipo === 'SOSTITUZIONE').length);

  const colonne = $derived<Colonna[]>(giorni.map((g) => ({ chiave: g, giorno: giornoBreve(g).l, numero: giornoBreve(g).n, oggi: g === oggi })));
  const blocchi = $derived<Blocco[]>(attivi.map((t) => {
    const r = richiestaDi(t.id);
    return { id: t.id, postazioneId: t.postazioneId, postazione: t.postazione, colonna: t.data, inizio: t.inizio, fine: t.fine, persona: t.persona, notifica: r ? cosaDaFare(r).toLowerCase() : undefined };
  }));
  const turnoAperto = $derived.by(() => {
    const a = aperto;
    return a && 'id' in a ? (attivi.find((t) => t.id === a.id) ?? null) : null;
  });
  const chiaveAperto = $derived(aperto ? ('id' in aperto ? aperto.id : `${aperto.nuovo.postazioneId}|${aperto.nuovo.data}`) : '');
  const postazioniGriglia = $derived.by(() => {
    // anche le postazioni disattivate che hanno ancora turni nella settimana
    const extra = new Map<string, Postazione>();
    for (const t of attivi) if (t.postazioneId != null && !postazioni.some((p) => p.id === t.postazioneId)) extra.set(t.postazioneId, { id: t.postazioneId, nome: t.postazione, mansione: t.mansione, impiantoId: t.impiantoId });
    return [...postazioni, ...extra.values()];
  });
  /** «Mar 1/12» sotto i 480 px: «Martedì 1 dicembre» non ci sta accanto a «Tutti / Scoperti» */
  const titoloBreve = (g: string) => { const d = dataAgenda(g); return d[0].toUpperCase() + d.slice(1); };
  const dove = (t: Turno) => {
    const p = postazioni.find((x) => x.id === t.postazioneId);
    return p ? `${gruppoDi(p).nome} · ${gruppoDi(p).etichetta}` : t.postazione;
  };

  /** Computer: griglia e pannello accanto; tablet (da 768 px): griglia a tutta larghezza e pannello come foglio; telefono: lista del giorno */
  const disp = $derived(disposizioneGriglia(schermo.media, schermo.larga));

  /** Il turno è stato assegnato, annullato o cambiato: il messaggio sta nel pannello, o dove resta l'occhio se il pannello si chiude */
  function fatto(testo: string, chiude = false) {
    msg = { dove: disp === 'lista' ? 'giorno' : disp === 'foglio' ? 'griglia' : chiude ? 'sistemare' : 'pannello', tipo: 'ok', testo };
    carica();
  }
  const segnala = (m: MessaggioPagina | null) => (msg = m);

  /** Per la vista per persona e la pianta: assegna (o toglie) con un gesto; da = il turno da cui si sposta la persona. */
  async function assegna(t: Turno, p: PersonaStaff | null, forza: boolean, da?: Turno): Promise<EsitoAssegna> {
    msg = null;
    // l'esito va nella card della vista da cui si assegna
    const dove = vista === 'pianta' ? 'pianta' : 'persona';
    if (senzaPostazione(t) || (da && senzaPostazione(da))) {
      msg = { dove, tipo: 'err', testo: `Non si può modificare: la postazione «${(senzaPostazione(t) ? t : da!).postazione}» è stata eliminata.` };
      return false;
    }
    const input = (x: Turno, personaId: string | null, f = false) => ({ postazioneId: x.postazioneId!, data: x.data, inizio: ora(x.inizio), fine: ora(x.fine), personaId, note: x.note, forza: f });
    try {
      if (da) await api.modificaTurno(da.id, input(da, null));
      try {
        await api.modificaTurno(t.id, input(t, p?.id ?? null, forza));
      } catch (e) {
        if (da && p) await api.modificaTurno(da.id, input(da, p.id, true)).catch(() => {});
        throw e;
      }
      carica();
      return true;
    } catch (e) {
      // l'accavallamento lo chiede la vista da cui si assegna, nella sua card
      if (eAvviso(e) && p) return { avviso: e.message };
      msg = { dove, tipo: 'err', testo: messaggioErrore(e) };
      return false;
    }
  }

  const aggiungiPostazione = async (g: Gruppo) => {
    const p0 = g.righe[0].postazione;
    if (!p0.mansioneId) return;
    try {
      await api.creaPostazione(p0.mansioneId, nomeNuovaPostazione(g), p0.spazioId ?? null, p0.soloSesso ?? null);
      postazioni = await api.postazioni();
      msg = { dove: 'griglia', tipo: 'ok', testo: `Aggiunta una postazione a ${g.nome}.` };
    } catch (e) {
      msg = { dove: 'griglia', tipo: 'err', testo: messaggioErrore(e) };
    }
  };

  // telefono
  const delGiornoTel = $derived(attivi.filter((t) => t.data === giornoTel && (!soloScoperti || !t.persona)));
  const eliminateTel = $derived(delGiornoTel.filter(senzaPostazione).sort((a, b) => a.inizio.localeCompare(b.inizio)));
  const gruppiTel = $derived(gruppi(postazioniGriglia).map((g) => ({ g, turni: delGiornoTel.filter((t) => g.righe.some((r) => r.postazione.id === t.postazioneId)).sort((a, b) => a.inizio.localeCompare(b.inizio)) })).filter((x) => x.turni.length));
</script>

{#snippet periodoBarra()}
  <Periodo bind:inizio={() => settimana, cambiaSettimana} passo="settimana" {oggi}
    sotto={disp !== 'lista' ? undefined : caricamento ? CARICO : sottoSettimana(attivi.length, oreTot, scoperti.length, schermo.telefono)} />
{/snippet}
{#snippet vistaBarra()}
  <SceltaVista opzioni={VISTE} bind:valore={() => vista, (v) => cambiaVista(v as Vista)} etichetta="Come vedere la settimana" preferenza="pianifica.vista" />
{/snippet}
{#snippet azioniBarra()}
  <MenuAltro voci={[{ testo: 'Genera un mese', icona: 'freccia', onclick: () => { location.hash = '#/modelli'; } }]} />
{/snippet}

<section class="page">
  <BarraPagina titolo="Pianificazione" periodo={periodoBarra} vista={disp !== 'lista' ? vistaBarra : undefined} azioni={disp !== 'lista' ? azioniBarra : undefined} />

  {#if disp !== 'lista'}
    <div class="riep">
      <div class="tile"><span class="lbl">Turni</span><span class="v">{caricamento ? CARICO : attivi.length}</span><span class="n">questa settimana</span></div>
      <div class="tile"><span class="lbl">Ore</span><span class="v">{caricamento ? CARICO : formatH(oreTot).replace(' h', '')}</span><span class="n">di lavoro questa settimana</span></div>
      <div class="tile"><span class="lbl">Persone</span><span class="v">{caricamento ? CARICO : perPersona.size}</span><span class="n">{anagrafica ? `in turno su ${personale.length} dello staff` : 'in turno'}</span></div>
      <button type="button" class="tile {tonoScoperti(scoperti.length, caricamento)}" disabled={caricamento || !scoperti.length}
        onclick={() => scoperti[0] && !salvando && (cambiaVista('postazione'), apriTurno({ id: scoperti[0].id }))}>
        <span class="lbl">Scoperti</span><span class="v">{caricamento ? CARICO : scoperti.length}</span><span class="n">{caricamento ? '' : scoperti.length ? 'da assegnare' : 'tutti i turni hanno qualcuno'}</span></button>
      {#if sessione.puo('APPROVAZIONI')}
        <a class="tile" class:t-warn={richieste.length} href="#/approva"><span class="lbl">Richieste in attesa</span><span class="v">{richiesteCaricate ? richieste.length : CARICO}</span>
          <span class="n">{!richiesteCaricate ? '' : richieste.length ? conteggioRichiesteAperte(daDecidere, daCoprire) : 'niente da decidere'}</span></a>
      {/if}
    </div>

    {#if messaggioIn(msg, 'pagina')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}

    {#if vista === 'postazione'}
      <div class="colonne-p">
        <div class="princ">
          {#if messaggioIn(msg, 'griglia')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}
          <GrigliaPostazioni {colonne} postazioni={postazioniGriglia} {blocchi} scelto={turnoAperto?.id ?? ''} {evidenzia} oreRiga caricamento={!anagrafica} etichetta="Turni della settimana per postazione"
            apri={(id) => apriTurno({ id })} nuovo={(postazioneId, data) => apriTurno({ nuovo: { postazioneId, data } })}
            nuovaPostazione={sessione.puo('ANAGRAFICHE_STAFF') ? aggiungiPostazione : undefined} />
        </div>
        {#if disp === 'lato'}
          <aside class="lato-p">
            {#if aperto && (turnoAperto || 'nuovo' in aperto)}
              {#key chiaveAperto}
                <PannelloLaterale titolo={titoloTurno(turnoAperto)} chiudi={() => (aperto = null)} ritorno={() => document.querySelector<HTMLElement>(`[data-blocco="${ultimoId}"]`)}>
                  <PannelloTurno bind:lavorando={salvando} turno={turnoAperto} nuovo={'nuovo' in aperto ? aperto.nuovo : undefined} {postazioni} {personale} turni={attivi}
                    richiesta={turnoAperto ? richiestaDi(turnoAperto.id) : undefined} {fatto} messaggio={msg} {segnala} chiudi={() => (aperto = null)} />
                </PannelloLaterale>
              {/key}
            {:else}
              {@render daSistemare()}
              {@render oreSettimana()}
            {/if}
          </aside>
        {/if}
      </div>
      {#if disp === 'foglio'}
        <div class="sotto-g">{@render daSistemare()}{@render oreSettimana()}</div>
      {/if}
    {:else if vista === 'persona'}
      <PerPersona {giorni} turni={attivi} {personale} {postazioni} assegna={(t, p, f) => assegna(t, p, f)} messaggio={msg} />
    {:else}
      <Pianta {giorni} turni={attivi} {personale} {postazioni} {assegna} messaggio={msg} {segnala} />
    {/if}
  {:else}
    {#if messaggioIn(msg, 'pagina')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}
    <SceltaGiorno {giorni} valore={giornoTel} scegli={cambiaGiorno} scoperti={(g) => attivi.filter((t) => t.data === g && !t.persona).length} conRichieste={(g) => attivi.some((t) => t.data === g && richiestaDi(t.id))} />
    <div class="testa-giorno">
      <span class="tg"><b>{schermo.stretta ? titoloBreve(giornoTel) : giornoTitolo(giornoTel)}</b>
        <span class="muted small">{caricamento ? CARICO : quanti(attivi.filter((t) => t.data === giornoTel).length, 'turno', 'turni')}{!caricamento && attivi.some((t) => t.data === giornoTel && !t.persona) ? ` · ${scoperto(attivi.filter((t) => t.data === giornoTel && !t.persona).length)}` : ''}</span></span>
      <div class="seg" style:--n="2" use:impila role="group" aria-label="Quali turni">
        <button type="button" aria-pressed={!soloScoperti} onclick={() => (soloScoperti = false)}>Tutti</button>
        <button type="button" aria-pressed={soloScoperti} onclick={() => (soloScoperti = true)}>Scoperti</button>
      </div>
    </div>
    {#if messaggioIn(msg, 'giorno')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}
    {#each gruppiTel as { g, turni: tt } (g.chiave)}
      <section class="gruppo-tel ar-{g.area}">
        <span class="nome-g"><i></i>{g.nome}</span>
        <div class="card elenco-tel">
          {#each tt as t (t.id)}
            <button type="button" class="rt" class:vuoto={!t.persona} onclick={() => apriTurno({ id: t.id })}>
              <span class="o m">{ora(t.inizio)}–{ora(t.fine)}</span>
              <span class="t"><b>{t.persona?.nome ?? 'Scoperto'}</b><span>{dove(t)}{richiestaDi(t.id) ? ` · ${cosaDaFare(richiestaDi(t.id)!).toLowerCase()}` : ''}</span></span>
              <Icona nome="dx" class="chev" />
            </button>
          {/each}
        </div>
      </section>
    {/each}
    {#if eliminateTel.length}
      <section class="gruppo-tel eliminate">
        <span class="nome-g"><i></i>Postazioni eliminate</span>
        <div class="card elenco-tel">
          {#each eliminateTel as t (t.id)}
            <button type="button" class="rt" class:vuoto={!t.persona} onclick={() => apriTurno({ id: t.id })}>
              <span class="o m">{ora(t.inizio)}–{ora(t.fine)}</span>
              <span class="t"><b>{t.persona?.nome ?? 'Scoperto'}</b><span class="sub-e"><span class="nm">{t.postazione}</span><span class="tag t-soft">eliminata</span></span></span>
              <Icona nome="dx" class="chev" />
            </button>
          {/each}
        </div>
      </section>
    {/if}
    {#if !gruppiTel.length && !eliminateTel.length}
      <div class="card"><StatoVuoto testo={soloScoperti ? 'Nessun turno scoperto.' : 'Nessun turno in questo giorno.'} caricamento={caricamento} /></div>
    {/if}
    <button type="button" class="btn btn-secondary" disabled={!postazioni.length} onclick={() => apriTurno({ nuovo: { postazioneId: postazioni[0].id, data: giornoTel } })}><Icona nome="piu" />Nuovo turno…</button>
    <div class="card voci altre">
      <a class="voce" href="#/modelli"><span class="voce-txt"><span class="voce-nome">Settimana tipo e genera un mese</span></span><Icona nome="dx" class="chev" /></a>
      <a class="voce" href="#/postazioni"><span class="voce-txt"><span class="voce-nome">Mansioni e postazioni</span></span><Icona nome="dx" class="chev" /></a>
    </div>
  {/if}
</section>

{#snippet daSistemare()}
  <section class="card pann">
    <h2 class="titolo-card">Da sistemare</h2>
    {#if messaggioIn(msg, 'sistemare')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}
    {#each scoperti as t (t.id)}
      <div class="voce-s ar-{areaDi(t.postazione)}"><i class="quadro"></i>
        <span class="t"><b class="m nowrap">{dataAgenda(t.data)} · {ora(t.inizio)}–{ora(t.fine)}</b><span>{dove(t)}</span></span>
        <button type="button" class="btn btn-secondary btn-sm" aria-label={`Assegna il turno di ${dataAgenda(t.data)}, ${dove(t)}`} onclick={() => apriTurno({ id: t.id })}>Assegna</button></div>
    {/each}
    {#each richieste as r (r.id)}
      <div class="voce-s"><i class="pallino-w"></i>
        <span class="t"><b>{cosaDaFare(r)}</b><span>{dataAgenda(r.turno.data)} · {r.richiedente.nome}{#if r.tipo === 'CAMBIO_ORARIO'}, <span class="nowrap">{ora(r.turno.inizio)}–{ora(r.turno.fine)} → {ora(r.nuovoInizio!)}–{ora(r.nuovoFine!)}</span>{/if}</span></span>
        <a class="btn btn-secondary btn-sm" href={`#/approva/${r.id}`} aria-label={`Apri la richiesta: ${cosaDaFare(r)}, ${dataAgenda(r.turno.data)}`}><Icona nome="freccia" />Apri</a></div>
    {/each}
    {#each sottoOre as x (x.p.id)}
      <div class="voce-s ar-{areaDi(x.p.nome)}"><i class="quadro"></i>
        <span class="t"><b>{formatH(x.ore)} su {formatH(x.p.oreSettimanali!)}</b><span>{gruppoDi(x.p).nome} · {gruppoDi(x.p).etichetta}: mancano {formatH(x.p.oreSettimanali! - x.ore)}</span></span></div>
    {/each}
    {#if !scoperti.length && !richieste.length && !sottoOre.length}<StatoVuoto testo="Niente da sistemare." caricamento={caricamento} />{/if}
  </section>
{/snippet}
{#snippet oreSettimana()}
  {#if perPersona.size}
    <section class="card pann">
      <span class="intesta"><h2 class="titolo-card nowrap">Ore della settimana</h2><Fumetto tema="le ore della settimana">Tocca una persona per evidenziare i suoi turni nella griglia.</Fumetto></span>
      {#if perPersona.size > 15}
        <input class="inp cerca-ore" type="search" bind:value={cercaOre} placeholder="Cerca una persona" aria-label="Cerca nelle ore della settimana" />
      {/if}
      <div class="persone-o">
        {#each oreVisibili as [id, r] (id)}
          <button type="button" aria-pressed={evidenzia === id} onclick={() => (evidenzia = evidenzia === id ? '' : id)}>
            <span class="n">{r.nome}</span><span class="barra-o"><i style="width: {Math.min(100, (r.ore / maxOre) * 100)}%"></i></span><span class="m">{formatH(r.ore)}</span></button>
        {:else}
          <StatoVuoto testo="Nessuna persona trovata." />
        {/each}
      </div>
      {#if oreFiltrate.length > oreVisibili.length}
        <button type="button" class="btn btn-quieto btn-sm altri-ore" onclick={() => (limiteOre += PASSO_ORE)}>Mostra altri</button>
      {/if}
    </section>
  {/if}
{/snippet}

{#if disp !== 'lato' && aperto && (turnoAperto || 'nuovo' in aperto)}
  <Foglio titolo={titoloTurno(turnoAperto)} chiudi={chiudiTurno} troncaTitolo>
    {#key chiaveAperto}
      <PannelloTurno bind:lavorando={salvando} sceltaPostazione={disp === 'lista' && 'nuovo' in aperto} turno={turnoAperto} nuovo={'nuovo' in aperto ? aperto.nuovo : undefined} {postazioni} {personale} turni={attivi}
        richiesta={turnoAperto ? richiestaDi(turnoAperto.id) : undefined} fatto={(m) => { fatto(m); chiudiTurno(); }} messaggio={msg} {segnala} chiudi={chiudiTurno} />
    {/key}
  </Foglio>
{/if}

<style>
  button.tile:disabled { cursor: default; }
  /* tablet: «Da sistemare» e «Ore della settimana» sotto la griglia, una accanto all'altra se c'è posto */
  .sotto-g { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: var(--space-16); align-items: start; }
  .voce-s a.btn { text-decoration: none; }
  .intesta { display: flex; align-items: center; gap: var(--space-4); }
  .voce-s { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-10) 0; border-top: 1px solid var(--line-soft); font-size: var(--text-md); }
  .pann > .voce-s:nth-child(2) { border-top: none; }
  .voce-s .t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .voce-s .t b { font-size: var(--text-sm); }
  .voce-s .t span { font-size: var(--text-xs); color: var(--muted); }
  .quadro { width: 10px; height: 10px; border-radius: 3px; background: var(--a); flex-shrink: 0; }
  .pallino-w { width: 9px; height: 9px; border-radius: 50%; background: var(--warn); flex-shrink: 0; }
  .persone-o { display: flex; flex-direction: column; gap: 2px; }
  .cerca-ore { margin-top: var(--space-6); }
  .altri-ore { align-self: center; margin-top: var(--space-4); }
  .persone-o button { display: grid; grid-template-columns: minmax(0, 1fr) 80px 52px; gap: var(--space-10); align-items: center; padding: var(--space-6) var(--space-8); border: none;
    border-radius: var(--radius-xs); background: none; font: inherit; font-size: var(--text-sm); color: var(--ink); text-align: left; cursor: pointer; }
  .persone-o button[aria-pressed='true'] { background: var(--cloro-soft); color: var(--cloro-ink); }
  .persone-o .n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .persone-o .barra-o { height: 8px; border-radius: 4px; background: var(--surface-sunken); overflow: hidden; }
  .persone-o .barra-o i { display: block; height: 100%; background: var(--cloro); }
  .persone-o .m { text-align: right; white-space: nowrap; }
  /* telefono */
  .testa-giorno { display: flex; align-items: center; gap: var(--space-8); }
  .testa-giorno :global(.seg button) { min-height: 44px; }
  .tg { display: flex; flex-direction: column; flex: 1; line-height: 1.25; }
  .tg b { font-family: var(--font-display); font-size: var(--text-xl); font-weight: 800; }
  .gruppo-tel { display: flex; flex-direction: column; gap: var(--space-6); }
  .nome-g { display: flex; align-items: center; gap: var(--space-8); font-size: var(--text-xs); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--a-fg); }
  .nome-g i { width: 10px; height: 10px; border-radius: 3px; background: var(--a); }
  .elenco-tel { padding: 0; overflow: hidden; }
  .rt { display: flex; align-items: center; gap: var(--space-12); padding: 11px var(--space-14); border: none; border-top: 1px solid var(--line-soft); background: var(--surface); width: 100%;
    font: inherit; color: var(--ink); text-align: left; cursor: pointer; }
  .rt:first-child { border-top: none; }
  .rt .o { font-size: var(--text-sm); width: 92px; flex-shrink: 0; }
  .rt .t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .rt .t b { font-size: var(--text-md); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rt .t span { font-size: var(--text-xs); color: var(--muted); }
  .rt .t .sub-e { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .sub-e .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rt .t .sub-e .tag { flex-shrink: 0; color: var(--cloro-ink); }
  .gruppo-tel.eliminate .nome-g { color: var(--muted); }
  .gruppo-tel.eliminate .nome-g i { background: var(--line-dashed); }
  .rt.vuoto { background: var(--ferma-bg); box-shadow: inset 4px 0 0 var(--ferma); }
  .rt.vuoto b { color: var(--ferma-fg); }
  .altre { margin-top: var(--space-8); }
</style>
