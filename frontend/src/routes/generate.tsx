import { createFileRoute } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { UploadCloud, Download, Loader2, Wand2, Eye, EyeOff } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { ImageAnnotator } from '@/components/annotator/ImageAnnotator'
import { AspectRatio } from '@/components/ui/aspect-ratio'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { TagDropdown } from '@/components/TagDropdown'

import { requireAuth } from '@/auth/requireAuth'

export const Route = createFileRoute('/generate')({
  beforeLoad: async ({ context, location }) => {
    await requireAuth(context, location)
  },
  component: Generate,
})

function Generate() {
  const [prompt, setPrompt] = useState(
    'Training image of [SUBJECT] for dataset generation. Single, centered subject on a light gray seamless background; no text, no watermark, no borders. Studio softbox lighting with soft, diffused highlights. Camera: 85mm lens, slightly elevated 45° angle. Ultra-realistic; sharp focus on [KEY DETAIL]. Square (1:1).'
  )
  const [count, setCount] = useState(4)
  const [maxRetries, setMaxRetries] = useState(2)
  const [autoimprove, setAutoimprove] = useState(true)
  const [autolabel, setAutolabel] = useState(false)
  const [showBoxes, setShowBoxes] = useState(true)
  const [showBoxesById, setShowBoxesById] = useState<Record<string, boolean>>({})
  const [showTagArrays, setShowTagArrays] = useState(false)
  // Tag selection via dropdown menu (multi-select) with localStorage persistence
  const [tagOptions, setTagOptions] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('tagOptions')
      if (raw) {
        const arr = JSON.parse(raw)
        if (Array.isArray(arr)) return arr.filter(Boolean)
      }
    } catch {}
    return []
  })
  const [tagLabelsValue, setTagLabelsValue] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('tagSelected')
      if (raw) {
        const arr = JSON.parse(raw)
        if (Array.isArray(arr)) return arr.filter(Boolean)
      }
    } catch {}
    return []
  })
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [previews, setPreviews] = useState<string[]>([])

  type GenImage = { id: string; mimeType: string; dataUrl?: string; signedUrl?: string; storagePath?: string; label?: string; realism?: 'realistic'|'non-realistic'|'unknown'; tags?: { id?: string; label: string; confidence?: number; bbox: { x:number; y:number; width:number; height:number } }[] }
  const [resultsGrid, setResultsGrid] = useState<(GenImage | null)[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [editorIndex, setEditorIndex] = useState<number | null>(null)
  const [ratios, setRatios] = useState<Record<string, number>>({})
  const [batchId, setBatchId] = useState<string | null>(null)
  // Display filters for boxes
  const [displayConfidence, setDisplayConfidence] = useState(0)
  const [displayNmsIoU, setDisplayNmsIoU] = useState(0.5)

  const onFilesChange = (files: FileList | null) => {
    if (!files) return
    const next: string[] = []
    for (let i = 0; i < Math.min(files.length, 5); i++) {
      const file = files[i]
      const url = URL.createObjectURL(file)
      next.push(url)
    }
    setPreviews(next)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage('')
    const k = Math.max(1, Math.min(10, count))
    setResultsGrid(new Array(k).fill(null))
    setIsGenerating(true)

    const baseFiles = fileInputRef.current?.files

    const makeForm = () => {
      const f = new FormData()
      f.set('prompt', prompt)
      f.set('count', '1')
      f.set('maxRetries', String(Math.max(0, Math.min(5, maxRetries))))
      f.set('autoimprove', String(!!autoimprove))
      f.set('autolabel', String(!!autolabel))
      // Backend uses `autotag` to trigger bounding box detection
      f.set('autotag', String(!!autolabel))
      if (autolabel) {
        const lbls = (tagLabelsValue || []).filter(Boolean)
        if (lbls.length) {
          f.set('tagLabels', lbls.join(','))
        }
      }
      if (baseFiles && baseFiles.length) {
        for (let i = 0; i < baseFiles.length && i < 5; i++) {
          f.append('images', baseFiles[i])
        }
      }
      return f
    }

    // Create a batch id and reuse it for all calls in this submission
    const newBatchId = uid()
    setBatchId(newBatchId)

    const tasks: Promise<void>[] = []
    for (let slot = 0; slot < k; slot++) {
      tasks.push(
        (async () => {
          try {
            // Attach Supabase access token if available
            const { data } = await (await import('@/lib/supabase')).supabase.auth.getSession()
            const token = data.session?.access_token
            const headers: Record<string, string> = { 'X-Generation-Group': newBatchId }
            if (token) headers.Authorization = `Bearer ${token}`
            const res = await fetch('/api/generate', { 
              method: 'POST',
              headers,
              body: makeForm(),
            })
            if (!res.ok) {
              const t = await res.text()
              throw new Error(`Failed: ${res.status} ${t}`)
            }
            const json = await res.json()
            const raw = json.images?.[0]
            if (raw) {
              const img: GenImage = {
                id: raw.id,
                mimeType: raw.mimeType || 'image/png',
                dataUrl: raw.dataUrl, // in case backend returns data URLs in some modes
                signedUrl: raw.signedUrl,
                storagePath: raw.storagePath,
                label: raw.label,
                tags: raw.tags,
              }
              setResultsGrid(prev => {
                const next = [...prev]
                next[slot] = img
                return next
              })
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Unknown error'
            console.error('Generation failed:', msg)
            setErrorMessage(msg)
          }
        })()
      )
    }

    await Promise.all(tasks)
    setIsGenerating(false)
  }

  const downloadBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const downloadOne = (srcUrl: string, name: string) => {
    const a = document.createElement('a')
    a.href = srcUrl
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const uid = () => (globalThis.crypto && typeof (globalThis.crypto as any).randomUUID === 'function'
    ? (globalThis.crypto as any).randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`)

  const extFromMime = (mime?: string) => {
    if (!mime) return 'png'
    if (mime.includes('png')) return 'png'
    if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg'
    return 'png'
  }

  // Deterministic color for consistent boxes across views
  const colorForLabel = (label: string) => {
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

  const getImageSrc = (img: GenImage) => img.dataUrl || img.signedUrl || ''

  const downloadImageAndTags = (img: GenImage, idx: number) => {
    const ext = extFromMime(img.mimeType)
    const base = `generated-${idx + 1}`
    const src = getImageSrc(img)
    if (src) {
      downloadOne(src, `${base}.${ext}`)
    }
    if (img.tags && img.tags.length) {
      const annot = {
        imageId: img.id,
        file: `${base}.${ext}`,
        mimeType: img.mimeType,
        tags: img.tags.map(t => ({
          id: t.id ?? uid(),
          label: t.label,
          confidence: t.confidence,
          bbox: { x: t.bbox.x, y: t.bbox.y, width: t.bbox.width, height: t.bbox.height },
        })),
      }
      const blob = new Blob([JSON.stringify(annot, null, 2)], { type: 'application/json' })
      downloadBlob(blob, `${base}.json`)
    }
  }

  const downloadAll = () => {
    const done = resultsGrid.filter((r): r is GenImage => !!r)
    // Download each image and its annotation file (if tags)
    done.forEach((img, idx) => downloadImageAndTags(img, idx))
    // Also provide a single annotations.json summary for convenience
    const all = done
      .filter((r) => r.tags && r.tags.length)
      .map((r, idx) => ({
        imageId: r.id,
        index: idx + 1,
        file: `generated-${idx + 1}.${extFromMime(r.mimeType)}`,
        mimeType: r.mimeType,
        tags: (r.tags || []).map((t) => ({
          id: t.id ?? uid(),
          label: t.label,
          confidence: t.confidence,
          bbox: t.bbox,
        })),
      }))
    if (all.length) {
      const blob = new Blob([JSON.stringify({ images: all }, null, 2)], { type: 'application/json' })
      downloadBlob(blob, 'annotations.json')
    }
  }

  // IoU for NMS
  const iou = (a: {bbox:{x:number;y:number;width:number;height:number}}, b:{bbox:{x:number;y:number;width:number;height:number}}) => {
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
  const nms = <T extends {bbox:{x:number;y:number;width:number;height:number}; confidence?:number}>(arr: T[], thr: number) => {
    const sorted = [...arr].sort((a,b) => (b.confidence ?? 1) - (a.confidence ?? 1))
    const out: T[] = []
    for (const t of sorted) {
      if (out.every(o => iou(o, t) < thr)) out.push(t)
    }
    return out
  }
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-xl font-semibold">Training Image Generator</h1>
        <p className="mt-1 text-sm text-slate-600">
          Provide a prompt and one or more reference images. Generate up to 10 images for training.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 grid gap-6">
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <label htmlFor="prompt" className="text-sm font-medium text-slate-700">
                Prompt
              </label>
              <button
                type="button"
                className="text-xs rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-200"
onClick={() => setPrompt(
                  'A high-resolution, photorealistic image of multiple quadcopter drones in flight, scattered across a realistic blue sky with natural clouds; not centered; no people, no buildings, no text. Lighting: mid-day sunlight with soft haze. Camera: 200mm telephoto lens, f/5.6, 1/1000s, ISO 100. Ultra-realistic; crisp detail on airframes with subtle propeller motion blur. Square (1:1).'
                )}
              >
                Use example
              </button>
            </div>
            <textarea
              id="prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              rows={3}
              placeholder={
                'Training dataset prompt – describe the scene, not just keywords: subject, action, environment, lighting, camera/lens, aspect ratio.\\n' +
                'Prefer a plain background and a single centered subject. Avoid text and watermarks.\\n' +
'Example: "A high-resolution, photorealistic image of multiple quadcopter drones in flight, scattered across a realistic blue sky with natural clouds; not centered. ' +
                'Lighting: mid-day sunlight with soft haze. Camera: 200mm telephoto, f/5.6, 1/1000s. Ultra-realistic; crisp detail on airframes. Square (1:1)."'
              }
            />
          </div>

          <div className="mt-1 text-xs text-slate-500">
            Tip: For training data, keep identity and style consistent across images. Use neutral backgrounds, avoid text/watermarks, specify lighting and camera details, and request a square crop for consistency.
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="grid gap-2">
              <label htmlFor="count" className="text-sm font-medium text-slate-700">
                Number of images (max 10)
              </label>
              <input
                id="count"
                type="number"
                min={1}
                max={10}
                className="w-[120px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                value={count}
                onChange={(e) => setCount(parseInt(e.target.value, 10) || 1)}
              />
            </div>

            {autoimprove && (
              <div className="grid gap-2">
                <label htmlFor="maxRetries" className="text-sm font-medium text-slate-700">
                  Max retries (0–5)
                </label>
                <input
                  id="maxRetries"
                  type="number"
                  min={0}
                  max={5}
                  className="w-[120px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  value={maxRetries}
                  onChange={(e) => setMaxRetries(parseInt(e.target.value, 10) || 0)}
                />
              </div>
            )}

            <div className="grid gap-2">
              <label htmlFor="autoimprove" className="text-sm font-medium text-slate-700">
                Auto improve (realism check & retries)
              </label>
              <div className="flex items-center gap-3">
                <Switch id="autoimprove" checked={autoimprove} onCheckedChange={setAutoimprove} />
                <span className="text-xs text-slate-500">May increase time and API usage</span>
              </div>
            </div>

            <div className="grid gap-2">
              <label htmlFor="autolabel" className="text-sm font-medium text-slate-700">
                Auto tag (return bounding boxes)
              </label>
              <div className="flex items-center gap-3">
                <Switch id="autolabel" checked={autolabel} onCheckedChange={setAutolabel} />
                <span className="text-xs text-slate-500">Adds a tagging pass</span>
              </div>
            </div>

            {autolabel && (
              <div className="grid gap-2">
                <label className="text-sm font-medium text-slate-700">
                  Tag classes
                </label>
                <TagDropdown
                  options={tagOptions}
                  value={tagLabelsValue}
                  onChange={(v) => {
                    setTagLabelsValue(v)
                    try { localStorage.setItem('tagSelected', JSON.stringify(v)) } catch {}
                  }}
                  onCreate={(label) => {
                    const trimmed = label.trim()
                    if (!trimmed) return
                    if (!tagOptions.some(o => o.toLowerCase() === trimmed.toLowerCase())) {
                      const next = [...tagOptions, trimmed]
                      setTagOptions(next)
                      try { localStorage.setItem('tagOptions', JSON.stringify(next)) } catch {}
                    }
                    if (!tagLabelsValue.some(o => o.toLowerCase() === trimmed.toLowerCase())) {
                      const nextSel = [...tagLabelsValue, trimmed]
                      setTagLabelsValue(nextSel)
                      try { localStorage.setItem('tagSelected', JSON.stringify(nextSel)) } catch {}
                    }
                  }}
                />
                <div className="text-xs text-slate-500">Use the dropdown to select multiple labels or create new ones. Your options persist locally.</div>
              </div>
            )}


            {autolabel && (
              <div className="grid gap-2">
                <label htmlFor="showTagArrays" className="text-sm font-medium text-slate-700">
                  Show tag arrays (JSON)
                </label>
                <div className="flex items-center gap-3">
                  <Switch id="showTagArrays" checked={showTagArrays} onCheckedChange={setShowTagArrays} />
                  <span className="text-xs text-slate-500">Display raw tags under each image</span>
                </div>
              </div>
            )}

            <div className="grid flex-1 gap-2">
              <label htmlFor="images" className="text-sm font-medium text-slate-700">
                Reference images (1–5)
              </label>
              <label
                htmlFor="images"
                className="group flex min-h-[112px] cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50/50 p-4 text-center text-slate-600 transition hover:border-slate-400 hover:bg-slate-50"
              >
                <UploadCloud className="mb-2 size-5 text-slate-500 group-hover:text-slate-700" />
                <span className="text-sm"><span className="font-medium text-slate-900">Click to upload</span> or drag & drop</span>
                <span className="text-xs text-slate-500">PNG, JPG up to 5 files</span>
                <input
                  id="images"
                  type="file"
                  accept="image/*"
                  multiple
                  ref={fileInputRef}
                  onChange={(e) => onFilesChange(e.target.files)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {previews.length > 0 && (
            <div>
              <div className="mb-2 font-medium">Preview</div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {previews.map((src, i) => (
                  <img key={i} src={src} className="h-36 w-full rounded-lg object-cover shadow-sm ring-1 ring-slate-200" />
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={isGenerating}
            >
{isGenerating ? (<><Loader2 className="mr-2 size-4 animate-spin" /> Generating…</>) : (<><Wand2 className="mr-2 size-4" /> Generate Images</>)}
            </button>
            {resultsGrid.some(Boolean) && (
              <button
                type="button"
                className="inline-flex items-center rounded-md bg-slate-100 px-4 py-2 text-sm font-medium text-slate-900 shadow-sm ring-1 ring-slate-200 hover:bg-slate-200"
                onClick={downloadAll}>
                <Download className="mr-2 size-4" /> Download All
              </button>
            )}
          </div>
        </form>

        {errorMessage && <div className="mt-3 text-sm text-rose-600">{errorMessage}</div>}
      </div>
      {(isGenerating || resultsGrid.length > 0) && (
        <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-semibold inline-flex items-center">
              {isGenerating && <Loader2 className="mr-2 size-4 animate-spin" />}
              Results ({resultsGrid.filter(Boolean).length}{resultsGrid.length ? `/${resultsGrid.length}` : ''})
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600">Conf ≥ {Math.round(displayConfidence*100)}%</span>
                <input type="range" min={0} max={1} step={0.01} value={displayConfidence} onChange={(e) => setDisplayConfidence(parseFloat(e.target.value))} />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600">NMS IoU {Math.round(displayNmsIoU*100)}%</span>
                <input type="range" min={0} max={0.95} step={0.01} value={displayNmsIoU} onChange={(e) => setDisplayNmsIoU(parseFloat(e.target.value))} />
              </div>
              {resultsGrid.some(Boolean) && (
                <button
                  className="inline-flex items-center rounded-md bg-slate-100 px-3 py-2 text-sm font-medium text-slate-900 shadow-sm ring-1 ring-slate-200 hover:bg-slate-200"
                  onClick={downloadAll}
                >
                  <Download className="mr-2 size-4" /> Download All
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {resultsGrid.map((img, idx) => (
              img ? (
                <div key={img.id} className="overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
                  <AspectRatio ratio={ratios[img.id] || 1} className="relative">
                    <img
                      src={getImageSrc(img)}
                      alt={`Generated ${idx + 1}`}
                      className="h-full w-full cursor-pointer object-contain"
                      onClick={() => setEditorIndex(idx)}
                      onLoad={(e) => {
                        const el = e.currentTarget
                        if (el.naturalWidth && el.naturalHeight) {
                          setRatios((prev) => ({ ...prev, [img.id]: el.naturalWidth / el.naturalHeight }))
                        }
                      }}
                    />
                    {(showBoxesById[img.id] ?? showBoxes) && (() => {
                      const tags = (img.tags ?? [])
                        .filter(t => (t.confidence ?? 1) >= displayConfidence)
                      const kept = nms(tags, displayNmsIoU)
                      return kept.map((t, i) => {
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
                      )})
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
                  <div className="flex items-center justify-between border-t p-2 text-sm">
                    <div className="text-slate-500">#{idx + 1}{img.tags ? ` • tags: ${img.tags.length}` : ''}</div>
                    <div className="flex items-center gap-2">
                      <button
                        className="inline-flex items-center rounded-md bg-slate-100 px-2 py-1.5 text-xs font-medium text-slate-900 shadow-sm ring-1 ring-slate-200 hover:bg-slate-200"
                        onClick={() => setEditorIndex(idx)}
                      >
                        Annotate
                      </button>
                      <button
                        className="inline-flex items-center rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        onClick={() => downloadImageAndTags(img, idx)}
                      >
                        Download
                      </button>
                    </div>
                  </div>
                  {showTagArrays && (img.tags?.length ? (
                    <div className="border-t p-2 text-[11px]">
                      <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono">
                        {JSON.stringify(img.tags, null, 2)}
                      </pre>
                    </div>
                  ) : null)}
                </div>
              ) : (
                <div key={`sk-${idx}`} className="overflow-hidden rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
                  <div className="h-56 w-full animate-pulse bg-gradient-to-r from-slate-200 via-slate-100 to-slate-200" />
                  <div className="border-t p-2 text-sm">
                    <div className="h-4 w-24 animate-pulse rounded bg-slate-200" />
                  </div>
                </div>
              )
            ))}
          </div>
        </div>
      )}
      {editorIndex !== null && resultsGrid[editorIndex] && (
        <ImageAnnotator
          src={getImageSrc(resultsGrid[editorIndex] as GenImage)}
          initialTags={((resultsGrid[editorIndex] as GenImage).tags ?? []).map(t => ({ ...t }))}
          onSave={(tags) => {
            setResultsGrid(prev => prev.map((r, i) => i === editorIndex ? (r ? { ...r, tags } : r) : r))
          }}
          onClose={() => setEditorIndex(null)}
        />
      )}
    </div>
  )
}

