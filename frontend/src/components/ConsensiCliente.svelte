<script lang="ts">
  import Azione from './Azione.svelte';
  import Fumetto from './Fumetto.svelte';
  import Icona from './Icona.svelte';
  import MessaggioBlocco from './MessaggioBlocco.svelte';
  import { api, type Consenso, type SchedaCliente, type TipoConsenso } from '../lib/api';
  import { dataBreve, dataDi, iso } from '../lib/date';
  import { scorriQui } from '../lib/scorri';
  import { statoConsenso, type Esito } from '../lib/scheda';

  /**
   * I consensi privacy firmati sul modulo cartaceo: trattamento dei dati per il servizio, comunicazioni promozionali
   * (con i canali) e foto e video. Per i minori firma un genitore. Un consenso revocato o scaduto resta nello storico.
   */
  let { cliente, esegui, esito = null }: {
    cliente: SchedaCliente; esegui: (azione: () => Promise<unknown>, fatto: string) => Promise<boolean>;
    /** Il messaggio dell'ultima azione fatta in questa card. */
    esito?: Esito | null;
  } = $props();

  const TIPI: { id: TipoConsenso; nome: string; spiega: string }[] = [
    { id: 'TRATTAMENTO', nome: 'Trattamento dei dati', spiega: 'Informativa letta e dati trattati per il servizio (iscrizioni, certificati, tornello).' },
    { id: 'MARKETING', nome: 'Comunicazioni promozionali', spiega: 'Novità, offerte ed eventi, solo sui canali scelti.' },
    { id: 'IMMAGINI', nome: 'Foto e video', spiega: 'Foto e video durante corsi, gare e feste (es. sul sito o sui social).' },
  ];
  const oggi = iso(new Date());
  const id = $derived(cliente.persona.id);
  const minore = $derived(cliente.persona.eta != null && cliente.persona.eta < 18);

  /** Lo stato di ogni tipo: l'ultimo consenso valido, se c'è. */
  const valido = (t: TipoConsenso) => cliente.consensi.find((c) => c.tipo === t && c.valido);
  const storico = $derived(cliente.consensi.filter((c) => !c.valido));

  let mostraStorico = $state(false);
  let nuovo = $state<{ tipo: TipoConsenso; firmatoDa: string; datoIl: string; validoFino: string; email: boolean; sms: boolean; cartaceo: boolean } | null>(null);

  function apri(tipo: TipoConsenso) {
    const t = cliente.famiglia.tutori[0];
    const firmatario = minore && t ? `${t.nome} ${t.cognome} (${t.relazione === 'PADRE' ? 'padre' : t.relazione === 'MADRE' ? 'madre' : 'tutore'})`
      : `${cliente.persona.nome} ${cliente.persona.cognome}`;
    nuovo = { tipo, firmatoDa: firmatario, datoIl: oggi, validoFino: tipo === 'IMMAGINI' ? cliente.stagioneProposta?.al ?? '' : '', email: true, sms: false, cartaceo: false };
  }

  async function salva() {
    const n = nuovo!;
    const ok = await esegui(() => api.nuovoConsenso(id, { tipo: n.tipo, firmatoDa: n.firmatoDa.trim() || null, datoIl: n.datoIl || null, validoFino: n.validoFino || null,
      email: n.tipo === 'MARKETING' && n.email, sms: n.tipo === 'MARKETING' && n.sms, cartaceo: n.tipo === 'MARKETING' && n.cartaceo }), 'Consenso registrato.');
    if (ok) nuovo = null;
  }

  function revoca(c: Consenso) {
    esegui(() => api.revocaConsenso(c.id), 'Consenso revocato da oggi.');
  }

  const canali = (c: Consenso) => [c.email && 'email', c.sms && 'SMS', c.cartaceo && 'posta'].filter(Boolean).join(', ');
  const nomeTipo = (t: TipoConsenso) => TIPI.find((x) => x.id === t)!.nome;
</script>

