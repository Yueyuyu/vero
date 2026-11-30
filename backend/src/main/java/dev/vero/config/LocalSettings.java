package dev.vero.config;

import dev.vero.util.OsUtils;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
public class LocalSettings {
  private final Path dataDir;
  private final String token;
  private final Set<String> origins;

  public LocalSettings(Environment env) throws IOException {
    String home = System.getProperty("user.home");
    String fallback;
    if (OsUtils.isWindows()) {
      fallback = env.getProperty("LOCALAPPDATA", Path.of(home, "AppData", "Local").toString());
    } else if (OsUtils.isMac()) {
      fallback = Path.of(home, "Library", "Application Support").toString();
    } else {
      fallback = env.getProperty("XDG_DATA_HOME", Path.of(home, ".local", "share").toString());
    }
    this.dataDir =
        Path.of(env.getProperty("VERO_DATA_DIR", Path.of(fallback, "Vero").toString()))
            .toAbsolutePath()
            .normalize();
    Files.createDirectories(this.dataDir.resolve("worktrees"));

    String supplied = env.getProperty("VERO_TOKEN", "");
    byte[] random = new byte[32];
    new SecureRandom().nextBytes(random);
    this.token =
        supplied.isBlank()
            ? Base64.getUrlEncoder().withoutPadding().encodeToString(random)
            : supplied;

    this.origins =
        new HashSet<>(
            List.of(
                "http://127.0.0.1:5173",
                "http://localhost:5173",
                "tauri://localhost",
                "http://tauri.localhost",
                "https://tauri.localhost"));
    String configured = env.getProperty("VERO_ORIGINS", "");
    for (String origin : configured.split(",")) {
      if (!origin.isBlank()) {
        this.origins.add(origin.trim());
      }
    }
  }

  public Path dataDir() {
    return dataDir;
  }

  public String token() {
    return token;
  }

  public Set<String> origins() {
    return origins;
  }
}
