import * as React from 'react'

interface AspectRatioProps {
  ratio?: number // width / height
  className?: string
  style?: React.CSSProperties
  children?: React.ReactNode
}

export function AspectRatio({ ratio = 1, className = '', style, children }: AspectRatioProps) {
  // Use CSS aspect-ratio for simplicity
  return (
    <div className={className} style={{ aspectRatio: String(ratio), position: 'relative', width: '100%', ...style }}>
      {children}
    </div>
  )
}

