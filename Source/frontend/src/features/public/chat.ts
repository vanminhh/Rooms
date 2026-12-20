import { ApiError, apiRequest } from '../../shared/api'
import { t } from '../../shared/i18n/core'

// CHAT-01, A-29: the BE takes 1–20 alternating messages of at most 500 characters.
export const CHAT_MAX_MESSAGES = 20
export const CHAT_MAX_CHARS = 500

export interface ChatQuote { role: 'user' | 'assistant'; excerpt: string }
export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  quote?: ChatQuote
  /** Shown in this tab only (CHAT-11); never sent again with later questions. */
  imageUrl?: string
}

// CHAT-07 (owner 20/12/2026): still nothing on the server; the thread survives a reload inside the same tab only.
// A key per mode and account, so another account in the same tab starts a new thread.
export function chatHistoryKey(mode: ChatMode, accountId?: number): string {
  return `rooms-chat-${mode}-${accountId ?? 'guest'}`
}

export function loadChatHistory(key: string): ChatMessage[] {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    return Array.isArray(parsed) ? parsed as ChatMessage[] : []
  } catch { return [] }
}

export function saveChatHistory(key: string, messages: ChatMessage[]): void {
  // shortcut: the saved copy drops imageUrl (data URLs blow the ~5 MB quota); upgrade if images must survive a reload.
  try {
    if (messages.length === 0) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, JSON.stringify(messages.map(m => ({ role: m.role, content: m.content, quote: m.quote }))))
  } catch { /* quota or private mode: the thread simply does not survive the reload */ }
}

// CHAT-11: one image per question; the browser shrinks it before it is sent.
export interface ChatImage { mediaType: 'image/jpeg'; data: string }
export const CHAT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const CHAT_IMAGE_FILE_MAX = 5 * 1024 * 1024
const CHAT_IMAGE_EDGE = 1568

export function pickImageError(file: { type: string; size: number }): 'chat.imageType' | 'chat.imageTooBig' | null {
  if (!CHAT_IMAGE_TYPES.includes(file.type)) return 'chat.imageType'
  return file.size > CHAT_IMAGE_FILE_MAX ? 'chat.imageTooBig' : null
}

// Long edge at most 1568 px, JPEG 0.85: a few hundred kB, well under the BE cap of 1.5 MB.
async function chatImageCanvas(file: Blob) {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, CHAT_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D unavailable')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    bitmap.close()
  }
}

export async function prepareImage(file: Blob): Promise<ChatImage> {
  const canvas = await chatImageCanvas(file)
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  return { mediaType: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1) }
}

// TEAM-18 uploads the resized photo as a private file.
export async function prepareChatPhoto(file: File): Promise<File> {
  try {
    const canvas = await chatImageCanvas(file)
    const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (image) return new File([image], 'anh-nhom.jpg', { type: image.type })
  } catch (error) {
    if (isAbortError(error)) throw error
  }
  throw new Error(t('chat.imageBad', undefined, 'vi'))
}

export const imageSrc = (image: ChatImage) => `data:${image.mediaType};base64,${image.data}`

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

// History goes as text only; the image (if any) belongs to the last question (CHAT-11).
// CHAT-20 / CHAT-30: Boss and managers talk to the staff assistant (which ignores roomId), tenants to the tenant assistant.
export type ChatMode = 'public' | 'staff' | 'tenant'
const CHAT_PATH: Record<ChatMode, string> = { public: '/public/chat', staff: '/staff/chat', tenant: '/me/chat' }
// CHAT-27: the page path goes along only when it fits the BE rule, so an odd URL never blocks the question.
const PAGE = /^\/[a-z0-9/-]{0,199}$/
export function sendChat(messages: ChatMessage[], roomId?: number, image?: ChatImage, signal?: AbortSignal, mode: ChatMode = 'public', page?: string): Promise<{ reply: string }> {
  const quote = messages.at(-1)?.quote
  const body = {
    messages: messages.slice(-(CHAT_MAX_MESSAGES - 1)).map(({ role, content }) => ({ role, content })),
    ...(quote && { quote }),
    ...(roomId === undefined || mode === 'staff' ? {} : { roomId }),
    ...(page && PAGE.test(page) ? { page } : {}),
    ...(image ? { image } : {}),
  }
  return apiRequest<{ reply: string }>(CHAT_PATH[mode], { method: 'POST', body, signal })
}

// '/phong/12' -> 12, so the bot knows which room page the visitor is on (CHAT-01).
export function roomIdOfPath(pathname: string): number | undefined {
  const match = /^\/phong\/(\d{1,10})\/?$/.exec(pathname)
  const id = match ? Number(match[1]) : 0
  return id >= 1 && id <= 2147483647 ? id : undefined
}

// CHAT-03 / CHAT-06: busy and limit messages also point to the building's phone.
export function chatErrorKey(error: unknown): 'chat.busy' | 'chat.limit' | 'chat.failed' {
  if (error instanceof ApiError && error.code === 'CHAT_UNAVAILABLE') return 'chat.busy'
  if (error instanceof ApiError && error.code === 'TOO_MANY_REQUESTS') return 'chat.limit'
  return 'chat.failed'
}

// Room links ("/phong/12"), staff ("/ql/hoa-don/9", CHAT-25) and tenant page links ("/thue/hoa-don/9", CHAT-35) become clickable.
const LINK = /(\/phong\/\d+|\/(?:ql|thue)(?:\/[a-z0-9-]+)*(?![\w/-]))/
const WHOLE_LINK = new RegExp(`^${LINK.source}$`)
export function splitRoomLinks(text: string): { text: string; href?: string }[] {
  return text.split(LINK).filter(Boolean).map(part => (WHOLE_LINK.test(part) ? { text: part, href: part } : { text: part }))
}

// CHAT-10: the distinct rooms a reply links to, in order, at most 3 (one card each).
export function roomIdsOfReply(text: string): number[] {
  const ids = splitRoomLinks(text).flatMap(part => (part.href ? [roomIdOfPath(part.href)] : [])).filter((id): id is number => id !== undefined)
  return [...new Set(ids)].slice(0, 3)
}
