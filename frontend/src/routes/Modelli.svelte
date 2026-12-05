<script lang="ts">
  import { tick, untrack } from 'svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import PannelloLaterale from '../components/PannelloLaterale.svelte';
  import Periodo from '../components/Periodo.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import Conferma from '../components/Conferma.svelte';
  import Azione from '../components/Azione.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import GrigliaPostazioni, { type Blocco, type Colonna } from '../components/GrigliaPostazioni.svelte';
  import { api, messaggioErrore, type Evento, type Modello, type PersonaStaff, type Postazione, type RigaModello, type Turno } from '../lib/api';
  import { GIORNI_BREVI, GIORNI_ESTESI, iso, meseIso, nomeMese, ora, oreTra, spostaMese } from '../lib/date';
  import { ammessa, anteprima, formatH, gruppoDi, nomeNuovaPostazione, resterannoScoperti, riepilogoSettimanaTipo, testoRiservata, turniNuovi, type Gruppo } from '../lib/gestione';
  import { impila } from '../lib/impila';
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
   * «griglia» (la settimana tipo scelta), «riga» e «genera» (il pannello o il foglio: l'errore resta lì). Gli errori del
   * salvataggio della nuova settimana tipo e della riga stanno dentro il foglio (`ModuloFoglio`).
   */
  let msg = $state<MessaggioPagina | null>(null);
  /** «Genera un mese» è riuscito: sotto l'esito compare «Apri la pianificazione» */
  let generato = $state(false);
  let lavoro = $state(false);

  // pannelli: una nuova settimana tipo, o una riga (esistente o nuova), altrimenti «Genera un mese»
  let nuovo = $state(false);
  /** La rinomina in pagina e il foglio «Nuova settimana tipo…» hanno ciascuno la sua bozza: aprire l'uno non svuota l'altra */
  let bozza = $state('');
  let bozzaNuova = $state('');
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
  const titoloRiga = $derived(riga?.id ? 'Modifica il turno della settimana tipo' : 'Nuovo turno della settimana tipo');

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
    if (lavoro) return;
    sceltoId = id;
    riga = null;
    rinomina = false;
    msg = null;
  }

  const impianto = () => scelto?.impiantoId ?? postazioni[0]?.impiantoId ?? '';
  // la validità resta nel modello ma la pagina non la usa: le settimane tipo nuove valgono sempre
  const SEMPRE = '2000-01-01';

  /** Dal foglio: se fallisce lancia, e l'errore resta nel foglio; se riesce il foglio si chiude da sé e il «fatto» sta nella griglia */
  async function crea() {
    const copia = partenza === 'copia' && scelto;
    const m = await api.creaModello({ impiantoId: impianto(), nome: unico(bozzaNuova.trim() || 'Nuova settimana tipo'),
      validoDal: copia ? scelto.validoDal : SEMPRE, validoAl: copia ? scelto.validoAl : null, copiaDa: copia ? scelto.id : null });
    aggiornato(m, `Settimana tipo «${m.nome}» creata.`);
  }

  const duplica = () => esegui(async () => {
    if (!scelto) return;
    const m = await api.creaModello({ impiantoId: scelto.impiantoId, nome: unico(`Copia di ${scelto.nome}`), validoDal: scelto.validoDal, validoAl: scelto.validoAl, copiaDa: scelto.id });
    aggiornato(m, `Creata «${m.nome}».`);
    riga = null; // la riga aperta era della settimana tipo di prima
    rinomina = false;
  });

  /** Chiude il campo della rinomina e rimanda il fuoco al pulsante «Rinomina» (non resta su body) */
  function chiudiRinomina() {
    rinomina = false;
    void tick().then(() => document.querySelector<HTMLElement>('.rinomina-p button')?.focus({ preventScroll: true }));
  }

  const salvaNome = () => esegui(async () => {
    if (!scelto || !bozza.trim()) return;
    aggiornato(await api.modificaModello(scelto.id, { impiantoId: scelto.impiantoId, nome: bozza.trim(), validoDal: scelto.validoDal, validoAl: scelto.validoAl }), 'Nome cambiato.');
    chiudiRinomina();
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
  /** L'ultima riga aperta (non reattivo): alla chiusura il fuoco va al suo blocco nella griglia */
  let ultimaRiga = '';
  function apriRiga(r: RigaModello | null, postazioneId: string, giorno: number) {
    if (lavoro) return;
    ultimaRiga = r?.id ?? ''; // un salvataggio in corso: aprire un'altra riga distruggerebbe il pannello e l'errore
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

  /** Dal foglio o dal pannello (con almeno un giorno): se fallisce lancia, e l'errore resta lì con i campi già scritti; se riesce si chiude da sé */
  async function salvaRiga() {
    if (!scelto || !riga) return;
    const giorni = [...fGiorni]; // fissati ora: i campi non cambiano sotto il salvataggio
    if (!giorni.length) return;
    msg = null;
    lavoro = true;
    try {
      const base = { postazioneId: riga.postazioneId, inizio: fInizio, fine: fFine, personaId: fPersona || null };
      let m = scelto;
      const esistenti = riga.id ? gemelle() : [];
      try {
        for (const g of [1, 2, 3, 4, 5, 6, 7]) {
          const r = esistenti.find((x) => x.giornoSettimana === g);
          if (giorni.includes(g)) m = r ? await api.modificaRiga(m.id, r.id, { ...base, giornoSettimana: g }) : await api.aggiungiRiga(m.id, { ...base, giornoSettimana: g });
          else if (r) m = await api.togliRiga(m.id, r.id);
        }
      } catch (e) {
        // una parte dei giorni può essere già salvata: si ricarica la settimana tipo com'è ora
        modelli = await api.modelli();
        throw e;
      }
      aggiornato(m, 'Settimana tipo aggiornata: vale dai prossimi mesi che generi.');
    } finally {
      lavoro = false;
    }
  }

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
        <span class="rinomina-p"><Azione cornice icona="matita" etichetta={`Rinomina «${scelto.nome}»`} onclick={() => ((rinomina = true), (bozza = scelto.nome))} /></span>
        <Azione cornice icona="copia" etichetta={`Duplica «${scelto.nome}»`} disabled={lavoro} onclick={duplica} />
        {#if modelli.length > 1}<Azione cornice icona="cestino" tono="danger" conferma="Elimina?" etichetta={`Elimina «${scelto.nome}»`} disabled={lavoro} onclick={elimina} />{/if}
      </span>
    {/if}
  </span>
{/snippet}
{#snippet nuovaBarra()}
  <button type="button" class="btn btn-secondary btn-sm" disabled={lavoro} onclick={() => ((nuovo = true), (riga = null), (bozzaNuova = ''), (partenza = scelto ? 'copia' : 'vuota'), (msg = null))}><Icona nome="piu" />Nuova settimana tipo…</button>
{/snippet}

<section class="page">
  <BarraPagina titolo="Settimana tipo" vista={sceltaBarra} azioni={nuovaBarra} />

  {#if rinomina && scelto}
    <div class="barra">
      <label class="sr" for="nome-preset">Nome della settimana tipo</label>
      <input id="nome-preset" class="inp nome-in" bind:value={bozza} onkeydown={(e) => e.key === 'Enter' && salvaNome()} />
      <button class="btn btn-secondary btn-sm" type="button" disabled={lavoro} onclick={salvaNome}><Icona nome="check" />Salva il nome</button>
      <button class="btn btn-secondary btn-sm" type="button" disabled={lavoro} onclick={chiudiRinomina}><Icona nome="chiudi" />Annulla</button>
    </div>
  {/if}

  {#if messaggioIn(msg, 'pagina')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}

  {#if scelto}
    <div class="colonne-p">
      <div class="princ">
        {#if messaggioIn(msg, 'griglia')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}
        <span class="muted small riga-corta"><span class="testo-st">{riepilogoSettimanaTipo(scelto.righe.length, oreSett, senzaNessuno, schermo.stretta)}</span><Fumetto tema="la settimana tipo">Una postazione è una persona alla volta: per averne di più, aggiungi una postazione. Chi è indicato viene messo nei turni generati; gli altri restano scoperti.</Fumetto></span>
        {#if !schermo.larga}
          <button class="btn btn-secondary" type="button" onclick={() => (generaTel = true)}>Genera un mese…</button>
        {/if}
        {#if schermo.media}
          <GrigliaPostazioni colonne={COLONNE} {postazioni} {blocchi} scelto={riga?.id ?? ''} etichetta="Settimana tipo per postazione"
            apri={(id) => { const r = scelto.righe.find((x) => x.id === id); if (r) apriRiga(r, r.postazioneId, r.giornoSettimana); }}
            nuovo={(p, c) => apriRiga(null, p, Number(c))}
            nuovaPostazione={sessione.puo('ANAGRAFICHE_STAFF') ? aggiungiPostazione : undefined} />
        {:else}
          {#each [1, 2, 3, 4, 5, 6, 7] as g (g)}
            {@const delGiorno = scelto.righe.filter((r) => r.giornoSettimana === g).sort((a, b) => a.inizio.localeCompare(b.inizio))}
            <div class="giorno">
              <h2 class="titolo-card">{GIORNI_ESTESI[g]}</h2>
              {#each delGiorno as r (r.id)}
                {@const p = postazioni.find((x) => x.id === r.postazioneId)}
                <button class="card riga-tel" class:scoperta={!r.persona} onclick={() => apriRiga(r, r.postazioneId, g)}>
                  <span class="m">{ora(r.inizio)}–{ora(r.fine)}</span>
                  <span class="dove"><b>{r.persona?.nome ?? 'Scoperto'}</b><span class="muted small">{p ? `${gruppoDi(p).nome} · ${gruppoDi(p).etichetta}` : r.postazione}</span></span>
                </button>
              {:else}
                <div class="card"><StatoVuoto testo="Nessun turno." /></div>
              {/each}
              <button type="button" class="aggiungi-riga" disabled={!postazioni.length} aria-label={`Aggiungi un turno di ${GIORNI_ESTESI[g]}`} onclick={() => postazioni[0] && apriRiga(null, postazioni[0].id, g)}><Icona nome="piu" /><span>Aggiungi un turno…</span></button>
            </div>
          {/each}
        {/if}
      </div>

      {#if schermo.larga}
        <aside class="lato-p">
          {#if riga}
            {#key `${riga.id}|${riga.postazioneId}|${riga.giorno}`}
              <PannelloLaterale titolo={titoloRiga} chiudi={() => (riga = null)} bloccato={lavoro} ritorno={() => document.querySelector<HTMLElement>(`[data-blocco="${ultimaRiga}"]`)}>{@render pannelloRiga()}</PannelloLaterale>
            {/key}
          {:else}
            <section class="card pann">{@render pannelloGenera()}</section>
          {/if}
        </aside>
      {/if}
    </div>
  {:else if !caricamento}
    <div class="card"><StatoVuoto testo="Nessuna settimana tipo." spiega={{ tema: 'la settimana tipo', testo: 'Creane una per generare i turni del mese.' }} /></div>
  {/if}
</section>

{#snippet pannelloRiga()}
  <ModuloFoglio primario="Salva il turno" chiudi={() => (riga = null)} onsalva={salvaRiga} inCorso={lavoro} disabilitato={!fGiorni.length} errore={messaggioIn(msg, 'riga')?.testo ?? ''}>
    {#if riga && !riga.id && !schermo.media}
      <label class="field"><span class="lbl">Postazione</span>
        <select class="inp" bind:value={riga.postazioneId}>{#each postazioni as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}</select>
      </label>
    {:else if postazioneRiga}
      {@const gr = gruppoDi(postazioneRiga)}
      <span class="dove-r"><b>{gr.nome} · {gr.etichetta}</b></span>
    {/if}
    <div class="due">
      <label class="field"><span class="lbl">Inizio</span><input class="inp" type="time" bind:value={fInizio} /></label>
      <label class="field"><span class="lbl">Fine</span><input class="inp" type="time" bind:value={fFine} /></label>
    </div>
    <div class="field"><span class="lbl" id="lbl-si-ripete">Si ripete</span>
      <div class="chips" role="group" aria-labelledby="lbl-si-ripete">
        {#each [1, 2, 3, 4, 5, 6, 7] as g (g)}
          {@const su = fGiorni.includes(g)}
          <button type="button" class="chip" aria-pressed={su} aria-label={GIORNI_ESTESI[g]}
            onclick={() => (fGiorni = su ? fGiorni.filter((x) => x !== g) : [...fGiorni, g])}>{#if su}<Icona nome="check" />{/if}{GIORNI_BREVI[g].replace(/^./, (c) => c.toUpperCase())}</button>
        {/each}
      </div>
      {#if !fGiorni.length}<span class="muted small">Scegli almeno un giorno per poter salvare.</span>{/if}
    </div>
    <label class="field"><span class="lbl">Di solito lo fa</span>
      <select class="inp" bind:value={fPersona}>
        <option value="">Scoperto (da assegnare)</option>
        {#each adatti as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}
      </select>
    </label>
    <span class="muted small riga-corta">{testoRiservata(postazioneRiga)}Vale dai prossimi mesi che generi<Fumetto tema="questo turno">Cambia la settimana tipo, non i turni già creati.</Fumetto></span>
    {#snippet sotto()}
      {#if riga?.id}<Conferma class="btn btn-danger" disabled={lavoro} domanda="Elimina?" onclick={togliRiga}>Elimina il turno</Conferma>{/if}
    {/snippet}
  </ModuloFoglio>
{/snippet}

{#snippet pannelloGenera()}
  {#if schermo.larga}<h2 class="titolo-card">Genera un mese</h2>{/if}
  <span class="muted small riga-corta"><span class="nome-st">Dalla settimana tipo «{scelto?.nome}»</span><Fumetto tema="come si genera un mese">Crea i turni del mese. Si può rilanciare: i turni che ci sono già non si duplicano.</Fumetto></span>
  <Periodo bind:inizio={() => `${mese}-01`, (v) => (mese = v.slice(0, 7))} passo="mese" />
  <div class="cal">
    {#each ['L', 'M', 'M', 'G', 'V', 'S', 'D'] as l, i (i)}<span class="l" aria-hidden="true">{l}</span>{/each}
    {#each { length: vuoteMese } as _, i (i)}<span></span>{/each}
    {#each prev.giorni as d (d.giorno)}
      <span class="g {d.stato}" title={d.titolo || undefined}><b>{Number(d.giorno.slice(8))}</b>{#if d.stato === 'chiuso'}<span aria-hidden="true">–</span><span class="sr">chiuso{d.titolo ? `: ${d.titolo}` : ''}</span>{:else}<span>{d.stato === 'gia' ? 'fatto' : d.nuovi}</span>{/if}</span>
    {/each}
  </div>
  <span class="legenda-g">
    <span><i class="crea"></i>turni da creare</span><span><i class="chiuso"></i>chiuso</span><span><i class="ridotto"></i>chiude prima</span><span><i class="gia"></i>già generato</span>
  </span>
  <span class="small">Le chiusure vengono dal calendario della stagione.</span>
  {#if sessione.puo('IMPOSTAZIONI', 'PIANO_MODIFICA')}<a class="btn btn-secondary btn-sm sx" href="#/calendario"><Icona nome="freccia" />Modifica il calendario</a>{/if}
  <div class="conto">
    <span><b>{turniNuovi(prev.nuovi)}</b> · {formatH(prev.ore)}</span>
    {#if prev.scoperti}<span class="warn"><b>{resterannoScoperti(prev.scoperti)}</b></span>{/if}
    <span class="muted">{prev.chiusure.length ? `Saltati dal calendario: ${prev.chiusure.join(', ')}.` : 'Nessuna chiusura in questo mese.'}</span>
  </div>
  {#if messaggioIn(msg, 'genera')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} righeNormali={msg!.tipo === 'avviso' ? 1 : 0} />{/if}
  {#if generato}<a class="btn btn-secondary btn-sm sx" href="#/pianifica"><Icona nome="freccia" />Apri la pianificazione</a>{/if}
  <button class="btn btn-primary" type="button" disabled={lavoro || !prev.nuovi} onclick={genera}>{prev.nuovi ? `Genera ${quanti(prev.nuovi, 'turno', 'turni')}` : 'Niente da generare'}</button>
{/snippet}

<!-- «Nuova settimana tipo…» e la riga sul telefono si aprono in un foglio; la riga sul computer è il pannello a destra -->
{#if nuovo}
  <Foglio titolo="Nuova settimana tipo" chiudi={() => (nuovo = false)}>
    <ModuloFoglio primario="Crea la settimana tipo" lavoroTesto="Creo…" disabilitato={!impianto()} chiudi={() => (nuovo = false)} onsalva={crea}>
      <div class="field"><span class="lbl titolo-lbl"><label for="nome-nuova-st">Nome</label><Fumetto tema="le settimane tipo">Puoi averne quante ne servono, cambiarle e rinominarle quando vuoi.</Fumetto></span><input class="inp" id="nome-nuova-st" placeholder="Es. Estate, Vacanze di Natale" bind:value={bozzaNuova} /></div>
      {#if scelto}
        <div class="field"><span class="lbl titolo-lbl">Parti da<Fumetto tema="il punto di partenza">{partenza === 'copia' ? `Parte da «${scelto.nome}»: poi cambi solo quello che serve.` : 'Parte senza turni: li aggiungi da zero.'}</Fumetto></span>
          <div class="seg" style:--n="2" use:impila role="group" aria-label="Parti da">
            <button type="button" aria-pressed={partenza === 'copia'} onclick={() => (partenza = 'copia')}>Copia di «{scelto.nome}»</button>
            <button type="button" aria-pressed={partenza === 'vuota'} onclick={() => (partenza = 'vuota')}>Vuota</button>
          </div>
        </div>
      {/if}
    </ModuloFoglio>
  </Foglio>
{:else if !schermo.larga}
  {#if riga}<Foglio titolo={titoloRiga} chiudi={() => (riga = null)} troncaTitolo>{@render pannelloRiga()}</Foglio>
  {:else if generaTel}<Foglio titolo="Genera un mese" chiudi={() => (generaTel = false)}>{@render pannelloGenera()}</Foglio>{/if}
{/if}

<style>
  .barra { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .scelta-m { display: inline-flex; flex-wrap: nowrap; justify-content: flex-end; align-items: center; gap: var(--space-8); max-width: 100%; }
  /* la tendina è larga 14rem (sotto i 480 px tutta la riga, così «Stagione 2026-27» sta intero) e le icone stanno accanto; se non ci stanno scendono sotto, a destra */
  .tendina-m { flex: 0 1 14rem; min-width: 0; height: 44px; appearance: auto; }
  /* sotto i 480 px la tendina prende tutta la riga e le icone vanno sotto */
  @media (max-width: 479px) { .scelta-m { flex: 1 1 auto; flex-wrap: wrap; } .tendina-m { flex: 1 1 100%; } }
  .rinomina-p { display: contents; }
  .scelta-m :global(.gruppo-azioni) { flex: 0 0 auto; }
  .nome-in { flex: 1 1 12rem; width: auto; min-width: 0; max-width: 280px; height: 44px; }
  .riga-corta { display: flex; align-items: center; gap: var(--space-4); }
  .testo-st { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nome-st { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .titolo-lbl { display: inline-flex; align-items: center; gap: var(--space-4); }
  .dove-r { font-size: var(--text-md); }
  .cal { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; }
  .cal .l { font-size: var(--text-2xs); font-weight: 700; color: var(--muted); text-align: center; padding-bottom: 2px; }
  .cal .g { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 4px 0; border: 1px solid transparent; border-radius: 8px; background: var(--cloro-soft); color: var(--cloro-ink); }
  .cal .g b { font-size: var(--text-sm); }
  .cal .g span { font-size: var(--text-2xs); font-family: var(--font-mono); }
  /* il giorno chiuso è grigio e tratteggiato, come le fasce «eliminate» e le chiusure: il rosso è di chi è fermato */
  .cal .g.chiuso { background: var(--surface-sunken); color: var(--muted); border-style: dashed; border-color: var(--line-dashed); }
  .cal .g.ridotto { background: var(--warn-bg); color: var(--warn); }
  .cal .g.gia { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); color: var(--ink); }
  .legenda-g { display: flex; flex-wrap: wrap; gap: var(--space-6) var(--space-14); font-size: var(--text-xs); color: var(--muted); }
  .legenda-g span { display: inline-flex; align-items: center; gap: 5px; }
  .legenda-g i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
  .legenda-g i.crea { background: var(--cloro-soft); } .legenda-g i.chiuso { background: var(--surface-sunken); border: 1px dashed var(--line-dashed); box-sizing: border-box; } .legenda-g i.ridotto { background: var(--warn-bg); }
  .legenda-g i.gia { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); }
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
