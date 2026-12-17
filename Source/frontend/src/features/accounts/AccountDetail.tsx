import { useStaffText } from '../../shared/i18n/staff'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog, EditDialog, FormError, PasswordField, RoomsButton, Spinner, StatusBadge, TextField } from '../../components'
import { allPages } from '../../shared/api'
import { applyApiError } from '../../shared/form-errors'
import { formatDate } from '../../shared/formatters'
import { useI18n } from '../../shared/i18n'
import { listBuildings, updateBuilding } from '../buildings/api'
import { SelectField } from '../buildings/fields'
import { todayHanoi } from '../pricing/labels'
import {
  accountKeys, clearAccountHistory, deleteAccount, deleteHistoryEntry, getAccount, listAccountHistory, resetAccountPassword, updateAccount,
} from './api'
import type { AccountDetail as Account, HistoryEntry } from './api'
import { accountEditSchema, accountPasswordResetSchema } from './schemas'
import type { AccountEditValues, AccountPasswordResetValues } from './schemas'
import './accounts.css'
import { accountAuditLabels } from './audit-labels'

const ROLE_LABELS: Record<string, string> = { GUEST: 'Khách', TENANT: 'Người thuê', MANAGER: 'Quản lý', BOSS: 'Boss' }
const METHOD_LABELS: Record<string, string> = {
  PASSWORD: 'Mật khẩu', GOOGLE_ONLY: 'Google (không có mật khẩu)', PENDING_TENANT: 'Chờ ký hợp đồng đầu tiên', DELETED: 'Đã xóa',
}
const FIELD_LABELS: Record<string, string> = {
  contactPhone: 'Số liên hệ công khai',
  fullName: 'Họ và tên', phone: 'Số điện thoại', email: 'Email', googleEmail: 'Gmail', emailVerified: 'Đã xác minh', isActive: 'Đang hoạt động', gender: 'Giới tính', dateOfBirth: 'Ngày sinh',
}
const GENDER_LABELS: Record<string, string> = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' } // ACC-14

const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
const asRecord = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {})

type Confirm = { title: string; body: ReactNode; label: string; run(): Promise<unknown> }

