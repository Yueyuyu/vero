package dev.vero.service;

import static dev.vero.service.CatalogService.branches;
import static dev.vero.util.JsonUtils.MAPPER;
import static dev.vero.util.JsonUtils.id;
import static dev.vero.util.JsonUtils.now;
import static dev.vero.util.JsonUtils.sha256;
import static dev.vero.util.JsonUtils.toJson;
import static dev.vero.util.ValidationUtils.choice;
import static dev.vero.util.ValidationUtils.clean;
import static dev.vero.util.ValidationUtils.initial;
import static dev.vero.util.ValidationUtils.needed;
import static dev.vero.util.ValidationUtils.num;
import static dev.vero.util.ValidationUtils.str;

import dev.vero.config.LocalSettings;
import dev.vero.config.ProblemException;
import dev.vero.dto.WorkflowDtos.ApprovalRequest;
import dev.vero.dto.WorkflowDtos.BaseRef;
import dev.vero.dto.WorkflowDtos.CheckCreateRequest;
import dev.vero.dto.WorkflowDtos.CheckUpdateRequest;
import dev.vero.dto.WorkflowDtos.FixRequest;
import dev.vero.dto.WorkflowDtos.PlanRequest;
import dev.vero.repository.SqliteStore;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.time.Duration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;

@Service
public class WorkflowService {
  private record Job(
      String run,
      String task,
      String approval,
      String tool,
      String stage,
      String prompt,
      List<String> repos) {}

  private final SqliteStore db;
  private final CatalogService catalog;
  private final GitWorktreeService git;
  private final ToolService tools;
  private final LocalSettings settings;
  private final Map<String, AtomicBoolean> controls = new ConcurrentHashMap<>();
  private final ExecutorService workers = Executors.newVirtualThreadPerTaskExecutor();

  public WorkflowService(
      SqliteStore db,
      CatalogService catalog,
      GitWorktreeService git,
      ToolService tools,
      LocalSettings settings) {
    this.db = db;
    this.catalog = catalog;
    this.git = git;
    this.tools = tools;
    this.settings = settings;
  }

  @EventListener(ApplicationReadyEvent.class)
  public synchronized void recover() {
    db.atomic(
        () -> {
          for (var run :
              db.list(
                  "select * from execution_runs where status in"
                      + " ('preparing','running','cancelling')")) {
            finish(
                str(run, "id"), str(run, "taskId"), "interrupted", "Application restarted", null);
          }
          return null;
        });
  }

  @PreDestroy
  public void stop() {
    controls.values().forEach(c -> c.set(true));
    workers.close();
  }

  private Map<String, Object> realTask(String taskId, int mode) {
    if (mode != 0) {
      throw new ProblemException(409, "Demo data is read-only");
    }
    return catalog.task(taskId, mode);
  }

  private void ensureIdle(Map<String, Object> task) {
    if (task.get("activeRunId") != null) {
      throw new ProblemException(409, "A run is already active");
    }
  }

  public synchronized Map<String, Object> plan(String taskId, PlanRequest p, int mode) {
    return db.atomic(
        () -> {
          var t = realTask(taskId, mode);
          ensureIdle(t);
          if (!Set.of("DRAFT", "AWAITING_APPROVAL", "PLANNING", "PREPARING")
              .contains(str(t, "status"))) {
            throw new ProblemException(409, "Task is not open for planning");
          }
          if (num(t, "planVersion") != p.planVersion()) {
            throw new ProblemException(409, "Plan version changed");
          }
          var selection = p.branches() == null ? branches(t) : new TreeMap<>(p.branches());
          catalog.bases(t, selection);
          String tool = initial(p.tool(), str(t, "tool"));
          tools.adapter(tool);
          db.exec(
              "update tasks set"
                  + " plan=?,plan_version=plan_version+1,branches_json=?,tool=?,status='AWAITING_APPROVAL',approval_id=null,problem='',updated_at=?"
                  + " where id=?",
              needed(p.plan(), "plan"),
              toJson(selection),
              tool,
              now(),
              taskId);
          return catalog.detail(taskId, mode);
        });
  }

