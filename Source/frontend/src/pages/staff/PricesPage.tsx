import { useStaffText } from '../../shared/i18n/staff'
import { useAuth } from '../../app/auth-context'
import { SectionHeading } from '../../components'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { RatePlanList } from '../../features/pricing/RatePlanList'

// Staff rate page (FE-P2-10): rate plans of one building. "Tất cả tòa" or no pick has no single building to propose for (FE8B-5).
export function PricesPage() {
  const tr = useStaffText()
  const { user } = useAuth()
  const { selectedBuildingId } = useBuildingSelection()

  return <>
    {typeof selectedBuildingId === 'number'
      ? <RatePlanList key={selectedBuildingId} buildingId={selectedBuildingId} />
      : <><SectionHeading>{tr('Đơn giá dịch vụ')}</SectionHeading><p className="pricing-hint">{tr(user?.role === 'BOSS' ? 'Chọn một tòa ở thanh chọn tòa để xem và sửa đơn giá.' : 'Chọn một tòa ở thanh chọn tòa để xem và đề xuất đơn giá.')}</p></>}
  </>
}
