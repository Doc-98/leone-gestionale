import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../app.css', import.meta.url), 'utf8');

function blocco(selettore: string): string {
  const i = css.indexOf(selettore + ' {');
  if (i < 0) throw new Error('blocco non trovato: ' + selettore);
  return css.slice(i, css.indexOf('}', i));
}
function token(b: string, nome: string): string {
  const m = b.match(new RegExp('--' + nome + ':\\s*(#[0-9a-fA-F]{6})'));
  if (!m) throw new Error('token non trovato: ' + nome);
  return m[1];
}
function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function rapporto(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('Contrasti di --surface-elevated (specifica brief §2.A.4)', () => {
  const temi = { chiaro: ':root', scuro: ":root[data-tema='scuro']" };
  for (const [tema, sel] of Object.entries(temi)) {
    const chiaroBase = blocco(':root');
    const b = blocco(sel);
    const sfondo = token(b, 'surface-elevated');
    for (const nome of ['ink', 'muted', 'cloro']) {
      it(`${nome} su surface-elevated ≥ 4,5:1 in tema ${tema}`, () => {
        // il tema scuro eredita da :root i token che non ridefinisce
        let colore: string;
        try { colore = token(b, nome); } catch { colore = token(chiaroBase, nome); }
        expect(rapporto(colore, sfondo)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
