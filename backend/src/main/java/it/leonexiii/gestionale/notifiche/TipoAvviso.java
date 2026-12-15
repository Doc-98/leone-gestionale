package it.leonexiii.gestionale.notifiche;

import it.leonexiii.gestionale.identita.Permesso;
import java.util.List;

/** I tipi di avviso per lo staff (ADR 0039, brief §3.1): destinatario di partenza e permessi ammessi sono un elenco chiuso. */
public enum TipoAvviso {
    RICHIESTA_DA_GESTIRE("Richieste dei turni da gestire", "Un cambio orario, una sostituzione o uno scambio che aspetta una decisione.",
        Categoria.SERVIZIO, Destinatario.PERMESSO, Permesso.APPROVAZIONI, Permesso.APPROVAZIONI, Permesso.PIANIFICAZIONE),
    RICHIESTA_PER_TE("Richieste rivolte a te", "Un collega ti chiede una sostituzione o ti propone uno scambio. Arriva sempre alla persona interessata.",
        Categoria.SERVIZIO, Destinatario.PERSONA, null),
    RICHIESTA_DECISA("Le tue richieste decise", "La tua richiesta è stata approvata, chiusa senza sostituto o rifiutata. Arriva sempre a chi l'ha fatta.",
        Categoria.SERVIZIO, Destinatario.PERSONA, null),
    TURNO_SCOPERTO("Turni scoperti nei prossimi giorni", "Un turno in programma senza nessuno assegnato, nei giorni prima impostati.",
        Categoria.SERVIZIO, Destinatario.PERMESSO, Permesso.PIANIFICAZIONE, Permesso.PIANIFICAZIONE, Permesso.APPROVAZIONI),
    PERSONA_SOTTO_CONTROLLO("Passaggi di persone sotto controllo", "Una persona o un braccialetto sotto controllo passa dal tornello. Il testo riporta il motivo: lo riceve solo chi vede la scheda.",
        Categoria.URGENTE, Destinatario.PERMESSO, Permesso.CLIENTI, Permesso.CLIENTI, Permesso.BRACCIALETTI),
    CASSA_APERTA_DA_TROPPO("Cassa aperta da troppo", "Una cassa è aperta da più ore di quelle scelte nelle impostazioni della cassa.",
        Categoria.SERVIZIO, Destinatario.PERMESSO, Permesso.PAGAMENTI, Permesso.PAGAMENTI, Permesso.PAGAMENTI_ANNULLA);

    public enum Categoria { SERVIZIO, PROMOZIONALE, URGENTE }

    public enum Destinatario { PERMESSO, PERSONA }

    private final String nome;
    private final String descrizione;
    private final Categoria categoria;
    private final Destinatario destinatario;
    private final Permesso permessoDiPartenza;
    private final List<Permesso> permessiAmmessi;

    TipoAvviso(String nome, String descrizione, Categoria categoria, Destinatario destinatario, Permesso partenza, Permesso... ammessi) {
        this.nome = nome;
        this.descrizione = descrizione;
        this.categoria = categoria;
        this.destinatario = destinatario;
        this.permessoDiPartenza = partenza;
        this.permessiAmmessi = List.of(ammessi);
    }

    public String nome() { return nome; }
    public String descrizione() { return descrizione; }
    public Categoria categoria() { return categoria; }
    public Destinatario destinatario() { return destinatario; }
    /** Null per i tipi a persona. */
    public Permesso permessoDiPartenza() { return permessoDiPartenza; }
    public List<Permesso> permessiAmmessi() { return permessiAmmessi; }
}
