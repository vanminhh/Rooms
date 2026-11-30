import { useFieldArray } from 'react-hook-form'
import type { Control, FieldErrors, UseFormRegister } from 'react-hook-form'
import { Checkbox, RoomsButton, TextField } from '../../components'
import { useI18n } from '../../shared/i18n'
import { useStaffText } from '../../shared/i18n/staff'
import type { ServiceView } from '../buildings/api'
import { SelectField } from '../buildings/fields'
import type { CreateContractValues } from './forms'

const types = ['MOTORBIKE', 'E_BIKE', 'BICYCLE', 'CAR', 'OTHER'] as const

export function ContractParkingFields({ control, register, services, errors, loading, disabled }: {
  control: Control<CreateContractValues>; register: UseFormRegister<CreateContractValues>
  services: ServiceView[]; errors: FieldErrors<CreateContractValues>['vehicles']; loading: boolean; disabled: boolean
}) {
  const tr = useStaffText()
  const { t } = useI18n()
  const { fields, append, remove } = useFieldArray({ control, name: 'vehicles' })
  const add = () => append({ plate: '', type: 'MOTORBIKE', serviceId: services.length === 1 ? services[0].id : 0 })
  return <fieldset className="contracts-fieldset" disabled={disabled}>
    <legend>{tr('Gửi xe')}</legend>
    <Checkbox label={tr('Có gửi xe')} checked={fields.length > 0} disabled={!services.length && !fields.length}
      onChange={event => { if (event.target.checked) add(); else remove() }} />
    {!disabled && !loading && services.length === 0 && <p>{tr('Tòa này chưa có dịch vụ gửi xe đang hoạt động.')}</p>}
    {fields.map((field, index) => <fieldset key={field.id} className="contracts-fieldset">
      <legend>{tr('Xe')} {index + 1}</legend>
      <div className="contracts-form-grid">
        <TextField label={tr('Biển số xe')} {...register(`vehicles.${index}.plate`)} error={errors?.[index]?.plate?.message && tr(errors[index].plate.message)} />
        <SelectField label={tr('Loại xe')} {...register(`vehicles.${index}.type`)}>
          {types.map(type => <option key={type} value={type}>{t(`contracts.vehicle.${type}`)}</option>)}
        </SelectField>
        <SelectField label={tr('Dịch vụ gửi xe')} {...register(`vehicles.${index}.serviceId`, { valueAsNumber: true })}
          error={errors?.[index]?.serviceId?.message && tr(errors[index].serviceId.message)}>
          <option value={0}>{tr('Chọn dịch vụ gửi xe')}</option>
          {services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
        </SelectField>
      </div>
      <RoomsButton type="button" variant="outline" onClick={() => remove(index)}>{tr('Bỏ xe')} {index + 1}</RoomsButton>
    </fieldset>)}
    {fields.length > 0 && <RoomsButton type="button" variant="outline" onClick={add}>{tr('Thêm xe')}</RoomsButton>}
  </fieldset>
}
