package it.leonexiii.gestionale.clienti;

import it.leonexiii.gestionale.annullamenti.FonteAnnullamenti;
import it.leonexiii.gestionale.annullamenti.RigaAnnullo;
import it.leonexiii.gestionale.annullamenti.TipoAnnullo;
import it.leonexiii.gestionale.pianovasca.Frequenze;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Abbonamenti, tesseramenti, certificati e sospensioni annullati, per l'elenco «Annullamenti» (ADR 0031). Il modulo
 * {@code annullamenti} le mostra solo a chi ha «Clienti». Il certificato «non più valido» non è un annullamento e non c'è.
 * Gli addebiti annullati a catena con un abbonamento o un tesseramento stanno in {@code pagamenti} e citano questi come causa.
 */
@Component
class AnnullamentiClienti implements FonteAnnullamenti {

    private static final DateTimeFormatter GIORNO = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final AbbonamentoRepository abbonamenti;
    private final TesseramentoRepository tesseramenti;
    private final CertificatoRepository certificati;
    private final SospensioneRepository sospensioni;
    private final Frequenze frequenze;

    AnnullamentiClienti(AbbonamentoRepository abbonamenti, TesseramentoRepository tesseramenti, CertificatoRepository certificati,
                        SospensioneRepository sospensioni, Frequenze frequenze) {
        this.abbonamenti = abbonamenti;
        this.tesseramenti = tesseramenti;
        this.certificati = certificati;
        this.sospensioni = sospensioni;
        this.frequenze = frequenze;
    }

    @Override
    @Transactional(readOnly = true)
    public List<RigaAnnullo> righe(Instant dal, Instant al) {
        List<RigaAnnullo> out = new ArrayList<>();
        var abb = abbonamenti.findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(dal, al);
        Map<UUID, String> corsi = abb.stream().anyMatch(a -> a.getCorsoId() != null)
            ? frequenze.corsi().stream().collect(Collectors.toMap(Frequenze.CorsoBreve::id, Frequenze.CorsoBreve::nome)) : Map.of();
        for (Abbonamento a : abb) {
            String corso = a.getCorsoId() == null ? null : corsi.get(a.getCorsoId());
            String cosa = a.isCarnet()
                ? "Carnet di " + a.getIngressi() + " ingressi" + (corso == null ? "" : " · " + corso)
                : "Abbonamento " + (corso == null ? "a un corso" : corso) + ", " + a.getVolteASettimana() + (a.getVolteASettimana() == 1 ? " volta" : " volte") + " a settimana";
            out.add(new RigaAnnullo(a.getId(), a.getAnnullatoIl(), a.getAnnullatoDa(), TipoAnnullo.ABBONAMENTO, cosa + ", dal " + GIORNO.format(a.getDal()), a.getImporto(),
                a.getPersonaId(), a.getMotivoVoce(), a.getMotivoTesto(), a.isAnnulloAutomatico(), null, null));
        }
        for (Tesseramento t : tesseramenti.findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(dal, al))
            out.add(new RigaAnnullo(t.getId(), t.getAnnullatoIl(), t.getAnnullatoDa(), TipoAnnullo.TESSERAMENTO, "Tesseramento " + t.getStagione(), t.getImporto(),
                t.getPersonaId(), t.getMotivoVoce(), t.getMotivoTesto(), false, null, null));
        for (CertificatoMedico c : certificati.findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(dal, al))
            // niente testo libero: potrebbe contenere dati sulla salute (e per il certificato l'API non lo accetta)
            out.add(new RigaAnnullo(c.getId(), c.getAnnullatoIl(), c.getAnnullatoDa(), TipoAnnullo.CERTIFICATO,
                "Certificato medico " + tipoCertificato(c.getTipo()) + ", scade il " + GIORNO.format(c.getScadenza()), null, c.getPersonaId(),
                c.getMotivoVoce(), null, false, null, null));
        var sosp = sospensioni.findByAnnullataIlGreaterThanEqualAndAnnullataIlLessThan(dal, al);
        if (!sosp.isEmpty()) {
            Map<UUID, Abbonamento> suoi = abbonamenti.findAllById(sosp.stream().map(Sospensione::getAbbonamentoId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(Abbonamento::getId, Function.identity()));
            for (Sospensione s : sosp) {
                Abbonamento a = suoi.get(s.getAbbonamentoId());
                out.add(new RigaAnnullo(s.getId(), s.getAnnullataIl(), s.getAnnullataDa(), TipoAnnullo.SOSPENSIONE,
                    "Sospensione dal " + GIORNO.format(s.getDal()) + " al " + GIORNO.format(s.getAl()), null, a == null ? null : a.getPersonaId(),
                    null, null, false, null, null));
            }
        }
        return out;
    }

    private static String tipoCertificato(String tipo) {
        return switch (tipo) {
            case "AGONISTICO" -> "agonistico";
            case "PROVVISORIO" -> "provvisorio";
            default -> "non agonistico";
        };
    }
}
