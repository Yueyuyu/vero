package dev.vero.service;

import static dev.vero.util.JsonUtils.sha256;
import static dev.vero.util.JsonUtils.toJson;
import static dev.vero.util.ValidationUtils.needed;

import dev.vero.config.LocalSettings;
import dev.vero.config.ProblemException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

@Service
public class GitWorktreeService {
  public record FileChange(String path, String status, String fingerprint, String patch) {}

  public record Snapshot(String fingerprint, List<FileChange> files, String diff) {}

  private record CommandResult(int code, String out) {}

  private final LocalSettings settings;

  public GitWorktreeService(LocalSettings settings) {
    this.settings = settings;
  }

  public Path repository(String location) {
    try {
      Path input = Path.of(needed(location, "localPath")).toRealPath();
      Path top = Path.of(git(input, "rev-parse", "--show-toplevel").strip()).toRealPath();
      if (!top.equals(input)) {
        throw new ProblemException(400, "Choose the repository root");
      }
      return top;
    } catch (IOException | InvalidPathException e) {
      throw new ProblemException(400, "Repository directory is unavailable");
    }
  }

  public List<String> branches(Path repo) {
    return git(repo, "for-each-ref", "--format=%(refname:short)", "refs/heads/").lines().toList();
  }

  public String resolve(Path repo, String branch) {
    if (branch == null || branch.startsWith("-") || !branches(repo).contains(branch)) {
      throw new ProblemException(409, "Base branch unavailable: " + branch);
    }
    return git(repo, "rev-parse", "--verify", "refs/heads/" + branch + "^{commit}").strip();
  }

  public String head(Path repo) {
    return git(repo, "rev-parse", "HEAD").strip();
  }

  public Path path(String taskId, String repoId) {
    return settings
        .dataDir()
        .resolve("worktrees")
        .resolve(UUID.fromString(taskId).toString())
        .resolve(UUID.fromString(repoId).toString());
  }

  public String branch(String taskId, String repoId) {
    return "vero/" + taskId + "/" + repoId;
  }

  public void prepare(Path source, String taskId, String repoId, String sha, String ownedBase) {
    Path dest = path(taskId, repoId);
    String name = branch(taskId, repoId);
    try {
      rejectLinks(dest);
      Files.createDirectories(dest.getParent());
      rejectLinks(dest);
    } catch (IOException e) {
      throw new ProblemException(409, "Cannot prepare workspace parent");
    }
    if (!Files.exists(dest, LinkOption.NOFOLLOW_LINKS)) {
      if (!branches(source).contains(name)) {
        git(source, "worktree", "add", "-b", name, "--", dest.toString(), sha);
        return;
      }
      if (ownedBase == null) {
        throw new ProblemException(409, "Workspace branch already exists");
      }
      git(source, "worktree", "add", "--", dest.toString(), name);
    }
    if (ownedBase == null
        || !registered(source, dest)
        || !git(dest, "symbolic-ref", "--short", "HEAD").strip().equals(name)) {
      throw new ProblemException(409, "Workspace destination already exists");
    }
    if (ownedBase.equals(sha)) {
      if (command(dest, Set.of(0, 1), "merge-base", "--is-ancestor", sha, "HEAD").code() == 0) {
        return;
      }
      throw new ProblemException(409, "Workspace branch diverged from the approved base");
    }
    // Rebase only a pristine, unchanged Vero branch after a fresh human approval.
    if (!head(dest).equals(ownedBase)
        || !git(dest, "status", "--porcelain", "--ignored", "--untracked-files=all").isEmpty()) {
      throw new ProblemException(409, "Preserve workspace changes before changing its approved base");
    }
    git(dest, "reset", "--keep", sha);
  }

  public void remove(Path source, String taskId, String repoId) {
    Path dest = path(taskId, repoId);
    try {
      rejectLinks(dest);
    } catch (IOException e) {
      throw new ProblemException(409, "Invalid workspace location");
    }
    if (!registered(source, dest)) {
      throw new ProblemException(409, "Workspace registration differs");
    }
    git(source, "worktree", "remove", "--", dest.toString());
  }

  private void rejectLinks(Path dest) throws IOException {
    Path worktreesRoot = settings.dataDir().resolve("worktrees");
    for (Path p = dest; p != null && p.startsWith(worktreesRoot); p = p.getParent()) {
      if (Files.isSymbolicLink(p)) {
        throw new IOException("symlink");
      }
    }
  }

