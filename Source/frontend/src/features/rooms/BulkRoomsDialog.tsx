import { useId, useRef, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import type { FieldPath } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Checkbox, EditDialog, FormError, RoomsButton, Spinner, TextField } from '../../components'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { useStaffText } from '../../shared/i18n/staff'
import { CurrencyField, SelectField, TextAreaField } from '../buildings/fields'
import { getPublicFilters, publicQueryKeys } from '../public/api'
import { newIdempotencyKey } from '../pricing/api'
import { bulkCreateRooms } from './api'
import type { BulkRoomInput, BulkRoomsResult } from './api'
import { applyFirstRoom, BULK_ROOM_LIMIT, bulkRoomsDraftSchema, bulkRoomsFormSchema, emptyBulkRoom } from './schemas'
import type { BulkRoomRowValues, BulkRoomsFormValues } from './schemas'
import './staff-rooms.css'

const rowFields = new Set(['code', 'floor', 'areaM2', 'maxOccupants', 'furniture', 'description', 'internalNote',
  'roomTypes', 'hasBalcony', 'hasWindow', 'petsAllowed', 'price'])
const triState = (value: '' | 'true' | 'false') => value === '' ? null : value === 'true'

function roomInput(row: BulkRoomRowValues): BulkRoomInput {
  return {
    code: row.code.trim(), floor: Number(row.floor), areaM2: Number(row.areaM2),
    maxOccupants: row.maxOccupants.trim() ? Number(row.maxOccupants) : undefined,
    furniture: row.furniture.split(',').map(item => item.trim()).filter(Boolean),
    description: row.description.trim() || null, internalNote: row.internalNote.trim() || null,
    roomTypes: row.roomTypes, hasBalcony: triState(row.hasBalcony), hasWindow: triState(row.hasWindow),
    petsAllowed: triState(row.petsAllowed), price: row.price.trim() ? Number(row.price) : undefined,
  }
}

