package it.leonexiii.gestionale.annullamenti;

import it.leonexiii.gestionale.condiviso.Conflitto;
import it.leonexiii.gestionale.condiviso.NonTrovato;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * I motivi d'annullamento (ADR 0031). Gli altri moduli chiamano {@link #scelto}: controlla la scelta e restituisce la copia
 * (voce e testo) da salvare sulla registrazione annullata, così una voce rinominata o eliminata dopo non cambia gli annulli
 * passati (ADR 0030). Le voci e il limite di tempo si cambiano dalle Impostazioni.
 */
@Service
public class MotiviAnnullamento {

    /** Cosa si annulla: ogni ambito ha le sue voci. Per i primi tre il motivo è obbligatorio. */
    public enum Ambito {
        PAGAMENTO("i pagamenti", true), ADDEBITO("gli addebiti", true), RICEVUTA("le ricevute", true),
        ABBONAMENTO("gli abbonamenti", false), TESSERAMENTO("i tesseramenti", false), CERTIFICATO("i certificati", false);

        private final String plurale;
        private final boolean obbligatorio;

        Ambito(String plurale, boolean obbligatorio) {
            this.plurale = plurale;
            this.obbligatorio = obbligatorio;
        }

        /** Con articolo, per i messaggi («per i pagamenti»). */
        public String plurale() { return plurale; }

        /** Il motivo è sempre obbligatorio (resta acceso «Altro» di sistema). */
        public boolean obbligatorio() { return obbligatorio; }
    }

    /** Fino a quando si può annullare un pagamento. */
    public enum Limite { SEMPRE, GIORNATA, CHIUSURA_CASSA }

    /**
     * La scelta da salvare: la voce (id, vuoto se poi viene eliminata), la copia del suo testo e, con «Altro», il testo
     * libero. Senza scelta (motivo facoltativo) tutto vuoto.
     */
    public record Copia(UUID motivoId, String voce, String testo) {
        public static final Copia NESSUNA = new Copia(null, null, null);

        public boolean vuota() { return voce == null && testo == null; }
    }

    /** Una voce da proporre quando si annulla. */
    record VoceScelta(UUID id, String testo, boolean conTesto) {}

    /** Una voce per l'elenco delle impostazioni: «eliminabile» e «motivoBlocco» (se no, perché e cosa fare, su due righe). */
    record VoceDto(UUID id, String testo, List<Ambito> ambiti, boolean conTesto, boolean diSistema, int ordine, boolean attivo, boolean eliminabile,
                   String motivoBlocco) {}

    /** Una voce da creare o modificare; i campi vuoti restano come sono (in modifica). */
    record NuovaVoce(String testo, List<Ambito> ambiti, Boolean conTesto, Boolean attivo) {}

    /** L'ordine voluto: gli id di tutte le voci, uno per uno. */
    record Ordine(List<UUID> ids) {}

    record ImpostazioniDto(Limite limitePagamenti) {}

    static final int MAX_TESTO = 300;

    private final MotivoRepository motivi;
    private final ImpostazioniAnnullamentiRepository impostazioni;

    MotiviAnnullamento(MotivoRepository motivi, ImpostazioniAnnullamentiRepository impostazioni) {
        this.motivi = motivi;
        this.impostazioni = impostazioni;
    }

    // ── Per gli altri moduli ────────────────────────────────────────────────

