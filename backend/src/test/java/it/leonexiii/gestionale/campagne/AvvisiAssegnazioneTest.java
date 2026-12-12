package it.leonexiii.gestionale.campagne;

import static org.assertj.core.api.Assertions.assertThat;

import it.leonexiii.gestionale.campagne.AvvisiAssegnazione.Avviso;
import it.leonexiii.gestionale.campagne.AvvisiAssegnazione.Dati;
import it.leonexiii.gestionale.campagne.AvvisiAssegnazione.Fratello;
import it.leonexiii.gestionale.campagne.AvvisiAssegnazione.Riga;
import it.leonexiii.gestionale.campagne.AvvisiAssegnazione.Turno;
import it.leonexiii.gestionale.campagne.AvvisiAssegnazione.TurnoFratello;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Gli avvisi della griglia di assegnazione, una regola alla volta: senza Spring e senza database. */
class AvvisiAssegnazioneTest {

    private static final UUID CORSO = UUID.randomUUID();
    private static final UUID LUN = UUID.randomUUID(), MAR = UUID.randomUUID(), MER = UUID.randomUUID();

    private static Turno turno(UUID id, int giorno, String inizio, String fine, Integer posti, UUID... occupanti) {
        return new Turno(id, giorno, LocalTime.parse(inizio), LocalTime.parse(fine), posti, Set.of(occupanti));
    }

    private static final Turno T_LUN = turno(LUN, 1, "17:45", "18:30", 5);
    private static final Turno T_MAR = turno(MAR, 2, "17:00", "17:45", 5);
    private static final Turno T_MER = turno(MER, 3, "17:00", "17:45", 5);

    private static Riga nuova(String nome, int posizione, UUID... preferenze) {
        return new Riga(UUID.randomUUID(), UUID.randomUUID(), nome, "Prova", false, StatoRichiesta.IN_GRADUATORIA, posizione, 5, List.of(preferenze), false, Set.of(), Set.of(), false, 1,
            false, null, null, null, true);
    }

    private static Riga riconferma(String nome, UUID... preferenze) {
        return new Riga(UUID.randomUUID(), UUID.randomUUID(), nome, "Prova", true, StatoRichiesta.DA_PROPORRE, null, 5, List.of(preferenze), false, Set.of(), Set.of(), true, 1,
            false, null, null, null, true);
    }

    private static Riga con(Riga r, boolean qualsiasi, Set<UUID> esclusi, Set<UUID> turniProposta, boolean haProposta, StatoRichiesta stato, Integer eta, boolean iscritta, boolean perTurno) {
        return new Riga(r.richiestaId(), r.personaId(), r.nome(), r.cognome(), r.riconferma(), stato, r.posizione(), eta, r.preferenze(), qualsiasi, esclusi, turniProposta, haProposta,
            r.volte(), iscritta, r.corsoAttesoId(), r.esito(), r.corsoAttesoNome(), perTurno);
    }

    private static Riga conEta(Riga r, Integer eta) { return con(r, r.qualsiasiTurno(), r.turniEsclusi(), r.turniProposta(), r.haProposta(), r.stato(), eta, r.iscritta(), r.perTurno()); }
    private static Riga qualsiasi(Riga r) { return con(r, true, r.turniEsclusi(), r.turniProposta(), r.haProposta(), r.stato(), r.eta(), r.iscritta(), r.perTurno()); }
    private static Riga rifiuta(Riga r, UUID... turni) { return con(r, r.qualsiasiTurno(), Set.of(turni), r.turniProposta(), r.haProposta(), r.stato(), r.eta(), r.iscritta(), r.perTurno()); }
    private static Riga conBozza(Riga r, UUID... turni) {
        return con(r, r.qualsiasiTurno(), r.turniEsclusi(), Set.of(turni), true, r.stato(), r.eta(), r.iscritta(), r.perTurno());
    }
    private static Riga stato(Riga r, StatoRichiesta s) { return con(r, r.qualsiasiTurno(), r.turniEsclusi(), r.turniProposta(), r.haProposta(), s, r.eta(), r.iscritta(), r.perTurno()); }
    private static Riga iscritta(Riga r) { return con(r, r.qualsiasiTurno(), r.turniEsclusi(), r.turniProposta(), r.haProposta(), r.stato(), r.eta(), true, r.perTurno()); }

