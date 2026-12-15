<script lang="ts">
  import Conferma from '../Conferma.svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, eCodice, messaggioErrore, type AnteprimaChiusura, type Campagna } from '../../lib/api';
  import { ETICHETTE_STATO, indirizzoRiconferme, scadenza } from '../../lib/campagne';
  import { iso } from '../../lib/date';
  import { indirizzoGraduatoria } from '../../lib/graduatoria';
  import { quanti } from '../../lib/plurali';
  import { sessione } from '../../lib/sessione.svelte';
  import { effettoChiusura, puoChiudere, testoEffettoChiusura, testoEsitoChiusura } from '../../lib/scorrimentoCampagna';

  /**
   * «Chiudi la campagna…» (ADR 0026 sezione 8, brief fase 4, R7): permesso «Campagne», campagna aperta. Si chiude solo senza proposte aperte né accettate in attesa del turno
   * o dell'acconto: l'anteprima le elenca, ognuna con il suo «Apri». Le bozze della griglia si tolgono. Le richieste rimaste (in graduatoria, scadute, da proporre) si
   * scelgono: «In lista d'attesa» manda le nuove nelle liste d'attesa (con «aspetta fino al», uno per tutte) e chiude le riconferme; «Chiudi» chiude tutte.
   * Una campagna chiusa è in sola lettura: due tocchi («Chiudi?») per confermare.
   */
  let { campagna, chiudi, fatto }: {
    campagna: Campagna;
    chiudi: () => void;
    fatto: (c: Campagna, testo: string) => void;
  } = $props();

  const oggi = iso(new Date());
  let anteprima = $state<AnteprimaChiusura | null>(null);
  let erroreCarica = $state('');
  let rimaste = $state<'ATTESA' | 'CHIUDI'>('ATTESA');
  let finoAl = $state('');
  let errore = $state('');
  let lavoro = $state(false);

  async function carica() {
    try {
      const a = await api.anteprimaChiusura(campagna.id);
      if (!anteprima) finoAl = a.finoAlDiBase && a.finoAlDiBase >= oggi ? a.finoAlDiBase : '';
      anteprima = a;
      erroreCarica = '';
    } catch (e) {
      erroreCarica = messaggioErrore(e, 'Non riesco a leggere cosa resta da chiudere.');
    }
  }
  void carica();

  const libera = $derived(!!anteprima && puoChiudere(anteprima));
  // mettere le nuove in lista d'attesa richiede anche «Iscrizioni» (il server risponde 403): senza, quella scelta è spenta e restano «Chiudi tutte»
  const nuoveRimaste = $derived(anteprima ? anteprima.rimaste.nuoveInGraduatoria + anteprima.rimaste.nuoveScadute : 0);
  const attesaSpenta = $derived(nuoveRimaste > 0 && !sessione.puo('ISCRIZIONI'));
  const scelta = $derived(attesaSpenta ? 'CHIUDI' : rimaste);
  const effetto = $derived(anteprima ? effettoChiusura(anteprima, scelta) : { inAttesa: 0, chiuse: 0 });
  const finoAlOk = $derived(!finoAl || finoAl >= oggi);
  const apri = (r: AnteprimaChiusura['proposteAperte'][number]) => (r.tipo === 'NUOVA'
    ? indirizzoGraduatoria(campagna.id, { corso: r.corsoId, richiesta: r.id })
    : indirizzoRiconferme(campagna.id, { richiesta: r.id }));

  async function chiudiOra() {
    if (!anteprima || lavoro) return;
    lavoro = true;
    errore = '';
    try {
      const c = await api.chiudiCampagna(campagna.id, { rimaste: scelta, ...(scelta === 'ATTESA' && effetto.inAttesa > 0 ? { finoAl: finoAl || null } : {}) });
      fatto(c, testoEsitoChiusura(campagna.nome, effetto));
    } catch (e) {
      errore = messaggioErrore(e);
      // qualcuno ha fatto una proposta nel frattempo: si rilegge l'elenco
      if (eCodice(e, 'PROPOSTE_APERTE')) await carica();
    } finally {
      lavoro = false;
    }
  }
</script>

