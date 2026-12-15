<script lang="ts">
  import { onMount } from 'svelte';
  import QRCode from 'qrcode';
  import Azione from '../components/Azione.svelte';
  import BarraSalva from '../components/BarraSalva.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Icona from '../components/Icona.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import ModuloFoglio from '../components/ModuloFoglio.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import {
    api, messaggioErrore,
    type ConsultazioneScheda, type DispositivoConCodice, type DispositivoRegistrato, type Impianto, type ImpostazioniSicurezza,
  } from '../lib/api';
  import { dataOra } from '../lib/date';
  import {
    contaModificheSicurezza, etichettaStatoDispositivo, filtraDispositivi, formattaCodiceAbbinamento, urlAbbinamento,
    type FiltroStatoDispositivo,
  } from '../lib/dispositiviRegistrati';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Impostazioni › Sistema › Dispositivi registrati (ADR 0036, Variante B).
   * - Card «Regole di sicurezza» salvata con BarraSalva (vincolo scheda completa + tempo in ore 1–24 per abbinare).
   * - Elenco a sinistra (ricerca, filtro a 3 opzioni, riga tratteggiata «Aggiungi un dispositivo…») + pannello dettaglio
   *   a destra (sul telefono si apre in un Foglio) con azioni a due tocchi e ultime consultazioni del dispositivo.
   * - Foglio «Tutte le consultazioni» per consultare lo storico globale, compresi i dispositivi già eliminati.
   */
  let dispositivi = $state<DispositivoRegistrato[]>([]);
  let impianti = $state<Impianto[]>([]);
  let salvate = $state<ImpostazioniSicurezza>({ richiediDispositivoSchedaCompleta: false, durataCodiceOre: 1, bloccoInattivitaMinuti: 10 });
  let bozza = $state<ImpostazioniSicurezza>({ richiediDispositivoSchedaCompleta: false, durataCodiceOre: 1, bloccoInattivitaMinuti: 10 });
  let oreTesto = $state<string | number | null>('1');
  let bloccoTesto = $state<string | number | null>('10');

  let cerca = $state('');
  let filtro = $state<FiltroStatoDispositivo>('TUTTI');
  let selezionatoId = $state<string | null>(null);
  let dettaglioMobile = $state(false);

  let consultazioniDisp = $state<ConsultazioneScheda[]>([]);
  let caricoConsultazioni = $state(false);
  let tutteConsultazioni = $state<ConsultazioneScheda[] | null>(null);

  let carico = $state(true);
  let messaggio = $state<{ testo: string; tipo: 'ok' | 'err' } | null>(null);
  let armato = $state<{ id: string; tipo: 'revoca' | 'elimina' | 'rigenera' } | null>(null);

  // Foglio creazione / modifica
  let modulo = $state<{ id: string | null; nome: string; postazione: string; impiantoId: string } | null>(null);
  // Foglio codice monouso + QR (mostrato una sola volta dopo creazione o rigenerazione)
  let codiceCreato = $state<DispositivoConCodice | null>(null);
  let qrUrl = $state('');
  let copiato = $state(false);

  const filtrati = $derived(filtraDispositivi(dispositivi, cerca, filtro));
  const selezionato = $derived(
    filtrati.find((d) => d.id === selezionatoId) ?? dispositivi.find((d) => d.id === selezionatoId) ?? filtrati[0] ?? null,
  );
  const oreTestoStr = $derived(oreTesto == null ? '' : String(oreTesto).trim());
  const oreNumero = $derived(Number(oreTestoStr));
  const oreValide = $derived(oreTestoStr !== '' && Number.isInteger(oreNumero) && oreNumero >= 1 && oreNumero <= 24);
  const bloccoTestoStr = $derived(bloccoTesto == null ? '' : String(bloccoTesto).trim());
  const bloccoNumero = $derived(Number(bloccoTestoStr));
  const bloccoValido = $derived(bloccoTestoStr !== '' && Number.isInteger(bloccoNumero) && bloccoNumero >= 0 && bloccoNumero <= 60);
  const regoleValide = $derived(oreValide && bloccoValido);
  const bozzaEffettiva = $derived<ImpostazioniSicurezza>({
    richiediDispositivoSchedaCompleta: bozza.richiediDispositivoSchedaCompleta,
    durataCodiceOre: oreValide ? oreNumero : bozza.durataCodiceOre,
    bloccoInattivitaMinuti: bloccoValido ? bloccoNumero : (bozza.bloccoInattivitaMinuti ?? 10),
  });
  const modifiche = $derived(
    regoleValide
      ? contaModificheSicurezza(salvate, bozzaEffettiva)
      : (oreTestoStr !== String(salvate.durataCodiceOre) || bloccoTestoStr !== String(salvate.bloccoInattivitaMinuti ?? 10) ? 1 : 0),
  );

  onMount(async () => {
    await caricaTutto();
  });

  async function caricaTutto() {
    carico = true;
    try {
      const [lista, imp, impList] = await Promise.all([
        api.dispositiviRegistrati(),
        api.impostazioniSicurezza(),
        api.impianti().catch(() => [] as Impianto[]),
      ]);
      dispositivi = lista;
      const impNorm: ImpostazioniSicurezza = { ...imp, bloccoInattivitaMinuti: imp.bloccoInattivitaMinuti ?? 10 };
      salvate = impNorm;
      bozza = { ...impNorm };
      oreTesto = String(impNorm.durataCodiceOre);
      bloccoTesto = String(impNorm.bloccoInattivitaMinuti ?? 10);
      impianti = impList;
      if (!selezionatoId && lista.length) selezionatoId = lista[0].id;
    } catch (e) {
      messaggio = { testo: messaggioErrore(e), tipo: 'err' };
    } finally {
      carico = false;
    }
  }

  $effect(() => {
    const id = selezionato?.id ?? null;
    if (!id) {
      consultazioniDisp = [];
      return;
    }
    caricoConsultazioni = true;
    api.consultazioniSchede({ dispositivoId: id, limite: 15 })
      .then((r) => {
        if (selezionato?.id === id) consultazioniDisp = r;
      })
      .catch(() => {
        if (selezionato?.id === id) consultazioniDisp = [];
      })
      .finally(() => {
        if (selezionato?.id === id) caricoConsultazioni = false;
      });
  });

  $effect(() => {
    const c = codiceCreato;
    copiato = false;
    if (!c) {
      qrUrl = '';
      return;
    }
    const origine = typeof location !== 'undefined' ? `${location.origin}${location.pathname}` : '';
    const link = urlAbbinamento(c.codice, origine);
    QRCode.toDataURL(link, { width: 200, margin: 1 })
      .then((u) => {
        if (codiceCreato === c) qrUrl = u;
      })
      .catch(() => {
        qrUrl = '';
      });
  });

  function scegli(d: DispositivoRegistrato) {
    selezionatoId = d.id;
    armato = null;
    if (!schermo.larga) dettaglioMobile = true;
  }

  function apriNuovo() {
    armato = null;
    modulo = { id: null, nome: '', postazione: '', impiantoId: '' };
  }

  function apriModifica(d: DispositivoRegistrato) {
    armato = null;
    modulo = { id: d.id, nome: d.nome, postazione: d.postazione ?? '', impiantoId: d.impiantoId ?? '' };
  }

  async function salvaModulo() {
    if (!modulo) return;
    const payload = {
      nome: modulo.nome.trim(),
      postazione: modulo.postazione.trim() || null,
      impiantoId: modulo.impiantoId || null,
    };
    if (modulo.id) {
      const agg = await api.modificaDispositivoRegistrato(modulo.id, payload);
      dispositivi = dispositivi.map((d) => (d.id === agg.id ? agg : d));
      messaggio = { testo: `Dispositivo «${agg.nome}» aggiornato.`, tipo: 'ok' };
    } else {
      const res = await api.creaDispositivoRegistrato(payload);
      dispositivi = [res.dispositivo, ...dispositivi];
      selezionatoId = res.dispositivo.id;
      codiceCreato = res;
      messaggio = { testo: `Dispositivo «${res.dispositivo.nome}» creato: mostra il codice per abbinarlo.`, tipo: 'ok' };
    }
  }

  async function confermaRevoca(d: DispositivoRegistrato) {
    armato = null;
    try {
      const agg = await api.revocaDispositivoRegistrato(d.id);
      dispositivi = dispositivi.map((x) => (x.id === agg.id ? agg : x));
      if (d.eQuestoDispositivo) await sessione.aggiorna();
      messaggio = { testo: `Dispositivo «${agg.nome}» revocato: non può più aprire schede.`, tipo: 'ok' };
    } catch (e) {
      messaggio = { testo: messaggioErrore(e), tipo: 'err' };
    }
  }

  async function confermaRigenera(d: DispositivoRegistrato) {
    armato = null;
    try {
      const res = await api.rigeneraCodiceDispositivo(d.id);
      dispositivi = dispositivi.map((x) => (x.id === res.dispositivo.id ? res.dispositivo : x));
      codiceCreato = res;
      messaggio = { testo: `Nuovo codice pronto per «${res.dispositivo.nome}».`, tipo: 'ok' };
    } catch (e) {
      messaggio = { testo: messaggioErrore(e), tipo: 'err' };
    }
  }

  async function confermaElimina(d: DispositivoRegistrato) {
    armato = null;
    try {
      await api.eliminaDispositivoRegistrato(d.id);
      dispositivi = dispositivi.filter((x) => x.id !== d.id);
      if (selezionatoId === d.id) {
        selezionatoId = dispositivi[0]?.id ?? null;
        dettaglioMobile = false;
      }
      if (d.eQuestoDispositivo) await sessione.aggiorna();
      messaggio = { testo: `Dispositivo «${d.nome}» eliminato: le consultazioni passate conservano il nome.`, tipo: 'ok' };
    } catch (e) {
      messaggio = { testo: messaggioErrore(e), tipo: 'err' };
    }
  }

  async function salvaImpostazioni() {
    if (!regoleValide) return;
    try {
      const res = await api.salvaImpostazioniSicurezza(bozzaEffettiva);
      const resNorm: ImpostazioniSicurezza = { ...res, bloccoInattivitaMinuti: res.bloccoInattivitaMinuti ?? 10 };
      salvate = resNorm;
      bozza = { ...resNorm };
      oreTesto = String(resNorm.durataCodiceOre);
      bloccoTesto = String(resNorm.bloccoInattivitaMinuti ?? 10);
      await sessione.aggiorna();
      messaggio = { testo: 'Regole di sicurezza salvate.', tipo: 'ok' };
    } catch (e) {
      messaggio = { testo: messaggioErrore(e), tipo: 'err' };
    }
  }

  function annullaImpostazioni() {
    bozza = { ...salvate };
    oreTesto = String(salvate.durataCodiceOre);
    bloccoTesto = String(salvate.bloccoInattivitaMinuti ?? 10);
  }

  async function apriTutteConsultazioni() {
    try {
      tutteConsultazioni = await api.consultazioniSchede({ limite: 100 });
    } catch (e) {
      messaggio = { testo: messaggioErrore(e), tipo: 'err' };
    }
  }

  async function copiaCodice(codice: string) {
    try {
      await navigator.clipboard?.writeText(formattaCodiceAbbinamento(codice));
      copiato = true;
    } catch {
      copiato = false;
    }
  }

  const classeStato = (stato: DispositivoRegistrato['stato']) =>
    stato === 'ATTIVO' ? 'passa' : stato === 'IN_ATTESA' ? 'warn' : 'spento';