  public synchronized Map<String, Object> generate(String taskId, int mode) {
    var t = realTask(taskId, mode);
    ensureIdle(t);
    if (!Set.of("DRAFT", "PLANNING", "AWAITING_APPROVAL").contains(str(t, "status"))) {
      throw new ProblemException(409, "Cannot start planning");
    }
    var job =
        new Job(
            id(),
            taskId,
            null,
            str(t, "tool"),
            "plan",
            "Write a concrete implementation plan and verification checklist.\n"
                + t.get("requirement"),
            List.copyOf(branches(t).keySet()));
    db.atomic(
        () -> {
          db.exec("update tasks set status='PLANNING' where id=?", taskId);
          createRun(job, "running");
          return null;
        });
    launch(job);
    return Map.of("runId", job.run());
  }

  public synchronized Map<String, Object> approve(String taskId, ApprovalRequest a, int mode) {
    var t = realTask(taskId, mode);
    String key = needed(a.idempotencyKey(), "idempotencyKey");
    tools.adapter(a.tool());
    if (a.branches() == null || a.branches().values().stream().anyMatch(Objects::isNull)) {
      throw new ProblemException(400, "Base selection required");
    }
    var expected = new TreeMap<>(a.branches());
    var names = new TreeMap<String, String>();
    expected.forEach((rid, b) -> names.put(rid, needed(b.baseBranch(), "baseBranch")));
    var current = catalog.bases(t, names);
    for (var b : current) {
      String rid = str(b, "repoId");
      if (!str(b, "baseCommitSha").equals(expected.get(rid).baseCommitSha())) {
        throw new ProblemException(409, "Base SHA changed for " + b.get("name"));
      }
    }
    String signature = sha256(toJson(List.of(a.planVersion(), a.tool(), expected)));
    var previous =
        db.list("select * from task_approvals where task_id=? and idempotency_key=?", taskId, key);
    if (!previous.isEmpty()) {
      var approval = previous.getFirst();
      if (!signature.equals(approval.get("requestHash"))
          || a.planVersion() != num(t, "planVersion")) {
        throw new ProblemException(409, "Approval no longer matches");
      }
      var r =
          db.one(
              "select id from execution_runs where approval_id=? and stage='execute' order by"
                  + " started_at limit 1",
              approval.get("id"));
      return Map.of("approvalId", approval.get("id"), "runId", r.get("id"));
    }
    ensureIdle(t);
    if (!"AWAITING_APPROVAL".equals(str(t, "status")) || a.planVersion() != num(t, "planVersion")) {
      throw new ProblemException(409, "Review the current plan before approval");
    }
    String aid = id();
    List<String> ids = List.copyOf(expected.keySet());
    var paths = ids.stream().map(rid -> git.path(taskId, rid).toString()).toList();
    var job = new Job(id(), taskId, aid, a.tool(), "execute", str(t, "plan"), ids);
    db.atomic(
        () -> {
          db.exec(
              "insert into task_approvals values(?,?,?,?,?,?,?,?,?,?)",
              aid,
              taskId,
              a.planVersion(),
              t.get("plan"),
              a.tool(),
              toJson(expected),
              toJson(paths),
              key,
              signature,
              now());
          db.exec(
              "update tasks set status='PREPARING',branches_json=?,approval_id=?,tool=? where id=?",
              toJson(names),
              aid,
              a.tool(),
              taskId);
          for (String rid : ids) {
            BaseRef base = expected.get(rid);
            db.exec(
                "insert into"
                    + " task_workspaces(id,task_id,repo_id,base_branch,base_commit_sha,branch_name,worktree_path,status)"
                    + " values(?,?,?,?,?,?,?,'pending') on conflict(task_id,repo_id) do nothing",
                id(),
                taskId,
                rid,
                base.baseBranch(),
                base.baseCommitSha(),
                git.branch(taskId, rid),
                git.path(taskId, rid).toString());
          }
          createRun(job, "preparing");
          return null;
        });
    launch(job);
    return Map.of("approvalId", aid, "runId", job.run());
  }

