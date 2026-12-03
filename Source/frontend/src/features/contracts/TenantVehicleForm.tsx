import { useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { FormError, RoomsButton, TextField } from '../../components'
import { formatMoney } from '../../shared/formatters'
import { applyApiError } from '../../shared/form-errors'
import { useI18n, type I18nValue } from '../../shared/i18n'
import { useValidationLanguage } from '../auth/useValidationLanguage'
import { SelectField } from '../buildings/fields'
import { invalidateContracts, useContractAction } from './actions'
import { registerMyVehicle } from './api'
import type { ParkingOption, VehicleType } from './types'

const vehicleTypes = ['MOTORBIKE', 'E_BIKE', 'BICYCLE', 'CAR', 'OTHER'] as const satisfies readonly VehicleType[]
const vehicleSchema = (t: I18nValue['t']) => z.object({
  plate: z.string().transform(value => value.replace(/\s/g, '').toUpperCase())
    .pipe(z.string().min(1, t('tenant.plateInvalid')).max(15, t('tenant.plateInvalid'))),
  type: z.enum(vehicleTypes),
  serviceId: z.number().int().min(1, t('tenant.parkingChoose')),
})

export function TenantVehicleForm({ contractId, services, onSaved, onCancel }: {
  contractId: number
  services: ParkingOption[]
  onSaved(): void
  onCancel(): void
}) {
  const { lang, t } = useI18n()
  const client = useQueryClient()
  const action = useContractAction()
  const { register, handleSubmit, trigger, setError, formState: { errors } } = useForm({
    resolver: zodResolver(vehicleSchema(t)),
    defaultValues: { plate: '', type: 'MOTORBIKE' as const, serviceId: 0 },
  })
  useValidationLanguage(lang, errors, trigger)

  if (!services.length) return <p>{t('tenant.parkingUnavailable')}</p>

  return <form className="contracts-form" noValidate aria-busy={action.pending}
    onSubmit={handleSubmit(values => void action.run(async () => {
      await registerMyVehicle(contractId, values)
      await invalidateContracts(client)
      onSaved()
    }, cause => applyApiError(cause, setError, ['plate', 'type', 'serviceId'], lang)))}>
    <fieldset className="contracts-fieldset" disabled={action.pending}>
      <TextField label={t('req.plate')} {...register('plate')} error={errors.plate?.message} autoComplete="off" />
      <SelectField label={t('req.vehicle')} {...register('type')} error={errors.type?.message}>
        {vehicleTypes.map(type => <option key={type} value={type}>{t(`contracts.vehicle.${type}`)}</option>)}
      </SelectField>
      <SelectField label={t('tenant.parkingService')} {...register('serviceId', { valueAsNumber: true })} error={errors.serviceId?.message}>
        <option value="0">{t('tenant.parkingChoose')}</option>
        {services.map(service => <option key={service.id} value={service.id}>
          {service.name}{typeof service.unitPrice === 'number' ? ` · ${t('tenant.parkingRate', { amount: formatMoney(service.unitPrice) })}` : ''}
        </option>)}
      </SelectField>
      <div className="contracts-actions">
        <RoomsButton type="submit" disabled={action.pending}>{t(action.pending ? 'contracts.saving' : 'tenant.parkingRegister')}</RoomsButton>
        <RoomsButton type="button" variant="outline" disabled={action.pending} onClick={onCancel}>{t('common.cancel')}</RoomsButton>
      </div>
    </fieldset>
    {action.error && <FormError>{action.error}</FormError>}
  </form>
}
