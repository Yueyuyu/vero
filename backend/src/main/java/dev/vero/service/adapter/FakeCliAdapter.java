package dev.vero.service.adapter;

import dev.vero.config.LocalSettings;
import dev.vero.service.ToolService;
import dev.vero.util.OsUtils;
import dev.vero.util.ProcessRunner;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

@Component
@Profile({"mock", "test"})
public class FakeCliAdapter implements ToolAdapter {
  private final ProcessRunner runner;
  private final Path source;

  public FakeCliAdapter(ProcessRunner runner, LocalSettings settings) throws IOException {
    this.runner = runner;
    this.source = settings.dataDir().resolve("FixtureCli.java");
    try (var stream = getClass().getResourceAsStream("/fixture/FixtureCli.java")) {
      Files.copy(Objects.requireNonNull(stream), source, StandardCopyOption.REPLACE_EXISTING);
    }
  }

  @Override
  public String id() {
    return "fixture";
  }

  @Override
  public Outcome invoke(
      Path cwd,
      String stage,
      String prompt,
      AtomicBoolean cancel,
      BiConsumer<String, String> output) {
    var cmd =
        List.of(
            Path.of(
                    System.getProperty("java.home"),
                    "bin",
                    OsUtils.isWindows() ? "java.exe" : "java")
                .toString(),
            source.toString(),
            stage,
            prompt.contains("[wait]") ? "wait" : "go");
    var terminal = new ToolService.Terminal(true);
    var result =
        runner.run(
            cmd,
            cwd,
            Map.of(),
            "",
            Duration.ofSeconds(100),
            cancel,
            (kind, s) -> {
              output.accept(kind, s);
              if ("stdout".equals(kind)) {
                terminal.accept(s);
              }
            });
    return new Outcome(
        result.code() == 0 && "exit".equals(result.reason()) && terminal.success,
        result.reason(),
        result.code(),
        terminal.answer);
  }
}
