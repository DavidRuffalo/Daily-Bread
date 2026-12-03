import { useState } from 'react'

// The value at mount. Comparing against it tells a change the viewer is
// watching, which animates, from a state that was already so, which does not.
export function useInitial<T>(value: T): T {
  const [initial] = useState(value)
  return initial
}
