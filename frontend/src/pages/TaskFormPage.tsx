import { useState, type FormEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, GitBranch } from 'lucide-react'
import { cache, go, request, useData } from '../api'
import { Empty, ErrorBox, Field, Loading, PageHeader, TextArea, TextInput } from '../components/Feedback'
import { Button } from '../components/ui/button'
import { VeroSelect } from '../components/ui/select'
import { cn } from '../components/ui/utils'
import { scopes, types, type Detail, type Project, type Settings, type Task } from '../types'

export function TaskFormPage({ id }: { id?: string }) {
  const projects = useData<Project[]>('/projects')
  const existing = useData<Detail>('/tasks/' + id, 0, !!id)
  const settings = useData<Settings>('/tools')

  if (projects.error || existing.error || settings.error) {
    return (
      <ErrorBox
        error={projects.error || existing.error || settings.error}
        retry={() => {
          void projects.refetch()
          if (id) void existing.refetch()
          void settings.refetch()
        }}
      />
    )
  }

  if (!projects.data || !settings.data || (id && !existing.data)) return <Loading />

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        title={id ? '编辑任务草稿' : '新建任务'}
        subtitle="配置 5 维分类与各参与仓库的基准分支"
      >
        <Button variant="secondary" onClick={() => go(id ? 'tasks/' + id : 'tasks')}>
          <ArrowLeft size={14} />
          返回
        </Button>
      </PageHeader>

      {projects.data.length === 0 ? (
        <div className="bento-card p-6">
          <Empty
            action={
              <Button onClick={() => go('projects')}>前往绑定项目</Button>
            }
          >
            新建任务前需要先绑定至少一个本机 Git 项目仓库。
          </Empty>
        </div>
      ) : (
        <TaskEditor
          key={id ?? 'new'}
          projects={projects.data}
          tools={settings.data.tools.length ? settings.data.tools : ['codex', 'agy']}
          old={existing.data}
        />
      )}
    </div>
  )
}

