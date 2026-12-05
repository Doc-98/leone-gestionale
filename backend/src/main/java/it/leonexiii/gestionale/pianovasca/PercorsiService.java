package it.leonexiii.gestionale.pianovasca;

import it.leonexiii.gestionale.identita.Utente;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Percorsi dei corsi (ADR 0033): più collegamenti «livello successivo» di un impianto salvati insieme, tutti o nessuno. */
@Service
class PercorsiService {

    static final int MASSIMO_COLLEGAMENTI = 500;

    record Collegamento(UUID corsoId, UUID successivoId) {}

    record PercorsiInput(UUID impiantoId, List<Collegamento> collegamenti) {}

    record PercorsiDto(UUID impiantoId, List<Collegamento> collegamenti) {}

    private final CorsoRepository corsi;
    private final AccessoPiano accesso;

    PercorsiService(CorsoRepository corsi, AccessoPiano accesso) {
        this.corsi = corsi;
        this.accesso = accesso;
    }

    @Transactional
    PercorsiDto salva(Utente u, PercorsiInput in) {
        if (in == null || in.impiantoId() == null)
            throw new IllegalArgumentException("Non si può salvare: manca l'impianto.\nScegli l'impianto: poi salva di nuovo.");
        accesso.richiediGestione(u, in.impiantoId());
        if (in.collegamenti() == null)
            throw new IllegalArgumentException("Non si può salvare: mancano i collegamenti.\nRiordina i percorsi: poi salva di nuovo.");
        if (in.collegamenti().size() > MASSIMO_COLLEGAMENTI)
            throw new IllegalArgumentException("Non si può salvare: i collegamenti sono più di " + MASSIMO_COLLEGAMENTI + ".\nSalvali in più volte: non è stato cambiato niente.");
        Map<UUID, UUID> cambi = new LinkedHashMap<>();
        Set<UUID> visti = new HashSet<>();
        for (Collegamento c : in.collegamenti()) {
            if (c == null || c.corsoId() == null)
                throw new IllegalArgumentException("Non si può salvare: un collegamento non indica il corso.\nRiordina di nuovo i percorsi: poi salva.");
            if (!visti.add(c.corsoId()))
                throw new IllegalArgumentException("Non si può salvare: lo stesso corso compare due volte.\nRicarica la pagina: poi riordina di nuovo i percorsi.");
            cambi.put(c.corsoId(), c.successivoId());
        }
        List<Corso> dellImpianto = corsi.bloccaDelImpianto(in.impiantoId());
        ControlloLivelli.controlla(dellImpianto, Map.of(), cambi);
        for (Corso c : dellImpianto) if (cambi.containsKey(c.getId())) c.livelloSuccessivo(cambi.get(c.getId()));
        corsi.flush();
        return new PercorsiDto(in.impiantoId(), dellImpianto.stream().map(c -> new Collegamento(c.getId(), c.getLivelloSuccessivoId())).toList());
    }
}
