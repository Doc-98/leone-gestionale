<script lang="ts">
  import Icona from '../Icona.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import { daQuanto, motivoBreve, PROBLEMI, problema, rimedio, type DaSistemare, type Sistemato, type VistaSistemare } from '../../lib/banco';
  import { oraDi } from '../../lib/date';

  /**
   * «Da sistemare»: chi oggi è rimasto fuori e non è più passato, in quattro viste a scelta (schede con il rimedio,
   * righe con l'azione, pillole, colonne per motivo), e sotto lo storico di chi è stato sistemato. Un clic sul nome
   * riapre l'esito; l'azione porta dove si risolve (la scheda del cliente).
   */
  let {
    fuori,
    sistemati,
    vista,
    scelto,
    adesso,
    onapri,
    schede,
  }: {
    fuori: DaSistemare[];
    sistemati: Sistemato[];
    vista: VistaSistemare;
    scelto: string | null;
    adesso: Date;
    onapri: (passaggioId: string) => void;
    /** si possono aprire le schede dei clienti */
    schede: boolean;
  } = $props();

  const nome = (d: { persona: DaSistemare['persona']; codice: string }) => (d.persona ? `${d.persona.nome} ${d.persona.cognome}` : `Braccialetto ${d.codice}`);
  const iniziali = (d: { persona: DaSistemare['persona'] }) => (d.persona ? `${d.persona.nome[0] ?? ''}${d.persona.cognome[0] ?? ''}`.toUpperCase() : '?');
  const tipoDi = (d: DaSistemare) => PROBLEMI.find((x) => x.id === problema(d.motivi))!;
  const cosa = (s: Sistemato) => `Fermato alle ${oraDi(s.fermatoIl)} per «${motivoBreve(s.motivi)}» · passato alle ${oraDi(s.passatoIl)}`;

  // per motivo: ancora fuori o sistemati
  let vediSistemati = $state(false);
  const colonne = $derived(PROBLEMI.map((p) => ({ ...p, voci: fuori.filter((d) => problema(d.motivi) === p.id) })).filter((c) => c.voci.length || c.id !== 'altro'));
</script>

