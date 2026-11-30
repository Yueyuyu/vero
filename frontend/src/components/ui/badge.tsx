import { states, type TaskStatus } from '../../types'
import { cn } from './utils'

const statusTone: Record<TaskStatus, { pill: string; dot: string }> = {
  DRAFT: { pill: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
  PLANNING: { pill: 'bg-[#EAF2FF] text-[#1677FF]', dot: 'bg-[#1677FF] animate-pulse' },
  AWAITING_APPROVAL: { pill: 'bg-[#EAF2FF] text-[#1677FF]', dot: 'bg-[#1677FF]' },
  PREPARING: { pill: 'bg-[#EAF2FF] text-[#1677FF]', dot: 'bg-[#1677FF] animate-pulse' },
  EXECUTING: { pill: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500 animate-pulse' },
  VERIFYING: { pill: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  DONE: { pill: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
}

export function StatusBadge({ state, className }: { state: TaskStatus; className?: string }) {
  const tone = statusTone[state]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium',
        tone.pill,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', tone.dot)} />
      {states[state]}
    </span>
  )
}

export function PriorityBadge({ priority }: { priority: string }) {
  const tone =
    priority === 'P0'
      ? 'bg-rose-50 text-rose-600 border border-rose-200/70'
      : priority === 'P1'
        ? 'bg-amber-50 text-amber-700 border border-amber-200/70'
        : 'bg-slate-100 text-slate-600 border border-slate-200/70'
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
        tone,
      )}
    >
      {priority}
    </span>
  )
}