    private static Dati dati(Integer etaDa, Integer etaA, boolean fratelli, List<Turno> turni, List<Riga> righe, Map<UUID, List<Fratello>> fr) {
        return new Dati(CORSO, "Delfino Verde", etaDa, etaA, fratelli, turni, righe, fr);
    }

    private static Dati semplice(Riga... righe) {
        return dati(null, null, false, List.of(T_LUN, T_MAR, T_MER), List.of(righe), Map.of());
    }

    private static List<Avviso> tipo(List<Avviso> aa, TipoAvviso t) { return aa.stream().filter(a -> a.tipo() == t).toList(); }

    private static AvvisiAssegnazione.Risultato di(Dati d, Riga r) { return AvvisiAssegnazione.calcola(d).get(r.richiestaId()); }

    // ── Livello per età ─────────────────────────────────────────────────────

    @Test
    void ilLivelloPerEtaAvvisaFuoriDallaFasciaConGliEstremiCompresi() {
        Riga sotto = conEta(nuova("Sotto", 1), 5), dentroBasso = conEta(nuova("Basso", 2), 6), dentroAlto = conEta(nuova("Alto", 3), 12), sopra = conEta(nuova("Sopra", 4), 13);
        Dati d = dati(6, 12, false, List.of(T_LUN), List.of(sotto, dentroBasso, dentroAlto, sopra), Map.of());
        assertThat(di(d, sotto).avvisi()).extracting(Avviso::testo).containsExactly("Livello: 5 anni, Delfino Verde è 6–12.");
        assertThat(di(d, sopra).avvisi()).extracting(Avviso::testo).containsExactly("Livello: 13 anni, Delfino Verde è 6–12.");
        assertThat(di(d, dentroBasso).avvisi()).isEmpty();
        assertThat(di(d, dentroAlto).avvisi()).isEmpty();
    }

    @Test
    void ilLivelloPerEtaNonAvvisaSenzaFasciaSenzaDataDiNascitaOConFasciaApertaDalLatoGiusto() {
        Riga senzaData = conEta(nuova("Senzadata", 1), null), giovane = conEta(nuova("Giovane", 2), 2), vecchio = conEta(nuova("Vecchio", 3), 40);
        assertThat(di(dati(null, null, false, List.of(T_LUN), List.of(giovane, vecchio), Map.of()), giovane).avvisi()).isEmpty();
        Dati d = dati(6, null, false, List.of(T_LUN), List.of(senzaData, giovane, vecchio), Map.of());
        assertThat(di(d, senzaData).avvisi()).isEmpty();
        assertThat(di(d, vecchio).avvisi()).as("fascia aperta in alto").isEmpty();
        assertThat(di(d, giovane).avvisi()).extracting(Avviso::testo).containsExactly("Livello: 2 anni, il corso è da 6 anni.");
        Dati e = dati(null, 12, false, List.of(T_LUN), List.of(giovane, vecchio), Map.of());
        assertThat(di(e, giovane).avvisi()).isEmpty();
        assertThat(di(e, vecchio).avvisi()).extracting(Avviso::testo).containsExactly("Livello: 40 anni, il corso è fino a 12 anni.");
    }

    // ── Livello per esito ───────────────────────────────────────────────────

