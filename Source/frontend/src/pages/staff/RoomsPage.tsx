import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useAuth } from '../../app/auth-context'
import { Checkbox, EditDialog, RoomsButton } from '../../components'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { RoomForm } from '../../features/rooms/RoomForm'
import { BulkRoomsDialog } from '../../features/rooms/BulkRoomsDialog'
import { RoomGrid } from '../../features/rooms/RoomGrid'
import '../../features/rooms/staff-rooms.css'

// Staff room page (ROOM-01..09): floor grid of the selected scope, inspector, and the create form.
export function RoomsPage() {
  const tr = useStaffText()
  const { user } = useAuth()
  const { selectedBuildingId } = useBuildingSelection()
  const [showLocked, setShowLocked] = useState(false)
  const [creating, setCreating] = useState(false)
  const [bulkCreating, setBulkCreating] = useState(false)
  // A room is created in one building, so "Tất cả tòa" or no pick disables the button.
  const canCreate = typeof selectedBuildingId === 'number'

  return <>
    <div className="staff-room-toolbar">
      <RoomsButton className="property-add" aria-haspopup="dialog" disabled={!canCreate || creating} onClick={() => setCreating(true)}>{tr("Thêm phòng")}</RoomsButton>
      {user?.role === 'BOSS' && <RoomsButton variant="outline" aria-haspopup="dialog" disabled={!canCreate || bulkCreating} onClick={() => setBulkCreating(true)}>{tr('Tạo nhiều phòng')}</RoomsButton>}
      {!canCreate && <p className="staff-room-hint">{tr("Chọn một tòa ở thanh chọn tòa để thêm phòng.")}</p>}
      <Checkbox label={tr("Hiện phòng đã khóa")} checked={showLocked} onChange={event => setShowLocked(event.target.checked)} />
    </div>
    {creating && typeof selectedBuildingId === 'number' && <EditDialog title={tr('Thêm phòng')} placement="side" closeLabel={tr('Đóng biểu mẫu')} onClose={() => setCreating(false)}>
      <RoomForm key={selectedBuildingId} buildingId={selectedBuildingId} onSaved={() => setCreating(false)} onCancel={() => setCreating(false)} />
    </EditDialog>}
    {bulkCreating && typeof selectedBuildingId === 'number' && <BulkRoomsDialog key={selectedBuildingId} buildingId={selectedBuildingId} onClose={() => setBulkCreating(false)} />}
    {/* Keyed by scope: page and selection restart when the building or the locked filter changes. */}
    <RoomGrid key={`${selectedBuildingId}-${showLocked}`} selection={selectedBuildingId} buildings={user?.buildings} includeInactive={showLocked || undefined} />
  </>
}
