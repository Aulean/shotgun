import { createRootRoute, Link, Outlet, useNavigate } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/router-devtools'
import { useAuth } from '@/auth/useAuth'
import { supabase } from '@/lib/supabase'

function HeaderAuth() {
  const { user, isLoading } = useAuth()
  const navigate = useNavigate()

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) {
      console.error(error.message)
      return
    }
    navigate({ to: '/login' })
  }

  if (isLoading) return null

  return (
    <div className="flex items-center gap-2 sm:gap-4">
      {!user ? (
        <>
          <Link to="/login" className="text-sm font-medium text-slate-600 hover:text-slate-900">Sign in</Link>
          <Link to="/signup" className="text-sm font-medium text-white bg-blue-600 px-3 py-1 rounded-md hover:bg-blue-700">Sign up</Link>
        </>
      ) : (
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-600">{user.email}</span>
          <button onClick={handleSignOut} className="text-sm font-medium text-slate-600 hover:text-slate-900">Sign out</button>
        </div>
      )}
    </div>
  )
}

export const Route = createRootRoute({
  component: () => (
    <>
      <div className="relative min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50 text-slate-900 antialiased">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-24 left-1/2 h-72 w-[90vw] -translate-x-1/2 rounded-full bg-[radial-gradient(50%_50%_at_50%_50%,rgba(56,189,248,0.25)_0%,rgba(255,255,255,0)_70%)]"></div>
        </div>
        <nav className="sticky top-0 z-40 w-full border-b bg-white/80 backdrop-blur shadow-sm">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
            <Link to="/" className="text;base font-semibold bg-gradient-to-r from-sky-500 to-violet-600 bg-clip-text text-transparent" activeOptions={{ exact: true }}>
              🚁 Shotgun
            </Link>
            <div className="flex items-center gap-2 sm:gap-4">
              <Link
                to="/"
                className="text-sm font-medium text-slate-600 hover:text-slate-900"
                activeOptions={{ exact: true }}
                activeProps={{ className: 'text-slate-900' }}
              >
                Home
              </Link>
              <Link
                to="/generate"
                className="text-sm font-medium text-slate-600 hover:text-slate-900"
                activeProps={{ className: 'text-slate-900' }}
              >
                Generate
              </Link>
              <Link
                to="/history"
                className="text-sm font-medium text-slate-600 hover:text-slate-900"
                activeProps={{ className: 'text-slate-900' }}
              >
                History
              </Link>
              <Link
                to="/about"
                className="text-sm font-medium text-slate-600 hover:text-slate-900"
                activeProps={{ className: 'text-slate-900' }}
              >
                About
              </Link>
              <HeaderAuth />
            </div>
          </div>
        </nav>

        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      <TanStackRouterDevtools />
    </>
  ),
})
