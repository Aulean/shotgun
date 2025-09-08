import { createFileRoute, Link, Outlet, useRouterState } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { requireAuth } from '@/auth/requireAuth'

export const Route = createFileRoute('/history')({
  beforeLoad: async ({ context, location }) => {
    await requireAuth(context, location)
  },
  component: History,
})

type Interaction = {
  id: string | number
  type?: string
  createdAt?: string
  prompt?: string
  status?: string
  summary?: string
}

function History() {
  const [items, setItems] = useState<Interaction[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { location } = useRouterState()
  const showingDetail = useMemo(() => location.pathname.startsWith('/history/'), [location.pathname])

  const fetchHistory = async () => {
    setLoading(true)
    setError(null)
    try {
      // Include Supabase access token
      const { data } = await (await import('@/lib/supabase')).supabase.auth.getSession()
      const token = data.session?.access_token
      const res = await fetch('/api/history?page=1&limit=20', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
      if (!res.ok) {
        const t = await res.text()
        throw new Error(`Failed: ${res.status} ${t}`)
      }
      const json = await res.json()
      const list = (json.items || json.history || []) as Interaction[]
      setItems(Array.isArray(list) ? list : [])
    } catch (e: any) {
      console.error(e?.message || 'Unknown error')
      setError(e?.message || 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchHistory()
  }, [])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">History</h1>
        <button
          onClick={fetchHistory}
          disabled={loading}
          className="inline-flex items-center rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-900 shadow-sm ring-1 ring-slate-200 hover:bg-slate-200 disabled:opacity-50"
        >
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="rounded-md bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">
          {error}
        </div>
      )}

      {!showingDetail && (loading && !items.length ? (
        <div className="rounded-md bg-slate-50 p-6 text-center text-slate-600">Loading…</div>
      ) : items.length === 0 ? (
        <div className="rounded-md bg-slate-50 p-6 text-center text-slate-600">
          <div>No interactions yet.</div>
          <div className="mt-2">Go create one on the Generate page!</div>
          <div className="mt-4">
            <Link to="/generate" className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700">
              Open Generator
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          {items.map((it) => (
            <Link
              key={String(it.id)}
              to="/history/$id"
              params={{ id: String(it.id) }}
              className="group rounded-lg border border-slate-200 bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-sm block"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    {it.type || 'Interaction'} {it.status ? `· ${it.status}` : ''}
                  </div>
                  {it.prompt && (
                    <div className="mt-1 line-clamp-2 text-sm text-slate-600">{it.prompt}</div>
                  )}
                  {it.summary && (
                    <div className="mt-1 text-sm text-slate-600">{it.summary}</div>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {it.createdAt ? new Date(it.createdAt).toLocaleString() : ''}
                </div>
              </div>
            </Link>
          ))}
        </div>
      ))}
      <div className="mt-6">
        <Outlet />
      </div>
    </div>
  )
}
