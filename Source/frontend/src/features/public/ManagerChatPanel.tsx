import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { FormError, RoomsButton, Spinner, TextField } from '../../components'
import { ApiError } from '../../shared/api'
import { useI18n } from '../../shared/i18n'
import type { RoomImageAsset } from '../rooms/api'
import { CHAT_IMAGE_TYPES, pickImageError } from './chat'
import {
  getManagerChat, getManagerMessages, getManagerPhoto, MANAGER_HISTORY_REFETCH_MS, MANAGER_MESSAGE_MAX_CHARS,
  markManagerChatRead, openManagerChat, sendManagerMessage, uploadManagerPhoto,
} from './manager-chat'
import type { ManagerChatSource, ManagerChatState, ManagerConversation } from './manager-chat'
import { useManagerChatSocket } from './use-manager-chat-socket'

export type ManagerChatEntry = { source: ManagerChatSource; draft: string } | { conversationId: number }

function accessDenied(error: Error | null): boolean {
  return error instanceof ApiError && ([401, 403, 404].includes(error.status) || error.code === 'SESSION_CHANGED')
}

export function ManagerChatPanel({ entry, tenantId }: { entry: ManagerChatEntry; tenantId: number }) {
  const { t } = useI18n()
  const started = useRef(false)
  const [expiredAt, setExpiredAt] = useState<string | null>(null)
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
  const purgeAt = conversation?.purgeAt
  useEffect(() => {
    if (!purgeAt) return
    const expiry = purgeAt
    const deadline = Date.parse(expiry)
    let timeout: number
    function checkExpiry() {
      window.clearTimeout(timeout)
      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        setExpiredAt(expiry)
        void refetch()
      } else {
        timeout = window.setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647))
      }
    }
    timeout = window.setTimeout(checkExpiry, Math.min(Math.max(0, deadline - Date.now()), 2_147_483_647))
    document.addEventListener('visibilitychange', checkExpiry)
    return () => {
      window.clearTimeout(timeout)
      document.removeEventListener('visibilitychange', checkExpiry)
    }
  }, [purgeAt, refetch])

  const targetId = 'conversationId' in entry ? entry.conversationId : openedId
  const available = state.isFetchedAfterMount && !accessDenied(state.error) && conversation && conversation.id === targetId && purgeAt !== expiredAt
  const loading = state.isPending || opening || (source !== null && targetId === undefined && !openError && !state.isError)
  return <>
    <p className="chat-widget-note manager-chat-retention">{t('chat.manager.retention')}</p>
    {loading && <Spinner block label={t('chat.manager.loading')} />}
    {!loading && !available && <FormError>{openError?.message ?? state.error?.message ?? t('chat.manager.unavailable')}</FormError>}
    {available && <ManagerThread key={conversation.id} conversation={conversation} tenantId={tenantId}
      managerName={state.data?.manager?.isBoss ? t('chat.manager.buildingManager') : state.data?.manager?.name}
      canChat={state.data?.canChat === true} initialDraft={'draft' in entry ? entry.draft : ''} />}
  </>
}

