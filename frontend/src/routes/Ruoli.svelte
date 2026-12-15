<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import Icona from '../components/Icona.svelte';
  import Azione from '../components/Azione.svelte';
  import BarraSalva from '../components/BarraSalva.svelte';
  import Fumetto from '../components/Fumetto.svelte';
  import Avatar from '../components/Avatar.svelte';
  import ElencoModificabile from '../components/ElencoModificabile.svelte';
  import EliminazionePesante from '../components/EliminazionePesante.svelte';
  import Foglio from '../components/Foglio.svelte';
  import { api, ErroreApi, messaggioErrore, type EliminazioneRuolo, type PaginaRuoli, type Permesso } from '../lib/api';
  import { righeBlocco } from '../lib/blocco';
  import { contaModifiche } from '../lib/salvataggio';
  import { sessione } from '../lib/sessione.svelte';
  import { CARICO } from '../lib/testi';

  /**
   * I ruoli in lista (ADR 0010, 0024): a sinistra i ruoli (predefiniti e creati dalla società), a destra i permessi del
   * ruolo scelto e chi lo ha. Regge anche 20 o 40 ruoli: si scorre solo in verticale. Per confrontare 2 o 3 ruoli c'è
   * la vista affiancata, con le differenze evidenziate. Le modifiche valgono subito per tutti, senza rifare il login.
   */
  let { nuovo = 0 }: { nuovo?: number } = $props();

  type R = PaginaRuoli['ruoli'][number];
  let pagina = $state<PaginaRuoli | null>(null);
  let scelto = $state('');
  let bozza = $state<{ nome: string; descrizione: string; permessi: Permesso[] } | null>(null);
  let rinomina = $state(false);
  let q = $state('');
  let confronto = $state(false);
  let scelti = $state<string[]>([]);
  let soloDiff = $state(false);
  /** La finestra dell'eliminazione pesante: il ruolo, il sostituto scelto («» = nessun ruolo) e le conseguenze del server. */
  let pesante = $state<{ ruolo: R; sostituto: string; info: EliminazioneRuolo } | null>(null);
  let assegna = $state<{ accountId: string; impiantoId: string }>({ accountId: '', impiantoId: '' });
  let fogliaPersona = $state(false);
  let erroreFoglio = $state('');
  let inCorso = $state(false);
  let errore = $state('');
  let messaggio = $state('');

  async function carica(seleziona?: string) {
    try {
      pagina = await api.ruoli();
      const c = seleziona ?? scelto;
      apri(pagina.ruoli.find((r) => r.codice === c) ?? pagina.ruoli.find((r) => r.codice === 'COORDINATORE') ?? pagina.ruoli[0]);
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }
  carica();

  function apri(r: R | undefined) {
    if (!r) return;
    scelto = r.codice;
    bozza = { nome: r.nome, descrizione: r.descrizione ?? '', permessi: [...r.permessi] };
    rinomina = false;
    pesante = null;
  }
  const ruolo = $derived(pagina?.ruoli.find((r) => r.codice === scelto) ?? null);
  const gruppi = $derived(pagina ? [...new Set(pagina.permessi.map((p) => p.gruppo))].map((g) => ({ nome: g, permessi: pagina!.permessi.filter((p) => p.gruppo === g) })) : []);
  const cambiato = $derived(!!ruolo && !!bozza && (bozza.nome !== ruolo.nome || bozza.descrizione !== (ruolo.descrizione ?? '')
    || bozza.permessi.length !== ruolo.permessi.length || bozza.permessi.some((p) => !ruolo.permessi.includes(p))));
  /** Quante cose sono cambiate nel ruolo scelto: nome, descrizione e ogni permesso acceso o spento. */
  const modifiche = $derived.by(() => {
    if (!ruolo || !bozza) return 0;
    const come = (nome: string, descrizione: string, permessi: Permesso[]) => ({ nome, descrizione, ...Object.fromEntries((pagina?.permessi ?? []).map((p) => [p.codice, permessi.includes(p.codice)])) });
    return contaModifiche(come(ruolo.nome, ruolo.descrizione ?? '', ruolo.permessi), come(bozza.nome, bozza.descrizione, bozza.permessi));
  });
  const persone = (n: number) => (n ? `${n} ${n === 1 ? 'persona' : 'persone'}` : 'nessuno, ancora');
  const dove = (id: string | null) => (id ? `solo nell'impianto ${pagina?.impianti.find((i) => i.id === id)?.nome ?? ''}` : 'in tutti gli impianti');
  const haPermesso = (r: R, p: PaginaRuoli['permessi'][number]) => (!r.modificabile ? p.potere : r.permessi.includes(p.codice));

  async function esegui(azione: () => Promise<unknown>, fatto: string, seleziona?: string) {
    errore = '';
    messaggio = '';
    try {
      await azione();
      await carica(seleziona);
      await sessione.aggiorna();
      messaggio = fatto;
      return true;
    } catch (e) {
      errore = messaggioErrore(e);
      return false;
    }
  }
  function alterna(p: Permesso) {
    if (!bozza) return;
    bozza.permessi = bozza.permessi.includes(p) ? bozza.permessi.filter((x) => x !== p) : [...bozza.permessi, p];
  }
  const salva = () => esegui(() => api.modificaRuolo(scelto, { nome: bozza!.nome.trim(), descrizione: bozza!.descrizione.trim() || null, permessi: bozza!.permessi }),
    `«${bozza!.nome}» salvato: vale da subito.`);

  // ── Nuovo, duplica, elimina ───────────────────────────────────────────
  function nomeLibero(base: string) {
    const usati = new Set(pagina?.ruoli.map((r) => r.nome.toLowerCase()));
    if (!usati.has(base.toLowerCase())) return base;
    for (let i = 2; ; i++) if (!usati.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
  }
  async function crea(nome: string, copiaDa: string | null, descrizione: string | null, fatto: string) {
    let codice = '';
    const ok = await esegui(async () => { codice = (await api.creaRuolo({ nome, descrizione, copiaDa })).codice; }, fatto);
    if (ok) {
      confronto = false;
      q = '';
      apri(pagina?.ruoli.find((r) => r.codice === codice));
      if (!copiaDa) rinomina = true;
    }
  }
  let ultimoNuovo = 0;
  $effect(() => {
    if (nuovo > ultimoNuovo && pagina) {
      ultimoNuovo = nuovo;
      crea(nomeLibero('Nuovo ruolo'), null, 'Scegli i permessi qui sotto e dagli un nome.', 'Ruolo creato senza permessi: dagli un nome e accendi quelli che servono.');
    }
  });
  const duplica = () => crea(nomeLibero(`${ruolo!.nome} (copia)`), ruolo!.codice, ruolo!.descrizione, `Copia di «${ruolo!.nome}» creata.`);
  const personeChe = (n: number) => `${n} ${n === 1 ? 'persona' : 'persone'}`;
  /** Il cestino della `.sez-t`: senza persone due tocchi; con persone la finestra, con le conseguenze del server. */
  async function eliminaRuolo() {
    const r = ruolo!;
    errore = '';
    messaggio = '';
    try {
      if (pesanteDa(r)) {
        const info = await api.eliminazioneRuolo(r.codice);
        pesante = { ruolo: r, sostituto: '', info };
        return;
      }
      await api.eliminaRuolo(r.codice);
      await carica('');
      await sessione.aggiorna();
      messaggio = `Ruolo «${r.nome}» eliminato.`;
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }
  const pesanteDa = (r: R) => r.eliminazionePesante ?? r.persone.length > 0;
  /** Cambia il ruolo al suo posto: le conseguenze si rileggono dal server, la finestra resta aperta. */
  async function cambiaSostituto(sostituto: string) {
    if (!pesante) return;
    pesante.sostituto = sostituto;
    try {
      const info = await api.eliminazioneRuolo(pesante.ruolo.codice, sostituto || null);
      if (pesante && pesante.sostituto === sostituto) pesante.info = info;
    } catch (e) {
      errore = messaggioErrore(e);
    }
  }
  /** «Elimina il ruolo»: una sola chiamata, il server sposta le persone e toglie il ruolo in una transazione. */
  async function eliminaPesante() {
    const { ruolo: r, sostituto, info } = pesante!;
    await api.eliminaRuolo(r.codice, { sostituto: sostituto || null, pesante: true });
    const nomeSost = pagina?.ruoli.find((x) => x.codice === sostituto)?.nome;
    const n = info.persone;
    pesante = null;
    await carica('');
    await sessione.aggiorna();
    messaggio = nomeSost
      ? `«${r.nome}» eliminato: ${n === 1 ? '1 persona ha' : `${n} persone hanno`} ora «${nomeSost}».`
      : `«${r.nome}» eliminato: ${n === 1 ? '1 persona è rimasta senza questo ruolo' : `${n} persone sono rimaste senza questo ruolo`}.`;
  }
  const altriRuoli = $derived(pesante && pagina ? pagina.ruoli.filter((r) => r.codice !== pesante!.ruolo.codice && r.codice !== 'ADMIN') : []);

  // ── Chi ha il ruolo ───────────────────────────────────────────────────
  function apriPersona() {
    assegna = { accountId: '', impiantoId: '' };
    erroreFoglio = '';
    fogliaPersona = true;
  }
  async function daiRuolo(e: SubmitEvent) {
    e.preventDefault();
    if (!ruolo || !assegna.accountId || inCorso) return;
    inCorso = true;
    erroreFoglio = '';
    try {
      await api.assegnaRuolo(ruolo.codice, assegna.accountId, assegna.impiantoId || null);
      await carica();
      await sessione.aggiorna();
      messaggio = 'Ruolo dato: vale da subito.';
      fogliaPersona = false;
    } catch (err) {
      erroreFoglio = messaggioErrore(err);
    } finally {
      inCorso = false;
    }
  }
  /** Il cestino di una persona (due tocchi): un 409 (il proprio ruolo di admin) torna come testo sotto la riga. */
  async function togli(p: R['persone'][number]): Promise<string | undefined> {
    errore = '';
    messaggio = '';
    try {
      await api.togliRuolo(p.assegnazioneId);
      await carica();
      await sessione.aggiorna();
      messaggio = `Ruolo rimosso a ${p.nome} ${p.cognome}.`;
    } catch (e) {
      if (e instanceof ErroreApi && e.status === 409) return e.message;
      errore = messaggioErrore(e);
    }
  }
  const righePersone = $derived((ruolo?.persone ?? []).map((p) => ({ ...p, id: p.assegnazioneId })));

  // ── Elenco e confronto ────────────────────────────────────────────────
  const filtrati = $derived((pagina?.ruoli ?? []).filter((r) => !q.trim() || r.nome.toLowerCase().includes(q.trim().toLowerCase())));
  const sezioni = $derived([
    { nome: 'Predefiniti', ruoli: filtrati.filter((r) => r.diSistema) },
    { nome: 'Creati dalla società', ruoli: filtrati.filter((r) => !r.diSistema) },
  ].filter((s) => s.ruoli.length));
  function tocca(r: R) {
    if (!confronto) return apri(r);
    scelti = scelti.includes(r.codice) ? scelti.filter((c) => c !== r.codice) : scelti.length >= 3 ? [...scelti.slice(1), r.codice] : [...scelti, r.codice];
  }
  function apriConfronto() {
    const altro = pagina!.ruoli.find((r) => r.codice !== scelto && r.modificabile)?.codice;
    scelti = [scelto, ...(altro ? [altro] : [])];
    confronto = true;
  }
  const ruoliConfronto = $derived(scelti.map((c) => pagina?.ruoli.find((r) => r.codice === c)).filter((r): r is R => !!r));
  const righeConfronto = $derived(gruppi.map((g) => ({
    nome: g.nome,
    righe: g.permessi.map((p) => {
      const v = ruoliConfronto.map((r) => haPermesso(r, p));
      return { p, v, diversa: v.some((x) => x !== v[0]) };
    }).filter((x) => !soloDiff || x.diversa),
  })).filter((g) => g.righe.length));

  const disponibili = $derived(pagina && ruolo ? pagina.account.filter((a) => a.attivo && !ruolo.persone.some((p) => p.accountId === a.accountId && (p.impiantoId ?? '') === assegna.impiantoId)) : []);
</script>

{#if messaggio && !cambiato}<p class="msg ok" data-testid="messaggio" use:annunciando={{ testo: messaggio, tipo: 'ok' }}>{messaggio}</p>{/if}
{#if errore}<p class="msg err" data-testid="messaggio" use:annunciando={{ testo: errore, tipo: 'err' }}>{errore}</p>{/if}

{#if pagina && ruolo && bozza}
  <div class="due-c" id="imp-ruoli">
    <div class="card lista">
      <div class="testa-l">
        <label class="cerca"><Icona nome="cerca" /><span class="sr">Cerca un ruolo</span><input class="inp" bind:value={q} placeholder="Cerca un ruolo" /></label>
        {#if confronto}<span class="muted small">Scegli da 2 a 3 ruoli da mettere a confronto.</span>{/if}
      </div>
      {#each sezioni as s (s.nome)}
        <span class="sez-l">{s.nome}</span>
        {#each s.ruoli as r (r.codice)}
          <button type="button" class="voce-r" aria-pressed={confronto ? scelti.includes(r.codice) : r.codice === scelto} onclick={() => tocca(r)}>
            {#if confronto}<span class="scelta" class:on={scelti.includes(r.codice)}><Icona nome="check" /></span>{/if}
            <span class="t"><b>{r.nome}</b><span>{persone(r.persone.length)}</span></span>
          </button>
        {/each}
      {:else}
        <p class="muted small nessuno">Nessun ruolo con «{q.trim()}».</p>
      {/each}
      <div class="piede-l">
        {#if confronto}<button type="button" class="btn btn-sm btn-secondary grow" onclick={() => (confronto = false)}><Icona nome="chiudi" />Chiudi il confronto</button>
        {:else}<button type="button" class="btn btn-sm btn-secondary grow" onclick={apriConfronto}><Icona nome="scambio" />Confronta i ruoli</button>{/if}
      </div>
    </div>

    {#if !confronto}
      <div class="destra">
        <section class="card sez" aria-label="Permessi del ruolo">
          <div class="sez-t">
            {#if rinomina && ruolo.modificabile}
              <span class="nomina"><input class="inp" bind:value={bozza.nome} aria-label="Nome del ruolo" /><input class="inp" bind:value={bozza.descrizione} placeholder="Descrizione (facoltativa)" aria-label="Descrizione" /></span>
              <button type="button" class="btn btn-sm btn-secondary" onclick={() => (rinomina = false)}><Icona nome="check" />Usa il nome</button>
            {:else}
              <span class="titolo"><span class="riga-t"><h2 title={bozza.nome}>{bozza.nome}</h2>{#if ruolo.modificabile}<Fumetto tema="quando valgono le modifiche">Le modifiche ai permessi valgono da subito per tutti quelli che hanno questo ruolo, appena salvate, senza rifare il login.</Fumetto>{/if}</span>{#if bozza.descrizione && bozza.descrizione.length <= 60}<span class="spiega">{bozza.descrizione}</span>{/if}</span>
              {#if bozza.descrizione.length > 60}<Fumetto tema="il ruolo">{bozza.descrizione}</Fumetto>{/if}
              {#if ruolo.modificabile}<Azione icona="matita" etichetta={`Rinomina il ruolo «${ruolo.nome}»`} onclick={() => (rinomina = true)} />{/if}
              <Azione icona="copia" etichetta={`Duplica il ruolo «${ruolo.nome}»`} onclick={duplica} />
              {#if !ruolo.diSistema && ruolo.eliminabile !== false}
                {#if pesanteDa(ruolo)}<Azione icona="cestino" tono="danger" etichetta={`Elimina il ruolo «${ruolo.nome}»…`} onclick={eliminaRuolo} />
                {:else}<Azione icona="cestino" tono="danger" etichetta={`Elimina il ruolo «${ruolo.nome}»`} conferma="Elimina?" onclick={eliminaRuolo} />{/if}
              {/if}
            {/if}
          </div>
          {#if ruolo.diSistema}<div class="nota">{ruolo.modificabile ? 'È un ruolo predefinito: si può cambiare ma non eliminare.' : 'Admin ha sempre tutti i permessi: non si possono togliere.'}</div>{/if}
          <div class="nota corta"><span class="t-c">Ognuno vede già i propri turni.</span><Fumetto tema="cosa vede chiunque">Chiunque abbia un ruolo vede già i propri turni, il piano vasca, il tornello e lista e presenze dei propri turni.</Fumetto></div>
          {#each gruppi as g (g.nome)}
            <div class="gruppo-p">{g.nome}<span class="n">{g.permessi.filter((p) => (!ruolo.modificabile ? p.potere : bozza!.permessi.includes(p.codice))).length} su {g.permessi.length}</span></div>
            {#each g.permessi as p (p.codice)}
              {@const on = !ruolo.modificabile ? p.potere : bozza.permessi.includes(p.codice)}
              <div class="perm"><span class="t"><b>{p.nome}</b>{#if p.descrizione}<Fumetto tema={p.nome}>{p.descrizione}</Fumetto>{/if}</span>
                <button type="button" class="switch" role="switch" aria-checked={on} aria-label={p.nome} disabled={!ruolo.modificabile} onclick={() => alterna(p.codice)}><span></span></button></div>
            {/each}
          {/each}
        </section>

        <section class="card sez" aria-label="Chi ha questo ruolo">
          <div class="sez-t"><h2>Chi lo ha</h2><span class="spiega">{persone(ruolo.persone.length)}</span></div>
          <div class="persone">
            <ElencoModificabile
              elementi={righePersone}
              riordinabile={false}
              haInterruttore={() => false}
              conferma="Rimuovi?"
              nome={(p) => `${p.nome} ${p.cognome}`}
              etichettaElimina={(p) => `Rimuovi «${ruolo.nome}» a ${p.nome} ${p.cognome}`}
              nomeElemento="persona"
              articolo="una"
              riga={rigaPersona}
              onaggiungi={apriPersona}
              onelimina={togli}
            />
          </div>
        </section>
      </div>
    {:else}
      <div class="destra">
        <section class="card sez confronto">
          <div class="sez-t"><h2>Confronto</h2><Fumetto tema="il confronto">In giallo i permessi in cui i ruoli scelti sono diversi.</Fumetto><span class="grow"></span>
            <label class="riga-switch corto"><span class="spiega">Solo le differenze</span><button type="button" class="switch" role="switch" aria-checked={soloDiff} aria-label="Solo le differenze" onclick={() => (soloDiff = !soloDiff)}><span></span></button></label></div>
          <div class="tabella">
            <div class="conf" style="grid-template-columns: minmax(220px, 1fr) repeat({Math.max(1, ruoliConfronto.length)}, 130px)">
              <div class="h primo">Permesso</div>
              {#each ruoliConfronto as r (r.codice)}<div class="h">{r.nome}<span>{persone(r.persone.length)}</span></div>{/each}
              {#each righeConfronto as g (g.nome)}
                <div class="g">{g.nome}</div>
                {#each g.righe as x (x.p.codice)}
                  <div class="c perm-c" class:diversa={x.diversa}><span class="nome-p"><b>{x.p.nome}</b>{#if x.p.descrizione}<Fumetto tema={x.p.nome}>{x.p.descrizione}</Fumetto>{/if}</span></div>
                  {#each x.v as v, i (i)}<div class="c" class:diversa={x.diversa}>{#if v}<span class="si" aria-label="sì"><Icona nome="check" /></span>{:else}<span class="no" aria-label="no"></span>{/if}</div>{/each}
                {/each}
              {:else}
                <div class="g">Nessuna differenza tra i ruoli scelti.</div>
              {/each}
            </div>
          </div>
        </section>
      </div>
    {/if}
  </div>

  <BarraSalva {modifiche} valida={!!bozza.nome.trim()} onannulla={() => apri(ruolo)} onsalva={salva} />
{:else if !errore}
  <p class="muted">{CARICO}</p>
{/if}

{#snippet rigaPersona(p: R['persone'][number] & { id: string })}
  <Avatar iniziali={(p.nome[0] ?? '') + (p.cognome[0] ?? '')} misura={36} />
  <span class="col"><strong class="nome">{p.nome} {p.cognome}</strong><span class="muted small">{dove(p.impiantoId)}</span></span>
{/snippet}

{#if fogliaPersona && ruolo && pagina}
  <Foglio titolo={`Dai il ruolo «${ruolo.nome}»`} chiudi={() => (fogliaPersona = false)} troncaTitolo>
    <form class="campi" onsubmit={daiRuolo}>
      <label class="field"><span class="lbl">Persona</span>
        <select class="inp" bind:value={assegna.accountId}><option value="" disabled>Scegli una persona…</option>
          {#each disponibili as a (a.accountId)}<option value={a.accountId}>{a.cognome} {a.nome}</option>{/each}</select></label>
      {#if pagina.impianti.length > 1}
        <label class="field"><span class="lbl">Dove</span>
          <select class="inp" bind:value={assegna.impiantoId}><option value="">In tutti gli impianti</option>{#each pagina.impianti as i (i.id)}<option value={i.id}>Solo {i.nome}</option>{/each}</select></label>
      {/if}
      {#if erroreFoglio}<p class="msg err nomargin" data-testid="messaggio" use:annunciando={{ testo: erroreFoglio, tipo: 'err' }}>{#each righeBlocco(erroreFoglio) as r, k (k)}<span class="riga-b">{#if r.attacco}<b>{r.attacco}</b>{' '}{/if}{r.resto}{' '}</span>{/each}</p>{/if}
      <div class="azioni-foglio">
        <button type="button" class="btn btn-secondary" onclick={() => (fogliaPersona = false)}>Annulla</button>
        <button type="submit" class="btn btn-accent" disabled={!assegna.accountId || inCorso}><Icona nome="piu" />Dai il ruolo</button>
      </div>
    </form>
  </Foglio>
{/if}

{#if pesante}
  <EliminazionePesante
    titolo={`Eliminare il ruolo «${pesante.ruolo.nome}»?`}
    conseguenze={pesante.info.conseguenze}
    blocco={pesante.info.bloccata ? pesante.info.motivoBlocco ?? 'Non si può eliminare.' : undefined}
    azione="Elimina il ruolo"
    onconferma={eliminaPesante}
    onannulla={() => (pesante = null)}
  >
    {#snippet scelta()}
      <label class="field"><span class="lbl">Al suo posto</span>
        <select class="inp" aria-label={`Al suo posto: ruolo da dare al posto di «${pesante!.ruolo.nome}»`} value={pesante!.sostituto} onchange={(e) => cambiaSostituto(e.currentTarget.value)}>
          <option value="">Nessun ruolo</option>
          {#each altriRuoli as r (r.codice)}<option value={r.codice}>{r.nome}</option>{/each}
        </select></label>
    {/snippet}
  </EliminazionePesante>
{/if}

<style>
  .campi { display: flex; flex-direction: column; gap: var(--space-14); }
  .campi .inp { height: 44px; appearance: auto; }
  .azioni-foglio { display: flex; justify-content: flex-end; gap: var(--space-10); flex-wrap: wrap; }
  .riga-b { display: inline; }
  .col { display: flex; flex-direction: column; min-width: 0; max-width: 100%; }
  .col .nome { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 479px) { .col .nome { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; } }
  .nome-p { display: flex; align-items: center; gap: var(--space-4); }
  .nota.corta { display: flex; align-items: center; gap: var(--space-4); white-space: nowrap; }
  .t-c { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .due-c { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: var(--space-20); align-items: start; }
  .lista { padding: 0; overflow: hidden; display: flex; flex-direction: column; }
  .testa-l { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-12); border-bottom: 1px solid var(--line); }
  .cerca { position: relative; display: block; }
  .cerca :global(.ic) { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); width: 18px; height: 18px; color: var(--muted); }
  .cerca .inp { width: 100%; box-sizing: border-box; padding-left: 38px; height: 40px; }
  .sez-l { padding: var(--space-8) var(--space-14) var(--space-4); font-size: 11px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: var(--muted); }
  .voce-r { display: flex; align-items: center; gap: var(--space-10); width: 100%; padding: 9px var(--space-14); border: none; border-left: 3px solid transparent; background: none;
    font: inherit; color: var(--ink); text-align: left; cursor: pointer; }
  .voce-r:hover { background: var(--carta); }
  .voce-r[aria-pressed='true'] { background: var(--cloro-soft); border-left-color: var(--cloro); }
  .voce-r .t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .voce-r .t b { font-size: var(--text-md); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .voce-r .t span { font-size: var(--text-xs); color: var(--muted); }
  .scelta { width: 20px; height: 20px; border-radius: 6px; border: 1.5px solid var(--line-strong); background: var(--surface); display: grid; place-items: center; flex-shrink: 0; color: var(--on-cloro); }
  .scelta :global(.ic) { width: 12px; height: 12px; visibility: hidden; }
  .scelta.on { background: var(--cloro); border-color: var(--cloro); }
  .scelta.on :global(.ic) { visibility: visible; }
  .nessuno { margin: 0; padding: var(--space-10) var(--space-14); }
  .piede-l { padding: var(--space-10) var(--space-12); border-top: 1px solid var(--line); display: flex; gap: var(--space-8); }
  .piede-l .btn { justify-content: center; }
  .destra { display: flex; flex-direction: column; gap: var(--space-14); min-width: 0; }
  .riga-t { display: flex; align-items: center; gap: var(--space-6); min-width: 0; }
  .titolo { display: flex; flex-direction: column; gap: 2px; flex: 1 1 220px; min-width: 0; }
  .titolo h2 { min-width: 0; overflow-wrap: normal; word-break: normal; }
  /* sul telefono matita, copia e cestino stanno sulla riga del nome, che si accorcia */
  @media (max-width: 479px) { .destra .sez-t { flex-wrap: nowrap; gap: var(--space-4); } .destra .sez-t > :global(.azione), .destra .sez-t > :global(.fumetto) { flex-shrink: 0; } .titolo { flex: 1 1 0; } }
  @media (max-width: 479px) { .titolo h2 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } }
  .nomina { display: flex; gap: var(--space-8); flex: 1; flex-wrap: wrap; }
  .nomina .inp { height: 38px; flex: 1 1 200px; }
  .nota { padding: var(--space-8) var(--space-16); font-size: var(--text-xs); color: var(--muted); border-bottom: 1px solid var(--line-soft); }
  .gruppo-p { display: flex; gap: var(--space-8); padding: var(--space-8) var(--space-16); background: var(--carta); font-size: 11px; font-weight: 700; letter-spacing: 0.07em;
    text-transform: uppercase; color: var(--muted); border-top: 1px solid var(--line-soft); }
  .gruppo-p .n { margin-left: auto; font-family: var(--font-mono); letter-spacing: 0; }
  .perm { display: flex; align-items: center; gap: var(--space-14); padding: 11px var(--space-16); border-top: 1px solid var(--line-soft); }
  .perm .t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .perm .t b { font-size: var(--text-md); font-weight: 600; }
  .perm .t { flex-direction: row; align-items: center; gap: var(--space-4); }
  .persone { padding: var(--space-4) var(--space-16) var(--space-4); }
  .corto { min-height: 0; gap: var(--space-10); }
  .tabella { overflow-x: auto; }
  .conf { display: grid; font-size: var(--text-md); min-width: 480px; }
  .conf .h { padding: var(--space-12) var(--space-10); border-bottom: 1px solid var(--line); font-weight: 700; display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; }
  .conf .h span { font-size: var(--text-xs); font-weight: 500; color: var(--muted); }
  .conf .h.primo { align-items: flex-start; padding-left: var(--space-16); font-size: 11px; letter-spacing: 0.07em; text-transform: uppercase; color: var(--muted); }
  .conf .c { padding: 9px var(--space-10); border-top: 1px solid var(--line-soft); display: flex; align-items: center; justify-content: center; }
  .conf .perm-c { justify-content: flex-start; flex-direction: column; align-items: flex-start; padding-left: var(--space-16); }
  .conf .perm-c span { font-size: var(--text-xs); color: var(--muted); }
  .conf .c.diversa { background: var(--warn-bg); }
  .conf .g { grid-column: 1 / -1; padding: var(--space-8) var(--space-16); background: var(--carta); font-size: 11px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase;
    color: var(--muted); border-top: 1px solid var(--line-soft); }
  .si { width: 22px; height: 22px; border-radius: 50%; background: var(--cloro); display: grid; place-items: center; color: var(--on-cloro); }
  .si :global(.ic) { width: 12px; height: 12px; }
  .no { width: 22px; height: 2px; border-radius: 1px; background: var(--line-strong); }
  @media (max-width: 900px) { .due-c { grid-template-columns: 1fr; } }
</style>
