import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { RoomsButton } from '../../components'
import { t as translate, useI18n } from '../../shared/i18n'
import { findModelBuilding, haDongModel, modelBuildings, type ModelBuildingId, type ModelRoomStatus, type ModelSide } from './model-catalog'
import type { createBuildingScene } from './home-model-scene'
import { ApprovedModelCanvas } from './ApprovedModelCanvas'
import { approvedLayer } from './home-approved-layout'
import './home-model-canvas.css'

type Scene = ReturnType<typeof createBuildingScene>
interface Props {
  buildingId: ModelBuildingId | null
  floor: number | null
  roomId: string | null
  side: ModelSide
  resetKey?: number
  roomStatuses: ReadonlyMap<string, ModelRoomStatus>
  onPickBuilding: (id: ModelBuildingId) => void
  onPickRoom: (id: string) => void
  onPickFloor?: (floor: number) => void
  focus?: 'core' | 'exit' | null
  showLofts?: boolean
  legacy?: boolean
}

export function HomeModelCanvas(props: Props) {
  const { lang } = useI18n()
  const building = findModelBuilding(props.buildingId)
  const isIllustration = building?.id === haDongModel.id || building?.id === 'thanh-xuan'
  const layer = building?.id === 'thanh-xuan' ? 'exterior' : approvedLayer(props.floor)
  if (building && layer && (!props.legacy || isIllustration)) {
    return <ApprovedOrLegacy key={lang + building.id + layer} building={building} layer={layer} {...props} />
  }
  return <ModelViewport key={lang + (building ? '-detail' : '-network')} {...props} />
}

function ApprovedOrLegacy({ building, layer, ...props }: Props & Pick<Parameters<typeof ApprovedModelCanvas>[0], 'building' | 'layer'>) {
  const { t } = useI18n()
  const [failures, setFailures] = useState(0)
  if (failures > 1) return <>
    {building.id === haDongModel.id || building.id === 'thanh-xuan' ? <div className="home-model-viewport">
      <p className="home-model-message" role="status">{t('home.scene.unavailable')}</p>
    </div> : <ModelViewport {...props} />}
    <RoomsButton className="home-model-reload" variant="outline" magnetic={false} onClick={() => setFailures(0)}>{t('home.model.reload')}</RoomsButton>
  </>
  return <ApprovedModelCanvas key={failures} building={building} layer={layer}
    view={{ floor: props.floor, roomId: props.roomId, side: props.side, focus: props.focus ?? null,
      resetKey: props.resetKey, statuses: props.roomStatuses, showLofts: props.showLofts ?? false }}
    // Reload once after a pause: a dropped request or a lost WebGL context usually recovers.
    onFallback={() => { setTimeout(() => setFailures(failures + 1), failures ? 0 : 1000) }} onPickFloor={floor => props.onPickFloor?.(floor)} onPickRoom={props.onPickRoom} />
}

function ModelViewport({ buildingId, floor, roomId, side, resetKey, roomStatuses, onPickBuilding, onPickRoom }: Props) {
  const { lang, t } = useI18n()
  const stage = useRef<HTMLDivElement>(null)
  const tooltip = useRef<HTMLDivElement>(null)
  const [scene, setScene] = useState<Scene | null>(null)
  const [failed, setFailed] = useState(false)

  const pickRoom = useEffectEvent(onPickRoom)
  const pickBuilding = useEffectEvent((id: string) => {
    const building = findModelBuilding(id)
    if (building) onPickBuilding(building.id)
  })
  const label = useEffectEvent((kind: 'building' | 'room', id: string) => {
    if (kind === 'building') return findModelBuilding(id)?.district ?? id
    return t('room.name', { code: id.split('-')[1] })
  })

  const network = buildingId === null
  useEffect(() => {
    const container = stage.current
    const tip = tooltip.current
    if (!container || !tip) return
    let cancelled = false
    let active: Scene | undefined
    const controller = new AbortController()
    let releaseExteriors: (() => void) | undefined

    async function start(target: HTMLElement, tooltipElement: HTMLElement) {
      try {
        if (!window.WebGL2RenderingContext) throw new Error('WebGL2 unavailable')
        const { createBuildingScene } = await import('./home-model-scene')
        if (cancelled) return
        const extra = network ? await (await import('./home-approved-scene')).loadNetworkExteriors(controller.signal) : undefined
        if (cancelled) {
          extra?.dispose()
          return
        }
        releaseExteriors = extra?.dispose
        active = createBuildingScene(target, {
          buildings: modelBuildings,
          exteriors: extra?.exteriors,
          tooltip: tooltipElement,
          label,
          t: (key, params) => translate(key, params, lang),
          reducedMotion: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          onPickBuilding: pickBuilding,
          onPickRoom: pickRoom,
        })
        target.querySelector('canvas')?.setAttribute('aria-label', translate('home.scene.canvas', undefined, lang))
        setFailed(false)
        setScene(active)
      } catch {
        if (!cancelled) setFailed(true)
      }
    }

    // Keep the renderer and its GPU allocations off the homepage's initial loading path.
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer?.disconnect()
      void start(container, tip)
    }, { rootMargin: '240px' })
    if (observer) observer.observe(container)
    else void start(container, tip)
    return () => {
      cancelled = true
      observer?.disconnect()
      active?.dispose()
      controller.abort()
      releaseExteriors?.()
    }
  }, [lang, network])

  useEffect(() => { scene?.setRoomStatuses(roomStatuses) }, [scene, roomStatuses])
  useEffect(() => { scene?.focusBuilding(buildingId) }, [scene, buildingId])
  useEffect(() => { scene?.setFloor(floor) }, [scene, buildingId, floor])
  useEffect(() => {
    if (!scene) return
    if (side === 'iso' || side === 'top') scene.resetView()
    else scene.viewSide(side)
  }, [scene, buildingId, floor, side, resetKey])
  useEffect(() => { scene?.selectRoom(roomId) }, [scene, buildingId, roomId])

  return <div ref={stage} className="home-model-viewport">
    <div ref={tooltip} className="home-model-tooltip" aria-hidden="true" />
    {(failed || !scene) && <p className="home-model-message" role="status">
      {t(failed ? 'home.scene.unavailable' : 'home.scene.loading')}
    </p>}
  </div>
}
