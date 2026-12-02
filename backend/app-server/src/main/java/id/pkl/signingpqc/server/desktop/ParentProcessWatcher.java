package id.pkl.signingpqc.server.desktop;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.stereotype.Component;

/**
 * Mode desktop (KF-39): bila {@code signingpqc.desktop.parent-pid} diisi, backend berhenti sendiri saat proses
 * Electron itu berakhir. Ini menjaga agar backend tidak tertinggal berjalan bila Electron ditutup paksa atau macet,
 * karena dalam keadaan itu Electron tidak sempat menghentikan backend.
 */
@Component
public class ParentProcessWatcher {

    private static final Logger LOG = LoggerFactory.getLogger(ParentProcessWatcher.class);

    public ParentProcessWatcher(@Value("${signingpqc.desktop.parent-pid:0}") long parentPid,
            ConfigurableApplicationContext context) {
        if (parentPid <= 0) {
            return;
        }
        var parent = ProcessHandle.of(parentPid);
        if (parent.isEmpty() || !parent.get().isAlive()) {
            throw new IllegalStateException("Proses induk " + parentPid + " tidak ditemukan, backend tidak dijalankan");
        }
        LOG.info("Mode desktop: backend berhenti saat proses induk {} berakhir", parentPid);
        parent.get().onExit().thenRun(() -> {
            LOG.info("Proses induk {} berakhir, backend berhenti", parentPid);
            stop(context);
        });
    }

    private static void stop(ConfigurableApplicationContext context) {
        Thread stopper = new Thread(() -> System.exit(SpringApplication.exit(context, () -> 0)), "desktop-stop");
        stopper.setDaemon(false);
        stopper.start();
    }
}
