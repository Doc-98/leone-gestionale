<script lang="ts">
  import { untrack } from 'svelte';
  import Avatar from '../components/Avatar.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import { api, type PersonaBreve, type TipoRichiesta, type Turno } from '../lib/api';
  import { aggiungiGiorni, iso, ora } from '../lib/date';
  import { impila } from '../lib/impila';
  import { quando } from '../lib/richieste';
  import { areaDi, occupato } from '../lib/turni';

  /**
   * «Chiedi un cambio» su un mio turno (mockup di ottobre 2026), nel `ModuloFoglio` del foglio aperto dalla pagina (il titolo
   * con data e orario del turno lo mette lei): prima si sceglie cosa (sostituzione, scambio, cambio orario), poi i dettagli.
   * La sostituzione parte aperta a tutti; si può chiedere a un collega preciso, e chi è già in turno in quell'orario si
   * vede subito. L'errore del salvataggio resta nel foglio; il «fatto» lo dice `fatto`, nella card del turno.
   */
  let { turno, fatto, chiudi }: {
    turno: Turno; fatto: (messaggio: string) => void; chiudi: () => void;
  } = $props();

  let tipo = $state<TipoRichiesta | null>(null);
  // il form parte dall'orario attuale del turno e poi vive di vita propria
  let nuovoInizio = $state(untrack(() => ora(turno.inizio)));
  let nuovoFine = $state(untrack(() => ora(turno.fine)));
  let collegaId = $state(''); // vuoto = sostituzione aperta a tutti
  let turnoCollegaId = $state('');
  let messaggio = $state('');

  let colleghi = $state<PersonaBreve[]>([]);
  let turniColleghi = $state<Turno[]>([]);
  api.colleghi().then((c) => (colleghi = c)).catch(() => {});
  api.turniStaff(iso(new Date()), aggiungiGiorni(iso(new Date()), 45)).then((t) => (turniColleghi = t)).catch(() => {});
  // Solo i turni dei colleghi (l'elenco dello staff comprende anche i miei)
  const scambiabili = $derived(turniColleghi.filter((t) => colleghi.some((c) => c.id === t.persona?.id)));

  const TIPI: { id: TipoRichiesta; nome: string; desc: string; icona: 'persona' | 'scambio' | 'ore' }[] = [
    { id: 'SOSTITUZIONE', nome: 'Sostituzione', desc: 'Quel giorno non ci sei: lo fa un collega', icona: 'persona' },
    { id: 'SCAMBIO', nome: 'Scambio', desc: 'Fai un suo turno, lui fa il tuo', icona: 'scambio' },
    { id: 'CAMBIO_ORARIO', nome: 'Cambio orario', desc: 'Stesso turno, inizio o fine diversi', icona: 'ore' },
  ];

  async function invia() {
    if (!tipo) return;
    await api.creaRichiesta({
      tipo,
      turnoId: turno.id,
      nuovoInizio: tipo === 'CAMBIO_ORARIO' ? nuovoInizio : null,
      nuovoFine: tipo === 'CAMBIO_ORARIO' ? nuovoFine : null,
      collegaId: tipo === 'SOSTITUZIONE' && collegaId ? collegaId : null,
      turnoCollegaId: tipo === 'SCAMBIO' ? turnoCollegaId : null,
      messaggio: messaggio || null,
    });
    fatto(
      tipo === 'CAMBIO_ORARIO' ? 'Richiesta inviata: ora la deve approvare il coordinatore.'
      : tipo === 'SCAMBIO' ? 'Proposta di scambio inviata al collega.'
      : collegaId ? 'Richiesta inviata al collega.' : 'Richiesta pubblicata: la vede chi è libero in quell\'orario.',
    );
  }
  const nomeCollega = $derived(colleghi.find((c) => c.id === collegaId)?.nome.split(' ')[0]);
  const primario = $derived(tipo === 'SOSTITUZIONE' ? (collegaId ? `Chiedi a ${nomeCollega}` : 'Chiedi a tutti') : tipo === 'SCAMBIO' ? 'Proponi lo scambio' : 'Chiedi il cambio orario');
  const iniziali = (nome: string) => nome.split(' ').map((x) => x[0]).join('').slice(0, 2);
</script>

