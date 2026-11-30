package dev.vero.service;

import static dev.vero.util.JsonUtils.id;
import static dev.vero.util.JsonUtils.now;
import static dev.vero.util.JsonUtils.sha256;
import static dev.vero.util.JsonUtils.toJson;
import static dev.vero.util.ValidationUtils.choice;
import static dev.vero.util.ValidationUtils.clean;
import static dev.vero.util.ValidationUtils.initial;
import static dev.vero.util.ValidationUtils.needed;
import static dev.vero.util.ValidationUtils.str;

import dev.vero.config.ProblemException;
import dev.vero.dto.ProjectDtos.ProjectInput;
import dev.vero.dto.TaskDtos.TaskInput;
import dev.vero.repository.SqliteStore;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.springframework.stereotype.Service;

@Service
public class CatalogService {
  private final SqliteStore db;
  private final GitWorktreeService git;
  private final ToolService tools;

  public CatalogService(SqliteStore db, GitWorktreeService git, ToolService tools) {
    this.db = db;
    this.git = git;
    this.tools = tools;
  }

  public List<Map<String, Object>> repos(String projectId) {
    return db.list("select * from project_repos where project_id=? order by name,id", projectId);
  }

  public Map<String, Object> repoBranches(String localPath) {
    Path path = git.repository(localPath);
    return Map.of("branches", git.branches(path), "head", git.head(path));
  }

  public Map<String, Object> project(String id, int demo) {
    var project = db.one("select * from projects where id=? and demo=?", id, demo);
    project.put("repos", repos(id));
    project.put(
        "modules", db.list("select * from project_modules where project_id=? order by name", id));
    return project;
  }

  public List<Map<String, Object>> projects(int demo) {
    var projects = db.list("select * from projects where demo=? order by name", demo);
    if (projects.isEmpty()) {
      return projects;
    }
    var reposByProject = new HashMap<String, List<Map<String, Object>>>();
    for (var repo :
        db.list(
            "select r.* from project_repos r join projects p on p.id=r.project_id where p.demo=?"
                + " order by r.name,r.id",
            demo)) {
      reposByProject.computeIfAbsent(str(repo, "projectId"), k -> new ArrayList<>()).add(repo);
    }
    var modulesByProject = new HashMap<String, List<Map<String, Object>>>();
    for (var module :
        db.list(
            "select m.* from project_modules m join projects p on p.id=m.project_id where p.demo=?"
                + " order by m.name",
            demo)) {
      modulesByProject
          .computeIfAbsent(str(module, "projectId"), k -> new ArrayList<>())
          .add(module);
    }
    for (var p : projects) {
      String pid = str(p, "id");
      p.put("repos", reposByProject.getOrDefault(pid, List.of()));
      p.put("modules", modulesByProject.getOrDefault(pid, List.of()));
    }
    return projects;
  }

  public Map<String, Object> deleteProject(String id) {
    project(id, 0);
    db.exec("delete from projects where id=? and demo=0", id);
    return Map.of("deleted", true);
  }

  private String replay(String kind, String key, Object body) {
    if (key.isEmpty()) {
      return null;
    }
    if (key.length() > 160) {
      throw new ProblemException(400, "Invalid create request key");
    }
    var rows =
        db.list(
            "select payload_hash,record_id from create_requests where kind=? and request_key=?",
            kind,
            key);
    if (rows.isEmpty()) {
      return null;
    }
    var entry = rows.getFirst();
    if (!sha256(toJson(body)).equals(entry.get("payloadHash"))) {
      throw new ProblemException(409, "Request key was already used with different data");
    }
    return str(entry, "recordId");
  }

  private void recordCreate(String kind, String key, Object body, String id) {
    if (!key.isEmpty()) {
      db.exec("insert into create_requests values(?,?,?,?)", kind, key, sha256(toJson(body)), id);
    }
  }