<Foglio titolo="Chiudi la campagna" {chiudi} bloccato={lavoro}>
  <ModuloFoglio senzaPrimario {chiudi} uscita="Annulla" errore={erroreCarica}>
    <p class="muted small nomargin">{campagna.nome} · dopo la chiusura la campagna è in sola lettura.</p>

    {#if !anteprima}
      {#if !erroreCarica}<span class="muted small">Controllo cosa resta…</span>{/if}
    {:else if !libera}
      <section class="aperte" aria-label="Proposte ancora aperte">
        <MessaggioBlocco tipo="avviso" testo={`Prima di chiudere:\n${quanti(anteprima.proposteAperte.length, 'proposta è ancora aperta', 'proposte sono ancora aperte')} o in attesa dell'acconto o del turno. Chiudile una per una.`} chiave="proposte-aperte" />
        <ul class="elenco">
          {#each anteprima.proposteAperte as r (r.id)}
            <li><span class="t"><b>{r.nome} {r.cognome}</b>
              <span class="muted small">{[ETICHETTE_STATO[r.stato], r.corso, r.scadeIl ? (scadenza(r.scadeIl.slice(0, 10), oggi)?.testo ?? '') : ''].filter(Boolean).join(' · ')}</span></span>
              <a class="btn btn-secondary btn-sm" href={apri(r)} aria-label="Apri la richiesta di {r.nome} {r.cognome}" onclick={chiudi}>Apri</a></li>
          {/each}
        </ul>
      </section>
    {:else}
      {#if anteprima.bozze > 0}
        <p class="small nomargin">{quanti(anteprima.bozze, 'bozza della griglia si toglie', 'bozze della griglia si tolgono')}: non è stato mandato niente.</p>
      {/if}

      <div class="field">
        <span class="lbl titolo-c">Le richieste rimaste <Fumetto tema="le richieste rimaste">Sono quelle ancora in graduatoria, scadute o da proporre. In lista d'attesa vanno solo le nuove: una riconferma rimasta si chiude (se la famiglia la vuole ancora, «Rientra tra le richieste nuove» c'è prima della chiusura).</Fumetto></span>
        <div class="seg" style:--n="2" role="group" aria-label="Le richieste rimaste">
          <button type="button" aria-pressed={scelta === 'ATTESA'} disabled={attesaSpenta} onclick={() => (rimaste = 'ATTESA')}>In lista d'attesa</button>
          <button type="button" aria-pressed={scelta === 'CHIUDI'} onclick={() => (rimaste = 'CHIUDI')}>Chiudi tutte</button>
        </div>
        {#if attesaSpenta}<span class="muted small" data-testid="attesa-spenta">Per mettere le richieste in lista d'attesa serve il permesso «Iscrizioni»: senza, restano «Chiudi tutte».</span>{/if}
        <span class="muted small" data-testid="effetto-chiusura">{testoEffettoChiusura(effetto)}</span>
      </div>

      {#if scelta === 'ATTESA' && effetto.inAttesa > 0}
        <label class="field"><span class="lbl">Aspettano fino al <span class="muted obbl">facoltativo</span></span>
          <input class="inp m" type="date" bind:value={finoAl} min={oggi} aria-label="Aspettano fino al" aria-invalid={!finoAlOk} />
          <span class="muted small">Uno per tutte. Vuoto: restano in lista finché non si tolgono.</span></label>
      {/if}

      {#if errore}<MessaggioBlocco testo={errore} chiave={errore} />{/if}
      <Conferma class="btn btn-accent" tono="cloro" domanda="Chiudi?" disabled={lavoro || !finoAlOk} onclick={chiudiOra}>{lavoro ? 'Chiudo…' : 'Chiudi la campagna'}</Conferma>
    {/if}
  </ModuloFoglio>
</Foglio>

<style>
  .nomargin { margin: 0; }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-6); }
  .obbl { text-transform: none; letter-spacing: 0; font-weight: 500; }
  .aperte { display: flex; flex-direction: column; gap: var(--space-10); }
  .elenco { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .elenco li { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); min-width: 0; }
  .elenco li:first-child { border-top: none; }
  .t { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .t b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .t span { overflow-wrap: anywhere; }
</style>
