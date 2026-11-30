import { useStaffText } from '../../shared/i18n/staff'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ConfirmDialog, EditDialog, FormError, RoomsButton, Spinner, TextField } from '../../components'
import { applyApiError } from '../../shared/form-errors'
import {
  accountKeys, clearAccountHistory, deleteAccount, deleteHistoryEntry, getAccount, listAccountHistory, resetAccountPassword, updateAccount,
} from './api'
import type { AccountDetail as Account, HistoryEntry } from './api'
import { accountEditSchema } from './schemas'
import type { AccountEditValues } from './schemas'
import './accounts.css'

const ROLE_LABELS: Record<string, string> = { GUEST: 'Khách', TENANT: 'Người thuê', MANAGER: 'Quản lý', BOSS: 'Boss' }
const METHOD_LABELS: Record<string, string> = {
  PASSWORD: 'Mật khẩu', GOOGLE_ONLY: 'Google (không có mật khẩu)', PENDING_TENANT: 'Chờ ký hợp đồng đầu tiên', DELETED: 'Đã xóa',
}
// The account's own history (AUD-02 codes); an unknown code shows as it is.
const ACTION_LABELS: Record<string, string> = {
  'user.update': 'Sửa thông tin', 'user.lock': 'Khóa tài khoản', 'user.unlock': 'Mở khóa tài khoản',
  'user.delete_by_boss': 'Boss xóa tài khoản', 'user.delete_self': 'Khách tự xóa tài khoản',
  'user.reset_password_by_staff': 'Nhân viên đặt lại mật khẩu', 'user.reset_password': 'Đặt lại mật khẩu qua email',
  'user.change_password': 'Đổi mật khẩu', 'user.link_google': 'Liên kết Google', 'user.unlink_google': 'Bỏ liên kết Google',
  'user.role_change': 'Khách thành người thuê', 'manager.create': 'Tạo tài khoản quản lý', 'manager.deactivate': 'Khóa tài khoản quản lý',
}
const FIELD_LABELS: Record<string, string> = { fullName: 'Họ và tên', phone: 'Số điện thoại', email: 'Email', googleEmail: 'Gmail', isActive: 'Đang hoạt động' }

const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
const asRecord = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {})

type Confirm = { title: string; body: ReactNode; label: string; run(): Promise<unknown> }

// ACC-02 detail, ACC-04..ACC-07 actions, ACC-10 history. The API says which actions are allowed (UI-06).
export function AccountDetail({ id, onClose }: { id: number; onClose(): void }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const account = useQuery({ queryKey: accountKeys.detail(id), queryFn: () => getAccount(id) })
  const history = useQuery({ queryKey: accountKeys.history(id), queryFn: () => listAccountHistory(id) })
  const [editing, setEditing] = useState(false)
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

  if (account.isPending) return <Spinner block label={tr('Đang tải tài khoản')} />
  if (account.isError) return <div className="accounts-state"><FormError>{account.error.message}</FormError>
    <RoomsButton variant="sand" onClick={() => void account.refetch()}>{tr('Thử lại')}</RoomsButton></div>
  const a = account.data
  const state = a.isDeleted ? tr('Đã xóa') : a.isActive ? tr('Đang hoạt động') : tr('Đã khóa')

  const askLock = () => setConfirm({
    title: a.isActive ? tr('Khóa tài khoản này?') : tr('Mở khóa tài khoản này?'),
    body: <p>{a.isActive ? tr('Người dùng sẽ bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho tới khi mở khóa.') : tr('Người dùng đăng nhập lại được như trước.')}</p>,
    label: a.isActive ? tr('Khóa tài khoản') : tr('Mở khóa'),
    run: () => updateAccount(id, { isActive: !a.isActive }),
  })
  const askReset = () => setConfirm({
    title: tr('Đặt lại mật khẩu?'),
    body: <p>{tr('Hệ thống tạo một mật khẩu tạm, chỉ hiện một lần. Người dùng bị đăng xuất khỏi mọi thiết bị và phải đổi mật khẩu khi đăng nhập.')}</p>,
    label: tr('Đặt lại mật khẩu'),
    run: async () => setPassword((await resetAccountPassword(id)).temporaryPassword),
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
    [tr('Vai trò'), tr(ROLE_LABELS[a.role] ?? a.role)],
    [tr('Trạng thái'), state],
    [tr('Cách đăng nhập'), tr(METHOD_LABELS[a.loginMethod] ?? a.loginMethod)],
    [tr('Gmail đã liên kết'), a.googleEmail ?? tr('Chưa liên kết')],
    [tr('Phải đổi mật khẩu'), a.mustChangePassword ? tr('Có') : tr('Không')],
    [tr('Ngôn ngữ'), a.locale === 'en' ? 'English' : 'Tiếng Việt'],
    [tr('Ngày tạo'), when(a.createdAt)],
    [tr('Đăng nhập lần cuối'), a.lastLoginAt ? when(a.lastLoginAt) : tr('Chưa đăng nhập')],
    ...(a.role === 'MANAGER' || a.role === 'BOSS' ? [
      [tr('Số liên hệ công khai'), a.contactPhone ?? '—'], ['Zalo', a.zaloUrl ?? '—'], ['Facebook', a.facebookUrl ?? '—'],
    ] as [string, ReactNode][] : []),
    ...(a.role === 'MANAGER' ? [[tr('Tòa phụ trách'), a.buildings.length === 0 ? tr('Chưa được giao tòa nào')
      : a.buildings.map(b => `${b.name} (${b.code})`).join('; ')]] as [string, ReactNode][] : []),
    ...(a.contracts.length > 0 ? [[tr('Hợp đồng'), a.contracts.map(c => `${c.code} · ${c.buildingName} · ${tr('phòng')} ${c.roomCode} · ${c.status}`).join('; ')]] as [string, ReactNode][] : []),
    [tr('Số lịch hẹn'), String(a.viewingCount)],
  ]

  return <section className="accounts-detail" aria-labelledby="account-detail-title">
    <header className="accounts-detail-head">
      <h2 id="account-detail-title">{a.fullName} <span>· {a.phone}</span></h2>
      <RoomsButton variant="outline" onClick={onClose}>{tr('Đóng chi tiết')}</RoomsButton>
    </header>
    <dl className="accounts-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>

    <div className="accounts-actions">
      {a.canEdit && <RoomsButton variant="outline" onClick={() => setEditing(true)}>{tr('Sửa thông tin')}</RoomsButton>}
      {a.canLock && <RoomsButton variant="outline" onClick={askLock}>{a.isActive ? tr('Khóa tài khoản') : tr('Mở khóa')}</RoomsButton>}
      {a.canResetPassword && <RoomsButton variant="outline" onClick={askReset}>{tr('Đặt lại mật khẩu')}</RoomsButton>}
      {a.canDelete && <RoomsButton variant="outline" onClick={() => setDeleting(true)}>{tr('Xóa tài khoản')}</RoomsButton>}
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
            <p className="accounts-history-title">{when(entry.createdAt)} · {tr(ACTION_LABELS[entry.action] ?? entry.action)} · {entry.actor?.fullName ?? tr('Hệ thống')}</p>
            <Changes entry={entry} />
          </div>
          <RoomsButton variant="outline" aria-label={`${tr('Xóa mục lịch sử')} ${when(entry.createdAt)}`} onClick={() => askDeleteEntry(entry)}>{tr('Xóa')}</RoomsButton>
        </li>)}
      </ol>}
    </section>

    {editing && <EditDialog title={tr('Sửa thông tin tài khoản')} closeLabel={tr('Đóng biểu mẫu')} onClose={() => setEditing(false)}>
      <EditForm account={a} onDone={() => { setEditing(false); void refresh() }} onCancel={() => setEditing(false)} />
    </EditDialog>}

    <ConfirmDialog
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
  </section>
}

