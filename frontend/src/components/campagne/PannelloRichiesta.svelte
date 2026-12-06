<script lang="ts">
  import MenuAltro from '../MenuAltro.svelte';
  import { ETICHETTE_STATO, giornoConData, nomeCanale, sottoRiga, testoEvento } from '../../lib/campagne';
  import type { RichiestaCampagna } from '../../lib/api';
  import { eta } from '../../lib/attesa';
  import { dataBreve, dataDi, turnoSettimanale } from '../../lib/date';
  import type { VoceMenu } from '../../lib/menu';

  /**
   * Il contenuto del pannello di una richiesta (ADR 0026, mockup «2B»): chi è, i tutori con telefono e email, la proposta,
   * lo storico. Il contenitore (colonna a destra o foglio) lo sceglie la pagina; i pulsanti li decide chi lo usa
   * da `azioni.*` della richiesta: qui si disegnano soltanto.
   */
  let { richiesta, voci, rispondi, iscrivi, nota }: {
    richiesta: RichiestaCampagna;
    /** le azioni secondarie, nel «⋯» */
    voci: VoceMenu[];
    /** «Registra la risposta…» (richieste ancora da chiudere) */
    rispondi?: () => void;
    /** «Iscrivi…» (richiesta accettata) */
    iscrivi?: () => void;
    /** «Aggiungi una nota…» */
    nota?: () => void;
  } = $props();

  const RELAZIONI: Record<string, string> = { MADRE: 'madre', PADRE: 'padre', TUTORE: 'tutore', NONNO: 'nonno/a', ALTRO: 'altro' };
  const p = $derived(richiesta.proposta);
  const chi = $derived(`${richiesta.nome} ${richiesta.cognome}`);
  const storico = $derived([...richiesta.storico].sort((a, b) => b.registratoIl.localeCompare(a.registratoIl)));
  const sotto = $derived(sottoRiga({ ...richiesta, stato: richiesta.stato }));

  /** «scade lunedì 14/06 · inviata il 07/06 per email» */
  const rigaProposta = $derived.by(() => {
    if (!p) return '';
    const parti: string[] = [];
    if (p.scadeIl) parti.push(`${richiesta.stato === 'SCADUTA' ? 'scaduta' : 'scade'} ${giornoConData(p.scadeIl.slice(0, 10))}`);
    if (p.inviataIl) parti.push(`inviata il ${dataBreve(dataDi(p.inviataIl)).slice(0, 5)} per email`);
    else if (p.avvisataIl) parti.push(`avvisata il ${dataBreve(dataDi(p.avvisataIl)).slice(0, 5)}${p.avvisataCome === 'A_VOCE' ? ' a voce' : ''}`);
    return parti.join(' · ');
  });

  const chiEvento = (e: RichiestaCampagna['storico'][number]) =>
    [nomeCanale(e.canale), e.registratoDa ? e.registratoDa.nome : 'dal gestionale', e.perContoDellaFamiglia ? 'per conto della famiglia' : ''].filter(Boolean).join(' · ');
</script>

<div class="pannello">
  <div class="intesta">
    <div class="nomi">
      <b class="nome">{chi}</b>
      <span class="muted small">{[richiesta.esito ? `Esito ${richiesta.daCorso ?? richiesta.corso}: ${richiesta.esito === 'PASSA' ? 'passa' : 'continua'}` : '', eta(richiesta.eta)].filter(Boolean).join(' · ')}</span>
    </div>
    {#if voci.length}<MenuAltro {voci} etichetta="Altre azioni su {chi}" />{/if}
  </div>
  <div class="tags">
    <span class="pill" class:cloro={richiesta.stato === 'ACCETTATA' || richiesta.stato === 'ISCRITTA'} class:warn={richiesta.stato === 'SCADUTA' || richiesta.stato === 'DA_PROPORRE'}>{ETICHETTE_STATO[richiesta.stato]}</span>
    {#if richiesta.tardiva}<span class="tag t-altro">Tardiva</span>{/if}
  </div>
  <p class="muted small nomargin">{sotto}</p>

  {#if richiesta.motivoAnnullo}<p class="small nomargin"><b>Annullata:</b> {richiesta.motivoAnnullo}</p>{/if}

  <div class="lbl">Tutori</div>
  {#each richiesta.tutori as t (t.personaId)}
    <div class="tutore">
      <span><b>{t.nome} {t.cognome}</b> <span class="muted small">{RELAZIONI[t.relazione] ?? t.relazione.toLowerCase()}{t.comunicazioni ? ' · riceve le comunicazioni' : ''}</span></span>
      {#if t.telefono}<a class="small mono" href="tel:{t.telefono.replace(/\s/g, '')}">{t.telefono}</a>{/if}
      {#if t.email}<a class="small" href="mailto:{t.email}">{t.email}</a>{/if}
    </div>
  {:else}
    <span class="muted small">Nessun tutore: i contatti sono quelli della persona.</span>
  {/each}

  <div class="lbl">Proposta</div>
  {#if p}
    <div class="small"><b>{richiesta.corso}</b>{#if p.turni.length} · {p.turni.map((t) => turnoSettimanale(t.giornoSettimana, t.inizio, t.fine, true)).join(', ')}{:else} · turno da assegnare{/if}{#if richiesta.stessoTurno} · stesso orario{/if}</div>
    {#if rigaProposta}<div class="muted small">{rigaProposta}</div>{/if}
  {:else}
    <span class="muted small">Non ancora proposta.</span>
  {/if}

  <div class="lbl">Storico</div>
  <ol class="storico">
    {#each storico as e (e.id)}
      <li><span class="m small giorno">{dataBreve(e.giorno ?? dataDi(e.registratoIl)).slice(0, 5)}</span>
        <span class="cosa"><span class="small">{testoEvento(e)}</span><span class="muted small">{chiEvento(e)}</span></span></li>
    {:else}
      <li class="muted small">Ancora niente.</li>
    {/each}
  </ol>

  <div class="azioni-p">
    {#if iscrivi && richiesta.azioni.iscrivi}<button type="button" class="btn btn-accent" onclick={iscrivi}>Iscrivi…</button>{/if}
    {#if rispondi && richiesta.azioni.rispondi}<button type="button" class="btn btn-accent" onclick={rispondi}>Registra la risposta…</button>{/if}
    {#if nota && richiesta.azioni.nota}<button type="button" class="btn btn-secondary" onclick={nota}>Aggiungi una nota…</button>{/if}
  </div>
</div>

<style>
  .pannello { display: flex; flex-direction: column; gap: var(--space-8); min-width: 0; }
  .intesta { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-8); }
  .nomi { display: flex; flex-direction: column; min-width: 0; }
  .nome { font-family: var(--font-display); font-size: var(--text-lg); overflow-wrap: anywhere; }
  .tags { display: flex; flex-wrap: wrap; gap: var(--space-6); }
  .nomargin { margin: 0; }
  .tutore { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-6) 0; border-top: 1px solid var(--line-soft); overflow-wrap: anywhere; }
  .storico { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .storico li { display: flex; gap: var(--space-10); padding: var(--space-6) 0; border-top: 1px solid var(--line-soft); }
  .giorno { flex: 0 0 44px; white-space: nowrap; }
  .cosa { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  .azioni-p { display: flex; flex-direction: column; gap: var(--space-8); margin-top: var(--space-8); }
  .azioni-p :global(.btn) { width: 100%; }
</style>
