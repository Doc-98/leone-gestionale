/**
 * Logica pura per i dispositivi registrati e la scheda essenziale di Livello 2 (ADR 0036).
 * I componenti Svelte restano sottili e usano queste funzioni (tutte coperte da test Vitest).
 */
import type { DispositivoRegistrato, ImpostazioniSicurezza, StatoCertificatoEssenziale, StatoDispositivo } from './api';

export type FiltroStatoDispositivo = 'TUTTI' | 'ATTIVI' | 'REVOCATI';

const piega = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Normalizza un codice di abbinamento (solo 8 caratteri alfanumerici maiuscoli, senza spazi né trattini). */
export function normalizzaCodiceAbbinamento(s: string): string {
  return s.replace(/[\s-]+/g, '').toUpperCase().slice(0, 8);
}

/** Formatta il codice con il trattino al centro (es. «K7M4-P9X2») mentre si digita o si mostra. */
export function formattaCodiceAbbinamento(s: string): string {
  const n = normalizzaCodiceAbbinamento(s);
  return n.length > 4 ? `${n.slice(0, 4)}-${n.slice(4)}` : n;
}

/** Indirizzo completo da mettere nel QR per abbinare il dispositivo in un tocco. */
export function urlAbbinamento(codice: string, origine = ''): string {
  return `${origine}#/registra-dispositivo?codice=${encodeURIComponent(formattaCodiceAbbinamento(codice))}`;
}

/** Estrae l'eventuale codice di abbinamento passato nell'hash (`#/registra-dispositivo?codice=…` o `#/mio-account?abbina=…`). */
export function leggiCodiceDaHash(hash: string): string {
  const idx = hash.indexOf('?');
  if (idx === -1) return '';
  const p = new URLSearchParams(hash.slice(idx + 1));
  const raw = p.get('codice') ?? p.get('abbina') ?? '';
  return raw ? formattaCodiceAbbinamento(raw) : '';
}

/** Filtra i dispositivi per stato (segmentato a 3 voci) e per ricerca testuale su nome, postazione e impianto. */
export function filtraDispositivi(
  lista: DispositivoRegistrato[],
  cerca: string,
  filtro: FiltroStatoDispositivo,
): DispositivoRegistrato[] {
  const q = piega(cerca.trim());
  return lista.filter((d) => {
    if (filtro === 'ATTIVI' && d.stato !== 'ATTIVO' && d.stato !== 'IN_ATTESA') return false;
    if (filtro === 'REVOCATI' && d.stato !== 'REVOCATO') return false;
    if (!q) return true;
    const testo = piega(`${d.nome} ${d.postazione ?? ''} ${d.impiantoNome ?? 'tutta la societa'}`);
    return q.split(/\s+/).every((parola) => testo.includes(parola));
  });
}

export function etichettaStatoDispositivo(stato: StatoDispositivo): string {
  if (stato === 'ATTIVO') return 'Attivo';
  if (stato === 'IN_ATTESA') return 'In attesa';
  return 'Revocato';
}

export function etichettaCertificato(stato: StatoCertificatoEssenziale): string {
  if (stato === 'VALIDO') return 'Valido';
  if (stato === 'SCADUTO') return 'Scaduto';
  if (stato === 'NON_VALIDO') return 'Non più valido';
  return 'Mancante';
}

/** Conta le differenze tra due stati di ImpostazioniSicurezza (per BarraSalva). */
export function contaModificheSicurezza(salvate: ImpostazioniSicurezza, bozza: ImpostazioniSicurezza): number {
  let n = 0;
  if (salvate.richiediDispositivoSchedaCompleta !== bozza.richiediDispositivoSchedaCompleta) n++;
  if (salvate.durataCodiceOre !== bozza.durataCodiceOre) n++;
  if ((salvate.bloccoInattivitaMinuti ?? 10) !== (bozza.bloccoInattivitaMinuti ?? 10)) n++;
  return n;
}

const GIORNI_BREVI = ['', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];

export function giornoBreve(n: number): string {
  return GIORNI_BREVI[n] ?? '';
}

export function orarioTurno(inizio: string, fine: string): string {
  return `${inizio.slice(0, 5)}–${fine.slice(0, 5)}`;
}