<ModuloFoglio {primario} {chiudi} onsalva={invia} lavoroTesto="Mando…" senzaPrimario={!tipo} disabilitato={tipo === 'SCAMBIO' && !turnoCollegaId}>
  <div class="card riepilogo ar-{areaDi(turno.postazione)}"><span class="segno-area"></span><b class="postazione">{turno.postazione}</b></div>

  {#if !tipo}
    <div class="scelte">
      {#each TIPI as k (k.id)}
        <button type="button" class="scelta" onclick={() => (tipo = k.id)}>
          <span class="icona"><Icona nome={k.icona} /></span>
          <span class="grow"><b>{k.nome}</b><span class="muted small">{k.desc}</span></span>
          <Icona nome="dx" />
        </button>
      {/each}
    </div>
  {:else}
    <div class="field">
      <div class="seg" style:--n={3} use:impila role="group" aria-label="Tipo di richiesta">
        {#each TIPI as k (k.id)}<button type="button" aria-pressed={tipo === k.id} onclick={() => (tipo = k.id)}>{k.nome}</button>{/each}
      </div>
    </div>

    {#if tipo === 'SOSTITUZIONE'}
      <div class="field">
        <span class="lbl titolo-c">A chi la chiedi<Fumetto tema="la sostituzione">Se un collega accetta, la richiesta passa al coordinatore, che conferma chi ti sostituisce.</Fumetto></span>
        <div class="colleghi" role="radiogroup" aria-label="A chi chiedi la sostituzione">
          <button type="button" role="radio" aria-checked={collegaId === ''} class="collega" class:scelto={collegaId === ''} onclick={() => (collegaId = '')}>
            <Avatar iniziali="··" misura={30} /><span class="testo"><span class="nome">Chiunque sia libero</span><span class="stato small">aperta a tutti</span></span>
          </button>
          {#each colleghi as c (c.id)}
            {@const occ = occupato(c.id, turno, turniColleghi)}
            <button type="button" role="radio" aria-checked={collegaId === c.id} class="collega" class:scelto={collegaId === c.id}
                    disabled={!!occ} onclick={() => (collegaId = c.id)}>
              <Avatar iniziali={iniziali(c.nome)} misura={30} /><span class="testo"><span class="nome">{c.nome}</span>
                <span class="stato small" class:occupato={!!occ}>{occ ? `in turno alle ${ora(occ.inizio)}` : 'libero'}</span></span>
            </button>
          {/each}
        </div>
      </div>
    {:else if tipo === 'SCAMBIO'}
      <label class="field"><span class="lbl">Con quale turno</span>
        <select class="inp" bind:value={turnoCollegaId} required>
          <option value="" disabled>Scegli il turno di un collega</option>
          {#each scambiabili as t (t.id)}<option value={t.id}>{t.persona?.nome} · {quando(t)} · {t.postazione}</option>{/each}
        </select>
      </label>
    {:else}
      <div class="due">
        <label class="field"><span class="lbl">Nuovo inizio</span><input class="inp m" type="time" bind:value={nuovoInizio} required /></label>
        <label class="field"><span class="lbl">Nuova fine</span><input class="inp m" type="time" bind:value={nuovoFine} required /></label>
      </div>
    {/if}

    <label class="field"><span class="lbl">Messaggio (facoltativo)</span>
      <input class="inp" bind:value={messaggio} maxlength="500" placeholder="es. ho un esame" /></label>
  {/if}
</ModuloFoglio>

<style>
  .riepilogo { display: flex; align-items: center; gap: var(--space-8); padding: var(--space-12) var(--space-14); min-width: 0; }
  .postazione { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); }
  .due { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-10); }
  .scelte { display: flex; flex-direction: column; gap: var(--space-8); }
  .scelta { display: flex; align-items: center; gap: var(--space-12); padding: var(--space-12) var(--space-14); border-radius: var(--radius-md); border: 1px solid var(--line);
    background: var(--surface); color: var(--ink); text-align: left; cursor: pointer; font: inherit; width: 100%; }
  .scelta b { display: block; font-size: var(--text-md); }
  .scelta .icona { width: 38px; height: 38px; border-radius: var(--radius-sm); display: grid; place-items: center; background: var(--cloro-soft); color: var(--cloro-ink); flex-shrink: 0; }
  .scelta > :global(.ic:last-child) { color: var(--muted); }
  .colleghi { display: flex; flex-direction: column; gap: var(--space-6); max-height: 300px; overflow-y: auto; }
  /* il fondo e il bordo del collega scelto sono di `.scelto` (app.css); a destra c'è posto per il segno check */
  .collega { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-8) calc(var(--space-8) + var(--space-16) + var(--space-8)) var(--space-8) var(--space-12); border-radius: var(--radius-md); border-width: 1px; border-style: solid;
    cursor: pointer; font: inherit; min-height: 44px; text-align: left; }
  .collega:not(.scelto) { border-color: var(--line); background: var(--surface); color: var(--ink); }
  .collega:disabled { opacity: 0.6; cursor: default; }
  /* il nome sta su una riga e sotto, in piccolo, se è libero o a che ora è già in turno */
  .collega .testo { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .collega .nome { font-weight: 600; font-size: var(--text-md); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .collega .stato { white-space: nowrap; color: var(--muted); }
  .collega .stato.occupato { color: var(--warn); }
</style>
