package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.pianovasca.PostiTenuti;
import it.leonexiii.gestionale.societa.Societa;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * I posti tenuti (ADR 0026, §2): per ogni turno, le persone con una proposta in bozza, aperta o accettata in una campagna
 * aperta il cui periodo (o stagione) contiene il giorno. Li chiede {@code pianovasca} per il piano vasca, per gli iscritti del
 * turno e per i controlli dei posti.
 */
@Component
class PostiTenutiCampagne implements PostiTenuti {

    private final PropostaRepository proposte;
    private final CampagnaRepository campagne;
    private final Societa societa;

    PostiTenutiCampagne(PropostaRepository proposte, CampagnaRepository campagne, Societa societa) {
        this.proposte = proposte;
        this.campagne = campagne;
        this.societa = societa;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UUID, Set<UUID>> tenuti(Collection<UUID> lezioni, LocalDate giorno) {
        Map<UUID, Set<UUID>> out = new HashMap<>();
        if (lezioni.isEmpty()) return out;
        List<Object[]> righe = proposte.occupantiNelleAperte(lezioni);
        if (righe.isEmpty()) return out;
        Map<UUID, Boolean> contiene = new HashMap<>();
        for (Object[] r : righe) {
            UUID campagnaId = (UUID) r[2];
            boolean dentro = contiene.computeIfAbsent(campagnaId, id -> {
                LocalDate[] w = finestra(id);
                return w != null && !giorno.isBefore(w[0]) && !giorno.isAfter(w[1]);
            });
            if (dentro) out.computeIfAbsent((UUID) r[0], k -> new HashSet<>()).add((UUID) r[1]);
        }
        return out;
    }

    @Override
    @Transactional(readOnly = true)
    public List<LocalDate> iniziFuturi(Collection<UUID> lezioni, LocalDate dopo) {
        if (lezioni.isEmpty()) return List.of();
        java.util.TreeSet<LocalDate> inizi = new java.util.TreeSet<>();
        Set<UUID> viste = new HashSet<>();
        for (Object[] r : proposte.occupantiNelleAperte(lezioni)) {
            UUID campagnaId = (UUID) r[2];
            if (!viste.add(campagnaId)) continue;
            LocalDate[] w = finestra(campagnaId);
            if (w != null && w[0].isAfter(dopo)) inizi.add(w[0]);
        }
        return List.copyOf(inizi);
    }

    /** Primo e ultimo giorno del periodo (o della stagione) della campagna; stessa regola di {@code Contesto.finestra}. */
    private LocalDate[] finestra(UUID campagnaId) {
        Campagna c = campagne.findById(campagnaId).orElseThrow();
        Societa.Periodo p = c.getPeriodoId() == null ? null : societa.periodo(c.getPeriodoId()).orElse(null);
        Societa.Stagione s = societa.stagione(c.getStagioneId()).orElse(null);
        if (p != null) return new LocalDate[] {p.dal(), p.al()};
        return s == null ? null : new LocalDate[] {s.dal(), s.al()};
    }
}
