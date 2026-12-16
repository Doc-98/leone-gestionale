<script lang="ts">
  import BarraPagina from '../components/BarraPagina.svelte';
  import MenuOrdina from '../components/MenuOrdina.svelte';
  import SceltaVista from '../components/SceltaVista.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import Scheletro from '../components/Scheletro.svelte';
  import StatoVuoto from '../components/StatoVuoto.svelte';
  import PersoneInAttesa from '../components/attesa/PersoneInAttesa.svelte';
  import PostiDaAssegnare from '../components/attesa/PostiDaAssegnare.svelte';
  import { api, eTurnoPieno, messaggioErrore, type PaginaAttesa, type TurnoPosti, type VoceAttesa } from '../lib/api';
  import { COLONNE_PERSONE_ATTESA, personeInAttesa, postoLibero, quandoTurno, VECCHIO_ORDINE_ATTESA, VISTE_ATTESA, type AzioniAttesa, type PersonaInAttesa, type VistaAttesa } from '../lib/attesa';
  import { dataBreve } from '../lib/date';
  import type { MessaggioPagina } from '../lib/messaggio';
  import { creaOrdine } from '../lib/ordine.svelte';
  import { leggiPreferenza } from '../lib/preferenze';
  import { sessione } from '../lib/sessione.svelte';

  /**
   * Le liste d'attesa dei turni pieni, in ordine di arrivo (ADR 0015), in due viste a scelta con l'interruttore in alto:
   * «Posti da assegnare» (dove c'è un posto, chi tocca, l'avviso con i giorni per rispondere) e «Persone in attesa» (una
   * riga per persona con tutti i turni che aspetta). La scelta resta per account.
   */
  let pagina = $state<PaginaAttesa | null>(null);
  /** Un solo messaggio per pagina, nella card dove si è agito («turno:…», «persona:…», «completo») o sopra l'elenco («pagina») */
  let msg = $state<MessaggioPagina | null>(null);
  let cerca = $state('');
  /** Il turno pieno dove l'iscrizione si ferma: sotto il messaggio compare «Iscrivi in soprannumero» */
  let soprannumero = $state<{ voce: VoceAttesa; turno: TurnoPosti } | null>(null);
  let vista = $state<VistaAttesa>(leggiPreferenza<VistaAttesa>('attesa.vista', 'posti', ['posti', 'persone']));

  const schede = $derived(sessione.puo('CLIENTI'));
  /** L'ordine delle persone (intestazioni della tabella, o menu «Ordina per» nella barra con le schede): per account, sul dispositivo */
  const ordinePersone = creaOrdine<PersonaInAttesa>('attesa.persone', COLONNE_PERSONE_ATTESA, { colonna: 'da-quanto' }, VECCHIO_ORDINE_ATTESA);

  /** `true` se ha caricato */
  async function carica(): Promise<boolean> {
    try {
      pagina = await api.paginaAttesa();
      return true;
    } catch (e) {
      msg = { dove: 'pagina', tipo: 'err', testo: messaggioErrore(e, 'Non riesco a caricare le liste d\'attesa.') };
      return false;
    }
  }
  carica();

  async function esegui(azione: () => Promise<unknown>, fatto: string, dove = 'pagina') {
    msg = null;
    soprannumero = null;
    try {
      await azione();
      if (await carica()) msg = { dove, tipo: 'ok', testo: fatto };
      return true;
    } catch (e) {
      msg = { dove, tipo: 'err', testo: messaggioErrore(e) };
      return false;
    }
  }

  /** Iscrive dal primo giorno con un posto; se il turno è pieno propone il soprannumero. */
  async function iscrivi(v: VoceAttesa, t: TurnoPosti, dove = `turno:${t.lezioneId}`, forza = false) {
    msg = null;
    soprannumero = null;
    const dal = postoLibero(t, pagina!.oggi).dal;
    try {
      await api.iscriviDaAttesa(v.id, { dal, forza });
      if (await carica()) msg = { dove, tipo: 'ok', testo: `${v.nome} ${v.cognome} iscritto a ${t.corso} (${quandoTurno(t)}) dal ${dataBreve(dal)}${forza ? ', in soprannumero' : ''}.` };
    } catch (e) {
      if (eTurnoPieno(e)) {
        msg = { dove, tipo: 'err', testo: e.message };
        soprannumero = { voce: v, turno: t };
      } else msg = { dove, tipo: 'err', testo: messaggioErrore(e) };
    }
  }

  const azioni: AzioniAttesa = {
    iscrivi: (v, t, dove, forza) => iscrivi(v, t, dove, forza),
    esegui,
    fatto: async (m, dove = 'pagina', tipo = 'ok') => {
      msg = null;
      if (await carica()) msg = { dove, tipo, testo: m };
    },
  };
</script>

{#snippet vistaBarra()}
  <SceltaVista opzioni={VISTE_ATTESA} bind:valore={() => vista, (v) => { vista = v as VistaAttesa; msg = null; soprannumero = null; }} etichetta="Come mostrare le liste d'attesa" preferenza="attesa.vista" />
{/snippet}

<section class="page">
{#snippet azioniBarra()}
  <MenuOrdina ordine={ordinePersone} quante={pagina ? personeInAttesa(pagina).length : 0} />
{/snippet}

<BarraPagina titolo="Liste d'attesa" vista={vistaBarra} azioni={pagina && vista === 'persone' ? azioniBarra : undefined} />
<div class="barra">
  <input class="inp cerca" type="search" bind:value={cerca} placeholder="Cerca un corso o un nome" aria-label="Cerca un corso o un nome" />
</div>

{#if pagina}
  {#if vista === 'posti'}
    <PostiDaAssegnare {pagina} {cerca} {schede} {azioni} messaggio={msg} {soprannumero} />
  {:else}
    <PersoneInAttesa {pagina} {cerca} {schede} {azioni} ordine={ordinePersone} messaggio={msg} {soprannumero} />
  {/if}
{:else if msg?.dove === 'pagina'}
  <MessaggioBlocco testo={msg.testo} tipo={msg.tipo} chiave={msg} />
{:else}
  <Scheletro variante="righe" righe={4} />
{/if}
</section>

<style>
  .barra { display: flex; flex-wrap: wrap; gap: var(--space-12); align-items: center; }
  .cerca { width: 260px; }
  @media (max-width: 700px) { .cerca { width: 100%; } }
</style>
