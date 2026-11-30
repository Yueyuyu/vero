import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { invoke, isTauri } from '@tauri-apps/api/core'
import {
  ArrowRight,
  Columns3,
  FolderGit2,
  History,
  LayoutDashboard,
  Monitor,
  SlidersHorizontal,
  Unplug,
} from 'lucide-react'
import {
  address,
  cache,
  request,
  useData,
  useRoute,
  useSession,
  type Connection,
} from './api'
import { ErrorBox, Field, TextInput } from './components/Feedback'
import { Button } from './components/ui/button'
import { cn } from './components/ui/utils'
import { DashboardPage } from './pages/DashboardPage'
import { HistoryPage } from './pages/HistoryPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { TaskDetailPage } from './pages/TaskDetailPage'
import { TaskFormPage } from './pages/TaskFormPage'
import { TasksPage } from './pages/TasksPage'
import { ToolsPage } from './pages/ToolsPage'
import type { DashboardData } from './types'
import './styles.css'

const navItems = [
  { id: 'dashboard', name: '仪表盘', icon: LayoutDashboard },
  { id: 'tasks', name: '任务', icon: Columns3 },
  { id: 'history', name: '历史', icon: History },
  { id: 'projects', name: '项目', icon: FolderGit2 },
  { id: 'tools', name: '工具与设置', icon: SlidersHorizontal },
]

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-2 pt-1 pb-5">
      <img src="/vero.svg" width={30} height={30} alt="Vero" className="rounded-lg shadow-xs" />
      <div className="leading-tight">
        <div className="text-[15px] font-bold tracking-tight text-slate-900">Vero</div>
        <div className="text-[10.5px] font-medium text-slate-400">Local Workbench</div>
      </div>
    </div>
  )
}

function ConnectScreen() {
  const connect = useSession((s) => s.connect)
  const [url, setUrl] = useState('http://127.0.0.1:8765')
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!isTauri()) return
    let active = true
    invoke<Connection>('connection')
      .then(async (c) => {
        await request('/health', 'GET', undefined, undefined, c)
        if (active) connect(c)
      })
      .catch((e) => {
        if (active) setError(String(e))
      })
    return () => {
      active = false
    }
  }, [connect])

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F3F5F8] p-6">
      <div className="bento-card w-full max-w-md space-y-5 p-7">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/vero.svg" width={34} height={34} alt="Vero" className="rounded-xl" />
            <div>
              <div className="text-[17px] font-bold tracking-tight text-slate-900">Vero</div>
              <div className="text-[11px] text-slate-400">Local-first AI 开发工作台</div>
            </div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EAF2FF] text-[#1677FF]">
            <Monitor size={20} />
          </div>
        </div>

        <div className="space-y-1">
          <h1 className="text-[19px] font-semibold text-slate-900">连接本地工作台</h1>
          <p className="text-xs leading-relaxed text-slate-500">
            输入本机 Vero 后端监听地址与当前会话令牌（Token 仅保存在浏览器会话内存中）。
          </p>
        </div>

        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError('')
            try {
              const c = { url: address(url), token }
              await request('/health', 'GET', undefined, undefined, c)
              connect(c)
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err))
            } finally {
              setBusy(false)
            }
          }}
        >
          <Field label="本地服务地址">
            <TextInput value={url} onChange={(e) => setUrl(e.target.value)} required />
          </Field>
          <Field label="会话令牌 (X-Vero-Token)">
            <TextInput
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              autoComplete="off"
              required
            />
          </Field>
          <ErrorBox error={error} />
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? '正在验证连接...' : '连接工作台'}
            <ArrowRight size={15} />
          </Button>
        </form>
      </div>
    </main>
  )
}

