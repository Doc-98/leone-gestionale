<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, messaggioErrore, type AnteprimaRinuncia, type CanaleCampagna, type RichiestaCampagna } from '../../lib/api';
  import { iso } from '../../lib/date';
  import { euroColonna, importoNonValido, perCampo } from '../../lib/numeri';
  import {
    corpoRinuncia, importoCorretto, importoFinale, mancaRinuncia, MAX_NOTA, testoDoveVa, testoEsitoRinuncia, testoIscrizione, testoProposto, type DatiRinuncia,
  } from '../../lib/scorrimentoCampagna';

  /**
   * «Rinuncia» di una richiesta iscritta, o accettata con l'abbonamento dell'acconto (ADR 0018, parte 4; brief fase 4, R5): è un recesso. Il server dice quanto ha
   * pagato davvero, la percentuale della regola «Recesso» al giorno della rinuncia e il rimborso proposto, con dove va (borsellino, denaro o a scelta). Chi ha
   * «Cambiare l'importo proposto» corregge l'importo finale (da 0 al pagato), con una nota obbligatoria che resta nello storico del cliente; la percentuale proposta resta
   * visibile accanto. Canale, giorno (non nel futuro) e nota come ogni risposta registrata per conto della famiglia. Il posto liberato entra subito nello scorrimento.
   */
  let { richiesta, chiudi, fatto }: {
    richiesta: RichiestaCampagna;
    chiudi: () => void;
    fatto: (r: RichiestaCampagna, testo: string) => void;
  } = $props();

  const oggi = iso(new Date());
  let canale = $state<CanaleCampagna>('TELEFONO');
  let giorno = $state(oggi);
  let nota = $state('');
  let anteprima = $state<AnteprimaRinuncia | null>(null);
  let erroreCarica = $state('');
  let correggi = $state(false);
  let importo = $state('');
  let motivoImporto = $state('');
  let modo = $state<'BORSELLINO' | 'DENARO' | ''>('');

  // la regola di recesso vale «al giorno della rinuncia»: se si cambia il giorno si rilegge
  $effect(() => {
    const g = giorno;
    if (!g || g > oggi) return;
    let vivo = true;
    api.anteprimaRinuncia(richiesta.id, g === oggi ? null : g)
      .then((a) => { if (vivo) { anteprima = a; erroreCarica = ''; } })
      .catch((e) => { if (vivo) erroreCarica = messaggioErrore(e, 'Non riesco a calcolare il rimborso.'); });
    return () => { vivo = false; };
  });

  const dati = $derived<DatiRinuncia | null>(anteprima ? { anteprima, canale, giorno, oggi, nota, importo: correggi ? importo : '', motivoImporto, modo } : null);
  const mancante = $derived(dati ? mancaRinuncia(dati) : 'Calcolo il rimborso…');
  const nome = $derived(`${richiesta.nome} ${richiesta.cognome}`);
  const finale = $derived(dati ? importoFinale(dati) : null);
  const corretto = $derived(!!dati && importoCorretto(dati));

  async function salva() {
    if (!dati) return false;
    const r = await api.rinunciaConRimborso(richiesta.id, corpoRinuncia(dati));
    fatto(r, testoEsitoRinuncia(nome, dati));
  }
</script>

