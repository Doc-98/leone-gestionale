package it.leonexiii.gestionale.pianovasca;

import it.leonexiii.gestionale.condiviso.Conflitto;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Il controllo dei collegamenti tra i livelli dei corsi (ADR 0026 e 0033), uguale per il foglio del corso e per la pagina
 * dei percorsi: il successivo è un corso dello stesso impianto e diverso dal corso, e i collegamenti non girano in tondo.
 * Si cercano i giri solo partendo dai corsi che cambiano: un giro già presente nei dati che non passa da nessun cambio
 * viene ignorato (non lo causa questo salvataggio). Lavora in memoria sui corsi dell'impianto, già letti (e bloccati) con una sola query.
 */
final class ControlloLivelli {

    static final String CODICE_GIRO = "LIVELLI_IN_TONDO";

    private ControlloLivelli() {}

    /**
     * @param corsiDellImpianto tutti i corsi dell'impianto, come sono ora (possono mancare quelli non ancora salvati)
     * @param nomiExtra         nomi dei corsi non ancora salvati che compaiono nei cambi (corso nuovo)
     * @param cambi             corso → nuovo successivo (o null), solo per i corsi che cambiano
     * @throws IllegalArgumentException (400) successivo o corso inesistente o di un altro impianto, corso uguale al successivo
     * @throws Conflitto                (409, {@link #CODICE_GIRO}) dopo i cambi i collegamenti girerebbero in tondo
     */
    static void controlla(Collection<Corso> corsiDellImpianto, Map<UUID, String> nomiExtra, Map<UUID, UUID> cambi) {
        Map<UUID, String> nomi = new HashMap<>(nomiExtra);
        Map<UUID, UUID> finale = new HashMap<>();
        for (Corso c : corsiDellImpianto) {
            nomi.put(c.getId(), c.getNome());
            finale.put(c.getId(), c.getLivelloSuccessivoId());
        }
        for (var e : cambi.entrySet()) {
            UUID corso = e.getKey();
            UUID dopo = e.getValue();
            if (!nomi.containsKey(corso))
                throw new IllegalArgumentException("Non si può salvare: un corso non esiste o non è di questo impianto.\nRicarica la pagina: poi riordina di nuovo i percorsi.");
            if (dopo == null) continue;
            if (dopo.equals(corso))
                throw new IllegalArgumentException("Non si può scegliere questo livello successivo: è il corso stesso.\nScegli un altro corso: oppure nessuno.");
            if (!nomi.containsKey(dopo))
                throw new IllegalArgumentException("Non si può scegliere il livello successivo: il corso non esiste più o non è di questo impianto.\nScegli un corso dello stesso impianto: oppure nessuno.");
        }
        finale.putAll(cambi);
        Set<UUID> senzaGiro = new HashSet<>(); // già percorsi fino in fondo: non si rifanno (costo lineare)
        for (UUID partenza : cambi.keySet()) {
            List<UUID> strada = new ArrayList<>();
            for (UUID x = partenza; x != null && !senzaGiro.contains(x); x = finale.get(x)) {
                int gia = strada.indexOf(x);
                if (gia >= 0) {
                    String giro = strada.subList(gia, strada.size()).stream().map(id -> "«" + nomi.get(id) + "»").collect(Collectors.joining(", "));
                    throw new Conflitto("Non si può salvare: i livelli girerebbero in tondo (" + giro + ").\nTogli uno dei collegamenti del giro: poi salva di nuovo.", CODICE_GIRO);
                }
                strada.add(x);
            }
            senzaGiro.addAll(strada);
        }
    }
}