// old → new of each changed field (ACC-09); other rows show their action only.
function Changes({ entry }: { entry: HistoryEntry }) {
  const tr = useStaffText()
  const before = asRecord(entry.before), after = asRecord(entry.after)
  const keys = Object.keys(after).filter(key => key in FIELD_LABELS)
  if (keys.length === 0) return null
  const show = (value: unknown) => value === null || value === undefined || value === '' ? tr('(trống)') : value === true ? tr('Có') : value === false ? tr('Không') : String(value)
  return <ul className="accounts-history-changes">
    {keys.map(key => <li key={key}>{tr(FIELD_LABELS[key])}: {show(before[key])} → {show(after[key])}</li>)}
  </ul>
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

const editFields = ['fullName', 'phone', 'email'] as const

function EditForm({ account, onDone, onCancel }: { account: Account; onDone(): void; onCancel(): void }) {
  const tr = useStaffText()
  const [formError, setFormError] = useState('')
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<AccountEditValues>({
    resolver: zodResolver(accountEditSchema),
    defaultValues: { fullName: account.fullName, phone: account.phone, email: account.email ?? '' },
  })

  async function onSubmit(values: AccountEditValues) {
    setFormError('')
    // Only what changed is sent; a blank email clears it.
    const body: { fullName?: string; phone?: string; email?: string | null } = {}
    if (values.fullName !== account.fullName) body.fullName = values.fullName
    if (values.phone !== account.phone) body.phone = values.phone
    const email = values.email === '' ? null : values.email.toLowerCase()
    if (email !== account.email) body.email = email
    if (Object.keys(body).length === 0) return onDone()
    try {
      await updateAccount(account.id, body)
      onDone()
    } catch (error) {
      setFormError(applyApiError(error, setError, editFields))
    }
  }

  return <form noValidate className="accounts-form" aria-busy={isSubmitting || undefined} onSubmit={handleSubmit(onSubmit)}>
    <TextField label={tr('Họ và tên')} autoComplete="off" error={errors.fullName?.message} {...register('fullName')} />
    <TextField label={tr('Số điện thoại')} inputMode="tel" autoComplete="off" error={errors.phone?.message} {...register('phone')} />
    <TextField label={tr('Email')} type="email" autoComplete="off" error={errors.email?.message} {...register('email')} />
    {account.role === 'GUEST' && <p className="accounts-hint">{tr('Đổi email thì email mới thành chưa xác minh và khách nhận mã xác minh qua email đó.')}</p>}
    <FormError>{formError}</FormError>
    <div className="accounts-actions">
      <RoomsButton type="submit" disabled={isSubmitting}>{tr('Lưu thay đổi')}{isSubmitting && <Spinner label={tr('Đang lưu')} />}</RoomsButton>
      <RoomsButton variant="outline" onClick={onCancel}>{tr('Hủy')}</RoomsButton>
    </div>
  </form>
}
