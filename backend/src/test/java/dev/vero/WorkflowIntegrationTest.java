package dev.vero;

import static dev.vero.util.JsonUtils.MAPPER;
import static dev.vero.util.JsonUtils.id;
import static dev.vero.util.JsonUtils.toJson;
import static dev.vero.util.ValidationUtils.str;
import static org.junit.jupiter.api.Assertions.*;

import dev.vero.config.LocalSettings;
import dev.vero.repository.SqliteStore;
import dev.vero.service.GitWorktreeService;
import dev.vero.service.ToolService;
import dev.vero.util.OsUtils;
import dev.vero.util.ProcessRunner;

import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.function.Predicate;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import tools.jackson.databind.JsonNode;

class WorkflowIntegrationTest {
  @TempDir static Path root;
  static ConfigurableApplicationContext app;
  static final HttpClient client = HttpClient.newHttpClient();
  static final String secret = UUID.randomUUID().toString();
  static String base;

  @BeforeAll
  static void start() {
    app =
        new SpringApplicationBuilder(VeroApplication.class)
            .profiles("test")
            .run(
                "--VERO_DATA_DIR=" + root.resolve("state"),
                "--VERO_TOKEN=" + secret,
                "--server.port=0");
    base =
        "http://127.0.0.1:" + ((WebServerApplicationContext) app).getWebServer().getPort() + "/api";
  }

  @AfterAll
  static void stop() {
    if (app != null) app.close();
  }

  static HttpResponse<String> http(
      String method, String path, Object body, String token, Map<String, String> headers)
      throws Exception {
    var req = HttpRequest.newBuilder(URI.create(base + path)).timeout(Duration.ofSeconds(35));
    if (token != null) req.header("X-Vero-Token", token);
    headers.forEach(req::header);
    if (body == null) req.method(method, HttpRequest.BodyPublishers.noBody());
    else
      req.header("Content-Type", "application/json")
          .method(method, HttpRequest.BodyPublishers.ofString(toJson(body)));
    return client.send(req.build(), HttpResponse.BodyHandlers.ofString());
  }

  static JsonNode call(String method, String path, Object body, int expected) throws Exception {
    var r = http(method, path, body, secret, Map.of());
    assertEquals(expected, r.statusCode(), method + " " + path + " " + r.body());
    return MAPPER.readTree(r.body());
  }

  static String git(Path cwd, String... args) throws Exception {
    var cmd =
        new ArrayList<>(
            List.of("git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid"));
    cmd.addAll(List.of(args));
    var p = new ProcessBuilder(cmd).directory(cwd.toFile()).redirectErrorStream(true).start();
    String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
    assertEquals(0, p.waitFor(), out);
    return out.strip();
  }

  static void revision(Path repo, String branch, String text) throws Exception {
    Files.writeString(repo.resolve("contract.txt"), text);
    git(repo, "add", "contract.txt");
    String tree = git(repo, "write-tree");
    String parent = git(repo, "for-each-ref", "--format=%(objectname)", "refs/heads/" + branch);
    String sha =
        parent.isBlank()
            ? git(repo, "commit-tree", tree, "-m", "Synthetic baseline")
            : git(repo, "commit-tree", tree, "-p", parent, "-m", "Synthetic update");
    git(repo, "update-ref", "refs/heads/" + branch, sha);
    if (!git(repo, "symbolic-ref", "--short", "HEAD").equals(branch))
      git(repo, "restore", "--source=HEAD", "--staged", "--worktree", "--", "contract.txt");
  }

  record Fixture(
      String prefix,
      String id,
      String project,
      String api,
      String web,
      Path dir,
      Map<String, String> branches,
      Map<String, Object> approve) {}