    @Test
    void ilLivelloPerEsitoAvvisaSoloSeLEsitoPortaAUnAltroCorso() {
        UUID blu = UUID.randomUUID();
        Riga r = riconferma("Esito");
        Riga passaAltrove = new Riga(r.richiestaId(), r.personaId(), r.nome(), r.cognome(), true, r.stato(), null, 5, List.of(), false, Set.of(), Set.of(), true, 1, false, blu, "passa", "Delfino Blu", true);
        Riga continua = new Riga(UUID.randomUUID(), UUID.randomUUID(), "Continua", "Prova", true, StatoRichiesta.DA_PROPORRE, null, 5, List.of(), false, Set.of(), Set.of(), true, 1, false, CORSO, "continua", "Delfino Verde", true);
        Riga senzaEsito = riconferma("Senzaesito");
        Dati d = semplice(passaAltrove, continua, senzaEsito);
        assertThat(di(d, passaAltrove).avvisi()).extracting(Avviso::testo).containsExactly("Livello: l'esito «passa» porta a Delfino Blu.");
        assertThat(tipo(di(d, passaAltrove).avvisi(), TipoAvviso.LIVELLO_ESITO)).hasSize(1);
        assertThat(di(d, continua).avvisi()).as("l'esito dice proprio questo corso").isEmpty();
        assertThat(di(d, senzaEsito).avvisi()).isEmpty();
        // «continua» in un altro corso: avvisa con «continua»
        Riga continuaAltrove = new Riga(UUID.randomUUID(), UUID.randomUUID(), "Altro", "Prova", false, StatoRichiesta.IN_GRADUATORIA, 1, 5, List.of(), false, Set.of(), Set.of(), false, 1, false, blu, "continua", "Delfino Blu", true);
        assertThat(di(semplice(continuaAltrove), continuaAltrove).avvisi()).extracting(Avviso::testo).containsExactly("Livello: l'esito «continua» porta a Delfino Blu.");
    }

    // ── Turno pieno, oltre i posti, non scelto ──────────────────────────────

    @Test
    void ilTurnoPienoPrimaDiAssegnareDiceCheServeIlSoprannumeroEUnaPropostaOltreIPostiDiceQuanti() {
        Riga r = nuova("Prima", 1, MAR);
        UUID o1 = UUID.randomUUID(), o2 = UUID.randomUUID();
        Turno pienoMar = turno(MAR, 2, "17:00", "17:45", 2, o1, o2), liberoLun = turno(LUN, 1, "17:45", "18:30", 2, o1);
        AvvisiAssegnazione.Risultato x = di(dati(null, null, false, List.of(liberoLun, pienoMar), List.of(r), Map.of()), r);
        assertThat(tipo(x.avvisiPerTurno().get(MAR), TipoAvviso.TURNO_PIENO)).extracting(Avviso::testo).containsExactly("mar 17:00 è pieno: serve il soprannumero.");
        assertThat(tipo(x.avvisiPerTurno().get(LUN), TipoAvviso.TURNO_PIENO)).as("lun ha un posto libero").isEmpty();
        // la persona stessa non conta contro di sé
        Turno conLei = turno(MAR, 2, "17:00", "17:45", 2, o1, r.personaId());
        assertThat(tipo(di(dati(null, null, false, List.of(conLei), List.of(r), Map.of()), r).avvisiPerTurno().get(MAR), TipoAvviso.TURNO_PIENO)).isEmpty();
        // oltre i posti: 3 su 2; esattamente pieno con lei dentro: niente
        Riga inBozza = conBozza(r, MAR);
        Turno oltre = turno(MAR, 2, "17:00", "17:45", 2, o1, o2, r.personaId());
        assertThat(di(dati(null, null, false, List.of(oltre), List.of(inBozza), Map.of()), inBozza).avvisi()).extracting(Avviso::testo).containsExactly("mar 17:00 è oltre i posti (3 su 2).");
        Turno giusto = turno(MAR, 2, "17:00", "17:45", 3, o1, o2, r.personaId());
        assertThat(di(dati(null, null, false, List.of(giusto), List.of(inBozza), Map.of()), inBozza).avvisi()).isEmpty();
        // turno senza limite: mai pieno
        Turno senzaLimite = turno(MAR, 2, "17:00", "17:45", null, o1, o2);
        assertThat(di(dati(null, null, false, List.of(senzaLimite), List.of(r), Map.of()), r).avvisiPerTurno().get(MAR)).isEmpty();
    }

