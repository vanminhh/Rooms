import { useStaffText } from '../../shared/i18n/staff'
import { useEffect, useRef, useState } from 'react'
import { EditDialog, RoomsButton, SectionHeading } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { buildingIdQuery } from '../../features/buildings/api'
import { useBuildingSelection } from '../../features/buildings/building-selection'
import { ManagerForm } from '../../features/managers/ManagerForm'
import type { IssuedPassword } from '../../features/managers/ManagerForm'
import { ManagerList } from '../../features/managers/ManagerList'
import '../../features/managers/managers.css'

// The temporary password is shown once; closing or leaving the page drops it from memory (AUTH-08).
function IssuedPasswordNotice({ issued, onClose }: { issued: IssuedPassword; onClose(): void }) {
  const tr = useStaffText()
  const ref = useRef<HTMLElement>(null)
  // Focus moves here because the form's submit button unmounts when the account is created.
  useEffect(() => { ref.current?.focus() }, [])
  return <section ref={ref} tabIndex={-1} className="managers-issued" aria-label={tr("Mật khẩu tạm")}>
    <p>{tr("Đã tạo tài khoản cho")} <strong>{issued.fullName}</strong>{tr(". Mật khẩu tạm:")}</p>
    <p className="managers-password">{issued.password}</p>
    <p>{tr("Mật khẩu chỉ hiển thị một lần. Ghi lại hoặc gửi cho quản lý trước khi đóng; quản lý phải đổi mật khẩu ở lần đăng nhập đầu.")}</p>
    <RoomsButton variant="sand" onClick={onClose}>{tr("Đã ghi lại, đóng")}</RoomsButton>
  </section>
}

// Boss-only staff page (AUTH-08); the route guard blocks managers who type the URL (AUTH-06).
export function ManagersPage() {
  const tr = useStaffText()
  const buildingId = buildingIdQuery(useBuildingSelection().selectedBuildingId)
  const [creating, setCreating] = useState(false)
  const [issued, setIssued] = useState<IssuedPassword | null>(null)

  return <>
    <SectionHeading>{tr("Nhân sự")}</SectionHeading>
    <div className="managers-toolbar">
      <RoomsButton disabled={creating} onClick={() => { setIssued(null); setCreating(true) }}><StaffIcon name="add" />{tr("Thêm quản lý")}</RoomsButton>
    </div>
    {creating && <EditDialog placement="side" title={tr("Thêm quản lý")} closeLabel={tr("Đóng biểu mẫu")} onClose={() => setCreating(false)}><ManagerForm onCreated={next => { setCreating(false); setIssued(next) }} onCancel={() => setCreating(false)} /></EditDialog>}
    {issued && <IssuedPasswordNotice issued={issued} onClose={() => setIssued(null)} />}
    <ManagerList key={buildingId ?? 'all'} buildingId={buildingId} />
  </>
}