  Fixture fixture(String note) throws Exception {
    Path dir = Files.createTempDirectory(root, "project-");
    var entries = new ArrayList<Map<String, Object>>();
    for (String name : List.of("demo-api", "demo-web")) {
      Path p = Files.createDirectory(dir.resolve(name));
      git(p, "init", "-q", "-b", "main");
      revision(p, "main", name + " main\n");
      String branch = name.equals("demo-api") ? "develop" : "release/v3";
      git(p, "branch", branch);
      revision(p, branch, name + " selected baseline\n");
      entries.add(
          Map.of(
              "name",
              name,
              "role",
              name.equals("demo-api") ? "backend" : "frontend",
              "localPath",
              p.toString(),
              "defaultBranch",
              "main"));
    }
    var project =
        call(
            "POST",
            "/projects",
            Map.of("name", "Fixture", "repos", entries, "modules", List.of("Orders")),
            200);
    String pid = project.get("id").asString(),
        a = project.at("/repos/0/id").asString(),
        w = project.at("/repos/1/id").asString();
    Map<String, String> branches = Map.of(a, "develop", w, "release/v3");
    var task =
        call(
            "POST",
            "/tasks",
            Map.of(
                "projectId",
                pid,
                "title",
                "Cross-repository change",
                "requirement",
                "Verify contract",
                "tool",
                "fixture",
                "branches",
                branches,
                "priority",
                "P0",
                "modules",
                List.of("Orders")),
            200);
    String id = task.get("id").asString(), prefix = "/tasks/" + id;
    call(
        "PUT",
        prefix + "/plan",
        Map.of("plan", note, "planVersion", 0, "branches", branches, "tool", "fixture"),
        200);
    var heads = call("POST", prefix + "/bases", Map.of("branches", branches), 200);
    var locked = new TreeMap<String, Object>();
    for (var h : heads)
      locked.put(
          h.get("repoId").asString(),
          Map.of(
              "baseBranch",
              h.get("baseBranch").asString(),
              "baseCommitSha",
              h.get("baseCommitSha").asString()));
    return new Fixture(
        prefix,
        id,
        pid,
        a,
        w,
        dir,
        branches,
        Map.of(
            "planVersion",
            1,
            "idempotencyKey",
            UUID.randomUUID().toString(),
            "branches",
            locked,
            "tool",
            "fixture"));
  }

  JsonNode await(Fixture f, Predicate<JsonNode> accept) throws Exception {
    long until = System.nanoTime() + Duration.ofSeconds(35).toNanos();
    JsonNode t;
    do {
      t = call("GET", f.prefix, null, 200);
      if (accept.test(t)) return t;
      Thread.sleep(65);
    } while (System.nanoTime() < until);
    throw new AssertionError("Task did not reach expected state: " + t);
  }

