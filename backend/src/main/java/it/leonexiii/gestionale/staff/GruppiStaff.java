package it.leonexiii.gestionale.staff;

import it.leonexiii.gestionale.identita.Permesso;
import it.leonexiii.gestionale.identita.Utente;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * I gruppi di staff (le mansioni) di cui un utente vede ore e compensi (ADR 0022): negli impianti in cui ha il
 * permesso «Ore dello staff», i gruppi che coordina; se in un impianto non ne coordina nessuno, tutti quelli
 * dell'impianto (la direzione). Chi ha smesso di coordinare l'ultima mansione di un impianto (c'è in
 * {@code coordinatore_senza_gruppi}) lì non vede nessun gruppo finché non torna coordinatore di qualcuna, a meno che abbia «Ruoli e permessi» (direzione e admin).
 *
 * Una mansione eliminata (ADR 0030) non ha più coordinatori: i suoi turni passati li vede solo chi in quell'impianto
 * vede tutti i gruppi, con il nome che il turno si è portato dietro.
 */
@Component
class GruppiStaff {

    /**
     * Cosa vede un utente: i gruppi che esistono ancora e che gli spettano, gli impianti con «Ore dello staff» e quelli
     * in cui li vede tutti (comprese le mansioni eliminate). {@code senzaGruppi}: ha il permesso ma, per la regola del
     * coordinatore rimasto senza mansioni, non vede nessun gruppo in nessun impianto.
     */
    record Ambito(List<Mansione> vive, Set<UUID> impianti, Set<UUID> impiantiTutti, boolean senzaGruppi) {

        boolean vuoto() {
            return impianti.isEmpty() || (vive.isEmpty() && impiantiTutti.isEmpty());
        }

        Set<UUID> idVive() {
            return vive.stream().map(Mansione::getId).collect(Collectors.toSet());
        }

        /** Il turno è di un gruppo che l'utente vede? */
        boolean vede(Turno t) {
            if (t.mansioneEsiste()) return vive.stream().anyMatch(m -> m.getId().equals(t.getMansioneId()));
            return impiantiTutti.contains(t.impiantoId());
        }
    }

    private final Permessi permessi;
    private final MansioneRepository mansioni;
    private final CoordinatoreSenzaGruppiRepository senzaGruppi;

    GruppiStaff(Permessi permessi, MansioneRepository mansioni, CoordinatoreSenzaGruppiRepository senzaGruppi) {
        this.permessi = permessi;
        this.mansioni = mansioni;
        this.senzaGruppi = senzaGruppi;
    }

    Ambito ambito(Utente u) {
        Set<UUID> impianti = permessi.impianti(u, Permesso.ORE_STAFF);
        if (impianti.isEmpty()) return new Ambito(List.of(), Set.of(), Set.of(), false);
        List<Mansione> tutte = mansioni.findByImpiantoIdInOrderByNome(impianti);
        Map<UUID, List<Mansione>> perImpianto = tutte.stream().collect(Collectors.groupingBy(Mansione::getImpiantoId));
        Set<UUID> visibili = new HashSet<>();
        Set<UUID> impiantiTutti = new HashSet<>();
        // la direzione (chi ha «Ruoli e permessi» nell'impianto, admin compresi) non resta mai senza gruppi
        Set<UUID> direzione = permessi.impianti(u, Permesso.RUOLI);
        Set<UUID> esclusi = senzaGruppi.findByPersonaIdAndImpiantoIdIn(u.personaId(), impianti).stream()
            .map(CoordinatoreSenzaGruppi::getImpiantoId).filter(i -> !direzione.contains(i)).collect(Collectors.toSet());
        for (UUID impianto : impianti) {
            List<Mansione> delImpianto = perImpianto.getOrDefault(impianto, List.of());
            List<Mansione> miei = delImpianto.stream().filter(m -> m.getCoordinatori().contains(u.personaId())).toList();
            // ha smesso di coordinare l'ultima mansione: non è la direzione, in quell'impianto non vede niente
            if (miei.isEmpty() && esclusi.contains(impianto)) continue;
            if (miei.isEmpty()) impiantiTutti.add(impianto);
            (miei.isEmpty() ? delImpianto : miei).forEach(m -> visibili.add(m.getId()));
        }
        List<Mansione> vive = tutte.stream().filter(m -> visibili.contains(m.getId())).toList();
        return new Ambito(vive, impianti, impiantiTutti, !esclusi.isEmpty() && vive.isEmpty() && impiantiTutti.isEmpty());
    }
}
