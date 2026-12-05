<script lang="ts">
  import Icona from '../Icona.svelte';
  import Azione from '../Azione.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import MostraTutto from '../MostraTutto.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import { api, type GruppoRiepilogo, type Riepilogo } from '../../lib/api';
  import { formatOre } from '../../lib/date';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';
  import { euroColonna } from '../../lib/numeri';
  import { opzioniGruppi, PERSONE_VISIBILI, riquadriStaff, TUTTI_I_GRUPPI } from '../../lib/ore';
  import { quanti } from '../../lib/plurali';

  /**
   * Le ore dello staff (variante C del mockup, ADR 0022): i gruppi che l'utente vede, uno o tutti insieme. Con più gruppi,
   * «Tutti i gruppi» mostra una riga per gruppo e tutto il personale; dentro un gruppo, le sue persone. Ogni persona si
   * apre con il calcolo e il suo foglio ore. Il gruppo si sceglie da una tendina («Tutti i gruppi» per prima: i gruppi
   * possono essere più di tre). I file (.zip, .csv) stanno nella barra di pagina, non qui.
   */
  let { mese, tutti, delGruppo, prima, gruppo = $bindable(), puoTariffe, messaggio = null }: {
    mese: string;
    tutti: Riepilogo;
    delGruppo: Riepilogo | null;
    prima: Riepilogo | null;
    gruppo: string | null;
    puoTariffe: boolean;
    /** Il messaggio della pagina, se è per la card delle persone (`dove: 'gruppo'`) */
    messaggio?: MessaggioPagina | null;
  } = $props();

  let aperto = $state<string | null>(null);
  let cerca = $state('');
  let tutte = $state(false);

  /** Un gruppo scelto di cui i dati non sono ancora arrivati (o non sono arrivati per un errore): non si mostrano quelli di tutti. */
  const inAttesa = $derived(!!gruppo && !delGruppo);
  const r = $derived(gruppo && delGruppo ? delGruppo : tutti);
  const scelto = $derived(tutti.gruppi.find((g) => g.id === gruppo) ?? null);
  const piuGruppi = $derived(tutti.gruppi.length > 1);
  const persone = $derived(r.righe.filter((x) => !cerca.trim() || x.persona.nome.toLowerCase().includes(cerca.trim().toLowerCase()))
    .sort((a, b) => b.ore - a.ore || a.persona.nome.localeCompare(b.persona.nome, 'it')));
  const riquadri = $derived(riquadriStaff({ r, tutti, prima, gruppo, piuGruppi }));
  const visibili = $derived(tutte ? persone : persone.slice(0, PERSONE_VISIBILI));
  const quota = (g: GruppoRiepilogo) => (tutti.totaleOre ? (g.ore / tutti.totaleOre) * 100 : 0);
  const notaGruppo = (g: GruppoRiepilogo) =>
    g.turniScoperti ? quanti(g.turniScoperti, 'turno scoperto', 'turni scoperti')
    : g.tariffeMancanti ? `${quanti(g.tariffeMancanti, 'persona', 'persone')} senza tariffa` : 'tutto in ordine';
  const iniziali = (n: string) => n.split(' ').map((x) => x[0]).join('').slice(0, 2);
  const scegli = (id: string | null) => {
    gruppo = id || null;
    aperto = null;
    tutte = false;
  };
</script>

