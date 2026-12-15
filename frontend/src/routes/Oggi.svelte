<script lang="ts">
  import { onMount } from 'svelte';
  import Avatar from '../components/Avatar.svelte';
  import BarraPagina from '../components/BarraPagina.svelte';
  import Icona from '../components/Icona.svelte';
  import Scheletro from '../components/Scheletro.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import QuickDrawerCliente from '../components/banco/QuickDrawerCliente.svelte';
  import {
    api, messaggioErrore,
    type EsitoTornello, type GiornataBanco, type Occorrenza, type Richiesta, type VoceScadenza,
  } from '../lib/api';
  import { motivoBreve, type DaSistemare } from '../lib/banco';
  import { dataAgenda, iso, oraDi } from '../lib/date';
  import { euro } from '../lib/numeri';
  import { quanti } from '../lib/plurali';
  import { sessione } from '../lib/sessione.svelte';
  import { toast } from '../lib/toast.svelte';

  /**
   * Cockpit «Oggi in piscina» (Ondata 2): punto di partenza operativo adattato ai permessi del ruolo
   * (Segreteria, Coordinatore, Admin). Raccoglie i numeri vivi della giornata, le urgenze cliccabili
   * in Quick-Drawer senza perdere contesto e le prossime lezioni con capienza a colpo d'occhio.
   */
  const oggi = iso(new Date());
  const puoBanco = $derived(sessione.puo('CLIENTI', 'BRACCIALETTI'));
  const puoClienti = $derived(sessione.puo('CLIENTI'));
  const puoPagamenti = $derived(sessione.puo('PAGAMENTI'));
  const puoApprovare = $derived(sessione.puo('APPROVAZIONI'));

  let caricamento = $state(true);
  let giornata = $state<GiornataBanco | null>(null);
  let scadenze = $state<VoceScadenza[]>([]);
  let incassato = $state<{ totale: number; pagamenti: number } | null>(null);
  let richieste = $state<Richiesta[]>([]);
  let lezioniOggi = $state<Occorrenza[]>([]);
  let approvando = $state<string | null>(null);

  let drawer = $state<{ personaId: string; nome: string; esito?: EsitoTornello | null } | null>(null);

  const dataOggiTesto = new Date().toLocaleDateString('it-IT', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Rome',
  });

  async function carica() {
    caricamento = true;
    const lavori: Promise<unknown>[] = [];
    if (puoBanco) {
      lavori.push(api.giornataBanco(20).then((g) => (giornata = g)).catch(() => {}));
    }
    if (puoClienti) {
      lavori.push(
        api.scadenze(7, 8)
          .then((s) => {
            scadenze = [...s.certificati, ...s.abbonamenti, ...s.tesseramento]
              .filter((v) => v.giorni != null && v.giorni >= 0 && v.giorni <= 7)
              .sort((a, b) => (a.giorni ?? 0) - (b.giorni ?? 0));
          })
          .catch(() => {}),
      );
    }
    if (puoPagamenti) {
      lavori.push(
        api.incassi(oggi, oggi)
          .then((i) => (incassato = { totale: i.totale, pagamenti: i.pagamenti.length }))
          .catch(() => {}),
      );
    }
    if (puoApprovare) {
      lavori.push(
        api.richiesteDaGestire()
          .then((r) => {
            richieste = r.filter((x) => x.stato === 'IN_ATTESA_APPROVAZIONE' || (x.tipo === 'SOSTITUZIONE' && !x.collega));
          })
          .catch(() => {}),
      );
    }
    lavori.push(
      api.piano(oggi, oggi)
        .then((p) => {
          lezioniOggi = p.occorrenze
            .filter((o) => o.tipo === 'LEZIONE' && o.stato !== 'SALTATA' && o.stato !== 'CHIUSO' && o.stato !== 'ANNULLATO')
            .sort((a, b) => a.inizio.localeCompare(b.inizio));
        })
        .catch(() => {}),
    );
    await Promise.allSettled(lavori);
    caricamento = false;
  }

  onMount(() => {
    void carica();
  });

  function apriFermato(d: DaSistemare) {
    if (!d.persona) return;
    drawer = {
      personaId: d.persona.id,
      nome: `${d.persona.nome} ${d.persona.cognome}`,
      esito: {
        passaggioId: d.passaggioId,
        istante: d.istante,
        codice: d.codice,
        verso: 'ENTRATA',
        verde: false,
        persona: d.persona,
        statoBraccialetto: null,
        goldenPass: false,
        motivi: d.motivi,
        carnet: null,
      },
    };
  }

  function apriScadenza(v: VoceScadenza) {
    drawer = {
      personaId: v.personaId,
      nome: `${v.nome} ${v.cognome}`,
      esito: null,
    };
  }

  async function approvaRapida(r: Richiesta) {
    approvando = r.id;
    try {
      await api.approva(r.id);
      richieste = richieste.filter((x) => x.id !== r.id);
      toast.mostra(`Richiesta di ${r.richiedente.nome} approvata.`, { tono: 'ok' });
    } catch (e) {
      toast.mostra(messaggioErrore(e, 'Non riesco ad approvare la richiesta.'), { tono: 'avviso' });
    } finally {
      approvando = null;
    }
  }

  const iniziali = (nome: string, cognome = '') => {
    if (cognome) return `${nome[0] ?? ''}${cognome[0] ?? ''}`.toUpperCase();
    const parti = nome.trim().split(/\s+/);
    return `${parti[0]?.[0] ?? ''}${parti[1]?.[0] ?? ''}`.toUpperCase();
  };
  const capienzaPerc = (o: Occorrenza) => (o.posti && o.posti > 0 && o.iscritti != null ? Math.min(100, Math.round((o.iscritti / o.posti) * 100)) : 0);
  const capienzaPiena = (o: Occorrenza) => o.posti != null && o.iscritti != null && o.iscritti >= o.posti;
