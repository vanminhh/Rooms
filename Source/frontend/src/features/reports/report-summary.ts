import type { MeBuilding } from '../auth/api'
import type { Occupancy, Report, Revenue } from './api'

type Translate = (source: string) => string
export interface BuildingReport {
  id: number
  name: string
  occupancy?: Occupancy
  period?: Revenue['months'][number]
  outstanding: number
  overdue: number
  depositsHeld: number
}

export function buildingReports(money: Report<Revenue>, rooms: Report<Occupancy> | undefined, month: string, buildings: MeBuilding[]): BuildingReport[] {
  const occupancyById = new Map(rooms?.comparison?.map(row => [row.buildingId, row]))
  const codes = new Map(buildings.map(row => [row.id, row.code]))
  return (money.comparison ?? []).map(row => {
    const code = codes.get(row.buildingId)
    return {
      id: row.buildingId, name: code ? `${row.name} (${code})` : row.name,
      occupancy: occupancyById.get(row.buildingId), period: row.months.find(item => item.month === month),
      outstanding: row.outstanding, overdue: row.overdue, depositsHeld: row.depositsHeld,
    }
  })
}

export const buildingColumns = ['Tòa nhà', 'Tổng phòng', 'Đang thuê', 'Doanh thu', 'Lợi nhuận', 'Còn phải thu', 'Công nợ quá hạn', 'Tiền cọc đang giữ'] as const
export const monthlyColumns = ['Tháng', 'Doanh thu', 'Chi phí', 'Lợi nhuận'] as const

export function buildingValues(row: BuildingReport) {
  return [row.occupancy?.rooms, row.occupancy?.occupied, row.period?.revenue, row.period?.profit, row.outstanding, row.overdue, row.depositsHeld]
}

type Cell = number | string | undefined
function csvCell(value: Cell) {
  if (typeof value === 'number') return String(value)
  const content = value ?? ''
  // A building name is editable text, including when a spreadsheet opens the file.
  const safe = /^\s*[=+@-]/u.test(content) ? "'" + content : content
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function reportCsv(tr: Translate, month: string, scope: string, money: Revenue, rooms: Occupancy, buildings: BuildingReport[]) {
  const selected = money.months.find(row => row.month === month)
  const rows: Cell[][] = [
    [tr('Báo cáo tổng hợp'), month], [tr('Phạm vi'), scope], [tr('Đơn vị'), 'VND'],
    [tr('Doanh thu'), selected?.revenue], [tr('Lợi nhuận'), selected?.profit],
    [tr('Tỷ lệ lấp đầy hiện tại (%)'), rooms.percent], [tr('Đang thuê'), rooms.occupied], [tr('Tổng phòng'), rooms.rooms],
    [tr('Còn phải thu hiện tại'), money.outstanding], [tr('Công nợ quá hạn'), money.overdue], [tr('Tiền cọc đang giữ'), money.depositsHeld],
    [], monthlyColumns.map(tr), ...money.months.map(row => [row.month, row.revenue, row.costs, row.profit]),
  ]
  if (buildings.length) {
    rows.push([], [tr('Chi tiết doanh thu và công nợ theo tòa')], [...buildingColumns.map(tr), tr('Tỷ lệ lấp đầy hiện tại (%)')])
    for (const row of buildings) rows.push([row.name, ...buildingValues(row), row.occupancy?.percent])
  }
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}

export function downloadReport(csv: string, filename: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
