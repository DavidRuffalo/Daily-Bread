import { useEffect, useRef, useState } from 'react'

// Rolls a figure from its old value to a new one that arrives while on screen.
// The first value shown, and every value with reduced motion, appears at once.
export function useCountUp(value: number, duration: number): number {
  const [shown, setShown] = useState(value)
  const from = useRef(value)

  useEffect(() => {
    const start = from.current
    if (start === value) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let began: number | null = null
    function step(now: number) {
      began ??= now
      const done = still ? 1 : Math.min(1, (now - began) / duration)
      const next = done === 1 ? value : start + (value - start) * (1 - (1 - done) ** 3)
      from.current = next
      // In-between figures stay as precise as the ends.
      const places = Number.isInteger(start) && Number.isInteger(value) ? 0 : 2
      setShown(done === 1 ? value : Number(next.toFixed(places)))
      if (done < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return shown
}
