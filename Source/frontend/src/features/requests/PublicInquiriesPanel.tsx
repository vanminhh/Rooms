import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authScopeKey, useAuth } from '../../app/auth-context'
import { FormError, RoomsButton, Spinner } from '../../components'
import { apiRequest, apiRequestPage, listPath } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { useStaffText } from '../../shared/i18n/staff'
import { SelectField } from '../buildings/fields'

interface PublicInquiry {
  id: number
  source: 'CONTACT' | 'QUICK_VIEWING'
  status: 'PENDING' | 'HANDLED'
  customerName: string
  phone: string
  email: string | null
  topic: 'rent' | 'technical' | 'contract' | 'feedback' | null
  message: string | null
  building: { name: string; code: string } | null
  recipient: { fullName: string }
  taskId: number | null
  createdAt: string
}

export function PublicInquiriesPanel({ buildingId }: { buildingId?: number }) {
  const tr = useStaffText()
  const { t, lang } = useI18n()
  const { user } = useAuth()
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [page, setPage] = useState(1)
  const scope = authScopeKey(user)
  const focused = params.has('inquiryId')
  const id = Number(params.get('inquiryId'))
  const validId = Number.isSafeInteger(id) && id > 0 && id <= 2147483647
  const status = params.get('status')
  const mine = params.get('mine') === 'true'
  const allBuildings = params.get('buildings') === 'all'
  const filters = focused ? { id } : {
    buildingId: allBuildings ? undefined : buildingId, mine: mine || undefined,
    status: status === 'PENDING' || status === 'HANDLED' ? status : undefined,
  }
  const query = useQuery({
    queryKey: ['public-inquiries', scope, filters, focused ? 1 : page],
    enabled: !focused || validId,
    queryFn: () => apiRequestPage<PublicInquiry>(listPath('/staff/inquiries', { ...filters, page: focused ? 1 : page })),
    refetchInterval: 30_000,
  })
  const handle = useMutation({
    mutationFn: (inquiryId: number) => apiRequest<PublicInquiry>(`/staff/inquiries/${inquiryId}/handle`, { method: 'PATCH' }),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['public-inquiries', scope] }),
        client.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
    },
  })
  function change(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
    setPage(1)
    handle.reset()
  }
  const unavailable = tr('Không tìm thấy yêu cầu trong phạm vi của bạn.')
  const rows = query.data?.data
  const date = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
  return <section className="service-inquiries-panel" aria-label={tr('Yêu cầu của khách')}>
    {focused ? <RoomsButton variant="outline" onClick={() => change('inquiryId', '')}>{tr('Trở về danh sách')}</RoomsButton> :
      <div className="requests-filters">
        <SelectField label={tr('Trạng thái')} value={status || ''} onChange={e => change('status', e.target.value)}>
          <option value="">{tr('Tất cả trạng thái')}</option><option value="PENDING">{tr('Chờ xử lý')}</option><option value="HANDLED">{tr('Đã xử lý')}</option>
        </SelectField>
        {buildingId !== undefined && <SelectField label={tr('Tòa nhà')} value={allBuildings ? 'all' : ''} onChange={e => change('buildings', e.target.value)}>
          <option value="">{tr(mine ? 'Tòa đang chọn và hồ sơ được giao ngoài tòa phụ trách' : 'Tòa đang chọn')}</option><option value="all">{tr('Mọi tòa, kể cả chưa chọn tòa')}</option>
        </SelectField>}
        {user?.role === 'BOSS' && <SelectField label={tr('Người phụ trách')} value={mine ? 'true' : ''} onChange={e => change('mine', e.target.value)}>
          <option value="">{tr('Tất cả người phụ trách')}</option><option value="true">{tr('Giao cho tôi')}</option>
        </SelectField>}
      </div>}
    {focused && !validId ? <p>{unavailable}</p> : query.isPending && <Spinner block label={tr('Đang tải yêu cầu')} />}
    {query.isError && <><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{tr('Thử lại')}</RoomsButton></>}
    <FormError>{handle.error?.message}</FormError>
    {rows && !rows.length && <p className="service-inquiries-empty">{focused ? unavailable : tr('Chưa có yêu cầu phù hợp.')}</p>}
    {rows && <div className="service-inquiries-grid">{rows.map(row => <article key={row.id} className="service-inquiry-card">
      <header><p>#{row.id} · {(row.building ? `${row.building.name} (${row.building.code})` : tr('Chưa chọn tòa'))} · {lang === 'en' ? 'No room selected' : 'Chưa chọn phòng'}</p><span className="service-inquiry-status">{tr(row.status === 'HANDLED' ? 'Đã xử lý' : 'Chờ xử lý')}</span></header>
      <h3>{tr(row.source === 'CONTACT' ? 'Yêu cầu tư vấn' : 'Đăng ký xem phòng nhanh')}</h3>
      <p><strong>{row.customerName}</strong> · <a href={`tel:${row.phone}`}>{row.phone}</a></p>
      {row.email && <p>{row.email}</p>}
      {row.topic && <p>{t(`contact.topic.${row.topic}`)}</p>}
      {row.message && <p className="service-inquiry-note">{row.message}</p>}
      <p>{tr('Người phụ trách')} · {row.recipient.fullName}{row.taskId && <> · {tr('Việc')} #{row.taskId}</>}</p>
      <time dateTime={row.createdAt}>{date.format(new Date(row.createdAt))}</time>
      {row.status === 'PENDING' && <RoomsButton disabled={handle.isPending} onClick={() => handle.mutate(row.id)}>{tr('Đánh dấu đã xử lý')}</RoomsButton>}
    </article>)}</div>}
    {!focused && query.data && (page > 1 || query.data.meta.total > query.data.meta.limit) && <nav aria-label={tr('Phân trang yêu cầu')}>
      <RoomsButton variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tr('Trang trước')}</RoomsButton>
      <span>{tr('Trang')} {page} · {query.data.meta.total} {tr('yêu cầu')}</span>
      <RoomsButton variant="outline" disabled={page * query.data.meta.limit >= query.data.meta.total} onClick={() => setPage(page + 1)}>{tr('Trang sau')}</RoomsButton>
    </nav>}
  </section>
}
