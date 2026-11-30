import { useState } from 'react'
import { ArrowUpRight, CalendarDays, Check, ClipboardCopy, FileText, FolderGit2 } from 'lucide-react'
import { buildQuery, request, useData } from '../api'
import { DemoBanner, Empty, ErrorBox, Loading, PageHeader } from '../components/Feedback'
import { TaskFilters } from '../components/TaskFilters'
import { PriorityBadge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Modal } from '../components/ui/dialog'
import { cn } from '../components/ui/utils'
import { date, scopes, types, type Project, type Task } from '../types'

export function HistoryPage() {
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [period, setPeriod] = useState<'week' | 'month'>('week')
  const [reportText, setReportText] = useState<string | null>(null)
  const [copyStatus, setCopyStatus] = useState('')
  const [reportError, setReportError] = useState('')
  const [loadingReport, setLoadingReport] = useState(false)

  const projects = useData<Project[]>('/projects')
  const history = useData<Task[]>(buildQuery('/history', filters))

  const groups: Record<string, Task[]> = {}
  for (const task of history.data ?? []) {
    if (!task.completedAt) continue
    const d = new Date(task.completedAt)
    if (period === 'week') {
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    }
    const label =
      period === 'week'
        ? `${d.toLocaleDateString('zh-CN')} 所在周`
        : `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`
    ;(groups[label] ??= []).push(task)
  }

  const openWeeklyReport = async () => {
    setLoadingReport(true)
    setReportError('')
    setCopyStatus('')
    try {
      const res = await request<{ markdown: string }>(buildQuery('/history/report', filters))
      setReportText(res.markdown)
      try {
        await navigator.clipboard.writeText(res.markdown)
        setCopyStatus('已自动复制到剪贴板')
      } catch {
        setCopyStatus('已生成摘要，可点击下方按钮复制')
      }
    } catch (e) {
      setReportError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingReport(false)
    }
  }

  const copyMarkdown = async () => {
    if (!reportText) return
    try {
      await navigator.clipboard.writeText(reportText)
      setCopyStatus('已复制 Markdown 周报')
    } catch (e) {
      setCopyStatus(e instanceof Error ? e.message : '复制失败')
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="历史"
        subtitle="永久按周/月归档的全部已完成需求，工作区清理后仍保留方案、快照与验收证据"
      >
        <Button variant="default" disabled={loadingReport} onClick={openWeeklyReport}>
          <ClipboardCopy size={14} />
          {loadingReport ? '生成中...' : '生成本周周报 (Markdown)'}
        </Button>
      </PageHeader>

      <DemoBanner message="当前展示虚构历史归档示例，可用于体验多维筛选与 Markdown 周报生成。" />
      <ErrorBox error={projects.error} retry={projects.refetch} />
      <ErrorBox error={reportError} />

      <TaskFilters
        history
        showSearch
        filters={filters}
        onChange={setFilters}
        projects={projects.data ?? []}
        trailing={
          <div className="flex rounded-full bg-[#F4F6FA] p-1 text-xs">
            {(
              [
                ['week', '按周'],
                ['month', '按月'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={cn(
                  'rounded-full px-3 py-1 font-medium transition',
                  period === key
                    ? 'bg-[#1677FF] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {history.error ? (
        <ErrorBox error={history.error} retry={history.refetch} />
      ) : history.isPending ? (
        <Loading />
      ) : history.data.length === 0 ? (
        <div className="bento-card p-6">
          <Empty>暂无符合条件的已归档任务</Empty>
        </div>
      ) : (
        <div className="space-y-4">
          {Object.entries(groups).map(([groupTitle, rows]) => (
            <section key={groupTitle} className="bento-card overflow-hidden p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="inline-flex items-center gap-2 text-[14px] font-semibold text-slate-800">
                  <CalendarDays size={16} className="text-[#1677FF]" />
                  <span>{groupTitle}</span>
                </h2>
                <span className="rounded-full bg-[#F4F6FA] px-2.5 py-0.5 text-[11px] font-medium text-slate-500 tabular-nums">
                  {rows.length} 项归档
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {rows.map((t) => (
                  <a
                    key={t.id}
                    href={'#/tasks/' + t.id}
                    className="group flex flex-wrap items-center justify-between gap-3 py-3 transition-colors hover:bg-[#F8FAFC] -mx-2 px-2 rounded-xl"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900 group-hover:text-[#1677FF]">
                          {t.title}
                        </span>
                        <span className="rounded-md bg-[#F4F6FA] px-2 py-0.5 text-[11px] text-slate-600">
                          {types[t.type] || t.type}
                        </span>
                        <PriorityBadge priority={t.priority} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <FolderGit2 size={12} />
                          {t.projectName}
                        </span>
                        <span>/</span>
                        <span>{scopes[t.scope] || t.scope}</span>
                        {t.modules.length > 0 && (
                          <>
                            <span>/</span>
                            <span>{t.modules.join('、')}</span>
                          </>
                        )}
                        {t.ticket && (
                          <>
                            <span>/</span>
                            <span className="font-mono text-slate-500">{t.ticket}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3 text-xs text-slate-400 tabular-nums">
                      <span>完成于 {t.completedAt ? date(t.completedAt) : '—'}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F6FA] px-2.5 py-1 text-[11px] font-medium text-slate-600 group-hover:bg-[#EAF2FF] group-hover:text-[#1677FF]">
                        回看档案
                        <ArrowUpRight size={13} />
                      </span>
                    </div>
                  </a>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Modal
        open={reportText !== null}
        close={() => setReportText(null)}
        title="本周交付周报摘要 (Markdown)"
        description="基于当前筛选结果自动汇总已完成任务与真实/Mock 验收证据"
      >
        <div className="space-y-4">
          {copyStatus && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-700"
            >
              <Check size={14} />
              <span>{copyStatus}</span>
            </div>
          )}
          <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <FileText size={13} />
              Markdown 原文
            </div>
            <pre className="max-h-[340px] overflow-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-700">
              {reportText}
            </pre>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setReportText(null)}>
              关闭
            </Button>
            <Button onClick={copyMarkdown}>
              <ClipboardCopy size={14} />
              复制 Markdown
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
