package dev.vero.service;

import static dev.vero.util.JsonUtils.id;
import static dev.vero.util.JsonUtils.now;
import static dev.vero.util.JsonUtils.sha256;
import static dev.vero.util.JsonUtils.toJson;
import static dev.vero.util.ValidationUtils.str;

import dev.vero.repository.SqliteStore;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

@Service
public class ReadModelService {
  private final SqliteStore db;

  public ReadModelService(SqliteStore db) {
    this.db = db;
  }

  private static boolean containsIgnoreCase(Object value, String query) {
    return Objects.toString(value, "")
        .toLowerCase(Locale.ROOT)
        .contains(query.toLowerCase(Locale.ROOT));
  }

  private static String weekStart() {
    return LocalDate.now()
        .with(DayOfWeek.MONDAY)
        .atStartOfDay(ZoneId.systemDefault())
        .toInstant()
        .toString();
  }

  public List<Map<String, Object>> tasks(int mode, Map<String, String> filters, boolean history) {
    var rows =
        db.list(
            "select t.*,p.name project_name from tasks t join projects p on p.id=t.project_id where"
                + " p.demo=? order by t.updated_at desc",
            mode);
    String sourceFilter = filters.getOrDefault("source", "");
    Set<String> sourceMatchedTaskIds =
        sourceFilter.isBlank()
            ? null
            : db.list(
                    "select distinct v.task_id from verification_items v join tasks t on"
                        + " t.id=v.task_id join projects p on p.id=t.project_id where p.demo=? and"
                        + " v.source=?",
                    mode,
                    sourceFilter)
                .stream()
                .map(r -> str(r, "taskId"))
                .collect(Collectors.toSet());
    String cutoff = Instant.now().minus(Duration.ofDays(7)).toString();
    return rows.stream()
        .filter(
            t ->
                history
                    ? "DONE".equals(t.get("status"))
                    : !("DONE".equals(t.get("status"))
                        && str(t, "completedAt").compareTo(cutoff) < 0))
        .filter(
            t ->
                List.of("projectId", "type", "scope", "priority", "status").stream()
                    .allMatch(
                        k ->
                            filters.getOrDefault(k, "").isBlank()
                                || Objects.equals(t.get(k), filters.get(k))))
        .filter(
            t ->
                filters.getOrDefault("module", "").isBlank()
                    || ((List<?>) t.get("modules")).contains(filters.get("module")))
        .filter(
            t ->
                filters.getOrDefault("since", "").isBlank()
                    || str(t, history ? "completedAt" : "updatedAt")
                            .compareTo(filters.get("since"))
                        >= 0)
        .filter(
            t ->
                containsIgnoreCase(
                    t.get("title")
                        + " "
                        + t.get("requirement")
                        + " "
                        + t.get("ticket")
                        + " "
                        + t.get("projectName"),
                    filters.getOrDefault("q", "")))
        .filter(t -> sourceMatchedTaskIds == null || sourceMatchedTaskIds.contains(str(t, "id")))
        .toList();
  }

  public Map<String, Object> dashboard(int mode) {
    var active = tasks(mode, Map.of(), false);
    var weekly = tasks(mode, Map.of("since", weekStart()), true);
    var checks =
        db.one(
            "select count(v.id) total,coalesce(sum(case when v.status='passed' and v.source='real'"
                + " and v.stale=0 then 1 else 0 end),0) verified from verification_items v join"
                + " tasks t on t.id=v.task_id join projects p on p.id=t.project_id where p.demo=?"
                + " and t.updated_at>=?",
            mode,
            weekStart());
    var totals =
        db.list(
            "select t.status,count(*) total from tasks t join projects p on p.id=t.project_id where"
                + " p.demo=? group by t.status",
            mode);
    var result = new LinkedHashMap<String, Object>();
    result.put("counts", totals);
    result.put("delivered", weekly.size());
    result.put("evidence", checks);
    result.put("tasks", active);
    result.put(
        "projects", db.list("select id,name from projects where demo=? order by name", mode));
    result.put(
        "probes", mode == 0 ? db.list("select * from tool_probes order by tool") : List.of());
    result.put(
        "workspaces",
        db.one(
                "select count(*) total from task_workspaces w join tasks t on w.task_id=t.id join"
                    + " projects p on p.id=t.project_id where p.demo=? and w.status='ready'",
                mode)
            .get("total"));
    return result;
  }

