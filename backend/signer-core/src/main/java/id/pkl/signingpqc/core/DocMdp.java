package id.pkl.signingpqc.core;

import java.io.IOException;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSArray;
import org.apache.pdfbox.cos.COSBase;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;

/** Izin perubahan dari tanda tangan sertifikasi (DocMDP, ISO 32000-1 12.8.2.2). */
public final class DocMdp {

    /** Pesan bila dokumen tersertifikasi tanpa izin perubahan (/P 1). */
    public static final String LOCKED = "Dokumen ini dikunci oleh penanda tangan sebelumnya (sertifikasi tanpa "
            + "perubahan), sehingga tidak bisa ditandatangani lagi";

    private static final COSName TRANSFORM_METHOD = COSName.getPDFName("TransformMethod");
    private static final COSName TRANSFORM_PARAMS = COSName.getPDFName("TransformParams");
    private static final COSName REFERENCE = COSName.getPDFName("Reference");

    private DocMdp() {
    }

    /** 0 bila dokumen tidak tersertifikasi; selain itu nilai /P (1 tanpa perubahan, 2 isian dan tanda tangan, 3). */
    public static int permission(byte[] pdf) throws IOException {
        try (PDDocument document = Loader.loadPDF(pdf)) {
            return permission(document);
        }
    }

    static int permission(PDDocument document) {
        COSDictionary perms = document.getDocumentCatalog().getCOSObject().getCOSDictionary(COSName.PERMS);
        if (perms == null) {
            return 0;
        }
        COSDictionary signature = perms.getCOSDictionary(COSName.DOCMDP);
        if (signature == null) {
            return 0;
        }
        COSArray references = signature.getCOSArray(REFERENCE);
        if (references != null) {
            for (COSBase item : references) {
                if (item instanceof org.apache.pdfbox.cos.COSObject object) {
                    item = object.getObject();
                }
                if (item instanceof COSDictionary reference
                        && COSName.DOCMDP.equals(reference.getCOSName(TRANSFORM_METHOD))) {
                    COSDictionary params = reference.getCOSDictionary(TRANSFORM_PARAMS);
                    int p = params == null ? 2 : params.getInt(COSName.P, 2);
                    return p >= 1 && p <= 3 ? p : 2;
                }
            }
        }
        // /Perms /DocMDP tanpa Reference yang terbaca: anggap izin bawaan (2).
        return 2;
    }
}
