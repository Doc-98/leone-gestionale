<script lang="ts">
  import Annunciatore from '../components/Annunciatore.svelte';
  import MessaggioBlocco from '../components/MessaggioBlocco.svelte';
  import { annunciando } from '../lib/annuncia';

  /** Supporto di `annuncia.componente.test.ts`: l'annunciatore, un `MessaggioBlocco` e un riquadro con l'azione `annunciando`. */
  let { testo = '', tipo = 'err', chiave, azione = '' }: { testo?: string; tipo?: 'err' | 'ok' | 'avviso'; chiave?: unknown; azione?: string } = $props();
</script>

<Annunciatore />
<MessaggioBlocco {testo} {tipo} {chiave} />
{#if azione}<p class="msg err" data-testid="azione" use:annunciando={{ testo: azione, tipo: 'err' }}>{azione}</p>{/if}
