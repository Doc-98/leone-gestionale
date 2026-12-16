<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import BarraSalva from '../components/BarraSalva.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import { api, messaggioErrore, type ImpostazioniAvvisi, type TipoAvvisoStaff } from '../lib/api';
  import { contaModifiche, interoFra } from '../lib/salvataggio';
  import { sessione } from '../lib/sessione.svelte';
  import { CARICO } from '../lib/testi';

  /**
   * Impostazioni › Sistema › Notifiche (ADR 0039, D2): ogni tipo di avviso della campanella dello staff si accende e si spegne,
   * il destinatario di partenza si sceglie tra i permessi ammessi, il turno scoperto dice quanti giorni prima avvisa; la
   * conservazione dice per quanto restano gli avvisi. Una sola barra di salvataggio. Le cose «da fare» (richieste da gestire,
   * cassa) non sono avvisi e non si spengono da qui.
   */
  interface BozzaTipo { tipo: TipoAvvisoStaff; acceso: boolean; permesso: string; giorni: string }
  interface Bozza { conservazione: string; tipi: BozzaTipo[] }

  let pagina = $state<ImpostazioniAvvisi | null>(null);
  let bozza = $state<Bozza | null>(null);
  let originale = $state('');
  let errore = $state('');
  let messaggio = $state('');
  const puo = $derived(sessione.puo('IMPOSTAZIONI'));

  function leggi(i: ImpostazioniAvvisi) {
    pagina = i;
    bozza = {
      conservazione: String(i.conservazioneGiorni),
      tipi: i.tipi.map((t) => ({ tipo: t.tipo, acceso: t.acceso, permesso: t.permesso ?? '', giorni: t.giorni == null ? '' : String(t.giorni) })),
    };
    originale = JSON.stringify(bozza);
  }
  api.impostazioniAvvisi().then(leggi).catch((e) => (errore = messaggioErrore(e)));

  const info = (tipo: TipoAvvisoStaff) => pagina!.tipi.find((t) => t.tipo === tipo)!;
  const giorniKo = (b: BozzaTipo) => info(b.tipo).giorni != null && !interoFra(b.giorni, 1, 14);
  const conservazioneKo = $derived(!!bozza && !interoFra(bozza.conservazione, 7, 365));
  const valida = $derived(!!bozza && !conservazioneKo && !bozza.tipi.some(giorniKo));
  const modifiche = $derived(bozza ? contaModifiche(JSON.parse(originale), bozza) : 0);
  const sulCard = $derived(/conservazione/i.test(errore) ? 'conservazione' : 'avvisi');

  async function salva() {
    if (!bozza || !pagina) return;
    errore = '';
    messaggio = '';
    try {
      const salvate = await api.cambiaImpostazioniAvvisi({
        conservazioneGiorni: Number(bozza.conservazione),
        tipi: bozza.tipi.map((b) => {
          const t = info(b.tipo);
          return { tipo: b.tipo, acceso: b.acceso, permesso: t.destinatario === 'PERMESSO' ? b.permesso || null : null, giorni: t.giorni == null ? null : Number(b.giorni) };
        }),
      });
      leggi(salvate);
      messaggio = 'Salvato: i destinatari nuovi valgono per gli avvisi che nascono da ora.';
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }
  function annulla() {
    bozza = JSON.parse(originale);
    errore = '';
  }
</script>

<div class="pagina">
  {#if messaggio}<p class="msg ok nomargin" data-testid="messaggio" use:annunciando={{ testo: messaggio, tipo: 'ok' }}>{messaggio}</p>{/if}
  {#if errore && !bozza}<p class="msg err nomargin" data-testid="messaggio" use:annunciando={{ testo: errore, tipo: 'err' }}>{errore}</p>{/if}

  {#if bozza && pagina}
    <section class="card sez" id="imp-avvisi" aria-label="Avvisi dello staff">
      <div class="sez-t"><h2 class="grow">Avvisi dello staff</h2><span class="spiega">quali arrivano nella campanella</span></div>
      {#each bozza.tipi as b (b.tipo)}
        {@const t = info(b.tipo)}
        <div class="riga-imp">
          <span class="t"><b class="nome" title={t.nome}>{t.nome}</b>
            <span class="corta"><span class="t-c">{t.destinatario === 'PERSONA' ? 'Va alla persona interessata.' : 'Va a chi ha il permesso scelto.'}</span><Fumetto tema={t.nome.toLowerCase()}>{t.descrizione}</Fumetto></span></span>
          <span class="ctl"><button type="button" class="switch tap44" role="switch" aria-checked={b.acceso} aria-label={t.nome} disabled={!puo} onclick={() => (b.acceso = !b.acceso)}><span></span></button></span>
        </div>
        {#if t.destinatario === 'PERMESSO'}
          <div class="riga-imp sotto">
            <label class="t" for="chi-{b.tipo}"><b>Chi lo riceve</b></label>
            <span class="ctl">
              <select id="chi-{b.tipo}" class="inp" bind:value={b.permesso} disabled={!puo} aria-label="Chi riceve «{t.nome}»">
                {#each t.permessiAmmessi as p (p.codice)}<option value={p.codice}>{p.nome}</option>{/each}
              </select>
            </span>
          </div>
        {/if}
        {#if t.giorni != null}
          <div class="riga-imp sotto">
            <label class="t" for="giorni-{b.tipo}"><b>Giorni prima</b></label>
            <span class="ctl"><input id="giorni-{b.tipo}" class="inp m corto" inputmode="numeric" bind:value={b.giorni} disabled={!puo} aria-label="Giorni prima del turno scoperto" aria-invalid={giorniKo(b)} /><span class="unita">giorni</span></span>
          </div>
        {/if}
      {/each}
      {#if errore && sulCard === 'avvisi'}<p class="msg err nomargin dentro" data-testid="messaggio" use:annunciando={{ testo: errore, tipo: 'err' }}>{errore}</p>{/if}
    </section>

    <section class="card sez" id="imp-conservazione" aria-label="Conservazione">
      <div class="sez-t"><h2 class="grow">Conservazione</h2><span class="spiega">per quanto restano</span></div>
      <div class="riga-imp">
        <label class="t" for="conservazione"><b>Conserva gli avvisi</b>
          <span class="corta"><span class="t-c">Dopo, si cancellano da soli.</span><Fumetto tema="la conservazione">Gli avvisi più vecchi di questi giorni si cancellano ogni notte, letti o no. Da 7 a 365 giorni.</Fumetto></span></label>
        <span class="ctl"><input id="conservazione" class="inp m corto" inputmode="numeric" bind:value={bozza.conservazione} disabled={!puo} aria-label="Giorni di conservazione" aria-invalid={conservazioneKo} /><span class="unita">giorni</span></span>
      </div>
      {#if errore && sulCard === 'conservazione'}<p class="msg err nomargin dentro" data-testid="messaggio" use:annunciando={{ testo: errore, tipo: 'err' }}>{errore}</p>{/if}
    </section>

    {#if puo}<BarraSalva {modifiche} {valida} onannulla={annulla} onsalva={salva} />{/if}
  {:else if !errore}
    <p class="muted small">{CARICO}</p>
  {/if}
</div>

<style>
  .pagina { display: flex; flex-direction: column; gap: var(--space-14); }
  .corto { width: 90px; text-align: right; }
  .pagina :global(.riga-imp) { row-gap: var(--space-20); }
  .riga-imp.sotto { padding-top: 0; border-top: none; padding-left: var(--space-20); }
  @media (max-width: 1023px), (pointer: coarse) { .pagina :global(.riga-imp > .ctl select.inp), .pagina :global(.riga-imp > .ctl .inp) { height: 44px; } }
  .nome { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .corta { display: flex; align-items: center; gap: var(--space-4); white-space: nowrap; min-width: 0; }
  .t-c { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .dentro { margin: 0 var(--space-16) var(--space-14); }
</style>
