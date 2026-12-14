import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useI18n } from '../../shared/i18n'
import { studentPromoQuery } from './api'
import { usePublicMoney } from './display-currency'
import './home-student-promo.css'

export function HomeStudentPromo() {
  const promo = useQuery(studentPromoQuery)
  const { t } = useI18n()
  const { formatMoney } = usePublicMoney()
  const [closed, setClosed] = useState({ left: false, right: false })
  if (!promo.isSuccess || promo.data?.enabled !== true) return null

  return (['left', 'right'] as const).map(side => !closed[side] && (
    <aside key={side} className="home-student-promo" data-side={side} aria-label={t('home.promo.title')}>
      <div className="home-promo-heading">
        <button type="button" aria-label={t(side === 'left' ? 'home.promo.closeLeft' : 'home.promo.closeRight')}
          onClick={() => setClosed(current => ({ ...current, [side]: true }))}>×</button>
        <span>{t('home.promo.tag')}</span>
        <strong>{t('home.promo.title')}</strong>
      </div>
      <img src="/images/student-promo.png" width="630" height="642" alt="" loading="lazy" />
      <div className="home-promo-details">
        <span>{t('home.promo.save')}</span>
        <strong>{formatMoney(500_000)}</strong>
        <p>{t('home.promo.description')}</p>
        <small>{t('home.promo.terms')}</small>
        <a className="home-promo-book" href="#dat-lich">{t('home.promo.book')}</a>
      </div>
    </aside>
  ))
}
