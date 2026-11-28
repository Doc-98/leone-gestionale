/** Account: testi brevi per l'elenco compatto (telefono e tablet). Funzioni pure. */
import type { Account } from './api';

const FUSO = 'Europe/Rome';

const parti = (d: Date) => {
  const f = new Intl.DateTimeFormat('it-IT', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const m: Record<string, string> = {};
  for (const p of f.formatToParts(d)) m[p.type] = p.value;
  return { anno: Number(m.year), mese: m.month, giorno: m.day, ora: m.hour, minuti: m.minute };
};

/** Giorni dal calendario di Roma (per «oggi» e «ieri» a cavallo della mezzanotte). */
const giorniCivili = (p: { anno: number; mese: string; giorno: string }) => Math.floor(Date.UTC(p.anno, Number(p.mese) - 1, Number(p.giorno)) / 86_400_000);

/** «oggi 20:07», «ieri 18:05», «21/11 18:48» (stesso anno), «21/11/2025» (anno diverso); senza accessi «nessun accesso». */
export function accessoBreve(iso: string | null, adesso: Date): string {
  if (!iso) return 'nessun accesso';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'nessun accesso';
  const a = parti(d);
  const o = parti(adesso);
  const ora = `${a.ora}:${a.minuti}`;
  const diff = giorniCivili(o) - giorniCivili(a);
  if (diff === 0) return `oggi ${ora}`;
  if (diff === 1) return `ieri ${ora}`;
  if (a.anno !== o.anno) return `${a.giorno}/${a.mese}/${a.anno}`;
  return `${a.giorno}/${a.mese} ${ora}`;
}

/**
 * La riga sotto il nome nell'elenco: il primo ruolo («Coordinatore · Piscina», «+1» se ce ne sono altri, «Nessun ruolo»)
 * e lo stato («primo accesso da fare» o l'ultimo accesso).
 */
export function riassuntoAccount(
  a: Pick<Account, 'ruoli' | 'deveCambiarePassword' | 'ultimoAccesso'>,
  nomeRuolo: (codice: string) => string,
  nomeImpianto: (id: string | null) => string | null,
  adesso: Date,
): string {
  let ruolo = 'Nessun ruolo';
  if (a.ruoli.length > 0) {
    const primo = a.ruoli[0];
    const impianto = primo.impiantoId ? nomeImpianto(primo.impiantoId) : null;
    ruolo = nomeRuolo(primo.ruolo) + (impianto ? ` · ${impianto}` : '');
    if (a.ruoli.length > 1) ruolo += ` +${a.ruoli.length - 1}`;
  }
  const stato = a.deveCambiarePassword ? 'primo accesso da fare' : accessoBreve(a.ultimoAccesso, adesso);
  return `${ruolo} · ${stato}`;
}
