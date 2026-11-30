import { useStaffText } from '../../shared/i18n/staff'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FormError, RoomsButton, Spinner, TextField } from '../../components'
import { lookupSigners, type SignerCandidate } from './api'

// CON-23: find an existing guest or tenant account and fill the signer fields; typing by hand still works.
export function SignerLookup({ scope, onPick }: { scope: string; onPick(candidate: SignerCandidate): void }) {
  const tr = useStaffText()
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState('')
  // Wait for a pause in typing so each key does not send a request.
  useEffect(() => { const timer = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(timer) }, [text])
  const result = useQuery({ queryKey: ['contracts', 'signer-lookup', scope, q], queryFn: () => lookupSigners(q), enabled: q.length >= 3 })
  const rows = q.length >= 3 ? result.data ?? [] : []

  return <div className="contracts-signer-lookup">
    <TextField label={tr('Tìm tài khoản có sẵn (số điện thoại, email hoặc tên)')} name="signerLookup" type="search" autoComplete="off" maxLength={100}
      value={text} onChange={event => { setText(event.target.value); setPicked('') }}
      // Enter here must not submit the contract form.
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} />
    <div aria-live="polite">
      {q.length >= 3 && result.isFetching && <Spinner label={tr('Đang tìm tài khoản')} />}
      {result.isError && q.length >= 3 && <FormError>{result.error.message}</FormError>}
      {q.length >= 3 && result.isSuccess && rows.length === 0 && <p className="contracts-signer-empty">{tr('Không có tài khoản phù hợp. Có thể nhập tay bên dưới.')}</p>}
      {picked && <p className="contracts-signer-empty">{tr('Đã điền thông tin của')} {picked}.</p>}
    </div>
    {rows.length > 0 && <ul className="contracts-signer-results" aria-label={tr('Tài khoản phù hợp')}>
      {rows.map(row => <li key={row.id}>
        <RoomsButton type="button" variant="outline" onClick={() => { onPick(row); setPicked(row.fullName); setText(''); setQ('') }}>
          <span>{row.fullName} · {row.phone}{row.email ? ` · ${row.email}` : ''}</span>
          <small>{row.role === 'TENANT' ? tr('Người thuê') : tr('Khách')}{row.locked ? ` · ${tr('đang bị khóa')}` : ''}</small>
        </RoomsButton>
      </li>)}
    </ul>}
  </div>
}
