import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ClipboardCheck,
  FileDiff,
  FileText,
  GitBranch,
  Image,
  LockKeyhole,
  Play,
  Plus,
  RotateCcw,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react'
import { go, request, useAction, useData, useEvents, useSession } from '../api'
import {
  DemoBanner,
  Empty,
  ErrorBox,
  Field,
  Loading,
  TextArea,
  TextInput,
} from '../components/Feedback'
import { PriorityBadge, StatusBadge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { VeroSelect } from '../components/ui/select'
import { cn } from '../components/ui/utils'
import {
  checkStates,
  date,
  scopes,
  sources,
  types,
  type Base,
  type Check as VerificationItem,
  type Detail,
  type Run,
  type Settings,
  type Snapshot,
} from '../types'

const steps = [
  { id: 0, name: '需求', icon: FileText },
  { id: 1, name: '方案与分支审批', icon: GitBranch },
  { id: 2, name: '执行日志', icon: Terminal },
  { id: 3, name: '分仓 Diff', icon: FileDiff },
  { id: 4, name: '验收清单与截图', icon: ClipboardCheck },
]

export function TaskDetailPage({ id, panel }: { id: string; panel?: string }) {
  const q = useData<Detail>('/tasks/' + id, 1500)
  if (q.error) return <ErrorBox error={q.error} retry={q.refetch} />
  if (!q.data) return <Loading />
  return <Workbench task={q.data} panel={panel} />
}

function Workbench({ task: t, panel }: { task: Detail; panel?: string }) {
  const initialStep =
    panel === 'plan'
      ? 1
      : panel === 'logs'
        ? 2
        : panel === 'diff'
          ? 3
          : panel === 'verify'
            ? 4
            : t.status === 'DRAFT'
              ? 0
              : t.activeRunId
                ? 2
                : t.status === 'VERIFYING' || t.status === 'DONE'
                  ? 4
                  : 1

  const [step, setStep] = useState(initialStep)
  const demo = useSession((s) => s.demo)
  const act = useAction()
  const prefix = '/tasks/' + t.id
  const latestApproval = t.approvals[0]

  return (
    <div className="space-y-4">
      <DemoBanner message="当前为演示模式只读档案，可完整浏览需求、批准方案、执行日志、分仓 Diff 与验收清单。" />

      {/* Workbench Header + Step Tabs + Approval Lock Strip */}
      <section className="bento-card space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <a
                href="#/tasks"
                className="inline-flex items-center gap-1 font-medium text-[#1677FF] hover:underline"
              >
                <ArrowLeft size={13} />
                返回任务看板
              </a>
              <span className="text-slate-300">|</span>
              <span className="font-medium text-slate-700">{t.projectName}</span>
              {t.ticket && (
                <>
                  <span className="text-slate-300">/</span>
                  <span className="font-mono text-slate-600">{t.ticket}</span>
                </>
              )}
              <span className="text-slate-300">/</span>
              <span>{types[t.type] || t.type}</span>
              <span className="text-slate-300">/</span>
              <span>{scopes[t.scope] || t.scope}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[20px] font-bold tracking-tight text-slate-900">{t.title}</h1>
              <StatusBadge state={t.status} />
              <PriorityBadge priority={t.priority} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-full bg-[#F4F6FA] p-1 text-xs">
            {steps.map((s) => {
              const active = step === s.id
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={active ? 'step' : undefined}
                  onClick={() => setStep(s.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium transition',
                    active
                      ? 'bg-[#1677FF] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  <s.icon size={13} />
                  <span>
                    {s.id + 1}. {s.name}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Locked Approval & Snapshot Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F4F7FC] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
              <LockKeyhole size={13} className="text-[#1677FF]" />
              {latestApproval ? '审批快照绑定' : '当前工作区配置'}
            </span>
            <span className="rounded-md bg-white px-2 py-0.5 font-medium text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
              方案 v{latestApproval ? latestApproval.planVersion : t.planVersion}
            </span>
            {t.repos
              .filter((r) => r.id in t.branches)
              .map((r) => {
                const lockedRef = latestApproval?.branches[r.id]
                const branch = lockedRef?.baseBranch ?? t.branches[r.id]
                const sha = lockedRef?.baseCommitSha?.slice(0, 8)
                return (
                  <span
                    key={r.id}
                    className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                  >
                    {r.name}: {branch}
                    {sha ? `@${sha}` : ''}
                  </span>
                )
              })}
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-500 tabular-nums">
            <span>快照 #{t.snapshotVersion}</span>
            <span>更新 {date(t.updatedAt)}</span>
          </div>
        </div>

        {t.problem && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-200/80 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
          >
            <AlertTriangle size={14} className="shrink-0 text-rose-500" />
            <span>运行异常记录：{t.problem}</span>
          </div>
        )}
      </section>

      {/* Step 1: Requirement & 5-Dim Classification */}
      {step === 0 && (
        <div className="grid grid-cols-12 gap-4">
          <section className="bento-card col-span-12 space-y-4 p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-slate-900">原始需求与背景说明</h2>
              {t.status === 'DRAFT' && !demo && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => go('tasks/' + t.id + '/edit')}
                  >
                    编辑草稿
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={act.isPending}
                    onClick={() => {
                      if (window.confirm('确认删除这条草稿任务？')) {
                        act.mutate(
                          { path: prefix, method: 'DELETE' },
                          { onSuccess: () => go('tasks') },
                        )
                      }
                    }}
                  >
                    <Trash2 size={13} />
                    删除
                  </Button>
                </div>
              )}
            </div>

            <div className="min-h-[140px] whitespace-pre-wrap rounded-2xl bg-[#F8FAFC] p-4 text-[13.5px] leading-relaxed text-slate-700">
              {t.requirement || '尚未填写需求正文。'}
            </div>

            <ErrorBox error={act.error} />
          </section>

          <section className="bento-card col-span-12 space-y-3 p-5 lg:col-span-5">
            <h2 className="text-[15px] font-semibold text-slate-900">5 维分类属性</h2>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              {[
                ['所属项目', t.projectName],
                ['任务类型', types[t.type] || t.type],
                ['改动端别', scopes[t.scope] || t.scope],
                ['优先级', t.priority],
                ['业务模块', t.modules.length ? t.modules.join('、') : '—'],
                ['外部工单', t.ticket || '—'],
                ['所属迭代', t.iteration || '—'],
                ['执行引擎', t.tool === 'codex' ? 'Codex CLI' : t.tool === 'agy' ? 'Antigravity' : t.tool],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-[#F4F6FA] p-3">
                  <div className="text-[11px] text-slate-400">{k}</div>
                  <div className="mt-1 font-semibold text-slate-800">{v}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Step 2: Plan & Branch Approval */}
      {step === 1 && <PlanPanel key={`${t.id}-${t.planVersion}`} t={t} />}

      {/* Step 3: Live Logs */}
      {step === 2 && <LogsPanel key={t.id} t={t} />}

      {/* Step 4: Split-Repo Diff & Repair */}
      {step === 3 && <DiffPanel t={t} />}

      {/* Step 5: Verification Checklist & Screenshot Comparator */}
      {step === 4 && <VerificationPanel t={t} />}
    </div>
  )
}

function PlanPanel({ t }: { t: Detail }) {
  const demo = useSession((s) => s.demo)
  const act = useAction()
  const settings = useData<Settings>('/tools')

  const [text, setText] = useState(t.plan)
  const [tool, setTool] = useState(t.tool)
  const [selection, setSelection] = useState<Record<string, string>>(t.branches)
  const [idempotencyKey] = useState(() => crypto.randomUUID())

  const prefix = '/tasks/' + t.id
  const editable =
    !demo &&
    !t.activeRunId &&
    ['DRAFT', 'PLANNING', 'PREPARING', 'AWAITING_APPROVAL'].includes(t.status)

  const preview = useQuery<Base[]>({
    queryKey: ['bases', t.id, t.planVersion, selection],
    enabled: editable,
    queryFn: ({ signal }) => request(prefix + '/bases', 'POST', { branches: selection }, signal),
  })

  const dirty =
    text !== t.plan ||
    tool !== t.tool ||
    Object.entries(selection).some(([r, b]) => t.branches[r] !== b)

  const participatingRepos = t.repos.filter((r) => r.id in t.branches)

  const handleApprove = () => {
    if (!preview.data) return
    act.mutate({
      path: prefix + '/approve',
      body: {
        planVersion: t.planVersion,
        tool,
        idempotencyKey,
        branches: Object.fromEntries(
          preview.data.map((b) => [
            b.repoId,
            { baseBranch: b.baseBranch, baseCommitSha: b.baseCommitSha },
          ]),
        ),
      },
    })
  }

  return (
    <div className="grid grid-cols-12 gap-4">
      {/* Left 5 cols: Per-repo branch selection & HEAD SHA */}
      <section className="bento-card col-span-12 space-y-3.5 p-5 lg:col-span-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-slate-900">参与仓库与基准分支</h2>
          <span className="text-xs text-slate-400">支持各仓独立覆盖</span>
        </div>

        <div className="space-y-3">
          {participatingRepos.map((repo) => {
            const resolved = preview.data?.find((x) => x.repoId === repo.id)
            const locked = t.approvals[0]?.branches[repo.id]
            const sha = (editable ? resolved?.baseCommitSha : locked?.baseCommitSha)?.slice(0, 10)
            const branchList = resolved?.branches?.length
              ? resolved.branches
              : [selection[repo.id] ?? repo.defaultBranch]

            return (
              <div key={repo.id} className="space-y-2 rounded-2xl bg-[#F4F6FA] p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                    <GitBranch size={13} className="text-[#1677FF]" />
                    {repo.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    HEAD {sha ?? '—'}
                  </span>
                </div>

                {editable ? (
                  <VeroSelect
                    mono
                    label={`${repo.name} 基准分支`}
                    value={selection[repo.id] ?? repo.defaultBranch}
                    options={branchList.map((b) => ({ value: b, label: b }))}
                    onChange={(nextBranch) =>
                      setSelection((prev) => ({ ...prev, [repo.id]: nextBranch }))
                    }
                  />
                ) : (
                  <div className="rounded-xl bg-white px-3 py-2 font-mono text-xs text-slate-700">
                    {t.branches[repo.id]}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {editable && (
          <Field label="执行工具引擎" className="pt-1">
            <VeroSelect
              label="执行工具"
              value={tool}
              options={Object.fromEntries(
                (settings.data?.tools?.length ? settings.data.tools : [tool]).map((n) => [
                  n,
                  n === 'codex' ? 'Codex CLI' : n === 'agy' ? 'Antigravity CLI' : n,
                ]),
              )}
              onChange={setTool}
            />
          </Field>
        )}

        {editable && dirty && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
            检测到方案内容、引擎或分支选择有未保存改动，请先点击「保存方案」再批准锁定执行。
          </div>
        )}

        {t.approvals.length > 0 && (
          <div className="rounded-xl bg-[#F4F7FC] px-3.5 py-2.5 text-xs text-slate-600">
            最近批准：方案 v{t.approvals[0].planVersion} / {t.approvals[0].tool} /{' '}
            {t.approvals[0].allowedPaths.length} 个隔离工作区
          </div>
        )}

        <ErrorBox error={preview.error} retry={preview.refetch} />
        <ErrorBox error={settings.error} retry={settings.refetch} />
      </section>

      {/* Right 7 cols: Plan Editor & Approval Controls */}
      <section className="bento-card col-span-12 space-y-4 p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-slate-900">交付技术方案</h2>
            <span className="rounded-full bg-[#F4F6FA] px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
              v{t.planVersion}
            </span>
          </div>

          {editable && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={act.isPending}
                onClick={() => act.mutate({ path: prefix + '/plan' })}
              >
                AI 生成方案
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!text.trim() || act.isPending}
                onClick={() =>
                  act.mutate({
                    path: prefix + '/plan',
                    method: 'PUT',
                    body: { plan: text, planVersion: t.planVersion, branches: selection, tool },
                  })
                }
              >
                保存方案
              </Button>
              {t.status === 'AWAITING_APPROVAL' && (
                <Button
                  size="sm"
                  disabled={dirty || !preview.data || preview.isFetching || act.isPending}
                  onClick={handleApprove}
                >
                  <LockKeyhole size={13} />
                  批准并执行
                </Button>
              )}
            </div>
          )}
        </div>

        {editable ? (
          <TextArea
            aria-label="交付方案"
            rows={10}
            value={text}
            placeholder="填写实施方案、改动范围与验收要点，或点击「AI 生成方案」自动起草..."
            onChange={(e) => setText(e.target.value)}
          />
        ) : (
          <div className="min-h-[200px] whitespace-pre-wrap rounded-2xl bg-[#F8FAFC] p-4 text-[13.5px] leading-relaxed text-slate-700">
            {t.plan || '尚无已保存的技术方案。'}
          </div>
        )}

        {!demo && ['PREPARING', 'EXECUTING'].includes(t.status) && !t.activeRunId && (
          <div className="flex justify-end">
            <Button
              variant="secondary"
              disabled={act.isPending}
              onClick={() => act.mutate({ path: prefix + '/execute' })}
            >
              <RotateCcw size={14} />
              重试已批准的执行
            </Button>
          </div>
        )}

        <ErrorBox error={act.error} />
      </section>
    </div>
  )
}

function LogsPanel({ t }: { t: Detail }) {
  const [selectedId, setSelectedId] = useState('')
  const run = t.runs.find((r) => r.id === selectedId) ?? t.runs[0]

  return (
    <section className="bento-card space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Terminal size={17} className="text-[#1677FF]" />
          <h2 className="text-[15px] font-semibold text-slate-900">实时执行日志</h2>
          <span className="text-xs text-slate-400">fetch-SSE 鉴权续读</span>
        </div>

        {t.runs.length > 0 && run && (
          <VeroSelect
            variant="compact"
            mono
            label="运行记录"
            value={run.id}
            options={t.runs.map((r) => ({
              value: r.id,
              label: `${r.stage} / ${r.status} / ${date(r.startedAt)}`,
            }))}
            onChange={setSelectedId}
          />
        )}
      </div>

      {run ? <RunLogConsole key={run.id} run={run} /> : <Empty>尚无运行记录</Empty>}
    </section>
  )
}

function RunLogConsole({ run }: { run: Run }) {
  const { events, error } = useEvents(run.id)
  const act = useAction()
  const demo = useSession((s) => s.demo)
  const isRunning = ['running', 'preparing', 'cancelling'].includes(run.status)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#F4F6FA] px-2.5 py-1 font-mono font-medium text-slate-700">
            {run.tool}
          </span>
          <span
            className={cn(
              'rounded-full px-2.5 py-1 font-medium',
              run.status === 'succeeded'
                ? 'bg-emerald-50 text-emerald-700'
                : run.status === 'failed' || run.status === 'cancelled'
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-[#EAF2FF] text-[#1677FF]',
            )}
          >
            {run.status}
          </span>
          {run.reason && <span className="text-slate-500">{run.reason}</span>}
        </div>

        {!demo && isRunning && (
          <Button
            variant="danger"
            size="sm"
            disabled={act.isPending || run.status === 'cancelling'}
            onClick={() => act.mutate({ path: '/runs/' + run.id + '/cancel' })}
          >
            <Square size={12} fill="currentColor" />
            {run.status === 'cancelling' ? '取消中...' : '取消运行'}
          </Button>
        )}
      </div>

      <div
        aria-label="日志内容"
        className="max-h-[420px] overflow-auto rounded-2xl bg-[#0F172A] p-4 font-mono text-xs leading-relaxed text-slate-200"
      >
        {events.length === 0 ? (
          <div className="text-slate-400">等待日志事件流...</div>
        ) : (
          <div className="space-y-1.5">
            {events.map((e) => (
              <div key={e.seq} className="flex items-start gap-2.5">
                <span className="w-7 shrink-0 text-right text-slate-500 tabular-nums">
                  {e.seq}
                </span>
                <span
                  className={cn(
                    'w-14 shrink-0 rounded px-1.5 py-0.5 text-center text-[10px] font-semibold uppercase',
                    e.kind === 'state'
                      ? 'bg-sky-500/20 text-sky-300'
                      : e.kind === 'stderr'
                        ? 'bg-rose-500/20 text-rose-300'
                        : e.kind === 'end'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-700 text-slate-300',
                  )}
                >
                  {e.kind}
                </span>
                <code className="min-w-0 flex-1 whitespace-pre-wrap break-all text-slate-100">
                  {e.message}
                </code>
              </div>
            ))}
          </div>
        )}
      </div>

      <ErrorBox error={error || act.error} />
    </div>
  )
}

function DiffPanel({ t }: { t: Detail }) {
  const [selectedRepo, setSelectedRepo] = useState('')
  const [selectedVersion, setSelectedVersion] = useState(0)
  const activeVersion = selectedVersion || t.snapshotVersion

  const q = useData<Snapshot[]>(
    `/tasks/${t.id}/snapshots?version=${activeVersion}`,
    0,
    activeVersion > 0,
  )

  const currentSnapshot = q.data?.find((s) => s.repoId === selectedRepo) ?? q.data?.[0]

  return (
    <div className="space-y-4">
      <section className="bento-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileDiff size={17} className="text-[#1677FF]" />
            <h2 className="text-[15px] font-semibold text-slate-900">分仓改动快照</h2>
          </div>

          {t.snapshotVersion > 0 && (
            <VeroSelect
              variant="compact"
              mono
              label="快照版本"
              value={String(activeVersion)}
              options={Array.from({ length: t.snapshotVersion }, (_, i) => ({
                value: String(i + 1),
                label: `快照 #${i + 1}`,
              }))}
              onChange={(v) => setSelectedVersion(Number(v))}
            />
          )}
        </div>

        {activeVersion === 0 ? (
          <Empty>完成一次执行后将自动采集各仓不可变改动快照（含未跟踪新文件）。</Empty>
        ) : q.error ? (
          <ErrorBox error={q.error} retry={q.refetch} />
        ) : q.isPending ? (
          <Loading />
        ) : !currentSnapshot ? (
          <Empty>当前版本暂无快照记录</Empty>
        ) : (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 rounded-full bg-[#F4F6FA] p-1 text-xs">
                {q.data.map((snap) => {
                  const active = snap.repoId === currentSnapshot.repoId
                  return (
                    <button
                      key={snap.id}
                      type="button"
                      onClick={() => setSelectedRepo(snap.repoId)}
                      className={cn(
                        'rounded-full px-3.5 py-1.5 font-medium transition',
                        active
                          ? 'bg-[#1677FF] text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900',
                      )}
                    >
                      {snap.repoName} ({snap.files.length})
                    </button>
                  )
                })}
              </div>

              <span className="font-mono text-xs text-slate-400 tabular-nums">
                基准 {currentSnapshot.baseCommitSha.slice(0, 12)} / {currentSnapshot.files.length}{' '}
                个改动文件
              </span>
            </div>

            {currentSnapshot.files.length === 0 ? (
              <Empty>此仓库本轮没有文件改动</Empty>
            ) : (
              <div className="space-y-3">
                {currentSnapshot.files.map((file) => {
                  const statusClass =
                    file.status === 'NEW'
                      ? 'bg-emerald-50 text-emerald-700'
                      : file.status === 'DELETED'
                        ? 'bg-rose-50 text-rose-600'
                        : 'bg-[#EAF2FF] text-[#1677FF]'
                  return (
                    <details
                      key={file.path}
                      open
                      className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 border-b border-slate-100 bg-[#F8FAFC] px-4 py-2.5 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={cn(
                              'shrink-0 rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold',
                              statusClass,
                            )}
                          >
                            {file.status}
                          </span>
                          <code className="truncate font-mono font-medium text-slate-700">
                            {file.path}
                          </code>
                        </div>
                      </summary>

                      <pre className="overflow-x-auto bg-white py-2 font-mono text-xs leading-6">
                        {file.patch.split('\n').map((line, idx) => {
                          const isAdd = line.startsWith('+') && !line.startsWith('+++')
                          const isDel = line.startsWith('-') && !line.startsWith('---')
                          const isHunk = line.startsWith('@@')
                          return (
                            <div
                              key={idx}
                              className={cn(
                                'px-4',
                                isAdd && 'bg-emerald-50/80 text-emerald-900',
                                isDel && 'bg-rose-50/75 text-rose-800',
                                isHunk && 'bg-sky-50/70 text-sky-700',
                                !isAdd && !isDel && !isHunk && 'text-slate-600',
                              )}
                            >
                              {line || ' '}
                            </div>
                          )
                        })}
                      </pre>
                    </details>
                  )
                })}
              </div>
            )}

            <p className="text-xs text-slate-400">
              行内批注与代码行锚定重修将在 M2 开放；当前可使用下方「打回定向修复」指定受影响仓库重修。
            </p>
          </div>
        )}
      </section>

      {t.status === 'VERIFYING' && <RepairCard t={t} />}
    </div>
  )
}

function RepairCard({ t }: { t: Detail }) {
  const act = useAction()
  const demo = useSession((s) => s.demo)
  const [instruction, setInstruction] = useState('')
  const [repoIds, setRepoIds] = useState<string[]>(Object.keys(t.branches))

  if (demo) return null
  const participating = t.repos.filter((r) => r.id in t.branches)

  return (
    <section className="bento-card space-y-4 p-5">
      <div className="flex items-center justify-between">
        <h3 className="inline-flex items-center gap-2 text-[15px] font-semibold text-slate-900">
          <RotateCcw size={16} className="text-[#1677FF]" />
          定向打回修复（仅失效改动仓库的验收项）
        </h3>
      </div>

      <Field label="修复要求">
        <TextArea
          rows={3}
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="明确说明要修复的问题与边界，例如：仅修改后端 OrderFilterController 校验边界，前端保持不变..."
        />
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">目标仓库：</span>
          {participating.map((r) => {
            const checked = repoIds.includes(r.id)
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={checked}
                onClick={() =>
                  setRepoIds(
                    checked ? repoIds.filter((x) => x !== r.id) : [...repoIds, r.id],
                  )
                }
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition',
                  checked
                    ? 'bg-[#1677FF] text-white shadow-xs'
                    : 'bg-[#F4F6FA] text-slate-600 hover:bg-slate-200/70',
                )}
              >
                {r.name}
              </button>
            )
          })}
        </div>

        <Button
          disabled={act.isPending || !instruction.trim() || repoIds.length === 0}
          onClick={() =>
            act.mutate(
              {
                path: '/tasks/' + t.id + '/fix',
                body: { instruction, repoIds },
              },
              { onSuccess: () => setInstruction('') },
            )
          }
        >
          <Play size={13} fill="currentColor" />
          执行定向修复
        </Button>
      </div>

      <ErrorBox error={act.error} />
    </section>
  )
}

function VerificationPanel({ t }: { t: Detail }) {
  const act = useAction()
  const demo = useSession((s) => s.demo)
  const [adding, setAdding] = useState(false)

  const requiredChecks = t.verification.filter((v) => v.required)
  const allReady = requiredChecks.every(
    (v) =>
      v.status === 'passed' &&
      !v.stale &&
      v.snapshotVersion === t.snapshotVersion &&
      v.source !== 'none' &&
      (v.requiredSource === 'any' || v.requiredSource === v.source),
  )

  const passedCount = t.verification.filter((v) => v.status === 'passed' && !v.stale).length
  const staleCount = t.verification.filter((v) => v.stale).length

  return (
    <div className="grid grid-cols-12 gap-4">
      <section className="bento-card col-span-12 space-y-4 p-5 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <ClipboardCheck size={17} className="text-[#1677FF]" />
              <h2 className="text-[15px] font-semibold text-slate-900">
                专业验收清单（状态 × 证据来源）
              </h2>
            </div>
            <p className="text-xs text-slate-400 tabular-nums">
              已通过 {passedCount}/{t.verification.length} 项
              {staleCount > 0 ? `，其中 ${staleCount} 项因新快照需重验` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#F4F6FA] px-2.5 py-1 font-mono text-[11px] font-medium text-slate-600 tabular-nums">
              当前快照 #{t.snapshotVersion}
            </span>
            {!demo && t.status !== 'DONE' && (
              <Button variant="secondary" size="sm" onClick={() => setAdding((v) => !v)}>
                <Plus size={13} />
                新增验收项
              </Button>
            )}
          </div>
        </div>

        {adding && !demo && (
          <AddCheckForm task={t} onDone={() => setAdding(false)} />
        )}

        <div className="space-y-3">
          {t.verification.map((item) => (
            <VerificationRow
              key={[
                item.id,
                item.snapshotVersion,
                item.stale,
                item.status,
                item.source,
                item.evidence,
              ].join('-')}
              item={item}
              task={t}
              editable={!demo && t.status === 'VERIFYING'}
            />
          ))}
        </div>

        {t.status === 'VERIFYING' && !demo && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-xs text-slate-500">
              {allReady
                ? '所有必验项均已具备当前快照的有效证据，可归档完成。'
                : '需完成所有「必验」项且满足要求证据来源与当前快照版本后，才可确认完成。'}
            </span>
            <Button
              disabled={!allReady || act.isPending}
              onClick={() => act.mutate({ path: '/tasks/' + t.id + '/complete' })}
            >
              <Check size={14} />
              确认完成并归档
            </Button>
          </div>
        )}

        <ErrorBox error={act.error} />
      </section>

      <section className="bento-card col-span-12 space-y-3 p-5 lg:col-span-4">
        <div className="flex items-center justify-between">
          <h2 className="inline-flex items-center gap-2 text-[15px] font-semibold text-slate-900">
            <Image size={16} className="text-[#1677FF]" />
            设计稿与截图对照
          </h2>
          <span className="rounded-full bg-[#F4F6FA] px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
            M2 规划
          </span>
        </div>

        <div className="space-y-2.5 rounded-2xl border border-dashed border-slate-200 bg-[#F8FAFC] p-4 text-xs leading-relaxed text-slate-500">
          <p className="font-medium text-slate-700">内置视觉比对器（滑块 / 叠层 / 并排）</p>
          <p>
            M2 将接入设计稿上传、内置浏览器实拍截图自动归档与视口尺寸对照，并将视觉差异一键转为修复批注。
          </p>
          <p className="text-[11px] text-slate-400">
            当前 M0 可在左侧验收清单的证据栏填写已实测的命令输出、截图路径或真机验证结论。
          </p>
        </div>
      </section>
    </div>
  )
}

function VerificationRow({
  item,
  task,
  editable,
}: {
  item: VerificationItem
  task: Detail
  editable: boolean
}) {
  const [status, setStatus] = useState(item.status)
  const [source, setSource] = useState(item.source)
  const [evidence, setEvidence] = useState(item.evidence)
  const act = useAction()

  const handleSave = (e: FormEvent) => {
    e.preventDefault()
    act.mutate({
      path: `/tasks/${task.id}/verification/${item.id}`,
      method: 'PUT',
      body: { status, source, evidence, snapshotVersion: task.snapshotVersion },
    })
  }

  const statusPill = item.stale
    ? 'bg-amber-50 text-amber-700'
    : item.status === 'passed'
      ? 'bg-emerald-50 text-emerald-700'
      : item.status === 'failed'
        ? 'bg-rose-50 text-rose-600'
        : 'bg-slate-100 text-slate-600'

  return (
    <form
      onSubmit={handleSave}
      className={cn(
        'relative space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] transition',
        item.stale && 'pl-5',
      )}
    >
      {item.stale && (
        <span
          aria-hidden="true"
          className="absolute left-1.5 top-3.5 bottom-3.5 w-[3.5px] rounded-full bg-amber-400"
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-[13.5px] font-semibold text-slate-900">{item.title}</strong>
          <span className="rounded-md bg-[#F4F6FA] px-2 py-0.5 text-[11px] text-slate-500">
            {item.required ? '必验' : '选验'} / 要求：{sources[item.requiredSource] || item.requiredSource}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {item.snapshotVersion > 0 && (
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              快照 #{item.snapshotVersion}
            </span>
          )}
          <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-medium', statusPill)}>
            {item.stale ? '快照已过期 / 需重验' : checkStates[item.status] || item.status}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
        <div className="sm:col-span-3">
          <VeroSelect
            variant="compact"
            disabled={!editable}
            label={`${item.title} 验收状态`}
            value={status}
            options={checkStates}
            onChange={setStatus}
            className="w-full"
          />
        </div>
        <div className="sm:col-span-3">
          <VeroSelect
            variant="compact"
            disabled={!editable}
            label={`${item.title} 证据来源`}
            value={source}
            options={{
              none: sources.none,
              real: sources.real,
              mock: sources.mock,
              mixed: sources.mixed,
            }}
            onChange={setSource}
            className="w-full"
          />
        </div>
        <div className={editable ? 'sm:col-span-4' : 'sm:col-span-6'}>
          <input
            disabled={!editable}
            aria-label={`${item.title} 证据说明`}
            placeholder="填写命令输出、实测结论或观测依据"
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            className="h-8 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 text-xs text-slate-800 placeholder:text-slate-400 transition focus:border-[#1677FF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/20 disabled:opacity-70"
          />
        </div>
        {editable && (
          <div className="sm:col-span-2 sm:flex sm:justify-end">
            <Button type="submit" variant="secondary" size="sm" disabled={act.isPending} className="w-full sm:w-auto">
              保存
            </Button>
          </div>
        )}
      </div>

      <ErrorBox error={act.error} />
    </form>
  )
}

function AddCheckForm({ task, onDone }: { task: Detail; onDone: () => void }) {
  const act = useAction()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('custom')
  const [repoId, setRepoId] = useState('')
  const [requiredSource, setRequiredSource] = useState('real')

  const participating = task.repos.filter((r) => r.id in task.branches)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    act.mutate(
      {
        path: `/tasks/${task.id}/verification`,
        body: {
          title,
          category,
          repoId: repoId || null,
          paths: [],
          required: true,
          requiredSource,
        },
      },
      { onSuccess: onDone },
    )
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl bg-[#F4F6FA] p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="验收项名称">
          <TextInput
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：表单 0 值筛选与分页重置"
          />
        </Field>
        <Field label="所属维度">
          <VeroSelect
            label="所属维度"
            value={category}
            options={{
              static_gate: '静态门禁',
              api_contract: '接口契约',
              form_filter: '表单筛选分页',
              async_save: '异步与保存竞态',
              auth_403: '权限与 403',
              shared_ui: '公共组件与布局',
              custom: '自定义验收',
            }}
            onChange={setCategory}
          />
        </Field>
        <Field label="关联仓库">
          <VeroSelect
            label="关联仓库"
            allLabel="跨仓 / 整任务"
            value={repoId}
            options={Object.fromEntries(participating.map((r) => [r.id, r.name]))}
            onChange={setRepoId}
          />
        </Field>
        <Field label="要求证据来源">
          <VeroSelect
            label="要求证据来源"
            value={requiredSource}
            options={{
              real: '必须真实服务',
              any: '任意有效来源',
              mixed: '混合',
              mock: 'Mock 即可',
            }}
            onChange={setRequiredSource}
          />
        </Field>
      </div>
      <ErrorBox error={act.error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          取消
        </Button>
        <Button type="submit" size="sm" disabled={act.isPending || !title.trim()}>
          添加验收项
        </Button>
      </div>
    </form>
  )
}
