<script lang="ts">
  import { untrack } from 'svelte';
  import Azione from '../components/Azione.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import MenuAltro from '../components/MenuAltro.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import MieOre from '../components/ore/MieOre.svelte';
  import OreStaff from '../components/ore/OreStaff.svelte';
  import Periodo from '../components/Periodo.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { api, messaggioErrore, type Riepilogo, type Turno } from '../lib/api';
  import { aggiungiGiorni, meseIso, spostaMese } from '../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { scarica } from '../lib/file';
  import { inizioPeriodo } from '../lib/periodo';
  import { leggiPreferenza } from '../lib/preferenze';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Ore e compensi (ADR 0022): «Le mie ore» per chiunque lavori; con il permesso «Ore dello staff» anche «Lo staff»,
   * con l'interruttore in alto. Lo staff si vede per gruppo (le mansioni che si coordinano) o, per chi li vede tutti,
   * anche tutti insieme.
   */
  const coordinatore = $derived(sessione.puo('ORE_STAFF'));
  let scelta = $state<'mie' | 'staff'>(leggiPreferenza<'mie' | 'staff'>('ore.vista', 'mie', ['mie', 'staff']));
  const efficace = $derived(coordinatore ? scelta : 'mie');
  const OPZIONI = [
    { id: 'mie', nome: 'Le mie ore', breve: 'Mie' },
    { id: 'staff', nome: 'Lo staff', breve: 'Staff' },
  ];
  let inizio = $state(inizioPeriodo(meseIso(new Date()) + '-01', 'mese'));
  const mese = $derived(inizio.slice(0, 7));
  /** Un solo messaggio per pagina: `pagina` (non riesco a caricare) o `gruppo` (nella card delle persone). */
  let msg = $state<MessaggioPagina | null>(null);
  const errore = (dove: 'pagina' | 'gruppo', e: unknown) => (msg = { dove, tipo: 'err', testo: messaggioErrore(e) });

  let mio = $state<Riepilogo | null>(null);
  let mioPrima = $state<Riepilogo | null>(null);
  let turni = $state<Turno[]>([]);
  let tutti = $state<Riepilogo | null>(null);
  let tuttiPrima = $state<Riepilogo | null>(null);
  let delGruppo = $state<Riepilogo | null>(null);
  let gruppo = $state<string | null>(null);

  $effect(() => {
    const m = mese;
    msg = null;
    if (efficace === 'mie') {
      const fine = aggiungiGiorni(`${spostaMese(m, 1)}-01`, -1);
      api.riepilogoMio(m).then((r) => (mio = r)).catch((e) => errore('pagina', e));
      api.riepilogoMio(spostaMese(m, -1)).then((r) => (mioPrima = r)).catch(() => (mioPrima = null));
      api.turniMiei(`${m}-01`, fine).then((t) => (turni = t)).catch(() => (turni = []));
    } else {
      api.riepilogo(m).then((r) => {
        tutti = r;
        if (gruppo && !r.gruppi.some((g) => g.id === gruppo)) gruppo = null;
      }).catch((e) => errore('pagina', e));
      api.riepilogo(spostaMese(m, -1)).then((r) => (tuttiPrima = r)).catch(() => (tuttiPrima = null));
    }
  });
  $effect(() => {
    const g = gruppo;
    const m = mese;
    delGruppo = null;
    // cambiando gruppo (o mese) l'errore del gruppo di prima non c'entra più
    untrack(() => { if (msg?.dove === 'gruppo') msg = null; });
    if (efficace === 'staff' && g) api.riepilogo(m, g).then((r) => (delGruppo = r)).catch((e) => errore('gruppo', e));
  });

  /** Ciò che lo staff guarda adesso: il gruppo scelto, o tutti. I file si scaricano per questo. */
  const conStaff = $derived(efficace === 'staff' && !!tutti && !tutti.senzaGruppi);
  /** Con un gruppo scelto e i suoi dati non ancora arrivati (o in errore) non si guardano i dati di tutti: `null`. */
  const staffVisto = $derived(conStaff ? (gruppo ? delGruppo : tutti) : null);
  /** Niente persone nel mese (o i dati non sono ancora arrivati): i file restano nella barra, spenti (ADR 0034). */
  const senzaRighe = $derived(!staffVisto?.righe.length);
</script>

{#snippet periodo()}
  <Periodo bind:inizio passo="mese" />
{/snippet}
{#snippet vistaOre()}
  <SceltaVista opzioni={OPZIONI} bind:valore={scelta} etichetta="Quali ore" preferenza="ore.vista" />
{/snippet}

{#snippet azioniBarra()}
  <!-- i nomi dei file li dà il server: leone-ore-AAAA-MM.zip e leone-ore-riepilogo-AAAA-MM.csv -->
  <Azione cornice icona="scarica" etichetta="Scarica i fogli ore (.zip)" href={api.urlFogliOreTutti(mese, gruppo)} download disabled={senzaRighe} />
  <MenuAltro voci={[{ testo: 'Scarica il riepilogo (.csv)', icona: 'scarica', disabled: senzaRighe, onclick: () => scarica(api.urlCsv(mese, gruppo)) }]} />
{/snippet}

<section class="page ore">
  <BarraPagina titolo={schermo.stretta ? 'Ore' : 'Ore e compensi'} {periodo} vista={coordinatore ? vistaOre : undefined} azioni={conStaff ? azioniBarra : undefined} />
  {#if messaggioIn(msg, 'pagina')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}

  {#if efficace === 'mie'}
    {#if mio}
      <MieOre {mese} {mio} prima={mioPrima} {turni} />
    {:else if !msg}
      <div class="card caricamento"><StatoVuoto caricamento /></div>
    {/if}
  {:else if tutti}
    <OreStaff {mese} {tutti} {delGruppo} prima={tuttiPrima} bind:gruppo puoTariffe={sessione.puo('ANAGRAFICHE_STAFF')} messaggio={msg} />
  {:else if !msg}
    <div class="card caricamento"><StatoVuoto caricamento /></div>
  {/if}
</section>

<style>
  .ore { max-width: 1400px; }
  .caricamento { overflow: hidden; }
</style>