<Foglio titolo="Rinuncia di {nome}" {chiudi} troncaTitolo>
  <ModuloFoglio primario="Registra la rinuncia" lavoroTesto="Registro…" pericolo {chiudi} onsalva={salva} disabilitato={!!mancante} errore={erroreCarica}>
    <p class="muted small nomargin sotto-titolo">{richiesta.corso} · iscritta, la rinuncia è un recesso</p>

    <div class="due">
      <label class="field"><span class="lbl">Canale</span>
        <select class="inp" bind:value={canale} aria-label="Canale della rinuncia">
          <option value="TELEFONO">Telefono</option>
          <option value="SPORTELLO">Sportello</option>
          <option value="EMAIL">Email</option>
          <option value="MODULO">Modulo</option>
        </select></label>
      <label class="field"><span class="lbl">Ha rinunciato il</span>
        <input class="inp m" type="date" bind:value={giorno} max={oggi} aria-label="Giorno della rinuncia" aria-invalid={!giorno || giorno > oggi} /></label>
    </div>

    <label class="field"><span class="lbl">Nota <span class="muted obbl">facoltativa</span></span>
      <textarea class="inp area" rows="2" maxlength={MAX_NOTA} bind:value={nota} aria-label="Nota sulla rinuncia"></textarea>
      <span class="muted small conta">{nota.length}/{MAX_NOTA}</span></label>

    <section class="rimborso" aria-label="Rimborso">
      <span class="lbl titolo-c">Rimborso <Fumetto tema="il rimborso del recesso">La percentuale della regola «Recesso» della stagione, al giorno della rinuncia, sul pagato davvero. Chi può cambiare l'importo proposto lo corregge qui sotto, con una nota che resta nello storico del cliente.</Fumetto></span>
      {#if !anteprima}
        <span class="muted small">{erroreCarica ? 'Rimborso non disponibile.' : 'Calcolo il rimborso…'}</span>
      {:else}
        <div class="riga-r" class:barrato={corretto}>
          <span class="muted small">{corretto ? 'Proposto' : 'Da restituire'}</span><b class="mono" data-testid="proposto">{euroColonna(anteprima.proposto)}</b>
        </div>
        <span class="muted small" data-testid="frase-recesso">{testoProposto(anteprima)}</span>
        {#if corretto && finale != null}
          <div class="riga-r"><span class="muted small">Importo finale</span><b class="mono" data-testid="finale">{euroColonna(finale)}</b></div>
        {/if}
        {#if anteprima.puoCorreggere}
          {#if correggi}
            <div class="due">
              <label class="field"><span class="muted small">Importo</span>
                <input class="inp m" inputmode="decimal" bind:value={importo} aria-label="Importo del rimborso" aria-invalid={importoNonValido(importo)} /></label>
              <label class="field"><span class="muted small">Motivo</span>
                <input class="inp" bind:value={motivoImporto} maxlength={MAX_NOTA} aria-label="Motivo della correzione" autocomplete="off" /></label>
            </div>
            <button type="button" class="btn btn-quieto btn-sm sx" onclick={() => { correggi = false; importo = ''; motivoImporto = ''; }}>Torna al proposto</button>
          {:else}
            <button type="button" class="btn btn-quieto btn-sm sx" onclick={() => { correggi = true; importo = perCampo(anteprima!.proposto); }}>Cambia l'importo…</button>
          {/if}
        {/if}

        {#if anteprima.modo === 'A_SCELTA' && (finale ?? 0) > 0}
          <div class="field">
            <span class="lbl">Dove va</span>
            <div class="seg" style:--n="2" role="group" aria-label="Dove va il rimborso">
              <button type="button" aria-pressed={modo === 'BORSELLINO'} onclick={() => (modo = 'BORSELLINO')}>Borsellino</button>
              <button type="button" aria-pressed={modo === 'DENARO'} onclick={() => (modo = 'DENARO')}>Denaro</button>
            </div>
          </div>
        {:else if (finale ?? 0) > 0}
          <span class="muted small">Va {testoDoveVa(anteprima.modo)}.</span>
        {/if}
        <span class="muted small">{testoIscrizione(anteprima)}</span>
      {/if}
    </section>
    {#if mancante && anteprima}<span class="muted small" role="status">{mancante}</span>{/if}
  </ModuloFoglio>
</Foglio>

<style>
  .nomargin { margin: 0; }
  .sotto-titolo { overflow-wrap: anywhere; }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-6); }
  .obbl { text-transform: none; letter-spacing: 0; font-weight: 500; }
  .due { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-10); }
  .area { min-height: 64px; resize: vertical; font: inherit; }
  .conta { text-align: right; white-space: nowrap; }
  .rimborso { display: flex; flex-direction: column; gap: var(--space-6); padding: var(--space-12); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .riga-r { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-8); }
  .riga-r b { font-size: var(--text-xl); white-space: nowrap; }
  .riga-r.barrato b { text-decoration: line-through; color: var(--muted); font-size: var(--text-md); }
  .sx { align-self: flex-start; }
</style>
