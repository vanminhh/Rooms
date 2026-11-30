import './Navigation.css'

export function LanguageSwitch({ value, onChange, viLabel, enLabel, groupLabel, toggle = false }: {
  value: 'vi' | 'en'
  onChange: (next: 'vi' | 'en') => void
  viLabel: string
  enLabel: string
  toggle?: boolean
  groupLabel: string
}) {
  if (toggle) {
    const label = value === 'vi' ? viLabel : enLabel
    return <button className="rooms-language-toggle" type="button" data-short={value === 'vi' ? 'VI' : 'EN'}
      aria-label={`${groupLabel} · ${label}`} onClick={() => onChange(value === 'vi' ? 'en' : 'vi')}>{label}</button>
  }
  return <div className="rooms-language-switch" role="group" aria-label={groupLabel}>
    <button type="button" aria-label={viLabel} aria-pressed={value === 'vi'} onClick={() => onChange('vi')}>{viLabel}</button>
    <button type="button" aria-label={enLabel} aria-pressed={value === 'en'} onClick={() => onChange('en')}>{enLabel}</button>
  </div>
}
