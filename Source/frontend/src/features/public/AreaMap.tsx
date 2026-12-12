import { useId, useState } from 'react'
import { useI18n } from '../../shared/i18n'
import { mapEmbed, publicBuildingAddress, usePublicBuildings } from './usePublicBuildings'

export function AreaMap() {
  const { t, lang } = useI18n()
  const selectId = useId()
  const { data } = usePublicBuildings()
  const locations = (data ?? []).filter(item => item.latitude != null && item.longitude != null)
  const [selectedCode, setSelectedCode] = useState('')
  const selected = locations.find(item => item.code === selectedCode) ?? locations[0]
  if (!selected) return null
  return <>
    <div className="rooms-field area-map-picker">
      <label className="rooms-field-label" htmlFor={selectId}>{t('areas.chooseBuilding')}</label>
      <select id={selectId} className="rooms-field-input" value={selected.code} onChange={event => setSelectedCode(event.target.value)}>
        {locations.map(building => <option key={building.code} value={building.code}>{building.name}</option>)}
      </select>
    </div>
    <p>{publicBuildingAddress(selected)}</p>
    <div className="area-map">
      <iframe key={selected.code} src={mapEmbed(selected, lang) ?? undefined} title={t('areas.map', { name: selected.name })}
        allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  </>
}
