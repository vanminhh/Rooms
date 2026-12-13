import { apiRequest } from '../../shared/api'
import { t } from '../../shared/i18n/core'
import { uploadToCloudinary, type SignedChatUpload } from '../rooms/upload'
import type { RoomImageAsset } from '../rooms/api'

export type ThreadKind = 'GROUP' | 'BOT_DM' | 'STAFF_DM'
export type TaskGroup = 'today' | 'overdue' | 'upcoming'
interface ThreadSummary { id: number; title: string; botName?: string | null; unread: number; lastMessageAt: string | null }
export type DirectThread = ThreadSummary & {
  kind: 'STAFF_DM'; peer: { userId: number; fullName: string; buildingNames?: string[] }; canSend: boolean; lastMessageId: number | null
}
export type Thread = (ThreadSummary & { kind: 'GROUP' | 'BOT_DM' }) | DirectThread
export interface ThreadList { threads: Thread[]; directMessaging?: boolean }
export interface TeamPerson { userId: number; fullName: string; role: 'BOSS' | 'MANAGER' }
export interface Roster { members: TeamPerson[]; candidates?: TeamPerson[] }
export type ProposalState = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED'
export interface TeamMention { userId: number; start: number; end: number }
export interface TeamQuote { messageId: number; author: string; excerpt: string }
export interface TeamMessage {
  id: number
  threadId: number
  kind: 'TEXT' | 'BOT' | 'TASK_PROPOSAL'
  mine: boolean
  senderId: number | null
  senderName: string | null
  body: string | null
  hasImage: boolean
  imageExpired: boolean
  images?: { position: number; expired: boolean }[]
  proposalState: ProposalState | null
  payload: { type?: string; senderId?: number; recipientId?: number; inquiryId?: number; reportedById?: number; taskId?: number; onDate?: string | null; mentions?: TeamMention[]; quote?: TeamQuote } | null
  createdAt: string
}
export interface TaskInput {
  title: string
  assigneeId: number
  repeat: 'NONE' | 'DAILY'
  buildingId?: number
  dueDate?: string
}
export interface TaskChange { title?: string; buildingId?: number | null; dueDate?: string | null }
export interface Task {
  publicInquiryId?: number
  id: number; title: string; assigneeId: number; assigneeName: string
  buildingId: number | null; buildingCode: string | null; dueDate: string | null; repeat: TaskInput['repeat']
  doneAt: string | null; doneToday: boolean; isActive: boolean; overdue: boolean; group: TaskGroup
  canDone: boolean; canEdit: boolean
}
export interface TaskFilter { assigneeId?: number; view?: TaskGroup }
export type TaskAction = 'done' | 'undone' | 'stop'

const team = '/staff/team'
const tasks = '/staff/tasks'
export const teamKeys = {
  root: (scope: string) => ['team', scope] as const,
  threads: (scope: string) => ['team', scope, 'threads'] as const,
  messages: (scope: string, id: number) => ['team', scope, 'messages', id] as const,
  members: (scope: string) => ['team', scope, 'members'] as const,
  contacts: (scope: string) => ['team', scope, 'members', 'contacts'] as const,
  tasks: (scope: string) => ['team', scope, 'tasks'] as const,
  list: (scope: string, filter: TaskFilter) => ['team', scope, 'tasks', filter] as const,
}

