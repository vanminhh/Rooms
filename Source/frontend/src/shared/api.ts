import { t } from './i18n/core'

export const API_BASE = '/api/v1'

function messageLang(path: string): 'vi' | 'en' {
  return /^\/(public|auth|me)(\/|$)/.test(path) ? forcedLanguage ?? language : 'vi'
}

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly fields?: Record<string, string>

  constructor(init: { code: string; message: string; status: number; fields?: Record<string, string> }) {
    super(init.message)
    this.code = init.code
    this.status = init.status
    this.fields = init.fields
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

export interface AuthHandlers {
  onSignedOut?: () => void
  onPasswordChangeRequired?: () => void
}

export interface ListMeta {
  page: number
  limit: number
  total: number
}

export interface ListPage<T> {
  data: T[]
  meta: ListMeta
}

interface Envelope<T> {
  data: T
  meta?: ListMeta
}

// Query values for list GETs; undefined is left out of the URL.
export type QueryValue = string | number | boolean | undefined

// Lists default to page=1&limit=20 and limit is at most 100 (API-02). Invalid values fail here, before any request.
export function listPath(path: string, query: Record<string, QueryValue>): string {
  const params = new URLSearchParams({ page: '1', limit: '20' })
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value))
  }
  const page = Number(params.get('page'))
  const limit = Number(params.get('limit'))
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError(t('common.invalidPage', undefined, messageLang(path)))
  }
  return `${path}?${params.toString()}`
}

// Module variables only: the access token lives in memory, never in browser storage.
let accessToken: string | null = null
let sessionRevision = 0
let handlers: AuthHandlers = {}
let refreshing: Promise<string> | null = null
let language: 'vi' | 'en' = 'vi'

// LOC-01: set while a Vietnamese-only area (the staff app) is on screen, so its /auth/* calls are not answered in English.
let forcedLanguage: 'vi' | 'en' | null = null

export function setLanguage(next: 'vi' | 'en') {
  language = next
}

export function forceLanguage(next: 'vi' | 'en' | null) {
  forcedLanguage = next
}

export function setAccessToken(token: string | null) {
  accessToken = token
  sessionRevision += 1
  refreshing = null
}

// Socket.IO authenticates with the same in-memory access token as REST.
export function getAccessToken(): string | null {
  return accessToken
}

export function setAuthHandlers(next: AuthHandlers) {
  handlers = next
}

async function send<T>(path: string, method: Method, body: unknown, token: string | null, idempotencyKey?: string, revision = sessionRevision, ifMatch?: string, signal?: AbortSignal): Promise<Envelope<T>> {
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': forcedLanguage ?? language }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  if (ifMatch) headers['If-Match'] = ifMatch
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey

  let response: Response
  try {
    response = await fetch(API_BASE + path, {
      method,
      credentials: 'include',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    // A caller-cancelled request (CHAT-12 Stop) is not a network failure: rethrow the AbortError as is.
    if (signal?.aborted) throw error
    throw new ApiError({ code: 'NETWORK_ERROR', message: t('common.apiGeneric', undefined, messageLang(path)), status: 0 })
  }

  assertSession(revision, path)
  const json: unknown = await response.json().catch(() => null)
  if (signal?.aborted) throw signal.reason
  assertSession(revision, path)
  const envelope: { data?: T; meta?: ListMeta; error?: { code: string; message: string; fields?: Record<string, string> } } =
    typeof json === 'object' && json !== null ? json : {}
  if (response.ok && 'data' in envelope) return { data: envelope.data as T, meta: envelope.meta }
  if (!response.ok && envelope.error) {
    const { code, message, fields } = envelope.error
    const error = new ApiError({ code, message, status: response.status, fields })
    if (error.status === 403 && code === 'PASSWORD_CHANGE_REQUIRED') handlers.onPasswordChangeRequired?.()
    throw error
  }
  throw new ApiError({ code: 'NETWORK_ERROR', message: t('common.apiGeneric', undefined, messageLang(path)), status: response.status })
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401
}

function signOutAndThrow(error: unknown): never {
  setAccessToken(null)
  handlers.onSignedOut?.()
  throw error
}

function assertSession(revision: number, path: string): void {
  if (revision !== sessionRevision) throw new ApiError({ code: 'SESSION_CHANGED', status: 0,
    message: t('common.apiGeneric', undefined, messageLang(path)) })
}

// Share refresh only within one login session. Late work must never replace the next account's token.
export function refreshAccessToken(): Promise<string> {
  if (!refreshing) {
    const revision = sessionRevision
    const pending = send<{ accessToken: string }>('/auth/refresh', 'POST', undefined, null, undefined, revision)
      .then(({ data }) => {
        assertSession(revision, '/auth/refresh')
        accessToken = data.accessToken
        return data.accessToken
      }).finally(() => { if (refreshing === pending) refreshing = null })
    refreshing = pending
  }
  return refreshing
}

async function request<T>(path: string, options: { method?: Method; body?: unknown; idempotencyKey?: string; ifMatch?: string; signal?: AbortSignal } = {}): Promise<Envelope<T>> {
  const { method = 'GET', body, idempotencyKey } = options
  const sentToken = accessToken, revision = sessionRevision
  try {
    return await send<T>(path, method, body, sentToken, idempotencyKey, revision, options.ifMatch, options.signal)
  } catch (error) {
    assertSession(revision, path)
    if (!isUnauthorized(error) || !sentToken || path === '/auth/login') throw error
    try {
      // Another request may already have refreshed this same session.
      if (accessToken === sentToken) await refreshAccessToken()
    } catch {
      assertSession(revision, path)
      signOutAndThrow(error)
    }
    assertSession(revision, path)
    try {
      return await send<T>(path, method, body, accessToken, idempotencyKey, revision, options.ifMatch, options.signal)
    } catch (retryError) {
      assertSession(revision, path)
      if (isUnauthorized(retryError)) signOutAndThrow(retryError)
      throw retryError
    }
  }
}

export async function apiRequest<T>(path: string, options: { method?: Method; body?: unknown; idempotencyKey?: string; ifMatch?: string; signal?: AbortSignal } = {}): Promise<T> {
  return (await request<T>(path, options)).data
}

// A list keeps its meta (page, limit, total) so the page can show pagination controls.
export async function apiRequestPage<T>(path: string, options?: { method?: 'POST'; body?: unknown; signal?: AbortSignal }): Promise<ListPage<T>> {
  const { data, meta } = await request<T[]>(path, options)
  if (!meta) throw new ApiError({ code: 'NETWORK_ERROR', message: t('common.apiGeneric', undefined, messageLang(path)), status: 200 })
  return { data, meta }
}

// Staff pickers must not silently omit services/rooms beyond the first API page.
export async function allPages<T>(load: (page: number) => Promise<{ data: T[]; meta: { page: number; limit: number; total: number } }>): Promise<T[]> {
  const rows: T[] = []
  for (let page = 1; ; page++) {
    const result = await load(page)
    rows.push(...result.data)
    if (page * result.meta.limit >= result.meta.total || result.data.length === 0) return rows
  }
}
