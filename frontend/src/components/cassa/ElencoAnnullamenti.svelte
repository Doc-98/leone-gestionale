<script lang="ts">
  import Icona from '../Icona.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import { api, messaggioErrore } from '../../lib/api';
  import {
    cosaDellaRiga, catenaDellaRiga, chiDellaRiga, ICONA_TIPO, importoDellaRiga, motivoDellaRiga, operatoreValido, opzioniTipo, quandoRiga,
    restituitoDellaRiga, tintaTipo, type ElencoAnnullamenti, type RigaAnnullamento,
  } from '../../lib/annullamenti';
  import { schermo } from '../../lib/schermo.svelte';
  import { sessione } from '../../lib/sessione.svelte';
  import { quanti as nQuanti } from '../../lib/plurali';

  /**
   * L'elenco «Annullamenti» di Incassi (ADR 0031, mockup variante B): tabella da 1024 px, righe a scheda sotto. Filtri
   * operatore e tipo a tendina; gli annulli a catena stanno dentro la riga che li ha causati («con 2 ricevute», si apre);
   * i contanti restituiti, nella riga del pagamento. Il periodo viene dalla barra della pagina; un periodo troppo lungo
   * (il server risponde 400 su due righe) si legge dentro la card.
   */
  let { da, a, oggi, operatore = $bindable(''), tipo = $bindable(''), quante = $bindable(0) }: {
    da: string; a: string; oggi: string; operatore?: string; tipo?: string;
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
{#snippet quadretto(r: RigaAnnullamento)}
  <span class="qd {tintaTipo(r.tipo)}" aria-hidden="true"><Icona nome={ICONA_TIPO[r.tipo]} /></span>
{/snippet}
{#snippet extra(r: RigaAnnullamento)}
  {#if r.collegate.length || restituitoDellaRiga(r, oggi)}
    <div class="extra">
      {#if r.collegate.length}
        <button type="button" class="btn btn-sm btn-quieto" aria-expanded={!!aperte[r.id]} onclick={() => alterna(r.id)}>
          <Icona nome={aperte[r.id] ? 'su' : 'giu'} />{r.collegateTesto ?? `con ${r.collegate.length}`}
        </button>
      {/if}
      {#if restituitoDellaRiga(r, oggi)}<span class="pill">{restituitoDellaRiga(r, oggi)}</span>{/if}
    </div>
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
{:else if !righe.length}
  <div class="card"><StatoVuoto testo="Nessun annullamento nel periodo." /></div>
{:else if schermo.larga}
  <div class="card tabella">
    <table>
      <thead><tr><th class="lbl">Quando</th><th class="lbl">Operatore</th><th class="lbl">Cosa</th><th class="lbl dx-t">Importo</th><th class="lbl">Persona</th><th class="lbl">Motivo</th></tr></thead>
      <tbody>
        {#each righe as r, i (r.id)}
          <tr class="p" class:alt={i % 2 === 1}>
            <td class="m nw">{quandoRiga(r.quando, oggi)}</td>
            <td class="nw" class:muted={!r.da}>{chiDellaRiga(r)}</td>
            <td><span class="cosa-t">{@render quadretto(r)}<span class="due-righe">{cosaDellaRiga(r)}</span></span>{@render extra(r)}</td>
            <td class="num">{importoDellaRiga(r)}</td>
            <td class="pers-c"><span class="due-righe">{@render persona(r)}</span></td>
            <td class="mot"><span class="due-righe" title={motivoDellaRiga(r)}>{motivoDellaRiga(r) || '–'}</span></td>
          </tr>
          {#if aperte[r.id]}
            {#each r.collegate as c (c.id)}
              <tr class="sub" class:alt={i % 2 === 1}>
                <td></td><td></td><td class="ind">{catenaDellaRiga(c)}</td><td class="num">{importoDellaRiga(c)}</td><td></td><td></td>
              </tr>
            {/each}
          {/if}
        {/each}
      </tbody>
    </table>
  </div>
{:else}
  <ul class="schede">
    {#each righe as r (r.id)}
      <li class="scheda">
        <div class="r1">
          {@render quadretto(r)}
          <div class="mid">
            <span class="cosa"><span class="cosa-n"><span class="nome-2r">{cosaDellaRiga(r)}</span></span>{#if r.importo != null}<span class="m imp-s">· {importoDellaRiga(r)}</span>{/if}</span>
            <span class="chi-p riga-p"><span class="pn nome-2r">{@render persona(r)}</span><span class="punto"> · </span><span class="qd-t">{quandoRiga(r.quando, oggi)}</span></span>
            {#if motivoDellaRiga(r)}<span class="mot-s" class:lib={!!r.motivoTesto}>{motivoDellaRiga(r)}</span>{/if}
            <span class="chi-p">{r.da ? `da ${r.da}` : chiDellaRiga(r)}</span>
          </div>
        </div>
        {@render extra(r)}
        {#if aperte[r.id] && r.collegate.length}
          <ul class="catena">
            {#each r.collegate as c (c.id)}<li><span>{catenaDellaRiga(c)}</span><span class="m">{importoDellaRiga(c)}</span></li>{/each}
          </ul>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .filtri { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8) var(--space-12); }
  .tendina { width: auto; max-width: 100%; min-width: 0; height: 44px; appearance: auto; }
  .conto { margin-left: auto; font-size: var(--text-sm); color: var(--muted); white-space: nowrap; }
  .errore { padding: var(--space-14) var(--space-16); }
  @media (max-width: 479px) { .tendina { flex: 1 1 100%; } .conto { margin-left: 0; } }
  @media (min-width: 480px) and (max-width: 639px) { .tendina { flex: 1 1 0; } }

  .qd { width: 36px; height: 36px; border-radius: var(--radius-sm); display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; background: var(--area-x-bg); color: var(--area-x-fg); }
  .qd :global(.ic) { width: 18px; height: 18px; }
  .qd.cert { background: var(--area-m-bg); color: var(--area-m-fg); }
  .qd.abb { background: var(--cloro-soft); color: var(--cloro-ink); }
  .qd.tess { background: var(--area-a-bg); color: var(--area-a-fg); }
  .pers { font-weight: 600; text-decoration: none; }
  .extra { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-6); }
  .due-righe { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }

  /* tabella, da 1024 px */
  .tabella { padding: 0; overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: var(--text-md); }
  th { text-align: left; padding: var(--space-10) var(--space-12); border-bottom: 1px solid var(--line); white-space: nowrap; }
  td { padding: var(--space-10) var(--space-12); border-top: 1px solid var(--line-soft); vertical-align: top; }
  tr:first-child td { border-top: none; }
  th:first-child, td:first-child { padding-left: var(--space-16); }
  th:last-child, td:last-child { padding-right: var(--space-16); }
  tr.alt td { background: color-mix(in srgb, var(--cloro) 7%, var(--surface)); }
  .nw { white-space: nowrap; }
  td.m { font-size: var(--text-sm); }
  .dx-t { text-align: right; }
  .num { text-align: right; font-family: var(--font-mono); font-weight: 500; white-space: nowrap; }
  .cosa-t { display: flex; align-items: center; gap: var(--space-8); font-weight: 600; min-width: 0; }
  .cosa-t .qd { width: 28px; height: 28px; }
  .cosa-t .qd :global(.ic) { width: 16px; height: 16px; }
  td .extra { margin-top: var(--space-6); padding-left: 36px; }
  .mot { max-width: 260px; }
  .pers-c { min-width: 130px; }
  tr.sub td { padding-top: var(--space-4); padding-bottom: var(--space-4); border-top: none; font-size: var(--text-sm); color: var(--muted); }
  tr.sub td.ind { padding-left: 48px; }

  /* righe a scheda, sotto i 1024 px */
  .schede { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-8); }
  .scheda { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-md); padding: var(--space-12) var(--space-14); display: flex; flex-direction: column; gap: var(--space-8); min-width: 0; }
  .r1 { display: flex; align-items: flex-start; gap: var(--space-12); min-width: 0; }
  .mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--space-2); }
  .cosa { display: flex; gap: var(--space-4); font-weight: 700; min-width: 0; }
  .cosa-n { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .imp-s { flex: none; font-weight: 500; white-space: nowrap; }
  .chi-p { font-size: var(--text-sm); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* persona e quando: da 480 px una riga con «…» sul nome; sotto, il nome su due righe e il quando sotto, intero */
  .riga-p { display: flex; }
  .qd-t { flex: none; white-space: nowrap; }
  @media (min-width: 480px) { .pn { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
  @media (max-width: 479px) { .riga-p { flex-direction: column; white-space: normal; } .punto { display: none; } }
  .mot-s { font-size: var(--text-sm); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mot-s.lib { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .scheda .extra { padding-left: 48px; }
  .catena { list-style: none; margin: 0 0 0 48px; padding: var(--space-6) var(--space-12); border-left: 2px solid var(--line); display: flex; flex-direction: column; gap: var(--space-4); font-size: var(--text-sm); }
  .catena li { display: flex; gap: var(--space-10); min-width: 0; }
  .catena li span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .catena .m { margin-left: auto; white-space: nowrap; }
</style>
