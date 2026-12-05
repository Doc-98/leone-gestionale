<script lang="ts">
  import { annuncia } from '../../lib/annuncia';
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import Azione from '../Azione.svelte';
  import RiquadroAcceso from '../RiquadroAcceso.svelte';
  import ElencoModificabile from '../ElencoModificabile.svelte';
  import { impila } from '../../lib/impila';
  import { righeBlocco } from '../../lib/blocco';
  import { messaggioErrore, type Mansione, type PostazioneGestione, type Sesso, type Spazio } from '../../lib/api';
  import { nomeNellArea } from '../../lib/postazioni';
  import { numero } from '../../lib/numeri';

  /**
   * Il foglio di una postazione. Una postazione salvata si accende e si spegne subito (dati salvati, come il foglio di
   * un'offerta); una nuova imposta la bozza. Nella vista a tessere il foglio porta anche l'ordine nell'area; in fondo,
   * per una salvata, il cestino (stesso comportamento di quello della riga).
   */
  let { mansione, postazione, iniziale, spazi, conOrdine, compagne, modificabile, acceso, chiudi, onsalva, onacceso, onriordina, onelimina }: {
    mansione: Mansione;
    /** i dati salvati (vivi); null = nuova */
    postazione: PostazioneGestione | null;
    iniziale: { nome: string; spazio: string; sesso: '' | Sesso; ore: string };
    spazi: Spazio[];
    /** vista a tessere: mostra «Ordine nell'area» */
    conOrdine: boolean;
    /** le postazioni della stessa area, nell'ordine di adesso */
    compagne: PostazioneGestione[];
    modificabile: boolean;
    acceso: boolean;
    chiudi: () => void;
    onsalva: (d: { nome: string; spazioId: string | null; soloSesso: Sesso | null; ore: number | null; attiva: boolean }) => Promise<void>;
    onacceso: (v: boolean) => void;
    onriordina: (ids: string[]) => Promise<unknown>;
    onelimina: () => Promise<string | undefined>;
  } = $props();

  const uid = $props.id();
  let bozza = $state(untrack(() => ({ ...iniziale })));
  const originale = untrack(() => JSON.stringify([iniziale.nome, iniziale.spazio, iniziale.sesso, iniziale.ore.trim()]));
  let nuovoAcceso = $state(true);
  let errore = $state('');
  let blocco = $state('');
  let lavoro = $state(false);
  /** L'errore del foglio nasce già pieno nel DOM: lo annuncia l'`Annunciatore` (lib/annuncia.ts), non un `role` sul riquadro. */
  $effect(() => { if (blocco) annuncia(blocco, 'err'); });
  $effect(() => { if (errore) annuncia(errore, 'err'); });

  const oreDa = (s: string) => (s.trim() ? Number(s.trim().replace(',', '.')) : null);
  const oreValide = $derived.by(() => { const n = oreDa(bozza.ore); return n == null || (Number.isFinite(n) && n > 0 && n <= 168); });
  const cambiata = $derived(!postazione || JSON.stringify([bozza.nome, bozza.spazio, bozza.sesso, bozza.ore.trim()]) !== originale);
  const accesoFoglio = $derived(postazione ? acceso : nuovoAcceso);
  const futuri = $derived(postazione && !postazione.attiva ? (postazione.turniFuturi ?? 0) : 0);
  const spaziDellImpianto = $derived(spazi.filter((s) => s.impiantoId === mansione.impiantoId));
  const nomeSpazio = (id: string | null) => spazi.find((s) => s.id === id)?.nome ?? '';

  function cambiaAcceso(v: boolean) {
    if (postazione) onacceso(v);
    else nuovoAcceso = v;
  }

  async function salva(e: SubmitEvent) {
    e.preventDefault();
    if (!bozza.nome.trim() || !oreValide || !cambiata || lavoro) return;
    lavoro = true;
    errore = '';
    try {
      await onsalva({ nome: bozza.nome.trim(), spazioId: bozza.spazio || null, soloSesso: bozza.sesso || null, ore: oreDa(bozza.ore), attiva: accesoFoglio });
    } catch (err) {
      errore = messaggioErrore(err);
    } finally {
      lavoro = false;
    }
  }
  async function elimina() {
    blocco = '';
    errore = '';
    const motivo = await onelimina();
    if (motivo) blocco = motivo;
  }
  const SESSI: { v: '' | Sesso; t: string }[] = [{ v: '', t: 'Tutti' }, { v: 'F', t: 'Solo donne' }, { v: 'M', t: 'Solo uomini' }];
</script>

