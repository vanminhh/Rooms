import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { I18nValue } from '../../shared/i18n'
import { createRoomPins } from './model-room-pins'
import { createModelCompass } from './model-compass'
import type { ModelRoomStatus } from './model-catalog'

// Architectural geometry from the owner's Rooms-Dong-Da-3D v14 working model.
export type FacadeStyle = 'brick' | 'fins' | 'wood' | 'lang-ha' | 'duy-tan' | 'hoang-mai'
export type SceneRoom = { id: string; code: string; floor: number; row: number; col: number }
export type SceneBuilding = { id: string; cols: number; floors: number; style: FacadeStyle; rooms: SceneRoom[] }
type Options = {
  buildings: SceneBuilding[]
  exteriors?: { id: string; model: THREE.Group }[]
  t: I18nValue['t']
  tooltip: HTMLElement
  label: (kind: 'building' | 'room', id: string) => string
  onPickBuilding: (id: string) => void
  onPickRoom: (id: string) => void
  reducedMotion: () => boolean
}
type Info = { floor: number; plan?: boolean; ceilingOf?: number; roomId?: string; noPick?: boolean }
type RoomPart = { volume: THREE.Mesh; glass: THREE.MeshLambertMaterial; fill: THREE.MeshLambertMaterial; room: SceneRoom; buildingId: string }
type BuildingPart = { group: THREE.Group; hitbox: THREE.Mesh; outline: THREE.LineSegments; overview: THREE.Group; street: THREE.Group; attached: THREE.Group; neighbors: THREE.Group[]; site: THREE.Mesh; garage: THREE.Group; width: number; height: number; cut: THREE.Object3D[] }
export type Side = 'front' | 'left' | 'back' | 'right'
type RoomState = ModelRoomStatus | 'unavailable'

// Metres. Basement: motorbike parking. Floor 1: lobby. Floors 2+: a front row of rooms with balconies on the street
// and a back row with windows, either side of a corridor. Front faces +z.
const FLOOR_H = 3.3
const BAY = 4.2
const ROOM_D = 4.2
const CORRIDOR = 1.5
const BALCONY = 1.3
const WALL = 0.22
const DEPTH = ROOM_D * 2 + CORRIDOR
const FRONT = DEPTH / 2
const SPACING = 28
const INTERIOR = '#f1e4c8'
const GLASS: Record<RoomState, { color: string; emissive: string; intensity: number }> = {
  available: { color: '#4fb176', emissive: '#247342', intensity: 0.45 },
  unavailable: { color: '#b8bab0', emissive: '#000000', intensity: 0 },
  rented: { color: '#dc5146', emissive: '#a12a21', intensity: 0.35 },
}
const PLAN: Record<RoomState, string> = { available: '#8ad3a3', rented: '#ed938b', unavailable: '#e5e2d9' }
const easeInOut = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  draw(canvas.getContext('2d')!)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}
// Texture tiles: brick 0.5 × 0.6 m (2 bricks, 8 courses), wood slats 0.8 × 1 m, stone 1.2 × 0.6 m.
const TILE = { brick: [0.5, 0.6], wood: [0.8, 1], stone: [1.2, 0.6] } as const
const brickTexture = () => canvasTexture(128, ctx => {
  ctx.fillStyle = '#d8ab8f'
  ctx.fillRect(0, 0, 128, 128)
  for (let row = 0; row < 8; row++) {
    for (let i = -1; i < 2; i++) {
      const shade = 150 + ((row * 7 + i * 13 + 20) % 5) * 8
      ctx.fillStyle = `rgb(${shade + 32}, ${Math.round(shade * 0.62)}, ${Math.round(shade * 0.4)})`
      ctx.fillRect(i * 64 + (row % 2) * 32 + 1, row * 16 + 1, 62, 14)
    }
  }
})
const woodTexture = () => canvasTexture(64, ctx => {
  ctx.fillStyle = '#5a3a22'
  ctx.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#ad7543' : '#9c673a'
    ctx.fillRect(i * 8 + 1, 0, 6, 64)
  }
})
const stoneTexture = () => canvasTexture(64, ctx => {
  ctx.fillStyle = '#c4bba9'
  ctx.fillRect(0, 0, 64, 64)
  for (let row = 0; row < 4; row++) {
    for (let i = -1; i < 3; i++) {
      const tone = 212 + ((row * 5 + i * 3 + 8) % 4) * 6
      ctx.fillStyle = `rgb(${tone}, ${tone - 6}, ${tone - 18})`
      ctx.fillRect(i * 28 + (row % 2) * 14 + 1, row * 16 + 1, 26, 14)
    }
  }
})

