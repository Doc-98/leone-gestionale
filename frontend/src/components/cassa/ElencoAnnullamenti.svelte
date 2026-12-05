<script lang="ts">
  import Icona from '../Icona.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import Tabella, { type ColonnaTabella } from '../Tabella.svelte';
  import { api, messaggioErrore } from '../../lib/api';
  import {
    cosaDellaRiga, catenaDellaRiga, chiDellaRiga, ICONA_TIPO, importoDellaRiga, motivoDellaRiga, operatoreValido, opzioniTipo, quandoRiga,
    restituitoDellaRiga, tintaTipo, type ElencoAnnullamenti, type RigaAnnullamento,
  } from '../../lib/annullamenti';
  import type { Ordine } from '../../lib/ordine.svelte';
  import { sessione } from '../../lib/sessione.svelte';
  import { quanti as nQuanti } from '../../lib/plurali';

  /**
   * L'elenco «Annullamenti» di Incassi (ADR 0031, mockup variante B): una `Tabella` (ADR 0034) da 768 px, righe a scheda
   * sotto; le intestazioni ordinano e sul telefono l'ordine si sceglie dal menu «Ordina per» della barra di Incassi
   * (l'`ordine` lo crea la pagina). Filtri operatore e tipo a tendina; gli annulli a catena stanno sotto la riga che li ha
   * causati («con 2 ricevute», si apre); i contanti restituiti, nella riga del pagamento. Il periodo viene dalla barra della pagina; un periodo troppo lungo
   * (il server risponde 400 su due righe) si legge dentro la card.
   */
  let { da, a, oggi, ordine, operatore = $bindable(''), tipo = $bindable(''), quante = $bindable(0) }: {
    da: string; a: string; oggi: string; ordine: Ordine<RigaAnnullamento>; operatore?: string; tipo?: string;
    /** quante righe ha l'elenco (la pagina spegne il CSV se è vuoto) */
    quante?: number;
  } = $props();

  let elenco = $state<ElencoAnnullamenti | null>(null);
  let errore = $state('');
  /** le catene aperte, per id della riga */
  let aperte = $state<Record<string, boolean>>({});
  let ultima = 0;

  const conClienti = $derived(sessione.puo('CLIENTI'));
  const tipi = $derived(opzioniTipo(conClienti));
  const righe = $derived(elenco?.righe ?? []);
  const ordinate = $derived(ordine.ordina(righe));
  const colonne: ColonnaTabella<RigaAnnullamento>[] = [
    { id: 'quando', titolo: 'Quando', cella: cQuando },
    { id: 'operatore', titolo: 'Operatore', cella: cOperatore },
    { id: 'cosa', titolo: 'Cosa', cella: cCosa, principale: true },
    { id: 'importo', titolo: 'Importo', cella: cImporto, allinea: 'dx' },
    { id: 'persona', titolo: 'Persona', cella: cPersona },
    { id: 'motivo', titolo: 'Motivo', cella: cMotivo, larga: true },
  ];
  /** Sotto la riga: la catena degli annulli causati e i contanti restituiti, se ci sono */
  const haSotto = (r: RigaAnnullamento) => r.collegate.length > 0 || !!restituitoDellaRiga(r, oggi);

  $effect(() => {
    const filtri = { dal: da, al: a, operatore, tipo };
    if (!da || !a || a < da) return;
    const n = ++ultima;
    errore = '';
    api.annullamenti(filtri).then(
      (e) => {
        if (n !== ultima) return;
        elenco = e;
        quante = e.righe.length;
        // un periodo nuovo può non avere più l'operatore scelto: si torna a «tutti»
        const valido = operatoreValido(e.operatori, operatore);
        if (operatore && !valido) operatore = valido;
      },
      (x) => {
        if (n !== ultima) return;
        elenco = null;
        quante = 0;
        errore = messaggioErrore(x, 'Non riesco a caricare gli annullamenti.');
      },
    );
  });

  const alterna = (id: string) => (aperte[id] = !aperte[id]);
</script>

