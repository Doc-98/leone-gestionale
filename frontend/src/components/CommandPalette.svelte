<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import Icona from './Icona.svelte';
  import Avatar from './Avatar.svelte';
  import { api, type PersonaRicerca } from '../lib/api';
  import { codiceValido, normalizzaCodice } from '../lib/nfc';
  import { cercaImpostazioni, hrefVoce } from '../lib/impostazioni';
  import type { NomeIcona } from '../lib/icone';
  import { tema } from '../lib/tema.svelte';
  import { densita } from '../lib/densita.svelte';
  import { barraLato } from '../lib/barraLato.svelte';
  import { sessione } from '../lib/sessione.svelte';
  import { toast } from '../lib/toast.svelte';
  import { schermo } from '../lib/schermo.svelte';

  /**
   * Command Palette globale (Ctrl+K / ⌘K): cerca clienti (anche per codice braccialetto),
   * sezioni dell'app, azioni rapide e impostazioni senza togliere le mani dalla tastiera.
   */
  export interface SezionePalette {
    id: string;
    nome: string;
    gruppo: string;
    icona: NomeIcona;
  }

  let {
    sezioni,
    sezioniImpostazioni,
    chiudi,
    apriScorciatoie,
  }: {
    sezioni: SezionePalette[];
    sezioniImpostazioni: string[];
    chiudi: () => void;
    apriScorciatoie?: () => void;
  } = $props();

  interface VocePalette {
    chiave: string;
    gruppo: 'Clienti' | 'Azioni rapide' | 'Sezioni' | 'Impostazioni';
    titolo: string;
    sotto?: string;
    icona?: NomeIcona;
    iniziali?: string;
    esegui: () => void | Promise<void>;
  }

  let q = $state('');
  let clienti = $state<PersonaRicerca[]>([]);
  let caricamento = $state(false);
  let attivo = $state(0);
  let campo = $state<HTMLInputElement | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;

  const puoClienti = $derived(sessione.puo('CLIENTI', 'BRACCIALETTI'));
  const piega = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function vai(hash: string) {
    chiudi();
    location.hash = hash;
  }

  const azioniBase = $derived.by<VocePalette[]>(() => {
    const lista: VocePalette[] = [];
    if (sessione.puo('CLIENTI')) {
      lista.push({
        chiave: 'azione:nuovo-cliente',
        gruppo: 'Azioni rapide',
        titolo: 'Nuovo cliente',
        sotto: 'Apre il modulo di creazione in Clienti',
        icona: 'persona-piu',
        esegui: () => vai('#/clienti?nuovo=1'),
      });
    }
    lista.push({
      chiave: 'azione:tornello',
      gruppo: 'Azioni rapide',
      titolo: 'Apri il tornello',
      sotto: 'Controllo braccialetti e passaggi di oggi',
      icona: 'tornello',
      esegui: () => vai('#/tornello'),
    });
    const prossimoTema = tema.effettivo === 'scuro' ? 'chiaro' : 'scuro';
    lista.push({
      chiave: 'azione:tema',
      gruppo: 'Azioni rapide',
      titolo: `Passa al tema ${prossimoTema}`,
      sotto: 'Cambia subito su questo dispositivo',
      icona: 'aspetto',
      esegui: () => {
        const precedente = tema.scelta;
        tema.imposta(prossimoTema);
        chiudi();
        toast.mostra(`Tema impostato su ${prossimoTema}.`, {
          annulla: () => tema.imposta(precedente),
        });
      },
    });
    const prossimaDensita = densita.scelta === 'compatta' ? 'comoda' : 'compatta';
    lista.push({
      chiave: 'azione:densita',
      gruppo: 'Azioni rapide',
      titolo: `Densità tabelle: ${prossimaDensita}`,
      sotto: prossimaDensita === 'compatta' ? 'Più righe a schermo' : 'Righe più ariose',
      icona: 'fasce',
      esegui: () => {
        const precedente = densita.scelta;
        densita.imposta(prossimaDensita);
        chiudi();
        toast.mostra(`Densità tabelle: ${prossimaDensita}.`, {
          annulla: () => densita.imposta(precedente),
        });
      },
    });
    if (schermo.larga) {
      lista.push({
        chiave: 'azione:barra-lato',
        gruppo: 'Azioni rapide',
        titolo: barraLato.ridotta ? 'Espandi la barra laterale' : 'Comprimi la barra laterale',
        sotto: 'Scorciatoia: [',
        icona: 'pannello-lato',
        esegui: () => {
          barraLato.inverti();
          chiudi();
        },
      });
    }
    if (apriScorciatoie) {
      lista.push({
        chiave: 'azione:scorciatoie',
        gruppo: 'Azioni rapide',
        titolo: 'Scorciatoie da tastiera',
        sotto: 'Mostra tutti i tasti rapidi (?)',
        icona: 'info',
        esegui: () => {
          chiudi();
          apriScorciatoie();
        },
      });
    }
    return lista;
  });

  const voci = $derived.by<VocePalette[]>(() => {
    const testo = piega(q.trim());
    const parole = testo.split(/\s+/).filter(Boolean);
    const match = (s: string) => {
      if (!parole.length) return true;
      const norm = piega(s);
      return parole.every((p) => norm.includes(p));
    };

    const out: VocePalette[] = [];

    // 1. Clienti cercati dal server
    for (const c of clienti) {
      const dett = [c.email, c.telefono].filter(Boolean).join(' · ') || 'Scheda cliente';
      out.push({
        chiave: `cliente:${c.id}`,
        gruppo: 'Clienti',
        titolo: `${c.cognome} ${c.nome}`,
        sotto: dett,
        iniziali: `${c.nome[0] ?? ''}${c.cognome[0] ?? ''}`.toUpperCase(),
        esegui: () => vai(`#/clienti/${c.id}`),
      });
    }

    // 2. Azioni rapide
    for (const a of azioniBase) {
      if (match(`${a.titolo} ${a.sotto ?? ''}`)) out.push(a);
    }

    // 3. Sezioni dell'app
    for (const s of sezioni) {
      if (match(`${s.nome} ${s.gruppo}`)) {
        out.push({
          chiave: `sezione:${s.id}`,
          gruppo: 'Sezioni',
          titolo: s.nome,
          sotto: s.gruppo,
          icona: s.icona,
          esegui: () => vai(`#/${s.id}`),
        });
      }
    }

    // 4. Impostazioni (solo quando si scrive qualcosa)
    if (parole.length) {
      for (const imp of cercaImpostazioni(q, sezioniImpostazioni, undefined, 6)) {
        out.push({
          chiave: `imp:${imp.sezione}:${imp.titolo}`,
          gruppo: 'Impostazioni',
          titolo: imp.titolo,
          sotto: imp.dove,
          icona: 'impostazioni',
          esegui: () => vai(hrefVoce(imp)),
        });
      }
    }

    return out.slice(0, 14);
  });

  $effect(() => {
    const len = voci.length;
    if (attivo >= len) attivo = Math.max(0, len - 1);
  });

  function cercaClienti() {
    if (timer) { clearTimeout(timer); timer = null; }
    attivo = 0;
    const testo = q.trim();
    if (!puoClienti || testo.length < 2) {
      seq++;
      clienti = [];
      caricamento = false;
      return;
    }
    const mio = ++seq;
    caricamento = true;
    timer = setTimeout(async () => {
      timer = null;
      try {
        if (typeof api.cercaPersonePaginata === 'function') {
          const r = await api.cercaPersonePaginata(testo, 6, 0);
          if (mio === seq) clienti = r.risultati;
        } else {
          const r = await api.cercaPersone(testo);
          if (mio === seq) clienti = r.slice(0, 6).map((p) => ({ ...p, email: null, telefono: null }));
        }
      } catch {
        if (mio === seq) clienti = [];
      } finally {
        if (mio === seq) caricamento = false;
      }
    }, 180);
  }

  async function conferma() {
    const codice = normalizzaCodice(q);
    if (puoClienti && /\d/.test(codice) && codiceValido(codice)) {
      try {
        const r = await api.braccialettoDiChi(codice);
        if (r.personaId) {
          vai(`#/clienti/${r.personaId}`);
          return;
        }
      } catch {
        /* non era un braccialetto */
      }
    }
    const v = voci[attivo];
    if (v) await v.esegui();
  }

  function tasti(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      chiudi();
    } else if (e.key === 'ArrowDown' && voci.length) {
      e.preventDefault();
      attivo = (attivo + 1) % voci.length;
    } else if (e.key === 'ArrowUp' && voci.length) {
      e.preventDefault();
      attivo = (attivo - 1 + voci.length) % voci.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void conferma();
    }
  }

  onMount(() => {
    const prima = document.activeElement;
    tick().then(() => campo?.focus());
    return () => {
      if (prima instanceof HTMLElement && document.contains(prima)) prima.focus({ preventScroll: true });
    };
  });
  onDestroy(() => {
    if (timer) clearTimeout(timer);
  });
