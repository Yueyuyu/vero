<div align="center">
  <img src="frontend/public/vero.svg" width="76" height="76" alt="Vero Logo" />
  <h1>Vero</h1>
  <p><strong>本地优先的多 AI 协同全栈开发与验收工作台</strong></p>
  <p><em>Local-first multi-AI fullstack workflow &amp; human-in-the-loop verification workbench.</em></p>

  <p>
    <a href="https://github.com/Yueyuyu/vero/actions/workflows/ci.yml">
      <img src="https://github.com/Yueyuyu/vero/actions/workflows/ci.yml/badge.svg" alt="CI Verify" />
    </a>
    <img src="https://img.shields.io/badge/Java-21-ED8B00?logo=openjdk&logoColor=white" alt="Java 21" />
    <img src="https://img.shields.io/badge/Spring%20Boot-4.2.0-6DB33F?logo=springboot&logoColor=white" alt="Spring Boot 4.2.0" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=0F172A" alt="React 19" />
    <img src="https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/Tauri-2-FFC131?logo=tauri&logoColor=0F172A" alt="Tauri 2" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-1677FF" alt="MIT License" />
    </a>
  </p>
</div>

---

## 为什么做 Vero？

做一个真实的全栈需求，从来不是把一句模糊的 Prompt 丢给单个 AI “一把梭”就能交付的。不同模型与 Agent 各有所长，把**一个需求的完整生命周期拆解清楚，让最合适的 AI 接手对应阶段，人类开发者站在审批、Review 和验收的把关位上**，才是更高效、更可靠的协作方式：

- **让每个 AI 各展所长**：例如把需求发散、前端 UI 生成与视觉交互校验交给 **Gemini（Antigravity CLI）**，把严谨的后端/核心模块实现、代码细节打磨与边界验证交给 **GPT（Codex CLI）**；
- **把流程交给 AI，把决定权留给人**：需求梳理完后交给 AI 起草方案与隔离执行，开发者只在关键节点做**方案审批、Diff 审阅打回与最终证据验收**，既省去重复编码的体力活，又不会让 AI 在本地仓库里失控越权；
- **用工程底座兜住真实交付**：为了支撑多 AI 在真实全栈项目里安全接力，Vero 在底层补齐了单需求多仓隔离、改动快照、选择性重验与历史归档能力，让每一次交付都有据可查、可回溯。

---

## 界面预览（V1 云雾 Bento）

> 界面是了解一款工具最直观的方式。以下均为内置 **Demo Mode**（纯虚构双仓项目 `Atlas Studio`）在 `1440 × 900` 视口下的真实渲染截图。

### 1. 仪表盘（12 栏 Bento 网格 + 任务主控 + 交付与证据率）
![Vero 仪表盘](docs/screenshots/dashboard.png)

### 2. 任务看板（5 维筛选条 + 看板 / 列表视图 + 等高 5 列流转）
![Vero 任务看板](docs/screenshots/tasks-kanban.png)

### 3. 任务 5 步工作台（审批快照绑定 + 分仓 Diff + 过期选择性重验清单）
![Vero 任务工作台与验收清单](docs/screenshots/task-workbench.png)

---

## 核心特性

