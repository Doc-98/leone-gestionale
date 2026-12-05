<script lang="ts">
  import { annuncia } from '../../lib/annuncia';
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import Azione from '../Azione.svelte';
  import ElencoModificabile from '../ElencoModificabile.svelte';
  import { righeBlocco } from '../../lib/blocco';
  import { coordinatoriCheRestanoSenzaGruppi } from '../../lib/postazioni';
  import { messaggioErrore, type Impianto, type Mansione, type PersonaBreve } from '../../lib/api';

  /**
   * Il foglio della mansione: nome, impianto (solo nuova e con più impianti), colonna nel foglio ore e chi coordina il gruppo
   * (elenco dei coordinatori scelti e tendina per aggiungerne). Si salva con il pulsante; per una salvata, in fondo, il cestino.
   */
  let { mansione, impianti, voci, personale, coordinaAltrove = [], modificabile, chiudi, onsalva, onelimina }: {
    mansione: Mansione | null;
    impianti: Impianto[];
    voci: string[];
    personale: PersonaBreve[];
    /** Gli id di chi coordina un'altra mansione dello stesso impianto: toglierli da qui non li lascia senza gruppi. */
    coordinaAltrove?: string[];
    modificabile: boolean;
    chiudi: () => void;
    onsalva: (d: { nome: string; voce: string | null; impiantoId: string; coordinatori: string[] }) => Promise<void>;
    /** Il cestino: restituisce il motivo se non si può, altrimenti niente (e chi chiama chiude il foglio). */
    onelimina: () => Promise<string | undefined>;
  } = $props();

  let nome = $state(untrack(() => mansione?.nome ?? ''));
  let voce = $state(untrack(() => mansione?.voceFoglioOre ?? ''));
  let impianto = $state(untrack(() => mansione?.impiantoId ?? impianti[0]?.id ?? ''));
  let coordinatori = $state<string[]>(untrack(() => mansione?.coordinatori.map((c) => c.id) ?? []));
  let errore = $state('');
  let blocco = $state('');
  let lavoro = $state(false);
  /** L'errore del foglio nasce già pieno nel DOM: lo annuncia l'`Annunciatore` (lib/annuncia.ts), non un `role` sul riquadro. */
  $effect(() => { if (blocco) annuncia(blocco, 'err'); });
  $effect(() => { if (errore) annuncia(errore, 'err'); });

  const firma = (n: string, v: string, c: string[]) => JSON.stringify([n.trim(), v, [...c].sort()]);
  const originale = untrack(() => firma(mansione?.nome ?? '', mansione?.voceFoglioOre ?? '', mansione?.coordinatori.map((c) => c.id) ?? []));
  /** una mansione salvata si salva solo se è cambiato qualcosa */
  const cambiata = $derived(!mansione || firma(nome, voce, coordinatori) !== originale);

  const nomi = $derived(new Map([...(mansione?.coordinatori ?? []), ...personale].map((p) => [p.id, p.nome])));
  const scelti = $derived(coordinatori.map((id) => ({ id, nome: nomi.get(id) ?? 'Persona' })));
  /** Tolti da qui, resterebbero senza gruppi: non vedrebbero più le ore dello staff. */
  const senzaGruppi = $derived(mansione ? coordinatoriCheRestanoSenzaGruppi(mansione.coordinatori.map((c) => c.id), coordinatori, coordinaAltrove) : []);
  const disponibili = $derived(personale.filter((p) => !coordinatori.includes(p.id)));

  async function salva(e: SubmitEvent) {
    e.preventDefault();
    if (!nome.trim() || !cambiata || lavoro) return;
    lavoro = true;
    errore = '';
    try {
      await onsalva({ nome: nome.trim(), voce: voce || null, impiantoId: impianto, coordinatori });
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
</script>

<Foglio titolo={mansione ? mansione.nome : 'Nuova mansione'} {chiudi} troncaTitolo>
  <form class="modulo" onsubmit={salva}>
    {#if modificabile}
      <label class="field"><span class="lbl">Nome</span><input class="inp" bind:value={nome} maxlength="120" required autocomplete="off" placeholder="Es. Assistente spogliatoio" /></label>
      {#if !mansione && impianti.length > 1}
        <label class="field"><span class="lbl">Impianto</span><select class="inp" bind:value={impianto}>{#each impianti as i (i.id)}<option value={i.id}>{i.nome}</option>{/each}</select></label>
      {/if}
      <label class="field"><span class="lbl">Colonna nel foglio ore</span>
        <select class="inp" bind:value={voce}><option value="">Colonna propria (col nome della mansione)</option>{#each voci as v (v)}<option value={v}>{v}</option>{/each}</select></label>
      <div class="field"><span class="lbl-r"><span class="lbl">Chi coordina il gruppo</span><Fumetto tema="chi coordina il gruppo">Con il permesso «Ore dello staff» chi coordina vede le ore solo dei suoi gruppi; chi non ne coordina nessuno, la direzione, li vede tutti.</Fumetto></span>
        <ElencoModificabile
          elementi={scelti}
          nome={(c) => c.nome}
          nomeElemento="coordinatore"
          riga={coordinatore}
          riordinabile={false}
          haInterruttore={() => false}
          soloCestino
          conferma="Rimuovi?"
          etichettaElimina={(c) => `Rimuovi ${c.nome} dai coordinatori`}
          onelimina={(c) => { coordinatori = coordinatori.filter((x) => x !== c.id); }}
        />
        {#if disponibili.length}
          <select class="inp" aria-label="Aggiungi un coordinatore" value="" onchange={(e) => { const v = e.currentTarget.value; if (v) coordinatori = [...coordinatori, v]; e.currentTarget.value = ''; }}>
            <option value="">Aggiungi un coordinatore…</option>
            {#each disponibili as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}
          </select>
        {/if}
        {#if senzaGruppi.length}<p class="avviso-gruppi nomargin small" role="status">Resterà senza gruppi: non vedrà più le ore dello staff.</p>{/if}
      </div>
    {:else if mansione}
      <p class="nomargin small muted">Foglio ore: {mansione.voceFoglioOre ? `colonna «${mansione.voceFoglioOre}»` : 'colonna propria'}.</p>
      <p class="nomargin small muted">Coordina: {mansione.coordinatori.length ? mansione.coordinatori.map((c) => c.nome).join(', ') : 'chi ha il permesso «Ore dello staff»'}.</p>
    {/if}

    {#if blocco}
      <p class="blocco" data-testid="messaggio">{#each righeBlocco(blocco) as r, k (k)}<span class="riga-b">{#if r.attacco}<b>{r.attacco}</b>{' '}{/if}{r.resto}{' '}</span>{/each}</p>
    {/if}
    {#if errore}<p class="msg err nomargin" data-testid="messaggio">{errore}</p>{/if}

    {#if modificabile}
      <div class="azioni-foglio">
        {#if mansione}
          {#if mansione.eliminazionePesante}
            <Azione icona="cestino" tono="danger" etichetta="Elimina la mansione…" onclick={elimina} />
          {:else}
            <Azione icona="cestino" tono="danger" etichetta="Elimina la mansione" conferma="Elimina?" onclick={elimina} />
          {/if}
        {/if}
        <span class="grow"></span>
        <button type="button" class="btn btn-secondary" onclick={chiudi}>Annulla</button>
        <button type="submit" class="btn btn-accent" disabled={!nome.trim() || !cambiata || lavoro}>{mansione ? 'Salva la mansione' : 'Aggiungi la mansione'}</button>
      </div>
    {/if}
  </form>
</Foglio>

{#snippet coordinatore(c: { id: string; nome: string })}
  <strong class="nome-c">{c.nome}</strong>
{/snippet}

<style>
  .modulo { display: flex; flex-direction: column; gap: var(--space-14); }
  select.inp { appearance: auto; }
  .lbl-r { display: flex; align-items: center; gap: var(--space-6); }
  .lbl { white-space: nowrap; }
  .nome-c { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
  .avviso-gruppi { color: var(--warn); }
  .blocco { margin: 0; padding: var(--space-8) var(--space-12); border-radius: var(--radius-md); background: var(--ferma-bg); color: var(--ferma-fg); font-size: var(--text-sm); display: flex; flex-direction: column; gap: var(--space-4); }
  .blocco b { color: inherit; font-weight: 700; }
  .azioni-foglio { display: flex; align-items: center; justify-content: flex-end; gap: var(--space-10); flex-wrap: wrap; }
  .azioni-foglio :global(.btn) { white-space: nowrap; }
</style>
