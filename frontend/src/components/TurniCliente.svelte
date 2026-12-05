<script lang="ts">
  import Azione from './Azione.svelte';
  import Foglio from './Foglio.svelte';
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import ModuloFoglio from './ModuloFoglio.svelte';
  import StatoVuoto from './StatoVuoto.svelte';
  import { api, eTurnoPieno, messaggioErrore, type Corso, type SchedaCliente, type TurnoFrequentato, type TurnoPosti } from '../lib/api';
  import { dataBreve, iso, turnoSettimanale } from '../lib/date';
  import { quanti } from '../lib/plurali';
  import type { Esito, Salva } from '../lib/scheda';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * I turni che la persona frequenta, con cambio di turno (anche di corso) e ritiro, l'iscrizione a un nuovo turno e
   * le liste d'attesa in cui si trova. Scegliendo il turno si vedono posti e attesa: se è pieno, si mette in attesa.
   */
  let { cliente, corsi, esegui, salva, esito = null }: {
    cliente: SchedaCliente; corsi: Corso[]; esegui: (azione: () => Promise<unknown>, fatto: string) => Promise<boolean>;
    /** Il salvataggio dentro il foglio (la lista d'attesa): l'errore risale al foglio, che resta aperto. */
    salva: Salva;
    /** Il messaggio dell'ultima azione fatta in questa card. */
    esito?: Esito | null;
  } = $props();

  const oggi = iso(new Date());
  const id = $derived(cliente.persona.id);
  const puo = $derived(sessione.puo('ISCRIZIONI'));

  let scelta = $state<{ cambio: TurnoFrequentato | null; corsoId: string; dal: string; turni: TurnoPosti[] | null } | null>(null);
  let errore = $state('');
  /** Una chiamata è in corso: i pulsanti dei turni e il foglio stanno fermi (niente doppio invio, niente chiusura che perda l'errore). */
  let lavoro = $state(false);
  let pieno = $state<{ turno: TurnoPosti; riprova: () => Promise<void> } | null>(null);

  const quando = (t: { giornoSettimana: number; inizio: string; fine: string }) => turnoSettimanale(t.giornoSettimana, t.inizio, t.fine);

  async function apri(cambio: TurnoFrequentato | null) {
    errore = '';
    pieno = null;
    scelta = { cambio, corsoId: cambio?.corsoId ?? cliente.turni[0]?.corsoId ?? '', dal: oggi, turni: null };
    if (scelta.corsoId) await caricaTurni();
  }

  async function caricaTurni() {
    if (!scelta?.corsoId) return;
    scelta.turni = null;
    try {
      scelta.turni = await api.turniDelCorso(scelta.corsoId);
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }

  /** L'abbonamento è per un altro corso: va aggiornato a parte (il tornello guarda corso e fascia). */
  const avvisoCorso = (t: TurnoPosti) =>
    scelta?.cambio && t.corsoId !== scelta.cambio.corsoId && cliente.abbonamenti.some((a) => a.tipo === 'CORSO' && a.corsoId === scelta!.cambio!.corsoId
      && (!a.al || a.al >= oggi))
      ? ` L'abbonamento è per ${scelta.cambio.corso}: ricordati di aggiornarlo.` : '';

  async function scegli(t: TurnoPosti, forza = false) {
    if (lavoro) return;
    const s = scelta!;
    errore = '';
    pieno = null;
    const azione = s.cambio
      ? () => api.cambiaTurno(s.cambio!.iscrizioneId, { lezioneId: t.lezioneId, dal: s.dal, forza })
      : () => api.iscrivi(t.lezioneId, { personaId: id, dal: s.dal, forza });
    const fatto = s.cambio
      ? `Turno cambiato${forza ? ' in soprannumero' : ''}: dal ${dataBreve(s.dal)} ${t.corso} ${quando(t)}.${avvisoCorso(t)}`
      : `Iscritto${forza ? ' in soprannumero' : ''} a ${t.corso} ${quando(t)} dal ${dataBreve(s.dal)}.`;
    lavoro = true;
    try {
      await azione();
    } catch (e) {
      if (eTurnoPieno(e)) {
        errore = e.message;
        pieno = { turno: t, riprova: () => scegli(t, true) };
      } else errore = messaggioErrore(e);
      return;
    } finally {
      lavoro = false;
    }
    scelta = null;
    await esegui(async () => {}, fatto);
  }

  async function attendi(t: TurnoPosti) {
    if (lavoro) return;
    errore = '';
    lavoro = true;
    try {
      await salva(() => api.aggiungiAttesa(t.lezioneId, { personaId: id }), `In lista d'attesa per ${t.corso} ${quando(t)}.`);
    } catch (e) {
      errore = messaggioErrore(e); // l'opzione «in soprannumero» resta lì, se c'era
      return;
    } finally {
      lavoro = false;
    }
    scelta = null;
  }

  function ritira(t: TurnoFrequentato) {
    esegui(() => api.terminaIscrizione(t.iscrizioneId, oggi), `Ritirato da ${t.corso} ${quando(t)}: oggi è l'ultimo giorno.`);
  }

  function togli(attesaId: string) {
    esegui(() => api.rinunciaAttesa(attesaId), 'Rimosso dalla lista d\'attesa.');
  }

  const posti = (t: TurnoPosti) => (t.posti == null ? quanti(t.occupati, 'iscritto', 'iscritti') : `${t.occupati}/${t.posti}`);
  const libero = (t: TurnoPosti) => t.liberi == null || t.liberi > 0;
  const giaQui = (t: TurnoPosti) => cliente.turni.some((x) => x.lezioneId === t.lezioneId) || cliente.attesa.some((a) => a.lezioneId === t.lezioneId);
</script>

<section class="card blocco">
  <h3>Turni frequentati</h3>
  {#if esito}<MessaggioBlocco testo={esito.testo} tipo={esito.tipo} chiave={esito} righeNormali={esito.tipo === 'avviso' ? 1 : 0} />{/if}
  <ul class="righe">
    {#each cliente.turni as t (t.iscrizioneId)}
      <li class="voce-l">
        <span class="grow"><strong>{t.corso}</strong> · <span class="m nowrap">{quando(t)}</span>
          <span class="muted small">{t.dal > oggi ? ` · dal ${dataBreve(t.dal)}` : ''}{t.al ? ` · fino al ${dataBreve(t.al)}` : ''}</span></span>
        {#if puo && (!t.al || t.al >= oggi)}
          <span class="gruppo-azioni">
            <Azione icona="scambio" etichetta={`Cambia turno di ${t.corso}`} onclick={() => apri(t)} />
            {#if !t.al}<Azione icona="persona-meno" tono="danger" etichetta={`Ritira da ${t.corso}`} conferma="Ritira?" onclick={() => ritira(t)} />{/if}
          </span>
        {/if}
      </li>
    {:else}
      <StatoVuoto come="li" testo="Nessun turno." />
    {/each}
  </ul>

  {#if cliente.attesa.length}
    <div class="sotto">
      <span class="lbl">In lista d'attesa</span>
      {#each cliente.attesa as a (a.attesaId)}
        <div class="voce-l small">
          <span class="grow">{a.corso} · <span class="m nowrap">{quando(a)}</span> · <strong>{a.posizione}° in lista</strong>
            {#if a.liberi != null && a.liberi > 0}<span class="pill cloro">Posto libero</span>{/if}</span>
          {#if puo}<Azione icona="cestino" tono="danger" etichetta={`Rimuovi dalla lista d'attesa di ${a.corso}`} conferma="Rimuovi?" onclick={() => togli(a.attesaId)} />{/if}
        </div>
      {/each}
      {#if puo}<a class="small" href="#/attesa">Liste d'attesa</a>{/if}
    </div>
  {/if}

  {#if puo}
    <button type="button" class="aggiungi-riga" onclick={() => apri(null)}><Icona nome="piu" /><span>Iscrivi a un turno…</span></button>
    {#if scelta}
      <Foglio titolo={scelta.cambio ? `Cambia turno di ${scelta.cambio.corso}` : 'Iscrivi a un turno'} chiudi={() => (scelta = null)} bloccato={lavoro} troncaTitolo>
        <ModuloFoglio senzaPrimario chiudi={() => (scelta = null)}>
          {#if scelta.cambio}<p class="small muted nomargin">Ora: {scelta.cambio.corso} · <span class="m nowrap">{quando(scelta.cambio)}</span></p>{/if}
          <div class="due date">
            <label class="field"><span class="lbl">Corso</span>
              <select class="inp" bind:value={scelta.corsoId} onchange={caricaTurni}>
                <option value="" disabled>Scegli il corso</option>
                {#each corsi as c (c.id)}<option value={c.id}>{c.nome}</option>{/each}
              </select>
            </label>
            <div class="field"><span class="lbl titolo-c">{scelta.cambio ? 'Nel nuovo turno dal' : 'Dal'}
              {#if scelta.cambio}<Fumetto tema="il cambio di turno">Nel turno attuale l'ultimo giorno sarà il giorno prima.</Fumetto>{/if}</span>
              <input class="inp" type="date" bind:value={scelta.dal} min={oggi} aria-label={scelta.cambio ? 'Nel nuovo turno dal' : 'Dal'} /></div>
          </div>
          {#if errore}<MessaggioBlocco testo={errore} />{/if}
          {#if pieno}
            {@const p = pieno}
            <div class="row a-capo">
              <button type="button" class="btn btn-accent" disabled={lavoro} onclick={() => attendi(p.turno)}>Metti in lista d'attesa</button>
              <button type="button" class="btn btn-secondary" disabled={lavoro} onclick={p.riprova}>{scelta.cambio ? 'Sposta' : 'Iscrivi'} in soprannumero</button>
            </div>
          {/if}
          {#if scelta.turni}
            <ul class="turni">
              {#each scelta.turni as t (t.lezioneId)}
                {@const qui = giaQui(t)}
                <li class:pieno={!libero(t)}>
                  <span class="m quando nowrap">{quando(t)}</span>
                  <span class="grow small">{posti(t)}{!libero(t) ? ' · al completo' : ''}{t.inAttesa ? ` · ${t.inAttesa} in attesa` : ''}
                    {#if !libero(t) && t.liberoDal}<span class="muted"> · si libera dal {dataBreve(t.liberoDal)}</span>{/if}</span>
                  {#if qui}<span class="muted small">già qui</span>
                  {:else if libero(t)}<button type="button" class="btn btn-secondary btn-sm" disabled={lavoro} aria-label={`${scelta.cambio ? 'Passa a' : 'Iscrivi a'} ${t.corso} ${quando(t)}`} onclick={() => scegli(t)}>{scelta.cambio ? 'Passa qui' : 'Iscrivi'}</button>
                  {:else}<button type="button" class="btn btn-secondary btn-sm" disabled={lavoro} aria-label={`Metti in lista d'attesa per ${t.corso} ${quando(t)}`} onclick={() => attendi(t)}>Metti in lista d'attesa</button>{/if}
                </li>
              {:else}
                <StatoVuoto come="li" testo="Questo corso non ha turni." />
              {/each}
            </ul>
          {:else if scelta.corsoId}
            <StatoVuoto caricamento />
          {/if}
        </ModuloFoglio>
      </Foglio>
    {/if}
  {:else if !cliente.turni.length}
    <p class="muted small nomargin corta">Serve il permesso «Iscrizioni»
      <Fumetto tema="le iscrizioni">Le iscrizioni ai turni le fa chi ha quel permesso.</Fumetto></p>
  {/if}
</section>

<style>
  .blocco { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-16); }
  h3 { margin: 0; font-size: var(--text-xl); }
  .righe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .righe > li { padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); }
  .righe > li:first-child { border-top: none; }
  .voce-l { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .sotto { display: flex; flex-direction: column; gap: var(--space-4); padding-top: var(--space-10); border-top: 1px solid var(--line); }
  .turni { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; border: 1px solid var(--line-soft); border-radius: var(--radius-md); overflow: hidden; }
  .turni li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-6) var(--space-10); padding: var(--space-6) var(--space-10); border-top: 1px solid var(--line-soft); min-height: 48px; }
  .turni li:first-child { border-top: none; }
  .turni li.pieno { background: var(--surface-sunken); }
  .quando { min-width: 118px; font-weight: 600; }
  .turni li > .grow { flex: 1 1 140px; }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); }
  .corta { display: flex; align-items: center; gap: var(--space-4); }
</style>
