package it.leonexiii.gestionale.pianovasca;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * I «posti tenuti» (ADR 0026, §2): persone che non sono (ancora) iscritte a un turno ma hanno un posto riservato da una proposta
 * di una campagna aperta. Lo dichiara {@code pianovasca}, lo implementa {@code campagne}: così nessun modulo dipende dalle campagne.
 *
 * {@code tenuti} dà, per ogni turno, le persone con una proposta in bozza, aperta o accettata su quel turno, in una campagna
 * aperta il cui periodo (o stagione) contiene il giorno. Chi è già iscritto al turno in quel giorno lo toglie {@code pianovasca}
 * (conosce le iscrizioni): il posto tenuto non si conta due volte.
 */
public interface PostiTenuti {

    Map<UUID, Set<UUID>> tenuti(Collection<UUID> lezioni, LocalDate giorno);

    /**
     * I primi giorni (dopo {@code dopo}) dei periodi di campagne aperte che tengono posti su questi turni: serve a controllare
     * un'iscrizione senza fine, che dal primo giorno di quei periodi si troverebbe con i posti già tenuti.
     */
    default java.util.List<LocalDate> iniziFuturi(Collection<UUID> lezioni, LocalDate dopo) {
        return java.util.List.of();
    }
}