<section class="card blocco">
  <h3>Consensi privacy</h3>
  {#if esito}<MessaggioBlocco testo={esito.testo} tipo={esito.tipo} righeNormali={esito.tipo === 'avviso' ? 1 : 0} />{/if}
  <ul class="righe">
    {#each TIPI as t (t.id)}
      {@const c = valido(t.id)}
      {@const st = statoConsenso(!!c, t.id === 'TRATTAMENTO')}
      <li class="cons">
        <div class="riga">
          <span class="nome-box"><strong class="nome-c nome-2r">{t.nome}</strong><Fumetto tema={t.nome.toLowerCase()}>{t.spiega}</Fumetto></span>
          <span class="pill {st.tono}">{st.nome}</span>
          {#if c}
            <Azione icona="revoca" tono="danger" etichetta={`Revoca il consenso «${t.nome}»`} conferma="Revoca?" onclick={() => revoca(c)} />
          {:else if !nuovo}
            <Azione icona="firma" tono="cloro" etichetta={`Registra il consenso «${t.nome}»`} onclick={() => apri(t.id)} />
          {/if}
        </div>
        {#if c}
          <div class="muted small">Firmato{c.firmatoDa ? ` da ${c.firmatoDa}` : ''} il {dataBreve(c.datoIl)}{c.validoFino ? ` · vale fino al ${dataBreve(c.validoFino)}` : ''}{c.tipo === 'MARKETING' ? ` · via ${canali(c)}` : ''}</div>
        {/if}
      </li>
    {/each}
  </ul>

  {#if nuovo}
    <form class="modulo" onsubmit={(e) => { e.preventDefault(); salva(); }} use:scorriQui>
      <div class="lbl">{nomeTipo(nuovo.tipo)}</div>
      <div class="field"><span class="lbl titolo-c">Firmato da
        {#if minore}<Fumetto tema="chi firma">Per un minore firma un genitore.</Fumetto>{/if}</span>
        <input class="inp" bind:value={nuovo.firmatoDa} aria-label="Firmato da" /></div>
      <div class="due date">
        <label class="field"><span class="lbl">Firmato il</span><input class="inp" type="date" bind:value={nuovo.datoIl} max={oggi} /></label>
        <div class="field"><span class="lbl titolo-c">Fino al <Fumetto tema="la scadenza del consenso">Vuoto = senza scadenza.</Fumetto></span>
          <input class="inp" type="date" bind:value={nuovo.validoFino} min={nuovo.datoIl} aria-label="Fino al" /></div>
      </div>
      {#if nuovo.tipo === 'MARKETING'}
        <div class="field"><span class="lbl" id="lbl-canali">Canali</span>
          <div class="chips" role="group" aria-labelledby="lbl-canali">
            <button type="button" class="chip" aria-pressed={nuovo.email} onclick={() => (nuovo!.email = !nuovo!.email)}>{#if nuovo.email}<Icona nome="check" />{/if}Email</button>
            <button type="button" class="chip" aria-pressed={nuovo.sms} onclick={() => (nuovo!.sms = !nuovo!.sms)}>{#if nuovo.sms}<Icona nome="check" />{/if}SMS</button>
            <button type="button" class="chip" aria-pressed={nuovo.cartaceo} onclick={() => (nuovo!.cartaceo = !nuovo!.cartaceo)}>{#if nuovo.cartaceo}<Icona nome="check" />{/if}Posta</button>
          </div>
        </div>
      {/if}
      <div class="row a-capo">
        <button type="button" class="btn btn-secondary" onclick={() => (nuovo = null)}>Annulla</button>
        <button class="btn btn-primary grow" disabled={!nuovo.datoIl || (nuovo.tipo === 'MARKETING' && !nuovo.email && !nuovo.sms && !nuovo.cartaceo)}>Registra il consenso</button>
      </div>
    </form>
  {/if}

  {#if storico.length}
    <button class="btn btn-quieto btn-sm sx" aria-expanded={mostraStorico} onclick={() => (mostraStorico = !mostraStorico)}><Icona nome="storico" />{mostraStorico ? 'Nascondi lo storico' : `Storico (${storico.length})`}</button>
    {#if mostraStorico}
      {#each storico as c (c.id)}
        <div class="small muted">{nomeTipo(c.tipo)} · firmato il {dataBreve(c.datoIl)} · {c.revocatoIl ? `revocato il ${dataBreve(dataDi(c.revocatoIl))}` : c.validoFino && c.validoFino < oggi ? `scaduto il ${dataBreve(c.validoFino)}` : `dal ${dataBreve(c.datoIl)}`}</div>
      {/each}
    {/if}
  {/if}
</section>

<style>
  .blocco { display: flex; flex-direction: column; gap: var(--space-10); padding: var(--space-14) var(--space-16); }
  h3 { margin: 0; font-size: var(--text-xl); }
  .righe { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .righe > li { padding: var(--space-8) 0; border-top: 1px solid var(--line-soft); }
  .righe > li:first-child { border-top: none; }
  .cons { display: flex; flex-direction: column; gap: 2px; }
  /* Ogni riga ha la stessa struttura: nome (con la «i», due righe al massimo), pillola, azione.
     Da 480 px sono in fila (pillola, nome, azione); sotto, il nome sta sopra e pillola e azione sotto, ai due lati. */
  .riga { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: 'pillola nome azione'; align-items: center; gap: var(--space-4) var(--space-8); }
  .nome-box { grid-area: nome; display: flex; align-items: center; gap: var(--space-4); min-width: 0; }
  .riga .pill { grid-area: pillola; justify-self: start; }
  .riga > :global(.azione) { grid-area: azione; }
  @media (max-width: 479px) {
    .riga { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'nome nome' 'pillola azione'; }
  }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); }
  .modulo { display: flex; flex-direction: column; gap: var(--space-10); padding-top: var(--space-10); border-top: 1px solid var(--line); }
</style>
