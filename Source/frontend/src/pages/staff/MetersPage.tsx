import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { ConfirmDialog, ElevatedCard, FormError, RoomsButton, SectionHeading, Spinner, StatusBadge, TextField } from '../../components'
import { buildingIdQuery } from '../../features/buildings/api'
import { useBuildingSelection, type BuildingSelection } from '../../features/buildings/building-selection'
import { useContractAction } from '../../features/contracts/actions'
import type { MeterKind } from '../../features/invoices/types'
import { listDueReadings, recordReadings, uploadMeterPhoto, type DueReading, type ReadingInput } from '../../features/meters/api'
import { todayHanoi } from '../../features/pricing/labels'
import { formatDate } from '../../shared/formatters'
import { useI18n } from '../../shared/i18n'
import '../../features/meters/meters.css'

const KINDS: { kind: MeterKind; label: string }[] = [{ kind: 'ELECTRIC', label: 'Chỉ số điện (kWh)' }, { kind: 'WATER', label: 'Chỉ số nước (m³)' }]
// MTR-11: per-item error codes of the batch; the wording follows the BE error table.
const ITEM_ERRORS: Record<string, string> = {
  METER_VALUE_DECREASED: 'Chỉ số mới nhỏ hơn chỉ số trước',
  CONFLICT_STATE: 'Không lưu được: chỉ số này đã có hoặc hóa đơn vừa thay đổi',
  VALIDATION_FAILED: 'Giá trị hoặc ảnh không hợp lệ',
  OUT_OF_SCOPE: 'Phòng không thuộc tòa bạn quản lý',
  NOT_FOUND: 'Không tìm thấy phòng',
}
type Key = `${number}:${MeterKind}`
const keyOf = (invoiceId: number, kind: MeterKind): Key => `${invoiceId}:${kind}`

function ReadingCard({ row, values, photos, errors, uploading, onValue, onPhoto }: {
  row: DueReading; values: Partial<Record<Key, string>>; photos: Partial<Record<Key, string>>; errors: Partial<Record<Key, string>>; uploading: Key | null
  onValue(key: Key, value: string): void; onPhoto(key: Key, roomId: number, file: File | undefined): void
}) {
  const tr = useStaffText()
  const titleId = `meter-room-${row.invoiceId}`
  return <ElevatedCard className={`meters-card${row.overdue ? ' meters-card--late' : ''}`} role="group" aria-labelledby={`${titleId} ${titleId}-period`}>
    <div className="meters-card-head">
      <div>
        <h3 id={titleId}>{tr("Phòng")} {row.room.code} · {row.building.name}</h3>
        <p id={`${titleId}-period`}>{row.tenant.fullName} {tr("· kỳ")} <time dateTime={row.periodStart}>{formatDate(row.periodStart)}</time>–<wbr /><time dateTime={row.periodEnd}>{formatDate(row.periodEnd)}</time></p>
      </div>
      {row.overdue && <StatusBadge tone="reserved">{tr("Quá ngày chốt")}</StatusBadge>}
    </div>
    {row.reviewRequired && <p className="meters-warning">{tr("Tiêu thụ bất thường, hãy kiểm tra lại chỉ số trước khi phát hành.")}</p>}
    {KINDS.map(({ kind, label }) => {
      const key = keyOf(row.invoiceId, kind)
      const previous = row.previousReadings[kind]
      const historicalWater = kind === 'WATER' && row.building.waterMode === 'PER_PERSON'
      const fields = <>
        <TextField label={tr(label)} name={key} type="number" inputMode="numeric" min="0" step="1" value={values[key] ?? ''} error={errors[key]}
          onChange={event => onValue(key, event.target.value)} />
        <p className="meters-hint">{previous ? `${tr("Mốc trước: ")}${previous.value} (${formatDate(previous.readOn)})` : tr('Chưa có mốc')}
          {historicalWater && tr(' · Nước không tính tiền ở tòa này')}</p>
        <label className="meters-photo">{tr("Ảnh đồng hồ (không bắt buộc)")}
          <input type="file" aria-label={`${tr("Ảnh đồng hồ (không bắt buộc)")} · ${tr(label)}`} accept="image/jpeg,image/png,image/webp" disabled={uploading !== null} onChange={event => onPhoto(key, row.room.id, event.target.files?.[0])} />
        </label>
        {uploading === key && <Spinner label={tr("Đang tải ảnh")} />}
        {photos[key] && <p className="meters-hint">{tr("Đã đính kèm ảnh")}</p>}
      </>
      return historicalWater
        ? <details key={kind} className="meters-history" open={errors[key] ? true : undefined}>
            <summary>{tr(label)}</summary><div className="meters-field">{fields}</div>
          </details>
        : <div key={kind} className="meters-field">{fields}</div>
    })}
  </ElevatedCard>
}

