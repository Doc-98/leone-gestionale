<script lang="ts">
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { api, messaggioErrore, type SchedaEssenziale } from '../lib/api';
  import { dataBreve } from '../lib/date';
  import { etichettaCertificato, giornoBreve, orarioTurno } from '../lib/dispositiviRegistrati';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Scheda cliente essenziale di Livello 2 (ADR 0003, ADR 0036): sola lettura su dispositivo registrato.
   * Mostra solo stato di idoneità, abbonamento, turni frequentati e contatti di emergenza dei tutori:
   * nessun pagamento, codice fiscale o azione di modifica.
   */
  let { id }: { id: string } = $props();
  let scheda = $state<SchedaEssenziale | null>(null);
  let carico = $state(true);
  let errore = $state('');

  const dispNome = $derived(sessione.utente?.dispositivo?.nome ?? null);

  $effect(() => {
    const target = id;
    carico = true;
    errore = '';
    scheda = null;
    api.schedaEssenziale(target)
      .then((s) => {
        if (id === target) scheda = s;
      })
      .catch((e) => {
        if (id === target) errore = messaggioErrore(e);
      })
      .finally(() => {
        if (id === target) carico = false;
      });
  });

  const classeCert = (stato: SchedaEssenziale['certificato']['stato']) =>
    stato === 'VALIDO' ? 'ok' : stato === 'MANCANTE' ? 'warn' : 'ferma';
</script>

