import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChatReplyAction, ChatReplyQuote, FormError, RoomsButton, StatusBadge } from '../../components'
import { staffChatStamp } from '../public/staff-chat-display'
import { invalidateViewings } from '../viewings/api'
import { changeTask, decideProposal, getPhoto, teamKeys, type ProposalState, type TeamMessage, type TeamQuote } from './team-api'

const states: Record<ProposalState, string> = {
  PENDING: 'Chờ xác nhận', CONFIRMED: 'Đã xác nhận', CANCELLED: 'Đã hủy', EXPIRED: 'Đã hết hạn',
}
const DAY = 86_400_000
const hanoiDate = (instant: number) => new Date(instant + 7 * 3_600_000).toISOString().slice(0, 10)

function BotText({ text }: { text: string }) {
  const parts = text.split(/(\/ql\/lich-hen\?id=\d+|\/ql\/viec\b|Phụ trách: @[^\n]+)/g)
  return <div className="team-text">{parts.map((part, index) => {
    if (/^\/ql\/lich-hen\?id=[1-9]\d*$/.test(part)) return <Link key={index} to={part}>Mở lịch hẹn</Link>
    if (part === '/ql/viec') return <Link key={index} to={part}>trang Việc</Link>
    if (part.startsWith('Phụ trách: @')) return <span key={index}>Phụ trách: <strong>{part.slice('Phụ trách: '.length)}</strong></span>
    return part
  })}</div>
}

function TeamPhoto({ id, position }: { id: number; position?: number }) {
  const [photo, setPhoto] = useState<{ url: string; expiresAt: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let timeout: number | undefined
    void getPhoto(id, controller.signal, position).then(result => {
      if (controller.signal.aborted) return
      setPhoto(result)
      const remaining = Date.parse(result.expiresAt) - Date.now()
      if (Number.isFinite(remaining) && remaining > 0) {
        timeout = window.setTimeout(() => setAttempt(value => value + 1), Math.min(300_000, remaining))
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => { controller.abort(); window.clearTimeout(timeout) }
  }, [id, position, attempt])
  if (error) return <RoomsButton variant="outline" onClick={() => { setError(false); setPhoto(null); setAttempt(value => value + 1) }}>Không tải được ảnh · Thử lại</RoomsButton>
  if (!photo) return <span className="team-muted">Đang tải ảnh…</span>
  return <img className="team-photo" src={photo.url} alt={position ? `Ảnh đính kèm ${position}` : 'Ảnh đính kèm'} referrerPolicy="no-referrer" onError={() => setError(true)} />
}

function Proposal({ message, userId, boss, scope }: ItemProps) {
  const client = useQueryClient()
  const type = message.payload?.type
  const [expired, setExpired] = useState(() => Date.now() > Date.parse(message.createdAt) + DAY)
  useEffect(() => {
    if (expired || message.proposalState !== 'PENDING') return
    const remaining = Date.parse(message.createdAt) + DAY + 1 - Date.now()
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, remaining))
    return () => window.clearTimeout(timer)
  }, [expired, message.createdAt, message.proposalState])
  const decide = useMutation({
    mutationFn: (action: 'confirm' | 'cancel') => decideProposal(message.id, action),
    onSuccess: (_, action) => {
      if (action === 'confirm' && type === 'viewing_assignment') return invalidateViewings(client)
    },
    onSettled: () => client.invalidateQueries({ queryKey: teamKeys.root(scope) }),
  })
  const state = expired && message.proposalState === 'PENDING' ? 'EXPIRED' : message.proposalState
  const draft = type === 'group_post'
  const owner = message.payload?.senderId === userId && (draft ? boss : type === 'proposal' || type === 'viewing_assignment')
  return <div className="team-proposal">
    <div className="team-proposal-head">{draft && <strong>Đề xuất đăng vào nhóm</strong>}
      {state && <StatusBadge tone={state === 'CONFIRMED' ? 'available' : 'reserved'}>{states[state]}</StatusBadge>}</div>
    <div className="team-text">{message.body}</div>
    {owner && state === 'PENDING' && <div className="team-actions">
      <RoomsButton disabled={decide.isPending} onClick={() => decide.mutate('confirm')}>Xác nhận</RoomsButton>
      <RoomsButton variant="outline" disabled={decide.isPending} onClick={() => decide.mutate('cancel')}>Hủy</RoomsButton>
    </div>}
    {state === 'PENDING' && <FormError>{decide.error?.message}</FormError>}
  </div>
}

interface ItemProps {
  onReply?: (quote: TeamQuote) => void
  message: TeamMessage; scope: string; userId: number; boss: boolean; day: number; doneTasks?: ReadonlySet<number>; botName?: string | null
  onOpenPerson?: (id: number) => void
  onOpenBot?: () => void
  /** Continues the sender's run: no name or time above it (Messenger style). */
  continued?: boolean
  /** Last message of its run. */
  ends?: boolean
}

