import { useRef, useState } from 'react'
import { Controller, useFieldArray, useForm } from 'react-hook-form'
import type { FieldPath } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Checkbox, EditDialog, FormError, RoomsButton, Spinner, TextField } from '../../components'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { useStaffText } from '../../shared/i18n/staff'
import { SelectField, TextAreaField } from '../buildings/fields'
import { getPublicFilters, publicQueryKeys } from '../public/api'
import { newIdempotencyKey } from '../pricing/api'
import { bulkCreateRooms } from './api'
import type { BulkRoomInput, BulkRoomsResult } from './api'
import { applyFirstRoom, bulkRoomsFormSchema, emptyBulkRoom } from './schemas'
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
export function BulkRoomsForm({ buildingId, onSaved, onCancel, cancelLabel }: {
  buildingId: number; onSaved(result: BulkRoomsResult): void; onCancel(): void; cancelLabel?: string
}) {
  const tr = useStaffText()
  const { lang } = useI18n()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState('')
  const sent = useRef<{ payload: string; key: string } | null>(null)
  const catalog = useQuery({ queryKey: publicQueryKeys.filters, queryFn: getPublicFilters })
  const { control, register, handleSubmit, getValues, setError, clearErrors, formState: { errors } } = useForm<BulkRoomsFormValues>({
    resolver: zodResolver(bulkRoomsFormSchema), defaultValues: { rows: [emptyBulkRoom()], effectiveFrom: '' },
  })
  const { fields, append, remove, replace } = useFieldArray({ control, name: 'rows' })
  const save = useMutation({
    mutationFn: (values: BulkRoomsFormValues) => {
      const input = { buildingId, rows: values.rows.map(roomInput), effectiveFrom: values.effectiveFrom || undefined }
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

  async function submit(values: BulkRoomsFormValues) {
    setFormError('')
    clearErrors()
    try { await save.mutateAsync(values) } catch (error) {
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
    }
  }

  return <form className="staff-bulk-rooms" noValidate aria-busy={save.isPending} onSubmit={handleSubmit(submit)}>
    <p>{tr('Nhập mã cho từng phòng. Có thể điền nhanh các thông tin khác từ phòng đầu tiên.')}</p>
    <TextField label={tr('Ngày áp dụng giá (để trống là hôm nay)')} type="date" disabled={save.isPending} error={errors.effectiveFrom?.message} {...register('effectiveFrom')} />
    <div className="staff-bulk-actions">
      <RoomsButton type="button" variant="outline" disabled={save.isPending || fields.length >= 60} onClick={() => append(emptyBulkRoom())}>{tr('Thêm phòng')}</RoomsButton>
      <RoomsButton type="button" variant="outline" disabled={save.isPending || fields.length < 2} onClick={() => { replace(applyFirstRoom(getValues('rows'))); clearErrors() }}>{tr('Áp dụng giống phòng đầu')}</RoomsButton>
      <span>{fields.length}/60</span>
    </div>
    {catalog.isError && <FormError>{catalog.error.message}</FormError>}
    <div className="staff-bulk-list">{fields.map((field, index) => {
      const rowErrors = errors.rows?.[index]
      return <fieldset className="staff-bulk-row" key={field.id} disabled={save.isPending}>
        <legend>{tr('Phòng')} {index + 1}</legend>
        <div className="staff-bulk-row-grid">
          <TextField label={tr('Mã phòng')} autoComplete="off" error={rowErrors?.code?.message} {...register(`rows.${index}.code`)} />
          <TextField label={tr('Tầng')} type="number" min={1} error={rowErrors?.floor?.message} {...register(`rows.${index}.floor`)} />
          <TextField label={tr('Diện tích (m²)')} type="number" step="0.1" min={0.1} error={rowErrors?.areaM2?.message} {...register(`rows.${index}.areaM2`)} />
          <TextField label={tr('Số người tối đa')} type="number" min={1} error={rowErrors?.maxOccupants?.message} {...register(`rows.${index}.maxOccupants`)} />
          <TextField label={tr('Giá phòng (đồng)')} type="number" min={1} error={rowErrors?.price?.message} {...register(`rows.${index}.price`)} />
          <TextField label={tr('Nội thất (cách nhau bằng dấu phẩy)')} error={rowErrors?.furniture?.message} {...register(`rows.${index}.furniture`)} />
          {([['hasBalcony', 'Ban công'], ['hasWindow', 'Cửa sổ'], ['petsAllowed', 'Cho nuôi thú cưng']] as const).map(([name, label]) =>
            <SelectField key={name} label={tr(label)} error={rowErrors?.[name]?.message} {...register(`rows.${index}.${name}`)}>
              <option value="">{tr('Chưa nhập')}</option><option value="true">{tr('Có')}</option><option value="false">{tr('Không')}</option>
            </SelectField>)}
        </div>
        <fieldset className="buildings-amenities" disabled={!catalog.data}>
          <legend className="rooms-field-label">{tr('Loại phòng')}{catalog.isPending ? tr(' (đang tải…)') : ''}</legend>
          <Controller control={control} name={`rows.${index}.roomTypes`} render={({ field: selected }) => <>
            {catalog.data?.roomTypes.map(item => <Checkbox key={item.code} label={lang === 'en' ? item.labelEn || item.label : item.label}
              checked={selected.value.includes(item.code)} onChange={event => selected.onChange(event.target.checked
                ? [...selected.value, item.code] : selected.value.filter(code => code !== item.code))} />)}
          </>} />
          <FormError>{rowErrors?.roomTypes?.message}</FormError>
        </fieldset>
        <details><summary>{tr('Mô tả và ghi chú')}</summary><div className="staff-bulk-row-grid">
          <TextAreaField label={tr('Mô tả')} rows={2} error={rowErrors?.description?.message} {...register(`rows.${index}.description`)} />
          <TextAreaField label={tr('Ghi chú nội bộ')} rows={2} error={rowErrors?.internalNote?.message} {...register(`rows.${index}.internalNote`)} />
        </div></details>
        <RoomsButton type="button" variant="outline" disabled={fields.length === 1} onClick={() => remove(index)}>{tr('Xóa dòng')}</RoomsButton>
      </fieldset>
    })}</div>
    <FormError>{formError || errors.rows?.root?.message}</FormError>
    <div className="staff-bulk-actions">
      <RoomsButton type="submit" disabled={save.isPending}>{tr('Lưu phòng')}{save.isPending && <Spinner label={tr('Đang lưu')} />}</RoomsButton>
      <RoomsButton type="button" variant="outline" disabled={save.isPending} onClick={onCancel}>{cancelLabel ?? tr('Hủy')}</RoomsButton>
    </div>
  </form>
}

export function BulkRoomsDialog({ buildingId, onClose }: { buildingId: number; onClose(): void }) {
  const tr = useStaffText()
  return <EditDialog title={tr('Tạo nhiều phòng')} closeLabel={tr('Đóng biểu mẫu')} onClose={onClose}>
    <BulkRoomsForm buildingId={buildingId} onSaved={onClose} onCancel={onClose} />
  </EditDialog>
}
