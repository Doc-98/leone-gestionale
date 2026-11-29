<script lang="ts">
  import { untrack } from 'svelte';
  import Foglio from '../Foglio.svelte';
  import Fumetto from '../Fumetto.svelte';
  import ModuloFoglio from '../ModuloFoglio.svelte';
  import { api, type SchedaCliente, type Sesso } from '../../lib/api';
  import { impila } from '../../lib/impila';
  import { iso } from '../../lib/date';
  import type { Salva } from '../../lib/scheda';

  /** Il foglio dell'anagrafica e dei contatti: si apre dalla matita della card. Salva l'anagrafica e i contatti insieme. */
  let { cliente, salva, chiudi }: { cliente: SchedaCliente; salva: Salva; chiudi: () => void } = $props();

  const oggi = iso(new Date());
  const id = untrack(() => cliente.persona.id);
  type Bozza = { nome: string; cognome: string; dataNascita: string; sesso: Sesso | ''; luogoNascita: string; codiceFiscale: string; indirizzo: string;
    cap: string; citta: string; provincia: string; nazione: string; note: string; email: string; telefono: string };
  let b = $state<Bozza>(untrack(() => {
    const a = cliente.anagrafica;
    return { nome: a.nome, cognome: a.cognome, dataNascita: a.dataNascita ?? '', sesso: a.sesso ?? '', luogoNascita: a.luogoNascita ?? '', codiceFiscale: a.codiceFiscale ?? '',
      indirizzo: a.indirizzo ?? '', cap: a.cap ?? '', citta: a.citta ?? '', provincia: a.provincia ?? '', nazione: a.nazione ?? '', note: a.note ?? '',
      email: cliente.contatti?.email ?? '', telefono: cliente.contatti?.telefono ?? '' };
  }));

  const vuoto = (v: string) => (v.trim() ? v.trim() : null);
  const salvaTutto = () => salva(async () => {
    await api.aggiornaAnagrafica(id, { nome: b.nome.trim(), cognome: b.cognome.trim(), dataNascita: b.dataNascita || null, sesso: b.sesso || null,
      luogoNascita: vuoto(b.luogoNascita), codiceFiscale: vuoto(b.codiceFiscale), indirizzo: vuoto(b.indirizzo), cap: vuoto(b.cap), citta: vuoto(b.citta),
      provincia: vuoto(b.provincia), nazione: vuoto(b.nazione), note: vuoto(b.note) });
    await api.contatti(id, { email: vuoto(b.email), telefono: vuoto(b.telefono) });
  }, 'Anagrafica salvata.');
</script>

<Foglio titolo="Modifica l'anagrafica" {chiudi}>
  <ModuloFoglio primario="Salva l'anagrafica" {chiudi} onsalva={salvaTutto} disabilitato={!b.nome.trim() || !b.cognome.trim()}>
    <div class="due date">
      <label class="field"><span class="lbl">Nome</span><input class="inp" bind:value={b.nome} /></label>
      <label class="field"><span class="lbl">Cognome</span><input class="inp" bind:value={b.cognome} /></label>
    </div>
    <div class="due date">
      <label class="field"><span class="lbl">Data di nascita</span><input class="inp" type="date" bind:value={b.dataNascita} max={oggi} /></label>
      <div class="field"><span class="lbl">Sesso</span>
        <div class="seg" style:--n={3} use:impila role="group" aria-label="Sesso">
          <button type="button" aria-pressed={b.sesso === 'F'} onclick={() => (b.sesso = 'F')}>F</button>
          <button type="button" aria-pressed={b.sesso === 'M'} onclick={() => (b.sesso = 'M')}>M</button>
          <button type="button" aria-pressed={b.sesso === ''} onclick={() => (b.sesso = '')}>Non indicato</button>
        </div>
      </div>
    </div>
    <div class="due stretto">
      <label class="field"><span class="lbl">Luogo di nascita</span><input class="inp" bind:value={b.luogoNascita} /></label>
      <label class="field"><span class="lbl">Codice fiscale</span><input class="inp m" bind:value={b.codiceFiscale} maxlength="16" autocapitalize="characters" /></label>
    </div>
    <label class="field"><span class="lbl">Indirizzo</span><input class="inp" bind:value={b.indirizzo} placeholder="Via e numero civico" /></label>
    <div class="tre">
      <label class="field"><span class="lbl">CAP</span><input class="inp m" bind:value={b.cap} inputmode="numeric" maxlength="10" /></label>
      <label class="field"><span class="lbl">Città</span><input class="inp" bind:value={b.citta} /></label>
      <label class="field"><span class="lbl">Provincia</span><input class="inp m" bind:value={b.provincia} maxlength="2" autocapitalize="characters" /></label>
    </div>
    <label class="field"><span class="lbl">Nazione</span><input class="inp" bind:value={b.nazione} placeholder="Italia" /></label>
    <div class="due stretto">
      <div class="field">
        <span class="lbl titolo-c">Email <Fumetto tema="l'email">Per i minori, meglio quella del tutore.</Fumetto></span>
        <input class="inp" type="email" bind:value={b.email} aria-label="Email" />
      </div>
      <label class="field"><span class="lbl">Telefono</span><input class="inp" type="tel" bind:value={b.telefono} /></label>
    </div>
    <div class="field">
      <span class="lbl titolo-c">Note <Fumetto tema="le note">Solo ciò che serve: niente documenti d'identità o dati sanitari (il certificato va nel suo riquadro).</Fumetto></span>
      <textarea class="inp note" rows="3" bind:value={b.note} maxlength="1000" aria-label="Note"></textarea>
    </div>
  </ModuloFoglio>
</Foglio>

<style>
  .titolo-c { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-4); }
  /* nel foglio (440 px) CAP e provincia stanno stretti, la città prende il resto; sotto i 480 px uno per riga */
  .tre { display: grid; grid-template-columns: 96px minmax(0, 1fr) 96px; gap: var(--space-10); }
  @media (max-width: 479px) { .tre { grid-template-columns: 1fr; } }
  @media (max-width: 560px) { .due.stretto { grid-template-columns: 1fr; } }
  .note { min-height: 70px; resize: vertical; font-family: var(--font-body); }
</style>
