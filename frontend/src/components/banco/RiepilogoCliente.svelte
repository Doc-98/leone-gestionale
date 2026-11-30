<script lang="ts">
  import Icona from '../Icona.svelte';
  import StatoVuoto from '../StatoVuoto.svelte';
  import { api, type Conto, type SchedaAccessi, type SchedaBorsellino, type SchedaCliente, type TurnoAlBanco } from '../../lib/api';
  import { etichettaTurno } from '../../lib/banco';
  import { euro } from '../../lib/numeri';
  import { crediti as nCrediti, quanti } from '../../lib/plurali';
  import { colore } from '../../lib/piano';
  import { adattaCifra } from '../../lib/adattaCifra';
  import { CARICO } from '../../lib/testi';
  import { iso } from '../../lib/date';
  import { abbonamentoNonFinito, daPagareConFamiglia, NOTA_CON_FAMIGLIA, STATO_BRACCIALETTO, tonoBraccialetto, tonoDaPagare } from '../../lib/scheda';

  /**
   * Sotto l'esito, il riepilogo di chi è appena passato: tesseramento e certificato, quanto deve, credito e crediti,
   * braccialetto, i turni di oggi; e il link alla scheda completa, dove si sistema tutto.
   */
  let { personaId, turni }: { personaId: string; turni: TurnoAlBanco[] } = $props();

  let cliente = $state<SchedaCliente | null>(null);
  let accessi = $state<SchedaAccessi | null>(null);
  let conto = $state<Conto | null>(null);
  let borsellino = $state<SchedaBorsellino | null>(null);

  $effect(() => {
    const id = personaId;
    cliente = accessi = conto = borsellino = null;
    api.schedaCliente(id).then((c) => { if (id === personaId) cliente = c; }).catch(() => {});
    api.schedaAccessi(id).then((a) => { if (id === personaId) accessi = a; }).catch(() => {});
    api.conto(id).then((c) => { if (id === personaId) conto = c; }).catch(() => {});
    api.borsellino(id).then((b) => { if (id === personaId) borsellino = b; }).catch(() => {});
  });

  const tesserato = $derived(cliente?.tesseramenti.find((t) => t.valido));
  const certificato = $derived(cliente?.certificati[0]);
  const golden = $derived(accessi?.goldenPass.some((g) => g.attivo));
  const braccialetto = $derived(accessi?.braccialetti.find((b) => b.stato === 'ATTIVO') ?? accessi?.braccialetti[0]);
  const totaleDaPagare = $derived(daPagareConFamiglia(conto));
  const daPagare = $derived(totaleDaPagare.daPagare);
  const oggi = iso(new Date());
  /** Stessa regola dei colori della scheda cliente (`lib/scheda.ts`): rosso se scaduto, ambra se da pagare o se manca il braccialetto a chi ha un abbonamento. */
  const tonoPagare = $derived(tonoDaPagare(conto));
  const tonoBracc = $derived(accessi && cliente
    ? tonoBraccialetto((accessi.braccialetti.find((b) => b.stato === 'ATTIVO') ?? accessi.braccialetti.find((b) => b.stato === 'SMARRITO'))?.stato, cliente.abbonamenti.some((a) => abbonamentoNonFinito(a, oggi)))
    : '');
</script>

<section class="card riepilogo" aria-label="Riepilogo del cliente">
  <div class="testa">
    <div class="grow">
      <span class="lbl">Riepilogo del cliente</span>
      <div class="tag-riga">
        {#if cliente}
          {#if tesserato}<span class="tag t-soft">Tesserato {tesserato.stagione}</span>{:else}<span class="tag t-warn">Non tesserato</span>{/if}
          {#if !certificato}<span class="tag t-warn">Senza certificato</span>{:else if !certificato.valido}<span class="tag t-warn">Certificato scaduto</span>{/if}
          {#if golden}<span class="tag oro">Golden pass</span>{/if}
        {:else}<span class="muted small">{CARICO}</span>{/if}
      </div>
    </div>
    <a class="btn btn-secondary btn-sm" href={`#/clienti/${personaId}`}><Icona nome="freccia" />Scheda completa</a>
  </div>

  <div class="riep riep-r">
    <div class="tile" class:t-ferma={tonoPagare === 'ferma'} class:t-warn={tonoPagare === 'warn'}>
      <span class="lbl" use:adattaCifra>Da pagare</span>
      <span class="v" use:adattaCifra>{conto ? euro(daPagare) : CARICO}</span>
      <span class="n" use:adattaCifra>{!conto ? '' : totaleDaPagare.scaduto > 0 ? `${euro(totaleDaPagare.scaduto)} scaduti` : daPagare > 0 ? (totaleDaPagare.dallaFamiglia > 0 ? NOTA_CON_FAMIGLIA : 'Da registrare') : 'In regola'}</span>
    </div>
    <div class="tile">
      <span class="lbl" use:adattaCifra>Credito</span>
      <span class="v" use:adattaCifra>{borsellino ? euro(borsellino.saldo.euro) : CARICO}</span>
      <span class="n" use:adattaCifra>{borsellino ? 'Nel borsellino' : ''}</span>
    </div>
    <div class="tile">
      <span class="lbl" use:adattaCifra>Phon e docce</span>
      <span class="v" use:adattaCifra>{borsellino ? nCrediti(borsellino.saldo.crediti) : CARICO}</span>
      <span class="n" use:adattaCifra>{borsellino ? `= ${euro(borsellino.saldo.valoreCrediti)}` : ''}</span>
    </div>
    <div class="tile" class:t-warn={tonoBracc === 'warn'}>
      <span class="lbl" use:adattaCifra>Braccialetto</span>
      <span class="v" use:adattaCifra>{accessi ? (braccialetto?.codice ?? 'Nessuno') : CARICO}</span>
      <span class="n" use:adattaCifra>{!accessi ? '' : braccialetto ? STATO_BRACCIALETTO[braccialetto.stato].nome : 'Da assegnare'}</span>
    </div>
  </div>

  <div class="oggi">
    <span class="lbl">Oggi</span>
    {#each turni as t (t.lezioneId + t.inizio)}
      <div class="turno {colore(t.tipo ?? 'ALTRO')}"><span class="liv" style:background={t.colore ?? 'var(--c-line)'} aria-hidden="true"></span>
        <b>{etichettaTurno(t)}</b><span class="muted">–{t.fine.slice(0, 5)} · {quanti(t.iscritti, 'iscritto', 'iscritti')}</span></div>
    {:else}
      <StatoVuoto testo="Nessun corso oggi." />
    {/each}
  </div>
</section>

<style>
  .riepilogo { display: flex; flex-direction: column; gap: var(--space-14); padding: var(--space-16); }
  .testa { display: flex; align-items: center; gap: var(--space-10); }
  .tag-riga { display: flex; gap: var(--space-6); flex-wrap: wrap; margin-top: 4px; }
  .oro { background: var(--oro-bg); color: var(--oro-fg); }
  /* i riquadri sono quelli comuni (`.riep`, `.tile`), come nella scheda cliente: quattro in fila, due per riga sul telefono */
  .riep-r { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-8); }
  .riep-r .tile { padding-inline: var(--space-10); }
  .oggi { display: flex; flex-direction: column; gap: var(--space-6); padding-top: var(--space-12); border-top: 1px solid var(--line-soft); }
  .turno { display: flex; align-items: center; gap: var(--space-8); font-size: var(--text-sm); }
  .liv { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
  @media (max-width: 640px) { .riep-r { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
