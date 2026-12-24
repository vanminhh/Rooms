import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { DictKey } from '../../shared/i18n/core'
import { approvedAssets } from './home-approved-assets'
import { approvedFloorBase, approvedRoomFootprint, type ApprovedLayer } from './home-approved-layout'
import { haDongModel, thanhXuanModel, type ModelBuilding, type ModelRoomStatus, type ModelSide } from './model-catalog'
import { createModelCompass } from './model-compass'

export interface ApprovedView {
  floor: number | null
  roomId: string | null
  side: ModelSide
  focus: 'core' | 'exit' | null
  statuses: ReadonlyMap<string, ModelRoomStatus>
  showLofts: boolean
  resetKey: number | undefined
}

interface Options {
  building: ModelBuilding
  layer: ApprovedLayer
  translate: (key: DictKey, params?: { code?: string; floor?: number }) => string
  initial: ApprovedView
  onPickFloor: (floor: number) => void
  onPickRoom: (id: string) => void
  onUnavailable: () => void
  signal: AbortSignal
}

type Pick = { floor: number } | { roomId: string; surface?: 'facade' | 'roof' }
type Pin = { element: HTMLElement; point: THREE.Vector3; roomId?: string; context?: 'alley' | 'front' }

async function loadModel(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error('Model request failed')
  let data = await response.arrayBuffer()
  const header = new Uint8Array(data, 0, Math.min(data.byteLength, 2))
  if (header[0] === 0x1f && header[1] === 0x8b) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
    data = await new Response(stream).arrayBuffer()
  }
  signal.throwIfAborted()
  return (await new GLTFLoader().parseAsync(data, '')).scene
}

function disposeModel(model: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  model.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return
    geometries.add(node.geometry)
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material as THREE.Material)
  })
  for (const geometry of geometries) geometry.dispose()
  for (const material of materials) material.dispose()
}

export async function loadNetworkExteriors(signal: AbortSignal) {
  const models = await Promise.allSettled([haDongModel, thanhXuanModel].map(async building => ({
    id: building.id, model: await loadModel(approvedAssets[building.id].exterior!, signal),
  })))
  const exteriors = models.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
  const dispose = () => exteriors.forEach(({ model }) => disposeModel(model))
  if (signal.aborted || exteriors.length !== models.length) {
    dispose()
    throw new Error('Network models unavailable')
  }
  return { exteriors, dispose }
}

export type ApprovedScene = { update: (next: ApprovedView) => void; dispose: () => void }

