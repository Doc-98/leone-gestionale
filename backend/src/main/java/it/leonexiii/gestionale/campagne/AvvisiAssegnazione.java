package it.leonexiii.gestionale.campagne;

import java.time.LocalTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Gli avvisi della griglia di assegnazione (ADR 0026, §7b): classe pura, senza Spring né database, come {@link PostiCampagna} e
 * {@link Graduatoria}. Date le righe in ordine (prima le riconferme, poi la graduatoria), i turni con i posti, la fascia del corso e i
 * turni dei fratelli, dice per ogni richiesta gli {@code avvisi} (livello sempre; turno pieno, non scelto, scavalcamento e fratelli sui
 * turni della proposta che occupa) e, se la richiesta si può assegnare, gli {@code avvisiPerTurno} per ogni turno in cui si potrebbe
 * mettere. Nessun avviso blocca: la sola conferma esplicita è quella del turno pieno, e la chiede il servizio.
 */
final class AvvisiAssegnazione {

    private static final String[] GIORNI = {"lun", "mar", "mer", "gio", "ven", "sab", "dom"};
    /** Gli scavalcati elencati per nome; gli altri si contano. */
    static final int MAX_SCAVALCATI = 3;

    private AvvisiAssegnazione() {}

    /** Un avviso con la frase pronta; {@code lezioneId} è il turno a cui si riferisce (vuoto se riguarda la richiesta), {@code altraRichiestaId} l'altra richiesta coinvolta. */
    record Avviso(TipoAvviso tipo, String testo, UUID lezioneId, UUID altraRichiestaId) {}

    /** Un turno del corso con il limite dei posti della campagna ({@code posti} null = senza limite) e chi lo occupa (persone, ognuna una volta). */
    record Turno(UUID lezioneId, int giornoSettimana, LocalTime inizio, LocalTime fine, Integer posti, Set<UUID> occupanti) {}

    /**
     * Una richiesta nella griglia. {@code posizione}: quella in graduatoria (vuota per le riconferme). {@code turniProposta}: i turni della
     * proposta che occupa (bozza, aperta o accettata), vuoti se non c'è. {@code iscritta}: la persona è già iscritta a un turno del corso.
     * {@code corsoAttesoId}: il corso a cui porta l'esito (vuoto se non si sa) e {@code esito} l'esito usato («passa» o «continua»).
     * {@code perTurno}: la richiesta si può assegnare (o iscrivere), quindi servono gli avvisi per ogni turno.
     */
    record Riga(UUID richiestaId, UUID personaId, String nome, String cognome, boolean riconferma, StatoRichiesta stato, Integer posizione, Integer eta,
                List<UUID> preferenze, boolean qualsiasiTurno, Set<UUID> turniEsclusi, Set<UUID> turniProposta, boolean haProposta, int volte,
                boolean iscritta, UUID corsoAttesoId, String esito, String corsoAttesoNome, boolean perTurno) {}

    /** Un turno a cui il fratello o la sorella è iscritto o ha una proposta (anche in bozza) di questa campagna. */
    record TurnoFratello(String corso, int giornoSettimana, LocalTime inizio, LocalTime fine) {}

    /** Un fratello o una sorella con i suoi turni nelle date della campagna; {@code richiestaId}: la sua richiesta in questa campagna, se ne ha una. */
    record Fratello(UUID personaId, UUID richiestaId, String nome, String cognome, List<TurnoFratello> turni) {}

    /** Tutto ciò che serve. {@code fratelli}: per ogni persona, i suoi fratelli (solo quelli con almeno un turno contano). */
    record Dati(UUID corsoId, String corsoNome, Integer etaDa, Integer etaA, boolean fratelliStessoTurno, List<Turno> turni, List<Riga> righe,
                Map<UUID, List<Fratello>> fratelli) {}

    /** Gli avvisi di una richiesta. */
    record Risultato(List<Avviso> avvisi, Map<UUID, List<Avviso>> avvisiPerTurno) {}