- **多引擎按阶段协同**：统一对接本机已登录配置的 **Codex CLI** 与 **Antigravity CLI (`agy`)**，按任务或阶段自由选定执行引擎，支持三级探针体检（可执行文件 / 参数兼容 / 真实探针）与独立代理透传。
- **人工审批护栏与幂等执行**：方案变更强制递增版本号；审批记录持久化锁定方案全文、各仓分支与 Commit SHA、可写 Worktree 路径与幂等键。基准分支一旦漂移即拒绝派发（`409`），AI 仅在隔离目录产生本地未提交改动，绝不越权 `commit` / `push`。
- **单需求多仓隔离编排**：同一项目可绑定单仓或前后端分仓，支持为每个仓库独立配置默认分支、启动命令与门禁命令，并通过独立 `git worktree` 隔离改动，不污染日常开发分支。
- **不可变快照与选择性重验**：每轮执行自动采集覆盖「已提交 / 已暂存 / 未暂存 / 未跟踪 `NEW` 文件」的改动快照并计算 SHA-256 指纹。支持按选定仓库打回定向修复：仅受改动影响或跨仓的验收项自动退回待重验（`stale`），未改动仓库的通过证据无缝延续到新快照。
- **验收状态与证据来源解耦**：将验收状态（`待验证 / 通过 / 失败 / 未验证 / 不适用`）与证据来源（`真实服务 / Mock / 混合 / 无来源`）分开登记；所有必验项须满足最新快照版本及指定证据来源才允许归档完成。
- **永久历史归档与 Markdown 周报**：清理 Worktree 释放磁盘后，方案、分仓 Diff 快照与验收证据仍永久保存在本地 SQLite 中；支持按项目、类型、模块、端别、证据来源与关键词多维检索，一键生成并复制本周 Markdown 周报。
- **本地优先与安全边界**：后端固定监听 `127.0.0.1` 回环地址，所有 `/api/**` 请求与 `fetch-SSE` 日志流均校验 `X-Vero-Token`、`Host` 与 `Origin`；内置独立隔离的 **Demo Mode 沙盒**，可零风险体验完整界面与双仓工作流。

---

## 工作流与系统架构

```mermaid
flowchart LR
  UI["React 19 + Tailwind v4 工作台\n(Browser / Tauri 2 Webview)"]
  API["Spring Boot 4.2 本地后端\n127.0.0.1 + X-Vero-Token + fetch-SSE"]
  DB[("SQLite WAL + Flyway\n任务 / 审批 / 快照 / 证据")]
  WT["隔离 Git Worktree\nworktrees/<taskId>/<repoId>"]
  CLI["本机执行引擎\nCodex CLI / Antigravity CLI"]

  UI <-->|"HTTP + SSE (Last-Event-ID)"| API
  API <--> DB
  API -->|"锁定各仓 Branch + SHA"| WT
  API -->|"进程组隔离 + 硬超时 + 取消回收"| CLI
  CLI -->|"本地未提交改动"| WT
```

### 核心任务状态机

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> PLANNING: AI 生成方案
  DRAFT --> AWAITING_APPROVAL: 人工保存方案
  PLANNING --> AWAITING_APPROVAL: 方案生成成功
  AWAITING_APPROVAL --> PREPARING: 人工批准锁定各仓分支与 SHA
  PREPARING --> EXECUTING: 全部参与仓 Worktree 就绪
  EXECUTING --> VERIFYING: 执行成功并采集快照
  VERIFYING --> PREPARING: 选定仓库打回定向修复
  VERIFYING --> DONE: 必验项满足最新快照与证据来源
