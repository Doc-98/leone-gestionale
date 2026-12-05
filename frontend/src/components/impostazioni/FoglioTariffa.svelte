<script lang="ts">
  import { annuncia } from '../../lib/annuncia';
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import Azione from '../Azione.svelte';
  import Icona from '../Icona.svelte';
  import { messaggioErrore, type Mansione, type PersonaBreve, type Tariffa } from '../../lib/api';
  import { dataBreve } from '../../lib/date';
  import { euroColonna, importoNonValido, numeroDa, perCampo } from '../../lib/numeri';

  /**
   * Il foglio della tariffa di una mansione (ADR 0024): la tariffa «per tutti» da una data, lo storico («Nel tempo») con la
   * correzione di ogni riga e, nello stesso foglio, l'eccezione per una persona. Le tariffe non si eliminano: si chiudono
   * con «Fino al» o si correggono, e lo storico resta giusto.
   */
  let { mansione, storia, base, personale, oggi, modificabile, chiudi, onnuova, oncorreggi }: {
    mansione: Mansione;
    storia: Tariffa[];
    base: Tariffa | undefined;
    personale: PersonaBreve[];
    oggi: string;
    modificabile: boolean;
    chiudi: () => void;
    onnuova: (t: { personaId: string | null; euroOra: number; dal: string }) => Promise<void>;
    oncorreggi: (id: string, euroOra: number, al: string | null) => Promise<void>;
  } = $props();

  type Modo = 'base' | 'eccezione' | 'correggi';
  const uid = $props.id();
  let modo = $state<Modo>('base');
  let importo = $state(untrack(() => (base ? perCampo(base.euroOra) : '')));
  let dal = $state(untrack(() => oggi.slice(0, 8) + '01'));
  let persona = $state('');
  let al = $state('');
  let correggi = $state<Tariffa | null>(null);
  let errore = $state('');
  let lavoro = $state(false);
  /** L'errore del foglio nasce già pieno nel DOM: lo annuncia l'`Annunciatore` (lib/annuncia.ts), non un `role` sul riquadro. */
  $effect(() => { if (errore) annuncia(errore, 'err'); });

  const valida = (t: Tariffa) => t.dal <= oggi && (!t.al || t.al >= oggi);
  const nonValido = $derived(importo.trim() === '' || numeroDa(importo) == null || importoNonValido(importo));
  /** Il messaggio di validazione compare solo mentre si scrive un importo sbagliato: il campo lo cita solo allora. */
  const mostraNonValido = $derived(modificabile && importo.trim() !== '' && nonValido);
  const pillola = (t: Tariffa) => (valida(t) || t.dal > oggi ? `dal ${dataBreve(t.dal)}` : `fino al ${t.al ? dataBreve(t.al) : '—'}`);

  function apriCorrezione(t: Tariffa) {
    errore = '';
    correggi = t;
    importo = perCampo(t.euroOra);
    al = t.al ?? '';
    modo = 'correggi';
  }
  function apriEccezione() {
    errore = '';
    persona = personale[0]?.id ?? '';
    importo = '';
    modo = 'eccezione';
  }
  function indietro() {
    errore = '';
    correggi = null;
    persona = '';
    importo = base ? perCampo(base.euroOra) : '';
    modo = 'base';
  }

  async function salva(e: SubmitEvent) {
    e.preventDefault();
    if (nonValido || lavoro) return;
    lavoro = true;
    errore = '';
    try {
      const n = numeroDa(importo)!;
      if (modo === 'correggi' && correggi) await oncorreggi(correggi.id, n, al || null);
      else await onnuova({ personaId: modo === 'eccezione' ? persona || null : null, euroOra: n, dal });
    } catch (err) {
      errore = messaggioErrore(err);
    } finally {
      lavoro = false;
    }
  }
</script>