    @Test
    void ilTurnoNonSceltoNonCompareSeELTraLePreferenzeOSeVaBeneQualsiasiTurno() {
        Riga r = nuova("Scelta", 1, MAR);
        AvvisiAssegnazione.Risultato x = di(semplice(r), r);
        assertThat(tipo(x.avvisiPerTurno().get(LUN), TipoAvviso.TURNO_NON_SCELTO)).extracting(Avviso::testo).containsExactly("La famiglia non ha scelto lun 17:45.");
        assertThat(tipo(x.avvisiPerTurno().get(MAR), TipoAvviso.TURNO_NON_SCELTO)).isEmpty();
        Riga q = qualsiasi(nuova("Qualsiasi", 1));
        assertThat(di(semplice(q), q).avvisiPerTurno().values().stream().flatMap(List::stream)).extracting(Avviso::tipo).doesNotContain(TipoAvviso.TURNO_NON_SCELTO);
        // sui turni della proposta lo stesso avviso va nella lista della richiesta
        Riga inBozza = conBozza(r, LUN);
        assertThat(tipo(di(semplice(inBozza), inBozza).avvisi(), TipoAvviso.TURNO_NON_SCELTO)).hasSize(1);
        // gli avvisi per turno ci sono solo se si può assegnare; i turni già nella proposta non ci sono
        assertThat(di(semplice(inBozza), inBozza).avvisiPerTurno()).doesNotContainKey(LUN).containsKeys(MAR, MER);
        Riga nonAssegnabile = con(r, false, Set.of(), Set.of(), false, StatoRichiesta.IN_GRADUATORIA, 5, false, false);
        assertThat(di(semplice(nonAssegnabile), nonAssegnabile).avvisiPerTurno()).isEmpty();
    }

    // ── Scavalcamento ───────────────────────────────────────────────────────

    @Test
    void loScavalcamentoNominaChiStaPrimaAveva_ChiestoIlTurnoERestaSenzaPosto() {
        Riga davanti = nuova("Pietro", 1, LUN), dietro = nuova("Dietro", 2, MAR);
        AvvisiAssegnazione.Risultato x = di(semplice(davanti, dietro), dietro);
        assertThat(tipo(x.avvisiPerTurno().get(LUN), TipoAvviso.SCAVALCAMENTO)).singleElement().satisfies(a -> {
            assertThat(a.testo()).isEqualTo("Scavalca Pietro Prova (1ª), che aveva chiesto lun 17:45.");
            assertThat(a.altraRichiestaId()).isEqualTo(davanti.richiestaId());
            assertThat(a.lezioneId()).isEqualTo(LUN);
        });
        assertThat(tipo(x.avvisiPerTurno().get(MAR), TipoAvviso.SCAVALCAMENTO)).as("nessuno davanti aveva chiesto mar").isEmpty();
        // chi sta davanti non scavalca chi sta dietro
        assertThat(di(semplice(davanti, dietro), davanti).avvisiPerTurno().values().stream().flatMap(List::stream)).extracting(Avviso::tipo).doesNotContain(TipoAvviso.SCAVALCAMENTO);
        // sui turni della bozza lo stesso avviso sta nella lista della richiesta
        Riga dietroInBozza = conBozza(dietro, LUN);
        assertThat(tipo(di(semplice(davanti, dietroInBozza), dietroInBozza).avvisi(), TipoAvviso.SCAVALCAMENTO)).hasSize(1);
    }

