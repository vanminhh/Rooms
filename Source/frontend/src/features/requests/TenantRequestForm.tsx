import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { FormError, RoomsButton, TextField } from '../../components'
import { useAuth, authScopeKey } from '../../app/auth-context'
import { apiRequest } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { getMyContract } from '../contracts/api'
import { SelectField, TextAreaField } from '../buildings/fields'
import { ROOM_IMAGE_MAX_BYTES, ROOM_IMAGE_TYPES, uploadToCloudinary, type SignedUpload } from '../rooms/upload'
import { useMyRequests, type TenantRequest } from './tenant-api'

type Kind = TenantRequest['type']
const contractActions: Kind[] = ['MOVE_OUT', 'RENEW', 'OCCUPANT_CHANGE', 'VEHICLE_CHANGE']

export function RequestActions({ contractId, invoiceId }: { contractId: number; invoiceId?: number }) {
  const { t } = useI18n()
  const { query } = useMyRequests()
  const [opened, setOpened] = useState<Kind>()
  const actions: Kind[] = invoiceId ? ['PAYMENT_ISSUE'] : contractActions
  function pending(type: Kind) {
    return query.data?.some(row => row.contractId === contractId && row.status === 'PENDING' &&
      (row.type === type && (!invoiceId || row.payload.invoiceId === invoiceId) ||
       ['MOVE_OUT', 'RENEW'].includes(type) && ['MOVE_OUT', 'RENEW'].includes(row.type)))
  }
  return <section>
    <div className="contracts-actions">{actions.map(type => <RoomsButton key={type} variant={opened === type ? 'sand' : 'outline'}
      aria-expanded={opened === type && !pending(type)} disabled={!query.isSuccess || pending(type)} onClick={() => setOpened(opened === type ? undefined : type)}>
      {t(type === 'VEHICLE_CHANGE' ? 'tenant.requestStopParking' : `req.${type}`)}
    </RoomsButton>)}</div>
    {actions.some(pending) && <p>{t('req.pending')}</p>}
    {query.isError && <><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{t('contracts.retry')}</RoomsButton></>}
    {opened && !pending(opened) && <TenantRequestForm key={opened} type={opened} contractId={contractId} invoiceId={invoiceId} />}
  </section>
}

export function TenantRequestForm({ type, contractId, invoiceId }: { type: Kind; contractId: number; invoiceId?: number }) {
  const { t } = useI18n()
  const { user } = useAuth()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [photoError, setPhotoError] = useState<'req.limit' | 'req.file' | ''>('')
  const member = type === 'OCCUPANT_CHANGE'
  const stopParking = type === 'VEHICLE_CHANGE'
  const change = member || stopParking
  const contract = useQuery({ queryKey: ['my-contracts', 'detail', authScopeKey(user), contractId], queryFn: () => getMyContract(contractId), enabled: change })
  const withPhotos = type === 'INCIDENT' || type === 'PAYMENT_ISSUE'
  const removeOptions = member
    ? contract.data?.occupants.filter(person => !person.moveOutDate && !person.isSigner).map(person => ({ id: person.id, label: person.fullName }))
    : contract.data?.vehicles.filter(vehicle => vehicle.isActive).map(vehicle => ({ id: vehicle.id, label: vehicle.plate }))
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const value = (key: string) => String(form.get(key) ?? '').trim()
      let payload: Record<string, unknown> = {}
      if (type === 'MOVE_OUT') payload = { plannedMoveOutDate: value('date') }
      if (type === 'RENEW') payload = { termMonths: Number(value('months')) }
      if (type === 'PAYMENT_ISSUE') payload = { invoiceId, amount: Number(value('amount')), transferredAt: value('time') + '+07:00' }
      if (change) payload = { remove: [member ? { occupantId: Number(value('item')), moveOutDate: value('date') } : { vehicleId: Number(value('item')), removedAt: value('date') }] }
      const files = form.getAll('photos').filter((v): v is File => typeof v !== 'string' && !!v.name)
      if (files.length > 5) throw new Error(t('req.limit'))
      if (files.some(f => !ROOM_IMAGE_TYPES.includes(f.type) || f.size > ROOM_IMAGE_MAX_BYTES)) throw new Error(t('req.file'))
      const photos = await Promise.all(files.map(async file => {
        const signed = await apiRequest<SignedUpload>('/files/sign', { method: 'POST', body: { purpose: 'REQUEST_PHOTO', contractId } })
        try { return await uploadToCloudinary(signed, file) }
        catch { throw new Error(t('req.uploadFailed')) }
      }))
      return apiRequest<TenantRequest>('/me/requests', { method: 'POST', body: { contractId, type, title: value('title') || t(`req.${type}`), description: value('description'), payload, photos } })
    },
    onSuccess: async row => {
      await client.invalidateQueries({ queryKey: ['my-requests', authScopeKey(user)] })
      void navigate('/thue/yeu-cau/' + row.id)
    },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!photoError && !mutation.isPending) mutation.mutate(new FormData(event.currentTarget))
  }
  return <form className="contracts-form" onSubmit={submit}><fieldset disabled={mutation.isPending} className="contracts-fieldset tenant-request-fields">
    <legend>{t(stopParking ? 'tenant.requestStopParking' : `req.${type}`)}</legend>
    {type === 'INCIDENT' && <TextField label={t('req.title')} name="title" required maxLength={150} pattern=".*\S.*" />}
    {change && <SelectField label={t(stopParking ? 'req.vehicle' : 'req.remove')} name="item" required defaultValue=""><option value="">{t('req.choose')}</option>
      {removeOptions?.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</SelectField>}
    {member && <Link className="tenant-link" to={'/thue/hop-dong/' + contractId + '#them-nguoi-o'}>{t('contracts.addOccupant')}</Link>}
    {stopParking && <Link className="tenant-link" to={`/thue/hop-dong/${contractId}#dang-ky-gui-xe`}>{t('tenant.parkingRegister')}</Link>}
    {(type === 'MOVE_OUT' || change) && <TextField label={t(type === 'MOVE_OUT' ? 'req.end' : 'req.date')} name="date" type="date" required />}
    {type === 'RENEW' && <TextField label={t('req.months')} name="months" type="number" step="1" min="3" required />}
    {type === 'PAYMENT_ISSUE' && <>
      <TextField label={t('req.amount')} type="number" min="1" step="1" name="amount" required />
      <TextField label={t('req.time')} type="datetime-local" name="time" required /></>}
    <TextAreaField label={t('req.description')} name="description" rows={3} />
    {withPhotos && <TextField label={t('req.photos')} name="photos" type="file" multiple accept={ROOM_IMAGE_TYPES.join(',')} required={type === 'PAYMENT_ISSUE'} onChange={e => {
      const files = Array.from(e.target.files ?? [])
      setPhotoError(files.length > 5 ? 'req.limit' : files.some(f => !ROOM_IMAGE_TYPES.includes(f.type) || f.size > ROOM_IMAGE_MAX_BYTES) ? 'req.file' : '')
    }} />}
    {photoError && <FormError>{t(photoError)}</FormError>}
    {contract.isError && change && <FormError>{contract.error.message}</FormError>}
    {mutation.isError && <FormError>{mutation.error.message}</FormError>}
    <RoomsButton type="submit" disabled={!!photoError || change && !removeOptions?.length}>{t('req.submit')}</RoomsButton>
  </fieldset></form>
}
