<script lang="ts">
  import { annunciando } from '../lib/annuncia';
  import { onMount } from 'svelte';
  import QRCode from 'qrcode';
  import { api } from '../lib/api';
  import { indirizzoPerTelefono } from '../lib/lettore.svelte';
  import { tema as temaPreferenza, CHIAVE_TEMA } from '../lib/tema.svelte';
  import Marchio from '../components/Marchio.svelte';
  import Icona from '../components/Icona.svelte';
  import Annunciatore from '../components/Annunciatore.svelte';
  import { NOMI_APP, STATI, VERSIONI, apribile, misuraCornice, scala, versione, type App, type Versione } from './versioni';

  /** Account demo per l'accesso rapido (password di tutti: demo1234, vedi db/demo). */
  const ACCOUNT: Record<App, { email: string; nome: string }[]> = {
    gestionale: [
      { email: 'segreteria@demo.leone', nome: 'Segreteria' },
      { email: 'coordinatore@demo.leone', nome: 'Coordinatore' },
      { email: 'admin@demo.leone', nome: 'Amministratore' },
      { email: 'staff@demo.leone', nome: 'Staff spogliatoi (Luca)' },
      { email: 'federico.mauri@demo.leone', nome: 'Istruttore (Federico)' },
    ],
    famiglie: [],
  };
  const PASSWORD_DEMO = 'demo1234';

  let scelta = $state<Versione | undefined>(versione(new URLSearchParams(location.search).get('v')));
  let orizzontale = $state(new URLSearchParams(location.search).get('o') === '1');
  let demo = $state(false);
  let chi = $state('');
  let giro = $state(0);
  let qr = $state<{ img: string; url: string } | null>(null);
  let msg = $state('');
  let palco = $state<HTMLElement | undefined>();
  let spazio = $state({ larghezza: 0, altezza: 0 });

  const cornice = $derived(scelta ? misuraCornice(scelta, orizzontale) : undefined);
  const fattore = $derived(cornice ? scala(cornice, spazio) : 1);

  onMount(() => {
    api.ambiente().then((a) => (demo = a.demo)).catch(() => {});
    api.me().then((m) => (chi = m.email)).catch(() => {});
    const torna = () => {
      const p = new URLSearchParams(location.search);
      scelta = versione(p.get('v'));
      orizzontale = p.get('o') === '1';
      qr = null;
    };
    addEventListener('popstate', torna);
    // la scelta del tema fatta in un'altra scheda (o dentro la cornice) vale subito anche qui
    const tema = (e: StorageEvent) => { if (e.key === null || e.key === CHIAVE_TEMA) temaPreferenza.ricarica(); };
    addEventListener('storage', tema);
    return () => { removeEventListener('popstate', torna); removeEventListener('storage', tema); };
  });

  // lo spazio del palco, per rimpicciolire la cornice quando la finestra è piccola
  $effect(() => {
    if (!palco) return;
    const ro = new ResizeObserver(([e]) => (spazio = { larghezza: e.contentRect.width, altezza: e.contentRect.height }));
    ro.observe(palco);
    return () => ro.disconnect();
  });

  function scrivi(v: Versione | undefined, oriz = orizzontale) {
    const u = new URL(location.href);
    u.search = '';
    if (v) u.searchParams.set('v', v.id);
    if (v?.ruotabile && oriz) u.searchParams.set('o', '1');
    history.pushState(null, '', u);
  }

  function apri(v: Versione) {
    if (!apribile(v)) return;
    scelta = v;
    qr = null;
    msg = '';
    scrivi(v);
  }

  function home() {
    scelta = undefined;
    qr = null;
    scrivi(undefined);
  }

  function ruota() {
    orizzontale = !orizzontale;
    scrivi(scelta, orizzontale);
  }

  async function mostraQr() {
    if (!scelta) return;
    if (qr) return void (qr = null);
    const { url, localhost } = indirizzoPerTelefono();
    const completo = url + scelta.indirizzo;
    qr = { img: await QRCode.toDataURL(completo, { margin: 1, width: 220 }), url: completo };
    msg = localhost ? 'Il PC non ha un indirizzo nella rete locale: il telefono non lo raggiunge. Avvia con avvia.cmd.' : '';
  }

  async function entraCome(email: string) {
    if (!email) return;
    msg = '';
    try {
      if (chi) await api.logout().catch(() => {});
      const me = await api.login(email, PASSWORD_DEMO);
      chi = me.email;
      giro++;
    } catch {
      msg = 'Accesso non riuscito: il backend è acceso con il profilo demo?';
    }
  }

  async function esci() {
    await api.logout().catch(() => {});
    chi = '';
    giro++;
  }

  const gruppi: App[] = ['gestionale', 'famiglie'];