    @Test
    void loScavalcamentoDiceQualsiasiTurnoELaRiconfermaENonVieneDaChiHaGiaUnaBozzaHaRifiutatoOENonHaPiuDiritto() {
        Riga q = qualsiasi(nuova("Qualsiasi", 1)), rc = riconferma("Rita", LUN), dietro = nuova("Dietro", 5, MAR);
        AvvisiAssegnazione.Risultato x = di(semplice(rc, q, dietro), dietro);
        List<Avviso> su = tipo(x.avvisiPerTurno().get(LUN), TipoAvviso.SCAVALCAMENTO);
        assertThat(su).extracting(Avviso::testo).containsExactly("Scavalca Rita Prova (riconferma), che aveva chiesto lun 17:45.", "Scavalca Qualsiasi Prova (1ª), che andava bene in qualsiasi turno.");
        // una riconferma non è scavalcata da un'altra riconferma
        Riga altra = riconferma("Altra", MAR);
        assertThat(tipo(di(semplice(rc, altra), altra).avvisiPerTurno().get(LUN), TipoAvviso.SCAVALCAMENTO)).isEmpty();
        // chi ha già una bozza, ha rifiutato il turno, è scaduta, in attesa o iscritta non conta
        Riga conBozza = conBozza(nuova("Conbozza", 1, LUN), MER), rifiutato = rifiuta(nuova("Rifiutato", 2, LUN), LUN);
        Riga scaduta = stato(nuova("Scaduta", 3, LUN), StatoRichiesta.SCADUTA), attesa = stato(nuova("Attesa", 4, LUN), StatoRichiesta.IN_ATTESA);
        Riga proposta = stato(conBozza(nuova("Proposta", 5, LUN), MER), StatoRichiesta.PROPOSTA), isc = iscritta(nuova("Iscritta", 6, LUN));
        Riga ultima = nuova("Ultima", 7, MAR);
        AvvisiAssegnazione.Risultato y = di(semplice(conBozza, rifiutato, scaduta, attesa, proposta, isc, ultima), ultima);
        assertThat(tipo(y.avvisiPerTurno().get(LUN), TipoAvviso.SCAVALCAMENTO)).isEmpty();
        // una riconferma con tutti i turni non resta senza posto
        Riga completa = conBozza(riconferma("Completa", LUN), LUN);
        assertThat(tipo(di(semplice(completa, ultima), ultima).avvisiPerTurno().get(LUN), TipoAvviso.SCAVALCAMENTO)).isEmpty();
    }

    @Test
    void loScavalcamentoNominaAlMassimoTreEL_ultimoDiceQuantiAltri() {
        List<Riga> righe = new ArrayList<>();
        for (int i = 1; i <= 5; i++) righe.add(nuova("Davanti" + i, i, LUN));
        Riga ultima = nuova("Ultima", 6, MAR);
        righe.add(ultima);
        List<Avviso> su = tipo(di(semplice(righe.toArray(Riga[]::new)), ultima).avvisiPerTurno().get(LUN), TipoAvviso.SCAVALCAMENTO);
        assertThat(su).hasSize(3);
        assertThat(su).allSatisfy(a -> assertThat(a.altraRichiestaId()).isNotNull());
        assertThat(su.get(2).testo()).endsWith("e altri 2.");
        assertThat(su.get(0).testo()).doesNotContain("altri");
        // con esattamente tre non c'è niente da aggiungere
        List<Riga> tre = new ArrayList<>(righe.subList(0, 3));
        tre.add(ultima);
        assertThat(tipo(di(semplice(tre.toArray(Riga[]::new)), ultima).avvisiPerTurno().get(LUN), TipoAvviso.SCAVALCAMENTO)).extracting(Avviso::testo).noneMatch(t -> t.contains("altri"));
    }

    // ── Fratelli ────────────────────────────────────────────────────────────

    private static Fratello fratello(UUID richiesta, String nome, TurnoFratello... turni) {
        return new Fratello(UUID.randomUUID(), richiesta, nome, "Prova", List.of(turni));
    }

