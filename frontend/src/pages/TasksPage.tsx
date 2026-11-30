import { useState } from 'react'
import { Columns3, FolderGit2, GitBranch, List, Lock, Plus, Sparkles } from 'lucide-react'
import { buildQuery, go, useAction, useData, useSession } from '../api'
import { DemoBanner, Empty, ErrorBox, Loading, PageHeader } from '../components/Feedback'
import { TaskFilters } from '../components/TaskFilters'
import { PriorityBadge, StatusBadge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { cn } from '../components/ui/utils'
import { date, scopes, types, type Project, type Task, type TaskStatus } from '../types'

const columns: {
  id: string
  title: string
  states: TaskStatus[]
  accent: string
  countTone: string
  guard?: 'lock' | 'spark'
}[] = [
  {
    id: 'draft',
    title: '1. 草稿',
    states: ['DRAFT'],
    accent: 'text-slate-700',
    countTone: 'text-slate-500',
  },
  {
    id: 'approval',
    title: '2. 规划与审批',
    states: ['PLANNING', 'AWAITING_APPROVAL'],
    accent: 'text-[#1677FF]',
    countTone: 'text-[#1677FF]',
    guard: 'lock',
  },
  {
    id: 'executing',
    title: '3. 开发中',
    states: ['PREPARING', 'EXECUTING'],
    accent: 'text-emerald-700',
    countTone: 'text-emerald-700',
    guard: 'spark',
  },
  {
    id: 'verifying',
    title: '4. 待验收',
    states: ['VERIFYING'],
    accent: 'text-amber-700',
    countTone: 'text-amber-700',
    guard: 'lock',
  },
  {
    id: 'done',
    title: '5. 已完成（近 7 天）',
    states: ['DONE'],
    accent: 'text-slate-600',
    countTone: 'text-slate-500',
  },
]

export function TasksPage() {
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [view, setView] = useState<'board' | 'list'>('board')
  const [notice, setNotice] = useState('')
  const [dragOverCol, setDragOverCol] = useState<number | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)

  const demo = useSession((s) => s.demo)
  const advance = useAction()
  const projects = useData<Project[]>('/projects')
  const tasks = useData<Task[]>(buildQuery('/tasks', filters), 2200)

  const handleDrop = (taskId: string, colIndex: number) => {
    setDragOverCol(null)
    setDraggingId(null)
    const task = tasks.data?.find((t) => t.id === taskId)
    if (!task || demo) return
    setNotice('')
    if (task.status === 'DRAFT' && colIndex === 1) {
      advance.mutate({ path: '/tasks/' + taskId + '/plan' })
      return
    }
    if (task.status === 'AWAITING_APPROVAL' && colIndex === 2) {
      go('tasks/' + taskId + '/plan')
      return
    }
    if (task.status === 'VERIFYING' && colIndex === 2) {
      go('tasks/' + taskId + '/diff')
      return
    }
    if (task.status === 'VERIFYING' && colIndex === 4) {
      go('tasks/' + taskId + '/verify')
      return
    }
    setNotice('关键阶段受护栏保护，请在任务工作台内完成审批、执行或验收后再流转。')
  }

  return (
    <div className="space-y-4">
      <PageHeader title="任务" subtitle="按交付阶段管理单仓与分仓任务，点击卡片直达 5 步工作台">
        {!demo && (
          <Button onClick={() => go('tasks/new')}>
            <Plus size={15} />
            新建任务
          </Button>
        )}
      </PageHeader>

      <DemoBanner />
      <ErrorBox error={projects.error} retry={projects.refetch} />

      <TaskFilters
        filters={filters}
        onChange={setFilters}
        projects={projects.data ?? []}
        trailing={
          <div className="flex rounded-full bg-[#F4F6FA] p-1 text-xs">
            <button
              type="button"
              onClick={() => setView('board')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition',
                view === 'board'
                  ? 'bg-[#1677FF] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <Columns3 size={13} />
              看板
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition',
                view === 'list'
                  ? 'bg-[#1677FF] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <List size={13} />
              列表
            </button>
          </div>
        }
      />

      <ErrorBox error={advance.error} />
      {notice && (
        <div
          role="status"
          className="rounded-2xl border border-[#1677FF]/20 bg-[#EAF2FF]/70 px-4 py-2.5 text-xs text-slate-700"
        >
          {notice}
        </div>
      )}

      {tasks.error ? (
        <ErrorBox error={tasks.error} retry={tasks.refetch} />
      ) : tasks.isPending ? (
        <Loading />
      ) : view === 'board' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {columns.map((col, colIndex) => {
            const items = tasks.data.filter((t) => col.states.includes(t.status))
            const isOver = dragOverCol === colIndex
            return (
              <section
                key={col.id}
                onDragOver={(e) => {
                  if (!demo && e.dataTransfer.types.includes('application/x-vero-task')) {
                    e.preventDefault()
                    if (dragOverCol !== colIndex) setDragOverCol(colIndex)
                  }
                }}
                onDragLeave={() => {
                  if (dragOverCol === colIndex) setDragOverCol(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  handleDrop(e.dataTransfer.getData('application/x-vero-task'), colIndex)
                }}
                className={cn(
                  'flex min-h-[460px] flex-col rounded-[18px] bg-[#EAEFF6] p-3 transition-colors',
                  isOver && 'bg-[#DDEAFF] outline-2 outline-dashed outline-[#1677FF] -outline-offset-2',
                )}
              >
                <div className="mb-2.5 flex items-center justify-between px-1">
                  <h2 className={cn('inline-flex items-center gap-1.5 text-xs font-bold', col.accent)}>
                    <span>{col.title}</span>
                    {col.guard === 'lock' && <Lock size={11} className="opacity-70" />}
                    {col.guard === 'spark' && <Sparkles size={11} className="opacity-75" />}
                  </h2>
                  <span
                    className={cn(
                      'rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                      col.countTone,
                    )}
                  >
                    {items.length}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-2.5">
                  {items.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-slate-300/60 bg-white/40 px-3 py-8 text-center text-xs text-slate-400">
                      暂无任务
                    </div>
                  ) : (
                    items.map((t) => (
                      <a
                        key={t.id}
                        href={'#/tasks/' + t.id}
                        draggable={!demo}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('application/x-vero-task', t.id)
                          setDraggingId(t.id)
                        }}
                        onDragEnd={() => {
                          setDraggingId(null)
                          setDragOverCol(null)
                        }}
                        className={cn(
                          'group block space-y-2.5 rounded-[16px] bg-white p-3.5 shadow-[0_1px_6px_rgba(15,23,42,0.05)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(15,23,42,0.08)]',
                          !demo && 'cursor-grab active:cursor-grabbing',
                          draggingId === t.id && 'opacity-45',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-md bg-[#F4F6FA] px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {types[t.type] || t.type}
                          </span>
                          <PriorityBadge priority={t.priority} />
                        </div>

                        <h3 className="line-clamp-2 text-[13.5px] font-semibold leading-snug text-slate-900 group-hover:text-[#1677FF]">
                          {t.title}
                        </h3>

                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                          <FolderGit2 size={12} className="shrink-0 text-slate-400" />
                          <span className="truncate">{t.projectName}</span>
                          <span className="text-slate-300">/</span>
                          <span className="shrink-0">{scopes[t.scope] || t.scope}</span>
                        </div>

                        {Object.keys(t.branches).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(t.branches).map(([repoId, branch]) => (
                              <span
                                key={repoId}
                                className="inline-flex max-w-full items-center gap-1 rounded-md bg-[#F4F6FA] px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600"
                              >
                                <GitBranch size={10} className="shrink-0 text-slate-400" />
                                <span className="truncate">{branch}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-0.5">
                          <StatusBadge state={t.status} />
                          <span className="text-[10.5px] text-slate-400 tabular-nums">
                            {date(t.updatedAt)}
                          </span>
                        </div>
                      </a>
                    ))
                  )}
                </div>

                {col.id === 'done' && (
                  <div className="pt-3 text-center">
                    <a
                      href="#/history"
                      className="text-[11px] font-medium text-slate-500 transition hover:text-[#1677FF]"
                    >
                      超过 7 天自动归入「历史」 →
                    </a>
                  </div>
                )}
              </section>
            )
          })}
        </div>
      ) : tasks.data.length === 0 ? (
        <div className="bento-card p-5">
          <Empty>没有符合筛选条件的任务</Empty>
        </div>
      ) : (
        <section className="bento-card overflow-hidden p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-slate-100 text-xs text-slate-400">
                  <th className="whitespace-nowrap pb-2.5 pr-3 font-medium">任务标题</th>
                  <th className="whitespace-nowrap pb-2.5 pr-3 font-medium">项目与模块</th>
                  <th className="whitespace-nowrap pb-2.5 pr-3 font-medium">基准分支</th>
                  <th className="whitespace-nowrap pb-2.5 pr-3 font-medium">状态</th>
                  <th className="whitespace-nowrap pb-2.5 text-right font-medium">更新时间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.data.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => go('tasks/' + t.id)}
                    className="cursor-pointer transition-colors hover:bg-[#F8FAFC]"
                  >
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-900">{t.title}</span>
                        <PriorityBadge priority={t.priority} />
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {types[t.type] || t.type} / {scopes[t.scope] || t.scope}
                        {t.ticket ? ` / ${t.ticket}` : ''}
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600">
                      <div className="font-medium text-slate-700">{t.projectName}</div>
                      {t.modules.length > 0 && (
                        <div className="mt-0.5 text-slate-400">{t.modules.join('、')}</div>
                      )}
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
                    <td className="py-3 text-right text-xs text-slate-400 tabular-nums">
                      {date(t.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