{#snippet persona(r: RigaAnnullamento)}
  {#if r.persona}
    {#if r.personaId && conClienti}<a class="pers" href={`#/clienti/${r.personaId}`}>{r.persona}</a>{:else}{r.persona}{/if}
  {:else}–{/if}
{/snippet}
{#snippet cQuando(r: RigaAnnullamento)}<span class="m nw">{quandoRiga(r.quando, oggi)}</span>{/snippet}
{#snippet cOperatore(r: RigaAnnullamento)}<span class="nw" class:muted={!r.da}>{chiDellaRiga(r)}</span>{/snippet}
{#snippet cCosa(r: RigaAnnullamento)}
  <span class="cosa-t"><span class="qd {tintaTipo(r.tipo)}" aria-hidden="true"><Icona nome={ICONA_TIPO[r.tipo]} /></span><span class="due-righe">{cosaDellaRiga(r)}</span></span>
{/snippet}
{#snippet cImporto(r: RigaAnnullamento)}<span class="num">{importoDellaRiga(r)}</span>{/snippet}
{#snippet cPersona(r: RigaAnnullamento)}<span class="due-righe">{@render persona(r)}</span>{/snippet}
{#snippet cMotivo(r: RigaAnnullamento)}<span class="due-righe" title={motivoDellaRiga(r)}>{motivoDellaRiga(r) || '–'}</span>{/snippet}
{#snippet sotto(r: RigaAnnullamento)}
  <div class="extra">
    {#if r.collegate.length}
      <button type="button" class="btn btn-sm btn-quieto" aria-expanded={!!aperte[r.id]} onclick={() => alterna(r.id)}>
        <Icona nome={aperte[r.id] ? 'su' : 'giu'} />{r.collegateTesto ?? `con ${r.collegate.length}`}
      </button>
    {/if}
    {#if restituitoDellaRiga(r, oggi)}<span class="pill">{restituitoDellaRiga(r, oggi)}</span>{/if}
  </div>
  {#if aperte[r.id] && r.collegate.length}
    <ul class="catena">
      {#each r.collegate as c (c.id)}<li><span>{catenaDellaRiga(c)}</span><span class="m">{importoDellaRiga(c)}</span></li>{/each}
    </ul>
  {/if}
{/snippet}

<div class="filtri">
  <select class="inp tendina" aria-label="Operatore" bind:value={operatore}>
    <option value="">Tutti gli operatori</option>
    {#each elenco?.operatori ?? [] as o (o.id)}<option value={o.id}>{o.nome}</option>{/each}
  </select>
  <select class="inp tendina" aria-label="Tipo" bind:value={tipo}>
    {#each tipi as t (t.id)}<option value={t.id}>{t.nome}</option>{/each}
  </select>
  {#if elenco}<span class="conto" role="status">{nQuanti(righe.length, 'annullamento', 'annullamenti')}</span>{/if}
</div>

{#if errore}
  <div class="card errore"><MessaggioBlocco testo={errore} /></div>
{:else if !elenco}
  <div class="card"><StatoVuoto caricamento /></div>
{:else}
  <Tabella {colonne} righe={ordinate} chiave={(r) => r.id} etichetta="Annullamenti" {ordine} {sotto} {haSotto} testoVuoto="Nessun annullamento nel periodo." />
{/if}

<style>
  .filtri { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8) var(--space-12); }
  .tendina { width: auto; max-width: 100%; min-width: 0; height: 44px; appearance: auto; }
  .conto { margin-left: auto; font-size: var(--text-sm); color: var(--muted); white-space: nowrap; }
  .errore { padding: var(--space-14) var(--space-16); }
  @media (max-width: 479px) { .tendina { flex: 1 1 100%; } .conto { margin-left: 0; } }
  @media (min-width: 480px) and (max-width: 639px) { .tendina { flex: 1 1 0; } }

  .qd { width: 28px; height: 28px; border-radius: var(--radius-sm); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; background: var(--area-x-bg); color: var(--area-x-fg); }
  .qd :global(.ic) { width: 16px; height: 16px; }
  .qd.cert { background: var(--area-m-bg); color: var(--area-m-fg); }
  .qd.abb { background: var(--cloro-soft); color: var(--cloro-ink); }
  .qd.tess { background: var(--area-a-bg); color: var(--area-a-fg); }
  .pers { font-weight: 600; text-decoration: none; }
  .due-righe { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  .m { font-size: var(--text-sm); }
  .nw { white-space: nowrap; }
  .num { font-family: var(--font-mono); font-weight: 500; white-space: nowrap; }
  .cosa-t { display: flex; align-items: center; gap: var(--space-8); font-weight: 600; min-width: 0; }
  /* sotto la riga: il pulsante della catena e i contanti restituiti */
  .extra { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-6); }
  .catena { list-style: none; margin: var(--space-6) 0 0 var(--space-4); padding: var(--space-6) var(--space-12); border-left: 2px solid var(--line); display: flex; flex-direction: column; gap: var(--space-4); font-size: var(--text-sm); }
  .catena li { display: flex; gap: var(--space-10); min-width: 0; }
  .catena li span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .catena .m { margin-left: auto; white-space: nowrap; }
</style>
