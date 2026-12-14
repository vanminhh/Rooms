import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'

type ButtonPointer = PointerEvent<HTMLButtonElement>
type Drag = { id: number; x: number; y: number; left: number; top: number }

// CHAT-09: only the collapsed controls move. Opening the panel restores the default CSS anchor.
export function useChatLauncher() {
  const group = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const moved = useRef(false)
  const [position, setPosition] = useState<{ x: number; y: number }>()

  function start(event: ButtonPointer) {
    if (!event.isPrimary || event.button !== 0 || !group.current) return
    const { left, top } = group.current.getBoundingClientRect()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left, top }
    moved.current = false
  }

  function move(event: ButtonPointer) {
    const origin = drag.current
    if (!origin || origin.id !== event.pointerId) return
    const dx = event.clientX - origin.x
    const dy = event.clientY - origin.y
    if (!moved.current && Math.hypot(dx, dy) < 6) return
    moved.current = true
    setPosition({ x: origin.left + dx, y: origin.top + dy })
  }

  function finish(event: ButtonPointer) {
    if (drag.current?.id === event.pointerId) drag.current = null
  }

  function button(activate: () => void) {
    return {
      onPointerDown: start, onPointerMove: move, onPointerUp: finish,
      onPointerCancel: finish, onLostPointerCapture: finish,
      // Browsers can dispatch click after a captured drag. Keyboard clicks have detail 0.
      onClick: (event: { detail: number }) => {
        if (!moved.current || event.detail === 0) activate()
        moved.current = false
      },
    }
  }

  const style = position && {
    inset: '0 auto auto 0', '--launcher-x': position.x + 'px', '--launcher-y': position.y + 'px',
  }
  return { group, style, button }
}
