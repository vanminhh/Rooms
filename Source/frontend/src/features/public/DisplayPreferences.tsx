import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../../shared/i18n'
import { usePublicMoney } from './display-currency'
import './display-preferences.css'

export function DisplayPreferences({ inMenu = false }: { inMenu?: boolean }) {
  const { lang, setLang, t } = useI18n()
  const { currency, setCurrency } = usePublicMoney()
  const [open, setOpen] = useState(false)
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])
  return <div ref={root} className="public-display-preferences" onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    }
  }}>
    <button ref={trigger} type="button" className="public-display-trigger" aria-label={t('display.preferences')}
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18M5 6.5c4 2 10 2 14 0M5 17.5c4-2 10-2 14 0" />
      </svg>
      {inMenu ? <span>{t('display.preferences')}</span> : <span aria-hidden="true" className="public-display-divider" />}
      <span>{currency}</span>
    </button>
    <div id={id} className="public-display-panel" hidden={!open}>
      <div role="group" aria-label={t('display.language')}>
        <p>{t('display.language')}</p>
        {(['vi', 'en'] as const).map(value => <button key={value} type="button" aria-pressed={lang === value}
          onClick={() => setLang(value)}>{value === 'vi' ? t('nav.vietnamese') : t('nav.english')}<span aria-hidden="true">{lang === value ? '✓' : ''}</span></button>)}
      </div>
      <div role="group" aria-label={t('display.currency')}>
        <p>{t('display.currency')}</p>
        {(['VND', 'USD'] as const).map(value => <button key={value} type="button" aria-pressed={currency === value}
          onClick={() => setCurrency(value)}>{value}<span aria-hidden="true">{currency === value ? '✓' : ''}</span></button>)}
      </div>
      <small>{t('display.exchangeRate')}</small>
    </div>
  </div>
}
