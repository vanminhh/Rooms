import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { EditDialog, FormError, RoomsButton, TextField } from '../../components'
import { useI18n } from '../../shared/i18n'
import { ApiError } from '../../shared/api'
import { createServiceInquiry, serviceKeys, type ServiceInquiryInput, type ServiceKey } from '../requests/service-inquiries-api'
import { usePublicBuildings } from './usePublicBuildings'

export function ServiceInquiryDialog({ initialService, onClose }: { initialService: ServiceKey | 'general'; onClose(): void }) {
  const { t } = useI18n()
  const buildingDirectory = usePublicBuildings()
  const buildings = buildingDirectory.data ?? []
  const [reference, setReference] = useState<number | null>(null)
  const [error, setError] = useState('')
  const required = t('services.inquiry.required')
  const schema = z.object({
    serviceKey: z.enum(serviceKeys, { error: required }),
    customerName: z.string().trim().min(1, required).max(100),
    phone: z.string().trim().regex(/^0[0-9]{9}$/, t('services.inquiry.phoneInvalid')),
    buildingCode: z.string().refine(value => buildings.some(building => building.code === value), required),
    roomCode: z.string().trim().min(1, required).max(10),
    note: z.string().trim().min(1, required).max(2000),
  })
  const { register, handleSubmit, formState: { errors, isValid, isSubmitting } } = useForm<ServiceInquiryInput>({
    resolver: zodResolver(schema), mode: 'onChange',
    defaultValues: { serviceKey: initialService === 'general' ? undefined : initialService,
      customerName: '', phone: '', buildingCode: '', roomCode: '', note: '' },
  })
  async function send(values: ServiceInquiryInput) {
    setError('')
    try {
      const result = await createServiceInquiry(values)
      if (!result.received) throw new Error(t('services.inquiry.failed'))
      setReference(result.reference)
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'SERVICE_ROOM_PHONE_MISMATCH'
        ? t('services.inquiry.mismatch') : caught instanceof Error ? caught.message : t('services.inquiry.failed'))
    }
  }
  return <EditDialog title={t('services.request')} onClose={onClose} closeLabel={t('nav.close')}>
    {reference !== null ? <div className="public-service-inquiry" role="status">
      <h3>{t('services.inquiry.success')}</h3>
      <p>{t('services.inquiry.received', { reference })}</p>
      <RoomsButton onClick={onClose}>{t('nav.close')}</RoomsButton>
    </div> : <form className="public-service-inquiry" aria-busy={isSubmitting} onChange={() => setError('')} onSubmit={handleSubmit(send)}>
      <p id="service-inquiry-help">{t('services.inquiry.help')}</p>
      <fieldset disabled={isSubmitting} className="public-service-fields">
        <label className="rooms-field"><span className="rooms-field-label">{t('services.inquiry.service')}</span>
          <select {...register('serviceKey')} required defaultValue={initialService === 'general' ? '' : initialService} className="rooms-field-input" aria-invalid={!!errors.serviceKey}>
            <option value="" disabled>{t('services.inquiry.chooseService')}</option>
            {serviceKeys.map(key => <option key={key} value={key}>{t(`services.${key}.title`)}</option>)}
          </select>
        </label>
        <TextField {...register('customerName')} label={t('auth.fullName')} autoComplete="name" required maxLength={100} error={errors.customerName?.message} />
        <TextField {...register('phone')} type="tel" label={t('home.invitation.phone')} autoComplete="tel" required inputMode="numeric" pattern="0[0-9]{9}" maxLength={10} error={errors.phone?.message} />
        <label className="rooms-field"><span className="rooms-field-label">{t('services.inquiry.building')}</span>
          <select {...register('buildingCode')} defaultValue="" required disabled={buildingDirectory.isPending || buildingDirectory.isError} className="rooms-field-input" aria-invalid={!!errors.buildingCode}>
            <option value="" disabled>{t('services.inquiry.chooseBuilding')}</option>
            {buildings.map(building => <option key={building.code} value={building.code}>{building.name} · {building.code}</option>)}
          </select>
        </label>
        {buildingDirectory.isPending && <p role="status">{t('buildings.directory.loading')}</p>}
        {buildingDirectory.isError && <div role="alert"><p>{t('buildings.directory.error')}</p>
          <RoomsButton type="button" variant="outline" onClick={() => void buildingDirectory.refetch()}>{t('common.retry')}</RoomsButton></div>}
        <TextField {...register('roomCode')} label={t('services.inquiry.room')} required maxLength={10} error={errors.roomCode?.message} />
        <label className="rooms-field"><span className="rooms-field-label">{t('services.inquiry.details')}</span>
          <textarea {...register('note')} required rows={3} maxLength={2000} className="rooms-field-input" aria-invalid={!!errors.note} />
        </label>
      </fieldset>
      <FormError>{error}</FormError>
      <RoomsButton type="submit" disabled={!isValid || isSubmitting} aria-describedby="service-inquiry-help">
        {t(isSubmitting ? 'services.inquiry.sending' : 'services.inquiry.send')}
      </RoomsButton>
    </form>}
  </EditDialog>
}
