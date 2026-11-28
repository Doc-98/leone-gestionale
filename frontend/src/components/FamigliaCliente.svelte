<script lang="ts">
  import Icona from './Icona.svelte';
  import Azione from './Azione.svelte';
  import Fumetto from './Fumetto.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import RigaSwitch from './RigaSwitch.svelte';
  import StatoVuoto from './StatoVuoto.svelte';
  import { api, type Familiare, type PersonaScheda, type Relazione, type SchedaCliente } from '../lib/api';
  import { eta as etaAnni } from '../lib/attesa';
  import { dataBreve } from '../lib/date';
  import { impila } from '../lib/impila';
  import { scorriQui } from '../lib/scorri';
  import type { Esito } from '../lib/scheda';

  /**
   * Tutori e nucleo famiglia nella scheda: chi è responsabile della persona (riceve i promemoria, può venire a
   * prenderla all'uscita), di chi è tutore lei, e i fratelli (chi ha un tutore in comune). Il tutore è una persona come
   * le altre: se esiste già (stesso codice fiscale o scelto dalla ricerca) si collega, altrimenti si crea.
   */
  let { cliente, esegui, esito = null }: {
    cliente: SchedaCliente; esegui: (azione: () => Promise<unknown>, fatto: string) => Promise<boolean>;
    /** Il messaggio dell'ultima azione fatta in questa card. */
    esito?: Esito | null;
  } = $props();

  const RELAZIONI: { id: Relazione; nome: string }[] = [
    { id: 'MADRE', nome: 'Madre' }, { id: 'PADRE', nome: 'Padre' }, { id: 'TUTORE', nome: 'Tutore' }, { id: 'NONNO', nome: 'Nonno/a' }, { id: 'ALTRO', nome: 'Altro' },
  ];
  const nomeRelazione = (r: Relazione) => RELAZIONI.find((x) => x.id === r)?.nome ?? r;

  const id = $derived(cliente.persona.id);
  const f = $derived(cliente.famiglia);
  const minore = $derived(cliente.persona.eta != null && cliente.persona.eta < 18);

  let nuovo = $state<{
    modo: 'esistente' | 'nuovo'; cerca: string; trovate: PersonaScheda[]; scelto: PersonaScheda | null;
    nome: string; cognome: string; codiceFiscale: string; email: string; telefono: string;
    relazione: Relazione; comunicazioni: boolean; delegatoRitiro: boolean;
  } | null>(null);

  function apri() {
    nuovo = { modo: 'nuovo', cerca: '', trovate: [], scelto: null, nome: '', cognome: cliente.persona.cognome, codiceFiscale: '', email: '', telefono: '',
      relazione: 'MADRE', comunicazioni: true, delegatoRitiro: true };
  }

  let ultima = 0;
  async function cerca() {
    if (!nuovo) return;
    const q = nuovo.cerca.trim();
    const n = ++ultima;
    if (q.length < 2) return void (nuovo.trovate = []);
    try {
      const r = await api.cercaPersone(q);
      if (n === ultima && nuovo) nuovo.trovate = r.filter((p) => p.id !== id && !f.tutori.some((t) => t.personaId === p.id));
    } catch {
      /* la ricerca riprova al prossimo tasto */
    }
  }

  async function salva() {
    const t = nuovo!;
    const chi = t.modo === 'esistente' ? `${t.scelto!.nome} ${t.scelto!.cognome}` : `${t.nome} ${t.cognome}`;
    const ok = await esegui(() => api.aggiungiTutore(id, t.modo === 'esistente'
      ? { tutoreId: t.scelto!.id, relazione: t.relazione, comunicazioni: t.comunicazioni, delegatoRitiro: t.delegatoRitiro }
      : { nome: t.nome.trim(), cognome: t.cognome.trim(), codiceFiscale: t.codiceFiscale.trim() || null, email: t.email.trim() || null, telefono: t.telefono.trim() || null,
          relazione: t.relazione, comunicazioni: t.comunicazioni, delegatoRitiro: t.delegatoRitiro }), `${chi} aggiunto tra i tutori.`);
    if (ok) nuovo = null;
  }

  const pronto = $derived(nuovo && (nuovo.modo === 'esistente' ? !!nuovo.scelto : !!nuovo.nome.trim() && !!nuovo.cognome.trim()));

  const cambia = (t: Familiare, modifica: Partial<Pick<Familiare, 'relazione' | 'comunicazioni' | 'delegatoRitiro'>>) => {
    const l = { relazione: t.relazione, comunicazioni: t.comunicazioni, delegatoRitiro: t.delegatoRitiro, ...modifica };
    return esegui(() => api.modificaLegame(t.legameId, l), 'Tutore aggiornato.');
  };

  function chiudi(t: Familiare) {
    esegui(() => api.chiudiLegame(t.legameId), `${t.nome} ${t.cognome} non è più tra i tutori.`);
  }

  const eta = (d: string | null) => {
    if (!d) return '';
    const n = new Date(), b = new Date(d);
    const a = n.getFullYear() - b.getFullYear() - (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate()) ? 1 : 0);
    return etaAnni(a);
  };
