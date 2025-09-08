import { createFileRoute } from '@tanstack/react-router'
import { Sparkles, Zap, Server, Layout, ShieldCheck } from 'lucide-react'

export const Route = createFileRoute('/about')({
  component: About,
})

function About() {
  return (
    <div className="space-y-8">
      <section className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h1 className="bg-gradient-to-r from-sky-600 to-violet-600 bg-clip-text text-2xl font-bold text-transparent">
          About Shotgun
        </h1>
        <p className="mt-2 text-slate-600">
          Shotgun is a modern monorepo template that combines the best of current web technologies to create a fast,
          type-safe, and developer-friendly full-stack application.
        </p>
        <p className="mt-2 text-slate-600">
          Built with performance and developer experience in mind, Shotgun leverages Bun's incredible speed for both runtime
          and package management, paired with proven frameworks and libraries.
        </p>
      </section>

      <section>
        <h2 className="text-lg font-semibold tracking-tight">Technology Stack</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="mb-2 inline-flex rounded-lg bg-blue-50 p-2 text-blue-700 ring-1 ring-inset ring-blue-100"><Zap className="size-4" /></div>
            <h3 className="font-semibold">Runtime & Tools</h3>
            <ul className="mt-2 space-y-1 text-sm text-slate-600">
              <li>⚡ Bun - Ultra-fast JavaScript runtime and package manager</li>
              <li>🔥 Vite - Lightning-fast build tool and dev server</li>
              <li>🎯 TypeScript - Static type checking</li>
            </ul>
          </div>
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="mb-2 inline-flex rounded-lg bg-emerald-50 p-2 text-emerald-700 ring-1 ring-inset ring-emerald-100"><Server className="size-4" /></div>
            <h3 className="font-semibold">Backend</h3>
            <ul className="mt-2 space-y-1 text-sm text-slate-600">
              <li>🔥 Hono - Ultra-fast web framework</li>
              <li>🛡️ CORS - Cross-origin resource sharing</li>
              <li>📝 Logging - Request/response logging</li>
            </ul>
          </div>
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="mb-2 inline-flex rounded-lg bg-violet-50 p-2 text-violet-700 ring-1 ring-inset ring-violet-100"><Layout className="size-4" /></div>
            <h3 className="font-semibold">Frontend</h3>
            <ul className="mt-2 space-y-1 text-sm text-slate-600">
              <li>⚛️ React - Modern UI library</li>
              <li>🛣️ TanStack Router - Type-safe routing</li>
              <li>🔧 Devtools - Great development experience</li>
            </ul>
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold tracking-tight">Key Features</h2>
        <div className="mt-3 grid gap-2 text-sm">
          <div className="flex items-center gap-2"><Sparkles className="size-4 text-slate-500" /> Blazing fast iteration and hot reloading</div>
          <div className="flex items-center gap-2"><ShieldCheck className="size-4 text-slate-500" /> End-to-end type safety with TypeScript</div>
          <div className="flex items-center gap-2"><Sparkles className="size-4 text-slate-500" /> Organized monorepo with shared deps</div>
          <div className="flex items-center gap-2"><Sparkles className="size-4 text-slate-500" /> Seamless frontend-backend integration</div>
        </div>
      </section>

      <section className="rounded-xl bg-slate-900 p-4 text-slate-100 shadow-sm ring-1 ring-slate-700/50">
        <h2 className="text-sm font-semibold">How to use Shotgun</h2>
        <ol className="mt-2 list-decimal pl-4 text-sm space-y-2">
          <li>
            Sign up or sign in from the header. You must be authenticated to access the Generator and History pages.
          </li>
          <li>
            Open the Generate page. Write a detailed prompt and optionally upload 1–5 reference images. Choose options like Auto improve and Auto tag, then click Generate.
          </li>
          <li>
            Review results. Download images directly. If tags are returned, you can also download annotations (JSON) or view bounding boxes.
          </li>
          <li>
            Auto‑tagging. Enable Auto tag to request object boxes; you can select label classes to guide detection.
          </li>
          <li>
            History. Visit the History page to see your past interactions. If it’s empty, use the Generator to create your first one.
          </li>
          <li>
            Sign out anytime from the header menu.
          </li>
        </ol>
        <p className="mt-3 text-xs text-slate-400">
          Note: Protected pages require sign‑in. Your Supabase session token is sent to the API automatically when needed.
        </p>
      </section>
    </div>
  )
}
