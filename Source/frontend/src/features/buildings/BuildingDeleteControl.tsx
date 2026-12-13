import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { ConfirmDialog, FormError, RoomsButton, Spinner } from '../../components'
import { useAuth } from '../../app/auth-context'
import { useStaffText } from '../../shared/i18n/staff'
import { useBuildingSelection } from './building-selection'
import { deleteBuilding, getBuildingDeletionPreview, type BuildingView } from './api'

export function BuildingDeleteControl({ building }: { building: BuildingView }) {
  const tr = useStaffText()
  const navigate = useNavigate()
  const client = useQueryClient()
  const { refreshMe } = useAuth()
  const { selectedBuildingId, setSelectedBuildingId } = useBuildingSelection()
  const [open, setOpen] = useState(false)
  const preview = useQuery({ queryKey: ['buildings', 'deletion-preview', building.id],
    queryFn: () => getBuildingDeletionPreview(building.id), staleTime: 0 })
  const deletion = useMutation({
    mutationFn: () => deleteBuilding(building.id),
    onSuccess: async () => {
      if (selectedBuildingId === building.id) setSelectedBuildingId('all')
      for (const key of ['buildings', 'rooms', 'public', 'managers', 'services', 'viewings', 'own-viewings', 'viewing-times',
        'team', 'public-inquiries', 'reports', 'dashboard', 'notifications', 'meter-readings', 'room-prices', 'rate-plans', 'audit-logs']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
      await refreshMe().catch(() => undefined)
      void navigate('/ql/toa-nha', { state: { deletedBuildingCode: building.code } })
    },
    onError: () => { void preview.refetch() },
  })
  if (preview.isPending) return <Spinner label={tr('Đang kiểm tra điều kiện xóa')} />
  if (preview.isError) return <div><FormError>{preview.error.message}</FormError>
    <RoomsButton variant="outline" onClick={() => void preview.refetch()}>{tr('Thử lại')}</RoomsButton></div>
  if (typeof preview.data?.hasContractHistory !== 'boolean' || !preview.data?.counts) return <div>
    <FormError>{tr('Không thể kiểm tra điều kiện xóa. Vui lòng thử lại.')}</FormError>
    <RoomsButton variant="outline" onClick={() => void preview.refetch()}>{tr('Thử lại')}</RoomsButton></div>
  if (preview.data.hasContractHistory) return <p>{tr('Tòa đã có hợp đồng, chỉ có thể lưu trữ và khôi phục.')}</p>
  const counts = preview.data.counts
  return <>
    <RoomsButton variant="outline" onClick={() => {
      deletion.reset()
      void preview.refetch().then(result => { if (result.isSuccess && !result.data.hasContractHistory) setOpen(true) })
    }}>{tr('Xóa tòa vĩnh viễn')}</RoomsButton>
    <ConfirmDialog open={open} title={`${tr('Xóa vĩnh viễn tòa')} ${building.code}?`} confirmLabel={tr('Xác nhận xóa')}
      pending={deletion.isPending} onClose={() => { if (!deletion.isPending) setOpen(false) }} onConfirm={() => deletion.mutate()}
      description={<>
        <p><strong>{tr('Không thể khôi phục sau khi xóa.')}</strong></p>
        <p>{tr('Tòa này chưa từng có hợp đồng. Các dữ liệu sau sẽ bị xóa cùng tòa:')}</p>
        <ul>
          <li>{counts.rooms} {tr('phòng')} · {counts.roomImages} {tr('ảnh phòng')}</li>
          <li>{counts.viewings} {tr('lịch xem')} · {counts.publicInquiries} {tr('yêu cầu tư vấn')}</li>
          <li>{counts.privateTasks} {tr('công việc riêng sẽ xóa')} · {counts.announcements} {tr('thông báo')}</li>
          <li>{counts.meterReadings} {tr('chỉ số')} · {counts.chatConversations} {tr('hội thoại')}</li>
          <li>{counts.roomPrices} {tr('bản ghi giá phòng')} · {counts.ratePlans} {tr('đơn giá dịch vụ, điện nước')}</li>
          <li>{counts.services} {tr('dịch vụ của tòa')} · {counts.overrides} {tr('cài đặt riêng')}</li>
          <li>{counts.exteriorPhotos} {tr('ảnh tòa')} · {counts.meterPhotos} {tr('ảnh chỉ số')} · {counts.chatPhotos} {tr('ảnh hội thoại')}</li>
        </ul>
        <p>{counts.inquiryTasksToStop} {tr('công việc từ yêu cầu đã xóa được giữ lịch sử ở trạng thái dừng.')} {counts.survivingTasksToDetach} {tr('công việc của yêu cầu khác được giữ lại và bỏ liên kết với tòa này.')}</p>
        <p>{tr('Dịch vụ, giá, cài đặt và ảnh liên quan cũng bị xóa. Công việc giao từ yêu cầu tư vấn sẽ được dừng và giữ lịch sử. Nhật ký và tin nhắn nhóm được giữ lại.')}</p>
        <p>{tr('Ảnh được dọn sau khi xóa; hệ thống sẽ kiểm tra lại ảnh tải lên muộn.')}</p>
        <FormError>{deletion.error?.message}</FormError>
      </>}/>
  </>
}