  public synchronized Map<String, Object> retry(String taskId, FixRequest fix, int mode) {
    var t = realTask(taskId, mode);
    ensureIdle(t);
    String state = str(t, "status");
    if (!Set.of("PREPARING", "EXECUTING", "VERIFYING").contains(state)
        || t.get("approvalId") == null) {
      throw new ProblemException(409, "No approved execution to start");
    }
    boolean isFix = fix != null;
    if (isFix && num(t, "snapshotVersion") == 0) {
      throw new ProblemException(409, "Review a snapshot before requesting a repair");
    }
    if (!isFix && "VERIFYING".equals(state)) {
      throw new ProblemException(409, "Use a review repair");
    }
    var ids = branches(t).keySet();
    var selected =
        isFix && fix.repoIds() != null && !fix.repoIds().isEmpty()
            ? List.copyOf(new LinkedHashSet<>(fix.repoIds()))
            : List.copyOf(ids);
    if (!ids.containsAll(selected)) {
      throw new ProblemException(400, "Repository outside approved scope");
    }
    var job =
        new Job(
            id(),
            taskId,
            str(t, "approvalId"),
            str(t, "tool"),
            isFix ? "fix" : "execute",
            isFix ? needed(fix.instruction(), "repair instruction") : str(t, "plan"),
            selected);
    db.atomic(
        () -> {
          db.exec("update tasks set status='PREPARING' where id=?", taskId);
          createRun(job, "preparing");
          return null;
        });
    launch(job);
    return Map.of("runId", job.run());
  }

  private void createRun(Job j, String status) {
    db.exec(
        "insert into execution_runs(id,task_id,approval_id,stage,tool,status,started_at)"
            + " values(?,?,?,?,?,?,?)",
        j.run(),
        j.task(),
        j.approval(),
        j.stage(),
        j.tool(),
        status,
        now());
    db.exec(
        "update tasks set active_run_id=?,problem='',updated_at=? where id=?",
        j.run(),
        now(),
        j.task());
    recordEvent(j.run(), "state", status);
  }

  private void launch(Job j) {
    var cancel = new AtomicBoolean();
    controls.put(j.run(), cancel);
    workers.submit(
        () -> {
          try {
            executeJob(j, cancel);
          } catch (Exception e) {
            synchronized (this) {
              db.atomic(
                  () -> {
                    finish(
                        j.run(),
                        j.task(),
                        cancel.get() ? "cancelled" : "failed",
                        Objects.toString(e.getMessage(), "Execution failed"),
                        null);
                    return null;
                  });
            }
          } finally {
            controls.remove(j.run());
          }
        });
  }

  private static void checkCancelled(AtomicBoolean cancel) {
    if (cancel.get()) {
      throw new ProblemException(409, "Cancelled by user");
    }
  }

