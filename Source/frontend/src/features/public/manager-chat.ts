import { apiRequest } from '../../shared/api'
import { uploadToCloudinary } from '../rooms/upload'
import type { SignedChatUpload } from '../rooms/upload'
import type { RoomImageAsset } from '../rooms/api'

const CHAT_PATH = '/me/chat/manager'
export const MANAGER_MESSAGE_MAX_CHARS = 2000
export const MANAGER_HISTORY_REFETCH_MS = 15_000

export type ManagerChatSource = 'DIRECT' | 'BOT_HANDOFF'

export interface ManagerConversation {
  id: number
  buildingId: number
  buildingName: string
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

export interface ManagerMessage {
  id: number
  kind: 'TEXT' | 'SYSTEM'
  mine: boolean
  senderName: string | null
  body: string | null
  hasImage: boolean
  createdAt: string
}

export function getManagerChat(signal?: AbortSignal) {
  return apiRequest<ManagerChatState>(CHAT_PATH, { signal })
}

export function openManagerChat(source: ManagerChatSource, signal?: AbortSignal) {
  return apiRequest<{ conversation: ManagerConversation }>(CHAT_PATH, { method: 'POST', body: { source }, signal })
}

export function getManagerMessages(id: number, beforeId?: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: '50' })
  if (beforeId !== undefined) params.set('beforeId', String(beforeId))
  return apiRequest<{ messages: ManagerMessage[]; hasMore: boolean }>(`${CHAT_PATH}/${id}/messages?${params}`, { signal })
}

export function sendManagerMessage(id: number, body: string, image?: RoomImageAsset, signal?: AbortSignal) {
  return apiRequest<{ message: ManagerMessage }>(`${CHAT_PATH}/${id}/messages`, {
    method: 'POST', body: { ...(body ? { body } : {}), ...(image ? { image } : {}) }, signal,
  })
}

export function markManagerChatRead(id: number, upToId: number) {
  return apiRequest<{ ok: true }>(`${CHAT_PATH}/${id}/read`, { method: 'POST', body: { upToId } })
}

export async function uploadManagerPhoto(id: number, file: File, failure: string, signal: AbortSignal) {
  const signed = await apiRequest<SignedChatUpload>(`${CHAT_PATH}/${id}/photo-sign`, { method: 'POST', signal })
  signal.throwIfAborted()
  try {
    return await uploadToCloudinary(signed, file, signal)
  } catch {
    throw new Error(failure)
  }
}

export function getManagerPhoto(id: number, messageId: number, signal?: AbortSignal) {
  return apiRequest<{ url: string; expiresAt: string }>(`${CHAT_PATH}/${id}/messages/${messageId}/image`, { signal })
}
