import { useCallback, useState } from 'react'

// The rendered width of an element, so charts are drawn at their true size and
// their text never scales.
export function useWidth(initial = 320): [(node: Element | null) => (() => void) | void, number] {
  const [width, setWidth] = useState(initial)
  const ref = useCallback((node: Element | null) => {
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.floor(entry.contentRect.width))
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}
