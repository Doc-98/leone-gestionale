package it.leonexiii.gestionale.campagne;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import it.leonexiii.gestionale.condiviso.Conflitto;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Le regole pure delle campagne (posti, prezzo in proporzione, stati della richiesta): senza Spring e senza database. */
class RegoleCampagneTest {

    private static final UUID TURNO = UUID.randomUUID();

    @Test
    void chiHaUnaPropostaEGiaIscrittoOccupaUnPostoSolo() {
        UUID a = UUID.randomUUID(), b = UUID.randomUUID(), c = UUID.randomUUID();
        var t = PostiCampagna.turno(TURNO, 5, List.of(a, b), List.of(b, c));
        assertThat(t.occupati()).isEqualTo(3);
        assertThat(t.liberi()).isEqualTo(2);
        // senza contare una persona che c'è già, i posti liberi crescono; senza una che non c'è, restano
        assertThat(t.senza(b).liberi()).isEqualTo(3);
        assertThat(t.senza(UUID.randomUUID()).liberi()).isEqualTo(2);
    }

    @Test
    void ilSoprannumeroDiventaNegativoEIlTurnoSenzaLimiteNonHaLiberi() {
        UUID a = UUID.randomUUID(), b = UUID.randomUUID();
        assertThat(PostiCampagna.turno(TURNO, 1, List.of(a, b), List.of()).liberi()).isEqualTo(-1);
        assertThat(PostiCampagna.turno(TURNO, null, List.of(a), List.of()).liberi()).isNull();
    }

    @Test
    void iPostiLiberiDelCorsoSommanoITurniEtolgonoLePropostePrivediTurno() {
        var t1 = PostiCampagna.turno(UUID.randomUUID(), 4, List.of(UUID.randomUUID()), List.of());
        var t2 = PostiCampagna.turno(UUID.randomUUID(), 3, List.of(), List.of(UUID.randomUUID()));
        assertThat(PostiCampagna.liberiDelCorso(List.of(t1, t2), 0)).isEqualTo(5);
        assertThat(PostiCampagna.liberiDelCorso(List.of(t1, t2), 2)).isEqualTo(3);
        assertThat(PostiCampagna.postiDelCorso(List.of(t1, t2))).isEqualTo(7);
        // un turno senza limite rende illimitato il corso; un corso senza turni ha solo da togliere
        var libero = PostiCampagna.turno(UUID.randomUUID(), null, List.of(), List.of());
        assertThat(PostiCampagna.liberiDelCorso(List.of(t1, libero), 3)).isNull();
        assertThat(PostiCampagna.postiDelCorso(List.of(t1, libero))).isNull();
        assertThat(PostiCampagna.liberiDelCorso(List.of(), 1)).isEqualTo(-1);
    }

    @Test
    void leSettimaneSiContanoPerEccessoConGliEstremiCompresi() {
        LocalDate lun = LocalDate.of(2040, 9, 3);
        assertThat(PrezzoProporzionale.settimane(lun, lun)).isEqualTo(1);
        assertThat(PrezzoProporzionale.settimane(lun, lun.plusDays(6))).isEqualTo(1);
        assertThat(PrezzoProporzionale.settimane(lun, lun.plusDays(7))).isEqualTo(2);
        assertThat(PrezzoProporzionale.settimane(lun, lun.minusDays(1))).isZero();
    }

    @Test
    void ilPrezzoSegueLeSettimaneDelPeriodoSuQuelleDellaStagione() {
        LocalDate sd = LocalDate.of(2040, 9, 1), sa = sd.plusDays(363); // 52 settimane esatte
        var meta = PrezzoProporzionale.calcola(new BigDecimal("520.00"), sd.plusDays(182), sa, sd, sa); // 26 settimane
        assertThat(meta.settimane()).isEqualTo(26);
        assertThat(meta.settimaneStagione()).isEqualTo(52);
        assertThat(meta.percentuale()).isEqualTo(50);
        assertThat(meta.proposto()).isEqualByComparingTo("260.00");
        // tutta la stagione: il prezzo pieno
        assertThat(PrezzoProporzionale.calcola(new BigDecimal("390.00"), sd, sa, sd, sa).proposto()).isEqualByComparingTo("390.00");
        // l'importo viene dalle settimane, non dalla percentuale arrotondata (1/52 di 100 = 1,92)
        var una = PrezzoProporzionale.calcola(new BigDecimal("100.00"), sa, sa, sd, sa);
        assertThat(una.percentuale()).isEqualTo(2);
        assertThat(una.proposto()).isEqualByComparingTo("1.92");
    }

