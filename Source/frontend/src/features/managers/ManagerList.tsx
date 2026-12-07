import { staffText, useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { listManagers, updateManager } from './api'
import type { ManagerBuilding } from './api'
import { AccountDetail } from '../accounts/AccountDetail'
import './managers.css'

const PAGE_SIZE = 20

// AUTH-08: a locked manager keeps his buildings, so they stay listed with a "(đã khóa)" mark.
function buildingsText(buildings: ManagerBuilding[]): string {
  if (buildings.length === 0) return staffText('Chưa được giao tòa nào')
  return buildings.map(building => `${building.name} (${building.code})${building.isActive ? '' : staffText(', đã khóa')}`).join('; ')
}

// Boss's manager list with lock/unlock (AUTH-08). Each list state is shown (UI-03).
export function ManagerList({ buildingId }: { buildingId?: number }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['managers', 'list', buildingId, page],
    queryFn: () => listManagers({ buildingId, page, limit: PAGE_SIZE }),
  })

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) => updateManager(id, { isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['managers'] })
      void queryClient.invalidateQueries({ queryKey: ['buildings'] })
    },
  })

  return <>
    {selected !== null && <AccountDetail key={selected} id={selected} onClose={() => { setSelected(null); void queryClient.invalidateQueries({ queryKey: ['managers'] }) }} />}
    {query.isPending && <Spinner block label={tr("Đang tải danh sách quản lý")} />}
    {query.isError && <div className="managers-state">
      <FormError>{query.error.message}</FormError>
      <RoomsButton variant="sand" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton>
    </div>}
    {query.isSuccess && query.data.data.length === 0 && <p className="rooms-empty">
      {buildingId ? tr('Chưa có quản lý phụ trách tòa này.') : tr("Chưa có tài khoản quản lý nào. Bấm “Thêm quản lý” để tạo tài khoản đầu tiên.")}
    </p>}
    {toggle.isError && <FormError>{toggle.error.message}</FormError>}
    {query.isSuccess && query.data.data.length > 0 && <>
      <ul className="managers-list">
        {query.data.data.map(manager => <li key={manager.id} className="managers-item">
          <div>
            <p className="managers-item-title">{manager.fullName} <span>· {manager.phone}</span></p>
            <p className="managers-item-meta">{manager.email ?? tr('Chưa có email')}</p>
            <div className="managers-assignment">
              <StatusBadge tone={manager.isActive ? 'available' : 'reserved'}>{manager.isActive ? tr('Đang hoạt động') : tr('Đã khóa')}</StatusBadge>
              <span>{tr("Tòa:")} {buildingsText(manager.buildings)}</span>
            </div>
            {manager.mustChangePassword && <p className="managers-item-meta">{tr('Cần đổi mật khẩu lần đầu')}</p>}
          </div>
          <RoomsButton variant="outline" aria-haspopup="dialog" aria-label={tr('Xem chi tiết') + ' ' + manager.fullName}
            onClick={() => setSelected(manager.id)}>{tr('Chi tiết')}</RoomsButton>
          <RoomsButton variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: manager.id, isActive: !manager.isActive })}>
            {manager.isActive ? `${tr("Khóa ")}${manager.fullName}` : `${tr("Mở khóa ")}${manager.fullName}`}
          </RoomsButton>
        </li>)}
      </ul>
      {(page > 1 || query.data.meta.total > query.data.meta.limit) && <nav className="managers-pager" aria-label={tr("Phân trang quản lý")}>
        <RoomsButton variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr("Trang trước")}</RoomsButton>
        <span>{tr("Trang")} {page}/{Math.max(1, Math.ceil(query.data.meta.total / query.data.meta.limit))}</span>
        <RoomsButton variant="outline" disabled={page * query.data.meta.limit >= query.data.meta.total} onClick={() => setPage(page + 1)}>{tr("Trang sau")}</RoomsButton>
      </nav>}
    </>}
  </>
}
