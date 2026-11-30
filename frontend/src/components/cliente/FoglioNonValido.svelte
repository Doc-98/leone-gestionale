<script lang="ts">
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ErroreCampo from '../ErroreCampo.svelte';
  import Icona from '../Icona.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type Certificato } from '../../lib/api';
  import { erroreNonValido, PERCHE_NON_VALIDO, type PercheNonValido } from '../../lib/annullo';
  import { iso } from '../../lib/date';
  import { impila } from '../../lib/impila';
  import type { Salva } from '../../lib/scheda';

  /**
   * Il foglio «Segna il certificato non più valido» (ADR 0031, variante A del mockup): il medico l'ha sospeso o revocato.
   * Non è un annullamento ma uno stato: la data da cui non vale (di partenza oggi, non prima del rilascio) e «Sospeso / Revocato»,
   * senza testo. Il pulsante rosso si accende quando la scelta c'è: nessuna scelta di partenza. Non torna valido: serve un certificato nuovo.
   */
  let { certificato, salva, chiudi }: { certificato: Certificato; salva: Salva; chiudi: () => void } = $props();
  const oggi = iso(new Date());
  let dal = $state(oggi);
  let perche = $state<PercheNonValido | null>(null);
  const rilasciatoIl = $derived(certificato.rilasciatoIl);
  const errore = $derived(erroreNonValido({ dal, perche, rilasciatoIl }));
  /** Solo l'errore della data (la causa ancora da scegliere non è un errore): lo si dice sotto il campo, non basta il pulsante spento. */
  const erroreData = $derived(erroreNonValido({ dal, perche: 'SOSPESO', rilasciatoIl }));
</script>

<Foglio titolo="Segna il certificato non più valido" {chiudi}>
  <ModuloFoglio primario="Segna non più valido" pericolo uscita="Torna indietro" lavoroTesto="Segno…" {chiudi} disabilitato={errore !== null}
                onsalva={() => salva(() => api.segnaNonValido(certificato.id, dal, perche!), 'Certificato segnato non più valido.')}>
    <div class="due date">
      <div class="campo-data">
        <label class="field"><span class="lbl">Non vale dal</span>
          <input class="inp" type="date" bind:value={dal} min={rilasciatoIl ?? undefined} aria-invalid={erroreData ? 'true' : undefined} aria-describedby={erroreData ? 'err-non-valido-dal' : undefined} />
        </label>
        {#if erroreData}<ErroreCampo id="err-non-valido-dal">{erroreData}</ErroreCampo>{/if}
      </div>
    </div>
    <div class="field">
      <span class="lbl">Perché</span>
      <div class="seg" style:--n={2} use:impila role="group" aria-label="Perché">
        {#each PERCHE_NON_VALIDO as v (v.id)}
          <button type="button" aria-pressed={perche === v.id} onclick={() => (perche = v.id)}>{v.nome}</button>
        {/each}
      </div>
    </div>
    <div class="conseg">
      <div class="rc">
        <Icona nome="certificato" />
        <span class="tx" title="Non torna valido: serve un certificato nuovo.">Non torna valido: serve un certificato nuovo.</span>
        <Fumetto tema="questo stato">Il certificato resta nello storico, valido fino al giorno prima. Al tornello conta come scaduto da quella data, senza dire perché; per scadenze e promemoria è scaduto. Se l'hai segnato per errore, lo togli dal menu «⋯» del certificato.</Fumetto>
      </div>
    </div>
  </ModuloFoglio>
</Foglio>

<style>
  .conseg { padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--surface); border: 1px solid var(--line); }
  .rc { display: flex; align-items: center; gap: var(--space-8); font-size: var(--text-md); min-height: 28px; }
  .rc :global(.ic) { width: 18px; height: 18px; color: var(--muted); flex-shrink: 0; }
  /* a 320px la riga va su due righe al massimo, poi «…» */
  .tx { min-width: 0; flex: 1 1 auto; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  /* il segmentato ha l'area di tocco da 44px */
  .seg button { min-height: 44px; }
  .campo-data { display: flex; flex-direction: column; gap: var(--space-4); }
</style>
