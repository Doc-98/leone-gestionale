<script lang="ts">
  import Azione from './Azione.svelte';
  import FoglioAnnulla from './FoglioAnnulla.svelte';
  import Icona from './Icona.svelte';
  import MenuAltro from './MenuAltro.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import RigaSwitch from './RigaSwitch.svelte';
  import { ErroreApi, api, messaggioErrore, type Ricevuta } from '../lib/api';
  import { conseguenzaAnnullo, storicoDi, titoloAnnullo, type CorpoAnnullo } from '../lib/annullo';
  import { nomeRicevuta, perChi, pillolaRicevuta } from '../lib/ricevute';
  import { scorriQui } from '../lib/scorri';
  import { sessione } from '../lib/sessione.svelte';
  import type { VoceMenu } from '../lib/menu';

  /**
   * Una ricevuta con quello che ci si fa: stampa (apre il PDF), PDF da scaricare, email a chi paga (o a un altro
   * indirizzo), tutte come pulsanti-icona sulla riga, e, con il permesso, annullare (e rifarla subito) dal «⋯»: apre il foglio
   * «Annulla…» con il motivo obbligatorio. «cambiata» avvisa chi la mostra.
   */
  let { ricevuta, cambiata, compatta = false }: { ricevuta: Ricevuta; cambiata?: (nuove?: Ricevuta[]) => void; compatta?: boolean } = $props();

  let errore = $state('');
  let lavoro = $state(false);
  let altraEmail = $state<string | null>(null);
  /** Il foglio «Annulla la ricevuta» è aperto; `rifai` è la sua scelta «Rifalla subito» (di partenza accesa, come oggi). */
  let annulla = $state<{ rifai: boolean } | null>(null);
  const r = $derived(ricevuta);
  const stato = $derived(pillolaRicevuta(r));
  const attiva = $derived(!r.annullataIl);
  const puoPagare = $derived(sessione.puo('PAGAMENTI'));
  const puoAnnullare = $derived(sessione.puo('PAGAMENTI_ANNULLA'));

  /** Sulla riga stampa, PDF ed email; l'annullamento è raro: sta nel «⋯» e apre il foglio. */
  const vociAltre = $derived<VoceMenu[]>([
    { testo: `Annulla la ${nomeRicevuta(r).toLowerCase()}…`, icona: 'annulla', rossa: true, onclick: () => (annulla = { rifai: true }) },
  ]);

  async function fai(azione: () => Promise<Ricevuta[] | Ricevuta | void>) {
    errore = '';
    lavoro = true;
    try {
      const esito = await azione();
      cambiata?.(Array.isArray(esito) ? esito : undefined);
    } catch (e) {
      errore = e instanceof Error && !(e instanceof ErroreApi) ? e.message : messaggioErrore(e);
    } finally {
      lavoro = false;
    }
  }

  /** L'annullo dal foglio: un errore resta dentro il foglio (che resta aperto); se va a buon fine chi mostra la ricevuta si aggiorna. */
  async function annullaLaRicevuta(corpo: CorpoAnnullo) {
    const nuove = await api.annullaRicevuta(r.id, corpo, annulla?.rifai ?? false);
    errore = ''; // un errore di prima (invio, stampa) non resta dopo un annullo riuscito
    cambiata?.(nuove);
  }

  function stampata() {
    // il PDF si apre in un'altra scheda (lì si stampa); qui resta segnato
    if (attiva && puoPagare && !r.stampataIl) void fai(() => api.ricevutaStampata(r.id));
  }

  async function invia(email?: string) {
    await fai(async () => {
      const e = await api.inviaRicevuta(r.id, email);
      if (e.stato !== 'INVIATA') throw new Error(`La ricevuta non è partita${e.errore ? `: ${e.errore.replace(/\.$/, '')}` : ''}.\nStampala o riprova: dalla ricevuta, nella scheda Pagamenti.`);
      altraEmail = null;
    });
  }
</script>

