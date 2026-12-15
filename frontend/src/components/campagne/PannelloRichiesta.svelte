<script lang="ts">
  import Icona from '../Icona.svelte';
  import MenuAltro from '../MenuAltro.svelte';
  import Preferenze from './Preferenze.svelte';
  import RicevutaDomanda from './RicevutaDomanda.svelte';
  import { ETICHETTE_STATO, giornoConData, indirizzoRiconferme, nomeCanale, sottoRiga, testoEvento, turnoBreve } from '../../lib/campagne';
  import type { RichiestaCampagna } from '../../lib/api';
  import { eta } from '../../lib/attesa';
  import { dataBreve, dataDi, oraDi, turnoSettimanale } from '../../lib/date';
  import { euroColonna } from '../../lib/numeri';
  import { codiceDaTesto, indirizzoGraduatoria, testoPosizione, testoSeVerificato } from '../../lib/graduatoria';
  import type { VoceMenu } from '../../lib/menu';
  import { quanti } from '../../lib/plurali';

  /**
   * Il contenuto del pannello di una richiesta (ADR 0026, mockup «2B»): chi è, i tutori con telefono e email, la proposta,
   * lo storico. Il contenitore (colonna a destra o foglio) lo sceglie la pagina; i pulsanti li decide chi lo usa
   * da `azioni.*` della richiesta: qui si disegnano soltanto.
   * Per una richiesta nuova (mockup «3A», pannello «Domanda») in cima ci sono il codice in grande, la posizione («4ª di 23»),
   * corso, volte e turni, canale e arrivo con chi l'ha registrata, la categoria con il motivo, i gruppi dichiarati da
   * verificare (con «Verifica il gruppo…» solo se la pagina lo dà), i turni rifiutati, la ricevuta (Stampa · Manda per email)
   * e «Proponi un turno…». Su una riconferma chiusa perché rientrata tra le nuove c'è il collegamento alla nuova richiesta.
   */
  let { richiesta, voci, rispondi, iscrivi, nota, proponi, verifica, contesto }: {
    richiesta: RichiestaCampagna;
    /** le azioni secondarie, nel «⋯» */
    voci: VoceMenu[];
    /** «Registra la risposta…» (richieste ancora da chiudere) */
    rispondi?: () => void;
    /** «Iscrivi…» (richiesta accettata) */
    iscrivi?: () => void;
    /** «Aggiungi una nota…» */
    nota?: () => void;
    /** «Proponi un turno…» (richiesta nuova in graduatoria) */
    proponi?: () => void;
    /** «Verifica il gruppo…»: la pagina lo dà solo a chi ha il permesso «Clienti» */
    verifica?: () => void;
    /** Com'è la graduatoria del corso: la posizione dice «indicativa fino al…» finché le precedenze non sono fotografate */
    contesto?: { definitiva: boolean; chiusura: string | null };
  } = $props();

  const RELAZIONI: Record<string, string> = { MADRE: 'madre', PADRE: 'padre', TUTORE: 'tutore', NONNO: 'nonno/a', ALTRO: 'altro' };
  const p = $derived(richiesta.proposta);
  const chi = $derived(`${richiesta.nome} ${richiesta.cognome}`);
  const storico = $derived([...richiesta.storico].sort((a, b) => b.registratoIl.localeCompare(a.registratoIl)));
  const sotto = $derived(sottoRiga({ ...richiesta, stato: richiesta.stato }));
  const nuova = $derived(richiesta.tipo === 'NUOVA');
  const posizione = $derived(testoPosizione(richiesta.posizione, richiesta.totaleInGraduatoria ?? richiesta.posizione ?? 0, contesto?.definitiva ?? false, contesto?.chiusura ?? null));
  /** Chi l'ha registrata: l'autore dell'evento «Richiesta registrata». */
  const registrataDa = $derived(richiesta.storico.find((e) => e.tipo === 'RICHIESTA')?.registratoDa?.nome ?? '');
  const riga2 = $derived([richiesta.corso, quanti(richiesta.volte, 'volta', 'volte'), richiesta.qualsiasiTurno ? 'qualsiasi turno' : ''].filter(Boolean).join(' · '));
  const riga3 = $derived([nomeCanale(richiesta.canale).replace(/^./, (c) => c.toUpperCase()), `${dataBreve(dataDi(richiesta.arrivataIl))} alle ${oraDi(richiesta.arrivataIl)}`, registrataDa].filter(Boolean).join(' · '));
  const daVerificare = $derived(richiesta.gruppiDichiarati.filter((g) => !g.verificata));
  const verificati = $derived(richiesta.gruppiDichiarati.filter((g) => g.verificata));
  /** Una riconferma chiusa perché rientrata tra le nuove: il codice lo dà il server (`versoRichiesta`); nei server vecchi è nella nota dell'evento. */
  const codiceNuova = $derived(richiesta.versoRichiesta !== undefined
    ? (richiesta.versoRichiesta?.codice ?? null)
    : codiceDaTesto(richiesta.storico.find((e) => e.tipo === 'RIENTRATA')?.nota));
  const versoId = $derived(richiesta.versoRichiesta?.id ?? richiesta.versoRichiestaId);
  const daId = $derived(richiesta.daRichiesta?.id ?? richiesta.daRichiestaId);

  /** «scade lunedì 14/06 · inviata il 07/06 per email» */
  const rigaProposta = $derived.by(() => {
    if (!p) return '';
    const parti: string[] = [];
    if (p.scadeIl) parti.push(`${richiesta.stato === 'SCADUTA' ? 'scaduta' : 'scade'} ${giornoConData(p.scadeIl.slice(0, 10))}`);
    if (p.inviataIl) parti.push(`inviata il ${dataBreve(dataDi(p.inviataIl)).slice(0, 5)} per email`);
    else if (p.avvisataIl) parti.push(`avvisata il ${dataBreve(dataDi(p.avvisataIl)).slice(0, 5)}${p.avvisataCome === 'A_VOCE' ? ' a voce' : ''}`);
    return parti.join(' · ');
  });

  /** «Acconto 50,00 € · da pagare entro il 14/06»: la prima rata dell'abbonamento, quando la campagna chiede di pagare per confermare. */
  const rigaAcconto = $derived.by(() => {
    const a = richiesta.acconto;
    if (!a) return '';
    const stato = a.stato === 'PAGATO' ? 'pagato' : a.stato === 'IN_PARTE' ? 'pagato in parte' : 'da pagare';
    return `Acconto ${euroColonna(a.importo)} · ${stato}${a.stato === 'PAGATO' || !a.scadenza ? '' : ` entro il ${dataBreve(a.scadenza).slice(0, 5)}`}`;
  });

  const chiEvento = (e: RichiestaCampagna['storico'][number]) =>
    [nomeCanale(e.canale), e.registratoDa ? e.registratoDa.nome : 'dal gestionale', e.perContoDellaFamiglia ? 'per conto della famiglia' : ''].filter(Boolean).join(' · ');
