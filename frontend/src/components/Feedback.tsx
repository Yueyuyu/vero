import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react'
import { AlertCircle, FlaskConical, Inbox, LoaderCircle, RefreshCw } from 'lucide-react'
import { useSession } from '../api'
import { Button } from './ui/button'
import { cn } from './ui/utils'

export function Empty({
  children,
  action,
  className,
}: {
  children: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-slate-200/80 bg-[#F8FAFC] px-6 py-10 text-center text-xs text-slate-500',
        className,
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-xs">
        <Inbox size={20} strokeWidth={1.6} />
      </div>
      <div className="max-w-sm leading-relaxed">{children}</div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  )
}

export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  if (!error) return null
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/90 px-4 py-3 text-xs text-rose-700"
    >
      <div className="flex items-center gap-2">
        <AlertCircle size={15} className="shrink-0 text-rose-500" />
        <span className="leading-relaxed">
          {error instanceof Error ? error.message : String(error)}
        </span>
      </div>
      {retry && (
        <Button type="button" variant="outline" size="sm" onClick={retry}>
          <RefreshCw size={13} />
          重试
        </Button>
      )}
    </div>
  )
}

export function Loading({ label = '加载中...' }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2.5 rounded-2xl bg-white/70 py-14 text-xs text-slate-500"
    >
      <LoaderCircle size={18} className="animate-spin text-[#1677FF]" />
      <span>{label}</span>
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-[22px] font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export function DemoBanner({ message }: { message?: string }) {
  const demo = useSession((s) => s.demo)
  const select = useSession((s) => s.select)
  if (!demo) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1677FF]/15 bg-[#EAF2FF]/75 px-4 py-2.5 text-xs text-slate-700">
      <div className="flex items-center gap-2">
        <FlaskConical size={15} className="shrink-0 text-[#1677FF]" />
        <span>
          <strong className="font-semibold text-slate-900">演示模式（只读）</strong>
          {' — '}
          {message ?? '当前展示虚构双仓示例数据，新建、编辑与执行按钮已隐藏，不会改动本机仓库。'}
        </span>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => select(false)}>
        切回本地工作区
      </Button>
    </div>
  )
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="flex items-center justify-between text-xs font-medium text-slate-600">
        <span>{label}</span>
        {hint && <span className="font-normal text-slate-400">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        'h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-800 placeholder:text-slate-400 transition focus:border-[#1677FF] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/20 disabled:bg-slate-50 disabled:text-slate-500',
        className,
      )}
    />
  )
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(
        'w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-800 placeholder:text-slate-400 transition focus:border-[#1677FF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/20 disabled:opacity-60',
        className,
      )}
    />
  )
}