</script>

{#if !scelta}
  <main class="home">
    <header class="h-testa">
      <Marchio misura={64} />
      <div>
        <h1>Leone Gestionale</h1>
        <p>Scegli cosa provare. Da ogni versione puoi passare alle altre con la barra in alto.</p>
      </div>
    </header>
    {#each gruppi as app (app)}
      <section class="gruppo-v">
        <h2>{NOMI_APP[app]}</h2>
        <div class="schede">
          {#each VERSIONI.filter((v) => v.app === app) as v (v.id)}
            <button type="button" class="scheda" disabled={!apribile(v)} onclick={() => apri(v)}>
              <span class="disegno {v.dispositivo}" aria-hidden="true"><i></i></span>
              <span class="s-testo">
                <b>{v.nome}</b>
                <span>{v.descrizione}</span>
              </span>
              <span class="s-stato">
                <span class="pill {STATI[v.stato].tag}">{STATI[v.stato].etichetta}</span>
                {#if apribile(v)}<span class="s-apri">Apri <Icona nome="dx" /></span>{/if}
              </span>
            </button>
          {/each}
        </div>
      </section>
    {/each}
    <p class="nota">Dati inventati, password degli account demo: <code>{PASSWORD_DEMO}</code>.</p>
  </main>
{:else}
  <div class="vista">
    <header class="barra-v">
      <button type="button" class="logo-b" onclick={home} aria-label="Tutte le versioni" title="Tutte le versioni"><Marchio misura={32} /></button>
      <span class="rottura" aria-hidden="true"></span>
      <label class="sel-versione">
        <span class="sr">Versione</span>
        <select class="inp" value={scelta.id} onchange={(e) => { const v = VERSIONI.find((x) => x.id === (e.currentTarget as HTMLSelectElement).value); if (v) apri(v); }}>
          {#each VERSIONI as v (v.id)}<option value={v.id} disabled={!apribile(v)}>{NOMI_APP[v.app]} · {v.nome}{apribile(v) ? '' : ` (${STATI[v.stato].etichetta.toLowerCase()})`}</option>{/each}
        </select>
      </label>
      <nav class="scelte" aria-label="Versione">
        {#each gruppi as app (app)}
          <span class="sc-gruppo">
            <span class="sc-nome">{NOMI_APP[app]}</span>
            <span class="seg sc-seg" style="grid-template-columns: repeat({VERSIONI.filter((v) => v.app === app).length}, auto)">
              {#each VERSIONI.filter((v) => v.app === app) as v (v.id)}
                <button type="button" aria-pressed={scelta.id === v.id} disabled={!apribile(v)} title={apribile(v) ? '' : STATI[v.stato].etichetta} onclick={() => apri(v)}>{v.nome}</button>
              {/each}
            </span>
          </span>
        {/each}
      </nav>
      <span class="strumenti">
        {#if scelta.ruotabile}
          <button type="button" class="btn btn-secondary btn-sm" aria-label={orizzontale ? 'Verticale' : 'Orizzontale'} title={orizzontale ? 'Verticale' : 'Orizzontale'} onclick={ruota}><Icona nome="scambio" /><span class="t-etic">{orizzontale ? 'Verticale' : 'Orizzontale'}</span></button>
        {/if}
        {#if demo && ACCOUNT[scelta.app].length}
          <label class="entra">
            <span class="sr">Entra come</span>
            <select class="inp" value="" onchange={(e) => entraCome((e.currentTarget as HTMLSelectElement).value)}>
              <option value="" disabled selected>{chi ? `Collegato: ${chi.split('@')[0]}` : 'Entra come…'}</option>
              {#each ACCOUNT[scelta.app] as a (a.email)}<option value={a.email}>{a.nome}</option>{/each}
            </select>
          </label>
          {#if chi}<button type="button" class="btn btn-secondary btn-sm" aria-label="Esci" title="Esci" onclick={esci}><Icona nome="esci" /><span class="t-etic">Esci</span></button>{/if}
        {/if}
        {#if scelta.dispositivo !== 'computer'}
          <button type="button" class="btn btn-secondary btn-sm" aria-pressed={!!qr} aria-label="Sul telefono" title="Sul telefono" onclick={mostraQr}><Icona nome="qr" /><span class="t-etic">Sul telefono</span></button>
        {/if}
        <a class="btn btn-secondary btn-sm" href={scelta.indirizzo} target="_blank" rel="noopener" aria-label="Apri da sola" title="Apri da sola"><Icona nome="freccia" /><span class="t-etic">Apri da sola</span></a>
      </span>
    </header>
    {#if msg}<p class="msg-v" data-testid="messaggio" use:annunciando={{ testo: msg, tipo: 'err' }}>{msg}</p>{/if}

    <div class="palco {scelta.dispositivo}" bind:this={palco}>
      {#key `${scelta.indirizzo}#${giro}`}
        {#if cornice}
          <div class="cornice {scelta.dispositivo}" style="width: {cornice.larghezza}px; height: {cornice.altezza}px; transform: translate(-50%, -50%) scale({fattore})">
            <iframe src={scelta.indirizzo} title="{NOMI_APP[scelta.app]} · {scelta.nome}"></iframe>
          </div>
        {:else}
          <iframe class="intera" src={scelta.indirizzo} title="{NOMI_APP[scelta.app]} · {scelta.nome}"></iframe>
        {/if}
      {/key}
      {#if qr}
        <aside class="qr-pann" aria-label="Apri sul telefono">
          <img src={qr.img} alt="Codice QR" width="220" height="220" />
          <b>Inquadralo con il telefono</b>
          <span>Telefono e PC nella stessa Wi-Fi.</span>
          <code>{qr.url}</code>
          <button type="button" class="btn btn-secondary btn-sm" onclick={() => (qr = null)}>Chiudi</button>
        </aside>
      {/if}
    </div>
  </div>
{/if}

<!-- Le regioni live dei messaggi (lib/annuncia.ts): la vetrina ha il suo punto d'ingresso, senza App.svelte. -->
<Annunciatore />

<style>
  :global(body) { margin: 0; background: var(--carta); }
  .home { max-width: 1080px; margin: 0 auto; padding: calc(var(--space-20) * 2) var(--space-20) calc(var(--space-20) * 3); display: flex; flex-direction: column; gap: calc(var(--space-16) * 2); }
  .h-testa { display: flex; align-items: center; gap: var(--space-16); min-width: 0; }
  .h-testa > :global(:first-child) { flex-shrink: 0; }
  .h-testa > div { min-width: 0; }
  .h-testa h1 { margin: 0; font-family: var(--font-display); font-size: var(--text-3xl); font-weight: 800; white-space: nowrap; }
  .h-testa p { margin: var(--space-4) 0 0; color: var(--muted); }
  .gruppo-v { display: flex; flex-direction: column; gap: var(--space-14); }
  .gruppo-v h2 { margin: 0; padding: var(--space-10) var(--space-16); font-size: var(--text-xl); font-weight: 800; border-radius: var(--radius-md);
    background: var(--cloro-soft); color: var(--cloro-ink); box-shadow: inset 4px 0 0 var(--cloro); }
  .schede { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: var(--space-14); }
  .scheda { display: grid; grid-template-columns: 92px minmax(0, 1fr); grid-template-rows: 1fr auto; gap: var(--space-10) var(--space-16); align-items: center;
    padding: var(--space-16); border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface); color: var(--ink);
    font: inherit; text-align: left; cursor: pointer; }
  .scheda:hover:not(:disabled) { border-color: var(--cloro); box-shadow: var(--shadow-seg); }
  /* una scheda spenta (da fare) è a metà opacità, come ogni cosa spenta dell'interfaccia */
  .scheda:disabled { cursor: default; opacity: 0.5; }
  .s-testo { display: flex; flex-direction: column; gap: var(--space-4); font-size: var(--text-md); color: var(--muted); }
  .s-testo b { font-size: var(--text-xl); color: var(--ink); }
  .s-stato { grid-column: 2; display: flex; align-items: center; justify-content: space-between; gap: var(--space-8); flex-wrap: wrap; }
  .s-apri { margin-left: auto; display: inline-flex; align-items: center; gap: var(--space-4); font-weight: 700; color: var(--cloro); }
  .s-apri :global(.ic) { width: 18px; height: 18px; }
  .disegno { grid-row: span 2; display: grid; place-items: center; height: 96px; }
  /* il disegno del dispositivo: le misure sono quelle della forma, i colori del design system */
  .disegno i { display: block; border: 3px solid var(--ink); border-radius: var(--radius-sm); background: var(--cloro); }
  .disegno.computer i { width: 84px; height: 54px; border-radius: var(--radius-xs); box-shadow: 0 10px 0 -6px var(--ink); }
  .disegno.telefono i { width: 40px; height: 78px; border-radius: var(--radius-sm); }
  .disegno.tablet i { width: 62px; height: 82px; border-radius: var(--radius-sm); }
  .nota { margin: 0; font-size: var(--text-sm); color: var(--muted); }

  .vista { height: 100vh; display: flex; flex-direction: column; }
  .barra-v { display: flex; align-items: center; gap: var(--space-8) var(--space-16); flex-wrap: wrap; padding: var(--space-8) var(--space-16); background: var(--surface);
    border-bottom: 1px solid var(--line); }
  .logo-b { border: none; background: none; padding: var(--space-4); border-radius: var(--radius-sm); cursor: pointer; display: flex; }
  .logo-b:hover { background: var(--cloro-soft); }
  .scelte { display: flex; gap: var(--space-20); flex-wrap: wrap; flex: 1; }
  .sc-gruppo { display: flex; align-items: center; gap: var(--space-8); }
  .sc-nome { font-size: var(--text-sm); font-weight: 700; color: var(--muted); white-space: nowrap; }
  .sc-seg button { min-height: 34px; padding: 0 var(--space-12); white-space: nowrap; }
  .sc-seg button:disabled { opacity: 0.5; cursor: default; }
  .sel-versione, .rottura { display: none; }
  .strumenti { display: flex; align-items: center; gap: var(--space-8); flex-wrap: wrap; }
  .strumenti a { text-decoration: none; }
  .strumenti .btn { white-space: nowrap; }
  .entra select { height: 36px; min-width: 190px; padding: 0 var(--space-10); font-size: var(--text-md); }
  .msg-v { margin: 0; padding: var(--space-8) var(--space-16); background: var(--warn-bg); color: var(--warn); font-size: var(--text-md); }
  .palco { position: relative; flex: 1; min-height: 0; overflow: hidden; background: var(--surface-sunken); }
  .palco.computer { display: block; background: var(--carta); }
  .intera { width: 100%; height: 100%; border: 0; display: block; background: var(--carta); }
  /* la cornice è un dispositivo: il bordo scuro è `hero` (scuro in tutti e due i temi), gli angoli sono quelli dello schermo */
  .cornice { box-sizing: content-box; padding: 14px; border-radius: 46px; background: var(--hero); box-shadow: var(--shadow-barra);
    flex-shrink: 0; transform-origin: center center; position: absolute; left: 50%; top: 50%; }
  .cornice.tablet { border-radius: 34px; }
  .cornice iframe { width: 100%; height: 100%; border: 0; display: block; border-radius: 32px; background: var(--carta); }
  .cornice.tablet iframe { border-radius: 20px; }
  .qr-pann { position: absolute; right: var(--space-20); top: var(--space-20); z-index: 5; width: 260px; display: flex; flex-direction: column; align-items: center;
    gap: var(--space-8); padding: var(--space-16); border-radius: var(--radius-lg); background: var(--surface); box-shadow: var(--shadow-barra);
    text-align: center; font-size: var(--text-md); }
  .qr-pann code { font-size: var(--text-xs); overflow-wrap: anywhere; color: var(--muted); }

  /* sotto i 360 px il titolo scende di una taglia per restare su una riga */
  @media (max-width: 359px) { .h-testa h1 { font-size: var(--text-2xl); } }
  /* telefono: la barra sta su due righe. Prima riga: logo, versione (una tendina al posto dei due segmentati) e «Apri da sola»;
     seconda: «Entra come…», «Esci» e «Sul telefono». Sotto i 480 px i pulsanti sono solo l'icona (il nome resta nell'etichetta). */
  @media (max-width: 640px) {
    .barra-v { gap: var(--space-8); padding: var(--space-8) var(--space-12); }
    .scelte { display: none; }
    .sel-versione { display: block; order: 1; flex: 1 1 0; min-width: 0; }
    .sel-versione select { width: 100%; height: 36px; padding: 0 var(--space-10); font-size: var(--text-md); }
    .rottura { display: block; order: 3; flex: 0 0 100%; height: 0; }
    .strumenti { display: contents; }
    .strumenti > a { order: 2; }
    .strumenti > :not(a) { order: 4; }
    .strumenti > .entra { flex: 1 1 0; min-width: 0; }
    .entra select { width: 100%; min-width: 0; }
    .t-etic { display: none; }
  }
</style>