function ManagerThread({ conversation, tenantId, managerName, canChat, initialDraft }: {
  conversation: ManagerConversation; tenantId: number; managerName?: string; canChat: boolean; initialDraft: string
}) {
  const { lang, t } = useI18n()
  const client = useQueryClient()
  const id = conversation.id
  const historyKey = ['manager-chat', tenantId, 'messages', id] as const
  const stateKey = ['manager-chat', tenantId, 'state'] as const
  const noticeKey = ['notifications', 'me'] as const
  const connection = useManagerChatSocket(id, () => {
    void client.invalidateQueries({ queryKey: historyKey })
    void client.invalidateQueries({ queryKey: stateKey })
  })
  const history = useInfiniteQuery({
    queryKey: historyKey,
    queryFn: ({ pageParam, signal }) => getManagerMessages(id, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: page => page.hasMore ? page.messages.at(-1)?.id : undefined,
    gcTime: 0, retry: false,
    refetchInterval: connection === 'offline' ? MANAGER_HISTORY_REFETCH_MS : false,
  })
  const [draft, setDraft] = useState(initialDraft)
  const [photo, setPhoto] = useState<{ file: File; asset?: RoomImageAsset } | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const lifetime = useRef<AbortController>(null)
  const lastRead = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const messageInput = useRef<HTMLInputElement>(null)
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
    mutationFn: (upToId: number) => markManagerChatRead(id, upToId),
    onSuccess: () => { void client.invalidateQueries({ queryKey: noticeKey }) },
    onError: (_, upToId) => { if (lastRead.current === upToId) lastRead.current = 0 },
  })
  const send = useMutation({
    gcTime: 0,
    mutationFn: async ({ body, signal }: { body: string; signal: AbortSignal }) => {
      let asset = photo?.asset
      if (photo && !asset) {
        asset = await uploadManagerPhoto(id, photo.file, t('chat.manager.uploadFailed'), signal)
        setPhoto({ file: photo.file, asset })
      }
      signal.throwIfAborted()
      return sendManagerMessage(id, body, asset, signal)
    },
    onSuccess: () => {
      setDraft('')
      setPhoto(null)
      void client.invalidateQueries({ queryKey: historyKey })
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
    if (accessError || history.isFetching || !newest || !conversation.unread || lastRead.current >= newest || document.visibilityState === 'hidden') return
    lastRead.current = newest
    read(newest)
  }, [accessError, conversation.unread, history.dataUpdatedAt, history.isFetching, newest, read])
  useEffect(() => {
    const list = messageList.current
    if (list && newest) list.scrollTop = list.scrollHeight
  }, [newest])
  const body = draft.trim()
  // Count Unicode code points like the database text column. HTML maxlength counts UTF-16 units.
  const bodyError = [...body].length > MANAGER_MESSAGE_MAX_CHARS ? t('chat.manager.tooLong') : body.includes('\0') ? t('chat.manager.invalidText') : null
  const canSend = canChat && !send.isPending && Boolean(body || photo) && !bodyError
  function submit(event: FormEvent) {
    event.preventDefault()
    const signal = lifetime.current?.signal
    if (canSend && signal && !signal.aborted) send.mutate({ body, signal })
  }
  function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const error = pickImageError(file) ?? (file.size === 0 ? 'chat.imageBad' : null)
    setPhotoError(error ? t(error) : null)
    if (!error) setPhoto({ file })
  }

  if (accessError) return <FormError>{accessError.message}</FormError>
  const messages = history.data?.pages.flatMap(page => page.messages).reverse() ?? []
  const dateTime = new Intl.DateTimeFormat(lang, { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
  return <>
    <div className="manager-chat-contact">
      {managerName && <strong>{managerName}</strong>}
      <span>{[conversation.buildingName, conversation.roomCode].filter(Boolean).join(' · ')}</span>
    </div>
    {connection === 'offline' && <p className="chat-widget-note manager-chat-status" role="status">{t('chat.manager.offline')}</p>}
    <div className="chat-widget-body" ref={messageList}>
      {history.isPending && <Spinner block label={t('chat.manager.loading')} />}
      {history.hasNextPage && <RoomsButton variant="outline" magnetic={false} disabled={history.isFetching}
        onClick={() => void history.fetchNextPage()}>{t('chat.manager.older')}</RoomsButton>}
      {history.isSuccess && !messages.length && <p className="chat-widget-note">{t('chat.manager.empty')}</p>}
      <ol className="chat-widget-log" aria-live="polite">
        {messages.map(message => message.kind === 'SYSTEM'
          ? <li className="manager-chat-system" key={message.id}>{t('chat.manager.handoffMessage')}</li>
          : <li className={`chat-widget-msg chat-widget-msg--${message.mine ? 'user' : 'assistant'}`} key={message.id}>
            <div className="manager-chat-message-meta"><strong>{message.mine ? t('chat.you') : message.senderName}</strong>
              <time dateTime={message.createdAt}>{dateTime.format(new Date(message.createdAt))}</time></div>
            {message.body && <div>{message.body}</div>}
            {message.hasImage && <ManagerPhoto conversationId={id} messageId={message.id} />}
          </li>)}
      </ol>
      <FormError>{history.error?.message}</FormError>
    </div>
    <FormError>{bodyError || photoError || send.error?.message}</FormError>
    {canChat ? <form className="chat-widget-form" onSubmit={submit}>
      {photo && <div className="chat-widget-attached manager-chat-attachment">
        <span>{photo.file.name}</span><RoomsButton variant="outline" magnetic={false} disabled={send.isPending}
          onClick={() => { setPhoto(null); setPhotoError(null) }}>{t('chat.removeImage')}</RoomsButton>
      </div>}
      <div className="chat-widget-pill manager-chat-composer">
        <input ref={fileInput} type="file" accept={CHAT_IMAGE_TYPES.join(',')} hidden onChange={pickPhoto} />
        <RoomsButton variant="outline" magnetic={false} className="chat-widget-attach" aria-label={t('chat.attach')} disabled={send.isPending}
          onClick={() => fileInput.current?.click()}><span className="chat-folder" aria-hidden="true" /></RoomsButton>
        <TextField ref={messageInput} label={t('chat.manager.message')} name="managerMessage" value={draft}
          autoComplete="off" placeholder={t('chat.manager.message')} disabled={send.isPending} onChange={event => setDraft(event.target.value)} />
        <RoomsButton type="submit" magnetic={false} disabled={!canSend}>{send.isPending ? <Spinner label={t('chat.sending')} /> : t('chat.send')}</RoomsButton>
      </div>
    </form> : <p className="chat-widget-note">{t('chat.manager.readOnly')}</p>}
  </>
}

function ManagerPhoto({ conversationId, messageId }: { conversationId: number; messageId: number }) {
  const { t } = useI18n()
  const [photo, setPhoto] = useState<{ url: string; expiresAt: string } | null>(null)
  const request = useMutation({ gcTime: 0, mutationFn: () => getManagerPhoto(conversationId, messageId) })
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
