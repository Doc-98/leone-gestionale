<script lang="ts">
  import Azione from '../Azione.svelte';
  import { api, type RigaRichiesta } from '../../lib/api';
  import { ETICHETTE_STATO, indirizzoRiconferme, scadenza, scadenzaAgenda } from '../../lib/campagne';
  import { indirizzoGraduatoria } from '../../lib/graduatoria';
  import { iso } from '../../lib/date';
  import { sessione } from '../../lib/sessione.svelte';

  /**
   * Il riquadro «Campagne» della scheda (ADR 0026): le richieste di campagna della persona, una riga per richiesta con
   * corso, stato e scadenza. Apre la riconferma nella pagina della campagna; una richiesta nuova porta il codice di domanda
   * (in `mono`) e apre la graduatoria del corso con la richiesta aperta. Nessuna richiesta, o nessun permesso
   * (ISCRIZIONI o CAMPAGNE): il riquadro non compare.
   */
  let { personaId }: { personaId: string } = $props();

  const oggi = iso(new Date());
  let righe = $state<RigaRichiesta[]>([]);
  const puo = $derived(sessione.puo('ISCRIZIONI') || sessione.puo('CAMPAGNE'));

  $effect(() => {
    const id = personaId;
    righe = [];
    if (!sessione.puo('ISCRIZIONI') && !sessione.puo('CAMPAGNE')) return;
    // un errore o un server che non conosce le campagne: il riquadro semplicemente non c'è
    Promise.resolve()
      .then(() => api.richiesteDiPersona(id))
      .then((r) => { if (id === personaId) righe = Array.isArray(r) ? r.filter((x) => x.stato !== 'ANNULLATA') : []; })
      .catch(() => { if (id === personaId) righe = []; });
  });

  /** «1° periodo» non va a capo in mezzo: lo spazio dopo il numero è non separabile. */
  const nomeCampagna = (n: string) => n.replace(/(\d+°) /g, '$1\u00a0');

  /** «scade lun 14/6», «scaduta da 3 giorni»; niente per le richieste già chiuse. */
  function quando(r: RigaRichiesta): string {
    if (!r.scadeIl || r.stato !== 'PROPOSTA') return r.stato === 'SCADUTA' && r.scadeIl ? `scaduta ${scadenzaAgenda(r.scadeIl)}` : '';
    return r.scadeIl < oggi ? (scadenza(r.scadeIl, oggi)?.testo ?? '') : `scade ${scadenzaAgenda(r.scadeIl)}`;
  }
</script>

{#if puo && righe.length}
  <section class="card blocco" aria-label="Campagne">
    <h3>Campagne</h3>
    <ul class="righe">
      {#each righe as r (r.id)}
        <li class="voce-l">
          <span class="grow"><strong>{r.corso}</strong> <span class="muted small">· {nomeCampagna(r.campagna)}{quando(r) ? ` · ${quando(r)}` : ''}</span></span>
          <span class="pill tipo">{r.tipo === 'NUOVA' ? 'Nuova' : 'Riconferma'}</span>
          {#if r.tipo === 'NUOVA' && r.codice}<span class="m small codice">{r.codice}</span>{/if}
          <span class="pill" class:cloro={r.stato === 'ACCETTATA' || r.stato === 'ISCRITTA'} class:warn={r.stato === 'SCADUTA'}>{ETICHETTE_STATO[r.stato]}</span>
          {#if r.tipo === 'NUOVA'}
            <Azione icona="dx" etichetta="Apri la richiesta nuova{r.codice ? ` ${r.codice}` : ''} di {r.corso} nella graduatoria della campagna {r.campagna}" href={indirizzoGraduatoria(r.campagnaId, { corso: r.corsoId, richiesta: r.id })} />
          {:else}
            <Azione icona="dx" etichetta="Apri la riconferma di {r.corso} nella campagna {r.campagna}" href={indirizzoRiconferme(r.campagnaId, { richiesta: r.id })} />
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  h3 { margin: 0; font-size: var(--text-xl); }
  .blocco { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-16); }
  .righe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .righe > li { padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); }
  .righe > li:first-child { border-top: none; }
  .voce-l { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .grow { flex: 1 1 180px; min-width: 0; overflow-wrap: anywhere; }
  .tipo { white-space: nowrap; }
  .codice { white-space: nowrap; letter-spacing: 0.04em; }
</style>
