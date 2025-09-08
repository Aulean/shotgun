import { createFileRoute, Link, useParams } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { requireAuth } from '@/auth/requireAuth'
import { supabase } from '@/lib/supabase'
import { AspectRatio } from '@/components/ui/aspect-ratio'
import { Eye, EyeOff } from 'lucide-react'
import { ImageAnnotator } from '@/components/annotator/ImageAnnotator'

export const Route = createFileRoute('/history/$id')({
  beforeLoad: async ({ context, location }) => {
    await requireAuth(context, location)
  },
  component: HistoryItem,
})

type ImageItem = {
  id: string
  signedUrl: string
  storagePath: string
  mimeType: string
  label?: string | null
  realism?: string | null
  tags?: any[]
  createdAt?: string
}

type HistoryDetail = {
  id: string
  requestId: string
  prompt: string
  provider: string
  model: string
  options?: any
  requestedCount: number
  referencesCount: number
  createdAt: string
  images: ImageItem[]
}

// Utilities reused from generate page
function iou(a: {bbox:{x:number;y:number;width:number;height:number}}, b:{bbox:{x:number;y:number;width:number;height:number}}) {
  const ax1 = a.bbox.x, ay1 = a.bbox.y, ax2 = a.bbox.x + a.bbox.width, ay2 = a.bbox.y + a.bbox.height
  const bx1 = b.bbox.x, by1 = b.bbox.y, bx2 = b.bbox.x + b.bbox.width, by2 = b.bbox.y + b.bbox.height
  const ix1 = Math.max(ax1, bx1), iy1 = Math.max(ay1, by1)
  const ix2 = Math.min(ax2, bx2), iy2 = Math.min(ay2, by2)
  const iw = Math.max(0, ix2 - ix1), ih = Math.max(0, iy2 - iy1)
  const inter = iw * ih
  const areaA = (ax2 - ax1) * (ay2 - ay1)
  const areaB = (bx2 - bx1) * (by2 - by1)
  const union = areaA + areaB - inter + 1e-9
  return inter / union
}
function nms<T extends {bbox:{x:number;y:number;width:number;height:number}; confidence?:number}>(arr: T[], thr: number) {
  const sorted = [...arr].sort((a,b) => (b.confidence ?? 1) - (a.confidence ?? 1))
  const out: T[] = []
  for (const t of sorted) {
    if (out.every(o => iou(o, t) < thr)) out.push(t)
  }
  return out
}
function colorForLabel(label: string) {
  const s = label || 'object'
  let hash = 0
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0
  const hue = hash % 360
  const sat = 75
  const light = 55
  const stroke = `hsl(${hue} ${sat}% ${light}%)`
  const badge = stroke
  const bg = `hsl(${hue} ${sat}% ${Math.max(35, light - 20)}% / 0.15)`
  return { stroke, badge, bg }
}

