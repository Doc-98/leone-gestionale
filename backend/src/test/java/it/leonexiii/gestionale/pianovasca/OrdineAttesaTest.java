package it.leonexiii.gestionale.pianovasca;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** L'ordine di una lista d'attesa (ADR 0026 §8, D6): passaggi di livello, poi le voci da campagna per posizione, poi le altre per arrivo. */
class OrdineAttesaTest {

    private static final UUID TURNO = UUID.randomUUID();
    private static final Instant INIZIO = Instant.parse("2100-01-01T10:00:00Z");

    private static Attesa voce(int minuto) {
        return new Attesa(TURNO, UUID.randomUUID(), null, null, INIZIO.plusSeconds(60L * minuto));
    }

    private static List<Attesa> ordinate(Attesa... voci) {
        return List.of(voci).stream().sorted(Attesa.ORDINE).toList();
    }

    @Test
    void passaggioPoiCampagnaPerPosizionePoiLeAltrePerArrivo() {
        Attesa normale = voce(0);                 // aggiunta prima di tutte
        Attesa nove = voce(2);                    // da campagna, posizione 9, aggiunta per prima
        Attesa tre = voce(3);                     // da campagna, posizione 3, aggiunta dopo
        Attesa passaggio = voce(4);               // passaggio di livello, aggiunta per ultima
        Attesa altra = voce(1);
        nove.daCampagna(UUID.randomUUID(), "ISC-AAAAAA", 9, null);
        tre.daCampagna(UUID.randomUUID(), "ISC-BBBBBB", 3, LocalDate.of(2100, 6, 30));
        passaggio.perPassaggio(UUID.randomUUID());

        assertThat(ordinate(normale, nove, tre, passaggio, altra)).containsExactly(passaggio, tre, nove, normale, altra);
    }

    @Test
    void aParitaDiPosizioneVincePerArrivoEIlPassaggioVinceSempre() {
        Attesa primo = voce(1), secondo = voce(2), passaggioDaCampagna = voce(3);
        primo.daCampagna(UUID.randomUUID(), "ISC-AAAAAA", 5, null);
        secondo.daCampagna(UUID.randomUUID(), "ISC-BBBBBB", 5, null);
        // una voce nata da un passaggio che prende anche i dati di una campagna resta tra i passaggi, davanti a tutti
        passaggioDaCampagna.perPassaggio(UUID.randomUUID());
        passaggioDaCampagna.daCampagna(UUID.randomUUID(), "ISC-CCCCCC", 40, null);

        assertThat(ordinate(secondo, primo, passaggioDaCampagna)).containsExactly(passaggioDaCampagna, primo, secondo);
    }
}