</script>

<div class="pannello">
  <div class="intesta">
    <!-- il nome sta già nel titolo del pannello o del foglio: qui solo età ed esito -->
    <div class="nomi">
      <span class="muted small">{[richiesta.esito ? `Esito ${richiesta.daCorso ?? richiesta.corso}: ${richiesta.esito === 'PASSA' ? 'passa' : 'continua'}` : '', eta(richiesta.eta)].filter(Boolean).join(' · ')}</span>
    </div>
    {#if voci.length}<MenuAltro {voci} etichetta="Altre azioni su {chi}" />{/if}
  </div>
  {#if nuova}
    <div class="lbl">Domanda</div>
    <div class="codice-d m" data-testid="codice-domanda">{richiesta.codice}</div>
    <div class="tags">
      {#if posizione}<span class="pill cloro">{posizione}</span>{/if}
      <span class="pill" class:cloro={richiesta.stato === 'ACCETTATA' || richiesta.stato === 'ISCRITTA'} class:warn={richiesta.stato === 'SCADUTA'}>{ETICHETTE_STATO[richiesta.stato]}</span>
    </div>
    <div class="small">{riga2}</div>
    <div class="small muted">{riga3}</div>
    {#if daId}
      <p class="small nomargin">Rientrata dalla riconferma · <a href={indirizzoRiconferme(richiesta.campagnaId, { richiesta: daId })}>Apri la riconferma</a></p>
    {/if}

    <div class="lbl">Categoria</div>
    {#if richiesta.categoria}
      <div class="small">{richiesta.categoria.nome}{richiesta.categoria.motivo ? ` · ${richiesta.categoria.motivo}` : ''}{#if richiesta.categoria.corretta} <span class="tag t-altro">Corretta a mano</span>{/if}</div>
      {#if richiesta.seVerificato}<div class="small se-verificato">{testoSeVerificato(richiesta.seVerificato.posizione, daVerificare.length || 1)}</div>{/if}
    {/if}
    {#each daVerificare as g (g.appartenenzaId)}
      <div class="blocco-v"><Icona nome="avviso" /><p class="small nomargin"><b>Gruppo da verificare:</b> «{g.nome}» dichiarato.</p></div>
    {/each}
    {#each verificati as g (g.appartenenzaId)}<div class="small muted">Gruppo «{g.nome}» verificato.</div>{/each}
    {#if daVerificare.length && verifica}<button type="button" class="btn btn-sm btn-secondary sx" onclick={verifica}><Icona nome="check" />Verifica il gruppo…</button>{/if}

    <div class="lbl">Turni preferiti</div>
    <Preferenze turni={richiesta.preferenze} qualsiasi={richiesta.qualsiasiTurno} />
    {#if richiesta.turniEsclusi.length}<div class="small muted">Turni rifiutati: {richiesta.turniEsclusi.map((t) => turnoBreve(t)).join(', ')}</div>{/if}
    {#if richiesta.stessoTurnoDi}<div class="small muted">Nello stesso turno di {richiesta.stessoTurnoDi.nome}</div>{/if}

    {#if richiesta.azioni.ricevuta}
      <div class="lbl">Ricevuta della domanda</div>
      <RicevutaDomanda richiestaId={richiesta.id} codice={richiesta.codice} />
    {/if}
  {:else}
    <div class="tags">
      <span class="pill" class:cloro={richiesta.stato === 'ACCETTATA' || richiesta.stato === 'ISCRITTA'} class:warn={richiesta.stato === 'SCADUTA' || richiesta.stato === 'DA_PROPORRE'}>{ETICHETTE_STATO[richiesta.stato]}</span>
      {#if richiesta.tardiva}<span class="tag t-altro">Tardiva</span>{/if}
    </div>
    <p class="muted small nomargin">{sotto}</p>
    {#if versoId}
      <p class="small nomargin" data-testid="rientrata">Rientrata tra le nuove{#if codiceNuova} · <a class="m" href={indirizzoGraduatoria(richiesta.campagnaId, { corso: richiesta.corsoId, richiesta: versoId })}>{codiceNuova}</a>{:else} · <a href={indirizzoGraduatoria(richiesta.campagnaId, { corso: richiesta.corsoId, richiesta: versoId })}>Apri la richiesta nuova</a>{/if}</p>
    {/if}
  {/if}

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
    <div class="small"><b>{richiesta.corso}</b>{#if p.turni.length}{' · '}{p.turni.map((t) => turnoSettimanale(t.giornoSettimana, t.inizio, t.fine, true)).join(', ')}{:else}{' · turno da assegnare'}{/if}{#if richiesta.stessoTurno}{' · stesso orario'}{/if}</div>
    {#if rigaProposta}<div class="muted small">{rigaProposta}</div>{/if}
    {#if rigaAcconto}<div class="muted small" data-testid="acconto">{rigaAcconto}</div>{/if}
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
    {#if proponi && richiesta.azioni.proponi}<button type="button" class="btn btn-secondary" onclick={proponi}><Icona nome="turni" />Proponi un turno…</button>{/if}
    {#if iscrivi && richiesta.azioni.iscrivi}<button type="button" class="btn btn-accent" onclick={iscrivi}>Iscrivi…</button>{/if}
    {#if rispondi && richiesta.azioni.rispondi}<button type="button" class="btn btn-accent" onclick={rispondi}>Registra la risposta…</button>{/if}
    {#if nota && richiesta.azioni.nota}<button type="button" class="btn btn-secondary" onclick={nota}>Aggiungi una nota…</button>{/if}
  </div>
</div>

<style>
  .pannello { display: flex; flex-direction: column; gap: var(--space-8); min-width: 0; }
  .intesta { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-8); }
  .nomi { display: flex; flex-direction: column; min-width: 0; }
  .tags { display: flex; flex-wrap: wrap; gap: var(--space-6); }
  .nomargin { margin: 0; }
  .sx { align-self: flex-start; }
  .codice-d { font-size: var(--text-3xl); letter-spacing: 0.04em; overflow-wrap: anywhere; }
  .se-verificato { color: var(--cloro-ink); font-weight: 600; }
  .blocco-v { display: flex; align-items: flex-start; gap: var(--space-8); padding: var(--space-8) var(--space-12); border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn); }
  .blocco-v :global(.ic) { flex-shrink: 0; width: 18px; height: 18px; margin-top: var(--space-2); }
  .tutore { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-6) 0; border-top: 1px solid var(--line-soft); overflow-wrap: anywhere; }
  .storico { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .storico li { display: flex; gap: var(--space-10); padding: var(--space-6) 0; border-top: 1px solid var(--line-soft); }
  .giorno { flex: 0 0 44px; white-space: nowrap; }
  .cosa { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  .azioni-p { display: flex; flex-direction: column; gap: var(--space-8); margin-top: var(--space-8); }
  .azioni-p :global(.btn) { width: 100%; }
</style>
