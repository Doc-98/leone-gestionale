/**
 * Stato della barra laterale su desktop (espansa 248 px o ridotta a icon rail 68 px).
 * Preferenza per dispositivo, salvata in `localStorage` e commutabile con il pulsante o la scorciatoia `[`.
 */
export const CHIAVE_BARRA_LATO = 'leone:barra-lato';

function leggi(): boolean {
  try {
    return localStorage.getItem(CHIAVE_BARRA_LATO) === 'ridotta';
  } catch {
    return false;
  }
}

class BarraLato {
  ridotta = $state<boolean>(leggi());

  imposta(valore: boolean) {
    this.ridotta = valore;
    try {
      if (valore) localStorage.setItem(CHIAVE_BARRA_LATO, 'ridotta');
      else localStorage.removeItem(CHIAVE_BARRA_LATO);
    } catch {
      /* resta per questa sessione */
    }
  }

  inverti() {
    this.imposta(!this.ridotta);
  }

  ricarica() {
    this.ridotta = leggi();
  }
}

export const barraLato = new BarraLato();