  private void executeJob(Job j, AtomicBoolean cancel) {
    var t = catalog.task(j.task(), 0);
    var repos = catalog.repos(str(t, "projectId"));
    var targets = branches(t);
    boolean planning = "plan".equals(j.stage());
    StringBuilder answer = new StringBuilder();
    if (!planning) {
      var locked = db.one("select branches_json from task_approvals where id=?", j.approval());
      var bases =
          MAPPER.convertValue(
              locked.get("branches"), new TypeReference<Map<String, BaseRef>>() {});
      for (var r : repos) {
        String rid = str(r, "id");
        if (!targets.containsKey(rid)) {
          continue;
        }
        checkCancelled(cancel);
        BaseRef base = bases.get(rid);
        Path source = Path.of(str(r, "localPath"));
        Path dest = git.path(j.task(), rid);
        var existing =
            db.list("select * from task_workspaces where task_id=? and repo_id=?", j.task(), rid);
        String ownedBase = null;
        if (!existing.isEmpty()) {
          var prior = existing.getFirst();
          ownedBase = (String) prior.get("managedBaseSha");
          if (ownedBase == null && "preparing".equals(prior.get("status"))) {
            ownedBase = str(prior, "baseCommitSha");
          }
        }
        db.exec(
            "insert into"
                + " task_workspaces(id,task_id,repo_id,base_branch,base_commit_sha,branch_name,worktree_path,status)"
                + " values(?,?,?,?,?,?,?,'preparing') on conflict(task_id,repo_id) do update set"
                + " status='preparing',error='',base_branch=excluded.base_branch,base_commit_sha=excluded.base_commit_sha",
            id(),
            j.task(),
            rid,
            base.baseBranch(),
            base.baseCommitSha(),
            git.branch(j.task(), rid),
            dest.toString());
        try {
          if (!git.resolve(source, base.baseBranch()).equals(base.baseCommitSha())) {
            throw new ProblemException(409, "Base SHA changed. Confirm a new plan.");
          }
          git.prepare(source, j.task(), rid, base.baseCommitSha(), ownedBase);
          db.exec(
              "update task_workspaces set status='ready',managed_base_sha=? where task_id=? and"
                  + " repo_id=?",
              base.baseCommitSha(),
              j.task(),
              rid);
          recordEvent(j.run(), "state", r.get("name") + " ready");
        } catch (Exception e) {
          db.exec(
              "update task_workspaces set status='failed',error=? where task_id=? and repo_id=?",
              e.getMessage(),
              j.task(),
              rid);
          throw e;
        }
      }
      for (var r : repos) {
        if (bases.containsKey(str(r, "id"))) {
          var b = bases.get(str(r, "id"));
          if (!git.resolve(Path.of(str(r, "localPath")), b.baseBranch()).equals(b.baseCommitSha())) {
            throw new ProblemException(409, "Base SHA drift before dispatch");
          }
        }
      }
      synchronized (this) {
        checkCancelled(cancel);
        db.atomic(
            () -> {
              db.exec(
                  "update tasks set status='EXECUTING',updated_at=? where id=?", now(), j.task());
              db.exec("update execution_runs set status='running' where id=?", j.run());
              return null;
            });
      }
    }
    for (var r : repos) {
      String rid = str(r, "id");
      if (!j.repos().contains(rid)) {
        continue;
      }
      checkCancelled(cancel);
      Path cwd = planning ? Path.of(str(r, "localPath")) : git.path(j.task(), rid);
      recordEvent(j.run(), "state", "Starting " + r.get("name"));
      var result =
          tools
              .adapter(j.tool())
              .invoke(
                  cwd,
                  j.stage(),
                  "Work in the assigned repository. Keep edits local and uncommitted. Separate user"
                      + " approval is required for commits, pushes or publication.\n"
                      + "Repository: "
                      + r.get("name")
                      + "\n"
                      + j.prompt(),
                  cancel,
                  (kind, s) -> recordEvent(j.run(), kind, s));
      if (!result.success() || cancel.get()) {
        synchronized (this) {
          db.atomic(
              () -> {
                finish(
                    j.run(),
                    j.task(),
                    cancel.get() ? "cancelled" : "failed",
                    cancel.get() ? "Cancelled by user" : result.reason(),
                    result.code());
                return null;
              });
        }
        return;
      }
      answer
          .append("## ")
          .append(r.get("name"))
          .append("\n")
          .append(result.answer())
          .append("\n\n");
    }
    Map<String, GitWorktreeService.Snapshot> snapshots = new TreeMap<>();
    if (!planning) {
      for (var w :
          db.list("select * from task_workspaces where task_id=? and status='ready'", j.task())) {
        snapshots.put(
            str(w, "repoId"),
            git.snapshot(Path.of(str(w, "worktreePath")), str(w, "baseCommitSha")));
      }
    }
    synchronized (this) {
      checkCancelled(cancel);
      db.atomic(
          () -> {
            if (planning) {
              db.exec(
                  "update tasks set plan=?,plan_version=plan_version+1,status='AWAITING_APPROVAL'"
                      + " where id=?",
                  answer.toString().strip(),
                  j.task());
            } else {
              saveSnapshots(j, snapshots);
            }
            finish(j.run(), j.task(), "succeeded", "Success", 0);
            return null;
          });
    }
  }