  @Test
  void doubleApprovalSnapshotsScopedRecheckAndArchive() throws Exception {
    Fixture f = fixture("Implement contract");
    String ap = f.prefix + "/approve";
    var first = call("POST", ap, f.approve, 200);
    assertEquals(first, call("POST", ap, f.approve, 200));
    String run = first.get("runId").asString();
    var t = await(f, x -> x.get("activeRunId").isNull());
    assertEquals("VERIFYING", t.get("status").asString(), t.toString());
    assertEquals(1, t.get("runs").size());
    assertEquals(2, t.get("workspaces").size());
    assertEquals(2, t.at("/approvals/0/allowedPaths").size());
    for (var w : t.get("workspaces")) {
      String rid = w.get("repoId").asString();
      assertEquals(f.branches.get(rid), w.get("baseBranch").asString());
      assertEquals("ready", w.get("status").asString());
      Path source = f.dir.resolve(rid.equals(f.api) ? "demo-api" : "demo-web");
      assertEquals(
          git(source, "rev-parse", f.branches.get(rid)), w.get("baseCommitSha").asString());
      assertNotEquals(git(source, "rev-parse", "main"), w.get("baseCommitSha").asString());
      assertTrue(git(source, "status", "--porcelain").isEmpty());
      assertEquals(40, w.get("baseCommitSha").asString().length());
    }
    assertNotEquals(t.at("/workspaces/0/baseCommitSha"), t.at("/workspaces/1/baseCommitSha"));
    var snapshots = call("GET", f.prefix + "/snapshots", null, 200);
    assertEquals(2, snapshots.size());
    for (var s : snapshots) {
      assertEquals(2, s.get("files").size());
      assertTrue(s.get("files").toString().contains("MODIFIED"));
      assertTrue(s.get("files").toString().contains("NEW"));
      assertTrue(s.get("diff").asString().contains("Verified workspace delivery"));
    }
    var events = http("GET", "/runs/" + run + "/events", null, secret, Map.of());
    assertEquals(200, events.statusCode());
    assertTrue(events.body().contains("id: 1\n"));
    assertTrue(events.body().contains("event: end"));
    var replay =
        http("GET", "/runs/" + run + "/events", null, secret, Map.of("Last-Event-ID", "1"));
    assertFalse(replay.body().contains("id: 1\n"));
    assertTrue(replay.body().contains("id: 2\n"));
    call("POST", f.prefix + "/complete", null, 409);
    for (var v : t.get("verification"))
      call(
          "PUT",
          f.prefix + "/verification/" + v.get("id").asString(),
          Map.of(
              "status",
              "passed",
              "source",
              "real",
              "evidence",
              "Synthetic test assertion",
              "snapshotVersion",
              1),
          200);
    call(
        "POST",
        f.prefix + "/fix",
        Map.of("instruction", "Repair API only", "repoIds", List.of(f.api)),
        200);
    t = await(f, x -> x.get("activeRunId").isNull());
    assertEquals(2, t.get("snapshotVersion").asInt(), t.toString());
    for (var v : t.get("verification")) {
      boolean affected = !v.path("repoId").asString("").equals(f.web);
      assertEquals(affected ? "pending" : "passed", v.get("status").asString());
      assertEquals(affected, v.get("stale").asBoolean());
      if (affected) {
        String path = f.prefix + "/verification/" + v.get("id").asString();
        call(
            "PUT",
            path,
            Map.of("status", "passed", "source", "real", "evidence", "old", "snapshotVersion", 1),
            409);
        call(
            "PUT",
            path,
            Map.of(
                "status", "passed", "source", "mock", "evidence", "fixture", "snapshotVersion", 2),
            200);
        call("POST", f.prefix + "/complete", null, 409);
        call(
            "PUT",
            path,
            Map.of(
                "status",
                "passed",
                "source",
                "real",
                "evidence",
                "Synthetic retest",
                "snapshotVersion",
                2),
            200);
      }
    }
    assertEquals("DONE", call("POST", f.prefix + "/complete", null, 200).get("status").asString());
    assertTrue(
        call("GET", "/history?projectId=" + f.project + "&source=real", null, 200)
            .toString()
            .contains(f.id));
    var ws = t.at("/workspaces/0");
    String delete = "/workspaces/" + ws.get("id").asString();
    call("DELETE", delete, null, 409);
    Path dest = Path.of(ws.get("worktreePath").asString());
    git(dest, "restore", "contract.txt");
    Files.delete(dest.resolve("delivery-note.md"));
    call("DELETE", delete, null, 200);
    assertFalse(Files.exists(dest));
    assertEquals(2, call("GET", f.prefix + "/snapshots?version=1", null, 200).size());
  }

  @Test
  void driftAndPreparationFailureNeverDispatch() throws Exception {
    var f = fixture("Review");
    revision(f.dir.resolve("demo-api"), "develop", "new base\n");
    call("POST", f.prefix + "/approve", f.approve, 409);
    assertEquals(0, call("GET", f.prefix, null, 200).get("runs").size());
    var blocked = fixture("Ready barrier");
    Path collision = root.resolve("state/worktrees").resolve(blocked.id).resolve(blocked.web);
    Files.createDirectories(collision);
    Files.writeString(collision.resolve("owned-by-someone"), "keep");
    call("POST", blocked.prefix + "/approve", blocked.approve, 200);
    var t = await(blocked, x -> x.get("activeRunId").isNull());
    assertEquals("PREPARING", t.get("status").asString());
    assertEquals("failed", t.at("/runs/0/status").asString());
    assertTrue(t.get("workspaces").toString().contains("Workspace destination already exists"));
    assertEquals(0, t.get("snapshotVersion").asInt());
    assertTrue(Files.exists(collision.resolve("owned-by-someone")));
    assertFalse(
        Files.exists(
            root.resolve("state/worktrees")
                .resolve(blocked.id)
                .resolve(blocked.api)
                .resolve("delivery-note.md")));
  }

