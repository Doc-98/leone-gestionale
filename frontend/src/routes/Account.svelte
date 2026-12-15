<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import Icona from '../components/Icona.svelte';
  import Azione from '../components/Azione.svelte';
  import Avatar from '../components/Avatar.svelte';
  import ElencoModificabile from '../components/ElencoModificabile.svelte';
  import Foglio from '../components/Foglio.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import MenuAltro from '../components/MenuAltro.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import { api, ErroreApi, messaggioErrore, type Account, type PaginaRuoli, type PasswordTemporanea } from '../lib/api';
  import { accessoBreve, riassuntoAccount } from '../lib/account';
  import { righeBlocco } from '../lib/blocco';
  import { dataBreve, dataDi, oraDi } from '../lib/date';
  import type { VoceMenu } from '../lib/menu';
  import { schermo } from '../lib/schermo.svelte';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Gli account dello staff: si creano con una password temporanea (mostrata nel foglio finché non la si è copiata, da
   * cambiare al primo accesso), si disattivano (l'accesso si chiude subito), si reimposta la password. Gli account non si
   * eliminano: sono identità. Le azioni di una riga stanno nel menu «⋯». Da 1024 px un elenco con le colonne; sotto, un
   * elenco compatto e, al tocco, il dettaglio dell'account con i suoi ruoli. I ruoli si creano in «Ruoli».
   */
  let { nuovo: richiesta = 0 }: { nuovo?: number } = $props();
  type FoglioAperto = { tipo: 'nuovo' } | { tipo: 'password'; a: Account } | { tipo: 'azzera-pin'; a: Account } | { tipo: 'ruolo'; a: Account };
  type RigaRuolo = { id: string; codice: string; nome: string; impiantoId: string | null };

  let elenco = $state<Account[]>([]);
  let ruoli = $state<PaginaRuoli | null>(null);
  let errore = $state('');
  let caricato = $state(false);
  let messaggio = $state('');
  let temporanea = $state<(PasswordTemporanea & { chi: string }) | null>(null);
  let bozza = $state({ nome: '', cognome: '', email: '', ruolo: 'STAFF', impiantoId: '' });
  let ruoloDato = $state({ ruolo: '', impiantoId: '' });
  let foglio = $state<FoglioAperto | null>(null);
  let erroreFoglio = $state('');
  let copiata = $state(false);
  let inCorso = $state(false);
  let cerca = $state('');
  let filtroRuolo = $state('');
  let mostraDisattivati = $state(false);
  let scelto = $state<string | null>(null);
  const adesso = new Date();

  const daRuoli = $derived(sessione.puo('RUOLI'));
  const io = $derived(sessione.utente?.accountId);

  async function carica() {
    try {
      const [e, r] = await Promise.all([api.account(), daRuoli ? api.ruoli() : Promise.resolve(null)]);
      ruoli = r;
      elenco = e;
    } catch (e) {
      errore = messaggioErrore(e);
    } finally {
      caricato = true;
    }
  }
  carica();
  let ultima = 0;
  $effect(() => {
    if (richiesta > ultima) {
      ultima = richiesta;
      apriNuovo();
    }
  });

  const nomeCompleto = (a: Account) => `${a.nome} ${a.cognome}`;
  const nomiRuoli = $derived.by(() => new Map((ruoli?.ruoli ?? []).map((r) => [r.codice, r.nome])));
  const nomiImpianti = $derived.by(() => new Map((ruoli?.impianti ?? []).map((i) => [i.id, i.nome])));
  const ruoliPerAccount = $derived.by(() => {
    const m = new Map<string, RigaRuolo[]>();
    for (const r of ruoli?.ruoli ?? []) {
      for (const p of r.persone) {
        const voce: RigaRuolo = { id: p.assegnazioneId, codice: r.codice, nome: r.nome, impiantoId: p.impiantoId };
        const lista = m.get(p.accountId);
        if (lista) lista.push(voce);
        else m.set(p.accountId, [voce]);
      }
    }
    return m;
  });
  const nomeRuolo = (c: string) => nomiRuoli.get(c) ?? c.charAt(0) + c.slice(1).toLowerCase().replaceAll('_', ' ');
  const nomeImpianto = (id: string | null) => (id ? nomiImpianti.get(id) ?? 'un impianto' : null);
  const ruoliPresenti = $derived.by(() => {
    const codici = new Set<string>();
    for (const a of elenco) for (const r of a.ruoli) codici.add(r.ruolo);
    return [...codici].map((codice) => ({ codice, nome: nomeRuolo(codice) })).sort((a, b) => a.nome.localeCompare(b.nome));
  });
  const visibili = $derived(elenco.filter((a) => (mostraDisattivati || a.attivo)
    && (!filtroRuolo || a.ruoli.some((r) => r.ruolo === filtroRuolo))
    && (!cerca.trim() || `${a.nome} ${a.cognome} ${a.email}`.toLowerCase().includes(cerca.trim().toLowerCase()))));
  const dettaglio = $derived(!schermo.larga && scelto ? elenco.find((a) => a.id === scelto) ?? null : null);
  const iniziali = (a: Account) => (a.nome[0] ?? '') + (a.cognome[0] ?? '');
  const etichettaRuolo = (r: { ruolo: string; impiantoId: string | null }) => nomeRuolo(r.ruolo) + (nomeImpianto(r.impiantoId) ? ` · ${nomeImpianto(r.impiantoId)}` : '');

  /** I ruoli di un account come righe da togliere (servono gli id delle assegnazioni, che dà la pagina dei ruoli). */
  const righeRuoli = (a: Account): RigaRuolo[] => ruoliPerAccount.get(a.id) ?? [];

  async function esegui(azione: () => Promise<unknown>, fatto: string) {
    errore = '';
    messaggio = '';
    try {
      await azione();
      await carica();
      messaggio = fatto;
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }

  // ── Fogli ─────────────────────────────────────────────────────────────
  function apriNuovo() {
    bozza = { nome: '', cognome: '', email: '', ruolo: 'STAFF', impiantoId: '' };
    azzera();
    foglio = { tipo: 'nuovo' };
  }
  function apriPassword(a: Account) {
    azzera();
    foglio = { tipo: 'password', a };
  }
  function apriAzzeraPin(a: Account) {
    azzera();
    foglio = { tipo: 'azzera-pin', a };
  }
  function apriRuolo(a: Account) {
    ruoloDato = { ruolo: ruoli?.ruoli.find((r) => r.codice === 'STAFF')?.codice ?? ruoli?.ruoli[0]?.codice ?? '', impiantoId: '' };
    azzera();
    foglio = { tipo: 'ruolo', a };
  }
  function azzera() {
    temporanea = null;
    copiata = false;
    erroreFoglio = '';
    inCorso = false;
  }
  const chiudi = () => {
    foglio = null;
    temporanea = null;
  };

  async function crea(e: SubmitEvent) {
    e.preventDefault();
    if (inCorso) return;
    inCorso = true;
    erroreFoglio = '';
    try {
      const r = await api.creaAccount({ nome: bozza.nome.trim(), cognome: bozza.cognome.trim(), email: bozza.email.trim(), ruolo: daRuoli ? bozza.ruolo || null : null, impiantoId: daRuoli ? bozza.impiantoId || null : null });
      temporanea = { ...r, chi: `${bozza.nome.trim()} ${bozza.cognome.trim()}` };
      await carica();
    } catch (err) {
      erroreFoglio = messaggioErrore(err);
    } finally {
      inCorso = false;
    }
  }

  async function reimposta(e: SubmitEvent) {
    e.preventDefault();
    if (foglio?.tipo !== 'password' || inCorso) return;
    const a = foglio.a;
    inCorso = true;
    erroreFoglio = '';
    try {
      const r = await api.reimpostaPassword(a.id);
      temporanea = { ...r, chi: nomeCompleto(a) };
      await carica();
    } catch (err) {
      erroreFoglio = messaggioErrore(err);
    } finally {
      inCorso = false;
    }
  }

  async function azzeraPin(e: SubmitEvent) {
    e.preventDefault();
    if (foglio?.tipo !== 'azzera-pin' || inCorso) return;
    const a = foglio.a;
    inCorso = true;
    erroreFoglio = '';
    try {
      await api.azzeraPinAccount(a.id);
      await carica();
      messaggio = `PIN di ${nomeCompleto(a)} azzerato: può impostarne uno nuovo in «Il mio account».`;
      chiudi();
    } catch (err) {
      erroreFoglio = messaggioErrore(err);
    } finally {
      inCorso = false;
    }
  }

  async function copia() {
    try {
      await navigator.clipboard.writeText(temporanea!.password);
      copiata = true;
    } catch {
      /* gli appunti non sono disponibili: si legge a schermo */
    }
  }

  async function daiRuolo(e: SubmitEvent) {
    e.preventDefault();
    if (foglio?.tipo !== 'ruolo' || !ruoloDato.ruolo || inCorso) return;
    const a = foglio.a;
    inCorso = true;
    erroreFoglio = '';
    try {
      await api.assegnaRuolo(ruoloDato.ruolo, a.id, ruoloDato.impiantoId || null);
      await carica();
      messaggio = `Ruolo dato a ${nomeCompleto(a)}: vale da subito.`;
      chiudi();
    } catch (err) {
      erroreFoglio = messaggioErrore(err);
    } finally {
      inCorso = false;
    }
  }

  async function togliRuolo(r: RigaRuolo, a: Account): Promise<string | undefined> {
    errore = '';
    messaggio = '';
    try {
      await api.togliRuolo(r.id);
      await carica();
      await sessione.aggiorna();
      messaggio = `Ruolo «${r.nome}» rimosso a ${nomeCompleto(a)}.`;
    } catch (e) {
      if (e instanceof ErroreApi && e.status === 409) return e.message;
      errore = messaggioErrore(e);
    }
  }

  async function copiaEmail(a: Account) {
    errore = '';
    try {
      await navigator.clipboard.writeText(a.email);
      messaggio = 'Email copiata.';
    } catch {
      errore = 'Non riesco a copiare: seleziona l\'email e copiala a mano.';
    }
  }

  /** Le voci del menu «⋯» di una riga: la voce che chiude il menu (disattiva) è rossa, a due tocchi e ultima. */
  function voci(a: Account): VoceMenu[] {
    const v: VoceMenu[] = [];
    if (a.attivo) v.push({ testo: 'Reimposta la password…', icona: 'chiave', onclick: () => apriPassword(a) });
    if (a.attivo && a.haPin) v.push({ testo: 'Azzera il PIN…', icona: 'chiave', onclick: () => apriAzzeraPin(a) });
    v.push({ testo: 'Copia l\'email', icona: 'copia', onclick: () => copiaEmail(a) });
    if (!a.attivo) v.push({ testo: 'Riattiva l\'account', icona: 'aggiorna', onclick: () => esegui(() => api.riattivaAccount(a.id), `Account di ${nomeCompleto(a)} riattivato.`) });
    else if (a.id !== io)
      v.push({ testo: 'Disattiva l\'account', icona: 'spegni', elimina: 'Disattiva?',
        onclick: () => esegui(() => api.disattivaAccount(a.id), `Account di ${nomeCompleto(a)} disattivato: è uscito da tutti i dispositivi.`) });
    return v;
  }

  const nuovoValido = $derived(!!bozza.nome.trim() && !!bozza.cognome.trim() && bozza.email.includes('@'));
  const titoloFoglio = $derived(foglio?.tipo === 'nuovo' ? 'Nuovo account' : foglio?.tipo === 'password' ? `Nuova password per ${nomeCompleto(foglio.a)}` : foglio?.tipo === 'azzera-pin' ? `Azzera il PIN di ${nomeCompleto(foglio.a)}` : foglio?.tipo === 'ruolo' ? `Dai un ruolo a ${nomeCompleto(foglio.a)}` : '');
</script>

{#if messaggio}<p class="msg ok" data-testid="messaggio" use:annunciando={{ testo: messaggio, tipo: 'ok' }}>{messaggio}</p>{/if}
{#if errore}<p class="msg err" data-testid="messaggio" use:annunciando={{ testo: errore, tipo: 'err' }}>{errore}</p>{/if}

{#if dettaglio}
  {@const a = dettaglio}
  <div class="testa-d">
    <Azione icona="sx" cornice etichetta="Torna agli account" onclick={() => (scelto = null)} />
    <Avatar iniziali={iniziali(a)} misura={44} />
    <span class="chi-d">
      <h2 class="nome-d">{a.nome} {a.cognome}{a.id === io ? ' (tu)' : ''}</h2>
      <span class="muted small em">{a.email}</span>
    </span>
    {#if !a.attivo}<span class="tag t-warn">Disattivato</span>{/if}
    <MenuAltro voci={voci(a)} etichetta={nomeCompleto(a)} pulsante={`Altre azioni per ${nomeCompleto(a)}`} />
  </div>

  <section class="card sez" aria-label="Ruoli di {nomeCompleto(a)}">
    <div class="sez-t"><h2>Ruoli</h2></div>
    <div class="corpo-s">
      {#if daRuoli && ruoli}
        <ElencoModificabile
          elementi={righeRuoli(a)}
          riordinabile={false}
          haInterruttore={() => false}
          conferma="Rimuovi?"
          nome={(r) => etichettaRuolo({ ruolo: r.codice, impiantoId: r.impiantoId })}
          nomeElemento="ruolo"
          testoVuoto="Nessun ruolo."
          riga={contenutoRuolo}
          onaggiungi={() => apriRuolo(a)}
          onelimina={(r) => togliRuolo(r, a)}
        />
      {:else}
        <p class="nomargin testo-r">{#each a.ruoli as r (r.ruolo + r.impiantoId)}<span class="tag t-altro">{etichettaRuolo(r)}</span>{:else}<span class="muted">Nessun ruolo</span>{/each}</p>
      {/if}
    </div>
  </section>

  <section class="card sez" aria-label="Accesso di {nomeCompleto(a)}">
    <div class="sez-t"><h2>Accesso</h2></div>
    <div class="riga-imp"><span class="t"><b>{a.ultimoAccesso ? `Ultimo accesso ${dataBreve(dataDi(a.ultimoAccesso))} · ${oraDi(a.ultimoAccesso)}` : 'Nessun accesso'}</b>
      {#if a.deveCambiarePassword}<span>Primo accesso da fare: deve scegliere la sua password.</span>{/if}</span></div>
    <div class="riga-imp"><span class="t"><b>Email</b><span class="em">{a.email}</span></span></div>
    <div class="riga-imp"><span class="t"><b>PIN dispositivi condivisi</b><span>{a.haPin ? 'Impostato' : 'Non impostato'}</span></span></div>
  </section>
{:else}
  <div class="barra">
    <input class="inp cerca" type="search" bind:value={cerca} placeholder="Cerca per nome o email" aria-label="Cerca" />
    <label class="riga-sw"><span class="small">Mostra i disattivati</span><button type="button" class="switch tap44" role="switch" aria-checked={mostraDisattivati} aria-label="Mostra i disattivati" onclick={() => (mostraDisattivati = !mostraDisattivati)}><span></span></button></label>
  </div>
  {#if ruoliPresenti.length}
    <div class="chips filtri-ruolo" role="group" aria-label="Filtra per ruolo">
      <button type="button" class="chip" aria-pressed={!filtroRuolo} onclick={() => (filtroRuolo = '')}>Tutti</button>
      {#each ruoliPresenti as r (r.codice)}
        <button type="button" class="chip" aria-pressed={filtroRuolo === r.codice} onclick={() => (filtroRuolo = filtroRuolo === r.codice ? '' : r.codice)}>{r.nome}</button>
      {/each}
    </div>
  {/if}

  {#if schermo.larga}
    <ul class="card elenco">
      {#each visibili as a (a.id)}
        <li class:spento={!a.attivo}>
          <span class="chi">
            <span class="nome">{a.cognome} {a.nome}{a.id === io ? ' (tu)' : ''}</span>
            <span class="muted small em">{a.email}</span>
          </span>
          <span class="ruoli">
            {#each a.ruoli as r (r.ruolo + r.impiantoId)}<span class="tag t-altro">{etichettaRuolo(r)}</span>{:else}<span class="muted small">Nessun ruolo</span>{/each}
          </span>
          <span class="stato small">
            {#if !a.attivo}<span class="tag t-warn">Disattivato</span>
            {:else if a.deveCambiarePassword}<span class="tag t-soft">Primo accesso da fare</span>
            {:else}<span class="muted">{a.ultimoAccesso ? `Ultimo accesso ${accessoBreve(a.ultimoAccesso, adesso)}` : 'Nessun accesso'}</span>{/if}
            {#if a.attivo && a.haPin}<span class="tag t-soft">PIN attivo</span>{/if}
          </span>
          <span class="azioni"><MenuAltro voci={voci(a)} etichetta={nomeCompleto(a)} pulsante={`Altre azioni per ${nomeCompleto(a)}`} /></span>
        </li>
      {:else}
        <StatoVuoto come="li" testo="Nessun account." caricamento={!caricato} />
      {/each}
    </ul>
  {:else}
    <ul class="card compatto">
      {#each visibili as a (a.id)}
        <li>
          <button type="button" class="voce-a" class:spento={!a.attivo} onclick={() => (scelto = a.id)}>
            <Avatar iniziali={iniziali(a)} misura={40} />
            <span class="chi">
              <span class="nome">{a.cognome} {a.nome}{a.id === io ? ' (tu)' : ''}</span>
              <span class="muted small riassunto">{riassuntoAccount(a, nomeRuolo, nomeImpianto, adesso)}</span>
            </span>
            {#if !a.attivo}<span class="tag t-warn">disattivato</span>{/if}
            <Icona nome="dx" />
          </button>
        </li>
      {:else}
        <StatoVuoto come="li" testo="Nessun account." caricamento={!caricato} />
      {/each}
    </ul>
  {/if}
  {#if daRuoli}<p class="muted small nomargin riga-s"><span class="t-s">Cosa può fare ogni ruolo: scheda <a href="#/account/ruoli">Ruoli</a>.</span><Fumetto tema="i ruoli">Cosa può fare ogni ruolo, e a chi darlo, si decide nella scheda <a href="#/account/ruoli">Ruoli</a>.</Fumetto></p>{/if}
{/if}

{#snippet contenutoRuolo(r: RigaRuolo)}
  <span class="col"><strong class="nome">{etichettaRuolo({ ruolo: r.codice, impiantoId: r.impiantoId })}</strong></span>
{/snippet}

{#snippet riquadroPassword(t: PasswordTemporanea & { chi: string })}
  <div class="temporanea" role="status">
    <div class="lbl">Password temporanea di {t.chi}</div>
    <div class="pw m">{t.password}</div>
    <p class="small nomargin riga-s"><span class="t-s con-email"><span class="fisso">Accede&nbsp;con&nbsp;</span><span class="em forte" title={t.email}>{t.email}</span><span class="fisso">.</span></span><Fumetto tema="la password temporanea">Comunicala di persona: accede con <strong>{t.email}</strong> e al primo accesso sceglie la sua. Non verrà più mostrata.</Fumetto></p>
    <div class="row">
      <button type="button" class="btn btn-sm btn-secondary" onclick={copia}><Icona nome="copia" />Copia la password</button>
      <button type="button" class="btn btn-sm btn-primary" onclick={chiudi}><Icona nome="check" />L'ho copiata</button>
    </div>
    {#if copiata}<p class="small nomargin">Password copiata.</p>{/if}
  </div>
{/snippet}

{#snippet erroreDelFoglio()}
  {#if erroreFoglio}<p class="msg err nomargin" data-testid="messaggio" use:annunciando={{ testo: erroreFoglio, tipo: 'err' }}>{#each righeBlocco(erroreFoglio) as r, k (k)}<span class="riga-b">{#if r.attacco}<b>{r.attacco}</b>{' '}{/if}{r.resto}{' '}</span>{/each}</p>{/if}
{/snippet}

{#if foglio}
  <Foglio titolo={titoloFoglio} {chiudi} troncaTitolo>
    {#if foglio.tipo === 'nuovo'}
      {#if temporanea}
        {@render riquadroPassword(temporanea)}
      {:else}
        <form class="campi" onsubmit={crea}>
          <div class="due">
            <label class="field"><span class="lbl">Nome</span><input class="inp" bind:value={bozza.nome} autocomplete="off" /></label>
            <label class="field"><span class="lbl">Cognome</span><input class="inp" bind:value={bozza.cognome} autocomplete="off" /></label>
          </div>
          <label class="field"><span class="lbl">Email</span><input class="inp" type="email" bind:value={bozza.email} autocomplete="off" /></label>
          {#if daRuoli && ruoli}
            <label class="field"><span class="lbl">Ruolo</span>
              <select class="inp" bind:value={bozza.ruolo}>
                <option value="">Nessuno (lo darai dopo)</option>
                {#each ruoli.ruoli as r (r.codice)}<option value={r.codice}>{r.nome}</option>{/each}
              </select>
            </label>
            <label class="field"><span class="lbl">Dove</span>
              <select class="inp" bind:value={bozza.impiantoId}>
                <option value="">In tutti gli impianti</option>
                {#each ruoli.impianti as i (i.id)}<option value={i.id}>{i.nome}</option>{/each}
              </select>
            </label>
          {/if}
          <p class="muted small nomargin riga-s"><span class="t-s">Si crea con una password temporanea.</span><Fumetto tema="la password temporanea">Si crea con una password temporanea, da comunicare di persona: al primo accesso va cambiata.</Fumetto></p>
          {@render erroreDelFoglio()}
          <div class="azioni-foglio">
            <button type="button" class="btn btn-secondary" onclick={chiudi}>Annulla</button>
            <button type="submit" class="btn btn-accent" disabled={!nuovoValido || inCorso}><Icona nome="piu" />Aggiungi l'account</button>
          </div>
        </form>
      {/if}
    {:else if foglio.tipo === 'password'}
      {#if temporanea}
        {@render riquadroPassword(temporanea)}
      {:else}
        <form class="campi" onsubmit={reimposta}>
          <p class="nomargin">La password attuale smette subito di funzionare</p>
          {@render erroreDelFoglio()}
          <div class="azioni-foglio">
            <button type="button" class="btn btn-secondary" onclick={chiudi}>Annulla</button>
            <button type="submit" class="btn btn-accent" disabled={inCorso}><Icona nome="chiave" />Reimposta la password</button>
          </div>
        </form>
      {/if}
    {:else if foglio.tipo === 'azzera-pin'}
      <form class="campi" onsubmit={azzeraPin}>
        <p class="nomargin">Il PIN attuale smette subito di funzionare sui dispositivi condivisi. L'operatore potrà impostarne uno nuovo in «Il mio account».</p>
        {@render erroreDelFoglio()}
        <div class="azioni-foglio">
          <button type="button" class="btn btn-secondary" onclick={chiudi}>Annulla</button>
          <button type="submit" class="btn btn-accent" disabled={inCorso}><Icona nome="chiave" />Azzera il PIN</button>
        </div>
      </form>
    {:else if ruoli}
      <form class="campi" onsubmit={daiRuolo}>
        <label class="field"><span class="lbl">Ruolo</span>
          <select class="inp" bind:value={ruoloDato.ruolo}>
            {#each ruoli.ruoli as r (r.codice)}<option value={r.codice}>{r.nome}</option>{/each}
          </select>
        </label>
        <label class="field"><span class="lbl">Dove</span>
          <select class="inp" bind:value={ruoloDato.impiantoId}>
            <option value="">In tutti gli impianti</option>
            {#each ruoli.impianti as i (i.id)}<option value={i.id}>{i.nome}</option>{/each}
          </select>
        </label>
        {@render erroreDelFoglio()}
        <div class="azioni-foglio">
          <button type="button" class="btn btn-secondary" onclick={chiudi}>Annulla</button>
          <button type="submit" class="btn btn-accent" disabled={!ruoloDato.ruolo || inCorso}><Icona nome="piu" />Dai il ruolo</button>
        </div>
      </form>
    {/if}
  </Foglio>
{/if}

<style>
  .temporanea { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-14) var(--space-16); border-radius: var(--radius-lg); border: 2px solid var(--cloro); background: var(--cloro-soft); color: var(--cloro-ink); }
  .pw { font-size: 24px; letter-spacing: 0.06em; user-select: all; overflow-wrap: anywhere; }
  .barra { display: flex; align-items: center; gap: var(--space-12); flex-wrap: wrap; }
  .filtri-ruolo { margin-top: var(--space-8); }
  .cerca { flex: 1 1 200px; max-width: 320px; min-width: 0; }
  .riga-sw { display: flex; align-items: center; gap: var(--space-8); white-space: nowrap; min-height: 44px; }
  /* la riga corta non va a capo; a 320 px il testo si accorcia con i puntini (nella password temporanea solo l'email), la «i» resta */
  .riga-s { display: flex; align-items: center; gap: var(--space-4); white-space: nowrap; min-width: 0; }
  .t-s { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .t-s.con-email { display: flex; overflow: visible; }
  .fisso { flex-shrink: 0; }
  .em { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .em.forte { font-weight: 600; }
  .campi { display: flex; flex-direction: column; gap: var(--space-14); }
  .campi .inp { height: 44px; }
  .due { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-10); }
  @media (max-width: 479px) { .due { grid-template-columns: 1fr; } }
  select.inp { appearance: auto; }
  .azioni-foglio { display: flex; justify-content: flex-end; gap: var(--space-10); flex-wrap: wrap; }
  .riga-b { display: inline; }
  .elenco, .compatto { list-style: none; margin: 0; padding: 0; overflow: hidden; }
  .elenco li { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 1fr) auto; gap: var(--space-10); align-items: center;
    padding: var(--space-10) var(--space-14); border-top: 1px solid var(--line-soft); }
  .elenco li:first-child { border-top: none; }
  .elenco li.spento .chi, .elenco li.spento .ruoli { opacity: 0.6; }
  .chi { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .nome { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ruoli { display: flex; gap: var(--space-4); flex-wrap: wrap; }
  .stato { display: flex; align-items: center; gap: var(--space-6); flex-wrap: wrap; }
  .azioni { display: flex; justify-content: flex-end; }
  .compatto li { border-top: 1px solid var(--line-soft); }
  .compatto li:first-child { border-top: none; }
  .voce-a { display: flex; align-items: center; gap: var(--space-10); width: 100%; min-height: 56px; padding: var(--space-8) var(--space-12); background: none; border: none;
    font: inherit; color: var(--ink); text-align: left; cursor: pointer; }
  .voce-a:hover { background: var(--carta); }
  .voce-a.spento .chi { opacity: 0.65; }
  .voce-a :global(.ic) { color: var(--muted); flex-shrink: 0; }
  .voce-a { box-sizing: border-box; max-width: 100%; }
  .riassunto { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* sul telefono stretto un nome lungo può usare due righe; i puntini restano l'ultima difesa */
  @media (max-width: 479px) { .voce-a .riassunto { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; } .nome { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; } }
  .testa-d { display: flex; align-items: center; gap: var(--space-10); min-width: 0; }
  .sez + .sez { margin-top: var(--space-14); }
  .testa-d { margin-bottom: var(--space-14); }
  @media (max-width: 479px) { .nome-d { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } }
  .chi-d { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .nome-d { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: var(--text-xl); overflow-wrap: anywhere; }
  .corpo-s { padding: var(--space-6) var(--space-16) var(--space-10); }
  .testo-r { display: flex; flex-wrap: wrap; gap: var(--space-4); padding: var(--space-10) 0; }
  .col { display: flex; flex-direction: column; min-width: 0; max-width: 100%; }
</style>
