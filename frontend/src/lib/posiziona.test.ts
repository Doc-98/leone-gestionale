import { describe, expect, it } from 'vitest';
import { posizionaBolla, posizionaMenu, type Rett } from './posiziona';

const vista = { w: 390, h: 844 };
const bolla = { w: 280, h: 80 };
const i = (x: number, y: number): Rett => ({ x, y, w: 40, h: 40 });
const iCentrata = (cx: number, y = 100): Rett => ({ x: cx - 12, y, w: 24, h: 24 });

describe('posizionaBolla', () => {
  it('«i» al centro: la bolla è centrata sotto, la punta è al centro della bolla', () => {
    const p = posizionaBolla(i(175, 200), bolla, vista);
    expect(p.sotto).toBe(true);
    expect(p.x).toBe(55);
    expect(p.y).toBe(248);
    expect(p.punta).toBe(140);
  });

  it('«i» vicina ai bordi: bolla a 16px, punta segue la «i» fino a `raggio` dagli angoli', () => {
    const sx = posizionaBolla(i(4, 200), bolla, vista);
    expect(sx.x).toBe(16);
    expect(sx.punta).toBe(12);
    const dx = posizionaBolla({ x: 362, y: 100, w: 24, h: 24 }, bolla, vista);
    expect(dx.x + bolla.w).toBe(vista.w - 16);
    expect(dx.punta).toBe(bolla.w - 12);
    // spostata a sinistra/destra ma con punta libera di seguire il centro
    const pSx = posizionaBolla(iCentrata(100), bolla, vista);
    expect(pSx.x).toBe(16);
    expect(pSx.x + pSx.punta).toBe(100);
    const pDx = posizionaBolla(iCentrata(300), bolla, vista);
    expect(pDx.x).toBe(vista.w - 16 - bolla.w);
    expect(pDx.x + pDx.punta).toBe(300);
  });

  it('proprietà orizzontali: margini, intervallo punta, inseguimento e simmetria', () => {
    for (let cx = 0; cx <= vista.w; cx += 5) {
      const p = posizionaBolla(iCentrata(cx), bolla, vista);
      expect(p.x).toBeGreaterThanOrEqual(16);
      expect(p.x + bolla.w).toBeLessThanOrEqual(vista.w - 16);
      expect(p.punta).toBeGreaterThanOrEqual(12);
      expect(p.punta).toBeLessThanOrEqual(bolla.w - 12);
      if (cx >= 28 && cx <= vista.w - 28) expect(p.x + p.punta).toBeCloseTo(cx, 6);
    }
    const a = posizionaBolla(iCentrata(50), bolla, vista);
    const b = posizionaBolla(iCentrata(vista.w - 50), bolla, vista);
    expect(a.x + b.x + bolla.w).toBe(vista.w);
    expect(a.punta + b.punta).toBe(bolla.w);
  });

  it('vista stretta: parte dal margine sinistro e la punta resta dentro la bolla', () => {
    const p = posizionaBolla(i(100, 200), { w: 250, h: 60 }, { w: 280, h: 600 });
    expect(p.x).toBe(16);
    expect(p.punta).toBeGreaterThanOrEqual(12);
    expect(p.punta).toBeLessThanOrEqual(250 - 12);
  });

  it('verticale: sotto finché c\'è posto (anche se sopra c\'è di più), sopra solo se non ci sta, sotto se non ci sta da nessuna parte', () => {
    expect(posizionaBolla(i(175, 500), bolla, vista).sotto).toBe(true);
    // spazio sotto = 844 - 240 - 8 - 16 = 580: ci sta appena
    expect(posizionaBolla(i(175, 200), { w: 280, h: 580 }, vista).sotto).toBe(true);
    const sopra = posizionaBolla(i(175, 800), bolla, vista);
    expect(sopra.sotto).toBe(false);
    expect(sopra.y).toBe(800 - 8 - bolla.h);
    expect(sopra.y).toBeGreaterThanOrEqual(0);
    expect(posizionaBolla(i(175, 100), { w: 280, h: 500 }, { w: 390, h: 300 }).sotto).toBe(true);
  });

  it('opzioni personalizzate, purezza e valori finiti anche con «i» fuori schermo', () => {
    const p = posizionaBolla(i(0, 100), bolla, vista, { margine: 24, distanza: 4, raggio: 20 });
    expect(p).toMatchObject({ x: 24, y: 144, punta: 20 });
    expect(posizionaBolla(i(0, 100), bolla, vista, { margine: 0 }).x).toBe(0);
    const congelati = [Object.freeze(i(10, 20)), Object.freeze({ ...bolla }), Object.freeze({ ...vista })] as const;
    expect(posizionaBolla(...congelati)).toEqual(posizionaBolla(...congelati));
    const fuori = posizionaBolla({ x: -50, y: -50, w: 24, h: 24 }, bolla, vista);
    for (const n of [fuori.x, fuori.y, fuori.punta]) expect(Number.isFinite(n)).toBe(true);
  });
});

describe('posizionaMenu', () => {
  const pannello = { w: 220, h: 200 };

  it('sotto il pulsante, allineato a destra; se a destra non sta, al bordo sinistro', () => {
    const m = posizionaMenu(i(330, 100), pannello, vista);
    expect(m.sotto).toBe(true);
    expect(m.x + pannello.w).toBe(370);
    expect(m.y).toBe(148);
    expect(posizionaMenu(i(20, 100), pannello, vista).x).toBe(20);
  });

  it('mai fuori dai margini in qualunque posizione del pulsante', () => {
    expect(posizionaMenu(i(4, 100), pannello, vista).x).toBe(16);
    for (let x = 0; x <= vista.w - 44; x += 20) {
      const m = posizionaMenu({ x, y: 20, w: 44, h: 44 }, { w: 300, h: 200 }, vista, { margine: 16, distanza: 8 });
      expect(m.x).toBeGreaterThanOrEqual(16);
      expect(m.x + 300).toBeLessThanOrEqual(vista.w - 16);
    }
    expect(posizionaMenu(i(vista.w - 44, 100), { w: 380, h: 100 }, vista).x).toBeGreaterThanOrEqual(16);
  });

  it('sopra se sotto non c\'è posto; sotto se non c\'è posto né sopra né sotto', () => {
    const m = posizionaMenu(i(330, 780), pannello, vista);
    expect(m.sotto).toBe(false);
    expect(m.y).toBe(780 - 8 - pannello.h);
    expect(posizionaMenu({ x: 330, y: 90, w: 44, h: 44 }, { w: 220, h: 150 }, { w: 390, h: 200 }).sotto).toBe(true);
  });
});
