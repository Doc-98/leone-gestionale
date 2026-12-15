<script lang="ts">
  import Azione from '../components/Azione.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Conferma from '../components/Conferma.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MenuAltro from '../components/MenuAltro.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import SceltaStagione from '../components/SceltaStagione.svelte';
  import Scheletro from '../components/Scheletro.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import Tabella, { type ColonnaTabella } from '../components/Tabella.svelte';
  import FoglioCampagna from '../components/campagne/FoglioCampagna.svelte';
  import FoglioChiusura from '../components/campagne/FoglioChiusura.svelte';
  import FoglioCriteri from '../components/campagne/FoglioCriteri.svelte';
  import FoglioNuovaRichiesta from '../components/campagne/FoglioNuovaRichiesta.svelte';
  import FoglioTardiva from '../components/campagne/FoglioTardiva.svelte';
  import { api, messaggioErrore, type Campagna, type CampagnaBreve, type RigaCorso, type Stagione } from '../lib/api';
  import {
    azioneDellaFase, campagnaInEvidenza, dateFasi, faseInCorso, FASI, fraseAdesso, giornoScadenza, indirizzoRiconferme, leggiIndirizzoCampagne, nomeCriterio,
    NOME_STATO_CAMPAGNA,
  } from '../lib/campagne';
  import { dataBreve, dataDi, iso } from '../lib/date';
  import { euroColonna } from '../lib/numeri';
  import { indirizzoScorrimento, offerteFineCampagna, testoContatore } from '../lib/scorrimentoCampagna';
  import { indirizzoAssegnazione } from '../lib/assegnazione';
  import { indirizzoCriteri, indirizzoGraduatoria, notaNuove } from '../lib/graduatoria';
  import type { VoceMenu } from '../lib/menu';
  import type { MessaggioPagina } from '../lib/messaggio';
  import { quanti } from '../lib/plurali';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';
  import { CARICO } from '../lib/testi';

  /**
   * La pagina delle campagne di iscrizione (ADR 0026, fase 1; mockup «1A»): la campagna in evidenza della stagione scelta
   * con la barra delle sei fasi e il pulsante di quella in corso, i riquadri che portano alle code di «Riconferme», i corsi
   * e le impostazioni. La fase 3 porta alla graduatoria, la 4 alla griglia di assegnazione (con «Assegna i turni» quando è in corso); la 5 è sulla barra ma arriva con le prossime versioni. Indirizzi: `#/campagne` (quella in
   * evidenza) e `#/campagne/<id>`.
   */
  const oggi = iso(new Date());
  let indirizzo = $state(leggiIndirizzoCampagne(location.hash));

  let stagioni = $state<Stagione[]>([]);
  let stagioneId = $state('');
  let elenco = $state<CampagnaBreve[]>([]);
  let campagna = $state<Campagna | null>(null);
  let caricato = $state(false);
  /** Un solo messaggio per pagina: nella card dove si è agito («campagna») o sopra («pagina»). */
  let msg = $state<MessaggioPagina | null>(null);
  let foglio = $state<{ tipo: 'campagna' | 'nuova' | 'tardiva' | 'nuovaRichiesta' | 'criteri' | 'chiusura' } | null>(null);
  let apriArmata = $state(false);
  let lavoro = $state(false);

  /** Quanti posti liberati aspettano una proposta (lo dà lo scorrimento): `null` finché non si sa o se il server non lo offre. */
  let daProporre = $state<number | null>(null);

  const puoCampagne = $derived(sessione.puo('CAMPAGNE'));
  const puoIscrizioni = $derived(sessione.puo('ISCRIZIONI'));

  // le stagioni; quella di partenza la sceglie `SceltaStagione`
  api.stagioni().then((s) => (stagioni = s)).catch((e) => (msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare le stagioni.') }));

  let ultima = 0;
  /** Le campagne della stagione e quella da mostrare: la scelta dall'indirizzo, altrimenti quella in evidenza. */
  async function carica(stagione: string, id: string | null = indirizzo.id) {
    const n = ++ultima;
    try {
      let lista = stagione ? await api.campagne(stagione) : [];
      if (!Array.isArray(lista)) lista = [];
      let scelta = id;
      // un indirizzo con una campagna di un'altra stagione porta alla sua stagione
      if (id && !lista.some((c) => c.id === id)) {
        const c = await api.campagna(id);
        if (n !== ultima) return;
        if (c.stagioneId !== stagione) {
          stagioneId = c.stagioneId;
          return; // il cambio di stagione ricarica
        }
      }
      if (!scelta) scelta = campagnaInEvidenza(lista)?.id ?? null;
      const intera = scelta ? await api.campagna(scelta) : null;
      if (n !== ultima) return;
      elenco = lista;
      campagna = intera;
      apriArmata = false;
      if (msg?.dove === 'pagina' && msg.tipo === 'err') msg = null;
    } catch (e) {
      if (n !== ultima) return;
      elenco = [];
      campagna = null;
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare le campagne.') };
    } finally {
      if (n === ultima) caricato = true;
    }
  }
  $effect(() => {
    const s = stagioneId;
    const id = indirizzo.id;
    if (s) void carica(s, id);
    else if (stagioni.length === 0) caricato = false;
  });
  const ricarica = () => carica(stagioneId, indirizzo.id);
  // il contatore dello scorrimento: solo dove il server lo offre; un errore qui non disturba la pagina
  let contatoreDi = '';
  $effect(() => {
    const c = campagna;
    // il numero resta finché si rilegge (niente lampeggio); cambia campagna o non c'è più lo scorrimento: si azzera
    if (!c || c.id !== contatoreDi || c.stato !== 'APERTA' || !c.azioni.scorrimento) daProporre = null;
    contatoreDi = c?.id ?? '';
    if (!c || c.stato !== 'APERTA' || !c.azioni.scorrimento) return;
    let vivo = true;
    api.scorrimento(c.id).then((s) => { if (vivo) daProporre = s.totale; }).catch(() => {});
    return () => { vivo = false; };
  });
  /** Chi cambia stagione lascia la campagna dell'indirizzo (di un'altra stagione); la scelta automatica del primo disegno no. */
  function cambiaStagione() {
    if (!caricato || !indirizzo.id) return;
    location.hash = '#/campagne';
    indirizzo = leggiIndirizzoCampagne('#/campagne');
  }

  const altre = $derived(elenco.filter((c) => c.id !== campagna?.id));
  const nomeStagione = $derived(stagioni.find((s) => s.id === stagioneId)?.nome ?? '');
  const fase = $derived(campagna ? faseInCorso(campagna, oggi) : 1);
  const date = $derived(campagna ? dateFasi(campagna, dataDi) : null);
  const azioneFase = $derived(campagna ? azioneDellaFase(campagna) : null);
  const adesso = $derived(campagna ? fraseAdesso(campagna) : '');
  const co = $derived(campagna?.contatori);
  const cn = $derived(campagna?.contatoriNuove);
  /** Nella fase dell'assegnazione il pulsante della fase è «Assegna i turni» (campagna aperta e permesso «Iscrizioni»). */
  const assegnaInFase = $derived(!!campagna && fase === 4 && campagna.stato === 'APERTA' && !!campagna.azioni.assegna);
  /** Nella fase delle richieste nuove il pulsante della fase è «Nuova richiesta…»; le riconferme restano a portata di mano. */
  const nuovaInFase = $derived(!!campagna && fase === 3 && campagna.stato === 'APERTA' && campagna.azioni.nuovaRichiesta && puoIscrizioni);
  /** I criteri si modificano (permesso «Campagne») finché la campagna non ha una richiesta nuova non annullata. */
  const criteriModificabili = $derived(!!campagna && puoCampagne && campagna.azioni.criteri && !campagna.criteriBloccati && campagna.stato !== 'CHIUSA');
  /** Nella fase finale la campagna aperta offre «Apri i posti liberati» e «Chiudi la campagna…». */
  const finale = $derived(campagna ? offerteFineCampagna(campagna, daProporre, puoIscrizioni || puoCampagne) : { scorrimento: false, chiudi: false });
  const finaleInFase = $derived(!!campagna && fase >= 5 && (finale.scorrimento || finale.chiudi));
  const periodoRighe = $derived(campagna ? `${dataBreve(campagna.dal)} – ${dataBreve(campagna.al)}` : '');

  /** Lo stato in una pillola: aperta verde, bozza e chiusa neutre. */
  const classeStato = (s: string) => (s === 'APERTA' ? 'pill cloro' : 'pill');

  // ── azioni ──
  async function apri() {
    if (!campagna) return;
    lavoro = true;
    msg = null;
    try {
      await api.apriCampagna(campagna.id);
      await ricarica();
      msg = { dove: 'campagna', tipo: 'ok', testo: 'Campagna aperta.' };
    } catch (e) {
      msg = { dove: 'campagna', tipo: 'err', testo: messaggioErrore(e) };
    } finally {
      lavoro = false;
      apriArmata = false;
    }
  }
  function perFase() {
    if (!campagna || !azioneFase) return;
    if (azioneFase.tipo === 'prepara') location.hash = indirizzoRiconferme(campagna.id, { prepara: true });
    else if (azioneFase.tipo === 'apri') apriArmata = true;
    else location.hash = indirizzoRiconferme(campagna.id, azioneFase.tipo === 'invia' ? { coda: 'daInviare' } : {});
  }

  function dopoSalvataggio(c: Campagna) {
    foglio = null;
    msg = { dove: 'campagna', tipo: 'ok', testo: `Campagna «${c.nome}» salvata.` };
    if (indirizzo.id !== c.id || c.stagioneId !== stagioneId) {
      stagioneId = c.stagioneId;
      location.hash = `#/campagne/${c.id}`;
    } else void ricarica();
  }
  function dopoEliminazione() {
    foglio = null;
    msg = { dove: 'pagina', tipo: 'ok', testo: 'Campagna eliminata.' };
    location.hash = '#/campagne';
    indirizzo = leggiIndirizzoCampagne('#/campagne');
    void ricarica();
  }

  const vociCampagna = $derived.by((): VoceMenu[] => {
    const v: VoceMenu[] = [];
    if (campagna?.azioni.modifica) v.push({ testo: 'Modifica le impostazioni…', icona: 'matita', onclick: () => (foglio = { tipo: 'campagna' }) });
    if (campagna?.stato === 'APERTA' && campagna.azioni.chiudi && puoCampagne && !finaleInFase) v.push({ testo: 'Chiudi la campagna…', icona: 'termina', onclick: () => (foglio = { tipo: 'chiusura' }) });
    if (campagna?.stato === 'APERTA' && sessione.puo('ISCRIZIONI')) v.push({ testo: 'Aggiungi una riconferma tardiva…', icona: 'piu', onclick: () => (foglio = { tipo: 'tardiva' }) });
    return v;
  });

  // ── la tabella dei corsi ──
  const tuttiPosti = (r: RigaCorso) => r.liberi;
  const colonne = $derived<ColonnaTabella<RigaCorso>[]>([
    { id: 'corso', titolo: 'Corso', principale: true, cella: corso },
    { id: 'iscritti', titolo: 'Iscritti', breve: campagna ? `Iscritti al ${dataBreve(campagna.dataRiferimento).slice(0, 5)}` : 'Iscritti', allinea: 'dx', cella: iscritti },
    { id: 'confermati', titolo: 'Confermati', allinea: 'dx', cella: confermati },
    { id: 'rinunce', titolo: 'Rinunce', allinea: 'dx', cella: rinunce },
    { id: 'dafare', titolo: 'Da fare', cella: daFare },
    { id: 'liberi', titolo: 'Liberi', breve: 'Posti liberi', allinea: 'dx', cella: liberi },
    { id: 'nuove', titolo: 'Nuove', allinea: 'dx', cella: nuove },
    { id: 'postinuovi', titolo: 'Per i nuovi', breve: 'Posti nuovi', allinea: 'dx', cella: postiNuovi },
    { id: 'bozze', titolo: 'Bozze', allinea: 'dx', cella: bozze },
  ]);
</script>

{#snippet corso(r: RigaCorso)}
  <span class="corso-c">{#if r.colore}<span class="pallino" style:background={r.colore} aria-hidden="true"></span>{/if}<b>{r.nome}</b></span>
{/snippet}
{#snippet iscritti(r: RigaCorso)}<span class="m">{r.iscrittiAlRiferimento}</span>{/snippet}
{#snippet confermati(r: RigaCorso)}<span class="m">{r.confermati}</span>{/snippet}
{#snippet rinunce(r: RigaCorso)}<span class="m">{r.rinunce}</span>{/snippet}
{#snippet daFare(r: RigaCorso)}{#if r.daProporre}<span class="pill warn">{r.daProporre} da proporre</span>{:else}<span class="muted">—</span>{/if}{/snippet}
{#snippet liberi(r: RigaCorso)}
  {#if tuttiPosti(r) == null}<span class="muted small">senza limite</span>{:else}<span class="m" class:esaurito={(tuttiPosti(r) ?? 0) <= 0}>{tuttiPosti(r)}</span>{/if}
{/snippet}

{#snippet nuove(r: RigaCorso)}<span class="m">{r.nuove}</span>{/snippet}
{#snippet bozze(r: RigaCorso)}{#if r.bozze}<span class="m">{r.bozze}</span>{:else}<span class="muted">—</span>{/if}{/snippet}
{#snippet postiNuovi(r: RigaCorso)}
  {#if r.postiPerINuovi == null}<span class="muted small">senza limite</span>{:else}<span class="m" class:esaurito={r.postiPerINuovi <= 0}>{r.postiPerINuovi}</span>{/if}
{/snippet}

{#snippet stagioneBarra()}
  <SceltaStagione {stagioni} bind:valore={stagioneId} onchange={cambiaStagione} />
{/snippet}
{#snippet nuovaBarra()}
  {#if puoCampagne}
    {#if schermo.larga}
      <button type="button" class="btn btn-secondary" onclick={() => (foglio = { tipo: 'nuova' })}><Icona nome="piu" />Nuova campagna…</button>
    {:else}
      <Azione cornice icona="piu" etichetta="Nuova campagna…" onclick={() => (foglio = { tipo: 'nuova' })} />
    {/if}
  {/if}
{/snippet}
{#snippet infoBarra()}
  <Fumetto tema="le campagne">Una campagna riconferma e raccoglie le iscrizioni di un periodo, un passo alla volta. La segreteria registra tutto per conto della famiglia: niente parte da solo, se non la scadenza automatica.</Fumetto>
{/snippet}

<section class="pagina">
  <BarraPagina titolo="Campagne" periodo={stagioneBarra} azioni={nuovaBarra} dopoTitolo={infoBarra} />

  {#if msg?.dove === 'pagina'}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}

  {#if !caricato}
    <Scheletro variante="righe" righe={4} />
  {:else if !campagna}
    <div class="card vuoto">
      <StatoVuoto testo={`Nessuna campagna nella stagione ${nomeStagione}.`} />
      {#if puoCampagne}<div class="sotto-vuoto"><button type="button" class="btn btn-secondary" onclick={() => (foglio = { tipo: 'nuova' })}><Icona nome="piu" />Nuova campagna…</button></div>{/if}
    </div>
  {:else}
    {@const c = campagna}
    <div class="colonne-p">
      <div class="princ">
        <section class="card testa-c" aria-label={c.nome}>
          <div class="testa">
            <h2>{c.nome}</h2>
            <span class={classeStato(c.stato)}>{NOME_STATO_CAMPAGNA[c.stato]}</span>
            <span class="muted small riga-dati">{periodoRighe} · {quanti(c.corsi.length, 'corso', 'corsi')} · codici {c.prefisso}</span>
            <span class="grow"></span>
            {#if vociCampagna.length}<MenuAltro voci={vociCampagna} etichetta="Altre azioni della campagna" />{/if}
          </div>

          <ol class="fasi" aria-label="Le fasi della campagna">
            {#each FASI as f (f.n)}
              {@const stato = f.n < fase ? 'fatta' : f.n === fase ? 'ora' : ''}
              <li class="fase {stato}" aria-current={f.n === fase ? 'step' : undefined}>
                <div class="barretta"></div>
                {#if f.n === 2}
                  <a class="fase-c" href={indirizzoRiconferme(c.id)} aria-label="Riconferme: {date?.[2]}">
                    <b>{#if stato === 'fatta'}<Icona nome="check" />{:else}<span class="m num-f">{f.n}</span>{/if}{f.nome}</b><span>{date?.[2]}</span>
                  </a>
                {:else if f.n === 3}
                  <a class="fase-c" href={indirizzoGraduatoria(c.id)} aria-label="Richieste nuove: {date?.[3]}">
                    <b>{#if stato === 'fatta'}<Icona nome="check" />{:else}<span class="m num-f">{f.n}</span>{/if}{f.nome}</b><span>{date?.[3]}</span>
                  </a>
                {:else if f.n === 4}
                  <a class="fase-c" href={indirizzoAssegnazione(c.id)} aria-label="Assegnazione: {date?.[4]}">
                    <b>{#if stato === 'fatta'}<Icona nome="check" />{:else}<span class="m num-f">{f.n}</span>{/if}{f.nome}</b><span>{date?.[4]}</span>
                  </a>
                {:else if f.n === 5 && c.stato === 'APERTA' && finale.scorrimento}
                  <a class="fase-c" href={indirizzoScorrimento(c.id)} aria-label="Scorrimento: {daProporre != null ? testoContatore(daProporre) : date?.[5]}">
                    <b>{#if stato === 'fatta'}<Icona nome="check" />{:else}<span class="m num-f">{f.n}</span>{/if}{f.nome}</b><span>{daProporre != null ? testoContatore(daProporre) : date?.[5]}</span>
                  </a>
                {:else if f.n === 5}
                  <button type="button" class="fase-c spenta" aria-disabled="true" title="Arriva con le prossime versioni" aria-label="{f.nome}: {date?.[f.n]}. Arriva con le prossime versioni">
                    <b><span class="m num-f">{f.n}</span>{f.nome}</b><span>{date?.[f.n]}</span>
                  </button>
                {:else}
                  <div class="fase-c">
                    <b>{#if stato === 'fatta'}<Icona nome="check" />{:else}<span class="m num-f">{f.n}</span>{/if}{f.nome}</b><span>{date?.[f.n]}</span>
                  </div>
                {/if}
              </li>
            {/each}
          </ol>
          <div class="fase-tel muted small"><b class="ora-t">{fase} di 6 · {FASI[fase - 1].nome}</b>{#if date} · {date[fase]}{/if}</div>

          <div class="adesso">
            <span class="small frase"><b>Adesso:</b> {adesso}</span>
            {#if assegnaInFase}
              <a class="btn btn-primary" href={indirizzoAssegnazione(c.id)}><Icona nome="piano" />Assegna i turni</a>
              {#if azioneFase?.tipo === 'invia'}<button type="button" class="btn btn-secondary" onclick={perFase}><Icona nome="promemoria" />{azioneFase.testo}</button>{/if}
            {:else if nuovaInFase}
              <button type="button" class="btn btn-primary" onclick={() => (foglio = { tipo: 'nuovaRichiesta' })}><Icona nome="piu" />Nuova richiesta…</button>
              {#if azioneFase?.tipo === 'invia'}<button type="button" class="btn btn-secondary" onclick={perFase}><Icona nome="promemoria" />{azioneFase.testo}</button>{/if}
            {:else if finaleInFase}
              {#if finale.scorrimento}
                <a class="btn btn-primary" href={indirizzoScorrimento(c.id)}><Icona nome="persone" />Apri i posti liberati</a>
                {#if finale.chiudi}<button type="button" class="btn btn-secondary" onclick={() => (foglio = { tipo: 'chiusura' })}><Icona nome="termina" />Chiudi la campagna…</button>{/if}
              {:else}
                <button type="button" class="btn btn-primary" onclick={() => (foglio = { tipo: 'chiusura' })}><Icona nome="termina" />Chiudi la campagna…</button>
              {/if}
            {:else if azioneFase}
              {#if azioneFase.tipo === 'apri'}
                <Conferma domanda="Apri?" tono="cloro" class="btn btn-primary" disabled={lavoro} onclick={apri}><Icona nome="campagne" />{azioneFase.testo}</Conferma>
              {:else}
                <button type="button" class="btn btn-primary" onclick={perFase}><Icona nome={azioneFase.tipo === 'invia' ? 'promemoria' : azioneFase.tipo === 'prepara' ? 'piu' : 'freccia'} />{azioneFase.testo}</button>
              {/if}
            {/if}
          </div>
          {#if azioneFase?.tipo === 'apri'}<p class="muted small apri-nota">Aprendo, le iscrizioni di provenienza finiscono l'ultimo giorno prima del periodo: da lì il posto lo tiene la proposta.</p>{/if}
          {#if msg?.dove === 'campagna'}<div class="msg-c"><MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} /></div>{/if}
        </section>

        {#if co}
          {@const prossima = c.prossimaScadenza}
          <div class="riep cinque">
            <a class="tile" href={indirizzoRiconferme(c.id, { coda: 'tutte' })}><span class="lbl">Riconferme</span><span class="v">{co.accettate + co.iscritte} / {co.totale}</span><span class="n">confermate · {co.iscritte} già iscritte</span></a>
            <a class="tile" class:t-warn={co.proposte > 0} href={indirizzoRiconferme(c.id, { coda: 'aspettano' })}><span class="lbl">Aspettano risposta</span><span class="v">{co.proposte}</span>
              <span class="n">{prossima ? `${c.quantiAllaProssimaScadenza} scadono ${giornoScadenza(prossima, oggi)}` : 'nessuna scadenza'}</span></a>
            <a class="tile" class:t-warn={co.daProporre > 0} href={indirizzoRiconferme(c.id, { coda: 'daInviare' })}><span class="lbl">Da inviare</span><span class="v">{co.daProporre}</span>
              <span class="n">{co.daChiamare ? `${co.daChiamare} da chiamare` : 'da inviare'}</span></a>
            <a class="tile" class:t-warn={co.scadute > 0} href={indirizzoRiconferme(c.id, { coda: 'scadute' })}><span class="lbl">Scadute</span><span class="v">{co.scadute}</span><span class="n">ripristinabili</span></a>
            {#if cn}
              <a class="tile" class:t-warn={cn.scadute > 0} href={indirizzoGraduatoria(c.id)}><span class="lbl">Richieste nuove</span><span class="v">{cn.inGraduatoria}</span>
                <span class="n">{notaNuove(cn, c.raccoltaDal, oggi)}</span></a>
            {/if}
          </div>
        {/if}

        <section class="card corsi-c" aria-label="Corsi della campagna">
          <div class="testa"><h2>Corsi della campagna</h2></div>
          <Tabella {colonne} righe={c.corsi} chiave={(r) => r.corsoId} etichetta="Corsi della campagna" cornice={false} testoVuoto="Nessun corso nella campagna."
                   azioni={apriRiconferme} />
        </section>
      </div>

      <aside class="lato-p">
        <section class="card pann" aria-label="Impostazioni della campagna">
          <b>Impostazioni della campagna</b>
          <div class="lbl">Durata delle proposte</div>
          <div class="small">Riconferma {c.durataRiconferma} g · nuova {c.durataNuova} g · scorrimento {c.durataScorrimento} g</div>
          <div class="lbl">Per confermare</div>
          <div class="small">{c.acconto && c.accontoImporto != null ? `Acconto ${euroColonna(c.accontoImporto)}` : 'Senza pagare'} · scadenza automatica {c.scadenzaAutomatica ? 'accesa' : 'spenta'}</div>
          <div class="lbl">Chiusura delle precedenze</div>
          <div class="small" class:m={!!c.chiusuraPrecedenze}>{c.chiusuraPrecedenze ? dataBreve(c.chiusuraPrecedenze) : 'da fissare'}</div>
          {#if c.azioni.modifica}
            <div class="azioni-p"><button type="button" class="btn btn-sm btn-secondary" onclick={() => (foglio = { tipo: 'campagna' })}><Icona nome="matita" />Modifica le impostazioni…</button></div>
          {/if}
        </section>

        <section class="card pann" aria-label="Criteri della graduatoria">
          <b>Criteri della graduatoria</b>
          <ol class="criteri">
            {#each c.criteri as k, i (i)}<li>{nomeCriterio(k)}</li>{/each}
            <li class="muted">Ordine di arrivo</li>
          </ol>
          {#if c.criteriBloccati}<p class="muted small nomargin" role="status">Bloccati dalla prima richiesta nuova.</p>{/if}
          <div class="azioni-p">
            {#if criteriModificabili}<button type="button" class="btn btn-sm btn-secondary" onclick={() => (foglio = { tipo: 'criteri' })}><Icona nome="matita" />Modifica…</button>{/if}
            <a class="btn btn-sm btn-secondary" href={indirizzoCriteri(c.id)}><Icona nome="stampa" />Stampa i criteri</a>
          </div>
        </section>

        {#if altre.length}
          <section class="card altre" aria-label="Altre campagne {nomeStagione}">
            <div class="testa"><h2>Altre campagne {nomeStagione}</h2></div>
            {#each altre as a (a.id)}
              <div class="riga-a">
                <div class="nome-a"><b>{a.nome}</b><span class="muted small">{a.stato === 'CHIUSA' && a.chiusaIl ? `chiusa il ${dataBreve(dataDi(a.chiusaIl))}` : `${dataBreve(a.dal).slice(0, 5)} – ${dataBreve(a.al).slice(0, 5)}`}</span></div>
                <span class={classeStato(a.stato)}>{NOME_STATO_CAMPAGNA[a.stato]}</span>
                <Azione icona="dx" etichetta="Apri {a.nome}" href="#/campagne/{a.id}" />
              </div>
            {/each}
          </section>
        {/if}
      </aside>
    </div>
  {/if}
</section>

{#snippet apriRiconferme(r: RigaCorso)}
  <MenuAltro etichetta="Pagine di {r.nome}" voci={[
    { testo: 'Riconferme', icona: 'dx', onclick: () => (location.hash = indirizzoRiconferme(campagna!.id, { corso: r.corsoId })) },
    { testo: 'Graduatoria', icona: 'persone', onclick: () => (location.hash = indirizzoGraduatoria(campagna!.id, { corso: r.corsoId })) },
    { testo: 'Assegnazione', icona: 'piano', onclick: () => (location.hash = indirizzoAssegnazione(campagna!.id, { corso: r.corsoId })) },
  ]} />
{/snippet}

{#if foglio?.tipo === 'nuova' || foglio?.tipo === 'campagna'}
  <FoglioCampagna campagna={foglio.tipo === 'campagna' ? campagna : null} {stagioni} stagioneIniziale={stagioneId} chiudi={() => (foglio = null)} salvata={dopoSalvataggio} eliminata={dopoEliminazione} />
{:else if foglio?.tipo === 'nuovaRichiesta' && campagna}
  <FoglioNuovaRichiesta {campagna} chiudi={() => (foglio = null)} fatto={(r) => {
    msg = { dove: 'campagna', tipo: 'ok', testo: `Domanda ${r.codice} registrata.` };
    void ricarica();
  }} />
{:else if foglio?.tipo === 'criteri' && campagna}
  <FoglioCriteri {campagna} chiudi={() => (foglio = null)} fatto={() => { foglio = null; msg = { dove: 'campagna', tipo: 'ok', testo: 'Criteri salvati.' }; void ricarica(); }} />
{:else if foglio?.tipo === 'chiusura' && campagna}
  <FoglioChiusura campagna={campagna} chiudi={() => (foglio = null)} fatto={(_c, testo) => { foglio = null; msg = { dove: 'campagna', tipo: 'ok', testo }; void ricarica(); }} />
{:else if foglio?.tipo === 'tardiva' && campagna}
  <FoglioTardiva {campagna} chiudi={() => (foglio = null)} fatto={() => { foglio = null; msg = { dove: 'campagna', tipo: 'ok', testo: 'Riconferma tardiva aggiunta.' }; void ricarica(); }} />
{/if}

<svelte:window onhashchange={() => (indirizzo = leggiIndirizzoCampagne(location.hash))} />

<style>
  .pagina { display: flex; flex-direction: column; gap: var(--space-16); }
  .testa { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-12) var(--space-16); min-height: 56px; border-bottom: 1px solid var(--line-soft); flex-wrap: wrap; }
  .testa h2 { margin: 0; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 800; white-space: nowrap; }
  .riga-dati { white-space: nowrap; }
  .grow { flex: 1 1 auto; }
  .testa-c, .corsi-c, .altre { overflow: hidden; }
  .testa-c .testa { border-bottom: none; }
  .vuoto { overflow: hidden; }
  .sotto-vuoto { padding: 0 var(--space-16) var(--space-16); }

  /* la barra delle sei fasi */
  .fasi { list-style: none; margin: 0; padding: var(--space-4) var(--space-16) var(--space-14); display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: var(--space-8); }
  .fase { display: flex; flex-direction: column; gap: var(--space-8); min-width: 0; }
  .barretta { height: 6px; border-radius: var(--radius-pill); background: var(--line); }
  .fase.fatta .barretta { background: var(--cloro); }
  .fase.ora .barretta { background: var(--cloro); }
  .fase-c { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; padding: 0; border: none; background: none; font: inherit; color: var(--ink); text-align: left; text-decoration: none; }
  a.fase-c:hover b { color: var(--cloro-ink); }
  .fase-c b { display: inline-flex; align-items: center; gap: var(--space-6); font-size: var(--text-md); font-weight: 700; white-space: nowrap; }
  .fase-c b :global(.ic) { width: 14px; height: 14px; color: var(--cloro); }
  .fase-c > span { font-size: var(--text-xs); color: var(--muted); }
  .fase.ora .fase-c b { color: var(--cloro-ink); }
  .num-f { font-size: var(--text-sm); }
  .fase-c.spenta { cursor: default; opacity: 0.6; }
  .fase-tel { display: none; padding: 0 var(--space-16) var(--space-4); }
  .ora-t { color: var(--cloro-ink); }
  .adesso { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-10); padding: 0 var(--space-16) var(--space-14); }
  .frase { flex: 1 1 320px; min-width: 0; }
  .apri-nota { margin: 0; padding: 0 var(--space-16) var(--space-14); }
  .msg-c { padding: 0 var(--space-16) var(--space-14); }

  .tile.spento { opacity: 0.6; cursor: default; }
  /* la tabella dei corsi sta nella card: il primo e l'ultimo campo hanno il respiro dei bordi */
  /* otto colonne e tre icone: il respiro tra le colonne è più stretto, così la tabella non scorre di lato */
  .corsi-c :global(.piatta th), .corsi-c :global(.piatta td) { padding-inline: var(--space-6); }
  .corsi-c :global(.piatta th:first-child), .corsi-c :global(.piatta td:first-child) { padding-left: var(--space-16); }
  .corsi-c :global(.piatta th:last-child), .corsi-c :global(.piatta td:last-child) { padding-right: var(--space-16); }
  .corso-c { display: inline-flex; align-items: center; gap: var(--space-8); }
  .pallino { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }
  .esaurito { color: var(--warn); }

  .criteri { margin: 0; padding-left: var(--space-20); font-size: var(--text-md); line-height: 1.7; }
  .azioni-p { display: flex; gap: var(--space-8); flex-wrap: wrap; }
  /* a tocco i pulsanti del pannello sono alti 44 px davvero */
  @media (max-width: 1023px), (pointer: coarse) { .azioni-p .btn { height: 44px; } }
  .nomargin { margin: 0; }
  .altre .testa { border-bottom: none; padding-bottom: 0; }
  .riga-a { display: flex; align-items: center; gap: var(--space-10); padding: var(--space-8) var(--space-16); border-top: 1px solid var(--line-soft); min-height: 56px; }
  .nome-a { display: flex; flex-direction: column; flex: 1; min-width: 0; }
  .nome-a b, .nome-a span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  @media (max-width: 1023px) {
    /* telefono e tablet: «2 di 6 · Riconferme» al posto dei nomi, il pulsante a tutta larghezza, i riquadri due per riga */
    .fase-c { display: none; }
    .fasi { padding-bottom: var(--space-8); gap: var(--space-6); }
    .fase-tel { display: block; padding-bottom: var(--space-10); }
    .adesso { flex-direction: column; align-items: stretch; }
    .adesso :global(.btn) { width: 100%; }
    .frase { flex: 0 0 auto; }
    .riga-dati { white-space: normal; flex-basis: 100%; order: 3; }
  }
</style>
