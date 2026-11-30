# Vero 架构

React 工作台通过带会话令牌的 HTTP 和 SSE 连接 Spring Boot 4.2。Java 21 后端管理业务状态、SQLite/Flyway、Git 与本机进程。Tauri 2 启动同一个后端并管理其生命周期。浏览器开发可分别启动后端和 Vite。

## 数据归属

~~~mermaid
erDiagram
    PROJECT ||--|{ PROJECT_REPO : binds
    PROJECT ||--o{ PROJECT_MODULE : defines
    PROJECT ||--o{ TASK : contains
    TASK ||--o{ TASK_APPROVAL : approves
    TASK ||--o{ TASK_WORKSPACE : isolates
    PROJECT_REPO ||--o{ TASK_WORKSPACE : hosts
    TASK ||--o{ EXECUTION_RUN : executes
    EXECUTION_RUN ||--o{ RUN_EVENT : emits
    EXECUTION_RUN ||--o{ CHANGE_SNAPSHOT : produces
    CHANGE_SNAPSHOT ||--o{ REVIEW_COMMENT : anchors
    TASK ||--o{ VERIFICATION_ITEM : verifies
    TASK ||--o{ SCREENSHOT_PAIR : compares
~~~

| 记录 | 持久化内容 |
| --- | --- |
| 项目、仓库、模块 | 项目绑定至少一仓。各仓独立保存角色、默认分支、真实根目录、开发/验证命令。模块由项目定义。 |
| 任务 | 需求、方案及版本、所选工具、各仓分支覆盖、项目、任务类型、模块、端别、工单、迭代、优先级、时间。 |
| 人工审批 | 保存所批方案全文、版本、参与仓库、分支、提交 SHA、可写 Worktree 路径、工具、请求指纹与幂等键。 |
| 工作区、运行与事件 | 按任务和仓库跟踪工作区与错误。每次运行独立记录阶段、工具、退出码、终态原因和递增的事件序号。 |
| 快照、批注与证据 | 每轮成功执行产生一组按仓快照。保留基准、文件状态、补丁、指纹和快照版本。证据可覆盖任务、单仓或指定文件。批注与截图表为 M2 提供数据基础。 |

SQLite 使用 WAL、超时等待和逐连接外键约束。业务写入使用事务。创建项目或任务时，表单复用本次提交的请求键。相同请求的重试返回原记录，同一键对应不同内容则返回 409。每任务至多一个活跃运行，批准请求的唯一键和运行唯一索引提供持久化约束。应用重启后，未完成的运行记录为 interrupted。

## 流转与恢复

~~~mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PLANNING: 请求工具规划
    DRAFT --> AWAITING_APPROVAL: 保存人工方案
    PLANNING --> AWAITING_APPROVAL: 收到成功终态
    AWAITING_APPROVAL --> AWAITING_APPROVAL: 改方案并递增版本
    AWAITING_APPROVAL --> PREPARING: 人工批准当前分支与 SHA
    PREPARING --> EXECUTING: 所有工作树就绪
    EXECUTING --> VERIFYING: 终态成功且快照持久化
    VERIFYING --> PREPARING: 打回选定仓库修复
    VERIFYING --> DONE: 人工确认必验项
~~~

审批预览向 Git 读取每仓当前分支头。批准时和 CLI 派发前再次核对。幂等重放返回原批准和运行。先准备全部参与仓，再逐仓以对应 Worktree 为工作目录启动工具。准备失败保留逐仓结果。释放冲突或重新确认基准后可恢复。执行失败、取消、超时保留原阶段与运行原因。修复沿用已批准的写入范围，可选其中的仓库。

工作树位于数据目录的 `worktrees/<taskId>/<repoId>`，分支使用 `vero/<taskId>/<repoId>`。清理核对计算出的路径、所有权、Git 注册与任务状态，调用普通 `git worktree remove`。有未保存改动时 Git 会拒绝清理。分支、数据库中的快照与归档证据继续保留。

## 快照与验收

Git 读取基准到 HEAD、暂存区、工作目录和相对基准的最终差异，以 NUL 分隔的路径解析文件清单。使用 `git ls-files --others --exclude-standard -z` 补齐未跟踪文件并生成新文件补丁。快照按路径稳定排序，SHA-256 指纹覆盖路径、状态和实际补丁。相同改动可复算。前后端使用同一轮快照版本号，各仓保有自己的指纹。

每项证据单独记录状态（pending、passed、failed、unverified、na）、来源（none、real、mock、mixed）、说明、绑定版本与对应范围的指纹。修复时比较新旧范围指纹。发生变化的已通过项降为 pending 并标记 stale，界面保留原证据供复核。未受影响的通过项延续到新快照。更新验收要求调用者提供正在查看的版本。完成要求所有必验项通过、证据有效、版本最新，并精确匹配规定来源。

## 本地通信与进程

Sidecar 固定听取 `127.0.0.1`。Tauri 生成随机会话密钥，以子进程环境传入。就绪行仅含 `event` 和实际端口。主窗口通过 `connection` IPC 获取连接。浏览器开发使用手动输入的令牌。API 校验 Host、请求携带的 Origin 和 `X-Vero-Token`。浏览器的 CORS 预检仅返回允许的客户端元数据。健康检查也受保护。令牌不写入 URL、就绪行或运行日志。

SSE 端点用 `id` 编号并持久化每条运行事件。前端通过 `fetch` 传入令牌与 `Last-Event-ID`，从后续编号继续读取，离开页面会撤销订阅。运行结束写入 end 事件，SSE 随后关闭。

Codex 使用 JSONL、标准输入、独立会话和对应阶段的沙箱。解析器识别 turn.completed 与 turn.failed，保留非终结的条目错误。Antigravity 使用 print、stream-json 和工具超时，读取 result.status 和 finished_reason。两者都还需进程正常退出。代理逐工具配置，NO_PROXY 加入本机回环。探测依次验证命令存在、参数能力与真实请求的精确回显。

进程运行器并行读取 stdout/stderr，执行外层硬超时。macOS 通过系统 Perl 的 POSIX setsid 建立独立进程组，按中断、终止、强制退出逐级处理，并核查进程组和观测到的后代。Windows 预留原生进程树管理入口，当前使用 Java ProcessHandle 跟踪和清理父子进程。Job Object 与实机回收归 M3 验证。

## 主要 API

| 操作 | 路径 |
| --- | --- |
| 项目及其仓库、业务模块的整体增删改查 | `/api/projects`、`/api/projects/{id}` |
| 本地分支与 HEAD 查询 | `POST /api/repos/branches` |
| 任务增删改查、基准预览 | `/api/tasks`、`/api/tasks/{id}`、`POST /api/tasks/{id}/bases` |
| 工具规划、保存方案、人工批准 | `POST /plan`、`PUT /plan`、`POST /approve`，均位于任务路径下 |
| 重试、选仓修复与完成 | 任务路径下的 `POST /execute`、`/fix`、`/complete` |
| 运行日志及取消 | `GET /api/runs/{id}/events`、`POST /api/runs/{id}/cancel` |
| 分仓快照、创建和更新验收项 | 任务路径下的 `/snapshots?version=N`、`/verification`、`/verification/{item}` |
| 仪表盘、归档及本周周报 | `/api/dashboard`、`/api/history`、`/api/history/report` |
| 工具和工作区 | `/api/tools`、`/api/tools/{tool}/probe`、`/api/workspaces`、`/api/workspaces/{id}` |
| 演示与可选个人工作流检查 | `POST /api/demo/reset`、`POST /api/tools/workflow-check` |

演示数据按项目命名空间隔离。`X-Vero-Mode: demo` 切换到虚构记录。重置只清理该命名空间，业务操作检查关联项目归属。执行夹具仅在显式 test 或 mock Spring profile 注册。真 CLI 的模型服务、登录与网络行为由用户选择的工具负责。
