package id.pkl.signingpqc.pki;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.security.GeneralSecurityException;
import java.util.Calendar;
import java.util.List;
import java.util.Map;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSArray;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.interactive.digitalsignature.ExternalSigningSupport;
import org.apache.pdfbox.pdmodel.interactive.digitalsignature.PDSignature;
import org.apache.pdfbox.pdmodel.interactive.digitalsignature.SignatureOptions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import id.pkl.signingpqc.core.CadesSignatureBuilder;
import id.pkl.signingpqc.core.DocMdp;
import id.pkl.signingpqc.core.PadesSigner;
import id.pkl.signingpqc.core.PdfSignatureVerifier;
import id.pkl.signingpqc.core.SamplePdf;
import id.pkl.signingpqc.core.SignatureDetails;
import id.pkl.signingpqc.core.SigningCredential;
import id.pkl.signingpqc.core.ltv.DssReader;
import id.pkl.signingpqc.core.ltv.DssWriter;
import id.pkl.signingpqc.core.ltv.LtvService;
import id.pkl.signingpqc.core.ltv.ValidationData;

/**
 * T-025: menandatangani PDF yang sudah ditandatangani pihak lain (penerbit di luar PKI uji). "CA Luar Uji" dibuat
 * sendiri sebagai pengganti CA sungguhan; tidak ada data BSrE di repositori.
 */
class TandaTanganBersamaTest {

    private static SigningCredential foreign;

    @BeforeAll
    static void setUp() throws Exception {
        TestPkiFactory factory = new TestPkiFactory();
        CaHierarchy luar = factory.createHierarchy(PkiFamily.RSA, "CA Luar Uji");
        foreign = factory.issueSigner(luar.intermediate(),
                new SignerIdentity("Rekan Luar Uji", "Pejabat Luar", "Bagian Luar", "Instansi Luar Uji"));
    }

    private static TestPkiRevocationSource source() throws Exception {
        return new TestPkiRevocationSource(LtvFixtures.cas(), LtvFixtures.factory(), LtvFixtures.at(LtvFixtures.T0));
    }

    private static byte[] signedByForeigner() throws Exception {
        return new PadesSigner().signInvisible(SamplePdf.create("Surat Bersama", "Ditandatangani dua pihak."),
                foreign, SignatureDetails.of("Rekan Luar Uji", "Paraf"));
    }

    private static List<String> keys(byte[] pdf) throws Exception {
        try (PDDocument document = Loader.loadPDF(pdf)) {
            List<String> keys = new java.util.ArrayList<>();
            for (PDSignature signature : document.getSignatureDictionaries()) {
                keys.add(DssWriter.vriKey(signature, pdf));
            }
            return keys;
        }
    }

    @Test
    void dataValidasiHanyaUntukTandaTanganPkiUjiDanTandaTanganLuarTetapUtuh() throws Exception {
        byte[] both = LtvFixtures.hybridBt(signedByForeigner());
        byte[] lt = LtvService.addValidationData(both, source());

        List<String> keys = keys(lt);
        assertEquals(3, keys.size());
        Map<String, ValidationData> vri = DssReader.readVri(lt);
        assertFalse(vri.containsKey(keys.get(0)), "tanda tangan penerbit luar tidak diberi VRI");
        assertTrue(vri.containsKey(keys.get(1)) && vri.containsKey(keys.get(2)), "RSA dan ML-DSA PKI uji punya VRI");
        var reports = new PdfSignatureVerifier().verify(lt);
        assertEquals(3, reports.size());
        assertTrue(reports.stream().allMatch(r -> r.valid()), "ketiga tanda tangan tetap utuh secara kriptografis");
    }

    @Test
    void dokumenTanpaTandaTanganPkiUjiDitolak() throws Exception {
        GeneralSecurityException e = assertThrows(GeneralSecurityException.class,
                () -> LtvService.addValidationData(signedByForeigner(), source()));
        assertTrue(e.getMessage().contains("PKI uji"), e.getMessage());
    }

    @Test
    void dokumenTersertifikasiTanpaPerubahanTidakBisaDitandatangani() throws Exception {
        byte[] certified = certify(SamplePdf.create("Surat Terkunci", "Sertifikasi P=1."), 1);
        assertEquals(1, DocMdp.permission(certified));
        GeneralSecurityException e = assertThrows(GeneralSecurityException.class,
                () -> LtvFixtures.hybridBt(certified));
        assertTrue(e.getMessage().contains("dikunci"), e.getMessage());
    }

    @Test
    void dokumenTersertifikasiIzinkanTandaTanganBisaDitandatangani() throws Exception {
        byte[] certified = certify(SamplePdf.create("Surat Sertifikasi", "Sertifikasi P=2."), 2);
        assertEquals(2, DocMdp.permission(certified));
        byte[] lt = LtvService.addValidationData(LtvFixtures.hybridBt(certified), source());
        assertEquals(3, new PdfSignatureVerifier().verify(lt).size());
    }

    @Test
    void dokumenTanpaSertifikasiTidakPunyaBatasan() throws Exception {
        assertEquals(0, DocMdp.permission(SamplePdf.create("Surat", "Biasa.")));
        assertEquals(0, DocMdp.permission(signedByForeigner()));
    }

    /** Tanda tangan sertifikasi (DocMDP) oleh penerbit luar, seperti contoh SigUtils dari Apache PDFBox. */
    private static byte[] certify(byte[] pdf, int permission) throws Exception {
        try (PDDocument document = Loader.loadPDF(pdf);
                SignatureOptions options = new SignatureOptions();
                ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDSignature signature = new PDSignature();
            signature.setFilter(PDSignature.FILTER_ADOBE_PPKLITE);
            signature.setSubFilter(PDSignature.SUBFILTER_ETSI_CADES_DETACHED);
            signature.setName("Rekan Luar Uji");
            signature.setSignDate(Calendar.getInstance());

            COSDictionary params = new COSDictionary();
            params.setItem(COSName.TYPE, COSName.getPDFName("TransformParams"));
            params.setInt(COSName.P, permission);
            params.setName(COSName.V, "1.2");
            COSDictionary reference = new COSDictionary();
            reference.setItem(COSName.TYPE, COSName.getPDFName("SigRef"));
            reference.setItem(COSName.getPDFName("TransformMethod"), COSName.DOCMDP);
            reference.setItem(COSName.getPDFName("DigestMethod"), COSName.getPDFName("SHA256"));
            reference.setItem(COSName.getPDFName("TransformParams"), params);
            COSArray references = new COSArray();
            references.add(reference);
            signature.getCOSObject().setItem(COSName.getPDFName("Reference"), references);
            COSDictionary perms = new COSDictionary();
            perms.setItem(COSName.DOCMDP, signature);
            document.getDocumentCatalog().getCOSObject().setItem(COSName.PERMS, perms);

            options.setPreferredSignatureSize(16 * 1024);
            document.addSignature(signature, options);
            ExternalSigningSupport external = document.saveIncrementalForExternalSigning(out);
            byte[] content;
            try (InputStream in = external.getContent()) {
                content = in.readAllBytes();
            }
            external.setSignature(new CadesSignatureBuilder().sign(content, foreign));
            return out.toByteArray();
        }
    }
}
