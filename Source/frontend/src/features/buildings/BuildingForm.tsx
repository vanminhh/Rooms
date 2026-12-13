import { useStaffText } from '../../shared/i18n/staff'
import { useEffect, useState } from 'react'
import { Controller, useForm, useWatch, type UseFormRegisterReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { FormError, ImageUploader, RoomsButton, Spinner, TextField } from '../../components'
import { ApiError } from '../../shared/api'
import { applyApiError } from '../../shared/form-errors'
import { listManagers } from '../managers/api'
import { AmenityField, LegacyAmenities } from './AmenityField'
import { createBuilding, updateBuilding, updateBuildingNotes } from './api'
import type { BuildingNotesInput, BuildingView, CreateBuildingInput, UpdateBuildingInput } from './api'
import { SelectField, TextAreaField } from './fields'
import { waterModeLabels } from './labels'
import { BuildingLocationPicker } from './BuildingLocationPicker'
import { BuildingWardField } from './BuildingWardField'
import type { BuildingPoint } from './building-location'
import { HANOI_WARDS } from './hanoi-wards'
import { uploadBuildingImage } from './upload'
import type { RoomImageAsset } from '../rooms/api'
import { buildingFormSchema, buildingNotesFormSchema } from './schemas'
import './buildings.css'

// The form keeps managerId as a select value (converted before the API call); amenities are the ticked catalog codes (BLD-08).
const adminFormSchema = buildingFormSchema.extend({ managerId: z.string(), description: z.string(), initialStatus: z.enum(['active', 'locked']) })
const adminFields = ['code', 'name', 'address', 'district', 'ward', 'waterMode', 'dueDays', 'managerId', 'amenities', 'description', 'floorCount', 'plannedRoomCount', 'internalNote'] as const
const notesFormSchema = buildingNotesFormSchema.extend({ description: z.string() })
const notesFields = ['amenities', 'description', 'floorCount', 'plannedRoomCount', 'internalNote'] as const

type AdminFormValues = z.infer<typeof adminFormSchema>
type NotesFormValues = z.infer<typeof notesFormSchema>

function locationAddressKey(address?: string, ward?: string) {
  return JSON.stringify([address?.trim() ?? '', ward?.trim() ?? ''])
}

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
export function BuildingForm({ building, initialValues, initialPhotoFile, sources, sourceId, onSourceChange, onNext, onSaved, onCancel, onUploadingChange, onConflict }: {
  building?: BuildingView; initialValues?: CreateBuildingInput; sources?: BuildingView[]; sourceId?: number | null;
  initialPhotoFile?: File | null; onSourceChange?(id: number | null): void; onNext?(input: CreateBuildingInput, photoFile: File | null): void;
  onSaved?(saved: BuildingView): void; onCancel?(): void; onUploadingChange?(uploading: boolean): void; onConflict?(): void
}) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState('')
  const [confirmedLocation, setConfirmedLocation] = useState<{ point: BuildingPoint; addressKey: string } | null>(() => {
    const latitude = initialValues?.latitude ?? building?.latitude, longitude = initialValues?.longitude ?? building?.longitude
    return latitude == null || longitude == null ? null : {
      point: { latitude, longitude },
      addressKey: locationAddressKey(initialValues?.address ?? building?.address, initialValues?.ward ?? building?.ward),
    }
  })
  const [needsConfirmation, setNeedsConfirmation] = useState(false)
  const [locationEdited, setLocationEdited] = useState(false)
  const [initialBuilding] = useState(() => building && ({
    addressKey: locationAddressKey(building.address, building.ward),
    ward: building.ward, district: building.district, updatedAt: building.updatedAt,
  }))
  const [photo, setPhoto] = useState<RoomImageAsset | null | undefined>(initialValues?.photo)
  const [photoFile, setPhotoFile] = useState<File | null>(initialPhotoFile ?? null)
  const [preview, setPreview] = useState<string | null>(() => initialPhotoFile ? URL.createObjectURL(initialPhotoFile) : building?.photoUrl ?? null)
  const [uploading, setUploading] = useState(false)
  useEffect(() => () => { if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview) }, [preview])
  // shortcut: the manager dropdown reads one page of 100 (the BE maximum); paginate it if the staff list ever grows past that.
  const managers = useQuery({
    queryKey: ['managers', 'options'],
    queryFn: () => listManagers({ limit: 100 }),
  })
  // A locked manager is kept in the list so the current assignment is not shown as empty.
  const managerOptions = (managers.data?.data ?? []).filter(manager => manager.isActive || manager.id === building?.managerId)
  const { control, register, handleSubmit, setError, setValue, formState: { errors, dirtyFields } } = useForm<AdminFormValues>({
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
      : initialValues ? { ...planningDefaults(), ...initialValues, initialStatus: initialValues.isActive === false ? 'locked' : 'active',
        managerId: initialValues.managerId == null ? '' : String(initialValues.managerId), amenities: initialValues.amenities ?? [],
        description: initialValues.description ?? '', internalNote: initialValues.internalNote ?? '' }
      : { ...planningDefaults(), initialStatus: 'active', dueDays: 5, managerId: '', amenities: [], description: '', district: '', ward: '', address: '' },
  })

  const initialStatus = useWatch({ control, name: 'initialStatus' })
  const address = useWatch({ control, name: 'address' })
  const ward = useWatch({ control, name: 'ward' })
  const creatingLocked = !building && initialStatus === 'locked'
  const addressKey = locationAddressKey(address, ward)
  const addressChanged = !!initialBuilding && addressKey !== initialBuilding.addressKey
  const position = !needsConfirmation && confirmedLocation?.addressKey === addressKey ? confirmedLocation.point : null
  const legacyWard = initialBuilding?.ward && !HANOI_WARDS.some(item => item.name === initialBuilding.ward) ? initialBuilding.ward : null
  const locationDistrict = initialBuilding && !addressChanged ? initialBuilding.district : ''

  const save = useMutation({
    mutationFn: (input: UpdateBuildingInput) => building ? updateBuilding(building.id, input) : createBuilding(input as CreateBuildingInput),
    onSuccess: saved => {
      void queryClient.invalidateQueries({ queryKey: ['buildings'] })
      void queryClient.invalidateQueries({ queryKey: ['managers'] })
      void queryClient.invalidateQueries({ queryKey: ['public'] })
      onSaved?.(saved)
    },
  })

  async function onSubmit(values: AdminFormValues) {
    setFormError('')
    if ((!building || addressChanged) && !HANOI_WARDS.some(item => item.name === values.ward)) {
      setError('ward', { message: tr('Vui lòng chọn phường/xã hiện hành.') }); return
    }
    if ((!building || addressChanged || needsConfirmation) && !position) { setFormError(tr('Vui lòng xác nhận vị trí tòa trên bản đồ.')); return }
    const input: CreateBuildingInput = {
      ...(initialValues ? { floorCount: values.floorCount, plannedRoomCount: values.plannedRoomCount, internalNote: values.internalNote?.trim() || null } : planningChanges(values, dirtyFields)),
      isActive: creatingLocked ? false : undefined,
      code: values.code,
      name: values.name,
      address: values.address,
      district: locationDistrict,
      ward: values.ward,
      waterMode: values.waterMode,
      dueDays: values.dueDays,
      managerId: !creatingLocked && values.managerId ? Number(values.managerId) : null,
      amenities: values.amenities,
      description: values.description.trim() || null,
      latitude: position?.latitude,
      longitude: position?.longitude,
      photo,
    }
    if (onNext && !building) { onNext(input, photoFile); return }
    try {
      await save.mutateAsync(building ? {
        ...input,
        address: addressChanged ? input.address : undefined,
        ward: addressChanged ? input.ward : undefined,
        district: addressChanged ? input.district : undefined,
        latitude: addressChanged || locationEdited ? input.latitude : undefined,
        longitude: addressChanged || locationEdited ? input.longitude : undefined,
        expectedUpdatedAt: initialBuilding?.updatedAt,
      } : input)
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CONFLICT_STATE' && error.fields?.version) onConflict?.()
      setFormError(applyApiError(error, setError, adminFields))
    }
  }

  return <form noValidate aria-busy={save.isPending || uploading} className="buildings-form" data-building-wizard-info={!!onNext || undefined} onSubmit={handleSubmit(onSubmit)}>
    <fieldset className="buildings-form-fields" disabled={save.isPending || uploading}>
    <div className="building-info-left">
    {onSourceChange && <SelectField name="wizardSource" label={tr('Áp dụng từ tòa')} value={sourceId == null ? '' : String(sourceId)} onChange={event => {
      const source = sources?.find(item => item.id === Number(event.target.value))
      onSourceChange(source?.id ?? null)
      if (source) {
        setValue('amenities', [...source.amenities], { shouldDirty: true })
        setValue('waterMode', source.waterMode, { shouldDirty: true })
        setValue('dueDays', source.dueDays, { shouldDirty: true })
      }
    }}><option value="">{tr('Không chọn tòa nguồn')}</option>
      {sources?.map(source => <option key={source.id} value={source.id}>{source.code} · {source.name}</option>)}
    </SelectField>}
    <div className="building-info-pair building-info-code">
      <TextField label={tr("Mã tòa")} autoComplete="off" required error={errors.code?.message} {...register('code')} />
      <TextField label={tr("Tên tòa")} required error={errors.name?.message} {...register('name')} />
    </div>
    <div className="building-info-pair building-info-address">
    <Controller name="ward" control={control} render={({ field }) => <BuildingWardField value={field.value} legacyWard={legacyWard}
      onChange={next => { field.onChange(next); setNeedsConfirmation(true) }} onBlur={field.onBlur} inputRef={field.ref} error={errors.ward?.message} />} />
    <TextField label={tr('Số nhà, ngõ, đường')} placeholder={tr('Ví dụ: 326 Nguyễn Huy Tưởng')}
      error={errors.address?.message} {...register('address', { onChange: () => setNeedsConfirmation(true) })} />
    </div>
    {confirmedLocation && needsConfirmation && <p role="status">{tr('Địa chỉ đã thay đổi. Vui lòng xác nhận lại vị trí trên bản đồ.')}</p>}
    <BuildingLocationPicker address={address?.trim() && ward?.trim() ? [address, ward, locationDistrict, 'Hà Nội'].filter(Boolean).join(', ') : ''} ward={ward}
      value={position} onChange={(point, normalizedAddress) => {
        const nextAddress = normalizedAddress && (!initialBuilding || addressChanged || needsConfirmation) ? normalizedAddress : address
        if (nextAddress !== address) setValue('address', nextAddress, { shouldDirty: true, shouldValidate: true })
        setConfirmedLocation({ point, addressKey: locationAddressKey(nextAddress, ward) }); setNeedsConfirmation(false); setLocationEdited(true)
      }}
      disabled={save.isPending || uploading} canOpen={!!address?.trim() && !!ward?.trim()} />
    <div className="building-info-pair building-info-water">
    <SelectField label={tr("Cách tính nước")} error={errors.waterMode?.message} {...register('waterMode')}>
      <option value="">{tr("Chọn cách tính nước")}</option>
      {Object.entries(waterModeLabels).map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}
    </SelectField>
    <TextField label={tr(onNext ? 'Số ngày thu' : 'Số ngày thu (1–31)')} title={onNext ? '1–31' : undefined}
      type="number" inputMode="numeric" min={1} max={31} error={errors.dueDays?.message} {...register('dueDays', { valueAsNumber: true })} />
    </div>
    <SelectField disabled={creatingLocked} label={tr("Quản lý phụ trách")} error={errors.managerId?.message} {...register('managerId')}>
      <option value="">{tr("Chưa gán quản lý")}</option>
      {managerOptions.map(manager => <option key={manager.id} value={manager.id}>{manager.fullName}{manager.isActive ? '' : tr(' (đã khóa)')}</option>)}
    </SelectField>
    {managers.isError && <FormError>{managers.error.message}</FormError>}
    </div>
    <div className="building-info-right">
    <div className="building-info-pair building-info-photo-status">
    <fieldset className="building-setup-block building-info-photo" disabled={save.isPending}><legend>{tr('Ảnh ngoài tòa')}</legend>
      <ImageUploader images={preview ? [{ id: 1, url: preview, alt: tr('Ảnh ngoài tòa') }] : []} maxImages={1} maxBytes={5_000_000} compact={!!onNext}
        accept="image/jpeg,image/png,image/webp" translate={tr}
        onUpload={async file => { setUploading(true); onUploadingChange?.(true); try { const asset = await uploadBuildingImage(file); setPhoto(asset); setPhotoFile(file); setPreview(URL.createObjectURL(file)) } finally { setUploading(false); onUploadingChange?.(false) } }}
        onDelete={async () => { setPhoto(null); setPhotoFile(null); setPreview(null) }} />
    </fieldset>
    {!building && <fieldset className="building-initial-status"><legend>{tr('Trạng thái hoạt động')}</legend>
      <label><input type="radio" value="active" {...register('initialStatus')} /> {tr('Đang hoạt động')}</label>
      <label><input type="radio" value="locked" {...register('initialStatus')} /> {tr('Tạm khóa')}</label>
    </fieldset>}
    </div>
    <Controller control={control} name="amenities" render={({ field }) => <AmenityField value={field.value} onChange={field.onChange} />} />
    {building && <LegacyAmenities building={building} />}
    <TextAreaField label={tr("Mô tả")} rows={4} error={errors.description?.message} {...register('description')} />
    <PlanningFields register={register} errors={errors} />
    </div>
    <FormError>{formError}</FormError>
    </fieldset>
    <div className={onNext ? 'building-wizard-actions' : 'buildings-form-actions'}>
      {onNext && onCancel && <RoomsButton type="button" variant="outline" disabled={save.isPending || uploading} onClick={onCancel}>{tr("Hủy")}</RoomsButton>}
      <RoomsButton type="submit" disabled={save.isPending || uploading}>{building ? tr("Lưu") : onNext ? tr('Tiếp tục') : tr("Tạo tòa nhà")}{save.isPending && <Spinner label={tr("Đang lưu")} />}</RoomsButton>
      {!onNext && onCancel && <RoomsButton type="button" variant="outline" disabled={save.isPending || uploading} onClick={onCancel}>{tr("Hủy")}</RoomsButton>}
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