function SidebarStatus({ demo, onDisconnect }: { demo: boolean; onDisconnect: () => void }) {
  const health = useData<{ status: string }>('/health', 12000)
  const isError = Boolean(health.error)
  const dotClass = isError
    ? 'bg-rose-500'
    : demo
      ? 'bg-[#1677FF]'
      : health.isPending
        ? 'bg-amber-400 animate-pulse'
        : 'bg-emerald-500'

  const statusText = isError
    ? '服务不可达'
    : health.isPending
      ? '连接中...'
      : demo
        ? '演示沙盒'
        : '127.0.0.1'

  return (
    <div className="space-y-2 rounded-2xl border border-white bg-white/85 p-3 text-xs shadow-[0_1px_4px_rgba(15,23,42,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-slate-500">本地服务</span>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 font-medium',
            isError ? 'text-rose-600' : demo ? 'text-[#1677FF]' : 'text-emerald-600',
          )}
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', dotClass)} />
          {statusText}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 text-slate-500">
        <span>数据模式</span>
        <span className="font-medium text-slate-700">{demo ? 'Demo 只读' : '本地工作区'}</span>
      </div>

      <button
        type="button"
        onClick={onDisconnect}
        className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F4F6FA] py-1.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-200/75 hover:text-slate-900"
      >
        <Unplug size={12} />
        断开连接
      </button>
    </div>
  )
}

function AppShell() {
  const connection = useSession((s) => s.connection)
  const demo = useSession((s) => s.demo)
  const connect = useSession((s) => s.connect)
  const route = useRoute()
  const [page, id, action] = route.split('/')

  const summary = useData<DashboardData>('/dashboard', 8000, Boolean(connection))
  if (!connection) return <ConnectScreen />

  const activeCount = summary.data?.tasks.filter((t) => t.status !== 'DONE').length
  const doneCount = summary.data?.counts.find((c) => c.status === 'DONE')?.total

  const content =
    page === 'dashboard' ? (
      <DashboardPage />
    ) : page === 'tasks' ? (
      id === 'new' ? (
        <TaskFormPage />
      ) : id ? (
        action === 'edit' ? (
          <TaskFormPage id={id} />
        ) : (
          <TaskDetailPage key={id + String(action ?? '')} id={id} panel={action} />
        )
      ) : (
        <TasksPage />
      )
    ) : page === 'history' ? (
      <HistoryPage />
    ) : page === 'projects' ? (
      <ProjectsPage />
    ) : page === 'tools' ? (
      <ToolsPage />
    ) : (
      <div className="bento-card space-y-3 p-6">
        <h2 className="text-base font-semibold text-slate-900">找不到这个页面</h2>
        <a href="#/dashboard" className="text-xs font-medium text-[#1677FF] hover:underline">
          返回仪表盘
        </a>
      </div>
    )

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F5F8] md:h-screen md:flex-row md:overflow-hidden">
      {/* Left FlClash Cloud-Mist Sidebar (214px on desktop, horizontal bar on narrow screens) */}
      <aside className="flex shrink-0 flex-col justify-between border-b border-slate-200/75 bg-[#ECEFF4]/95 p-3.5 select-none md:w-[214px] md:border-r md:border-b-0">
        <div>
          <Brand />
          <nav className="flex gap-1 overflow-x-auto text-[13.5px] text-slate-600 md:flex-col md:space-y-1 md:overflow-visible">
            {navItems.map((item) => {
              const active = item.id === page
              const badgeCount =
                item.id === 'tasks'
                  ? activeCount
                  : item.id === 'history'
                    ? doneCount
                    : undefined

              return (
                <a
                  key={item.id}
                  href={'#/' + item.id}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex shrink-0 items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 transition-colors',
                    active ? 'sidebar-nav-active' : 'hover:bg-white/55 hover:text-slate-900',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <item.icon size={17} strokeWidth={1.8} className="shrink-0" />
                    <span>{item.name}</span>
                  </span>
                  {badgeCount !== undefined && badgeCount > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                        item.id === 'tasks'
                          ? 'bg-[#1677FF]/12 text-[#1677FF]'
                          : 'bg-slate-200/80 text-slate-600',
                      )}
                    >
                      {badgeCount}
                    </span>
                  )}
                </a>
              )
            })}
          </nav>
        </div>

        <div className="mt-4 hidden md:block">
          <SidebarStatus demo={demo} onDisconnect={() => connect(null)} />
        </div>
      </aside>

      {/* Main Content Canvas */}
      <main className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-7">
        <div className="mx-auto max-w-[1320px]" key={demo ? 'demo' : 'real'}>
          {content}
        </div>
      </main>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={cache}>
      <AppShell />
    </QueryClientProvider>
  </StrictMode>,
)
