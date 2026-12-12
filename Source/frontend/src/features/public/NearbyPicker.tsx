import { useRef, useState } from 'react'
import { useI18n } from '../../shared/i18n'
import { landmarks, rankedBuildings } from './nearby-search'
import type { NearbySearch } from './nearby-search'
import { usePublicBuildings } from './usePublicBuildings'

function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd')
}

export function NearbyPicker({ active, onApply }: {
  active?: NearbySearch; onApply: (value?: NearbySearch) => void
}) {
  const { t, lang } = useI18n()
  const buildings = usePublicBuildings()
  const [origin, setOrigin] = useState(active)
  const [radius, setRadius] = useState(active?.radius ?? 20)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'idle' | 'waiting' | 'error'>('idle')
  const request = useRef(0)
  const options = landmarks.filter(item => normalize(item.name).includes(normalize(query.trim())))
  function locate() {
    if (!navigator.geolocation) { setStatus('error'); return }
    const token = ++request.current
    setStatus('waiting')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (token !== request.current) return
      setOrigin({ id: 'gps', point: { latitude: coords.latitude, longitude: coords.longitude }, radius })
      setQuery('')
      setStatus('idle')
    }, () => { if (token === request.current) setStatus('error') }, { timeout: 12000 })
  }
  return <div className="nearby-picker">
    <strong>{t('near.title')}</strong>
    <label>{t('near.landmark')}<input type="search" value={query} placeholder={t('near.placeholder')}
      onChange={e => { request.current++; setStatus('idle'); setQuery(e.target.value); setOrigin(undefined) }} /></label>
    <select size={4} aria-label={t('near.landmark')} value={origin?.id ?? ''} onChange={e => {
      const item = landmarks.find(row => row.id === e.target.value)
      if (item) { request.current++; setStatus('idle'); setOrigin({ id: item.id, point: item, radius }) }
    }}>
      <option hidden value="" />
      {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
    {!options.length && <small role="status">{t('near.noMatch')}</small>}
    <button type="button" aria-pressed={origin?.id === 'gps'} disabled={status === 'waiting'} onClick={locate}>
      {t(status === 'waiting' ? 'nearby.wait' : 'near.gps')}</button>
    {status === 'error' && <small role="status">{t('nearby.error')}</small>}
    <label>{t('near.radius')} · {radius} km<input type="range" min="0" max="50" value={radius} onChange={e => setRadius(Number(e.target.value))} /></label>
    <div className="nearby-presets">{[5, 10, 15, 20, 50].map(km => <button key={km} type="button" aria-pressed={radius === km}
      onClick={() => setRadius(km)}>{km} km</button>)}</div>
    {origin && <div className="nearby-ranking"><strong>{t('near.ranking')}</strong><ol>{rankedBuildings(origin.point, buildings.data ?? []).map(b =>
      <li key={b.code}>{b.name} · {b.km.toLocaleString(lang, { maximumFractionDigits: 1 })} km</li>)}</ol></div>}
    <small><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></small>
    <div className="nearby-actions"><button type="button" onClick={() => onApply()}>{t('near.reset')}</button>
      <button type="button" disabled={!origin || status === 'waiting'} onClick={() => origin && onApply({ ...origin, radius })}>{t('near.apply')}</button></div>
  </div>
}
