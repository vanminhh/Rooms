import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { approvalStatusLabels } from '../../shared/status-labels'
import type { ListMeta } from '../../shared/api'
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { FormError, RoomsButton, SectionHeading, Spinner } from '../../components'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { ApprovalCard } from '../../features/pricing/ApprovalCard'
import type { ApprovalItem } from '../../features/pricing/ApprovalCard'
import { listRatePlans, listRoomPrices } from '../../features/pricing/api'
import '../../features/pricing/pricing.css'

const statuses = ['PENDING', 'APPROVED', 'REJECTED'] as const
type ReviewStatus = typeof statuses[number]
function nextPage({ meta }: { meta: ListMeta }) {
  return meta.page * meta.limit < meta.total ? meta.page + 1 : undefined
}
export function ApprovalsPage() {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const { selectedBuildingId } = useBuildingSelection()
  const [status, setStatus] = useState<ReviewStatus>('PENDING')
  const pending = status === 'PENDING'
  const sort = pending ? 'createdAt' : '-createdAt'
  const rooms = useInfiniteQuery({
    queryKey: ['room-prices', 'approvals', selectedBuildingId, status], initialPageParam: 1, getNextPageParam: nextPage,
    queryFn: ({ pageParam }) => listRoomPrices({ buildingId: selectedBuildingId, status, page: pageParam, limit: 20, sort }),
  })
  const rates = useInfiniteQuery({
    queryKey: ['rate-plans', 'approvals', selectedBuildingId, status], initialPageParam: 1, getNextPageParam: nextPage,
    queryFn: ({ pageParam }) => listRatePlans({ buildingId: selectedBuildingId, status, page: pageParam, limit: 20, sort }),
  })
  const failed = rooms.error ?? rates.error
  const roomPages = rooms.data?.pages ?? []
  const ratePages = rates.data?.pages ?? []
  const direction = pending ? 1 : -1
  const compare = (a: string, b: string) => direction * a.localeCompare(b)
  // Do not show later proposals from one list until the other list has reached the same date.
  const cutoffs = [rooms.hasNextPage && roomPages.at(-1)?.data.at(-1)?.createdAt,
    rates.hasNextPage && ratePages.at(-1)?.data.at(-1)?.createdAt].filter((date): date is string => !!date)
  const items: ApprovalItem[] = [
    ...roomPages.flatMap(page => page.data.map(row => ({ type: 'room' as const, row }))),
    ...ratePages.flatMap(page => page.data.map(row => ({ type: 'rate' as const, row }))),
  ].filter(item => cutoffs.every(date => compare(item.row.createdAt, date) <= 0))
    .sort((a, b) => compare(a.row.createdAt, b.row.createdAt) || a.type.localeCompare(b.type) || a.row.id - b.row.id)
  const live = items.filter(item => !pending || !item.row.expired)
  const overdue = pending ? items.filter(item => item.row.expired) : []
  const hasMore = rooms.hasNextPage || rates.hasNextPage
  const total = (roomPages[0]?.meta.total ?? 0) + (ratePages[0]?.meta.total ?? 0)

  // After a decision the proposal leaves PENDING: refresh the lists and the room grid that shows the price.
  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['room-prices'] })
    void queryClient.invalidateQueries({ queryKey: ['rate-plans'] })
    void queryClient.invalidateQueries({ queryKey: ['rooms'] })
  }

  return <>
    <header className="property-section-head"><div><SectionHeading>{tr('Duyệt giá')}</SectionHeading>
      <p className="pricing-hint">{tr('Đối chiếu trước khi giá mới có hiệu lực.')}</p></div>
      <fieldset className="property-status-filter" aria-label={tr('Trạng thái đề xuất')}>
        {statuses.map(value => <label key={value}><input type="radio" name="reviewStatus" value={value}
          checked={status === value} onChange={() => setStatus(value)} />
          <span>{tr(approvalStatusLabels[value])}{status === value && total > 0 ? ' · ' + total : ''}</span></label>)}
      </fieldset>
    </header>
    {failed
      ? <div className="pricing-state">
        <FormError>{failed.message}</FormError>
        <RoomsButton variant="sand" onClick={() => { void rooms.refetch(); void rates.refetch() }}>{tr("Thử lại")}</RoomsButton>
      </div>
      : rooms.isPending || rates.isPending
        ? <Spinner block label={tr("Đang xử lý")} />
        : <>
          {pending && !hasMore && items.length > 0 && <p className="pricing-hint">{live.length} {tr("đề xuất chờ duyệt (chỉ còn hạn)")}</p>}
          {items.length === 0 && <p className="rooms-empty">{tr(pending ? 'Chưa có đề xuất nào chờ duyệt' : status === 'APPROVED' ? 'Chưa có đề xuất đã duyệt' : 'Chưa có đề xuất bị từ chối')}</p>}
          <div className="pricing-list">
            {live.map(item => <ApprovalCard key={`${item.type}-${item.row.id}`} item={item} onDone={refresh} />)}
          </div>
          {overdue.length > 0 && <div className="pricing-group">
            <h3>{tr("Đề xuất quá hạn")}</h3>
            <p className="pricing-hint">{tr("Không thể duyệt khi ngày áp dụng đã qua. Bạn vẫn có thể từ chối kèm ghi chú.")}</p>
            <div className="pricing-list">
              {overdue.map(item => <ApprovalCard key={`${item.type}-${item.row.id}`} item={item} onDone={refresh} />)}
            </div>
          </div>}
          {hasMore && <RoomsButton variant="outline" disabled={rooms.isFetchingNextPage || rates.isFetchingNextPage}
            onClick={() => { if (rooms.hasNextPage) void rooms.fetchNextPage(); if (rates.hasNextPage) void rates.fetchNextPage() }}>{tr('Xem thêm đề xuất')}</RoomsButton>}
        </>}
  </>
}
