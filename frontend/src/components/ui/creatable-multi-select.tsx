import * as React from 'react'

export interface CreatableMultiSelectProps {
  id?: string
  label?: string
  placeholder?: string
  className?: string
  options: string[]
  value: string[]
  onChange: (value: string[]) => void
  onOptionsChange?: (options: string[]) => void
}

// A lightweight, Shadcn-style "creatable" multi-select built with basic
// Tailwind primitives. It shows selected tags as chips and a dropdown list of
// options filtered by a query. When the query doesn't match, it offers a
// "Create \"<query>\"" action.
export function CreatableMultiSelect({
  id,
  label,
  placeholder = 'Select or create tags…',
  className = '',
  options,
  value,
  onChange,
  onOptionsChange,
}: CreatableMultiSelectProps) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const containerRef = React.useRef<HTMLDivElement | null>(null)

  const normalized = (s: string) => s.trim()
  const selected = new Set(value.map(v => v.toLowerCase()))
  const filtered = options
    .filter(opt => opt.toLowerCase().includes(query.trim().toLowerCase()))
    .filter(opt => !selected.has(opt.toLowerCase()))

  const canCreate = query.trim().length > 0 && !options.some(o => o.toLowerCase() === query.trim().toLowerCase())

  React.useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!containerRef.current) return
      if (!containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const add = (item: string) => {
    const v = normalized(item)
    if (!v) return
    if (!value.some(x => x.toLowerCase() === v.toLowerCase())) {
      onChange([...value, v])
    }
    setQuery('')
    setOpen(false)
  }

  const remove = (item: string) => {
    onChange(value.filter(v => v.toLowerCase() !== item.toLowerCase()))
  }

  const create = (item: string) => {
    const v = normalized(item)
    if (!v) return
    const nextOpts = options.some(o => o.toLowerCase() === v.toLowerCase()) ? options : [...options, v]
    onOptionsChange?.(nextOpts)
    add(v)
  }

  const onKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (canCreate) create(query)
      else if (filtered.length > 0) add(filtered[0])
    } else if (e.key === 'Backspace' && query.length === 0 && value.length > 0) {
      remove(value[value.length - 1])
    }
  }

  return (
    <div className={`w-[260px] ${className}`} ref={containerRef}>
      {label && (
        <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
          {label}
        </label>
      )}
      <div
        className={`relative rounded-md border border-slate-300 bg-white px-2 py-1.5 shadow-sm focus-within:ring-2 focus-within:ring-blue-500`}
        onClick={() => setOpen(true)}
      >
        <div className="flex flex-wrap items-center gap-1">
          {value.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700"
            >
              {v}
              <button
                type="button"
                aria-label={`Remove ${v}`}
                className="rounded p-0.5 text-blue-700/70 hover:bg-blue-100 hover:text-blue-900"
                onClick={(e) => {
                  e.stopPropagation()
                  remove(v)
                }}
              >
                ×
              </button>
            </span>
          ))}
          <input
            id={id}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            placeholder={value.length ? '' : placeholder}
            className="min-w-[80px] flex-1 border-0 bg-transparent text-sm outline-none placeholder:text-slate-400"
          />
        </div>

        {open && (
          <div className="absolute left-0 top-full z-10 mt-1 w-full overflow-hidden rounded-md border border-slate-200 bg-white text-sm shadow-lg">
            <ul className="max-h-56 overflow-auto py-1">
              {filtered.map((opt) => (
                <li key={opt}>
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center px-2 py-1.5 text-left hover:bg-slate-100"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => add(opt)}
                  >
                    {opt}
                  </button>
                </li>
              ))}
              {filtered.length === 0 && !canCreate && (
                <li className="px-2 py-2 text-slate-500">No matches</li>
              )}
              {canCreate && (
                <li>
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center px-2 py-1.5 text-left text-blue-700 hover:bg-blue-50"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => create(query)}
                  >
                    Create "{query.trim()}"
                  </button>
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
