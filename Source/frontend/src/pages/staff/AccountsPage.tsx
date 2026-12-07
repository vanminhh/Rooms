import { useStaffText } from '../../shared/i18n/staff'
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Checkbox, ConfirmDialog, FormError, RoomsButton, SectionHeading, Spinner, StatusBadge, TextField } from '../../components'
import { AccountDetail } from '../../features/accounts/AccountDetail'
import { accountKeys, deleteAccount, listAccounts } from '../../features/accounts/api'
import type { AccountListQuery, AccountRow, AccountState } from '../../features/accounts/api'
import type { Role } from '../../features/auth/api'
import { listBuildings } from '../../features/buildings/api'
import { SelectField } from '../../features/buildings/fields'
import '../../features/accounts/accounts.css'

const PAGE_SIZE = 20
const emptyDraft = { q: '', role: '', state: '', buildingId: '' }

type BulkResult = { deleted: number; skipped: { row: AccountRow; reason: string }[] }

// /ql/tai-khoan-nguoi-dung (D-52, ACC-01..ACC-03, ACC-11): Boss only; the route guard blocks a manager who types the URL.
export function AccountsPage() {
  const tr = useStaffText()
  const [draft, setDraft] = useState(emptyDraft)
  const [query, setQuery] = useState<AccountListQuery>({ page: 1, limit: PAGE_SIZE })
  const [selected, setSelected] = useState<number | null>(null)
  // ACC-11: ticked rows of the page shown; cleared whenever the page or the filters change.
  const [ticked, setTicked] = useState<AccountRow[]>([])
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [result, setResult] = useState<BulkResult | null>(null)
  const queryClient = useQueryClient()
  const list = useQuery({ queryKey: accountKeys.list(query), queryFn: () => listAccounts(query) })
  // ACC-12: every building, locked ones included, so old tenants of a locked building can still be found.
  const buildings = useQuery({ queryKey: ['buildings', 'account-filter'], queryFn: () => listBuildings({ includeInactive: true, limit: 100 }) })
  const page = query.page ?? 1
  const rows = list.data?.data ?? []
  const isTicked = (id: number) => ticked.some(row => row.id === id)
  const allTicked = rows.length > 0 && rows.every(row => isTicked(row.id))
  const go = (next: AccountListQuery) => { setTicked([]); setQuery(next) }

  function toggle(row: AccountRow) {
    setTicked(isTicked(row.id) ? ticked.filter(t => t.id !== row.id) : [...ticked, row])
  }

  // ACC-11: ACC-06 for each account in turn; a refusal skips that account and keeps its reason.
  async function deleteTicked() {
    setDeleting(true)
    const outcome: BulkResult = { deleted: 0, skipped: [] }
    for (const row of ticked) {
      try {
        await deleteAccount(row.id)
        outcome.deleted++
      } catch (error) {
        outcome.skipped.push({ row, reason: error instanceof Error && error.message ? error.message : tr('Có lỗi xảy ra, vui lòng thử lại sau') })
      }
    }
    setDeleting(false)
    setConfirming(false)
    setTicked([])
    setResult(outcome)
    await queryClient.invalidateQueries({ queryKey: accountKeys.all })
  }

  function apply(event: FormEvent) {
    event.preventDefault()
    go({
      q: draft.q.trim() || undefined,
      role: (draft.role || undefined) as Role | undefined,
      state: (draft.state || undefined) as AccountState | undefined,
      buildingId: draft.buildingId ? Number(draft.buildingId) : undefined,
      page: 1, limit: PAGE_SIZE,
    })
  }

  return <>
    <SectionHeading>{tr('Tài khoản')}</SectionHeading>
    <form className="accounts-filters" role="search" onSubmit={apply}>
      <TextField label={tr('Tìm theo số điện thoại, email hoặc tên')} placeholder={tr('Nhập số điện thoại, địa chỉ email hoặc họ tên…')} name="q" maxLength={100} value={draft.q}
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
      <SelectField label={tr('Tòa')} name="buildingId" value={draft.buildingId} onChange={event => setDraft({ ...draft, buildingId: event.target.value })}>
        <option value="">{tr('Tất cả tòa')}</option>
        {(buildings.data?.data ?? []).map(b => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
      </SelectField>
      <div className="accounts-actions">
        <RoomsButton type="submit">{tr('Tìm')}</RoomsButton>
        <RoomsButton type="button" variant="outline" onClick={() => { setDraft(emptyDraft); go({ page: 1, limit: PAGE_SIZE }) }}>{tr('Xóa bộ lọc')}</RoomsButton>
      </div>
    </form>

    {list.isPending && <Spinner block label={tr('Đang tải danh sách tài khoản')} />}
    {list.isError && <div className="accounts-state"><FormError>{list.error.message}</FormError>
      <RoomsButton variant="sand" onClick={() => void list.refetch()}>{tr('Thử lại')}</RoomsButton></div>}
    {list.isSuccess && list.data.data.length === 0 && <p className="rooms-empty">{tr('Không có tài khoản phù hợp.')}</p>}
    {result && <div className="accounts-result" role="status">
      <p>{tr('Đã xóa')} {result.deleted} {tr('tài khoản')}{result.skipped.length > 0 ? `, ${tr('bỏ qua')} ${result.skipped.length}:` : '.'}</p>
      {result.skipped.length > 0 && <ul>{result.skipped.map(({ row, reason }) => <li key={row.id}>{row.fullName} · {row.phone}: {reason}</li>)}</ul>}
      <RoomsButton variant="outline" onClick={() => setResult(null)}>{tr('Đóng')}</RoomsButton>
    </div>}
    {list.isSuccess && list.data.data.length > 0 && <>
      <div className="accounts-bulk">
        <RoomsButton variant="outline" disabled={ticked.length === 0} onClick={() => setConfirming(true)}>
          {ticked.length === 0 ? tr('Xóa tài khoản đã chọn') : `${tr('Xóa')} ${ticked.length} ${tr('tài khoản đã chọn')}`}
        </RoomsButton>
      </div>
      <div className="accounts-table-wrap">
        <table className="accounts-table">
          <caption className="rooms-visually-hidden">{tr('Danh sách tài khoản')}</caption>
          <thead><tr>
            <th scope="col"><Checkbox label={tr('Chọn tất cả')} checked={allTicked} onChange={() => setTicked(allTicked ? [] : rows)} /></th>
            <th scope="col">{tr('STT')}</th><th scope="col">{tr('SĐT')}</th><th scope="col">Email</th>
            <th scope="col">{tr('Đã xác minh')}</th><th scope="col">{tr('Họ tên')}</th>
            <th scope="col">{tr('Tòa / Phòng')}</th><th scope="col"><span className="rooms-visually-hidden">{tr('Chi tiết')}</span></th>
          </tr></thead>
          <tbody>{list.data.data.map((row, index) => <tr key={row.id} aria-current={selected === row.id ? 'true' : undefined}>
            <td><Checkbox label={`${tr('Chọn')} ${row.fullName}`} checked={isTicked(row.id)} onChange={() => toggle(row)} /></td>
            <td data-label={tr('STT')}>{(page - 1) * list.data.meta.limit + index + 1}</td>
            <td data-label={tr('SĐT')}>{row.phone}</td>
            <td data-label="Email">{row.email ?? '—'}</td>
            <td data-label={tr('Đã xác minh')}><StatusBadge tone={row.emailVerified ? 'available' : 'reserved'}>{row.emailVerified ? tr('Đã xác minh') : tr('Chưa xác minh')}</StatusBadge></td>
            <td data-label={tr('Họ tên')}>{row.fullName}</td>
            <td data-label={tr('Tòa / Phòng')}>{row.place ?? '—'}</td>
            <td><RoomsButton variant="outline" aria-haspopup="dialog" aria-label={`${tr('Xem chi tiết')} ${row.fullName}`} onClick={() => setSelected(row.id)}>{tr('Chi tiết')}</RoomsButton></td>
          </tr>)}</tbody>
        </table>
      </div>
      {(page > 1 || list.data.meta.total > list.data.meta.limit) && <nav className="accounts-pager" aria-label={tr('Phân trang tài khoản')}>
        <RoomsButton variant="outline" disabled={page <= 1} onClick={() => go({ ...query, page: page - 1 })}>{tr('Trang trước')}</RoomsButton>
        <span>{tr('Trang')} {page}/{Math.max(1, Math.ceil(list.data.meta.total / list.data.meta.limit))}</span>
        <RoomsButton variant="outline" disabled={page * list.data.meta.limit >= list.data.meta.total} onClick={() => go({ ...query, page: page + 1 })}>{tr('Trang sau')}</RoomsButton>
      </nav>}
    </>}

    {selected !== null && <AccountDetail key={selected} id={selected} onClose={() => setSelected(null)} />}

    <ConfirmDialog
      open={confirming}
      title={`${tr('Xóa vĩnh viễn')} ${ticked.length} ${tr('tài khoản?')}`}
      confirmLabel={tr('Xóa vĩnh viễn')}
      cancelLabel={tr('Hủy')}
      pendingLabel={tr('Đang xóa')}
      pending={deleting}
      onConfirm={() => void deleteTicked()}
      onClose={() => { if (!deleting) setConfirming(false) }}
      description={<>
        <p>{tr('Các tài khoản này bị khóa vĩnh viễn và ẩn danh. Tài khoản có hợp đồng, quản lý còn tòa, Boss hoặc đã xóa sẽ được bỏ qua. Không thể hoàn tác.')}</p>
        <ul className="accounts-bulk-list">{ticked.map(row => <li key={row.id}>{row.fullName} · {row.phone}</li>)}</ul>
      </>}
    />
  </>
}