  public synchronized Map<String, Object> saveProject(
      String existing, ProjectInput body, int demo) {
    if (demo != 0) {
      throw new ProblemException(409, "Demo projects are managed by the demo reset");
    }
    return db.atomic(
        () -> {
          String key = existing == null ? clean(body.requestKey()) : "";
          String previous = replay("project", key, body);
          if (previous != null) {
            return project(previous, demo);
          }
          String pid = existing == null ? id() : existing;
          String name = needed(body.name(), "name");
          if (body.repos() == null || body.repos().isEmpty()) {
            throw new ProblemException(400, "At least one repository is required");
          }
          if (existing == null) {
            db.exec(
                "insert into projects(id,name,description,notes_path,created_at) values(?,?,?,?,?)",
                pid,
                name,
                clean(body.description()),
                clean(body.notesPath()),
                now());
          } else {
            project(pid, demo);
            db.exec(
                "update projects set name=?,description=?,notes_path=? where id=?",
                name,
                clean(body.description()),
                clean(body.notesPath()),
                pid);
          }
          Set<String> kept = new HashSet<>();
          for (var spec : body.repos()) {
            Path path = git.repository(spec.localPath());
            git.resolve(path, spec.defaultBranch());
            String rid = clean(spec.id()).isEmpty() ? id() : spec.id();
            if (!kept.add(rid)) {
              throw new ProblemException(400, "Duplicate repository");
            }
            String role = choice(spec.role(), "monorepo", "backend", "frontend", "shared");
            if (clean(spec.id()).isEmpty()) {
              db.exec(
                  "insert into project_repos values(?,?,?,?,?,?,?,?)",
                  rid,
                  pid,
                  needed(spec.name(), "repo name"),
                  role,
                  path.toString(),
                  spec.defaultBranch(),
                  clean(spec.devCmd()),
                  clean(spec.verifyCmd()));
            } else {
              var old = db.one("select * from project_repos where id=? and project_id=?", rid, pid);
              if (!str(old, "localPath").equals(path.toString())
                  && !db.list("select id from task_workspaces where repo_id=? limit 1", rid)
                      .isEmpty()) {
                throw new ProblemException(409, "Repository path is referenced by a workspace");
              }
              db.exec(
                  "update project_repos set"
                      + " name=?,role=?,local_path=?,default_branch=?,dev_cmd=?,verify_cmd=? where"
                      + " id=?",
                  needed(spec.name(), "repo name"),
                  role,
                  path.toString(),
                  spec.defaultBranch(),
                  clean(spec.devCmd()),
                  clean(spec.verifyCmd()),
                  rid);
            }
          }
          for (var repo : repos(pid)) {
            if (!kept.contains(str(repo, "id"))) {
              db.exec("delete from project_repos where id=?", repo.get("id"));
            }
          }
          var desired =
              new LinkedHashSet<>(
                  body.modules() == null
                      ? List.<String>of()
                      : body.modules().stream()
                          .map(String::strip)
                          .filter(s -> !s.isBlank())
                          .toList());
          var oldModules = db.list("select * from project_modules where project_id=?", pid);
          for (var m : oldModules) {
            if (!desired.remove(str(m, "name"))) {
              db.exec("delete from project_modules where id=?", m.get("id"));
            }
          }
          for (var m : desired) {
            db.exec("insert into project_modules values(?,?,?)", id(), pid, m);
          }
          recordCreate("project", key, body, pid);
          return project(pid, demo);
        });
  }

  public Map<String, Object> task(String id, int demo) {
    return db.one(
        "select t.*,p.name project_name from tasks t join projects p on p.id=t.project_id where"
            + " t.id=? and p.demo=?",
        id,
        demo);
  }

  public Map<String, Object> detail(String id, int demo) {
    var t = task(id, demo);
    t.put("repos", repos(str(t, "projectId")));
    t.put(
        "workspaces",
        db.list("select * from task_workspaces where task_id=? order by repo_id", id));
    t.put(
        "runs",
        db.list("select * from execution_runs where task_id=? order by started_at desc", id));
    t.put(
        "approvals",
        db.list("select * from task_approvals where task_id=? order by created_at desc", id));
    t.put(
        "verification",
        db.list("select * from verification_items where task_id=? order by rowid", id));
    return t;
  }

  public Map<String, Object> deleteTask(String id) {
    task(id, 0);
    if (db.exec("delete from tasks where id=? and status='DRAFT' and active_run_id is null", id)
        != 1) {
      throw new ProblemException(409, "Only draft tasks may be deleted");
    }
    return Map.of("deleted", true);
  }

  @SuppressWarnings("unchecked")
  public static Map<String, String> branches(Map<String, Object> task) {
    return (Map<String, String>) task.get("branches");
  }

