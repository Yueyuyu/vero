package dev.vero.service;

import static dev.vero.util.JsonUtils.MAPPER;
import static dev.vero.util.JsonUtils.now;
import static dev.vero.util.ValidationUtils.choice;
import static dev.vero.util.ValidationUtils.str;

import dev.vero.config.LocalSettings;
import dev.vero.config.ProblemException;
import dev.vero.repository.SqliteStore;
import dev.vero.service.adapter.ToolAdapter;
import dev.vero.util.OsUtils;
import dev.vero.util.ProcessRunner;
import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;

@Service
public class ToolService {
  private final ProcessRunner runner;
  private final LocalSettings settings;
  private final SqliteStore db;
  private final Map<String, ToolAdapter> adapters = new LinkedHashMap<>();

  public ToolService(
      ProcessRunner runner,
      LocalSettings settings,
      SqliteStore db,
      List<ToolAdapter> extraAdapters) {
    this.runner = runner;
    this.settings = settings;
    this.db = db;
    for (String name : List.of("codex", "agy")) {
      adapters.put(name, new LocalCliAdapter(name));
    }
    for (var adapter : extraAdapters) {
      adapters.put(adapter.id(), adapter);
    }
  }

  public ToolAdapter adapter(String id) {
    var adapter = adapters.get(id);
    if (adapter == null) {
      throw new ProblemException(400, "Unknown tool");
    }
    return adapter;
  }

  public List<String> ids() {
    return List.copyOf(adapters.keySet());
  }

  public Map<String, Object> summary(int mode) {
    return Map.of(
        "tools",
        mode == 0 ? ids() : List.of(),
        "dataDir",
        mode == 0 ? settings.dataDir().toString() : "Demo",
        "probes",
        mode == 0 ? db.list("select * from tool_probes order by tool") : List.of(),
        "configs",
        mode == 0 ? List.of(config("codex"), config("agy")) : List.of());
  }

  public Map<String, Object> config(String id) {
    var rows = db.list("select * from tool_settings where tool=?", id);
    return rows.isEmpty()
        ? Map.of("tool", id, "executable", "", "proxy", "", "noProxy", "")
        : rows.getFirst();
  }

  public void configure(String tool, String executable, String proxy, String noProxy) {
    choice(tool, "codex", "agy");
    if (!proxy.isBlank()) {
      try {
        var uri = URI.create(proxy);
        if (!Set.of("http", "https", "socks5").contains(uri.getScheme())
            || uri.getHost() == null
            || uri.getUserInfo() != null) {
          throw new IllegalArgumentException();
        }
      } catch (IllegalArgumentException e) {
        throw new ProblemException(400, "Use a proxy URL without credentials");
      }
    }
    if (!executable.isBlank() && !Path.of(executable).isAbsolute()) {
      throw new ProblemException(400, "Executable path must be absolute");
    }
    db.exec(
        "insert into tool_settings values(?,?,?,?) on conflict(tool) do update set"
            + " executable=excluded.executable,proxy=excluded.proxy,no_proxy=excluded.no_proxy",
        tool,
        executable,
        proxy,
        noProxy);
  }

  private Path resolveExecutable(String name, Map<String, Object> cfg) {
    String explicit = str(cfg, "executable");
    if (!explicit.isBlank()) {
      return Files.isExecutable(Path.of(explicit)) ? Path.of(explicit) : null;
    }
    var dirs =
        new ArrayList<>(
            Arrays.asList(
                System.getenv()
                    .getOrDefault("PATH", "")
                    .split(Pattern.quote(File.pathSeparator))));
    dirs.add(Path.of(System.getProperty("user.home"), ".local", "bin").toString());
    dirs.add("/opt/homebrew/bin");
    dirs.add("/usr/local/bin");
    for (String dir : dirs) {
      if (!dir.isBlank()) {
        for (String suffix : OsUtils.isWindows() ? List.of(".exe", ".cmd", "") : List.of("")) {
          Path p = Path.of(dir, name + suffix);
          if (Files.isRegularFile(p) && Files.isExecutable(p)) {
            return p.toAbsolutePath();
          }
        }
      }
    }
    return null;
  }

