import type { VoceElencoClienti } from './api';

/**
 * Genera il CSV UTF-8 (con separatore `;` e BOM per Excel italiano) della directory clienti.
 */
function cellaCsv(valore: string | number | null | undefined): string {
  const s = valore == null ? '' : String(valore);
  if (/[;"\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const STATO_CERT: Record<VoceElencoClienti['certificatoStato'], string> = {
  VALIDO: 'Valido',
  SCADUTO: 'Scaduto',
  ASSENTE: 'Assente',
};

export function generaCsvClienti(righe: VoceElencoClienti[]): string {
  const intestazione = ['Cognome', 'Nome', 'Data di nascita', 'Età', 'Email', 'Telefono', 'Abbonamento', 'Certificato', 'Tesserato', 'Da pagare (€)'];
  const corpo = righe.map((r) => [
    r.cognome,
    r.nome,
    r.dataNascita ?? '',
    r.eta ?? '',
    r.email ?? '',
    r.telefono ?? '',
    r.attivo ? 'Attivo' : 'Non attivo',
    STATO_CERT[r.certificatoStato],
    r.tesserato ? 'Sì' : 'No',
    r.debito > 0 ? r.debito.toFixed(2).replace('.', ',') : '0,00',
  ].map(cellaCsv).join(';'));
  return '\uFEFF' + [intestazione.join(';'), ...corpo].join('\r\n');
}

export function scaricaCsvClienti(righe: VoceElencoClienti[], nomeFile: string) {
  const blob = new Blob([generaCsvClienti(righe)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeFile;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