    /** Per ogni richiesta (id) i suoi avvisi, nell'ordine delle righe. */
    static Map<UUID, Risultato> calcola(Dati d) {
        Map<UUID, Risultato> out = new LinkedHashMap<>();
        for (int i = 0; i < d.righe().size(); i++) {
            Riga r = d.righe().get(i);
            List<Avviso> avvisi = new ArrayList<>();
            livelloPerEta(d, r).ifPresent(avvisi::add);
            livelloPerEsito(d, r).ifPresent(avvisi::add);
            List<Turno> nellaProposta = d.turni().stream().filter(t -> r.turniProposta().contains(t.lezioneId())).toList();
            for (Turno t : nellaProposta) avvisi.addAll(sulTurno(d, r, i, t, true));
            if (!nellaProposta.isEmpty()) avvisi.addAll(fratelliInOrariDiversi(d, r, nellaProposta, null));
            Map<UUID, List<Avviso>> perTurno = new LinkedHashMap<>();
            if (r.perTurno())
                for (Turno t : d.turni()) {
                    if (r.turniProposta().contains(t.lezioneId())) continue;
                    List<Avviso> aa = new ArrayList<>(sulTurno(d, r, i, t, false));
                    List<Turno> considerati = new ArrayList<>(nellaProposta);
                    considerati.add(t);
                    aa.addAll(fratelliInOrariDiversi(d, r, considerati, t.lezioneId()));
                    perTurno.put(t.lezioneId(), aa);
                }
            out.put(r.richiestaId(), new Risultato(avvisi, perTurno));
        }
        return out;
    }

    // ── Livello ─────────────────────────────────────────────────────────────

    private static java.util.Optional<Avviso> livelloPerEta(Dati d, Riga r) {
        if (r.eta() == null || (d.etaDa() == null && d.etaA() == null)) return java.util.Optional.empty();
        boolean sotto = d.etaDa() != null && r.eta() < d.etaDa(), sopra = d.etaA() != null && r.eta() > d.etaA();
        if (!sotto && !sopra) return java.util.Optional.empty();
        String fascia = d.etaDa() != null && d.etaA() != null ? d.etaDa() + "–" + d.etaA() : d.etaDa() != null ? "da " + d.etaDa() + " anni" : "fino a " + d.etaA() + " anni";
        boolean aperta = d.etaDa() == null || d.etaA() == null;
        return java.util.Optional.of(new Avviso(TipoAvviso.LIVELLO_ETA, "Livello: " + r.eta() + (r.eta() == 1 ? " anno, " : " anni, ") + (aperta ? "il corso" : d.corsoNome()) + " è " + fascia + ".", null, null));
    }

    private static java.util.Optional<Avviso> livelloPerEsito(Dati d, Riga r) {
        if (r.corsoAttesoId() == null || r.corsoAttesoId().equals(d.corsoId())) return java.util.Optional.empty();
        String esito = r.esito() == null ? "" : r.esito().toLowerCase(java.util.Locale.ROOT);
        return java.util.Optional.of(new Avviso(TipoAvviso.LIVELLO_ESITO,
            "Livello: l'esito «" + esito + "» porta a " + (r.corsoAttesoNome() == null ? "un altro corso" : r.corsoAttesoNome()) + ".", null, null));
    }

    // ── Avvisi di un turno ──────────────────────────────────────────────────

    /** Turno pieno (o oltre i posti), non scelto e scavalcamento per la richiesta in posizione {@code indice} su quel turno. */
    private static List<Avviso> sulTurno(Dati d, Riga r, int indice, Turno t, boolean nellaProposta) {
        List<Avviso> out = new ArrayList<>();
        String et = etichetta(t);
        if (t.posti() != null) {
            int occupati = t.occupanti().size();
            if (nellaProposta) {
                if (occupati > t.posti()) out.add(new Avviso(TipoAvviso.TURNO_PIENO, et + " è oltre i posti (" + occupati + " su " + t.posti() + ").", t.lezioneId(), null));
            } else {
                int senzaLei = occupati - (t.occupanti().contains(r.personaId()) ? 1 : 0);
                if (senzaLei >= t.posti()) out.add(new Avviso(TipoAvviso.TURNO_PIENO, et + " è pieno: serve il soprannumero.", t.lezioneId(), null));
            }
        }
        if (!r.qualsiasiTurno() && !r.preferenze().contains(t.lezioneId()))
            out.add(new Avviso(TipoAvviso.TURNO_NON_SCELTO, "La famiglia non ha scelto " + et + ".", t.lezioneId(), null));
        out.addAll(scavalcati(d, r, indice, t));
        return out;
    }

