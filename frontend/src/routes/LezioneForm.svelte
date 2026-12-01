<script lang="ts">
  import { untrack } from 'svelte';
  import { api, ErroreApi, type Corso, type Lezione, type PersonaBreve, type SpazioPiano } from '../lib/api';
  import { GIORNI_ESTESI, iso, ora } from '../lib/date';
  import SceltaSpazi from '../components/SceltaSpazi.svelte';
  import SceltaIstruttori from '../components/SceltaIstruttori.svelte';
  import RigaSwitch from '../components/RigaSwitch.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';

  /**
   * Un turno del corso: giorno, orario, dove, posti. Dalla scheda del corso il corso è dato; dalla pianta della vasca
   * (casella libera) si sceglie il corso e giorno, orario e corsia arrivano già compilati. Sta in un `Foglio` (`ModuloFoglio`).
   */
  let { corso, corsi = [], lezione, spazi, personale, proposta, fatto, chiudi, escAnnulla = false }: {
    corso: Corso | null;
    corsi?: Corso[];
    lezione: Lezione | null;
    spazi: SpazioPiano[];
    personale: PersonaBreve[];
    proposta?: { giornoSettimana: number; inizio: string; fine: string; spazio: string; dal: string };
    fatto: (messaggio: string, avvisi: string[]) => void | Promise<unknown>;
    chiudi: () => void;
    /** Esc fa quello che fa «Annulla» (il modulo sta al posto del turno dentro lo stesso foglio) */
    escAnnulla?: boolean;
  } = $props();

  const l = untrack(() => $state.snapshot(lezione));
  const p = untrack(() => $state.snapshot(proposta));
  let corsoId = $state(untrack(() => corso?.id ?? ''));
  let giornoSettimana = $state(l?.giornoSettimana ?? p?.giornoSettimana ?? 1);
  let inizio = $state(l ? ora(l.inizio) : p?.inizio ?? '17:00');
  let fine = $state(l ? ora(l.fine) : p?.fine ?? '17:45');
  let validaDal = $state(l?.validaDal ?? p?.dal ?? iso(new Date()));
  let validaAl = $state(l?.validaAl ?? '');
  let scelti = $state<string[]>(l?.spazi ?? (p?.spazio ? [p.spazio] : []));
  let istruttori = $state<string[]>(l?.istruttori?.map((x) => x.id) ?? []);
  let mensile = $state(l?.cadenza === 'MENSILE');
  let posti = $state<number | string | null>(l?.posti ?? null);
  const corsoScelto = $derived(corso ?? corsi.find((c) => c.id === corsoId) ?? null);

  async function salva() {
    if (!corsoScelto) throw new ErroreApi(400, 'Manca il corso: scegli a quale corso appartiene il turno.\nPoi riprova: giorno e orario restano com\'erano.');
    if (!scelti.length) throw new ErroreApi(400, 'Manca il posto: scegli almeno una vasca o una corsia.\nPoi riprova: il resto resta com\'era.');
    const dati = {
      giornoSettimana: Number(giornoSettimana), inizio, fine, validaDal, validaAl: validaAl || null, spazi: scelti,
      istruttori, cadenza: mensile ? ('MENSILE' as const) : ('SETTIMANALE' as const), posti: posti === '' || posti == null ? null : Number(posti),
    };
    const esito = lezione ? await api.modificaLezione(lezione.id, dati) : await api.aggiungiLezione(corsoScelto.id, dati);
    await fatto(lezione ? 'Turno del corso aggiornato.' : `${corsoScelto.nome}: turno aggiunto.`, esito.avvisi);
  }
</script>

<ModuloFoglio primario={lezione ? 'Salva il turno' : 'Aggiungi il turno'} lavoroTesto={lezione ? 'Salvo…' : 'Aggiungo…'} {chiudi} {escAnnulla} onsalva={salva}>
  {#if !corso}
    <label class="field"><span class="lbl">Corso</span>
      <select class="inp" bind:value={corsoId} required>
        <option value="" disabled>Scegli il corso</option>
        {#each corsi.filter((c) => c.attivo) as c (c.id)}<option value={c.id}>{c.nome}</option>{/each}
      </select>
    </label>
  {/if}
  <label class="field"><span class="lbl">Ogni</span>
    <select class="inp" bind:value={giornoSettimana}>
      {#each [1, 2, 3, 4, 5, 6, 7] as g (g)}<option value={g}>{GIORNI_ESTESI[g]}</option>{/each}
    </select>
  </label>
  <div class="due">
    <label class="field"><span class="lbl">Inizio</span><input class="inp m" type="time" bind:value={inizio} required /></label>
    <label class="field"><span class="lbl">Fine</span><input class="inp m" type="time" bind:value={fine} required /></label>
  </div>
  <div class="field"><span class="lbl">Dove</span><SceltaSpazi {spazi} bind:scelti /></div>
  <label class="field"><span class="lbl">Posti (facoltativo)</span><input class="inp m" type="number" min="1" max="500" bind:value={posti} placeholder="senza limite" /></label>
  <div class="field"><span class="lbl">Istruttori del turno</span>
    <SceltaIstruttori bind:scelti={istruttori} proposte={corsoScelto?.istruttori ?? []} altri={personale} etichetta="Istruttori del turno" />
    {#if !istruttori.length}<span class="muted small">Vale l'istruttore del corso{corsoScelto?.istruttore ? ` (${corsoScelto.istruttore.nome})` : ''}.</span>{/if}
  </div>
  <RigaSwitch etichetta="Una volta al mese" bind:acceso={mensile}>
    {#snippet spiega()}Lo stesso giorno della settimana nella stessa posizione del mese della prima data (per esempio il quarto mercoledì).{/snippet}
  </RigaSwitch>
  <div class="due date">
    <label class="field"><span class="lbl">Dal</span><input class="inp" type="date" bind:value={validaDal} required /></label>
    <label class="field"><span class="lbl">Fino al (facoltativo)</span><input class="inp" type="date" bind:value={validaAl} min={validaDal} /></label>
  </div>
</ModuloFoglio>

<style>
  select.inp { appearance: auto; }
</style>
