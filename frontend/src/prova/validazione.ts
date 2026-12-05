import { screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';
import { annunciCorrenti } from '../lib/annuncia';

/**
 * Un campo con validazione a ogni tasto: con il valore sbagliato compare il messaggio (senza `role`, non annunciato) e il campo
 * lo cita con `aria-describedby`; con il valore giusto non c'è né messaggio né riferimento.
 */
export async function provaValidazioneATasto(campo: HTMLElement, sbagliato: string, giusto: string, messaggio: RegExp) {
  const u = userEvent.setup();
  await u.clear(campo);
  await u.type(campo, sbagliato);
  const msg = await screen.findByText(messaggio);
  expect(msg).not.toHaveAttribute('role');
  expect(msg.id).not.toBe('');
  expect(campo).toHaveAttribute('aria-describedby', msg.id);
  expect(annunciCorrenti().alert).not.toMatch(messaggio);
  expect(annunciCorrenti().status).not.toMatch(messaggio);
  await u.clear(campo);
  await u.type(campo, giusto);
  expect(screen.queryByText(messaggio)).toBeNull();
  expect(campo).not.toHaveAttribute('aria-describedby');
}
