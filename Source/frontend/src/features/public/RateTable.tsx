import type { ReactElement } from 'react'
import { formatDate } from '../../shared/formatters'
import { usePublicMoney } from './display-currency'
import { t as translate, useI18n } from '../../shared/i18n'
import type { Lang } from '../../shared/i18n'
import type { PublicBuildingSummary, PublicRateView, PublicRates } from './api'

type WaterMode = PublicBuildingSummary['waterMode']

// The water unit follows the building's water_mode (RATE-03). Empty when a service has no unit.
function unitOf(view: PublicRateView, waterMode: WaterMode, lang: Lang): string {
  if (view.kind === 'ELECTRIC') return '/ kWh'
  if (view.kind === 'WATER') return waterMode === 'PER_M3' ? '/ m³' : translate('room.rates.personUnit', undefined, lang)
  const unitKeys = { ROOM: 'room.rates.roomUnit', PERSON: 'room.rates.personUnit', VEHICLE: 'room.rates.vehicleUnit' } as const
  return view.unit ? translate(unitKeys[view.unit], undefined, lang) : ''
}

// D-6.1: electric tiers are kWh ranges (0–50, 51–100, từ 101); water and services use their own name.
function labelOf(view: PublicRateView, index: number, lang: Lang): string {
  if (view.kind === 'ELECTRIC') {
    const tier = view.tiers[index]
    const prevUpTo = index === 0 ? 0 : (view.tiers[index - 1].upTo ?? 0)
    if (tier.upTo === null) return translate('room.rates.electricFrom', { start: prevUpTo + 1 }, lang)
    return translate('room.rates.electric', { range: index === 0 ? `0–${tier.upTo}` : `${prevUpTo + 1}–${tier.upTo}` }, lang)
  }
  return view.kind === 'WATER' ? translate('room.rates.water', undefined, lang) : (view.serviceName ?? '')
}

// PUB-03: today's rates from the API, plus the rates that take effect later. The FE shows prices only (UI-06).
export function RateTable({ rates, upcomingRates, waterMode, rent }: {
  rates: PublicRates
  upcomingRates: PublicRateView[]
  waterMode: WaterMode
  rent?: number
}): ReactElement {
  const { lang, t } = useI18n()
  const { formatMoney } = usePublicMoney()
  const priceText = (unitPrice: number, unit: string) => unit ? `${formatMoney(unitPrice)} ${unit}` : formatMoney(unitPrice)
  const views = [rates.electric, rates.water, ...rates.services].filter((view): view is PublicRateView => view !== null)
  const measurement = (view: PublicRateView) => {
    if (view.kind === 'ELECTRIC') return t('room.fees.electricMeter')
    if (view.kind === 'WATER') return t(waterMode === 'PER_M3' ? 'room.fees.waterMeter' : 'room.fees.perPerson')
    const keys = { ROOM: 'room.fees.perRoom', PERSON: 'room.fees.perPerson', VEHICLE: 'room.fees.perVehicle' } as const
    return view.unit ? t(keys[view.unit]) : t('room.detail.noInfo')
  }
  return <div className={rent === undefined ? 'public-rates' : 'public-rates public-fee-schedule'}>
    <header><h3>{t(rent === undefined ? 'room.rates.title' : 'room.fees.title')}</h3><p className="public-detail-note">{t('room.rates.current')}</p></header>
    {rent !== undefined ? <div className="public-fee-table-scroll" role="region" aria-label={t('room.rates.title')} tabIndex={0}>
      <table className="public-fee-table">
        <thead><tr><th scope="col">{t('room.fees.item')}</th><th scope="col">{t('room.fees.price')}</th><th scope="col">{t('room.fees.measurement')}</th><th scope="col">{t('room.fees.note')}</th></tr></thead>
        <tbody>
          {rent !== undefined && <tr><th scope="row">{t('room.rent')}</th><td className="public-fee-rent">{formatMoney(rent)}</td><td>{t('room.fees.perMonth')}</td><td>{t('room.detail.minTerm')}</td></tr>}
          {views.flatMap(view => view.tiers.map((tier, index) => <tr key={`${view.kind}-${view.serviceId}-${index}`}>
            <th scope="row">{labelOf(view, index, lang)}</th>
            <td>{priceText(tier.unitPrice, unitOf(view, waterMode, lang))}</td>
            <td>{measurement(view)}</td>
            <td>{t('room.fees.effective', { date: formatDate(view.effectiveFrom) })}</td>
          </tr>))}
        </tbody>
      </table>
    </div> : views.length > 0 ? <dl className="public-rate-list">
      {views.flatMap(view => view.tiers.map((tier, index) => <div key={`${view.kind}-${view.serviceId}-${index}`}>
        <dt>{labelOf(view, index, lang)}</dt><dd>{priceText(tier.unitPrice, unitOf(view, waterMode, lang))}</dd>
      </div>))}
    </dl> : <p>{t('room.detail.noInfo')}</p>}
    {upcomingRates.map((view, index) => <p key={index} className="public-detail-note">
      {t('room.rates.from', { date: formatDate(view.effectiveFrom), rates: view.tiers.map((tier, i) => `${labelOf(view, i, lang)} ${priceText(tier.unitPrice, unitOf(view, waterMode, lang))}`).join(' · ') })}
    </p>)}
  </div>
}
