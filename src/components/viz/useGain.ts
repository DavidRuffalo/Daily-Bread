import { useState } from 'react'

// How much a figure has just gone up while on screen, and a number that changes
// with each rise so its animation can play again.
export function useGain(value: number): { amount: number; turn: number } {
  const [state, setState] = useState({ value, amount: 0, turn: 0 })
  if (state.value !== value) {
    const amount = Math.round((value - state.value) * 10_000) / 10_000
    setState({ value, amount: amount > 0 ? amount : 0, turn: state.turn + 1 })
  }
  return { amount: state.amount, turn: state.turn }
}