    /**
     * Controlla la scelta di chi annulla e restituisce la copia da salvare. La voce deve essere accesa e valere per
     * l'ambito; con «Altro» il testo è obbligatorio (al massimo 300 caratteri). Un testo senza «Altro» si ignora. Per il
     * certificato un testo non si accetta mai: potrebbe contenere dati sulla salute. Con {@code obbligatorio} falso, senza
     * voce non c'è motivo ({@link Copia#NESSUNA}).
     */
    @Transactional(readOnly = true)
    public Copia scelto(Ambito ambito, UUID motivoId, String testo, boolean obbligatorio) {
        String scritto = testo == null || testo.isBlank() ? null : testo.strip();
        if (ambito == Ambito.CERTIFICATO && scritto != null)
            throw new IllegalArgumentException("Per il certificato non si scrive un motivo: scegli una voce.");
        if (motivoId == null) {
            if (obbligatorio) throw new IllegalArgumentException("Scegli il motivo dell'annullamento.");
            return Copia.NESSUNA;
        }
        MotivoAnnullamento voce = motivi.findById(motivoId).filter(v -> v.isAttivo() && v.vale(ambito))
            .orElseThrow(() -> new IllegalArgumentException("Quella voce non vale per questo annullamento."));
        if (!voce.isConTesto()) return new Copia(voce.getId(), voce.getTesto(), null);
        if (scritto == null) throw new IllegalArgumentException("Scrivi il motivo: hai scelto «Altro».");
        if (scritto.length() > MAX_TESTO) throw new IllegalArgumentException("Il motivo è troppo lungo (al massimo " + MAX_TESTO + " caratteri).");
        return new Copia(voce.getId(), voce.getTesto(), scritto);
    }

    /**
     * Passaggio, finché il frontend manda ancora solo {@code {motivo}}: il testo libero diventa la voce «Altro» di
     * quell'ambito, con quel testo.
     */
    @Transactional(readOnly = true)
    public Copia daTestoLibero(Ambito ambito, String motivo) {
        if (motivo == null || motivo.isBlank()) throw new IllegalArgumentException("Scegli il motivo dell'annullamento.");
        MotivoAnnullamento altro = motivi.findAllByOrderByOrdineAscTestoAsc().stream()
            .filter(v -> v.isAttivo() && v.isConTesto() && v.vale(ambito)).max(java.util.Comparator.comparing(MotivoAnnullamento::isDiSistema))
            .orElseThrow(() -> new IllegalArgumentException("Scegli il motivo dell'annullamento."));
        return scelto(ambito, altro.getId(), motivo, true);
    }

    /** Il limite di tempo per annullare un pagamento (per la cassa e i pagamenti). */
    @Transactional(readOnly = true)
    public Limite limitePagamenti() {
        return impostazioni.findById((short) 1).orElseThrow().getLimite();
    }

    // ── Voci per chi annulla ────────────────────────────────────────────────

    @Transactional(readOnly = true)
    List<VoceScelta> perAmbito(Ambito ambito) {
        return motivi.findAllByOrderByOrdineAscTestoAsc().stream().filter(v -> v.isAttivo() && v.vale(ambito))
            .map(v -> new VoceScelta(v.getId(), v.getTesto(), v.isConTesto())).toList();
    }

    // ── Impostazioni: le voci ───────────────────────────────────────────────

    @Transactional(readOnly = true)
    List<VoceDto> voci() {
        var tutte = motivi.findAllByOrderByOrdineAscTestoAsc();
        return tutte.stream().map(v -> dto(v, tutte)).toList();
    }

    @Transactional
    VoceDto crea(NuovaVoce in) {
        var tutte = motivi.findAllByOrderByOrdineAscTestoAsc();
        int ordine = tutte.stream().mapToInt(MotivoAnnullamento::getOrdine).max().orElse(0) + 1;
        boolean attivo = in.attivo() == null || in.attivo();
        MotivoAnnullamento v = new MotivoAnnullamento(in.testo(), in.ambiti(), Boolean.TRUE.equals(in.conTesto()), attivo, ordine);
        motivi.saveAndFlush(v);
        return dto(v, motivi.findAllByOrderByOrdineAscTestoAsc());
    }

