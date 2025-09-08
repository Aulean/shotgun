import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import { UserRound, Mail } from 'lucide-react'

export const Route = createFileRoute('/users')({
  component: Users,
})

interface User {
  id: number
  name: string
  email: string
  createdAt?: string
}

function Users() {
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(false)
  const [newUser, setNewUser] = useState({ name: '', email: '' })
  const [creating, setCreating] = useState(false)

  const fetchUsers = async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/users')
      const data = await response.json()
      setUsers(data.users || [])
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('Failed to fetch users:', message)
    } finally {
      setLoading(false)
    }
  }

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newUser.name || !newUser.email) return

    setCreating(true)
    try {
      const response = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUser),
      })

      if (response.ok) {
        const data = await response.json()
        setUsers((prev) => [...prev, data.user])
        setNewUser({ name: '', email: '' })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('Failed to create user:', message)
    } finally {
      setCreating(false)
    }
  }

  useEffect(() => {
    fetchUsers()
  }, [])

  return (
    <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Users</h1>
        <button
          className="inline-flex items-center rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-900 shadow-sm ring-1 ring-slate-200 hover:bg-slate-200 disabled:opacity-50"
          onClick={fetchUsers}
          disabled={loading}
        >
          {loading ? 'Loading...' : 'Refresh'}
        </button>
      </div>

      <div className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">Create New User</h2>
        <form onSubmit={createUser} className="flex flex-wrap gap-3">
          <input
            className="min-w-[200px] flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            type="text"
            placeholder="Name"
            value={newUser.name}
            onChange={(e) => setNewUser((prev) => ({ ...prev, name: e.target.value }))}
            required
          />
          <input
            className="min-w-[200px] flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            type="email"
            placeholder="Email"
            value={newUser.email}
            onChange={(e) => setNewUser((prev) => ({ ...prev, email: e.target.value }))}
            required
          />
          <button
            type="submit"
            className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            disabled={creating}
          >
            {creating ? 'Creating...' : 'Create User'}
          </button>
        </form>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Users List ({users.length})</h2>

        {loading ? (
          <div className="rounded-md bg-slate-50 p-6 text-center text-slate-600">Loading users...</div>
        ) : users.length === 0 ? (
          <div className="rounded-md bg-slate-50 p-6 text-center text-slate-600">
            No users found. Create your first user above!
          </div>
        ) : (
          <div className="grid gap-3">
            {users.map((user) => (
              <div
                key={user.id}
className="group rounded-lg border border-slate-200 bg-slate-50 p-4 transition hover:-translate-y-0.5 hover:bg-white hover:shadow-sm"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className="flex size-10 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-violet-600 text-sm font-semibold text-white shadow-sm">
                      {(user.name?.[0] ?? '?').toUpperCase()}
                    </div>
                    <div>
                      <h3 className="flex items-center gap-2 text-base font-semibold"><UserRound className="size-4 text-slate-500" /> {user.name}</h3>
                      <p className="mt-0.5 flex items-center gap-2 text-sm text-slate-600"><Mail className="size-4 text-slate-400" /> {user.email}</p>
                      {user.createdAt && (
                        <p className="mt-1 text-xs text-slate-500">
                          Created: {new Date(user.createdAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="rounded-full bg-blue-600/10 px-2 py-1 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-600/20">
                    ID: {user.id}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
