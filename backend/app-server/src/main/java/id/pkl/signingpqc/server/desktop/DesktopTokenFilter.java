package id.pkl.signingpqc.server.desktop;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Mode desktop (KF-39): bila {@code signingpqc.desktop.token} diisi, setiap permintaan (bukan hanya {@code /api/**}) wajib membawa
 * header {@value #HEADER} dengan token yang sama. Token dibuat acak oleh Electron setiap kali aplikasi dibuka dan
 * hanya dipasang oleh proses utama Electron, sehingga program lain atau halaman web di komputer yang sama tidak bisa
 * memakai REST lokal ini. Bila token kosong (mode web lokal), filter tidak melakukan apa pun.
 */
@Component
public class DesktopTokenFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-SigningPQC-Desktop";

    private final byte[] token;

    public DesktopTokenFilter(@Value("${signingpqc.desktop.token:}") String token) {
        this.token = token == null || token.isBlank() ? null : token.strip().getBytes(StandardCharsets.UTF_8);
    }

    public boolean active() {
        return token != null;
    }

    /**
     * Saat token aktif, semua permintaan diperiksa (gagal tertutup). Pengecualian berdasarkan alamat mentah tidak aman:
     * Spring menormalkan alamat (parameter jalur {@code ;x}, karakter ter-encode, garis miring ganda) sebelum mencocokkan
     * rute, sehingga {@code /api;x/health} lolos pemeriksaan {@code startsWith("/api/")} tetapi tetap sampai ke API.
     * Backend desktop hanya melayani API; frontend disajikan Electron lewat {@code app://}.
     */
    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return token == null;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String given = request.getHeader(HEADER);
        byte[] givenBytes = given == null ? new byte[0] : given.getBytes(StandardCharsets.UTF_8);
        if (MessageDigest.isEqual(token, givenBytes)) {
            chain.doFilter(request, response);
            return;
        }
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("{\"error\":\"Akses hanya dari aplikasi desktop SigningPQC\"}");
    }
}
