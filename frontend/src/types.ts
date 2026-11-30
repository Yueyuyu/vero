export type TaskStatus =
  'DRAFT' | 'PLANNING' | 'AWAITING_APPROVAL' | 'PREPARING' | 'EXECUTING' | 'VERIFYING' | 'DONE'
export type Repo = {
  id: string
  name: string
  role: string
  localPath: string
  defaultBranch: string
  devCmd: string
  verifyCmd: string
}
export type Project = {
  id: string
  name: string
  description: string
  notesPath: string
  repos: Repo[]
  modules: { id: string; name: string }[]
}
export type Task = {
  id: string
  projectId: string
  projectName: string
  title: string
  requirement: string
  type: string
  scope: string
  priority: string
  modules: string[]
  iteration: string
  ticket: string
  status: TaskStatus
  branches: Record<string, string>
  tool: string
  plan: string
  planVersion: number
  snapshotVersion: number
  activeRunId: string | null
  problem: string
  updatedAt: string
  createdAt: string
  completedAt: string | null
}
export type Run = {
  id: string
  stage: string
  status: string
  tool: string
  reason: string
  exitCode: number | null
  startedAt: string
}
export type Approval = {
  id: string
  planVersion: number
  tool: string
  branches: Record<string, { baseBranch: string; baseCommitSha: string }>
  allowedPaths: string[]
}
export type Workspace = {
  sizeBytes: number | null
  id: string
  repoId: string
  repoName: string
  title: string
  branchName: string
  worktreePath: string
  status: string
  error: string
}
export type Check = {
  id: string
  repoId: string | null
  title: string
  category: string
  required: boolean
  requiredSource: string
  status: string
  source: string
  evidence: string
  stale: boolean
  snapshotVersion: number
}
export type Detail = Task & {
  repos: Repo[]
  runs: Run[]
  workspaces: Workspace[]
  approvals: Approval[]
  verification: Check[]
}
export type Base = {
  repoId: string
  name: string
  baseBranch: string
  baseCommitSha: string
  branches: string[]
}
export type Snapshot = {
  id: string
  repoId: string
  repoName: string
  version: number
  baseCommitSha: string
  fingerprint: string
  files: { path: string; status: string; patch: string }[]
  diff: string
}
export type Probe = {
  tool: string
  level: number
  version: string
  message: string
  checkedAt: string
}
export type Config = { tool: string; executable: string; proxy: string; noProxy: string }
export type Settings = { tools: string[]; probes: Probe[]; configs: Config[]; dataDir: string }
export type DashboardData = {
  counts: { status: TaskStatus; total: number }[]
  delivered: number
  evidence: { total: number; verified: number }
  tasks: Task[]
  projects: { id: string; name: string }[]
  probes: Probe[]
  workspaces: number
}
export const states: Record<TaskStatus, string> = {
  DRAFT: '草稿',
  PLANNING: '规划中',
  AWAITING_APPROVAL: '待审批',
  PREPARING: '准备工作区',
  EXECUTING: '开发中',
  VERIFYING: '待验收',
  DONE: '已完成',
}
export const types: Record<string, string> = {
  feature: '功能开发',
  bugfix: '缺陷修复',
  refactor: '重构',
  research: '调研',
  chore: '维护',
}
export const scopes: Record<string, string> = {
  fullstack: '全栈',
  backend_only: '后端',
  frontend_only: '前端',
}
export const sources: Record<string, string> = {
  none: '无来源',
  real: '真实服务',
  mock: 'Mock',
  mixed: '混合',
  any: '任意有效来源',
}
export const checkStates: Record<string, string> = {
  pending: '待验证',
  passed: '通过',
  failed: '失败',
  unverified: '未验证',
  na: '不适用',
}
export const roles: Record<string, string> = {
  monorepo: '单仓',
  backend: '后端',
  frontend: '前端',
  shared: '共享',
}
export const date = (v: string) =>
  new Date(v).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
