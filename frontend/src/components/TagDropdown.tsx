import React, { useState } from 'react'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export function TagDropdown({ options, value, onChange, onCreate, placeholder = 'Select tags' }: { options: string[]; value: string[]; onChange: (v: string[]) => void; onCreate: (label: string) => void; placeholder?: string }) {
  const [input, setInput] = useState('')
  const normalized = (s: string) => s.trim()
  const toggle = (label: string) => {
    const v = normalized(label)
    if (!v) return
    const has = value.some(x => x.toLowerCase() === v.toLowerCase())
    onChange(has ? value.filter(x => x.toLowerCase() !== v.toLowerCase()) : [...value, v])
  }
  const remove = (label: string) => toggle(label)
  const selectedText = value.length ? value.join(', ') : placeholder

  return (
    <div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="inline-flex min-w-[240px] items-center justify-between rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500">
            <span className="truncate text-left">{selectedText}</span>
            <svg className="ml-2 size-4 text-slate-500" viewBox="0 0 24 24" aria-hidden><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2"/></svg>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-64">
          <DropdownMenuLabel>Choose labels</DropdownMenuLabel>
          <div className="px-2 pb-1">
            {value.length > 0 && (
              <div className="mb-1 flex flex-wrap gap-1">
                {value.map(v => (
                  <span key={v} className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                    {v}
                    <button type="button" className="rounded p-0.5 text-blue-700/70 hover:bg-blue-100 hover:text-blue-900" onClick={() => remove(v)}>×</button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Create new label…"
                className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button type="button" className="rounded-md bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700" onClick={() => { const v = normalized(input); if (v) { onCreate(v); setInput('') } }}>Add</button>
            </div>
          </div>
          <DropdownMenuSeparator />
          <div className="px-1 pb-1">
            <div className="flex items-center gap-2">
              <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50" onClick={() => onChange(options)}>Select all</button>
              <button type="button" className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50" onClick={() => onChange([])}>Clear selection</button>
            </div>
          </div>
          <DropdownMenuSeparator />
          <div className="max-h-64 overflow-auto">
            {options.map(opt => (
              <DropdownMenuCheckboxItem
                key={opt}
                checked={value.some(v => v.toLowerCase() === opt.toLowerCase())}
                onCheckedChange={() => toggle(opt)}
                onSelect={(e) => e.preventDefault()}
              >
                {opt}
              </DropdownMenuCheckboxItem>
            ))}
            {options.length === 0 && (
              <DropdownMenuItem disabled>No options</DropdownMenuItem>
            )}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
