export type EntryChoice = '/' | '/thue' | '/ql'
const STORAGE_KEY = 'rooms.entryChoice'

export function saveEntryChoice(value: EntryChoice): void {
  try { localStorage.setItem(STORAGE_KEY, value) } catch { /* The current page still closes when storage is blocked. */ }
}
