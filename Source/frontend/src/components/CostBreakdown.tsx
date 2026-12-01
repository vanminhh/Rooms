import { formatMoney } from '../shared/formatters'

export function CostBreakdown({ items, total, note, formatAmount = formatMoney, title = 'Chi phí mỗi tháng', totalLabel = 'Ước tính mỗi tháng' }: { // i18n-allow: Vietnamese kit defaults preserve existing callers.
  items: { label: string; amount: number }[]; total: number; note?: string; title?: string; totalLabel?: string; formatAmount?: (amount: number) => string
}) {
  return <div className="rooms-cost"><h3>{title}</h3><dl>{items.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{formatAmount(item.amount)}</dd></div>)}<div className="rooms-cost-total"><dt>{totalLabel}</dt><dd>{formatAmount(total)}</dd></div></dl>{note && <p className="rooms-cost-note">{note}</p>}</div>
}
