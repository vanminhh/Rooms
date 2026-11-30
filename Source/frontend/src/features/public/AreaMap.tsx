import { useId, useState } from 'react'
import { useI18n } from '../../shared/i18n'

// Locations published by the owner, including buildings with no public vacancies.
const buildingMaps = [
  {
    name: 'Cầu Giấy',
    src: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3723.945092262563!2d105.78774441032252!3d21.034882887488003!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3135ab49c9d70315%3A0xd15bbad41df6bfab!2zMSDEkC4gWHXDom4gVGjhu6d5LCBD4bqndSBHaeG6pXksIEjDoCBO4buZaSwgVmlldG5hbQ!5e0!3m2!1sen!2sus!4v1796026431459!5m2!1sen!2sus',
  },
  {
    name: 'Đống Đa',
    src: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724.5227612568506!2d105.82374806032253!3d21.011759088282613!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3135abe507c4ace7%3A0x93dfe6e732ce156e!2zUm9zZVNob3AgLSBOZ3V54buFbiBI4bqxbmcgQ1My!5e0!3m2!1sen!2sus!4v1796026482581!5m2!1sen!2sus',
  },
  {
    name: 'Hoàng Mai',
    src: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3725.311390081463!2d105.84186261032158!3d20.980151389366625!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3135ac4399e2760b%3A0x74a16271b029dbca!2zMyDEkC4gR2nDoXAgQsOhdCwgSG_DoG5nIE1haSwgSMOgIE7hu5lpLCBWaWV0bmFt!5e0!3m2!1sen!2sus!4v1796026530284!5m2!1sen!2sus',
  },
]

export function AreaMap() {
  const { t } = useI18n()
  const selectId = useId()
  const [selected, setSelected] = useState(buildingMaps[0])
  return <>
    <div className="rooms-field area-map-picker">
      <label className="rooms-field-label" htmlFor={selectId}>{t('areas.chooseBuilding')}</label>
      <select id={selectId} className="rooms-field-input" value={selected.name}
        onChange={event => {
          const building = buildingMaps.find(item => item.name === event.target.value)
          if (building) setSelected(building)
        }}>
        {buildingMaps.map(building => <option key={building.name} value={building.name}>{building.name}</option>)}
      </select>
    </div>
    <div className="area-map">
      <iframe key={selected.name} src={selected.src} title={t('areas.map', { name: selected.name })}
        allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  </>
}
