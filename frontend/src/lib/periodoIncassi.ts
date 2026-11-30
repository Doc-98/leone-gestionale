import { aggiungiGiorni, lunedi } from './date';

/**
 * Il periodo degli incassi (viste Periodo, Registro, Chiusure): una tendina di periodi pronti più «Scegli le date…»,
 * che tiene l'intervallo libero. L'API resta `da`/`a`.
 */
export type IdPeriodoIncassi = 'oggi' | 'ieri' | 'settimana' | 'mese' | 'mese-scorso' | 'date';

export const PERIODI_INCASSI: { id: IdPeriodoIncassi; nome: string }[] = [
  { id: 'oggi', nome: 'Oggi' },
  { id: 'ieri', nome: 'Ieri' },
  { id: 'settimana', nome: 'Questa settimana' },
  { id: 'mese', nome: 'Questo mese' },
  { id: 'mese-scorso', nome: 'Mese scorso' },
  { id: 'date', nome: 'Scegli le date…' },
];

/** Da e a di un periodo pronto; per «Scegli le date…» nessuno (resta l'intervallo che c'è). */
export function intervalloIncassi(id: IdPeriodoIncassi, oggi: string): { da: string; a: string } | null {
  const primoMese = `${oggi.slice(0, 8)}01`;
  switch (id) {
    case 'oggi': return { da: oggi, a: oggi };
    case 'ieri': { const ieri = aggiungiGiorni(oggi, -1); return { da: ieri, a: ieri }; }
    case 'settimana': return { da: lunedi(oggi), a: oggi };
    case 'mese': return { da: primoMese, a: oggi };
    case 'mese-scorso': { const fine = aggiungiGiorni(primoMese, -1); return { da: `${fine.slice(0, 8)}01`, a: fine }; }
    default: return null;
  }
}

/** Quale voce della tendina descrive l'intervallo: un periodo pronto se coincide, altrimenti «date». Con `libero` sempre «date». */
export function periodoDi(da: string, a: string, oggi: string, libero: boolean): IdPeriodoIncassi {
  if (libero) return 'date';
  const pronto = PERIODI_INCASSI.find((p) => {
    const i = intervalloIncassi(p.id, oggi);
    return i != null && i.da === da && i.a === a;
  });
  return pronto?.id ?? 'date';
}
