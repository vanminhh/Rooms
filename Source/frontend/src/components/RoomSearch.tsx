import type { ReactNode } from 'react'
import { RoomsButton } from './Button'

export type RoomSearchValues = { district: string; maxPrice: string; roomType?: string; area?: string }

type SearchOption = { value: string; label: string }
type IconName = 'district' | 'budget' | 'roomType' | 'area' | 'search'
const iconPaths: Record<IconName, string> = {
  district: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  budget: 'M2 5h20v14H2z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM5 9h1m12 6h1',
  roomType: 'M3 20h18M5 20V8l7-5 7 5v12M10 20v-6h4v6M8 9h1m6 0h1',
  area: 'M3 3h18v18H3z M7 17 17 7M12 7h5v5M7 12v5h5',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
}

function SearchIcon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name]} /></svg>
}

type CatalogFields = {
  roomTypes: SearchOption[]
  roomTypeLabel: string
  allRoomTypesLabel: string
  typesDisabled: boolean
  areas: SearchOption[]
  areaLabel: string
  allAreasLabel: string
}

export function RoomSearch({ districts, budgets, onSearch, districtLabel = 'Khu vực', budgetLabel = 'Ngân sách / tháng', submitLabel = 'Tìm phòng', // i18n-allow: Vietnamese kit defaults preserve existing callers.
  allDistrictsLabel = 'Tất cả quận', allBudgetsLabel = 'Tất cả mức giá', catalog, // i18n-allow: Vietnamese kit defaults preserve existing callers.
}: {
  districts: string[]
  budgets: SearchOption[]
  catalog?: CatalogFields
  onSearch: (values: RoomSearchValues) => void
  districtLabel?: ReactNode
  budgetLabel?: ReactNode
  submitLabel?: ReactNode
  allDistrictsLabel?: string
  allBudgetsLabel?: string
}) {
  return <form className={catalog ? 'home-room-search' : 'rooms-search'} onSubmit={event => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const values: RoomSearchValues = { district: String(fields.get('district') ?? ''), maxPrice: String(fields.get('maxPrice') ?? '') }
    if (catalog) {
      values.roomType = String(fields.get('roomType') ?? '')
      values.area = String(fields.get('area') ?? '')
    }
    onSearch(values)
  }}>
    {catalog && <label>
      <span><SearchIcon name="roomType" />{catalog.roomTypeLabel}</span>
      <select name="roomType" defaultValue="" disabled={catalog.typesDisabled}>
        <option value="">{catalog.allRoomTypesLabel}</option>
        {catalog.roomTypes.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
      </select>
    </label>}
    <label>
      <span>{catalog && <SearchIcon name="budget" />}{budgetLabel}</span>
      <select name="maxPrice" defaultValue="">
        <option value="">{allBudgetsLabel}</option>
        {budgets.map(budget => <option key={budget.value} value={budget.value}>{budget.label}</option>)}
      </select>
    </label>
    {catalog && <label>
      <span><SearchIcon name="area" />{catalog.areaLabel}</span>
      <select name="area" defaultValue="">
        <option value="">{catalog.allAreasLabel}</option>
        {catalog.areas.map(area => <option key={area.value} value={area.value}>{area.label}</option>)}
      </select>
    </label>}
    <label>
      <span>{catalog && <SearchIcon name="district" />}{districtLabel}</span>
      <select name="district" defaultValue="">
        <option value="">{allDistrictsLabel}</option>
        {districts.map(district => <option key={district} value={district}>{district}</option>)}
      </select>
    </label>
    <RoomsButton type="submit" variant="sand" magnetic={!catalog}>
      {catalog && <SearchIcon name="search" />}{submitLabel}{!catalog && <span aria-hidden="true"> →</span>}
    </RoomsButton>
  </form>
}
