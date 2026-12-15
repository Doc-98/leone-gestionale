package it.leonexiii.gestionale.campagne;

import it.leonexiii.gestionale.clienti.Clienti;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Le impostazioni delle campagne della società (Impostazioni › Campagne): i valori di partenza di ogni campagna nuova. */
@Service
class ImpostazioniCampagneService {

    private final ImpostazioniCampagneRepository impostazioni;
    private final CriterioPredefinitoRepository criteri;
    private final Clienti clienti;

    ImpostazioniCampagneService(ImpostazioniCampagneRepository impostazioni, CriterioPredefinitoRepository criteri, Clienti clienti) {
        this.impostazioni = impostazioni;
        this.criteri = criteri;
        this.clienti = clienti;
    }

    ImpostazioniCampagne riga() {
        return impostazioni.findById((short) 1).orElseThrow(() -> new IllegalStateException("Manca la riga delle impostazioni delle campagne (migrazione V48)."));
    }

    @Transactional(readOnly = true)
    Dto.Impostazioni leggi() {
        ImpostazioniCampagne i = riga();
        List<CriterioPredefinito> cc = criteri.findAllByOrderByPosizione();
        Map<UUID, String> nomi = clienti.nomiGruppi(cc.stream().map(CriterioPredefinito::getGruppoId).filter(java.util.Objects::nonNull).toList());
        List<Dto.Criterio> out = cc.stream().map(c -> new Dto.Criterio(c.getTipo(), c.getGruppoId(),
            c.getGruppoId() == null ? c.getGruppoNome() : nomi.getOrDefault(c.getGruppoId(), c.getGruppoNome()))).toList();
        return new Dto.Impostazioni(i.getDurataRiconferma(), i.getDurataNuova(), i.getDurataScorrimento(), i.isScadenzaAutomatica(), i.getRifiutoTurno().name(),
            i.isFratelliStessoTurno(), i.getPrefisso(), out,
            new Dto.Testi(testo(i.riconferma()), testo(i.proposta()), testo(i.scorrimento()), testo(i.scadenza()), testo(i.scorrimentoNonScelto())),
            i.isAcconto(), i.getAccontoImporto());
    }

    private static Dto.Testo testo(String[] t) { return new Dto.Testo(t[0], t[1]); }

    @Transactional
    Dto.Impostazioni salva(Dto.Impostazioni in) {
        if (in == null) throw new IllegalArgumentException("Non si possono salvare le impostazioni: manca il contenuto.\nRicarica la pagina: poi salva di nuovo.");
        int riconferma = durata(in.durataRiconferma(), "della riconferma");
        int nuova = durata(in.durataNuova(), "di una richiesta nuova");
        int scorrimento = durata(in.durataScorrimento(), "dello scorrimento");
        if (in.scadenzaAutomatica() == null || in.fratelliStessoTurno() == null)
            throw new IllegalArgumentException("Non si possono salvare le impostazioni: manca una scelta (scadenza automatica o fratelli nello stesso turno).\nControlla gli interruttori: poi salva di nuovo.");
        RifiutoTurno rifiuto = rifiuto(in.rifiutoTurno());
        String prefisso = prefisso(in.prefisso());
        if (in.testi() == null) throw new IllegalArgumentException("Non si possono salvare le impostazioni: mancano i testi delle email.\nScrivi oggetto e testo di ognuno: poi salva di nuovo.");
        String[] t1 = testo(in.testi().riconferma(), "della riconferma"), t2 = testo(in.testi().proposta(), "della proposta"),
            t3 = testo(in.testi().scorrimento(), "dello scorrimento"), t4 = testo(in.testi().scadenza(), "della scadenza");
        // lo scorrimento su un turno non scelto e l'acconto sono della fase 4: se mancano, restano com'erano
        String[] t5 = in.testi().scorrimentoNonScelto() == null ? null : testo(in.testi().scorrimentoNonScelto(), "dello scorrimento su un turno non scelto");
        if (t5 != null && !t5[1].contains("{motivo}"))
            throw new IllegalArgumentException("Non si può salvare: il testo dello scorrimento su un turno non scelto non ha «{motivo}».\nAggiungi {motivo} dove vuoi il perché del turno proposto: poi salva di nuovo.");
        ImpostazioniCampagne attuali = riga();
        boolean acconto = in.acconto() != null ? in.acconto() : attuali.isAcconto();
        BigDecimal importoAcconto = in.acconto() != null || in.accontoImporto() != null ? in.accontoImporto() : attuali.getAccontoImporto();
        importoAcconto = acconto ? validaAcconto(importoAcconto) : null;
        List<Dto.Criterio> cr = in.criteri() == null ? List.of() : in.criteri();
        List<CriterioPredefinito> nuovi = controllaCriteri(cr);

        riga().imposta(riconferma, nuova, scorrimento, in.scadenzaAutomatica(), rifiuto, in.fratelliStessoTurno(), prefisso, t1, t2, t3, t4);
        if (t5 != null) riga().scorrimentoNonScelto(t5);
        riga().acconto(acconto, importoAcconto);
        criteri.deleteAll(criteri.findAll());
        criteri.flush();
        criteri.saveAll(nuovi);
        criteri.flush();
        return leggi();
    }