    @Test
    void laMacchinaDegliStatiAmmetteSoloIPassaggiPrevisti() {
        assertThat(StatoRichiesta.DA_PROPORRE.puoPassareA(StatoRichiesta.PROPOSTA)).isTrue();
        assertThat(StatoRichiesta.PROPOSTA.puoPassareA(StatoRichiesta.SCADUTA)).isTrue();
        assertThat(StatoRichiesta.SCADUTA.puoPassareA(StatoRichiesta.PROPOSTA)).isTrue(); // ripristino
        assertThat(StatoRichiesta.ACCETTATA.puoPassareA(StatoRichiesta.SCADUTA)).isTrue(); // acconto non pagato (fase 4)
        assertThat(StatoRichiesta.RINUNCIATA.successivi()).containsExactly(StatoRichiesta.ANNULLATA);
        // da iscritta si va solo alla rinuncia con recesso (fase 4); da annullata da nessuna parte
        assertThat(StatoRichiesta.ISCRITTA.successivi()).containsExactly(StatoRichiesta.RINUNCIATA);
        assertThat(StatoRichiesta.ANNULLATA.successivi()).isEmpty();
        // tutto si annulla, tranne ciò che è già finito
        for (StatoRichiesta s : StatoRichiesta.values())
            assertThat(s.puoPassareA(StatoRichiesta.ANNULLATA)).as(s.name()).isEqualTo(s != StatoRichiesta.ISCRITTA && s != StatoRichiesta.ANNULLATA);
    }

    @Test
    void ilLimiteDellaCampagnaSostituisceIPostiDelTurnoEIlRestoESonoITenutiPerIPassaggi() {
        UUID a = UUID.randomUUID(), b = UUID.randomUUID(), c = UUID.randomUUID();
        var t = PostiCampagna.turno(TURNO, 8, 6, List.of(a), List.of(b));
        assertThat(t.posti()).isEqualTo(6);
        assertThat(t.postiTurno()).isEqualTo(8);
        assertThat(t.tenuti()).isEqualTo(2);
        assertThat(t.liberi()).isEqualTo(4);
        // senza riga della campagna vale il turno e non c'è niente di tenuto
        var senza = PostiCampagna.turno(TURNO, 8, null, List.of(a), List.of(b));
        assertThat(senza.posti()).isEqualTo(8);
        assertThat(senza.tenuti()).isZero();
        // sotto gli occupati: negativo, nessuno perde il posto
        assertThat(PostiCampagna.turno(TURNO, 8, 1, List.of(a, b, c), List.of()).liberi()).isEqualTo(-2);
        // il turno senza limite non ha tenuti; la campagna può comunque darsi un limite
        assertThat(PostiCampagna.turno(TURNO, null, null, List.of(a), List.of()).liberi()).isNull();
        var conLimite = PostiCampagna.turno(TURNO, null, 3, List.of(a), List.of());
        assertThat(conLimite.liberi()).isEqualTo(2);
        assertThat(conLimite.tenuti()).isZero();
        // il limite non supera i posti del turno
        assertThat(PostiCampagna.turno(TURNO, 4, 9, List.of(), List.of()).posti()).isEqualTo(4);
        // il limite conta nei posti del corso e senza contare una persona
        assertThat(PostiCampagna.postiDelCorso(List.of(t, senza))).isEqualTo(14);
        assertThat(t.senza(a).liberi()).isEqualTo(5);
        assertThat(t.senza(a).postiTurno()).isEqualTo(8);
    }

    @Test
    void unPassaggioNonAmmessoDa409ConMessaggioADueRighe() {
        assertThatThrownBy(() -> StatoRichiesta.ISCRITTA.controllaPassaggio(StatoRichiesta.PROPOSTA, "registrare la rinuncia"))
            .isInstanceOf(Conflitto.class)
            .satisfies(e -> {
                String[] righe = e.getMessage().split("\n");
                assertThat(righe).hasSize(2);
                assertThat(righe[0]).startsWith("Non si può registrare la rinuncia:").contains("iscritta");
            });
        StatoRichiesta.PROPOSTA.controllaPassaggio(StatoRichiesta.ACCETTATA, "registrare la conferma");
        assertThat(Set.of(StatoRichiesta.values())).hasSize(10);
    }
}
