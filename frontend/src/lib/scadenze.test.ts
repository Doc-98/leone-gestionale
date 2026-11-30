import { describe, expect, it } from 'vitest';
import { ENTRO_PARTENZA, ENTRO_SCADENZE } from './scadenze';

describe('scadenze', () => {
  it('«entro» ha tre scelte e la partenza è tra quelle', () => {
    expect(ENTRO_SCADENZE).toEqual([7, 30, 60]);
    expect(ENTRO_SCADENZE).toContain(ENTRO_PARTENZA);
  });
});
