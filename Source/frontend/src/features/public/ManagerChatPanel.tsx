import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, ReactNode } from 'react'
import { chatKeyDown, pastedPhotos } from './chat-input'
import { TextAreaField } from '../buildings/fields'
import { ChatReplyAction, ChatReplyQuote, FormError, RoomsButton, Spinner } from '../../components'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import type { RoomImageAsset } from '../rooms/api'
import { CHAT_IMAGE_TYPES, pickImageError } from './chat'
import {
  accessDenied, getManagerChat, getManagerMessages, getManagerPhoto, MANAGER_HISTORY_REFETCH_MS, MANAGER_MESSAGE_MAX_CHARS,
  markManagerChatRead, openManagerChat, sendManagerMessage, uploadManagerPhoto,
} from './manager-chat'
import type { ManagerChatAudience, ManagerChatSource, ManagerChatState, ManagerConversation, ManagerReplyQuote } from './manager-chat'
import { useChatExpired } from './use-manager-chat-expiry'
import { useManagerChatSocket } from './use-manager-chat-socket'
import type { ManagerChatConnection } from './use-manager-chat-socket'
import { staffChatStamp } from './staff-chat-display'
import { chatRuns } from './chat-runs'

export type ManagerChatEntry = { source: ManagerChatSource; draft: string } | { conversationId: number }

export function ManagerChatPanel({ entry, tenantId }: { entry: ManagerChatEntry; tenantId: number }) {
  const { t } = useI18n()
  const started = useRef(false)
  const stateKey = ['manager-chat', tenantId, 'state'] as const
  const state = useQuery({
    queryKey: stateKey, queryFn: ({ signal }) => getManagerChat(signal), gcTime: 0, retry: false,
    refetchOnMount: 'always', refetchInterval: MANAGER_HISTORY_REFETCH_MS,
  })
  const { refetch } = state
  const { data: openedId, error: openError, mutate: open, isPending: opening } = useMutation({
    gcTime: 0,
    mutationFn: async ({ source, snapshot }: { source: ManagerChatSource; snapshot: ManagerChatState }) => {
      if (source === 'DIRECT' && snapshot.conversation && !snapshot.canChat) return snapshot.conversation.id
      const { conversation } = await openManagerChat(source)
      await refetch()
      return conversation.id
    },
  })
  const source = 'source' in entry ? entry.source : null

  useEffect(() => {
    if (!source || !state.isFetchedAfterMount || !state.isSuccess || started.current) return
    started.current = true
    open({ source, snapshot: state.data })
  }, [source, state.isFetchedAfterMount, state.isSuccess, state.data, open])

  const conversation = state.data?.conversation
  const expired = useChatExpired(conversation?.purgeAt, () => void refetch())

  const targetId = 'conversationId' in entry ? entry.conversationId : openedId
  const available = state.isFetchedAfterMount && !accessDenied(state.error) && conversation && conversation.id === targetId && !expired
  const loading = state.isPending || opening || (source !== null && targetId === undefined && !openError && !state.isError)
  return <>
    <p className="chat-widget-note manager-chat-retention">{t('chat.manager.retention')}</p>
    {loading && <Spinner block label={t('chat.manager.loading')} />}
    {!loading && !available && <FormError>{openError?.message ?? state.error?.message ?? t('chat.manager.unavailable')}</FormError>}
    {available && <TenantThread key={conversation.id} conversation={conversation} tenantId={tenantId}
      managerName={state.data?.manager?.isBoss ? t('chat.manager.buildingManager') : state.data?.manager?.name}
      canChat={state.data?.canChat === true} initialDraft={'draft' in entry ? entry.draft : ''} />}
  </>
}

function TenantThread({ conversation, tenantId, managerName, canChat, initialDraft }: {
  conversation: ManagerConversation; tenantId: number; managerName?: string; canChat: boolean; initialDraft: string
}) {
  const client = useQueryClient()
  const connection = useManagerChatSocket(conversation.id, () => {
    void client.invalidateQueries({ queryKey: ['manager-chat', tenantId] })
  })
  return <ManagerThread id={conversation.id} unread={conversation.unread} scope={tenantId} audience="tenant"
    caption={[conversation.buildingName, conversation.roomCode].filter(Boolean).join(' · ')} contactName={managerName}
    canChat={canChat} initialDraft={initialDraft} connection={connection} />
}

