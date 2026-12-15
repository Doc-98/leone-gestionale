<script lang="ts">
  import Azione from '../components/Azione.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import MostraTutto from '../components/MostraTutto.svelte';
  import PannelloLaterale from '../components/PannelloLaterale.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import FoglioAnnullaRichiesta from '../components/campagne/FoglioAnnullaRichiesta.svelte';
  import FoglioCambiaCorso from '../components/campagne/FoglioCambiaCorso.svelte';
  import FoglioCategoria from '../components/campagne/FoglioCategoria.svelte';
  import FoglioAttesa from '../components/campagne/FoglioAttesa.svelte';
  import FoglioRinuncia from '../components/campagne/FoglioRinuncia.svelte';
  import FoglioNota from '../components/campagne/FoglioNota.svelte';
  import FoglioNuovaRichiesta from '../components/campagne/FoglioNuovaRichiesta.svelte';
  import FoglioProponi from '../components/campagne/FoglioProponi.svelte';
  import FoglioRipristina from '../components/campagne/FoglioRipristina.svelte';
  import FoglioRisposta from '../components/campagne/FoglioRisposta.svelte';
  import FoglioVerificaGruppo from '../components/campagne/FoglioVerificaGruppo.svelte';
  import PannelloRichiesta from '../components/campagne/PannelloRichiesta.svelte';
  import Preferenze from '../components/campagne/Preferenze.svelte';
  import { api, messaggioErrore, type Campagna, type Graduatoria, type RichiestaCampagna, type RigaGraduatoria, type TestoCampagna } from '../lib/api';
  import { indirizzoAssegnazione } from '../lib/assegnazione';
  import { testoEsitoAttesa } from '../lib/scorrimentoCampagna';
  import {
    arrivataIlBreve, fasce, indirizzoCriteri, indirizzoGraduatoria, leggiIndirizzoGraduatoria, normalizzaCodice, ordinale, riepilogoGraduatoria, testoLineaPosti,
    testoStatoGraduatoria, toneStatoGraduatoria, ultimaEntroIPosti,
  } from '../lib/graduatoria';
  import type { VoceMenu } from '../lib/menu';
  import type { MessaggioPagina } from '../lib/messaggio';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * La graduatoria delle richieste nuove di un corso (ADR 0026, fase 2; mockup «3A»): pagina figlia di «Campagne»
   * (`#/campagne/<id>/graduatoria?corso=&richiesta=`). Per categoria (fasce «1 · Frequentava prima · 2»), posizione, codice,
   * persona, arrivo, turni preferiti e stato; la linea «Fin qui c'è posto» dove finiscono i posti per i nuovi. Il pannello
   * «Domanda» a lato (sotto i 1024 px in un foglio) ha le azioni; sul telefono le righe sono schede. «Cerca un codice» apre la
   * richiesta anche scritto in minuscolo o senza trattino. Niente stampa né esportazione dell'elenco: la graduatoria non
   * esce dal gestionale (regole di dominio, «Graduatorie senza nomi»).
   */
  let indirizzo = $state(leggiIndirizzoGraduatoria(location.hash));
  const id = $derived(indirizzo?.id ?? '');

  let campagna = $state<Campagna | null>(null);
  let grad = $state<Graduatoria | null>(null);
  let dettaglio = $state<RichiestaCampagna | null>(null);
  let caricato = $state(false);
  let msg = $state<MessaggioPagina | null>(null);
  let testoProposta = $state<TestoCampagna | null>(null);
  let cerca = $state('');
  let ricercaAperta = $state(false);
  let fuoriAperto = $state(false);
  type FoglioAperto =
    | { tipo: 'nuova' }
    | { tipo: 'risposta'; richiesta: RichiestaCampagna }
    | { tipo: 'proponi' | 'modifica' | 'categoria' | 'verifica' | 'cambia' | 'ripristina' | 'annulla' | 'nota' | 'rinuncia' | 'attesa'; richiesta: RichiestaCampagna };
  let foglio = $state<FoglioAperto | null>(null);

  const puoIscrizioni = $derived(sessione.puo('ISCRIZIONI'));
  const puoClienti = $derived(sessione.puo('CLIENTI'));
  const puoNuova = $derived(!!campagna?.azioni.nuovaRichiesta && puoIscrizioni);

  /** Il corso di partenza: quello dell'indirizzo, altrimenti il primo della campagna con richieste nuove. */
  const corsoId = $derived(indirizzo?.corso ?? campagna?.corsi.find((c) => c.nuove > 0)?.corsoId ?? campagna?.corsi[0]?.corsoId ?? '');

  let ultimaCampagna = 0;
  async function caricaCampagna() {
    const n = ++ultimaCampagna;
    if (!id) return;
    try {
      const c = await api.campagna(id);
      if (n === ultimaCampagna) campagna = c;
    } catch (e) {
      if (n === ultimaCampagna) msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare la campagna.') };
    }
  }
  let ultimaGrad = 0;
  async function caricaGraduatoria() {
    const n = ++ultimaGrad;
    const c = corsoId;
    if (!id || !c) return;
    try {
      const g = await api.graduatoria(id, c);
      if (n !== ultimaGrad) return;
      grad = g;
      if (msg?.dove === 'pagina' && msg.tipo === 'err') msg = null;
    } catch (e) {
      if (n !== ultimaGrad) return;
      grad = null;
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare la graduatoria.') };
    } finally {
      if (n === ultimaGrad) caricato = true;
    }
  }
  $effect(() => {
    void id;
    void caricaCampagna();
  });
  $effect(() => {
    void id;
    void corsoId;
    void caricaGraduatoria();
  });

  let ultimoDettaglio = 0;
  async function caricaDettaglio() {
    const rid = indirizzo?.richiesta;
    const n = ++ultimoDettaglio;
    if (!rid) return void (dettaglio = null);
    try {
      const d = await api.richiesta(rid);
      if (n === ultimoDettaglio) dettaglio = d;
    } catch (e) {
      if (n === ultimoDettaglio) {
        dettaglio = null;
        msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco ad aprire la richiesta.') };
      }
    }
  }
  $effect(() => {
    void indirizzo?.richiesta;
    void caricaDettaglio();
  });
  const ricarica = () => Promise.all([caricaCampagna(), caricaGraduatoria(), caricaDettaglio()]);

  const vai = (h: string) => { location.hash = h; indirizzo = leggiIndirizzoGraduatoria(h); };
  const apriRichiesta = (rid: string) => vai(indirizzoGraduatoria(id, { corso: corsoId, richiesta: rid }));
  const chiudiPannello = () => vai(indirizzoGraduatoria(id, { corso: corsoId }));
  const cambiaCorso = (c: string) => vai(indirizzoGraduatoria(id, { corso: c }));

  // ── l'elenco ──
  const righe = $derived(grad?.righe ?? []);
  const blocchi = $derived.by(() => {
    let k = 0;
    return fasce(righe).map((f) => ({ ...f, righe: f.righe.map((r) => ({ r, globale: k++ })) }));
  });
  const ultima = $derived(ultimaEntroIPosti(righe));
  /** La linea dei posti non si disegna se nessuna riga è dentro, o se è l'ultima riga e i posti non hanno limite. */
  const lineaVisibile = $derived(!!grad && ultima >= 0 && !(ultima === righe.length - 1 && grad.postiPerINuovi == null));
  const nomeCorso = $derived(grad?.corso ?? campagna?.corsi.find((c) => c.corsoId === corsoId)?.nome ?? '');
  const nomeCampagna = $derived(campagna?.nome ?? '');
  const aperta = (r: { richiestaId: string }) => r.richiestaId === indirizzo?.richiesta;
  const chi = (r: RigaGraduatoria) => `${r.nome} ${r.cognome}`;
  const nomeAzione = (r: RigaGraduatoria) => `Apri la domanda ${r.codice} di ${chi(r)}`;

  // ── cerca un codice ──
  async function cercaCodice(e?: SubmitEvent) {
    e?.preventDefault();
    const codice = normalizzaCodice(cerca);
    if (!codice) return;
    msg = null;
    try {
      const trovate = await api.cercaCodice(codice);
      const elenco = Array.isArray(trovate) ? trovate : [];
      if (!elenco.length) {
        msg = { dove: 'pagina', tipo: 'avviso', testo: 'Nessuna domanda con questo codice.' };
        return;
      }
      if (elenco.length > 1) {
        msg = { dove: 'pagina', tipo: 'avviso', testo: `${elenco.length} domande finiscono con questi caratteri:\nScrivi il codice intero.` };
        return;
      }
      const r = elenco[0];
      cerca = '';
      ricercaAperta = false;
      // se è di un altro corso (o di un'altra campagna) si cambia corso: la richiesta si apre dove sta
      vai(indirizzoGraduatoria(r.campagnaId, { corso: r.corsoId, richiesta: r.id }));
    } catch (err) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(err, 'Non riesco a cercare il codice.') };
    }
  }

  // ── azioni sulla richiesta aperta ──
  function fatto(testo: string) {
    foglio = null;
    msg = { dove: 'pagina', tipo: 'ok', testo };
    void ricarica();
  }
  async function apriProponi() {
    if (!dettaglio) return;
    // il testo «proposta» è nelle impostazioni (permesso Impostazioni): senza, la proposta usa quello della società
    if (!testoProposta && sessione.puo('IMPOSTAZIONI')) testoProposta = await api.impostazioniCampagne().then((i) => i.testi.proposta).catch(() => null);
    foglio = { tipo: 'proponi', richiesta: dettaglio };
  }
  async function segnaScaduta(r: RichiestaCampagna) {
    try {
      await api.segnaScaduta(r.id);
      fatto(`La proposta di ${r.nome} ${r.cognome} è segnata come scaduta.`);
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e) };
    }
  }
  const vociPannello = $derived.by((): VoceMenu[] => {
    const d = dettaglio;
    if (!d) return [];
    const a = d.azioni;
    const v: VoceMenu[] = [];
    if (a.modifica) v.push({ testo: 'Modifica la richiesta…', icona: 'matita', onclick: () => (foglio = { tipo: 'modifica', richiesta: d }) });
    if (a.categoria) v.push({ testo: 'Correggi la categoria…', icona: 'scambio', onclick: () => (foglio = { tipo: 'categoria', richiesta: d }) });
    if (a.cambiaCorso) v.push({ testo: 'Cambia il corso…', icona: 'corsi', onclick: () => (foglio = { tipo: 'cambia', richiesta: d }) });
    if (a.ripristina) v.push({ testo: 'Ripristina…', icona: 'annulla', onclick: () => (foglio = { tipo: 'ripristina', richiesta: d }) });
    if (a.segnaScaduta) v.push({ testo: 'Segna scaduta', icona: 'storico', elimina: 'Segna scaduta?', onclick: () => segnaScaduta(d) });
    if (a.attesa) v.push({ testo: 'Metti in lista d\'attesa…', icona: 'attesa', onclick: () => (foglio = { tipo: 'attesa', richiesta: d }) });
    if (a.rinunciaConRimborso) v.push({ testo: 'Rinuncia con rimborso…', icona: 'borsellino', rossa: true, onclick: () => (foglio = { tipo: 'rinuncia', richiesta: d }) });
    if (a.annulla) v.push({ testo: 'Annulla la richiesta…', icona: 'cestino', rossa: true, onclick: () => (foglio = { tipo: 'annulla', richiesta: d }) });
    return v;
  });
  const titoloPannello = $derived(dettaglio ? `${dettaglio.nome} ${dettaglio.cognome}` : 'Richiesta');
