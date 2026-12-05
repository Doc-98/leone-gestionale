<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import { tick } from 'svelte';
  import Icona from '../components/Icona.svelte';
  import Azione from '../components/Azione.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import ElencoModificabile from '../components/ElencoModificabile.svelte';
  import EliminazionePesante from '../components/EliminazionePesante.svelte';
  import FoglioPostazione from '../components/impostazioni/FoglioPostazione.svelte';
  import FoglioTariffa from '../components/impostazioni/FoglioTariffa.svelte';
  import FoglioMansione from '../components/impostazioni/FoglioMansione.svelte';
  import { api, ErroreApi, messaggioErrore, type Impianto, type Mansione, type PersonaBreve, type PostazioneGestione, type Postazione, type Sesso, type Spazio, type Tariffa } from '../lib/api';
  import { dataBreve, dataLunga, iso } from '../lib/date';
  import { euro, euroColonna, numero, perCampo } from '../lib/numeri';
  import { formatH, gruppi, nomeNuovaPostazione, type Gruppo } from '../lib/gestione';
  import { conseguenzeConSenzaGruppi, nomeNellArea, ordineConArea, sottoPostazione, testoEliminata, testoMansioneEliminata } from '../lib/postazioni';
  import { leggiPreferenza } from '../lib/preferenze';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Mansioni, postazioni e tariffe (ADR 0024, 0030): ogni mansione è un ruolo pagato, con la sua tariffa e la sua colonna nel
   * foglio ore; le postazioni sono le righe della pianificazione, divise per area, in due viste (un elenco modificabile per
   * area o le tessere) che usano gli stessi tre fogli: postazione, tariffa e mansione. Si elimina sempre: lo storico tiene
   * una copia; la finestra con le conseguenze compare solo se c'è qualcosa ancora in corso.
   */
  let mansioni = $state<Mansione[]>([]);
  let tariffe = $state<Tariffa[]>([]);
  let spazi = $state<Spazio[]>([]);
  let impianti = $state<Impianto[]>([]);
  let voci = $state<string[]>([]);
  let personale = $state<PersonaBreve[]>([]);
  let caricamento = $state(true);
  let errore = $state('');
  let messaggio = $state('');
  const oggi = iso(new Date());

  type Vista = 'elenco' | 'tessere';
  let vista = $state<Vista>(leggiPreferenza<Vista>('vista-postazioni', 'elenco', ['elenco', 'tessere']));
  const VISTE = [{ id: 'elenco', nome: 'Elenco' }, { id: 'tessere', nome: 'Tessere' }] as const;

  Promise.all([api.mansioni(), api.tariffe(), api.spazi(), api.impianti(), api.vociFoglioOre()])
    .then(([m, t, s, i, v]) => { mansioni = m; tariffe = t; spazi = s; impianti = i; voci = v; })
    .catch((e) => (errore = messaggioErrore(e)))
    .finally(() => (caricamento = false));
  api.personale().then((p) => (personale = p)).catch(() => {});

  const ricarica = async () => { [mansioni, tariffe] = await Promise.all([api.mansioni(), api.tariffe()]); };

  /** Le chiamate che cambiano le postazioni partono una alla volta, nell'ordine dei tocchi. */
  let coda: Promise<unknown> = Promise.resolve();
  const inCoda = <R,>(f: () => Promise<R>): Promise<R> => {
    const p = coda.then(f);
    coda = p.catch(() => {});
    return p;
  };

  // ── Dati derivati ──
  const valida = (t: Tariffa) => t.dal <= oggi && (!t.al || t.al >= oggi);
  const tariffaDi = (m: Mansione) => tariffe.find((t) => t.mansioneId === m.id && !t.persona && valida(t));
  const eccezioni = (m: Mansione) => tariffe.filter((t) => t.mansioneId === m.id && t.persona && (valida(t) || t.dal > oggi));
  const storia = (m: Mansione) => tariffe.filter((t) => t.mansioneId === m.id).sort((a, b) => b.dal.localeCompare(a.dal));
  /** Chi non ha ANAGRAFICHE_STAFF nell'impianto riceve `eliminabile: null`: sola lettura. */
  const puoM = (m: Mansione) => m.eliminabile !== null;
  /** Senza ANAGRAFICHE_STAFF in nessun impianto la pagina è in sola lettura (la apre anche chi ha solo PIANIFICAZIONE). */
  const soloLettura = $derived(!caricamento && !sessione.puo('ANAGRAFICHE_STAFF') && !mansioni.some(puoM));
  const puoCreare = $derived(mansioni.some(puoM) || sessione.puo('ANAGRAFICHE_STAFF'));
  const gruppiDi = (m: Mansione): Gruppo[] =>
    gruppi(m.postazioni.map((p): Postazione => ({ id: p.id, nome: p.nome, mansione: m.nome, impiantoId: m.impiantoId, mansioneId: m.id, soloSesso: p.soloSesso, spazioId: p.spazioId, oreSettimanali: p.oreSettimanali })));
  const riserva = (g: Gruppo) => {
    const s = new Set(g.righe.map((r) => r.postazione.soloSesso ?? ''));
    return s.size === 1 ? ({ F: '· solo donne', M: '· solo uomini', '': '' } as Record<string, string>)[[...s][0]] : '';
  };
  const postazione = (m: Mansione, id: string) => m.postazioni.find((p) => p.id === id)!;
  const nomeSpazio = (id: string | null) => spazi.find((s) => s.id === id)?.nome ?? '';
  const sotto = (p: PostazioneGestione) => sottoPostazione(p, nomeSpazio(p.spazioId));
  const daCoprire = (m: Mansione) => m.postazioni.filter((p) => p.attiva).reduce((s, p) => s + (p.oreSettimanali ?? 0), 0);
  const senzaOre = (m: Mansione) => m.postazioni.filter((p) => p.attiva && p.oreSettimanali == null).length;
  const stima = (m: Mansione) => {
    const t = tariffaDi(m);
    return [
      `Da coprire ${formatH(daCoprire(m))} a settimana`,
      t ? `circa ${euro(daCoprire(m) * t.euroOra)} con la tariffa` : '',
      senzaOre(m) ? `${senzaOre(m) === 1 ? '1 postazione' : `${senzaOre(m)} postazioni`} senza ore` : '',
    ].filter(Boolean).join(' · ');
  };
  /** Gli id di chi coordina un'altra mansione dello stesso impianto (non resterebbe senza gruppi). */
  const altriCoordinatori = (m: Mansione | null): string[] =>
    m ? mansioni.filter((x) => x.impiantoId === m.impiantoId && x.id !== m.id).flatMap((x) => x.coordinatori.map((c) => c.id)) : [];
  const quante = (m: Mansione) => (m.postazioni.length === 1 ? '1 postazione' : `${numero(m.postazioni.length)} postazioni`);
  const tuttePerImpianto = (m: Mansione) => mansioni.filter((x) => x.impiantoId === m.impiantoId).flatMap((x) => x.postazioni);
  const sessoDi = (g?: Gruppo): '' | Sesso => (g?.righe[0]?.postazione.soloSesso ?? '') as '' | Sesso;

  // ── I fogli ──
  type FoglioAperto =
    | { cosa: 'postazione'; mansioneId: string; id: string | null; iniziale: { nome: string; spazio: string; sesso: '' | Sesso; ore: string } }
    | { cosa: 'tariffa'; mansioneId: string }
    | { cosa: 'mansione'; id: string | null };
  let foglio = $state<FoglioAperto | null>(null);
  const chiudi = () => (foglio = null);
  const testoOre = (n: number | null) => (n == null ? '' : String(n).replace('.', ','));

  const idMansioneAperta = $derived(!foglio ? null : foglio.cosa === 'mansione' ? foglio.id : foglio.mansioneId);
  const mansioneAperta = $derived(idMansioneAperta ? mansioni.find((m) => m.id === idMansioneAperta) ?? null : null);
  const postazioneAperta = $derived.by(() => {
    const f = foglio;
    return f?.cosa === 'postazione' && f.id && mansioneAperta ? mansioneAperta.postazioni.find((p) => p.id === f.id) ?? null : null;
  });

  // quello che il foglio mostra è sparito dall'elenco (eliminato altrove): si chiude il foglio e lo si dice
  $effect(() => {
    if (!foglio || caricamento) return;
    const manca = foglio.cosa === 'mansione' ? foglio.id !== null && !mansioneAperta : !mansioneAperta || (foglio.cosa === 'postazione' && foglio.id !== null && !postazioneAperta);
    if (manca) {
      foglio = null;
      messaggio = 'Non c\'è più: l\'elenco è stato aggiornato.';
    }
  });

  function apriPostazione(m: Mansione, p: PostazioneGestione) {
    messaggio = '';
    foglio = { cosa: 'postazione', mansioneId: m.id, id: p.id, iniziale: { nome: p.nome, spazio: p.spazioId ?? '', sesso: (p.soloSesso ?? '') as '' | Sesso, ore: testoOre(p.oreSettimanali) } };
  }
  function nuovaPostazione(m: Mansione, g?: Gruppo) {
    messaggio = '';
    foglio = { cosa: 'postazione', mansioneId: m.id, id: null, iniziale: { nome: g ? nomeNuovaPostazione(g) : '', spazio: '', sesso: sessoDi(g), ore: testoOre(g?.righe[0]?.postazione.oreSettimanali ?? null) } };
  }
  function apriTariffa(m: Mansione) {
    messaggio = '';
    foglio = { cosa: 'tariffa', mansioneId: m.id };
  }
  function apriMansione(m: Mansione | null) {
    messaggio = '';
    foglio = { cosa: 'mansione', id: m?.id ?? null };
  }

  // ── Postazioni: salvare, accendere, riordinare ──
  async function salvaPostazione(m: Mansione, id: string | null, d: { nome: string; spazioId: string | null; soloSesso: Sesso | null; ore: number | null; attiva: boolean }) {
    errore = '';
    messaggio = '';
    if (id) {
      const esito = await api.modificaPostazione(id, d.nome, d.spazioId, d.attiva, d.soloSesso, d.ore);
      messaggio = 'Postazione salvata.';
      if (!d.attiva && esito?.turniFuturi) messaggio = `Postazione salvata. Ha ancora ${esito.turniFuturi === 1 ? '1 turno' : `${numero(esito.turniFuturi)} turni`} da oggi in poi: restano validi.`;
    } else {
      const nuova = await api.creaPostazione(m.id, d.nome, d.spazioId, d.soloSesso, d.ore);
      if (!d.attiva && nuova?.id) await api.modificaPostazione(nuova.id, d.nome, d.spazioId, false, d.soloSesso, d.ore);
      messaggio = 'Postazione aggiunta.';
    }
    await ricarica();
    foglio = null;
  }

  /** Acceso o spento: dalla riga e dal foglio, subito e sui dati salvati (il corpo completo, con `attiva` cambiato). */
  async function accendi(p: PostazioneGestione, attiva: boolean) {
    errore = '';
    messaggio = '';
    const metti = (nuova: Partial<PostazioneGestione>) => (mansioni = mansioni.map((m) => ({ ...m, postazioni: m.postazioni.map((x) => (x.id === p.id ? { ...x, ...nuova } : x)) })));
    metti({ attiva });
    try {
      const esito = await inCoda(() => api.modificaPostazione(p.id, p.nome, p.spazioId, attiva, p.soloSesso, p.oreSettimanali));
      metti({ attiva, turniFuturi: esito?.turniFuturi ?? p.turniFuturi });
    } catch (e) {
      errore = messaggioErrore(e);
      await ricarica().catch(() => {});
    }
  }

  /** Il nuovo ordine di un'area in una chiamata sola, con TUTTE le postazioni dell'impianto; se fallisce l'elenco torna com'era. */
  async function riordina(m: Mansione, ids: string[]) {
    errore = '';
    messaggio = '';
    try {
      const nuovo = ordineConArea(tuttePerImpianto(m), ids);
      const r = await inCoda(() => api.ordinaPostazioni(nuovo));
      if (Array.isArray(r)) mansioni = r;
      else mansioni = mansioni.map((x) => ({ ...x, postazioni: x.postazioni.map((p) => ({ ...p, ordine: nuovo.includes(p.id) ? nuovo.indexOf(p.id) + 1 : p.ordine })) }));
    } catch (e) {
      errore = messaggioErrore(e);
      await ricarica().catch(() => {});
      throw e;
    }
  }

  // ── Eliminare: due tocchi, o la finestra con le conseguenze se qualcosa è in corso ──
  type Pesante = { titolo: string; azione: string; conseguenze: string[]; conferma: () => Promise<void> };
  let pesante = $state<Pesante | null>(null);

  async function dopoEliminazione(testo: string) {
    foglio = null;
    pesante = null;
    messaggio = testo;
    await ricarica().catch(() => {});
    await tick();
  }

  /** Il cestino di una postazione (riga o foglio). Restituisce il motivo se non si può. */
  async function eliminaPostazione(m: Mansione, p: PostazioneGestione): Promise<string | undefined> {
    errore = '';
    messaggio = '';
    try {
      if (p.eliminazionePesante) {
        const e = await api.eliminazionePostazione(p.id);
        if (e.bloccata) return e.motivoBlocco ?? 'Non si può eliminare.';
        if (e.pesante) {
          pesante = {
            titolo: `Eliminare la postazione «${p.nome}»?`, azione: 'Elimina la postazione', conseguenze: e.conseguenze,
            conferma: async () => { await api.eliminaPostazione(p.id, true); await dopoEliminazione(testoEliminata(p.nome, e.turniPassati)); },
          };
          return;
        }
        await ricarica().catch(() => {});
        return 'Ora non ha più nulla in corso: tocca di nuovo per eliminarla.';
      } else if (p.eliminabile === false) return p.motivoBlocco ?? 'Non si può eliminare.';
      await api.eliminaPostazione(p.id);
      await dopoEliminazione(testoEliminata(p.nome, p.turni ?? 0));
    } catch (e) {
      if (e instanceof ErroreApi && e.status === 409) {
        await ricarica().catch(() => {}); // nel frattempo è cambiato qualcosa: ora il cestino apre la finestra
        return e.message;
      }
      errore = messaggioErrore(e);
    }
  }

  /** Il cestino di una mansione (fondo del foglio). */
  async function eliminaMansione(m: Mansione): Promise<string | undefined> {
    errore = '';
    messaggio = '';
    try {
      if (m.eliminazionePesante) {
        const e = await api.eliminazioneMansione(m.id);
        if (e.bloccata) return e.motivoBlocco ?? 'Non si può eliminare.';
        if (e.pesante) {
          pesante = {
            titolo: `Eliminare la mansione «${m.nome}»?`, azione: 'Elimina la mansione', conseguenze: conseguenzeConSenzaGruppi(e.conseguenze, e.coordinatoriSenzaGruppi),
            conferma: async () => { await api.eliminaMansione(m.id, true); await dopoEliminazione(testoMansioneEliminata(m.nome, e.postazioni, m.turni ?? e.turniPassati)); },
          };
          return;
        }
        await ricarica().catch(() => {});
        return 'Ora è vuota: tocca di nuovo per eliminarla.';
      } else if (m.eliminabile === false) return m.motivoBlocco ?? 'Non si può eliminare.';
      await api.eliminaMansione(m.id);
      await dopoEliminazione(testoEliminata(m.nome, m.turni ?? 0));
    } catch (e) {
      if (e instanceof ErroreApi && e.status === 409) {
        await ricarica().catch(() => {});
        return e.message;
      }
      errore = messaggioErrore(e);
    }
  }

  // ── Mansioni e tariffe ──
  async function salvaMansione(esistente: Mansione | null, d: { nome: string; voce: string | null; impiantoId: string; coordinatori: string[] }) {
    errore = '';
    messaggio = '';
    if (esistente) await api.modificaMansione(esistente.id, d.nome, d.voce, d.coordinatori);
    else {
      const nuova = await api.creaMansione(d.impiantoId, d.nome, d.voce);
      if (d.coordinatori.length) await api.modificaMansione(nuova.id, d.nome, d.voce, d.coordinatori);
    }
    messaggio = esistente ? 'Mansione aggiornata.' : 'Mansione creata: ora aggiungi le sue postazioni.';
    await ricarica();
    foglio = null;
  }
  async function nuovaTariffa(m: Mansione, t: { personaId: string | null; euroOra: number; dal: string }) {
    errore = '';
    messaggio = '';
    await api.nuovaTariffa({ mansioneId: m.id, ...t });
    messaggio = `Tariffa salvata dal ${dataLunga(t.dal)}. Quella precedente, se c'era, si chiude il giorno prima.`;
    await ricarica();
    foglio = null;
  }
  async function correggiTariffa(id: string, euroOra: number, al: string | null) {
    errore = '';
    messaggio = '';
    await api.correggiTariffa(id, euroOra, al);
    messaggio = 'Tariffa corretta.';
    await ricarica();
    foglio = null;
  }
