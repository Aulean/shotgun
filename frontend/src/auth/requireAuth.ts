import { redirect } from '@tanstack/react-router'
import type { RouterContext } from '@tanstack/react-router'

export async function requireAuth(
  context: RouterContext['context'],
  location: { href?: string; pathname: string; search?: string; hash?: string },
) {
  // Expecting context.supabase to be present
  const supabase = (context as any).supabase
  const { data, error } = await supabase.auth.getSession()
  if (error) {
    console.error(error.message)
  }
  const session = data?.session
  if (!session) {
    const href =
      location.href || `${location.pathname}${location.search ?? ''}${location.hash ?? ''}`
    throw redirect({
      to: '/login',
      search: { redirectTo: href },
    })
  }
  return session
}