  private Map<String, String> buildEnvironment(Map<String, Object> cfg) {
    Map<String, String> env = new HashMap<>();
    String proxy = str(cfg, "proxy");
    if (!proxy.isBlank()) {
      for (String key : List.of("HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy")) {
        env.put(key, proxy);
      }
    }
    var bypass = new LinkedHashSet<String>();
    for (String list :
        List.of(
            System.getenv().getOrDefault("NO_PROXY", ""),
            System.getenv().getOrDefault("no_proxy", ""),
            str(cfg, "noProxy"),
            "127.0.0.1,localhost,::1")) {
      for (String item : list.split(",")) {
        if (!item.isBlank()) {
          bypass.add(item.trim());
        }
      }
    }
    env.put("NO_PROXY", String.join(",", bypass));
    env.put("no_proxy", String.join(",", bypass));
    return env;
  }

  private List<String> buildCommand(Path path, List<String> args) {
    if (OsUtils.isWindows() && path.toString().toLowerCase(Locale.ROOT).endsWith(".cmd")) {
      Path entry = path.getParent().resolve("node_modules/@openai/codex/bin/codex.js");
      if (!path.getFileName().toString().equalsIgnoreCase("codex.cmd")
          || !Files.isRegularFile(entry)) {
        throw new ProblemException(400, "Select a native executable for this tool");
      }
      var argv = new ArrayList<>(List.of("node", entry.toString()));
      argv.addAll(args);
      return argv;
    }
    var argv = new ArrayList<>(List.of(path.toString()));
    argv.addAll(args);
    return argv;
  }

  public Map<String, Object> probe(String name) {
    choice(name, "codex", "agy");
    int level = 0;
    String version = "";
    String message = "Executable not found";
    Path dir = null;
    try {
      dir = Files.createTempDirectory(settings.dataDir(), "probe-");
      var cfg = config(name);
      Path exe = resolveExecutable(name, cfg);
      if (exe != null) {
        level = 1;
        StringBuilder info = new StringBuilder();
        var ver =
            runner.run(
                buildCommand(exe, List.of("--version")),
                dir,
                buildEnvironment(cfg),
                "",
                Duration.ofSeconds(12),
                new AtomicBoolean(),
                (k, s) -> {
                  if ("stdout".equals(k)) {
                    info.append(s);
                  }
                });
        version = info.toString();

        StringBuilder help = new StringBuilder();
        var args = "codex".equals(name) ? List.of("exec", "--help") : List.of("--help");
        var res =
            runner.run(
                buildCommand(exe, args),
                dir,
                buildEnvironment(cfg),
                "",
                Duration.ofSeconds(12),
                new AtomicBoolean(),
                (k, s) -> {
                  synchronized (help) {
                    help.append(s).append('\n');
                  }
                });
        var flags =
            "codex".equals(name)
                ? List.of("--json", "--ephemeral", "--sandbox", "--skip-git-repo-check")
                : List.of("--print-timeout", "--output-format", "--sandbox", "--mode");
        message = "Required parameters unavailable";
        if (ver.code() == 0
            && res.code() == 0
            && flags.stream().allMatch(f -> help.indexOf(f) >= 0)) {
          level = 2;
          var result =
              adapter(name)
                  .invoke(
                      dir,
                      "probe",
                      "Reply with exactly VERO_PROBE_OK. Do not use tools or read files.",
                      new AtomicBoolean(),
                      (k, s) -> {});
          message = result.reason();
          if (result.success() && "VERO_PROBE_OK".equals(result.answer().strip())) {
            level = 3;
            message = "VERO_PROBE_OK";
          }
        }
      }
    } catch (Exception e) {
      message = Objects.toString(e.getMessage(), "Probe failed");
    } finally {
      if (dir != null) {
        try (var files = Files.walk(dir)) {
          for (Path p : files.sorted(Comparator.reverseOrder()).toList()) {
            Files.deleteIfExists(p);
          }
        } catch (IOException ignored) {
        }
      }
    }
    db.exec(
        "insert into tool_probes values(?,?,?,?,?) on conflict(tool) do update set"
            + " level=excluded.level,version=excluded.version,message=excluded.message,checked_at=excluded.checked_at",
        name,
        level,
        version,
        message.replace(settings.token(), "[redacted]"),
        now());
    return db.one("select * from tool_probes where tool=?", name);
  }

