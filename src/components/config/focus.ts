// Takes someone to the first thing they need to fix.
import type { Problem } from '../../lib/config/problems.ts'

// `prefix` tells one editor's fields from another's on the same screen.
export function focusProblem(problems: Problem[], prefix = ''): void {
  for (const { path } of problems) {
    const field = document.getElementById(`field-${prefix}${path.replace(/^goals\.\d+\..*/, 'goals')}`)
    if (!field) continue
    const control = field.matches('input, textarea') ? field : field.querySelector<HTMLElement>('input, textarea, button')
    control?.focus()
    return
  }
}