function MetersList({ selection, scope }: { selection: BuildingSelection; scope: string }) {
  const tr = useStaffText()
  const { t } = useI18n()
  const client = useQueryClient()
  const action = useContractAction()
  const [values, setValues] = useState<Partial<Record<Key, string>>>({})
  const [photos, setPhotos] = useState<Partial<Record<Key, string>>>({})
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({})
  const [uploading, setUploading] = useState<Key | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [summary, setSummary] = useState('')
  const query = useQuery({ queryKey: ['meter-readings', 'due', scope, selection], queryFn: () => listDueReadings(buildingIdQuery(selection)) })
  const rows = query.data ?? []
  const readOn = todayHanoi()
  const items: (ReadingInput & { key: Key })[] = rows.flatMap(row => KINDS.flatMap(({ kind }) => {
    const key = keyOf(row.invoiceId, kind)
    const raw = values[key]?.trim()
    return raw ? [{ key, roomId: row.room.id, invoiceId: row.invoiceId, kind, value: Number(raw), readOn, ...(photos[key] ? { photoUrl: photos[key] } : {}) }] : []
  }))
  const enteredPeriods = new Set(items.map(item => item.invoiceId)).size

  async function attach(key: Key, roomId: number, file: File | undefined) {
    if (!file) return
    setUploading(key)
    try { const url = await uploadMeterPhoto(roomId, file); setPhotos(current => ({ ...current, [key]: url })); setErrors(current => ({ ...current, [key]: undefined })) }
    catch (cause) { setErrors(current => ({ ...current, [key]: cause instanceof Error ? cause.message : tr('Tải ảnh lên không thành công') })) }
    finally { setUploading(null) }
  }

  async function save() {
    const sent = items
    await action.run(async () => {
      const results = await recordReadings(sent.map(item => ({ roomId: item.roomId, invoiceId: item.invoiceId, kind: item.kind, value: item.value, readOn: item.readOn, photoUrl: item.photoUrl })))
      const failed: Partial<Record<Key, string>> = {}
      const done = new Set<Key>()
      for (const result of results) {
        const key = sent[result.index].key
        if (result.ok) done.add(key); else failed[key] = tr(ITEM_ERRORS[result.error] ?? 'Không lưu được chỉ số này')
      }
      // Q-P4-55: saved lines leave the list; failed lines keep what was typed and show the error under the field.
      setValues(current => Object.fromEntries(Object.entries(current).filter(([key]) => !done.has(key as Key))))
      setPhotos(current => Object.fromEntries(Object.entries(current).filter(([key]) => !done.has(key as Key))))
      setErrors(failed)
      setSummary(`${done.size}${tr(" chỉ số đã lưu")}${Object.keys(failed).length ? `, ${Object.keys(failed).length}${tr(" chỉ số lỗi")}` : ''}.`)
      setConfirm(false)
      await Promise.all(['meter-readings', 'invoices', 'dashboard', 'notifications'].map(key => client.invalidateQueries({ queryKey: [key] })))
    })
    setConfirm(false)
  }

  if (query.isPending) return <Spinner block label={tr("Đang tải danh sách chốt chỉ số")} />
  if (query.isError) return <div className="meters-state"><FormError>{query.error.message}</FormError><RoomsButton type="button" onClick={() => void query.refetch()}>{tr("Thử lại")}</RoomsButton></div>
  return <>
    {summary && <p role="status" className="meters-summary">{summary}</p>}
    {rows.length === 0
      ? <ElevatedCard className="billing-empty"><p>{tr("Chưa có phòng nào chờ chốt chỉ số.")}</p><Link to="/ql/hoa-don">{tr("Xem hóa đơn")}</Link></ElevatedCard>
      : <div className="meters-list">{rows.map(row => <ReadingCard key={row.invoiceId} row={row} values={values} photos={photos} errors={errors} uploading={uploading}
          onValue={(key, value) => setValues(current => ({ ...current, [key]: value }))} onPhoto={(key, roomId, file) => void attach(key, roomId, file)} />)}</div>}
    {rows.length > 0 && <div className="meters-savebar">
      <span role="status">{t('meters.roomProgress', { entered: enteredPeriods, total: rows.length })}</span>
      <RoomsButton type="button" disabled={items.length === 0 || action.pending || uploading !== null} onClick={() => setConfirm(true)}>
        {action.pending ? tr('Đang lưu') : `${tr("Lưu chỉ số (")}${items.length})`}</RoomsButton>
      {action.error && <FormError>{action.error}</FormError>}
    </div>}
    <ConfirmDialog open={confirm} title={tr("Lưu chỉ số đã nhập?")} confirmLabel={tr("Lưu chỉ số")} pending={action.pending}
      description={<p>{tr("Sẽ lưu")} {items.length} {tr("chỉ số, ngày đọc")} {formatDate(readOn)}{tr(". Phòng đủ chỉ số sẽ được phát hành hóa đơn và gửi cho người thuê ngay.")}</p>}
      onClose={() => { if (!action.pending) setConfirm(false) }} onConfirm={() => void save()} />
  </>
}

// MTR-09..11, D-42, UI-07 (360 px first), Q-P4-55, Q-P4-58, Q-P4-60.
export function MetersPage() {
  const tr = useStaffText()
  const { selectedBuildingId } = useBuildingSelection()
  const { user } = useAuth()
  const scope = authScopeKey(user)
  return <>
    <SectionHeading description={tr("Nhập chỉ số cuối kỳ cho các phòng đang chờ. Phòng quá ngày chốt hiện màu đỏ.")}>{tr("Chốt chỉ số")}</SectionHeading>
    <MetersList key={`${scope}:${selectedBuildingId}`} selection={selectedBuildingId} scope={scope} />
  </>
}
