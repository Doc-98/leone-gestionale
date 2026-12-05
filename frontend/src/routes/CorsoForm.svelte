<script lang="ts">
  import { untrack } from 'svelte';
  import { api, type Corso, type PersonaBreve, type TipoCorso } from '../lib/api';
  import { TIPI_CORSO } from '../lib/piano';
  import { successiviPossibili } from '../lib/percorsi';
  import SceltaIstruttori from '../components/SceltaIstruttori.svelte';
  import RigaSwitch from '../components/RigaSwitch.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';

  /** Il modulo del corso, dentro un `Foglio` (`ModuloFoglio`): se salva, il foglio si chiude e il «fatto» va dove si era partiti. */
  let { corso, impiantoId, personale, corsi = [], fatto, chiudi }: {
    corso: Corso | null;
    impiantoId: string;
    personale: PersonaBreve[];
    /** per scegliere il livello successivo (si usano quelli dello stesso impianto) */
    corsi?: Corso[];
    fatto: (c: Corso, messaggio: string) => void | Promise<unknown>;
    chiudi: () => void;
  } = $props();

  const c = untrack(() => $state.snapshot(corso));
  let nome = $state(c?.nome ?? '');
  let tipo = $state<TipoCorso>(c?.tipo ?? 'SCUOLA_NUOTO');
  let livello = $state(c?.livello ?? '');
  let etaDa = $state<number | string | null>(c?.etaDa ?? null);
  let etaA = $state<number | string | null>(c?.etaA ?? null);
  let istruttori = $state<string[]>(c?.istruttori?.map((p) => p.id) ?? (c?.istruttore ? [c.istruttore.id] : []));
  let note = $state(c?.note ?? '');
  let attivo = $state(c?.attivo ?? true);
  let colore = $state(c?.colore ?? '');
  let successivo = $state(c?.livelloSuccessivoId ?? '');
  // niente giri: la tendina non propone i corsi che porterebbero indietro a questo (ADR 0033)
  const possibiliSuccessivi = $derived(successiviPossibili(corsi, c?.impiantoId ?? impiantoId, c?.id ?? null, c?.livelloSuccessivoId ?? null));
  // Colori dei livelli più comuni (Delfino Giallo, Verde, Azzurro, Rosso, Nero…) e qualche altro
  const COLORI = ['#E07A5F', '#E6B400', '#2E9E5B', '#2F8FD8', '#D23B3B', '#2B2B2B', '#5B6C7D', '#8E5BB5', '#E57BB0', '#1FA3A3'];
  // i campi numerici danno un numero (o null/vuoto se cancellati)
  const numero = (v: number | string | null) => (v === '' || v == null ? null : Number(v));

  async function salva() {
    const dati = { impiantoId: c?.impiantoId ?? impiantoId, nome, tipo, livello: livello || null, etaDa: numero(etaDa), etaA: numero(etaA),
      istruttori, note: note || null, attivo, colore: colore || null, livelloSuccessivoId: successivo || null };
    const salvato = corso ? await api.modificaCorso(corso.id, dati) : await api.creaCorso(dati);
    await fatto(salvato, corso ? 'Corso aggiornato.' : 'Corso creato: ora aggiungi i turni.');
  }
</script>

<ModuloFoglio primario={corso ? 'Salva il corso' : 'Aggiungi il corso'} lavoroTesto={corso ? 'Salvo…' : 'Aggiungo…'} {chiudi} onsalva={salva}>
  <label class="field"><span class="lbl">Nome</span><input class="inp" bind:value={nome} maxlength="120" required placeholder="Es. Scuola nuoto ragazzi · delfini" /></label>
  <div class="due impila">
    <label class="field"><span class="lbl">Tipo</span>
      <select class="inp" bind:value={tipo}>{#each Object.entries(TIPI_CORSO) as [k, v] (k)}<option value={k}>{v}</option>{/each}</select>
    </label>
    <label class="field"><span class="lbl">Livello (facoltativo)</span><input class="inp" bind:value={livello} maxlength="60" /></label>
  </div>
  {#if possibiliSuccessivi.length}
    <label class="field"><span class="lbl">Livello successivo</span>
      <select class="inp" bind:value={successivo}>
        <option value="">Nessuno</option>
        {#each possibiliSuccessivi as x (x.id)}<option value={x.id}>{x.nome}</option>{/each}
      </select>
    </label>
  {/if}
  <div class="due">
    <label class="field"><span class="lbl">Età da</span><input class="inp m" type="number" min="0" max="120" bind:value={etaDa} /></label>
    <label class="field"><span class="lbl">Età fino a</span><input class="inp m" type="number" min="0" max="120" bind:value={etaA} /></label>
  </div>
  <div class="field"><span class="etichetta"><span class="lbl">Istruttori del corso</span>
    <Fumetto tema="gli istruttori del corso">Il parco istruttori: ogni turno ne ha assegnati uno o più, scelti tra questi. Il primo acceso è quello di riferimento.</Fumetto></span>
    <SceltaIstruttori bind:scelti={istruttori} proposte={c?.istruttori ?? []} altri={personale} etichetta="Istruttori del corso" />
  </div>
  <div class="field">
    <span class="lbl">Colore del livello (facoltativo)</span>
    <div class="colori" role="radiogroup" aria-label="Colore">
      <button type="button" class="col tap44 nessuno" role="radio" aria-checked={!colore} aria-label="Nessun colore" onclick={() => (colore = '')}>—</button>
      {#each COLORI as c (c)}
        <button type="button" class="col tap44" role="radio" aria-checked={colore.toUpperCase() === c} aria-label={c} style="background: {c}" onclick={() => (colore = c)}></button>
      {/each}
      <input class="inp m hex" bind:value={colore} maxlength="7" placeholder="#RRGGBB" aria-label="Colore in esadecimale" />
    </div>
  </div>
  <label class="field"><span class="lbl">Note (facoltative)</span><input class="inp" bind:value={note} maxlength="500" /></label>
  {#if corso}
    <RigaSwitch etichetta="Attivo" bind:acceso={attivo}>
      {#snippet spiega()}Un corso non attivo sparisce dal piano; lezioni e storico restano.{/snippet}
    </RigaSwitch>
  {/if}
</ModuloFoglio>

<style>
  select.inp { appearance: auto; }
  .etichetta { display: flex; align-items: center; gap: var(--space-4); }
  /* 40 px a vista con l'area di tocco da 44 (`tap44`) e 4 px tra l'uno e l'altro: le aree si toccano senza sovrapporsi */
  .colori { display: flex; flex-wrap: wrap; gap: var(--space-4); align-items: center; }
  .col { width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--line-strong); cursor: pointer; padding: 0; color: var(--muted); background: var(--surface); }
  .col[aria-checked='true'] { outline: 3px solid var(--cloro); outline-offset: 2px; }
  /* area di tocco quadrata da 44 px (la riga `.tap44` è larga quanto il pallino: 40) */
  .col::after { left: 50%; right: auto; width: 44px; transform: translate(-50%, -50%); }
  .hex { width: 120px; height: 44px; font-size: var(--text-md); margin-left: var(--space-8); }
</style>
