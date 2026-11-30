<script lang="ts">
  import Azione from './Azione.svelte';
  import FoglioAnnulla from './FoglioAnnulla.svelte';
  import Foglio from './Foglio.svelte';
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import MenuAltro from './MenuAltro.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import ModuloFoglio from './ModuloFoglio.svelte';
  import RicevuteCliente from './RicevuteCliente.svelte';
  import RicevuteDopoPagamento from './RicevuteDopoPagamento.svelte';
  import RigaSwitch from './RigaSwitch.svelte';
  import StatoVuoto from './StatoVuoto.svelte';
  import { untrack } from 'svelte';
  import { conAvvisoAggiornamento } from '../lib/scheda';
  import type { VoceMenu } from '../lib/menu';
  import { api, messaggioErrore, type Addebito, type Conto, type MetodoPagamento, type PagamentiFamiglia, type PagamentoRegistrato } from '../lib/api';
  import { dataBreve, iso } from '../lib/date';
  import { euro, euroColonna, numeroDa, perCampo } from '../lib/numeri';
  import { conCosaAddebito, conseguenzaAnnullo, storicoDi, titoloAnnullo, type CorpoAnnullo } from '../lib/annullo';
  import { STATI_ADDEBITO, aperto, inOrdineDiScadenza, ripartisci, somma } from '../lib/pagamenti';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Il conto di un cliente (ADR 0018, parte 5): cosa deve e entro quando, cosa ha già pagato, i familiari con qualcosa
   * da pagare (si paga tutto insieme, anche da un genitore), pagamenti misti, bonifici da incassare, annullamenti.
   * «versione» cambia quando la scheda registra qualcosa (es. un abbonamento): il conto si ricarica.
   */
  let { personaId, versione = 0, cambiato, inizio, attivo }: {
    personaId: string; versione?: number; cambiato?: () => void | Promise<boolean | void>;
    /** Chiamata all'inizio di ogni azione, con il nome di chi agisce: la pagina madre azzera il messaggio delle altre card, così in tutta la pagina ce n'è uno solo. */
    inizio?: (chi: string) => void;
    /** Chi ha il messaggio in questo momento (la pagina madre): se non sono io, il mio sparisce. */
    attivo?: string;
  } = $props();
  const id = untrack(() => personaId);
  const oggi = iso(new Date());

  let conto = $state<Conto | null>(null);
  let metodi = $state<MetodoPagamento[]>([]);
  let errore = $state('');
  let messaggio = $state('');
  /** Falso se l'azione è riuscita ma la scheda non si è ricaricata: il messaggio diventa un avviso. */
  let aggiornato = $state(true);
  $effect(() => {
    if (attivo && attivo !== 'conto') untrack(() => { messaggio = ''; if (conto) errore = ''; });
  });

  let tuttoLoStorico = $state(false);
  /** Le ricevute di un pagamento appena registrato (o scelto nello storico), e la versione dell'elenco delle ricevute. */
  let ricevutePer = $state<{ ids: string[]; beneficiari: number; appena: boolean; annullato?: boolean } | null>(null);
  let versioneRicevute = $state(0);
  /** Le ricevute che il riquadro «La ricevuta» mostra già: l'elenco «Ricevute» sotto non le ripete. */
  let giaMostrate = $state<string[]>([]);

  const puoPagare = $derived(sessione.puo('PAGAMENTI'));
  const puoAnnullare = $derived(sessione.puo('PAGAMENTI_ANNULLA'));
  /** Senza «Acconti e pagamenti misti» si paga per intero, con un solo metodo. */
  const flessibile = $derived(sessione.puo('PAGAMENTI_FLESSIBILI'));
  let famiglia = $state<PagamentiFamiglia>('A_SCELTA');
  api.societa().then((d) => (famiglia = d.pagamentiFamiglia)).catch(() => {});

  async function carica() {
    try {
      conto = await api.conto(id);
      if (daAprire) {
        daAprire = false;
        apriPagamento();
      }
    } catch (e) {
      // un ricaricamento non aggiunge errori: lo dice chi ha agito, una volta sola
      if (!conto) errore = messaggioErrore(e, 'Non riesco a caricare i pagamenti.');
      return false;
    }
    return true;
  }
  $effect(() => {
    void versione;
    untrack(carica);
  });
  api.metodiPagamento().then((m) => (metodi = m)).catch(() => {});
  const attivi = $derived(metodi.filter((m) => m.attivo));

  /**
   * Fa l'azione, ricarica il conto e scrive il «fatto» nella card. Con `nelFoglio` un errore dell'azione risale al foglio
   * (che lo mostra e resta aperto); altrimenti sta nella card. Se l'azione è riuscita ma il ricaricamento no, lo dice la card.
   */
  async function esegui(azione: () => Promise<unknown>, fatto: string, nelFoglio = false) {
    inizio?.('conto');
    errore = '';
    messaggio = '';
    aggiornato = true;
    try {
      await azione();
    } catch (e) {
      if (nelFoglio) throw e;
      errore = messaggioErrore(e);
      return false;
    }
    try {
      const mio = await carica();
      versioneRicevute++;
      const resto = await cambiato?.();
      messaggio = fatto;
      aggiornato = mio && resto !== false;
    } catch (e) {
      errore = messaggioErrore(e);
      return nelFoglio;
    }
    return true;
  }

  // ── Cosa si paga ──────────────────────────────────────────────────────
  const propri = $derived(conto?.addebiti.filter(aperto) ?? []);
  const deiFamiliari = $derived(conto?.famiglia.flatMap((f) => f.aperti) ?? []);
  const chiusi = $derived(conto?.addebiti.filter((a) => !aperto(a)) ?? []);
  let scelti = $state<string[]>([]);

  type Riga = { metodoId: string; importo: string; riferimento: string };
  let modulo = $state<{ paganteId: string; data: string; righe: Riga[]; note: string; separati: boolean } | null>(null);

  const daPagare = $derived(inOrdineDiScadenza([...propri, ...deiFamiliari].filter((a) => scelti.includes(a.id))));
  const residuoScelto = $derived(somma(daPagare.map((a) => a.residuo)));
  const totale = $derived(modulo ? somma(modulo.righe.map((r) => r.importo)) : 0);
  const ripartizione = $derived(ripartisci(totale, daPagare));
  const quotaDi = (a: Addebito) => ripartizione.find((r) => r.id === a.id)?.quota ?? 0;

  /** Dal riassunto della scheda: apre il pagamento appena il conto è caricato. */
  let daAprire = false;
  export function avviaPagamento() {
    if (conto) apriPagamento();
    else daAprire = true;
  }

  function apriPagamento(soloScaduti = false) {
    if (!scelti.length) scelti = propri.filter((a) => !soloScaduti || a.stato === 'SCADUTO').map((a) => a.id);
    const tutore = conto!.paganti.find((p) => p.personaId !== id);
    // l'importo parte da quanto c'è da pagare per ciò che è già spuntato (anche se l'hai spuntato prima di aprire)
    modulo = { paganteId: tutore?.personaId ?? id, data: oggi, righe: [{ metodoId: attivi.find((m) => !m.borsellino)?.id ?? '', importo: residuoScelto ? perCampo(residuoScelto) : '', riferimento: '' }],
      note: '', separati: false };
  }

  // l'importo della prima riga segue quanto si sceglie di pagare, finché c'è un solo metodo
  $effect(() => {
    const r = residuoScelto;
    untrack(() => {
      if (modulo && modulo.righe.length === 1) modulo.righe[0].importo = r ? perCampo(r) : '';
    });
  });

  function scegli(a: Addebito, si: boolean) {
    scelti = si ? [...scelti, a.id] : scelti.filter((x) => x !== a.id);
  }

  const metodo = (mid: string) => metodi.find((m) => m.id === mid);
  const persone = $derived(new Set(daPagare.map((a) => a.personaId)).size);
  const modValido = $derived(!!modulo && daPagare.length > 0 && totale > 0 && totale <= residuoScelto && (flessibile || totale === residuoScelto)
    && modulo.righe.every((r) => r.metodoId && (numeroDa(r.importo) ?? 0) > 0));

  const chiudiPagamento = () => { modulo = null; scelti = []; };
  async function registra() {
    const m = modulo!;
    const beneficiari = persone;
    let ids: string[] = [];
    await esegui(async () => ids = (await api.registraPagamento({
      paganteId: m.paganteId, data: m.data, importo: totale, addebiti: daPagare.map((a) => a.id),
      metodi: m.righe.map((r) => ({ metodoId: r.metodoId, importo: numeroDa(r.importo) ?? 0, riferimento: r.riferimento.trim() || null })),
      note: m.note.trim() || null, separati: m.separati,
    })).ids, persone > 1 && (famiglia === 'PER_PERSONA' || (famiglia === 'A_SCELTA' && m.separati))
      ? `Pagamento di ${euro(totale)} registrato: uno per ogni persona.` : `Pagamento di ${euro(totale)} registrato.`, true);
    // con un pagamento per persona, ognuno ha già un solo beneficiario
    giaMostrate = [];
    ricevutePer = { ids, beneficiari: ids.length > 1 ? 1 : beneficiari, appena: true };
  }

  // ── Addebito a mano ───────────────────────────────────────────────────
  let addebito = $state<{ descrizione: string; importo: string; scadenza: string; note: string } | null>(null);
  const salvaAddebito = () => {
    const a = addebito!;
    return esegui(() => api.nuovoAddebito({ personaId: id, descrizione: a.descrizione.trim(), importo: numeroDa(a.importo) ?? 0, scadenza: a.scadenza || null,
      note: a.note.trim() || null }), `Addebito «${a.descrizione.trim()}» registrato.`, true);
  };

  // ── Annullare ─────────────────────────────────────────────────────────
  /** Cosa si sta annullando: apre il foglio «Annulla…» (motivo obbligatorio; con `bloccoAnnullo` il foglio mostra il blocco al posto dei motivi). */
  let annulla = $state<{ tipo: 'pagamento'; p: PagamentoRegistrato } | { tipo: 'addebito'; a: Addebito } | null>(null);
  const annullo = $derived.by(() => {
    if (!annulla) return null;
    if (annulla.tipo === 'pagamento') {
      const p = annulla.p;
      return {
        ambito: 'PAGAMENTO' as const,
        titolo: titoloAnnullo('PAGAMENTO', { importo: p.importo, metodo: p.metodi.length === 1 ? p.metodi[0].metodo : undefined, data: p.data }),
        blocco: p.bloccoAnnullo ?? '',
        conseguenza: conseguenzaAnnullo('PAGAMENTO', { contanti: p.metodi.some((m) => m.contanti) }),
        fatto: 'Pagamento annullato.',
        fai: (corpo: CorpoAnnullo) => api.annullaPagamento(p.id, corpo),
      };
    }
    const a = annulla.a;
    return {
      ambito: 'ADDEBITO' as const,
      titolo: titoloAnnullo('ADDEBITO', { importo: a.importo, descrizione: a.descrizione }),
      blocco: a.bloccoAnnullo ?? '',
      conseguenza: undefined,
      fatto: 'Addebito annullato.',
      fai: (corpo: CorpoAnnullo) => api.annullaAddebito(a.id, corpo),
    };
  });
  /** Annulla e ricarica il conto; il «fatto» va nella card. Un errore (409 oltre il limite, 400) resta dentro il foglio. */
  async function confermaAnnulla(corpo: CorpoAnnullo) {
    const x = annullo!;
    await esegui(() => x.fai(corpo), x.fatto, true);
  }

  /** Apre il riquadro con le ricevute di un pagamento dello storico. */
  function apriRicevute(p: PagamentoRegistrato) {
    giaMostrate = [];
    ricevutePer = { ids: [p.id], beneficiari: new Set(p.voci.map((v) => v.personaId)).size, appena: false, annullato: !!p.annullatoIl };
  }
  /** Un metodo del pagamento (bonifico…) aspetta ancora di essere incassato. */
  const incassoAperto = (p: PagamentoRegistrato) => puoPagare && !p.annullatoIl && p.metodi.some((m) => m.daIncassare && !m.incassatoIl);
  /** Il «⋯» di un pagamento con un incasso aperto: le ricevute e, rossa, l'annullo (che apre il modulo di sempre). */
  const vociPagamento = (p: PagamentoRegistrato): VoceMenu[] => [
    { testo: 'Mostra le ricevute', icona: 'ricevuta', onclick: () => apriRicevute(p) },
    ...(puoAnnullare ? [{ testo: 'Annulla il pagamento…', icona: 'annulla', rossa: true, onclick: () => (annulla = { tipo: 'pagamento', p }) } satisfies VoceMenu] : []),
  ];

  const pagamentiVisti = $derived(tuttoLoStorico ? conto?.pagamenti ?? [] : (conto?.pagamenti ?? []).slice(0, 5));
