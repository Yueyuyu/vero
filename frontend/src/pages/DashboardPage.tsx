import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  ChevronRight,
  FolderGit2,
  GitBranch,
  Play,
  Plus,
  Square,
  Terminal,
} from 'lucide-react'
import { go, useAction, useData, useSession } from '../api'
import { DemoBanner, Empty, ErrorBox, Loading, PageHeader } from '../components/Feedback'
import { PriorityBadge, StatusBadge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { date, scopes, types, type DashboardData, type Detail, type Project } from '../types'

const toolLabel = (tool: string) =>
  tool === 'codex' ? 'Codex CLI' : tool === 'agy' ? 'Antigravity' : tool

export function DashboardPage() {
  const q = useData<DashboardData>('/dashboard', 2500)
  const projectsQuery = useData<Project[]>('/projects')
  const act = useAction()
  const demo = useSession((s) => s.demo)

  if (q.isPending) return <Loading />
  if (q.error || !q.data) return <ErrorBox error={q.error} retry={q.refetch} />

  const d = q.data
  const active = d.tasks.find((t) => t.activeRunId)
  const primary = active ?? d.tasks.find((t) => t.status !== 'DONE')
  const activeTasks = d.tasks.filter((t) => t.status !== 'DONE')
  const percent = d.evidence.total
    ? Math.round((d.evidence.verified / d.evidence.total) * 100)
    : null
  const count = (status: string) => d.counts.find((c) => c.status === status)?.total ?? 0

  const handlePrimaryControl = () => {
    if (!primary) return go(demo ? 'tasks' : 'tasks/new')
    if (demo) return go('tasks/' + primary.id)
    if (active?.activeRunId) return act.mutate({ path: '/runs/' + active.activeRunId + '/cancel' })
    if (primary.status === 'DRAFT') return act.mutate({ path: '/tasks/' + primary.id + '/plan' })
    go('tasks/' + primary.id)
  }

  const controlLabel = active
    ? '取消运行'
    : !primary
      ? demo
        ? '查看任务'
        : '新建任务'
      : demo
        ? '查看详情'
        : primary.status === 'DRAFT'
          ? '启动规划'
          : primary.status === 'AWAITING_APPROVAL'
            ? '审阅方案'
            : primary.status === 'VERIFYING'
              ? '查看验收'
              : '打开任务'

  const today = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(new Date())

  const probeReadyCount = d.probes.filter((p) => p.level >= 3).length
  const probeSummary = demo
    ? '演示环境（免探测）'
    : d.probes.length === 0
      ? '尚未探测'
      : `${probeReadyCount}/${d.probes.length} 探针就绪`

  const primaryProject = primary
    ? projectsQuery.data?.find((p) => p.id === primary.projectId)
    : undefined

  return (
    <div className="space-y-4">
      <PageHeader title="仪表盘" subtitle={today}>
        {!demo && (
          <Button onClick={() => go('tasks/new')}>
            <Plus size={15} />
            新建任务
          </Button>
        )}
      </PageHeader>

      <DemoBanner />
      <ErrorBox error={act.error} />

      {/* Row 1: 12-col Hero + Weekly Delivery + Real Evidence Rate */}
      <div className="grid grid-cols-12 gap-4">
        <section className="hero-ambient bento-card col-span-12 flex items-center justify-between gap-4 p-5 lg:col-span-6">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-500">
                <Activity size={14} className="text-[#1677FF]" />
                任务主控
              </span>
              {primary ? (
                <StatusBadge state={primary.status} />
              ) : (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-500">
                  待启动
                </span>
              )}
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100/90 text-xs font-bold text-slate-700">
                {primary ? scopes[primary.scope] || '任务' : 'Vero'}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[17px] font-bold tracking-tight text-slate-900">
                  {primary?.title ?? '当前没有活跃任务'}
                </h2>
                {primary ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-white/90 px-2 py-0.5 text-[11px] font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      <FolderGit2 size={11} className="text-slate-400" />
                      {primary.projectName}
                    </span>
                    {Object.entries(primary.branches)
                      .slice(0, 3)
                      .map(([repoId, branch]) => {
                        const repoName = primaryProject?.repos.find((r) => r.id === repoId)?.name
                        return (
                          <span
                            key={repoId}
                            className="inline-flex items-center gap-1 rounded-md bg-white/90 px-2 py-0.5 font-mono text-[11px] text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                          >
                            <GitBranch size={10} className="text-slate-400" />
                            {repoName ? `${repoName}: ${branch}` : branch}
                          </span>
                        )
                      })}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">
                    绑定本机 Git 项目仓库并创建任务，即可进入规划、审批与隔离执行流程。
                  </p>
                )}
              </div>
            </div>

            {primary && (
              <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
                <div>
                  <div className="text-slate-400">{active?.activeRunId ? '运行耗时' : '最近更新'}</div>
                  <div className="mt-0.5 text-[13px] font-semibold text-slate-800 tabular-nums">
                    {active?.activeRunId ? (
                      <Elapsed id={active.id} run={active.activeRunId} />
                    ) : (
                      date(primary.updatedAt)
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">执行引擎</div>
                  <div className="mt-0.5 text-[13px] font-semibold text-slate-800">
                    {toolLabel(primary.tool)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">类型与优先级</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                    <span>{types[primary.type] || primary.type}</span>
                    <PriorityBadge priority={primary.priority} />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex shrink-0 flex-col items-center gap-1.5 pr-1">
            <button
              type="button"
              aria-label={controlLabel}
              title={controlLabel}
              disabled={act.isPending}
              onClick={handlePrimaryControl}
              className="flex h-[60px] w-[60px] items-center justify-center rounded-full bg-[#1677FF] text-white shadow-[0_10px_24px_rgba(22,119,255,0.34)] transition hover:bg-[#0958D9] active:scale-95 disabled:opacity-50"
            >
              {active ? (
                <Square size={21} fill="currentColor" />
              ) : !primary ? (
                <Plus size={25} />
              ) : !demo && primary.status === 'DRAFT' ? (
                <Play size={24} fill="currentColor" className="translate-x-0.5" />
              ) : (
                <ArrowRight size={24} />
              )}
            </button>
            <span className="text-[11px] font-medium text-slate-500">{controlLabel}</span>
          </div>
        </section>

        <section className="bento-card col-span-12 flex flex-col justify-between p-5 sm:col-span-6 lg:col-span-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium text-slate-600">本周交付</span>
            <span className="tabular-nums text-slate-400">活跃 {activeTasks.length} 项</span>
          </div>
          <div className="my-2">
            <div className="text-[28px] font-bold leading-tight text-slate-900 tabular-nums">
              {d.delivered}{' '}
              <span className="text-sm font-medium text-slate-400">项任务</span>
            </div>
            <div className="mt-0.5 text-xs text-slate-400">
              已完成并归档至「历史」中心
            </div>
          </div>
          <svg className="h-10 w-full" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="vero-delivery-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1677FF" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#1677FF" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0 34 C35 30, 55 16, 85 22 C115 28, 140 10, 170 15 C185 18, 194 20, 200 16 L200 40 L0 40 Z"
              fill="url(#vero-delivery-fill)"
            />
            <path
              d="M0 34 C35 30, 55 16, 85 22 C115 28, 140 10, 170 15 C185 18, 194 20, 200 16"
              fill="none"
              stroke="#1677FF"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </section>

        <section className="bento-card col-span-12 flex flex-col justify-between p-5 sm:col-span-6 lg:col-span-3">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium text-slate-600">实测证据率</span>
            <span className="tabular-nums text-slate-400">本周共 {d.evidence.total} 项</span>
          </div>
          <div className="my-2">
            <div className="text-[28px] font-bold leading-tight text-slate-900 tabular-nums">
              {percent === null ? (
                '—'
              ) : (
                <>
                  {percent}
                  <span className="text-sm font-medium text-slate-400">%</span>
                </>
              )}
            </div>
            <div className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {d.evidence.verified} / {d.evidence.total} 项具备真实通过证据
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-[#1677FF] transition-all duration-300"
                style={{ width: `${percent ?? 0}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
              <span>真实通过 {percent ?? 0}%</span>
              <span>待补/其他 {percent === null ? 0 : 100 - percent}%</span>
            </div>
          </div>
        </section>
      </div>

      {/* Row 2: 4 Quick Status Bento Cards */}
      <div className="grid grid-cols-12 gap-4">
        <div className="bento-card col-span-6 flex items-center justify-between p-4 lg:col-span-3">
          <div>
            <div className="text-xs text-slate-400">待人工审批</div>
            <div className="mt-0.5 text-[22px] font-bold text-[#1677FF] tabular-nums">
              {count('AWAITING_APPROVAL')}
            </div>
          </div>
          <Button variant="soft" size="sm" onClick={() => go('tasks')}>
            去审批
          </Button>
        </div>

        <div className="bento-card col-span-6 flex items-center justify-between p-4 lg:col-span-3">
          <div>
            <div className="text-xs text-slate-400">待验收 / 重验</div>
            <div className="mt-0.5 text-[22px] font-bold text-amber-600 tabular-nums">
              {count('VERIFYING')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => go('tasks')}
            className="h-8 rounded-full bg-amber-50 px-3 text-xs font-medium text-amber-700 transition hover:bg-amber-100"
          >
            去验收
          </button>
        </div>

        <div className="bento-card col-span-6 flex items-center justify-between p-4 lg:col-span-3">
          <div>
            <div className="text-xs text-slate-400">就绪 Worktree</div>
            <div className="mt-0.5 text-[22px] font-bold text-emerald-600 tabular-nums">
              {d.workspaces}
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => go('tools')}>
            管理
          </Button>
        </div>

        <div className="bento-card col-span-6 flex items-center justify-between gap-2 p-4 lg:col-span-3">
          <div className="min-w-0">
            <div className="text-xs text-slate-400">本机 CLI 探针</div>
            <div className="mt-1 truncate text-[13px] font-semibold text-slate-800">
              {probeSummary}
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => go('tools')}>
            详情
          </Button>
        </div>
      </div>

      {/* Row 3: Active Tasks Table (8 cols) + Bound Projects & CLI Quick View (4 cols) */}
      <div className="grid grid-cols-12 gap-4">
        <section className="bento-card col-span-12 space-y-3 p-5 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-slate-900">
              当前活跃任务
            </h2>
            <a
              href="#/tasks"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1677FF] hover:underline"
            >
              打开看板
              <ChevronRight size={14} />
            </a>
          </div>

          {activeTasks.length === 0 ? (
            <Empty
              action={
                !demo ? (
                  <Button size="sm" onClick={() => go('tasks/new')}>
                    <Plus size={14} />
                    新建第一个任务
                  </Button>
                ) : undefined
              }
            >
              暂无进行中的任务
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-slate-100 text-xs text-slate-400">
                    <th className="whitespace-nowrap pb-2.5 pr-3 font-medium">任务与分类</th>
                    <th className="whitespace-nowrap pb-2.5 pr-3 font-medium">基准分支</th>
                    <th className="whitespace-nowrap pb-2.5 pr-3 font-medium">状态</th>
                    <th className="whitespace-nowrap pb-2.5 text-right font-medium">端别</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeTasks.slice(0, 6).map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => go('tasks/' + t.id)}
                      className="cursor-pointer transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-800">{t.title}</span>
                          <PriorityBadge priority={t.priority} />
                        </div>
                        <div className="mt-0.5 text-xs text-slate-400 tabular-nums">
                          {t.projectName} / {types[t.type] || t.type}
                          {t.ticket ? ` / ${t.ticket}` : ''} / {date(t.updatedAt)}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(t.branches).map(([rid, branch]) => (
                            <span
                              key={rid}
                              className="inline-flex items-center gap-1 rounded-md bg-[#F4F6FA] px-2 py-0.5 font-mono text-[11px] text-slate-600"
                            >
                              <GitBranch size={10} className="text-slate-400" />
                              {branch}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <StatusBadge state={t.status} />
                      </td>
                      <td className="whitespace-nowrap py-3 text-right text-xs text-slate-600">
                        {scopes[t.scope] || t.scope}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bento-card col-span-12 space-y-4 p-5 lg:col-span-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-slate-900">已绑定项目</h2>
              <a
                href="#/projects"
                className="inline-flex items-center gap-0.5 text-xs text-slate-400 transition hover:text-slate-700"
              >
                管理
                <ChevronRight size={13} />
              </a>
            </div>

            {projectsQuery.error ? (
              <ErrorBox error={projectsQuery.error} retry={projectsQuery.refetch} />
            ) : !projectsQuery.data || projectsQuery.data.length === 0 ? (
              <div className="rounded-2xl bg-[#F4F6FA] p-3.5 text-xs text-slate-500">
                暂未绑定项目仓库
              </div>
            ) : (
              <div className="space-y-2.5">
                {projectsQuery.data.slice(0, 3).map((p) => (
                  <div key={p.id} className="space-y-1.5 rounded-2xl bg-[#F4F6FA] p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-slate-800">{p.name}</span>
                      <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#1677FF]">
                        {p.repos.length > 1 ? `分仓 ${p.repos.length} 仓` : '单仓'}
                      </span>
                    </div>
                    <div className="space-y-0.5 font-mono text-[11px] text-slate-500">
                      {p.repos.map((r) => (
                        <div key={r.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{r.name}</span>
                          <span className="shrink-0 text-slate-700">{r.defaultBranch}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>本机 CLI 工具</span>
              <a href="#/tools" className="text-[#1677FF] hover:underline">
                探测配置
              </a>
            </div>
            <div className="space-y-2">
              {['codex', 'agy'].map((name) => {
                const probe = d.probes.find((p) => p.tool === name)
                const ready = probe && probe.level >= 3
                return (
                  <div
                    key={name}
                    className="flex items-center justify-between gap-2.5 rounded-xl bg-[#F8FAFC] px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Terminal size={14} className="shrink-0 text-slate-500" />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800">{toolLabel(name)}</div>
                        <div className="truncate font-mono text-[11px] text-slate-400">
                          {probe?.version || (demo ? '演示模式' : '未探测')}
                        </div>
                      </div>
                    </div>
                    <span
                      className={
                        ready
                          ? 'shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums'
                          : 'shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 tabular-nums'
                      }
                    >
                      {probe ? `${probe.level}/3` : '未探测'}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

function Elapsed({ id, run }: { id: string; run: string }) {
  const result = useData<Detail>('/tasks/' + id)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const start = result.data?.runs.find((r) => r.id === run)?.startedAt
  if (!start) return <span>运行中</span>
  const totalSec = Math.max(0, Math.floor((now - Date.parse(start)) / 1000))
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0')
  const ss = String(totalSec % 60).padStart(2, '0')
  return <span className="font-mono">{mm}:{ss}</span>
}
