package it.leonexiii.gestionale;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModule;
import org.springframework.modulith.core.ApplicationModules;

/** I moduli rispettano i confini: nessun accesso alle classi interne di un altro modulo, nessun ciclo. */
class ModuliTest {

    private static final ApplicationModules MODULI = ApplicationModules.of(GestionaleApplication.class);

    /** Da chi dipende un modulo (le dipendenze dirette, qualunque tipo), per nome. */
    private static Set<String> dipendenzeDi(ApplicationModule m) {
        return m.getDirectDependencies(MODULI).uniqueModules().map(x -> x.getIdentifier().toString()).collect(Collectors.toSet());
    }

    @Test
    void confiniDeiModuli() {
        MODULI.verify();
    }

    /**
     * ADR 0026: le campagne usano solo pianovasca, clienti, listino, pagamenti, identita, societa, notifiche e struttura (il nome dell'impianto nella ricevuta) (oltre al
     * modulo aperto condiviso), sempre dalle loro classi pubbliche; e nessun altro modulo dipende dalle campagne.
     * (Il modulo famiglie, ADR 0027, userà la classe pubblica Campagne: quando nasce si aggiunge qui.)
     */
    @Test
    void campagneUsanoSoloQuestiModuliENessunoUsaLeCampagne() {
        ApplicationModule campagne = MODULI.getModuleByName("campagne").orElseThrow();
        assertThat(dipendenzeDi(campagne)).isSubsetOf("pianovasca", "clienti", "listino", "pagamenti", "identita", "societa", "notifiche", "struttura", "condiviso");
        MODULI.stream().filter(m -> !m.equals(campagne)).forEach(m ->
            assertThat(dipendenzeDi(m)).as("il modulo %s non deve dipendere da campagne", m.getIdentifier()).doesNotContain("campagne"));
    }
}
