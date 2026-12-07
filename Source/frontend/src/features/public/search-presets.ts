import { useI18n } from '../../shared/i18n'
import { usePublicMoney } from './display-currency'

export function useSearchPresets() {
  const { t } = useI18n()
  const { formatMoney } = usePublicMoney()
  function options(limits: number[], format: (n: number) => string) {
    const last = limits[limits.length - 1]
    return [
      ...limits.map(n => ({ value: String(n), label: t('home.budget.upTo', { amount: format(n) }) })),
      { value: last + '+', label: t('home.budget.from', { amount: format(last) }) },
    ]
  }
  return { prices: options([2000000, 3000000, 4000000, 5000000], formatMoney), areas: options([20, 25, 30, 40, 50], n => n + ' m²') }
}