<div class="essenziale">
  <div class="fascia-liv2" role="status">
    <span><strong>Scheda essenziale (sola lettura)</strong>{#if dispNome} · {dispNome}{/if}</span>
    <span class="muted small">Consultazione registrata</span>
  </div>

  {#if errore}
    <MessaggioBlocco testo={errore} tipo="err" />
  {:else if carico}
    <div class="card pad"><StatoVuoto testo="Carico la scheda…" /></div>
  {:else if scheda}
    <section class="card testa-ess" aria-label="Riepilogo cliente">
      <div class="testa-riga">
        <div class="chi">
          <div class="lbl">{scheda.persona.minorenne ? 'Cliente · Minorenne' : 'Cliente'}</div>
          <h2 class="nome-ess">{scheda.persona.nome} {scheda.persona.cognome}</h2>
          <p class="muted small nomargin">
            {#if scheda.persona.dataNascita}Nato/a il {dataBreve(scheda.persona.dataNascita)}{#if scheda.persona.eta != null} · {scheda.persona.eta} anni{/if}{:else}Data di nascita non indicata{/if}
          </p>
        </div>
        {#if scheda.certificato.stato === 'VALIDO' && scheda.tesseramento.valido && scheda.abbonamenti.length > 0}
          <span class="pill passa">In regola</span>
        {:else}
          <span class="pill warn">Da verificare</span>
        {/if}
      </div>

      <div class="riep tre">
        <div class="tile" class:t-ferma={classeCert(scheda.certificato.stato) === 'ferma'} class:t-warn={classeCert(scheda.certificato.stato) === 'warn'}>
          <span class="lbl">Certificato</span>
          <span class="cifra">{etichettaCertificato(scheda.certificato.stato)}</span>
          <span class="nota">{scheda.certificato.scadenza ? `fino al ${dataBreve(scheda.certificato.scadenza)}` : (scheda.certificato.tipo ?? '—')}</span>
        </div>
        <div class="tile" class:t-warn={!scheda.tesseramento.valido}>
          <span class="lbl">Tesseramento</span>
          <span class="cifra">{scheda.tesseramento.valido ? 'Attivo' : 'Mancante'}</span>
          <span class="nota">{scheda.tesseramento.stagione ?? '—'}</span>
        </div>
        <div class="tile" class:t-warn={scheda.abbonamenti.length === 0}>
          <span class="lbl">Abbonamenti</span>
          <span class="cifra">{scheda.abbonamenti.length > 0 ? `${scheda.abbonamenti.length} attivi` : 'Nessuno'}</span>
          <span class="nota">{scheda.abbonamenti[0] ? (scheda.abbonamenti[0].corso ?? scheda.abbonamenti[0].tipo) : '—'}</span>
        </div>
      </div>
    </section>

    <div class="due-col">
      <section class="card sez" aria-labelledby="ess-turni">
        <div class="sez-t"><h3 id="ess-turni" class="grow">Turni e abbonamenti</h3></div>
        <div class="sez-c">
          {#if scheda.abbonamenti.length > 0}
            <ul class="elenco">
              {#each scheda.abbonamenti as a (a.id)}
                <li class="riga">
                  <span class="grow">
                    <b>{a.corso ?? a.tipo}</b>
                    {#if a.sospesoOggi}<span class="pill warn">Sospeso oggi</span>{/if}
                    <span class="muted small blocco">Fino al {dataBreve(a.al)}{#if a.residui != null} · {a.residui} ingressi rimasti{/if}</span>
                  </span>
                </li>
              {/each}
            </ul>
          {/if}
          {#if scheda.turni.length > 0}
            <ul class="elenco">
              {#each scheda.turni as t (`${t.corso}-${t.giornoSettimana}-${t.inizio}`)}
                <li class="riga">
                  <span class="grow"><b>{t.corso}</b></span>
                  <span class="mono small muted">{giornoBreve(t.giornoSettimana)} {orarioTurno(t.inizio, t.fine)}</span>
                </li>
              {/each}
            </ul>
          {:else if scheda.abbonamenti.length === 0}
            <StatoVuoto testo="Nessun turno o abbonamento attivo." />
          {/if}
        </div>
      </section>

      <section class="card sez" aria-labelledby="ess-tutori">
        <div class="sez-t"><h3 id="ess-tutori" class="grow">Tutori e ritiro</h3></div>
        <div class="sez-c">
          {#if scheda.tutori.length === 0}
            <StatoVuoto testo="Nessun tutore registrato." />
          {:else}
            <ul class="elenco">
              {#each scheda.tutori as t (`${t.nome}-${t.cognome}-${t.telefono ?? ''}`)}
                <li class="riga">
                  <span class="grow">
                    <b>{t.nome} {t.cognome}</b>
                    {#if t.delegatoRitiro}<span class="pill passa">Delegato al ritiro</span>{/if}
                    {#if t.relazione}<span class="muted small blocco">{t.relazione}</span>{/if}
                  </span>
                  {#if t.telefono}<a class="mono small tel" href={`tel:${t.telefono}`}>{t.telefono}</a>{:else}<span class="muted small">—</span>{/if}
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      </section>
    </div>

    <p class="muted small nomargin">Pagamenti, addebiti, codice fiscale e note amministrative non sono visibili nella scheda essenziale.</p>
  {/if}
</div>

<style>
  .essenziale { display: flex; flex-direction: column; gap: var(--space-16); }
  .fascia-liv2 {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-8);
    padding: var(--space-10) var(--space-14); border-radius: var(--radius-md);
    background: var(--cloro-soft); color: var(--cloro-ink); font-size: var(--text-sm);
  }
  .pad { padding: var(--space-16); }
  .testa-ess { padding: var(--space-16); display: flex; flex-direction: column; gap: var(--space-14); }
  .testa-riga { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-12); flex-wrap: wrap; }
  .chi { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; }
  .nome-ess { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: var(--text-2xl); line-height: 1.15; }
  .riep.tre { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-10); }
  @media (max-width: 639px) { .riep.tre { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .due-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-16); }
  @media (max-width: 767px) { .due-col { grid-template-columns: 1fr; } }
  .elenco { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .riga { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); padding: var(--space-10) 0; border-top: 1px solid var(--line-soft); }
  .riga:first-child { border-top: none; padding-top: 0; }
  .blocco { display: block; }
  .tel { color: var(--cloro); font-weight: 600; text-decoration: none; white-space: nowrap; }
  .tel:hover { text-decoration: underline; }
</style>
