<script lang="ts">
  import { untrack } from 'svelte';
  import Azione from '../Azione.svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import MessaggioBlocco from '../MessaggioBlocco.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import RigaSwitch from '../RigaSwitch.svelte';
  import {
    api, messaggioErrore, type Campagna, type CampagnaInput, type Corso, type ImpostazioniCampagne, type Impianto, type Periodo, type RifiutoTurno, type Stagione,
  } from '../../lib/api';
  import { prefissoProposto } from '../../lib/campagne';
  import { dataBreve, iso } from '../../lib/date';
  import { impila } from '../../lib/impila';
  import { importoNonValido, numeroDa, perCampo } from '../../lib/numeri';
  import { interoFra } from '../../lib/salvataggio';
  import { sessione } from '../../lib/sessione.svelte';

  /**
   * Il foglio della campagna (ADR 0026): «Nuova campagna» (campagna = null) e «Modifica le impostazioni». Nome, impianto
   * (solo se ce n'è più d'uno), stagione e periodo, i corsi, il giorno di riferimento, le durate e le regole. I valori di
   * partenza sono quelli di Impostazioni › Campagne di iscrizione. Dopo l'apertura impianto, stagione e periodo non si
   * cambiano (restano in sola lettura); «Elimina la campagna» c'è solo in bozza (a due tocchi).
   */
  let { campagna, stagioni, stagioneIniziale, chiudi, salvata, eliminata }: {
    campagna: Campagna | null;
    stagioni: Stagione[];
    /** la stagione scelta nella pagina, per una campagna nuova */
    stagioneIniziale?: string;
    chiudi: () => void;
    salvata: (c: Campagna) => void;
    eliminata: () => void;
  } = $props();

  const oggi = iso(new Date());
  const apertaOltre = $derived(!!campagna && campagna.stato !== 'BOZZA');

  let impianti = $state<Impianto[]>([]);
  let corsi = $state<Corso[]>([]);
  let periodi = $state<Periodo[]>([]);
  let impostazioni = $state<ImpostazioniCampagne | null>(null);
  let caricato = $state(false);
  let erroreCarica = $state('');
  let erroreElimina = $state('');

  // i valori di partenza si leggono una volta sola: dopo l'apertura il foglio lavora sulla sua bozza
  const c0 = untrack(() => campagna);
  const stagione0 = untrack(() => stagioneIniziale ?? stagioni[0]?.id ?? '');
  let nome = $state(c0?.nome ?? '');
  let impiantoId = $state(c0?.impiantoId ?? '');
  let stagioneId = $state(c0?.stagioneId ?? stagione0 ?? '');
  let periodoId = $state(c0?.periodoId ?? '');
  let scelti = $state<string[]>(c0?.corsi.map((c) => c.corsoId) ?? []);
  let dataRiferimento = $state(c0?.dataRiferimento ?? oggi);
  let durataRiconferma = $state(c0 ? String(c0.durataRiconferma) : '');
  let durataNuova = $state(c0 ? String(c0.durataNuova) : '');
  let durataScorrimento = $state(c0 ? String(c0.durataScorrimento) : '');
  let scadenzaAutomatica = $state(c0?.scadenzaAutomatica ?? true);
  let rifiutoTurno = $state<RifiutoTurno>(c0?.rifiutoTurno ?? 'RESTA');
  let fratelli = $state(c0?.fratelliStessoTurno ?? true);
  let acconto = $state(c0?.acconto ?? false);
  let accontoImporto = $state(c0?.accontoImporto != null ? perCampo(c0.accontoImporto) : '');
  let prefisso = $state(c0?.prefisso ?? '');
  let prefissoToccato = $state(!!c0);
  let raccoltaDal = $state(c0?.raccoltaDal ?? '');
  let chiusuraPrecedenze = $state(c0?.chiusuraPrecedenze ?? '');

  // i dati di partenza: impianti, corsi e le impostazioni della società (una campagna nuova ne prende i valori)
  $effect(() => {
    void Promise.all([api.impianti(), api.corsi(), api.impostazioniCampagne().catch(() => null)]).then(([i, c, imp]) => {
      impianti = Array.isArray(i) ? i : [];
      corsi = Array.isArray(c) ? c : [];
      impostazioni = imp;
      if (!campagna) {
        if (!impiantoId) impiantoId = impianti[0]?.id ?? '';
        durataRiconferma = String(imp?.durataRiconferma ?? 7);
        durataNuova = String(imp?.durataNuova ?? 3);
        durataScorrimento = String(imp?.durataScorrimento ?? 2);
        scadenzaAutomatica = imp?.scadenzaAutomatica ?? true;
        rifiutoTurno = imp?.rifiutoTurno ?? 'RESTA';
        fratelli = imp?.fratelliStessoTurno ?? true;
        acconto = imp?.acconto ?? false;
        accontoImporto = imp?.accontoImporto != null ? perCampo(imp.accontoImporto) : '';
      }
      caricato = true;
    }).catch((e) => {
      erroreCarica = messaggioErrore(e, 'Non riesco a caricare i corsi.');
      caricato = true;
    });
  });

  // i periodi della stagione scelta
  $effect(() => {
    const id = stagioneId;
    if (!id) return void (periodi = []);
    void api.periodi(id).then((p) => {
      if (id !== stagioneId) return;
      periodi = Array.isArray(p) ? p : [];
      if (periodoId && !periodi.some((x) => x.id === periodoId)) periodoId = '';
    }).catch(() => (periodi = []));
  });

  const stagione = $derived(stagioni.find((s) => s.id === stagioneId) ?? null);
  // il prefisso proposto segue la stagione, finché chi scrive non lo cambia
  $effect(() => {
    if (prefissoToccato || !stagione) return;
    prefisso = prefissoProposto(impostazioni?.prefisso ?? 'ISC', stagione.dal);
  });

  /** I corsi attivi dell'impianto, più quelli già nella campagna (anche se nel frattempo spenti), per nome. */
  const elencoCorsi = $derived.by(() => {
    const dellImpianto = corsi.filter((c) => c.attivo && (!impiantoId || c.impiantoId === impiantoId)).map((c) => ({ id: c.id, nome: c.nome, colore: c.colore }));
    const gia = (campagna?.corsi ?? []).filter((r) => !dellImpianto.some((c) => c.id === r.corsoId)).map((r) => ({ id: r.corsoId, nome: r.nome, colore: r.colore }));
    return [...dellImpianto, ...gia].sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
  });
  const alterna = (id: string) => (scelti = scelti.includes(id) ? scelti.filter((x) => x !== id) : [...scelti, id]);

  const nomeOk = $derived(nome.trim().length >= 1 && nome.trim().length <= 80);
  const durateOk = $derived([durataRiconferma, durataNuova, durataScorrimento].every((d) => interoFra(d, 1, 60)));
  const prefissoOk = $derived(/^[A-Z0-9]{1,8}$/.test(prefisso));
  const accontoOk = $derived(!acconto || (!importoNonValido(accontoImporto) && (numeroDa(accontoImporto) ?? 0) > 0));
  const valida = $derived(caricato && nomeOk && durateOk && prefissoOk && accontoOk && scelti.length > 0 && !!stagioneId && !!impiantoId);
  const manca = $derived(
    !nomeOk ? 'Scrivi il nome della campagna.' : !scelti.length ? 'Scegli almeno un corso.' : !durateOk ? 'Le durate sono da 1 a 60 giorni.' : !prefissoOk ? 'Il prefisso è di 1–8 lettere maiuscole o cifre.' : !accontoOk ? 'Scrivi l\'importo dell\'acconto.' : '',
  );

  async function salva() {
    const corpo: CampagnaInput = {
      nome: nome.trim(), impiantoId, stagioneId, periodoId: periodoId || null, corsi: scelti, dataRiferimento: dataRiferimento || null,
      durataRiconferma: Number(durataRiconferma), durataNuova: Number(durataNuova), durataScorrimento: Number(durataScorrimento),
      scadenzaAutomatica, rifiutoTurno, fratelliStessoTurno: fratelli, prefisso, raccoltaDal: raccoltaDal || null, chiusuraPrecedenze: chiusuraPrecedenze || null,
    };
    // l'acconto parte solo se il server lo conosce (campagna o impostazioni che lo portano) o se è acceso
    if (acconto || campagna?.acconto !== undefined || impostazioni?.acconto !== undefined) {
      corpo.acconto = acconto;
      corpo.accontoImporto = acconto ? numeroDa(accontoImporto) : null;
    }
    const c = campagna ? await api.modificaCampagna(campagna.id, corpo) : await api.nuovaCampagna(corpo);
    salvata(c);
  }

  async function elimina() {
    if (!campagna) return;
    erroreElimina = '';
    try {
      await api.eliminaCampagna(campagna.id);
      eliminata();
    } catch (e) {
      erroreElimina = messaggioErrore(e);
    }
  }

  const nomeImpianto = $derived(impianti.find((i) => i.id === impiantoId)?.nome ?? '');
  const nomePeriodo = $derived(periodi.find((p) => p.id === periodoId)?.nome ?? campagna?.periodoNome ?? 'Tutta la stagione');
  const puoEliminare = $derived(!!campagna && campagna.stato === 'BOZZA' && campagna.azioni.elimina && sessione.puo('CAMPAGNE'));
