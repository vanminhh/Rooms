import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RoomsButton } from '../../components'
import { useI18n } from '../../shared/i18n'
import type { PublicBuildingDetail } from './api'
import { areaPins } from './area-buildings'

export function AreaMap({ buildings, onChoose }: { buildings: PublicBuildingDetail[]; onChoose(district: string): void }) {
  const { t, lang } = useI18n()
  const frame = useRef<HTMLIFrameElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const pins = useMemo(() => areaPins(buildings), [buildings])
  const [lng, lat] = pins.length === 1 ? pins[0].center : [105.826, 21.011]
  const sendPins = useCallback(() => {
    // The sandboxed map has an opaque origin. Only public area names, centres and UI labels cross this boundary.
    frame.current?.contentWindow?.postMessage({ type: 'areas:update', pins, lang, labels: {
      map: t('areas.map'), plus: t('areas.zoomIn'), minus: t('areas.zoomOut'), fit: t('areas.fit'),
    } }, '*')
  }, [pins, t, lang])
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (!frame.current?.contentWindow || event.source !== frame.current.contentWindow || event.origin !== 'null') return
      const message = event.data
      if (message?.type === 'areas:listening') sendPins()
      if (message?.type === 'areas:ready') setStatus('ready')
      if (message?.type === 'areas:error') setStatus('error')
      if (message?.type === 'areas:choose' && pins.some(pin => pin.district === message.district)) onChoose(message.district)
    }
    window.addEventListener('message', receive)
    sendPins()
    return () => window.removeEventListener('message', receive)
  }, [onChoose, pins, sendPins, attempt])
  useEffect(() => {
    const timeout = globalThis.setTimeout(() => setStatus(current => current === 'loading' ? 'error' : current), 18000)
    return () => globalThis.clearTimeout(timeout)
  }, [attempt])
  return <div className="area-map">
    <iframe ref={frame} key={attempt} src="/area-map.html" title={t('areas.map')} sandbox="allow-scripts"
      tabIndex={status === 'ready' ? 0 : -1} onLoad={sendPins} />
    {status !== 'ready' && <div className="area-map-notice" role="status">
      <p>{t(status === 'error' ? 'areas.mapError' : 'areas.mapLoading')}</p>
      {status === 'error' && <>
        <RoomsButton variant="outline" onClick={() => { setStatus('loading'); setAttempt(n => n + 1) }}>{t('common.retry')}</RoomsButton>
        <a href={`https://www.openstreetmap.org/#map=${pins.length === 1 ? 14 : 12}/${lat}/${lng}`} target="_blank" rel="noreferrer">{t('areas.externalMap')} ↗</a>
      </>}
    </div>}
    <div className="area-attribution"><a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></div>
  </div>
}

