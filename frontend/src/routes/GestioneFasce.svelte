<script lang="ts">
  import ElencoModificabile from '../components/ElencoModificabile.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import { tick, untrack } from 'svelte';
  import { api, messaggioErrore, type FasciaOraria, type SpazioPiano } from '../lib/api';
  import { GIORNI_BREVI, GIORNI_ESTESI, iso, ora } from '../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { quanti } from '../lib/plurali';

  /**
   * Le fasce di un giorno della settimana, vasca per vasca: orari liberi, assetto delle corsie, nuove fasce anche in
   * più giorni insieme. Cambiare l'orario di una fascia sposta con lei i turni che avevano lo stesso orario.
   * Ogni vasca è un `ElencoModificabile` (senza maniglia né interruttore): il tocco su una fascia apre il suo modulo
   * (orario e corsie) al posto dell'elenco, il cestino toglie la fascia (due tocchi, «Elimina?»). In fondo la riga
   * «Aggiungi una fascia…». I moduli (`ModuloFoglio`, Esc e «Annulla» tornano all'elenco) salvano con il «fatto» nel foglio
   * (uno solo per pagina: `messaggio` e `segnala` della pagina); la fascia nuova chiude il foglio (`creata`).
   */
  let { giornoSettimana, fasce, spazi, cambiato, creata, messaggio = null, segnala }: {
    giornoSettimana: number;
    fasce: FasciaOraria[];
    spazi: SpazioPiano[];
    /** una fascia è cambiata: la pagina ricarica il piano */
    cambiato: () => void;
    /** una fascia nuova è stata aggiunta */
    creata: (messaggio: string) => void;
    /** Il messaggio della pagina (uno solo): qui si vede quello della card «fasce» */
    messaggio?: MessaggioPagina | null;
    segnala?: (m: MessaggioPagina | null) => void;
  } = $props();

  const DOVE = 'fasce';
  /** Senza `segnala` (le fasce da sole) il messaggio resta qui; con la pagina ce n'è uno solo */
  let locale = $state<MessaggioPagina | null>(null);
  const msg = $derived(messaggioIn(segnala ? messaggio : locale, DOVE));
  function imposta(tipo: MessaggioPagina['tipo'], testo: string) {
    const m = { dove: DOVE, tipo, testo };
    if (segnala) segnala(m);
    else locale = m;
  }

  const oggi = iso(new Date());
  const vasche = $derived(spazi.filter((s) => !s.padreId && s.tipo === 'VASCA'));
  const assettiDi = (vascaId: string) => [...new Set(spazi.filter((s) => s.padreId === vascaId && s.assetto != null).map((s) => s.assetto!))].sort((a, b) => b - a);
  const delGiorno = $derived(
    fasce.filter((f) => f.giornoSettimana === giornoSettimana && (!f.validaAl || f.validaAl >= oggi)).sort((a, b) => a.inizio.localeCompare(b.inizio)),
  );

  /** La fascia aperta nel suo modulo: orario e (se la vasca ha più assetti) corsie. */
  let inModifica = $state<{ id: string; inizio: string; fine: string; assetto: number | null } | null>(null);
  const fasciaAperta = $derived(inModifica ? fasce.find((x) => x.id === inModifica!.id) ?? null : null);

  // nuova fascia
  let nuova = $state(untrack(() => ({ vascaId: '', giorni: [giornoSettimana], inizio: '17:00', fine: '17:45', assetto: 0 })));
  $effect(() => {
    if (!nuova.vascaId && vasche.length) nuova.vascaId = vasche[0].id;
  });
  const assettiNuova = $derived(assettiDi(nuova.vascaId));

  /** Una modifica dall'elenco: l'esito (fatto o errore) è il messaggio del foglio, poi la pagina ricarica il piano. */
  async function esegui(azione: () => Promise<string>) {
    try {
      imposta('ok', await azione());
      cambiato();
    } catch (e) {
      imposta('err', messaggioErrore(e));
    }
  }

  const cambiata = $derived(!!inModifica && !!fasciaAperta && (inModifica.inizio !== ora(fasciaAperta.inizio) || inModifica.fine !== ora(fasciaAperta.fine)
    || (inModifica.assetto != null && inModifica.assetto !== fasciaAperta.assetto)));

  /**
   * Il modulo della fascia: orario e corsie con le stesse API di prima. Un errore resta nel modulo; se l'orario è già
   * salvato e le corsie no, il modulo si chiude con un avviso su due righe (l'orario non si rifà).
   */
  async function salvaModifica() {
    const m = inModifica!;
    const f = fasce.find((x) => x.id === m.id)!;
    const orarioNuovo = m.inizio !== ora(f.inizio) || m.fine !== ora(f.fine);
    const assettoNuovo = m.assetto != null && m.assetto !== f.assetto;
    let testo = `Fascia ${ora(f.inizio)}–${ora(f.fine)} salvata.`;
    if (orarioNuovo) {
      const r = await api.modificaFascia(f.id, { inizio: m.inizio, fine: m.fine, validaDal: f.validaDal, validaAl: f.validaAl });
      testo = `Fascia spostata alle ${ora(r.fascia.inizio)}${r.turniAggiornati ? `: ${quanti(r.turniAggiornati, "turno l'ha", "turni l'hanno")} seguita` : ''}.`;
    }
    if (assettoNuovo) {
      try {
        const r = await api.cambiaAssetto(f.id, m.assetto!);
        const corsie = `${ora(m.inizio)}–${ora(m.fine)} ora a ${m.assetto} corsie${r.turniAggiornati ? ` (${quanti(r.turniAggiornati, 'corso riportato', 'corsi riportati')} sulle corsie con lo stesso numero)` : ''}.`;
        testo = orarioNuovo ? `${testo} ${corsie}` : corsie;
      } catch (e) {
        if (!orarioNuovo) throw e;
        imposta('avviso', `Orario salvato, corsie non cambiate: ${messaggioErrore(e).split('\n')[0]}\nRiprova dalla fascia: scegli di nuovo le corsie.`);
        cambiato();
        return;
      }
    }
    imposta('ok', testo);
    cambiato();
  }

  /** Dopo un modulo il fuoco torna alla riga da cui era partito (o al «Aggiungi…» della vasca). */
  async function torna(id: string | null, vascaId?: string) {
    await tick();
    const el = id
      ? document.querySelector<HTMLElement>(`li[data-id="${id}"] button.apri`)
      : document.querySelector<HTMLElement>(`section[data-vasca="${vascaId}"] .aggiungi`);
    el?.focus({ preventScroll: true });
  }
  const chiudiModifica = () => { const id = inModifica?.id ?? null; inModifica = null; void torna(id); };
  const chiudiNuova = () => { const v = nuova.vascaId; aggiungi = false; void torna(null, v); };
  /** Il primo campo del modulo prende il fuoco all'apertura */
  const primoCampo = (nodo: HTMLElement) => { nodo.focus({ preventScroll: true }); };

  /** Il secondo tocco sul cestino: se non si può, il motivo torna all'elenco e compare sotto la riga. */
  async function elimina(f: FasciaOraria): Promise<string | void> {
    try {
      await api.eliminaFascia(f.id);
    } catch (e) {
      return messaggioErrore(e);
    }
    imposta('ok', `Fascia ${ora(f.inizio)}–${ora(f.fine)} eliminata.`);
    cambiato();
  }

  /** La nuova fascia: se salva, il foglio si chiude e il «fatto» va nella pagina. */
  async function crea() {
    const r = await api.creaFasce({
      vascaId: nuova.vascaId, giorni: nuova.giorni, inizio: nuova.inizio, fine: nuova.fine,
      assetto: assettiNuova.length ? nuova.assetto || assettiNuova[0] : null, validaDal: oggi, validaAl: null,
    });
    creata(`Fascia ${nuova.inizio}–${nuova.fine} aggiunta in ${quanti(r.length, 'giorno', 'giorni')}.`);
  }
  let aggiungi = $state(false);
  function apriNuova(vascaId: string) {
    nuova.vascaId = vascaId;
    aggiungi = true;
    if (segnala) segnala(null);
    else locale = null;
  }

  function alternaGiorno(g: number) {
    nuova.giorni = nuova.giorni.includes(g) ? nuova.giorni.filter((x) => x !== g) : [...nuova.giorni, g].sort();
  }
