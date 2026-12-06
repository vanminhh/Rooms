import { useStaffText } from '../../shared/i18n/staff'
import { useState } from 'react'
import { Controller, useForm, useWatch, type UseFormRegisterReturn } from 'react-hook-form'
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
const adminFormSchema = buildingFormSchema.extend({ managerId: z.string(), description: z.string(), initialStatus: z.enum(['active', 'locked']) })
const adminFields = ['code', 'name', 'address', 'district', 'ward', 'waterMode', 'dueDays', 'managerId', 'amenities', 'description', 'floorCount', 'plannedRoomCount', 'internalNote'] as const
const notesFormSchema = buildingNotesFormSchema.extend({ description: z.string() })
const notesFields = ['amenities', 'description', 'floorCount', 'plannedRoomCount', 'internalNote'] as const

type AdminFormValues = z.infer<typeof adminFormSchema>
type NotesFormValues = z.infer<typeof notesFormSchema>

const optionalNumber = { setValueAs: (value: string | number | null) => value === '' || value == null ? null : Number(value) }
type PlanningField = 'floorCount' | 'plannedRoomCount' | 'internalNote'

function PlanningFields({ register, errors }: {
  register(name: PlanningField, options?: typeof optionalNumber): UseFormRegisterReturn
  errors: Partial<Record<PlanningField, { message?: string }>>
}) {
  const tr = useStaffText()
  return <>
    <TextField label={tr('Số tầng')} type="number" min={1} step={1} placeholder="6"
      error={errors.floorCount?.message} {...register('floorCount', optionalNumber)} />
    <TextField label={tr('Số phòng dự kiến')} type="number" min={0} step={1} placeholder="24"
      error={errors.plannedRoomCount?.message} {...register('plannedRoomCount', optionalNumber)} />
    <TextAreaField label={tr('Ghi chú nội bộ')} rows={3} error={errors.internalNote?.message} {...register('internalNote')} />
  </>
}

function planningDefaults(building?: BuildingView) {
  return { floorCount: building?.floorCount ?? null, plannedRoomCount: building?.plannedRoomCount ?? null, internalNote: building?.internalNote ?? '' }
}

function planningChanges(values: NotesFormValues, changed: Partial<Record<PlanningField, boolean>>) {
  return { floorCount: changed.floorCount ? values.floorCount ?? null : undefined,
    plannedRoomCount: changed.plannedRoomCount ? values.plannedRoomCount ?? null : undefined,
    internalNote: changed.internalNote ? values.internalNote?.trim() || null : undefined }
}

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
  const { control, register, handleSubmit, setError, formState: { errors, dirtyFields } } = useForm<AdminFormValues>({
    resolver: zodResolver(adminFormSchema),
    defaultValues: building
      ? {
        ...planningDefaults(building),
        initialStatus: building.isActive ? 'active' : 'locked',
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
      : { ...planningDefaults(), initialStatus: 'active', dueDays: 5, managerId: '', amenities: [], description: '' },
  })

  const initialStatus = useWatch({ control, name: 'initialStatus' })
  const creatingLocked = !building && initialStatus === 'locked'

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
      ...planningChanges(values, dirtyFields),
      isActive: creatingLocked ? false : undefined,
      code: values.code,
      name: values.name,
      address: values.address,
      district: values.district,
      ward: values.ward,
      waterMode: values.waterMode,
      dueDays: values.dueDays,
      managerId: !creatingLocked && values.managerId ? Number(values.managerId) : null,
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
    <SelectField disabled={creatingLocked} label={tr("Quản lý phụ trách")} error={errors.managerId?.message} {...register('managerId')}>
      <option value="">{tr("Chưa gán quản lý")}</option>
      {managerOptions.map(manager => <option key={manager.id} value={manager.id}>{manager.fullName}{manager.isActive ? '' : tr(' (đã khóa)')}</option>)}
    </SelectField>
    {!building && <fieldset className="building-initial-status"><legend>{tr('Trạng thái hoạt động')}</legend>
      <label><input type="radio" value="active" {...register('initialStatus')} /> {tr('Đang hoạt động')}</label>
      <label><input type="radio" value="locked" {...register('initialStatus')} /> {tr('Tạm khóa')}</label>
    </fieldset>}
    {managers.isError && <FormError>{managers.error.message}</FormError>}
    <Controller control={control} name="amenities" render={({ field }) => <AmenityField value={field.value} onChange={field.onChange} />} />
    {building && <LegacyAmenities building={building} />}
    <TextAreaField label={tr("Mô tả")} rows={4} error={errors.description?.message} {...register('description')} />
    <PlanningFields register={register} errors={errors} />
    <FormError>{formError}</FormError>
    <div className="buildings-form-actions">
      <RoomsButton type="submit" disabled={save.isPending}>{building ? tr("Lưu") : tr("Tạo tòa nhà")}{save.isPending && <Spinner label={tr("Đang lưu")} />}</RoomsButton>
      {onCancel && <RoomsButton variant="outline" disabled={save.isPending} onClick={onCancel}>{tr("Hủy")}</RoomsButton>}
    </div>
  </form>
}

// Assigned managers can edit amenities, the public description and staff planning details (BLD-02).
export function BuildingNotesForm({ building, onSaved, onCancel }: { building: BuildingView; onSaved?(): void; onCancel?(): void }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState('')
  const [saved, setSaved] = useState(false)
  const { control, register, handleSubmit, setError, formState: { errors, isSubmitting, dirtyFields } } = useForm<NotesFormValues>({
    resolver: zodResolver(notesFormSchema),
    defaultValues: { ...planningDefaults(building), amenities: building.amenities, description: building.description ?? '' },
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
      await save.mutateAsync({ ...planningChanges(values, dirtyFields), amenities: values.amenities, description: values.description.trim() || null })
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
      <PlanningFields register={register} errors={errors} />
      <FormError>{formError}</FormError>
      <div className="buildings-form-actions">
        <RoomsButton type="submit" disabled={isSubmitting}>{tr("Lưu")}{isSubmitting && <Spinner label={tr("Đang lưu")} />}</RoomsButton>
        {onCancel && <RoomsButton variant="outline" disabled={isSubmitting} onClick={onCancel}>{tr("Hủy")}</RoomsButton>}
      </div>
    </form>
  </>
}