function HistoryItem() {
  const { id } = useParams({ from: '/history/$id' })
  const [item, setItem] = useState<HistoryDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [moreCount, setMoreCount] = useState<number>(1)
  const [labelsDraft, setLabelsDraft] = useState<Record<string, string>>({})
  const [tagsDraft, setTagsDraft] = useState<Record<string, string>>({})

  // Overlay controls (copied from Generate)
  const [showBoxes, setShowBoxes] = useState(true)
  const [showBoxesById, setShowBoxesById] = useState<Record<string, boolean>>({})
  const [displayConfidence, setDisplayConfidence] = useState(0)
  const [displayNmsIoU, setDisplayNmsIoU] = useState(0.5)
  const [ratios, setRatios] = useState<Record<string, number>>({})

  const [editorIndex, setEditorIndex] = useState<number | null>(null)

  const inFlight = useRef<AbortController | null>(null)
  const fetchedFor = useRef<string | null>(null)

  const fetchDetail = async (signal?: AbortSignal) => {
    setLoading(true)
    setError(null)
    try {
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      const res = await fetch(`/api/history/${encodeURIComponent(id)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal,
      })
      if (!res.ok) {
        const t = await res.text()
        throw new Error(`Failed: ${res.status} ${t}`)
      }
      const json = await res.json()
      setItem(json as HistoryDetail)
      // seed drafts
      const draftsL: Record<string, string> = {}
      const draftsT: Record<string, string> = {}
      for (const img of (json.images as ImageItem[] | undefined) || []) {
        draftsL[img.id] = img.label || ''
        const tagLabels = Array.isArray(img.tags) ? img.tags.map((t: any) => t?.label).filter(Boolean).join(', ') : ''
        draftsT[img.id] = tagLabels
      }
      setLabelsDraft(draftsL)
      setTagsDraft(draftsT)
    } catch (e: any) {
      if (e?.name === 'AbortError') return
      console.error(e?.message || 'Unknown error')
      setError(e?.message || 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  const saveLabel = async (imageId: string) => {
    try {
      setSaving(`label:${imageId}`)
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      const res = await fetch(`/api/images/${encodeURIComponent(imageId)}/label`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ label: labelsDraft[imageId] ?? '' }),
      })
      if (!res.ok) {
        const t = await res.text()
        throw new Error(`Failed: ${res.status} ${t}`)
      }
      // Update local state
      setItem((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          images: prev.images.map((img) => img.id === imageId ? { ...img, label: labelsDraft[imageId] ?? '' } : img)
        }
      })
    } catch (e: any) {
      console.error(e?.message || 'Unknown error')
      setError(e?.message || 'Unknown error')
    } finally {
      setSaving(null)
    }
  }

  const saveTags = async (imageId: string) => {
    try {
      setSaving(`tags:${imageId}`)
      const raw = (tagsDraft[imageId] || '').split(',').map(s => s.trim()).filter(Boolean)
      const tags = raw.map((label) => ({ label }))
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      const res = await fetch(`/api/images/${encodeURIComponent(imageId)}/tags`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ tags }),
      })
      if (!res.ok) {
        const t = await res.text()
        throw new Error(`Failed: ${res.status} ${t}`)
      }
      setItem((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          images: prev.images.map((img) => img.id === imageId ? { ...img, tags } : img)
        }
      })
    } catch (e: any) {
      console.error(e?.message || 'Unknown error')
      setError(e?.message || 'Unknown error')
    } finally {
      setSaving(null)
    }
  }

  const generateMore = async () => {
    if (!item) return
    try {
      setSaving('more')
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      const fd = new FormData()
      fd.set('prompt', item.prompt)
      fd.set('count', String(Math.max(1, Math.min(10, moreCount || 1))))
      // reuse options
      const opt = item.options || {}
      if (opt.outputMimeType) fd.set('outputMimeType', String(opt.outputMimeType))
      if (opt.aspectRatio) fd.set('aspectRatio', String(opt.aspectRatio))
      if (opt.negativePrompt) fd.set('negativePrompt', String(opt.negativePrompt))
      if (opt.model) fd.set('model', String(opt.model))
      if (opt.useBasePrompt !== undefined) fd.set('useBasePrompt', String(!!opt.useBasePrompt))
      if (opt.autoimprove !== undefined) fd.set('autoimprove', String(!!opt.autoimprove))
      if (opt.autolabel !== undefined) fd.set('autolabel', String(!!opt.autolabel))
      if (opt.autotag !== undefined) fd.set('autotag', String(!!opt.autotag))
      if (Array.isArray(opt.tagLabels) && opt.tagLabels.length) fd.set('tagLabels', opt.tagLabels.join(','))
      if (opt.maxRetries !== undefined) fd.set('maxRetries', String(opt.maxRetries))

      const headers: Record<string, string> = { 'X-Generation-Group': id }
      if (token) headers.Authorization = `Bearer ${token}`
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers,
        body: fd,
      })
      if (!res.ok) {
        const t = await res.text()
        throw new Error(`Failed: ${res.status} ${t}`)
      }
      // Refresh detail to show newly added images
      await fetchDetail()
    } catch (e: any) {
      console.error(e?.message || 'Unknown error')
      setError(e?.message || 'Unknown error')
    } finally {
      setSaving(null)
    }
  }

  useEffect(() => {
    // Avoid duplicate fetches in React StrictMode/dev by aborting prior request
    inFlight.current?.abort()
    const ac = new AbortController()
    inFlight.current = ac
    fetchedFor.current = id
    fetchDetail(ac.signal)
    return () => {
      ac.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (loading && !item) {
    return <div className="rounded-md bg-slate-50 p-6 text-center text-slate-600">Loading…</div>
  }
  if (error) {
    return <div className="rounded-md bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>
  }
  if (!item) return null

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">History Item</h1>
          <Link to="/history" className="text-sm text-blue-600 hover:underline">Back to history</Link>
        </div>
        <div className="mt-2 grid gap-1 text-sm text-slate-700">
          <div><span className="font-medium">Prompt:</span> {item.prompt}</div>
          <div className="text-slate-500">{new Date(item.createdAt).toLocaleString()}</div>
          <div><span className="font-medium">Provider:</span> {item.provider} · <span className="font-medium">Model:</span> {item.model}</div>
          <div><span className="font-medium">Images:</span> {item.images?.length ?? 0}</div>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="font-medium">Generate more</div>
          <input
            type="number"
            min={1}
            max={10}
            value={moreCount}
            onChange={(e) => setMoreCount(parseInt(e.target.value, 10) || 1)}
            className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            onClick={generateMore}
            disabled={saving === 'more'}
            className="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
          >
            {saving === 'more' ? 'Generating…' : 'Generate'}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600">Conf ≥ {Math.round(displayConfidence*100)}%</span>
            <input type="range" min={0} max={1} step={0.01} value={displayConfidence} onChange={(e) => setDisplayConfidence(parseFloat(e.target.value))} />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600">NMS IoU {Math.round(displayNmsIoU*100)}%</span>
            <input type="range" min={0} max={0.95} step={0.01} value={displayNmsIoU} onChange={(e) => setDisplayNmsIoU(parseFloat(e.target.value))} />
          </div>
        </div>
      </div>

      {item.images && item.images.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {item.images.map((img) => (
            <div key={img.id} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
              <AspectRatio ratio={ratios[img.id] || 1} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.signedUrl}
                  alt={img.label || 'Generated image'}
                  className="h-full w-full object-contain cursor-pointer"
                  onClick={() => setEditorIndex(item.images.findIndex((x) => x.id === img.id))}
                  onLoad={(e) => {
                    const el = e.currentTarget
                    if (el.naturalWidth && el.naturalHeight) {
                      setRatios((prev) => ({ ...prev, [img.id]: el.naturalWidth / el.naturalHeight }))
                    }
                  }}
                />
                {(showBoxesById[img.id] ?? showBoxes) && (() => {
                  const tags = (img.tags ?? []).filter(t => (t.confidence ?? 1) >= displayConfidence)
                  const kept = nms(tags as any, displayNmsIoU)
                  return kept.map((t: any, i: number) => {
                    const col = colorForLabel(t.label)
                    return (
                      <div
                        key={t.id ?? i}
                        className="absolute text-[10px] leading-tight"
                        style={{
                          left: `${(t.bbox.x || 0) * 100}%`,
                          top: `${(t.bbox.y || 0) * 100}%`,
                          width: `${(t.bbox.width || 0) * 100}%`,
                          height: `${(t.bbox.height || 0) * 100}%`,
                          border: `2px solid ${col.stroke}`,
                          backgroundColor: 'transparent'
                        }}
                        title={`${t.label}${t.confidence ? ` ${(t.confidence * 100).toFixed(0)}%` : ''}`}
                      >
                        <div className="absolute -top-4 left-0 rounded px-1 py-[1px] text-white" style={{ backgroundColor: col.badge }}>
                          {t.label}{t.confidence ? ` ${(t.confidence * 100).toFixed(0)}%` : ''}
                        </div>
                      </div>
                    )
                  })
                })()}
                {(img.tags?.length ?? 0) > 0 && (
                  <div className="absolute right-2 top-2 z-[1] flex gap-1">
                    <button
                      type="button"
                      aria-pressed={(showBoxesById[img.id] ?? showBoxes) ? true : false}
                      className={`inline-flex items-center rounded-md bg-black/55 p-1.5 text-white ring-1 ring-white/20 hover:bg-black/65 transition ${ (showBoxesById[img.id] ?? showBoxes) ? '' : 'opacity-80'}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setShowBoxesById(prev => ({ ...prev, [img.id]: !(prev[img.id] ?? showBoxes) }))
                      }}
                      title={(showBoxesById[img.id] ?? showBoxes) ? 'Hide boxes' : 'Show boxes'}
                    >
                      {(showBoxesById[img.id] ?? showBoxes) ? <EyeOff className="size-4"/> : <Eye className="size-4"/>}
                    </button>
                  </div>
                )}
              </AspectRatio>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                <div className="truncate"><span className="font-medium">Label:</span> {img.label ?? '—'}</div>
                <div><span className="font-medium">Realism:</span> {img.realism ?? '—'}</div>
              </div>
              {Array.isArray(img.tags) && img.tags.length > 0 && (
                <div className="mt-1 text-[11px] text-slate-600">
                  <span className="font-medium">Tags:</span> {img.tags.map((t: any) => t?.label).filter(Boolean).join(', ')}
                </div>
              )}
              <div className="mt-2 flex items-center justify-end">
                <button
                  onClick={() => setEditorIndex(item.images.findIndex((x) => x.id === img.id))}
                  className="inline-flex items-center rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-900 ring-1 ring-slate-200 hover:bg-slate-200"
                >
                  Annotate
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-md bg-slate-50 p-6 text-center text-slate-600">No images found.</div>
      )}
      {editorIndex !== null && item?.images?.[editorIndex] && (
        <ImageAnnotator
          src={item.images[editorIndex].signedUrl}
          initialTags={(item.images[editorIndex].tags ?? []).map((t: any) => ({ ...t }))}
          onSave={async (tags) => {
            try {
              await saveTags(item!.images[editorIndex!].id)
              // Overwrite with new tags and persist
              setItem((prev) => {
                if (!prev) return prev
                const copy = { ...prev }
                copy.images = copy.images.map((im, i) => i === editorIndex ? { ...im, tags } : im)
                return copy
              })
            } finally {
              setEditorIndex(null)
            }
          }}
          onClose={() => setEditorIndex(null)}
        />
      )}
    </div>
  )
}