</script>

{#if aggiungi}
<h3 class="nuova-t">Nuova fascia</h3>
<ModuloFoglio primario="Aggiungi la fascia" lavoroTesto="Aggiungo…" disabilitato={!nuova.giorni.length} chiudi={chiudiNuova} escAnnulla onsalva={crea}>
  <label class="field"><span class="lbl">Vasca</span>
    <select class="inp" bind:value={nuova.vascaId} use:primoCampo>{#each vasche as v (v.id)}<option value={v.id}>{v.nome}</option>{/each}</select>
  </label>
  <div class="field">
    <span class="lbl">Giorni</span>
    <div class="chips">
      {#each [1, 2, 3, 4, 5, 6, 7] as g (g)}
        <button type="button" class="chip" aria-pressed={nuova.giorni.includes(g)} onclick={() => alternaGiorno(g)}>{#if nuova.giorni.includes(g)}<Icona nome="check" />{/if}{GIORNI_BREVI[g]}</button>
      {/each}
    </div>
  </div>
  <div class="due">
    <label class="field"><span class="lbl">Inizio</span><input class="inp m" type="time" bind:value={nuova.inizio} required /></label>
    <label class="field"><span class="lbl">Fine</span><input class="inp m" type="time" bind:value={nuova.fine} required /></label>
  </div>
  {#if assettiNuova.length > 1}
    <div class="field">
      <span class="lbl">Corsie</span>
      <div class="seg" style="grid-template-columns: repeat({assettiNuova.length}, 1fr)">
        {#each assettiNuova as a (a)}<button type="button" aria-pressed={(nuova.assetto || assettiNuova[0]) === a} onclick={() => (nuova.assetto = a)}>{a} corsie</button>{/each}
      </div>
    </div>
  {/if}
</ModuloFoglio>
{:else if inModifica && fasciaAperta}
{@const assetti = assettiDi(fasciaAperta.vascaId)}
<h3 class="nuova-t">Modifica la fascia</h3>
<ModuloFoglio primario="Salva la fascia" disabilitato={!inModifica.inizio || !inModifica.fine || !cambiata} chiudi={chiudiModifica} escAnnulla onsalva={salvaModifica}>
  <p class="muted nomargin">{vasche.find((v) => v.id === fasciaAperta.vascaId)?.nome ?? ''} · ogni {GIORNI_ESTESI[fasciaAperta.giornoSettimana]}</p>
  <div class="due">
    <label class="field"><span class="lbl">Inizio</span><input class="inp m" type="time" bind:value={inModifica.inizio} required use:primoCampo /></label>
    <label class="field"><span class="lbl">Fine</span><input class="inp m" type="time" bind:value={inModifica.fine} required /></label>
  </div>
  {#if assetti.length > 1}
    <div class="field">
      <span class="lbl">Corsie</span>
      <div class="seg" style="grid-template-columns: repeat({assetti.length}, 1fr)" role="group" aria-label="Corsie">
        {#each assetti as a (a)}<button type="button" aria-pressed={inModifica.assetto === a} onclick={() => (inModifica!.assetto = a)}>{a} corsie</button>{/each}
      </div>
    </div>
  {/if}
</ModuloFoglio>
{:else}
<div class="intro">
  <span class="muted small">Le fasce di ogni {GIORNI_ESTESI[giornoSettimana]}, vasca per vasca.</span>
  <Fumetto tema="le fasce">Gli orari sono liberi; l'assetto dice in quante corsie è divisa la vasca. Il piano raggruppa da solo le lezioni per orario.</Fumetto>
</div>
{#if msg}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}

{#each vasche as v (v.id)}
  {@const sue = delGiorno.filter((f) => f.vascaId === v.id)}
  {@const assetti = assettiDi(v.id)}
  <section class="vasca" data-vasca={v.id}>
    <h3>{v.nome}</h3>
    <div class="card lista-f">
      <ElencoModificabile
        elementi={sue}
        nome={(f) => `${ora(f.inizio)}–${ora(f.fine)}`}
        nomeElemento="fascia"
        articolo="una"
        apreFoglio={false}
        riordinabile={false}
        haInterruttore={() => false}
        soloCestino
        testoVuoto="Nessuna fascia."
        onapri={(f) => (inModifica = { id: f.id, inizio: ora(f.inizio), fine: ora(f.fine), assetto: f.assetto })}
        etichettaElimina={(f) => `Elimina la fascia ${ora(f.inizio)}–${ora(f.fine)}`}
        onelimina={(f) => elimina(f)}
        onaggiungi={() => apriNuova(v.id)}
        testoAggiungi="Aggiungi una fascia…"
      >
        {#snippet riga(f)}
          <span class="orario m">{ora(f.inizio)}–{ora(f.fine)}</span>
          {#if assetti.length > 1 && f.assetto != null}<span class="muted small corsie">{f.assetto} corsie</span>{/if}
        {/snippet}
      </ElencoModificabile>
    </div>
  </section>
{/each}

{/if}

<style>
  .intro { display: flex; align-items: center; gap: var(--space-4); }
  .vasca { display: flex; flex-direction: column; gap: var(--space-6); }
  h3 { margin: var(--space-6) 0 0; font-size: var(--text-lg); }
  .lista-f { padding: var(--space-2) var(--space-14); }
  .orario { font-weight: 600; white-space: nowrap; }
  .corsie { white-space: nowrap; }
  .nuova-t { margin: 0 0 var(--space-6); }
  select.inp { appearance: auto; }
</style>
