import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { t as translate, useI18n } from '../../shared/i18n'
import type { ApprovedScene, ApprovedView } from './home-approved-scene'
import type { ApprovedLayer } from './home-approved-layout'
import type { ModelBuilding } from './model-catalog'

interface Props {
  building: ModelBuilding
  layer: ApprovedLayer
  view: ApprovedView
  onFallback: () => void
  onPickFloor: (floor: number) => void
  onPickRoom: (id: string) => void
}

export function ApprovedModelCanvas({ building, layer, view, onFallback, onPickFloor, onPickRoom }: Props) {
  const { t, lang } = useI18n()
  const stage = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<ApprovedScene | null>(null)
  const fallback = useEffectEvent(onFallback)
  const initial = useEffectEvent(() => view)
  const pickFloor = useEffectEvent(onPickFloor)
  const pickRoom = useEffectEvent(onPickRoom)

  useEffect(() => {
    const container = stage.current
    if (!container) return
    const cancel = new AbortController()
    let scene: ApprovedScene | undefined
    async function start(target: HTMLDivElement) {
      try {
        const { createApprovedScene } = await import('./home-approved-scene')
        if (cancel.signal.aborted) return
        scene = await createApprovedScene(target, {
          building, layer, translate: (key, params) => translate(key, params, lang), initial: initial(), signal: cancel.signal,
          onUnavailable: fallback, onPickFloor: pickFloor, onPickRoom: pickRoom,
        })
        if (cancel.signal.aborted) scene.dispose()
        else setActive(scene)
      } catch {
        if (!cancel.signal.aborted) fallback()
      }
    }
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer?.disconnect()
        void start(container)
      }
    }, { rootMargin: '240px' })
    if (observer) observer.observe(container)
    else void start(container)
    return () => {
      cancel.abort()
      observer?.disconnect()
      scene?.dispose()
    }
  }, [building, lang, layer])

  useEffect(() => { active?.update(view) }, [active, view])

  return <div ref={stage} className="home-model-viewport home-approved-viewport" data-model-building={building.id}>
    {!active && <p className="home-model-message" role="status">{t('home.scene.loading')}</p>}
  </div>
}