  private void recordEvent(String runId, String kind, String message) {
    db.exec(
        "insert into run_events select ?,coalesce(max(seq),0)+1,?,?,? from run_events where"
            + " run_id=?",
        runId,
        kind,
        message.replace(settings.token(), "[redacted]"),
        now(),
        runId);
  }

  private void finish(String runId, String taskId, String state, String message, Integer code) {
    String sanitized = message.replace(settings.token(), "[redacted]");
    db.exec(
        "update execution_runs set status=?,reason=?,exit_code=?,finished_at=? where id=?",
        state,
        sanitized,
        code,
        now(),
        runId);
    db.exec(
        "update tasks set active_run_id=null,problem=?,updated_at=? where id=? and active_run_id=?",
        "succeeded".equals(state) ? "" : sanitized,
        now(),
        taskId,
        runId);
    recordEvent(runId, "end", state);
  }

  public synchronized Map<String, Object> cancel(String runId, int mode) {
    db.one(
        "select r.id from execution_runs r join tasks t on t.id=r.task_id join projects p on"
            + " p.id=t.project_id where r.id=? and p.demo=?",
        runId,
        mode);
    var flag = controls.get(runId);
    if (flag == null) {
      throw new ProblemException(409, "Run already ended");
    }
    if (db.exec(
            "update execution_runs set status='cancelling' where id=? and status in"
                + " ('running','preparing','cancelling')",
            runId)
        == 0) {
      throw new ProblemException(409, "Run already ended");
    }
    flag.set(true);
    return Map.of("status", "cancelling");
  }

  public void assertRunAccess(String runId, int mode) {
    db.one(
        "select r.id from execution_runs r join tasks t on t.id=r.task_id join projects p on"
            + " p.id=t.project_id where r.id=? and p.demo=?",
        runId,
        mode);
  }

  public void streamRunEvents(String runId, long after, OutputStream output) throws IOException {
    long cursor = after;
    long lastBeat = System.nanoTime();
    while (true) {
      var batch =
          db.list(
              "select * from run_events where run_id=? and seq>? order by seq limit 150",
              runId,
              cursor);
      for (var event : batch) {
        cursor = ((Number) event.get("seq")).longValue();
        String frame =
            "id: "
                + cursor
                + "\nevent: "
                + event.get("kind")
                + "\ndata: "
                + toJson(event)
                + "\n\n";
        output.write(frame.getBytes(StandardCharsets.UTF_8));
        output.flush();
        lastBeat = System.nanoTime();
        if ("end".equals(event.get("kind"))) {
          return;
        }
      }
      if (batch.size() == 150) {
        continue;
      }
      if (batch.isEmpty()
          && !db.list(
                  "select 1 from run_events where run_id=? and kind='end' and seq<=?",
                  runId,
                  cursor)
              .isEmpty()) {
        return;
      }
      if (System.nanoTime() - lastBeat > Duration.ofSeconds(8).toNanos()) {
        output.write(": keep-alive\n\n".getBytes(StandardCharsets.UTF_8));
        output.flush();
        lastBeat = System.nanoTime();
      }
      try {
        Thread.sleep(100);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        return;
      }
    }
  }

