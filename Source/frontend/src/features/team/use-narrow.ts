import { useRef, useState } from 'react'

// True while the element is narrower than `max` px. Matches the container queries of the chat workspaces,
// which show one pane at a time below that width. No ResizeObserver (tests, old browsers) means wide.
export function useNarrow<T extends HTMLElement>(max: number) {
  const [narrow, setNarrow] = useState(false)
  const observer = useRef<ResizeObserver>(null)
  // A callback ref attaches and detaches the observer without an effect.
  const ref = (element: T | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!element || typeof ResizeObserver === 'undefined') return
    observer.current = new ResizeObserver(() => setNarrow(element.clientWidth < max))
    observer.current.observe(element)
  }
  return [narrow, ref] as const
}
