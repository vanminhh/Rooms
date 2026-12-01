import { useI18n } from '../../shared/i18n'

// Match the pictogram only. Furniture names and specifications remain the entered text.
function iconFor(label: string): string {
  const name = label.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd')
  const icons = [
    { match: /dieu hoa|air condition/, path: 'M4 4h16v7H4zM7 8h10M8 14v3m4-3v6m4-6v3' },
    { match: /may giat|washer|washing/, path: 'M5 3h14v18H5zM5 7h14M8 5h1m3 0h1M16 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0' },
    { match: /tu lanh|fridge|refrigerator/, path: 'M6 3h12v18H6zM6 10h12M9 6v2m0 5v4' },
    { match: /bep|stove|kitchen|cook/, path: 'M3 12h18v8H3zM7 4c-3 3 3 3 0 6m5-6c-3 3 3 3 0 6m5-6c-3 3 3 3 0 6' },
    { match: /nong lanh|water heater/, path: 'M6 3h12v18H6zM9 6h6m-3 3s-3 3-3 5a3 3 0 0 0 6 0c0-2-3-5-3-5M9 21v2m6-2v2' },
    { match: /van tay|khoa|fingerprint|lock/, path: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v3' },
    { match: /wifi|internet/, path: 'M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0M11 20h2' },
    { match: /camera|security|an ninh|bao ve/, path: 'M3 6h12v12H3zM15 10l6-3v10l-6-3' },
    { match: /giuong|bed|dem/, path: 'M3 9v12m18-12v12M3 17h18M5 9V5h14v4M3 9h18v8H3zM6 9V7h4v2m4 0V7h4v2' },
    { match: /xe|parking/, path: 'M5 3h14v18H5zM10 17V7h3a3 3 0 0 1 0 6h-3' },
  ]
  return icons.find(item => item.match.test(name))?.path ?? 'M5 3h14v18H5zM5 11h14M12 3v18M9 7h1m4 0h1M9 15h1m4 0h1'
}

export function RoomEquipment({ furniture, amenities }: { furniture: string[]; amenities: string[] }) {
  const { t } = useI18n()
  const items = [
    ...Array.from(new Set(furniture)).map(label => ({ label, group: 'room' as const })),
    ...Array.from(new Set(amenities)).map(label => ({ label, group: 'building' as const })),
  ]
  return <section className="public-room-equipment" aria-labelledby="room-equipment-title">
    <h2 id="room-equipment-title">{t('room.equipment.title')}</h2>
    {items.length ? <ul className="public-equipment-grid">{items.map(item => <li key={`${item.group}-${item.label}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconFor(item.label)} /></svg>
      <div><h3>{item.label}</h3><p>{t(item.group === 'room' ? 'room.equipment.private' : 'room.equipment.shared')}</p></div>
    </li>)}</ul> : <p>{t('room.detail.noInfo')}</p>}
  </section>
}
