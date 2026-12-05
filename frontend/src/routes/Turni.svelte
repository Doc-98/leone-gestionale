<script lang="ts">
  import { untrack } from 'svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import Periodo from '../components/Periodo.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import ProssimoTurno from '../components/turni/ProssimoTurno.svelte';
  import VistaColonne from '../components/turni/VistaColonne.svelte';
  import VistaMese from '../components/turni/VistaMese.svelte';
  import VistaSettimana from '../components/turni/VistaSettimana.svelte';
  import { api, messaggioErrore, NonAutenticato, type Richiesta, type Riepilogo, type Turno } from '../lib/api';
  import { aggiungiGiorni, formatOre, iso, lunedi, nomeMese, spostaMese } from '../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../lib/messaggio';
  import { quanti } from '../lib/plurali';
  import { euro } from '../lib/numeri';
  import { leggiPreferenza } from '../lib/preferenze';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';
  import { CARICO } from '../lib/testi';
  import { oreTotali, prossimo, richiestaSul, titoloCambio, VISTE_TURNI, type VistaTurni } from '../lib/turni';
  import { opzioniUsabili, vistaEffettiva } from '../lib/viste';
  import RichiestaForm from './RichiestaForm.svelte';

  /**
   * I miei turni (ADR 0022) in tre viste a scelta: la settimana, il mese, la settimana a colonne (solo su schermi larghi).
   * In cima il prossimo turno; ogni turno futuro ha il suo «Chiedi un cambio…», che apre il foglio con la scelta del tipo
   * (sostituzione, scambio, cambio orario). Il messaggio dopo l'azione sta nella card del turno da cui si era partiti.
   */
  const oggi = iso(new Date());
  const io = $derived(sessione.utente?.personaId);
  let scelta = $state<VistaTurni>(leggiPreferenza<VistaTurni>('turni.vista', 'settimana', ['settimana', 'mese', 'colonne']));
  // la vista a colonne non sta su un telefono: non compare tra le opzioni e, se era la scelta salvata, si vede la settimana
  const opzioni = $derived(opzioniUsabili(VISTE_TURNI, schermo.larga));
  const efficace = $derived(vistaEffettiva(scelta, opzioni, 'settimana') as VistaTurni);

  // un solo «inizio» per la settimana e per il mese: cambiando vista si resta nello stesso periodo
  let inizio = $state(oggi);
  const lun = $derived(lunedi(inizio));
  const mese = $derived(inizio.slice(0, 7));
  let turni = $state<Turno[]>([]);
  let staff = $state<Turno[]>([]);
  let futuri = $state<Turno[]>([]);
  let richieste = $state<Richiesta[]>([]);
  let aperte = $state<Richiesta[]>([]);
  let delMese = $state<Riepilogo | null>(null);
  let caricamento = $state(true);
  /** Un solo messaggio per pagina, nella card dove si è agito: «pagina» (il caricamento), «prossimo» o `turno:<id>` */
  let msg = $state<MessaggioPagina | null>(null);
  let chiedi = $state<{ turno: Turno; dove: string } | null>(null);
  let adesso = $state(minutiAdesso());

  function minutiAdesso() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }
  $effect(() => {
    const id = setInterval(() => (adesso = minutiAdesso()), 60_000);
    return () => clearInterval(id);
  });

  const intervallo = $derived(efficace === 'mese' ? { da: `${mese}-01`, a: aggiungiGiorni(`${spostaMese(mese, 1)}-01`, -1) } : { da: lun, a: aggiungiGiorni(lun, 6) });

  function gestisci(e: unknown, testo: string) {
    if (e instanceof NonAutenticato) sessione.utente = null;
    else msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, testo) };
  }

  $effect(() => {
    const { da, a } = intervallo;
    caricamento = true;
    // cambiando vista o periodo i messaggi delle card (anche «prossimo» e `turno:<id>`) e quello del caricamento precedente non valgono più
    untrack(() => (msg = null));
    Promise.all([api.turniMiei(da, a), api.turniStaff(da, a).catch(() => [] as Turno[])])
      .then(([t, s]) => ((turni = t), (staff = s)))
      .catch((e) => gestisci(e, 'Non riesco a caricare i turni.'))
      .finally(() => (caricamento = false));
  });

  function caricaContorno() {
    const fino = aggiungiGiorni(oggi, 45);
    api.turniMiei(oggi, fino).then((t) => (futuri = t)).catch(() => {});
    api.turniStaff(oggi, aggiungiGiorni(oggi, 7)).then((s) => (staff = [...staff.filter((x) => !s.some((y) => y.id === x.id)), ...s])).catch(() => {});
    api.richiesteMie().then((r) => (richieste = r)).catch(() => {});
    api.richiesteAperte().then((r) => (aperte = r)).catch(() => {});
    api.riepilogoMio(oggi.slice(0, 7)).then((r) => (delMese = r)).catch(() => {});
  }
  caricaContorno();

  const succ = $derived(prossimo(futuri, oggi, adesso));
  const nota = (t: Turno) => richiestaSul(t, richieste, io);
  const perMe = $derived(richieste.filter((r) => r.stato === 'IN_ATTESA_COLLEGA' && r.collega?.id === io).length);
  const daCoprire = $derived(aperte.filter((r) => r.richiedente.id !== io).length);
  const mia = $derived(delMese?.righe[0]);

  const sotto = $derived(caricamento ? CARICO : `${quanti(turni.filter((t) => t.stato === 'PIANIFICATO').length, 'turno', 'turni')} · ${formatOre(oreTotali(turni))} h`);
  /** Toccare un altro giorno o un altro blocco: il «fatto» di una card che non si vede più non resta in attesa (l'errore di caricamento sì). */
  const cambiaScelta = () => { if (msg && msg.dove !== 'pagina') msg = null; };
  const apri = (turno: Turno, dove: string) => {
    msg = null;
    chiedi = { turno, dove };
  };
  /** Il foglio ha salvato: il «fatto» va nella card da cui era partito (il foglio lo chiude `ModuloFoglio`). */
  function fatto(testo: string) {
    if (chiedi) msg = { dove: chiedi.dove, tipo: 'ok', testo };
    api.richiesteMie().then((r) => (richieste = r)).catch(() => {});
  }
