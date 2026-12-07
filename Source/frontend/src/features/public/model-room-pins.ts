import { Vector3, type Camera, type Object3D } from 'three'
import type { I18nValue } from '../../shared/i18n'
import type { ModelRoomStatus } from './model-catalog'

type Anchor = { buildingId: string; room: { id: string; floor: number; row: number; code: string }; volume: Object3D }

// Front and rear rooms share a floor. Label the visible facade and leave space between labels as the visitor rotates.
export function createRoomPins(container: HTMLElement, anchors: Anchor[], t: I18nValue['t'], onPick: (id: string) => void) {
  const layer = document.createElement('div')
  layer.className = 'home-model-room-pins'
  container.append(layer)
  const pins = anchors.map(({ room, buildingId, volume }) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'home-model-pin'
    button.textContent = t('home.scene.pin', { floor: room.floor, code: room.code })
    button.addEventListener('click', () => onPick(room.id))
    layer.append(button)
    return { room, buildingId, button, anchor: volume.getWorldPosition(new Vector3()) }
  })
  const projected = new Vector3()

  function update(camera: Camera, buildingId: string | null, floor: number | null, selected: string | null, statuses: ReadonlyMap<string, ModelRoomStatus>) {
    layer.hidden = !buildingId || floor !== null
    if (layer.hidden) return
    const width = container.clientWidth
    const height = container.clientHeight
    const pinWidth = pins[0]?.button.offsetWidth ?? 0
    const pinHeight = pins[0]?.button.offsetHeight ?? 0
    const visible = pins.filter(pin => pin.buildingId === buildingId && statuses.has(pin.room.id))
    const floors = visible.map(pin => pin.room.floor)
    const preferredFloors = new Set([Math.max(...floors), Math.min(...floors), Math.round((Math.max(...floors) + Math.min(...floors)) / 2)])
    const candidates = visible.flatMap(pin => {
      const { room, anchor } = pin
      const isSelected = room.id === selected
      // The center of the front/rear bay is the anchor. Omit the far row instead of showing a label through the building.
      if (!isSelected && (camera.position.z >= anchor.z) !== (room.row === 0)) return []
      projected.copy(anchor).project(camera)
      const x = (projected.x + 1) * width / 2
      const y = (1 - projected.y) * height / 2
      if (Math.abs(projected.z) > 1 || x < pinWidth / 2 || width - x < pinWidth / 2 ||
          y < pinHeight / 2 || height - y < pinHeight / 2) return []
      const priority = isSelected ? 3 : statuses.get(room.id) === 'available' ? 2 : preferredFloors.has(room.floor) ? 1 : 0
      return [{ pin, x, y, priority, distance: camera.position.distanceToSquared(anchor) }]
    }).sort((a, b) => b.priority - a.priority || a.distance - b.distance)

    const placed: typeof candidates = []
    for (const candidate of candidates) {
      if (placed.some(other => other.pin.room.floor === candidate.pin.room.floor ||
          (Math.abs(other.x - candidate.x) < pinWidth + 6 && Math.abs(other.y - candidate.y) < pinHeight + 4))) continue
      placed.push(candidate)
      if (placed.length === 3) break
    }
    const shown = new Set(placed.map(item => item.pin))
    for (const pin of pins) {
      if (!shown.has(pin)) pin.button.removeAttribute('data-shown')
    }
    for (const { pin: { button, room }, x, y } of placed) {
      button.dataset.shown = ''
      const status = statuses.get(room.id)
      if (!status) continue
      button.dataset.state = status
      button.setAttribute('aria-pressed', String(room.id === selected))
      button.setAttribute('aria-label', t('room.name', { code: room.code }) + ' · ' + t(status === 'rented' ? 'home.model.rented' : 'home.model.available'))
      button.style.left = x.toFixed(1) + 'px'
      button.style.top = y.toFixed(1) + 'px'
    }
  }
  return { update, dispose: () => layer.remove() }
}