  public Map<String, Object> workflowCheck() {
    Path script = Path.of(System.getProperty("user.home"), ".agents", "sync.sh");
    if (OsUtils.isWindows() || !Files.isRegularFile(script)) {
      return Map.of("available", false, "message", "本机没有可运行的个人工作流检查脚本");
    }
    var report = new StringBuffer();
    var result =
        runner.run(
            List.of("/bin/bash", script.toString(), "--check"),
            settings.dataDir(),
            Map.of(),
            "",
            Duration.ofSeconds(45),
            new AtomicBoolean(),
            (k, line) -> {
              if (report.length() < 16000) {
                report.append(line.replace(settings.token(), "[redacted]")).append('\n');
              }
            });
    return Map.of(
        "available",
        true,
        "exitCode",
        result.code(),
        "message",
        report.isEmpty() ? result.reason() : report.toString());
  }

  private final class LocalCliAdapter implements ToolAdapter {
    private final String name;

    private LocalCliAdapter(String name) {
      this.name = name;
    }

    @Override
    public String id() {
      return name;
    }

    @Override
    public Outcome invoke(
        Path cwd,
        String stage,
        String prompt,
        AtomicBoolean cancel,
        BiConsumer<String, String> out) {
      var cfg = config(name);
      Path exe = resolveExecutable(name, cfg);
      if (exe == null) {
        return new Outcome(false, "Executable not found", -1, "");
      }
      boolean readOnly = "plan".equals(stage) || "probe".equals(stage);
      boolean codex = "codex".equals(name);
      int timeout = "probe".equals(stage) ? 65 : 900;
      Path log = null;
      try {
        List<String> args;
        if (codex) {
          args =
              List.of(
                  "-a",
                  "never",
                  "exec",
                  "--sandbox",
                  readOnly ? "read-only" : "workspace-write",
                  "--skip-git-repo-check",
                  "--ephemeral",
                  "--json",
                  "-");
        } else {
          log = Files.createTempFile(settings.dataDir(), "agy-", ".log");
          args =
              List.of(
                  "--mode",
                  readOnly ? "plan" : "accept-edits",
                  "--sandbox",
                  "--disable-slash-commands",
                  "--output-format",
                  "stream-json",
                  "--print-timeout",
                  timeout + "s",
                  "--log-file",
                  log.toString(),
                  "--print",
                  prompt);
        }
        var events = new Terminal(codex);
        var result =
            runner.run(
                buildCommand(exe, args),
                cwd,
                buildEnvironment(cfg),
                codex ? prompt + "\n" : "",
                Duration.ofSeconds(timeout),
                cancel,
                (kind, line) -> {
                  String clean = line.replace(settings.token(), "[redacted]");
                  out.accept(kind, clean);
                  if ("stdout".equals(kind)) {
                    events.accept(clean);
                  }
                });
        boolean ok = "exit".equals(result.reason()) && result.code() == 0 && events.success;
        String reason =
            !"exit".equals(result.reason())
                ? result.reason()
                : events.reason.isBlank() ? "Missing successful terminal event" : events.reason;
        return new Outcome(ok, ok ? "success" : reason, result.code(), events.answer);
      } catch (IOException e) {
        return new Outcome(false, "CLI log unavailable", -1, "");
      } finally {
        if (log != null) {
          try {
            Files.deleteIfExists(log);
          } catch (IOException ignored) {
          }
        }
      }
    }
  }

  public static class Terminal {
    private final boolean codex;
    public boolean success;
    public String reason = "";
    public String answer = "";

    public Terminal(boolean codex) {
      this.codex = codex;
    }

    public void accept(String line) {
      try {
        var obj = MAPPER.readTree(line);
        if (codex) {
          String type = obj.path("type").asString("");
          if ("item.completed".equals(type)
              && "agent_message".equals(obj.path("item").path("type").asString(""))) {
            answer = obj.path("item").path("text").asString("");
          }
          if ("turn.completed".equals(type)) {
            success = true;
            reason = "success";
          }
          if ("turn.failed".equals(type)) {
            success = false;
            reason = obj.path("error").path("message").asString("turn.failed");
          }
        } else if ("result".equals(obj.path("event").asString(""))) {
          var result = obj.path("result");
          success = "SUCCESS".equals(result.path("status").asString(""));
          answer = result.path("response").asString("");
          reason =
              result.path("finished_reason").asString(result.path("error").asString("CLI error"));
        }
      } catch (JacksonException ignored) {
        // Non-JSON diagnostics remain visible in the event stream.
      }
    }
  }
}