</script>

<section class="page">
  <div class="page" class:stretta={efficace !== 'colonne'}>
    <BarraPagina titolo="I miei turni">
      {#snippet periodo()}
        <Periodo bind:inizio passo={efficace === 'mese' ? 'mese' : 'settimana'} {oggi} {sotto} />
      {/snippet}
      {#snippet vista()}
        <SceltaVista {opzioni} bind:valore={scelta} etichetta="Come mostrare i turni" preferenza="turni.vista" />
      {/snippet}
    </BarraPagina>

  {#if messaggioIn(msg, 'pagina')}<MessaggioBlocco testo={msg!.testo} tipo={msg!.tipo} chiave={msg} />{/if}

  {#if efficace !== 'colonne' && succ}
    <ProssimoTurno turno={succ} {staff} {oggi} {adesso} nota={nota(succ)} messaggio={msg} onchiedi={() => apri(succ, 'prossimo')} />
  {/if}

  {#if efficace === 'settimana'}
    <VistaSettimana {lun} {turni} {oggi} {nota} {caricamento} messaggio={msg} onchiedi={apri} />
  {:else if efficace === 'mese'}
    <VistaMese {mese} {turni} {staff} {oggi} {nota} {caricamento} messaggio={msg} onchiedi={apri} onscegli={cambiaScelta} />
  {:else}
    <VistaColonne {lun} {turni} {staff} {oggi} {adesso} {nota} {caricamento} messaggio={msg} onchiedi={apri} onscegli={cambiaScelta}>
      {#snippet lato()}
        {#if perMe || daCoprire}
          <section class="card riquadro">
            <h2 class="titolo-card warn">Per te · {perMe + daCoprire}</h2>
            {#if perMe}<span class="small">{quanti(perMe, 'collega', 'colleghi')} {perMe === 1 ? 'ti chiede' : 'ti chiedono'} una sostituzione o uno scambio.</span>{/if}
            {#if daCoprire}<span class="small">{quanti(daCoprire, 'turno', 'turni')} da coprire dai colleghi.</span>{/if}
            <a class="btn btn-secondary btn-sm sx" href="#/richieste"><Icona nome="freccia" />Richieste</a>
          </section>
        {/if}
        {#if mia}{@render oreDelMese()}{/if}
      {/snippet}
    </VistaColonne>
  {/if}

  {#if efficace !== 'colonne' && mia}{@render oreDelMese()}{/if}
  </div>
</section>

{#snippet oreDelMese()}
  {#if mia}
    <section class="card riquadro riga"><span class="grow small"><b>{formatOre(mia.ore)} h</b> a {nomeMese(oggi.slice(0, 7)).split(' ')[0].toLowerCase()} · <span class="muted">{euro(mia.compenso)}</span></span>
      <a class="btn btn-secondary btn-sm" href="#/ore"><Icona nome="freccia" />Ore</a></section>
  {/if}
{/snippet}

{#if chiedi}
  <Foglio titolo={titoloCambio(chiedi.turno)} chiudi={() => (chiedi = null)}>
    <RichiestaForm turno={chiedi.turno} {fatto} chiudi={() => (chiedi = null)} />
  </Foglio>
{/if}

<style>
  .stretta { max-width: 720px; }
  .riquadro { padding: var(--space-12) var(--space-14); display: flex; flex-direction: column; gap: var(--space-6); }
  .riquadro.riga { flex-direction: row; align-items: center; gap: var(--space-10); }
  .warn { color: var(--warn); }
</style>