export function ManagerThread({ id, unread, scope, audience, header, contactName, caption, canChat, initialDraft = '', connection, purgeAt, staffDay }: {
  id: number; unread?: number; scope: number | string; audience: ManagerChatAudience; contactName?: string; caption?: string
  header?: ReactNode; canChat: boolean; initialDraft?: string; connection: ManagerChatConnection; purgeAt?: string; staffDay?: number
}) {
  const { lang, t } = useI18n()
  const client = useQueryClient()
  const staff = audience === 'staff'
  const historyKey = [staff ? 'staff-chat' : 'manager-chat', scope, 'messages', id] as const
  const stateKey = staff ? ['staff-chat', scope, 'inbox'] as const : ['manager-chat', scope, 'state'] as const
  const noticeKey = staff ? stateKey : ['notifications', 'me'] as const
  const expired = useChatExpired(purgeAt, () => { void client.invalidateQueries({ queryKey: stateKey }) })
  const history = useInfiniteQuery({
    queryKey: historyKey,
    queryFn: ({ pageParam, signal }) => getManagerMessages(id, pageParam, signal, audience),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: page => page.hasMore ? page.messages.at(-1)?.id : undefined,
    gcTime: 0, retry: false,
    refetchInterval: staff || connection === 'offline' ? MANAGER_HISTORY_REFETCH_MS : false,
  })
  const [draft, setDraft] = useState(initialDraft)
  const [reply, setReply] = useState<ManagerReplyQuote | null>(null)
  const [photo, setPhoto] = useState<{ file: File; asset?: RoomImageAsset } | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const lifetime = useRef<AbortController>(null)
  const lastRead = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const messageInput = useRef<HTMLTextAreaElement>(null)
  const messageList = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (initialDraft) messageInput.current?.focus()
  }, [initialDraft])

  const { mutate: read, error: readError } = useMutation({
    gcTime: 0,
    mutationFn: (upToId: number) => markManagerChatRead(id, upToId, audience),
    onSuccess: () => { void client.invalidateQueries({ queryKey: noticeKey }) },
    onError: (_, upToId) => { if (lastRead.current === upToId) lastRead.current = 0 },
  })
  const send = useMutation({
    gcTime: 0,
    mutationFn: async ({ body, signal, replyToMessageId }: { body: string; signal: AbortSignal; replyToMessageId?: number }) => {
      let asset = photo?.asset
      if (photo && !asset) {
        asset = await uploadManagerPhoto(id, photo.file, t('chat.manager.uploadFailed'), signal, audience)
        setPhoto({ file: photo.file, asset })
      }
      signal.throwIfAborted()
      return sendManagerMessage(id, body, asset, signal, audience, replyToMessageId)
    },
    onSuccess: () => {
      setDraft('')
      setReply(null)
      setPhoto(null)
      void client.invalidateQueries({ queryKey: historyKey })
      if (staff) void client.invalidateQueries({ queryKey: stateKey })
    },
    onError: error => {
      if (accessDenied(error) || (error instanceof ApiError && error.code === 'CONFLICT_STATE')) {
        void client.invalidateQueries({ queryKey: stateKey })
      }
    },
  })
  const newest = history.data?.pages[0]?.messages[0]?.id
  const accessError = [history.error, readError, send.error].find(accessDenied)
  useEffect(() => {
    if (expired || accessError || history.isFetching || !newest || unread === 0 || lastRead.current >= newest || document.visibilityState === 'hidden') return
    lastRead.current = newest
    read(newest)
  }, [accessError, expired, unread, history.dataUpdatedAt, history.isFetching, newest, read])
  useEffect(() => {
    const list = messageList.current
    if (list && newest) list.scrollTop = list.scrollHeight
  }, [newest])
  const body = draft.trim()
  // Count Unicode code points like the database text column. HTML maxlength counts UTF-16 units.
  const bodyError = [...body].length > MANAGER_MESSAGE_MAX_CHARS ? t('chat.manager.tooLong') : body.includes('\0') ? t('chat.manager.invalidText') : null
  const readOnly = !canChat
  if ((readOnly || expired || accessError) && reply) setReply(null)
  const canSend = !readOnly && !send.isPending && Boolean(body || photo) && !bodyError
  function submit(event: FormEvent) {
    event.preventDefault()
    const signal = lifetime.current?.signal
    if (canSend && signal && !signal.aborted) send.mutate({ body, signal, replyToMessageId: reply?.messageId })
  }
  function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    attachPhoto(file)
  }
  function attachPhoto(file?: File) {
    if (!file) return
    const error = pickImageError(file) ?? (file.size === 0 ? 'chat.imageBad' : null)
    setPhotoError(error ? t(error) : null)
    if (!error) setPhoto({ file })
  }

  if (accessError) return <FormError>{accessError.message}</FormError>
  if (expired) return <FormError>{t('chat.manager.unavailable')}</FormError>
  const messages = history.data?.pages.flatMap(page => page.messages).reverse() ?? []
  const dateTime = new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
  const stamps = staff ? messages.map(message => staffChatStamp(message.createdAt, staffDay)) : []
  const runs = staff ? chatRuns(messages.map(message => ({ createdAt: message.createdAt, sender: message.kind === 'SYSTEM' ? 'system' : message.mine ? 'me' : message.senderName ?? '' })), staffDay ?? Date.now()) : []
  return <>
    {header ?? ((contactName || caption) && <div className="manager-chat-contact">
      {contactName && <strong>{contactName}</strong>}
      {caption && <span>{caption}</span>}
    </div>)}
    {connection === 'offline' && <p className="chat-widget-note manager-chat-status" role="status">{t('chat.manager.offline')}</p>}
    <div className="chat-widget-body" ref={messageList}>
      {history.isPending && <Spinner block label={t('chat.manager.loading')} />}
      {history.hasNextPage && <RoomsButton variant="outline" magnetic={false} disabled={history.isFetching}
        onClick={() => void history.fetchNextPage()}>{t('chat.manager.older')}</RoomsButton>}
      {history.isSuccess && !messages.length && <p className="chat-widget-note">{t('chat.manager.empty')}</p>}
      <ol className="chat-widget-log" aria-live="polite">
        {messages.map((message, index) => {
          const stamp = stamps[index]
          const replyAction = !readOnly && !send.isPending && <ChatReplyAction onClick={() => {
            setReply({ messageId: message.id, author: message.senderName, excerpt: message.body && Array.from(message.body).slice(0, 160).join('') })
            messageInput.current?.focus()
          }} />
          return <Fragment key={message.id}>
            {stamp && stamp.day !== stamps[index - 1]?.day && <li className="staff-chat-day">{stamp.heading}</li>}
            {message.kind === 'SYSTEM'
              ? <li className="manager-chat-system rooms-chat-reply-target">{t('chat.manager.handoffMessage')} {replyAction}</li>
              : <li className={`rooms-chat-reply-target chat-widget-msg chat-widget-msg--${message.mine ? 'user' : 'assistant'}`}
                  data-continued={runs[index] || undefined} data-ends={!runs[index + 1] || undefined} title={stamp?.full}>
                  {/* Staff view: a name only above the first message of a run, and none for the tenant or yourself. */}
                  {(!staff || !runs[index]) && <div className="manager-chat-message-meta">
                    <strong className={staff && (message.mine || message.senderName === contactName) ? 'rooms-visually-hidden' : undefined}>{message.mine ? t('chat.you') : message.senderName}</strong>
                    {!staff && <time dateTime={message.createdAt}>{dateTime.format(new Date(message.createdAt))}</time>}
                    {!staff && replyAction}
                  </div>}
                  {message.quote && <ManagerQuote quote={message.quote} />}
                  {message.body && <div>{message.body}</div>}
                  {message.hasImage && <ManagerPhoto conversationId={id} messageId={message.id} audience={audience} />}
                  {stamp && !runs[index + 1] && <time className="staff-chat-sent-at" dateTime={message.createdAt} title={stamp.full}>{stamp.clock}</time>}
                  {staff && replyAction}
                </li>}
          </Fragment>
        })}
      </ol>
      <FormError>{history.error?.message}</FormError>
    </div>
    <FormError>{bodyError || photoError || send.error?.message}</FormError>
    {staff && <p className="staff-chat-retention">{t('chat.manager.retention')}</p>}
    {(!staff || history.data) && (!readOnly ? <form className="chat-widget-form" onSubmit={submit} onKeyDown={chatKeyDown} onPaste={event => {
        if (!send.isPending) void attachPhoto(pastedPhotos(event)[0])
      }}>
      {reply && <ManagerQuote quote={reply} onCancel={send.isPending ? undefined : () => {
        setReply(null)
        messageInput.current?.focus()
      }} />}
      {photo && <div className="chat-widget-attached manager-chat-attachment">
        <span>{photo.file.name}</span><RoomsButton variant="outline" magnetic={false} disabled={send.isPending}
          onClick={() => { setPhoto(null); setPhotoError(null) }}>{t('chat.removeImage')}</RoomsButton>
      </div>}
      <div className="chat-widget-pill manager-chat-composer">
        <input ref={fileInput} type="file" accept={CHAT_IMAGE_TYPES.join(',')} hidden onChange={pickPhoto} />
        <RoomsButton variant="outline" magnetic={false} className="chat-widget-attach" aria-label={t('chat.attach')} title={t('chat.attach')} disabled={send.isPending}
          onClick={() => fileInput.current?.click()}>{staff ? <StaffIcon name="photo" /> : <span className="chat-folder" aria-hidden="true" />}</RoomsButton>
        <TextAreaField rows={1} ref={messageInput} label={t('chat.manager.message')} name="managerMessage" value={draft}
          autoComplete="off" placeholder={t('chat.manager.message')} disabled={send.isPending} onChange={event => setDraft(event.target.value)} />
        <RoomsButton type="submit" magnetic={false} disabled={!canSend}>{send.isPending ? <Spinner label={t('chat.manager.sending')} /> : <>{t('chat.send')}{staff && <StaffIcon name="send" />}</>}</RoomsButton>
      </div>
    </form> : <p className="chat-widget-note">{t('chat.manager.readOnly')}</p>)}
  </>
}

