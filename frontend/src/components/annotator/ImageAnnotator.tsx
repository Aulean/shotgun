import React, { useEffect, useMemo, useRef, useState } from 'react'
import { AspectRatio } from '@/components/ui/aspect-ratio'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export type BBox = { x: number; y: number; width: number; height: number }
export type Tag = { id: string; label: string; confidence?: number; bbox: BBox }

interface ImageAnnotatorProps {
  src: string
  initialTags: Tag[]
  onSave: (tags: Tag[]) => void
  onClose: () => void
}

// A lightweight image annotation modal with box create/move/resize and label editing.
// Stores boxes as normalized coordinates [0..1].
export function ImageAnnotator({ src, initialTags, onSave, onClose }: ImageAnnotatorProps) {
  const genId = () => (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`)
  const [saveFlash, setSaveFlash] = useState(false)

  const imgRef = useRef<HTMLImageElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [tags, setTags] = useState<Tag[]>(() => initialTags.map(t => ({ id: (t as any).id ?? genId(), label: t.label, confidence: t.confidence, bbox: { ...t.bbox } })))
  // Multi-selection support: store a set of selected indices and remember last anchor for shift range
  const [selectedSet, setSelectedSet] = useState<Set<number>>(new Set())
  const lastSelectedRef = useRef<number | null>(null)

  // Label options persisted locally like the generator view
  const [tagOptions, setTagOptions] = useState<string[]>(() => {
    try { const raw = localStorage.getItem('tagOptions'); if (raw) { const arr = JSON.parse(raw); if (Array.isArray(arr)) return arr.filter(Boolean) } } catch {}
    // empty by default
    return []
  })

  // Deterministic color per label
  const colorForLabel = (label: string) => {
    const s = label || 'object'
    let hash = 0
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0
    const hue = hash % 360
    const sat = 75
    const light = 55
    const hsl = `hsl(${hue} ${sat}% ${light}%)`
    const hslBg = `hsl(${hue} ${sat}% ${Math.max(35, light - 20)}% / 0.15)`
    return { stroke: hsl, fill: hslBg, badge: hsl }
  }

  // Interaction state
  type Mode = 'idle' | 'drawing' | 'moving' | 'resizing'
  const [mode, setMode] = useState<Mode>('idle')
  const startRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const drawingIdxRef = useRef<number | null>(null)
  const movingRef = useRef<{ idx: number; offsetX: number; offsetY: number } | null>(null)
  const resizingRef = useRef<{ idx: number; corner: 'nw'|'ne'|'sw'|'se'; start: { x:number;y:number }; orig: BBox } | null>(null)

  // Compute displayed surface rect to translate client coords -> normalized
  const bounds = useMemo(() => {
    const el = containerRef.current
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, w: r.width, h: r.height }
  }, [imgSize])

  useEffect(() => {
    const i = new Image()
    i.onload = () => setImgSize({ w: i.width, h: i.height })
    i.src = src
  }, [src])

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

  const clientToNorm = (clientX: number, clientY: number) => {
    if (!bounds) return { x: 0, y: 0 }
    const x = (clientX - bounds.left) / bounds.w
    const y = (clientY - bounds.top) / bounds.h
    return { x: clamp01(x), y: clamp01(y) }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (!bounds) return
    const current = e.currentTarget as HTMLElement
    const target = e.target as HTMLElement
    // Resize handle?
    const handle = target.getAttribute('data-handle') as any
    const tagIdxAttr = target.getAttribute('data-idx')
    if (handle && tagIdxAttr !== null) {
      const idx = Number(tagIdxAttr)
      const p = clientToNorm(e.clientX, e.clientY)
      resizingRef.current = { idx, corner: handle, start: p, orig: { ...tags[idx].bbox } }
      // selection on resize keeps the index selected
      setSelectedSet(new Set([idx]))
      lastSelectedRef.current = idx
      setMode('resizing')
      current.setPointerCapture(e.pointerId)
      return
    }

    // Click inside an existing box starts moving
    const boxIdx = hitTestBox(e.clientX, e.clientY)
    if (boxIdx !== null) {
      const p = clientToNorm(e.clientX, e.clientY)
      const b = tags[boxIdx].bbox
      movingRef.current = { idx: boxIdx, offsetX: p.x - b.x, offsetY: p.y - b.y }
      // handle selection logic (ctrl/meta toggles, shift range)
      setSelectedSet(prev => {
        const next = new Set(prev)
        if (e.shiftKey && lastSelectedRef.current !== null) {
          const a = lastSelectedRef.current
          const [start, end] = a < boxIdx ? [a, boxIdx] : [boxIdx, a]
          next.clear()
          for (let i = start; i <= end; i++) next.add(i)
        } else if (e.ctrlKey || (e as any).metaKey) {
          if (next.has(boxIdx)) next.delete(boxIdx); else next.add(boxIdx)
          lastSelectedRef.current = boxIdx
        } else {
          next.clear(); next.add(boxIdx)
          lastSelectedRef.current = boxIdx
        }
        return next
      })
      setMode('moving')
      current.setPointerCapture(e.pointerId)
      return
    }

    // Otherwise start drawing a new box
    const p = clientToNorm(e.clientX, e.clientY)
    startRef.current = p
    setMode('drawing')
    // create a temp box and remember its index
    setTags(prev => {
      const next = [...prev, { id: genId(), label: 'object', bbox: { x: p.x, y: p.y, width: 0.001, height: 0.001 } }]
      drawingIdxRef.current = next.length - 1
      setSelectedSet(new Set([drawingIdxRef.current]))
      lastSelectedRef.current = drawingIdxRef.current
      return next
    })
    current.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (mode === 'idle') return
    const p = clientToNorm(e.clientX, e.clientY)

    if (mode === 'drawing' && drawingIdxRef.current !== null) {
      const s = startRef.current
      const x0 = Math.min(s.x, p.x)
      const y0 = Math.min(s.y, p.y)
      const w = Math.max(0.001, Math.abs(p.x - s.x))
      const h = Math.max(0.001, Math.abs(p.y - s.y))
      setTags(prev => {
        const next = [...prev]
        const idx = drawingIdxRef.current as number
        next[idx] = { ...next[idx], bbox: { x: x0, y: y0, width: w, height: h } }
        return next
      })
      return
    }

    if (mode === 'moving' && movingRef.current) {
      const { idx, offsetX, offsetY } = movingRef.current
      setTags(prev => {
        const next = [...prev]
        const b = { ...next[idx].bbox }
        b.x = clamp01(p.x - offsetX)
        b.y = clamp01(p.y - offsetY)
        b.x = clamp01(Math.min(b.x, 1 - b.width))
        b.y = clamp01(Math.min(b.y, 1 - b.height))
        next[idx] = { ...next[idx], bbox: b }
        return next
      })
      return
    }

    if (mode === 'resizing' && resizingRef.current) {
      const { idx, corner, start, orig } = resizingRef.current
      let x = orig.x, y = orig.y, w = orig.width, h = orig.height
      const dx = p.x - start.x
      const dy = p.y - start.y
      if (corner === 'nw') { x = clamp01(orig.x + dx); y = clamp01(orig.y + dy); w = clamp01(orig.width - dx); h = clamp01(orig.height - dy) }
      if (corner === 'ne') { y = clamp01(orig.y + dy); w = clamp01(orig.width + dx); h = clamp01(orig.height - dy) }
      if (corner === 'sw') { x = clamp01(orig.x + dx); w = clamp01(orig.width - dx); h = clamp01(orig.height + dy) }
      if (corner === 'se') { w = clamp01(orig.width + dx); h = clamp01(orig.height + dy) }
      // enforce min size
      w = Math.max(0.001, Math.min(1, w))
      h = Math.max(0.001, Math.min(1, h))
      x = clamp01(Math.min(x, 1 - w))
      y = clamp01(Math.min(y, 1 - h))
      setTags(prev => {
        const next = [...prev]
        next[idx] = { ...next[idx], bbox: { x, y, width: w, height: h } }
        return next
      })
      return
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    if (mode === 'drawing' && drawingIdxRef.current !== null) {
      // finalize the drawn box; if too small, discard
      const idx = drawingIdxRef.current
      setTags(prev => {
        const next = [...prev]
        const b = next[idx]?.bbox as BBox
        if (!b || b.width < 0.01 || b.height < 0.01) {
          // remove invalid
          next.splice(idx, 1)
          setSelected(null)
        }
        return next
      })
      drawingIdxRef.current = null
    }
    setMode('idle')
    movingRef.current = null
    resizingRef.current = null
  }

  const hitTestBox = (clientX: number, clientY: number): number | null => {
    if (!bounds) return null
    const p = clientToNorm(clientX, clientY)
    for (let i = tags.length - 1; i >= 0; i--) {
      const b = tags[i].bbox
      if (p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height) {
        return i
      }
    }
    return null
  }

  const removeSelected = () => {
    if (selectedSet.size === 0) return
    const toRemove = new Set(selectedSet)
    setTags(prev => prev.filter((_, i) => !toRemove.has(i)))
    setSelectedSet(new Set())
    lastSelectedRef.current = null
  }

  const updateSelectedLabel = (label: string) => {
    if (selectedSet.size === 0) return
    setTags(prev => prev.map((t, i) => selectedSet.has(i) ? { ...t, label } : t))
  }

  const updateSelectedConfidence = (c: number) => {
    if (selectedSet.size === 0) return
    const conf = isNaN(c) ? undefined : c
    setTags(prev => prev.map((t, i) => selectedSet.has(i) ? { ...t, confidence: conf } : t))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative z-10 w-full max-w-6xl rounded-xl bg-white shadow-lg ring-1 ring-slate-200">
        <div className="flex h-[80vh] flex-col md:flex-row">
          {/* Image stage */}
          <div className="relative flex-1 overflow-auto p-4">
<div className="mx-auto max-w-[90vw] md:max-w-[70vw]">
              <AspectRatio ratio={imgSize.w && imgSize.h ? imgSize.w / imgSize.h : 1} className="relative select-none">
                <img ref={imgRef} src={src} alt="annotate" className="absolute inset-0 h-full w-full object-contain" />
                {/* Overlay for interaction & boxes */}
                <div
                  ref={containerRef}
                  className="absolute inset-0"
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onKeyDown={(e) => {
                    // Keyboard shortcuts
                    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); return }
                    if (e.key === 'a' || e.key === 'A') { /* accept = no-op, but keep selection */ return }
                    if (e.key === 'd' || e.key === 'D') { e.preventDefault(); removeSelected(); return }
                    if (e.key === '+' || e.key === '=') {
                      // increase confidence for selected by 0.05
                      e.preventDefault()
                      setTags(prev => prev.map((t, i) => selectedSet.has(i) ? { ...t, confidence: clamp01((t.confidence ?? 0) + 0.05) } : t))
                      return
                    }
                    if (e.key === '-' || e.key === '_') {
                      e.preventDefault()
                      setTags(prev => prev.map((t, i) => selectedSet.has(i) ? { ...t, confidence: clamp01((t.confidence ?? 0) - 0.05) } : t))
                      return
                    }
                    // numeric keys 1-9 map to tagOptions index
                    const n = Number(e.key)
                    if (!isNaN(n) && n >= 1 && n <= 9) {
                      const idx = n - 1
                      const lbl = tagOptions[idx]
                      if (lbl) { e.preventDefault(); updateSelectedLabel(lbl) }
                    }
                  }}
                  tabIndex={0}
                  style={{ touchAction: 'none' }}
                >
                  {/* Render boxes */}
                {bounds && tags.map((t, i) => {
                  const col = colorForLabel(t.label)
                  const isSel = selectedSet.has(i)
                  return (
                  <div
                    key={t.id}
                      className={`absolute ${isSel ? 'ring-2 ring-blue-500' : ''}`}
                      style={{
                        left: `${t.bbox.x * 100}%`,
                        top: `${t.bbox.y * 100}%`,
                        width: `${t.bbox.width * 100}%`,
                        height: `${t.bbox.height * 100}%`,
                        border: `${isSel ? 3 : 2}px solid ${col.stroke}`,
                        backgroundColor: 'transparent'
                      }}
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedSet(prev => {
                          const next = new Set(prev)
                          if (e.shiftKey && lastSelectedRef.current !== null) {
                            const a = lastSelectedRef.current
                            const [start, end] = a < i ? [a, i] : [i, a]
                            next.clear(); for (let k = start; k <= end; k++) next.add(k)
                          } else if (e.ctrlKey || (e as any).metaKey) {
                            if (next.has(i)) next.delete(i); else next.add(i)
                            lastSelectedRef.current = i
                          } else {
                            next.clear(); next.add(i); lastSelectedRef.current = i
                          }
                          return next
                        })
                      }}
                    >
                      {/* Handles */}
                      {(['nw','ne','sw','se'] as const).map(corner => (
                        <div
                          key={corner}
                          data-idx={i}
                          data-handle={corner}
                          className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white"
                          style={{
                            left: corner.includes('w') ? '0%' : '100%',
                            top: corner.includes('n') ? '0%' : '100%',
                            backgroundColor: col.stroke
                          }}
                        />
                      ))}
                      <div className="absolute -top-5 left-0 rounded px-1 py-[1px] text-[10px] text-white" style={{ backgroundColor: colorForLabel(t.label).badge }}>
                        {t.label}{typeof t.confidence === 'number' ? ` ${(t.confidence * 100).toFixed(0)}%` : ''}
                      </div>
                    </div>
                  )})}
                </div>
              </AspectRatio>
            </div>
          </div>

          {/* Sidebar */}
          <div className="w-full max-w-md border-t p-4 md:w-80 md:border-l md:border-t-0">
            <div className="mb-2 text-sm font-semibold">Boxes ({tags.length})</div>
            {/* Legend */}
            <div className="mb-2 flex flex-wrap gap-2">
              {Array.from(new Set(tags.map(t => t.label))).filter(Boolean).map(lbl => (
                <span key={lbl} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-xs">
                  <span className="inline-block size-3 rounded-full" style={{ backgroundColor: colorForLabel(lbl).badge }} />
                  {lbl}
                </span>
              ))}
            </div>
            <div className="max-h-[50vh] space-y-2 overflow-auto pr-1">
              {tags.map((t, i) => {
                const isSel = selectedSet.has(i)
                return (
                <button
                  key={t.id}
                  onClick={(e) => {
                    setSelectedSet(prev => {
                      const next = new Set(prev)
                      if (e.shiftKey && lastSelectedRef.current !== null) {
                        const a = lastSelectedRef.current
                        const [start, end] = a < i ? [a, i] : [i, a]
                        next.clear(); for (let k = start; k <= end; k++) next.add(k)
                      } else if (e.ctrlKey || (e as any).metaKey) {
                        if (next.has(i)) next.delete(i); else next.add(i)
                        lastSelectedRef.current = i
                      } else {
                        next.clear(); next.add(i); lastSelectedRef.current = i
                      }
                      return next
                    })
                  }}
                  className={`flex w-full items-center justify-between rounded border px-2 py-1 text-left text-sm ${isSel ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <span className="flex items-center gap-2 truncate"><span className="inline-block size-3 rounded-full" style={{ backgroundColor: colorForLabel(t.label).badge }} />{t.label || 'object'}</span>
                  <span className="text-xs text-slate-500">{Math.round(t.bbox.width*100)}×{Math.round(t.bbox.height*100)}</span>
                </button>
              )})}
              {tags.length === 0 && (
                <div className="rounded border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500">
                  Click-drag on the image to create your first box
                </div>
              )}
            </div>

            {/* Selected editor (works for multi-select – applies to all selected) */}
            {selectedSet.size > 0 && (
              <div className="mt-4 grid gap-2">
                <label className="text-xs font-medium text-slate-600">Label {selectedSet.size > 1 ? `(applies to ${selectedSet.size} boxes)` : ''}</label>
                <div className="flex items-center gap-2">
                  <span className="inline-block size-3 rounded-full" style={{ backgroundColor: colorForLabel(tags[[...selectedSet][0]]?.label ?? 'object').badge }} />
                  <input
                    type="text"
                    value={tags[[...selectedSet][0]]?.label ?? ''}
                    onChange={(e) => {
                      updateSelectedLabel(e.target.value)
                    }}
                    onBlur={(e) => {
                      const v = e.target.value.trim()
                      if (v && !tagOptions.some(o => o.toLowerCase() === v.toLowerCase())) {
                        const next = [...tagOptions, v]
                        setTagOptions(next)
                        try { localStorage.setItem('tagOptions', JSON.stringify(next)) } catch {}
                      }
                    }}
                    className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="mt-1">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2 py-1 text-xs shadow-sm hover:bg-slate-50">Pick label</button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-56">
                      <DropdownMenuLabel>Labels</DropdownMenuLabel>
                      <div className="max-h-56 overflow-auto">
                        {tagOptions.map((opt, idx) => (
                          <DropdownMenuItem key={opt} onClick={() => updateSelectedLabel(opt)}>{idx < 9 ? `${idx+1}. ` : ''}{opt}</DropdownMenuItem>
                        ))}
                        {tagOptions.length === 0 && (
                          <DropdownMenuItem disabled>No options</DropdownMenuItem>
                        )}
                      </div>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => {
                        const v = prompt('New label name?')?.trim() || ''
                        if (!v) return
                        if (!tagOptions.some(o => o.toLowerCase() === v.toLowerCase())) {
                          const next = [...tagOptions, v]
                          setTagOptions(next)
                          try { localStorage.setItem('tagOptions', JSON.stringify(next)) } catch {}
                        }
                        updateSelectedLabel(v)
                      }}>+ Create new…</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                <label className="mt-2 text-xs font-medium text-slate-600">Confidence (0..1)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={1}
                  value={(() => { const s = [...selectedSet][0]; const v = tags[s]?.confidence; return typeof v === 'number' ? v : '' })() as any}
                  onChange={(e) => updateSelectedConfidence(parseFloat(e.target.value))}
                  className="w-40 rounded-md border border-slate-300 px-2 py-1 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="mt-3 flex items-center gap-2">
                  <button onClick={removeSelected} className="inline-flex items-center justify-center rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-rose-700">
                    Delete {selectedSet.size > 1 ? 'boxes' : 'box'} (Del)
                  </button>
                  <div className="text-[11px] text-slate-500">Shortcuts: 1–9 label, +/- confidence, A accept, D discard</div>
                </div>
              </div>
            )}

            <div className="mt-auto flex items-center justify-end gap-2 pt-6">
              <div className="mr-auto text-xs text-green-600">
                {saveFlash && 'Saved'}
              </div>
              <button onClick={onClose} className="rounded-md bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-900 ring-1 ring-slate-200 hover:bg-slate-200">
                Close
              </button>
              <button onClick={() => { 
                onSave(tags)
                // Reset to an initial/clean interaction state without closing
                setSelectedSet(new Set())
                lastSelectedRef.current = null
                setMode('idle')
                drawingIdxRef.current = null
                movingRef.current = null
                resizingRef.current = null
                setSaveFlash(true)
                setTimeout(() => setSaveFlash(false), 1200)
              }} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:bg-blue-700">
                Save
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