<div class="ric" class:annullata={!attiva} class:compatta>
  <span class="ico-r" aria-hidden="true"><Icona nome="ricevuta" /></span>
  <span class="t">
    <b class="m num">{nomeRicevuta(r)}</b>
    <span>{perChi(r)}</span>
    <span class="stato"><span class="pill {stato.tono}">{stato.nome}</span>{#if stato.dettaglio}<span class="det"> {stato.dettaglio}</span>{/if}</span>
  </span>
  <span class="azioni-r">
    <Azione icona="stampa" etichetta="Stampa la ricevuta" href={api.urlPdfRicevuta(r.id)} target="_blank" onclick={stampata} />
    <Azione icona="scarica" etichetta="Scarica il PDF" href={api.urlPdfRicevuta(r.id, true)} download />
    {#if attiva && puoPagare}
      {#if r.intestatario.email}
        <Azione icona="promemoria" etichetta={r.inviataIl ? `Rimanda la ricevuta a ${r.intestatario.email}` : `Manda la ricevuta a ${r.intestatario.email}`} premuto={!!r.inviataIl} disabled={lavoro} onclick={() => invia()} />
      {:else if altraEmail === null}
        <Azione icona="promemoria" etichetta="Manda la ricevuta a un'altra email…" onclick={() => (altraEmail = '')} />
      {/if}
      {#if puoAnnullare}
        <MenuAltro voci={vociAltre} etichetta={nomeRicevuta(r)} pulsante={`Altre azioni per la ${nomeRicevuta(r).toLowerCase()}`} />
      {/if}
    {/if}
  </span>
  {#if altraEmail !== null}
    <form class="sotto modulo-e" onsubmit={(e) => { e.preventDefault(); invia(altraEmail!.trim()); }} use:scorriQui>
      <label class="field"><span class="lbl">Indirizzo email</span>
        <input class="inp" type="email" bind:value={altraEmail} aria-label="Indirizzo email a cui mandarla" required /></label>
      <div class="row a-capo">
        <button type="button" class="btn btn-secondary btn-sm" onclick={() => (altraEmail = null)}>Annulla</button>
        <button class="btn btn-primary btn-sm" disabled={lavoro || !altraEmail.includes('@')}>Manda la ricevuta</button>
      </div>
    </form>
  {/if}
  {#if r.annullataIl}<p class="sotto riga-annullo nome-2r">{storicoDi({ ...r, annullatoIl: r.annullataIl }, { femminile: true, conCosa: 'il pagamento' })}</p>{/if}
  {#if errore}<div class="sotto"><MessaggioBlocco testo={errore} /></div>{/if}
</div>

{#if annulla}
  <FoglioAnnulla ambito="RICEVUTA" titolo={titoloAnnullo('RICEVUTA', { documento: r.tipo === 'FATTURA' ? 'fattura' : 'ricevuta', numero: r.numero })}
                 conseguenza={conseguenzaAnnullo('RICEVUTA')} primario={annulla.rifai ? 'Annulla e rifai' : r.tipo === 'FATTURA' ? 'Annulla la fattura' : 'Annulla la ricevuta'}
                 chiudi={() => (annulla = null)} onannulla={annullaLaRicevuta}>
    {#snippet extra()}
      <RigaSwitch etichetta="Rifalla subito" bind:acceso={annulla!.rifai}>
        {#snippet spiega()}La rifà con i dati di adesso e prende il numero successivo.{/snippet}
      </RigaSwitch>
    {/snippet}
  </FoglioAnnulla>
{/if}

<style>
  .ric { display: flex; align-items: center; gap: var(--space-12); flex-wrap: wrap; padding: var(--space-12) 0; }
  .ico-r { width: 36px; height: 44px; border-radius: var(--radius-sm); border: 1.5px solid var(--line-strong); display: grid; place-items: center; color: var(--seg-fg); flex-shrink: 0; background: var(--surface); }
  .compatta .ico-r { display: none; }
  .t { flex: 1 1 240px; min-width: 0; display: flex; flex-direction: column; gap: 1px; font-size: var(--text-sm); }
  .t > span { color: var(--muted); }
  .num { font-size: var(--text-base); font-weight: 500; color: var(--ink); }
  /* annullata (ADR 0031): sbiadita, con il numero barrato e sotto la riga «annullata il 12/11 da Giulia Rossi · Persona sbagliata» */
  .annullata { opacity: 0.6; }
  .annullata .num { text-decoration: line-through; color: var(--muted); }
  .stato { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-6); }
  .det { color: var(--muted); }
  .azioni-r { display: flex; gap: var(--space-4); align-items: center; flex-shrink: 0; }
  .sotto { flex-basis: 100%; display: flex; gap: var(--space-8); flex-wrap: wrap; align-items: center; }
  .modulo-e { flex-direction: column; align-items: stretch; }
  .riga-annullo.sotto { display: block; }
</style>
