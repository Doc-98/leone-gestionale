import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import PeriodoIncassi from './PeriodoIncassi.svelte';

afterEach(cleanup);

const OGGI = '2026-11-18';
const tendina = () => screen.getByRole('combobox', { name: 'Periodo' }) as HTMLSelectElement;

describe('PeriodoIncassi', () => {
  it('è una tendina con i periodi pronti e «Scegli le date…»; con un periodo pronto non ci sono campi data', () => {
    render(PeriodoIncassi, { props: { da: OGGI, a: OGGI, oggi: OGGI } });
    expect([...tendina().options].map((o) => o.textContent)).toEqual(['Oggi', 'Ieri', 'Questa settimana', 'Questo mese', 'Mese scorso', 'Scegli le date…']);
    expect(tendina().value).toBe('oggi');
    expect(screen.queryByLabelText('Dal')).toBeNull();
    expect(screen.queryByLabelText('Al')).toBeNull();
  });

  it('un periodo pronto cambia da e a', async () => {
    render(PeriodoIncassi, { props: { da: OGGI, a: OGGI, oggi: OGGI } });
    await fireEvent.change(tendina(), { target: { value: 'mese-scorso' } });
    expect(tendina().value).toBe('mese-scorso');
  });

  it('«Scegli le date…» mostra i due campi data e tiene l\'intervallo che c\'era', async () => {
    render(PeriodoIncassi, { props: { da: '2026-11-01', a: OGGI, oggi: OGGI } });
    expect(tendina().value).toBe('mese');
    await fireEvent.change(tendina(), { target: { value: 'date' } });
    expect(tendina().value).toBe('date');
    expect((screen.getByLabelText('Dal') as HTMLInputElement).value).toBe('2026-11-01');
    expect((screen.getByLabelText('Al') as HTMLInputElement).value).toBe(OGGI);
  });

  it('un intervallo libero scelto dai campi resta su «Scegli le date…»', async () => {
    render(PeriodoIncassi, { props: { da: '2026-11-03', a: '2026-11-09', oggi: OGGI } });
    expect(tendina().value).toBe('date');
    await fireEvent.change(screen.getByLabelText('Dal'), { target: { value: '2026-11-04' } });
    expect(tendina().value).toBe('date');
    expect((screen.getByLabelText('Dal') as HTMLInputElement).value).toBe('2026-11-04');
  });

  it('dai campi si scelgono date che coincidono con un periodo pronto: i campi non spariscono da soli', async () => {
    render(PeriodoIncassi, { props: { da: '2026-11-03', a: '2026-11-09', oggi: OGGI } });
    await fireEvent.change(tendina(), { target: { value: 'date' } });
    await fireEvent.change(screen.getByLabelText('Dal'), { target: { value: OGGI } });
    await fireEvent.change(screen.getByLabelText('Al'), { target: { value: OGGI } });
    expect(tendina().value).toBe('date');
    expect(screen.getByLabelText('Dal')).toBeInTheDocument();
  });
});