  public String report(int mode, Map<String, String> filters) {
    var q = new HashMap<>(filters);
    q.put("since", weekStart());
    var rows = tasks(mode, q, true);
    var text = new StringBuilder("# 本周交付周报\n\n");
    if (rows.isEmpty()) {
      return text + "本周暂无已完成任务。\n";
    }
    var checksByTask = new HashMap<String, List<Map<String, Object>>>();
    for (var item :
        db.list(
            "select v.task_id,v.title,v.status,v.source from verification_items v join tasks t on"
                + " t.id=v.task_id join projects p on p.id=t.project_id where p.demo=? order by"
                + " v.rowid",
            mode)) {
      checksByTask.computeIfAbsent(str(item, "taskId"), k -> new ArrayList<>()).add(item);
    }
    for (var t : rows) {
      text.append("- ")
          .append(t.get("projectName"))
          .append(" · ")
          .append(t.get("title"))
          .append("（")
          .append(t.get("type"))
          .append("）\n");
      for (var v : checksByTask.getOrDefault(str(t, "id"), List.of())) {
        text.append("  - ")
            .append(v.get("title"))
            .append(" · ")
            .append(v.get("status"))
            .append(" / ")
            .append(v.get("source"))
            .append("\n");
      }
    }
    return text.toString();
  }