function PersonalMentions({ message, userId, onOpenPerson }: Pick<ItemProps, 'message' | 'userId' | 'onOpenPerson'>) {
  const body = message.body ?? ''
  const spans = message.payload?.type === 'mentions' ? message.payload.mentions : undefined
  const parts: ReactNode[] = []
  let cursor = 0
  for (const span of spans ?? []) {
    if ((!onOpenPerson && span.userId !== userId) || span.start < cursor || body[span.start] !== '@' || span.end <= span.start || span.end > body.length) continue
    const label = body.slice(span.start, span.end)
    parts.push(body.slice(cursor, span.start), span.userId === userId
      ? <strong className="team-personal-mention" key={span.start}>{label}</strong>
      : <button type="button" className="team-person-link" key={span.start} aria-label={`Nhắn với ${label.slice(1)}`}
          onClick={() => onOpenPerson?.(span.userId)}>{label}</button>)
    cursor = span.end
  }
  return <div className="team-text">{parts}{body.slice(cursor)}</div>
}

export function TeamMessageItem(props: ItemProps) {
  const { message, userId, boss, scope, day, doneTasks, onOpenPerson, onOpenBot } = props
  const stamp = staffChatStamp(message.createdAt, day)
  const client = useQueryClient()
  const undo = useMutation({
    mutationFn: (taskId: number) => changeTask(taskId, 'undone'),
    onSettled: () => client.invalidateQueries({ queryKey: teamKeys.root(scope) }),
  })
  const p = message.payload
  const inquiryId = message.kind === 'BOT' && (p?.type === 'public_inquiry' || p?.type === 'inquiry_assignment_reminder') && (boss || p.recipientId === userId) ? p.inquiryId : undefined
  const taskId = p?.type === 'task_done' ? p.taskId : undefined
  const date = p?.onDate ?? (stamp && hanoiDate(Date.parse(message.createdAt)))
  const canUndo = !!taskId && doneTasks?.has(taskId) && (p?.reportedById === userId || boss) && date === hanoiDate(day)
  const byBot = message.kind !== 'TEXT'
  const author = byBot ? props.botName ?? 'Bot Rooms' : message.mine ? 'Bạn' : message.senderName
  let content: ReactNode
  if (message.kind === 'TASK_PROPOSAL') content = <Proposal {...props} />
  else if (message.kind === 'BOT') content = <BotText text={message.body ?? ''} />
  else content = <PersonalMentions message={message} userId={userId} onOpenPerson={onOpenPerson} />
  const peerId = !message.mine && message.senderId !== userId ? message.senderId : null
  const openAuthor = byBot ? onOpenBot : onOpenPerson && peerId ? () => onOpenPerson(peerId) : undefined
  return <li className="team-message rooms-chat-reply-target" data-mine={message.mine || undefined} data-kind={message.kind}
    data-continued={props.continued || undefined} data-ends={props.ends || undefined}>
    {!props.continued && <div className="team-byline">
      {message.mine ? null : openAuthor && author ? <button type="button" className="team-person-link"
        aria-label={byBot ? `Mở chat riêng với ${author}` : `Nhắn với ${author}`}
        onClick={openAuthor}><strong>{author}</strong></button> : <strong>{author}</strong>}
      <time dateTime={message.createdAt} title={stamp?.full}>{stamp?.clock}</time>
    </div>}
    <div className="team-bubble-row">
    <div className="team-bubble" title={stamp?.full}>
      {p?.quote && <ChatReplyQuote {...p.quote} />}
      {content}
      {inquiryId && <Link to={`/ql/yeu-cau?tab=public&inquiryId=${inquiryId}`}>Mở yêu cầu #{inquiryId}</Link>}
      {message.images ? message.images.map(photo => <div className="team-photo-slot" key={photo.position}>{photo.expired
        ? <span className="team-muted">Ảnh {photo.position} đã hết hạn</span> : <TeamPhoto id={message.id} position={photo.position} />}</div>)
        : message.imageExpired ? <span className="team-muted">Ảnh đã hết hạn</span> : message.hasImage && <TeamPhoto id={message.id} />}
      {canUndo && <RoomsButton variant="outline" disabled={undo.isPending} onClick={() => undo.mutate(taskId)}>Hoàn tác</RoomsButton>}
      <FormError>{undo.error?.message}</FormError>
    </div>
    {props.onReply && <ChatReplyAction onClick={() => props.onReply?.({
      messageId: message.id, author: author ?? '', excerpt: Array.from(message.body ?? 'Ảnh').slice(0, 160).join(''),
    })} />}
    {props.continued && <time className="team-time" dateTime={message.createdAt}>{stamp?.clock}</time>}
    </div>
  </li>
}