</script>

{#snippet corsoBarra()}
  {#if campagna && campagna.corsi.length > 1}
    <select class="inp scelta-corso" aria-label="Corso" value={corsoId} onchange={(e) => cambiaCorso(e.currentTarget.value)}>
      {#each campagna.corsi as c (c.corsoId)}<option value={c.corsoId}>{c.nome}</option>{/each}
    </select>
  {/if}
{/snippet}
{#snippet formCerca(conPulsante: boolean)}
  <form class="cerca" onsubmit={cercaCodice} role="search">
    <span class="inp campo-cerca"><Icona nome="cerca" /><input bind:value={cerca} placeholder="Cerca un codice" aria-label="Cerca un codice" autocomplete="off" autocapitalize="characters" spellcheck="false" /></span>
    {#if conPulsante}<button type="submit" class="btn btn-sm btn-secondary" disabled={!cerca.trim()}>Cerca</button>{/if}
  </form>
{/snippet}
{#snippet azioniBarra()}
  {#if schermo.larga}
    {@render formCerca(false)}
    <a class="btn btn-secondary" href={indirizzoAssegnazione(id, { corso: corsoId })}><Icona nome="piano" />Assegnazione</a>
    <a class="btn btn-secondary" href={indirizzoCriteri(id)}><Icona nome="stampa" />Stampa i criteri</a>
    {#if puoNuova}<button type="button" class="btn btn-primary" onclick={() => (foglio = { tipo: 'nuova' })}><Icona nome="piu" />Nuova richiesta…</button>{/if}
  {:else}
    <Azione cornice icona="cerca" etichetta="Cerca un codice" premuto={ricercaAperta} onclick={() => (ricercaAperta = !ricercaAperta)} />
    <Azione cornice icona="piano" etichetta="Assegnazione" href={indirizzoAssegnazione(id, { corso: corsoId })} />
    {#if puoNuova}<Azione cornice icona="piu" etichetta="Nuova richiesta…" onclick={() => (foglio = { tipo: 'nuova' })} />{/if}
  {/if}
{/snippet}
{#snippet infoBarra()}
  <Fumetto tema="la graduatoria">Le richieste nuove del corso, in ordine: prima la categoria (come dicono i criteri della campagna), poi l'ordine di arrivo. La linea mostra fin dove arrivano i posti per i nuovi. Dopo la chiusura delle precedenze le posizioni non peggiorano da sole. L'elenco non si stampa e non si esporta: ogni famiglia conosce solo la sua posizione, con il codice.</Fumetto>
{/snippet}

{#snippet pannello()}
  {#if dettaglio}
    <PannelloRichiesta richiesta={dettaglio} voci={vociPannello} nota={() => (foglio = { tipo: 'nota', richiesta: dettaglio! })} rispondi={() => (foglio = { tipo: 'risposta', richiesta: dettaglio! })}
      iscrivi={() => (foglio = { tipo: 'risposta', richiesta: dettaglio! })} proponi={apriProponi}
      verifica={puoClienti ? () => (foglio = { tipo: 'verifica', richiesta: dettaglio! }) : undefined}
      contesto={grad ? { definitiva: grad.definitiva, chiusura: grad.chiusuraPrecedenze } : undefined} />
  {:else}
    <StatoVuoto caricamento />
  {/if}
{/snippet}

{#snippet pillola(r: RigaGraduatoria)}
  {@const tono = toneStatoGraduatoria(r.stato)}
  <span class="pill" class:cloro={tono === 'cloro'} class:warn={tono === 'warn'}>{testoStatoGraduatoria(r)}</span>
{/snippet}
{#snippet lineaPosti()}
  <span class="testo-linea small"><b>{testoLineaPosti(grad!.postiPerINuovi, nomeCorso)}</b></span>
{/snippet}

<section class="pagina">
  <BarraPagina titolo="Graduatoria" sopra={nomeCampagna} periodo={corsoBarra} azioni={azioniBarra} dopoTitolo={schermo.stretta ? undefined : infoBarra}
    indietro={{ etichetta: `Torna a ${nomeCampagna || 'la campagna'}`, href: `#/campagne/${id}` }} />

  {#if ricercaAperta && !schermo.larga}<div class="card ric-tel">{@render formCerca(true)}</div>{/if}

  {#if msg}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}

  {#if !caricato}
    <div class="card"><StatoVuoto caricamento /></div>
  {:else if !grad}
    <div class="card"><StatoVuoto testo="Graduatoria non disponibile." /></div>
  {:else}
    <p class="muted riepilogo">{riepilogoGraduatoria(grad)}{#if schermo.stretta}{@render infoBarra()}{/if}</p>

    <div class="colonne-p">
      <div class="princ">
        <section class="card elenco" aria-label="Graduatoria di {nomeCorso}">
          {#if !righe.length}
            <StatoVuoto testo="Nessuna richiesta nuova in {nomeCorso}." />
          {:else if schermo.media}
            <div class="scorri">
              <table class="grad" class:stretta={schermo.larga && !!indirizzo?.richiesta} aria-label="Richieste nuove di {nomeCorso}">
                <thead>
                  <tr>
                    <th class="num" scope="col"><span class="lbl nw">Pos.</span></th>
                    <th scope="col"><span class="lbl nw">Codice</span></th>
                    <th scope="col"><span class="lbl nw">Persona</span></th>
                    <th scope="col"><span class="lbl nw">Arrivata il</span></th>
                    <th scope="col"><span class="lbl nw">Turni preferiti</span></th>
                    <th scope="col"><span class="lbl nw">Stato</span></th>
                  </tr>
                </thead>
                {#each blocchi as b, bi (`${b.indice}-${bi}`)}
                  <tbody>
                    <tr class="banda"><th colspan="6" scope="colgroup"><span class="nw">{b.indice} · {b.nome}</span> <span class="muted small quante">· {b.righe.length}</span></th></tr>
                    {#each b.righe as { r, globale } (r.richiestaId)}
                      <tr class:sc={aperta(r)}>
                        <td class="num m">{r.posizione != null ? ordinale(r.posizione) : ''}</td>
                        <td class="m small codice">{r.codice}</td>
                        <td class="persona"><button type="button" class="chi-b" aria-label={nomeAzione(r)} aria-current={aperta(r) ? 'true' : undefined} onclick={() => apriRichiesta(r.richiestaId)}><b>{chi(r)}</b></button></td>
                        <td class="m small nw">{arrivataIlBreve(r.arrivataIl)}</td>
                        <td><Preferenze turni={r.preferenze} qualsiasi={r.qualsiasiTurno} /></td>
                        <td class="stato">{@render pillola(r)}</td>
                      </tr>
                      {#if lineaVisibile && globale === ultima}
                        <tr class="linea" data-testid="linea-posti"><td colspan="6">{@render lineaPosti()}</td></tr>
                      {/if}
                    {/each}
                  </tbody>
                {/each}
              </table>
            </div>
          {:else}
            <div class="schede">
              {#each blocchi as b, bi (`${b.indice}-${bi}`)}
                <div class="lbl fascia">{b.indice} · {b.nome} · {b.righe.length}</div>
                {#each b.righe as { r, globale } (r.richiestaId)}
                  <button type="button" class="scheda" class:sc={aperta(r)} aria-label={nomeAzione(r)} aria-current={aperta(r) ? 'true' : undefined} onclick={() => apriRichiesta(r.richiestaId)}>
                    <span class="testa-s"><span class="d pos">{r.posizione != null ? ordinale(r.posizione) : ''}</span><b class="nome-s">{chi(r)}</b></span>
                    <span class="riga-s"><span class="m small codice">{r.codice}</span>{@render pillola(r)}</span>
                    <span class="riga-s"><Preferenze turni={r.preferenze} qualsiasi={r.qualsiasiTurno} /></span>
                  </button>
                  {#if lineaVisibile && globale === ultima}<div class="linea-s" data-testid="linea-posti">{@render lineaPosti()}</div>{/if}
                {/each}
              {/each}
            </div>
          {/if}
        </section>

        {#if grad.fuori.length}
          <section class="card fuori" aria-label="Fuori graduatoria">
            <div class="testa-f"><MostraTutto bind:aperto={fuoriAperto} tutto="Fuori graduatoria ({grad.fuori.length})" solo="Nascondi i fuori graduatoria ({grad.fuori.length})" /></div>
            {#if fuoriAperto}
              <ul class="righe-f">
                {#each grad.fuori as r (r.richiestaId)}
                  <li class:sc={aperta(r)}>
                    <button type="button" class="chi-f" aria-label={nomeAzione(r)} onclick={() => apriRichiesta(r.richiestaId)}>
                      <b>{chi(r)}</b><span class="m small codice">{r.codice}</span>{@render pillola(r)}<span class="m small muted">{arrivataIlBreve(r.arrivataIl)}</span>
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>
        {/if}
      </div>

      {#if schermo.larga && indirizzo?.richiesta}
        <aside class="lato-p">
          <PannelloLaterale titolo={titoloPannello} chiudi={chiudiPannello}>
            {@render pannello()}
          </PannelloLaterale>
        </aside>
      {/if}
    </div>
  {/if}
</section>

{#if !schermo.larga && indirizzo?.richiesta && !foglio && grad}
  <Foglio titolo={titoloPannello} chiudi={chiudiPannello}>
    {@render pannello()}
  </Foglio>
{/if}

{#if campagna}
  {#if foglio?.tipo === 'nuova'}
    <FoglioNuovaRichiesta {campagna} corsoIniziale={corsoId} chiudi={() => (foglio = null)} fatto={(r) => {
      msg = { dove: 'pagina', tipo: 'ok', testo: `Domanda ${r.codice} registrata.` };
      vai(indirizzoGraduatoria(id, { corso: r.corsoId, richiesta: r.id }));
      void ricarica();
    }} />
  {:else if foglio?.tipo === 'modifica'}
    <FoglioNuovaRichiesta {campagna} richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(r) => fatto(`Richiesta di ${r.nome} ${r.cognome} modificata.`)} />
  {:else if foglio?.tipo === 'proponi'}
    <FoglioProponi {campagna} richiesta={foglio.richiesta} testo={testoProposta} chiudi={() => (foglio = null)} fatto={(r) => fatto(`Proposta mandata a ${r.nome} ${r.cognome}.`)} />
  {:else if foglio?.tipo === 'categoria'}
    <FoglioCategoria {campagna} richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(r) => fatto(`Categoria di ${r.nome} ${r.cognome} corretta.`)} />
  {:else if foglio?.tipo === 'verifica'}
    <FoglioVerificaGruppo richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={() => fatto('Gruppo verificato: categoria e posizione sono ricalcolate.')} />
  {:else if foglio?.tipo === 'risposta'}
    <FoglioRisposta richiesta={foglio.richiesta} rifiutoTurno={campagna.rifiutoTurno} acconto={campagna.acconto ? { importo: campagna.accontoImporto ?? null } : false} chiudi={() => (foglio = null)} fatto={(_, testo) => fatto(testo)} />
  {:else if foglio?.tipo === 'cambia'}
    <FoglioCambiaCorso {campagna} richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(r) => fatto(`Corso di ${r.nome} ${r.cognome} cambiato in ${r.corso}.`)} />
  {:else if foglio?.tipo === 'ripristina'}
    <FoglioRipristina richiesta={foglio.richiesta} giorni={campagna.durataNuova} chiudi={() => (foglio = null)} fatto={(r) => fatto(`Proposta di ${r.nome} ${r.cognome} ripristinata.`)} />
  {:else if foglio?.tipo === 'annulla'}
    <FoglioAnnullaRichiesta richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(r) => fatto(`Richiesta di ${r.nome} ${r.cognome} annullata.`)} />
  {:else if foglio?.tipo === 'rinuncia'}
    <FoglioRinuncia richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(_, testo) => fatto(testo)} />
  {:else if foglio?.tipo === 'attesa'}
    <FoglioAttesa {campagna} richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={(r, finoAl) => fatto(testoEsitoAttesa(`${r.nome} ${r.cognome}`, finoAl))} />
  {:else if foglio?.tipo === 'nota'}
    <FoglioNota richiesta={foglio.richiesta} chiudi={() => (foglio = null)} fatto={() => fatto('Nota aggiunta.')} />
  {/if}
{/if}

<svelte:window onhashchange={() => (indirizzo = leggiIndirizzoGraduatoria(location.hash) ?? indirizzo)} />

<style>
  /* l'elenco con i nomi non si stampa: in stampa la pagina non c'è (si stampano solo i criteri, dalla loro pagina) */
  @media print { .pagina, :global(.velo), :global(.foglio) { display: none; } }
  .pagina { display: flex; flex-direction: column; gap: var(--space-16); }
  .riepilogo { margin: calc(-1 * var(--space-8)) 0 0; }
  .scelta-corso { height: 44px; width: 200px; max-width: 100%; appearance: auto; }
  .cerca { display: flex; align-items: center; gap: var(--space-8); margin: 0; }
  .campo-cerca { display: flex; align-items: center; gap: var(--space-8); width: 230px; max-width: 100%; height: 44px; padding: 0 var(--space-12); }
  .campo-cerca :global(.ic) { width: 18px; height: 18px; color: var(--muted); flex-shrink: 0; }
  .campo-cerca input { flex: 1 1 auto; min-width: 0; border: none; outline: none; background: none; font: inherit; color: inherit; height: 100%; }
  .ric-tel .cerca { padding: var(--space-10) var(--space-12); }
  .ric-tel .campo-cerca { flex: 1 1 auto; width: auto; }
  .elenco { overflow: hidden; }
  .scorri { overflow-x: auto; }
  .nw { white-space: nowrap; }

  /* la tabella, da 768 px */
  .grad { width: 100%; border-collapse: collapse; font-size: var(--text-md); }
  .grad thead th { text-align: left; padding: 0 var(--space-12); border-bottom: 1px solid var(--line); background: var(--surface-sunken); }
  .grad thead .nw { display: inline-block; padding: var(--space-12) 0; }
  .grad.stretta td, .grad.stretta thead th { padding-inline: var(--space-8); }
  .grad.stretta th:first-child, .grad.stretta td:first-child { padding-left: var(--space-12); }
  .grad.stretta th:last-child, .grad.stretta td:last-child { padding-right: var(--space-12); }
  .grad .persona { min-width: 96px; }
  .grad .stato { white-space: nowrap; }
  .grad .stato :global(.pill) { white-space: nowrap; }
  .grad th:first-child, .grad td:first-child { padding-left: var(--space-16); }
  .grad th:last-child, .grad td:last-child { padding-right: var(--space-16); }
  .grad td { padding: var(--tab-pad-y) var(--space-12); border-top: 1px solid var(--line-soft); vertical-align: middle; }
  .grad .num { text-align: right; white-space: nowrap; width: 1%; }
  .grad .codice { white-space: nowrap; letter-spacing: 0.04em; }
  .grad tr.banda th { text-align: left; height: 40px; padding: 0 var(--space-16); white-space: nowrap; background: var(--surface); font-weight: 700; font-size: var(--text-md); border-top: 1px solid var(--line); }
  .grad tbody:first-of-type tr.banda th { border-top: none; }
  .grad .quante { font-weight: 400; }
  .grad tr.sc td { background: var(--cloro-soft); color: var(--cloro-ink); }
  .grad tr.linea td { height: 34px; padding: 0 var(--space-10); border-top: 2px dashed var(--cloro); background: var(--cloro-soft); }
  .testo-linea { color: var(--cloro-ink); white-space: nowrap; }
  .chi-b { display: inline-flex; white-space: normal; align-items: center; min-height: 44px; padding: 0; border: none; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; }

  /* le schede, sotto 768 px */
  .schede { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-12); }
  .fascia { padding-top: var(--space-6); white-space: nowrap; }
  .scheda { display: flex; flex-direction: column; gap: var(--space-6); padding: var(--space-10) var(--space-12); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface);
    font: inherit; color: var(--ink); text-align: left; cursor: pointer; min-width: 0; }
  .scheda.sc { background: var(--cloro-soft); border-color: var(--cloro); }
  .testa-s { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .pos { font-size: var(--text-2xl); width: 44px; flex-shrink: 0; }
  .nome-s { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .riga-s { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-8); padding-left: 52px; }
  .linea-s { border-top: 2px dashed var(--cloro); padding-top: var(--space-6); white-space: nowrap; }

  /* fuori graduatoria */
  .fuori { overflow: hidden; }
  .testa-f { padding: var(--space-4) var(--space-12); }
  .righe-f { list-style: none; margin: 0; padding: 0; }
  .righe-f li { border-top: 1px solid var(--line-soft); }
  .righe-f li.sc { background: var(--cloro-soft); }
  .chi-f { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-4) var(--space-10); width: 100%; min-height: 52px; padding: var(--space-6) var(--space-16); border: none; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; }

  @media (max-width: 639px) {
    .scelta-corso { width: 100%; }
  }
</style>