</script>

<section class="card blocco">
  <h3>Famiglia</h3>
  {#if esito}<MessaggioBlocco testo={esito.testo} tipo={esito.tipo} righeNormali={esito.tipo === 'avviso' ? 1 : 0} />{/if}

  <div class="gruppo">
    <span class="lbl">Tutori</span>
    <ul class="righe">
      {#each f.tutori as t (t.legameId)}
        <li class="tutore">
          <div class="riga">
            <a class="nome nome-link" href={`#/clienti/${t.personaId}`}><span class="nome-2r">{t.nome} {t.cognome}</span></a>
            <select class="inp rel" value={t.relazione} aria-label={`Relazione con ${t.nome}`} onchange={(e) => cambia(t, { relazione: e.currentTarget.value as Relazione })}>
              {#each RELAZIONI as r (r.id)}<option value={r.id}>{r.nome}</option>{/each}
            </select>
            <span class="grow"></span>
            <Azione icona="cestino" tono="danger" etichetta={`Rimuovi ${t.nome} ${t.cognome} dai tutori`} conferma="Rimuovi?" onclick={() => chiudi(t)} />
          </div>
          <div class="muted small">{[t.email, t.telefono].filter(Boolean).join(' · ') || 'Nessun contatto'}</div>
          <RigaSwitch etichetta="Riceve i promemoria" nome={`${t.nome} riceve promemoria e comunicazioni`} acceso={t.comunicazioni} onchange={(v) => cambia(t, { comunicazioni: v })}>
            {#snippet spiega()}Promemoria e comunicazioni della società arrivano anche a {t.nome}.{/snippet}
          </RigaSwitch>
          <RigaSwitch etichetta="Ritira all'uscita" nome={`${t.nome} può venire a prenderlo all'uscita`} acceso={t.delegatoRitiro} onchange={(v) => cambia(t, { delegatoRitiro: v })}>
            {#snippet spiega()}{t.nome} può venire a prendere {cliente.persona.nome} all'uscita.{/snippet}
          </RigaSwitch>
        </li>
      {:else}
        <StatoVuoto come="li" testo="Nessun tutore." />
      {/each}
    </ul>
  </div>

  {#if nuovo}
    <form class="modulo" onsubmit={(e) => { e.preventDefault(); salva(); }} use:scorriQui>
      <div class="seg" style:--n={2} use:impila role="group" aria-label="Tutore">
        <button type="button" aria-pressed={nuovo.modo === 'nuovo'} onclick={() => (nuovo!.modo = 'nuovo')}>Persona nuova</button>
        <button type="button" aria-pressed={nuovo.modo === 'esistente'} onclick={() => (nuovo!.modo = 'esistente')}>Già in anagrafica</button>
      </div>
      {#if nuovo.modo === 'esistente'}
        {#if nuovo.scelto}
          <div class="scelto"><strong>{nuovo.scelto.nome} {nuovo.scelto.cognome}</strong>{nuovo.scelto.dataNascita ? ` · ${dataBreve(nuovo.scelto.dataNascita)}` : ''}
            <Azione icona="chiudi" etichetta="Scegli un'altra persona" onclick={() => (nuovo!.scelto = null)} /></div>
        {:else}
          <div class="field">
            <span class="lbl titolo-c">Cerca il tutore <Fumetto tema="la ricerca del tutore">Per collegare un fratello allo stesso genitore, cerca il genitore.</Fumetto></span>
            <input class="inp" type="search" bind:value={nuovo.cerca} oninput={cerca} placeholder="Nome, cognome o codice fiscale" aria-label="Cerca il tutore" autocomplete="off" />
          </div>
          {#each nuovo.trovate as p (p.id)}
            <button type="button" class="trovata" onclick={() => (nuovo!.scelto = p)}>{p.cognome} {p.nome}<span class="muted small">{p.dataNascita ? dataBreve(p.dataNascita) : ''}</span></button>
          {/each}
        {/if}
      {:else}
        <div class="due">
          <label class="field"><span class="lbl">Nome</span><input class="inp" bind:value={nuovo.nome} aria-label="Nome del tutore" /></label>
          <label class="field"><span class="lbl">Cognome</span><input class="inp" bind:value={nuovo.cognome} aria-label="Cognome del tutore" /></label>
        </div>
        <div class="field">
          <span class="lbl titolo-c">Codice fiscale <Fumetto tema="il codice fiscale">Facoltativo. Se il codice fiscale è già in anagrafica, si collega quella persona.</Fumetto></span>
          <input class="inp m" bind:value={nuovo.codiceFiscale} aria-label="Codice fiscale del tutore" maxlength="16" autocapitalize="characters" />
        </div>
        <div class="due">
          <label class="field"><span class="lbl">Email</span><input class="inp" type="email" bind:value={nuovo.email} aria-label="Email del tutore" /></label>
          <label class="field"><span class="lbl">Telefono</span><input class="inp" type="tel" bind:value={nuovo.telefono} aria-label="Telefono del tutore" /></label>
        </div>
      {/if}
      <label class="field"><span class="lbl">Relazione</span>
        <select class="inp rel-nuova" bind:value={nuovo.relazione}>
          {#each RELAZIONI as r (r.id)}<option value={r.id}>{r.nome}</option>{/each}
        </select>
      </label>
      <RigaSwitch etichetta="Riceve i promemoria" nome="Riceve promemoria e comunicazioni" bind:acceso={nuovo.comunicazioni}>
        {#snippet spiega()}Promemoria e comunicazioni della società arrivano anche a lui o lei.{/snippet}
      </RigaSwitch>
      <RigaSwitch etichetta="Ritira all'uscita" nome="Può venire a prenderlo all'uscita" bind:acceso={nuovo.delegatoRitiro}>
        {#snippet spiega()}Può venire a prendere {cliente.persona.nome} all'uscita.{/snippet}
      </RigaSwitch>
      <div class="row">
        <button type="button" class="btn btn-secondary" onclick={() => (nuovo = null)}>Annulla</button>
        <button class="btn btn-primary grow" disabled={!pronto}>Aggiungi il tutore</button>
      </div>
    </form>
  {:else}
    <button class="btn btn-secondary" onclick={apri}><Icona nome="piu" />Aggiungi un tutore…</button>
  {/if}

  {#if f.fratelli.length}
    <div class="gruppo sotto">
      <span class="lbl">Fratelli e sorelle</span>
      {#each f.fratelli as x (x.personaId)}
        <div class="small riga-nome"><a class="nome-link" href={`#/clienti/${x.personaId}`}><span class="nome-2r">{x.nome} {x.cognome}</span></a><span class="muted">{x.dataNascita ? ` · ${eta(x.dataNascita)}` : ''}</span></div>
      {/each}
    </div>
  {/if}

  {#if f.assistiti.length}
    <div class="gruppo sotto">
      <span class="lbl">È tutore di</span>
      {#each f.assistiti as x (x.legameId)}
        <div class="small riga-nome"><a class="nome-link" href={`#/clienti/${x.personaId}`}><span class="nome-2r">{x.nome} {x.cognome}</span></a><span class="muted"> · {nomeRelazione(x.relazione).toLowerCase()}{x.dataNascita ? ` · ${eta(x.dataNascita)}` : ''}</span></div>
      {/each}
    </div>
  {/if}

  <p class="muted small nomargin sotto destinatari">
    {#if f.destinatari.length}<span>I promemoria vanno a: <strong>{f.destinatari.join(', ')}</strong></span>
    {:else}<span class="manca">Nessuno riceve i promemoria: aggiungi un'email a un tutore.</span>
      <Fumetto tema="i promemoria">Promemoria e comunicazioni arrivano all'email della persona o dei tutori che le ricevono.</Fumetto>{/if}
  </p>
</section>

<style>
  .blocco { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-16); }
  h3 { margin: 0; font-size: var(--text-xl); }
  .gruppo { gap: var(--space-4); } /* più stretto del .gruppo globale (6px) */
  .righe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .righe > li { padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); }
  .righe > li:first-child { border-top: none; }
  .tutore { display: flex; flex-direction: column; gap: var(--space-4); }
  .riga { display: flex; align-items: center; gap: var(--space-10); flex-wrap: wrap; }
  .nome { font-weight: 600; color: var(--ink); }
  .riga-nome { display: flex; align-items: center; flex-wrap: wrap; column-gap: var(--space-4); }
  .nome-link { display: inline-flex; align-items: center; min-width: 0; }
  /* su telefono e tablet il link del nome si tocca su 44px (la riga cresce un po', il nome resta com'è) */
  @media (max-width: 1023px) { .nome-link { min-height: 44px; } }
  .rel { width: auto; height: 36px; min-height: 36px; padding: 0 var(--space-8); appearance: auto; font-size: var(--text-sm); }
  .rel-nuova { appearance: auto; }
  /* su telefono e tablet la tendina si tocca su 44px */
  @media (max-width: 1023px) { .rel { height: 44px; min-height: 44px; } }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); }
  .destinatari { display: flex; align-items: center; gap: var(--space-4); flex-wrap: wrap; }
  .modulo { display: flex; flex-direction: column; gap: var(--space-10); }
  .trovata { display: flex; justify-content: space-between; gap: var(--space-10); padding: var(--space-8) var(--space-10); border: 1px solid var(--line-soft);
    border-radius: var(--radius-md); background: var(--surface); color: var(--ink); font: inherit; cursor: pointer; text-align: left; }
  .trovata:hover { border-color: var(--cloro); }
  .scelto { display: flex; align-items: center; gap: var(--space-10); }
  .sotto { padding-top: var(--space-10); border-top: 1px solid var(--line); }
  .manca { color: var(--warn); font-weight: 600; }
</style>
