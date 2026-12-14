<script lang="ts">
  import Fumetto from '../../Fumetto.svelte';
  import Icona from '../../Icona.svelte';
  import MessaggioBlocco from '../../MessaggioBlocco.svelte';
  import type { PersonaScorrimento } from '../../../lib/api';
  import { turnoSettimanale } from '../../../lib/date';
  import type { MessaggioPagina } from '../../../lib/messaggio';
  import {
    avvisiDelTurno, etichettaScelta, ordinaTurni, rigaPersona, statoChip, testoContatore, testoPostiTurno, testoSceltePiene, testoScadenza,
  } from '../../../lib/scorrimentoCampagna';

  /**
   * La persona da sistemare adesso (mockup «B · Una persona alla volta»): la testata col colore del corso e il contatore «N da proporre», il chip di stato,
   * il nome, «7 anni · 15ª in graduatoria · 1 volta a settimana · codice», poi i turni con posto (le scelte per preferenza, poi gli altri) ognuno con
   * «Proponi», la scadenza e le due uscite «Passa alla prossima» e «Metti in lista d'attesa…». «Proponi» non salva: apre il pannello della bozza e il
   * turno resta «In bozza». Sola lettura (campagna chiusa, o senza «Iscrizioni») non ha pulsanti. Tutto ciò che si vede viene dal server.
   */
  let { persona, totale, inBozza, modificabile, lavoro = false, messaggio = null, proponi, passa, attesa }: {
    persona: PersonaScorrimento;
    totale: number;
    /** i turni già nella bozza aperta nel pannello */
    inBozza: string[];
    modificabile: boolean;
    lavoro?: boolean;
    messaggio?: MessaggioPagina | null;
    proponi: (lezioneId: string) => void;
    passa: () => void;
    attesa: () => void;
  } = $props();

  const turni = $derived(ordinaTurni(persona.turni));
  const nome = $derived(`${persona.nome} ${persona.cognome}`);
  const piene = $derived(testoSceltePiene(persona));
  const quando = (t: { giornoSettimana: number; inizio: string; fine: string }) => turnoSettimanale(t.giornoSettimana, t.inizio, t.fine);
</script>

