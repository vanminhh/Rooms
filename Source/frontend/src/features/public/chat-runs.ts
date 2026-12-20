import { staffChatStamp } from './staff-chat-display'

// Messenger-style runs: consecutive messages of one sender within a few minutes share a single name and time.
const RUN_GAP_MS = 5 * 60_000
const RUN_SPAN_MS = 20 * 60_000

export interface RunItem { createdAt: string; sender: string }

/** For each item: does it continue the run of the one before it? */
export function chatRuns(items: readonly RunItem[], day: number): boolean[] {
  const joined: boolean[] = []
  let start = 0
  for (const [index, item] of items.entries()) {
    const previous = items[index - 1]
    const time = Date.parse(item.createdAt)
    const joins = !!previous && previous.sender === item.sender
      && staffChatStamp(previous.createdAt, day)?.day === staffChatStamp(item.createdAt, day)?.day
      && time - Date.parse(previous.createdAt) < RUN_GAP_MS && time - start < RUN_SPAN_MS
    if (!joins) start = time
    joined.push(joins)
  }
  return joined
}
