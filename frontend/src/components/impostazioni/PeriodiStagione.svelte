<script lang="ts">
  import ElencoModificabile from '../ElencoModificabile.svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, ErroreApi, messaggioErrore, type Periodo, type Stagione } from '../../lib/api';
  import { periodoBreve } from '../../lib/date';
  import { quanti } from '../../lib/plurali';

  /**
   * I periodi di una stagione (ADR 0026): una campagna può riguardare un periodo (il 1° periodo, il 2°…) e non tutta la
   * stagione. Elenco modificabile dentro la card della stagione: nome e date (devono stare nella stagione e non
   * accavallarsi), «Aggiungi un periodo…» e il cestino a due tocchi. Un periodo usato da una campagna non si elimina:
   * sotto la riga c'è il motivo (`motivoBlocco`). Senza periodi la stagione è un periodo solo.
   */
  let { stagione, modificabile }: { stagione: Stagione; modificabile: boolean } = $props();

  let periodi = $state<Periodo[]>([]);
  let caricato = $state(false);
  /** Un solo messaggio per vista: l'ultimo esito o errore. */
  let msg = $state<{ tipo: 'ok' | 'err'; testo: string } | null>(null);
  let foglio = $state<{ id: string | null } | null>(null);
  let nome = $state('');
  let dal = $state('');
  let al = $state('');

  let ultima = 0;
  async function carica() {
    const n = ++ultima;
    const id = stagione.id;
    try {
      const p = await api.periodi(id);
      if (n === ultima) periodi = Array.isArray(p) ? [...p].sort((a, b) => a.dal.localeCompare(b.dal)) : [];
    } catch (e) {
      if (n === ultima) msg = { tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare i periodi.') };
    } finally {
      if (n === ultima) caricato = true;
    }
  }
  $effect(() => {
    void stagione.id;
    caricato = false;
    periodi = [];
    msg = null;
    void carica();
  });

  const aperto = $derived(foglio?.id ? periodi.find((p) => p.id === foglio!.id) ?? null : null);
  function nuovo() {
    nome = '';
    dal = stagione.dal;
    al = stagione.al;
    foglio = { id: null };
  }
  function apri(p: Periodo) {
    nome = p.nome;
    dal = p.dal;
    al = p.al;
    foglio = { id: p.id };
  }
  const dentro = $derived(!!dal && !!al && dal >= stagione.dal && al <= stagione.al && dal <= al);
  const manca = $derived(!nome.trim() ? 'Scrivi il nome del periodo.' : !dal || !al ? 'Scegli le date.' : dal > al ? 'La fine non può venire prima dell\'inizio.' : !dentro ? 'Le date devono stare dentro la stagione.' : '');

  async function salva() {
    const corpo = { nome: nome.trim(), dal, al };
    msg = null;
    if (aperto) await api.modificaPeriodo(stagione.id, aperto.id, corpo);
    else await api.nuovoPeriodo(stagione.id, corpo);
    msg = { tipo: 'ok', testo: aperto ? `Periodo «${corpo.nome}» salvato.` : `Periodo «${corpo.nome}» aggiunto.` };
    await carica();
  }

  /** Il cestino: se il periodo è usato dice il motivo senza chiamare il server; un 409 lo dice il server. */
  async function elimina(p: Periodo): Promise<string | void> {
    msg = null;
    if (!p.eliminabile) return p.motivoBlocco || 'Non si può eliminare: il periodo è usato da una campagna.';
    try {
      await api.eliminaPeriodo(stagione.id, p.id);
      msg = { tipo: 'ok', testo: `Periodo «${p.nome}» eliminato.` };
      await carica();
    } catch (e) {
      if (e instanceof ErroreApi && e.status === 409) return e.message;
      msg = { tipo: 'err', testo: messaggioErrore(e) };
    }
  }
</script>

<div class="periodi" id="imp-periodi">
  <div class="titolo"><b>Periodi</b>
    <Fumetto tema="i periodi della stagione">Una campagna di iscrizione può riguardare un periodo della stagione (il 1° periodo, il 2°…). Il prezzo dell'abbonamento si calcola in proporzione. Senza periodi la stagione è un periodo solo.</Fumetto></div>
  {#if msg}<MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />{/if}
  {#if caricato}
    <ElencoModificabile
      elementi={periodi}
      {modificabile}
      riordinabile={false}
      nome={(p) => p.nome}
      nomeElemento="periodo"
      haInterruttore={() => false}
      soloCestino
      riga={rigaPeriodo}
      onaggiungi={nuovo}
      onapri={apri}
      onelimina={elimina}
      testoVuoto="Nessun periodo: la stagione è un periodo solo."
    />
    {#if periodi.length}<p class="muted small nomargin">Senza periodi la stagione è un periodo solo.</p>{/if}
  {/if}
</div>

{#snippet rigaPeriodo(p: Periodo)}
  <span class="col"><b>{p.nome}</b><span class="muted small">{periodoBreve(p.dal, p.al)}{p.campagne ? ` · ${quanti(p.campagne, 'campagna', 'campagne')}` : ''}</span></span>
{/snippet}

{#if foglio && modificabile}
  <Foglio titolo={aperto ? `Modifica ${aperto.nome}` : 'Aggiungi un periodo'} chiudi={() => (foglio = null)} troncaTitolo>
    <ModuloFoglio primario={aperto ? 'Salva il periodo' : 'Aggiungi il periodo'} chiudi={() => (foglio = null)} onsalva={salva} disabilitato={!!manca}>
      <label class="field"><span class="lbl">Nome</span><input class="inp" bind:value={nome} maxlength="60" placeholder="Es. 1° periodo" autocomplete="off" aria-label="Nome del periodo" /></label>
      <div class="due">
        <label class="field"><span class="lbl">Dal</span><input class="inp m" type="date" bind:value={dal} min={stagione.dal} max={stagione.al} aria-label="Primo giorno del periodo" /></label>
        <label class="field"><span class="lbl">Al</span><input class="inp m" type="date" bind:value={al} min={dal || stagione.dal} max={stagione.al} aria-label="Ultimo giorno del periodo" /></label>
      </div>
      {#if manca}<p class="muted small nomargin" role="status">{manca}</p>{/if}
    </ModuloFoglio>
  </Foglio>
{/if}

<style>
  .periodi { display: flex; flex-direction: column; gap: var(--space-8); padding: var(--space-14) var(--space-16) var(--space-10); border-top: 1px solid var(--line-soft); }
  .titolo { display: flex; align-items: center; gap: var(--space-6); }
  .col { display: flex; flex-direction: column; min-width: 0; }
</style>
