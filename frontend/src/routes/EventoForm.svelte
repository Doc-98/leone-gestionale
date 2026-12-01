<script lang="ts">
  import { untrack } from 'svelte';
  import { api, messaggioErrore, type Evento, type PersonaBreve, type SpazioPiano, type TipoEvento } from '../lib/api';
  import { ora } from '../lib/date';
  import { TIPI_EVENTO } from '../lib/piano';
  import SceltaSpazi from '../components/SceltaSpazi.svelte';
  import RigaSwitch from '../components/RigaSwitch.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Conferma from '../components/Conferma.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';

  /** Un evento del piano, in un `Foglio` (`ModuloFoglio`). Con un evento già fatto c'è anche «Annulla l'evento» (rosso): accanto l'uscita è «Torna indietro». */
  let { evento, impiantoId, spazi, personale, data = '', inizio = '17:00', fine = '', spazio = '', fatto, annullato, chiudi }: {
    evento: Evento | null;
    impiantoId: string;
    spazi: SpazioPiano[];
    personale: PersonaBreve[];
    /** valori proposti per un evento nuovo (dal clic nella griglia) */
    data?: string;
    inizio?: string;
    /** la fine proposta (dalla casella libera); senza, un'ora dopo l'inizio */
    fine?: string;
    spazio?: string;
    fatto: (messaggio: string, avvisi: string[]) => void | Promise<unknown>;
    annullato: () => void;
    chiudi: () => void;
  } = $props();

  const iniz = untrack(() => $state.snapshot({ evento, data, inizio, fine, spazio }));
  const fineDefault = (h: string) => {
    const [o, m] = h.split(':').map(Number);
    return `${String(Math.min(o + 1, 23)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };
  let tipo = $state<TipoEvento>(iniz.evento?.tipo ?? 'LEZIONE_PRIVATA');
  let titolo = $state(iniz.evento?.titolo ?? '');
  let giorno = $state(iniz.evento?.data ?? iniz.data);
  let fineGiorno = $state(iniz.evento?.dataFine ?? '');
  let oraInizio = $state(iniz.evento ? ora(iniz.evento.inizio) : iniz.inizio);
  let oraFine = $state(iniz.evento ? ora(iniz.evento.fine) : iniz.fine || fineDefault(iniz.inizio));
  let scelti = $state<string[]>(iniz.evento?.spazi ?? (iniz.spazio ? [iniz.spazio] : []));
  let istruttoreId = $state(iniz.evento?.istruttore?.id ?? '');
  let note = $state(iniz.evento?.note ?? '');
  let tuttoIlGiorno = $state(iniz.evento ? ora(iniz.evento.inizio) === '00:00' && ora(iniz.evento.fine) === '23:59' : false);
  let erroreAnnulla = $state('');
  let annullando = $state(false);

  const chiusura = $derived(tipo === 'CHIUSURA');
  // titolo proposto finché non lo si scrive
  const titoloProposto = $derived(TIPI_EVENTO[tipo]);

  $effect(() => {
    if (chiusura && !iniz.evento) tuttoIlGiorno = true;
  });

  async function salva() {
    const dati = {
      impiantoId, tipo, titolo: titolo.trim() || titoloProposto, data: giorno, dataFine: fineGiorno || null,
      inizio: tuttoIlGiorno ? '00:00' : oraInizio, fine: tuttoIlGiorno ? '23:59' : oraFine,
      spazi: scelti, istruttoreId: chiusura ? null : istruttoreId || null, note: note || null,
    };
    const esito = evento ? await api.modificaEvento(evento.id, dati) : await api.creaEvento(dati);
    await fatto(evento ? 'Evento aggiornato.' : 'Evento aggiunto al piano.', esito.avvisi);
  }

  async function annulla() {
    if (!evento) return;
    erroreAnnulla = '';
    annullando = true;
    try {
      await api.annullaEvento(evento.id);
      annullato();
    } catch (err) {
      erroreAnnulla = messaggioErrore(err);
    } finally {
      annullando = false;
    }
  }
</script>

<ModuloFoglio primario={evento ? "Salva l'evento" : "Aggiungi l'evento"} lavoroTesto={evento ? 'Salvo…' : 'Aggiungo…'} uscita={evento ? 'Torna indietro' : 'Annulla'}
              {chiudi} onsalva={salva} inCorso={annullando} errore={erroreAnnulla}>
  <label class="field"><span class="lbl">Tipo</span>
    <select class="inp" bind:value={tipo}>
      {#each Object.entries(TIPI_EVENTO) as [k, v] (k)}<option value={k}>{v}</option>{/each}
    </select>
  </label>
  <div class="field">
    <span class="etichetta"><label class="lbl" for="evento-titolo">Titolo</label>
      {#if tipo === 'LEZIONE_PRIVATA' || tipo === 'LEZIONE_PROVA'}<Fumetto tema="il titolo">Niente nomi di clienti nel titolo.</Fumetto>{/if}</span>
    <input id="evento-titolo" class="inp" bind:value={titolo} maxlength="120" placeholder={titoloProposto} />
  </div>
  <div class="due date">
    <label class="field"><span class="lbl">{fineGiorno || chiusura ? 'Dal' : 'Giorno'}</span><input class="inp" type="date" bind:value={giorno} required /></label>
    <label class="field"><span class="lbl">Fino al (facoltativo)</span><input class="inp" type="date" bind:value={fineGiorno} min={giorno} /></label>
  </div>
  <RigaSwitch etichetta="Tutto il giorno" bind:acceso={tuttoIlGiorno} />
  {#if !tuttoIlGiorno}
    <div class="due">
      <label class="field"><span class="lbl">Inizio</span><input class="inp m" type="time" bind:value={oraInizio} required /></label>
      <label class="field"><span class="lbl">Fine</span><input class="inp m" type="time" bind:value={oraFine} required /></label>
    </div>
  {/if}
  <div class="field">
    <span class="etichetta"><span class="lbl">{chiusura ? 'Cosa chiude' : 'Dove'}</span>
      {#if chiusura}<Fumetto tema="la chiusura">Le lezioni che cadono nella chiusura risultano sospese, senza toccarle.</Fumetto>{/if}</span>
    <SceltaSpazi {spazi} bind:scelti vuotoSignifica={chiusura ? "Tutto l'impianto" : 'Nessuno spazio in particolare'} />
  </div>
  {#if !chiusura}
    <label class="field"><span class="lbl">Istruttore (facoltativo)</span>
      <select class="inp" bind:value={istruttoreId}>
        <option value="">Nessuno</option>
        {#each personale as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}
      </select>
    </label>
  {/if}
  <label class="field"><span class="lbl">Note (facoltative)</span><input class="inp" bind:value={note} maxlength="500" /></label>

  {#snippet sotto()}
    {#if evento}
      <Conferma class="btn btn-danger" disabled={annullando} domanda="Annulla?" onclick={annulla}>Annulla l'evento</Conferma>
    {/if}
  {/snippet}
</ModuloFoglio>

<style>
  select.inp { appearance: auto; }
  .etichetta { display: flex; align-items: center; gap: var(--space-4); }
</style>
