import type { TeamMention } from './team-api'

export interface TeamDraft { text: string; mentions: TeamMention[] }
export interface MentionQuery { start: number; end: number; text: string; allowsBot: boolean }

const wordBefore = /[\p{L}\p{M}\p{N}_@]$/u
const wordAfter = /^[\p{L}\p{M}\p{N}_]/u
export const foldName = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd').trim()

export function mentionQuery(draft: TeamDraft, caret: number, botName?: string | null): MentionQuery | null {
  const before = draft.text.slice(0, caret)
  const start = before.lastIndexOf('@')
  if (start === -1 || wordBefore.test(before.slice(0, start)) || draft.mentions.some(m => m.start === start)) return null
  const text = before.slice(start + 1)
  const allowsBot = !before.slice(0, start).trim()
  if (!(allowsBot && botName && foldName(botName).startsWith(foldName(text))) &&
      !/^(?:[\p{L}\p{M}\p{N}_'’-]+(?: [\p{L}\p{M}\p{N}_'’-]*)*)?$/u.test(text)) return null
  const rest = /^[\p{L}\p{M}\p{N}_'’-]*/u.exec(draft.text.slice(caret))![0]
  return { start, end: caret + rest.length, text, allowsBot }
}

interface TextRange { start: number; end: number }

// A collapsed caret disambiguates deletion of either of two identical names.
function changedRange(old: string, text: string, caret: number): TextRange {
  let right = caret, oldRight = caret - (text.length - old.length)
  if (oldRight < 0 || oldRight > old.length || old.slice(oldRight) !== text.slice(right)) {
    right = text.length
    oldRight = old.length
    while (right > 0 && oldRight > 0 && old[oldRight - 1] === text[right - 1]) { right--; oldRight-- }
  }
  let left = 0
  while (left < right && left < oldRight && old[left] === text[left]) left++
  return { start: left, end: oldRight }
}

export function editTeamDraft(draft: TeamDraft, text: string, caret: number, selection?: TextRange | null): TeamDraft {
  if (!draft.mentions.length) return { text, mentions: draft.mentions }
  const old = draft.text
  const delta = text.length - old.length
  // A paste or replacement can contain exactly the same name. Only tags outside the replaced range survive.
  const knownRange = selection && selection.start < selection.end && selection.end + delta >= selection.start &&
    text.startsWith(old.slice(0, selection.start)) && text.endsWith(old.slice(selection.end))
  if (!knownRange && text === old) return draft
  const range = knownRange ? selection : changedRange(old, text, caret)
  const mentions = draft.mentions.flatMap(m => {
    if (m.end > range.start && m.start < range.end) return []
    const shift = m.start >= range.end ? delta : 0
    const start = m.start + shift, end = m.end + shift
    if (wordBefore.test(text.slice(0, start)) || wordAfter.test(text.slice(end))) return []
    return [{ userId: m.userId, start, end }]
  })
  return { text, mentions }
}

export function insertMention(draft: TeamDraft, query: MentionQuery, label: string, userId?: number) {
  const tag = '@' + label
  const suffix = draft.text.slice(query.end)
  const separator = !suffix || wordAfter.test(suffix) ? ' ' : ''
  const text = draft.text.slice(0, query.start) + tag + separator + suffix
  const end = query.start + tag.length
  const replaced = editTeamDraft(draft, text, end + separator.length, query)
  if (userId !== undefined) replaced.mentions = [...replaced.mentions, { userId, start: query.start, end }].sort((a, b) => a.start - b.start)
  return { draft: replaced, caret: end + (separator.length || (suffix.startsWith(' ') ? 1 : 0)) }
}

export function mentionsForSend({ text, mentions }: TeamDraft) {
  const leading = text.length - text.trimStart().length
  return mentions.map(({ userId, start }) => ({ userId, start: start - leading }))
}
