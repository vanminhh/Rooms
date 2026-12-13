import { useImperativeHandle, useMemo, useState, type Ref } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import type { Control, FieldError, FieldErrors, UseFormRegister } from 'react-hook-form'
import { toNestErrors } from '@hookform/resolvers'
import { zodResolver } from '@hookform/resolvers/zod'
import { Checkbox, RoomsButton, TextField } from '../../components'
import type { ApiError } from '../../shared/api'
import { useStaffText } from '../../shared/i18n/staff'
import { SelectField } from './fields'
import type { BuildingOverride, CreateBuildingInput } from './api'
import { buildingSetupSchema } from './building-setup'
import type { BuildingSetupDraft } from './building-setup'
import { BuildingSettingFields } from './BuildingSettingFields'
import { buildingSettingKeys, buildingSettingNames, emptyBuildingSetting, normalizeBuildingSetting } from './building-settings'
export type SetupPayload = Pick<CreateBuildingInput, 'services' | 'utilityRates' | 'settingOverrides'>
export interface BuildingSetupStepHandle { goBack(): void }

function UtilityFields({ index, control, register, errors, disabled, onRemove }: {
  index: number; control: Control<BuildingSetupDraft>; register: UseFormRegister<BuildingSetupDraft>;
  errors?: FieldErrors<BuildingSetupDraft>['utilityRates']; disabled: boolean; onRemove(): void
}) {
  const tr = useStaffText()
  const { fields, append, remove } = useFieldArray({ control, name: `utilityRates.${index}.tiers` })
  const kind = useWatch({ control, name: `utilityRates.${index}.kind` })
  return <fieldset className="building-setup-block" disabled={disabled}><legend>{tr(kind === 'ELECTRIC' ? 'Giá điện' : 'Giá nước')}</legend>
    {fields.map((field, tierIndex) => <div className="building-setup-tier" key={field.id}>
      <strong>{tr('Bậc')} {tierIndex + 1}</strong>
      <TextField label={tr('Đến mức (để trống ở bậc cuối)')} type="number" min={1} disabled={disabled} error={errors?.[index]?.tiers?.[tierIndex]?.upTo?.message}
        {...register(`utilityRates.${index}.tiers.${tierIndex}.upTo`)} />
      <TextField label={tr('Đơn giá (đồng)')} type="number" min={0} disabled={disabled} error={errors?.[index]?.tiers?.[tierIndex]?.unitPrice?.message}
        {...register(`utilityRates.${index}.tiers.${tierIndex}.unitPrice`)} />
      {kind === 'ELECTRIC' && fields.length > 1 && <RoomsButton type="button" variant="outline" disabled={disabled} onClick={() => remove(tierIndex)}>{tr('Xóa bậc')}</RoomsButton>}
    </div>)}
    {kind === 'ELECTRIC' && <RoomsButton type="button" variant="outline" disabled={disabled} onClick={() => append({ upTo: '', unitPrice: '' })}>{tr('Thêm bậc')}</RoomsButton>}
    <RoomsButton type="button" variant="outline" disabled={disabled} onClick={onRemove}>{tr('Bỏ đơn giá này')}</RoomsButton>
  </fieldset>
}

