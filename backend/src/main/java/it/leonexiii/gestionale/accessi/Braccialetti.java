package it.leonexiii.gestionale.accessi;

import it.leonexiii.gestionale.identita.Persone;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Per gli altri moduli (es. le macchine di phon e docce): di chi è un braccialetto letto. */
@Service
public class Braccialetti {

    /** Il braccialetto con quel codice e la persona; «attivo» false se smarrito, disattivato o riconsegnato. */
    public record Titolare(UUID braccialettoId, String codice, UUID personaId, String nome, String cognome, boolean attivo) {}

    private final BraccialettoRepository braccialetti;
    private final Persone persone;

    Braccialetti(BraccialettoRepository braccialetti, Persone persone) {
        this.braccialetti = braccialetti;
        this.persone = persone;
    }

    /** Il codice si normalizza come al tornello (esadecimale con o senza separatori, o il decimale del vecchio gestionale). */
    @Transactional(readOnly = true)
    public Optional<Titolare> titolare(String codice) {
        String c;
        try {
            c = Codici.normalizza(codice);
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
        var lista = braccialetti.findByCodiceOrderByAssegnatoIlDesc(c);
        var b = lista.stream().filter(Braccialetto::attivo).findFirst().or(() -> lista.stream().findFirst());
        return b.map(x -> {
            var s = persone.schede(List.of(x.getPersonaId())).get(x.getPersonaId());
            return new Titolare(x.getId(), x.getCodice(), x.getPersonaId(), s == null ? null : s.nome(), s == null ? null : s.cognome(), x.attivo());
        });
    }

    /** Il braccialetto con quell'id, con la persona. */
    @Transactional(readOnly = true)
    public Optional<Titolare> perId(UUID id) {
        return braccialetti.findById(id).map(this::titolare);
    }

    /** Tutti i braccialetti di una persona, dal più recente. */
    @Transactional(readOnly = true)
    public List<Titolare> diPersona(UUID personaId) {
        return braccialetti.findByPersonaIdOrderByAssegnatoIlDesc(personaId).stream().map(this::titolare).toList();
    }

    private Titolare titolare(Braccialetto x) {
        var s = persone.schede(List.of(x.getPersonaId())).get(x.getPersonaId());
        return new Titolare(x.getId(), x.getCodice(), x.getPersonaId(), s == null ? null : s.nome(), s == null ? null : s.cognome(), x.attivo());
    }

    /** Il codice normalizzato (per registrarlo), o quello scritto se non è un codice valido. */
    public String normalizza(String codice) {
        try {
            return Codici.normalizza(codice);
        } catch (IllegalArgumentException e) {
            return codice == null ? "" : codice.strip();
        }
    }

    /** Il codice normalizzato; lancia {@link IllegalArgumentException} se non è un codice valido. */
    public String normalizzaValido(String codice) {
        return Codici.normalizza(codice);
    }

    /**
     * Assegna un braccialetto importato da CSV senza addebitare cauzione (ADR 0038).
     * Restituisce {@code false} se il codice è già assegnato e non libero alla stessa persona;
     * lancia {@link it.leonexiii.gestionale.condiviso.Conflitto} se è già assegnato a un'altra persona.
     */
    @Transactional
    public boolean assegnaImportato(UUID personaId, String codice, java.time.Instant ora) {
        String c = Codici.normalizza(codice);
        var occupato = braccialetti.findByCodiceOrderByAssegnatoIlDesc(c).stream()
            .filter(b -> !b.stato().libero())
            .findFirst();
        if (occupato.isPresent()) {
            if (occupato.get().getPersonaId().equals(personaId)) return false;
            throw new it.leonexiii.gestionale.condiviso.Conflitto("Braccialetto " + c + " già assegnato a un'altra persona.");
        }
        braccialetti.saveAndFlush(new Braccialetto(c, personaId, "Importato da CSV", ora));
        return true;
    }
}