    /** Chi sta prima nell'ordine, aveva chiesto il turno e resta senza posto. Tra riconferme nessuno scavalca nessuno. */
    private static List<Avviso> scavalcati(Dati d, Riga r, int indice, Turno t) {
        if (r.riconferma()) return List.of();
        List<Avviso> tutti = new ArrayList<>();
        for (int j = 0; j < indice; j++) {
            Riga s = d.righe().get(j);
            if (!senzaPosto(s) || !vuole(s, t.lezioneId())) continue;
            String chi = s.nome() + " " + s.cognome() + (s.riconferma() ? " (riconferma)" : s.posizione() != null ? " (" + s.posizione() + "ª)" : "");
            String cosa = s.preferenze().contains(t.lezioneId()) ? "che aveva chiesto " + etichetta(t) : "che andava bene in qualsiasi turno";
            tutti.add(new Avviso(TipoAvviso.SCAVALCAMENTO, "Scavalca " + chi + ", " + cosa + ".", t.lezioneId(), s.richiestaId()));
        }
        if (tutti.size() <= MAX_SCAVALCATI) return tutti;
        // al massimo tre avvisi: l'ultimo dice anche quanti altri ci sono
        List<Avviso> out = new ArrayList<>(tutti.subList(0, MAX_SCAVALCATI));
        Avviso ultimo = out.get(MAX_SCAVALCATI - 1);
        String testo = ultimo.testo().substring(0, ultimo.testo().length() - 1) + ", e altri " + (tutti.size() - MAX_SCAVALCATI) + ".";
        out.set(MAX_SCAVALCATI - 1, new Avviso(ultimo.tipo(), testo, ultimo.lezioneId(), ultimo.altraRichiestaId()));
        return out;
    }

    /** Resta senza posto: una nuova in graduatoria senza proposta che occupa, una riconferma senza tutti i turni; mai chi è già iscritto. SCADUTA e IN_ATTESA non contano. */
    static boolean senzaPosto(Riga s) {
        if (s.iscritta()) return false;
        if (s.riconferma())
            return (s.stato() == StatoRichiesta.DA_PROPORRE || s.stato() == StatoRichiesta.PROPOSTA || s.stato() == StatoRichiesta.ACCETTATA) && s.turniProposta().size() < s.volte();
        return s.stato() == StatoRichiesta.IN_GRADUATORIA && !s.haProposta();
    }

    private static boolean vuole(Riga s, UUID lezioneId) {
        return (s.preferenze().contains(lezioneId) || s.qualsiasiTurno()) && !s.turniEsclusi().contains(lezioneId);
    }

    // ── Fratelli ────────────────────────────────────────────────────────────

    /**
     * Solo con «fratelli nello stesso turno» acceso: per ogni fratello che ha turni in queste date, un avviso se nessun turno
     * considerato si accavalla con uno dei suoi (stesso giorno, orari [inizio, fine) che si sovrappongono).
     */
    private static List<Avviso> fratelliInOrariDiversi(Dati d, Riga r, List<Turno> considerati, UUID lezioneId) {
        if (!d.fratelliStessoTurno()) return List.of();
        List<Avviso> out = new ArrayList<>();
        for (Fratello f : d.fratelli().getOrDefault(r.personaId(), List.of())) {
            if (f.turni().isEmpty()) continue;
            boolean insieme = considerati.stream().anyMatch(t -> f.turni().stream().anyMatch(x -> siAccavallano(t, x)));
            if (insieme) continue;
            List<String> dove = new ArrayList<>();
            for (TurnoFratello x : f.turni()) dove.add(x.corso() + " " + etichetta(x.giornoSettimana(), x.inizio()));
            out.add(new Avviso(TipoAvviso.FRATELLI_ORARI, "Fratelli in orari diversi: " + f.nome() + " " + f.cognome() + " è in " + String.join(" e ", dove) + ".", lezioneId, f.richiestaId()));
        }
        return out;
    }

    static boolean siAccavallano(Turno t, TurnoFratello x) {
        return t.giornoSettimana() == x.giornoSettimana() && t.inizio().isBefore(x.fine()) && x.inizio().isBefore(t.fine());
    }

    // ── Testi ───────────────────────────────────────────────────────────────

    /** «mar 17:00». */
    static String etichetta(int giornoSettimana, LocalTime inizio) {
        return GIORNI[giornoSettimana - 1] + " " + String.format("%02d:%02d", inizio.getHour(), inizio.getMinute());
    }

    static String etichetta(Turno t) { return etichetta(t.giornoSettimana(), t.inizio()); }
}
