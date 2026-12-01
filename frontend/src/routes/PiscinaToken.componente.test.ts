import { describe, expect, it } from 'vitest';

/**
 * Le schermate della Piscina usano solo i token del design system: niente `rgba`, niente ombre, niente raggi o colori scritti
 * a mano, niente maschere al posto di `Icona`, niente barre laterali, niente pillole locali (`.attesa-t`, `.fatto`, `.conta`).
 */
const file = import.meta.glob(
  [
    './{PianoVasca,Corsi,SchedaCorso,Iscritti,CorsoForm,LezioneForm,EventoForm,EccezioneForm,GestioneFasce,Livelli}.svelte',
    '../components/{DettaglioOccorrenza,PiantaVasche,OrarioGriglia,SceltaSpazi,SceltaIstruttori}.svelte',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

const stile = (src: string) => src.slice(src.indexOf('<style>') + 1);

describe('Piscina – solo token', () => {
  it('ci sono tutti e quindici i file', () => expect(Object.keys(file)).toHaveLength(15));

  for (const [nome, src] of Object.entries(file)) {
    const css = src.includes('<style>') ? stile(src) : '';
    const corto = nome.split('/').pop();
    it(`${corto}: niente rgba, ombre, maschere, barre laterali né colori a mano`, () => {
      expect(css).not.toMatch(/rgba?\(/);
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(css).not.toMatch(/box-shadow: (?!inset 0 0 0)[^;]*(?:\d+px)/); // le ombre sono due, nel design system (le cornici `inset 0 0 0` restano)
      expect(css).not.toMatch(/-webkit-mask|mask:/);
      expect(css).not.toMatch(/inset [1-9]px 0 0/); // barra laterale
    });
    it(`${corto}: i raggi vengono dai token (o il cerchio al 50%)`, () => {
      for (const m of css.matchAll(/border-radius:\s*([^;}]+)[;}]/g)) {
        expect(m[1].trim(), `${corto}: ${m[0]}`).toMatch(/^(var\(--radius[a-z-]*\)|50%|inherit)(\s+(var\(--radius[a-z-]*\)|0))*$/);
      }
    });
    it(`${corto}: niente pillole scritte a mano né paragrafi con <br />`, () => {
      expect(css).not.toMatch(/\.(attesa-t|fatto|conta)\s*\{/);
      expect(src.slice(0, src.indexOf('<style>') < 0 ? undefined : src.indexOf('<style>'))).not.toContain('<br />');
    });
  }

  it('i bottoni principali dei moduli sono btn-accent', () => {
    for (const n of ['CorsoForm', 'LezioneForm', 'EventoForm', 'EccezioneForm', 'GestioneFasce', 'Iscritti']) {
      const src = Object.entries(file).find(([k]) => k.endsWith(`/${n}.svelte`))![1];
      expect(src, n).not.toContain('btn-primary');
    }
  });
});