export function getThreads(signal?: AbortSignal) {
  return apiRequest<ThreadList>(`${team}/threads?includeDirect=true`, { signal })
}
export function openDirectThread(userId: number) {
  return apiRequest<{ thread: DirectThread }>(`${team}/threads/direct/${userId}`, { method: 'POST' })
}
export function renameTeamBot(threadId: number, name: string | null) {
  return apiRequest<{ botName: string | null; title: string }>(`${team}/threads/${threadId}/bot-name`, { method: 'PATCH', body: { name } })
}
export function getHistory(threadId: number, beforeId?: number, signal?: AbortSignal) {
  const path = `${team}/threads/${threadId}/messages`
  return apiRequest<{ messages: TeamMessage[]; hasMore: boolean }>(beforeId === undefined ? path : `${path}?beforeId=${beforeId}`, { signal })
}
export function readThread(threadId: number, throughMessageId?: number) {
  return apiRequest<{ ok: true }>(`${team}/threads/${threadId}/read`, {
    method: 'POST', ...(throughMessageId === undefined ? {} : { body: { throughMessageId } }),
  })
}
export function sendGroup(body: string, image?: RoomImageAsset, signal?: AbortSignal, mentions?: Pick<TeamMention, 'userId' | 'start'>[], replyToMessageId?: number) {
  return apiRequest<{ message: TeamMessage }>(`${team}/messages`, {
    method: 'POST', body: { ...(body ? { body } : {}), image, ...(mentions?.length ? { mentions } : {}), replyToMessageId }, signal,
  })
}
export function sendDm(threadId: number, body: string, signal?: AbortSignal, attachments?: { images?: RoomImageAsset[]; image?: RoomImageAsset }, replyToMessageId?: number) {
  return apiRequest<{ message: TeamMessage }>(`${team}/threads/${threadId}/messages`, {
    method: 'POST', body: { ...(body && { body }), ...(attachments?.images?.length && { images: attachments.images }), ...(attachments?.image && { image: attachments.image }), replyToMessageId }, signal,
  })
}
export async function uploadTeamPhoto(file: File, signal: AbortSignal, directThreadId?: number) {
  const path = directThreadId === undefined ? `${team}/photo-sign` : `${team}/threads/${directThreadId}/photo-sign`
  const signature = await apiRequest<SignedChatUpload>(path, { method: 'POST', signal })
  signal.throwIfAborted()
  try {
    return await uploadToCloudinary(signature, file, signal)
  } catch {
    signal.throwIfAborted()
    throw new Error(t('chat.manager.uploadFailed', undefined, 'vi'))
  }
}
export { uploadTeamPhoto as uploadGroupPhoto }
export function getPhoto(messageId: number, signal?: AbortSignal, position?: number) {
  const suffix = position === undefined ? 'image' : `images/${position}`
  return apiRequest<{ url: string; expiresAt: string }>(`${team}/messages/${messageId}/${suffix}`, { signal })
}
export function decideProposal(id: number, decision: 'confirm' | 'cancel') {
  return apiRequest<{ message: TeamMessage }>(`${team}/proposals/${id}/${decision}`, { method: 'POST' })
}
export function getMembers(signal?: AbortSignal) {
  return apiRequest<Roster>(`${team}/members`, { signal })
}
export function getContacts(signal?: AbortSignal) {
  return apiRequest<{ contacts: TeamPerson[] }>(`${team}/contacts`, { signal })
}
export function changeMember(id: number, action: 'add' | 'remove') {
  return apiRequest<{ ok: true }>(`${team}/members/${id}${action === 'remove' ? '/remove' : ''}`, { method: 'POST' })
}
export function listTasks(filter: TaskFilter = {}, signal?: AbortSignal) {
  const query = new URLSearchParams()
  if (filter.assigneeId !== undefined) query.set('assigneeId', String(filter.assigneeId))
  if (filter.view) query.set('view', filter.view)
  return apiRequest<{ tasks: Task[] }>(query.size ? `${tasks}?${query}` : tasks, { signal })
}
export function createTask(input: TaskInput) {
  return apiRequest<{ task: Task }>(tasks, { method: 'POST', body: input })
}
export function editTask(id: number, changes: TaskChange) {
  return apiRequest<{ task: Task }>(`${tasks}/${id}`, { method: 'PATCH', body: changes })
}
export function changeTask(id: number, action: TaskAction) {
  return apiRequest<{ task: Task }>(`${tasks}/${id}/${action}`, { method: 'POST' })
}