```

---

## 仓库目录结构

```text
vero/
├── backend/                              # Java 21 + Spring Boot 4.2.0 本地后端
│   └── src/main/java/dev/vero/
│       ├── VeroApplication.java          # 应用入口与就绪端口输出
│       ├── config/                       # 安全过滤、SQLite WAL 连接池、全局异常处理
│       ├── controller/                   # 分域 REST 与 SSE 控制器（System / Project / Task / Run / ToolWorkspace）
│       ├── dto/                          # 请求与工作流强类型 Record DTO
│       ├── repository/                   # SqliteStore 事务与数据访问层
│       ├── service/                      # Catalog / ReadModel / Workflow / Tool / GitWorktree 及 CLI 适配器
│       └── util/                         # JSON、OS 判断、进程组运行器、校验工具
├── frontend/                             # React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + shadcn/ui
│   └── src/
│       ├── main.tsx                      # V1 云雾 Bento 桌面应用壳与连接页
│       ├── api.ts                        # 带鉴权头请求封装、Query 构建与 fetch-SSE 续读 Hook
│       ├── components/ui/                # Button / Radix Dialog / 无障碍 VeroSelect / Switch / 语义 Badge
│       ├── components/                   # Feedback（空态 / 错态 / DemoBanner）与 5 维 TaskFilters
│       └── pages/                        # Dashboard / Tasks / TaskForm / TaskDetail / History / Projects / Tools
├── desktop/                              # Tauri 2 原生桌面壳（管理后端子进程与本地 IPC 令牌交付）
├── docs/                                 # 架构设计、V1 界面规范、M0 验收记录与演示截图
└── .github/workflows/ci.yml              # macOS + Windows 双平台 CI 验证矩阵
```

---

## 技术栈

| 层级 | 技术选型 |
| --- | --- |
| 后端服务 | Java 21、Spring Boot 4.2.0、Spring WebMVC、Spring JDBC、Flyway、SQLite (`WAL` + 外键强约束)、Maven Wrapper 3.3.4 |
| 前端工作台 | React 19、TypeScript 6、Vite 8、Tailwind CSS v4、shadcn/ui（Radix Dialog / Slot + 自研无障碍 `VeroSelect`）、TanStack Query 5、Zustand 5、Lucide Icons |
| 桌面容器 | Tauri 2 (Rust 2021) |
| 本地执行引擎 | Codex CLI (`exec --json`)、Antigravity CLI (`--output-format stream-json`)、以及用于测试/离线演练的 `fixture` 适配器 |

---

## 快速开始

### 前置依赖

| 组件 | 要求 |
| --- | --- |
| 后端 | **JDK 21**、**Git**（项目内置 `./mvnw` / `mvnw.cmd`，无需手动安装 Maven） |
| 前端 | **Node.js 24 LTS**（或兼容版本）、npm |
| 本机 AI CLI（可选） | 按需安装并登录 **Codex CLI** 或 **Antigravity CLI (`agy`)**，默认从 `PATH` 自动探测，也可在「工具与设置」页指定绝对路径与代理 |
| 桌面开发（可选） | Rust / Cargo 与 Tauri 2 系统构建前置条件（纯浏览器开发无需 Rust） |

### 1. 启动浏览器工作台（推荐开发与体验方式）

#### macOS / Linux

在第一个终端启动本地后端（输入任意一次性开发令牌，避免明文写入 shell 历史）：

```bash
cd backend
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
export VERO_PORT=8765
printf 'Vero development token: '
read -rs VERO_TOKEN
printf '\n'
export VERO_TOKEN
./mvnw spring-boot:run
```

看到 `{"event":"vero.ready","port":8765}` 后，在第二个终端启动前端：

```bash
cd frontend
npm ci
npm run dev
```

浏览器打开 `http://127.0.0.1:5173`，填入本地地址 `http://127.0.0.1:8765` 与刚才输入的令牌即可进入工作台。

> **1 分钟零配置体验**：连上后前往左侧 **「工具与设置」**，打开 **「演示工作区（Demo Mode）」** 开关，即可在不绑定真实仓库的情况下完整浏览双仓项目、5 列看板、SSE 日志、分仓 Diff 快照、过期选择性重验以及 Markdown 周报导出。

#### Windows (PowerShell)

请先将 `JAVA_HOME` 指向 JDK 21，在 `backend` 目录启动后端，前端命令与上面一致：

```powershell
cd backend
$env:VERO_PORT = "8765"
$env:VERO_TOKEN = [System.Net.NetworkCredential]::new("", (Read-Host "Vero development token" -AsSecureString)).Password
.\mvnw.cmd spring-boot:run
```

### 2. 离线演练真实 Git Worktree 流程（Mock 适配器）

如果想在不消耗外部模型额度的情况下体验完整的双仓审批、Worktree 隔离创建、快照采集与定向修复，可用独立数据目录启动 `mock` profile：

