import type { CreateBuildingInput } from './api'

// Keep the request body in memory only: setup may contain private bank details.
// The tab stores just enough metadata to warn after a reload, without those details.
export interface BuildingCreateAttempt {
  actorId: number
  key: string
  code: string
  startedAt: number
  input?: CreateBuildingInput
}

const attempts = new Map<number, BuildingCreateAttempt>()
const storageKey = (actorId: number) => `rooms:building-create:${actorId}`

export function rememberBuildingCreate(actorId: number, key: string, input: CreateBuildingInput): BuildingCreateAttempt {
  const attempt = { actorId, key, code: input.code, startedAt: Date.now(), input: JSON.parse(JSON.stringify(input)) as CreateBuildingInput }
  attempts.set(actorId, attempt)
  try { sessionStorage.setItem(storageKey(actorId), JSON.stringify({ actorId, key, code: input.code, startedAt: attempt.startedAt })) } catch { /* memory remains available in this tab */ }
  return attempt
}

export function pendingBuildingCreate(actorId: number): BuildingCreateAttempt | null {
  const memory = attempts.get(actorId)
  if (memory) return memory
  try {
    const raw = sessionStorage.getItem(storageKey(actorId))
    if (!raw) return null
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null
    const item = value as Partial<BuildingCreateAttempt>
    if (item.actorId !== actorId || typeof item.key !== 'string' || !item.key || typeof item.code !== 'string' ||
      typeof item.startedAt !== 'number' || !Number.isFinite(item.startedAt)) return null
    return { actorId, key: item.key, code: item.code, startedAt: item.startedAt }
  } catch { return null }
}

export function clearBuildingCreate(actorId: number): void {
  attempts.delete(actorId)
  try { sessionStorage.removeItem(storageKey(actorId)) } catch { /* storage may be unavailable */ }
}

// API-05 retains a successful key for 24 hours. Leave a one-hour margin and
// never replay if the local clock moved backwards.
export function canReplayBuildingCreate(attempt: BuildingCreateAttempt): boolean {
  const age = Date.now() - attempt.startedAt
  return !!attempt.input && age >= 0 && age < 23 * 60 * 60 * 1000
}
