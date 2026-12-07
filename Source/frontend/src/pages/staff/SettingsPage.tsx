import { useStaffText } from '../../shared/i18n/staff'
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { Checkbox, ConfirmDialog, EditDialog, FormError, RoomsButton, Spinner, StatusBadge, TextField } from '../../components'
import { TextAreaField } from '../../features/buildings/fields'
import { useContractAction } from '../../features/contracts/actions'
import { EmailFields, type EmailTemplates } from '../../features/settings/SettingsFields'
import { apiRequest, ApiError } from '../../shared/api'
import '../../features/contracts/contracts.css'

const names = { bank_account: 'Tài khoản ngân hàng', default_contact: 'Liên hệ mặc định', contract_template: 'Mẫu hợp đồng', email_templates: 'Mẫu email' }
type Key = keyof typeof names
type Fields = Record<string, string | null>
interface Settings {
  bank_account: Fields | null
  default_contact: Fields | null
  contract_template: { content: string; isDraft: boolean }
  email_templates: EmailTemplates
  webhook: { provider: string; enabled: boolean }
}
const fieldNames = {
  bank_account: { bankBin: 'Mã BIN ngân hàng', bankName: 'Tên ngân hàng', accountNo: 'Số tài khoản', accountName: 'Chủ tài khoản' },
  default_contact: { phone: 'Điện thoại', zaloUrl: 'Zalo', facebookUrl: 'Facebook', instagramUrl: 'Instagram', tiktokUrl: 'TikTok' },
}

type EditorProps = { kind: Key; data: Settings; scope: string }

function SettingsCard(props: EditorProps) {
  const { kind, data } = props
  const tr = useStaffText()
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  return <section className="settings-panel"><header><h2>{tr(names[kind])}</h2>
    <RoomsButton variant="outline" aria-haspopup="dialog" aria-label={tr('Xem chi tiết') + ' · ' + tr(names[kind])}
      onClick={() => { setSaved(false); setEditing(true) }}>{tr('Chi tiết')}</RoomsButton></header>
    {(kind === 'bank_account' || kind === 'default_contact') && <dl>{Object.entries(fieldNames[kind]).map(([key, label]) =>
      <div key={key}><dt>{tr(label)}</dt><dd>{data[kind]?.[key] || '—'}</dd></div>)}</dl>}
    {kind === 'contract_template' && <p>{data.contract_template.isDraft ? tr('BẢN NHÁP - chưa dùng để ký') : tr('Đang dùng bản chính thức.')}</p>}
    {saved && <p role="status">{tr("Đã lưu.")}</p>}
    {editing && <EditDialog placement="side" title={tr(names[kind])} eyebrow={tr('Cài đặt')} closeLabel={tr('Đóng biểu mẫu')} onClose={() => setEditing(false)}>
      <Editor {...props} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); setSaved(true) }} />
    </EditDialog>}
  </section>
}