    @Transactional
    VoceDto modifica(UUID id, NuovaVoce in) {
        var tutte = motivi.findAllByOrderByOrdineAscTestoAsc();
        MotivoAnnullamento v = trova(id, tutte);
        List<Ambito> ambiti = in.ambiti() != null ? in.ambiti() : v.ambitiLista();
        boolean conTesto = in.conTesto() != null ? in.conTesto() : v.isConTesto();
        boolean attivo = in.attivo() != null ? in.attivo() : v.isAttivo();
        String testo = in.testo() != null ? in.testo() : v.getTesto();
        // la voce richiesta dal sistema si può rinominare, non cambiare né spegnere
        if (v.isDiSistema() && (!Set.copyOf(ambiti).equals(Set.copyOf(v.ambitiLista())) || conTesto != v.isConTesto()))
            throw new Conflitto("Non si può cambiare: «" + v.getTesto() + "» è richiesta dal sistema.\nPuoi solo rinominarla: gli ambiti e «Chiede di scrivere il motivo» restano com'è.");
        if (v.isDiSistema() && !attivo)
            throw new Conflitto("Non si può spegnere: «" + v.getTesto() + "» è richiesta dal sistema.\nPuoi solo rinominarla.");
        v.modifica(testo, ambiti, conTesto);
        v.attiva(attivo);
        motivi.saveAndFlush(v);
        return dto(v, motivi.findAllByOrderByOrdineAscTestoAsc());
    }

    /** Elimina la voce (anche se usata: gli annulli passati tengono la copia). 409 solo se è richiesta dal sistema. */
    @Transactional
    void elimina(UUID id) {
        var tutte = motivi.findAllByOrderByOrdineAscTestoAsc();
        MotivoAnnullamento v = trova(id, tutte);
        String blocco = blocco(v, tutte);
        if (blocco != null) throw new Conflitto(blocco);
        motivi.delete(v);
        motivi.flush();
    }

    @Transactional
    List<VoceDto> ordina(Ordine in) {
        if (in == null || in.ids() == null || in.ids().isEmpty()) throw new IllegalArgumentException("Nessuna voce da ordinare.");
        if (Set.copyOf(in.ids()).size() != in.ids().size()) throw new IllegalArgumentException("Una voce compare due volte: ricarica la pagina e riprova.");
        var tutte = motivi.findAll().stream().collect(Collectors.toMap(MotivoAnnullamento::getId, Function.identity()));
        if (!tutte.keySet().equals(Set.copyOf(in.ids()))) throw new IllegalArgumentException("L'elenco delle voci è cambiato: ricarica la pagina.");
        for (int i = 0; i < in.ids().size(); i++) tutte.get(in.ids().get(i)).ordina(i + 1);
        motivi.flush();
        return voci();
    }

    // ── Impostazioni: il limite di tempo ────────────────────────────────────

    @Transactional(readOnly = true)
    ImpostazioniDto impostazioni() {
        return new ImpostazioniDto(limitePagamenti());
    }

    @Transactional
    ImpostazioniDto cambiaImpostazioni(ImpostazioniDto in) {
        if (in == null || in.limitePagamenti() == null) throw new IllegalArgumentException("Scegli fino a quando si può annullare un pagamento.");
        var i = impostazioni.findById((short) 1).orElseThrow();
        i.setLimite(in.limitePagamenti());
        impostazioni.saveAndFlush(i);
        return new ImpostazioniDto(in.limitePagamenti());
    }

    // ── Aiuti ───────────────────────────────────────────────────────────────

    private static MotivoAnnullamento trova(UUID id, List<MotivoAnnullamento> tutte) {
        return tutte.stream().filter(v -> v.getId().equals(id)).findFirst().orElseThrow(() -> new NonTrovato("Voce non trovata."));
    }

    private static VoceDto dto(MotivoAnnullamento v, List<MotivoAnnullamento> tutte) {
        String blocco = blocco(v, tutte);
        return new VoceDto(v.getId(), v.getTesto(), v.ambitiLista(), v.isConTesto(), v.isDiSistema(), v.getOrdine(), v.isAttivo(), blocco == null, blocco);
    }

    /** Perché la voce non si può eliminare adesso (e cosa fare), o null. */
    private static String blocco(MotivoAnnullamento v, List<MotivoAnnullamento> tutte) {
        if (v.isDiSistema())
            return "Non si può eliminare: «" + v.getTesto() + "» è richiesta dal sistema.\nPuoi rinominarla: non si toglie.";
        return null;
    }
}
