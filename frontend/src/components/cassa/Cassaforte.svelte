<script lang="ts">
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import Azione from '../Azione.svelte';
  import FoglioBanca from './FoglioBanca.svelte';
  import Icona from '../Icona.svelte';
  import Fumetto from '../Fumetto.svelte';
  import { api, messaggioErrore, type Cassaforte } from '../../lib/api';
  import { fattoVersamento } from '../../lib/cassa';
  import { dataBreve, dataOra } from '../../lib/date';
  import { euro, euroColonna } from '../../lib/numeri';
  import { sessione } from '../../lib/sessione.svelte';
  import { messaggioIn, type MessaggioPagina } from '../../lib/messaggio';

  /**
   * I contanti in cassaforte (se nelle impostazioni si tiene il conto): quello messo da parte alle chiusure e non ancora
   * portato in banca; «Portati in banca» con il giorno e la distinta; gli ultimi versamenti (un responsabile li annulla).
   */
  let { cambiata, messaggio = null, segnala }: {
    cambiata?: () => void;
    /** Il messaggio della pagina e come cambiarlo: così in tutta la pagina ce n'è uno solo, nella card dove si è agito */
    messaggio?: MessaggioPagina | null; segnala?: (m: MessaggioPagina | null) => void;
  } = $props();
  const DOVE = 'cassaforte';
  /** Il messaggio: della pagina se c'è `segnala` (uno solo in tutta la pagina), altrimenti locale */
  let locale = $state<MessaggioPagina | null>(null);
  const msg = $derived(messaggioIn(segnala ? messaggio : locale, DOVE));
  function metti(tipo: 'err' | 'ok', testo: string) {
    const m = testo ? { dove: DOVE, tipo, testo } : null;
    if (segnala) segnala(m); else locale = m;
  }
  let cf = $state<Cassaforte | null>(null);
  let lavoro = $state(false);
  /** Il foglio «Portati in banca» è aperto */
  let banca = $state(false);
  const puoAnnullare = $derived(sessione.puo('PAGAMENTI_ANNULLA'));
  const piuCasse = $derived(new Set(cf?.chiusure.map((s) => s.cassaId) ?? []).size > 1);

  async function carica() {
    try {
      cf = await api.cassaforte();
    } catch (e) {
      metti('err', messaggioErrore(e));
    }
  }
  carica();

  /** «Portati in banca» dal foglio: se fallisce l'errore sta nel foglio (che resta aperto); se riesce il «fatto» sta in questa card. */
  async function versa(v: { data: string; distinta: string }) {
    const fatto = await api.versaInBanca({ data: v.data, distinta: v.distinta || undefined });
    await carica();
    cambiata?.();
    metti('ok', fattoVersamento(fatto.importo, v.data, euro));
  }

  async function fai(azione: () => Promise<unknown>, detto = '') {
    metti('ok', '');
    lavoro = true;
    try {
      await azione();
      await carica();
      cambiata?.();
      if (detto) metti('ok', detto);
    } catch (e) {
      metti('err', messaggioErrore(e));
    } finally {
      lavoro = false;
    }
  }
</script>

<section class="card pann" aria-label="Contanti in cassaforte">
  <span class="lbl">Contanti in cassaforte <Fumetto tema="la cassaforte">Quello versato alle chiusure resta qui finché non si segna che è andato in banca.</Fumetto></span>
  {#if msg}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}
  {#if cf}
    <span class="v">{euro(cf.totale)}</span>
    {#if cf.chiusure.length}
      <ul class="el">
        {#each cf.chiusure as s (s.id)}<li><span>{piuCasse ? `${s.cassa} · ` : ''}{dataOra(s.chiusaIl!)}</span><span class="m">{euroColonna(s.perCassaforte ?? 0)}</span></li>{/each}
      </ul>
      <button type="button" class="btn btn-secondary btn-sm sx" onclick={() => (banca = true)}><Icona nome="incassi" />Portati in banca…</button>
    {:else}
      <span class="muted small">Niente da portare in banca.</span>
    {/if}
    {#if cf.versamenti.length}
      <span class="lbl">Ultimi versamenti</span>
      <ul class="el">
        {#each cf.versamenti as v (v.id)}
          <li class:annullato={v.annullato}><span>{dataBreve(v.data)}{v.distinta ? ` · distinta ${v.distinta}` : ''}{v.annullato ? ' · annullato' : ''}</span>
            <span class="dx"><span class="m">{euroColonna(v.importo)}</span>
              {#if puoAnnullare && !v.annullato}<Azione icona="annulla" etichetta={`Annulla il versamento del ${dataBreve(v.data)}`} conferma="Annulla?" disabled={lavoro}
                onclick={() => fai(() => api.annullaVersamento(v.id), `Versamento del ${dataBreve(v.data)}: annullato.`)} />{/if}</span></li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

{#if banca && cf}
  <FoglioBanca totale={cf.totale} chiudi={() => (banca = false)} onversa={versa} />
{/if}

<style>
  .pann { gap: var(--space-10); } /* un po' più stretto del .pann globale (12px) */
  .v { font-family: var(--font-display); font-size: var(--text-3xl); font-weight: 800; line-height: 1; }
  .el { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-4); font-size: var(--text-sm); }
  .el li { display: flex; justify-content: space-between; align-items: center; gap: var(--space-8); min-height: 28px; }
  .el li.annullato { color: var(--muted); text-decoration: line-through; }
  .dx { display: inline-flex; align-items: center; gap: var(--space-4); }
</style>
