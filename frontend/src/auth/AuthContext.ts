import { createContext, useContext } from 'react'

export type AuthValue = {
  user: any | null
  session: any | null
  isLoading: boolean
}

export const AuthContext = createContext<AuthValue | undefined>(undefined)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
