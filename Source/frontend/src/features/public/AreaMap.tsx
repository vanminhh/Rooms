import { useId, useState } from 'react'
import { useI18n } from '../../shared/i18n'
import { publicBuildingLocations } from './building-locations'

export function AreaMap() {
  const { t } = useI18n()
  const selectId = useId()
  const [selected, setSelected] = useState<(typeof publicBuildingLocations)[number]>(publicBuildingLocations[0])
  return <>
    <div className="rooms-field area-map-picker">
      <label className="rooms-field-label" htmlFor={selectId}>{t('areas.chooseBuilding')}</label>
      <select id={selectId} className="rooms-field-input" value={selected.name}
        onChange={event => {
          const building = publicBuildingLocations.find(item => item.name === event.target.value)
          if (building) setSelected(building)
        }}>
        {publicBuildingLocations.map(building => <option key={building.name} value={building.name}>{building.name}</option>)}
      </select>
    </div>
    <p>{t(selected.addressKey)}</p>
    <div className="area-map">
      <iframe key={selected.name} src={selected.src} title={t('areas.map', { name: selected.name })}
        allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  </>
}
