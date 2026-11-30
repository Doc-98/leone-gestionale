package it.leonexiii.gestionale.pagamenti;

import it.leonexiii.gestionale.annullamenti.FonteAnnullamenti;
import it.leonexiii.gestionale.annullamenti.RigaAnnullo;
import it.leonexiii.gestionale.annullamenti.TipoAnnullo;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * I pagamenti e gli addebiti annullati, per l'elenco «Annullamenti» (ADR 0031). Un pagamento in contanti annullato dopo la
 * chiusura della sua cassa porta in {@code restituito} i contanti usciti dalla cassa di oggi (le uscite di restituzione non
 * sono righe a sé). Un addebito annullato a catena con il suo abbonamento o tesseramento cita quello come causa.
 */
@Component
class AnnullamentiPagamenti implements FonteAnnullamenti {

    private static final DateTimeFormatter GIORNO_MESE = DateTimeFormatter.ofPattern("dd/MM");

    private final PagamentoRepository pagamenti;
    private final AddebitoRepository addebiti;
    private final UscitaRepository uscite;

    AnnullamentiPagamenti(PagamentoRepository pagamenti, AddebitoRepository addebiti, UscitaRepository uscite) {
        this.pagamenti = pagamenti;
        this.addebiti = addebiti;
        this.uscite = uscite;
    }

    @Override
    @Transactional(readOnly = true)
    public List<RigaAnnullo> righe(Instant dal, Instant al) {
        List<RigaAnnullo> out = new ArrayList<>();
        var annullati = pagamenti.findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(dal, al);
        Map<UUID, BigDecimal> restituito = annullati.isEmpty() ? Map.of() : uscite.findByPagamentoIdInAndAnnullatoIlIsNull(
            annullati.stream().map(Pagamento::getId).toList()).stream().collect(Collectors.groupingBy(Uscita::getPagamentoId,
            Collectors.reducing(BigDecimal.ZERO, Uscita::getImporto, BigDecimal::add)));
        for (Pagamento p : annullati) {
            String metodi = p.getMetodi().stream().map(m -> m.getCopia().getNome()).distinct().collect(Collectors.joining(" + "));
            out.add(new RigaAnnullo(p.getId(), p.getAnnullatoIl(), p.getAnnullatoDa(), TipoAnnullo.PAGAMENTO,
                "Pagamento del " + GIORNO_MESE.format(p.getData()) + (metodi.isEmpty() ? "" : " · " + metodi), p.getImporto(), p.getPaganteId(),
                p.getMotivoVoce(), p.getMotivoAnnullamento(), p.isAnnulloAutomatico(), null, restituito.get(p.getId())));
        }
        for (Addebito a : addebiti.findByAnnullatoIlGreaterThanEqualAndAnnullatoIlLessThan(dal, al)) {
            boolean daAbbonamento = a.getRiferimentoId() != null && (a.getOrigine() == Pagamenti.Origine.ABBONAMENTO || a.getOrigine() == Pagamenti.Origine.TESSERAMENTO);
            String rata = a.getRata() == null ? "" : " (rata " + a.getRata() + " di " + a.getRate() + ")";
            out.add(new RigaAnnullo(a.getId(), a.getAnnullatoIl(), a.getAnnullatoDa(), TipoAnnullo.ADDEBITO, a.getDescrizione() + rata, a.getImporto(), a.getPersonaId(),
                a.getMotivoVoce(), a.getMotivoAnnullamento(), a.isAnnulloAutomatico(), a.isAnnulloAutomatico() && daAbbonamento ? a.getRiferimentoId() : null, null));
        }
        return out;
    }
}