    /** Controlla i criteri (ognuno al più una volta; i gruppi devono esistere) e li prepara con la posizione e il nome del gruppo. */
    List<CriterioPredefinito> controllaCriteri(List<Dto.Criterio> cr) {
        Set<TipoCriterio> visti = new HashSet<>();
        Set<UUID> gruppiVisti = new HashSet<>();
        Map<UUID, String> nomi = clienti.nomiGruppi(cr.stream().map(Dto.Criterio::gruppoId).filter(java.util.Objects::nonNull).toList());
        List<CriterioPredefinito> out = new ArrayList<>();
        int pos = 1;
        for (Dto.Criterio c : cr) {
            if (c == null || c.tipo() == null) throw new IllegalArgumentException("Non si possono salvare i criteri: ce n'è uno senza tipo.\nScegli «Frequentava prima», «Ha un fratello o una sorella» o un gruppo.");
            if (c.tipo() == TipoCriterio.GRUPPO) {
                if (c.gruppoId() == null) throw new IllegalArgumentException("Non si possono salvare i criteri: il criterio «gruppo» non ha il gruppo.\nScegli il gruppo dall'elenco: poi salva di nuovo.");
                if (!nomi.containsKey(c.gruppoId())) throw new IllegalArgumentException("Non si possono salvare i criteri: un gruppo non esiste più.\nRicarica la pagina: poi scegli di nuovo il gruppo.");
                if (!gruppiVisti.add(c.gruppoId())) throw new IllegalArgumentException("Non si possono salvare i criteri: lo stesso gruppo compare due volte.\nTogli il doppione: ogni gruppo vale una volta sola.");
                out.add(new CriterioPredefinito(pos++, c.tipo(), c.gruppoId(), nomi.get(c.gruppoId())));
            } else {
                if (c.gruppoId() != null) throw new IllegalArgumentException("Non si possono salvare i criteri: «" + c.tipo().name().toLowerCase() + "» non ha un gruppo.\nTogli il gruppo da quel criterio: poi salva di nuovo.");
                if (!visti.add(c.tipo())) throw new IllegalArgumentException("Non si possono salvare i criteri: «" + c.tipo().name().toLowerCase() + "» compare due volte.\nTogli il doppione: ogni criterio vale una volta sola.");
                out.add(new CriterioPredefinito(pos++, c.tipo(), null, null));
            }
        }
        return out;
    }

    /** L'importo dell'acconto (fase 4): più di zero, al massimo due decimali, meno di un milione. */
    static BigDecimal validaAcconto(BigDecimal v) {
        if (v == null || v.signum() <= 0 || v.scale() > 2 && v.stripTrailingZeros().scale() > 2 || v.compareTo(new BigDecimal("999999.99")) > 0)
            throw new IllegalArgumentException("Non si può salvare: l'acconto è acceso ma l'importo non è valido.\nScrivi l'importo dell'acconto in euro, più di zero e con al massimo due decimali: oppure spegni l'acconto.");
        return v.setScale(2, java.math.RoundingMode.UNNECESSARY);
    }

    static int durata(Integer v, String di) {
        if (v == null || v < 1 || v > 60)
            throw new IllegalArgumentException("Non si può salvare: la durata " + di + " va da 1 a 60 giorni.\nScrivi un numero di giorni da 1 a 60: poi salva di nuovo.");
        return v;
    }

    static RifiutoTurno rifiuto(String v) {
        try {
            return RifiutoTurno.valueOf(v == null ? "" : v.strip());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Non si può salvare: la scelta per il turno rifiutato non è valida.\nScegli «resta in graduatoria» o «esce»: poi salva di nuovo.");
        }
    }

    static String prefisso(String v) {
        if (v == null || !v.matches("[A-Z0-9]{1,8}"))
            throw new IllegalArgumentException("Non si può salvare: il prefisso del codice non è valido.\nUsa da 1 a 8 caratteri, solo lettere maiuscole A–Z e cifre: per esempio ISC.");
        return v;
    }

    private static String[] testo(Dto.Testo t, String di) {
        if (t == null || t.oggetto() == null || t.oggetto().isBlank() || t.testo() == null || t.testo().isBlank())
            throw new IllegalArgumentException("Non si può salvare: l'oggetto o il testo dell'email " + di + " è vuoto.\nScrivili entrambi: poi salva di nuovo.");
        if (t.oggetto().strip().length() > 200) throw new IllegalArgumentException("Non si può salvare: l'oggetto dell'email " + di + " è troppo lungo.\nUsa al massimo 200 caratteri.");
        if (t.testo().length() > 5000) throw new IllegalArgumentException("Non si può salvare: il testo dell'email " + di + " è troppo lungo.\nUsa al massimo 5000 caratteri.");
        return new String[] {t.oggetto().strip(), t.testo().strip()};
    }
}
