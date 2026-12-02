package id.pkl.signingpqc.core;

import java.util.ArrayList;
import java.util.List;

import org.apache.pdfbox.cos.COSArray;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationWidget;
import org.apache.pdfbox.pdmodel.interactive.digitalsignature.PDSignature;
import org.apache.pdfbox.pdmodel.interactive.form.PDSignatureField;

/**
 * Varian "berkas 5" (T-028): widget tanda tangan invisible tidak dipasang di /Annots halaman, supaya revisi tanda
 * tangan berikutnya tidak menulis ulang objek halaman. Validator yang menganggap setiap objek lama yang ditulis ulang
 * sebagai perubahan (Netrust) lalu tidak menandai tanda tangan sebelumnya "Altered after signing". Field tetap ada di
 * AcroForm /Fields, jadi tanda tangan tetap ditemukan dan diverifikasi; konsekuensinya, Adobe tidak menampilkannya di
 * panel Signatures.
 *
 * <p>Pemakaian: {@link #snapshot(PDDocument)} sebelum {@code addSignature}, lalu
 * {@link #lepasWidgetDariHalaman(PDDocument, PDSignature, Snapshot)} sesudahnya dan sebelum penyimpanan inkremental.
 */
public final class WidgetHalaman {

    private WidgetHalaman() {
    }

    /** Status "perlu ditulis ulang" tiap halaman dan /Annots-nya sebelum tanda tangan ditambahkan. */
    public record Snapshot(List<COSDictionary> pages, List<Boolean> pageUpdated, List<COSArray> annots,
            List<Boolean> annotsUpdated) {
    }

    public static Snapshot snapshot(PDDocument document) {
        List<COSDictionary> pages = new ArrayList<>();
        List<Boolean> pageUpdated = new ArrayList<>();
        List<COSArray> annots = new ArrayList<>();
        List<Boolean> annotsUpdated = new ArrayList<>();
        for (PDPage page : document.getPages()) {
            COSDictionary dict = page.getCOSObject();
            COSArray array = dict.getCOSArray(COSName.ANNOTS);
            pages.add(dict);
            pageUpdated.add(dict.isNeedToBeUpdated());
            annots.add(array);
            annotsUpdated.add(array != null && array.isNeedToBeUpdated());
        }
        return new Snapshot(pages, pageUpdated, annots, annotsUpdated);
    }

    /**
     * Melepas widget field yang nilainya {@code signature} dari /Annots setiap halaman (kunci /Annots dihapus bila
     * jadi kosong dan sebelumnya tidak ada), menghapus /P widget, lalu mengembalikan status pembaruan halaman seperti
     * {@code before} sehingga objek halaman tidak ikut ditulis di revisi baru.
     */
    public static void lepasWidgetDariHalaman(PDDocument document, PDSignature signature, Snapshot before) {
        List<COSDictionary> widgets = new ArrayList<>();
        for (PDSignatureField field : document.getSignatureFields()) {
            if (field.getCOSObject().getDictionaryObject(COSName.V) == signature.getCOSObject()) {
                for (PDAnnotationWidget widget : field.getWidgets()) {
                    widgets.add(widget.getCOSObject());
                }
            }
        }
        if (widgets.isEmpty()) {
            throw new IllegalStateException("Field tanda tangan baru tidak ditemukan di AcroForm");
        }
        for (PDPage page : document.getPages()) {
            COSDictionary dict = page.getCOSObject();
            COSArray annots = dict.getCOSArray(COSName.ANNOTS);
            if (annots == null) {
                continue;
            }
            for (int i = annots.size() - 1; i >= 0; i--) {
                if (widgets.contains(annots.getObject(i))) {
                    annots.remove(i);
                }
            }
            int index = indexOf(before.pages(), dict);
            if (annots.size() == 0 && (index < 0 || before.annots().get(index) == null)) {
                dict.removeItem(COSName.ANNOTS);
            }
            if (index >= 0) {
                dict.setNeedToBeUpdated(before.pageUpdated().get(index));
                annots.setNeedToBeUpdated(before.annotsUpdated().get(index));
            }
        }
        for (COSDictionary widget : widgets) {
            widget.removeItem(COSName.P);
        }
    }

    private static int indexOf(List<COSDictionary> pages, COSDictionary dict) {
        for (int i = 0; i < pages.size(); i++) {
            if (pages.get(i) == dict) {
                return i;
            }
        }
        return -1;
    }
}