  public synchronized Map<String, Object> saveTask(String existing, TaskInput in, int demo) {
    if (demo != 0) {
      throw new ProblemException(409, "Demo tasks are read-only");
    }
    return db.atomic(
        () -> {
          String key = existing == null ? clean(in.requestKey()) : "";
          String previous = replay("task", key, in);
          if (previous != null) {
            return detail(previous, demo);
          }
          String tid = existing == null ? id() : existing;
          String pid = needed(in.projectId(), "project");
          var project = project(pid, demo);
          var repos = repos(pid);
          String defaultScope =
              repos.stream().allMatch(r -> "backend".equals(str(r, "role")))
                  ? "backend_only"
                  : repos.stream().allMatch(r -> "frontend".equals(str(r, "role")))
                      ? "frontend_only"
                      : "fullstack";
          String scope =
              choice(initial(in.scope(), defaultScope), "fullstack", "backend_only", "frontend_only");
          List<String> modules = in.modules() == null ? List.of() : in.modules();
          var catalog =
              db.list("select name from project_modules where project_id=?", project.get("id"))
                  .stream()
                  .map(m -> str(m, "name"))
                  .toList();
          if (!catalog.containsAll(modules)) {
            throw new ProblemException(400, "Unknown project module");
          }
          var selected = new TreeMap<String, String>();
          var overrides = in.branches() == null ? Map.<String, String>of() : in.branches();
          for (var r : repos) {
            String rid = str(r, "id");
            String role = str(r, "role");
            if (("backend_only".equals(scope) && "frontend".equals(role))
                || ("frontend_only".equals(scope) && "backend".equals(role))) {
              continue;
            }
            selected.put(rid, overrides.getOrDefault(rid, str(r, "defaultBranch")));
          }
          if (selected.isEmpty() || !selected.keySet().containsAll(overrides.keySet())) {
            throw new ProblemException(400, "Invalid participating repositories");
          }
          String title = needed(in.title(), "title");
          String req = clean(in.requirement());
          String type =
              choice(
                  initial(in.type(), "feature"),
                  "feature",
                  "bugfix",
                  "refactor",
                  "research",
                  "chore");
          String priority = choice(initial(in.priority(), "P1"), "P0", "P1", "P2");
          String tool = initial(in.tool(), "codex");
          tools.adapter(tool);
          if (existing == null) {
            db.exec(
                "insert into"
                    + " tasks(id,project_id,title,requirement,type,scope,priority,modules_json,ticket,iteration,status,branches_json,tool,created_at,updated_at)"
                    + " values(?,?,?,?,?,?,?,?,?,?,'DRAFT',?,?,?,?)",
                tid,
                pid,
                title,
                req,
                type,
                scope,
                priority,
                toJson(modules),
                clean(in.ticket()),
                clean(in.iteration()),
                toJson(selected),
                tool,
                now(),
                now());
            for (var r : repos) {
              if (selected.containsKey(str(r, "id"))) {
                db.exec(
                    "insert into verification_items(id,task_id,repo_id,category,title)"
                        + " values(?,?,?,?,?)",
                    id(),
                    tid,
                    r.get("id"),
                    "static_gate",
                    r.get("name") + " · 静态门禁");
              }
            }
            db.exec(
                "insert into verification_items(id,task_id,category,title,required_source)"
                    + " values(?,?,'api_contract','接口契约联调','real')",
                id(),
                tid);
          } else {
            var old = task(tid, demo);
            if (!"DRAFT".equals(str(old, "status")) || !pid.equals(str(old, "projectId"))) {
              throw new ProblemException(409, "Only draft tasks can be edited here");
            }
            db.exec(
                "update tasks set"
                    + " title=?,requirement=?,type=?,scope=?,priority=?,modules_json=?,ticket=?,iteration=?,branches_json=?,tool=?,updated_at=?"
                    + " where id=?",
                title,
                req,
                type,
                scope,
                priority,
                toJson(modules),
                clean(in.ticket()),
                clean(in.iteration()),
                toJson(selected),
                tool,
                now(),
                tid);
            db.exec("delete from verification_items where task_id=? and repo_id is not null", tid);
            for (var r : repos) {
              if (selected.containsKey(str(r, "id"))) {
                db.exec(
                    "insert into verification_items(id,task_id,repo_id,category,title)"
                        + " values(?,?,?,?,?)",
                    id(),
                    tid,
                    r.get("id"),
                    "static_gate",
                    r.get("name") + " · 静态门禁");
              }
            }
          }
          recordCreate("task", key, in, tid);
          return detail(tid, demo);
        });
  }

  public List<Map<String, Object>> bases(Map<String, Object> t, Map<String, String> choices) {
    var original = branches(t);
    if (!original.keySet().equals(choices.keySet())) {
      throw new ProblemException(409, "Participating repository set changed");
    }
    var rows = new ArrayList<Map<String, Object>>();
    for (var repo : repos(str(t, "projectId"))) {
      String rid = str(repo, "id");
      if (!choices.containsKey(rid)) {
        continue;
      }
      Path path = git.repository(str(repo, "localPath"));
      String branch = choices.get(rid);
      String sha = git.resolve(path, branch);
      rows.add(
          Map.of(
              "repoId",
              rid,
              "name",
              repo.get("name"),
              "baseBranch",
              branch,
              "baseCommitSha",
              sha,
              "branches",
              git.branches(path)));
    }
    return rows;
  }
}
