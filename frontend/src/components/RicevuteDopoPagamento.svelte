<script lang="ts">
  import Azione from './Azione.svelte';
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import RicevutaRiga from './RicevutaRiga.svelte';
  import StatoVuoto from './StatoVuoto.svelte';
  import { untrack } from 'svelte';
  import { api, messaggioErrore, type ImpostazioniRicevute, type Ricevuta } from '../lib/api';
  import { impila } from '../lib/impila';
  import { serveScelta } from '../lib/ricevute';

  /**
   * Le ricevute di uno o più pagamenti appena registrati (o di un pagamento dello storico). Come dicono le impostazioni:
   * si fanno subito (una per famiglia o una per figlio, o si chiede), si mandano per email a chi paga, si aprono per la
   * stampa; con «niente» si fanno solo su richiesta.
   */
  let { pagamentoIds, beneficiari = 1, appena = true, annullato = false, chiudi, cambiate, mostrate }: {
    pagamentoIds: string[]; beneficiari?: number; appena?: boolean; annullato?: boolean; chiudi: () => void; cambiate?: () => void;
    /** Dice alla pagina quali ricevute il riquadro mostra, così l'elenco «Ricevute» non le ripete. */
    mostrate?: (ids: string[]) => void;
  } = $props();

  let imp = $state<ImpostazioniRicevute | null>(null);
  let ricevute = $state<Ricevuta[]>([]);
  let modo = $state<'FAMIGLIA' | 'PERSONA'>('FAMIGLIA');
  let daFare = $state(false);
  let errore = $state('');
  let avviso = $state('');
  let lavoro = $state(false);
  const ids = untrack(() => pagamentoIds);
  const attive = $derived(ricevute.filter((r) => !r.annullataIl));
  const chiedi = $derived(!!imp && ids.length === 1 && serveScelta(imp, beneficiari));

  async function ricarica() {
    ricevute = (await Promise.all(ids.map((id) => api.ricevuteDiPagamento(id)))).flat();
    mostrate?.(ricevute.map((r) => r.id));
    cambiate?.();
  }

  async function avvio() {
    try {
      imp = (await api.impostazioniRicevute()).impostazioni;
      modo = imp.famiglia === 'PERSONA' ? 'PERSONA' : 'FAMIGLIA';
      await ricarica();
      if (attive.length || annullato) return;
      // si fanno da sole, tranne con «niente» (o da uno storico) e quando c'è da scegliere
      if (imp.dopo === 'NIENTE' || !appena || chiedi) daFare = true;
      else await fai(undefined);
    } catch (e) {
      errore = messaggioErrore(e, 'Non riesco a fare le ricevute.');
    }
  }
  avvio();

  async function fai(scelto: 'FAMIGLIA' | 'PERSONA' | undefined) {
    errore = '';
    lavoro = true;
    try {
      const fatte = (await Promise.all(ids.map((id) => api.emettiRicevute(id, scelto)))).flat();
      daFare = false;
      if (appena && imp?.email) {
        const esiti = await Promise.allSettled(fatte.filter((r) => r.intestatario.email && !r.inviataIl).map((r) => api.inviaRicevuta(r.id)));
        const nonPartita = esiti.map((e) => (e.status === 'fulfilled' ? (e.value.stato === 'INVIATA' ? null : e.value.errore) : messaggioErrore(e.reason))).find((x) => x !== null);
        if (nonPartita !== undefined) avviso = `La ricevuta non è partita${nonPartita ? `: ${nonPartita.replace(/\.$/, '')}` : ''}.\nStampala o riprova: dalla ricevuta, nella scheda Pagamenti.`;
      }
      if (appena && imp?.dopo === 'STAMPA' && fatte[0]) {
        window.open(api.urlPdfRicevuta(fatte[0].id), '_blank', 'noopener');
        await Promise.allSettled(fatte.map((r) => api.ricevutaStampata(r.id)));
      }
      await ricarica();
    } catch (e) {
      errore = messaggioErrore(e, 'Non riesco a fare le ricevute.');
    } finally {
      lavoro = false;
    }
  }
</script>

<section class="ricevute-d" aria-label="Le ricevute del pagamento">
  <div class="testa"><Icona nome="ricevuta" /><b class="grow">{attive.length === 1 ? 'La ricevuta' : attive.length > 1 ? `Le ${attive.length} ricevute` : 'Ricevuta'}</b>
    <Azione icona="chiudi" etichetta="Chiudi le ricevute" onclick={chiudi} /></div>

  {#if daFare}
    {#if chiedi}
      <div class="scelta">
        <span class="t"><span class="titolo-c"><b>Più figli nello stesso pagamento</b>
          <Fumetto tema="le ricevute dei figli">Una ricevuta per famiglia, o una per figlio: per le detrazioni spesso serve una per ciascuno.</Fumetto></span></span>
        <span class="seg" style:--n={2} use:impila role="group" aria-label="Quante ricevute">
          <button type="button" aria-pressed={modo === 'FAMIGLIA'} onclick={() => (modo = 'FAMIGLIA')}>Per famiglia</button>
          <button type="button" aria-pressed={modo === 'PERSONA'} onclick={() => (modo = 'PERSONA')}>Per figlio</button>
        </span>
      </div>
    {/if}
    <div class="fai">
      <span class="muted small grow corta">
        {#if !chiedi && appena}<span class="t-c">Ricevute su richiesta</span><Fumetto tema="le ricevute su richiesta">Così dicono le impostazioni delle ricevute: si fanno quando serve.</Fumetto>
        {:else if !chiedi}<span class="t-c">Ricevuta non ancora fatta</span>{/if}</span>
      <button type="button" class="btn btn-secondary" disabled={lavoro} onclick={() => fai(chiedi ? modo : undefined)}>
        {lavoro ? 'Faccio…' : chiedi && modo === 'PERSONA' ? 'Fai le ricevute' : 'Fai la ricevuta'}</button>
    </div>
  {:else if annullato && !attive.length}
    <p class="muted small nomargin corta"><span class="t-c">Pagamento annullato</span>
      <Fumetto tema="il pagamento annullato">{ricevute.length ? 'Le sue ricevute sono annullate con lui.' : 'Non ha ricevute.'}</Fumetto></p>
  {:else if lavoro && !ricevute.length}
    <StatoVuoto caricamento />
  {/if}

  {#if ricevute.length}
    <div class="elenco">
      {#each ricevute as r (r.id)}
        <RicevutaRiga ricevuta={r} cambiata={() => ricarica()} />
      {/each}
    </div>
  {/if}
  {#if avviso}<MessaggioBlocco testo={avviso} tipo="avviso" />{/if}
  {#if errore}<MessaggioBlocco testo={errore} />{/if}
</section>

<style>
  /* la riga di ricevute sta nella card come un riquadro neutro: niente barra laterale né colori di significato */
  .ricevute-d { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-12) var(--space-14); border-radius: var(--radius-md); border: 1px solid var(--line);
    background: var(--surface); }
  .testa { display: flex; align-items: center; gap: var(--space-8); }
  .testa :global(.ic) { color: var(--cloro); }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); }
  .corta { display: flex; align-items: center; gap: var(--space-4); }
  .t-c { white-space: nowrap; }
  .scelta { display: flex; align-items: center; gap: var(--space-12); flex-wrap: wrap; padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--carta); }
  .scelta .t { flex: 1 1 240px; display: flex; flex-direction: column; gap: 2px; }

  .fai { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .elenco { display: flex; flex-direction: column; }
  .elenco > :global(.ric + .ric) { border-top: 1px solid var(--line-soft); }
</style>