function ManagerQuote({ quote, onCancel }: { quote: ManagerReplyQuote; onCancel?: () => void }) {
  const { t } = useI18n()
  return <ChatReplyQuote author={quote.author ?? t('chat.manager.system')}
    excerpt={quote.author === null ? t('chat.manager.handoffMessage') : quote.excerpt ?? t('chat.manager.photoQuote')}
    onCancel={onCancel} />
}

function ManagerPhoto({ conversationId, messageId, audience }: { conversationId: number; messageId: number; audience: ManagerChatAudience }) {
  const { t } = useI18n()
  const [photo, setPhoto] = useState<{ url: string; expiresAt: string } | null>(null)
  const request = useMutation({ gcTime: 0, mutationFn: () => getManagerPhoto(conversationId, messageId, undefined, audience) })
  useEffect(() => {
    if (!photo) return
    const remaining = Math.min(300_000, Date.parse(photo.expiresAt) - Date.now())
    const timeout = window.setTimeout(() => setPhoto(null), Math.max(0, remaining))
    return () => window.clearTimeout(timeout)
  }, [photo])
  return photo ? <img className="chat-widget-msg-image" referrerPolicy="no-referrer" src={photo.url}
    alt={t('chat.imageAlt')} onError={() => setPhoto(null)} /> : <>
    <RoomsButton variant="sand" magnetic={false} disabled={request.isPending}
      onClick={() => request.mutate(undefined, { onSuccess: result => setPhoto(result) })}>{t('chat.manager.viewPhoto')}</RoomsButton>
    <FormError>{request.error?.message}</FormError>
  </>
}