<Foglio titolo={mansione.nome} {chiudi} troncaTitolo>
  <form class="modulo" onsubmit={salva}>
    {#if !modificabile}
      <p class="nomargin small muted">{base ? `Tariffa per tutti: ${euroColonna(base.euroOra)} all'ora, dal ${dataBreve(base.dal)}.` : 'La tariffa non è stata impostata: i compensi non si calcolano.'}</p>
    {:else if modo === 'correggi' && correggi}
      <div class="field"><span class="lbl">Correzione</span>
        <span class="muted small">{correggi.persona ? `Solo ${correggi.persona.nome}` : 'Tutti'} · dal {dataBreve(correggi.dal)}</span></div>
      <div class="due">
        <label class="field"><span class="lbl">€ all'ora</span><input class="inp m" inputmode="decimal" bind:value={importo} required aria-invalid={importo.trim() !== '' && nonValido} aria-describedby={mostraNonValido ? 'tariffa-err' : undefined} /></label>
        <div class="field"><span class="lbl-r"><label class="lbl" for={`${uid}-al`}>Fino al</label><Fumetto tema="la correzione di una tariffa">Per un aumento da una certa data aggiungi una tariffa nuova: lo storico resta giusto.</Fumetto></span>
          <input class="inp" id={`${uid}-al`} type="date" bind:value={al} min={correggi.dal} /></div>
      </div>
    {:else}
      {#if modo === 'eccezione'}
        <label class="field"><span class="lbl">Per</span>
          <select class="inp" bind:value={persona}>{#each personale as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}</select></label>
      {/if}
      <div class="due">
        <label class="field"><span class="lbl">€ all'ora{modo === 'eccezione' ? '' : ', per tutti'}</span>
          <input class="inp m" inputmode="decimal" bind:value={importo} required placeholder="9,50" aria-invalid={importo.trim() !== '' && nonValido} aria-describedby={mostraNonValido ? 'tariffa-err' : undefined} /></label>
        <div class="field"><span class="lbl-r"><label class="lbl" for={`${uid}-dal`}>Dal</label><Fumetto tema="la data della tariffa">Una tariffa nuova vale dalla data scelta; i mesi passati restano con quella di allora.</Fumetto></span>
          <input class="inp" id={`${uid}-dal`} type="date" bind:value={dal} required /></div>
      </div>
    {/if}

    {#if storia.length}
      <div class="field"><span class="lbl">Nel tempo</span>
        <ul class="storia">
          {#each storia as s (s.id)}
            <li><span class="q mono">{euroColonna(s.euroOra)}</span><span class="p">{s.persona ? `${s.persona.nome} (eccezione)` : 'tutti'}</span>
              <span class="pill {valida(s) ? 'passa' : ''}">{pillola(s)}</span>
              {#if modificabile}<Azione icona="matita" etichetta={`Correggi la tariffa di ${euroColonna(s.euroOra)} dal ${dataBreve(s.dal)}`} onclick={() => apriCorrezione(s)} />{/if}</li>
          {/each}
        </ul></div>
    {/if}

    {#if modificabile && modo === 'base' && personale.length}
      <button type="button" class="aggiungi-riga" onclick={apriEccezione}><Icona nome="piu" /><span>Aggiungi un'eccezione</span></button>
    {/if}

    {#if mostraNonValido}<p class="msg err nomargin" id="tariffa-err">Scrivi la tariffa in euro, es. 9 o 9,50</p>{/if}
    {#if errore}<p class="msg err nomargin" data-testid="messaggio">{errore}</p>{/if}

    {#if modificabile}
      <div class="azioni-foglio">
        <button type="button" class="btn btn-secondary" onclick={modo === 'base' ? chiudi : indietro}>Annulla</button>
        <button type="submit" class="btn btn-accent" disabled={lavoro || nonValido}>{modo === 'correggi' ? 'Salva la correzione' : 'Salva la tariffa'}</button>
      </div>
    {/if}
  </form>
</Foglio>

<style>
  .modulo { display: flex; flex-direction: column; gap: var(--space-14); container-type: inline-size; }
  .due { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-10); }
  @container (max-width: 359px) { .due { grid-template-columns: minmax(0, 1fr); } }
  select.inp { appearance: auto; }
  .lbl-r { display: flex; align-items: center; gap: var(--space-6); }
  .lbl { white-space: nowrap; }
  .storia { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .storia li { display: flex; align-items: center; gap: var(--space-10); min-height: 48px; border-top: 1px solid var(--line-soft); font-size: var(--text-md); }
  .storia li:first-child { border-top: none; }
  .storia .q { font-weight: 600; min-width: 64px; white-space: nowrap; }
  .storia .p { flex: 1; min-width: 0; color: var(--muted); font-size: var(--text-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .azioni-foglio { display: flex; justify-content: flex-end; gap: var(--space-10); flex-wrap: wrap; }
  .azioni-foglio :global(.btn) { white-space: nowrap; }
</style>
