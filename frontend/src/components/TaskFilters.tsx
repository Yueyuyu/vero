import { RotateCcw, Search } from 'lucide-react'
import { scopes, sources, types, type Project } from '../types'
import { Button } from './ui/button'
import { VeroSelect } from './ui/select'

export function TaskFilters({
  filters,
  onChange,
  projects,
  history = false,
  showSearch = false,
  trailing,
}: {
  filters: Record<string, string>
  onChange: (next: Record<string, string>) => void
  projects: Project[]
  history?: boolean
  showSearch?: boolean
  trailing?: React.ReactNode
}) {
  const update = (key: string, value: string) => {
    const next = { ...filters, [key]: value }
    if (key === 'projectId') next.module = ''
    onChange(next)
  }

  const modules = Array.from(
    new Set(
      projects
        .filter((p) => !filters.projectId || p.id === filters.projectId)
        .flatMap((p) => p.modules.map((m) => m.name)),
    ),
  )

  const hasActive = Object.values(filters).some(Boolean)

  return (
    <div className="bento-card flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {showSearch && (
          <label className="relative flex min-w-[210px] flex-1 max-w-[280px] items-center">
            <Search size={14} className="pointer-events-none absolute left-3 text-slate-400" />
            <input
              aria-label="历史关键词"
              placeholder="搜索任务、项目或工单..."
              value={filters.q ?? ''}
              onChange={(e) => update('q', e.target.value)}
              className="h-8 w-full rounded-full bg-[#F4F6FA] pl-8 pr-3 text-xs text-slate-700 placeholder:text-slate-400 transition focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25"
            />
          </label>
        )}

        <VeroSelect
          variant="pill"
          label="项目筛选"
          allLabel="全部项目"
          value={filters.projectId || ''}
          options={Object.fromEntries(projects.map((p) => [p.id, p.name]))}
          onChange={(v) => update('projectId', v)}
        />
        <VeroSelect
          variant="pill"
          label="任务类型"
          allLabel="全部类型"
          value={filters.type || ''}
          options={types}
          onChange={(v) => update('type', v)}
        />
        <VeroSelect
          variant="pill"
          label="业务模块"
          allLabel="全部模块"
          value={filters.module || ''}
          options={Object.fromEntries(modules.map((m) => [m, m]))}
          onChange={(v) => update('module', v)}
        />
        <VeroSelect
          variant="pill"
          label="改动端别"
          allLabel="全部端别"
          value={filters.scope || ''}
          options={scopes}
          onChange={(v) => update('scope', v)}
        />
        {history ? (
          <VeroSelect
            variant="pill"
            label="证据来源"
            allLabel="全部证据来源"
            value={filters.source || ''}
            options={{
              real: sources.real,
              mock: sources.mock,
              mixed: sources.mixed,
              none: sources.none,
            }}
            onChange={(v) => update('source', v)}
          />
        ) : (
          <VeroSelect
            variant="pill"
            label="时间范围"
            allLabel="全部时间"
            value={filters.days || ''}
            options={{ '7': '最近 7 天', '30': '最近 30 天' }}
            onChange={(v) => update('days', v)}
          />
        )}

        {hasActive && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange({})}
            className="text-slate-500"
          >
            <RotateCcw size={12} />
            重置
          </Button>
        )}
      </div>

      {trailing && <div className="flex shrink-0 items-center gap-2">{trailing}</div>}
    </div>
  )
}
