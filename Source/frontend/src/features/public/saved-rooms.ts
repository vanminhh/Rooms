import { useEffect, useState } from 'react'

// Independent keys let two tabs save different rooms without overwriting each other's selection.
const prefix = 'rooms.saved-room.'
let memoryIds: number[] = []
const unsynced = new Map<number, boolean>()

function readSavedIds(): number[] {
  try {
    const ids = new Set<number>()
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(prefix)) continue
      const id = Number(key.slice(prefix.length))
      if (Number.isInteger(id) && id > 0 && id <= 2147483647 && key === prefix + id) ids.add(id)
    }
    for (const [id, selected] of unsynced) {
      if (selected) ids.add(id)
      else ids.delete(id)
    }
    return [...ids].sort((a, b) => a - b)
  } catch {
    return memoryIds
  }
}

export function useSavedRooms() {
  const [ids, setIds] = useState(readSavedIds)
  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(prefix)) setIds(readSavedIds())
    }
    window.addEventListener('storage', update)
    return () => window.removeEventListener('storage', update)
  }, [])

  function toggle(id: number) {
    const selected = new Set(ids)
    const remove = selected.has(id)
    if (remove) selected.delete(id)
    else selected.add(id)
    memoryIds = [...selected].sort((a, b) => a - b)
    try {
      if (remove) localStorage.removeItem(prefix + id)
      else localStorage.setItem(prefix + id, '1')
      unsynced.delete(id)
      memoryIds = readSavedIds()
    } catch { unsynced.set(id, !remove) }
    setIds(memoryIds)
  }
  return { ids, toggle }
}