  @Test
  void cancellationReapsRealChildAndPreservesExecuting() throws Exception {
    var f = fixture("[wait]");
    String run = call("POST", f.prefix + "/approve", f.approve, 200).get("runId").asString();
    SqliteStore store = app.getBean(SqliteStore.class);
    await(
        f,
        t ->
            !store
                .list(
                    "select seq from run_events where run_id=? and message like 'fixture.ready %'",
                    run)
                .isEmpty());
    String ready =
        str(
            store.one(
                "select message from run_events where run_id=? and message like 'fixture.ready %'",
                run),
            "message");
    long pid = Long.parseLong(ready.split(" ")[1]);
    call("POST", "/runs/" + run + "/cancel", null, 200);
    var t = await(f, x -> x.get("activeRunId").isNull());
    assertEquals("EXECUTING", t.get("status").asString());
    assertEquals("cancelled", t.at("/runs/0/status").asString());
    assertEquals(0, t.get("snapshotVersion").asInt());
    assertFalse(ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false));
  }

  @Test
  void authenticatedBoundariesAndIsolatedDemo() throws Exception {
    assertEquals(401, http("GET", "/health", null, null, Map.of()).statusCode());
    assertEquals(401, http("GET", "/runs/unknown/events", null, "wrong", Map.of()).statusCode());
    assertEquals(
        403,
        http("GET", "/health", null, secret, Map.of("Origin", "https://example.invalid"))
            .statusCode());
    assertEquals("{\"status\":\"ok\"}", http("GET", "/health", null, secret, Map.of()).body());
    SqliteStore s = app.getBean(SqliteStore.class);
    assertEquals("wal", s.jdbc().queryForObject("PRAGMA journal_mode", String.class));
    assertEquals(1, s.jdbc().queryForObject("PRAGMA foreign_keys", Integer.class));
    int before = call("GET", "/projects", null, 200).size();
    call("POST", "/demo/reset", null, 200);
    call("POST", "/demo/reset", null, 200);
    var demo =
        MAPPER.readTree(http("GET", "/tasks", null, secret, Map.of("X-Vero-Mode", "demo")).body());
    assertEquals(3, demo.size());
    call("GET", "/tasks/" + demo.get(0).get("id").asString(), null, 404);
    assertEquals(before, call("GET", "/projects", null, 200).size());
  }

  @Test
  void newApprovalCanRecoverPreviouslyPreparedWorkspace() throws Exception {
    var f = fixture("Initial plan");
    Path blocked = root.resolve("state/worktrees").resolve(f.id).resolve(f.web);
    Files.createDirectories(blocked);
    Files.writeString(blocked.resolve("keep"), "fixture");
    call("POST", f.prefix + "/approve", f.approve, 200);
    var failed = await(f, t -> t.get("activeRunId").isNull());
    assertEquals("PREPARING", failed.get("status").asString());
    revision(f.dir.resolve("demo-api"), "develop", "changed baseline\n");
    call("POST", f.prefix + "/approve", f.approve, 409);
    Files.delete(blocked.resolve("keep"));
    Files.delete(blocked);
    call(
        "PUT",
        f.prefix + "/plan",
        Map.of(
            "plan",
            "Reconfirm updated API baseline",
            "planVersion",
            1,
            "tool",
            "fixture",
            "branches",
            f.branches),
        200);
    var bases = call("POST", f.prefix + "/bases", Map.of("branches", f.branches), 200);
    Map<String, Object> locked = new TreeMap<>();
    for (var b : bases)
      locked.put(
          b.get("repoId").asString(),
          Map.of(
              "baseBranch",
              b.get("baseBranch").asString(),
              "baseCommitSha",
              b.get("baseCommitSha").asString()));
    var payload =
        Map.of(
            "planVersion",
            2,
            "tool",
            "fixture",
            "branches",
            locked,
            "idempotencyKey",
            UUID.randomUUID().toString());
    var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor();
    try (pool) {
      var left = pool.submit(() -> call("POST", f.prefix + "/approve", payload, 200));
      var right = pool.submit(() -> call("POST", f.prefix + "/approve", payload, 200));
      assertEquals(left.get(), right.get());
    }
    var result = await(f, t -> t.get("activeRunId").isNull());
    assertEquals("VERIFYING", result.get("status").asString(), result.toString());
    assertEquals(2, result.get("approvals").size());
    assertEquals(2, result.get("runs").size());
    assertEquals(1, result.get("snapshotVersion").asInt());
  }

  @Test
  void snapshotPreservesLayersExclusionsAndFingerprint() throws Exception {
    Path p = Files.createTempDirectory(root, "layers-");
    git(p, "init", "-q", "-b", "main");
    Files.writeString(p.resolve(".gitignore"), "cache.bin\n");
    git(p, "add", ".gitignore");
    revision(p, "main", "base\n");
    String base = git(p, "rev-parse", "HEAD");
    Files.writeString(p.resolve("committed.txt"), "committed\n");
    git(p, "add", "committed.txt");
    git(
        p,
        "update-ref",
        "HEAD",
        git(p, "commit-tree", git(p, "write-tree"), "-p", base, "-m", "Synthetic follow-up"));
    Files.writeString(p.resolve("staged.txt"), "staged\n");
    git(p, "add", "staged.txt");
    Files.writeString(p.resolve("contract.txt"), "index-only\n");
    git(p, "add", "contract.txt");
    Files.writeString(p.resolve("contract.txt"), "base\n");
    Files.writeString(p.resolve("new file.txt"), "A");
    Files.writeString(p.resolve("cache.bin"), "excluded");
    var service = app.getBean(GitWorktreeService.class);
    var first = service.snapshot(p, base);
    assertEquals(
        List.of("committed.txt", "contract.txt", "new file.txt", "staged.txt"),
        first.files().stream().map(GitWorktreeService.FileChange::path).toList());
    assertEquals(first.fingerprint(), service.snapshot(p, base).fingerprint());
    assertTrue(first.diff().contains("index-only"));
    Files.writeString(p.resolve("new file.txt"), "B");
    assertNotEquals(first.fingerprint(), service.snapshot(p, base).fingerprint());
  }

  @Test
  void interruptedProcessGroupEscalatesAndReapsChildren() throws Exception {
    Assumptions.assumeFalse(OsUtils.isWindows());
    var cancel = new java.util.concurrent.atomic.AtomicBoolean();
    var pids = new java.util.concurrent.CopyOnWriteArrayList<Long>();
    var result =
        app.getBean(ProcessRunner.class)
            .run(
                List.of("/bin/sh", "-c", "trap '' INT TERM; sleep 30 & echo $!; wait"),
                root,
                Map.of(),
                "",
                Duration.ofSeconds(10),
                cancel,
                (kind, line) -> {
                  if (kind.equals("stdout")) {
                    pids.add(Long.parseLong(line));
                    cancel.set(true);
                  }
                });
    assertEquals("cancelled", result.reason());
    assertFalse(pids.isEmpty());
    for (long pid : pids)
      assertFalse(ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false));
  }

  @Test
  void retriedProjectAndDraftCreatesReturnTheOriginalRecords() throws Exception {
    Path repo = Files.createTempDirectory(root, "idempotent-");
    git(repo, "init", "-q", "-b", "main");
    revision(repo, "main", "initial");
    var create = new HashMap<String, Object>();
    create.put("name", "Unique project");
    create.put("requestKey", id());
    create.put(
        "repos",
        List.of(
            Map.of(
                "name",
                "source",
                "role",
                "monorepo",
                "localPath",
                repo.toString(),
                "defaultBranch",
                "main")));
    var project = call("POST", "/projects", create, 200);
    assertEquals(project.get("id"), call("POST", "/projects", create, 200).get("id"));
    create.put("name", "Different payload");
    call("POST", "/projects", create, 409);
    var draft =
        Map.of(
            "projectId", project.get("id").asString(), "title", "Unique draft", "requestKey", id());
    var task = call("POST", "/tasks", draft, 200);
    assertEquals(task.get("id"), call("POST", "/tasks", draft, 200).get("id"));
  }

  @Test
  void terminalEventsAndHardTimeout() throws Exception {
    var c = new ToolService.Terminal(true);
    c.accept("{\"type\":\"item.completed\",\"item\":{\"type\":\"error\"}}");
    assertFalse(c.success);
    c.accept("{\"type\":\"turn.completed\"}");
    assertTrue(c.success);
    c.accept("{\"type\":\"turn.failed\",\"error\":{\"message\":\"failed\"}}");
    assertFalse(c.success);
    var a = new ToolService.Terminal(false);
    a.accept(
        "{\"event\":\"result\",\"result\":{\"status\":\"ERROR\",\"finished_reason\":\"interrupted\"}}");
    assertFalse(a.success);
    assertEquals("interrupted", a.reason);
    var fixture = app.getBean(LocalSettings.class).dataDir().resolve("FixtureCli.java");
    var result =
        app.getBean(ProcessRunner.class)
            .run(
                List.of(
                    Path.of(
                            System.getProperty("java.home"),
                            "bin",
                            OsUtils.isWindows() ? "java.exe" : "java")
                        .toString(),
                    fixture.toString(),
                    "plan",
                    "wait"),
                root,
                Map.of(),
                "",
                Duration.ofMillis(650),
                new java.util.concurrent.atomic.AtomicBoolean(),
                (k, l) -> {});
    assertEquals("timeout", result.reason());
  }
}
