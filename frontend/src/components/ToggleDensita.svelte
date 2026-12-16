<script lang="ts">
  import Icona from './Icona.svelte';
  import { densita } from '../lib/densita.svelte';
  import { toast } from '../lib/toast.svelte';

  /**
   * Toggle rapido di densità (Comoda ⇄ Compatta) per le viste dense (Directory clienti, Pianificazione).
   * Cambia subito la preferenza del dispositivo e propone «Annulla» nel Toast.
   */
  const compatta = $derived(densita.scelta === 'compatta');

  function alterna() {
    const prima = densita.scelta;
    const dopo = prima === 'compatta' ? 'comoda' : 'compatta';
    densita.imposta(dopo);
    toast.mostra(`Vista ${dopo}.`, { annulla: () => densita.imposta(prima) });
  }
</script>

<button
  type="button"
  class="btn btn-secondary btn-sm"
  aria-pressed={compatta}
  title={compatta ? 'Passa alla vista comoda' : 'Passa alla vista compatta'}
  onclick={alterna}
>
  <Icona nome="fasce" />{compatta ? 'Compatta' : 'Comoda'}
</button>
