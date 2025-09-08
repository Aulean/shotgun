import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect } from 'react'
import { Wand2, Activity, Loader2, Zap, Image as ImageIcon, ShieldCheck, ArrowRight } from 'lucide-react'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  const [healthStatus, setHealthStatus] = useState<any>(null)
  const [loading, setLoading] = useState(false)

  const checkBackendHealth = async () => {
    setLoading(true)
    try {
      const response = await fetch('/api/health')
      const data = await response.json()
      setHealthStatus(data)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('Failed to fetch health status:', message)
      setHealthStatus({ status: 'error', message: 'Backend unavailable' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    checkBackendHealth()
  }, [])

  return (
    <div className="space-y-12">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 p-10 text-white shadow-lg ring-1 ring-white/10">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -right-24 -top-24 h-64 w-64 rounded-full bg-sky-400/30 blur-3xl"></div>
          <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-violet-400/20 blur-3xl"></div>
        </div>
        <div className="relative mx-auto max-w-4xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-2 py-1 text-xs font-medium ring-1 ring-inset ring-white/20">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> New
          </div>
          <h1 className="mt-3 text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
            Build better vision datasets, faster
          </h1>
          <p className="mt-4 text-slate-300">
            Shotgun turns prompts and a few reference images into high‑quality training data. Generate, auto‑tag, and iterate in minutes—not weeks.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a
              href="/generate"
              className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:scale-[1.02] hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Wand2 className="mr-2 size-4" /> Generate images <ArrowRight className="ml-2 size-4 opacity-90" />
            </a>
            <button
              onClick={checkBackendHealth}
              disabled={loading}
              className="inline-flex items-center rounded-md bg-white/10 px-4 py-2 text-sm font-medium text-white ring-1 ring-inset ring-white/20 transition hover:scale-[1.02] hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" /> Checking API...
                </>
              ) : (
                <>
                  <Activity className="mr-2 size-4" /> Check API
                </>
              )}
            </button>
            {healthStatus && (
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-inset ${
                  healthStatus.status === 'ok'
                    ? 'bg-emerald-400/10 text-emerald-200 ring-emerald-300/30'
                    : 'bg-rose-400/10 text-rose-200 ring-rose-300/30'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    healthStatus.status === 'ok' ? 'bg-emerald-300' : 'bg-rose-300'
                  }`}
                />
                {healthStatus.status}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Social proof placeholder */}
      <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="mx-auto grid max-w-5xl grid-cols-2 items-center gap-4 text-center text-sm text-slate-600 sm:grid-cols-4">
          <div>
            <div className="text-2xl font-semibold text-slate-900">10x</div>
            Faster iteration
          </div>
          <div>
            <div className="text-2xl font-semibold text-slate-900">5</div>
            Reference images
          </div>
          <div>
            <div className="text-2xl font-semibold text-slate-900">Auto</div>
            Tagging & boxes
          </div>
          <div>
            <div className="text-2xl font-semibold text-slate-900">Type‑safe</div>
            React + TS
          </div>
        </div>
      </section>

      {/* Value props */}
      <section>
        <h2 className="text-lg font-semibold tracking-tight">Why teams choose Shotgun</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="group rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-2 inline-flex rounded-lg bg-blue-50 p-2 text-blue-700 ring-1 ring-inset ring-blue-100">
              <Zap className="size-4" />
            </div>
            <h3 className="font-semibold">Ship datasets in days</h3>
            <p className="mt-1 text-sm text-slate-600">Generate multiple variations, retry for realism, and download annotations in one click.</p>
          </div>
          <div className="group rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-2 inline-flex rounded-lg bg-violet-50 p-2 text-violet-700 ring-1 ring-inset ring-violet-100">
              <ImageIcon className="size-4" />
            </div>
            <h3 className="font-semibold">Stay on‑brand</h3>
            <p className="mt-1 text-sm text-slate-600">Use up to five references to keep identity, style, and lighting consistent across outputs.</p>
          </div>
          <div className="group rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-2 inline-flex rounded-lg bg-emerald-50 p-2 text-emerald-700 ring-1 ring-inset ring-emerald-100">
              <ShieldCheck className="size-4" />
            </div>
            <h3 className="font-semibold">Built for product teams</h3>
            <p className="mt-1 text-sm text-slate-600">Type‑safe React + Vite + TS. Sensible defaults; you control prompts, tags, and export formats.</p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold tracking-tight">How it works</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-3">
          <li className="group rounded-xl border border-slate-200 p-5 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-2 inline-flex rounded-lg bg-blue-50 p-2 text-blue-700 ring-1 ring-inset ring-blue-100">
              <Wand2 className="size-4" />
            </div>
            <div className="font-semibold">1. Describe & reference</div>
            <p className="mt-1 text-sm text-slate-600">Write a detailed prompt and (optionally) upload up to five reference images to guide style and subject.</p>
          </li>
          <li className="group rounded-xl border border-slate-200 p-5 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-2 inline-flex rounded-lg bg-violet-50 p-2 text-violet-700 ring-1 ring-inset ring-violet-100">
              <ImageIcon className="size-4" />
            </div>
            <div className="font-semibold">2. Generate & auto‑tag</div>
            <p className="mt-1 text-sm text-slate-600">Create variations and auto‑detect objects with boxes. Fine‑tune with a fast, keyboard‑friendly annotator.</p>
          </li>
          <li className="group rounded-xl border border-slate-200 p-5 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-2 inline-flex rounded-lg bg-emerald-50 p-2 text-emerald-700 ring-1 ring-inset ring-emerald-100">
              <ShieldCheck className="size-4" />
            </div>
            <div className="font-semibold">3. Export & train</div>
            <p className="mt-1 text-sm text-slate-600">Download images and annotations (JSON) and plug them into your training pipeline immediately.</p>
          </li>
        </ol>
      </section>

      {/* Pricing */}
      <section className="rounded-2xl bg-slate-50 p-6 ring-1 ring-slate-200">
        <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Simple pricing</h2>
            <p className="mt-1 text-sm text-slate-600">Pay as you go, no commitments. Volume discounts available on request.</p>
          </div>
          <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="text-3xl font-semibold text-slate-900">$0.06 <span className="text-base font-normal text-slate-500">/ image</span></div>
            <ul className="mt-2 list-disc pl-5 text-sm text-slate-600">
              <li>Generate annotations</li>
              <li>Download annotations (JSON) anytime</li>
              <li>Reference‑aware generation</li>
            </ul>
          </div>
          <a
            href="/generate"
            className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:scale-[1.02] hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Wand2 className="mr-2 size-4" /> Start generating
          </a>
        </div>
      </section>

      {/* CTA */}
      <section className="rounded-2xl bg-slate-50 p-6 ring-1 ring-slate-200">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Ready to speed up your dataset pipeline?</h3>
            <p className="mt-1 text-sm text-slate-600">Generate images, auto‑tag with boxes, and refine with a fast annotator.</p>
          </div>
          <a
            href="/generate"
            className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:scale-[1.02] hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Wand2 className="mr-2 size-4" /> Try the generator
          </a>
        </div>
      </section>
    </div>
  )
}
