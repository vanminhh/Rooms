import { staffText, useStaffText } from '../../shared/i18n/staff'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { z } from 'zod'
import { ConfirmDialog, FormError, RoomsButton, StatusBadge } from '../../components'
import { TextAreaField } from '../buildings/fields'
import { applyApiError } from '../../shared/form-errors'
import { formatDate } from '../../shared/formatters'
import { approveRatePlan, approveRoomPrice, newIdempotencyKey, rejectRatePlan, rejectRoomPrice } from './api'
import type { PriceChange, RatePlanComparison, RatePlanView, RoomPriceView } from './api'
import { waterUnitLabel } from './labels'
import { approvalStatusLabels, derivedApprovalLabels } from '../../shared/status-labels'
import { useI18n } from '../../shared/i18n'
import { serviceBillingUnits } from '../buildings/labels'
import { PriceComparison } from './PriceComparison'
import { useBuildingWaterMode } from './water-mode'

export type ApprovalItem = { type: 'room'; row: RoomPriceView } | { type: 'rate'; row: RatePlanView }

const REJECT_NOTE_MESSAGE = 'Vui lòng nhập lý do từ chối'
const rejectSchema = z.object({ reviewNote: z.string().trim().min(1, REJECT_NOTE_MESSAGE) })
type RejectValues = z.infer<typeof rejectSchema>
type Decision = { action: 'approve' } | { action: 'reject'; reviewNote: string }

function cardTitle(item: ApprovalItem): string {
  if (item.type === 'room') return `${staffText("Giá phòng ")}${item.row.roomCode} · ${item.row.buildingName}`
  const { kind, serviceName, buildingName } = item.row
  if (kind === 'SERVICE') return serviceName ? `${staffText("Đơn giá dịch vụ ")}${serviceName} · ${buildingName}` : `${staffText("Đơn giá dịch vụ · ")}${buildingName}`
  return `${staffText("Đơn giá ")}${kind === 'ELECTRIC' ? staffText('điện') : staffText('nước')} · ${buildingName}`
}

// comparison === null (rate plan): show the proposed tiers under "Giá mới", no extra line (PRC-12).
function newOnly(row: RatePlanView): RatePlanComparison | null {
  if (!row.tiers.length) return null
  return row.kind === 'ELECTRIC'
    ? { oldTiers: null, newTiers: row.tiers, tierChanges: null, label: staffText('Giá mới') }
    : { oldValue: null, newValue: row.tiers[0].unitPrice, changePercent: null, label: staffText('Giá mới') }
}

// Q-FE8B-3: the unit follows this card's building (row.buildingId), not the building picked in the header.
function WaterComparison({ buildingId, comparison }: { buildingId: number; comparison: RatePlanComparison }) {
  const tr = useStaffText()
  const mode = useBuildingWaterMode(buildingId)
  return <><p className="pricing-plan-meta">{tr('Đơn giá nước (')}{waterUnitLabel(mode)})</p>
    <PriceComparison comparison={comparison} unit={mode === 'PER_M3' ? '/ m³' : mode === 'PER_PERSON' ? tr('/ người / kỳ') : undefined} /></>
}