</script>

<Foglio titolo={campagna ? 'Modifica le impostazioni' : 'Nuova campagna'} {chiudi}>
  <ModuloFoglio primario={campagna ? 'Salva la campagna' : 'Crea la campagna'} {chiudi} onsalva={salva} disabilitato={!valida} lavoroTesto="Salvo…" errore={erroreCarica}>
    <label class="field"><span class="lbl">Nome</span>
      <input class="inp" bind:value={nome} maxlength="80" placeholder="Es. Piscina · 1° periodo" autocomplete="off" aria-label="Nome della campagna" />
    </label>

    {#if apertaOltre}
      <div class="fisso">
        <span class="lbl">Impianto, stagione e periodo</span>
        <span class="valore">{[nomeImpianto, stagione?.nome ?? campagna?.stagioneNome, nomePeriodo].filter(Boolean).join(' · ')}</span>
        <span class="muted small">Dopo l'apertura non si cambiano.</span>
      </div>
    {:else}
      {#if impianti.length > 1}
        <label class="field"><span class="lbl">Impianto</span>
          <select class="inp" bind:value={impiantoId} aria-label="Impianto" onchange={() => (scelti = [])}>
            {#each impianti as i (i.id)}<option value={i.id}>{i.nome}</option>{/each}
          </select>
        </label>
      {/if}
      <div class="due">
        <label class="field"><span class="lbl">Stagione</span>
          <select class="inp" bind:value={stagioneId} aria-label="Stagione">
            {#each stagioni as s (s.id)}<option value={s.id}>{s.nome}</option>{/each}
          </select>
        </label>
        <label class="field"><span class="lbl">Periodo</span>
          <select class="inp" bind:value={periodoId} aria-label="Periodo">
            <option value="">Tutta la stagione</option>
            {#each periodi as p (p.id)}<option value={p.id}>{p.nome}</option>{/each}
          </select>
        </label>
      </div>
    {/if}

    <fieldset class="field corsi">
      <legend class="lbl">Corsi della campagna</legend>
      {#each elencoCorsi as c (c.id)}
        <div class="corso-r">
          <label class="casella"><input id="corso-{c.id}" type="checkbox" checked={scelti.includes(c.id)} onchange={() => alterna(c.id)} aria-label={c.nome} /><span class="quadro" aria-hidden="true"></span></label>
          <label for="corso-{c.id}" class="corso-n">{#if c.colore}<span class="pallino" style:background={c.colore}></span>{/if}{c.nome}</label>
        </div>
      {:else}
        <span class="muted small">{caricato ? 'Nessun corso attivo in questo impianto.' : 'Carico…'}</span>
      {/each}
    </fieldset>

    <label class="field"><span class="lbl">Iscritti al giorno</span>
      <input class="inp m" type="date" bind:value={dataRiferimento} aria-label="Giorno di riferimento" />
    </label>

    <fieldset class="field">
      <legend class="lbl">Giorni per rispondere</legend>
      <div class="tre">
        <label class="field"><span class="muted small">Riconferma</span><input class="inp m num" inputmode="numeric" bind:value={durataRiconferma} aria-label="Giorni per la riconferma" aria-invalid={!interoFra(durataRiconferma, 1, 60)} /></label>
        <label class="field"><span class="muted small">Richiesta nuova</span><input class="inp m num" inputmode="numeric" bind:value={durataNuova} aria-label="Giorni per la richiesta nuova" aria-invalid={!interoFra(durataNuova, 1, 60)} /></label>
        <label class="field"><span class="muted small">Scorrimento</span><input class="inp m num" inputmode="numeric" bind:value={durataScorrimento} aria-label="Giorni per lo scorrimento" aria-invalid={!interoFra(durataScorrimento, 1, 60)} /></label>
      </div>
    </fieldset>

    <RigaSwitch etichetta="Scadenza automatica" bind:acceso={scadenzaAutomatica}>
      {#snippet spiega()}Accesa, le proposte non risposte scadono da sole a mezzanotte. Spenta, la segreteria decide caso per caso.{/snippet}
    </RigaSwitch>
    <RigaSwitch etichetta="Fratelli nello stesso turno" bind:acceso={fratelli}>
      {#snippet spiega()}Nelle richieste nuove i fratelli si assegnano, se possibile, allo stesso turno.{/snippet}
    </RigaSwitch>
    <RigaSwitch etichetta="Si conferma pagando un acconto" bind:acceso={acconto}>
      {#snippet spiega()}Spento, si conferma senza pagare. Acceso, la prima rata dell'abbonamento è l'acconto: la richiesta diventa iscritta quando è pagato.{/snippet}
    </RigaSwitch>
    {#if acconto}
      <label class="field"><span class="lbl">Importo dell'acconto</span>
        <input class="inp m" inputmode="decimal" bind:value={accontoImporto} aria-label="Importo dell'acconto" aria-invalid={!accontoOk} />
        <span class="muted small">In euro, è la prima rata.</span></label>
    {/if}
    <div class="field">
      <span class="lbl titolo-c">Chi rifiuta il turno <Fumetto tema="il rifiuto del turno">Resta: chi rifiuta il turno proposto resta in graduatoria. Esce: chi rifiuta esce dalla graduatoria.</Fumetto></span>
      <div class="seg" style:--n="2" use:impila role="group" aria-label="Chi rifiuta il turno">
        <button type="button" aria-pressed={rifiutoTurno === 'RESTA'} onclick={() => (rifiutoTurno = 'RESTA')}>Resta</button>
        <button type="button" aria-pressed={rifiutoTurno === 'ESCE'} onclick={() => (rifiutoTurno = 'ESCE')}>Esce</button>
      </div>
    </div>

    <label class="field"><span class="lbl titolo-c">Codice di domanda <Fumetto tema="il codice di domanda">Le domande della campagna si numerano così: prefisso e numero (es. ISC27-0001).</Fumetto></span>
      <input class="inp m" bind:value={prefisso} oninput={() => { prefissoToccato = true; prefisso = prefisso.toUpperCase(); }} maxlength="8" aria-label="Prefisso del codice di domanda" aria-invalid={!prefissoOk} autocomplete="off" />
    </label>
    <div class="due">
      <label class="field"><span class="lbl">Raccolta dal</span><input class="inp m" type="date" bind:value={raccoltaDal} aria-label="Raccolta delle richieste nuove dal" /></label>
      <label class="field"><span class="lbl">Precedenze fino al</span><input class="inp m" type="date" bind:value={chiusuraPrecedenze} aria-label="Chiusura delle precedenze" /></label>
    </div>
    {#if manca}<p class="muted small nomargin" role="status">{manca}</p>{/if}
    {#if erroreElimina}<MessaggioBlocco testo={erroreElimina} />{/if}

    {#snippet sotto()}
      {#if puoEliminare}
        <div class="piu-azioni"><Azione icona="cestino" tono="danger" conferma="Elimina?" etichetta="Elimina la campagna" onclick={elimina} /><span class="muted small">Elimina la bozza con le sue riconferme preparate.</span></div>
      {/if}
    {/snippet}
  </ModuloFoglio>
</Foglio>

<style>
  .fisso { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-10) var(--space-12); border-radius: var(--radius-md); background: var(--surface-sunken); }
  .valore { font-weight: 600; overflow-wrap: anywhere; }
  fieldset { border: none; padding: 0; margin: 0; min-width: 0; }
  fieldset legend { padding: 0; margin-bottom: var(--space-6); }
  .corsi { display: flex; flex-direction: column; gap: 0; }
  .corso-r { display: flex; align-items: center; min-height: 44px; }
  .corso-n { display: inline-flex; align-items: center; gap: var(--space-8); font-weight: 500; flex: 1; min-width: 0; cursor: pointer; }
  .pallino { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }
  .tre { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-10); }
  .tre .small { white-space: nowrap; }
  .num { text-align: center; }
  .titolo-c { display: inline-flex; align-items: center; gap: var(--space-4); }
  .piu-azioni { display: flex; align-items: center; gap: var(--space-8); }
</style>