    @Test
    void iFratelliInOrariDiversiAvvisanoSoloSeNessunTurnoSiAccavallaESoloConLImpostazioneAccesa() {
        Riga r = nuova("Lia", 1, MAR);
        UUID sorella = UUID.randomUUID();
        Fratello lia = new Fratello(UUID.randomUUID(), sorella, "Lia", "Modello", List.of(new TurnoFratello("Stella Marina", 3, LocalTime.parse("17:00"), LocalTime.parse("17:45"))));
        Map<UUID, List<Fratello>> fr = Map.of(r.personaId(), List.of(lia));
        // il turno mer 17:00 è lo stesso orario del fratello: niente; mar 17:00 è un altro giorno: avviso
        AvvisiAssegnazione.Risultato x = di(dati(null, null, true, List.of(T_LUN, T_MAR, T_MER), List.of(r), fr), r);
        assertThat(tipo(x.avvisiPerTurno().get(MER), TipoAvviso.FRATELLI_ORARI)).isEmpty();
        assertThat(tipo(x.avvisiPerTurno().get(MAR), TipoAvviso.FRATELLI_ORARI)).singleElement().satisfies(a -> {
            assertThat(a.testo()).isEqualTo("Fratelli in orari diversi: Lia Modello è in Stella Marina mer 17:00.");
            assertThat(a.altraRichiestaId()).isEqualTo(sorella);
        });
        // spento: nessun avviso
        assertThat(di(dati(null, null, false, List.of(T_LUN, T_MAR, T_MER), List.of(r), fr), r).avvisiPerTurno().get(MAR)).extracting(Avviso::tipo).doesNotContain(TipoAvviso.FRATELLI_ORARI);
        // sui turni della bozza: l'avviso sta nella richiesta, senza turno
        Riga inBozza = conBozza(r, MAR);
        assertThat(tipo(di(dati(null, null, true, List.of(T_LUN, T_MAR, T_MER), List.of(inBozza), fr), inBozza).avvisi(), TipoAvviso.FRATELLI_ORARI)).singleElement().satisfies(a -> assertThat(a.lezioneId()).isNull());
        // basta che uno dei turni assegnati si accavalli
        Riga dueTurni = conBozza(r, MAR, MER);
        assertThat(tipo(di(dati(null, null, true, List.of(T_LUN, T_MAR, T_MER), List.of(dueTurni), fr), dueTurni).avvisi(), TipoAvviso.FRATELLI_ORARI)).isEmpty();
        // un fratello senza turni non fa avvisare
        Map<UUID, List<Fratello>> senzaTurni = Map.of(r.personaId(), List.of(fratello(null, "Vuoto")));
        assertThat(di(dati(null, null, true, List.of(T_MAR), List.of(r), senzaTurni), r).avvisiPerTurno().get(MAR)).isEmpty();
    }

    @Test
    void IOrariAccavallatiSiGuardanoNelloStessoGiornoELiAdiacentiNonSiAccavallano() {
        Riga r = nuova("Lia", 1, MAR);
        Turno corto = turno(MAR, 2, "16:00", "16:30", 5), seguente = turno(MER, 2, "16:30", "17:00", 5), dentro = turno(LUN, 2, "16:15", "16:45", 5);
        Fratello f = fratello(null, "Gigi", new TurnoFratello("Corso", 2, LocalTime.parse("16:00"), LocalTime.parse("16:30")));
        Map<UUID, List<Fratello>> fr = Map.of(r.personaId(), List.of(f));
        AvvisiAssegnazione.Risultato x = di(dati(null, null, true, List.of(corto, seguente, dentro), List.of(r), fr), r);
        assertThat(x.avvisiPerTurno().get(MAR)).as("stesso orario").isEmpty();
        assertThat(tipo(x.avvisiPerTurno().get(MER), TipoAvviso.FRATELLI_ORARI)).as("16:30–17:00 tocca 16:00–16:30 solo agli estremi: non si accavallano").hasSize(1);
        assertThat(x.avvisiPerTurno().get(LUN)).as("16:15–16:45 si accavalla").extracting(Avviso::tipo).doesNotContain(TipoAvviso.FRATELLI_ORARI);
    }

    @Test
    void ilFratelloContaConTuttiISuoiTurniNelTesto() {
        Riga r = nuova("Lia", 1, MAR);
        Fratello f = fratello(null, "Gigi", new TurnoFratello("Corso A", 3, LocalTime.parse("17:00"), LocalTime.parse("17:45")), new TurnoFratello("Corso B", 5, LocalTime.parse("18:00"), LocalTime.parse("18:45")));
        AvvisiAssegnazione.Risultato x = di(dati(null, null, true, List.of(T_MAR), List.of(r), Map.of(r.personaId(), List.of(f))), r);
        assertThat(x.avvisiPerTurno().get(MAR).getFirst().testo()).isEqualTo("Fratelli in orari diversi: Gigi Prova è in Corso A mer 17:00 e Corso B ven 18:00.");
        assertThat(new HashSet<>(x.avvisiPerTurno().keySet())).containsExactly(MAR);
    }
}
