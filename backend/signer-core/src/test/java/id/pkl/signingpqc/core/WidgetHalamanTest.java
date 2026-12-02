package id.pkl.signingpqc.core;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.regex.Pattern;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSArray;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/** T-028 varian berkas 5: widget tanda tangan invisible tidak dipasang di /Annots halaman. */
class WidgetHalamanTest {

    private static SigningCredential rsa;
    private static SigningCredential mldsa;
    private static byte[] afterRsa;

    @BeforeAll
    static void rsaVisible() throws Exception {
        rsa = SpikeCredentials.selfSigned(SignatureAlgorithm.RSA_3072, "CN=Uji RSA, O=SigningPQC Uji, C=ID");
        mldsa = SpikeCredentials.selfSigned(SignatureAlgorithm.ML_DSA_65, "CN=Uji ML-DSA, O=SigningPQC Uji, C=ID");
        afterRsa = new PadesSigner().signVisible(SamplePdf.create("Surat Uji", "Isi dokumen sintetis."), rsa,
                SignatureDetails.of("Uji", "RSA"), new VisibleSignature(0, 300, 600, 180, 75, List.of()), null);
    }

    @Test
    void mlDsaInvisibleTanpaWidgetDiHalamanDanHalamanTidakDitulisUlang() throws Exception {
        byte[] hybrid = new PadesSigner(false).signInvisible(afterRsa, mldsa, SignatureDetails.of("Uji", "ML-DSA"));

        assertEquals(1, widgetsOnPage(hybrid), "hanya widget RSA visible di /Annots");
        try (PDDocument document = Loader.loadPDF(hybrid)) {
            assertEquals(2, document.getSignatureFields().size(), "field ML-DSA tetap di AcroForm");
            assertFalse(document.getSignatureFields().get(1).getCOSObject().containsKey(COSName.P));
        }
        assertFalse(rewritesObject(afterRsa, hybrid, pageObjectNumber(afterRsa)),
                "revisi ML-DSA tidak boleh menulis ulang objek halaman");

        List<SignatureReport> reports = new PdfSignatureVerifier().verify(hybrid);
        assertEquals(2, reports.size());
        assertTrue(reports.get(0).valid(), reports.get(0).message());
        assertTrue(reports.get(1).valid(), reports.get(1).message());
        assertTrue(reports.get(1).coversWholeDocument());
    }

    @Test
    void bawaanTetapMemasangWidgetDiHalaman() throws Exception {
        byte[] hybrid = new PadesSigner().signInvisible(afterRsa, mldsa, SignatureDetails.of("Uji", "ML-DSA"));

        assertEquals(2, widgetsOnPage(hybrid));
        assertTrue(rewritesObject(afterRsa, hybrid, pageObjectNumber(afterRsa)),
                "struktur standar menulis ulang objek halaman (pembanding agar uji di atas bermakna)");
    }

    @Test
    void halamanTanpaAnnotsTetapTanpaAnnots() throws Exception {
        byte[] pdf = new PadesSigner(false).signInvisible(SamplePdf.create("Polos", "Tanpa anotasi."), mldsa,
                SignatureDetails.of("Uji", "ML-DSA"));
        try (PDDocument document = Loader.loadPDF(pdf)) {
            assertFalse(document.getPage(0).getCOSObject().containsKey(COSName.ANNOTS));
            assertEquals(1, document.getSignatureFields().size());
        }
        assertTrue(new PdfSignatureVerifier().verify(pdf).get(0).valid());
    }

    static int widgetsOnPage(byte[] pdf) throws Exception {
        try (PDDocument document = Loader.loadPDF(pdf)) {
            COSArray annots = document.getPage(0).getCOSObject().getCOSArray(COSName.ANNOTS);
            return annots == null ? 0 : annots.size();
        }
    }

    static long pageObjectNumber(byte[] pdf) throws Exception {
        try (PDDocument document = Loader.loadPDF(pdf)) {
            return document.getPage(0).getCOSObject().getKey().getNumber();
        }
    }

    /** Apakah revisi tambahan ({@code after} di luar {@code before}) memuat objek bernomor {@code number}. */
    static boolean rewritesObject(byte[] before, byte[] after, long number) {
        String increment = new String(after, before.length, after.length - before.length, StandardCharsets.ISO_8859_1);
        return Pattern.compile("(?m)(^|\\s)" + number + " 0 obj").matcher(increment).find();
    }
}
