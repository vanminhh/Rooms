import { ApiError, apiRequest } from '../../shared/api'
import { uploadToCloudinary } from '../rooms/upload'
import type { SignedChatUpload } from '../rooms/upload'
import type { RoomImageAsset } from '../rooms/api'

const CHAT_PATH = '/me/chat/manager'
export const STAFF_CHAT_PATH = '/staff/chat/conversations'
export const MANAGER_MESSAGE_MAX_CHARS = 2000
export const MANAGER_HISTORY_REFETCH_MS = 15_000

export type ManagerChatSource = 'DIRECT' | 'BOT_HANDOFF'
export type ManagerChatAudience = 'tenant' | 'staff'

export function accessDenied(error: Error | null): boolean {
  return error instanceof ApiError && ([401, 403, 404].includes(error.status) || error.code === 'SESSION_CHANGED')
}

function conversationPath(id: number, audience: ManagerChatAudience) {
  return `${audience === 'staff' ? STAFF_CHAT_PATH : CHAT_PATH}/${id}`
}

export interface ManagerConversation {
  id: number
  // CHAT-50: null while a customer without a qualifying contract writes to Boss.
  buildingId: number | null
  buildingName: string | null
  roomCode: string | null
  lastExchangeAt: string
  purgeAt: string
  unread: number
}

export interface ManagerChatState {
  conversation: ManagerConversation | null
  manager: { name: string; isBoss: boolean } | null
  canChat: boolean
  purgeAt: string | null
}

export interface ManagerReplyQuote {
  messageId: number
  author: string | null
  excerpt: string | null
}

export interface ManagerMessage {
  id: number
  kind: 'TEXT' | 'SYSTEM'
  mine: boolean
  senderName: string | null
  body: string | null
  hasImage: boolean
  quote?: ManagerReplyQuote
  createdAt: string
}

export function getManagerChat(signal?: AbortSignal) {
  return apiRequest<ManagerChatState>(CHAT_PATH, { signal })
}

export function openManagerChat(source: ManagerChatSource, signal?: AbortSignal) {
  return apiRequest<{ conversation: ManagerConversation }>(CHAT_PATH, { method: 'POST', body: { source }, signal })
}

export function getManagerMessages(id: number, beforeId?: number, signal?: AbortSignal, audience: ManagerChatAudience = 'tenant') {
  const params = new URLSearchParams({ limit: '50' })
  if (beforeId !== undefined) params.set('beforeId', String(beforeId))
  return apiRequest<{ messages: ManagerMessage[]; hasMore: boolean }>(`${conversationPath(id, audience)}/messages?${params}`, { signal })
}

export function sendManagerMessage(id: number, body: string, image?: RoomImageAsset, signal?: AbortSignal, audience: ManagerChatAudience = 'tenant', replyToMessageId?: number) {
  return apiRequest<{ message: ManagerMessage }>(`${conversationPath(id, audience)}/messages`, {
    method: 'POST', body: { ...(body ? { body } : {}), ...(image ? { image } : {}), replyToMessageId }, signal,
  })
}

export function markManagerChatRead(id: number, upToId: number, audience: ManagerChatAudience = 'tenant') {
  return apiRequest<{ ok: true }>(`${conversationPath(id, audience)}/read`, { method: 'POST', body: { upToId } })
}

export async function uploadManagerPhoto(id: number, file: File, failure: string, signal: AbortSignal, audience: ManagerChatAudience = 'tenant') {
  const signed = await apiRequest<SignedChatUpload>(`${conversationPath(id, audience)}/photo-sign`, { method: 'POST', signal })
  signal.throwIfAborted()
  try {
    return await uploadToCloudinary(signed, file, signal)
  } catch {
    throw new Error(failure)
  }
}

export function getManagerPhoto(id: number, messageId: number, signal?: AbortSignal, audience: ManagerChatAudience = 'tenant') {
  return apiRequest<{ url: string; expiresAt: string }>(`${conversationPath(id, audience)}/messages/${messageId}/image`, { signal })
}