function Editor({ kind, data, scope, onClose, onSaved }: EditorProps & { onClose(): void; onSaved(): void }) {
  const tr = useStaffText()
  const [fields, setFields] = useState<Fields>(() => kind === 'bank_account' || kind === 'default_contact' ? data[kind] ?? {} : {})
  const [content, setContent] = useState(data.contract_template.content)
  const [official, setOfficial] = useState(!data.contract_template.isDraft)
  const [emails, setEmails] = useState(data.email_templates)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmation, setConfirmation] = useState<object | null>(null)
  const action = useContractAction()
  const client = useQueryClient()
  function preview(e: FormEvent) {
    e.preventDefault()
    action.setError('')
    const invalid: Record<string, string> = {}
    let value: object
    if (kind === 'bank_account' || kind === 'default_contact') {
      const trimmed = Object.fromEntries(Object.keys(fieldNames[kind]).map(key => [key, fields[key]?.trim() || null]))
      if (kind === 'bank_account') {
        if (!/^\d{6}$/.test(trimmed.bankBin ?? '')) invalid.bankBin = tr('Nhập mã BIN gồm 6 chữ số.')
        if (!/^[a-zA-Z0-9]{1,30}$/.test(trimmed.accountNo ?? '')) invalid.accountNo = tr('Nhập từ 1 đến 30 chữ hoặc số.')
        if (!trimmed.bankName) invalid.bankName = tr('Nhập tên ngân hàng.')
        if (!trimmed.accountName) invalid.accountName = tr('Nhập tên chủ tài khoản.')
      } else {
        if (trimmed.phone && !/^0\d{9}$/.test(trimmed.phone)) invalid.phone = tr('Nhập số điện thoại gồm 10 chữ số, bắt đầu bằng 0.')
        for (const key of ['zaloUrl', 'facebookUrl', 'instagramUrl', 'tiktokUrl']) if (trimmed[key]) {
          if (!URL.canParse(trimmed[key]) || !['http:', 'https:'].includes(new URL(trimmed[key]).protocol)) invalid[key] = tr('Nhập liên kết http hoặc https hợp lệ.')
        }
      }
      value = trimmed
    } else if (kind === 'contract_template') {
      if (!content.trim()) invalid.content = tr('Nhập nội dung mẫu hợp đồng.')
      value = { content, isDraft: !official }
    } else value = emails
    setErrors(invalid)
    if (!Object.keys(invalid).length) setConfirmation(value)
  }
  async function save() {
    if (!confirmation) return
    const ok = await action.run(async () => {
      await apiRequest('/settings', { method: 'PATCH', body: { key: kind, value: confirmation } })
      await Promise.all([client.invalidateQueries({ queryKey: ['settings', scope] }), client.invalidateQueries({ queryKey: ['audit-logs'] }),
        ...(kind === 'default_contact' ? [client.invalidateQueries({ queryKey: ['public', 'contact'] })] : [])])
    }, error => {
      if (error instanceof ApiError && error.fields) {
        setErrors(Object.fromEntries(Object.entries(error.fields).map(([key, message]) => [key.replace(/^value\./, ''), message])))
      }
      return error instanceof Error ? error.message : tr('Không thể lưu cài đặt.')
    })
    setConfirmation(null); if (ok) onSaved()
  }
  return <>
    {kind === 'bank_account' && <p>{tr('Thông tin tài khoản nhận thanh toán tiền phòng và dịch vụ.')}</p>}
    {kind === 'default_contact' && <p>{tr('Kênh liên hệ hiển thị cho cư dân và khách tìm phòng.')}</p>}
  <form className="contracts-form" aria-busy={action.pending || undefined} onSubmit={preview}>
    {(kind === 'bank_account' || kind === 'default_contact') && <div className="settings-field-grid">{Object.entries(fieldNames[kind]).map(([key, label]) =>
      <TextField key={key} name={key} label={tr(label)} value={fields[key] ?? ''} onChange={e => setFields({ ...fields, [key]: e.target.value })} error={errors[key]} />)}</div>}
    {kind === 'contract_template' && <><p>{data.contract_template.isDraft ? tr('BẢN NHÁP - chưa dùng để ký') : tr('Đang dùng bản chính thức.')}</p>
      <p>{tr('Đầu dòng: "= " căn giữa in đậm, "~ " căn giữa, "* " in đậm, "| trái|phải" hai cột.')}</p>
      <TextAreaField label={tr("Nội dung mẫu hợp đồng")} rows={10} value={content} onChange={e => setContent(e.target.value)} error={errors.content ?? errors.value} />
      <Checkbox label={tr('Bản chính thức (bỏ nhãn BẢN NHÁP khi in)')} checked={official} onChange={e => setOfficial(e.target.checked)} /></>}
    {kind === 'email_templates' && <EmailFields value={emails} change={setEmails} error={errors.value} />}
    <div className="settings-form-actions"><RoomsButton type="submit" disabled={action.pending}>{tr("Lưu")} {tr(names[kind]).toLowerCase()}</RoomsButton>
    <RoomsButton variant="outline" onClick={onClose} disabled={action.pending}>{tr("Hủy")}</RoomsButton></div>
    {action.error && <FormError>{action.error}</FormError>}
  </form><ConfirmDialog open={!!confirmation} title={tr('Lưu ') + tr(names[kind]).toLowerCase() + '?'} description={tr("Áp dụng thay đổi cho toàn hệ thống.")}
    confirmLabel={tr("Xác nhận lưu")} cancelLabel={tr('Hủy')} pendingLabel={tr('Đang xử lý')} pending={action.pending}
    onClose={() => { if (!action.pending) setConfirmation(null) }} onConfirm={() => void save()} /></>
}
export function SettingsPage() {
  const tr = useStaffText()
  const { user } = useAuth()
  const [showWebhook, setShowWebhook] = useState(false)
  const scope = authScopeKey(user)
  const q = useQuery({ queryKey: ['settings', scope], queryFn: () => apiRequest<Settings>('/settings') })
  return <div className="admin-settings"><h2 className="rooms-visually-hidden">{tr("Cài đặt")}</h2>
    {q.isPending && <Spinner block label={tr("Đang tải cài đặt")} />}
    {q.isError && <><FormError>{q.error.message}</FormError><RoomsButton onClick={() => void q.refetch()}>{tr("Thử lại")}</RoomsButton></>}
    {q.data && <><section className="settings-panel settings-webhook"><header><h2>Webhook {q.data.webhook.provider}</h2>
      <StatusBadge tone={q.data.webhook.enabled ? 'available' : 'maintenance'}>{q.data.webhook.enabled ? tr('Đang bật') : tr('Đang tắt')}</StatusBadge><RoomsButton variant="outline" aria-haspopup="dialog" onClick={() => setShowWebhook(true)}>{tr('Chi tiết')}</RoomsButton></header>
      {showWebhook && <EditDialog placement="side" title={'Webhook ' + q.data.webhook.provider} eyebrow={tr('Cài đặt')} closeLabel={tr('Đóng chi tiết')} onClose={() => setShowWebhook(false)}>
      <p>{tr('Để tắt webhook, quản trị viên xóa giá trị')} <code>BANK_WEBHOOK_SECRET</code> {tr('trên máy chủ rồi khởi động lại backend.')}</p></EditDialog>}</section>
      {(Object.keys(names) as Key[]).map(kind => <SettingsCard key={scope + kind} kind={kind} data={q.data!} scope={scope} />)}</>}
  </div>
}