function TaskEditor({
  projects,
  tools,
  old,
}: {
  projects: Project[]
  tools: string[]
  old?: Detail
}) {
  const [projectId, setProjectId] = useState(old?.projectId ?? projects[0].id)
  const [title, setTitle] = useState(old?.title ?? '')
  const [requirement, setRequirement] = useState(old?.requirement ?? '')
  const [type, setType] = useState(old?.type ?? 'feature')
  const [scope, setScope] = useState(old?.scope ?? '')
  const [priority, setPriority] = useState(old?.priority ?? 'P1')
  const [ticket, setTicket] = useState(old?.ticket ?? '')
  const [iteration, setIteration] = useState(old?.iteration ?? '')
  const [selectedModules, setSelectedModules] = useState<string[]>(old?.modules ?? [])
  const [selectedBranches, setSelectedBranches] = useState<Record<string, string>>(
    old?.branches ?? {},
  )
  const [tool, setTool] = useState(old?.tool ?? tools[0] ?? 'codex')
  const [requestKey] = useState(() => crypto.randomUUID())

  const project = projects.find((p) => p.id === projectId) ?? projects[0]
  const participating = project.repos.filter(
    (r) =>
      !(scope === 'frontend_only' && r.role === 'backend') &&
      !(scope === 'backend_only' && r.role === 'frontend'),
  )

  const save = useMutation({
    mutationFn: (body: unknown) =>
      request<Task>(old ? '/tasks/' + old.id : '/tasks', old ? 'PUT' : 'POST', body),
    onSuccess: async (task) => {
      await cache.invalidateQueries()
      go('tasks/' + task.id)
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate({
      requestKey,
      projectId,
      title,
      requirement,
      type,
      scope,
      priority,
      ticket,
      iteration,
      modules: selectedModules,
      branches: Object.fromEntries(
        participating.map((r) => [r.id, selectedBranches[r.id] ?? r.defaultBranch]),
      ),
      tool,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="bento-card space-y-5 p-6">
      <div className="space-y-4">
        <Field label="任务标题">
          <TextInput
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：订单筛选支持已取消（status = 0）与分页重置"
          />
        </Field>

        <Field label="原始需求 / 工单说明">
          <TextArea
            rows={5}
            value={requirement}
            onChange={(e) => setRequirement(e.target.value)}
            placeholder="描述期望结果、接口契约或需要重点回归的交互边界..."
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="所属项目">
          <VeroSelect
            disabled={!!old}
            label="所属项目"
            value={projectId}
            options={Object.fromEntries(projects.map((p) => [p.id, p.name]))}
            onChange={(nextId) => {
              setProjectId(nextId)
              setSelectedBranches({})
              setSelectedModules([])
            }}
          />
        </Field>

        <Field label="任务类型">
          <VeroSelect label="任务类型" value={type} options={types} onChange={setType} />
        </Field>

        <Field label="改动端别">
          <VeroSelect
            label="改动端别"
            allLabel="按项目仓库自动推导"
            value={scope}
            options={scopes}
            onChange={setScope}
          />
        </Field>

        <Field label="优先级">
          <VeroSelect
            label="优先级"
            value={priority}
            options={{ P0: 'P0 紧急', P1: 'P1 高', P2: 'P2 常规' }}
            onChange={setPriority}
          />
        </Field>

        <Field label="外部工单号">
          <TextInput
            value={ticket}
            onChange={(e) => setTicket(e.target.value)}
            placeholder="如 PROJ-842"
          />
        </Field>

        <Field label="所属迭代">
          <TextInput
            value={iteration}
            onChange={(e) => setIteration(e.target.value)}
            placeholder="如 Sprint 15"
          />
        </Field>
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-5">
        <div className="text-xs font-medium text-slate-600">业务模块</div>
        {project.modules.length === 0 ? (
          <p className="text-xs text-slate-400">此项目尚未配置业务模块标签，可在「项目」页补充。</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {project.modules.map((m) => {
              const active = selectedModules.includes(m.name)
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setSelectedModules(
                      active
                        ? selectedModules.filter((x) => x !== m.name)
                        : [...selectedModules, m.name],
                    )
                  }
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-medium transition',
                    active
                      ? 'bg-[#1677FF] text-white shadow-xs'
                      : 'bg-[#F4F6FA] text-slate-600 hover:bg-slate-200/70',
                  )}
                >
                  {m.name}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">参与仓库与基准分支</h3>
          <span className="text-xs text-slate-400">各仓可独立覆盖默认分支</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {participating.map((repo) => (
            <BranchPicker
              key={repo.id}
              name={repo.name}
              role={repo.role}
              path={repo.localPath}
              value={selectedBranches[repo.id] ?? repo.defaultBranch}
              onChange={(branch) =>
                setSelectedBranches((prev) => ({ ...prev, [repo.id]: branch }))
              }
            />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2">
        <Field label="默认执行引擎">
          <VeroSelect
            label="默认执行引擎"
            value={tool}
            options={Object.fromEntries(
              tools.map((t) => [t, t === 'codex' ? 'Codex CLI' : t === 'agy' ? 'Antigravity CLI' : t]),
            )}
            onChange={setTool}
          />
        </Field>
      </div>

      <ErrorBox error={save.error} />

      <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
        <Button type="button" variant="secondary" onClick={() => go(old ? 'tasks/' + old.id : 'tasks')}>
          取消
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? '保存中...' : old ? '保存修改' : '创建任务'}
        </Button>
      </div>
    </form>
  )
}

function BranchPicker({
  name,
  role,
  path,
  value,
  onChange,
}: {
  name: string
  role: string
  path: string
  value: string
  onChange: (branch: string) => void
}) {
  const lookup = useQuery<{ branches: string[] }>({
    queryKey: ['repo-branches', path],
    queryFn: ({ signal }) => request('/repos/branches', 'POST', { path }, signal),
  })
  const options = Array.from(new Set([value, ...(lookup.data?.branches ?? [])])).filter(Boolean)

  return (
    <div className="space-y-2 rounded-2xl bg-[#F4F6FA] p-3.5">
      <div className="flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
          <GitBranch size={13} className="text-[#1677FF]" />
          {name}
        </span>
        <span className="text-[11px] text-slate-400">{role}</span>
      </div>
      <VeroSelect
        mono
        label={`${name} 基准分支`}
        value={value}
        options={options.map((b) => ({ value: b, label: b }))}
        onChange={onChange}
      />
      <ErrorBox error={lookup.error} retry={lookup.refetch} />
    </div>
  )
}