```bash
cd backend
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
export SPRING_PROFILES_ACTIVE=mock
export VERO_DATA_DIR=/tmp/vero-mock-data
export VERO_PORT=8765
export VERO_TOKEN=dev-mock-token
./mvnw spring-boot:run
```

在新建任务或审批时将执行工具选择为 `fixture`，它会在临时测试仓的独立 Worktree 中写入示例文件并触发完整状态流转。

### 3. 启动 Tauri 2 桌面开发壳（可选）

先打包后端 JAR 并安装前端依赖，再保持 JDK 21 的 `JAVA_HOME` 启动 Tauri：

```bash
cd backend && JAVA_HOME="$(/usr/libexec/java_home -v 21)" ./mvnw package
cd ../frontend && npm ci
cd ../desktop && cargo tauri dev
```

Tauri 桌面壳会自动生成随机会话令牌、托管 Java 子进程生命周期，并通过本地 IPC 向主窗口安全交付连接信息。

---

## 环境变量配置

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `VERO_DATA_DIR` | macOS: `~/Library/Application Support/Vero`<br>Windows: `%LOCALAPPDATA%\Vero` | 运行数据根目录（存放 SQLite 数据库与隔离 Worktree） |
| `VERO_PORT` | `0`（随机可用端口） | 本地回环监听端口（固定绑定 `127.0.0.1`） |
| `VERO_TOKEN` | 随机 32 字节 Base64URL 令牌 | 会话鉴权令牌，通过 `X-Vero-Token` 请求头传输，不写入日志或 URL |
| `VERO_ORIGINS` | 本地 Vite 5173 与 Tauri Origin | 额外允许的精确 `Origin` 列表（逗号分隔），前端改用其他端口时配置 |
| `VERO_BACKEND_JAR` | 开发构建默认路径 | 供 Tauri 开发壳覆盖待启动的后端 JAR 路径 |

---

## 本地验证与 CI 门禁

GitHub Actions（[`.github/workflows/ci.yml`](.github/workflows/ci.yml)）在 **macOS** 与 **Windows** 双平台上运行以下全量验证：

```bash
# 后端：JDK 21 全量集成测试与打包（9 项集成测试覆盖真实 Git 双仓、SQLite WAL、Flyway、SSE、鉴权与进程取消）
cd backend
JAVA_HOME="$(/usr/libexec/java_home -v 21)" ./mvnw clean test package

# 前端：TypeScript 类型检查、ESLint 与 Vite 生产构建
cd frontend
npm ci
npm run typecheck
npm run lint
npm run build
```

---

## 里程碑与路线图

| 阶段 | 状态 | 核心目标 |
| --- | --- | --- |
| **M0** | ✅ 已完成 | 本地优先全栈架构、Java 21 分层后端、多仓分支/SHA 审批锁、Worktree 隔离、不可变快照（含 `NEW` 文件）、选择性重验、SSE 续读、CLI 三级探针、V1 云雾 Bento 前端与 Demo 沙盒 |
| **M1** | 🚧 规划中 | 看板丝滑拖拽护栏弹窗、AI 终态自动流转与桌面系统通知、高频表单交互增强 |
| **M2** | 📋 规划中 | Diff 行内代码批注锚定与打包重修、设计稿与实拍截图上传及滑块/并排/叠层对比器 |
| **M3** | 📋 规划中 | `jlink` 精简运行时打包、macOS / Windows 安装包分发、Windows Job Object 进程树实机回收验证 |

---

## 延伸文档

- [系统架构与协议设计](docs/ARCHITECTURE.md)
- [V1 云雾 Bento 界面规范](docs/UI-SPEC.md)
- [M0 验收记录与复验报告](docs/M0-VERIFICATION.md)

## 开源许可

本项目基于 [MIT License](LICENSE) 开源。`backend/` 下的 Maven Wrapper 脚本沿用 Apache Maven Wrapper 原始版权与许可声明。