export async function createApprovedScene(target: HTMLDivElement, options: Options): Promise<ApprovedScene> {
  const { building, layer, translate: t, initial, signal } = options
  const thanhXuan = building.id === 'thanh-xuan'
  const haDong = building.id === haDongModel.id
  const url = approvedAssets[building.id][layer]
  if (!url) throw new Error('Model view unavailable')
  const model = await loadModel(url, signal)
  if (signal.aborted) {
    disposeModel(model)
    signal.throwIfAborted()
  }
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' })
  } catch (error) {
    disposeModel(model)
    throw error
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
  renderer.setClearColor(0xe5e8d9)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.18
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label', t('home.scene.canvas'))
  canvas.dataset.approvedModel = building.id
  canvas.dataset.modelLayer = layer
  target.prepend(canvas)
  const compass = createModelCompass(target, t('home.scene.compass'))
  const overlay = document.createElement('div')
  overlay.className = 'home-model-room-pins home-approved-labels'
  target.append(overlay)
  const scene = new THREE.Scene()
  scene.add(model, new THREE.HemisphereLight(0xf6f9ff, 0xa49b7d, 2.05))
  const sun = new THREE.DirectionalLight(0xffecce, 3.0)
  sun.position.set(-14, 31, 20)
  sun.target.position.y = 4
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: .5, far: 75 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = .045
  scene.add(sun, sun.target)
  const fill = new THREE.DirectionalLight(0xfff1d6, .95)
  fill.position.set(9, 15, -20)
  scene.add(fill)
  const neighbors: THREE.Object3D[] = []
  const roomParts: Array<{ node: THREE.Object3D; assetSlot: string; loft: boolean }> = []
  model.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return
    node.castShadow = (!haDong && !thanhXuan) || ![node.material].flat().some(material => material.transparent)
    node.receiveShadow = true
    if (!haDong) return
    if (node.name.startsWith('Context_')) neighbors.push(node)
    const part = layer === 'ground' && /^(Room|Loft)_([ABC])/.exec(node.name)
    if (part) roomParts.push({ node, assetSlot: part[2], loft: part[1] === 'Loft' })
  })
  const camera = new THREE.OrthographicCamera(-20, 20, 10, -10, .1, 130)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableDamping = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  controls.minZoom = .7
  controls.maxZoom = 2.8
  controls.minPolarAngle = haDong || thanhXuan ? .018 : layer === 'exterior' ? .4 : .10
  controls.maxPolarAngle = haDong || layer === 'exterior' ? Math.PI * .495 : Math.PI * .38
  const pickMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  const picks: Array<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>> = []
  const pins: Pin[] = []
  const ray = new THREE.Raycaster()
  const cursor = new THREE.Vector2()
  const shot = new THREE.Vector3()
  const viewOffset = new THREE.Vector3()
  let current = initial
  let neighborhood = false
  let frame = 0
  let disposed = false
  let press: { id: number; x: number; y: number } | null = null

  function queue() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw)
  }

  function draw() {
    frame = 0
    if (disposed) return
    controls.update()
    if (haDong) {
      const offset = viewOffset.subVectors(camera.position, controls.target)
      if (shouldShowNeighborhood(offset) !== neighborhood) {
        centerHaDong(offset)
        fitCamera()
      }
    }
    compass.update(controls.getAzimuthalAngle())
    renderer.render(scene, camera)
    const width = target.clientWidth
    const height = target.clientHeight
    for (const { element, point, roomId, context } of pins) {
      if (haDong && roomId && layer === 'exterior') point.z = camera.position.z >= controls.target.z ? 3.56 : -3.49
      shot.copy(point).project(camera)
      const x = (shot.x + 1) * width / 2
      const y = (1 - shot.y) * height / 2
      element.style.left = x + 'px'
      element.style.top = y + 'px'
      const visibleRoom = !roomId || (haDong ? !current.roomId || roomId === current.roomId : current.statuses.has(roomId))
      const visibleContext = context === undefined || (context === 'alley' ? neighborhood : !neighborhood)
      element.toggleAttribute('data-shown', visibleRoom && visibleContext && shot.z >= -1 && shot.z <= 1 && x >= 28 && x <= width - 28 && y >= 14 && y <= height - 14)
    }
  }

  function pane(width: number, height: number, p: Pick, x: number, y: number, z: number, flat: boolean) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), pickMaterial)
    mesh.position.set(x, y, z)
    if (flat) mesh.rotation.x = -Math.PI / 2
    mesh.userData.pick = p
    mesh.updateMatrixWorld(true)
    picks.push(mesh)
  }

  function tag(text: string, x: number, y: number, z: number, roomId?: string, context?: Pin['context']) {
    const element = roomId ? document.createElement('button') : document.createElement('span')
    if (element instanceof HTMLButtonElement && roomId) {
      element.type = 'button'
      element.className = 'home-model-pin home-approved-room-pin'
      element.setAttribute('aria-label', haDong ? t('room.name', { code: text }) : text)
      element.onclick = () => options.onPickRoom(roomId)
    } else element.className = 'home-approved-tag'
    element.textContent = text
    overlay.append(element)
    pins.push({ element, point: new THREE.Vector3(x, y, z), roomId, context })
  }

  function resetTargets() {
    for (const mesh of picks) mesh.geometry.dispose()
    picks.length = 0
    pins.length = 0
    overlay.replaceChildren()
    if (thanhXuan) {
      const room = building.rooms.find(slot => slot.floor === current.floor)
      model.traverse(node => {
        if (node instanceof THREE.Mesh) node.visible = !room || node.name.startsWith('F' + room.assetSlot + '_')
      })
      model.position.y = room ? -(room.floor - 1) * 3.18 : 0
      model.updateMatrixWorld(true)
      renderer.shadowMap.needsUpdate = true
      if (room) {
        tag(t('home.scene.street'), 0, .14, 4.7)
        tag(t('home.scene.stairs'), -1.5, 1.2, -2.7)
      }
      return
    }
    if (haDong) {
      tag(t('home.scene.alley'), 0, .08, 6.34, undefined, 'alley')
      if (layer === 'ground') {
        tag(t('home.scene.alleyFront'), 0, .04, 4.52, undefined, 'front')
        tag(t('home.scene.back'), 0, .06, -3.84)
      }
      for (const room of building.rooms) {
        const plan = approvedRoomFootprint(building.id, room)
        if (!plan) continue
        if (layer === 'exterior') {
          for (const z of [3.343, -3.30]) pane(plan.width, 3.46, { roomId: room.id, surface: 'facade' }, plan.x, 1.9, z, false)
          pane(plan.width, plan.depth, { roomId: room.id, surface: 'roof' }, plan.x, 4.92, plan.z, true)
          tag(room.code, plan.x, .73, 3.56, room.id)
        } else {
          pane(plan.width, plan.depth, { roomId: room.id }, plan.x, .20, plan.z, true)
          tag(room.code, plan.x, .24, 3.62, room.id)
        }
      }
      return
    }
    if (layer === 'exterior') {
      for (let floor = 1; floor <= building.floors; floor++) {
        const bottom = approvedFloorBase[floor - 1]
        const height = approvedFloorBase[floor] - bottom
        for (const z of [4.88, -4.75]) pane(10.55, height, { floor }, 0, bottom + height / 2, z, false)
      }
      return
    }
    tag(t('home.scene.street'), 0, .14, 4.72)
    tag(t('home.scene.back'), 0, .14, -4.64)
    const dd = building.id === 'DD01'
    tag(t('home.scene.commonExit'), dd ? -3.13 : .85, .2, -3.86)
    if (current.focus === 'core') {
      tag(t('home.scene.stairs'), dd ? -4.35 : -.51, .85, -2.02)
      tag(t('home.scene.stairLanding'), dd ? -4.35 : -.51, 1.66, -3.43)
      tag(t('home.scene.lift'), dd ? -4.56 : .73, .73, 1.54)
    } else if (layer === 'ground') {
      tag(t('home.scene.lobby'), building.id === 'HM02' ? 0 : -2.35, .08, 1.16)
      tag(t('home.scene.groundParking'), 3.35, .08, .48)
    }
    if (current.focus) return
    for (const room of building.rooms) {
      if (room.floor !== current.floor) continue
      const plan = approvedRoomFootprint(building.id, room)
      if (!plan) continue
      pane(plan.width, plan.depth, { roomId: room.id }, plan.x, .12, plan.z, true)
      tag(t('home.scene.room', { code: room.code }), plan.x, room.floor === 1 ? 1.9 : .14, plan.z, room.id)
    }
  }

  function fromAbove(offset: THREE.Vector3) {
    return offset.y > .86 * offset.length()
  }

  function shouldShowNeighborhood(offset: THREE.Vector3) {
    return !current.roomId && (fromAbove(offset) || (layer === 'exterior' && offset.z < -.19 * offset.length()))
  }

  function selectedRoomPlan() {
    const room = building.rooms.find(slot => slot.id === current.roomId)
    return room ? approvedRoomFootprint(building.id, room) : null
  }

  function haDongBounds() {
    const plan = selectedRoomPlan()
    if (plan) return new THREE.Box3(new THREE.Vector3(plan.x - 3.33, -.04, -3.6), new THREE.Vector3(plan.x + 3.33, 3.39, 4.48))
    if (neighborhood) return new THREE.Box3(new THREE.Vector3(-14.42, -.23, -5.35), new THREE.Vector3(14.42, 6.64, 14.61))
    if (layer === 'ground') return new THREE.Box3(new THREE.Vector3(-9.39, -.12, -3.4), new THREE.Vector3(9.39, 3.29, 4.72))
    return new THREE.Box3(new THREE.Vector3(-9.75, -.08, -3.7), new THREE.Vector3(9.75, 4.97, 5.7))
  }

  function centerHaDong(offset: THREE.Vector3) {
    neighborhood = shouldShowNeighborhood(offset)
    for (const node of neighbors) node.visible = neighborhood
    canvas.dataset.neighborhood = neighborhood ? 'visible' : 'hidden'
    haDongBounds().getCenter(controls.target)
    camera.position.copy(controls.target).add(offset)
    renderer.shadowMap.needsUpdate = true
  }

  function updateHaDongRooms() {
    const room = building.rooms.find(slot => slot.id === current.roomId)
    const plan = selectedRoomPlan()
    for (const part of roomParts) {
      part.node.visible = (!room || part.assetSlot === room.assetSlot) && (!part.loft || current.showLofts)
    }
    renderer.clippingPlanes = plan ? [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), 3.15 - plan.x),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), 3.15 + plan.x),
    ] : []
    renderer.shadowMap.needsUpdate = true
  }

  function frameView() {
    if (thanhXuan) {
      const interior = current.floor !== null
      controls.target.set(0, interior ? .65 : 7.5, 0)
      const offsets = { front: [0, 3, 34], back: [0, 6, -34], top: [0, 34, 1.5], right: [32, 5, 8], left: [-32, 5, 8], iso: interior ? [9, 23, 13] : [6.2, 4.4, 34] }
      const [x, y, z] = offsets[current.side]
      camera.position.set(x, controls.target.y + y, z)
      camera.zoom = 1
    } else if (haDong) {
      const exterior = {
        iso: [-17, 7.5, 30], front: [0, 3.7, 34], back: [8.5, 35, -22], top: [0, 35, 1.15],
        left: [-29, 10, 13], right: [29, 10, 13],
      } as const
      const offset = layer === 'exterior' ? exterior[current.side]
        : current.side === 'top' ? [0, 30, 1.7] as const : [-4.5, 19, 14] as const
      const damping = controls.enableDamping
      controls.enableDamping = false
      controls.update()
      centerHaDong(viewOffset.set(offset[0], offset[1], offset[2]))
      controls.enableDamping = damping
      camera.zoom = 1
    } else if (layer === 'exterior') {
      const center = building.floors === 4 ? 6.18 : 8.92
      controls.target.set(0, center, .1)
      const angle = { front: 0, iso: Math.PI / 6, right: Math.PI / 3, back: Math.PI * .88, left: -Math.PI / 2, top: 0 }[current.side]
      const rise = current.side === 'front' ? 2.7 : current.side === 'back' ? 7.4 : 10.7
      camera.position.set(34 * Math.sin(angle), center + rise, 34 * Math.cos(angle))
      camera.zoom = 1
    } else {
      const room = current.focus ? undefined : building.rooms.find(slot => slot.id === current.roomId && slot.floor === current.floor)
      const plan = room && approvedRoomFootprint(building.id, room)
      const dd = building.id === 'DD01'
      const x = current.focus === 'core' ? (dd ? -3.35 : -.3) : current.focus === 'exit' ? (dd ? -3.13 : .85) : plan ? plan.x : 0
      const z = current.focus === 'exit' ? -3.05 : current.focus === 'core' ? -.6 : plan ? plan.z : 0
      controls.target.set(x, .12, z)
      camera.position.set(x + (current.focus === 'core' ? 1.4 : 0), 15, z + 5.7)
      camera.zoom = current.focus === 'exit' ? 1.55 : current.focus === 'core' ? 1.25 : plan ? 1.6 : 1
    }
    controls.update()
    if (haDong || thanhXuan) fitCamera()
    else camera.updateProjectionMatrix()
    queue()
  }

  function fitCamera() {
    const ratio = Math.max(1, target.clientWidth) / Math.max(1, target.clientHeight)
    let fit = layer !== 'exterior' ? Math.max(5.25, 6.2 / ratio)
      : Math.max(building.floors === 4 ? 10.55 : 12.8, 10.2 / ratio)
    if (thanhXuan) fit = current.floor === null ? Math.max(10.4, 9.4 / ratio) : Math.max(6.1, 6.3 / ratio)
    if (haDong) {
      const { min, max } = haDongBounds()
      camera.updateMatrixWorld(true)
      let halfWidth = 0
      let halfHeight = 0
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        shot.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
        halfWidth = Math.max(halfWidth, Math.abs(shot.x))
        halfHeight = Math.max(halfHeight, Math.abs(shot.y))
      }
      fit = Math.max(halfWidth / ratio, halfHeight) * 1.12
    }
    Object.assign(camera, { left: -fit * ratio, right: fit * ratio, top: fit, bottom: -fit })
    camera.updateProjectionMatrix()
  }

  function setSize() {
    fitCamera()
    renderer.setSize(Math.max(1, target.clientWidth), Math.max(1, target.clientHeight), false)
    // Resizing clears the canvas. Draw before the browser paints, or the model blinks for one frame.
    cancelAnimationFrame(frame)
    draw()
  }

  function hit(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect()
    cursor.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2)
    camera.updateMatrixWorld()
    ray.setFromCamera(cursor, camera)
    if (thanhXuan) {
      if (current.floor !== null) return undefined
      const hit = ray.intersectObject(model, true)[0]?.object
      const assetSlot = /^[FX]([A-E])_/.exec(hit?.name ?? '')?.[1]
      const room = building.rooms.find(slot => (assetSlot && slot.assetSlot === assetSlot)
        || (hit?.name.startsWith('Roof_') && slot.floor === building.floors))
      return room ? { floor: room.floor } : undefined
    }
    const intersections = ray.intersectObjects(picks, false)
    if (haDong) {
      const surface = fromAbove(viewOffset.subVectors(camera.position, controls.target)) ? 'roof' : 'facade'
      for (const { object } of intersections) {
        const pick = object.userData.pick as Pick
        if ('roomId' in pick && (!pick.surface || pick.surface === surface) && (!current.roomId || current.roomId === pick.roomId)) return pick
      }
      return undefined
    }
    const pick = intersections[0]?.object.userData.pick as Pick | undefined
    return pick && 'roomId' in pick && !current.statuses.has(pick.roomId) ? undefined : pick
  }

  const eventScope = new AbortController()
  const binding = { signal: eventScope.signal }
  canvas.addEventListener('pointerdown', event => {
    press = event.isPrimary && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null
  }, binding)
  canvas.addEventListener('pointermove', event => {
    if (press && Math.hypot(press.x - event.clientX, press.y - event.clientY) > 7) press = null
    if (event.pointerType === 'mouse' && !event.buttons) canvas.style.cursor = hit(event) ? 'pointer' : 'grab'
  }, binding)
  canvas.addEventListener('pointerup', event => {
    const click = press?.id === event.pointerId && Math.hypot(press.x - event.clientX, press.y - event.clientY) <= 7
    press = null
    if (!click) return
    const pick = hit(event)
    if (pick && 'floor' in pick) options.onPickFloor(pick.floor)
    if (pick && 'roomId' in pick) options.onPickRoom(pick.roomId)
  }, binding)
  canvas.addEventListener('pointercancel', () => { press = null }, binding)
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    if (!disposed) options.onUnavailable()
  }, binding)
  controls.addEventListener('change', queue)
  const observer = new ResizeObserver(setSize)
  observer.observe(target)
  resetTargets()
  if (haDong) updateHaDongRooms()
  frameView()
  setSize()

  return {
    update(next) {
      const reset = current.floor !== next.floor || current.focus !== next.focus
      const recenter = reset || current.roomId !== next.roomId || current.side !== next.side || current.resetKey !== next.resetKey
      const roomPartsChanged = current.roomId !== next.roomId || current.showLofts !== next.showLofts
      current = next
      if (reset) resetTargets()
      if (haDong && roomPartsChanged) updateHaDongRooms()
      for (const pin of pins) {
        if (!pin.roomId) continue
        const selected = next.roomId === pin.roomId
        const status = next.statuses.get(pin.roomId)
        if (status) pin.element.dataset.state = status
        else delete pin.element.dataset.state
        const room = building.rooms.find(slot => slot.id === pin.roomId)
        if (room && status) pin.element.setAttribute('aria-label', t('room.name', { code: room.code }) + ' · ' + t(status === 'rented' ? 'home.model.rented' : 'home.model.available'))
        pin.element.setAttribute('aria-pressed', String(selected))
      }
      if (recenter) frameView()
      else queue()
    },
    dispose() {
      disposed = true
      if (frame) cancelAnimationFrame(frame)
      observer.disconnect()
      eventScope.abort()
      controls.dispose()
      compass.dispose()
      for (const mesh of picks) mesh.geometry.dispose()
      pickMaterial.dispose()
      disposeModel(model)
      sun.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      overlay.remove()
      canvas.remove()
    },
  }
}
