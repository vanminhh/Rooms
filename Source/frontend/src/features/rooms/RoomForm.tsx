import { useI18n } from '../../shared/i18n'
import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormError, RoomsButton, Spinner, TextField } from '../../components'
import { applyApiError } from '../../shared/form-errors'
import { SelectField, TextAreaField } from '../buildings/fields'
import { getPublicFilters, publicQueryKeys } from '../public/api'
import { createRoom, updateRoom } from './api'
import type { RoomType, RoomView } from './api'
import { roomFormSchema } from './schemas'
import type { RoomFormValues } from './schemas'
import './staff-rooms.css'

const roomFields = ['code', 'floor', 'areaM2', 'maxOccupants', 'internalNote'] as const

// "ghế, bàn" becomes ["ghế", "bàn"]; the API takes lists for furniture.
function toList(text: string): string[] {
  return text.split(',').map(item => item.trim()).filter(Boolean)
}

// ROOM-10: '' (chưa nhập) is null on the wire, which is not the same as "Không" (false).
const triState = (value: boolean | null): '' | 'true' | 'false' => (value === null ? '' : value ? 'true' : 'false')
const fromTriState = (value: '' | 'true' | 'false'): boolean | null => (value === '' ? null : value === 'true')

// Create (room undefined) or edit one room (ROOM-01). The room's building is fixed by the caller.
export function RoomForm({ buildingId, room, onSaved, onCancel }: { buildingId: number; room?: RoomView; onSaved?(saved: RoomView): void; onCancel(): void }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState('')
  const { lang } = useI18n()
  const catalog = useQuery({ queryKey: publicQueryKeys.filters, queryFn: getPublicFilters })
  const { register, handleSubmit, setError, formState: { errors, dirtyFields } } = useForm<RoomFormValues>({
    resolver: zodResolver(roomFormSchema),
    defaultValues: room
      ? {
        code: room.code,
        internalNote: room.internalNote ?? '',
        floor: room.floor,
        areaM2: room.areaM2,
        maxOccupants: room.maxOccupants,
        furniture: room.furniture.join(', '),
        description: room.description ?? '',
        roomType: room.roomType ?? '',
        hasBalcony: triState(room.hasBalcony),
        hasWindow: triState(room.hasWindow),
        petsAllowed: triState(room.petsAllowed),
      }
      // shortcut: 2 is the BE default when maxOccupants is omitted (rooms.service create).
      : { internalNote: '', maxOccupants: 2, furniture: '', description: '', roomType: '', hasBalcony: '', hasWindow: '', petsAllowed: '' },
  })

  const save = useMutation({
    mutationFn: (values: RoomFormValues) => {
      const input = {
        code: values.code,
        floor: values.floor,
        areaM2: values.areaM2,
        maxOccupants: values.maxOccupants,
        furniture: toList(values.furniture),
        internalNote: dirtyFields.internalNote ? values.internalNote?.trim() || null : undefined,
        description: values.description.trim() || null,
        roomType: (values.roomType || null) as RoomType | null,
        hasBalcony: fromTriState(values.hasBalcony),
        hasWindow: fromTriState(values.hasWindow),
        petsAllowed: fromTriState(values.petsAllowed),
      }
      return room ? updateRoom(room.id, input) : createRoom({ buildingId, ...input })
    },
    onSuccess: saved => onSaved?.(saved),
    // After success or a 409 (capacity, locked building, duplicate code) the list refetches what the server kept.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['rooms'] })
      void queryClient.invalidateQueries({ queryKey: ['buildings'] })
      void queryClient.invalidateQueries({ queryKey: ['reports', 'occupancy'] })
    },
  })

  async function onSubmit(values: RoomFormValues) {
    setFormError('')
    try {
      await save.mutateAsync(values)
    } catch (error) {
      setFormError(applyApiError(error, setError, roomFields))
    }
  }

  return <form noValidate aria-busy={save.isPending} className="staff-room-form" onSubmit={handleSubmit(onSubmit)}>
    <TextField label={tr("Mã phòng")} autoComplete="off" error={errors.code?.message} {...register('code')} />
    <TextField label={tr("Tầng")} type="number" inputMode="numeric" min={1} error={errors.floor?.message} {...register('floor', { valueAsNumber: true })} />
    <TextField label={tr("Diện tích (m²)")} type="number" inputMode="decimal" step="0.1" min={0.1} max={9999.9} error={errors.areaM2?.message} {...register('areaM2', { valueAsNumber: true })} />
    <TextField label={tr("Số người tối đa")} type="number" inputMode="numeric" min={1} error={errors.maxOccupants?.message} {...register('maxOccupants', { valueAsNumber: true })} />
    <TextField label={tr("Nội thất (cách nhau bằng dấu phẩy)")} autoComplete="off" {...register('furniture')} />
    <SelectField label={tr("Loại phòng")} error={errors.roomType?.message} {...register('roomType')}>
      <option value="">{tr("Chưa nhập")}</option>
      {catalog.data?.roomTypes.map(item => <option key={item.code} value={item.code}>{lang === 'en' ? item.labelEn || item.label : item.label}</option>)}
    </SelectField>
    {([['hasBalcony', tr('Ban công')], ['hasWindow', tr('Cửa sổ')], ['petsAllowed', tr('Cho nuôi thú cưng')]] as const).map(([name, label]) =>
      <SelectField key={name} label={label} error={errors[name]?.message} {...register(name)}>
        <option value="">{tr("Chưa nhập")}</option>
        <option value="true">{tr("Có")}</option>
        <option value="false">{tr("Không")}</option>
      </SelectField>)}
    <TextAreaField label={tr("Mô tả")} rows={4} {...register('description')} />
    <TextAreaField label={tr('Ghi chú nội bộ')} rows={3} error={errors.internalNote?.message} {...register('internalNote')} />
    <FormError>{formError}</FormError>
    <div className="staff-room-form-actions">
      <RoomsButton type="submit" disabled={save.isPending}>{tr("Lưu")}{save.isPending && <Spinner label={tr("Đang lưu")} />}</RoomsButton>
      <RoomsButton variant="outline" disabled={save.isPending} onClick={onCancel}>{tr("Hủy")}</RoomsButton>
    </div>
  </form>
}
