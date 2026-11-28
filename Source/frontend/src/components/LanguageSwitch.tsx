import './Navigation.css'

export function LanguageSwitch({ value, onChange, viLabel, enLabel, groupLabel, compact = false }: {
  value: 'vi' | 'en'
  onChange: (next: 'vi' | 'en') => void
  viLabel: string
  enLabel: string
  compact?: boolean
  groupLabel: string
}) {
  return <div className="rooms-language-switch" role="group" aria-label={groupLabel}>
    <button type="button" data-short={compact ? 'VI' : undefined} aria-label={viLabel} aria-pressed={value === 'vi'} onClick={() => onChange('vi')}>{viLabel}</button>
    <button type="button" data-short={compact ? 'EN' : undefined} aria-label={enLabel} aria-pressed={value === 'en'} onClick={() => onChange('en')}>{enLabel}</button>
  </div>
}