export function BuildingSetupStep({ initial, initialOverrides = [], onBack, onNext, serverError, navigationRef }: {
  initial: BuildingSetupDraft; initialOverrides?: BuildingOverride[]
  onBack(draft: BuildingSetupDraft, overrides: BuildingOverride[]): void
  onNext(payload: SetupPayload, draft: BuildingSetupDraft, overrides: BuildingOverride[]): void
  serverError?: ApiError
  navigationRef?: Ref<BuildingSetupStepHandle>
}) {
  const tr = useStaffText()
  const [overrides, setOverrides] = useState<BuildingOverride[]>(() => initialOverrides.map(entry => ({ ...entry, value: { ...entry.value } })))
  const serverFields = useMemo(() => {
    if (!serverError) return
    const fields: Record<string, FieldError> = {}
    for (const [name, message] of Object.entries(serverError.fields ?? {})) {
      const path = name.replace(/\[(\d+)\]/g, '.$1')
      if (/^(services|utilityRates)\.\d+\.(name|unit|unitPrice|kind|tiers)(\.\d+\.(tierNo|upTo|unitPrice))?$/.test(path)) {
        fields[path] = { type: 'server', message }
      }
    }
    return toNestErrors<BuildingSetupDraft>(fields, { fields: {}, shouldUseNativeValidation: false })
  }, [serverError])
  const { control, register, handleSubmit, getValues, formState: { errors, isSubmitting } } = useForm<BuildingSetupDraft>({
    resolver: zodResolver(buildingSetupSchema), defaultValues: initial,
    errors: serverFields,
  })
  const services = useFieldArray({ control, name: 'services' })
  const rates = useFieldArray({ control, name: 'utilityRates' })
  const includeRates = useWatch({ control, name: 'includeUtilityRates' })
  const currentRates = useWatch({ control, name: 'utilityRates' })
  useImperativeHandle(navigationRef, () => ({
    goBack() { if (!isSubmitting) onBack(getValues(), overrides) },
  }), [getValues, isSubmitting, onBack, overrides])

  function submit(values: BuildingSetupDraft) {
    onNext({
        services: values.services.map(service => ({ name: service.name, unit: service.unit,
          unitPrice: service.unitPrice.trim() ? Number(service.unitPrice) : undefined })),
        utilityRates: values.includeUtilityRates ? values.utilityRates.map(rate => ({ kind: rate.kind,
          tiers: rate.tiers.map((item, index) => ({ tierNo: index + 1, upTo: item.upTo.trim() ? Number(item.upTo) : null, unitPrice: Number(item.unitPrice) })) })) : undefined,
        settingOverrides: overrides.map(entry => ({ key: entry.key, value: normalizeBuildingSetting(entry.key, entry.value) })),
    }, values, overrides)
  }

  return <form className="building-setup" noValidate aria-busy={isSubmitting} onSubmit={handleSubmit(submit)}>
    <p>{tr('Kiểm tra và chỉnh sửa dịch vụ, đơn giá trước khi tạo tòa.')}</p>
    <div className="building-setup-columns">
    <section className="building-setup-column">
    <h3>{tr('Dịch vụ')}</h3>
    {services.fields.length > 0 && <div className="building-service-columns building-service-header" aria-hidden="true">
      <span>{tr('Tên dịch vụ')}</span><span>{tr('Đơn vị')}</span><span>{tr('Đơn giá (đồng)')}</span>
    </div>}
    {services.fields.map((field, index) => <fieldset className="building-service-columns building-service-row" key={field.id} disabled={isSubmitting}
      aria-label={`${tr('Dịch vụ')} ${index + 1}`}>
        <TextField label={tr('Tên dịch vụ')} error={errors.services?.[index]?.name?.message} {...register(`services.${index}.name`)} />
        <SelectField label={tr('Đơn vị')} error={errors.services?.[index]?.unit?.message} {...register(`services.${index}.unit`)}>
          <option value="ROOM">{tr('Phòng')}</option><option value="PERSON">{tr('Người')}</option><option value="VEHICLE">{tr('Xe')}</option>
        </SelectField>
        <TextField label={tr('Đơn giá (đồng)')} type="number" min={0} placeholder={tr('Chưa có giá')} error={errors.services?.[index]?.unitPrice?.message} {...register(`services.${index}.unitPrice`)} />
      <RoomsButton type="button" variant="outline" className="building-service-remove" aria-label={`${tr('Xóa dòng')} ${index + 1}`}
        onClick={() => services.remove(index)}><span aria-hidden="true">×</span></RoomsButton>
    </fieldset>)}
    <RoomsButton type="button" variant="outline" disabled={isSubmitting} onClick={() => services.append({ name: '', unit: 'ROOM', unitPrice: '' })}>{tr('Thêm dịch vụ')}</RoomsButton>
    <Checkbox label={tr('Áp dụng cả giá điện, nước')} disabled={isSubmitting} {...register('includeUtilityRates')} />
    {includeRates && <>
      <div className="building-utility-grid">{rates.fields.map((field, index) => <UtilityFields key={field.id} index={index} control={control} register={register} errors={errors.utilityRates} disabled={isSubmitting} onRemove={() => rates.remove(index)} />)}</div>
      <div className="building-setup-actions">{(['ELECTRIC', 'WATER'] as const).map(kind => <RoomsButton type="button" variant="outline" key={kind} disabled={isSubmitting || currentRates.some(rate => rate.kind === kind)}
        onClick={() => rates.append({ kind, tiers: [{ upTo: '', unitPrice: '' }] })}>{tr(kind === 'ELECTRIC' ? 'Thêm giá điện' : 'Thêm giá nước')}</RoomsButton>)}</div>
    </>}
    </section>
    <section className="building-setup-column">
    <h3>{tr('Cài đặt riêng cho tòa')}</h3>
    {buildingSettingKeys.map(kind => {
      const entry = overrides.find(item => item.key === kind)
      return <fieldset className="building-setup-block" key={kind} disabled={isSubmitting}>
        <legend>{tr(buildingSettingNames[kind])}</legend>
        <Checkbox name={`settingOverrides.${kind}.enabled`} label={tr('Dùng cài đặt riêng cho tòa này')} disabled={isSubmitting} checked={!!entry}
          onChange={event => setOverrides(current => event.target.checked
            ? [...current, { key: kind, value: emptyBuildingSetting(kind) }]
            : current.filter(item => item.key !== kind))} />
        {entry ? <BuildingSettingFields kind={kind} value={entry.value} disabled={isSubmitting}
          onChange={value => setOverrides(current => current.map(item => item.key === kind ? { ...item, value } : item))} />
          : <p>{tr('Đang dùng cài đặt mặc định toàn hệ thống.')}</p>}
      </fieldset>
    })}
    </section>
    </div>
    <div className="building-wizard-actions">
      <RoomsButton type="button" variant="outline" disabled={isSubmitting} onClick={() => onBack(getValues(), overrides)}>{tr('Quay lại')}</RoomsButton>
      <RoomsButton type="submit" disabled={isSubmitting}>{tr('Tiếp tục')}</RoomsButton>
    </div>
  </form>
}