export function createBuildingScene(container: HTMLElement, options: Options) {
  let disposed = false
  let needsRender = true
  let roomStatuses: ReadonlyMap<string, ModelRoomStatus> = new Map()
  const labelTextures = new Map<string, THREE.CanvasTexture>()
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate = false // the scene is static: shadows are redrawn only when parts show or hide
  container.prepend(renderer.domElement)
  const compass = createModelCompass(container, options.t('home.scene.compass'))
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 600)
  const controls = new OrbitControls(camera, renderer.domElement)
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, enableZoom: false, minPolarAngle: 0.45, maxPolarAngle: 1.42, rotateSpeed: 0.55 })
  scene.add(new THREE.HemisphereLight('#fff8ec', '#bfb293', 1.9))
  const sun = new THREE.DirectionalLight('#fff0d8', 2.1)
  sun.position.set(34, 52, 44)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 46, bottom: -46, near: 10, far: 180 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.04
  scene.add(sun)

  const disposables: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(item: T) => { disposables.push(item); return item }
  const lambert = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => keep(new THREE.MeshLambertMaterial({ color, ...extra }))
  const M = {
    body: lambert('#efe5d0'), trim: lambert('#f8f3e8'), corridor: lambert('#ddd5c0'), green: lambert('#1d4a40'),
    brick: lambert('#ffffff', { map: keep(brickTexture()) }), wood: lambert('#ffffff', { map: keep(woodTexture()) }), stone: lambert('#ffffff', { map: keep(stoneTexture()) }),
    lobby: lambert('#e6c58c', { emissive: '#8a6428', emissiveIntensity: 0.45 }), recess: lambert('#86765f'),
    sidewalk: lambert('#ddd6c8'), road: lambert('#6e706b'), lane: lambert('#8e8e88'), paint: lambert('#f4efe2'), trunk: lambert('#7a5a3e'), pot: lambert('#d4cab6'),
    ddStone: lambert('#858784', { map: keep(stoneTexture()) }), charcoal: lambert('#262d2c'),
    oak: lambert('#a26940'), oakDark: lambert('#614432'), fabric: lambert('#eee7d8'), sage: lambert('#879573'),
    steel: lambert('#9b9e9b'), paleTile: lambert('#c4bdad'), safetyRed: lambert('#b74431'),
    terra: lambert('#ad6f52'), terraLight: lambert('#c28d68'), railGold: lambert('#a48869'),
    exitGreen: lambert('#557b42'),
    leaf: lambert('#5f8045', { flatShading: true }),
    contextWall: [lambert('#aaa188'), lambert('#b0a58c'), lambert('#a69e88')],
    contextRoof: lambert('#b7ac92'), contextGlass: lambert('#657269'),
    neighborWall: [lambert('#c6c1b1'), lambert('#b9b8aa'), lambert('#d4c7af')], neighborGlass: lambert('#748782'),
    garageFloor: lambert('#9b9b91'), garageWall: lambert('#c8c2b3'), garagePaint: lambert('#f4ead1'), ramp: lambert('#747a73'),
  }
  const shadowCatcher = new THREE.Mesh(keep(new THREE.PlaneGeometry(400, 400)), keep(new THREE.ShadowMaterial({ opacity: 0.16 })))
  shadowCatcher.rotation.x = -Math.PI / 2
  shadowCatcher.position.y = -0.31
  shadowCatcher.receiveShadow = true
  scene.add(shadowCatcher)

  // Box with UVs in metres / tile size, so textures keep their real scale on any box.
  function boxGeometry(w: number, h: number, d: number, tile?: readonly [number, number]) {
    const geometry = keep(new THREE.BoxGeometry(w, h, d))
    if (tile) {
      const uv = geometry.attributes.uv
      for (let i = 0; i < uv.count; i++) {
        const face = Math.floor(i / 4) // +x, -x, +y, -y, +z, -z
        uv.setXY(i, uv.getX(i) * (face < 2 ? d : w) / tile[0], uv.getY(i) * (face === 2 || face === 3 ? d : h) / tile[1])
      }
    }
    return geometry
  }
  const balusterGeometry = keep(new THREE.BoxGeometry(0.035, 1, 0.035)).translate(0, 0.5, 0)
  const potGeometry = keep(new THREE.BoxGeometry(0.42, 0.42, 0.42)).translate(0, 0.21, 0)
  const leafGeometry = keep(new THREE.IcosahedronGeometry(1, 0))
  const at = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, turn = 0) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), new THREE.Vector3(sx, sy, sz))

  // Words painted on the ground; redrawn once the page font has loaded.
  function textTexture(text: string, color: string) {
    const key = color + ':' + text
    const existing = labelTextures.get(key)
    if (existing) return existing
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 160
    const ctx = canvas.getContext('2d')!
    const texture = keep(new THREE.CanvasTexture(canvas))
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    const draw = () => {
      if (disposed) return
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = color
      ctx.font = '600 92px Manrope, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4)
      texture.needsUpdate = true
      needsRender = true
    }
    draw()
    labelTextures.set(key, texture)
    document.fonts?.load('600 92px Manrope').then(draw, () => {})
    return texture
  }

  // Street around an opened building: main road in front, lanes on the other three sides, trees, side names on the ground.
  function buildStreet(W: number, rowHouse: boolean) {
    const street = new THREE.Group()
    const neighbors: THREE.Group[] = []
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, castShadow = false) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.castShadow = castShadow
      mesh.receiveShadow = true
      mesh.raycast = () => {}
      street.add(mesh)
      return mesh
    }
    const edgeZ = FRONT + BALCONY + 5 // front edge of the building's own sidewalk
    const roadZ = edgeZ + 5 // centre of the 10 m main road
    const sideX = W / 2 + 4
    const backZ = -FRONT - 2
    const lane = 4
    const long = 170
    add(boxGeometry(long, 0.1, 10), M.road, 0, -0.25, roadZ)
    add(boxGeometry(long, 0.3, 3.5), M.sidewalk, 0, -0.15, roadZ + 6.75)
    for (let x = -long / 2 + 3; x < long / 2; x += 6) if (Math.abs(x) > 3) add(boxGeometry(3, 0.02, 0.16), M.paint, x, -0.19, roadZ)
    for (const side of [-1, 1]) add(boxGeometry(long, 0.02, 0.12), M.paint, 0, -0.19, roadZ + side * 4.5)
    for (let k = 0; k < 8; k++) add(boxGeometry(3.2, 0.02, 0.5), M.paint, 0, -0.18, roadZ - 3.5 + k)
    if (!rowHouse) {
      for (const side of [-1, 1]) add(boxGeometry(lane, 0.1, edgeZ - backZ + lane), M.lane, side * (sideX + lane / 2), -0.25, (edgeZ + backZ - lane) / 2)
      add(boxGeometry(2 * (sideX + lane), 0.1, lane), M.lane, 0, -0.25, backZ - lane / 2)
    } else {
      add(boxGeometry(W + 11.5, 0.22, 5), M.sidewalk, -.6, -.11, edgeZ - 2.5)
    }
    const trunk = boxGeometry(0.3, 2.2, 0.3)
    const tree = (x: number, z: number) => {
      add(trunk, M.trunk, x, 1.1, z, true)
      add(leafGeometry, M.leaf, x, 3.2, z, true).scale.set(1.6, 1.4, 1.6)
    }
    for (const x of [-W / 2 - 2.5, W / 2 + 2.5]) tree(x, edgeZ - 1.2)
    for (let x = -40; x <= 40; x += 10) tree(x, roadZ + 6.6)
    const windowGeometry = boxGeometry(1.15, 1.45, 0.08)
    const sites = rowHouse ? [] : [
      [-W / 2 - 20, -5, 11, 13, 11], [W / 2 + 20, -3, 12, 16, 10],
      [-17, -FRONT - 22, 10, 12, 9], [1, -FRONT - 22, 13, 18, 10],
      [W / 2 + 18, roadZ + 18, 12, 15, 10],
    ]
    sites.forEach(([x, z, w, h, d], index) => {
      const neighbor = new THREE.Group()
      neighbor.position.set(x, 0, z)
      const wall = new THREE.Mesh(boxGeometry(w, h, d), M.neighborWall[index % M.neighborWall.length])
      wall.position.y = h / 2
      wall.receiveShadow = true
      wall.raycast = () => {}
      neighbor.add(wall)
      const matrices: THREE.Matrix4[] = []
      for (let y = 2.4; y < h - 1; y += FLOOR_H) {
        for (let bx = -w / 2 + 1.5; bx < w / 2 - 0.5; bx += 2.6) {
          matrices.push(at(bx, y, d / 2 + 0.05), at(bx, y, -d / 2 - 0.05))
        }
        for (let bz = -d / 2 + 1.6; bz < d / 2 - 0.5; bz += 2.7) {
          matrices.push(at(w / 2 + 0.05, y, bz, 1, 1, 1, Math.PI / 2), at(-w / 2 - 0.05, y, bz, 1, 1, 1, Math.PI / 2))
        }
      }
      const windows = new THREE.InstancedMesh(windowGeometry, M.neighborGlass, matrices.length)
      matrices.forEach((matrix, i) => windows.setMatrixAt(i, matrix))
      windows.raycast = () => {}
      neighbor.add(windows)
      street.add(neighbor)
      neighbors.push(neighbor)
    })
    const label = (text: string, width: number, x: number, y: number, z: number, turn: number, color: string) => {
      const holder = new THREE.Group()
      holder.position.set(x, y, z)
      holder.rotation.y = turn
      const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(width, width * 160 / 1024)), keep(new THREE.MeshBasicMaterial({ map: textTexture(text, color), transparent: true, depthWrite: false })))
      mesh.rotation.x = -Math.PI / 2
      holder.add(mesh)
      street.add(holder)
    }
    const ink = 'rgba(21, 61, 54, 0.92)'
    const white = 'rgba(250, 247, 240, 0.95)'
    label(options.t('home.scene.front'), 11, 0, 0.02, FRONT + BALCONY + 2.6, 0, ink)
    label(options.t('home.scene.back'), 9, 0, 0.02, backZ + 1, Math.PI, ink)
    if (!rowHouse) label(options.t('home.scene.left'), 10, -W / 2 - 2, 0.02, 0, -Math.PI / 2, ink)
    if (!rowHouse) label(options.t('home.scene.right'), 10, W / 2 + 2, 0.02, 0, Math.PI / 2, ink)
    label(options.t('home.scene.street'), 13, -14, -0.18, roadZ - 2.3, 0, white)
    if (!rowHouse) label(options.t('home.scene.lane'), 5, -sideX - lane / 2, -0.18, -1, -Math.PI / 2, white)
    if (!rowHouse) label(options.t('home.scene.lane'), 5, sideX + lane / 2, -0.18, -1, Math.PI / 2, white)
    return { street, neighbors }
  }

  const rooms = new Map<string, RoomPart>()
  const buildings = new Map<string, BuildingPart>()

  function build(building: SceneBuilding, offsetX: number) {
    const group = new THREE.Group()
    group.position.x = offsetX
    const cut: THREE.Object3D[] = []
    const { cols, floors, style } = building
    const W = cols * BAY
    const langHa = style === 'lang-ha'
    const duyTan = style === 'duy-tan'
    const hoangMai = style === 'hoang-mai'
    const twoWings = duyTan || hoangMai
    group.scale.x = 1.14
    const rearJoin = .52
    const cgRear = -7.25
    const cgDepth = FRONT-cgRear
    const cgCenter = (FRONT+cgRear)/2
    const cgDivider = -1.15
    const cgHall = 2.88
    const cgRoomWidth = (W-cgHall)/2
    const cgCoreFace = -4.42
    const rearDepth = 4.85
    const rearEdge = rearJoin - rearDepth
    const coreW = 3.10
    const wingW = (W - coreW) / 2
    const wingX = (coreW + wingW) / 2
    const towerX = -W / 2 - 0.61
    const outer = FRONT + 0.14
    const top = floors * FLOOR_H
    const roof = floors + 1
    const bayX = (i: number) => -W / 2 + BAY * (i + 0.5)
    const edge = (i: number, inset: number) => Math.min(W / 2 - inset, Math.max(-W / 2 + inset, -W / 2 + i * BAY))
    const put = <T extends THREE.Object3D>(object: T, x: number, y: number, z: number, info: Info) => {
      object.position.set(x, y, z)
      Object.assign(object.userData, info)
      object.castShadow = object.receiveShadow = true
      if (info.noPick) object.raycast = () => {}
      group.add(object)
      cut.push(object)
      return object
    }
    const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, info: Info, tile?: readonly [number, number]) =>
      put(new THREE.Mesh(boxGeometry(w, h, d, tile), material), x, y, z, info)
    const balusters = new Map<number, THREE.Matrix4[]>()
    const pots = new Map<number, THREE.Matrix4[]>()
    const leaves = new Map<number, THREE.Matrix4[]>()
    const push = (map: Map<number, THREE.Matrix4[]>, floor: number, matrix: THREE.Matrix4) => map.set(floor, [...(map.get(floor) ?? []), matrix])
    const railing = (floor: number, x0: number, x1: number, y: number, z: number) => {
      for (let x = x0; x <= x1; x += 0.12) push(balusters, floor, at(x, y, z))
      box(x1 - x0 + 0.06, 0.06, 0.07, M.green, (x0 + x1) / 2, y + 1.03, z, { floor, noPick: true })
      box(x1 - x0 + 0.06, 0.05, 0.05, M.green, (x0 + x1) / 2, y + 0.1, z, { floor, noPick: true })
    }
    const railingAlongZ = (floor: number, x: number, z0: number, z1: number, y: number) => {
      for (let z = z0; z <= z1; z += 0.12) push(balusters, floor, at(x, y, z))
      box(0.07, 0.06, z1 - z0 + 0.06, M.green, x, y + 1.03, (z0 + z1) / 2, { floor, noPick: true })
    }
    const plant = (floor: number, x: number, y: number, z: number, size = 1, hanging = false) => {
      push(pots, floor, at(x, y, z, size, size, size))
      const s = size * 0.42
      push(leaves, floor, at(x, y + 0.42 * size + s * 0.6, z, s, s * 1.15, s, x))
      push(leaves, floor, at(x - s * 0.5, y + 0.42 * size + s * 0.35, z + s * 0.2, s * 0.7, s * 0.8, s * 0.7, z))
      push(leaves, floor, at(x + s * 0.55, y + 0.42 * size + s * 0.45, z - s * 0.1, s * 0.75, s * 0.9, s * 0.75, x + z))
      if (hanging) push(leaves, floor, at(x + 0.1, y - 0.25, z + 0.35, s * 0.5, s * 1.5, s * 0.45, 1))
    }

    const landing = (floor: number, base: number) => {
      const plan = { floor, plan: true }
      box(1.45, .12, 3.95, M.garageFloor, towerX, base + .05, 0.25, plan)
      box(1.24, .91, 1.03, M.ddStone, towerX, base + .56, 1.48, plan)
      box(1.22, .95, .13, M.oakDark, towerX, base + .55, .90, plan)
      for (let k = 0; k < 12; k++) box(.045, .92, .04, M.oak, towerX - .54 + k * .098, base + .55, .82, plan)
      for (const dx of [-.17,.17]) box(.33, .75, .045, M.steel, towerX + dx, base + .52, .79, plan)
      box(.09,.19,.045,M.charcoal,towerX+.48,base+.58,.79,plan)
      for (let k = 0; k < 9; k++) {
        const z = -.15 - k * .24
        const height = .10 + k * .095
        box(1.14, height, .25, M.ddStone, towerX, base + height / 2, z, plan)
        box(1.16, .035, .25, M.oak, towerX, base + height, z, plan)
        box(.034, .41, .034, M.charcoal, towerX + .53, base + height + .20, z, plan)
      }
      const rail = box(.05,.047,2.34,M.charcoal,towerX+.53,base+.93,-1.13,plan)
      rail.rotation.x = Math.atan2(.76,1.92)
    }

    const planLabel = (floor:number,text:string,x:number,y:number,z:number,width:number) => {
      const label = new THREE.Mesh(keep(new THREE.PlaneGeometry(width,.51)),
        keep(new THREE.MeshBasicMaterial({map:textTexture(text,'#203727'),transparent:true,depthWrite:false})))
      label.rotation.x=-Math.PI/2
      put(label,x,y,z,{floor,plan:true,noPick:true})
      label.castShadow=false
      label.receiveShadow=false
      label.renderOrder=3
    }
    const pathArrow=(floor:number,x:number,y:number,z:number,dx:number,dz:number,length:number)=>{
      const info={floor,plan:true,noPick:true}
      const arrow=box(.075,.014,length,M.exitGreen,x,y,z,info)
      arrow.rotation.y=Math.atan2(dx,dz)
      const tip=new THREE.Mesh(keep(new THREE.ConeGeometry(.12,.24,3)),M.exitGreen)
      tip.rotation.x=Math.PI/2
      tip.rotation.z=-Math.atan2(dx,dz)
      put(tip,x+dx*length/2,y+.018,z+dz*length/2,info)
    }
    function cauGiayCore(
      base:number,
      add:(w:number,h:number,d:number,material:THREE.Material,x:number,y:number,z:number)=>unknown,
    ){
      const stairX=-.54
      const liftX=.75
      const stairEnd=-6.91
      const stepLength=.217
      add(1.55,.20,2.47,M.ddStone,stairX,base+.11,cgCoreFace-1.24)
      add(1.53,.40,.39,M.oak,stairX,base+.20,stairEnd)
      for(const [flight,x] of [[0,-.93],[1,-.17]]) {
        for(let i=0;i<9;i++){
          const delta=flight===0?i:8-i
          const h=.13+delta*.045+flight*.42
          const z=cgCoreFace-.21-i*stepLength
          add(.72,h,.22,M.ddStone,x,base+h/2,z)
          add(.72,.027,.22,M.oak,x,base+h,z)
          add(.028,.29,.028,M.charcoal,x+.32,base+h+.145,z)
        }
      }
      add(.10,.36,2.73,M.oakDark,-1.37,base+.19,-5.84)
      add(.10,.36,2.73,M.oakDark,.25,base+.19,-5.84)
      add(1.08,.69,1.62,M.ddStone,liftX,base+.37,cgCoreFace-.87)
      for(const dx of [-.20,.20])add(.39,.61,.055,M.steel,liftX+dx,base+.35,cgCoreFace-.041)
      add(.07,.15,.047,M.charcoal,1.28,base+.28,cgCoreFace-.036)
      add(1.02,.27,.23,M.garageWall,liftX,base+.14,-6.87)
    }
    function cauGiayCommons(floor:number,base:number){
      const plan={floor,plan:true}
      const add=(w:number,h:number,d:number,m:THREE.Material,x:number,y:number,z:number)=>box(w,h,d,m,x,y,z,plan)
      const ground=floor===1
      add(ground?W-cgRoomWidth:cgHall,.08,cgDepth,ground?M.terra:M.paleTile,ground?cgRoomWidth/2:0,base+.041,cgCenter)
      cauGiayCore(base+.08,add)
      planLabel(floor,options.t('home.scene.lift'),.75,base+.14,-3.80,1.22)
      planLabel(floor,options.t('home.scene.stairs'),-.69,base+.14,-3.80,1.22)
      add(ground?W-cgRoomWidth:cgHall,.32,.12,M.oakDark,ground?cgRoomWidth/2:0,base+.24,cgRear)
      if(ground){
        add(.13,.36,8.90,M.oakDark,1.37,base+.26,.43)
        add(.13,.36,cgDepth,M.oakDark,W/2-.07,base+.26,cgCenter)
        add(2.15,.033,9.75,M.ramp,2.49,base+.092,-.035)
        pathArrow(floor,2.49,base+.13,2.55,0,-1,1.52)
        planLabel(floor,options.t('home.scene.ramp'),2.48,base+.14,1.25,1.78)
        planLabel(floor,options.t('home.scene.entry'),-.86,base+.15,3.71,1.39)
        pathArrow(floor,-.92,base+.137,2.71,.24,-.97,1.09)
      }else{
        add(cgHall,.32,.11,M.oakDark,0,base+.23,FRONT)
        planLabel(floor,options.t('home.scene.corridor'),0,base+.14,1.72,1.65)
        pathArrow(floor,0,base+.136,.37,0,-1,1.19)
      }
      pathArrow(floor,-.12,base+.136,-2.89,-.23,-.97,.75)
    }

    function arch(w:number,h:number,rise:number) {
      const curve = new THREE.Shape()
      const spring = h - rise
      curve.moveTo(-w/2,0)
      curve.lineTo(w/2,0)
      curve.lineTo(w/2,spring)
      curve.quadraticCurveTo(w/2,h,w*.10,h)
      curve.lineTo(-w*.10,h)
      curve.quadraticCurveTo(-w/2,h,-w/2,spring)
      curve.closePath()
      return curve
    }
    function archOpening(w:number,h:number,rise:number,x:number,y:number,z:number,info:Info,
      surround:THREE.Material, inside:THREE.Material, mullions=true) {
      const mesh = (shape:THREE.Shape,material:THREE.Material,dx:number,dy:number,dz:number) =>
        put(new THREE.Mesh(keep(new THREE.ShapeGeometry(shape,14)),material),x+dx,y+dy,z+dz,info)
      mesh(arch(w,h,rise),surround,0,0,0)
      mesh(arch(w-.16,h-.15,rise*.93),inside,0,.055,.025)
      if(mullions){
        box(.048,h-.27,.074,M.paleTile,x,y+(h-.27)/2+.065,z+.062,info)
        box(w-.17,.045,.067,M.paleTile,x,y+h-rise*.79,z+.062,info)
      }
    }
    function curvedBalcony(floor:number,base:number) {
      const x=-1.80,z=FRONT-.21
      const info={floor,ceilingOf:floor}
      const slab=new THREE.Shape()
      slab.moveTo(-2.10,0)
      slab.lineTo(2.10,0)
      slab.lineTo(2.10,-.70)
      slab.quadraticCurveTo(2.1,-1.16,1.57,-1.16)
      slab.lineTo(-2.10,-1.16)
      slab.closePath()
      const geometry=keep(new THREE.ExtrudeGeometry(slab,{depth:.25,bevelEnabled:false,curveSegments:12}))
      const mesh=put(new THREE.Mesh(geometry,M.trim),x,base+.016,z,info)
      mesh.rotation.x=-Math.PI/2
      box(3.64,.36,.095,M.trim,x-.25,base+.42,z+1.15,info)
      const curve=new THREE.CatmullRomCurve3([
        new THREE.Vector3(x+1.49,base+.43,z+1.15),
        new THREE.Vector3(x+1.92,base+.43,z+1.00),
        new THREE.Vector3(x+2.10,base+.43,z+.69)
      ])
      const handrail=keep(new THREE.TubeGeometry(curve,13,.055,6,false))
      put(new THREE.Mesh(handrail,M.trim),0,0,0,info)
      box(3.63,.052,.060,M.railGold,x-.25,base+1.11,z+1.15,info)
      for(let i=0;i<10;i++) box(.028,.53,.032,M.railGold,x-1.98+i*.39,base+.85,z+1.15,info)
      for(let i=0;i<7;i++) plant(floor,x-1.84+i*.43,base+.42,z+.92,.73,true)
    }

    function brickScreen(floor:number,x:number,base:number,z:number,width:number,height:number) {
      const facade={floor,ceilingOf:floor}
      box(width,height,.078,M.oakDark,x,base+height/2,z-.021,facade)
      const rows=Math.round(height/.26)
      for(let r=0;r<=rows;r++) box(width,.042,.052,M.terra,x,base+r*height/rows,z+.034,facade)
      for(let c=0;c<=4;c++) box(.048,height,.058,M.terraLight,x-width/2+c*width/4,base+height/2,z+.034,facade)
    }
    function straightBalcony(floor:number,base:number,x:number,width:number,wide:boolean) {
      const face=FRONT+(wide?.86:.59)
      const info={floor,ceilingOf:floor}
      box(width,.19,wide?1.19:.80,M.ddStone,x,base+.10,face-.36,info)
      box(width,.45,.23,M.terra,x,base+.32,face,info)
      for(let i=0;i<Math.floor(width/.32);i++) box(.020,.44,.019,M.terraLight,x-width/2+.16+i*.32,base+.32,face+.118,info)
      box(width,.039,.075,M.charcoal,x,base+.88,face-.08,info)
      for(let i=0;i<Math.floor(width/.22);i++) box(.028,.49,.032,M.charcoal,x-width/2+.11+i*.22,base+.66,face-.09,info)
      for(let i=0;i<Math.floor(width/.52);i++) plant(floor,x-width/2+.30+i*.52,base+.45,face-.26,.49+(i%3)*.09,true)
    }
    // Coordinates trace the supplied typical-floor drawing, with its front at +Z.
    const maiScale = W / (1166 - 176)
    const maiX = (px:number) => (px - 671) * maiScale
    const maiZ = (px:number) => FRONT + (px - 654) * maiScale
    function maiPlan(floor:number,base:number,room?:SceneRoom) {
      const info:Info={floor,plan:true,roomId:room?.id}
      const rect=(x1:number,z1:number,x2:number,z2:number,y:number,h:number,material:THREE.Material)=>
        box((x2-x1)*maiScale,h,(z2-z1)*maiScale,material,maiX((x1+x2)/2),base+y+h/2,maiZ((z1+z2)/2),info)
      const wall=(x1:number,z1:number,x2:number,z2:number)=>rect(x1,z1,x2,z2,.075,.30,M.oakDark)
      const glass=(x1:number,z1:number,x2:number,z2:number)=>rect(x1,z1,x2,z2,.076,.155,M.neighborGlass)
      const label=(text:string,x:number,z:number,w:number,y=.12)=>planLabel(floor,text,maiX(x),base+y,maiZ(z),w)
      const door=(x:number,z:number,r:number,angle:number)=>{
        const pivot=box(r*maiScale,.12,.026,M.oak,maiX(x)+Math.cos(angle)*r*maiScale/2,base+.15,maiZ(z)+Math.sin(angle)*r*maiScale/2,info)
        pivot.rotation.y=-angle
        const points=Array.from({length:13},(_,i)=>{
          const theta=angle+Math.PI*i/24
          return new THREE.Vector3(maiX(x+Math.cos(theta)*r),base+.087,maiZ(z+Math.sin(theta)*r))
        })
        const line=put(new THREE.Line(keep(new THREE.BufferGeometry().setFromPoints(points)),keep(new THREE.LineBasicMaterial({color:'#806b54'}))),0,0,0,{floor,plan:true,noPick:true})
        line.castShadow=false
      }
      const bed=(x1:number,z1:number,x2:number,z2:number,right:boolean)=>{
        rect(x1,z1,x2,z2,.075,.19,M.oak)
        rect(x1+5,z1+4,x2-5,z2-4,.265,.09,M.fabric)
        const edge=right?x2-9:x1+9
        const pillowX=right?edge-32:edge
        const pillowLength=(z2-z1-27)/2
        for(const z of [z1+9,z2-9-pillowLength])rect(pillowX,z,pillowX+32,z+pillowLength,.36,.045,M.trim)
        if(right) rect(x1+4,z1+6,x1+40,z2-6,.355,.019,M.sage)
        else rect(x2-40,z1+6,x2-4,z2-6,.355,.019,M.sage)
      }
      const kitchen=(x1:number,z1:number,x2:number,z2:number)=>{
        rect(x1,z1,x2,z2,.08,.29,M.oak)
        rect(x1,z1,x2,z2,.37,.024,M.paleTile)
        if(z2-z1>x2-x1){
          rect(x1+6,z1+14,x2-6,z1+51,.394,.016,M.charcoal)
          rect(x1+6,z2-49,x2-6,z2-10,.394,.016,M.steel)
        }else{
          rect(x1+9,z1+7,x1+47,z2-7,.394,.016,M.steel)
          rect(x2-47,z1+7,x2-9,z2-7,.394,.016,M.charcoal)
        }
      }
      const bath=(x1:number,z1:number,x2:number,z2:number)=>{
        rect(x1,z1,x2,z2,.076,.014,M.paleTile)
        glass(x1+6,z1+58,x2-6,z1+61)
        rect(x1+13,z1+12,x1+32,z1+33,.091,.065,M.steel)
        rect(x1+7,z2-46,x1+45,z2-19,.091,.18,M.fabric)
      }
      if(!room){
        rect(480,137,881,620,0,.07,M.paleTile)
        for(const span of [[480,523],[562,636],[723,881]])wall(span[0],136,span[1],152)
        glass(523,137,562,152)
        // The former service niche opens onto the passage to the rear pair.
        wall(587,151,602,285)
        wall(724,151,743,287)
        wall(480,280,540,291)
        wall(600,280,666,291)
        wall(743,280,774,292)
        wall(838,280,881,292)
        door(588,284,48,-Math.PI/2)
        pathArrow(floor,maiX(683),base+.128,maiZ(213),0,-1,.62)
        bath(485,153,587,278)
        kitchen(608,160,632,249)
        rect(744,149,870,276,.077,.39,M.ddStone)
        rect(752,160,859,266,.47,.027,M.steel)
        rect(780,275,833,285,.078,.28,M.steel)
        label(options.t('home.scene.lift'),806,220,.89,.50)
        wall(634,400,882,415)
        wall(480,600,510,617)
        wall(565,600,608,617)
        glass(608,602,838,614)
        wall(838,600,876,617)
        door(511,604,54,-Math.PI/2)
        for(let i=0;i<9;i++){
          const x=652+i*16
          const height=.038*(i+1)
          rect(x,416,x+16,480,.08,height,M.oak)
          rect(x,540,x+16,602,.08,.38+(.34-height),M.oak)
        }
        rect(800,416,873,601,.08,.36,M.oak)
        wall(652,480,799,487)
        wall(652,534,799,542)
        label(options.t('home.scene.staircase'),729,513,1.20)
        label(options.t('home.scene.corridor'),680,351,1.28)
        label(options.t('home.scene.lobby'),556,512,.62)
        pathArrow(floor,maiX(518),base+.128,maiZ(344),-1,0,.42)
        pathArrow(floor,maiX(843),base+.128,maiZ(344),1,0,.42)
        return
      }
      if(room.col===0){
        wall(176,136,191,653)
        wall(185,136,240,152)
        glass(240,136,438,151)
        wall(438,136,481,152)
        wall(466,145,482,313)
        wall(466,373,482,653)
        wall(185,640,307,654)
        wall(392,640,480,654)
        door(391,643,80,-Math.PI/2)
        door(471,314,59,Math.PI)
        bed(202,193,374,348,false)
        rect(419,177,465,290,.078,.43,M.oak)
        wall(187,420,293,431)
        wall(283,424,294,564)
        wall(190,621,288,633)
        door(289,621,54,Math.PI)
        bath(194,431,282,619)
        kitchen(419,406,465,597)
        rect(419,599,465,640,.079,.27,M.oak)
      }else{
        wall(1150,137,1166,654)
        wall(875,137,914,152)
        glass(914,136,1112,151)
        wall(1112,136,1164,152)
        wall(871,145,884,316)
        wall(871,376,884,654)
        wall(944,641,1166,654)
        door(883,643,59,-Math.PI/2)
        door(877,315,60,0)
        bed(980,187,1135,309,true)
        rect(887,156,934,344,.078,.44,M.oak)
        rect(886,348,928,467,.078,.26,M.oak)
        rect(933,392,950,431,.078,.17,M.sage)
        wall(1030,313,1150,324)
        wall(1030,315,1041,411)
        wall(1030,464,1150,476)
        door(1035,464,53,-Math.PI/2)
        bath(1041,324,1148,460)
        rect(1081,478,1134,528,.079,.36,M.steel)
        kitchen(1077,531,1139,640)
      }
    }
    function addRearPlan(floor:number,base:number,room?:SceneRoom,fill?:THREE.Material) {
      const info:Info={floor,plan:true,roomId:room?.id}
      const z=rearEdge+rearDepth/2
      const hallDepth=hoangMai?2.10:rearDepth
      const hallEnd=rearJoin-hallDepth
      const splitDepth=rearDepth-hallDepth
      if(!room){
        box(coreW,.085,hallDepth,M.paleTile,0,base+.042,rearJoin-hallDepth/2,info)
        if(hoangMai) box(.13,.30,splitDepth,M.oakDark,0,base+.23,rearEdge+splitDepth/2,info)
        const end=hoangMai?1.74:-1.58
        box(1.08,.086,end-rearJoin+.55,M.paleTile,0,base+.043,(end+rearJoin-.55)/2,info)
        for(const side of [-1,1]){
          box(.11,.27,.74,M.oakDark,side*.54,base+.22,rearJoin-.25,info)
        }
        box(coreW,.25,.13,M.oakDark,0,base+.20,rearEdge,info)
        planLabel(floor,options.t('home.scene.corridor'),0,base+.12,rearJoin-1.02,1.44)
        return
      }
      const side=room.col===0?-1:1
      const cx=side*wingX
      const put=(w:number,h:number,d:number,m:THREE.Material,x:number,y:number,z:number)=>box(w,h,d,m,cx+x,base+y,z,info)
      put(.13,.30,rearDepth,M.oakDark,side*(wingW/2-.065),.23,z)
      if(hoangMai && fill){
        const center=side*coreW/4
        const localX=center-cx
        box(coreW/2,.080,splitDepth,fill,center,base+.042,rearEdge+splitDepth/2,info)
        box(coreW/2,.30,.12,M.oakDark,center,base+.23,hallEnd,info)
        put(.13,.30,1.28,M.oakDark,-side*wingW/2,.23,rearJoin-.64)
        put(.08,.19,.73,M.oak,-side*(wingW/2-.42),.17,hallEnd+.12)
        put(.52,.37,1.06,M.oak,localX-side*.37,.265,rearEdge+1.07)
        put(.54,.045,1.08,M.paleTile,localX-side*.37,.47,rearEdge+1.07)
        put(.39,.23,.42,M.sage,localX+side*.21,.19,rearEdge+1.07)
        put(.42,.46,.57,M.oak,localX-side*.39,.31,hallEnd-.45)
        planLabel(floor,options.t('home.scene.room', {code: room.id.slice(-3)}),center,base+.14,rearEdge+1.86,.83)
      } else {
        put(.13,.30,1.87,M.oakDark,-side*wingW/2,.23,rearJoin-4.0)
        put(.13,.30,1.61,M.oakDark,-side*wingW/2,.23,rearJoin-.8)
        put(.08,.19,.72,M.oak,-side*(wingW/2-.40),.17,rearJoin-2.17)
      }
      put(wingW,.30,.11,M.oakDark,0,.23,rearJoin-.055)
      for(const x of [-.99,.99])put(.67,.29,.13,M.oakDark,x,.23,rearEdge)
      put(1.56,.16,.13,M.neighborGlass,0,.16,rearEdge)
      put(1.78,.22,1.15,M.oak,0,.18,rearEdge+.93)
      put(1.74,.11,1.12,M.fabric,0,.34,rearEdge+.93)
      put(.71,.035,1.08,M.sage,side*.45,.409,rearEdge+.93)
      for(const d of [-.27,.27])put(.38,.047,.48,M.trim,-side*.58,.415,rearEdge+.93+d)
      put(.61,.34,1.64,M.oak,-side*.84,.25,rearJoin-1.02)
      put(.63,.032,1.64,M.paleTile,-side*.84,.435,rearJoin-1.02)
      put(.36,.018,.43,M.charcoal,-side*.84,.46,rearJoin-1.39)
      put(.36,.018,.36,M.steel,-side*.84,.46,rearJoin-.66)
      put(.92,.028,1.23,M.paleTile,side*.77,.10,rearJoin-.70)
      put(.093,.28,1.18,M.oakDark,side*.31,.23,rearJoin-.72)
      put(.78,.25,.10,M.oakDark,side*.86,.23,rearJoin-1.34)
      put(.37,.19,.39,M.fabric,side*.92,.18,rearJoin-.35)
      put(.32,.20,.30,M.fabric,side*.94,.20,rearJoin-1.03)
      put(.53,.33,.72,M.oak,side*.87,.24,rearJoin-2.02)
      if(!hoangMai) planLabel(floor,options.t('home.scene.room', {code: room.id.slice(-3)}),cx,base+.135,rearJoin-2.76,.75)
    }
    function maiCore(floor:number,base:number) {
      const info={floor,plan:true}
      const liftX=.91
      box(1.10,.92,1.55,M.ddStone,liftX,base+.51,-3.40,info)
      box(1.12,.85,.13,M.oakDark,liftX,base+.49,-2.58,info)
      for(const dx of [-.17,.17]) box(.32,.71,.065,M.steel,liftX+dx,base+.47,-2.49,info)
      box(.06,.19,.056,M.charcoal,liftX+.47,base+.54,-2.50,info)
      box(1.59,.48,.13,M.trim,-.63,base+.32,-2.64,info)
      box(.09,.51,1.08,M.trim,-.36,base+.34,-3.43,info)
      box(.43,.29,.44,M.fabric,-1.15,base+.24,-3.54,info)
      box(.50,.36,.63,M.oak,-.07,base+.29,-3.63,info)
      box(.34,.026,.35,M.steel,-.07,base+.49,-3.62,info)
      box(coreW,.096,7.10,M.paleTile,0,base+.063,-.95,info)
      box(2.97,.09,2.40,M.paleTile,0,base+.060,2.62,info)
      for(const [flight,z0] of [[0,.74],[1,2.22]]) {
        for(let i=0;i<8;i++){
          const x=flight===0?-.60+i*.23:1.01-i*.23
          const y=.052*(i+1)+flight*.41
          box(.245,y,.62,M.ddStone,x,base+.09+y/2,z0,info)
          box(.245,.033,.64,M.oak,x,base+.105+y,z0,info)
          box(.029,.29,.03,M.charcoal,x,base+.25+y,z0+(flight===0?.30:-.30),info)
        }
        const rail=box(1.62,.038,.04,M.oak,.20,base+.58+flight*.41,z0+(flight===0?.30:-.30),info)
        rail.rotation.z=(flight===0?1:-1)*Math.atan2(.36,1.6)
      }
      box(.43,.41,2.14,M.oak,1.22,base+.29,1.50,info)
      planLabel(floor,options.t('home.scene.lift'),.88,base+.15,-1.79,1.54)
      planLabel(floor,options.t('home.scene.stairs'),.31,base+.15,3.10,1.56)
      pathArrow(floor,-.75,base+.149,-1.00,1,0,.81)
      pathArrow(floor,.86,base+.149,-1.00,-1,0,.81)
      pathArrow(floor,-.74,base+.149,.15,0,1,1.00)
      if(floor===1) pathArrow(1,-.88,.149,3.25,0,1,1.15)
    }

    // Site: sidewalk all round; a strip of road in the overview, the full street once the building is opened
    const site = box(W + 8, 0.3, DEPTH + BALCONY + 7, M.sidewalk, 0, -0.15, (BALCONY + 3) / 2, { floor: 0, noPick: true })
    const overview = new THREE.Group()
    const strip = new THREE.Mesh(boxGeometry(W + 8, 0.1, 5), M.road)
    strip.position.set(0, -0.26, FRONT + BALCONY + 7.5)
    strip.receiveShadow = true
    overview.add(strip)
    const rowHouse = langHa || twoWings
    const { street, neighbors } = buildStreet(W, rowHouse)
    const attached = new THREE.Group()
    if (rowHouse) {
      const sideHouses = [
        { edge: langHa ? towerX - .73 : -W / 2, side: -1, width: 4.35, levels: Math.max(2, floors - 2) },
        { edge: W / 2 + (langHa ? .095 : 0), side: 1, width: 4.58, levels: Math.max(2, floors - 3) }
      ]
      function addContextHouse(parent: THREE.Group, edge: number, side: number, width: number, levels: number, index: number, outer: boolean) {
        const x = edge + side * width / 2
        const z = -.22
        const depth = DEPTH + .12
        const height = levels * FLOOR_H
        const add = (w:number,h:number,d:number,mat:THREE.Material,mx:number,my:number,mz:number,body=false) => {
          const item = new THREE.Mesh(boxGeometry(w,h,d),mat)
          item.position.set(mx,my,mz)
          item.castShadow=body
          item.receiveShadow=true
          item.raycast=()=>{}
          parent.add(item)
        }
        add(width,height,depth,M.contextWall[index],x,height/2,z,true)
        add(width,.16,depth,M.contextRoof,x,height+.08,z)
        add(width,.12,4.02,M.sidewalk,x,-.062,z+depth/2+2)
        for (const face of [1,-1]) {
          for (let row=0;row<levels;row++) {
            const y=1.30+row*FLOOR_H
            for (const offset of [-.29,0,.29]) {
              add(.53,1.04,.045,M.contextGlass,x+offset*width,y,z+face*(depth/2+.022))
            }
            if(!outer) continue
            if(face!==side) continue
            for (const offset of [-.32,-.105,.105,.32]) {
              add(.045,1.04,.52,M.contextGlass,x+side*(width/2+.022),y,z+offset*depth)
            }
          }
        }
      }
      for (const [index,house] of sideHouses.entries()) {
        addContextHouse(attached,house.edge,house.side,house.width,house.levels,index,false)
        addContextHouse(street,house.edge+house.side*house.width,house.side,4.34,Math.max(2,house.levels-1),2,true)
      }
    }
    street.visible = false
    group.add(overview, street, attached)

    // Shell on every floor: side walls; slabs (slab k = ceiling of floor k, reaching the balcony line)
    for (let floor = 1; floor <= floors; floor++) {
      const mid = (floor - 0.5) * FLOOR_H
      box(WALL, FLOOR_H, DEPTH, M.body, -W / 2 + WALL / 2, mid, 0, langHa || twoWings ? { floor, ceilingOf: floor } : { floor })
      box(WALL, FLOOR_H, DEPTH, M.body, W / 2 - WALL / 2, mid, 0, langHa || twoWings ? { floor, ceilingOf: floor } : { floor })
      if(twoWings){
        const shell={floor,ceilingOf:floor}
        if(duyTan){
          const base=(floor-1)*FLOOR_H
          box(W,.27,cgDepth,M.trim,0,floor*FLOOR_H,cgCenter,shell)
          box(W,FLOOR_H-.15,.16,M.trim,0,mid,cgRear,shell)
          for(const side of [-1,1])box(.14,FLOOR_H-.15,cgDepth,M.trim,side*(W/2-.07),mid,cgCenter,shell)
          if(floor>1){
            box(4.38,FLOOR_H-.17,.22,M.terraLight,-1.94,mid,FRONT-.26,shell,TILE.brick)
            box(4.02,FLOOR_H-.17,.25,M.trim,2.19,mid,FRONT,shell)
            curvedBalcony(floor,base)
          }
          cauGiayCommons(floor,base)
          continue
        }
        const y=(floor-1)*FLOOR_H
        for(const side of [-1,1]) {
          box(wingW,.28,DEPTH,M.trim,side*wingX,floor*FLOOR_H,0,shell)
          box(WALL,.75,DEPTH,M.trim,side*(W/2-.08),mid,0,shell)
        }
        box(coreW,.28,6.51,M.trim,0,floor*FLOOR_H,-1.70,shell)
        box(W,.19,1.55,M.trim,0,floor*FLOOR_H,FRONT-.55,shell)
        if(floor>1){
          for(const side of [-1,1]) {
            box(.79,3.06,.16,M.ddStone,side*(W/2-.41),mid,FRONT-.05,shell)
            brickScreen(floor,side*(W/2-.40),y+.22,FRONT+.11,.58,2.57)
            box(.94,3.06,.18,M.trim,side*.47,mid,FRONT-.02,shell)
          }
          if(floor===2) straightBalcony(floor,y,0,W-.49,true)
          else for(const side of [-1,1]) straightBalcony(floor,y,side*1.92,2.30,false)
          box(W,FLOOR_H-.16,.19,M.trim,0,mid,rearEdge,shell)
          maiPlan(floor,y)
          addRearPlan(floor,y)
          box(W,.28,rearDepth,M.trim,0,floor*FLOOR_H,rearEdge+rearDepth/2,shell)
          for(const side of [-1,1]) box(.13,FLOOR_H-.15,rearDepth,M.trim,side*W/2,mid,rearEdge+rearDepth/2,shell)
        }
        continue
      }
      if (langHa) {
        const cutShell = { floor, ceilingOf: floor }
        box(.19, FLOOR_H, DEPTH, M.ddStone, towerX - .63, mid, 0, cutShell)
        box(1.39, .32, DEPTH, M.ddStone, towerX - .04, floor * FLOOR_H, 0, cutShell)
        box(1.13, FLOOR_H - .34, .13, M.charcoal, towerX, mid, outer, cutShell)
        if (floor > 1) {
          box(.91, FLOOR_H - .57, .08, M.neighborGlass, towerX, mid, outer + .082, cutShell)
          box(.045, FLOOR_H - .52, .065, M.charcoal, towerX + .08, mid, outer + .14, cutShell)
          for (let k=0;k<5;k++) box(.03,.78,.033,M.charcoal,towerX-.35+k*.15,mid-.33,outer+.14,cutShell)
          const levelY=(floor-1)*FLOOR_H
          landing(floor,levelY)
          planLabel(floor,options.t('home.scene.stairs'),towerX,levelY+.17,-2.37,1.55)
          planLabel(floor,options.t('home.scene.lift'),towerX,levelY+.17,2.24,1.75)
          pathArrow(floor,-.45,levelY+.165,0,-1,0,2.0)
          pathArrow(floor,-3.05,levelY+.165,0,-1,0,1.45)
          pathArrow(floor,towerX,levelY+.165,-.17,0,-1,.78)
        }
        box(W + .19, .31, DEPTH + .40, M.trim, 0, floor * FLOOR_H, .125, cutShell)
        continue
      }
      const reach = FRONT + BALCONY
      box(W + 0.3, 0.3, DEPTH + BALCONY + 0.1, M.trim, 0, floor * FLOOR_H, (reach - FRONT - 0.1) / 2, { floor, ceilingOf: floor })
      if (style === 'wood' && floor < floors) box(W + 0.3, 0.42, 0.2, M.trim, 0, floor * FLOOR_H, reach, { floor, ceilingOf: floor })
    }

    // Floor 1: lobby, one design per facade style
    const groundMid = FLOOR_H / 2
    if(!duyTan) box(W, FLOOR_H, WALL, M.body, 0, groundMid, -FRONT + WALL / 2, { floor: 1, ceilingOf: hoangMai ? 1 : undefined })
    if(hoangMai){
      const front={floor:1,ceilingOf:1}
      const y=1.67,z=FRONT+.105
      box(W,.24,.67,M.ddStone,0,3.14,z,front)
      box(4.76,2.78,.16,M.charcoal,-1.13,y,z,front)
      box(4.62,2.61,.086,M.neighborGlass,-1.13,y,z+.106,front)
      for(const x of [-3.04,-2.30,-1.55,-.79,-.01,.78]) box(.057,2.68,.077,M.charcoal,x,y,z+.166,front)
      box(4.62,.05,.054,M.charcoal,-1.13,2.14,z+.177,front)
      box(2.15,2.80,.15,M.charcoal,2.68,y,z-.027,front)
      for(let k=0;k<12;k++) box(.053,2.65,.078,M.oakDark,1.68+k*.174,y,z+.073,front)
      for(const x of [-3.87,1.51,3.88]) box(.26,3.04,.25,M.ddStone,x,y,z+.005,front)
      brickScreen(1,-3.79,.22,z+.27,.43,2.42)
      brickScreen(1,3.91,.22,z+.27,.41,2.42)
      box(2.08,.31,.35,M.terra,-2.68,.17,z+.34,front)
      for(let n=0;n<4;n++) plant(1,-3.47+n*.48,.25,z+.24,.69)
      maiCore(1,0)
    }
    if(duyTan){
      const street={floor:1,ceilingOf:1}
      box(W,FLOOR_H-.12,.34,M.trim,0,groundMid,FRONT-.05,street)
      archOpening(2.48,2.83,.49,-.95,.04,FRONT+.136,street,M.terra,M.neighborGlass)
      archOpening(2.08,2.89,.94,2.44,.0,FRONT+.143,street,M.terra,M.charcoal,false)
      for(let i=0;i<8;i++) box(.030,1.91,.058,M.charcoal,1.64+i*.216,1.00,FRONT+.21,street)
      for(const cell of [-3.17,.86,3.80]){
        const width=cell===-3.17?1.48:.68
        archOpening(width,2.68,.62,cell,.12,FRONT+.155,street,M.terra,M.oakDark,false)
        for(let i=0;i<5;i++) box(width-.09,.043,.057,M.terraLight,cell,.41+i*.39,FRONT+.20,street)
        for(let i=0;i<(width>1?7:3);i++) box(.053,1.82,.062,M.terraLight,cell-width/2+.11+i*.198,1.20,FRONT+.215,street)
      }
    }
    if (langHa) {
      for (const x of [-W / 2 + .14, -.50, .29, W / 2 - .14]) box(.30,FLOOR_H,.31,M.ddStone,x,groundMid,outer,{floor:1})
      for (const x of [-W/2+.65,-.88]) box(.17,FLOOR_H-.18,.23,M.charcoal,x,groundMid,outer,{floor:1})
      box(2.87,FLOOR_H-.31,.12,M.neighborGlass,-2.24,groundMid,outer,{floor:1})
      for(const x of [-2.70,-1.67]) box(.07,FLOOR_H-.35,.08,M.charcoal,x,groundMid,outer+.10,{floor:1})
      box(3.34, FLOOR_H-.40,.19,M.charcoal,2.25,groundMid,outer-.07,{floor:1})
      for (const x of [1.15,3.35]) {
        for (let k=0;k<8;k++) box(.052,FLOOR_H-.38,.10,M.steel,x-.41+k*.115,groundMid,outer+.10,{floor:1})
      }
      landing(1,0)
      box(W,.10,DEPTH,M.garageFloor,0,.066,0,{floor:1,plan:true})
      planLabel(1,options.t('home.scene.groundParking'),1.15,.138,2.35,2.95)
      planLabel(1,options.t('home.scene.stairs'),towerX,.126,-2.40,1.55)
      planLabel(1,options.t('home.scene.lift'),towerX,.126,2.19,1.75)
      planLabel(1,options.t('home.scene.entry'),-1.99,.129,2.53,1.62)
      pathArrow(1,-1.99,.129,3.40,0,1,1.38)
      for(const dx of [-.215,.215]) box(.425,2.56,.08,M.steel,towerX+dx,1.39,outer+.10,{floor:1})
      box(.064,.23,.08,M.charcoal,towerX+.52,1.48,outer+.10,{floor:1})
    }
    if (style === 'brick') {
      box(BAY - 0.7, FLOOR_H * 0.82, 0.12, M.green, bayX(0), FLOOR_H * 0.41, FRONT - 0.25, { floor: 1 })
      for (let k = 0; k < 7; k++) box(0.05, FLOOR_H * 0.78, 0.04, M.lobby, bayX(0) - 1.35 + k * 0.45, FLOOR_H * 0.41, FRONT - 0.17, { floor: 1 })
      if (cols > 1) box((cols - 1) * BAY - 0.7, FLOOR_H - 0.3, 0.1, M.lobby, (bayX(1) + bayX(cols - 1)) / 2, groundMid, FRONT - 3, { floor: 1 })
      for (let i = 0; i <= cols; i++) {
        box(0.7, FLOOR_H, BALCONY + 0.4, M.brick, edge(i, 0.35), groundMid, FRONT + (BALCONY + 0.4) / 2 - 0.4, { floor: 1 }, TILE.brick)
        box(0.76, 0.55, BALCONY + 0.46, M.stone, edge(i, 0.38), 0.275, FRONT + (BALCONY + 0.4) / 2 - 0.4, { floor: 1 }, TILE.stone)
      }
    }
    if (style === 'fins') {
      const a = Math.min(BAY * 0.85, W * 0.33)
      const archTop = FLOOR_H * 0.86
      const r = 0.9
      const h = FLOOR_H - 0.15
      const shape = new THREE.Shape()
      shape.moveTo(-W / 2, 0)
      shape.lineTo(-a, 0)
      shape.lineTo(-a, archTop - r)
      shape.quadraticCurveTo(-a, archTop, -a + r, archTop)
      shape.lineTo(a - r, archTop)
      shape.quadraticCurveTo(a, archTop, a, archTop - r)
      shape.lineTo(a, 0)
      shape.lineTo(W / 2, 0)
      shape.lineTo(W / 2, h)
      shape.lineTo(-W / 2, h)
      shape.closePath()
      put(new THREE.Mesh(keep(new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false, curveSegments: 12 })), M.trim), 0, 0, FRONT - 0.4, { floor: 1 })
      box(a * 2, archTop, 0.1, M.lobby, 0, archTop / 2, FRONT - 3.2, { floor: 1 })
      for (const side of [-1, 1]) box(0.9, FLOOR_H * 0.8, 0.08, M.wood, side * (a + 0.8), FLOOR_H * 0.4, FRONT + 0.04, { floor: 1 }, TILE.wood)
    }
    if (style === 'wood') {
      for (const x of [-W / 2 + 0.45, -W / 2 + BAY, W / 2 - 0.45]) box(0.9, FLOOR_H, 0.5, M.stone, x, groundMid, FRONT - 0.05, { floor: 1 }, TILE.stone)
      box(BAY - 1, FLOOR_H - 0.4, 0.1, M.recess, bayX(0), groundMid, FRONT - 3.5, { floor: 1 })
      for (let i = 1; i < cols; i++) {
        box(BAY - 0.9, FLOOR_H, WALL, M.body, bayX(i), groundMid, FRONT - WALL / 2 - 0.02, { floor: 1 })
        if (i === cols - 1) {
          box(1.9, 2.8, 0.05, M.green, bayX(i), 1.4, FRONT + 0.01, { floor: 1 })
          box(1.7, 2.65, 0.06, M.lobby, bayX(i), 1.38, FRONT + 0.04, { floor: 1 })
          for (const side of [-1, 1]) box(0.6, 2.8, 0.08, M.wood, bayX(i) + side * 1.35, 1.4, FRONT + 0.04, { floor: 1 }, TILE.wood)
        }
      }
    }
    const entryX = duyTan ? 2.46 : langHa || hoangMai ? W / 2 - 1.95 : -W / 2 + 1.55
    box(2.8, 0.035, 2.4, M.ramp, entryX, 0.025, FRONT + BALCONY + 1.1, { floor: 1, noPick: true })
    const entrySign = put(new THREE.Mesh(keep(new THREE.PlaneGeometry(2.8, 0.55)), keep(new THREE.MeshBasicMaterial({ map: textTexture(options.t('home.scene.parking'), 'rgba(249, 241, 221, 1)'), transparent: true, depthWrite: false }))), entryX, 0.05, FRONT + BALCONY + 1.1, { floor: 1, noPick: true })
    entrySign.rotation.x = -Math.PI / 2

    // The basement is exposed only in its own cutaway view. The ramp meets the front edge of the site.
    const garage = new THREE.Group()
    const garageBox = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(boxGeometry(w, h, d), material)
      mesh.position.set(x, y, z)
      mesh.receiveShadow = true
      mesh.raycast = () => {}
      garage.add(mesh)
      return mesh
    }
    const garageDepth=duyTan?cgDepth:DEPTH
    const garageCenter=duyTan?cgCenter:0
    const garageRear=duyTan?cgRear:-FRONT
    garageBox(W,.18,garageDepth,M.garageFloor,0,-3.35,garageCenter)
    garageBox(W,duyTan?.85:3.2,WALL,M.garageWall,0,duyTan?-2.91:-1.65,garageRear+WALL/2)
    for(const side of [-1,1])garageBox(WALL,.85,garageDepth,M.garageWall,side*(W/2-WALL/2),-2.91,garageCenter)
    if(duyTan){
      cauGiayCore(-3.25,garageBox)
      garageBox(2.15,.026,.049,M.garagePaint,-1.65,-3.246,-5.98)
      garageBox(.049,.026,6.60,M.garagePaint,-.49,-3.246,-2.45)
    }
    for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) garageBox(0.6, 0.85, 0.6, M.garageWall, x, -2.91, FRONT - 0.3)
    const ramp = new THREE.Group()
    ramp.position.set(entryX, -1.58, duyTan ? -.50 : 2.6)
    ramp.rotation.x = -Math.atan2(3.15, 11.4)
    for (const [x, w, h, y, material] of [[0, 2.7, 0.16, 0, M.ramp], [-1.3, 0.12, 0.4, 0.25, M.garageWall], [1.3, 0.12, 0.4, 0.25, M.garageWall]] as const) {
      const mesh = new THREE.Mesh(boxGeometry(w, h, 11.4), material)
      mesh.position.set(x, y, 0)
      mesh.raycast = () => {}
      ramp.add(mesh)
    }
    garage.add(ramp)
    const wheelGeometry = keep(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10))
    if (langHa) {
      const parking = { floor: 1, plan: true, noPick: true }
      const x = W / 2 - 1.12
      for (let bay = 0; bay < 4; bay++) {
        const z = -3.48 + bay * 1.28
        box(2.03, .026, .045, M.garagePaint, x - .15, .13, z - .57, parking)
        box(1.25, .25, .48, bay % 2 === 0 ? M.green : M.lobby, x - .12, .59, z, parking)
        box(.52, .12, .44, M.recess, x - .23, .77, z, parking)
        box(.08, .06, .65, M.recess, x + .51, .87, z, parking)
        for (const offset of [-.53, .53]) {
          const wheel = new THREE.Mesh(wheelGeometry, M.recess)
          wheel.rotation.x = Math.PI / 2
          put(wheel, x - .12 + offset, .36, z, parking)
        }
      }
    }
    if (langHa || twoWings) {
      for(let groove=0;groove<33;groove++) {
        const tread = new THREE.Mesh(boxGeometry(2.55,.014,.027),M.charcoal)
        tread.position.set(0,.087,-5.28+groove*.325)
        tread.raycast = () => {}
        ramp.add(tread)
      }
      for(const center of [-.88,.88]) {
        const z=duyTan?FRONT+.15:FRONT+2.75
        garageBox(.91,.06,.06,M.charcoal,entryX+center,1.51,z)
        for(let k=0;k<8;k++) garageBox(.036,1.45,.067,M.charcoal,entryX+center-.40+k*.113,.76,z)
      }
      for(const x of [-3,-1,1,3]) garageBox(.93,.075,.035,M.fabric,x,-.60,-FRONT+WALL+.05)
      garageBox(.42,.63,.14,M.safetyRed,-1.03,-1.73,-FRONT+WALL+.08)
      garageBox(.27,.43,.04,M.charcoal,-1.03,-1.73,-FRONT+WALL+.16)
      if(!duyTan){
      const liftX=-W/2+.66
      garageBox(1.22,2.40,.20,M.oakDark,liftX,-2.01,-FRONT+.45)
      for(let k=0;k<12;k++) garageBox(.052,2.37,.05,M.oak,liftX-.56+k*.103,-2.01,-FRONT+.57)
      for(const dx of [-.23,.23]) garageBox(.45,2.06,.09,M.steel,liftX+dx,-2.12,-FRONT+.63)
      }
    }
    const parkedX = langHa || twoWings ? -W / 6 : W / 6
    for (let i = 0; i < 4; i++) {
      const z = -3.2 + i * 1.85
      garageBox(2.5, 0.025, 0.05, M.garagePaint, parkedX, -3.24, z - 0.85)
      garageBox(0.55, 0.28, 1.2, i % 2 ? M.green : M.lobby, parkedX, -2.79, z)
      garageBox(0.48, 0.12, 0.52, M.recess, parkedX, -2.58, z - 0.12)
      garageBox(0.85, 0.06, 0.08, M.recess, parkedX, -2.45, z + 0.55)
      for (const wheelZ of [-0.5, 0.5]) {
        const wheel = new THREE.Mesh(wheelGeometry, M.recess)
        wheel.rotation.z = Math.PI / 2
        wheel.position.set(parkedX, -3.01, z + wheelZ)
        wheel.raycast = () => {}
        garage.add(wheel)
      }
    }
    const garageSign = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.6, 0.72)), keep(new THREE.MeshBasicMaterial({ map: textTexture(options.t('home.scene.garage'), 'rgba(249, 241, 221, 1)'), transparent: true, depthWrite: false })))
    garageSign.position.set(W/2-2.5,duyTan?-2.16:-1.15,garageRear+WALL+.04)
    garageSign.raycast = () => {}
    garage.add(garageSign)
    garage.visible = false
    group.add(garage)

    // Floors 2+: corridor, then each room with its own wall, glass and windows; the facade style on top
    for (let floor = 2; floor <= floors; floor++) {
      const base = (floor - 1) * FLOOR_H
      const mid = base + FLOOR_H / 2
      if(twoWings) continue
      if (!langHa) box(W - 2 * WALL, FLOOR_H - 0.3, CORRIDOR, M.corridor, 0, mid, 0, { floor })
      if (langHa) {
        box(W,.034,DEPTH,M.paleTile,0,base+.028,0,{floor,plan:true})
        box(W, .08, CORRIDOR, M.paleTile, 0, base + .09, 0, { floor, plan:true })
        continue
      }
      for (let i = 0; i < cols; i++) {
        const left = -W / 2 + i * BAY
        railing(floor, left + 0.45, left + BAY - 0.45, base + 0.15, FRONT + BALCONY - 0.1)
        if (style === 'wood') plant(floor, left + 0.75, base + 0.15, FRONT + BALCONY - 0.45, 1.1, true)
        else if ((floor + i) % 2 === 0) plant(floor, left + 0.8, base + 0.15, FRONT + BALCONY - 0.45, 1)
      }
      if (style === 'brick') for (let i = 0; i <= cols; i++) box(0.7, FLOOR_H, BALCONY + 0.4, M.brick, edge(i, 0.35), mid, FRONT + (BALCONY + 0.4) / 2 - 0.4, { floor }, TILE.brick)
      if (style === 'fins') {
        for (const side of [-1, 1]) box(0.6, FLOOR_H, BALCONY + 0.3, M.trim, side * (W / 2 - 0.3), mid, FRONT + (BALCONY + 0.3) / 2 - 0.3, { floor })
        for (let i = 0; i <= cols; i++) {
          const x = edge(i, 0.95)
          for (let k = -2; k <= 2; k++) box(0.07, FLOOR_H - 0.3, 0.5, M.green, x + k * 0.15, mid, FRONT + 0.3, { floor })
        }
      }
      if (style === 'wood') for (let i = 0; i <= cols; i++) box(0.28, FLOOR_H, BALCONY + 0.2, M.trim, edge(i, 0.14), mid, FRONT + (BALCONY + 0.2) / 2 - 0.2, { floor })
    }
    for (const room of building.rooms) addRoom(room)

    // Roof: stair house, railings, planters
    if (langHa) {
      box(W, .11, DEPTH, M.paleTile, 0, top+.18, 0, { floor:roof })
      for(const sign of [-1,1]) {
        box(W+.18,.38,.16,M.trim,0,top+.33,sign*FRONT,{floor:roof})
        box(.16,.38,DEPTH,M.trim,sign*W/2,top+.33,0,{floor:roof})
      }
      box(1.28,.62,1.03,M.ddStone,-2.22,top+.48,-2.68,{floor:roof})
      for(const x of [1.1,1.75]) box(.54,.37,.49,M.steel,x,top+.41,-2.62,{floor:roof})
    }
    if(duyTan){
      const info={floor:roof}
      box(W,.12,cgDepth,M.paleTile,0,top+.18,cgCenter,info)
      for(const side of [-1,1])box(.15,.35,cgDepth,M.trim,side*W/2,top+.33,cgCenter,info)
      for(const z of [cgRear,FRONT])box(W,.35,.15,M.trim,0,top+.33,z,info)
      box(cgHall,.79,2.34,M.trim,0,top+.53,-5.63,info)
    }
    if(hoangMai){
      const info={floor:roof}
      for(const side of [-1,1]){
        box(wingW,.15,DEPTH,M.paleTile,side*wingX,top+.18,0,info)
        box(.16,.42,DEPTH,M.trim,side*W/2,top+.39,0,info)
      }
      box(W,.42,.16,M.trim,0,top+.39,FRONT,info)
      box(W,.42,.16,M.trim,0,top+.39,-FRONT,info)
      box(1.37,.74,1.35,M.trim,.62,top+.52,-3.15,info)
      box(W,.12,rearDepth,M.paleTile,0,top+.18,rearEdge+rearDepth/2,info)
      box(W,.33,.15,M.trim,0,top+.30,rearEdge,info)
    }
    if (!langHa && !twoWings) {
    box(BAY * 0.8, 2.6, CORRIDOR + 2, M.body, W / 2 - BAY * 0.45, top + 1.45, -FRONT + (CORRIDOR + 2) / 2 + 0.3, { floor: roof })
    railing(roof, -W / 2 + 0.1, W / 2 - 0.1, top + 0.15, FRONT + BALCONY - 0.1)
    for (const side of [-1, 1]) railingAlongZ(roof, side * (W / 2 - 0.1), -FRONT + 0.2, FRONT + BALCONY - 0.15, top + 0.15)
    if (style !== 'fins') for (let x = -W / 2 + 0.8; x < W / 2 - 0.6; x += 1.1) plant(roof, x, top + 0.15, FRONT + BALCONY - 0.55, 1.2)

    }

    for (const [map, geometry, material] of [[balusters, balusterGeometry, M.green], [pots, potGeometry, M.pot], [leaves, leafGeometry, M.leaf]] as const) {
      for (const [floor, matrices] of map) {
        const mesh = new THREE.InstancedMesh(geometry, material, matrices.length)
        matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
        put(mesh, 0, 0, 0, { floor, noPick: true, ceilingOf: twoWings ? floor : undefined })
      }
    }

    function addRoom(room: SceneRoom) {
      const { floor, row, col } = room
      const x = bayX(col)
      const base = (floor - 1) * FLOOR_H
      const mid = base + FLOOR_H / 2
      const info = { floor, roomId: room.id }
      const glass = lambert(GLASS.unavailable.color)
      const fill = lambert(INTERIOR)
      if(duyTan){
        const left=col===0, side=left?-1:1, front=row===0
        const centerX=side*(cgHall+cgRoomWidth)/2
        const entrance=front?.01:-2.37
        const minZ=front?cgDivider:cgRear
        const maxZ=front?FRONT:cgDivider
        const depth=maxZ-minZ
        const centerZ=(minZ+maxZ)/2
        const edge=front?maxZ:minZ
        const inward=front?-1:1
        const partition=centerX-side*cgRoomWidth/2
        const plan={...info,plan:true}
        const facade={...info,ceilingOf:floor}
        const fit=(w:number,h:number,d:number,m:THREE.Material,offset:number,y:number,z:number)=>box(w,h,d,m,centerX+side*offset,base+y,z,plan)
        const plank=(z1:number,z2:number)=>box(.13,.34,z2-z1,M.oakDark,partition,base+.24,(z1+z2)/2,plan)
        const volume=box(cgRoomWidth,.078,depth,fill,centerX,base+.041,centerZ,info)
        fit(.13,.34,depth,M.oakDark,cgRoomWidth/2-.065,.24,centerZ)
        if(front)fit(cgRoomWidth,.34,.13,M.oakDark,0,.24,cgDivider)
        plank(minZ,entrance-.42)
        plank(entrance+.42,maxZ)
        fit(.60,.19,.042,M.oak,-cgRoomWidth/2+.30,.171,entrance+.39)
        fit(cgRoomWidth,.18,.13,M.neighborGlass,0,.17,edge)
        for(const offset of [-1.10,1.10])fit(.52,.32,.13,M.oakDark,offset,.23,edge)

        const bedZ=edge+inward*1.21
        fit(1.23,.23,1.87,M.oak,.53,.20,bedZ)
        fit(1.19,.11,1.83,M.fabric,.53,.37,bedZ)
        fit(1.14,.044,.88,M.sage,.53,.449,bedZ+inward*.44)
        for(const offset of [.29,.77])fit(.40,.05,.34,M.trim,offset,.452,bedZ-inward*.59)
        fit(.50,.38,.94,M.oak,-.97,.275,edge+inward*.75)
        fit(.37,.21,.40,M.sage,-.48,.184,edge+inward*.75)

        const serviceZ=cgDivider+(front?1:-1)*.64
        fit(.99,.018,1.27,M.paleTile,.82,.090,serviceZ)
        fit(.093,.32,1.24,M.oakDark,.28,.24,serviceZ)
        fit(.29,.25,.11,M.oakDark,.49,.19,serviceZ+(front?.60:-.60))
        fit(.34,.18,.40,M.fabric,.95,.174,serviceZ+(front?-.34:.34))
        fit(.36,.13,.37,M.steel,1.02,.154,serviceZ+(front?.29:-.29))
        const kitchenZ=entrance+(front?1.25:-1.35)
        fit(.57,.34,1.12,M.oak,-1.01,.25,kitchenZ)
        fit(.59,.027,1.14,M.paleTile,-1.01,.433,kitchenZ)
        fit(.36,.018,.29,M.charcoal,-1.01,.46,kitchenZ-.27)
        fit(.36,.018,.28,M.steel,-1.01,.46,kitchenZ+.27)
        planLabel(floor,options.t('home.scene.room', {code: room.id.slice(-3)}),centerX+side*.50,base+.135,edge+inward*2.66,.80)
        if(front && floor===1){
          archOpening(1.45,1.79,.33,-3.17,base+.68,FRONT+.224,facade,M.terra,glass)
        }else if(front){
          for(const [px,width] of (left?[[-2.94,1.37],[-1.12,1.37]]:[[1.54,.98],[2.82,.98]]))
            archOpening(width,left?1.95:1.73,left?.42:.60,px,base+(left?.66:.90),FRONT+(left?-.118:.144),facade,M.paleTile,glass)
        }else{
          box(1.98,1.84,.08,M.charcoal,centerX,base+1.8,cgRear-.104,facade)
          box(1.81,1.68,.07,glass,centerX,base+1.8,cgRear-.165,facade)
        }
        rooms.set(room.id,{volume,glass,fill,room,buildingId:building.id})
        return
      }
      if(hoangMai){
        if(row===1){
          const x=col===0?-wingX:wingX
          const glass=lambert(GLASS.unavailable.color)
          const fill=lambert(INTERIOR)
          const volume=box(wingW-.04,.068,rearDepth-.05,fill,x,base+.040,rearEdge+rearDepth/2,info)
          const facade={...info,ceilingOf:floor}
          box(1.98,1.84,.083,M.charcoal,x,base+1.80,rearEdge-.124,facade)
          box(1.82,1.70,.066,glass,x,base+1.80,rearEdge-.185,facade)
          addRearPlan(floor,base,room,fill)
          rooms.set(room.id,{ volume,glass,fill,room,buildingId:building.id })
          return
        }
        const left=col===0
        const cx=left?-wingX:wingX
        const plan={...info,plan:true}
        const facade={...info,ceilingOf:floor}
        const traced = hoangMai && floor > 1
        const volume=traced
          ? box((left?290:270)*maiScale,.073,493*maiScale,fill,maiX(left?326:1018),base+.039,maiZ(396),info)
          : box(wingW-.10,.08,DEPTH-.08,fill,cx,base+.09,0,info)
        if(hoangMai && floor===1){
          const fit=(w:number,h:number,d:number,m:THREE.Material,dx:number,y:number,z:number)=>box(w,h,d,m,cx+dx,y,z,plan)
          fit(.11,.59,9.8,M.trim,-1.25,.39,0)
          fit(.11,.59,9.8,M.trim,1.25,.39,0)
          fit(wingW,.34,.13,M.neighborGlass,0,.25,FRONT)
          fit(wingW,.34,.13,M.neighborGlass,0,.25,-FRONT)
          fit(2.44,.19,3.88,M.oak,0,1.70,-2.89)
          fit(1.31,.22,1.92,M.oak,-.19,1.91,-3.58)
          fit(1.29,.152,1.88,M.fabric,-.19,2.09,-3.58)
          fit(1.27,.042,.75,M.sage,-.19,2.185,-3.17)
          for(const dx of [-.50,.12]) fit(.47,.06,.32,M.fabric,dx,2.19,-4.29)
          fit(.46,.74,1.10,M.green,.90,2.14,-4.17)
          fit(2.37,.050,.050,M.charcoal,0,2.34,-.95)
          for(let i=0;i<13;i++) fit(.024,.48,.032,M.charcoal,-1.15+i*.19,2.09,-.95)
          for(let i=0;i<12;i++){
            const y=.143*(i+1)
            fit(.73,y,.235,M.trim,.86,.09+y/2,1.69-i*.23)
            fit(.75,.042,.235,M.oak,.86,.1+y,1.69-i*.23)
            fit(.031,.44,.031,M.charcoal,.51,.30+y,1.69-i*.23)
          }
          const rail=fit(.055,.053,2.96,M.oak,.51,1.48,.42)
          rail.rotation.x=.55
          fit(.72,.29,1.76,M.fabric,-.78,.34,2.77)
          fit(.19,.42,1.76,M.fabric,-1.07,.59,2.77)
          fit(.75,.07,.75,M.oak,.06,.51,3.63)
          fit(.09,.39,.09,M.charcoal,.06,.29,3.63)
          fit(.62,.38,1.75,M.green,-.87,.31,-.39)
          fit(.64,.045,1.77,M.paleTile,-.87,.51,-.39)
          fit(.38,.031,.36,M.steel,-.87,.54,-.80)
          fit(.39,.031,.38,M.charcoal,-.87,.54,.17)
          planLabel(1,options.t('home.scene.loft'),cx,2.27,-2.47,1.55)
          rooms.set(room.id,{volume,glass,fill,room,buildingId:building.id})
          return
        }
        if(hoangMai){
          const px=left?-1.92:1.92
          const z=FRONT+(floor===2?-.03:.115)
          const width=floor===2?3.15:2.03
          box(width,2.28,.16,M.charcoal,px,base+1.67,z,facade)
          box(width-.16,2.12,.078,glass,px,base+1.67,z+.109,facade)
          box(.058,2.14,.071,M.charcoal,px,base+1.67,z+.163,facade)
        }
        maiPlan(floor,base,room)
        rooms.set(room.id,{volume,glass,fill,room,buildingId:building.id})
        return
      }
      if (langHa) {
        const sign = row === 0 ? 1 : -1
        const z = sign * (CORRIDOR / 2 + ROOM_D / 2)
        const plans = { ...info, plan: true }
        const volume = box(BAY - .12,.075,ROOM_D-.08,fill,x,base+.083,z,info)
        const facade = { ...info, ceilingOf: floor }
        const front = sign * outer
        const windowX = x - .36
        box(BAY, .24, .25, M.trim, x, base + .30, front, facade)
        box(BAY-.95, 2.66,.14,M.charcoal,windowX,mid+.04,front,facade)
        for (let pane=0;pane<3;pane++) {
          const px = windowX - 1.07 + pane*1.07
          box(1.012,2.50,.073,glass,px,mid+.04,front+sign*.09,facade)
          if (pane!==1) for(let fold=0;fold<5;fold++) {
            const dx=(pane===0?-1:1)*(.446-fold*.081)
            box(.047,2.47,.034,fold%2?M.paleTile:M.fabric,px+dx,mid+.04,front+sign*.135,facade)
          }
        }
        box(.73,2.82,.20,M.oakDark,x+1.67,mid,front,facade)
        for(let slat=0;slat<8;slat++) box(.046,2.82,.105,M.oak,x+1.35+slat*.093,mid,front+sign*.15,facade)
        if(row===0) {
          box(BAY-.92,.24,.40,M.ddStone,windowX,base+.47,front+.25,facade)
          for(let i=0;i<10;i++) {
            const canopy=new THREE.Mesh(leafGeometry,M.leaf)
            canopy.scale.set(.20+(i%3)*.035,.16+(i%2)*.085,.20)
            put(canopy,windowX-1.46+i*.31,base+.66+(i%2)*.07,front+.28,{ ...facade, noPick:true })
          }
        }

        const putFit = (w:number,h:number,d:number,m:THREE.Material,dx:number,y:number,atZ:number) =>
          box(w,h,d,m,x+dx,base+y,sign*atZ,plans)
        putFit(.12,.62,ROOM_D,M.trim,-BAY/2,.38,CORRIDOR/2+ROOM_D/2)
        if(col===cols-1) putFit(.12,.62,ROOM_D,M.trim,BAY/2,.38,CORRIDOR/2+ROOM_D/2)
        putFit(BAY,.33,.12,M.neighborGlass,0,.27,FRONT)
        putFit(1.62,.64,.12,M.trim,-1.29,.38,CORRIDOR/2)
        putFit(1.42,.64,.12,M.trim,1.38,.38,CORRIDOR/2)
        putFit(.07,.47,.86,M.oak,-.42,.30,1.07)
        putFit(1.34,.05,1.42,M.paleTile,-1.29,.15,1.52)
        putFit(.10,.64,1.42,M.trim,-.62,.38,1.52)
        putFit(.85,.64,.10,M.trim,-1.64,.38,2.20)
        putFit(.39,.27,.52,M.fabric,-1.63,.23,1.05)
        putFit(.41,.34,.36,M.fabric,-1.62,.26,1.82)
        putFit(1.72,.25,1.50,M.oak,-1.02,.24,3.71)
        putFit(1.70,.15,1.47,M.fabric,-1.02,.43,3.71)
        putFit(.73,.048,1.42,M.sage,-.55,.53,3.71)
        for(const p of [3.36,4.06]) putFit(.43,.066,.49,M.fabric,-1.61,.54,p)
        putFit(.61,.49,1.46,M.oak,1.67,.36,1.54)
        putFit(.63,.04,1.49,M.paleTile,1.67,.63,1.54)
        putFit(.43,.027,.44,M.charcoal,1.67,.658,1.28)
        putFit(.43,.028,.36,M.steel,1.67,.659,1.84)
        putFit(.62,.47,.77,M.oak,1.66,.35,2.92)
        putFit(.35,.24,.38,M.sage,1.10,.25,2.91)
        putFit(.65,.79,.85,M.oak,1.65,.51,4.33)
        rooms.set(room.id,{ volume, glass, fill, room, buildingId: building.id })
        return
      }
      const volume = box(BAY - 0.3, FLOOR_H - 0.32, ROOM_D - 0.1, fill, x, mid + 0.01, (row === 0 ? 1 : -1) * (CORRIDOR / 2 + ROOM_D / 2), info)
      const pane = (w: number, h: number, px: number, py: number, pz: number, alongZ = false) => {
        box(alongZ ? 0.04 : w + 0.16, h + 0.12, alongZ ? w + 0.16 : 0.04, M.green, px, py, pz, info)
        box(alongZ ? 0.06 : w, h, alongZ ? w : 0.06, glass, px + (alongZ ? Math.sign(px) * 0.02 : 0), py, pz + (alongZ ? 0 : Math.sign(pz) * 0.02), info)
      }
      if (row === 0) {
        box(BAY - 0.02, FLOOR_H - 0.3, WALL, M.body, x, mid, FRONT - WALL / 2, info)
        const w = style === 'wood' ? BAY * 0.5 : BAY * 0.58
        const h = FLOOR_H * 0.74
        const gx = style === 'wood' ? x + BAY * 0.14 : x
        pane(w, h, gx, base + 0.15 + h / 2, FRONT + 0.01)
        box(0.05, h, 0.08, M.green, gx, base + 0.15 + h / 2, FRONT + 0.05, info)
        if (style === 'wood') box(BAY * 0.3, FLOOR_H - 0.4, 0.08, M.wood, x - BAY * 0.26, mid - 0.03, FRONT + 0.05, info, TILE.wood)
      } else {
        box(BAY - 0.02, FLOOR_H - 0.3, WALL, M.body, x, mid, -FRONT + WALL / 2, info)
        pane(1.5, 1.7, x, base + 1.85, -FRONT - 0.01)
      }
      const z = (row === 0 ? 1 : -1) * (CORRIDOR / 2 + ROOM_D * 0.55)
      if (col === 0) pane(0.8, 1.7, -W / 2 - 0.01, base + 1.85, z, true)
      if (col === cols - 1) pane(0.8, 1.7, W / 2 + 0.01, base + 1.85, z, true)
      rooms.set(room.id, { volume, glass, fill, room, buildingId: building.id })
    }

    const hitbox = new THREE.Mesh(keep(new THREE.BoxGeometry(W + 1, top + 3, DEPTH + BALCONY + 1+(duyTan?cgDepth-DEPTH:0))), keep(new THREE.MeshBasicMaterial({ visible: false })))
    hitbox.position.set(0, (top + 3) / 2, duyTan ? cgCenter : hoangMai ? (rearEdge+FRONT)/2 : BALCONY/2)
    hitbox.userData.buildingId = building.id
    group.add(hitbox)
    const outline = new THREE.LineSegments(keep(new THREE.EdgesGeometry(keep(new THREE.BoxGeometry(W + 0.9, top + 3.2, DEPTH + BALCONY + .9+(duyTan ? cgDepth-DEPTH : 0))))), keep(new THREE.LineBasicMaterial({ color: '#aa7d45', depthTest: false, transparent: true })))
    outline.position.copy(hitbox.position)
    outline.renderOrder = 10
    group.add(outline)
    scene.add(group)
    buildings.set(building.id, { group, hitbox, outline, overview, street, neighbors, site, garage, attached, width: W * group.scale.x, height: top, cut })
  }
  const buildingCount = options.buildings.length + (options.exteriors?.length ?? 0)
  const offsetX = (index: number) => (index - (buildingCount - 1) / 2) * SPACING
  options.buildings.forEach((building, index) => build(building, offsetX(index)))
  const overviewTargets = [...buildings.values()].map(part => part.hitbox)
  options.exteriors?.forEach(({ id, model }, index) => {
    // Each individual GLB includes its own neighborhood. Show only the building on the shared street.
    model.updateMatrixWorld(true)
    const bounds = new THREE.Box3()
    model.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return
      node.visible = !/^(Context_|Shared_porch|Shared porch)/.test(node.name)
      if (node.visible) bounds.expandByObject(node)
    })
    const center = bounds.getCenter(new THREE.Vector3())
    const size = bounds.getSize(new THREE.Vector3())
    model.position.set(offsetX(options.buildings.length + index) - center.x, -bounds.min.y, -center.z)
    const hitbox = new THREE.Mesh(keep(new THREE.BoxGeometry(size.x, size.y, size.z)), keep(new THREE.MeshBasicMaterial({ visible: false })))
    hitbox.position.copy(center).add(model.position)
    hitbox.userData.buildingId = id
    scene.add(model, hitbox)
    overviewTargets.push(hitbox)
  })
  const pins = createRoomPins(container, [...rooms.values()], options.t, options.onPickRoom)

  // X-ray marks: the room volume shows through the facade while hovered or selected
  function mark(fill: string, line: string, opacity: number) {
    const geometry = keep(new THREE.BoxGeometry(BAY - 0.2, FLOOR_H - 0.2, ROOM_D))
    const mesh = new THREE.Mesh(geometry, keep(new THREE.MeshBasicMaterial({ color: fill, transparent: true, opacity, depthTest: false, depthWrite: false })))
    const edges = new THREE.LineSegments(keep(new THREE.EdgesGeometry(geometry)), keep(new THREE.LineBasicMaterial({ color: line, depthTest: false, transparent: true })))
    mesh.add(edges)
    mesh.renderOrder = edges.renderOrder = 10
    mesh.visible = false
    scene.add(mesh)
    return mesh
  }
  const hoverMark = mark('#ffffff', '#4b5652', 0.08)
  const selectMark = mark('#ffffff', '#273c33', 0.12)

  let focusedId: string | null = null
  let floorFilter: number | null = null
  let selectedId: string | null = null
  let hoverRoomId: string | null = null
  let hoverBuildingId: string | null = null

  const position = new THREE.Vector3()
  function place(target: THREE.Mesh, id: string | null) {
    target.visible = !!id
    if (id) target.position.copy(rooms.get(id)!.volume.getWorldPosition(position))
  }
  const detailedPlan = (id:string|null) => (id==='DD01' || id==='CG03' || id==='HM02') && floorFilter!==null && floorFilter>0
  function paint(layoutChanged = false) {
    needsRender = true
    for (const { glass, fill, room, buildingId } of rooms.values()) {
      const state: RoomState = roomStatuses.get(room.id) ?? 'unavailable'
      glass.color.set(GLASS[state].color)
      glass.emissive.set(GLASS[state].emissive)
      glass.emissiveIntensity = GLASS[state].intensity
      fill.color.set(focusedId === buildingId && floorFilter === room.floor ? PLAN[state] : INTERIOR)
    }
    for (const [id, part] of buildings) {
      part.group.visible = focusedId === null || focusedId === id
      part.outline.visible = !focusedId && hoverBuildingId === id
      const isolated = focusedId === id && detailedPlan(id)
      part.street.visible = focusedId === id && !isolated
      part.overview.visible = focusedId !== id
      const basement = focusedId === id && floorFilter === 0
      part.garage.visible = basement
      part.attached.visible = !basement && !isolated
      const cutting = focusedId === id && floorFilter !== null
      for (const object of part.cut) {
        const { floor, ceilingOf, plan } = object.userData as Info
        object.visible = plan ? cutting && floor === floorFilter : !(isolated && floor !== floorFilter) && !(cutting && (floor > floorFilter! || (ceilingOf ?? 0) >= floorFilter!))
      }
      part.site.visible = !basement && !isolated
    }
    // A room cut away by the floor filter keeps no mark floating above the model
    const visible = (id: string | null) => id && rooms.get(id)!.volume.visible ? id : null
    const planWithoutOverlay = (focusedId === 'HM02' || focusedId === 'CG03') && floorFilter !== null && floorFilter >= 1
    place(hoverMark, !planWithoutOverlay && hoverRoomId !== selectedId ? visible(hoverRoomId) : null)
    place(selectMark, planWithoutOverlay ? null : visible(selectedId))
    if (layoutChanged) renderer.shadowMap.needsUpdate = true
  }

  // Camera moves: tweened over 900 ms, instant with reduced motion.
  let tween: { from: THREE.Vector3; to: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3; start: number } | null = null
  function moveCamera(target: THREE.Vector3, direction: THREE.Vector3, distance: number) {
    controls.minPolarAngle = (focusedId === 'HM02' || focusedId === 'CG03') && floorFilter !== null && (floorFilter > 1 || focusedId === 'CG03' && floorFilter===1) ? .014 : .45
    const to = target.clone().add(direction.clone().normalize().multiplyScalar(distance))
    if (options.reducedMotion()) {
      tween = null
      controls.enabled = true
      needsRender = true
      camera.position.copy(to)
      controls.target.copy(target)
      return
    }
    tween = { from: camera.position.clone(), to, fromTarget: controls.target.clone(), toTarget: target.clone(), start: performance.now() }
    controls.enabled = false
  }
  const fit = (width: number, height: number) => {
    const vertical = THREE.MathUtils.degToRad(camera.fov) / 2
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect)
    return Math.max(height / 2 / Math.tan(vertical), width / 2 / Math.tan(horizontal)) * 1.2
  }
  function frameView() {
    if (!focusedId) {
      const span = (buildingCount - 1) * SPACING + 18
      const tallest = Math.max(...[...buildings.values()].map(part => part.height))
      moveCamera(new THREE.Vector3(0, tallest * 0.42, 1), new THREE.Vector3(0.45, 0.32, 1), fit(span, tallest + 6) + 12)
      return
    }
    frameBuilding('front')
  }
  // Horizontal direction the camera looks from, per side of the building (front faces +z, left is -x seen from the street).
  const SIDES: Record<Side, [number, number]> = { front: [0.6, 1], right: [1, -0.45], back: [-0.6, -1], left: [-1, 0.45] }
  function frameBuilding(side: Side) {
    const part = buildings.get(focusedId!)!
    const [dx, dz] = SIDES[side]
    if (floorFilter === null) {
      moveCamera(new THREE.Vector3(part.group.position.x, part.height * 0.45, 1), new THREE.Vector3(dx, 0.36, dz), fit(part.width + 14, part.height + 8) + 12)
    } else if (floorFilter === 0) {
      moveCamera(new THREE.Vector3(part.group.position.x, -1.8, 0.5), new THREE.Vector3(dx * 0.45, 1.45, dz * 0.8), fit(part.width + 6, 11) * 1.05)
    } else if((focusedId==='HM02' || focusedId==='CG03') && (floorFilter>1 || focusedId==='CG03')) {
      const isMai=focusedId==='HM02'
      const planViews: Record<Side, [number, number]> = { front: [0, .03], back: [0, -.03], right: [.03, 0], left: [-.03, 0] }
      const [x, z] = planViews[side]
      moveCamera(new THREE.Vector3(part.group.position.x,(floorFilter-1)*FLOOR_H+.12,isMai?.30:-1.15),new THREE.Vector3(x,1,z),fit(part.width+.76,isMai?10.1:13.2)*.88)
    } else if(detailedPlan(focusedId)) {
      moveCamera(new THREE.Vector3(part.group.position.x-.30, (floorFilter-1)*FLOOR_H+.15, 0),new THREE.Vector3(dx*.28,1.7,dz*.53),fit(part.width+2.9,11.7)*.88)
    } else {
      moveCamera(new THREE.Vector3(part.group.position.x, (floorFilter - 0.5) * FLOOR_H, 0.5), new THREE.Vector3(dx * 0.7, 1.05, dz * 0.9), fit(part.width + 10, 18) + 10)
    }
  }
  function frameRoom(id: string) {
    if ((focusedId === 'HM02' || focusedId === 'CG03') && floorFilter !== null && (floorFilter > 1 || focusedId === 'CG03')) return
    const target = rooms.get(id)!.volume.getWorldPosition(new THREE.Vector3())
    const direction = camera.position.clone().sub(controls.target)
    if (floorFilter === null) direction.z = Math.sign(target.z || 1) * Math.abs(direction.z)
    moveCamera(target, direction, Math.max(id === 'HM02-101' ? 22 : detailedPlan(focusedId) ? 19 : 26, direction.length() * 0.8))
  }

  // Picking: nearest visible solid under the pointer (railings and plants let the ray through).
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  const shown = (object: THREE.Object3D | null): boolean => !object || (object.visible && shown(object.parent))
  function pick(event: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect()
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(pointer, camera)
    if (!focusedId) {
      const hit = raycaster.intersectObjects(overviewTargets, false)[0]
      return hit ? { kind: 'building' as const, id: hit.object.userData.buildingId as string } : null
    }
    const part = buildings.get(focusedId)!
    const hit = raycaster.intersectObjects(part.cut, false).find(item => item.object instanceof THREE.Mesh && shown(item.object))
    const room = hit && rooms.get(hit.object.userData.roomId as string)
    return room && (floorFilter === null || room.room.floor === floorFilter) ? { kind: 'room' as const, id: room.room.id } : null
  }
  function showTip(text: string | null, event?: PointerEvent) {
    const { tooltip } = options
    tooltip.classList.toggle('is-on', !!text)
    if (!text || !event) return
    const rect = container.getBoundingClientRect()
    tooltip.textContent = text
    tooltip.style.transform = `translate(${Math.min(event.clientX - rect.left + 14, rect.width - tooltip.offsetWidth - 8)}px, ${event.clientY - rect.top + 16}px)`
  }
  let down: { x: number; y: number } | null = null
  const onDown = (event: PointerEvent) => { down = { x: event.clientX, y: event.clientY } }
  const onMove = (event: PointerEvent) => {
    if (event.buttons || event.pointerType !== 'mouse') return
    const hit = pick(event)
    hoverRoomId = hit?.kind === 'room' ? hit.id : null
    hoverBuildingId = hit?.kind === 'building' ? hit.id : null
    renderer.domElement.style.cursor = hit ? 'pointer' : 'grab'
    showTip(hit ? options.label(hit.kind, hit.id) : null, event)
    paint()
  }
  const onUp = (event: PointerEvent) => {
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return
    down = null
    const hit = pick(event)
    if (hit) showTip(null)
    if (hit?.kind === 'building') options.onPickBuilding(hit.id)
    if (hit?.kind === 'room') options.onPickRoom(hit.id)
  }
  const onLeave = () => {
    hoverRoomId = hoverBuildingId = null
    showTip(null)
    paint()
  }
  const canvas = renderer.domElement
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointerleave', onLeave)

  const resize = () => {
    const { width, height } = container.getBoundingClientRect()
    if (!width || !height) return
    renderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    // Resizing clears the canvas. Draw before the browser paints, or the model blinks for one frame.
    renderer.render(scene, camera)
    needsRender = true
  }
  const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
  if (resizeObserver) resizeObserver.observe(container)
  else window.addEventListener('resize', resize)
  resize()
  // Render only while the stage is on screen (the browser already pauses hidden tabs).
  let onScreen = true
  const intersection = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting
  })
  intersection?.observe(container)
  const redraw = () => { needsRender = renderer.shadowMap.needsUpdate = true }
  canvas.addEventListener('webglcontextrestored', redraw)
  let frame = 0
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick)
    if (!onScreen) return
    if (tween) {
      needsRender = true
      const t = Math.min(1, (now - tween.start) / 900)
      camera.position.lerpVectors(tween.from, tween.to, easeInOut(t))
      controls.target.lerpVectors(tween.fromTarget, tween.toTarget, easeInOut(t))
      if (t === 1) { tween = null; controls.enabled = true }
    }
    const cameraChanged = controls.update()
    if (!needsRender && !cameraChanged) return
    needsRender = false
    if (focusedId) {
      const part = buildings.get(focusedId)!
      const dx = camera.position.x - part.group.position.x
      const dz = camera.position.z
      for (const neighbor of part.neighbors) neighbor.visible = floorFilter !== 0 && dx * neighbor.position.x + dz * neighbor.position.z < 0
    }
    compass.update(controls.getAzimuthalAngle())
    renderer.render(scene, camera)
    pins.update(camera, focusedId, floorFilter, selectedId, roomStatuses)
  }
  paint(true)
  frameView()
  frame = requestAnimationFrame(tick)

  return {
    setRoomStatuses(statuses: ReadonlyMap<string, ModelRoomStatus>) {
      roomStatuses = statuses
      paint()
    },
    resetView: frameView,
    focusBuilding(id: string | null) {
      if (id === focusedId) return
      focusedId = id
      floorFilter = selectedId = hoverRoomId = hoverBuildingId = null
      showTip(null)
      paint(true)
      frameView()
    },
    setFloor(floor: number | null) {
      if (floor === floorFilter) return
      floorFilter = floor
      paint(true)
      frameView()
    },
    selectRoom(id: string | null) {
      if (id === selectedId) return
      selectedId = id
      paint()
      if (id) frameRoom(id)
    },
    viewSide(side: Side) {
      if (focusedId) frameBuilding(side)
    },
    previewRoom(id: string | null) {
      hoverRoomId = id
      paint()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      resizeObserver?.disconnect()
      if (!resizeObserver) window.removeEventListener('resize', resize)
      intersection?.disconnect()
      canvas.removeEventListener('webglcontextrestored', redraw)
      pins.dispose()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      controls.dispose()
      compass.dispose()
      sun.shadow.dispose()
      scene.traverse(object => {
        if (object instanceof THREE.InstancedMesh) object.dispose()
      })
      for (const item of disposables) item.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}


