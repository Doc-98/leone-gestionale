<script lang="ts">
  import Azione from '../components/Azione.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import { untrack } from 'svelte';
  import { api, messaggioErrore, type FasciaOraria, type SpazioPiano } from '../lib/api';
  import { GIORNI_BREVI, GIORNI_ESTESI, iso, ora } from '../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { quanti } from '../lib/plurali';

  /**
   * Le fasce di un giorno della settimana, vasca per vasca: orari liberi, assetto delle corsie, nuove fasce anche in
   * più giorni insieme. Cambiare l'orario di una fascia sposta con lei i turni che avevano lo stesso orario.
   * Le modifiche di una fascia (orario, corsie, elimina) restano nel foglio, con il loro messaggio (uno solo per pagina:
   * `messaggio` e `segnala` della pagina). La nuova fascia è un modulo (`ModuloFoglio`) al posto dell'elenco: se salva, il
   * foglio si chiude (`creata`) e il «fatto» va nella pagina; «Annulla» torna all'elenco.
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

  let inModifica = $state<{ id: string; inizio: string; fine: string } | null>(null);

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

  const salvaOrario = () =>
    esegui(async () => {
      const f = fasce.find((x) => x.id === inModifica!.id)!;
      const r = await api.modificaFascia(f.id, { inizio: inModifica!.inizio, fine: inModifica!.fine, validaDal: f.validaDal, validaAl: f.validaAl });
      inModifica = null;
      return `Fascia spostata alle ${ora(r.fascia.inizio)}${r.turniAggiornati ? `: ${quanti(r.turniAggiornati, "turno l'ha", "turni l'hanno")} seguita` : ''}.`;
    });

  const assetto = (f: FasciaOraria, a: number) =>
    esegui(async () => {
      const r = await api.cambiaAssetto(f.id, a);
      return `${ora(f.inizio)}–${ora(f.fine)} ora a ${a} corsie${r.turniAggiornati ? ` (${quanti(r.turniAggiornati, 'corso riportato', 'corsi riportati')} sulle corsie con lo stesso numero)` : ''}.`;
    });

  function elimina(f: FasciaOraria) {
    esegui(async () => {
      await api.eliminaFascia(f.id);
      return `Fascia ${ora(f.inizio)}–${ora(f.fine)} eliminata.`;
    });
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

  function alternaGiorno(g: number) {
    nuova.giorni = nuova.giorni.includes(g) ? nuova.giorni.filter((x) => x !== g) : [...nuova.giorni, g].sort();
  }
</script>

{#if aggiungi}
<h3 class="nuova-t">Nuova fascia</h3>
<ModuloFoglio primario="Aggiungi la fascia" lavoroTesto="Aggiungo…" disabilitato={!nuova.giorni.length} chiudi={() => (aggiungi = false)} escAnnulla onsalva={crea}>
  <label class="field"><span class="lbl">Vasca</span>
    <select class="inp" bind:value={nuova.vascaId}>{#each vasche as v (v.id)}<option value={v.id}>{v.nome}</option>{/each}</select>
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
{:else}
<div class="intro">
  <span class="muted small">Le fasce di ogni {GIORNI_ESTESI[giornoSettimana]}, vasca per vasca.</span>
  <Fumetto tema="le fasce">Gli orari sono liberi; l'assetto dice in quante corsie è divisa la vasca.</Fumetto>
</div>
{#if msg}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} />{/if}

{#each vasche as v (v.id)}
  {@const sue = delGiorno.filter((f) => f.vascaId === v.id)}
  <section class="vasca">
    <h3>{v.nome}</h3>
    {#each sue as f (f.id)}
      <div class="fascia card">
        {#if inModifica?.id === f.id}
          <input class="inp m piccolo" type="time" bind:value={inModifica.inizio} aria-label="Inizio" />
          <span>–</span>
          <input class="inp m piccolo" type="time" bind:value={inModifica.fine} aria-label="Fine" />
          <span class="gruppo-azioni">
            <Azione icona="check" tono="cloro" etichetta="Salva l'orario" onclick={salvaOrario} />
            <Azione icona="chiudi" etichetta="Annulla" onclick={() => (inModifica = null)} />
          </span>
        {:else}
          <button class="orario m" title="Cambia orario" onclick={() => (inModifica = { id: f.id, inizio: ora(f.inizio), fine: ora(f.fine) })}>{ora(f.inizio)}–{ora(f.fine)}</button>
          {#if assettiDi(v.id).length > 1}
            <span class="seg assetto" style="grid-template-columns: repeat({assettiDi(v.id).length}, auto)" role="group" aria-label="Corsie">
              {#each assettiDi(v.id) as a (a)}<button aria-pressed={f.assetto === a} onclick={() => f.assetto !== a && assetto(f, a)}>{a}</button>{/each}
            </span>
          {/if}
          <span class="grow"></span>
          <Azione icona="cestino" tono="danger" etichetta={`Elimina la fascia ${ora(f.inizio)}–${ora(f.fine)}`} conferma="Elimina?" onclick={() => elimina(f)} />
        {/if}
      </div>
    {:else}
      <div class="card"><StatoVuoto testo="Nessuna fascia." spiega={{ tema: 'le fasce', testo: 'Il piano raggruppa da solo le lezioni per orario.' }} /></div>
    {/each}
  </section>
{/each}

<button type="button" class="aggiungi-riga" onclick={() => ((aggiungi = true), segnala ? segnala(null) : (locale = null))}><Icona nome="piu" /><span>Aggiungi una fascia…</span></button>
{/if}

<style>
  .intro { display: flex; align-items: center; gap: var(--space-4); }
  .vasca { display: flex; flex-direction: column; gap: var(--space-6); }
  h3 { margin: var(--space-6) 0 0; font-size: var(--text-lg); }
  .fascia { display: flex; align-items: center; gap: var(--space-8); padding: var(--space-6) var(--space-10); min-height: 48px; }
  .orario { border: none; background: none; font: inherit; font-weight: 600; color: var(--ink); cursor: pointer; min-height: 44px; padding: 0 var(--space-8); border-radius: var(--radius-xs); }
  .orario:hover { background: var(--carta); }
  .piccolo { width: 110px; height: 44px; font-size: var(--text-md); }
  .assetto { padding: 2px; }
  .assetto button { min-width: 44px; padding: 0 var(--space-10); font-size: var(--text-xs); }
  .nuova-t { margin: 0 0 var(--space-6); }
  select.inp { appearance: auto; }
</style>