// ACC-02 detail, ACC-04..ACC-07 actions, ACC-10 history. The API says which actions are allowed (UI-06).
export function AccountDetail({ id, onClose }: { id: number; onClose(): void }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const account = useQuery({ queryKey: accountKeys.detail(id), queryFn: () => getAccount(id) })
  const history = useQuery({ queryKey: accountKeys.history(id), queryFn: () => listAccountHistory(id) })
  const [assigning, setAssigning] = useState(false)
  const [contactDraft, setContactDraft] = useState<string | null>(null)
  const [contactError, setContactError] = useState('')
  const [editing, setEditing] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [actionError, setActionError] = useState('')
  const [password, setPassword] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [typedPhone, setTypedPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const action = useMutation({ mutationFn: (work: () => Promise<unknown>) => work(), gcTime: 0 })
  const refresh = () => queryClient.invalidateQueries({ queryKey: accountKeys.all })

  async function runConfirm() {
    if (!confirm) return
    setActionError('')
    try {
      await action.mutateAsync(confirm.run)
      setConfirm(null)
      await refresh()
    } catch (error) {
      setConfirm(null)
      setActionError(error instanceof Error ? error.message : tr('Có lỗi xảy ra, vui lòng thử lại sau'))
    }
  }

  const profile = account.data
  const staff = profile?.role === 'MANAGER' || profile?.role === 'BOSS'
  const state = profile?.isDeleted ? tr('Đã xóa') : profile?.isActive ? tr('Đang hoạt động') : tr('Đã khóa')
  const panel = (content: ReactNode) => <EditDialog placement="side" title={profile?.fullName ?? tr('Chi tiết')}
    eyebrow={tr(staff ? 'Hồ sơ nhân sự' : profile?.role === 'TENANT' ? 'Tài khoản người thuê' : 'Tài khoản')}
    headerDetails={profile && <div className="account-identity"><p>{profile.phone}</p><div className="account-badges">
      {staff && <StatusBadge tone="reserved">{tr(ROLE_LABELS[profile.role])}</StatusBadge>}
      <StatusBadge tone={profile.isActive && !profile.isDeleted ? 'available' : 'maintenance'}>{state}</StatusBadge>
      {!staff && <StatusBadge tone={profile.emailVerified ? 'available' : 'reserved'}>{tr(profile.emailVerified ? 'Đã xác minh' : 'Chưa xác minh')}</StatusBadge>}
    </div></div>}
    closeLabel={tr('Đóng chi tiết')} onClose={() => { if (!action.isPending && !confirm && !deleting) onClose() }}>{content}</EditDialog>

  if (account.isPending) return panel(<Spinner block label={tr('Đang tải tài khoản')} />)
  if (account.isError) return panel(<div className="accounts-state"><FormError>{account.error.message}</FormError>
    <RoomsButton variant="sand" onClick={() => void account.refetch()}>{tr('Thử lại')}</RoomsButton></div>)
  const a = account.data

  const askLock = () => setConfirm({
    title: a.isActive ? tr('Khóa tài khoản này?') : tr('Mở khóa tài khoản này?'),
    body: <p>{a.isActive ? tr('Người dùng sẽ bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho tới khi mở khóa.') : tr('Người dùng đăng nhập lại được như trước.')}</p>,
    label: a.isActive ? tr('Khóa tài khoản') : tr('Mở khóa'),
    run: () => updateAccount(id, { isActive: !a.isActive }),
  })
  const askDeleteEntry = (entry: HistoryEntry) => setConfirm({
    title: tr('Xóa mục lịch sử này?'),
    body: <p>{tr('Mục này bị xóa vĩnh viễn và không thể khôi phục.')}</p>,
    label: tr('Xóa vĩnh viễn'),
    run: () => deleteHistoryEntry(id, entry.id),
  })
  const askClear = () => setConfirm({
    title: tr('Xóa toàn bộ lịch sử?'),
    body: <p>{tr('Mọi mục lịch sử của tài khoản này bị xóa vĩnh viễn và không thể khôi phục.')}</p>,
    label: tr('Xóa toàn bộ'),
    run: () => clearAccountHistory(id),
  })

  async function deleteNow() {
    // ACC-06: the phone is typed again; a mismatch never reaches the API.
    if (typedPhone.trim() !== a.phone) { setPhoneError(tr('Số điện thoại không đúng')); return }
    setActionError('')
    try {
      await action.mutateAsync(() => deleteAccount(id))
      setTypedPhone(''); setPhoneError(''); setDeleting(false)
      await refresh()
    } catch (error) {
      setDeleting(false)
      setActionError(error instanceof Error ? error.message : tr('Có lỗi xảy ra, vui lòng thử lại sau'))
    }
  }

  const rows: [string, ReactNode][] = [
    [tr('Email tài khoản'), a.email ?? '—'],
    [tr('Trạng thái xác minh email'), a.email ? tr(a.emailVerified ? 'Đã xác minh' : 'Chưa xác minh') : '—'],
    [tr('Vai trò'), tr(ROLE_LABELS[a.role] ?? a.role)],
    ...(staff ? [[tr('Trạng thái'), state]] as [string, ReactNode][] : []),
    [tr('Cách đăng nhập'), tr(METHOD_LABELS[a.loginMethod] ?? a.loginMethod)],
    [tr('Gmail đã liên kết'), a.googleEmail ?? tr('Chưa liên kết')],
    [tr('Phải đổi mật khẩu'), a.mustChangePassword ? <StatusBadge tone="reserved">{tr('Có')}</StatusBadge> : tr('Không')],
    [tr('Giới tính'), a.gender ? tr(GENDER_LABELS[a.gender]) : '—'],
    [tr('Ngày sinh'), a.dateOfBirth ? formatDate(a.dateOfBirth) : '—'],
    [tr('Ngôn ngữ'), a.locale === 'en' ? 'English' : 'Tiếng Việt'],
    [tr('Ngày tạo'), when(a.createdAt)],
    [tr('Đăng nhập lần cuối'), a.lastLoginAt ? when(a.lastLoginAt) : tr('Chưa đăng nhập')],
  ]

  const confirmation = <ConfirmDialog
      open={confirm !== null}
      title={confirm?.title ?? ''}
      confirmLabel={confirm?.label ?? ''}
      cancelLabel={tr('Hủy')}
      pendingLabel={tr('Đang xử lý')}
      pending={action.isPending}
      onConfirm={() => void runConfirm()}
      onClose={() => { if (!action.isPending) setConfirm(null) }}
      description={confirm?.body}
    />

  return panel(<div className="account-detail-content">
    <section>
      {staff && <h3 className="profile-label">{tr('Thông tin tài khoản & bảo mật')}</h3>}
      <dl className="accounts-facts profile-card">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>
    {staff && <section>
      <h3 className="profile-label">{tr('Thông tin công khai & phụ trách')}</h3>
      <div className="profile-card profile-lines">
        <div><span>{tr('Số liên hệ công khai')}</span><div className="profile-assignments"><strong>{a.contactPhone || '—'}</strong>
          {a.canEdit && a.role === 'MANAGER' && <RoomsButton variant="outline" aria-haspopup="dialog"
            onClick={() => { setContactError(''); setContactDraft(a.contactPhone ?? '') }}>{tr('Sửa số liên hệ')}</RoomsButton>}
        </div></div>
        {a.zaloUrl && <div><span>Zalo</span><span>{a.zaloUrl}</span></div>}
        {a.facebookUrl && <div><span>Facebook</span><span>{a.facebookUrl}</span></div>}
        {a.role === 'MANAGER' && <div><span>{tr('Tòa phụ trách')}</span><div className="profile-assignments">
          {a.buildings.length ? a.buildings.map(b => <span className="profile-chip" key={b.id}>{b.name} ({b.code})</span>) : tr('Chưa được giao tòa nào')}
          {a.canEdit && <RoomsButton variant="outline" aria-haspopup="dialog" onClick={() => { setActionError(''); setAssigning(true) }}>{tr('Thay đổi')}</RoomsButton>}
        </div></div>}
      </div>
    </section>}
    {(!staff || a.contracts.length > 0 || a.viewingCount > 0) && <section className="profile-card profile-lines">
      {a.contracts.map(c => <div key={c.id}><div><h3 className="profile-label">{tr('Hợp đồng')}</h3>
        {c.code} · {c.buildingName} · {tr('phòng')} {c.roomCode}</div><span className="profile-chip">{c.status}</span></div>)}
      <div><span>{tr('Số lịch hẹn')}</span><span className="profile-chip">{a.viewingCount}</span></div>
    </section>}
    {a.canEdit && a.role === 'MANAGER' && contactDraft !== null && <EditDialog placement="side"
      title={tr('Sửa số liên hệ')} eyebrow={a.fullName} closeLabel={tr('Đóng biểu mẫu')} onClose={() => { if (!action.isPending) setContactDraft(null) }}>
      <form className="accounts-form" onSubmit={async event => {
        event.preventDefault()
        const phone = contactDraft.trim() || null
        if (phone && !/^0[0-9]{9}$/.test(phone)) { setContactError(tr('Số điện thoại không hợp lệ')); return }
        if (phone === a.contactPhone) { setContactDraft(null); return }
        setContactError('')
        try {
          const updated = await action.mutateAsync(() => updateAccount(id, { contactPhone: phone }))
          queryClient.setQueryData(accountKeys.detail(id), updated)
          setContactDraft(null)
          await Promise.all([refresh(), ...[['public', 'building'], ['public', 'room'], ['managers']].map(queryKey =>
            queryClient.invalidateQueries({ queryKey }))])
        } catch (error) { setContactError(error instanceof Error ? tr(error.message) : tr('Có lỗi xảy ra, vui lòng thử lại sau')) }
      }}>
        <TextField label={tr('Số liên hệ công khai')} name="contactPhone" type="tel" value={contactDraft} disabled={action.isPending}
          onChange={event => { setContactDraft(event.target.value); setContactError('') }} error={contactError} />
        <p className="accounts-hint">{tr('Áp dụng cho các tòa và phòng do quản lý này phụ trách. Để trống để dùng số liên hệ mặc định.')}</p>
        <div className="accounts-actions"><RoomsButton type="submit" disabled={action.isPending}>{tr('Lưu thay đổi')}</RoomsButton>
          <RoomsButton variant="outline" disabled={action.isPending} onClick={() => setContactDraft(null)}>{tr('Hủy')}</RoomsButton></div>
      </form>
    </EditDialog>}
    {assigning && <EditDialog placement="side" title={tr('Tòa phụ trách')} eyebrow={a.fullName} closeLabel={tr('Đóng biểu mẫu')}
      onClose={() => { if (!action.isPending && !confirm) setAssigning(false) }}>
      <ManagedBuildings account={a} ask={setConfirm} />
      <FormError>{actionError}</FormError>
      {confirmation}
    </EditDialog>}

    <div className="accounts-actions profile-actions">
      {a.canEdit && <RoomsButton onClick={() => setEditing(true)}>{tr('Sửa thông tin')}</RoomsButton>}
      {a.canResetPassword && <RoomsButton variant="outline" onClick={() => setResetting(true)}>{tr('Đặt lại mật khẩu')}</RoomsButton>}
      {a.canLock && <RoomsButton variant="outline" className="profile-lock" onClick={askLock}>{a.isActive ? tr('Khóa tài khoản') : tr('Mở khóa')}</RoomsButton>}
    </div>
    <FormError>{actionError}</FormError>
    {password && <IssuedPassword password={password} name={a.fullName} onClose={() => setPassword(null)} />}

    <section className="accounts-history" aria-labelledby="account-history-title">
      <header className="accounts-detail-head">
        <h3 id="account-history-title">{tr('Lịch sử thay đổi')}</h3>
        {history.data && history.data.data.length > 0 && <RoomsButton variant="outline" onClick={askClear}>{tr('Xóa toàn bộ lịch sử')}</RoomsButton>}
      </header>
      {history.isPending && <Spinner block label={tr('Đang tải lịch sử')} />}
      {history.isError && <FormError>{history.error.message}</FormError>}
      {history.data && history.data.data.length === 0 && <p className="rooms-empty">{tr('Chưa có lịch sử thay đổi.')}</p>}
      {history.data && history.data.data.length > 0 && <ol className="accounts-history-list">
        {history.data.data.map(entry => <li key={entry.id}>
          <div>
            <p className="accounts-history-title">{when(entry.createdAt)} · {tr(accountAuditLabels[entry.action] ?? entry.action)} · {entry.actor?.fullName ?? tr('Hệ thống')}</p>
            <Changes entry={entry} />
          </div>
          <RoomsButton variant="outline" aria-label={`${tr('Xóa mục lịch sử')} ${when(entry.createdAt)}`} onClick={() => askDeleteEntry(entry)}>{tr('Xóa')}</RoomsButton>
        </li>)}
      </ol>}
    </section>

    {a.canDelete && <RoomsButton variant="outline" onClick={() => setDeleting(true)}>{tr('Xóa tài khoản')}</RoomsButton>}

    {editing && <EditDialog placement="side" eyebrow={a.fullName} title={tr('Sửa thông tin tài khoản')} closeLabel={tr('Đóng biểu mẫu')} onClose={() => setEditing(false)}>
      <EditForm account={a} onDone={updated => {
        if (updated) queryClient.setQueryData(accountKeys.detail(id), updated)
        setEditing(false)
        void refresh()
      }} onCancel={() => setEditing(false)} />
    </EditDialog>}

    {resetting && a.canResetPassword && <ResetPasswordDialog account={a} onClose={() => setResetting(false)}
      onDone={temporaryPassword => { setResetting(false); setPassword(temporaryPassword); void refresh() }} />}

    {!assigning && confirmation}

    <ConfirmDialog
      open={deleting}
      title={tr('Xóa tài khoản vĩnh viễn?')}
      confirmLabel={tr('Xóa vĩnh viễn')}
      cancelLabel={tr('Hủy')}
      pendingLabel={tr('Đang xử lý')}
      pending={action.isPending}
      onConfirm={() => void deleteNow()}
      onClose={() => { if (!action.isPending) { setDeleting(false); setTypedPhone(''); setPhoneError('') } }}
      description={<>
        <p>{tr('Tài khoản bị khóa vĩnh viễn và ẩn danh, lịch hẹn đang mở bị hủy, lịch sử bị che thông tin cá nhân. Không thể hoàn tác.')}</p>
        <p>{tr('Gõ đúng số điện thoại')} <strong>{a.phone}</strong> {tr('để xác nhận.')}</p>
        <TextField label={tr('Nhập lại số điện thoại')} name="confirmPhone" type="tel" inputMode="numeric" autoComplete="off"
          value={typedPhone} error={phoneError || undefined} onChange={event => setTypedPhone(event.target.value)} />
      </>}
    />
  </div>)
}

// ACC-13: each change is one PATCH /buildings/:id, so BLD-03 (active manager), BLD-06 (active buildings) and the audit stay in the
// building API; the page only asks first and shows the API's refusal.
function ManagedBuildings({ account, ask }: { account: Account; ask(confirm: Confirm): void }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const [picked, setPicked] = useState('')
  const buildings = useQuery({ queryKey: ['buildings', 'account-assign'], queryFn: () => allPages(page => listBuildings({ page, limit: 100 })) })
  const choices = (buildings.data ?? []).filter(b => b.isActive && b.managerId !== account.id)
  const assign = (managerId: number | null, buildingId: number) => async () => {
    await updateBuilding(buildingId, { managerId })
    await queryClient.invalidateQueries({ queryKey: ['buildings'] })
  }

  function askAdd() {
    const b = choices.find(choice => String(choice.id) === picked)
    if (!b) return
    const other = b.manager && b.manager.id !== account.id ? b.manager : null
    ask({
      title: other ? tr('Chuyển tòa sang quản lý này?') : tr('Giao tòa cho quản lý này?'),
      body: other
        ? <p>{tr('Tòa')} <strong>{b.code} · {b.name}</strong> {tr('đang do')} <strong>{other.fullName}</strong> {tr('phụ trách. Tiếp tục sẽ chuyển tòa sang')} <strong>{account.fullName}</strong>.</p>
        : <p>{tr('Tòa')} <strong>{b.code} · {b.name}</strong> {tr('sẽ do')} <strong>{account.fullName}</strong> {tr('phụ trách.')}</p>,
      label: other ? tr('Chuyển tòa') : tr('Giao tòa'),
      run: async () => { await assign(account.id, b.id)(); setPicked('') },
    })
  }

  const askRemove = (b: Account['buildings'][number]) => ask({
    title: tr('Bỏ giao tòa này?'),
    body: <p>{tr('Tòa')} <strong>{b.code} · {b.name}</strong> {tr('sẽ không còn quản lý; liên hệ công khai và việc hằng ngày của tòa chuyển về Boss.')}</p>,
    label: tr('Bỏ giao tòa'),
    run: assign(null, b.id),
  })

  return <section className="accounts-buildings" aria-labelledby="account-buildings-title">
    <h3 id="account-buildings-title">{tr('Tòa phụ trách')}</h3>
    {account.buildings.length === 0 ? <p className="rooms-empty">{tr('Chưa được giao tòa nào')}</p>
      : <ul className="accounts-building-list">{account.buildings.map(b => <li key={b.id}>
        <span>{b.code} · {b.name}{b.isActive ? '' : ` (${tr('đã khóa')})`}</span>
        <RoomsButton variant="outline" aria-label={`${tr('Bỏ giao tòa')} ${b.code}`} onClick={() => askRemove(b)}>{tr('Bỏ giao')}</RoomsButton>
      </li>)}</ul>}
    {buildings.isError && <FormError>{buildings.error.message}</FormError>}
    <div className="accounts-actions">
      <SelectField label={tr('Thêm tòa phụ trách')} name="addBuilding" value={picked} onChange={event => setPicked(event.target.value)}>
        <option value="">{tr('Chọn tòa')}</option>
        {choices.map(b => <option key={b.id} value={b.id}>
          {b.code} · {b.name}{b.manager ? ` (${tr('đang do')} ${b.manager.fullName})` : ''}
        </option>)}
      </SelectField>
      <RoomsButton variant="outline" disabled={picked === ''} onClick={askAdd}>{tr('Giao tòa')}</RoomsButton>
    </div>
  </section>
}

// old → new of each changed field (ACC-09); other rows show their action only.
function Changes({ entry }: { entry: HistoryEntry }) {
  const tr = useStaffText()
  const before = asRecord(entry.before), after = asRecord(entry.after)
  const keys = Object.keys(after).filter(key => key in FIELD_LABELS)
  if (keys.length === 0) return null
  const show = (key: string, value: unknown) => value === null || value === undefined || value === '' ? tr('(trống)') : value === true ? tr('Có') : value === false ? tr('Không')
    : key === 'gender' && typeof value === 'string' && value in GENDER_LABELS ? tr(GENDER_LABELS[value])
    : key === 'dateOfBirth' && typeof value === 'string' && formatDate(value) !== '—' ? formatDate(value) : String(value)
  return <ul className="accounts-history-changes">
    {keys.map(key => <li key={key}>{tr(FIELD_LABELS[key])}: {show(key, before[key])} → {show(key, after[key])}</li>)}
  </ul>
}

function ResetPasswordDialog({ account, onDone, onClose }: {
  account: Account; onDone(temporaryPassword: string): void; onClose(): void
}) {
  const tr = useStaffText()
  const { t, lang } = useI18n()
  const [formError, setFormError] = useState('')
  const schema = useMemo(() => accountPasswordResetSchema(t), [t])
  const { register, handleSubmit, control, setError, formState: { errors, isSubmitting } } = useForm<AccountPasswordResetValues>({
    resolver: zodResolver(schema),
    defaultValues: { mode: 'automatic' },
    shouldUnregister: true,
  })
  const mode = useWatch({ control, name: 'mode' })
  const passwordError = 'temporaryPassword' in errors ? errors.temporaryPassword?.message : undefined

  async function onSubmit(values: AccountPasswordResetValues) {
    setFormError('')
    try {
      const result = await resetAccountPassword(account.id, values.mode === 'manual' ? values.temporaryPassword : undefined)
      onDone(result.temporaryPassword)
    } catch (error) {
      setFormError(tr(applyApiError(error, setError, ['temporaryPassword'], lang)))
    }
  }

  return <EditDialog placement="side" title={tr('Đặt lại mật khẩu?')} eyebrow={`${account.fullName} · ${account.phone}`}
    closeLabel={tr('Đóng biểu mẫu')} onClose={onClose}>
    <form noValidate className="accounts-form accounts-reset-form" aria-busy={isSubmitting || undefined} onSubmit={handleSubmit(onSubmit)}>
      <p className="accounts-hint">{tr('Người dùng sẽ bị đăng xuất khỏi mọi thiết bị và phải đổi mật khẩu khi đăng nhập.')}</p>
      <SelectField label={tr('Cách đặt mật khẩu')} disabled={isSubmitting} {...register('mode')}>
        <option value="automatic">{tr('Tạo tự động')}</option>
        <option value="manual">{tr('Tự nhập')}</option>
      </SelectField>
      {mode === 'manual' && <PasswordField label={tr('Mật khẩu tạm')} placeholder={t('auth.passwordHint')} autoComplete="new-password" required
        showLabel={t('auth.show')} hideLabel={t('auth.hide')} showPasswordLabel={t('auth.showPassword')} hidePasswordLabel={t('auth.hidePassword')}
        disabled={isSubmitting} error={passwordError && tr(passwordError)} {...register('temporaryPassword')} />}
      <FormError>{formError}</FormError>
      <div className="accounts-actions">
        <RoomsButton type="submit" disabled={isSubmitting}>{tr('Đặt lại mật khẩu')}{isSubmitting && <Spinner label={tr('Đang xử lý')} />}</RoomsButton>
        <RoomsButton variant="outline" disabled={isSubmitting} onClick={onClose}>{tr('Hủy')}</RoomsButton>
      </div>
    </form>
  </EditDialog>
}

// Shown once; closing drops it from memory (ACC-07, as AUTH-08).
function IssuedPassword({ password, name, onClose }: { password: string; name: string; onClose(): void }) {
  const tr = useStaffText()
  const ref = useRef<HTMLElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  return <section ref={ref} tabIndex={-1} className="accounts-issued" aria-label={tr('Mật khẩu tạm')}>
    <p>{tr('Mật khẩu tạm mới của')} <strong>{name}</strong>:</p>
    <p className="accounts-password">{password}</p>
    <p>{tr('Mật khẩu chỉ hiển thị một lần. Ghi lại hoặc gửi cho người dùng trước khi đóng; họ phải đổi mật khẩu khi đăng nhập.')}</p>
    <RoomsButton variant="sand" onClick={onClose}>{tr('Đã ghi lại, đóng')}</RoomsButton>
  </section>
}

const editFields = ['fullName', 'phone', 'email', 'gender', 'dateOfBirth'] as const

function EditForm({ account: initialAccount, onDone, onCancel }: { account: Account; onDone(updated?: Account): void; onCancel(): void }) {
  const tr = useStaffText()
  const [formError, setFormError] = useState('')
  const [account] = useState(initialAccount)
  const [verified, setVerified] = useState(account.emailVerified)
  const canVerify = account.role === 'TENANT' || account.role === 'MANAGER'
  const { register, handleSubmit, control, setError, formState: { errors, isSubmitting } } = useForm<AccountEditValues>({
    resolver: zodResolver(accountEditSchema),
    defaultValues: { fullName: account.fullName, phone: account.phone, email: account.email ?? '', gender: account.gender ?? '', dateOfBirth: account.dateOfBirth ?? '' },
  })

  const emailValue = useWatch({ control, name: 'email' }) ?? ''

  async function onSubmit(values: AccountEditValues) {
    setFormError('')
    // Only what changed is sent; a blank email clears it.
    const body: Parameters<typeof updateAccount>[1] = {}
    if (values.fullName !== account.fullName) body.fullName = values.fullName
    if (values.phone !== account.phone) body.phone = values.phone
    const email = values.email === '' ? null : values.email.toLowerCase()
    if (email !== account.email) body.email = email
    if (canVerify && (email !== account.email || verified !== account.emailVerified)) {
      body.expectedEmail = account.email
      body.emailVerified = Boolean(email) && verified
    }
    const gender = values.gender === '' ? null : values.gender
    if (gender !== account.gender) body.gender = gender
    const dateOfBirth = values.dateOfBirth === '' ? null : values.dateOfBirth
    if (dateOfBirth !== account.dateOfBirth) body.dateOfBirth = dateOfBirth
    if (Object.keys(body).length === 0) return onDone()
    try {
      onDone(await updateAccount(account.id, body))
    } catch (error) {
      setFormError(applyApiError(error, setError, editFields))
    }
  }

  return <form noValidate className="accounts-form" aria-busy={isSubmitting || undefined} onSubmit={handleSubmit(onSubmit)}>
    <TextField label={tr('Họ và tên')} autoComplete="off" error={errors.fullName?.message} {...register('fullName')} />
    <TextField label={tr('Số điện thoại')} inputMode="tel" autoComplete="off" error={errors.phone?.message} {...register('phone')} />
    <TextField label={tr('Email')} type="email" autoComplete="off" error={errors.email?.message} {...register('email', { onChange: event => {
      if (event.target.value.trim().toLowerCase() !== emailValue.trim().toLowerCase()) setVerified(false)
    } })} />
    {canVerify && <SelectField name="emailVerified" label={tr('Xác minh email')} disabled={!emailValue.trim()} value={verified && emailValue.trim() ? 'yes' : 'no'}
      onChange={event => setVerified(event.target.value === 'yes')}>
      <option value="no">{tr('Chưa xác minh')}</option><option value="yes">{tr('Đã xác minh')}</option>
    </SelectField>}
    <SelectField label={tr('Giới tính')} error={errors.gender?.message} {...register('gender')}>
      <option value="">{tr('Chưa chọn')}</option>
      {Object.entries(GENDER_LABELS).map(([value, label]) => <option key={value} value={value}>{tr(label)}</option>)}
    </SelectField>
    <TextField label={tr('Ngày sinh')} type="date" min="1900-01-01" max={todayHanoi()} autoComplete="off" error={errors.dateOfBirth?.message} {...register('dateOfBirth')} />
    {account.role === 'GUEST' && <p className="accounts-hint">{tr('Đổi email thì email mới thành chưa xác minh và khách nhận mã xác minh qua email đó.')}</p>}
    <FormError>{formError}</FormError>
    <div className="accounts-actions">
      <RoomsButton type="submit" disabled={isSubmitting}>{tr('Lưu thay đổi')}{isSubmitting && <Spinner label={tr('Đang lưu')} />}</RoomsButton>
      <RoomsButton variant="outline" disabled={isSubmitting} onClick={onCancel}>{tr('Hủy')}</RoomsButton>
    </div>
  </form>
}
