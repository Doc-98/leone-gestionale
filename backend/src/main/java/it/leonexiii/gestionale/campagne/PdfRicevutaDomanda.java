package it.leonexiii.gestionale.campagne;

import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.pdf.PdfWriter;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.time.LocalDate;
import java.util.List;

/**
 * Il PDF A4 della ricevuta di una domanda (ADR 0026, §6): il codice in grande e ciò che la famiglia deve sapere. Mai nomi di altre
 * persone, né il motivo della categoria. Stile della ricevuta di pagamento ({@code ricevute.PdfRicevuta}).
 */
final class PdfRicevutaDomanda {

    private static final Color INCHIOSTRO = new Color(0x1b, 0x26, 0x2c);
    private static final Color GRIGIO = new Color(0x5d, 0x65, 0x5f);

    private PdfRicevutaDomanda() {}

    /** Tutto il testo già composto (le regole stanno nel servizio, qui si impagina). */
    record Dati(String societa, String indirizzo, String impianto, String campagna, LocalDate oggi, String codice, String persona, String corso, String volte,
                List<String> turni, String categoria, List<String> gruppiDaVerificare, String arrivata, String posizione, List<String> criteri,
                String fraseChiusura, int giorniPerRispondere) {}

    static byte[] crea(Dati d) {
        var out = new ByteArrayOutputStream();
        Document doc = new Document(PageSize.A4, 56, 56, 52, 52);
        PdfWriter.getInstance(doc, out);
        doc.addTitle("Ricevuta della domanda " + d.codice());
        doc.addCreator("Leone Gestionale");
        doc.open();
        Font titolo = font(Font.BOLD, 15, INCHIOSTRO), normale = font(Font.NORMAL, 10.5f, INCHIOSTRO), piccolo = font(Font.NORMAL, 9, GRIGIO),
            etichetta = font(Font.BOLD, 8, GRIGIO), codice = font(Font.BOLD, 30, INCHIOSTRO), grassetto = font(Font.BOLD, 11.5f, INCHIOSTRO);

        doc.add(new Paragraph(d.societa(), titolo));
        if (d.indirizzo() != null && !d.indirizzo().isBlank()) doc.add(new Paragraph(d.indirizzo(), piccolo));
        doc.add(new Paragraph(d.impianto() + " · " + d.campagna(), normale));
        doc.add(new Paragraph(RicevutaDomandaService.DATA.format(d.oggi()), piccolo));
        doc.add(spazio(22));

        doc.add(new Paragraph("Il tuo codice di domanda", etichetta));
        Paragraph c = new Paragraph(d.codice(), codice);
        c.setSpacingBefore(2);
        doc.add(c);
        doc.add(new Paragraph("Tienilo: serve per sapere a che punto sei.", normale));
        doc.add(spazio(18));

        riga(doc, "PER", d.persona(), etichetta, grassetto);
        riga(doc, "CORSO", d.corso() + " · " + d.volte(), etichetta, normale);
        riga(doc, "TURNI PREFERITI", d.turni().isEmpty() ? "Qualsiasi turno" : String.join("\n", d.turni()), etichetta, normale);
        String cat = d.categoria();
        riga(doc, "CATEGORIA", cat, etichetta, normale);
        for (String g : d.gruppiDaVerificare()) riga(doc, "GRUPPO DICHIARATO", g + " (da verificare)", etichetta, normale);
        riga(doc, "ARRIVATA", d.arrivata(), etichetta, normale);
        if (d.posizione() != null) riga(doc, "POSIZIONE OGGI", d.posizione(), etichetta, grassetto);
        doc.add(spazio(10));

        doc.add(new Paragraph("COME SI ORDINA LA GRADUATORIA", etichetta));
        int i = 0;
        for (String x : d.criteri()) doc.add(new Paragraph(++i + ". " + x, normale));
        Paragraph fr = new Paragraph(d.fraseChiusura(), piccolo);
        fr.setSpacingBefore(4);
        doc.add(fr);
        doc.add(spazio(14));

        doc.add(new Paragraph("Non pubblichiamo elenchi con i nomi. Ogni famiglia conosce solo la sua posizione, con il suo codice.", normale));
        Paragraph ult = new Paragraph("Se ti proponiamo un turno, avrai " + d.giorniPerRispondere() + (d.giorniPerRispondere() == 1 ? " giorno" : " giorni") + " per rispondere.", normale);
        ult.setSpacingBefore(4);
        doc.add(ult);
        doc.close();
        return out.toByteArray();
    }

    private static void riga(Document doc, String etichetta, String testo, Font fe, Font f) {
        Paragraph e = new Paragraph(etichetta, fe);
        e.setSpacingBefore(6);
        doc.add(e);
        Paragraph p = new Paragraph(testo, f);
        p.setAlignment(Element.ALIGN_LEFT);
        doc.add(p);
    }

    private static Paragraph spazio(float alto) {
        Paragraph p = new Paragraph(" ");
        p.setLeading(alto);
        return p;
    }

    private static Font font(int stile, float misura, Color colore) {
        return new Font(Font.HELVETICA, misura, stile, colore);
    }
}