  public List<Map<String, Object>> snapshots(String taskId, Integer version, int mode) {
    var t = catalog.task(taskId, mode);
    return db.list(
        "select s.*,r.name repo_name from change_snapshots s join project_repos r on r.id=s.repo_id"
            + " where s.task_id=? and s.version=? order by r.name",
        taskId,
        version == null ? t.get("snapshotVersion") : version);
  }

  public List<Map<String, Object>> checks(String taskId, int mode) {
    catalog.task(taskId, mode);
    return db.list("select * from verification_items where task_id=? order by rowid", taskId);
  }

  public List<Map<String, Object>> listWorkspaces(int mode) {
    var rows =
        db.list(
            "select w.*,t.title,r.name repo_name from task_workspaces w join tasks t on"
                + " w.task_id=t.id join projects p on p.id=t.project_id join project_repos r on"
                + " r.id=w.repo_id where p.demo=? order by t.updated_at desc",
            mode);
    for (var w : rows) {
      Path path = git.path(str(w, "taskId"), str(w, "repoId"));
      if (!Files.isDirectory(path, LinkOption.NOFOLLOW_LINKS)) {
        w.put("sizeBytes", null);
        continue;
      }
      try (var files = Files.walk(path)) {
        long size = 0;
        for (var f : (Iterable<Path>) files::iterator) {
          if (Files.isRegularFile(f, LinkOption.NOFOLLOW_LINKS)) {
            size += Files.size(f);
          }
        }
        w.put("sizeBytes", size);
      } catch (IOException | UncheckedIOException e) {
        w.put("sizeBytes", null);
      }
    }
    return rows;
  }

  public synchronized Map<String, Object> removeWorkspace(String workspaceId) {
    var w =
        db.one(
            "select w.*,t.active_run_id,t.status task_status,r.local_path from task_workspaces w"
                + " join tasks t on t.id=w.task_id join projects p on p.id=t.project_id join"
                + " project_repos r on r.id=w.repo_id where w.id=? and p.demo=0",
            workspaceId);
    if (w.get("activeRunId") != null
        || !Set.of("DONE", "PREPARING").contains(str(w, "taskStatus"))) {
      throw new ProblemException(409, "Workspace still needed by task");
    }
    git.remove(Path.of(str(w, "localPath")), str(w, "taskId"), str(w, "repoId"));
    db.exec("update task_workspaces set status='removed' where id=?", workspaceId);
    return Map.of("removed", true);
  }

  private void saveSnapshots(Job j, Map<String, GitWorktreeService.Snapshot> snapshots) {
    var t = catalog.task(j.task(), 0);
    int version = num(t, "snapshotVersion") + 1;
    for (var e : snapshots.entrySet()) {
      var w =
          db.one(
              "select base_commit_sha from task_workspaces where task_id=? and repo_id=?",
              j.task(),
              e.getKey());
      var s = e.getValue();
      db.exec(
          "insert into change_snapshots values(?,?,?,?,?,?,?,?,?,?)",
          id(),
          j.task(),
          e.getKey(),
          j.run(),
          version,
          w.get("baseCommitSha"),
          s.fingerprint(),
          toJson(s.files()),
          s.diff(),
          now());
    }
    db.exec("update tasks set snapshot_version=?,status='VERIFYING' where id=?", version, j.task());
    for (var item :
        db.list(
            "select * from verification_items where task_id=? and status in ('passed','na')",
            j.task())) {
      String current = signature(j.task(), version, item);
      if (!current.equals(item.get("fingerprint"))) {
        db.exec(
            "update verification_items set status='pending',stale=1 where id=?", item.get("id"));
      } else {
        db.exec(
            "update verification_items set snapshot_version=? where id=?", version, item.get("id"));
      }
    }
  }

