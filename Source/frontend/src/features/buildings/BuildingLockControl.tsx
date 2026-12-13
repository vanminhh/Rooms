import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog, FormError, RoomsButton } from '../../components'
import { updateBuilding } from './api'
import type { BuildingView } from './api'

// Boss locks or unlocks a building (BLD-06). Locking unassigns the manager and keeps NEW/CONFIRMED viewings (VIEW-13),
// so the dialog states how many are still open.
export function BuildingLockControl({ building, onChanged }: { building: BuildingView; onChanged?: (wasActive: boolean) => void }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const [snapshot, setSnapshot] = useState<Pick<BuildingView, 'isActive' | 'updatedAt' | 'pendingViewingCount'> | null>(null)
  const toggle = useMutation({
    mutationFn: (draft: NonNullable<typeof snapshot>) => updateBuilding(building.id, { isActive: !draft.isActive, expectedUpdatedAt: draft.updatedAt }),
    onSuccess: (_, draft) => {
      setSnapshot(null)
      onChanged?.(draft.isActive)
    },
    onSettled: () => {
      // Locking clears the manager (BLD-06) and can change public rooms, so buildings, managers and rooms are refetched.
      void queryClient.invalidateQueries({ queryKey: ['buildings'] })
      void queryClient.invalidateQueries({ queryKey: ['managers'] })
      void queryClient.invalidateQueries({ queryKey: ['rooms'] })
      void queryClient.invalidateQueries({ queryKey: ['public'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      void queryClient.invalidateQueries({ queryKey: ['viewings'] })
      void queryClient.invalidateQueries({ queryKey: ['public-inquiries'] })
      void queryClient.invalidateQueries({ queryKey: ['team'] })
    },
  })

  const shown = snapshot ?? building
  const description = shown.isActive
    ? `${tr("Quản lý đang phụ trách sẽ được gỡ khỏi tòa này. Còn ")}${shown.pendingViewingCount}${tr(" lịch hẹn chưa xử lý.")}`
    : tr('Sau khi khôi phục, Boss cần gán lại quản lý cho tòa nếu cần.')

  return <div className="buildings-lock" data-archiving={building.isActive || undefined}>
    <RoomsButton variant="outline" onClick={() => { toggle.reset(); setSnapshot({ isActive: building.isActive, updatedAt: building.updatedAt, pendingViewingCount: building.pendingViewingCount }) }}>
      {building.isActive ? tr('Lưu trữ tòa') : tr('Khôi phục tòa')}
    </RoomsButton>
    <ConfirmDialog
      open={snapshot !== null}
      title={shown.isActive ? tr('Lưu trữ tòa này?') : tr('Khôi phục tòa này?')}
      description={<>
        <p>{description}</p>
        <FormError>{toggle.error?.message}</FormError>
      </>}
      confirmLabel={shown.isActive ? tr('Lưu trữ tòa') : tr('Khôi phục')}
      pending={toggle.isPending}
      onConfirm={() => { if (snapshot) toggle.mutate(snapshot) }}
      onClose={() => { if (!toggle.isPending) setSnapshot(null) }}
    />
  </div>
}
