import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import {
  BookOpen,
  FolderGit2,
  GitBranch,
  Plus,
  Settings2,
  Terminal,
  Trash2,
} from 'lucide-react'
import { request, useAction, useData, useSession } from '../api'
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
import { Modal } from '../components/ui/dialog'
import { VeroSelect } from '../components/ui/select'
import { roles, type Project, type Repo } from '../types'

type DraftRepo = Omit<Repo, 'id'> & { id?: string; key: string }

const blankRepo = (): DraftRepo => ({
  key: crypto.randomUUID(),
  name: '',
  role: 'monorepo',
  localPath: '',
  defaultBranch: '',
  devCmd: '',
  verifyCmd: '',
})

export function ProjectsPage() {
  const q = useData<Project[]>('/projects')
  const demo = useSession((s) => s.demo)
  const act = useAction()
  const [editing, setEditing] = useState<Project | 'new' | null>(null)

  return (
    <div className="space-y-4">
      <PageHeader title="项目" subtitle="配置单仓或前后端分仓、各仓独立默认基准分支与业务模块标签">
        {!demo && (
          <Button onClick={() => setEditing('new')}>
            <Plus size={15} />
            新建项目
          </Button>
        )}
      </PageHeader>

      <DemoBanner message="当前展示虚构分仓项目 Atlas Studio（只读），切回本地工作区后可新增或编辑真实仓库。" />

      {q.error ? (
        <ErrorBox error={q.error} retry={q.refetch} />
      ) : q.isPending ? (
        <Loading />
      ) : q.data.length === 0 ? (
        <div className="bento-card p-6">
          <Empty
            action={
              !demo ? (
                <Button size="sm" onClick={() => setEditing('new')}>
                  <Plus size={14} />
                  绑定第一个本机项目
                </Button>
              ) : undefined
            }
          >
            还没有绑定本机 Git 项目仓库。
          </Empty>
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-4">
          {q.data.map((p) => (
            <section
              key={p.id}
              className="bento-card col-span-12 flex flex-col justify-between space-y-4 p-5 lg:col-span-6"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <FolderGit2 size={18} className="shrink-0 text-[#1677FF]" />
                      <h2 className="text-[16px] font-bold text-slate-900">{p.name}</h2>
                      <span className="rounded-full bg-[#EAF2FF] px-2.5 py-0.5 text-[11px] font-medium text-[#1677FF]">
                        {p.repos.length > 1 ? `分仓 ${p.repos.length} 仓` : '单仓 1 仓'}
                      </span>
                    </div>
                    {p.description && (
                      <p className="text-xs leading-relaxed text-slate-500">{p.description}</p>
                    )}
                  </div>

                  {!demo && (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="编辑项目"
                        aria-label={'编辑 ' + p.name}
                        onClick={() => setEditing(p)}
                      >
                        <Settings2 size={16} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="删除项目"
                        aria-label={'删除 ' + p.name}
                        disabled={act.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              `确认删除项目「${p.name}」？若项目下已有任务，后端将阻止删除。`,
                            )
                          ) {
                            act.mutate({ path: '/projects/' + p.id, method: 'DELETE' })
                          }
                        }}
                      >
                        <Trash2 size={15} className="text-slate-400 hover:text-rose-500" />
                      </Button>
                    </div>
                  )}
                </div>

                {/* Per-repo Cards */}
                <div className="space-y-2.5">
                  {p.repos.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F4F6FA] p-3.5 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-800">{r.name}</span>
                          <span className="rounded-md bg-white px-2 py-0.5 text-[11px] text-slate-500">
                            {roles[r.role] || r.role}
                          </span>
                        </div>
                        <div className="truncate font-mono text-[11px] text-slate-400">
                          {r.localPath}
                        </div>
                        {(r.verifyCmd || r.devCmd) && (
                          <div className="flex flex-wrap items-center gap-3 pt-0.5 font-mono text-[11px] text-slate-500">
                            {r.devCmd && (
                              <span className="inline-flex items-center gap-1">
                                <Terminal size={11} className="text-slate-400" />
                                dev: {r.devCmd}
                              </span>
                            )}
                            {r.verifyCmd && (
                              <span className="inline-flex items-center gap-1">
                                <Terminal size={11} className="text-emerald-500" />
                                verify: {r.verifyCmd}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-1.5 font-mono text-[11px] font-medium text-slate-700">
                        <GitBranch size={12} className="text-[#1677FF]" />
                        {r.defaultBranch}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Modules + Local Notes */}
              <div className="space-y-2.5 border-t border-slate-100 pt-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-slate-400">业务模块</span>
                  {p.modules.length === 0 ? (
                    <span className="text-slate-400">暂未配置</span>
                  ) : (
                    p.modules.map((m) => (
                      <span
                        key={m.id}
                        className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {m.name}
                      </span>
                    ))
                  )}
                </div>

                {p.notesPath && (
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                    <BookOpen size={12} className="shrink-0" />
                    <span className="truncate">{p.notesPath}</span>
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      <ErrorBox error={act.error} />

      <Modal
        open={editing !== null}
        close={() => setEditing(null)}
        title={editing === 'new' ? '新建项目' : '编辑项目'}
        description="支持配置单仓或前后端分仓，系统将按 Git 根目录读取本地真实分支"
      >
        {editing && (
          <ProjectForm
            old={editing === 'new' ? undefined : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </Modal>
    </div>
  )
}

function ProjectForm({ old, onClose }: { old?: Project; onClose: () => void }) {
  const [name, setName] = useState(old?.name ?? '')
  const [description, setDescription] = useState(old?.description ?? '')
  const [modules, setModules] = useState(old?.modules.map((m) => m.name).join(', ') ?? '')
  const [notesPath, setNotesPath] = useState(old?.notesPath ?? '')
  const [repos, setRepos] = useState<DraftRepo[]>(
    old?.repos.map((r) => ({ ...r, key: r.id })) ?? [blankRepo()],
  )
  const [requestKey] = useState(() => crypto.randomUUID())
  const act = useAction()

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    act.mutate(
      {
        path: old ? '/projects/' + old.id : '/projects',
        method: old ? 'PUT' : 'POST',
        body: {
          requestKey,
          name,
          description,
          notesPath,
          modules: modules
            .split(/[,，]/)
            .map((s) => s.trim())
            .filter(Boolean),
          repos: repos.map((r) => ({
            id: r.id,
            name: r.name,
            role: r.role,
            localPath: r.localPath,
            defaultBranch: r.defaultBranch,
            devCmd: r.devCmd,
            verifyCmd: r.verifyCmd,
          })),
        },
      },
      { onSuccess: onClose },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <Field label="项目名称">
          <TextInput required value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="业务模块" hint="逗号分隔">
          <TextInput
            value={modules}
            onChange={(e) => setModules(e.target.value)}
            placeholder="例如：订单, 支付, 权限"
          />
        </Field>
      </div>

      <Field label="项目说明">
        <TextInput
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="简述仓库分工与协作约定"
        />
      </Field>

      <Field label="本机个人笔记目录" hint="可选，独立于业务仓库">
        <TextInput
          value={notesPath}
          onChange={(e) => setNotesPath(e.target.value)}
          placeholder="~/.local/share/ai-workflow/projects/..."
        />
      </Field>

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-700">关联 Git 仓库</h3>
          <Button
            type="button"
            variant="soft"
            size="sm"
            onClick={() => setRepos((prev) => [...prev, blankRepo()])}
          >
            <Plus size={13} />
            添加仓库
          </Button>
        </div>

        {repos.map((r, idx) => (
          <RepoEditor
            key={r.key}
            repo={r}
            index={idx + 1}
            onChange={(next) =>
              setRepos((prev) => prev.map((item) => (item.key === r.key ? next : item)))
            }
            onRemove={
              repos.length > 1
                ? () => setRepos((prev) => prev.filter((item) => item.key !== r.key))
                : undefined
            }
          />
        ))}
      </div>

      <ErrorBox error={act.error} />

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button type="button" variant="secondary" onClick={onClose}>
          取消
        </Button>
        <Button type="submit" disabled={act.isPending}>
          {act.isPending ? '保存中...' : '保存项目'}
        </Button>
      </div>
    </form>
  )
}

function RepoEditor({
  repo,
  index,
  onChange,
  onRemove,
}: {
  repo: DraftRepo
  index: number
  onChange: (next: DraftRepo) => void
  onRemove?: () => void
}) {
  const lookup = useMutation({
    mutationFn: (path: string) =>
      request<{ branches: string[]; head: string }>('/repos/branches', 'POST', { path }),
    onSuccess: (res) => {
      if (!repo.defaultBranch && res.branches.length > 0) {
        onChange({ ...repo, defaultBranch: res.branches[0] })
      }
    },
  })

  const branchOptions = Array.from(
    new Set([repo.defaultBranch, ...(lookup.data?.branches ?? [])]),
  ).filter(Boolean)

  return (
    <div className="space-y-3 rounded-2xl bg-[#F4F6FA] p-4">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-slate-700">仓库 #{index}</span>
        {onRemove && (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 size={13} />
            移除
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="仓库名称">
          <TextInput
            required
            value={repo.name}
            onChange={(e) => onChange({ ...repo, name: e.target.value })}
            placeholder="如 order-api"
          />
        </Field>
        <Field label="仓库端别">
          <VeroSelect
            label="仓库端别"
            value={repo.role}
            options={roles}
            onChange={(role) => onChange({ ...repo, role })}
          />
        </Field>
      </div>

      <Field label="本地 Git 根目录">
        <div className="flex gap-2">
          <TextInput
            required
            value={repo.localPath}
            onChange={(e) => {
              lookup.reset()
              onChange({ ...repo, localPath: e.target.value, defaultBranch: '' })
            }}
            placeholder="/path/to/repo-root"
          />
          <Button
            type="button"
            variant="outline"
            disabled={!repo.localPath || lookup.isPending}
            onClick={() => lookup.mutate(repo.localPath)}
          >
            <GitBranch size={13} />
            {lookup.isPending ? '读取中...' : '读取分支'}
          </Button>
        </div>
      </Field>

      <Field label="默认基准分支">
        <VeroSelect
          mono
          label="默认基准分支"
          placeholder="先读取分支或选择已有分支"
          value={repo.defaultBranch}
          options={branchOptions.map((b) => ({ value: b, label: b }))}
          onChange={(defaultBranch) => onChange({ ...repo, defaultBranch })}
        />
      </Field>

      <ErrorBox error={lookup.error} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="本地启动命令" hint="可选">
          <TextInput
            value={repo.devCmd}
            onChange={(e) => onChange({ ...repo, devCmd: e.target.value })}
            placeholder="pnpm dev"
          />
        </Field>
        <Field label="门禁验证命令" hint="可选">
          <TextInput
            value={repo.verifyCmd}
            onChange={(e) => onChange({ ...repo, verifyCmd: e.target.value })}
            placeholder="./mvnw test"
          />
        </Field>
      </div>
    </div>
  )
}
