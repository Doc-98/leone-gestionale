<script lang="ts">
  import { untrack } from 'svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import Periodo from '../components/Periodo.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import Conferma from '../components/Conferma.svelte';
  import Azione from '../components/Azione.svelte';
  import Foglio from '../components/Foglio.svelte';
  import GrigliaPostazioni, { type Blocco, type Colonna } from '../components/GrigliaPostazioni.svelte';
  import { api, messaggioErrore, type Evento, type Modello, type PersonaStaff, type Postazione, type RigaModello, type Turno } from '../lib/api';
  import { GIORNI_BREVI, GIORNI_ESTESI, iso, meseIso, nomeMese, ora, oreTra, spostaMese } from '../lib/date';
  import { ammessa, anteprima, formatH, gruppoDi, nomeNuovaPostazione, testoRiservata, type Gruppo } from '../lib/gestione';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { quanti } from '../lib/plurali';
  import { sessione } from '../lib/sessione.svelte';
  import { schermo } from '../lib/schermo.svelte';

  let modelli = $state<Modello[]>([]);
  let postazioni = $state<Postazione[]>([]);
  let personale = $state<PersonaStaff[]>([]);
  let sceltoId = $state('');
  let caricamento = $state(true);
  /**
   * Un solo messaggio per pagina, nella card dove si è agito; il più recente toglie il precedente. `dove`: «pagina»,
   * «griglia» (la settimana tipo scelta), «nuovo», «riga» e «genera» (i pannelli e i fogli: l'errore resta lì).
   */
  let msg = $state<MessaggioPagina | null>(null);
  /** «Genera un mese» è riuscito: sotto l'esito compare «Apri la pianificazione» */
  let generato = $state(false);
  let lavoro = $state(false);

  // pannelli: una nuova settimana tipo, o una riga (esistente o nuova), altrimenti «Genera un mese»
  let nuovo = $state(false);
  let bozza = $state('');
  let partenza = $state<'copia' | 'vuota'>('copia');
  let rinomina = $state(false);
  let riga = $state<{ id: string | null; postazioneId: string; giorno: number } | null>(null);
  let fInizio = $state('');
  let fFine = $state('');
  let fPersona = $state('');
  let fGiorni = $state<number[]>([]);
  let generaTel = $state(false);

  Promise.all([api.modelli(), api.postazioni(), api.personale()])
    .then(([m, p, s]) => {
      modelli = m;
      postazioni = p;
      personale = s;
      sceltoId = m[0]?.id ?? '';
    })
    .catch((e) => (msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e) }))
    .finally(() => (caricamento = false));

  const scelto = $derived(modelli.find((m) => m.id === sceltoId) ?? null);
  const COLONNE: Colonna[] = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ chiave: String(n), giorno: GIORNI_BREVI[n] }));
  const blocchi = $derived<Blocco[]>(scelto?.righe.map((r) => ({
    id: r.id, postazioneId: r.postazioneId, colonna: String(r.giornoSettimana), inizio: r.inizio, fine: r.fine, persona: r.persona,
  })) ?? []);
  const oreSett = $derived(scelto?.righe.reduce((s, r) => s + oreTra(r.inizio, r.fine), 0) ?? 0);
  const senzaNessuno = $derived(scelto?.righe.filter((r) => !r.persona).length ?? 0);
  const rigaAperta = $derived(riga?.id ? scelto?.righe.find((r) => r.id === riga!.id) : undefined);
  const postazioneRiga = $derived(postazioni.find((p) => p.id === riga?.postazioneId));
  const adatti = $derived(personale.filter((p) => ammessa(postazioneRiga, p)));

  function aggiornato(m: Modello, testo = '') {
    modelli = modelli.some((x) => x.id === m.id) ? modelli.map((x) => (x.id === m.id ? m : x)) : [...modelli, m];
    sceltoId = m.id;
    msg = testo ? { dove: 'griglia', tipo: 'ok', testo } : null;
  }

  const unico = (base: string) => {
    let n = base, k = 2;
    while (modelli.some((m) => m.nome === n)) n = `${base} ${k++}`;
    return n;
  };

  /** `dove`: la card dove si agisce, per l'errore */
  async function esegui(f: () => Promise<void>, dove = 'griglia') {
    msg = null;
    lavoro = true;
    try {
      await f();
    } catch (e) {
      msg = { dove, tipo: 'err', testo: messaggioErrore(e) };
    } finally {
      lavoro = false;
    }
  }

  // ── Settimane tipo ──
  function scegli(id: string) {
    sceltoId = id;
    riga = null;
    rinomina = false;
    msg = null;
  }

  const impianto = () => scelto?.impiantoId ?? postazioni[0]?.impiantoId ?? '';
  // la validità resta nel modello ma la pagina non la usa: le settimane tipo nuove valgono sempre
  const SEMPRE = '2000-01-01';

  const crea = () => esegui(async () => {
    const copia = partenza === 'copia' && scelto;
    const m = await api.creaModello({ impiantoId: impianto(), nome: unico(bozza.trim() || 'Nuova settimana tipo'),
      validoDal: copia ? scelto.validoDal : SEMPRE, validoAl: copia ? scelto.validoAl : null, copiaDa: copia ? scelto.id : null });
    aggiornato(m, `Settimana tipo «${m.nome}» creata.`);
    nuovo = false;
  }, 'nuovo');

  const duplica = () => esegui(async () => {
    if (!scelto) return;
    const m = await api.creaModello({ impiantoId: scelto.impiantoId, nome: unico(`Copia di ${scelto.nome}`), validoDal: scelto.validoDal, validoAl: scelto.validoAl, copiaDa: scelto.id });
    aggiornato(m, `Creata «${m.nome}».`);
  });

  const salvaNome = () => esegui(async () => {
    if (!scelto || !bozza.trim()) return;
    aggiornato(await api.modificaModello(scelto.id, { impiantoId: scelto.impiantoId, nome: bozza.trim(), validoDal: scelto.validoDal, validoAl: scelto.validoAl }), 'Nome cambiato.');
    rinomina = false;
  });

  const elimina = () => esegui(async () => {
    if (!scelto) return;
    await api.eliminaModello(scelto.id);
    const nome = scelto.nome;
    modelli = modelli.filter((m) => m.id !== scelto.id);
    sceltoId = modelli[0]?.id ?? '';
    msg = { dove: 'griglia', tipo: 'ok', testo: `«${nome}» eliminata.` };
  });

  // ── Righe ──
  function apriRiga(r: RigaModello | null, postazioneId: string, giorno: number) {
    nuovo = false;
    msg = null;
    riga = { id: r?.id ?? null, postazioneId, giorno };
    const simile = r ?? scelto?.righe.find((x) => x.postazioneId === postazioneId);
    fInizio = ora(r?.inizio ?? simile?.inizio ?? '16:00');
    fFine = ora(r?.fine ?? simile?.fine ?? '19:00');
    fPersona = r?.persona?.id ?? '';
    // i giorni in cui la stessa postazione ha lo stesso orario: la riga «si ripete»
    fGiorni = r ? (scelto?.righe.filter((x) => x.postazioneId === postazioneId && x.inizio === r.inizio).map((x) => x.giornoSettimana) ?? [giorno]) : [giorno];
  }

  const gemelle = () => (rigaAperta ? scelto?.righe.filter((x) => x.postazioneId === rigaAperta.postazioneId && x.inizio === rigaAperta.inizio) ?? [] : []);

  const salvaRiga = () => esegui(async () => {
    if (!scelto || !riga) return;
    if (!fGiorni.length) return void (msg = { dove: 'riga', tipo: 'err', testo: 'Scegli almeno un giorno.' });
    const base = { postazioneId: riga.postazioneId, inizio: fInizio, fine: fFine, personaId: fPersona || null };
    let m = scelto;
    const esistenti = riga.id ? gemelle() : [];
    try {
      for (const g of [1, 2, 3, 4, 5, 6, 7]) {
        const r = esistenti.find((x) => x.giornoSettimana === g);
        if (fGiorni.includes(g)) m = r ? await api.modificaRiga(m.id, r.id, { ...base, giornoSettimana: g }) : await api.aggiungiRiga(m.id, { ...base, giornoSettimana: g });
        else if (r) m = await api.togliRiga(m.id, r.id);
      }
    } catch (e) {
      // una parte dei giorni può essere già salvata: si ricarica la settimana tipo com'è ora
      modelli = await api.modelli();
      throw e;
    }
    aggiornato(m, 'Settimana tipo aggiornata: vale dai prossimi mesi che generi.');
    riga = null;
  }, 'riga');

  const togliRiga = () => esegui(async () => {
    if (!scelto || !riga?.id) return;
    aggiornato(await api.togliRiga(scelto.id, riga.id), 'Turno eliminato dalla settimana tipo.');
    riga = null;
  }, 'riga');

  const aggiungiPostazione = (g: Gruppo) => esegui(async () => {
    const p0 = g.righe[0].postazione;
    if (!p0.mansioneId) return;
    await api.creaPostazione(p0.mansioneId, nomeNuovaPostazione(g), p0.spazioId ?? null, p0.soloSesso ?? null);
    postazioni = await api.postazioni();
    msg = { dove: 'griglia', tipo: 'ok', testo: `Aggiunta una postazione a ${g.nome}.` };
  });

  // ── Genera un mese ──
  let mese = $state(spostaMese(meseIso(new Date()), 1));
  let chiusure = $state<Evento[]>([]);
  let esistenti = $state<Turno[]>([]);
  const giorniMese = $derived.by(() => {
    const [y, m] = mese.split('-').map(Number);
    return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => iso(new Date(y, m - 1, i + 1)));
  });
  $effect(() => {
    const g = giorniMese;
    generato = false;
    untrack(() => { if (msg?.dove === 'genera') msg = null; }); // cambiando mese l'esito del mese di prima non c'entra più
    api.chiusure(g[0], g.at(-1)!).then((c) => (chiusure = c.chiusure)).catch(() => (chiusure = []));
    api.turniTutti(g[0], g.at(-1)!).then((t) => (esistenti = t.filter((x) => x.stato === 'PIANIFICATO'))).catch(() => (esistenti = []));
  });
  const prev = $derived(anteprima(scelto?.righe ?? [], giorniMese, chiusure, esistenti));
  const vuoteMese = $derived((new Date(`${giorniMese[0]}T12:00:00`).getDay() + 6) % 7);

  const genera = () => esegui(async () => {
    if (!scelto) return;
    const e = await api.generaMese(scelto.id, mese);
    const esito = `Fatto: ${quanti(e.creati + e.scoperti, 'turno creato', 'turni creati')}${e.scoperti ? `, ${quanti(e.scoperti, 'scoperto', 'scoperti')}` : ''}.`;
    // l'esito e gli avvisi della generazione sono un solo messaggio: ok se non c'è altro, avviso (con l'esito in prima riga) se c'è
    msg = { dove: 'genera', tipo: e.avvisi.length ? 'avviso' : 'ok', testo: [esito, ...e.avvisi].join('\n') };
    generato = true;
    // l'anteprima si aggiorna, ma se non ci riesce l'esito della generazione resta com'è
    esistenti = await api.turniTutti(giorniMese[0], giorniMese.at(-1)!).then((t) => t.filter((x) => x.stato === 'PIANIFICATO'), () => esistenti);
  }, 'genera');