// Reused by the standalone dialog and the last step of the building wizard.
export function BulkRoomsForm({ buildingId, onSaved, onCancel, cancelLabel, wizard }: {
  buildingId?: number; onSaved(result: BulkRoomsResult): void; onCancel(): void; cancelLabel?: string
  wizard?: { roomsAllowed: boolean; onCreate?(): Promise<number | null>; onBack(): void; disabled: boolean }
}) {
  const tr = useStaffText()
  const { lang } = useI18n()
  const facilityId = useId()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState('')
  const [floorFilter, setFloorFilter] = useState<number | null>(null)
  const [quickAdd, setQuickAdd] = useState(false)
  const [quickFloor, setQuickFloor] = useState('')
  const [quickCount, setQuickCount] = useState('')
  const sent = useRef<{ payload: string; key: string } | null>(null)
  const submitting = useRef(false)
  const roomsAllowed = wizard?.roomsAllowed ?? true
  const catalog = useQuery({ queryKey: publicQueryKeys.filters, queryFn: getPublicFilters })
  const { control, register, handleSubmit, getValues, setError, clearErrors, formState: { errors, isSubmitting } } = useForm<BulkRoomsFormValues>({
    resolver: zodResolver(wizard?.onCreate ? bulkRoomsDraftSchema : bulkRoomsFormSchema),
    defaultValues: { rows: wizard ? [] : [emptyBulkRoom()], effectiveFrom: '' },
  })
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'rows' })
  const rows = useWatch({ control, name: 'rows' })
  const floors = new Map<number, number>()
  if (wizard) for (const row of rows) {
    const floor = Number(row.floor)
    if (Number.isInteger(floor) && floor > 0) floors.set(floor, (floors.get(floor) ?? 0) + 1)
  }
  const visibleFloor = floorFilter !== null && floors.has(floorFilter) ? floorFilter : null
  const remainingSlots = BULK_ROOM_LIMIT - fields.length
  const canQuickAdd = Number.isInteger(Number(quickFloor)) && Number(quickFloor) > 0 && Number(quickFloor) <= 2147483647 &&
    Number.isInteger(Number(quickCount)) && Number(quickCount) > 0 && Number(quickCount) <= remainingSlots
  const save = useMutation({
    mutationFn: ({ id, values }: { id: number; values: BulkRoomsFormValues }) => {
      const input = { buildingId: id, rows: values.rows.map(roomInput), effectiveFrom: values.effectiveFrom || undefined }
      const payload = JSON.stringify(input)
      if (sent.current?.payload !== payload) sent.current = { payload, key: newIdempotencyKey() }
      return bulkCreateRooms(input, sent.current.key)
    },
    onSuccess: result => {
      for (const key of [['rooms'], ['buildings'], ['public'], ['reports', 'occupancy'], ['room-prices']]) {
        void queryClient.invalidateQueries({ queryKey: key })
      }
      onSaved(result)
    },
  })
  const busy = isSubmitting || save.isPending || !!wizard?.disabled

  function addFloorRows() {
    if (busy || !canQuickAdd) return
    setFloorFilter(null)
    const floor = String(Number(quickFloor))
    append(Array.from({ length: Number(quickCount) }, () => ({ ...emptyBulkRoom(), floor })))
    setQuickAdd(false)
    setQuickCount('')
  }

  async function submit(values: BulkRoomsFormValues) {
    if (submitting.current || wizard?.disabled) return
    submitting.current = true
    setFormError('')
    clearErrors()
    try {
      const id = buildingId ?? await wizard?.onCreate?.()
      if (id != null && roomsAllowed && values.rows.length > 0) await save.mutateAsync({ id, values })
    } catch (error) {
      setFloorFilter(null)
      if (!(error instanceof ApiError)) { setFormError(tr('Không thể lưu danh sách phòng.')); return }
      const remaining: string[] = []
      for (const [key, message] of Object.entries(error.fields ?? {})) {
        const match = /^rows\[(\d+)\]\.([A-Za-z]+)$/.exec(key)
        if (match && Number(match[1]) < fields.length && rowFields.has(match[2])) {
          setError(`rows.${match[1]}.${match[2]}` as FieldPath<BulkRoomsFormValues>, { type: 'server', message })
        } else if (key === 'effectiveFrom') setError('effectiveFrom', { type: 'server', message })
        else remaining.push(message)
      }
      setFormError(remaining.join(' ') || error.message)
    } finally {
      submitting.current = false
    }
  }

  return <form className="staff-bulk-rooms" data-room-wizard={!!wizard || undefined} noValidate aria-busy={busy} onSubmit={event => {
    if (roomsAllowed) void handleSubmit(submit, () => setFloorFilter(null))(event)
    else { event.preventDefault(); void submit({ rows: [], effectiveFrom: '' }) }
  }}>
    {!wizard && <p>{tr('Nhập mã cho từng phòng. Có thể điền nhanh các thông tin khác từ phòng đầu tiên.')}</p>}
    {!roomsAllowed && <p>{tr('Tòa đang khóa. Hãy mở khóa trước khi thêm phòng.')}</p>}
    <div hidden={!roomsAllowed} className="staff-bulk-editor">
    <div className="staff-bulk-toolbar">
    <TextField label={tr(wizard ? 'Ngày áp dụng giá' : 'Ngày áp dụng giá (để trống là hôm nay)')} type="date" disabled={busy}
      aria-describedby={wizard ? `${facilityId}-effective-from-hint` : undefined} error={errors.effectiveFrom?.message} {...register('effectiveFrom')} />
    {wizard && <span id={`${facilityId}-effective-from-hint`} className="rooms-visually-hidden">{tr('Để trống là hôm nay')}</span>}
    <div className="staff-bulk-actions">
      {wizard && <RoomsButton type="button" variant="sand" className="staff-bulk-add-floor" aria-expanded={quickAdd} disabled={busy || remainingSlots < 1} onClick={() => setQuickAdd(value => !value)}>{tr('Tạo nhanh theo tầng')}</RoomsButton>}
      <RoomsButton type="button" variant="outline" className={wizard ? 'staff-bulk-add-room' : undefined} disabled={busy || remainingSlots < 1} onClick={() => { setFloorFilter(null); append(emptyBulkRoom()) }}>{tr(wizard ? 'Thêm 1 phòng' : 'Thêm phòng')}</RoomsButton>
      <RoomsButton type="button" variant="outline" title={wizard ? tr('Áp dụng giống phòng đầu') : undefined} disabled={busy || fields.length < 2}
        onClick={() => { replace(applyFirstRoom(getValues('rows'))); clearErrors() }}>{tr(wizard ? 'Áp dụng mẫu hàng loạt' : 'Áp dụng giống phòng đầu')}</RoomsButton>
      {!wizard && <span className="staff-bulk-count">{fields.length}/{BULK_ROOM_LIMIT}</span>}
    </div>
    {wizard && <div className="staff-bulk-counter"><span className="staff-bulk-count">{tr('{count} / {limit} phòng')
      .replace('{count}', String(fields.length)).replace('{limit}', String(BULK_ROOM_LIMIT))}</span></div>}
    {wizard && quickAdd && <div className="staff-bulk-quick" onKeyDown={event => {
      if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') {
        event.preventDefault()
        addFloorRows()
      }
    }}>
      <TextField label={tr('Tầng')} type="number" min={1} max={2147483647} value={quickFloor} disabled={busy} onChange={event => setQuickFloor(event.target.value)} />
      <TextField label={tr('Số phòng cần thêm')} type="number" min={1} max={remainingSlots} value={quickCount} disabled={busy} onChange={event => setQuickCount(event.target.value)} />
      <RoomsButton type="button" variant="outline" disabled={busy || !canQuickAdd} onClick={addFloorRows}>{tr('Thêm dòng theo tầng')}</RoomsButton>
    </div>}
    </div>
    {catalog.isError && <FormError>{catalog.error.message}</FormError>}
    {wizard && fields.length === 0 && <p className="rooms-empty">{tr('Chưa có phòng. Bạn có thể thêm phòng ngay hoặc bổ sung sau khi tạo tòa.')}</p>}
    {wizard && fields.length > 0 && <div className="staff-bulk-filters" role="group" aria-label={tr('Lọc phòng theo tầng')}>
      <RoomsButton type="button" variant="outline" magnetic={false} aria-pressed={visibleFloor === null} onClick={() => setFloorFilter(null)}>{tr('Tất cả')} ({fields.length})</RoomsButton>
      {[...floors].sort(([a], [b]) => a - b).map(([floor, count]) => <RoomsButton key={floor} type="button" variant="outline" magnetic={false}
        aria-pressed={visibleFloor === floor} onClick={() => setFloorFilter(floor)}>{tr('Tầng')} {floor} ({count})</RoomsButton>)}
    </div>}
    {wizard && fields.length > 0 && <div className="staff-bulk-columns staff-bulk-heading" aria-hidden="true">
      {['Mã phòng', 'Tầng', 'Diện tích (m²)', 'Số người tối đa', 'Giá phòng (đồng)', 'Loại phòng', 'Tiện ích phòng', 'Nội thất', 'Xóa'].map(label => <span key={label}>{tr(label)}</span>)}
    </div>}
    <div className="staff-bulk-list">{fields.map((field, index) => {
      const rowErrors = errors.rows?.[index]
      return <fieldset className="staff-bulk-row" key={field.id} disabled={busy} hidden={visibleFloor !== null && Number(rows[index]?.floor) !== visibleFloor}>
        <legend>{tr('Phòng')} {index + 1}</legend>
        <div className="staff-bulk-row-grid staff-bulk-columns">
          <TextField label={tr('Mã phòng')} autoComplete="off" error={rowErrors?.code?.message} {...register(`rows.${index}.code`)} />
          <TextField label={tr('Tầng')} type="number" min={1} error={rowErrors?.floor?.message}
            {...register(`rows.${index}.floor`, { onChange: () => setFloorFilter(null) })} />
          <TextField label={tr('Diện tích (m²)')} type="number" step="0.1" min={0.1} error={rowErrors?.areaM2?.message} {...register(`rows.${index}.areaM2`)} />
          <TextField label={tr('Số người tối đa')} type="number" min={1} error={rowErrors?.maxOccupants?.message} {...register(`rows.${index}.maxOccupants`)} />
          {wizard ? <Controller control={control} name={`rows.${index}.price`} render={({ field }) => {
            const { onChange, ...rest } = field
            return <CurrencyField label={tr('Giá phòng (đồng)')} error={rowErrors?.price?.message} {...rest} onValueChange={onChange} />
          }} /> : <TextField label={tr('Giá phòng (đồng)')} type="number" min={1} error={rowErrors?.price?.message} {...register(`rows.${index}.price`)} />}
          <TextField label={tr('Nội thất (cách nhau bằng dấu phẩy)')} error={rowErrors?.furniture?.message} {...register(`rows.${index}.furniture`)} />
          <div className="staff-bulk-facilities">{([['hasBalcony', 'Ban công'], ['hasWindow', 'Cửa sổ'], ['petsAllowed', 'Cho nuôi thú cưng']] as const).map(([name, label]) =>
            wizard ? <div className="staff-bulk-facility-field" key={name}>
              <label className="staff-bulk-facility" data-value={rows[index]?.[name] || 'unset'}>
                <select aria-label={tr(label)} aria-invalid={!!rowErrors?.[name]} aria-describedby={rowErrors?.[name] ? `${facilityId}-${index}-${name}` : undefined}
                  {...register(`rows.${index}.${name}`)}>
                  <option value="">{tr('Chưa nhập')}</option><option value="true">{tr('Có')}</option><option value="false">{tr('Không')}</option>
                </select>
                <span aria-hidden="true">{rows[index]?.[name] === 'true' ? '✓ ' : rows[index]?.[name] === 'false' ? '× ' : ''}{tr(label)}</span>
              </label>
              {rowErrors?.[name]?.message && <p className="rooms-field-error" id={`${facilityId}-${index}-${name}`}>{rowErrors[name].message}</p>}
            </div> : <SelectField key={name} label={tr(label)} error={rowErrors?.[name]?.message} {...register(`rows.${index}.${name}`)}>
              <option value="">{tr('Chưa nhập')}</option><option value="true">{tr('Có')}</option><option value="false">{tr('Không')}</option>
            </SelectField>)}</div>
        <details className="staff-bulk-types" open={!wizard || undefined}>
          <summary>{rows[index]?.roomTypes.map(code => {
            const item = catalog.data?.roomTypes.find(type => type.code === code)
            return (lang === 'en' ? item?.labelEn || item?.label : item?.label) ?? code
          }).join(', ') || tr('Loại phòng')}</summary>
        <fieldset className="buildings-amenities" disabled={!catalog.data}>
          <legend className="rooms-field-label">{tr('Loại phòng')}{catalog.isPending ? tr(' (đang tải…)') : ''}</legend>
          <Controller control={control} name={`rows.${index}.roomTypes`} render={({ field: selected }) => <>
            {catalog.data?.roomTypes.map(item => <Checkbox key={item.code} label={lang === 'en' ? item.labelEn || item.label : item.label}
              checked={selected.value.includes(item.code)} onChange={event => selected.onChange(event.target.checked
                ? [...selected.value, item.code] : selected.value.filter(code => code !== item.code))} />)}
          </>} />
          <FormError>{rowErrors?.roomTypes?.message}</FormError>
        </fieldset>
        </details>
          {wizard && <RoomsButton className="staff-bulk-remove" type="button" variant="outline" aria-label={tr('Xóa dòng')} title={tr('Xóa dòng')} onClick={() => remove(index)}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7m4-7v7" />
            </svg>
          </RoomsButton>}
        </div>
        <div className="staff-bulk-row-tools">
          <details><summary>{tr('Mô tả và ghi chú')}</summary><div className="staff-bulk-row-grid">
            <TextAreaField label={tr('Mô tả')} rows={2} error={rowErrors?.description?.message} {...register(`rows.${index}.description`)} />
            <TextAreaField label={tr('Ghi chú nội bộ')} rows={2} error={rowErrors?.internalNote?.message} {...register(`rows.${index}.internalNote`)} />
          </div></details>
          {!wizard && <RoomsButton className="staff-bulk-remove" type="button" variant="outline" disabled={fields.length === 1} onClick={() => remove(index)}>{tr('Xóa dòng')}</RoomsButton>}
        </div>
      </fieldset>
    })}</div>
    </div>
    <FormError>{formError || errors.rows?.root?.message}</FormError>
    <div className={wizard ? 'building-wizard-actions' : 'staff-bulk-actions'}>
      {wizard && <RoomsButton type="button" variant="outline" disabled={busy} onClick={wizard.onBack}>{tr('Quay lại')}</RoomsButton>}
      {wizard && !wizard.onCreate && <RoomsButton type="button" variant="outline" disabled={busy} onClick={onCancel}>{cancelLabel}</RoomsButton>}
      {(roomsAllowed || wizard?.onCreate) && <RoomsButton type="submit" disabled={busy || (!!wizard && !wizard.onCreate && fields.length === 0)}>
        {tr(wizard?.onCreate ? 'Tạo tòa' : 'Lưu phòng')}{busy && <Spinner label={tr('Đang lưu')} />}
      </RoomsButton>}
      {!wizard && <RoomsButton type="button" variant="outline" disabled={busy} onClick={onCancel}>{cancelLabel ?? tr('Hủy')}</RoomsButton>}
    </div>
  </form>
}

export function BulkRoomsDialog({ buildingId, onClose }: { buildingId: number; onClose(): void }) {
  const tr = useStaffText()
  return <EditDialog title={tr('Tạo nhiều phòng')} closeLabel={tr('Đóng biểu mẫu')} onClose={onClose}>
    <BulkRoomsForm buildingId={buildingId} onSaved={onClose} onCancel={onClose} />
  </EditDialog>
}