</script>

<section class="card blocco largo conto">
  <div class="testa">
    <h3>Pagamenti</h3>
    <!-- «Da pagare» e «Scaduto» stanno già nel riassunto: qui i bonifici da incassare e il credito nel conto (diverso dal borsellino) -->
    {#if conto?.totali.daIncassare || conto?.totali.credito}
      <div class="totali">
        {#if conto.totali.daIncassare}<span class="tot"><span class="lbl">Bonifici da incassare</span><strong class="m">{euro(conto.totali.daIncassare)}</strong></span>{/if}
        {#if conto.totali.credito}<span class="tot"><span class="lbl">Credito nel conto</span><strong class="m">{euro(conto.totali.credito)}</strong></span>{/if}
      </div>
    {/if}
  </div>
  {#if messaggio}<MessaggioBlocco testo={conAvvisoAggiornamento(messaggio, aggiornato)} tipo={aggiornato ? 'ok' : 'avviso'} righeNormali={1} />{/if}
  {#if errore}<MessaggioBlocco testo={errore} />{/if}
  {#if ricevutePer}
    {#key ricevutePer.ids.join()}
      <RicevuteDopoPagamento pagamentoIds={ricevutePer.ids} beneficiari={ricevutePer.beneficiari} appena={ricevutePer.appena} annullato={ricevutePer.annullato}
        mostrate={(ids) => (giaMostrate = ids)}
        chiudi={() => { ricevutePer = null; giaMostrate = []; versioneRicevute++; }} cambiate={() => versioneRicevute++} />
    {/key}
  {/if}

  {#if conto}
    <!-- Cosa c'è da pagare -->
    <ul class="righe">
      {#each propri as a (a.id)}
        {@render voce(a, false)}
      {:else}
        <StatoVuoto come="li" testo="Niente da pagare." />
      {/each}
    </ul>

    {#if conto.famiglia.some((f) => f.aperti.length)}
      <div class="fam">
        <div class="lbl">In famiglia</div>
        <ul class="righe">
          {#each conto.famiglia.filter((f) => f.aperti.length) as f (f.personaId)}
            {#each f.aperti as a (a.id)}{@render voce(a, true)}{/each}
          {/each}
        </ul>
      </div>
    {/if}

    {#if puoPagare}
      <!-- «Registra un pagamento…» senza scelta è quello del riassunto: qui compare solo con delle voci spuntate (non è scuro: il pulsante scuro è uno solo) -->
      {#if scelti.length}
        <div class="azioni">
          <button class="btn btn-secondary" onclick={() => apriPagamento()}>Registra un pagamento ({scelti.length})…</button>
        </div>
      {/if}
      <button type="button" class="aggiungi-riga" onclick={() => (addebito = { descrizione: '', importo: '', scadenza: oggi, note: '' })}><Icona nome="piu" /><span>Aggiungi un addebito…</span></button>
    {/if}

    <!-- Nuovo pagamento -->
    {#if modulo}
      <Foglio titolo="Registra un pagamento" chiudi={chiudiPagamento}>
        <ModuloFoglio primario="Registra il pagamento" importo={totale > 0 ? euro(totale) : ''} lavoroTesto="Registro…" chiudi={chiudiPagamento} onsalva={registra} disabilitato={!modValido}>
          <div class="due date">
            <label class="field"><span class="lbl">Chi paga</span>
              <select class="inp" bind:value={modulo.paganteId}>
                {#each conto.paganti as p (p.personaId)}<option value={p.personaId}>{p.nome}{p.relazione ? ` (${p.relazione.toLowerCase()})` : ''}</option>{/each}
              </select>
            </label>
            <label class="field"><span class="lbl">Data</span><input class="inp" type="date" bind:value={modulo.data} max={oggi} /></label>
          </div>
          {#if !daPagare.length}<p class="muted small nomargin">Nessuna voce spuntata.</p>{/if}
          <div class="field">
            <span class="lbl">Come si paga {modulo.righe.length > 1 ? `· totale ${euro(totale)}` : ''}</span>
            {#each modulo.righe as r, i (i)}
              <div class="riga-metodo">
                <label class="field c-metodo"><span class="lbl">Metodo</span>
                  <select class="inp" bind:value={r.metodoId}>
                    {#each attivi as m (m.id)}
                      {@const disp = conto.borsellini.find((b) => b.personaId === modulo!.paganteId)?.euro ?? 0}
                      <option value={m.id} disabled={m.borsellino && disp <= 0}>{m.borsellino ? `Borsellino (credito: ${euro(disp)})` : m.nome}</option>
                    {/each}
                  </select>
                </label>
                <label class="field c-importo"><span class="lbl">Importo</span>
                  <input class="inp m" inputmode="decimal" bind:value={r.importo} aria-label="Importo in euro" readonly={!flessibile}
                         title={flessibile ? '' : 'Per un acconto serve il permesso «Acconti e pagamenti misti»'} /></label>
                {#if metodo(r.metodoId)?.daIncassare}<label class="field c-rif"><span class="lbl">Riferimento</span><input class="inp" bind:value={r.riferimento} placeholder="Es. CRO" maxlength="120" /></label>{/if}
                {#if modulo.righe.length > 1}<Azione icona="cestino" tono="danger" etichetta="Rimuovi questo metodo" conferma="Rimuovi?" onclick={() => modulo!.righe.splice(i, 1)} />{/if}
              </div>
            {/each}
            {#if flessibile}<button type="button" class="btn btn-secondary btn-sm sx" title="Es. parte in contanti, parte con la carta" onclick={() => modulo!.righe.push({ metodoId: attivi.find((m) => !modulo!.righe.some((x) => x.metodoId === m.id))?.id ?? attivi[0]?.id ?? '', importo: perCampo(Math.max(0, somma([residuoScelto, -totale]))), riferimento: '' })}>
              <Icona nome="piu" />Aggiungi un altro metodo
            </button>{/if}
          </div>
          {#if daPagare.length && totale > 0}
            <div class="riepilogo small" aria-live="polite">
              {#each daPagare as a (a.id)}
                {@const q = quotaDi(a)}
                <div class="voce-r"><span>{a.personaId !== id ? `${a.persona} · ` : ''}{a.descrizione}</span>
                  <span class="m">{q === 0 ? 'resta da pagare' : q < a.residuo ? `${euroColonna(q)} su ${euroColonna(a.residuo)}` : euroColonna(q)}</span></div>
              {/each}
              {#if totale > residuoScelto}<MessaggioBlocco testo={`Il pagamento supera il dovuto: restano da pagare ${euro(residuoScelto)}.\nAbbassa l'importo: al massimo ${euro(residuoScelto)}.`} />{/if}
            </div>
          {/if}
          {#if persone > 1 && famiglia === 'A_SCELTA'}
            <RigaSwitch etichetta="Un pagamento per ogni persona" bind:acceso={modulo.separati}>
              {#snippet spiega()}Si registra un pagamento per ogni persona, con le ricevute separate.{/snippet}
            </RigaSwitch>
          {:else if persone > 1}
            <p class="muted small nomargin corta"><span class="t-c">{famiglia === 'PER_PERSONA' ? 'Un pagamento per ogni persona' : 'Un pagamento unico per la famiglia'}</span>
              <Fumetto tema="il pagamento di famiglia">È l'impostazione della società: {famiglia === 'PER_PERSONA' ? 'si registra un pagamento per ogni persona.' : 'si registra un pagamento unico per la famiglia.'}</Fumetto></p>
          {/if}
          <label class="field"><span class="lbl">Note</span><input class="inp" bind:value={modulo.note} maxlength="300" /></label>
        </ModuloFoglio>
      </Foglio>
    {/if}

    <!-- Addebito a mano -->
    {#if addebito}
      <Foglio titolo="Aggiungi un addebito" chiudi={() => (addebito = null)}>
        <ModuloFoglio primario="Aggiungi l'addebito" lavoroTesto="Aggiungo…" chiudi={() => (addebito = null)} onsalva={salvaAddebito}
                      disabilitato={!addebito.descrizione.trim() || !((numeroDa(addebito.importo) ?? 0) > 0)}>
          <div class="field"><span class="lbl titolo-c">Cosa
            <Fumetto tema="l'addebito">Le offerte del listino (es. quota agonistica) si addebitano da «Aggiungi un abbonamento…».</Fumetto></span>
            <input class="inp" bind:value={addebito.descrizione} placeholder="Es. cuffia, ingresso extra" maxlength="200" aria-label="Cosa" /></div>
          <div class="due date">
            <label class="field"><span class="lbl">Importo (€)</span><input class="inp m" inputmode="decimal" bind:value={addebito.importo} /></label>
            <label class="field"><span class="lbl">Da pagare entro</span><input class="inp" type="date" bind:value={addebito.scadenza} /></label>
          </div>
          <label class="field"><span class="lbl">Note</span><input class="inp" bind:value={addebito.note} maxlength="300" /></label>
        </ModuloFoglio>
      </Foglio>
    {/if}

    <!-- Annulla un pagamento o un addebito -->
    {#if annullo}
      <FoglioAnnulla ambito={annullo.ambito} titolo={annullo.titolo} blocco={annullo.blocco} conseguenza={annullo.conseguenza}
                     chiudi={() => (annulla = null)} onannulla={confermaAnnulla} />
    {/if}

    <!-- Storico -->
    {#if conto.pagamenti.length || chiusi.length}
      <div class="storico">
        <div class="lbl">Pagamenti registrati</div>
        <ul class="righe">
          {#each pagamentiVisti as p (p.id)}
            <li class="pag" class:spento={p.annullatoIl}>
              <strong class="m pag-imp">{euroColonna(p.importo)}</strong>
              <span class="pag-az">
                {#each p.metodi as m (m.id)}
                  {#if m.daIncassare && !m.incassatoIl && !p.annullatoIl && puoPagare}
                    <Azione icona="incassato" tono="cloro" etichetta={`Segna incassato: ${m.metodo} di ${euro(m.importo)}`} onclick={() => esegui(() => api.incassa(m.id), `${m.metodo} di ${euro(m.importo)} segnato incassato.`)} />
                  {/if}
                {/each}
                {#if incassoAperto(p)}
                  <!-- con un bonifico da incassare le azioni sono più di due: sulla riga «Segna incassato», il resto nel «⋯» -->
                  <MenuAltro voci={vociPagamento(p)} etichetta="Il pagamento" pulsante={`Altre azioni per il pagamento di ${euro(p.importo)}`} />
                {:else}
                  <Azione icona="ricevuta" etichetta="Le ricevute di questo pagamento" premuto={ricevutePer?.ids.length === 1 && ricevutePer.ids[0] === p.id} onclick={() => apriRicevute(p)} />
                  {#if !p.annullatoIl && puoAnnullare}<Azione icona="annulla" etichetta="Annulla il pagamento" onclick={() => (annulla = { tipo: 'pagamento', p })} />{/if}
                {/if}
              </span>
              <span class="pag-meta">
                <span class="small">{dataBreve(p.data)} · {p.pagante}{p.paganteId === id ? '' : ' per la famiglia'}</span>
                {#each p.metodi as m (m.id)}
                  <span class="pill {m.daIncassare && !m.incassatoIl ? 'warn' : ''}">{m.metodo} {p.metodi.length > 1 ? euro(m.importo) : ''}{m.daIncassare ? (m.incassatoIl ? ' · incassato' : ' · da incassare') : ''}</span>
                {/each}
                {#if p.annullatoIl}<span class="pill">Annullato</span>{/if}
              </span>
              <div class="small muted pag-voci due-righe">{p.voci.map((v) => `${v.personaId !== id && v.persona ? v.persona + ' · ' : ''}${v.descrizione}${p.voci.length > 1 ? ` (${euro(v.importo)})` : ''}`).join(' · ')}{p.note ? ` · ${p.note}` : ''}</div>
              {#if p.annullatoIl}<p class="riga-annullo nome-2r pag-voci">{storicoDi(p)}</p>{/if}
            </li>
          {:else}
            <StatoVuoto come="li" testo="Nessun pagamento." />
          {/each}
        </ul>
        {#if conto.pagamenti.length > 5}
          <button class="btn btn-quieto btn-sm sx" aria-expanded={tuttoLoStorico} onclick={() => (tuttoLoStorico = !tuttoLoStorico)}><Icona nome={tuttoLoStorico ? 'su' : 'giu'} />{tuttoLoStorico ? 'Solo gli ultimi' : `Tutti i ${conto.pagamenti.length} pagamenti`}</button>
        {/if}
        {#if chiusi.length}
          <details class="chiusi">
            <summary class="small">Pagati, crediti e annullati ({chiusi.length})</summary>
            <ul class="righe">{#each chiusi as a (a.id)}{@render voce(a, false)}{/each}</ul>
          </details>
        {/if}
      </div>
    {/if}
    <RicevuteCliente personaId={id} versione={versioneRicevute + versione} escludi={giaMostrate} />
  {:else if !errore}
    <StatoVuoto caricamento />
  {/if}
</section>

{#snippet voce(a: Addebito, familiare: boolean)}
  {@const st = STATI_ADDEBITO[a.stato]}
  <li class="voce-addebito" class:spento={a.stato === 'ANNULLATO'}>
    {#if aperto(a) && puoPagare}
      <!-- una scelta multipla dall'elenco: resta la casella, con la zona di tocco da 44px (la label) -->
      <label class="casella"><input type="checkbox" checked={scelti.includes(a.id)} onchange={(e) => scegli(a, e.currentTarget.checked)} aria-label="Paga {a.descrizione}" /><span class="quadro" aria-hidden="true"></span></label>
    {/if}
    <!-- in alto nome (due righe al massimo) e, a destra, importo e azione; sotto stato e data -->
    <span class="v-nome due-righe">{#if familiare}<strong>{a.persona}</strong>{' · '}{/if}{a.descrizione}</span>
    <span class="v-dx">
      <span class="m">{euroColonna(a.stato === 'CREDITO' ? -a.importo : aperto(a) ? a.residuo : a.importo)}</span>
      {#if aperto(a) && a.pagato === 0 && puoAnnullare}
        <Azione icona="annulla" etichetta={`Annulla l'addebito «${a.descrizione}»`} onclick={() => (annulla = { tipo: 'addebito', a })} />
      {/if}
    </span>
    <span class="v-dett">
      <span class="pill {st.tono}">{st.nome}</span>
      <span class="small muted">{a.stato === 'CREDITO' ? 'dal' : 'entro il'} {dataBreve(a.scadenza)}{a.pagato > 0 && a.residuo > 0 ? ` · pagati ${euro(a.pagato)} su ${euro(a.importo)}` : ''}{a.note ? ` · ${a.note}` : ''}</span>
    </span>
    {#if a.stato === 'ANNULLATO'}<p class="riga-annullo nome-2r v-annullo">{storicoDi(a, { conCosa: conCosaAddebito(a.origine, a.motivoVoce) })}</p>{/if}
  </li>
{/snippet}


<style>
  .blocco { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-16); }
  h3 { margin: 0; font-size: var(--text-xl); }
  .testa { display: flex; align-items: center; justify-content: space-between; gap: var(--space-12); flex-wrap: wrap; }
  .totali { display: flex; gap: var(--space-8); flex-wrap: wrap; }
  .tot { display: flex; flex-direction: column; gap: 0; padding: var(--space-4) var(--space-10); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .tot strong { font-size: var(--text-lg); }
  .righe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .righe > li { padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); }
  .righe > li:first-child { border-top: none; }
  /* un addebito: [casella] nome (due righe al massimo) | importo e azione, sotto stato e data */
  .voce-addebito { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; gap: var(--space-2) var(--space-10); }
  .voce-addebito > .casella { grid-column: 1; grid-row: 1 / span 2; align-self: center; }
  .v-nome { grid-column: 2; min-width: 0; }
  .v-dx { grid-column: 3; display: flex; align-items: center; gap: var(--space-4); }
  .v-dett { grid-column: 2 / -1; display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-6); min-width: 0; }
  .v-annullo { grid-column: 2 / -1; }
  .due-righe { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  .casella { display: grid; place-items: center; width: 44px; height: 44px; margin: calc(-1 * var(--space-6)) calc(-1 * var(--space-6)) calc(-1 * var(--space-6)) calc(-1 * var(--space-12)); cursor: pointer; }
  /* la casella vera copre tutta l'area da 44px (trasparente); si vede il quadro da 20px che la segue */
  .casella { position: relative; }
  .casella input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .quadro { width: 20px; height: 20px; border: 2px solid var(--line-strong); border-radius: var(--radius-sm); background: var(--surface); box-sizing: border-box; pointer-events: none; }
  .casella input:checked + .quadro { background: var(--cloro-ink); border-color: var(--cloro-ink); box-shadow: inset 0 0 0 3px var(--surface); }
  .casella input:focus-visible + .quadro { outline: 2px solid var(--cloro); outline-offset: 2px; }
  .spento { opacity: 0.6; }
  .fam, .storico { display: flex; flex-direction: column; gap: var(--space-4); padding-top: var(--space-8); border-top: 1px solid var(--line); }
  .azioni { display: flex; gap: var(--space-10); flex-wrap: wrap; }
  .riga-metodo { display: flex; gap: var(--space-8); align-items: flex-end; flex-wrap: wrap; }
  .c-metodo { flex: 1 1 160px; min-width: 0; }
  .c-importo { flex: 0 0 120px; }
  .c-rif { flex: 1 1 160px; min-width: 0; }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); }
  .corta { display: flex; align-items: center; gap: var(--space-4); }
  .t-c { white-space: nowrap; }
  .riepilogo { display: flex; flex-direction: column; gap: 2px; }
  .voce-r { display: flex; justify-content: space-between; gap: var(--space-10); }
  /* un pagamento: importo | azioni in alto a destra; sotto data, chi e metodi; poi cosa copre (due righe al massimo) */
  .pag { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--space-2) var(--space-8); }
  .pag-az { display: flex; align-items: center; gap: var(--space-4); }
  .pag-meta { grid-column: 1 / -1; display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-6); min-width: 0; }
  .pag-voci { grid-column: 1 / -1; min-width: 0; }
  .chiusi summary { cursor: pointer; color: var(--muted); padding: var(--space-12) 0; }
</style>