{#snippet azione(d: DaSistemare)}
  {#if schede}{@const r = rimedio(d)}<a class="btn btn-secondary btn-sm rimedio" href={r.href}><Icona nome="freccia" />{r.azione}</a>{/if}
{/snippet}

{#snippet storico(classe: string)}
  {#if sistemati.length}
    <h3 class="lbl sotto-titolo">Sistemati oggi · {sistemati.length}</h3>
    <ul class="sistemati {classe}">
      {#each sistemati as s (s.passaggioId)}
        <li title={cosa(s)}>
          <span class="spunta" aria-hidden="true"><Icona nome="check" /></span>
          <span class="s-testo"><span class="s-nome">{nome(s)}</span><span class="s-cosa">{classe === 'pillole' ? motivoBreve(s.motivi) : cosa(s)}</span></span>
          <span class="m ora">{oraDi(s.passatoIl)}</span>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#if vista === 'motivi'}
  <div class="seg scelta" role="group" aria-label="Quali mostrare">
    <button type="button" aria-pressed={!vediSistemati} onclick={() => (vediSistemati = false)}>Ancora fuori · {fuori.length}</button>
    <button type="button" aria-pressed={vediSistemati} onclick={() => (vediSistemati = true)}>Sistemati oggi · {sistemati.length}</button>
  </div>
{/if}

{#if !fuori.length && !(vista === 'motivi' && vediSistemati)}
  <div class="card"><StatoVuoto testo="Nessuno è rimasto fuori." /></div>
{:else if vista === 'schede'}
  <ul class="schede">
    {#each fuori as d (d.passaggioId)}
      {@const t = tipoDi(d)}
      <li class="scheda" class:scelto={d.passaggioId === scelto}>
        <span class="testa">
          <span class="ico" aria-hidden="true"><Icona nome={t.icona} /></span>
          <span class="chi">
            <button type="button" class="nome" onclick={() => onapri(d.passaggioId)}>{nome(d)}</button>
            <span class="m ora">{oraDi(d.istante)} · fuori da {daQuanto(d.primaVolta, adesso)}{d.volte > 1 ? ` · ${d.volte} volte` : ''}</span>
          </span>
        </span>
        {#each d.motivi as m (m.codice + m.messaggio)}
          <span class="motivo"><span class="m-testo">{m.messaggio}</span><span class="m-rimedio">{m.rimedio}</span></span>
        {/each}
        <span class="piede">{@render azione(d)}<span class="grow"></span><button type="button" class="btn btn-secondary btn-sm" onclick={() => onapri(d.passaggioId)}><Icona nome="freccia" />Riapri l'esito</button></span>
      </li>
    {/each}
  </ul>
  {@render storico('schede')}
{:else if vista === 'righe'}
  <div class="card righe">
    {#each fuori as d (d.passaggioId)}
      <div class="riga" class:scelto={d.passaggioId === scelto}>
        <span class="iniziali" aria-hidden="true">{iniziali(d)}</span>
        <span class="chi">
          <span class="r-testa"><button type="button" class="nome" onclick={() => onapri(d.passaggioId)}>{nome(d)}</button>
            <span class="m ora">{oraDi(d.istante)} · fuori da {daQuanto(d.primaVolta, adesso)}</span></span>
          <span class="motivi">{#each d.motivi as m (m.codice + m.messaggio)}<span class="pill ferma" title={m.messaggio}><span class="p-t">{m.messaggio}</span></span>{/each}</span>
        </span>
        {@render azione(d)}
      </div>
    {/each}
  </div>
  {@render storico('righe')}
{:else if vista === 'pillole'}
  <div class="pillole">
    {#each fuori as d (d.passaggioId)}
      <button type="button" class="pillola" class:scelto={d.passaggioId === scelto} title={d.motivi.map((m) => m.messaggio).join(' · ')} onclick={() => onapri(d.passaggioId)}>
        <span class="iniziali" aria-hidden="true">{iniziali(d)}</span>
        <span class="p-testo"><span class="nome">{nome(d)}</span><span class="p-motivo">{motivoBreve(d.motivi)} <span class="m ora">· {oraDi(d.istante)}</span></span></span>
      </button>
    {/each}
  </div>
  {@render storico('pillole')}
{:else if !vediSistemati}
  <div class="colonne">
    {#each colonne as c (c.id)}
      <div class="card colonna">
        <span class="c-testa"><span class="ico piccola" aria-hidden="true"><Icona nome={c.icona} /></span><span class="lbl">{c.nome}</span><span class="grow"></span><b class="c-n">{c.voci.length}</b></span>
        {#each c.voci as d (d.passaggioId)}
          <button type="button" class="riga-da-sistemare" class:scelto={d.passaggioId === scelto} onclick={() => onapri(d.passaggioId)}>
            <span class="v-testa"><span class="nome">{nome(d)}</span><span class="m ora">{oraDi(d.istante)}</span></span>
            <span class="v-motivo">{motivoBreve(d.motivi)}</span>
          </button>
        {:else}
          <StatoVuoto testo="Nessuno." />
        {/each}
      </div>
    {/each}
  </div>
{:else}
  {#if sistemati.length}
    <ul class="sistemati righe-s card">
      {#each sistemati as s (s.passaggioId)}
        <li><span class="spunta" aria-hidden="true"><Icona nome="check" /></span><span class="s-testo"><span class="s-nome">{nome(s)}</span><span class="s-cosa">{cosa(s)}</span></span><span class="m ora">{oraDi(s.passatoIl)}</span></li>
      {/each}
    </ul>
  {:else}
    <div class="card"><StatoVuoto testo="Nessuno sistemato, per ora." /></div>
  {/if}
{/if}

<style>
  .nome, .pillola, .riga-da-sistemare { font: inherit; color: inherit; text-align: left; }
  .nome { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  button.nome { border: none; background: none; padding: 0; cursor: pointer; color: var(--ink); }
  button.nome:hover { text-decoration: underline; }
  .ora { font-size: var(--text-xs); color: var(--muted); font-weight: 400; }
  .iniziali { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; flex-shrink: 0; background: var(--ferma); color: var(--on-danger); font-size: 11px; font-weight: 700; }
  .ico { width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; flex-shrink: 0; background: var(--ferma-bg); color: var(--ferma); }
  .ico.piccola { width: 28px; height: 28px; border-radius: 8px; }
  .scelta { grid-template-columns: 1fr 1fr; max-width: 320px; }
  .sotto-titolo { margin: var(--space-8) 0 0; }

  /* schede */
  .schede { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: var(--space-10); }
  .scheda { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-14) var(--space-12) var(--space-16); border-radius: var(--radius-md);
    background: var(--surface); box-shadow: inset 4px 0 0 var(--ferma), inset 0 0 0 1px var(--line); }
  .scheda.scelto { background: var(--cloro-soft); color: var(--cloro-ink); box-shadow: inset 4px 0 0 var(--ferma), inset 0 0 0 2px var(--cloro); }
  .scheda.scelto .testa { padding-right: var(--space-20); }
  .testa { display: flex; align-items: center; gap: var(--space-10); min-width: 0; }
  .chi { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
  .motivo { display: flex; flex-direction: column; gap: 2px; padding-top: var(--space-8); border-top: 1px solid var(--line-soft); font-size: var(--text-sm); }
  .m-testo { font-weight: 700; color: var(--ferma); }
  .m-rimedio { color: var(--muted); }
  .piede { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-8); margin-top: auto; }

  /* righe */
  .righe { padding: 0; overflow: hidden; }
  .riga { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: var(--space-12); align-items: center; padding: var(--space-12) var(--space-16);
    border-top: 1px solid var(--line-soft); box-shadow: inset 3px 0 0 var(--ferma); }
  .riga:first-child { border-top: none; }
  .riga.scelto { padding-right: calc(var(--space-16) + var(--space-16) + var(--space-8)); background: var(--cloro-soft); color: var(--cloro-ink);
    box-shadow: inset 3px 0 0 var(--ferma), inset 0 0 0 2px var(--cloro); }
  .r-testa { display: flex; align-items: baseline; gap: var(--space-8); flex-wrap: wrap; }
  @media (max-width: 479px) {
    .riga { grid-template-columns: auto minmax(0, 1fr); }
    .riga > .rimedio { grid-column: 1 / -1; justify-self: start; }
  }
  .motivi { display: flex; gap: var(--space-6); flex-wrap: wrap; margin-top: 4px; min-width: 0; }
  /* motivo e importo vanno a capo: mai tagliati con «…» */
  .motivi .pill { max-width: 100%; min-width: 0; height: auto; white-space: normal; padding-block: 2px; }
  .p-t { min-width: 0; white-space: normal; overflow-wrap: anywhere; }
  /* il rimedio: pulsante piccolo chiaro, bordato di `ferma` (mai un link, mai pieno accanto alle pillole rosse) */
  .rimedio { color: var(--ferma); border-color: color-mix(in srgb, var(--ferma) 45%, transparent); text-decoration: none; }
  .rimedio :global(.ic) { color: inherit; }

  /* pillole */
  .pillole { display: flex; flex-wrap: wrap; gap: var(--space-8); padding: var(--space-12); border-radius: var(--radius-md); background: var(--ferma-bg);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ferma) 35%, transparent); }
  .pillola { display: inline-flex; align-items: center; gap: var(--space-10); padding: 5px 14px 5px 5px; border: none; border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--surface) 70%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ferma) 35%, transparent); cursor: pointer; max-width: 100%; }
  .pillola.scelto { padding-right: calc(var(--space-16) + var(--space-12)); background: var(--cloro-soft); color: var(--cloro-ink); box-shadow: inset 0 0 0 2px var(--cloro); }
  .p-testo { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
  .p-motivo { font-size: var(--text-xs); font-weight: 600; color: var(--ferma); }

  /* per motivo */
  .colonne { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: var(--space-10); }
  .colonna { padding: var(--space-12); display: flex; flex-direction: column; gap: var(--space-8); }
  .c-testa { display: flex; align-items: center; gap: var(--space-8); }
  .c-n { color: var(--ferma); }
  .riga-da-sistemare { width: 100%; display: flex; flex-direction: column; gap: 3px; min-height: 56px; padding: var(--space-8) var(--space-10); border: none; border-radius: var(--radius-sm);
    background: var(--ferma-bg); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ferma) 30%, transparent); cursor: pointer; }
  .riga-da-sistemare.scelto { padding-right: calc(var(--space-16) + var(--space-12)); background: var(--cloro-soft); color: var(--cloro-ink); box-shadow: inset 0 0 0 2px var(--cloro); }
  .v-testa { display: flex; align-items: baseline; gap: var(--space-8); }
  .v-testa .nome { flex: 1; font-size: var(--text-sm); }
  .v-motivo { font-size: var(--text-xs); font-weight: 600; color: var(--ferma); }

  /* sistemati */
  .sistemati { list-style: none; margin: 0; padding: 0; }
  .sistemati li { display: flex; align-items: center; gap: var(--space-10); min-width: 0; }
  .spunta { width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; flex-shrink: 0; background: var(--surface-sunken); color: var(--passa); }
  .spunta :global(.ic) { width: 15px; height: 15px; }
  .s-testo { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
  .s-nome { font-weight: 600; font-size: var(--text-sm); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .s-cosa { font-size: var(--text-xs); color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sistemati.schede { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: var(--space-8); }
  .sistemati.schede li { padding: 9px 12px 9px 14px; border-radius: var(--radius-md); background: var(--surface); box-shadow: inset 4px 0 0 var(--passa), inset 0 0 0 1px var(--line); }
  .sistemati.righe, .sistemati.righe-s { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-lg, 16px); overflow: hidden; }
  .sistemati.righe li, .sistemati.righe-s li { padding: 9px var(--space-16); border-top: 1px solid var(--line-soft); }
  .sistemati.righe li:first-child, .sistemati.righe-s li:first-child { border-top: none; }
  .sistemati.pillole { display: flex; flex-wrap: wrap; gap: var(--space-6); padding: 0; background: none; box-shadow: none; }
  .sistemati.pillole li { padding: 3px 10px 3px 4px; border-radius: var(--radius-pill); background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); }
  .sistemati.pillole .spunta { width: 20px; height: 20px; border-radius: 50%; background: none; }
  .sistemati.pillole .s-testo { flex-direction: row; gap: var(--space-6); align-items: baseline; }
  .sistemati.pillole .s-cosa { max-width: 140px; }
</style>