</script>

{#snippet sceltaBarra()}
  <span class="scelta-m">
    <select class="inp tendina-m" aria-label="Quale settimana tipo" value={sceltoId} disabled={!modelli.length} onchange={(e) => scegli(e.currentTarget.value)}>
      {#each modelli as m (m.id)}<option value={m.id}>{m.nome}</option>{/each}
    </select>
    {#if scelto}
      <span class="gruppo-azioni">
        <Azione cornice icona="matita" etichetta={`Rinomina «${scelto.nome}»`} onclick={() => ((rinomina = true), (bozza = scelto.nome))} />
        <Azione cornice icona="copia" etichetta={`Duplica «${scelto.nome}»`} disabled={lavoro} onclick={duplica} />
        {#if modelli.length > 1}<Azione cornice icona="cestino" tono="danger" conferma="Elimina?" etichetta={`Elimina «${scelto.nome}»`} disabled={lavoro} onclick={elimina} />{/if}
      </span>
    {/if}
  </span>
{/snippet}
{#snippet nuovaBarra()}
  <button type="button" class="btn btn-secondary btn-sm" onclick={() => ((nuovo = true), (riga = null), (bozza = ''), (partenza = scelto ? 'copia' : 'vuota'), (msg = null))}><Icona nome="piu" />Nuova settimana tipo…</button>
{/snippet}

<section class="page">
  <BarraPagina titolo="Settimana tipo" vista={sceltaBarra} azioni={nuovaBarra} />

  {#if rinomina && scelto}
    <div class="barra">
      <label class="sr" for="nome-preset">Nome della settimana tipo</label>
      <input id="nome-preset" class="inp nome-in" bind:value={bozza} onkeydown={(e) => e.key === 'Enter' && salvaNome()} />
      <button class="mini-btn pieno" type="button" disabled={lavoro} onclick={salvaNome}>Salva il nome</button>
      <button class="mini-btn" type="button" onclick={() => (rinomina = false)}>Annulla</button>
    </div>
  {/if}

  {#if messaggioIn(msg, 'pagina')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} />{/if}

  {#if scelto}
    <div class="colonne-p">
      <div class="princ">
        {#if messaggioIn(msg, 'griglia')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} />{/if}
        <span class="muted small">{quanti(scelto.righe.length, 'turno', 'turni')} · {formatH(oreSett)} a settimana · {senzaNessuno} senza nessuno · tocca un turno per cambiarlo, o il «+» in una casella vuota per aggiungerne uno. Una postazione è una persona alla volta: se serve qualcuno in più, aggiungi una postazione. Chi è indicato qui viene messo nei turni generati; «scoperto» resta da assegnare.</span>
        {#if schermo.larga}
          <GrigliaPostazioni colonne={COLONNE} {postazioni} {blocchi} scelto={riga?.id ?? ''} etichetta="Settimana tipo per postazione"
            apri={(id) => { const r = scelto.righe.find((x) => x.id === id); if (r) apriRiga(r, r.postazioneId, r.giornoSettimana); }}
            nuovo={(p, c) => apriRiga(null, p, Number(c))}
            nuovaPostazione={sessione.puo('ANAGRAFICHE_STAFF') ? aggiungiPostazione : undefined} />
        {:else}
          <button class="btn btn-secondary" type="button" onclick={() => (generaTel = true)}>Genera un mese…</button>
          {#each [1, 2, 3, 4, 5, 6, 7] as g (g)}
            {@const delGiorno = scelto.righe.filter((r) => r.giornoSettimana === g).sort((a, b) => a.inizio.localeCompare(b.inizio))}
            <div class="giorno">
              <div class="intesta"><h2 class="lbl grow">{GIORNI_ESTESI[g]}</h2>
                <Azione icona="piu" tono="cloro" etichetta={`Aggiungi un turno di ${GIORNI_ESTESI[g]}`} onclick={() => postazioni[0] && apriRiga(null, postazioni[0].id, g)} /></div>
              {#each delGiorno as r (r.id)}
                {@const p = postazioni.find((x) => x.id === r.postazioneId)}
                <button class="card riga-tel" class:scoperta={!r.persona} onclick={() => apriRiga(r, r.postazioneId, g)}>
                  <span class="m">{ora(r.inizio)}–{ora(r.fine)}</span>
                  <span class="dove"><b>{r.persona?.nome ?? 'Scoperto'}</b><span class="muted small">{p ? `${gruppoDi(p).nome} · ${gruppoDi(p).etichetta}` : r.postazione}</span></span>
                </button>
              {:else}
                <div class="card"><StatoVuoto testo="Nessun turno." /></div>
              {/each}
            </div>
          {/each}
        {/if}
      </div>

      {#if schermo.larga}
        <aside class="lato-p">
          {#if nuovo}
            <section class="card pann">{@render pannelloNuovo()}</section>
          {:else if riga}
            <section class="card pann">{@render pannelloRiga()}</section>
          {:else}
            <section class="card pann">{@render pannelloGenera()}</section>
          {/if}
        </aside>
      {/if}
    </div>
  {:else if !caricamento}
    {#if nuovo && !schermo.larga}{:else if nuovo}
      <section class="card pann solo">{@render pannelloNuovo()}</section>
    {:else}
      <div class="card"><StatoVuoto testo="Nessuna settimana tipo." spiega={{ tema: 'la settimana tipo', testo: 'Creane una per generare i turni del mese.' }} /></div>
    {/if}
  {/if}
</section>

{#snippet chiudi(f: () => void)}
  <button class="x-btn" type="button" aria-label="Chiudi" onclick={f}><Icona nome="chiudi" /></button>
{/snippet}

{#snippet pannelloNuovo()}
  {#if schermo.larga}<span class="intesta"><span class="lbl grow">Nuova settimana tipo</span>{@render chiudi(() => (nuovo = false))}</span>{/if}
  {#if messaggioIn(msg, 'nuovo')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} />{/if}
  <label class="field"><span class="lbl">Nome</span><input class="inp" placeholder="Es. Estate, Vacanze di Natale" bind:value={bozza} /></label>
  {#if scelto}
    <div class="field"><span class="lbl">Parti da</span>
      <div class="cand" role="group" aria-label="Da cosa partire">
        <button type="button" aria-pressed={partenza === 'copia'} onclick={() => (partenza = 'copia')}><span class="n">Una copia di «{scelto.nome}»</span><span class="s muted">poi cambi solo quello che serve</span></button>
        <button type="button" aria-pressed={partenza === 'vuota'} onclick={() => (partenza = 'vuota')}><span class="n">Vuota</span><span class="s muted">aggiungi i turni da zero</span></button>
      </div>
    </div>
  {/if}
  <span class="muted small">Puoi averne quante ne servono, cambiarle e rinominarle quando vuoi.</span>
  <button class="btn btn-primary" type="button" disabled={lavoro || !impianto()} onclick={crea}>Crea la settimana tipo</button>
{/snippet}

{#snippet pannelloRiga()}
  {#if schermo.larga}<span class="intesta"><span class="lbl grow">{riga?.id ? 'Turno della settimana tipo' : 'Nuovo turno della settimana tipo'}</span>{@render chiudi(() => (riga = null))}</span>{/if}
  {#if riga && !riga.id && !schermo.larga}
    <label class="field"><span class="lbl">Postazione</span>
      <select class="inp" bind:value={riga.postazioneId}>{#each postazioni as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}</select>
    </label>
  {:else if postazioneRiga}
    {@const gr = gruppoDi(postazioneRiga)}
    <h2>{gr.nome} · {gr.etichetta}</h2>
  {/if}
  {#if messaggioIn(msg, 'riga')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} />{/if}
  <div class="due">
    <label class="field"><span class="lbl">Inizio</span><input class="inp" type="time" bind:value={fInizio} /></label>
    <label class="field"><span class="lbl">Fine</span><input class="inp" type="time" bind:value={fFine} /></label>
  </div>
  <div class="field"><span class="lbl">Si ripete</span>
    <div class="giorni-r" role="group" aria-label="Giorni">
      {#each [1, 2, 3, 4, 5, 6, 7] as g (g)}
        <button type="button" aria-pressed={fGiorni.includes(g)} aria-label={GIORNI_ESTESI[g]}
          onclick={() => (fGiorni = fGiorni.includes(g) ? fGiorni.filter((x) => x !== g) : [...fGiorni, g])}>{GIORNI_BREVI[g][0].toUpperCase()}</button>
      {/each}
    </div>
  </div>
  <label class="field"><span class="lbl">Di solito lo fa</span>
    <select class="inp" bind:value={fPersona}>
      <option value="">Scoperto (da assegnare)</option>
      {#each adatti as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}
    </select>
  </label>
  <span class="muted small">{testoRiservata(postazioneRiga)}Cambia la settimana tipo, non i turni già creati: vale dai prossimi mesi che generi.</span>
  <div class="azioni-r">
    <button class="btn btn-primary grow" type="button" disabled={lavoro} onclick={salvaRiga}>Salva il turno</button>
    {#if riga?.id}<Conferma class="btn btn-danger" disabled={lavoro} domanda="Elimina?" onclick={togliRiga}>Elimina il turno</Conferma>{/if}
  </div>
{/snippet}

{#snippet pannelloGenera()}
  {#if schermo.larga}<h2>Genera un mese</h2>{/if}
  <span class="muted small">Crea i turni del mese da «{scelto?.nome}». Si può rilanciare: i turni che ci sono già non si duplicano.</span>
  <Periodo bind:inizio={() => `${mese}-01`, (v) => (mese = v.slice(0, 7))} passo="mese" />
  <div class="cal">
    {#each ['L', 'M', 'M', 'G', 'V', 'S', 'D'] as l, i (i)}<span class="l" aria-hidden="true">{l}</span>{/each}
    {#each { length: vuoteMese } as _, i (i)}<span></span>{/each}
    {#each prev.giorni as d (d.giorno)}
      <span class="g {d.stato}" title={d.titolo || undefined}><b>{Number(d.giorno.slice(8))}</b><span>{d.stato === 'chiuso' ? 'chiuso' : d.stato === 'gia' ? 'fatto' : d.nuovi}</span></span>
    {/each}
  </div>
  <span class="legenda-g">
    <span><i class="crea"></i>turni da creare</span><span><i class="chiuso"></i>chiuso</span><span><i class="ridotto"></i>chiude prima</span><span><i class="gia"></i>già generato</span>
  </span>
  <span class="small">Le chiusure vengono dal calendario della stagione.{' '}{#if sessione.puo('IMPOSTAZIONI', 'PIANO_MODIFICA')}<a href="#/calendario" class="forte">Modifica il calendario →</a>{/if}</span>
  <div class="conto">
    <span><b>{prev.nuovi}</b> {prev.nuovi === 1 ? 'turno nuovo' : 'turni nuovi'} · {formatH(prev.ore)}</span>
    {#if prev.scoperti}<span class="warn"><b>{prev.scoperti}</b> resteranno scoperti</span>{/if}
    <span class="muted">{prev.chiusure.length ? `Saltati dal calendario: ${prev.chiusure.join(', ')}.` : 'Nessuna chiusura in questo mese.'}</span>
  </div>
  {#if messaggioIn(msg, 'genera')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} righeNormali={msg!.tipo === 'avviso' ? 1 : 0} />{/if}
  {#if generato}<a class="btn btn-secondary btn-sm sx" href="#/pianifica"><Icona nome="freccia" />Apri la pianificazione</a>{/if}
  <button class="btn btn-primary" type="button" disabled={lavoro || !prev.nuovi} onclick={genera}>{prev.nuovi ? `Genera ${quanti(prev.nuovi, 'turno', 'turni')}` : 'Niente da generare'}</button>
{/snippet}

{#if !schermo.larga}
  {#if nuovo}<Foglio titolo="Nuova settimana tipo" chiudi={() => (nuovo = false)}>{@render pannelloNuovo()}</Foglio>
  {:else if riga}<Foglio titolo={riga.id ? 'Turno della settimana tipo' : 'Nuovo turno'} chiudi={() => (riga = null)}>{@render pannelloRiga()}</Foglio>
  {:else if generaTel}<Foglio titolo="Genera un mese" chiudi={() => (generaTel = false)}>{@render pannelloGenera()}</Foglio>{/if}
{/if}

<style>
  .barra { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .scelta-m { display: inline-flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: var(--space-8); max-width: 100%; }
  /* larghezza fissa: un nome lungo si taglia nella tendina e non allarga la pagina; sul telefono le icone scendono sotto, a destra */
  .tendina-m { flex: 0 1 auto; width: 11rem; min-width: 0; height: 44px; appearance: auto; }
  .scelta-m :global(.gruppo-azioni) { flex: 0 0 auto; }
  .nome-in { width: 280px; height: 40px; }
  .mini-btn.pieno { height: 40px; }
  .intesta { display: flex; align-items: center; gap: var(--space-8); }
  .solo { max-width: 420px; }
  .cand { display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: var(--radius-md); overflow: hidden; }
  .cand button { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; min-height: 48px; padding: var(--space-8) var(--space-12); border: none; border-top: 1px solid var(--line-soft);
    background: var(--surface); font: inherit; font-size: var(--text-md); color: var(--ink); text-align: left; cursor: pointer; }
  .cand button:first-child { border-top: none; }
  .cand button[aria-pressed='true'] { background: var(--cloro-soft); box-shadow: inset 3px 0 0 var(--cloro); }
  .cand .s { font-size: var(--text-xs); }
  .giorni-r { display: flex; gap: var(--space-4); }
  .giorni-r button { position: relative; flex: 1 1 0; max-width: 40px; aspect-ratio: 1; padding: 0; border-radius: 50%; border: 1px solid var(--line); background: var(--surface); font: inherit; font-size: var(--text-xs);
    font-weight: 700; color: var(--ink); cursor: pointer; }
  .giorni-r button[aria-pressed='true'] { background: var(--cloro); border-color: var(--cloro); color: var(--on-cloro); }
  .azioni-r { display: flex; gap: var(--space-8); }
  .cal { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; }
  .cal .l { font-size: 11px; font-weight: 700; color: var(--muted); text-align: center; padding-bottom: 2px; }
  .cal .g { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 5px 0; border-radius: 8px; background: var(--cloro-soft); color: var(--cloro-ink); }
  .cal .g b { font-size: var(--text-sm); }
  .cal .g span { font-size: 10px; font-family: var(--font-mono); }
  .cal .g.chiuso { background: var(--ferma-bg); color: var(--ferma-fg); }
  .cal .g.ridotto { background: var(--warn-bg); color: var(--warn); }
  .cal .g.gia { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); color: var(--ink); }
  .legenda-g { display: flex; flex-wrap: wrap; gap: var(--space-6) var(--space-14); font-size: var(--text-xs); color: var(--muted); }
  .legenda-g span { display: inline-flex; align-items: center; gap: 5px; }
  .legenda-g i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
  .legenda-g i.crea { background: var(--cloro-soft); } .legenda-g i.chiuso { background: var(--ferma-bg); } .legenda-g i.ridotto { background: var(--warn-bg); }
  .legenda-g i.gia { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); }
  .forte { font-weight: 700; }
  .conto { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-12) var(--space-14); border-radius: var(--radius-md); background: var(--carta); font-size: var(--text-md); }
  .conto .warn { color: var(--warn); }
  .giorno { display: flex; flex-direction: column; gap: var(--space-6); }
  .giorno h2 { margin: var(--space-6) 0 0; }
  .riga-tel { display: flex; align-items: center; gap: var(--space-12); padding: var(--space-10) var(--space-14); min-height: 56px; width: 100%; text-align: left; color: var(--ink); font: inherit; cursor: pointer; }
  .riga-tel > .m { flex: 0 0 auto; width: 104px; white-space: nowrap; }
  .riga-tel .dove { display: flex; flex-direction: column; min-width: 0; }
  .riga-tel.scoperta { border-color: var(--ferma); background: var(--ferma-bg); }
  .riga-tel.scoperta b { color: var(--ferma-fg); }
</style>
