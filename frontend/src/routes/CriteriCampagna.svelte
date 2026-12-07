<script lang="ts">
  import BarraPagina from '../components/BarraPagina.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { api, messaggioErrore, type Campagna } from '../lib/api';
  import { nomeCriterio } from '../lib/campagne';
  import { schermo } from '../lib/schermo.svelte';
  import { ambiente } from '../lib/ambiente.svelte';
  import { dataBreve } from '../lib/date';
  import { leggiIndirizzoGraduatoria } from '../lib/graduatoria';
  import { quanti } from '../lib/plurali';

  /**
   * La pagina stampabile dei criteri di una campagna (ADR 0026, 5; `#/campagne/<id>/criteri`): da pubblicare prima
   * dell'apertura, perché ogni famiglia sappia come si forma la graduatoria. La compone il frontend con i dati della
   * campagna: nome, periodo, raccolta, chiusura delle precedenze, criteri in ordine, la frase sull'ordine di arrivo e sulla
   * chiusura, la durata della proposta. Niente nomi di persone. «Stampa i criteri» apre la stampa del browser; in stampa
   * resta solo il foglio dei criteri, sempre nero su bianco.
   */
  const id = leggiIndirizzoGraduatoria(location.hash)?.id ?? '';
  let campagna = $state<Campagna | null>(null);
  let errore = $state('');
  let caricato = $state(false);
  api.campagna(id).then((c) => (campagna = c)).catch((e) => (errore = messaggioErrore(e, 'Non riesco a caricare la campagna.'))).finally(() => (caricato = true));

  const criteri = $derived(campagna ? [...campagna.criteri.map((c) => nomeCriterio(c)), 'Ordine di arrivo'] : []);
  const chiusura = $derived(campagna?.chiusuraPrecedenze ? dataBreve(campagna.chiusuraPrecedenze) : null);
</script>

{#snippet azioniBarra()}
  <button type="button" class="btn btn-primary" onclick={() => window.print()}><Icona nome="stampa" />Stampa i criteri</button>
{/snippet}

<section class="pagina">
  <BarraPagina titolo={schermo.stretta ? 'Criteri' : 'Criteri della campagna'} sopra={campagna?.nome ?? ''} azioni={azioniBarra} indietro={{ etichetta: `Torna a ${campagna?.nome ?? 'la campagna'}`, href: `#/campagne/${id}` }} />

  {#if errore}<MessaggioBlocco testo={errore} chiave={errore} />{/if}
  {#if !caricato}
    <div class="card"><StatoVuoto caricamento /></div>
  {:else if campagna}
    <article class="card carta" aria-label="Criteri della campagna {campagna.nome}">
      {#if ambiente.societa}<div class="lbl">{ambiente.societa}</div>{/if}
      <h2 class="d">{campagna.nome}</h2>
      <dl class="dati">
        <dt>Periodo</dt><dd class="m">dal {dataBreve(campagna.dal)} al {dataBreve(campagna.al)}</dd>
        {#if campagna.raccoltaDal}<dt>Raccolta delle richieste</dt><dd class="m">dal {dataBreve(campagna.raccoltaDal)}</dd>{/if}
        {#if chiusura}<dt>Precedenze chiuse</dt><dd class="m">il {chiusura}</dd>{/if}
      </dl>
      <h3>Criteri, in ordine</h3>
      <ol class="criteri">
        {#each criteri as c, i (i)}<li>{c}</li>{/each}
      </ol>
      <p>Chi soddisfa il primo criterio passa davanti a chi soddisfa solo i successivi. A parità conta l'ordine di arrivo della richiesta.{#if chiusura}{' '}Chi chiede dopo il {chiusura} va in fondo, in ordine di arrivo. Dopo quel giorno le posizioni di chi ha già chiesto non peggiorano.{/if}</p>
      <p>Non pubblichiamo elenchi con i nomi. Ognuno conosce la sua posizione con il codice di domanda.</p>
      <p class="piccolo">Se ti proponiamo un turno, avrai {quanti(campagna.durataNuova, 'giorno', 'giorni')} per rispondere.</p>
    </article>
  {/if}
</section>

<style>
  .pagina { display: flex; flex-direction: column; gap: var(--space-16); }
  .carta { max-width: 640px; padding: var(--space-20); display: flex; flex-direction: column; gap: var(--space-12); }
  .carta h2 { margin: 0; font-size: var(--text-3xl); }
  .carta h3 { margin: var(--space-4) 0 0; font-size: var(--text-lg); }
  .carta p { margin: 0; }
  .piccolo { color: var(--muted); font-size: var(--text-sm); }
  .dati { display: grid; grid-template-columns: max-content 1fr; gap: var(--space-6) var(--space-16); margin: 0; }
  .dati dt { color: var(--muted); }
  .dati dd { margin: 0; }
  .criteri { margin: 0; padding-left: var(--space-20); line-height: 1.8; font-size: var(--text-lg); }

  /* in stampa resta solo il foglio dei criteri: tutto il resto della pagina (menu, barra, pulsanti) si nasconde, il colore è quello della carta */
  @media print {
    :global(:root) { color-scheme: light; }
    /* resta solo il foglio dei criteri: tutto ciò che non lo contiene sparisce (niente pagine bianche), chi lo contiene perde altezze e scorrimenti */
    :global(body *:not(:has(.carta)):not(.carta):not(.carta *)) { display: none !important; }
    :global(html), :global(body), :global(body *:has(.carta)) { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; position: static !important; margin: 0 !important; padding: 0 !important; }
    .carta { max-width: none; border: none; background: Canvas; color: CanvasText; padding: 0; }
    .carta :global(.lbl), .piccolo, .dati dt { color: CanvasText; }
  }
</style>
