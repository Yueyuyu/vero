# Vero

Vero 是一款本地优先的全栈开发与验收工作台。它调用开发者已配置的 Codex 或 Antigravity，为同一需求的多个 Git 仓库锁定基准分支、隔离执行、记录改动，再把验收证据绑定到对应快照。

## 运行条件

| 组件 | 条件 |
| --- | --- |
| 后端 | JDK 21、Git。仓库提供 Maven Wrapper 3.3.4，下载并校验 Maven 3.9.16。 |
| 前端 | Node.js 24 LTS 或兼容版本、npm。依赖锁定在 package-lock.json。 |
| 本地工具 | 按需安装并登录 Codex CLI 或 Antigravity CLI。默认配置通过 PATH 发现工具，设置页可以指定可执行文件及其代理。 |
| 桌面开发 | Tauri 2 的平台前置条件、Rust/Cargo、Tauri CLI 和 JDK 21。浏览器入口可独立开发。 |

## 启动浏览器工作台

macOS 在两个终端分别启动后端和前端。先自行选取一次性开发令牌，以隐藏输入交给后端，并在浏览器连接表单输入同一值。端口 8765 仅作本地开发示例，未指定时后端绑定随机端口。

~~~sh
cd backend
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
export VERO_PORT=8765
printf 'Vero development token: '
read -rs VERO_TOKEN
printf '\n'
export VERO_TOKEN
./mvnw spring-boot:run
~~~

~~~sh
cd frontend
npm ci
npm run dev
~~~

打开 [本地 Vite 工作台](http://127.0.0.1:5173)，将服务地址填写为本机 HTTP 地址和实际端口。就绪消息形如 `{"event":"vero.ready","port":8765}`。令牌通过请求头传输，网页刷新沿用本标签页的会话。

Windows PowerShell 需要预先将 `JAVA_HOME` 指向 JDK 21。在 `backend` 中运行以下命令，前端仍使用上面的 npm 命令。

~~~powershell
$env:VERO_PORT = "8765"
$env:VERO_TOKEN = [System.Net.NetworkCredential]::new("", (Read-Host "Vero development token" -AsSecureString)).Password
.\mvnw.cmd spring-boot:run
~~~

## 运行一项分仓任务

1. 在“项目”绑定前后端两个本地 Git 根目录，分别读取分支并设置默认值。添加业务模块后新建任务。
2. 从任务详情启动规划，或直接填写并保存方案。在审批页逐仓查看基准分支和 SHA，选定执行工具后批准。所有仓都准备好才会派发执行。
3. 在“执行日志”查看实时事件并按需取消。成功后，在“分仓 Diff 与批注”按仓核对修改与带 `NEW` 标记的新文件。
4. 验收时分开填写状态、证据来源和观测结果。在 Diff 页可以选择部分仓打回修复。新快照会使受影响的通过项回到待重验，其余证据延续到新版本。
5. 必验项满足最新快照与来源要求后，人工确认完成。归档记录可按条件检索并生成本周 Markdown 周报。

可以在“工具与设置”打开独立虚构数据，预览导航与历史。离线演练真实 Git 流程时，给后端指定一个独立 `VERO_DATA_DIR` 并显式设置 `SPRING_PROFILES_ACTIVE=mock`，在临时测试仓选择 `fixture` 工具。它会在任务 Worktree 写入 `contract.txt` 和 `delivery-note.md`。默认生产配置可用的执行器为 Codex 与 Antigravity。

## 数据与桌面入口

| 配置 | 用途 |
| --- | --- |
| `VERO_DATA_DIR` | 覆盖运行数据根目录。macOS 默认 `~/Library/Application Support/Vero`，Windows 默认 `%LOCALAPPDATA%\Vero`。 |
| `VERO_PORT` | 默认 0，由操作系统分配实际端口。监听地址固定为 IPv4 回环。 |
| `VERO_TOKEN` | 开发者可提供会话令牌。缺省时后端随机生成，桌面壳为每次启动传入单独的随机值。 |
| `VERO_ORIGINS` | 开发时增加允许的精确 Origin，以逗号分隔。 |
| `VERO_BACKEND_JAR` | Tauri 开发壳启动的后端 JAR，可覆盖默认开发构建路径。 |

桌面开发先在 `backend` 使用 JDK 21 执行 `./mvnw package`，再在 `frontend` 执行 `npm ci`。保持 JDK 21 的 `JAVA_HOME`，从 `desktop` 执行 `cargo tauri dev`。壳管理 Java 子进程，从标准输出读取实际端口，在本地 IPC 中向主窗口交付连接信息。可分发的 jlink 运行时和安装包属于 M3。

数据库、快照与执行日志保存在本机。Worktree 会在原 Git 仓登记关联元数据。所选 CLI 的模型请求和凭证由该工具的现有设置管理。生产环境调用前可先在工具页查看三级探测和代理配置。

## 验证

~~~sh
cd backend
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
./mvnw test
~~~

~~~sh
cd frontend
npm ci
npx tsc --noEmit
npm run lint
npm run build
~~~

后端集成测试使用临时双仓、真实 Git、SQLite、Flyway、HTTP/SSE 和单独的测试 CLI 子进程。CI 对 macOS 与 Windows 分别运行后端测试和前端静态门禁。功能边界、协议与复核结果见 [架构](docs/ARCHITECTURE.md)、[界面规范](docs/UI-SPEC.md) 和 [M0 验收记录](docs/M0-VERIFICATION.md)。

## 许可证

项目采用 [MIT License](LICENSE)。Maven Wrapper 脚本沿用 Apache Maven Wrapper 的版权与许可声明。