<section class="card dec" aria-label="Da proporre: {nome}" style:--corso={persona.colore ?? undefined} data-card="corrente">
  <div class="testa" class:colorata={!!persona.colore}>
    <h2>{persona.corso}</h2>
    <span class="avanz">{testoContatore(totale)}</span>
  </div>

  {#if messaggio}<div class="blk"><MessaggioBlocco testo={messaggio.testo} tipo={messaggio.tipo} chiave={messaggio} /></div>{/if}

  <div class="blk">
    <span class="pill" class:warn={persona.saltata} data-testid="stato-persona">{statoChip(persona)}</span>
    <h3 class="nome-g">{nome}</h3>
    <div class="riga-i">
      {#each rigaPersona(persona) as parte, k (k)}
        {#if k > 0}<span class="punto" class:prima-cod={parte === persona.codice} aria-hidden="true">·</span>{/if}
        {#if parte === persona.codice}<span class="cod">{parte}</span>{:else if parte.endsWith('in graduatoria')}<b>{parte}</b>{:else}<span>{parte}</span>{/if}
      {/each}
    </div>
  </div>

  <div class="blk">
    <div class="ttl"><span class="lbl">Turni con posto</span>
      <Fumetto tema="i turni con posto">Prima le scelte della famiglia con posto, nell'ordine in cui le ha date; poi gli altri turni del corso. «Proponi» apre la bozza del messaggio: non tiene nessun posto finché non la invii.</Fumetto></div>

    {#if piene}<div class="vuoto-b" data-testid="scelte-piene"><Icona nome="info" />{piene}</div>{/if}

    {#each turni as t (t.lezioneId)}
      {@const nellaBozza = inBozza.includes(t.lezioneId)}
      {@const avvisi = avvisiDelTurno(t)}
      <div class="trow" class:altro={!t.scelto} class:inbozza={nellaBozza} data-turno={t.lezioneId}>
        <div class="tc"><span class="ora">{quando(t)}</span><span class="pn">{testoPostiTurno(t.liberi)}</span></div>
        <div class="mk">
          {#if t.preferenza != null}<span class="pill" class:cloro={t.preferenza === 1}>{etichettaScelta(t)}</span>
          {:else if t.scelto}<span class="pill">{etichettaScelta(t)}</span>
          {:else}<span class="nota-s">{etichettaScelta(t)}</span>{/if}
          {#if t.stessoOrarioFratello}<span class="ok-s"><Icona nome="check" />Stesso orario del fratello</span>{/if}
        </div>
        {#if nellaBozza}
          <span class="bozza-p">In bozza</span>
        {:else if modificabile}
          <button type="button" class="btn btn-sm btn-secondary" disabled={lavoro} aria-label="Proponi {quando(t)} a {nome}" onclick={() => proponi(t.lezioneId)}>Proponi</button>
        {/if}
        {#if avvisi.length}
          <ul class="avvisi" aria-label="Avvisi per {quando(t)}">
            {#each avvisi as a, k (k)}<li class="small"><Icona nome="avviso" /><span>{a.testo}</span></li>{/each}
          </ul>
        {/if}
      </div>
    {/each}

    <span class="nota-s scade">{testoScadenza(persona)}</span>

    {#if modificabile}
      <div class="fine">
        <button type="button" class="btn btn-secondary" disabled={lavoro} onclick={passa}>{lavoro ? 'Passo…' : 'Passa alla prossima'}</button>
        <button type="button" class="btn btn-secondary" disabled={lavoro} aria-haspopup="dialog" onclick={attesa}>Metti in lista d'attesa…</button>
      </div>
    {/if}
  </div>
</section>

<style>
  .dec { overflow: hidden; min-width: 0; }
  .testa { display: flex; align-items: center; gap: var(--space-12); padding: var(--space-12) var(--space-16); min-height: 56px; border-bottom: 1px solid var(--line-soft); flex-wrap: wrap; }
  .testa.colorata { background: color-mix(in srgb, var(--corso) 14%, var(--surface)); border-bottom-color: color-mix(in srgb, var(--corso) 35%, var(--surface)); }
  /* nel tema scuro il 14% sulla superficie scura si perde in un grigio-bruno: più colore del corso, con il filo del suo colore */
  :global(:root[data-tema='scuro']) .testa.colorata { background: color-mix(in srgb, var(--corso) 34%, var(--surface)); border-bottom-color: color-mix(in srgb, var(--corso) 70%, var(--surface)); }
  .testa h2 { margin: 0; font-family: var(--font-display); font-size: var(--text-lg); font-weight: 800; white-space: nowrap; }
  .avanz { margin-left: auto; font-size: var(--text-sm); color: var(--muted); white-space: nowrap; }
  .blk { padding: var(--space-16) var(--space-20); display: flex; flex-direction: column; gap: var(--space-8); min-width: 0; }
  .blk + .blk { border-top: 1px solid var(--line-soft); }
  .blk > .pill { align-self: flex-start; }
  .nome-g { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: var(--text-4xl); line-height: 1.1; overflow-wrap: anywhere; }
  .riga-i { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-4) var(--space-8); color: var(--muted); font-size: var(--text-md); }
  .riga-i b { color: var(--ink); font-weight: 600; white-space: nowrap; }
  .riga-i span { white-space: nowrap; }
  .cod { font-family: var(--font-mono); font-weight: 500; font-size: var(--text-xs); letter-spacing: 0.04em; }
  .ttl { display: flex; align-items: center; gap: var(--space-6); }
  .vuoto-b { display: flex; align-items: center; gap: var(--space-6); min-height: 44px; padding: var(--space-10) var(--space-14); border: 1.5px dashed var(--line-dashed); border-radius: var(--radius-md); color: var(--muted); font-size: var(--text-md); }
  .vuoto-b :global(.ic) { width: 18px; height: 18px; flex-shrink: 0; }

  .trow { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-8) var(--space-16); padding: var(--space-12) var(--space-12) var(--space-12) var(--space-16); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface); min-width: 0; }
  .trow.inbozza { border: 2px solid var(--cloro); padding: calc(var(--space-12) - 1px) calc(var(--space-12) - 1px) calc(var(--space-12) - 1px) calc(var(--space-16) - 1px); }
  .tc { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; flex: 0 0 170px; }
  .ora { font-family: var(--font-mono); font-weight: 500; font-size: var(--text-xl); white-space: nowrap; }
  .trow.altro .ora { color: var(--muted); }
  .pn { font-size: var(--text-sm); color: var(--muted); white-space: nowrap; }
  .mk { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-8) var(--space-10); flex: 1 1 0; min-width: 0; }
  .nota-s { font-size: var(--text-sm); color: var(--muted); }
  .ok-s { display: inline-flex; align-items: center; gap: var(--space-6); color: var(--cloro); font-weight: 600; font-size: var(--text-sm); }
  .ok-s :global(.ic) { width: 16px; height: 16px; }
  .bozza-p { display: inline-flex; align-items: center; height: 36px; padding: 0 var(--space-12); border-radius: var(--radius-md); border: 1.5px dashed var(--cloro); color: var(--cloro-ink); background: var(--cloro-soft); font-size: var(--text-sm); font-weight: 600; white-space: nowrap; }
  .trow > .btn { height: 44px; }
  .avvisi { flex: 1 1 100%; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-4); color: var(--warn); }
  .avvisi li { display: flex; align-items: flex-start; gap: var(--space-6); }
  .avvisi :global(.ic) { width: 16px; height: 16px; margin-top: 2px; flex-shrink: 0; }
  .scade { margin-top: var(--space-2); }
  .fine { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-8); margin-top: var(--space-6); padding-top: var(--space-14); border-top: 1px solid var(--line-soft); }
  .fine .btn { white-space: nowrap; }

  /* telefono e tablet stretto: il turno su due righe, il pulsante a tutta larghezza */
  @media (max-width: 639px) {
    .blk { padding: var(--space-14) var(--space-16); }
    .nome-g { font-size: var(--text-3xl); }
    /* il codice sta su una riga sua, senza il «·» che resterebbe solo in fondo alla riga sopra */
    .punto.prima-cod { display: none; }
    .cod { flex-basis: 100%; }
    .tc { flex: 1 1 100%; flex-direction: row; align-items: baseline; gap: var(--space-10); }
    .ora { font-size: var(--text-base); }
    .trow.inbozza .ora { font-size: var(--text-xl); }
    .trow > .btn, .bozza-p { flex: 1 1 100%; justify-content: center; }
    .fine { flex-direction: column; align-items: stretch; }
  }
</style>