</script>

<div class="pal-velo" role="presentation" onclick={chiudi}></div>
<div class="pal-box" role="dialog" aria-modal="true" aria-label="Ricerca rapida" tabindex="-1" onkeydown={tasti}>
  <div class="pal-testa">
    <Icona nome="cerca" />
    <input
      bind:this={campo}
      bind:value={q}
      oninput={cercaClienti}
      type="search"
      class="pal-inp"
      placeholder={puoClienti ? 'Cerca un cliente, un braccialetto, una sezione o un’impostazione…' : 'Cerca una sezione, un’azione o un’impostazione…'}
      aria-label="Cerca ovunque"
      aria-controls="pal-risultati"
      autocomplete="off"
    />
    <kbd class="pal-kbd">Esc</kbd>
  </div>

  <div class="pal-corpo" id="pal-risultati" role="listbox" aria-label="Risultati ricerca rapida">
    {#each voci as v, i (v.chiave)}
      {#if i === 0 || voci[i - 1].gruppo !== v.gruppo}
        <div class="pal-gruppo lbl">{v.gruppo}</div>
      {/if}
      <button
        type="button"
        role="option"
        aria-selected={i === attivo}
        class="pal-voce"
        class:on={i === attivo}
        onmouseenter={() => (attivo = i)}
        onclick={() => v.esegui()}
      >
        {#if v.iniziali}
          <Avatar iniziali={v.iniziali} misura={28} />
        {:else if v.icona}
          <span class="pal-ico"><Icona nome={v.icona} /></span>
        {/if}
        <span class="pal-txt">
          <b>{v.titolo}</b>
          {#if v.sotto}<span class="muted small">{v.sotto}</span>{/if}
        </span>
        <Icona nome="dx" class="chev" />
      </button>
    {:else}
      <p class="muted small nomargin pal-vuoto">
        {caricamento ? 'Cerco…' : `Nessun risultato per «${q.trim()}».`}
      </p>
    {/each}
  </div>

  <div class="pal-piede muted small">
    <span><kbd>↑</kbd> <kbd>↓</kbd> sposta</span>
    <span><kbd>Invio</kbd> apri</span>
    {#if caricamento}<span class="grow pal-carica">Cerco clienti…</span>{/if}
  </div>
</div>

<style>
  .pal-velo {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: var(--velo-bg);
    backdrop-filter: blur(4px);
    animation: pal-fade var(--dur-fast) var(--ease-corsia);
  }
  .pal-box {
    position: fixed;
    top: min(14vh, 110px);
    left: 50%;
    transform: translateX(-50%);
    z-index: 61;
    width: min(600px, calc(100vw - 2 * var(--space-16)));
    max-height: 72vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--surface-elevated);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: var(--shadow-float);
    animation: pal-entra var(--dur-mid) var(--ease-corsia);
  }
  .pal-box:focus { outline: none; }
  .pal-testa {
    display: flex;
    align-items: center;
    gap: var(--space-10);
    padding: var(--space-12) var(--space-16);
    border-bottom: 1px solid var(--line);
  }
  .pal-testa > :global(.ic) { width: 20px; height: 20px; color: var(--muted); }
  .pal-inp {
    flex: 1;
    min-width: 0;
    height: 36px;
    border: none;
    background: transparent;
    color: var(--ink);
    font-size: var(--text-lg);
    outline: none;
  }
  .pal-kbd, .pal-piede kbd {
    display: inline-grid;
    place-items: center;
    min-width: 22px;
    height: 22px;
    padding: 0 var(--space-6);
    border-radius: var(--radius-xs);
    border: 1px solid var(--line);
    background: var(--carta);
    font-family: var(--font-mono);
    font-size: var(--text-2xs);
    color: var(--muted);
  }
  .pal-corpo {
    overflow-y: auto;
    padding: var(--space-6);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .pal-gruppo {
    padding: var(--space-8) var(--space-10) var(--space-4);
    font-size: var(--text-2xs);
  }
  .pal-voce {
    display: flex;
    align-items: center;
    gap: var(--space-12);
    width: 100%;
    min-height: 44px;
    padding: var(--space-8) var(--space-10);
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }
  .pal-voce.on, .pal-voce:hover { background: var(--cloro-soft); color: var(--cloro-ink); }
  .pal-ico {
    width: 28px;
    height: 28px;
    border-radius: var(--radius-sm);
    background: var(--carta);
    color: var(--muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .pal-voce.on .pal-ico { background: var(--surface); color: var(--cloro); }
  .pal-ico :global(.ic) { width: 16px; height: 16px; }
  .pal-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .pal-txt b { font-size: var(--text-md); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pal-txt span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pal-vuoto { padding: var(--space-16); text-align: center; }
  .pal-piede {
    display: flex;
    align-items: center;
    gap: var(--space-14);
    padding: var(--space-8) var(--space-16);
    border-top: 1px solid var(--line-soft);
    background: var(--carta);
  }
  .pal-carica { text-align: right; }

  @keyframes pal-fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes pal-entra { from { opacity: 0; transform: translate(-50%, -8px) scale(0.985); } to { opacity: 1; transform: translate(-50%, 0) scale(1); } }
  @media (prefers-reduced-motion: reduce) {
    .pal-velo, .pal-box { animation: none; }
  }
</style>
