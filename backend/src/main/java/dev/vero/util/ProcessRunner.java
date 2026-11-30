package dev.vero.util;

import dev.vero.config.ProblemException;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;
import org.springframework.stereotype.Component;

@Component
public class ProcessRunner {
  public record Result(int code, String reason) {}

  public Result run(
      List<String> argv,
      Path cwd,
      Map<String, String> env,
      String input,
      Duration limit,
      AtomicBoolean cancel,
      BiConsumer<String, String> line) {
    List<String> command = new ArrayList<>();
    boolean unix = !OsUtils.isWindows();
    if (unix) {
      if (Files.isExecutable(Path.of("/usr/bin/setsid"))) {
        command.add("/usr/bin/setsid");
      } else {
        command.addAll(
            List.of(
                "/usr/bin/perl",
                "-MPOSIX",
                "-e",
                "POSIX::setsid() >= 0 or die 'setsid'; exec {$ARGV[0]} @ARGV or die 'exec';",
                "--"));
      }
    }
    command.addAll(argv);

    Process proc = null;
    var readers = Executors.newVirtualThreadPerTaskExecutor();
    try {
      if (cancel.get()) {
        return new Result(-1, "cancelled");
      }
      var builder = new ProcessBuilder(command).directory(cwd.toFile());
      builder.environment().remove("VERO_TOKEN");
      builder.environment().putAll(env);
      proc = builder.start();
      final Process child = proc;
      Set<ProcessHandle> known = new HashSet<>();
      var stdout = readers.submit(() -> pump(child.getInputStream(), "stdout", line));
      var stderr = readers.submit(() -> pump(child.getErrorStream(), "stderr", line));
      var writer =
          readers.submit(
              () -> {
                try (var stream = child.getOutputStream()) {
                  stream.write(input.getBytes(StandardCharsets.UTF_8));
                } catch (IOException ignored) {
                }
              });

      long deadline = System.nanoTime() + limit.toNanos();
      String reason = "exit";
      while (true) {
        known.addAll(proc.descendants().toList());
        if (cancel.get() || System.nanoTime() >= deadline) {
          reason = cancel.get() ? "cancelled" : "timeout";
          terminate(proc, known, unix);
          break;
        }
        if (!proc.isAlive() && stdout.isDone() && stderr.isDone()) {
          break;
        }
        Thread.sleep(35);
      }
      if (unix && signalGroup(proc.pid(), "0")) {
        terminate(proc, known, true);
      }
      if (known.stream().anyMatch(ProcessHandle::isAlive)) {
        terminate(proc, known, false);
      }
      stdout.get(5, TimeUnit.SECONDS);
      stderr.get(5, TimeUnit.SECONDS);
      writer.get(5, TimeUnit.SECONDS);
      return new Result(proc.exitValue(), reason);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new ProblemException(409, "Process interrupted");
    } catch (IOException | ExecutionException | TimeoutException e) {
      throw new ProblemException(409, "Process failed: " + e.getMessage());
    } finally {
      if (proc != null && proc.isAlive()) {
        proc.descendants().forEach(ProcessHandle::destroyForcibly);
        proc.destroyForcibly();
        try {
          proc.getInputStream().close();
          proc.getErrorStream().close();
          proc.getOutputStream().close();
        } catch (IOException ignored) {
        }
      }
      readers.shutdownNow();
    }
  }

  private static void pump(InputStream stream, String kind, BiConsumer<String, String> line) {
    try (var in = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
      String s;
      while ((s = in.readLine()) != null) {
        line.accept(kind, s);
      }
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static boolean signalGroup(long pid, String signal)
      throws IOException, InterruptedException {
    Process kill =
        new ProcessBuilder("/bin/kill", "-" + signal, "--", "-" + pid)
            .redirectErrorStream(true)
            .start();
    kill.getInputStream().readAllBytes();
    return kill.waitFor() == 0;
  }

  private void terminate(Process proc, Set<ProcessHandle> seen, boolean unix)
      throws IOException, InterruptedException {
    seen.addAll(proc.descendants().toList());
    if (unix) {
      signalGroup(proc.pid(), "INT");
    } else {
      proc.destroy();
    }
    for (int n = 0; n < 30; n++) {
      seen.addAll(proc.descendants().toList());
      if (!proc.isAlive()
          && seen.stream().noneMatch(ProcessHandle::isAlive)
          && (!unix || !signalGroup(proc.pid(), "0"))) {
        return;
      }
      if (n == 12) {
        if (unix) {
          signalGroup(proc.pid(), "TERM");
        }
        seen.forEach(ProcessHandle::destroy);
        proc.destroy();
      }
      Thread.sleep(100);
    }
    if (unix) {
      signalGroup(proc.pid(), "KILL");
    }
    seen.forEach(ProcessHandle::destroyForcibly);
    proc.destroyForcibly();
    proc.waitFor(3, TimeUnit.SECONDS);
    for (int i = 0; i < 30; i++) {
      if (!proc.isAlive()
          && seen.stream().noneMatch(ProcessHandle::isAlive)
          && (!unix || !signalGroup(proc.pid(), "0"))) {
        return;
      }
      Thread.sleep(100);
    }
    throw new ProblemException(409, "Process tree did not exit");
  }
}
