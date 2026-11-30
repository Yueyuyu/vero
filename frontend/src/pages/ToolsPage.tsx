import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import {
  Boxes,
  Check,
  Database,
  FlaskConical,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Terminal,
  Trash2,
} from 'lucide-react'
import { cache, request, useAction, useData, useSession } from '../api'
import {
  DemoBanner,
  Empty,
  ErrorBox,
  Field,
  Loading,
  PageHeader,
  TextInput,
} from '../components/Feedback'
import { Button } from '../components/ui/button'
import { Switch } from '../components/ui/switch'
import { cn } from '../components/ui/utils'
import type { Config, Settings, Workspace } from '../types'

export function ToolsPage() {
  const q = useData<Settings>('/tools')
  const ws = useData<Workspace[]>('/workspaces')
  const demo = useSession((s) => s.demo)
  const select = useSession((s) => s.select)
  const reset = useAction()
  const clean = useAction()

  const health = useMutation({
    mutationFn: () =>
      request<{ available: boolean; exitCode?: number; message: string }>(
        '/tools/workflow-check',
        'POST',
      ),
  })

  const toggleDemo = (next: boolean) => {
    if (next) {
      reset.mutate({ path: '/demo/reset' }, { onSuccess: () => select(true) })
    } else {
      select(false)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="工具与设置"
        subtitle="本机 CLI 三级探测、代理与 NO_PROXY 透传、Worktree 空间回收及工作流体检"
      />

      <DemoBanner message="演示模式下不探测或修改本机 CLI 与真实 Worktree；可随时用下方开关切回本地工作区。" />

      {q.error ? (
        <ErrorBox error={q.error} retry={q.refetch} />
      ) : q.isPending ? (
        <Loading />
      ) : (
        <div className="grid grid-cols-12 gap-4">
          {/* CLI 3-stage probe cards */}
          {demo ? (
            <section className="bento-card col-span-12 p-5">
              <div className="mb-3 flex items-center gap-2">
                <Terminal size={17} className="text-[#1677FF]" />
                <h2 className="text-[15px] font-semibold text-slate-900">本机 CLI 工具</h2>
              </div>
              <Empty>演示工作区完全隔离本机执行器配置，切回本地工作区即可探测 Codex CLI 与 Antigravity CLI。</Empty>
            </section>
          ) : (
            q.data.configs.map((cfg) => (
              <ToolProbeCard key={cfg.tool} cfg={cfg} data={q.data} />
            ))
          )}

          {/* Demo Mode Bento Card */}
          <section className="bento-card col-span-12 flex flex-col justify-between space-y-4 p-5 lg:col-span-6">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <FlaskConical size={17} className="text-[#1677FF]" />
                  <h2 className="text-[15px] font-semibold text-slate-900">演示工作区（Demo Mode）</h2>
                </div>
                <p className="text-xs leading-relaxed text-slate-500">
                  独立沙盒表内展示虚构双仓项目与选择性重验快照，与本机真实业务数据彻底隔离。
                </p>
              </div>
              <Switch
                label="切换演示工作区"
                checked={demo}
                disabled={reset.isPending}
                onCheckedChange={toggleDemo}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">
                当前数据源：
                <strong className="ml-1 font-semibold text-slate-800">
                  {demo ? '虚构演示数据（只读）' : '本机真实工作区'}
                </strong>
              </span>
              {demo && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={reset.isPending}
                  onClick={() => reset.mutate({ path: '/demo/reset' })}
                >
                  <RefreshCw size={13} />
                  重置演示数据
                </Button>
              )}
            </div>
            <ErrorBox error={reset.error} />
          </section>

          {/* Personal Workflow Health Check Bento Card */}
          <section className="bento-card col-span-12 flex flex-col justify-between space-y-3 p-5 lg:col-span-6">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={17} className="text-emerald-600" />
                  <h2 className="text-[15px] font-semibold text-slate-900">个人工作流体检</h2>
                </div>
                <p className="text-xs leading-relaxed text-slate-500">
                  只读执行 <code className="rounded bg-[#F4F6FA] px-1.5 py-0.5 font-mono text-[11px]">~/.agents/sync.sh --check</code> 核验本地规则与技能同步状态。
                </p>
              </div>
              {!demo && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={health.isPending}
                  onClick={() => health.mutate()}
                >
                  <RefreshCw size={13} className={health.isPending ? 'animate-spin' : ''} />
                  {health.isPending ? '检查中...' : '运行只读检查'}
                </Button>
              )}
            </div>

            {health.data && (
              <pre
                role="status"
                className="max-h-36 overflow-auto whitespace-pre-wrap rounded-2xl bg-[#F4F6FA] p-3 font-mono text-[11px] leading-relaxed text-slate-700"
              >
                {health.data.message}
              </pre>
            )}
            <ErrorBox error={health.error} />
          </section>

          {/* Local Storage & Worktree Reclamation */}
          <section className="bento-card col-span-12 space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Database size={17} className="text-[#1677FF]" />
                  <h2 className="text-[15px] font-semibold text-slate-900">
                    本机数据隔离目录与 Git Worktree 管理
                  </h2>
                </div>
                <p className="break-all font-mono text-xs text-slate-400">{q.data.dataDir}</p>
              </div>
              {ws.data && (
                <span className="rounded-full bg-[#F4F6FA] px-3 py-1 text-xs font-medium text-slate-600 tabular-nums">
                  {ws.data.length} 条记录
                </span>
              )}
            </div>

            {ws.error ? (
              <ErrorBox error={ws.error} retry={ws.refetch} />
            ) : ws.isPending ? (
              <Loading />
            ) : ws.data.length === 0 ? (
              <Empty>暂无隔离 Worktree 记录</Empty>
            ) : (
              <div className="divide-y divide-slate-100">
                {ws.data.map((w) => (
                  <div
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F4F6FA] text-slate-500">
                        <Boxes size={16} />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="font-semibold text-slate-800">{w.repoName}</strong>
                          <span className="text-slate-300">/</span>
                          <span className="truncate text-slate-600">{w.title}</span>
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10.5px] font-medium',
                              w.status === 'ready'
                                ? 'bg-emerald-50 text-emerald-700'
                                : w.status === 'removed'
                                  ? 'bg-slate-100 text-slate-500'
                                  : 'bg-amber-50 text-amber-700',
                            )}
                          >
                            {w.status}
                          </span>
                        </div>
                        <div className="break-all font-mono text-[11px] text-slate-400 tabular-nums">
                          {w.branchName} /{' '}
                          {w.sizeBytes == null
                            ? '大小未知'
                            : `${(w.sizeBytes / 1024 / 1024).toFixed(2)} MB`}
                        </div>
                      </div>
                    </div>

                    {!demo && w.status !== 'removed' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={clean.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              '确认回收此 Worktree？Git 会自动保护含未保存改动的目录，历史快照与验收记录不受影响。',
                            )
                          ) {
                            clean.mutate({ path: '/workspaces/' + w.id, method: 'DELETE' })
                          }
                        }}
                      >
                        <Trash2 size={13} />
                        清理 Worktree
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <ErrorBox error={clean.error} />
          </section>
        </div>
      )}
    </div>
  )
}