{#if tutti.senzaGruppi}
  <div class="card vuota"><StatoVuoto testo="Nessuna mansione assegnata." spiega={{ tema: 'le mansioni', testo: 'Chiedi alla direzione di assegnartene una.' }} /></div>
{:else}
{#if piuGruppi}
  <select class="inp gruppi" aria-label="Gruppo di staff" value={gruppo ?? TUTTI_I_GRUPPI} onchange={(e) => scegli(e.currentTarget.value)}>
    {#each opzioniGruppi(tutti.gruppi) as o (o.id)}<option value={o.id}>{o.nome}</option>{/each}
  </select>
{:else if tutti.gruppi.length === 1}
  <span class="muted small">Gruppo: <b>{tutti.gruppi[0].nome}</b>{#if tutti.gruppi[0].eliminato} <span class="tag t-soft">eliminata</span>{/if}</span>
{/if}

{#if inAttesa}
  <div class="card tabella">
    {#if messaggioIn(messaggio, 'gruppo')}<div class="mess"><MessaggioBlocco testo={messaggio!.testo} tipo={messaggio!.tipo} chiave={messaggio} /></div>{:else}<StatoVuoto caricamento />{/if}
  </div>
{:else}
<div class="riep">
  {#each riquadri as q (q.etichetta)}
    <div class="tile" class:t-hero={q.hero} class:t-warn={q.warn}><span class="lbl">{q.etichetta}</span><span class="v">{q.valore}</span><span class="n">{q.nota}</span></div>
  {/each}
</div>

{#if piuGruppi && !gruppo}
  <section class="sezione">
    <h2 class="titolo-card">Per gruppo</h2>
    <div class="card tabella">
      <div class="gg intest lbl"><span>Gruppo</span><span>Coordina</span><span>Persone</span><span class="dx">Ore</span><span class="dx">Compensi</span><span>Quota</span><span></span></div>
      {#each tutti.gruppi as g, i (g.id)}
        <button type="button" class="gg riga" class:pari={i % 2 === 1} onclick={() => scegli(g.id)}>
          <span class="chi"><b class="nome-g"><span class="nm">{g.nome}</span>{#if g.eliminato}<span class="tag t-soft">eliminata</span>{/if}</b><span class="small" class:warn={g.turniScoperti || g.tariffeMancanti}>{notaGruppo(g)}</span></span>
          <span class="muted small nome">{g.coordinatori.length ? g.coordinatori.join(', ') : '—'}</span>
          <span class="m">{g.persone}</span>
          <span class="m dx">{formatOre(g.ore)} h</span>
          <span class="m dx">{euroColonna(g.compenso)}</span>
          <span class="quota"><i style:width="{quota(g)}%"></i></span>
          <Icona nome="dx" />
        </button>
      {/each}
    </div>
  </section>
{/if}

<section class="sezione">
  <div class="testa">
    <h2 class="titolo-card">{#if scelto}{scelto.nome}{#if scelto.eliminato} <span class="tag t-soft">eliminata</span>{/if}{:else}{piuGruppi ? 'Tutto il personale' : 'Lo staff'}{/if}</h2>
    <span class="grow"></span>
    <input class="inp cerca" type="search" bind:value={cerca} placeholder="Cerca per nome" aria-label="Cerca per nome" />
  </div>
  <div class="card tabella">
    {#if messaggioIn(messaggio, 'gruppo')}<div class="mess"><MessaggioBlocco testo={messaggio!.testo} tipo={messaggio!.tipo} chiave={messaggio} /></div>{/if}
    <div class="gp intest lbl"><span>Persona</span><span>{piuGruppi && !gruppo ? 'Gruppo' : 'Voci'}</span><span>Turni</span><span class="dx">Ore</span><span class="dx">Compenso</span><span></span></div>
    {#each visibili as p, i (p.persona.id)}
      <div class="persona" class:pari={i % 2 === 1} class:aperta={aperto === p.persona.id}>
        <button type="button" class="gp riga" aria-expanded={aperto === p.persona.id} onclick={() => (aperto = aperto === p.persona.id ? null : p.persona.id)}>
          <span class="chi riga-av"><span class="av" aria-hidden="true">{iniziali(p.persona.nome)}</span><b class="nome-p">{p.persona.nome}</b></span>
          <span class="small muted nome">{piuGruppi && !gruppo ? p.gruppo ?? '—' : p.voci.map((v) => v.mansione).join(', ')}</span>
          <span class="m">{p.turni}</span>
          <span class="m dx">{formatOre(p.ore)} h</span>
          <span class="m dx" class:warn={p.tariffaMancante}>{p.tariffaMancante ? 'manca tariffa' : euroColonna(p.compenso)}</span>
          <Icona nome="dx" />
        </button>
        {#if aperto === p.persona.id}
          <div class="dett">
            <span class="voci-ore">
              {#each p.voci as v (v.mansione + v.euroOra)}
                <span class="m small">{v.mansione}: {formatOre(v.ore)} h × {v.euroOra == null ? 'tariffa mancante' : `${euroColonna(v.euroOra)} = ${euroColonna(v.compenso)}`}</span>
              {/each}
            </span>
            <span class="azioni">
              {#if p.tariffaMancante && puoTariffe}<a class="btn btn-secondary btn-sm" href="#/postazioni"><Icona nome="freccia" />Imposta la tariffa</a>{/if}
              <Azione icona="scarica" href={api.urlFoglioOrePersona(p.persona.id, mese)} download etichetta={`Scarica il foglio ore di ${p.persona.nome} (.xlsx)`} />
            </span>
          </div>
        {/if}
      </div>
    {:else}
      <StatoVuoto testo={cerca ? 'Nessuno con questo nome.' : 'Nessun turno nel mese.'} />
    {/each}
    {#if persone.length > PERSONE_VISIBILI}
      <div class="altri"><MostraTutto bind:aperto={tutte} tutto={`Mostra tutte le ${persone.length} persone`} solo={`Solo le prime ${PERSONE_VISIBILI}`} /></div>
    {/if}
    <div class="gp totale"><span>Totale</span><span></span><span class="m">{r.righe.reduce((s, x) => s + x.turni, 0)}</span><span class="m dx">{formatOre(r.totaleOre)} h</span><span class="m dx">{euroColonna(r.totaleCompenso)}</span><span></span></div>
  </div>
</section>
{/if}
{/if}

<style>
  .gruppi { width: auto; max-width: 100%; align-self: flex-start; appearance: auto; }
  .nome-g .tag, h2 .tag, .muted .tag { margin-left: var(--space-6); text-transform: none; letter-spacing: 0; vertical-align: middle; }
  .nome-g { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-4) var(--space-8); min-width: 0; }
  .nome-g .nm { min-width: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; word-break: break-word; }
  .nome-g .tag { flex-shrink: 0; margin-left: 0; }
  /* quattro riquadri da 900 px in su, due sotto: a 320 px «7.203,91 €» e le note stanno interi (la cifra si rimpicciolisce da sola) */
  .riep { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .testa { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-10); }
  .testa h2 { margin: 0; }
  .sezione { display: flex; flex-direction: column; gap: var(--space-8); }
  .sezione h2 { margin: 0; }
  .cerca { width: 240px; }
  .vuota { overflow: hidden; }
  .tabella { padding: 0; overflow: hidden; }
  .mess { padding: var(--space-10) var(--space-12) 0; }
  .gg { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) 80px 90px 120px 90px 20px; gap: var(--space-16); align-items: center; }
  .gp { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) 60px 90px 120px 20px; gap: var(--space-16); align-items: center; }
  .intest { padding: var(--space-12) var(--space-16); border-bottom: 1px solid var(--line); }
  .riga { width: 100%; padding: var(--space-12) var(--space-16); border: none; background: none; font: inherit; color: var(--ink); text-align: left; cursor: pointer; font-size: var(--text-md); }
  .gg.riga + .gg.riga, .persona + .persona { border-top: 1px solid var(--line); }
  .pari, .persona.pari { background: color-mix(in srgb, var(--cloro) 7%, var(--surface)); }
  .persona.aperta { background: var(--cloro-soft); }
  .riga :global(.ic) { width: 18px; height: 18px; color: var(--muted); transition: transform 0.15s; }
  .persona .riga[aria-expanded='true'] :global(.ic) { transform: rotate(90deg); }
  .chi { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .riga-av { flex-direction: row; align-items: center; gap: var(--space-10); }
  /* avatar neutro, come nella Gestione */
  .av { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-sunken); color: var(--ink); font-size: var(--text-2xs); font-weight: 700; flex-shrink: 0; }
  .nome, .nome-p { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .dx { text-align: right; }
  .m { white-space: nowrap; }
  .warn { color: var(--warn); font-weight: 600; }
  .quota { height: 8px; border-radius: var(--radius-pill); background: var(--surface-sunken); overflow: hidden; }
  .quota i { display: block; height: 100%; background: var(--cloro); }
  .dett { padding: 0 var(--space-16) var(--space-14) 56px; display: flex; flex-wrap: wrap; gap: var(--space-10) var(--space-20); align-items: flex-end; }
  .voci-ore { flex: 1 1 280px; display: flex; flex-direction: column; gap: var(--space-4); overflow: hidden; color: var(--muted); }
  .azioni { display: flex; gap: var(--space-8); align-items: center; }
  .azioni a.btn { text-decoration: none; }
  .totale { padding: var(--space-12) var(--space-16); border-top: 1px solid var(--line); background: var(--surface-sunken); font-weight: 700; font-size: var(--text-md); }
  .altri { padding: var(--space-4) var(--space-8); border-top: 1px solid var(--line-soft); }
  @media (max-width: 900px) {
    .riep { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .gg { grid-template-columns: minmax(0, 1fr) 90px 20px; }
    .gg > :nth-child(2), .gg > :nth-child(3), .gg > :nth-child(5), .gg > :nth-child(6) { display: none; }
    .gp { grid-template-columns: minmax(0, 1fr) 70px 100px 20px; }
    .gp > :nth-child(2), .gp > :nth-child(3) { display: none; }
    .cerca { width: 100%; }
    .dett { padding-left: var(--space-16); }
  }
  /* telefono: il nome ha due righe prima dei puntini; ore e compenso, interi, una sopra l'altra; l'intestazione non serve */
  @media (max-width: 600px) {
    .gp { grid-template-columns: minmax(0, 1fr) auto 18px; gap: var(--space-2) var(--space-10); }
    .gp > :nth-child(1) { grid-row: 1 / span 2; grid-column: 1; }
    .gp > :nth-child(4) { grid-row: 1; grid-column: 2; }
    .gp > :nth-child(5) { grid-row: 2; grid-column: 2; }
    .gp > :nth-child(6) { grid-row: 1 / span 2; grid-column: 3; }
    .gp.intest { display: none; }
    .nome-p { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; white-space: normal; overflow-wrap: anywhere; }
    .gp.totale > :nth-child(1) { align-self: center; }
  }
</style>