{#snippet pillolaSpenta()}
  {#if !accesoFoglio}<span class="pill">spenta</span>{/if}
{/snippet}

<Foglio titolo={postazione ? postazione.nome : 'Nuova postazione'} {chiudi} troncaTitolo dopoTitolo={pillolaSpenta}>
  <form class="modulo" onsubmit={salva}>
    {#if modificabile}
      <RiquadroAcceso acceso={accesoFoglio} onacceso={cambiaAcceso} nome={postazione?.nome ?? bozza.nome.trim()} />
      {#if futuri > 0}<p class="avviso nomargin" role="status">Ha ancora {futuri === 1 ? '1 turno' : `${numero(futuri)} turni`} da oggi in poi: restano validi.</p>{/if}

      <div class="field"><span class="lbl-r"><label class="lbl" for={`${uid}-nome`}>Nome</label><Fumetto tema="il nome della postazione">La parte prima di « · » è l'area: le postazioni con la stessa area stanno insieme.</Fumetto></span>
        <input class="inp" id={`${uid}-nome`} bind:value={bozza.nome} maxlength="120" required autocomplete="off" placeholder="Es. Spogliatoio M · Postazione 3" /></div>
      <label class="field"><span class="lbl">Spazio</span>
        <select class="inp" bind:value={bozza.spazio}><option value="">Nessuno</option>{#each spaziDellImpianto as s (s.id)}<option value={s.id}>{s.nome}</option>{/each}</select></label>
      <div class="field"><span class="lbl-r"><span class="lbl" id={`${uid}-chi`}>Chi ci può lavorare</span><Fumetto tema="chi può lavorare nella postazione">Chi non può lavorarci non compare tra i candidati (conta il sesso in anagrafica).</Fumetto></span>
        <div class="seg" style:--n={3} use:impila role="group" aria-labelledby={`${uid}-chi`}>
          {#each SESSI as s (s.v)}<button type="button" aria-pressed={bozza.sesso === s.v} onclick={() => (bozza.sesso = s.v)}>{s.t}</button>{/each}
        </div></div>
      <div class="field"><span class="lbl-r"><label class="lbl" for={`${uid}-ore`}>Ore da coprire a settimana</label><Fumetto tema="le ore da coprire">In pianificazione si vede se la settimana ne copre meno; con la tariffa danno il costo stimato. Lascia vuoto se non serve.</Fumetto></span>
        <span class="ore-in"><input class="inp m corto" id={`${uid}-ore`} inputmode="decimal" bind:value={bozza.ore} placeholder="40" aria-invalid={!oreValide} /><span class="muted">ore</span></span>
        {#if !oreValide}<span class="small avviso">Scrivi un numero di ore tra 0 e 168.</span>{/if}</div>

      {#if conOrdine && postazione}
        <div class="field"><span class="lbl-r"><span class="lbl">Ordine nell'area</span><Fumetto tema="l'ordine nell'area">È l'ordine delle righe in pianificazione. Trascina la maniglia, o usa le frecce su e giù.</Fumetto></span>
          <ElencoModificabile
            elementi={compagne}
            nome={(p) => p.nome}
            nomeElemento="postazione"
            riga={ordine}
            haCestino={() => false}
            haInterruttore={() => false}
            soloCestino
            onriordina={onriordina}
          />
        </div>
      {/if}
    {:else if postazione}
      <p class="nomargin small muted">{[nomeSpazio(postazione.spazioId), postazione.soloSesso === 'F' ? 'solo donne' : postazione.soloSesso === 'M' ? 'solo uomini' : 'tutti', postazione.oreSettimanali ? `${numero(postazione.oreSettimanali)} ore da coprire a settimana` : ''].filter(Boolean).join(' · ')}</p>
      {#if !postazione.attiva}<p class="nomargin"><span class="tag t-altro">Spenta</span></p>{/if}
    {/if}

    {#if blocco}
      <p class="blocco" data-testid="messaggio">{#each righeBlocco(blocco) as r, k (k)}<span class="riga-b">{#if r.attacco}<b>{r.attacco}</b>{' '}{/if}{r.resto}{' '}</span>{/each}</p>
    {/if}
    {#if errore}<p class="msg err nomargin" data-testid="messaggio">{errore}</p>{/if}

    {#if modificabile}
      <div class="azioni-foglio">
        {#if postazione}
          {#if postazione.eliminazionePesante}
            <Azione icona="cestino" tono="danger" etichetta="Elimina la postazione…" onclick={elimina} />
          {:else}
            <Azione icona="cestino" tono="danger" etichetta="Elimina la postazione" conferma="Elimina?" onclick={elimina} />
          {/if}
        {/if}
        <span class="grow"></span>
        <button type="button" class="btn btn-secondary" onclick={chiudi}>Annulla</button>
        <button type="submit" class="btn btn-accent" disabled={!bozza.nome.trim() || !oreValide || !cambiata || lavoro}>{postazione ? 'Salva la postazione' : 'Aggiungi la postazione'}</button>
      </div>
    {/if}
  </form>
</Foglio>

{#snippet ordine(p: PostazioneGestione)}
  <span class="col-o"><strong class="nome-o">{nomeNellArea(p.nome)}</strong>{#if p.id === postazione?.id}<span class="pill cloro">questa</span>{/if}</span>
{/snippet}

<style>
  .modulo { display: flex; flex-direction: column; gap: var(--space-14); }
  select.inp { appearance: auto; }
  /* le tre voci hanno la stessa larghezza; se non ci stanno in fila vanno una sotto l'altra */
  .seg { grid-template-columns: repeat(var(--n), var(--col, 1fr)); }
  .seg button { min-height: 44px; }
  .seg:global([data-impilato]) { grid-template-columns: 1fr; }
  .lbl-r { display: flex; align-items: center; gap: var(--space-6); }
  .lbl { white-space: nowrap; }
  .ore-in { display: flex; align-items: center; gap: var(--space-8); }
  .ore-in .inp { width: 96px; font-family: var(--font-mono); }
  .avviso { color: var(--warn); font-size: var(--text-sm); }
  .col-o { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .nome-o { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .blocco { margin: 0; padding: var(--space-8) var(--space-12); border-radius: var(--radius-md); background: var(--ferma-bg); color: var(--ferma-fg); font-size: var(--text-sm); display: flex; flex-direction: column; gap: var(--space-4); }
  .blocco b { color: inherit; font-weight: 700; }
  .azioni-foglio { display: flex; align-items: center; justify-content: flex-end; gap: var(--space-10); flex-wrap: wrap; }
  .azioni-foglio :global(.btn) { white-space: nowrap; }
</style>
