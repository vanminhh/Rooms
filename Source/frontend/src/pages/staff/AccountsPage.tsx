import { useStaffText } from '../../shared/i18n/staff'
import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FormError, RoomsButton, SectionHeading, Spinner, TextField } from '../../components'
import { AccountDetail } from '../../features/accounts/AccountDetail'
import { accountKeys, listAccounts } from '../../features/accounts/api'
import type { AccountListQuery, AccountState } from '../../features/accounts/api'
import type { Role } from '../../features/auth/api'
import { SelectField } from '../../features/buildings/fields'
import '../../features/accounts/accounts.css'

const PAGE_SIZE = 20
const emptyDraft = { q: '', role: '', state: '' }

// /ql/tai-khoan-nguoi-dung (D-52, ACC-01..ACC-03): Boss only; the route guard blocks a manager who types the URL.
export function AccountsPage() {
  const tr = useStaffText()
  const [draft, setDraft] = useState(emptyDraft)
  const [query, setQuery] = useState<AccountListQuery>({ page: 1, limit: PAGE_SIZE })
  const [selected, setSelected] = useState<number | null>(null)
  const list = useQuery({ queryKey: accountKeys.list(query), queryFn: () => listAccounts(query) })
  const page = query.page ?? 1

  function apply(event: FormEvent) {
    event.preventDefault()
    setQuery({
      q: draft.q.trim() || undefined,
      role: (draft.role || undefined) as Role | undefined,
      state: (draft.state || undefined) as AccountState | undefined,
      page: 1, limit: PAGE_SIZE,
    })
  }

  return <>
    <SectionHeading>{tr('Tài khoản')}</SectionHeading>
    <form className="accounts-filters" role="search" onSubmit={apply}>
      <TextField label={tr('Tìm theo số điện thoại, email hoặc tên')} name="q" maxLength={100} value={draft.q}
        onChange={event => setDraft({ ...draft, q: event.target.value })} />
      <SelectField label={tr('Vai trò')} name="role" value={draft.role} onChange={event => setDraft({ ...draft, role: event.target.value })}>
        <option value="">{tr('Tất cả vai trò')}</option>
        <option value="GUEST">{tr('Khách')}</option>
        <option value="TENANT">{tr('Người thuê')}</option>
        <option value="MANAGER">{tr('Quản lý')}</option>
        <option value="BOSS">Boss</option>
      </SelectField>
      <SelectField label={tr('Trạng thái')} name="state" value={draft.state} onChange={event => setDraft({ ...draft, state: event.target.value })}>
        <option value="">{tr('Tất cả (trừ đã xóa)')}</option>
        <option value="ACTIVE">{tr('Đang hoạt động')}</option>
        <option value="LOCKED">{tr('Đã khóa')}</option>
        <option value="DELETED">{tr('Đã xóa')}</option>
      </SelectField>
      <div className="accounts-actions">
        <RoomsButton type="submit">{tr('Tìm')}</RoomsButton>
        <RoomsButton type="button" variant="outline" onClick={() => { setDraft(emptyDraft); setQuery({ page: 1, limit: PAGE_SIZE }) }}>{tr('Xóa bộ lọc')}</RoomsButton>
      </div>
    </form>

    {list.isPending && <Spinner block label={tr('Đang tải danh sách tài khoản')} />}
    {list.isError && <div className="accounts-state"><FormError>{list.error.message}</FormError>
      <RoomsButton variant="sand" onClick={() => void list.refetch()}>{tr('Thử lại')}</RoomsButton></div>}
    {list.isSuccess && list.data.data.length === 0 && <p className="rooms-empty">{tr('Không có tài khoản phù hợp.')}</p>}
    {list.isSuccess && list.data.data.length > 0 && <>
      <div className="accounts-table-wrap">
        <table className="accounts-table">
          <caption className="rooms-visually-hidden">{tr('Danh sách tài khoản')}</caption>
          <thead><tr>
            <th scope="col">{tr('STT')}</th><th scope="col">{tr('SĐT')}</th><th scope="col">Email</th>
            <th scope="col">{tr('Đã xác minh')}</th><th scope="col">{tr('Họ tên')}</th><th scope="col"><span className="rooms-visually-hidden">{tr('Chi tiết')}</span></th>
          </tr></thead>
          <tbody>{list.data.data.map((row, index) => <tr key={row.id} aria-current={selected === row.id ? 'true' : undefined}>
            <td>{(page - 1) * list.data.meta.limit + index + 1}</td>
            <td>{row.phone}</td>
            <td>{row.email ?? '—'}</td>
            <td>{row.emailVerified ? tr('Đã xác minh') : tr('Chưa xác minh')}</td>
            <td>{row.fullName}</td>
            <td><RoomsButton variant="outline" aria-label={`${tr('Xem chi tiết')} ${row.fullName}`} onClick={() => setSelected(row.id)}>{tr('Chi tiết')}</RoomsButton></td>
          </tr>)}</tbody>
        </table>
      </div>
      {(page > 1 || list.data.meta.total > list.data.meta.limit) && <nav className="accounts-pager" aria-label={tr('Phân trang tài khoản')}>
        <RoomsButton variant="outline" disabled={page <= 1} onClick={() => setQuery({ ...query, page: page - 1 })}>{tr('Trang trước')}</RoomsButton>
        <span>{tr('Trang')} {page}/{Math.max(1, Math.ceil(list.data.meta.total / list.data.meta.limit))}</span>
        <RoomsButton variant="outline" disabled={page * list.data.meta.limit >= list.data.meta.total} onClick={() => setQuery({ ...query, page: page + 1 })}>{tr('Trang sau')}</RoomsButton>
      </nav>}
    </>}

    {selected !== null && <AccountDetail key={selected} id={selected} onClose={() => setSelected(null)} />}
  </>
}
