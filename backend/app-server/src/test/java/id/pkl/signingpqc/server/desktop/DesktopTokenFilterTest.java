package id.pkl.signingpqc.server.desktop;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** Mode desktop: REST lokal hanya menjawab permintaan yang membawa token acak dari Electron. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class DesktopTokenFilterTest {

    private static final String TOKEN = "token-uji-desktop-0123456789abcdef";

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) throws Exception {
        Path dataDir = Files.createTempDirectory("signingpqc-desktop-");
        registry.add("signingpqc.data-dir", dataDir::toString);
        registry.add("signingpqc.pki.auto-setup", () -> "false");
        registry.add("signingpqc.desktop.token", () -> TOKEN);
        // Induk proses uji (Maven yang menjalankan surefire) tetap hidup selama uji berjalan.
        long parent = ProcessHandle.current().parent().orElseThrow().pid();
        registry.add("signingpqc.desktop.parent-pid", () -> String.valueOf(parent));
    }

    @LocalServerPort
    int port;

    private final HttpClient http = HttpClient.newHttpClient();

    private HttpResponse<String> get(String path, String token) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path));
        if (token != null) {
            request.header(DesktopTokenFilter.HEADER, token);
        }
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void tanpaTokenDitolak() throws Exception {
        HttpResponse<String> response = get("/api/health", null);
        assertEquals(403, response.statusCode());
        assertTrue(response.body().contains("aplikasi desktop"), response.body());
    }

    @Test
    void tokenSalahDitolak() throws Exception {
        assertEquals(403, get("/api/health", TOKEN + "x").statusCode());
        assertEquals(403, get("/api/pki", "salah").statusCode());
    }

    @Test
    void tokenBenarDiterima() throws Exception {
        HttpResponse<String> response = get("/api/health", TOKEN);
        assertEquals(200, response.statusCode(), response.body());
        assertTrue(response.body().contains("\"status\":\"ok\""), response.body());
    }

    /**
     * Alamat yang dinormalkan Spring menjadi /api/... (parameter jalur, karakter ter-encode, garis miring ganda, huruf
     * besar) dan alamat di luar /api tetap wajib membawa token: filter menutup semua permintaan saat token aktif.
     */
    @Test
    void alamatTerselubungTanpaTokenDitolak() throws Exception {
        for (String path : java.util.List.of("/api;x/health", "/%61pi/health", "/api/%68ealth", "//api/health",
                "/api/./health", "/API/health", "/", "/index.html", "/error")) {
            HttpResponse<String> response = get(path, null);
            assertEquals(403, response.statusCode(), path + " -> " + response.statusCode() + " " + response.body());
        }
    }

    @Test
    void tanpaTokenDesktopFilterTidakAktif() {
        assertTrue(!new DesktopTokenFilter("").active());
        assertTrue(!new DesktopTokenFilter(null).active());
        assertTrue(new DesktopTokenFilter(TOKEN).active());
    }
}