// PRC-03/PRC-07/PRC-08/PRC-12: one proposal with its comparison, approve (not when expired) and reject (always).
export function ApprovalCard({ item, onDone }: { item: ApprovalItem; onDone(): void }) {
  const tr = useStaffText()
  const { lang } = useI18n()
  const { row } = item
  const kind = item.type === 'rate' ? item.row.kind : undefined
  const comparison: PriceChange | RatePlanComparison | null = item.type === 'room' ? item.row.comparison : (item.row.comparison ?? newOnly(item.row))
  const prices = !comparison ? <p>{tr('Chưa có giá')}</p>
    : item.type === 'rate' && item.row.kind === 'WATER' ? <WaterComparison buildingId={row.buildingId} comparison={comparison} />
    : <PriceComparison comparison={comparison} kind={kind}
        unit={item.type === 'room' ? tr('/ tháng') : item.row.serviceUnit ? tr(serviceBillingUnits[item.row.serviceUnit]) : undefined} />
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null)
  const [actionError, setActionError] = useState('')
  // Idempotency-Key (API-05, FE8B-11): the same decision reuses its key; a changed reviewNote gets a new one.
  const sent = useRef<{ payload: string; key: string } | null>(null)
  const { register, handleSubmit, setError, formState: { errors } } = useForm<RejectValues>({
    resolver: zodResolver(rejectSchema),
    defaultValues: { reviewNote: '' },
  })

  const decide = useMutation({
    mutationFn: (decision: Decision): Promise<RoomPriceView | RatePlanView> => {
      const payload = JSON.stringify({ id: row.id, ...decision })
      let current = sent.current
      if (current?.payload !== payload) {
        current = { payload, key: newIdempotencyKey() }
        sent.current = current
      }
      const key = current.key
      if (item.type === 'room') {
        return decision.action === 'approve' ? approveRoomPrice(row.id, key) : rejectRoomPrice(row.id, decision.reviewNote, key)
      }
      return decision.action === 'approve' ? approveRatePlan(row.id, key) : rejectRatePlan(row.id, decision.reviewNote, key)
    },
    onSuccess: () => {
      setDialog(null)
      onDone()
    },
    onError: error => setActionError(applyApiError(error, setError, ['reviewNote'])),
  })

  function openDialog(next: 'approve' | 'reject') {
    setActionError('')
    setDialog(next)
  }

  const submitReject = (values: RejectValues) => {
    setActionError('')
    decide.mutate({ action: 'reject', reviewNote: values.reviewNote })
  }

  return <article className="pricing-plan property-approval-card">
      <header><div><small>{tr(item.type === 'room' ? 'Đề xuất điều chỉnh giá phòng' : 'Đề xuất điều chỉnh đơn giá')}</small>
        <h3 className="pricing-plan-title">{cardTitle(item)}</h3></div>
        <StatusBadge tone={row.expired ? 'overdue' : row.status === 'APPROVED' ? 'available' : row.status === 'PENDING' ? 'reserved' : 'maintenance'}>{tr(row.expired ? derivedApprovalLabels.expired : approvalStatusLabels[row.status])}</StatusBadge>
      </header>
      <p className="pricing-plan-meta">{tr("Áp dụng từ")} {formatDate(row.effectiveFrom)}</p>
      {row.expired && <p className="rooms-field-error">{tr("Đã qua ngày áp dụng. Cần quản lý đề xuất lại để duyệt.")}</p>}
      {prices}
      <footer><div><p className="pricing-plan-meta">{row.proposedByName && <>{tr('Người đề xuất')} · {row.proposedByName} · </>}<time dateTime={row.createdAt}>{new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(row.createdAt))}</time></p>
        {row.reason && <p className="pricing-plan-meta">{tr('Lý do')} · {row.reason}</p>}
        {row.reviewNote && <p className="pricing-plan-meta">{tr('Lý do từ chối')} · {row.reviewNote}</p>}</div>
      {row.status === 'PENDING' && <div className="pricing-section-head">
        <RoomsButton variant="outline" onClick={() => openDialog('reject')}>{tr("Từ chối")}</RoomsButton>
        {!row.expired && <RoomsButton onClick={() => openDialog('approve')}>{tr("Duyệt giá")}</RoomsButton>}
      </div>}</footer>
      <ConfirmDialog
        open={dialog === 'approve'}
        title={tr("Duyệt giá mới?")}
        confirmLabel={tr("Xác nhận duyệt")}
        cancelLabel={tr("Quay lại")}
        pending={decide.isPending}
        description={<>
          <p className="pricing-plan-title">{cardTitle(item)}</p>
          {prices}
          <p>{tr("Áp dụng từ")} {formatDate(row.effectiveFrom)}</p>
          {/* PRC-08: fixed sentence, shown on every approval; the FE does not check whether a price would be replaced. */}
          <p>{tr("Duyệt có thể thay thế giá đã duyệt chưa có hiệu lực.")}</p>
          <FormError>{actionError}</FormError>
        </>}
        onConfirm={() => decide.mutate({ action: 'approve' })}
        onClose={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'reject'}
        title={tr("Từ chối đề xuất?")}
        confirmLabel={tr("Xác nhận từ chối")}
        cancelLabel={tr("Quay lại")}
        pending={decide.isPending}
        description={<>
          <TextAreaField label={tr("Lý do từ chối")} rows={3} error={errors.reviewNote?.message} {...register('reviewNote')} />
          <FormError>{actionError}</FormError>
        </>}
        onConfirm={() => void handleSubmit(submitReject)()}
        onClose={() => setDialog(null)}
      />
    </article>
}