</script>

<div class="pagina">
  <div class="barra">
    <SceltaVista opzioni={VISTE} bind:valore={vista} etichetta="Come mostrare le postazioni" preferenza="vista-postazioni" />
    <span class="grow"></span>
    {#if puoCreare}<button type="button" class="btn btn-primary" onclick={() => apriMansione(null)}><Icona nome="piu" />Nuova mansione…</button>{/if}
  </div>
  {#if soloLettura}<p class="muted small corta"><span class="t-c">Per cambiarle serve il permesso «Anagrafiche staff».</span><Fumetto tema="la sola lettura">Puoi vedere mansioni, tariffe e postazioni; per cambiarle serve il permesso «Anagrafiche staff».</Fumetto></p>{/if}
  {#if messaggio}<p class="msg ok nomargin" data-testid="messaggio" use:annunciando={{ testo: messaggio, tipo: 'ok' }}>{messaggio}</p>{/if}
  {#if errore}<p class="msg err nomargin" data-testid="messaggio" use:annunciando={{ testo: errore, tipo: 'err' }}>{errore}</p>{/if}

  {#each mansioni as m (m.id)}
    {@const t = tariffaDi(m)}
    {@const ecc = eccezioni(m)}
    {@const modifica = puoM(m)}
    <section class="card sez" aria-label={m.nome}>
      <div class="sez-t mans-t">
        <span class="tit-m"><h2 title={m.nome}>{m.nome}</h2><span class="spiega">{quante(m)}</span></span>
        <Fumetto tema={`la mansione «${m.nome}»`}>
          <span class="f-riga">{#if impianti.length > 1}{impianti.find((i) => i.id === m.impiantoId)?.nome} · {/if}Foglio ore: {m.voceFoglioOre ? `colonna «${m.voceFoglioOre}»` : 'colonna propria'}</span>
          <span class="f-riga">Coordina {m.coordinatori.length ? m.coordinatori.map((c) => c.nome).join(', ') : 'chi ha il permesso «Ore dello staff»'}</span>
          {#if daCoprire(m) > 0}<span class="f-riga">{stima(m)}</span>{/if}
        </Fumetto>
        <span class="dx"><Azione icona={modifica ? 'matita' : 'occhio'} etichetta={modifica ? `Modifica la mansione «${m.nome}»` : `Dettagli della mansione «${m.nome}»`} onclick={() => apriMansione(m)} /></span>
      </div>

      <div class="riga-imp">
        <span class="t"><b>Tariffa</b>
          {#if t}<span>{`dal ${dataBreve(t.dal)}`}{ecc.length ? ` · ${ecc.length === 1 ? '1 eccezione' : `${ecc.length} eccezioni`}` : ''}</span>
          {:else}<span class="manca">manca: i compensi non si calcolano</span>{/if}</span>
        <span class="ctl">
          {#if t}
            <button type="button" class="btn btn-sm btn-secondary" aria-label={`Tariffa di «${m.nome}»: ${euroColonna(t.euroOra)} all'ora`} onclick={() => apriTariffa(m)}><Icona nome="tariffe" /><span class="mono">{euroColonna(t.euroOra)}/h</span></button>
          {:else if modifica}
            <button type="button" class="btn btn-sm btn-secondary" onclick={() => apriTariffa(m)}><Icona nome="tariffe" />Imposta la tariffa…</button>
          {/if}
        </span>
      </div>

      <div class="aree">
        {#if vista === 'elenco'}
          {#each gruppiDi(m) as g (g.chiave)}
            <div class="area ar-{g.area}">
              <div class="area-t"><i class="segno-area"></i><span class="lbl">{g.nome}</span>{#if riserva(g)}<span class="muted small">{riserva(g)}</span>{/if}</div>
              <ElencoModificabile
                elementi={g.righe.map((r) => postazione(m, r.postazione.id))}
                modificabile={modifica}
                nome={(p) => p.nome}
                nomeElemento="postazione"
                articolo="una"
                riga={rigaPostazione}
                acceso={(p) => p.attiva}
                cestinoApre={(p) => p.eliminazionePesante === true}
                onriordina={(ids) => riordina(m, ids)}
                onaggiungi={() => nuovaPostazione(m, g)}
                onapri={(p) => apriPostazione(m, p)}
                onacceso={accendi}
                onelimina={(p) => eliminaPostazione(m, p)}
              />
            </div>
          {:else}
            <ElencoModificabile elementi={[]} modificabile={modifica} nome={(p: PostazioneGestione) => p.nome} nomeElemento="postazione" articolo="una" riga={rigaPostazione} onaggiungi={() => nuovaPostazione(m)} />
          {/each}
        {:else}
          {#each gruppiDi(m) as g (g.chiave)}
            <div class="area ar-{g.area}">
              <div class="area-t"><i class="segno-area"></i><span class="lbl">{g.nome}</span>{#if riserva(g)}<span class="muted small">{riserva(g)}</span>{/if}</div>
              <div class="posti">
                {#each g.righe as r (r.postazione.id)}
                  {@const p = postazione(m, r.postazione.id)}
                  <button type="button" class="posto" class:spento={!p.attiva} aria-haspopup="dialog" aria-label={p.nome} onclick={() => apriPostazione(m, p)}>
                    <b>{nomeNellArea(p.nome)}</b><span>{sotto(p) || (p.soloSesso ? (p.soloSesso === 'F' ? 'solo donne' : 'solo uomini') : 'tutti')}</span>
                    {#if !p.attiva}<span class="pill">spenta</span>{/if}
                  </button>
                {/each}
                {#if modifica}<button type="button" class="posto nuovo" onclick={() => nuovaPostazione(m, g)}><Icona nome="piu" /><span>Aggiungi una postazione…</span></button>{/if}
              </div>
            </div>
          {:else}
            <StatoVuoto testo="Nessuna postazione." />
            {#if modifica}<div class="posti"><button type="button" class="posto nuovo" onclick={() => nuovaPostazione(m)}><Icona nome="piu" /><span>Aggiungi una postazione…</span></button></div>{/if}
          {/each}
        {/if}
        {#if modifica}
          <button type="button" class="btn btn-sm btn-secondary sx" onclick={() => nuovaPostazione(m)}><Icona nome="piu" />Nuova area…</button>
        {/if}
      </div>
    </section>
  {:else}
    {#if !caricamento}<StatoVuoto testo="Nessuna mansione." />{/if}
  {/each}
</div>

{#snippet rigaPostazione(p: PostazioneGestione)}
  <span class="col">
    <strong class="nome" class:tenue={!p.attiva} title={p.nome}>{nomeNellArea(p.nome)}</strong>
    {#if sotto(p)}<span class="sotto muted small">{sotto(p)}</span>{/if}
  </span>
{/snippet}

{#if foglio?.cosa === 'postazione' && mansioneAperta}
  {@const m = mansioneAperta}
  {@const p = postazioneAperta}
  {@const compagne = p ? (gruppiDi(m).find((g) => g.righe.some((r) => r.postazione.id === p.id))?.righe.map((r) => postazione(m, r.postazione.id)) ?? []) : []}
  <FoglioPostazione
    mansione={m}
    postazione={p}
    iniziale={foglio.iniziale}
    {spazi}
    conOrdine={vista === 'tessere'}
    {compagne}
    modificabile={puoM(m)}
    acceso={p?.attiva ?? true}
    {chiudi}
    onsalva={(d) => salvaPostazione(m, p?.id ?? null, d)}
    onacceso={(v) => p && accendi(p, v)}
    onriordina={(ids) => riordina(m, ids)}
    onelimina={() => (p ? eliminaPostazione(m, p) : Promise.resolve(undefined))}
  />
{:else if foglio?.cosa === 'tariffa' && mansioneAperta}
  {@const m = mansioneAperta}
  <FoglioTariffa mansione={m} storia={storia(m)} base={tariffaDi(m)} {personale} {oggi} modificabile={puoM(m)} {chiudi}
    onnuova={(t) => nuovaTariffa(m, t)} oncorreggi={correggiTariffa} />
{:else if foglio?.cosa === 'mansione' && (foglio.id === null || mansioneAperta)}
  {@const m = mansioneAperta}
  <FoglioMansione mansione={m} {impianti} coordinaAltrove={altriCoordinatori(m)} {voci} {personale} modificabile={m ? puoM(m) : true} {chiudi}
    onsalva={(d) => salvaMansione(m, d)} onelimina={() => (m ? eliminaMansione(m) : Promise.resolve(undefined))} />
{/if}

{#if pesante}
  <EliminazionePesante titolo={pesante.titolo} conseguenze={pesante.conseguenze} azione={pesante.azione} onconferma={pesante.conferma} onannulla={() => (pesante = null)} />
{/if}

<style>
  .pagina { display: flex; flex-direction: column; gap: var(--space-14); max-width: 900px; }
  .barra { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .barra :global(.btn) { white-space: nowrap; }
  .corta { display: flex; align-items: center; gap: var(--space-4); white-space: nowrap; min-width: 0; margin: 0; }
  .t-c { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mans-t { flex-wrap: nowrap; }
  .tit-m { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .mans-t h2 { min-width: 0; overflow-wrap: anywhere; }
  .mans-t .dx { display: flex; flex-shrink: 0; }
  .f-riga { display: block; }
  .manca { color: var(--warn) !important; }
  .riga-imp .mono { font-family: var(--font-mono); }
  .riga-imp .ctl :global(.btn) { white-space: nowrap; }
  .aree { display: flex; flex-direction: column; gap: var(--space-14); padding: var(--space-8) var(--space-16) var(--space-16); }
  .area { display: flex; flex-direction: column; gap: var(--space-4); --a: var(--area-x); --a-bg: var(--area-x-bg); --a-fg: var(--area-x-fg); }
  .area.ar-m { --a: var(--area-m); --a-bg: var(--area-m-bg); --a-fg: var(--area-m-fg); }
  .area.ar-f { --a: var(--area-f); --a-bg: var(--area-f-bg); --a-fg: var(--area-f-fg); }
  .area.ar-p { --a: var(--area-p); --a-bg: var(--area-p-bg); --a-fg: var(--area-p-fg); }
  .area.ar-a { --a: var(--area-a); --a-bg: var(--area-a-bg); --a-fg: var(--area-a-fg); }
  .area-t { display: flex; align-items: center; gap: var(--space-8); min-width: 0; }
  .area-t .lbl { color: var(--a-fg); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .segno-area { width: 10px; height: 10px; border-radius: 3px; background: var(--a); flex-shrink: 0; }
  .sx { align-self: flex-start; }
  /* la riga: nome nell'area e sotto il riassunto; il nome sta su due righe prima dei puntini */
  .col { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 100%; }
  .nome { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .nome.tenue { opacity: 0.7; }
  .sotto { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* il titolo della mansione: sotto i 480 px due righe, poi i puntini */
  @media (max-width: 479px) {
    .mans-t h2 { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
  }
  @media (max-width: 360px) { .aree { padding-inline: var(--space-8); } }
  /* le tessere */
  .posti { display: flex; flex-wrap: wrap; gap: var(--space-8); }
  .posto { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 132px; max-width: 100%; padding: 9px 12px; border-radius: var(--radius-md); border: 1.5px solid var(--a);
    background: var(--a-bg); font: inherit; color: var(--ink); text-align: left; cursor: pointer; }
  .posto b { font-size: var(--text-md); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .posto > span { font-size: var(--text-xs); color: var(--a-fg); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .posto.spento { border-style: dashed; background: var(--surface); opacity: 0.7; }
  .posto.spento > .pill { color: var(--seg-fg); }
  .posto.nuovo { --a: var(--cloro); border: 1.5px dashed var(--line-dashed); background: transparent; color: var(--cloro-ink); justify-content: center; align-items: center; flex-direction: row; gap: var(--space-6); min-height: 56px; font-weight: 600; }
  .posto.nuovo > span { font-size: var(--text-sm); color: inherit; }
  .posto.nuovo:hover { background: var(--cloro-soft); border-color: var(--cloro); }
</style>
