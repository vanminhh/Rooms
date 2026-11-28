import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { FormError, RoomsButton, Spinner, TextField } from '../../components'
import { applyApiError } from '../../shared/form-errors'
import { listManagers } from '../managers/api'
import { AmenityField, LegacyAmenities } from './AmenityField'
import { createBuilding, updateBuilding, updateBuildingNotes } from './api'
import type { BuildingNotesInput, BuildingView, CreateBuildingInput } from './api'
import { SelectField, TextAreaField } from './fields'
import { waterModeLabels } from './labels'
import { buildingFormSchema, buildingNotesFormSchema } from './schemas'
import './buildings.css'

// The form keeps managerId as a select value (converted before the API call); amenities are the ticked catalog codes (BLD-08).
const adminFormSchema = buildingFormSchema.extend({ managerId: z.string(), description: z.string() })
const adminFields = ['code', 'name', 'address', 'district', 'ward', 'waterMode', 'dueDays', 'managerId', 'amenities', 'description'] as const
const notesFormSchema = buildingNotesFormSchema.extend({ description: z.string() })
const notesFields = ['amenities', 'description'] as const

type AdminFormValues = z.infer<typeof adminFormSchema>
type NotesFormValues = z.infer<typeof notesFormSchema>

// Boss creates a building or edits every field (BLD-01, BLD-03). Lock/unlock is a separate control (BLD-06).
export function BuildingForm({ building, onSaved, onCancel }: { building?: BuildingView; onSaved?(saved: BuildingView): void; onCancel?(): void }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState('')
  // shortcut: the manager dropdown reads one page of 100 (the BE maximum); paginate it if the staff list ever grows past that.
  const managers = useQuery({
    queryKey: ['managers', 'options'],
    queryFn: () => listManagers({ limit: 100 }),
  })
  // A locked manager is kept in the list so the current assignment is not shown as empty.
  const managerOptions = (managers.data?.data ?? []).filter(manager => manager.isActive || manager.id === building?.managerId)
  const { control, register, handleSubmit, setError, formState: { errors } } = useForm<AdminFormValues>({
    resolver: zodResolver(adminFormSchema),
    defaultValues: building
      ? {
        code: building.code,
        name: building.name,
        address: building.address,
        district: building.district,
        ward: building.ward,
        waterMode: building.waterMode,
        dueDays: building.dueDays,
        managerId: building.managerId === null ? '' : String(building.managerId),
        amenities: building.amenities,
        description: building.description ?? '',
      }
      // shortcut: 5 is the DB default for due_days (schema.prisma); water mode has no default, so the user picks it.
      : { dueDays: 5, managerId: '', amenities: [], description: '' },
  })

  const save = useMutation({
    mutationFn: (input: CreateBuildingInput) => building ? updateBuilding(building.id, input) : createBuilding(input),
    onSuccess: saved => {
      void queryClient.invalidateQueries({ queryKey: ['buildings'] })
      void queryClient.invalidateQueries({ queryKey: ['managers'] })
      onSaved?.(saved)
    },
  })

  async function onSubmit(values: AdminFormValues) {
    setFormError('')
    const input: CreateBuildingInput = {
      code: values.code,
      name: values.name,
      address: values.address,
      district: values.district,
      ward: values.ward,
      waterMode: values.waterMode,
      dueDays: values.dueDays,
      managerId: values.managerId ? Number(values.managerId) : null,
      amenities: values.amenities,
      description: values.description.trim() || null,
    }
    try {
      await save.mutateAsync(input)
    } catch (error) {
      setFormError(applyApiError(error, setError, adminFields))
    }
  }

  return <form noValidate aria-busy={save.isPending} className="buildings-form" onSubmit={handleSubmit(onSubmit)}>
    <TextField label={tr("Mã tòa")} autoComplete="off" error={errors.code?.message} {...register('code')} />
    <TextField label={tr("Tên tòa")} error={errors.name?.message} {...register('name')} />
    <TextField label={tr("Địa chỉ")} error={errors.address?.message} {...register('address')} />
    <TextField label={tr("Quận/huyện")} error={errors.district?.message} {...register('district')} />
    <TextField label={tr("Phường/xã")} error={errors.ward?.message} {...register('ward')} />
    <SelectField label={tr("Cách tính nước")} error={errors.waterMode?.message} {...register('waterMode')}>
      <option value="">{tr("Chọn cách tính nước")}</option>
      {Object.entries(waterModeLabels).map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}
    </SelectField>
    <TextField label={tr("Số ngày thu (1–31)")} type="number" inputMode="numeric" min={1} max={31} error={errors.dueDays?.message} {...register('dueDays', { valueAsNumber: true })} />
    <SelectField label={tr("Quản lý phụ trách")} error={errors.managerId?.message} {...register('managerId')}>
      <option value="">{tr("Chưa gán quản lý")}</option>
      {managerOptions.map(manager => <option key={manager.id} value={manager.id}>{manager.fullName}{manager.isActive ? '' : tr(' (đã khóa)')}</option>)}
    </SelectField>
    {managers.isError && <FormError>{managers.error.message}</FormError>}
    <Controller control={control} name="amenities" render={({ field }) => <AmenityField value={field.value} onChange={field.onChange} />} />
    {building && <LegacyAmenities building={building} />}
    <TextAreaField label={tr("Mô tả")} rows={4} error={errors.description?.message} {...register('description')} />
    <FormError>{formError}</FormError>
    <div className="buildings-form-actions">
      <RoomsButton type="submit" disabled={save.isPending}>{tr("Lưu")}{save.isPending && <Spinner label={tr("Đang lưu")} />}</RoomsButton>
      {onCancel && <RoomsButton variant="outline" disabled={save.isPending} onClick={onCancel}>{tr("Hủy")}</RoomsButton>}
    </div>
  </form>
}

// Manager edits amenities and description of his own building only (BLD-02).
export function BuildingNotesForm({ building, onSaved, onCancel }: { building: BuildingView; onSaved?(): void; onCancel?(): void }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState('')
  const [saved, setSaved] = useState(false)
  const { control, register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<NotesFormValues>({
    resolver: zodResolver(notesFormSchema),
    defaultValues: { amenities: building.amenities, description: building.description ?? '' },
  })

  const save = useMutation({
    mutationFn: (input: BuildingNotesInput) => updateBuildingNotes(building.id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['buildings'] })
      setSaved(true)
      onSaved?.()
    },
  })

  async function onSubmit(values: NotesFormValues) {
    setFormError('')
    setSaved(false)
    try {
      await save.mutateAsync({ amenities: values.amenities, description: values.description.trim() || null })
    } catch (error) {
      setFormError(applyApiError(error, setError, notesFields))
    }
  }

  return <>
    {saved && <p className="buildings-notice" role="status">{tr("Đã lưu.")}</p>}
    <form noValidate aria-busy={isSubmitting} className="buildings-form" onSubmit={handleSubmit(onSubmit)}>
      <Controller control={control} name="amenities" render={({ field }) => <AmenityField value={field.value} onChange={field.onChange} />} />
      <LegacyAmenities building={building} />
      <TextAreaField label={tr("Mô tả")} rows={4} error={errors.description?.message} {...register('description')} />
      <FormError>{formError}</FormError>
      <div className="buildings-form-actions">
        <RoomsButton type="submit" disabled={isSubmitting}>{tr("Lưu")}{isSubmitting && <Spinner label={tr("Đang lưu")} />}</RoomsButton>
        {onCancel && <RoomsButton variant="outline" disabled={isSubmitting} onClick={onCancel}>{tr("Hủy")}</RoomsButton>}
      </div>
    </form>
  </>
}
