import { describe, expect, it } from 'vitest';
import { dopoTab } from './fuoco';

describe('dopoTab', () => {
  it('gira in avanti e indietro', () => {
    expect(dopoTab(0, 3, false)).toBe(1);
    expect(dopoTab(2, 3, false)).toBe(0);
    expect(dopoTab(0, 3, true)).toBe(2);
    expect(dopoTab(1, 3, true)).toBe(0);
  });
  it('da fuori entra dal primo, o dall’ultimo con Maiusc', () => {
    expect(dopoTab(-1, 4, false)).toBe(0);
    expect(dopoTab(-1, 4, true)).toBe(3);
  });
  it('senza elementi non c’è dove andare', () => expect(dopoTab(-1, 0, false)).toBe(-1));
});
