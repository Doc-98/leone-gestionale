import { leggiPreferenza, rimuoviPreferenza, salvaPreferenza } from './preferenze';
import { leggiStato, scriviStato, VERSI, type ColonnaOrdine, type StatoOrdine, type VecchiaPreferenza, type Verso } from './ordine';

/**
 * L'ordinamento comune delle tabelle (ADR 0034): quale colonna e in che verso, con la scelta ricordata su questo
 * dispositivo per ogni account (`ordine.<nome>` = `<colonna>:<verso>`). Lo leggono `Tabella` (intestazioni da toccare) e
 * `MenuOrdina` (il menu «Ordina per» della barra, con le righe a scheda); la pagina ordina le sue righe con `ordina()`.
 */

export * from './ordine';

export class Ordine<R> {
  readonly nome: string;
  readonly colonne: readonly ColonnaOrdine<R>[];
  private readonly predefinito: StatoOrdine;
  colonna = $state('');
  verso = $state<Verso>('su');

  constructor(nome: string, colonne: readonly ColonnaOrdine<R>[], predefinito: { colonna: string; verso?: Verso }, vecchia?: VecchiaPreferenza) {
    if (!colonne.length) throw new Error('Un ordine ha almeno una colonna.');
    this.nome = nome;
    this.colonne = colonne;
    const prima = colonne.find((c) => c.id === predefinito.colonna) ?? colonne[0];
    this.predefinito = { colonna: prima.id, verso: predefinito.verso ?? prima.versoIniziale ?? 'su' };
    if (vecchia) this.traduciVecchia(vecchia);
    const scelto = this.preferenza();
    this.colonna = scelto.colonna;
    this.verso = scelto.verso;
  }

  /** Se c'è la scelta di prima e non ancora quella nuova, la traduce e la salva; la vecchia si toglie comunque (una volta sola). */
  private traduciVecchia(v: VecchiaPreferenza) {
    const vecchio = leggiPreferenza(v.chiave, '');
    if (!vecchio) return;
    if (!leggiPreferenza(`ordine.${this.nome}`, '')) {
      const s = v.traduci(vecchio);
      if (s && this.colonne.some((c) => c.id === s.colonna)) salvaPreferenza(`ordine.${this.nome}`, scriviStato(s));
    }
    rimuoviPreferenza(v.chiave);
  }

  /** La scelta salvata, se c'è ed è ancora valida (la colonna c'è, il verso è `su` o `giu`); altrimenti il predefinito. */
  private preferenza(): StatoOrdine {
    const letto = leggiStato(leggiPreferenza(`ordine.${this.nome}`, scriviStato(this.predefinito)));
    return letto && this.colonne.some((c) => c.id === letto.colonna) ? letto : this.predefinito;
  }

  private salva() {
    salvaPreferenza(`ordine.${this.nome}`, scriviStato({ colonna: this.colonna, verso: this.verso }));
  }

  /** Il tocco su un'intestazione: una colonna nuova parte dal suo verso iniziale, la stessa colonna inverte. */
  tocca(id: string): void {
    const c = this.colonne.find((x) => x.id === id);
    if (!c) return;
    if (id === this.colonna) this.verso = this.verso === 'su' ? 'giu' : 'su';
    else {
      this.colonna = id;
      this.verso = c.versoIniziale ?? 'su';
    }
    this.salva();
  }

  /** Sceglie colonna e verso insieme (il menu). Una colonna che non c'è non cambia niente. */
  imposta(id: string, verso: Verso): void {
    if (!this.colonne.some((x) => x.id === id)) return;
    this.colonna = id;
    this.verso = verso;
    this.salva();
  }

  /** `aria-sort` per il `th` di una colonna: `none` per le altre. */
  ariaSort(id: string): 'ascending' | 'descending' | 'none' {
    if (id !== this.colonna) return 'none';
    return this.verso === 'su' ? 'ascending' : 'descending';
  }

  get corrente(): ColonnaOrdine<R> {
    return this.colonne.find((c) => c.id === this.colonna) ?? this.colonne[0];
  }

  /** Il verso di una colonna a parole: «dalla A alla Z», «dal più recente». */
  versoInParole(id: string, verso: Verso): string {
    const c = this.colonne.find((x) => x.id === id);
    return (c?.versi ?? VERSI[c?.tipo ?? 'testo'])[verso];
  }

  /** La scelta di adesso a parole, per il nome del pulsante: «Persona, dalla A alla Z». */
  get inParole(): string {
    return `${this.corrente.titolo}, ${this.versoInParole(this.corrente.id, this.verso)}`;
  }

  /** Le righe in ordine (una copia; a parità resta l'ordine di partenza). I vuoti vanno in fondo in tutti e due i versi. */
  ordina(righe: readonly R[]): R[] {
    const { confronta } = this.corrente;
    const segno = this.verso === 'su' ? 1 : -1;
    const vuoto = confronta.vuoto;
    return righe
      .map((r, i) => ({ r, i, v: vuoto ? vuoto(r) : false }))
      .sort((x, y) => {
        if (x.v !== y.v) return x.v ? 1 : -1;
        if (x.v) return x.i - y.i;
        return segno * confronta(x.r, y.r) || x.i - y.i;
      })
      .map((x) => x.r);
  }
}

/**
 * Crea l'ordine di una pagina. `nome` è la chiave della preferenza (`ordine.<nome>`): uno per tabella.
 * `predefinito` è la colonna di partenza (il verso, se manca, è il `versoIniziale` della colonna).
 * `vecchia`: la preferenza di una versione precedente (un'altra chiave), tradotta una volta e poi tolta.
 */
export function creaOrdine<R>(nome: string, colonne: readonly ColonnaOrdine<R>[], predefinito: { colonna: string; verso?: Verso }, vecchia?: VecchiaPreferenza): Ordine<R> {
  return new Ordine<R>(nome, colonne, predefinito, vecchia);
}