</script>

<section class="page">
  <BarraPagina titolo="Oggi in piscina">
    {#snippet azioni()}
      {#if puoBanco}<a class="btn btn-primary" href="#/tornello"><Icona nome="tornello" />Tornello</a>{/if}
      {#if puoClienti}<a class="btn btn-secondary" href="#/clienti?nuovo=1"><Icona nome="persona-piu" />Nuovo cliente</a>{/if}
    {/snippet}
  </BarraPagina>

  <p class="muted small nomargin saluto">Ciao {sessione.utente?.nome ?? ''} · {dataOggiTesto}</p>

  {#if caricamento}
    <Scheletro variante="tile" righe={4} etichetta="Carico il riepilogo di oggi…" />
    <Scheletro variante="righe" righe={4} etichetta="Carico le attività…" />
  {:else}
    <div class="riep">
      {#if giornata}
        <a class="tile" href="#/tornello">
          <span class="lbl">Entrati oggi</span>
          <span class="v">{giornata.conteggi.entrati}</span>
          <span class="n">{giornata.conteggi.dentro == null ? 'persone diverse' : `${giornata.conteggi.dentro} dentro ora`}</span>
        </a>
        <a class="tile" class:t-warn={giornata.daSistemare.length > 0} href="#/tornello">
          <span class="lbl">Da sistemare</span>
          <span class="v">{giornata.daSistemare.length}</span>
          <span class="n">{giornata.daSistemare.length ? 'fermati al tornello' : 'tutti in regola'}</span>
        </a>
      {/if}
      {#if incassato}
        <a class="tile" href="#/incassi">
          <span class="lbl">Incassato oggi</span>
          <span class="v">{euro(incassato.totale)}</span>
          <span class="n">{quanti(incassato.pagamenti, 'pagamento', 'pagamenti')}</span>
        </a>
      {/if}
      {#if puoClienti}
        <a class="tile" class:t-warn={scadenze.some((s) => s.giorni === 0)} href="#/scadenze">
          <span class="lbl">In scadenza (7 gg)</span>
          <span class="v">{scadenze.length}</span>
          <span class="n">certificati e abbonamenti</span>
        </a>
      {/if}
      {#if puoApprovare}
        <a class="tile" class:t-warn={richieste.length > 0} href="#/approva">
          <span class="lbl">Richieste staff</span>
          <span class="v">{richieste.length}</span>
          <span class="n">{richieste.length ? 'in attesa di risposta' : 'nessuna in coda'}</span>
        </a>
      {/if}
    </div>

    <div class="griglia-cockpit">
      <div class="col-princ">
        {#if giornata}
          <section class="card pann">
            <div class="pann-testa">
              <h2 class="titolo-card">Da sistemare adesso</h2>
              <a class="link-p" href="#/tornello">Apri tornello →</a>
            </div>
            {#if giornata.daSistemare.length}
              <ul class="lista-urgenze">
                {#each giornata.daSistemare.slice(0, 6) as d (d.passaggioId)}
                  <li>
                    <button type="button" class="riga-urgenza" onclick={() => apriFermato(d)} disabled={!d.persona}>
                      <Avatar iniziali={d.persona ? iniziali(d.persona.nome, d.persona.cognome) : '?'} misura={34} />
                      <span class="u-txt">
                        <b class="nome-2r">{d.persona ? `${d.persona.nome} ${d.persona.cognome}` : `Braccialetto ${d.codice}`}</b>
                        <span class="u-motivo">{motivoBreve(d.motivi)} · alle {oraDi(d.istante)}</span>
                      </span>
                      <span class="pill ferma">Apri</span>
                    </button>
                  </li>
                {/each}
              </ul>
            {:else}
              <StatoVuoto testo="Nessun cliente fermo al tornello." />
            {/if}
          </section>
        {/if}

        {#if puoApprovare}
          <section class="card pann">
            <div class="pann-testa">
              <h2 class="titolo-card">Richieste staff da gestire</h2>
              <a class="link-p" href="#/approva">Tutte le richieste →</a>
            </div>
            {#if richieste.length}
              <ul class="lista-urgenze">
                {#each richieste.slice(0, 5) as r (r.id)}
                  <li class="riga-richiesta">
                    <Avatar iniziali={iniziali(r.richiedente.nome)} misura={34} />
                    <span class="u-txt">
                      <b class="nome-2r">{r.richiedente.nome}</b>
                      <span class="muted small">{r.turno.postazione} · {dataAgenda(r.turno.data)} {r.turno.inizio.slice(0, 5)}–{r.turno.fine.slice(0, 5)}</span>
                    </span>
                    {#if r.stato === 'IN_ATTESA_APPROVAZIONE'}
                      <button type="button" class="btn btn-accent btn-sm" disabled={approvando === r.id} onclick={() => approvaRapida(r)}>
                        <Icona nome="check" />{approvando === r.id ? 'Approvo…' : 'Approva'}
                      </button>
                    {:else}
                      <a class="btn btn-secondary btn-sm" href="#/approva">Gestisci</a>
                    {/if}
                  </li>
                {/each}
              </ul>
            {:else}
              <StatoVuoto testo="Nessuna richiesta staff in attesa." />
            {/if}
          </section>
        {/if}

        {#if puoClienti && scadenze.length}
          <section class="card pann">
            <div class="pann-testa">
              <h2 class="titolo-card">In scadenza entro 7 giorni</h2>
              <a class="link-p" href="#/scadenze">Tutte le scadenze →</a>
            </div>
            <ul class="lista-urgenze">
              {#each scadenze.slice(0, 5) as v (v.riferimento + v.personaId)}
                <li>
                  <button type="button" class="riga-urgenza" onclick={() => apriScadenza(v)}>
                    <Avatar iniziali={iniziali(v.nome, v.cognome)} misura={34} />
                    <span class="u-txt">
                      <b class="nome-2r">{v.nome} {v.cognome}</b>
                      <span class="muted small">{v.descrizione}</span>
                    </span>
                    <span class="pill" class:warn={v.giorni === 0}>{v.giorni === 0 ? 'Oggi' : v.scadenza ? dataAgenda(v.scadenza) : ''}</span>
                  </button>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      </div>

      <aside class="col-lato">
        <section class="card pann">
          <div class="pann-testa">
            <h2 class="titolo-card">Lezioni di oggi</h2>
            <a class="link-p" href="#/piano">Piano vasca →</a>
          </div>
          {#if lezioniOggi.length}
            <ul class="lista-lezioni">
              {#each lezioniOggi.slice(0, 10) as o (o.chiave)}
                <li class="lez">
                  <div class="lez-top">
                    <span class="m lez-ora">{o.inizio.slice(0, 5)}</span>
                    <span class="lez-dot" style:background={o.colore ?? 'var(--cloro)'} aria-hidden="true"></span>
                    <b class="lez-nome">{o.titolo}</b>
                    {#if o.posti != null && o.iscritti != null}
                      <span class="m small" class:piena={capienzaPiena(o)}>{o.iscritti}/{o.posti}</span>
                    {/if}
                  </div>
                  {#if o.posti != null && o.posti > 0 && o.iscritti != null}
                    <div class="cap-barra" aria-hidden="true">
                      <i class:piena={capienzaPiena(o)} style:width={`${capienzaPerc(o)}%`}></i>
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
          {:else}
            <StatoVuoto testo="Nessuna lezione in programma oggi." />
          {/if}
        </section>
      </aside>
    </div>
  {/if}
</section>

{#if drawer}
  <QuickDrawerCliente
    personaId={drawer.personaId}
    nome={drawer.nome}
    esito={drawer.esito ?? null}
    turni={giornata?.turni[drawer.personaId] ?? []}
    chiudi={() => (drawer = null)}
  />
{/if}

<style>
  .saluto { text-transform: capitalize; }
  .griglia-cockpit { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(280px, 1fr); gap: var(--space-16); align-items: start; }
  @media (max-width: 900px) { .griglia-cockpit { grid-template-columns: minmax(0, 1fr); } }
  .col-princ, .col-lato { display: flex; flex-direction: column; gap: var(--space-16); min-width: 0; }
  .pann-testa { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); }
  .link-p { font-size: var(--text-sm); font-weight: 600; color: var(--cloro); text-decoration: none; white-space: nowrap; }
  .link-p:hover { text-decoration: underline; }

  .lista-urgenze, .lista-lezioni { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .lista-urgenze > li { border-top: 1px solid var(--line-soft); }
  .lista-urgenze > li:first-child { border-top: none; }
  .riga-urgenza {
    display: flex; align-items: center; gap: var(--space-12); width: 100%; min-height: 54px;
    padding: var(--space-8) var(--space-4); border: none; background: transparent;
    color: var(--ink); text-align: left; cursor: pointer; border-radius: var(--radius-sm);
  }
  .riga-urgenza:hover:not(:disabled) { background: var(--carta); }
  .riga-urgenza:disabled { cursor: default; opacity: 0.7; }
  .riga-richiesta { display: flex; align-items: center; gap: var(--space-12); padding: var(--space-10) var(--space-4); }
  .u-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; line-height: 1.3; }
  .u-motivo { font-size: var(--text-xs); color: var(--ferma); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .lez { display: flex; flex-direction: column; gap: var(--space-6); padding: var(--space-10) 0; border-top: 1px solid var(--line-soft); }
  .lez:first-child { border-top: none; padding-top: 0; }
  .lez-top { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .lez-ora { font-size: var(--text-xs); color: var(--muted); flex-shrink: 0; }
  .lez-dot { width: 10px; height: 10px; border-radius: 3px; flex-shrink: 0; }
  .lez-nome { flex: 1; min-width: 0; font-size: var(--text-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .piena { color: var(--warn); font-weight: 700; }
  .cap-barra { height: 6px; border-radius: var(--radius-pill); background: var(--surface-sunken); overflow: hidden; }
  .cap-barra i { display: block; height: 100%; border-radius: var(--radius-pill); background: var(--cloro); }
  .cap-barra i.piena { background: var(--warn); }
</style>