function ToolProbeCard({ cfg, data }: { cfg: Config; data: Settings }) {
  const act = useAction()
  const [openConfig, setOpenConfig] = useState(false)
  const [executable, setExecutable] = useState(cfg.executable)
  const [proxy, setProxy] = useState(cfg.proxy)
  const [noProxy, setNoProxy] = useState(cfg.noProxy)

  const probe = data.probes.find((p) => p.tool === cfg.tool)
  const runProbe = useMutation({
    mutationFn: () => request('/tools/' + cfg.tool + '/probe', 'POST'),
    onSuccess: () => cache.invalidateQueries(),
  })

  const saveConfig = (e: FormEvent) => {
    e.preventDefault()
    act.mutate(
      {
        path: '/tools/' + cfg.tool,
        method: 'PUT',
        body: { executable, proxy, noProxy },
      },
      { onSuccess: () => setOpenConfig(false) },
    )
  }

  const passedAll = probe && probe.level >= 3
  const stepNames = [
    { title: '1. 可执行文件', hint: '命令查找' },
    { title: '2. 参数兼容', hint: cfg.tool === 'codex' ? 'exec --json' : 'stream-json' },
    { title: '3. 真实探针', hint: 'VERO_PROBE_OK' },
  ]

  return (
    <section className="bento-card col-span-12 space-y-4 p-5 lg:col-span-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] font-bold text-slate-900">
              {cfg.tool === 'codex' ? 'Codex CLI' : 'Antigravity CLI (agy)'}
            </h2>
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums',
                passedAll
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-slate-100 text-slate-500',
              )}
            >
              {probe ? `${probe.level}/3 探针` : '尚未探测'}
            </span>
          </div>
          <div className="truncate font-mono text-xs text-slate-400">
            {probe?.version || '使用本机登录态与隔离环境变量'}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={() => setOpenConfig((v) => !v)}>
            <Settings2 size={13} />
            配置
          </Button>
          <Button
            variant="soft"
            size="sm"
            disabled={runProbe.isPending}
            onClick={() => runProbe.mutate()}
          >
            {runProbe.isPending ? '探测中...' : '运行探测'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs">
        {stepNames.map((step, i) => {
          const ok = probe && probe.level > i
          return (
            <div
              key={step.title}
              className={cn(
                'rounded-2xl p-3 transition',
                ok ? 'bg-emerald-50 text-emerald-800' : 'bg-[#F4F6FA] text-slate-500',
              )}
            >
              <div className="flex items-center justify-between gap-1 font-semibold">
                <span className="truncate">{step.title}</span>
                {ok && <Check size={13} className="shrink-0 text-emerald-600" />}
              </div>
              <div className="mt-0.5 truncate font-mono text-[11px] opacity-80">{step.hint}</div>
            </div>
          )
        })}
      </div>

      {probe?.message && (
        <div className="break-all rounded-xl bg-[#F8FAFC] px-3 py-2 font-mono text-[11px] text-slate-500">
          {probe.message}
        </div>
      )}

      <ErrorBox error={runProbe.error} />

      {openConfig && (
        <form onSubmit={saveConfig} className="space-y-3 border-t border-slate-100 pt-4">
          <Field label="可执行文件路径" hint="留空则自动探测">
            <TextInput
              value={executable}
              onChange={(e) => setExecutable(e.target.value)}
              placeholder="/opt/homebrew/bin/..."
            />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="代理 URL" hint="不含账密">
              <TextInput
                value={proxy}
                onChange={(e) => setProxy(e.target.value)}
                placeholder="http://127.0.0.1:7890"
              />
            </Field>
            <Field label="NO_PROXY">
              <TextInput
                value={noProxy}
                onChange={(e) => setNoProxy(e.target.value)}
                placeholder="127.0.0.1,localhost"
              />
            </Field>
          </div>
          <ErrorBox error={act.error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpenConfig(false)}>
              取消
            </Button>
            <Button type="submit" size="sm" disabled={act.isPending}>
              保存配置
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}
