package id.pkl.signingpqc.core.ltv;

import java.security.GeneralSecurityException;

/**
 * Penerbit sertifikat tidak dikenal oleh {@link RevocationSource}, misalnya tanda tangan pihak lain yang sudah ada di
 * dokumen sebelum aplikasi menandatanganinya. Tanda tangan seperti itu dibiarkan tanpa data validasi.
 */
public class UnknownIssuerException extends GeneralSecurityException {

    public UnknownIssuerException(String message) {
        super(message);
    }
}