  public synchronized Map<String, Object> resetDemo() {
    return db.atomic(
        () -> {
          db.exec("delete from tasks where project_id in (select id from projects where demo=1)");
          db.exec("delete from projects where demo=1");

          String projectId = id();
          String apiId = id();
          String webId = id();
          String nowTs = now();

          db.exec(
              "insert into projects(id,name,description,demo,created_at) values(?,?,?,1,?)",
              projectId,
              "Atlas Studio",
              "虚构的前后端分仓订单工作台示例",
              nowTs);
          db.exec(
              "insert into project_repos(id,project_id,name,role,local_path,default_branch,dev_cmd,verify_cmd)"
                  + " values(?,?,?,?,?,?,?,?)",
              apiId,
              projectId,
              "atlas-api",
              "backend",
              "demo/atlas-api",
              "develop",
              "./mvnw spring-boot:run",
              "./mvnw test");
          db.exec(
              "insert into project_repos(id,project_id,name,role,local_path,default_branch,dev_cmd,verify_cmd)"
                  + " values(?,?,?,?,?,?,?,?)",
              webId,
              projectId,
              "atlas-web",
              "frontend",
              "demo/atlas-web",
              "release/v3",
              "pnpm dev",
              "pnpm typecheck && pnpm build");
          for (String module : List.of("订单", "支付", "库存")) {
            db.exec("insert into project_modules values(?,?,?)", id(), projectId, module);
          }

          // Task 1: AWAITING_APPROVAL
          String approvalTaskId = id();
          db.exec(
              "insert into"
                  + " tasks(id,project_id,title,requirement,type,scope,priority,modules_json,ticket,iteration,status,plan,plan_version,branches_json,tool,created_at,updated_at,completed_at,snapshot_version)"
                  + " values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
              approvalTaskId,
              projectId,
              "补充订单状态映射与异常兜底",
              "后端新增 PENDING_SETTLE 枚举并补充兼容兜底，前端列表与详情页同步展示对应徽章，未知状态保留降级展示。",
              "feature",
              "fullstack",
              "P1",
              toJson(List.of("订单", "支付")),
              "AT-14",
              "Sprint 15",
              "AWAITING_APPROVAL",
              "1. atlas-api：在 OrderStatus 枚举中新增 PENDING_SETTLE，序列化与查询接口保持向后兼容。\n"
                  + "2. atlas-web：更新订单状态徽章映射表，未知状态回退到灰色中性徽章并保留原始值提示。\n"
                  + "3. 验收重点：双仓静态门禁 + 真实接口契约联调。",
              1,
              toJson(Map.of(apiId, "develop", webId, "release/v3")),
              "codex",
              nowTs,
              nowTs,
              null,
              0);
          db.exec(
              "insert into verification_items(id,task_id,repo_id,category,title,required_source)"
                  + " values(?,?,?,?,?,'any')",
              id(),
              approvalTaskId,
              apiId,
              "static_gate",
              "atlas-api · 静态门禁");
          db.exec(
              "insert into verification_items(id,task_id,repo_id,category,title,required_source)"
                  + " values(?,?,?,?,?,'any')",
              id(),
              approvalTaskId,
              webId,
              "static_gate",
              "atlas-web · 静态门禁");
          db.exec(
              "insert into verification_items(id,task_id,category,title,required_source)"
                  + " values(?,?,'api_contract','订单状态契约联调','real')",
              id(),
              approvalTaskId);

          // Task 2: VERIFYING (showcases dual-repo snapshot + selective stale invalidation after API fix)
          String verifyingTaskId = id();
          String run1 = id();
          String run2 = id();
          String approvalId = id();
          db.exec(
              "insert into"
                  + " tasks(id,project_id,title,requirement,type,scope,priority,modules_json,ticket,iteration,status,plan,plan_version,branches_json,tool,approval_id,created_at,updated_at,completed_at,snapshot_version)"
                  + " values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
              verifyingTaskId,
              projectId,
              "订单筛选与接口联调",
              "联动后端筛选 DTO 与前端筛选条，修复状态值 0（待支付）被误当成空筛选的问题，并明确区分空结果与请求失败态。",
              "feature",
              "fullstack",
              "P0",
              toJson(List.of("订单")),
              "AT-12",
              "Sprint 15",
              "VERIFYING",
              "1. atlas-api：调整 OrderQueryDto 使用 Integer 接收 status，保留 0 值筛选条件并补充空集合返回。\n"
                  + "2. atlas-web：修复筛选条条件判断（!== undefined 而非 truthy），补齐请求失败重试卡片。\n"
                  + "3. 修复轮次 #2：仅针对 atlas-api 补充索引与参数校验，atlas-web 无需重跑静态门禁。",
              2,
              toJson(Map.of(apiId, "develop", webId, "release/v3")),
              "codex",
              approvalId,
              nowTs,
              nowTs,
              null,
              2);
          db.exec(
              "insert into task_approvals values(?,?,?,?,?,?,?,?,?,?)",
              approvalId,
              verifyingTaskId,
              2,
              "批准双仓隔离执行：atlas-api@develop 与 atlas-web@release/v3",
              "codex",
              toJson(
                  Map.of(
                      apiId,
                      Map.of("baseBranch", "develop", "baseCommitSha", "8a4f21c90b1d"),
                      webId,
                      Map.of("baseBranch", "release/v3", "baseCommitSha", "3c9e07a541f2"))),
              toJson(List.of("demo/worktrees/atlas-api", "demo/worktrees/atlas-web")),
              "demo-approve-1",
              sha256("demo-approve-1"),
              nowTs);
          db.exec(
              "insert into task_workspaces(id,task_id,repo_id,base_branch,base_commit_sha,branch_name,worktree_path,status,managed_base_sha)"
                  + " values(?,?,?,?,?,?,?,'ready',?)",
              id(),
              verifyingTaskId,
              apiId,
              "develop",
              "8a4f21c90b1d",
              "vero/demo/atlas-api",
              "demo/worktrees/atlas-api",
              "8a4f21c90b1d");
          db.exec(
              "insert into task_workspaces(id,task_id,repo_id,base_branch,base_commit_sha,branch_name,worktree_path,status,managed_base_sha)"
                  + " values(?,?,?,?,?,?,?,'ready',?)",
              id(),
              verifyingTaskId,
              webId,
              "release/v3",
              "3c9e07a541f2",
              "vero/demo/atlas-web",
              "demo/worktrees/atlas-web",
              "3c9e07a541f2");
          db.exec(
              "insert into execution_runs(id,task_id,approval_id,stage,tool,status,reason,exit_code,started_at,finished_at)"
                  + " values(?,?,?,'execute','codex','succeeded','Success',0,?,?)",
              run1,
              verifyingTaskId,
              approvalId,
              nowTs,
              nowTs);
          db.exec(
              "insert into execution_runs(id,task_id,approval_id,stage,tool,status,reason,exit_code,started_at,finished_at)"
                  + " values(?,?,?,'fix','codex','succeeded','Success',0,?,?)",
              run2,
              verifyingTaskId,
              approvalId,
              nowTs,
              nowTs);
          db.exec("insert into run_events values(?,1,'state','atlas-api ready',?)", run1, nowTs);
          db.exec("insert into run_events values(?,2,'state','atlas-web ready',?)", run1, nowTs);
          db.exec(
              "insert into run_events values(?,3,'stdout','Updated OrderQueryDto.java and OrderFilterBar.tsx',?)",
              run1,
              nowTs);
          db.exec("insert into run_events values(?,4,'end','succeeded',?)", run1, nowTs);
          db.exec("insert into run_events values(?,1,'state','Starting atlas-api (fix)',?)", run2, nowTs);
          db.exec(
              "insert into run_events values(?,2,'stdout','Added status range validation in OrderFilterController.java',?)",
              run2,
              nowTs);
          db.exec(
              "insert into run_events values(?,3,'stdout','Saved snapshot #2 · invalidated affected API & contract checks only',?)",
              run2,
              nowTs);
          db.exec("insert into run_events values(?,4,'end','succeeded',?)", run2, nowTs);

          String apiPatchV1 =
              "--- a/src/main/java/atlas/OrderQueryDto.java\n"
                  + "+++ b/src/main/java/atlas/OrderQueryDto.java\n"
                  + "@@ -8,4 +8,5 @@\n"
                  + " public record OrderQueryDto(\n"
                  + "-    int status,\n"
                  + "+    Integer status,\n"
                  + "+    boolean includeZeroStatus,\n"
                  + "     String keyword) {}";
          String apiPatchV2 =
              "--- a/src/main/java/atlas/OrderFilterController.java\n"
                  + "+++ b/src/main/java/atlas/OrderFilterController.java\n"
                  + "@@ -19,5 +19,9 @@\n"
                  + "   public List<OrderView> list(OrderQueryDto query) {\n"
                  + "-    if (query.status() > 0) filter.status(query.status());\n"
                  + "+    if (query.status() != null) {\n"
                  + "+      if (query.status() < 0 || query.status() > 5) throw new IllegalArgumentException(\"invalid status\");\n"
                  + "+      filter.status(query.status());\n"
                  + "+    }\n"
                  + "     return service.find(filter);\n"
                  + "   }";
          String apiNewTestPatch =
              "--- /dev/null\n"
                  + "+++ b/src/test/java/atlas/OrderFilterZeroStatusTest.java\n"
                  + "@@ -0,0 +1,6 @@\n"
                  + "+class OrderFilterZeroStatusTest {\n"
                  + "+  void zeroStatusShouldNotBeDropped() {\n"
                  + "+    assertEquals(0, new OrderQueryDto(0, true, \"\").status());\n"
                  + "+  }\n"
                  + "+}";
          String webPatch =
              "--- a/src/components/OrderFilterBar.tsx\n"
                  + "+++ b/src/components/OrderFilterBar.tsx\n"
                  + "@@ -22,4 +22,5 @@\n"
                  + "-  const hasStatus = Boolean(filters.status)\n"
                  + "+  const hasStatus = filters.status !== undefined && filters.status !== ''\n"
                  + "+  const emptyLabel = error ? '加载失败，请重试' : '暂无匹配订单'";

          var apiFilesV1 =
              List.of(
                  new GitWorktreeService.FileChange(
                      "src/main/java/atlas/OrderQueryDto.java",
                      "MODIFIED",
                      sha256(apiPatchV1),
                      apiPatchV1));
          var apiFilesV2 =
              List.of(
                  new GitWorktreeService.FileChange(
                      "src/main/java/atlas/OrderFilterController.java",
                      "MODIFIED",
                      sha256(apiPatchV2),
                      apiPatchV2),
                  new GitWorktreeService.FileChange(
                      "src/test/java/atlas/OrderFilterZeroStatusTest.java",
                      "NEW",
                      sha256(apiNewTestPatch),
                      apiNewTestPatch));
          var webFiles =
              List.of(
                  new GitWorktreeService.FileChange(
                      "src/components/OrderFilterBar.tsx", "MODIFIED", sha256(webPatch), webPatch));

          db.exec(
              "insert into change_snapshots values(?,?,?,?,?,?,?,?,?,?)",
              id(),
              verifyingTaskId,
              apiId,
              run1,
              1,
              "8a4f21c90b1d",
              sha256(toJson(apiFilesV1)),
              toJson(apiFilesV1),
              apiPatchV1,
              nowTs);
          db.exec(
              "insert into change_snapshots values(?,?,?,?,?,?,?,?,?,?)",
              id(),
              verifyingTaskId,
              webId,
              run1,
              1,
              "3c9e07a541f2",
              sha256(toJson(webFiles)),
              toJson(webFiles),
              webPatch,
              nowTs);
          db.exec(
              "insert into change_snapshots values(?,?,?,?,?,?,?,?,?,?)",
              id(),
              verifyingTaskId,
              apiId,
              run2,
              2,
              "8a4f21c90b1d",
              sha256(toJson(apiFilesV2)),
              toJson(apiFilesV2),
              apiPatchV2 + "\n" + apiNewTestPatch,
              nowTs);
          db.exec(
              "insert into change_snapshots values(?,?,?,?,?,?,?,?,?,?)",
              id(),
              verifyingTaskId,
              webId,
              run2,
              2,
              "3c9e07a541f2",
              sha256(toJson(webFiles)),
              toJson(webFiles),
              webPatch,
              nowTs);

          db.exec(
              "insert into verification_items(id,task_id,repo_id,category,title,required_source,status,source,evidence,snapshot_version,stale)"
                  + " values(?,?,?,'static_gate','atlas-web · 静态门禁','any','passed','real','pnpm typecheck && pnpm build 通过（后端修复未改动前端，自动沿用）',2,0)",
              id(),
              verifyingTaskId,
              webId);
          db.exec(
              "insert into verification_items(id,task_id,repo_id,category,title,required_source,status,source,evidence,snapshot_version,stale)"
                  + " values(?,?,?,'static_gate','atlas-api · 静态门禁','any','pending','real','快照 #1 时 ./mvnw test 14/14 通过；快照 #2 改动了校验逻辑，需重验',1,1)",
              id(),
              verifyingTaskId,
              apiId);
          db.exec(
              "insert into verification_items(id,task_id,category,title,required_source,status,source,evidence,snapshot_version,stale)"
                  + " values(?,?,'api_contract','订单查询零值契约联调','real','pending','none','',1,1)",
              id(),
              verifyingTaskId);

          // Task 3: DONE (archived & visible in History + Dashboard weekly KPI)
          String doneTaskId = id();
          String doneRun = id();
          db.exec(
              "insert into"
                  + " tasks(id,project_id,title,requirement,type,scope,priority,modules_json,ticket,iteration,status,plan,plan_version,branches_json,tool,created_at,updated_at,completed_at,snapshot_version)"
                  + " values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
              doneTaskId,
              projectId,
              "统一空状态提示与失败重试入口",
              "区分接口返回空数组 [] 与网络/5xx 失败状态，失败时保留错误卡片和一键重试，不误显暂无数据。",
              "bugfix",
              "frontend_only",
              "P1",
              toJson(List.of("订单")),
              "AT-09",
              "Sprint 14",
              "DONE",
              "统一订单列表、结算记录与退款列表的空态与错误态组件，补齐 500 模拟与真实接口空数据双场景验证。",
              1,
              toJson(Map.of(webId, "release/v3")),
              "agy",
              nowTs,
              nowTs,
              nowTs,
              1);
          db.exec(
              "insert into execution_runs(id,task_id,stage,tool,status,reason,exit_code,started_at,finished_at)"
                  + " values(?,?,'execute','agy','succeeded','Success',0,?,?)",
              doneRun,
              doneTaskId,
              nowTs,
              nowTs);
          db.exec("insert into run_events values(?,1,'state','atlas-web ready',?)", doneRun, nowTs);
          db.exec("insert into run_events values(?,2,'end','succeeded',?)", doneRun, nowTs);
          String donePatch =
              "--- a/src/components/EmptyOrError.tsx\n"
                  + "+++ b/src/components/EmptyOrError.tsx\n"
                  + "@@ -4,3 +4,4 @@\n"
                  + "-  if (!items.length) return <Empty />\n"
                  + "+  if (error) return <ErrorBanner error={error} onRetry={refetch} />\n"
                  + "+  if (!items.length) return <Empty label=\"暂无记录\" />";
          var doneFiles =
              List.of(
                  new GitWorktreeService.FileChange(
                      "src/components/EmptyOrError.tsx",
                      "MODIFIED",
                      sha256(donePatch),
                      donePatch));
          db.exec(
              "insert into change_snapshots values(?,?,?,?,?,?,?,?,?,?)",
              id(),
              doneTaskId,
              webId,
              doneRun,
              1,
              "2a8b14e09c11",
              sha256(toJson(doneFiles)),
              toJson(doneFiles),
              donePatch,
              nowTs);
          db.exec(
              "insert into verification_items(id,task_id,repo_id,category,title,required_source,status,source,evidence,snapshot_version,stale)"
                  + " values(?,?,?,'static_gate','atlas-web · 静态门禁','any','passed','real','pnpm typecheck && pnpm lint && pnpm build 全绿',1,0)",
              id(),
              doneTaskId,
              webId);
          db.exec(
              "insert into verification_items(id,task_id,category,title,required_source,status,source,evidence,snapshot_version,stale)"
                  + " values(?,?,'api_contract','空数据与 500 错误态实机回归','real','passed','real','真实本地服务验证空数组与 500 重试按钮均符合预期',1,0)",
              id(),
              doneTaskId);

          return Map.of("projects", 1, "tasks", 3);
        });
  }
}
