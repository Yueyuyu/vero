import { useEffect, useState, useSyncExternalStore } from 'react'
import { QueryClient, useQuery, useMutation } from '@tanstack/react-query'
import { create } from 'zustand'
import { isTauri } from '@tauri-apps/api/core'

export type Connection = { url: string; token: string }
function restored(): Connection | null {
  if (isTauri()) return null
  try {
    return JSON.parse(sessionStorage.getItem('vero.session') || 'null')
  } catch {
    return null
  }
}
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
})
export const useSession = create<{
  connection: Connection | null
  demo: boolean
  connect: (c: Connection | null) => void
  select: (b: boolean) => void
}>((set) => ({
  connection: restored(),
  demo: sessionStorage.getItem('vero.mode') === 'demo',
  connect: (c) => {
    cache.clear()
    if (c && !isTauri()) sessionStorage.setItem('vero.session', JSON.stringify(c))
    else sessionStorage.removeItem('vero.session')
    set({ connection: c })
  },
  select: (b) => {
    sessionStorage.setItem('vero.mode', b ? 'demo' : 'real')
    set({ demo: b })
  },
}))
export function address(value: string) {
  const u = new URL(value)
  if (
    u.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(u.hostname) ||
    u.username ||
    u.password ||
    u.pathname !== '/' ||
    u.search ||
    u.hash
  )
    throw new Error('请输入本机 HTTP 服务地址和端口')
  return u.origin
}
export async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
  override?: Connection,
): Promise<T> {
  const { connection, demo } = useSession.getState()
  const c = override ?? connection
  if (!c) throw new Error('请连接本地服务')
  const headers: Record<string, string> = {
    'X-Vero-Token': c.token,
    'X-Vero-Mode': demo ? 'demo' : 'real',
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(address(c.url) + '/api' + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: 'no-store',
  })
  if (!response.ok) {
    let detail = ''
    try {
      detail = (await response.json()).message
    } catch {
      /* HTTP status is available for empty responses. */
    }
    throw new Error(`${response.status} · ${detail || response.statusText}`)
  }
  return response.json() as Promise<T>
}
export function useData<T>(path: string, interval = 0, enabled = true) {
  const mode = useSession((s) => s.demo)
  return useQuery<T>({
    queryKey: [mode, path],
    queryFn: ({ signal }) => request<T>(path, 'GET', undefined, signal),
    enabled,
    refetchInterval: interval || false,
  })
}
export function useAction() {
  return useMutation({
    mutationFn: (a: { path: string; method?: string; body?: unknown }) =>
      request(a.path, a.method ?? 'POST', a.body),
    onSuccess: () => cache.invalidateQueries(),
  })
}
export function buildQuery(path: string, filters: Record<string, string>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (!value) continue
    if (key === 'days') {
      const since = new Date(
        new Date().setHours(0, 0, 0, 0) - (Number(value) - 1) * 86400000,
      ).toISOString()
      params.set('since', since)
    } else {
      params.set(key, value)
    }
  }
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}
export function go(path: string) {
  window.location.hash = '/' + path.replace(/^\/+/, '')
}
const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}
export const useRoute = () =>
  useSyncExternalStore(subscribe, () => window.location.hash.slice(2) || 'dashboard')
export type LogEvent = { seq: number; kind: string; message: string; createdAt: string }
export function useEvents(run: string | undefined) {
  const connection = useSession((s) => s.connection),
    demo = useSession((s) => s.demo)
  const [events, setEvents] = useState<LogEvent[]>([]),
    [error, setError] = useState('')
  useEffect(() => {
    setEvents([])
    setError('')
    if (!run || !connection) return
    const abort = new AbortController()
    let cursor = 0,
      done = false
    const signal = abort.signal
    async function follow(c: Connection) {
      while (!signal.aborted && !done) {
        try {
          const res = await fetch(address(c.url) + '/api/runs/' + run + '/events', {
            headers: {
              'X-Vero-Token': c.token,
              'X-Vero-Mode': demo ? 'demo' : 'real',
              'Last-Event-ID': String(cursor),
            },
            signal,
            cache: 'no-store',
          })
          if (!res.ok || !res.body) {
            if ([401, 403, 404].includes(res.status)) done = true
            throw new Error('日志流 HTTP ' + res.status)
          }
          setError('')
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
          let buffer = ''
          try {
            while (!signal.aborted && !done) {
              const part = await reader.read()
              if (part.done) break
              buffer += part.value
              let delimiter: RegExpExecArray | null
              while ((delimiter = /\r?\n\r?\n/.exec(buffer))) {
                const frame = buffer.slice(0, delimiter.index)
                buffer = buffer.slice(delimiter.index + delimiter[0].length)
                const lines = frame.split(/\r?\n/)
                const data = lines
                  .filter((l) => l.startsWith('data:'))
                  .map((l) => l.slice(5).trimStart())
                  .join('\n')
                if (!data) continue
                const item = JSON.parse(data) as LogEvent
                if (item.seq > cursor && !signal.aborted) {
                  cursor = item.seq
                  setEvents((old) => [...old, item])
                  if (item.kind === 'end') done = true
                }
              }
            }
          } finally {
            await reader.cancel().catch(() => {})
          }
        } catch (e) {
          if (!signal.aborted) setError(e instanceof Error ? e.message : '日志连接中断')
        }
        if (!done && !signal.aborted)
          await new Promise<void>((resolve) => {
            const finish = () => {
              clearTimeout(timer)
              signal.removeEventListener('abort', finish)
              resolve()
            }
            const timer = setTimeout(finish, 800)
            signal.addEventListener('abort', finish, { once: true })
          })
      }
    }
    void follow(connection)
    return () => abort.abort()
  }, [run, connection, demo])
  return { events, error }
}
