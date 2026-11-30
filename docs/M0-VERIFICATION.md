# M0 验收记录

macOS 浏览器联调完成了一项双仓需求的审批、执行、验收和二次修复。一次人工批准锁定两个不同的基准提交。只修复后端后，后端门禁和跨仓契约需要重验，前端门禁的通过记录延续到快照 #2。

## 已实现

项目提供 Java 21 / Spring Boot 4.2.0 后端、React 19 工作台、Tauri 2 开发壳和 macOS / Windows CI 配置。运行数据使用本机 SQLite，Git 改动在各仓独立 Worktree 中产生。接口、数据表和状态机见[架构说明](ARCHITECTURE.md)，五个页面的职责见[界面规范](UI-SPEC.md)。

## 已验证

### 构建和集成测试

| 工作目录 | 实际命令 | 结果 |
| --- | --- | --- |
| backend | `JAVA_HOME="$(/usr/libexec/java_home -v 21)" ./mvnw -B -ntp test` | 退出 0。OpenJDK 21.0.2，9 项测试，0 失败、0 错误、0 跳过。 |
| backend | `JAVA_HOME="$(/usr/libexec/java_home -v 21)" ./mvnw -B -ntp package` | 退出 0。生成的开发 JAR 启动了默认配置与 mock 配置两个隔离实例。 |
| frontend | `npm ci --no-audit --no-fund`、`npx tsc --noEmit`、`npm run lint`、`npm run build` | 均退出 0。Node 26.13.1、npm 11.20.0、Vite 8.4.0，生产构建转换 2,296 个模块。npm 提示可选依赖 fsevents 的安装脚本未获授权。 |
| desktop | 用 Tauri 2 官方 JSON Schema 校验 tauri.conf.json | 配置通过校验。 |

后端测试使用临时 Git 仓、真实 SQLite/Flyway、HTTP、SSE 和真实子进程。test / mock 配置中的 FakeCliAdapter 决定子进程写哪些文件、何时阻塞或返回终态，使测试可离线复跑。正常配置仅注册 Codex 和 Antigravity。断言和虚构数据的生成方式在[集成测试](../backend/src/test/java/dev/vero/WorkflowIntegrationTest.java)中。

### 双仓实测

Chrome 连接 Vite 与本机后端。两个源仓的默认分支都是 main，在任务审批页逐仓覆盖分支并保存为方案 v2。批准前、执行后和仅修复后端后，后端返回了以下记录。短 SHA 来自本次虚构仓库。

| 仓库 | 审批锁定 | 快照 #1 | 快照 #2 |
| --- | --- | --- | --- |
| demo-api | develop · `f00ff5880c` | contract.txt 为 MODIFIED，未跟踪的 delivery-note.md 为 NEW | 改动指纹变化 |
| demo-web | release/v3 · `b1871cbbab` | contract.txt 为 MODIFIED，未跟踪的 delivery-note.md 为 NEW | 改动指纹与 #1 相同 |

成功终态产生快照并将任务推入 VERIFYING。浏览器在快照 #1 上把三项验收均记为 passed。修复后，接口契约和 demo-api 静态门禁变为 pending，带有 stale 标记并保留 #1 的证据。demo-web 静态门禁维持 passed，证据绑定到 #2。此时完成按钮处于禁用状态。记录里的证据来源值用于验证业务规则，项目内容和 CLI 产出均为测试夹具。

| 边界 | 实际观察 |
| --- | --- |
| 审批幂等与基准漂移 | 重提同一审批键返回同一运行，任务只有一条执行记录。批准前移动任一参与仓的分支头，旧审批收到 HTTP 409。 |
| Worktree 准备失败 | 第二仓目标目录被占用时，任务留在 PREPARING，记录具体仓的错误，第一仓没有产生执行产物。处理冲突并重新确认后可成功生成快照。 |
| 快照完整性 | 已提交、暂存、未暂存、未跟踪文件均进入对应快照。已暂存后又在工作区还原的改动仍可见。忽略文件排除，内容相同时重复计算得到相同指纹。 |
| 鉴权与续读 | 健康接口对正确、缺少和错误令牌分别返回 200、401、401。未受信的 Origin 或 Host 各返回 403。携带令牌的 SSE 收到编号 1 和结束事件，以 Last-Event-ID 1 重连从 2 继续。两个服务实例的就绪行和服务日志均未包含本次会话令牌。 |
| 取消与硬超时 | 仪表盘取消后运行显示 cancelled，任务保留 EXECUTING，快照数为 0。集成测试核对真实子进程 PID 已退出，并覆盖忽略 INT/TERM 的进程组和单独的外层超时。 |
| 完成与归档 | 旧版本验收更新返回 409。要求 real 的必验项填写 mock 时，完成请求返回 409。重新登记最新有效证据后任务进入 DONE。清理有未保存改动的 Worktree 被拒绝，清理干净的 Worktree 后历史快照仍可读取。 |

### 真实 CLI 和页面

生产配置的服务通过 `POST /api/tools/codex/probe` 调用了本机 Codex。首次请求在第三级等待超时。为该工具配置本机代理后，可执行文件、参数兼容和真实请求三项通过，回显 `VERO_PROBE_OK`。工具版本为 `codex-cli 0.171.0-alpha.13.2`。同一探测也从工具设置页触发，仪表盘显示 3/3。

浏览器验证覆盖五个一级入口、读取双仓 SHA、订阅日志、查看 NEW 文件、待重验提示、周报复制、项目和任务增删改、项目双击保存去重、看板审批护栏及 Demo 数据隔离。桌面 1440 × 900 与手机 390 × 844 均完成核对。主页与任务页在手机上页面宽度均为 390 像素。

正常流程的浏览器记录中，Console 错误和 HTTP 错误均为 0。导航、切换筛选和重新取数时，旧请求由客户端主动撤销，记录为 ERR_ABORTED。错误态测试单独注入一次 HTTP 503，页面显示重试，恢复真实服务后读回归档数据。

## 未验证与后续里程碑

- 本机缺少 rustc / cargo，Tauri 原生窗口编译、启动和 IPC 端到端握手待 Rust 环境验证。
- Windows 实机进程树取消、原生界面与远端 CI 尚未运行。Windows / macOS 矩阵已写入[工作流](../.github/workflows/ci.yml)。
- 本轮真实模型请求覆盖 Codex 探针。Antigravity 的结构化中断路径已用协议样本验证，两种工具对实际项目的完整开发任务，以及可选的个人工作流脚本体检，均未实跑。
- M1 完善拖拽体验与系统通知。M2 交付行内批注定位、图片上传与截图对比。M3 交付 jlink 运行时、安装包及其重启验证。

## 架构与界面重构复验补充

在 M0 基础上完成两项结构性整理并全量复验通过：
- **后端标准分层**：拆分为 `controller`、`service`、`repository`、`dto`、`config`、`util` 与 `service/adapter`，清理原有平铺类，JDK 21 `./mvnw clean test package` 9/9 通过（0 失败、0 错误、0 跳过）。
- **前端 Tailwind v4 + shadcn/ui 重构**：移除千行手写 CSS，按 5 页与 5 步工作台拆清模块目录，全部下拉替换为自定义无障碍 `VeroSelect`（DOM 原生 `<select>` 为 0），新增演示模式只读说明条与一键切换。复跑 `npm run typecheck && npm run lint && npm run build` 全绿，内置浏览器实测桌面 `1440 × 900` 与窄屏 `768 × 900` 全部页面，0 Console 报错、0 非预期 HTTP 4xx/5xx、无横向溢出。