  @SuppressWarnings("unchecked")
  private String signature(String taskId, int version, Map<String, Object> item) {
    List<String> paths = (List<String>) item.get("paths");
    var values = new TreeMap<String, Object>();
    for (var s :
        db.list(
            "select repo_id,fingerprint,files_json from change_snapshots where task_id=? and"
                + " version=?",
            taskId,
            version)) {
      String rid = str(s, "repoId");
      if (item.get("repoId") != null && !rid.equals(item.get("repoId"))) {
        continue;
      }
      if (paths.isEmpty()) {
        values.put(rid, s.get("fingerprint"));
      } else {
        for (var file : (List<Map<String, Object>>) s.get("files")) {
          if (paths.contains(str(file, "path"))) {
            values.put(rid + "/" + file.get("path"), file.get("fingerprint"));
          }
        }
      }
    }
    return sha256(toJson(values));
  }

  public synchronized Map<String, Object> updateCheck(
      String taskId, String checkId, CheckUpdateRequest v, int mode) {
    return db.atomic(
        () -> {
          var t = realTask(taskId, mode);
          if (!"VERIFYING".equals(str(t, "status"))
              || v.snapshotVersion() != num(t, "snapshotVersion")) {
            throw new ProblemException(409, "Review the latest snapshot");
          }
          var item =
              db.one("select * from verification_items where id=? and task_id=?", checkId, taskId);
          choice(v.status(), "pending", "passed", "failed", "unverified", "na");
          choice(v.source(), "none", "real", "mock", "mixed");
          if ("passed".equals(v.status())
              && ("none".equals(v.source()) || clean(v.evidence()).isBlank())) {
            throw new ProblemException(400, "A passing check needs evidence and a source");
          }
          db.exec(
              "update verification_items set"
                  + " status=?,source=?,evidence=?,snapshot_version=?,fingerprint=?,stale=0 where"
                  + " id=?",
              v.status(),
              v.source(),
              clean(v.evidence()),
              v.snapshotVersion(),
              signature(taskId, v.snapshotVersion(), item),
              checkId);
          return db.one("select * from verification_items where id=?", checkId);
        });
  }

  public synchronized Map<String, Object> addCheck(
      String taskId, CheckCreateRequest s, int mode) {
    var t = realTask(taskId, mode);
    if ("DONE".equals(str(t, "status"))) {
      throw new ProblemException(409, "Task archived");
    }
    String rid = clean(s.repoId()).isEmpty() ? null : s.repoId();
    if (rid != null && !branches(t).containsKey(rid)) {
      throw new ProblemException(400, "Repository outside task");
    }
    String checkId = id();
    db.exec(
        "insert into"
            + " verification_items(id,task_id,repo_id,category,title,paths_json,required,required_source)"
            + " values(?,?,?,?,?,?,?,?)",
        checkId,
        taskId,
        rid,
        choice(
            s.category(),
            "static_gate",
            "api_contract",
            "form_filter",
            "async_save",
            "auth_403",
            "shared_ui",
            "custom"),
        needed(s.title(), "title"),
        toJson(s.paths() == null ? List.of() : s.paths()),
        s.required() ? 1 : 0,
        choice(initial(s.requiredSource(), "any"), "any", "real", "mock", "mixed"));
    return db.one("select * from verification_items where id=?", checkId);
  }

  public synchronized Map<String, Object> complete(String taskId, int mode) {
    return db.atomic(
        () -> {
          var t = realTask(taskId, mode);
          if (!"VERIFYING".equals(str(t, "status"))) {
            throw new ProblemException(409, "Task is not in verification");
          }
          var missing =
              db.list(
                  "select id from verification_items where task_id=? and required=1 and"
                      + " (status!='passed' or stale=1 or snapshot_version!=? or source='none' or"
                      + " (required_source!='any' and required_source!=source))",
                  taskId,
                  t.get("snapshotVersion"));
          if (!missing.isEmpty()) {
            throw new ProblemException(
                409, "Required checks need current evidence of the requested source");
          }
          db.exec(
              "update tasks set status='DONE',completed_at=?,updated_at=? where id=?",
              now(),
              now(),
              taskId);
          return catalog.detail(taskId, mode);
        });
  }
}
