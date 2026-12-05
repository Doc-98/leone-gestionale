<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import BarraSalva from '../components/BarraSalva.svelte';
  import ElencoModificabile from '../components/ElencoModificabile.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import RiquadroAcceso from '../components/RiquadroAcceso.svelte';
  import { api, ErroreApi, messaggioErrore, type ImpostazioniAnnullamenti } from '../lib/api';
  import {
    alternaAmbito, AMBITI, conCertificato, corpoVoce, erroreVoce, etichetteAmbiti, LIMITI, NOME_AMBITO,
    type Ambito, type LimitePagamenti, type VoceMotivo,
  } from '../lib/annullo';
  import { creaCoda } from '../lib/coda';
  import { impila } from '../lib/impila';
  import { contaModifiche } from '../lib/salvataggio';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Impostazioni › Prezzi e pagamenti › Annullamenti (ADR 0031, variante A del mockup). In cima il limite di tempo dei
   * pagamenti, che si salva dalla barra in basso come le altre impostazioni di pagina. Sotto, un solo elenco di voci dei
   * motivi (si riordinano, si accendono e spengono, si eliminano: agiscono subito, come i metodi di pagamento), ognuna
   * con le etichette dei tipi a cui vale. Una voce si corregge nel suo foglio, con il suo «Salva la voce».
   */
  let voci = $state<VoceMotivo[]>([]);
  let impostazioni = $state<ImpostazioniAnnullamenti | null>(null);
  let limite = $state<LimitePagamenti>('SEMPRE');
  let errore = $state('');
  let messaggio = $state('');
  const puo = $derived(sessione.puo('IMPOSTAZIONI'));
  const inCoda = creaCoda();

  async function carica() {
    try {
      voci = await api.vociMotivi();
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }
  carica();
  api.impostazioniAnnullamenti().then((i) => { impostazioni = i; limite = i.limitePagamenti; }).catch((e) => (errore = messaggioErrore(e)));

  // ── il limite di tempo ──
  const modificheLimite = $derived(impostazioni ? contaModifiche(impostazioni.limitePagamenti, limite) : 0);
  async function salvaLimite() {
    errore = '';
    messaggio = '';
    try {
      impostazioni = await api.cambiaImpostazioniAnnullamenti({ limitePagamenti: limite });
      limite = impostazioni.limitePagamenti;
      messaggio = 'Salvato: vale dal prossimo annullo.';
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }

  // ── le voci ──
  const sostituisci = (nuova: VoceMotivo) => (voci = voci.map((x) => (x.id === nuova.id ? nuova : x)));
  const tocchi: Record<string, number> = {};

  /** Acceso o spento: dalla riga e dal foglio, subito. Dopo un errore si rilegge l'elenco. */
  async function accendi(v: VoceMotivo, attivo: boolean) {
    errore = '';
    messaggio = '';
    erroreFoglio = '';
    const n = (tocchi[v.id] = (tocchi[v.id] ?? 0) + 1);
    sostituisci({ ...v, attivo });
    try {
      const risposta = await inCoda(() => api.modificaVoceMotivo(v.id, { attivo }));
      if (tocchi[v.id] === n) sostituisci(risposta);
    } catch (e) {
      if (tocchi[v.id] !== n) return;
      if (foglio?.id === v.id) erroreFoglio = messaggioErrore(e);
      else errore = messaggioErrore(e);
      await carica();
    }
  }

  async function riordina(ids: string[]) {
    errore = '';
    messaggio = '';
    try {
      const nuove = await inCoda(() => api.ordinaVociMotivi(ids));
      const per = new Map(voci.map((x) => [x.id, x]));
      // acceso/spento restano quelli dei tocchi (la risposta può essere più vecchia); l'ordine è quello nuovo
      voci = Array.isArray(nuove) ? nuove.map((n) => ({ ...n, attivo: per.get(n.id)?.attivo ?? n.attivo })) : ids.map((id) => per.get(id)).filter((x): x is VoceMotivo => !!x);
    } catch (e) {
      if (e instanceof ErroreApi && e.status === 400 && /ricarica/i.test(e.message)) {
        await carica();
        messaggio = "L'elenco era cambiato: l'ho ricaricato.";
      } else errore = messaggioErrore(e);
      throw e;
    }
  }

  /** Elimina: una voce si elimina sempre (gli annulli passati tengono la copia); se il backend dice 409 il messaggio sta sotto la riga. */
  async function elimina(v: VoceMotivo): Promise<string | undefined> {
    errore = '';
    messaggio = '';
    try {
      await inCoda(() => api.eliminaVoceMotivo(v.id));
      voci = voci.filter((x) => x.id !== v.id);
      messaggio = `«${v.testo}» eliminata.`;
    } catch (e) {
      if (e instanceof ErroreApi && e.status === 409) return e.message;
      errore = messaggioErrore(e);
    }
  }

  // ── il foglio: «Nuova voce» e la modifica di una esistente ──
  let foglio = $state<{ id: string | null } | null>(null);
  let bozza = $state<{ testo: string; ambiti: Ambito[]; conTesto: boolean }>({ testo: '', ambiti: [], conTesto: false });
  let nuovoAcceso = $state(true);
  let erroreFoglio = $state('');
  const aperto = $derived(foglio?.id ? voci.find((v) => v.id === foglio!.id) ?? null : null);
  const accesoFoglio = $derived(aperto ? aperto.attivo : nuovoAcceso);
  const conCert = $derived(conCertificato(bozza.ambiti));
  const nonValida = $derived(erroreVoce(bozza));

  // la voce aperta è sparita dall'elenco (eliminata altrove): si chiude il foglio e lo si dice
  $effect(() => {
    if (foglio?.id && !aperto) {
      foglio = null;
      messaggio = 'La voce non c\'è più.';
    }
  });

  function nuova() {
    bozza = { testo: '', ambiti: [], conTesto: false };
    nuovoAcceso = true;
    erroreFoglio = '';
    foglio = { id: null };
  }
  function apri(v: VoceMotivo) {
    bozza = { testo: v.testo, ambiti: [...v.ambiti], conTesto: v.conTesto };
    erroreFoglio = '';
    foglio = { id: v.id };
  }
  const chiudi = () => (foglio = null);
  const accendiDalFoglio = (v: boolean) => (aperto ? accendi(aperto, v) : (nuovoAcceso = v));

  /** Il tipo si accende o si spegne; con il certificato «chiede di scrivere il motivo» si spegne da sé. */
  function alterna(a: Ambito) {
    const ambiti = alternaAmbito(bozza.ambiti, a);
    bozza = { ...bozza, ambiti, conTesto: conCertificato(ambiti) ? false : bozza.conTesto };
  }

  async function salvaVoce() {
    errore = '';
    messaggio = '';
    const corpo = corpoVoce(bozza, accesoFoglio);
    if (aperto) {
      sostituisci(await inCoda(() => api.modificaVoceMotivo(aperto.id, corpo)));
      messaggio = `«${corpo.testo}» salvata.`;
    } else {
      await inCoda(() => api.creaVoceMotivo(corpo));
      await carica();
      messaggio = `Voce «${corpo.testo}» aggiunta.`;
    }
  }
</script>

<div class="pagina">
  {#if messaggio}<p class="msg ok nomargin" data-testid="messaggio" use:annunciando={{ testo: messaggio, tipo: 'ok' }}>{messaggio}</p>{/if}
  {#if errore}<p class="msg err nomargin" data-testid="messaggio" use:annunciando={{ testo: errore, tipo: 'err' }}>{errore}</p>{/if}

  <section class="card sez" id="imp-limite" aria-label="Limite di tempo">
    <div class="sez-t"><h2>Limite di tempo</h2></div>
    <div class="riga-imp"><span class="t"><b>Fino a quando si annulla un pagamento</b>
      <span class="corta"><span class="t-c">Vale per i pagamenti.</span><Fumetto tema="il limite di tempo">Vale per i pagamenti. Per gli addebiti non pagati «Fino alla chiusura della cassa» vale «In giornata». Ricevute e registrazioni della scheda non hanno limite. Chi ha «Annullare senza limite di tempo» annulla sempre.</Fumetto></span></span>
      <span class="ctl"><span class="seg" style:--n={LIMITI.length} use:impila role="group" aria-label="Fino a quando si annulla un pagamento">
        {#each LIMITI as l (l.id)}<button type="button" aria-pressed={limite === l.id} disabled={!puo || !impostazioni} onclick={() => (limite = l.id)}>{l.nome}</button>{/each}
      </span></span></div>
  </section>

  <section class="card sez" id="imp-motivi" aria-label="Motivi">
    <div class="sez-t"><h2>Motivi</h2>
      <span class="corta spiega"><span class="t-c">Certificato: niente dati sanitari.</span><Fumetto tema="le voci del certificato">Le voci del certificato si leggono nello storico e nell'elenco degli annullamenti: non scriverci dati sulla salute (diagnosi, farmaci, malattie).</Fumetto></span>
    </div>
    <div class="elenco">
      <ElencoModificabile
        elementi={voci}
        modificabile={puo}
        nome={(v) => v.testo}
        nomeElemento="voce"
        articolo="una"
        riga={contenuto}
        sotto={tipi}
        acceso={(v) => v.attivo}
        haCestino={(v) => !v.diSistema}
        haInterruttore={(v) => !v.diSistema}
        onriordina={riordina}
        onaggiungi={nuova}
        onapri={apri}
        onacceso={accendi}
        onelimina={elimina}
      />
    </div>
  </section>

  {#if puo}<BarraSalva modifiche={modificheLimite} onannulla={() => (limite = impostazioni!.limitePagamenti)} onsalva={salvaLimite} />{/if}
</div>

{#snippet contenuto(v: VoceMotivo)}
  <strong class="nome" class:tenue={!v.attivo} title={v.testo}>{v.testo}</strong>
{/snippet}

{#snippet tipi(v: VoceMotivo)}
  <span class="tags">
    {#each etichetteAmbiti(v.ambiti) as e (e)}<span class="tag t-altro">{e}</span>{/each}
    {#if v.conTesto}<span class="tag t-soft">Chiede un testo</span>{/if}
    {#if v.diSistema}<span class="tag t-soft">Richiesta dal sistema</span>{/if}
  </span>
{/snippet}

{#snippet pillolaSpento()}
  {#if !accesoFoglio}<span class="pill">spento</span>{/if}
{/snippet}

{#if foglio && puo}
  <Foglio titolo={aperto ? aperto.testo : 'Nuova voce'} {chiudi} troncaTitolo dopoTitolo={pillolaSpento}>
    <ModuloFoglio primario={aperto ? 'Salva la voce' : 'Aggiungi la voce'} {chiudi} onsalva={salvaVoce} disabilitato={!!nonValida} errore={erroreFoglio}>
      {#if !aperto?.diSistema}<RiquadroAcceso acceso={accesoFoglio} onacceso={accendiDalFoglio} nome={aperto?.testo ?? bozza.testo.trim()} />{/if}

      <label class="field"><span class="lbl">Testo</span>
        <input class="inp" bind:value={bozza.testo} maxlength="80" autocomplete="off" placeholder="es. Registrato due volte" />
      </label>

      <div class="field">
        <span class="lbl-r"><span class="lbl" id="vale-per">Vale per</span>
          <Fumetto tema="le voci del certificato">Le voci del certificato si leggono nello storico e nell'elenco degli annullamenti: non scriverci dati sulla salute (diagnosi, farmaci, malattie).</Fumetto></span>
        <div class="chips" role="group" aria-labelledby="vale-per">
          {#each AMBITI as a (a)}
            {@const su = bozza.ambiti.includes(a)}
            <button type="button" class="chip" aria-pressed={su} disabled={aperto?.diSistema} onclick={() => alterna(a)}>{#if su}<Icona nome="check" />{/if}{NOME_AMBITO[a]}</button>
          {/each}
        </div>
      </div>

      {#if conCert}
        <p class="riga-corta nomargin"><span class="t-c">Per il certificato non si scrive il motivo.</span>
          <Fumetto tema="il certificato">Un motivo scritto a mano potrebbe contenere dati sulla salute: per il certificato si sceglie solo tra le voci. Togli «Certificato» per far chiedere un testo.</Fumetto></p>
      {:else}
        <div class="riga-sw">
          <label class="riga-switch"><span class="nome-sw">Chiede di scrivere il motivo</span>
            <button type="button" class="switch tap44" role="switch" aria-checked={bozza.conTesto} aria-label="Chiede di scrivere il motivo" disabled={aperto?.diSistema} onclick={() => (bozza.conTesto = !bozza.conTesto)}><span></span></button>
          </label>
          <Fumetto tema="il testo del motivo">Chi annulla, scegliendo questa voce, deve scrivere il motivo a mano (al massimo 300 caratteri).</Fumetto>
        </div>
      {/if}
      {#if aperto?.diSistema}<p class="muted small nomargin">Richiesta dal sistema: si può rinominare, non cambiare né spegnere.</p>{/if}
    </ModuloFoglio>
  </Foglio>
{/if}

<style>
  .pagina { display: flex; flex-direction: column; gap: var(--space-14); max-width: 760px; }
  .elenco { padding: var(--space-6) var(--space-16) var(--space-10); }
  .nome { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
  /* sotto 480 px i nomi lunghi vanno su due righe, poi «…» */
  @media (max-width: 479px) { .nome { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; } }
  .nome.tenue { opacity: 0.7; }
  .tags { display: flex; flex-wrap: wrap; gap: var(--space-4) var(--space-6); }
  /* la riga corta: non va a capo, la «i» sta in fondo; a 320 px il testo si accorcia con i puntini */
  .corta, .riga-corta { display: flex; align-items: center; gap: var(--space-4); white-space: nowrap; min-width: 0; }
  .t-c { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .lbl-r { display: flex; align-items: center; gap: var(--space-6); min-height: 20px; }
  .riga-sw { display: flex; align-items: center; gap: var(--space-4); }
  .riga-switch { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: var(--space-12); }
  .nome-sw { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .chip:disabled { opacity: 0.5; cursor: default; }
  .seg { grid-template-columns: repeat(var(--n), var(--col, 1fr)); }
  .seg button { min-height: 44px; }
  .seg:global([data-impilato]) { grid-template-columns: 1fr; }
  /* impilato, il segmentato sta a tutta larghezza (come gli altri impilati), non a destra con il vuoto a sinistra */
  .ctl:has(> .seg:global([data-impilato])) { flex: 1 1 100%; margin-left: 0; }
  .ctl > .seg:global([data-impilato]) { flex: 1 1 auto; }
  /* il titolo della sezione non si taglia: se non sta in una riga, va su due */
  .sez-t .corta.spiega { white-space: normal; align-items: flex-start; }
  .sez-t .corta.spiega .t-c { overflow: visible; text-overflow: clip; }
  @media (max-width: 360px) { .elenco { padding-inline: var(--space-8); } }
</style>
