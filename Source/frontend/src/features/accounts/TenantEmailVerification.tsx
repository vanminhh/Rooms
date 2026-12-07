import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { EditDialog, FormError, RoomsButton, Spinner } from '../../components'
import { apiRequest } from '../../shared/api'
import { useStaffText } from '../../shared/i18n/staff'
import { SelectField } from '../buildings/fields'

type Verification = { email: string | null; emailVerified: boolean }

export function TenantEmailVerification({ id, name, scope, onClose }: { id: number; name: string; scope: string; onClose(): void }) {
  const tr = useStaffText()
  const path = `/accounts/${id}/email-verification`
  const query = useQuery({ queryKey: ['tenant-verification', scope, id], queryFn: () => apiRequest<Verification>(path), gcTime: 0 })
  const [choice, setChoice] = useState<{ email: string; verified: boolean } | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const email = query.data?.email
  const verified = choice && choice.email === email ? choice.verified : !!query.data?.emailVerified
  async function save() {
    if (!email || pending) return
    setPending(true)
    setError('')
    try {
      await apiRequest(path, { method: 'PATCH', body: { expectedEmail: email, emailVerified: verified } })
      onClose()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : tr('Có lỗi xảy ra, vui lòng thử lại sau'))
      setChoice(null)
      await query.refetch()
    } finally {
      setPending(false)
    }
  }
  return <EditDialog placement="side" title={tr('Xác minh email')} eyebrow={name} closeLabel={tr('Đóng biểu mẫu')} onClose={onClose}>
    {query.isPending && <Spinner label={tr('Đang tải')} />}
    {query.isError && <FormError>{query.error.message}</FormError>}
    {query.isSuccess && <form className="accounts-form" aria-busy={pending || undefined} onSubmit={event => { event.preventDefault(); void save() }}>
      <p>{email || tr('Chưa có email')}</p>
      <SelectField label={tr('Xác minh email')} value={verified ? 'yes' : 'no'} disabled={!email || pending}
        onChange={event => { if (email) setChoice({ email, verified: event.target.value === 'yes' }) }}>
        <option value="no">{tr('Chưa xác minh')}</option><option value="yes">{tr('Đã xác minh')}</option>
      </SelectField>
      <FormError>{error}</FormError>
      <div className="accounts-actions"><RoomsButton type="submit" disabled={!email || pending || verified === query.data.emailVerified}>{tr('Lưu')}</RoomsButton>
        <RoomsButton variant="outline" disabled={pending} onClick={onClose}>{tr('Hủy')}</RoomsButton></div>
    </form>}
  </EditDialog>
}
