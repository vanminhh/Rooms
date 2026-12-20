// Moving the chat surface between the floating box and /tro-chuyen detaches its DOM, and a detached scroller
// forgets its position. These helpers remember what the reader was looking at and put it back after the move.
export interface ReadingPosition { atBottom: boolean; anchor: Element | null; offset: number }

const BOTTOM_SLACK = 24

export function readPosition(box: HTMLElement): ReadingPosition {
  if (box.scrollHeight - box.scrollTop - box.clientHeight <= BOTTOM_SLACK) return { atBottom: true, anchor: null, offset: 0 }
  const top = box.getBoundingClientRect().top
  for (const item of box.querySelectorAll('li')) {
    const rect = item.getBoundingClientRect()
    if (rect.bottom > top + 1) return { atBottom: false, anchor: item, offset: rect.top - top }
  }
  return { atBottom: true, anchor: null, offset: 0 }
}

/** Latest messages stay in view; an older message stays where it was relative to the top of the box. */
export function restorePosition(box: HTMLElement, position: ReadingPosition | undefined) {
  if (!position || position.atBottom || !position.anchor?.isConnected) {
    box.scrollTop = box.scrollHeight
    return
  }
  box.scrollTop += position.anchor.getBoundingClientRect().top - box.getBoundingClientRect().top - position.offset
}

export const CHAT_SCROLLERS = '.chat-widget-body'
