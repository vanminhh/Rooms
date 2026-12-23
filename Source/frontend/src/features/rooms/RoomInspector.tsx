import { staffText, useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { ConfirmDialog, EditDialog, FormError, RoomsButton, Spinner, StatusBadge } from '../../components'
import { useI18n } from '../../shared/i18n'
import { StaffOccupants } from '../contracts/StaffContractRegistrations'
import { RoomPriceDialog } from '../pricing/RoomPriceDialog'
import { formatDate, formatMoney } from '../../shared/formatters'
import { approvalStatusLabels, derivedApprovalLabels, roomStatusLabels } from '../../shared/status-labels'
import { getRoom, updateRoom } from './api'
import type { RoomGridItem } from './api'
import { RoomForm } from './RoomForm'
import { RoomImages } from './RoomImages'

type RoomToggle = 'isActive' | 'underMaintenance'

// value is the new flag. pendingViewings is set only when the change takes the room out of use (ROOM-09).
interface PendingToggle {
  field: RoomToggle
  value: boolean
  pendingViewings?: number
}

function toggleCopy(toggle: PendingToggle, code: string) {
  if (toggle.field === 'isActive') {
    return toggle.value
      ? { title: `${staffText("Mở khóa phòng ")}${code}?`, text: staffText('Phòng sẽ hiện lại trong danh sách.'), confirmLabel: staffText('Mở khóa') }
      : { title: `${staffText("Khóa phòng ")}${code}?`, text: `${staffText("Phòng sẽ không còn công khai. Còn ")}${toggle.pendingViewings}${staffText(" lịch hẹn chưa xử lý.")}`, confirmLabel: staffText('Khóa phòng') }
  }
  return toggle.value
    ? { title: `${staffText("Bật bảo trì cho phòng ")}${code}?`, text: `${staffText("Phòng sẽ không công khai cho đến khi tắt bảo trì. Còn ")}${toggle.pendingViewings}${staffText(" lịch hẹn chưa xử lý.")}`, confirmLabel: staffText('Bật bảo trì') }
    : { title: `${staffText("Tắt bảo trì cho phòng ")}${code}?`, text: staffText('Trạng thái phòng sẽ được tính lại từ hợp đồng.'), confirmLabel: staffText('Tắt bảo trì') }
}

// Edit needs furniture and description, which the grid item does not carry: read the room first (GET /rooms/:id).
function RoomEditPanel({ room, onDone }: { room: RoomGridItem; onDone(): void }) {
  const tr = useStaffText()
  const [editingImages, setEditingImages] = useState(false)
  const detail = useQuery({ queryKey: ['rooms', 'detail', room.id], queryFn: () => getRoom(room.id) })
  if (detail.isPending) return <Spinner block label={tr("Đang tải thông tin phòng")} />
  if (detail.isError) return <div className="staff-room-state">
    <FormError>{detail.error.message}</FormError>
    <RoomsButton variant="sand" onClick={() => void detail.refetch()}>{tr("Thử lại")}</RoomsButton>
  </div>
  const current = detail.data
  const cover = current.images?.[0]
  return <>
    <section className="property-edit-photo">
      <p>{tr('Ảnh phòng hiện tại')}</p>
      {cover ? <img src={cover.url} alt={`${tr('Phòng')} ${room.code}`} /> : <div className="room-photo-empty">{tr('Chưa có ảnh')}</div>}
      <div className="property-photo-actions"><small>{current.images?.length ?? 0} {tr('ảnh')}</small>
        <RoomsButton variant="outline" aria-expanded={editingImages} onClick={() => setEditingImages(!editingImages)}>{tr(editingImages ? 'Đóng ảnh phòng' : 'Quản lý ảnh phòng')}</RoomsButton></div>
      {editingImages && <><p className="staff-room-hint">{tr('Thay đổi ảnh được lưu ngay.')}</p><RoomImages roomId={room.id} /></>}
    </section>
    <div className="property-edit-facts"><span>{tr('Trạng thái')} · <strong>{tr(roomStatusLabels[room.status].label)}</strong></span>
      <span>{tr('Giá thuê niêm yết')} · <strong>{room.price === null ? tr('Chưa có giá') : formatMoney(room.price)}</strong></span></div>
    <RoomForm buildingId={room.buildingId} room={current} onSaved={onDone} onCancel={onDone} />
  </>
}

// Selected room: facts, edit, lock and maintenance with the VIEW-13 count, and the price proposal dialog.
export function RoomInspector({ room, buildingLabel }: { room: RoomGridItem; buildingLabel?: string }) {
  const tr = useStaffText()
  const { t } = useI18n()
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [showImages, setShowImages] = useState(false)
  const [pricing, setPricing] = useState(false)
  const [showMembers, setShowMembers] = useState(false)
  const [dialog, setDialog] = useState<PendingToggle | null>(null)
  const [openError, setOpenError] = useState('')
  const toggle = useMutation({
    mutationFn: ({ field, value }: PendingToggle) => updateRoom(room.id, field === 'isActive' ? { isActive: value } : { underMaintenance: value }),
    onSuccess: () => setDialog(null),
    // A 409 (contract, capacity) stays in the dialog; the refetch shows the state the server kept, and the user may retry.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['rooms'] })
      void queryClient.invalidateQueries({ queryKey: ['reports', 'occupancy'] })
    },
  })

  // Taking a room out of use reads the open viewing count first; it is never guessed or shown as 0 on failure.
  async function openToggle(field: RoomToggle, value: boolean) {
    setOpenError('')
    toggle.reset()
    const takesOut = field === 'isActive' ? !value : value
    if (!takesOut) {
      setDialog({ field, value })
      return
    }
    try {
      const fresh = await queryClient.fetchQuery({ queryKey: ['rooms', 'detail', room.id], queryFn: () => getRoom(room.id), staleTime: 0 })
      setDialog({ field, value, pendingViewings: fresh.pendingViewingCount })
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : tr('Chưa mở được xác nhận, vui lòng thử lại'))
    }
  }

  const copy = dialog && toggleCopy(dialog, room.code)
  const proposal = room.pendingProposal
  const status = roomStatusLabels[room.status]
  const occupancy = room.occupancy

  return <aside className="staff-room-inspector" aria-label={`${tr("Chi tiết phòng ")}${room.code}`}>
    {room.preview?.imageUrl
      ? <img className="staff-room-cover" src={room.preview.imageUrl} alt={`${tr('Phòng')} ${room.code}`} />
      : <div className="room-photo-empty">{tr('Chưa có ảnh')}</div>}
    <div className="staff-room-head">
      <div><p className="staff-room-meta">{buildingLabel && `${buildingLabel} · `}{tr("Tầng")} {room.floor}</p>
        <h3>{tr("Phòng")} {room.code}</h3></div>
      <StatusBadge tone={status.tone}>{tr(status.label)}</StatusBadge>
    </div>
    <dl className="staff-room-facts">
      <div><dt>{tr("Giá thuê niêm yết")}</dt><dd>{room.price === null ? tr('Chưa có giá') : <>{formatMoney(room.price)} {tr('/ tháng')}</>}</dd></div>
      <div><dt>{tr("Diện tích")}</dt><dd>{room.areaM2.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} m²</dd></div>
      <div><dt>{tr("Số người tối đa")}</dt><dd>{room.maxOccupants} {tr("người")}</dd></div>
      <div><dt>{tr('Tiện ích')}</dt><dd>{[room.preview?.hasBalcony && tr('Ban công'), room.preview?.hasWindow && tr('Cửa sổ')].filter(Boolean).join(' · ')
        || (room.preview?.hasBalcony === false && room.preview?.hasWindow === false ? tr('Không') : tr('Chưa nhập'))}</dd></div>
      <div><dt>{tr('Trang bị')}</dt><dd>{room.preview?.furniture.join(', ') || tr('Chưa nhập')}</dd></div>
    </dl>
    <RoomsButton aria-haspopup="dialog" onClick={() => setEditing(true)}>{tr("Sửa thông tin")}</RoomsButton>
    <details className="room-management"><summary>{tr('Quản lý phòng')}</summary>
    <section className="staff-room-members">
      <h4>{t('room.members')}</h4>
      {occupancy?.contractId
        ? <RoomsButton variant="outline" aria-haspopup="dialog" onClick={() => setShowMembers(true)}>
          {t('room.manageMembers', { count: occupancy.occupantCount, max: room.maxOccupants })}
        </RoomsButton>
        : <p>{t('room.noMemberContract')}</p>}
    </section>
    {!room.isActive && <p className="staff-room-notice">{tr("Phòng đã khóa, không xuất hiện trong danh sách công khai.")}</p>}
    {proposal && <div className="staff-room-notice">
      <div><StatusBadge tone={proposal.expired ? 'maintenance' : 'reserved'}>{tr(proposal.expired ? derivedApprovalLabels.expired : approvalStatusLabels.PENDING)}</StatusBadge></div>
      <p>{proposal.expired ? tr('Đề xuất đã quá hạn. Cần đề xuất lại để duyệt.') : `${tr("Đề xuất giá ")}${formatMoney(proposal.price)}${tr(" áp dụng từ ")}${formatDate(proposal.effectiveFrom)}.`}</p>
    </div>}

    <div className="staff-room-actions">
      <RoomsButton variant="outline" aria-expanded={showImages} onClick={() => setShowImages(!showImages)}>{showImages ? tr('Đóng ảnh phòng') : tr('Ảnh phòng')}</RoomsButton>
      <RoomsButton variant="outline" onClick={() => void openToggle('isActive', !room.isActive)}>{room.isActive ? tr('Khóa phòng') : tr('Mở khóa phòng')}</RoomsButton>
      <RoomsButton variant="outline" onClick={() => void openToggle('underMaintenance', !room.underMaintenance)}>{room.underMaintenance ? tr('Tắt bảo trì') : tr('Bật bảo trì')}</RoomsButton>
      {openError && <FormError>{openError}</FormError>}
      <RoomsButton variant="outline" onClick={() => setPricing(true)}>{user?.role === 'BOSS' ? tr('Sửa giá') : proposal?.expired ? tr('Đề xuất lại') : tr('Đề xuất giá')}</RoomsButton>
    </div>

    {/* Gallery loads only when opened: opening, unlocking or turning maintenance off must not call GET /rooms/:id (ROOM-09). */}
    {showImages && <RoomImages roomId={room.id} />}
    </details>
    {showMembers && occupancy?.contractId && <EditDialog
      title={`${t('room.members')} · ${tr('Phòng')} ${room.code}`} closeLabel={t('nav.close')} onClose={() => setShowMembers(false)}>
      <RoomMembers key={occupancy.contractId} occupancy={occupancy} />
    </EditDialog>}

    {editing && <EditDialog placement="side" eyebrow={tr('Cập nhật dữ liệu phòng')} closeLabel={tr('Đóng biểu mẫu')} title={`${tr("Sửa phòng ")}${room.code}${buildingLabel ? ` · ${buildingLabel}` : ''} · ${tr('Tầng')} ${room.floor}`} onClose={() => setEditing(false)}>
      <RoomEditPanel room={room} onDone={() => setEditing(false)} />
    </EditDialog>}

    {dialog && copy && <ConfirmDialog
      open
      title={copy.title}
      description={<>
        <p>{copy.text}</p>
        <FormError>{toggle.error?.message}</FormError>
      </>}
      confirmLabel={copy.confirmLabel}
      pending={toggle.isPending}
      onConfirm={() => toggle.mutate(dialog)}
      onClose={() => setDialog(null)}
    />}

    {pricing && <RoomPriceDialog room={room} onClose={() => setPricing(false)} />}
  </aside>
}

function RoomMembers({ occupancy }: { occupancy: NonNullable<RoomGridItem['occupancy']> }) {
  const { user } = useAuth()
  return <StaffOccupants contract={{ id: occupancy.contractId, status: occupancy.contractStatus }} scope={authScopeKey(user)} />
}