  private boolean registered(Path source, Path dest) {
    try {
      Path actual = dest.toRealPath();
      for (String entry : git(source, "worktree", "list", "--porcelain", "-z").split("\u0000")) {
        if (entry.startsWith("worktree ")
            && Files.exists(Path.of(entry.substring(9)))
            && Path.of(entry.substring(9)).toRealPath().equals(actual)) {
          return true;
        }
      }
      return false;
    } catch (IOException e) {
      return false;
    }
  }

  public Snapshot snapshot(Path work, String base) {
    Map<String, String> paths = new TreeMap<>();
    List<List<String>> layers =
        List.of(List.of(base, "HEAD"), List.of("--cached", "HEAD"), List.of(), List.of(base));
    for (List<String> layer : layers) {
      var cmd = new ArrayList<>(List.of("diff", "--no-renames", "--name-status", "-z"));
      cmd.addAll(layer);
      cmd.add("--");
      String output = git(work, cmd.toArray(String[]::new));
      if (!output.isEmpty()) {
        String[] fields = output.split("\u0000");
        for (int i = 0; i + 1 < fields.length; i += 2) {
          paths.put(
              fields[i + 1],
              switch (fields[i]) {
                case "A" -> "ADDED";
                case "D" -> "DELETED";
                default -> "MODIFIED";
              });
        }
      }
    }
    var tracked = Set.copyOf(paths.keySet());
    for (String p : git(work, "ls-files", "--others", "--exclude-standard", "-z").split("\u0000")) {
      if (!p.isEmpty()) {
        paths.put(p, "NEW");
      }
    }
    List<FileChange> files = new ArrayList<>();
    for (var entry : paths.entrySet()) {
      String p = entry.getKey();
      var parts = new ArrayList<String>();
      String patch = "";
      if (tracked.contains(p)) {
        for (List<String> layer : layers) {
          var cmd =
              new ArrayList<>(
                  List.of(
                      "diff",
                      "--no-ext-diff",
                      "--no-textconv",
                      "--no-renames",
                      "--no-color",
                      "--binary",
                      "--full-index"));
          cmd.addAll(layer);
          cmd.add("--");
          cmd.add(p);
          parts.add(git(work, cmd.toArray(String[]::new)));
        }
        patch = parts.getLast().isEmpty() ? String.join("", parts.subList(0, 3)) : parts.getLast();
      }
      if ("NEW".equals(entry.getValue())) {
        String addition =
            command(
                    work,
                    Set.of(0, 1),
                    "diff",
                    "--no-index",
                    "--no-ext-diff",
                    "--no-textconv",
                    "--binary",
                    "--no-color",
                    "--",
                    "/dev/null",
                    p)
                .out();
        patch += addition;
        parts.add(addition);
      }
      String signature = sha256(toJson(parts));
      files.add(new FileChange(p, entry.getValue(), signature, patch));
    }
    return new Snapshot(
        sha256(toJson(files)),
        files,
        files.stream().map(FileChange::patch).collect(Collectors.joining("\n")));
  }

  public String git(Path dir, String... args) {
    return command(dir, Set.of(0), args).out();
  }

  private CommandResult command(Path dir, Set<Integer> allowed, String... args) {
    var argv = new ArrayList<>(List.of("git", "--no-pager", "--literal-pathspecs"));
    argv.addAll(List.of(args));
    try {
      ProcessBuilder builder = new ProcessBuilder(argv).directory(dir.toFile());
      builder.environment().put("GIT_TERMINAL_PROMPT", "0");
      Process proc = builder.start();
      proc.getOutputStream().close();
      try (var readers = Executors.newVirtualThreadPerTaskExecutor()) {
        var out = readers.submit(() -> proc.getInputStream().readAllBytes());
        var err = readers.submit(() -> proc.getErrorStream().readAllBytes());
        if (!proc.waitFor(90, TimeUnit.SECONDS)) {
          proc.destroyForcibly();
          throw new ProblemException(409, "Git timed out");
        }
        String text = new String(out.get(), StandardCharsets.UTF_8);
        if (!allowed.contains(proc.exitValue())) {
          throw new ProblemException(409, new String(err.get(), StandardCharsets.UTF_8).strip());
        }
        return new CommandResult(proc.exitValue(), text);
      }
    } catch (IOException | ExecutionException e) {
      throw new ProblemException(409, "Cannot run Git: " + e.getMessage());
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new ProblemException(409, "Git interrupted");
    }
  }
}
