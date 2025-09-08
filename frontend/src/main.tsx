import React, { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import './index.css'

// Import the generated route tree
import { routeTree } from './routeTree.gen'
import { supabase } from './lib/supabase'
import { AuthProvider } from './auth/AuthProvider'

// Create a new router instance
const router = createRouter({ 
  routeTree,
  defaultStructuralSharing: true, // Enable for better performance with React 19
  context: { supabase },
})

// Register the router instance for type safety
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

// Configure QueryClient for React 19 compatibility
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: (failureCount, error) => {
        // Better error handling for React 19
        if (error instanceof Error && error.message.includes('Invalid hook call')) {
          return false
        }
        return failureCount < 3
      },
    },
  },
})

// Render the app
const rootElement = document.getElementById('root')!
if (!rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement)
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} />
          <ReactQueryDevtools initialIsOpen={false} />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  )
}