</script>

{#snippet dettaglioContenuto(d: DispositivoRegistrato)}
  <div class="dett-testa">
    <div class="grow minw">
      <div class="dett-riga-nome">
        <h3 class="dett-nome">{d.nome}</h3>
        <span class={`pill ${classeStato(d.stato)}`}>{etichettaStatoDispositivo(d.stato)}</span>
      </div>
      <p class="muted small nomargin">
        {d.postazione ?? 'Nessuna postazione'} · {d.impiantoNome ?? 'Tutta la società'}
        {#if d.eQuestoDispositivo} · <strong>Questo dispositivo</strong>{/if}
      </p>
    </div>
    <Azione icona="matita" etichetta={`Modifica ${d.nome}`} onclick={() => apriModifica(d)} />
  </div>

  <dl class="fatti">
    <div><dt class="lbl">Creato</dt><dd class="mono small">{dataOra(d.creatoIl)}</dd></div>
    {#if d.abbinatoIl}<div><dt class="lbl">Abbinato</dt><dd class="mono small">{dataOra(d.abbinatoIl)}</dd></div>{/if}
    {#if d.ultimoUsoIl}<div><dt class="lbl">Ultimo uso</dt><dd class="mono small">{dataOra(d.ultimoUsoIl)}</dd></div>{/if}
    {#if d.stato === 'IN_ATTESA' && d.codiceScadeIl}<div><dt class="lbl">Scadenza codice</dt><dd class="mono small">{dataOra(d.codiceScadeIl)}</dd></div>{/if}
    {#if d.revocatoIl}<div><dt class="lbl">Revocato</dt><dd class="mono small">{dataOra(d.revocatoIl)}{#if d.motivoRevoca} · {d.motivoRevoca}{/if}</dd></div>{/if}
  </dl>

  <div class="azioni-dett">
    {#if d.stato !== 'ATTIVO'}
      {#if armato?.id === d.id && armato.tipo === 'rigenera'}
        <button type="button" class="btn btn-sm btn-conferma-cloro" onclick={() => confermaRigenera(d)}>Nuovo codice?</button>
      {:else}
        <button type="button" class="btn btn-secondary btn-sm" onclick={() => (armato = { id: d.id, tipo: 'rigenera' })}><Icona nome="qr" />Nuovo codice</button>
      {/if}
    {/if}
    {#if d.stato === 'ATTIVO'}
      {#if armato?.id === d.id && armato.tipo === 'revoca'}
        <button type="button" class="btn btn-sm btn-conferma-danger" onclick={() => confermaRevoca(d)}>Revoca?</button>
      {:else}
        <button type="button" class="btn btn-secondary btn-sm" onclick={() => (armato = { id: d.id, tipo: 'revoca' })}><Icona nome="revoca" />Revoca</button>
      {/if}
    {/if}
    <Azione icona="cestino" tono="danger" conferma="Elimina?" etichetta={`Elimina ${d.nome}`} onclick={() => confermaElimina(d)} />
  </div>

  <div class="cons-box">
    <div class="lbl">Ultime consultazioni da qui</div>
    {#if caricoConsultazioni}
      <StatoVuoto testo="Carico le consultazioni…" />
    {:else if consultazioniDisp.length === 0}
      <StatoVuoto testo="Nessuna consultazione registrata da questo dispositivo." />
    {:else}
      <ul class="cons-elenco">
        {#each consultazioniDisp as c (c.id)}
          <li class="cons-riga">
            <span class="grow minw">
              <b>{c.personaNome}</b>
              <span class="muted small blocco">{c.consultataDaNome}</span>
            </span>
            <span class="cons-dx">
              <span class={`pill ${c.livello === 'ESSENZIALE' ? 'cloro' : 'spento'}`}>{c.livello === 'ESSENZIALE' ? 'Essenziale' : 'Completa'}</span>
              <span class="mono small muted">{dataOra(c.istante)}</span>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/snippet}

<div class="pagina-disp">
  {#if messaggio}
    <MessaggioBlocco testo={messaggio.testo} tipo={messaggio.tipo} chiave={messaggio} />
  {/if}

  <section class="card sez" id="imp-regole-dispositivi" aria-labelledby="tit-regole-disp">
    <div class="sez-t">
      <h2 id="tit-regole-disp" class="grow">Regole di sicurezza</h2>
      <Fumetto tema="le regole dei dispositivi">
        Ogni vincolo è facoltativo. Anche quando richiedi un dispositivo registrato per la scheda completa, gli amministratori e chi gestisce i dispositivi possono sempre accedere da qualsiasi computer.
      </Fumetto>
    </div>
    <div class="sez-c">
      <label class="riga-imp">
        <span class="testo-imp">
          <b>Scheda completa solo su dispositivi registrati</b>
          <span class="t muted">Spento di base: la segreteria accede anche fuori sede</span>
        </span>
        <span class="ctl">
          <input
            type="checkbox"
            class="switch tap44"
            aria-label="Scheda completa solo su dispositivi registrati"
            bind:checked={bozza.richiediDispositivoSchedaCompleta}
          />
        </span>
      </label>

      <div class="riga-imp">
        <span class="testo-imp">
          <span class="nome-con-i">
            <b>Tempo per abbinare il dispositivo</b>
            <Fumetto tema="il tempo per abbinare">
              È il tempo entro cui digitare o inquadrare il codice sul tablet o PC. Una volta abbinato, il dispositivo resta registrato fino a revoca manuale.
            </Fumetto>
          </span>
          <span class="t muted">Tra 1 e 24 ore (poi resta attivo fino a revoca)</span>
        </span>
        <span class="ctl ctl-ore">
          <input
            type="number"
            min="1"
            max="24"
            step="1"
            class="inp mono inp-ore"
            aria-label="Tempo per abbinare il dispositivo in ore"
            aria-invalid={!oreValide}
            bind:value={oreTesto}
          />
          <span class="unita">ore</span>
        </span>
      </div>

      <div class="riga-imp">
        <span class="testo-imp">
          <span class="nome-con-i">
            <b>Blocco automatico per inattività</b>
            <Fumetto tema="il blocco per inattività">
              Sui dispositivi registrati chiude la sessione dell'operatore dopo questi minuti senza attività e mostra subito il cambio operatore con PIN. Imposta 0 per tenerlo spento.
            </Fumetto>
          </span>
          <span class="t muted">Tra 0 e 60 minuti (0 = spento · solo sui dispositivi registrati)</span>
        </span>
        <span class="ctl ctl-ore">
          <input
            type="number"
            min="0"
            max="60"
            step="1"
            class="inp mono inp-ore"
            aria-label="Blocco automatico per inattività in minuti"
            aria-invalid={!bloccoValido}
            bind:value={bloccoTesto}
          />
          <span class="unita">minuti</span>
        </span>
      </div>
    </div>
  </section>

  <section class="blocco-elenco" id="imp-dispositivi" aria-labelledby="tit-elenco-disp">
    <div class="barra-azioni">
      <div class="filtri">
        <input
          type="search"
          class="inp cerca-inp"
          placeholder="Cerca dispositivo o postazione…"
          aria-label="Cerca dispositivo"
          bind:value={cerca}
        />
        <div class="seg" role="group" aria-label="Filtra per stato">
          <button type="button" class:on={filtro === 'TUTTI'} onclick={() => (filtro = 'TUTTI')}>Tutti</button>
          <button type="button" class:on={filtro === 'ATTIVI'} onclick={() => (filtro = 'ATTIVI')}>Attivi</button>
          <button type="button" class:on={filtro === 'REVOCATI'} onclick={() => (filtro = 'REVOCATI')}>Revocati</button>
        </div>
      </div>
      <div class="dx-azioni">
        <button type="button" class="btn btn-secondary btn-sm" onclick={apriTutteConsultazioni}>
          <Icona nome="storico" />Consultazioni
        </button>
        <button type="button" class="btn btn-primary" onclick={apriNuovo}>
          <Icona nome="piu" />Nuovo dispositivo…
        </button>
      </div>
    </div>

    <div class="colonne-disp" class:due={schermo.larga}>
      <div class="card sez">
        <div class="sez-t">
          <h2 id="tit-elenco-disp" class="grow">Dispositivi</h2>
          <span class="mono small">{filtrati.length}</span>
        </div>
        <div class="sez-c lista-c">
          {#if carico}
            <StatoVuoto testo="Carico i dispositivi…" />
          {:else if filtrati.length === 0}
            <StatoVuoto testo={dispositivi.length === 0 ? 'Nessun dispositivo registrato.' : 'Nessun dispositivo trovato con questo filtro.'} />
          {:else}
            <ul class="disp-lista">
              {#each filtrati as d (d.id)}
                <li>
                  <button
                    type="button"
                    class="disp-voce"
                    class:scelto={selezionato?.id === d.id}
                    class:spenta={d.stato === 'REVOCATO'}
                    onclick={() => scegli(d)}
                  >
                    <span class="grow minw sx-txt">
                      <span class="riga-top">
                        <b>{d.nome}</b>
                        {#if d.eQuestoDispositivo}<span class="pill cloro">Questo</span>{/if}
                      </span>
                      <span class="muted small tronca">{d.postazione ?? 'Senza postazione'} · {d.impiantoNome ?? 'Tutta la società'}</span>
                    </span>
                    <span class={`pill ${classeStato(d.stato)}`}>{etichettaStatoDispositivo(d.stato)}</span>
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
          <button type="button" class="aggiungi-riga" onclick={apriNuovo}>
            <Icona nome="piu" />Aggiungi un dispositivo…
          </button>
        </div>
      </div>

      {#if schermo.larga}
        <aside class="card pann-dett" aria-label="Dettaglio dispositivo">
          {#if selezionato}
            {@render dettaglioContenuto(selezionato)}
          {:else}
            <StatoVuoto testo="Scegli un dispositivo per vederne i dettagli e le consultazioni." />
          {/if}
        </aside>
      {/if}
    </div>
  </section>
</div>

<BarraSalva {modifiche} valida={regoleValide} onannulla={annullaImpostazioni} onsalva={salvaImpostazioni} />

{#if !schermo.larga && dettaglioMobile && selezionato}
  <Foglio titolo={selezionato.nome} chiudi={() => (dettaglioMobile = false)}>
    {@render dettaglioContenuto(selezionato)}
  </Foglio>
{/if}

{#if modulo}
  <Foglio titolo={modulo.id ? 'Modifica dispositivo' : 'Nuovo dispositivo'} chiudi={() => (modulo = null)}>
    <ModuloFoglio
      primario={modulo.id ? 'Salva il dispositivo' : 'Crea e mostra il codice'}
      disabilitato={!modulo.nome.trim()}
      chiudi={() => (modulo = null)}
      onsalva={salvaModulo}
    >
      <label class="campo">
        <span class="lbl">Nome del dispositivo</span>
        <input type="text" class="inp" maxlength="120" placeholder="Es. Tablet atrio tornelli" bind:value={modulo.nome} required />
      </label>
      <label class="campo">
        <span class="lbl">Postazione (facoltativa)</span>
        <input type="text" class="inp" maxlength="160" placeholder="Es. Atrio · tornello ingresso" bind:value={modulo.postazione} />
      </label>
      <label class="campo">
        <span class="lbl">Impianto</span>
        <select class="inp" bind:value={modulo.impiantoId}>
          <option value="">Tutta la società</option>
          {#each impianti as imp (imp.id)}
            <option value={imp.id}>{imp.nome}</option>
          {/each}
        </select>
      </label>
    </ModuloFoglio>
  </Foglio>
{/if}

{#if codiceCreato}
  <Foglio titolo="Codice di abbinamento" chiudi={() => (codiceCreato = null)}>
    <div class="codice-wrap">
      <p class="avviso-codice">
        Mostrato una sola volta per <strong>{codiceCreato.dispositivo.nome}</strong> · valido fino a <span class="mono">{dataOra(codiceCreato.scadeIl)}</span>.
      </p>
      <div class="box-codice">
        <div class="mono codice-grande" data-testid="codice-abbinamento">{codiceCreato.codice}</div>
        {#if qrUrl}
          <img src={qrUrl} alt={`Codice QR per abbinare ${codiceCreato.dispositivo.nome}`} class="qr-img" width="180" height="180" />
        {/if}
        <p class="muted small nomargin">Inquadra dal dispositivo o inserisci il codice in «Il mio account». Una volta abbinato resta attivo fino a revoca.</p>
      </div>
      <div class="azioni-codice">
        <button type="button" class="btn btn-secondary" onclick={() => copiaCodice(codiceCreato!.codice)}>
          <Icona nome="copia" />{copiato ? 'Copiato' : 'Copia il codice'}
        </button>
        <button type="button" class="btn btn-accent grow" onclick={() => (codiceCreato = null)}>Ho finito</button>
      </div>
    </div>
  </Foglio>
{/if}

{#if tutteConsultazioni !== null}
  <Foglio titolo="Tutte le consultazioni" chiudi={() => (tutteConsultazioni = null)}>
    {#if tutteConsultazioni.length === 0}
      <StatoVuoto testo="Nessuna consultazione registrata." />
    {:else}
      <ul class="cons-elenco">
        {#each tutteConsultazioni as c (c.id)}
          <li class="cons-riga">
            <span class="grow minw">
              <b>{c.personaNome}</b>
              <span class="muted small blocco">{c.consultataDaNome} · {c.dispositivoNome ?? 'Dispositivo personale'}</span>
            </span>
            <span class="cons-dx">
              <span class={`pill ${c.livello === 'ESSENZIALE' ? 'cloro' : 'spento'}`}>{c.livello === 'ESSENZIALE' ? 'Essenziale' : 'Completa'}</span>
              <span class="mono small muted">{dataOra(c.istante)}</span>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </Foglio>
{/if}

<style>
  .pagina-disp { display: flex; flex-direction: column; gap: var(--space-16); }
  .blocco-elenco { display: flex; flex-direction: column; gap: var(--space-12); }
  .barra-azioni { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-10); }
  .filtri { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8); flex: 1; min-width: 240px; }
  .cerca-inp { flex: 1; min-width: 180px; max-width: 320px; }
  .dx-azioni { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .colonne-disp { display: flex; flex-direction: column; gap: var(--space-16); }
  .colonne-disp.due { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(300px, 0.85fr); align-items: start; }
  .lista-c { display: flex; flex-direction: column; gap: var(--space-10); }
  .disp-lista { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .disp-voce {
    width: 100%; display: flex; align-items: center; justify-content: space-between; gap: var(--space-10);
    padding: var(--space-12); border: none; border-top: 1px solid var(--line-soft); border-radius: var(--radius-sm);
    background: transparent; color: var(--ink); text-align: left; cursor: pointer;
  }
  .disp-lista li:first-child .disp-voce { border-top: none; }
  .disp-voce:hover { background: var(--carta); }
  .disp-voce.scelto { background: var(--cloro-soft); }
  .disp-voce.spenta { opacity: 0.65; }
  .sx-txt { display: flex; flex-direction: column; gap: var(--space-2); }
  .riga-top { display: flex; align-items: center; gap: var(--space-6); flex-wrap: wrap; }
  .tronca { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .minw { min-width: 0; }
  .pann-dett { padding: var(--space-16); display: flex; flex-direction: column; gap: var(--space-14); position: sticky; top: var(--space-16); }
  .dett-testa { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-10); }
  .dett-riga-nome { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .dett-nome { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: var(--text-xl); }
  .fatti { margin: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: var(--space-10); padding: var(--space-12); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .fatti dt, .fatti dd { margin: 0; }
  .azioni-dett { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .btn-conferma-danger { background: var(--ferma-bg); color: var(--ferma-fg); border: 1px solid var(--danger); font-weight: 700; }
  .btn-conferma-cloro { background: var(--cloro-soft); color: var(--cloro-ink); border: 1px solid var(--cloro); font-weight: 700; }
  .cons-box { display: flex; flex-direction: column; gap: var(--space-8); padding-top: var(--space-10); border-top: 1px solid var(--line-soft); }
  .cons-elenco { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .cons-riga { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); }
  .cons-riga:first-child { border-top: none; }
  .cons-dx { display: flex; flex-direction: column; align-items: flex-end; gap: var(--space-2); flex-shrink: 0; }
  .blocco { display: block; }
  .nome-con-i { display: inline-flex; align-items: center; gap: var(--space-4); }
  .ctl-ore { display: inline-flex; align-items: center; gap: var(--space-6); }
  .inp-ore { width: 72px; text-align: center; }
  .campo { display: flex; flex-direction: column; gap: var(--space-6); }
  .codice-wrap { display: flex; flex-direction: column; gap: var(--space-14); }
  .avviso-codice { margin: 0; padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn); font-size: var(--text-sm); }
  .box-codice { display: flex; flex-direction: column; align-items: center; gap: var(--space-12); padding: var(--space-16); border-radius: var(--radius-lg); background: var(--surface-sunken); text-align: center; }
  .codice-grande { font-size: var(--text-2xl); font-weight: 700; letter-spacing: 0.12em; }
  .qr-img { border-radius: var(--radius-sm); background: var(--surface); padding: var(--space-6); border: 1px solid var(--line); }
  .azioni-codice { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
</style>
