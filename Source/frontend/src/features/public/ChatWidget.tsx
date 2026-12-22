import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { chatKeyDown, pastedPhotos } from './chat-input'
import { useChatLauncher } from './useChatLauncher'
import { TextAreaField } from '../buildings/fields'
import { ChatReplyAction, ChatReplyQuote, FormError, RoomsButton, TextField } from '../../components'
import { usePublicMoney } from './display-currency'
import { useI18n } from '../../shared/i18n'
import { getPublicRoom, publicQueryKeys } from './api'
import type { PublicRoomDetail } from './api'
import {
  CHAT_IMAGE_TYPES, CHAT_MAX_CHARS, chatErrorKey, chatHistoryKey, imageSrc, isAbortError, loadChatHistory, pickImageError, prepareImage,
  roomIdsOfReply, saveChatHistory, sendChat, splitRoomLinks,
} from './chat'
import type { ChatImage, ChatMessage, ChatMode, ChatQuote } from './chat'
import { ManagerChatPanel } from './ManagerChatPanel'
import type { ManagerChatEntry } from './ManagerChatPanel'
import './chat-widget.css'
import './chat-page.css'

const GENERAL_SUGGESTIONS = ['chat.suggest.cheap', 'chat.suggest.areas', 'chat.suggest.pets', 'chat.suggest.booking'] as const
const ROOM_SUGGESTIONS = ['chat.suggest.roomCost', 'chat.suggest.roomUtilities', 'chat.suggest.roomBooking'] as const
const STAFF_SUGGESTIONS = ['chat.staff.suggest.revenue', 'chat.staff.suggest.today', 'chat.staff.suggest.vacant', 'chat.staff.suggest.overdue'] as const
const TENANT_SUGGESTIONS = ['chat.tenant.suggest.invoice', 'chat.tenant.suggest.contract', 'chat.tenant.suggest.consumption', 'chat.tenant.suggest.request'] as const
type ImageErrorKey = 'chat.imageType' | 'chat.imageTooBig' | 'chat.imageBad'

// CHAT-10: a room the bot linked, from the same public query the room page uses (shared cache). No card if it fails.
function ChatRoomCard({ roomId }: { roomId: number }) {
  const { formatMoney } = usePublicMoney()
  const { lang, t } = useI18n()
  const room = useQuery({ queryKey: [...publicQueryKeys.room(roomId), lang], queryFn: () => getPublicRoom(roomId), retry: false })
  if (!room.data) return null
  const { code, price, images, building } = room.data
  return <Link className="chat-widget-room" to={`/phong/${roomId}`}>
    {images[0]
      ? <img src={images[0].url} alt={t('room.imageAlt', { code, building: building.name })} loading="lazy" />
      : <span className="chat-widget-room-nophoto">{t('room.noPhoto')}</span>}
    <span className="chat-widget-room-text">
      <span className="chat-widget-room-head">
        <strong>{t('room.name', { code })}</strong>
        <b>{formatMoney(price)}</b>
      </span>
      <span>{building.name}</span>
      {/* The whole card is one link to the room page, where the viewing form lives; these are its two visible actions. */}
      <span className="chat-widget-room-actions" aria-hidden="true"><span>{t('chat.roomView')}</span><span data-primary>{t('chat.roomBook')}</span></span>
    </span>
  </Link>
}

// CHAT-09: title-bar style icons; the accessible name is the button's aria-label.
const icon = (path: string) => <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"
  fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
const ICON_EXPAND = icon('M3 3h10v10H3z')
const ICON_RESTORE = icon('M5 3h8v8M3 5h8v8H3z')
const ICON_CLOSE = icon('M3.5 3.5l9 9M12.5 3.5l-9 9')
const ICON_SEND = icon('M2.5 8L13.5 2.5 10 13.5 7.5 8.5zM7.5 8.5L13.5 2.5')
const ICON_STOP = <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><rect x="3" y="3" width="10" height="10" rx="1.5" fill="currentColor" /></svg>
const ASSISTANT_LOGO = <img src="/images/chat-assistant.png" alt="" />
const ICON_PHONE = icon('M3 2.5h3l1 3-1.5 1a8 8 0 003.5 3.5l1-1.5 3 1v3a1.5 1.5 0 01-1.5 1.5A10.5 10.5 0 011.5 4 1.5 1.5 0 013 2.5z')
const ICON_BACK = icon('M10 3L5 8l5 5')
const ICON_BUILDING = icon('M3 14V2h9v12M1 14h14M6 5h1m2 0h1M6 8h1m2 0h1M7 14v-3h2v3')
const directEntry: ManagerChatEntry = { source: 'DIRECT', draft: '' }

/*
 * The attach control is a small folder that opens on hover, adapted from:
 * From Uiverse.io by Cobp - https://uiverse.io/Cobp/mighty-pig-13
 * MIT License, Copyright (c) Cobp (Fabio Cobb)
 * Rewritten from Tailwind to chat-widget.css, scaled to a button and recoloured with kit tokens.
 */
function AttachFolder() {
  return <span className="chat-folder" aria-hidden="true" />
}

function BackToTop({ button }: { button: ReturnType<typeof useChatLauncher>['button'] }) {
  const { t } = useI18n()
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    function update() {
      const range = document.documentElement.scrollHeight - window.innerHeight
      setProgress(range > 0 && window.scrollY > 80 ? Math.min(1, window.scrollY / range) : 0)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    observer?.observe(document.body)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [])
  if (!progress) return null
  return <RoomsButton variant="outline" magnetic={false} className="chat-back-top" aria-label={t('chat.backToTop')}
    {...button(() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }))}>
    <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor">
      <circle cx="24" cy="24" r="23" pathLength="100" strokeDasharray="100" strokeDashoffset={100 * (1 - progress)} transform="rotate(-90 24 24)" />
      <path d="M24 33V15m-8 8 8-8 8 8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </RoomsButton>
}

// CHAT-01..12: public room-advice bubble. Nothing is fetched until the visitor sends a question,
// and the conversation is never stored on the server (CHAT-07); the tab keeps it across a reload in sessionStorage.
// CHAT-20..25 / CHAT-30..37: `mode` staff (Boss, manager) or tenant turns the same bubble into a read-only assistant.
export function ChatWidget({ roomId, fallbackPhone, host, mode = 'public', page, tenantId, chatAccountId, linkedEntry, closeLinkedChat,
  fullPage = false, pageManager = false, pageConversationId, showPage, leavePage, inDialog, signedOut }: {
  host?: HTMLElement | null; roomId?: number; fallbackPhone?: string | null; mode?: ChatMode; page?: string
  tenantId?: number; chatAccountId?: number; linkedEntry?: ManagerChatEntry; closeLinkedChat?: () => void
  fullPage?: boolean; pageManager?: boolean; pageConversationId?: number; inDialog?: boolean; signedOut?: boolean
  showPage?: (manager: boolean, id?: number) => void; leavePage?: () => void
}) {
  const staff = mode === 'staff'
  const { lang, t } = useI18n()
  const queryClient = useQueryClient()
  const panelId = useId()
  const toggleRef = useRef<HTMLSpanElement>(null)
  const managerHeading = useRef<HTMLHeadingElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [open, setOpen] = useState(false)
  const [managerEntry, setManagerEntry] = useState<ManagerChatEntry>()
  const pageEntry = pageConversationId ? { conversationId: pageConversationId } : managerEntry ?? directEntry
  const entry = chatAccountId ? (fullPage ? (pageManager ? pageEntry : undefined) : linkedEntry ?? managerEntry) : undefined
  const managerKey = entry && ('conversationId' in entry ? entry.conversationId : entry.source)
  const isManager = Boolean(entry)
  const panelOpen = open || isManager || fullPage
  const launcher = useChatLauncher()
  const panelTitle = t(isManager ? 'chat.manager.title' : 'chat.title')
  useEffect(() => {
    if (managerKey !== undefined) managerHeading.current?.focus()
  }, [managerKey])
  const [filter, setFilter] = useState('')
  const historyKey = chatHistoryKey(mode, chatAccountId ?? tenantId)
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadChatHistory(historyKey))
  useEffect(() => { saveChatHistory(historyKey, messages) }, [historyKey, messages])
  const [draft, setDraft] = useState('')
  const [quote, setQuote] = useState<ChatQuote | undefined>()
  const composer = useRef<HTMLFormElement>(null)
  const [image, setImage] = useState<ChatImage | null>(null)
  const [imageError, setImageError] = useState<ImageErrorKey | null>(null)
  const chat = useMutation({
    mutationFn: ({ next, image: sentImage, signal }: { next: ChatMessage[]; image: ChatImage | null; signal: AbortSignal }) =>
      sendChat(next, roomId, sentImage ?? undefined, signal, mode, page),
    // Clears the box only if it still holds the question just answered (the visitor may have typed the next one).
    onSuccess: ({ reply }, { next, signal }) => {
      if (signal.aborted) return
      setMessages([...next, { role: 'assistant', content: reply }])
      setQuote(current => current === next.at(-1)?.quote ? undefined : current)
      setDraft(current => (current.trim() === next[next.length - 1].content ? '' : current))
    },
    onError: (_error, { next, image: sentImage, signal }) => {
      if (signal.aborted) return
      setDraft(current => current || next[next.length - 1].content)
      setImage(current => current ?? sentImage) // The photo goes back to the box so sending again is the retry.
    },
    onSettled: (_data, _error, { signal }) => {
      if (abortRef.current?.signal === signal) abortRef.current = null
    },
  })
  useLayoutEffect(() => {
    const body = bodyRef.current
    if (body && panelOpen && !isManager) body.scrollTop = body.scrollHeight
  }, [messages, chat.isPending, panelOpen, isManager])
  // The expanded page is one screen tall under the sticky site header, whatever height that header has.
  useEffect(() => {
    if (!fullPage || typeof ResizeObserver === 'undefined') return
    const root = launcher.group.current
    const header = document.querySelector('.public-discovery-header')
    if (!root || !header) return
    const apply = () => root.style.setProperty('--support-top', `${header.getBoundingClientRect().height}px`)
    const observer = new ResizeObserver(apply)
    observer.observe(header)
    return () => observer.disconnect()
  }, [fullPage, launcher.group])
  // A failed question stays in the box, so sending again is the retry; history keeps user/assistant turns.
  const question = draft.trim()
  const canSend = !chat.isPending && question.length > 0 && question.length <= CHAT_MAX_CHARS
  // CHAT-08: suggestions only before the first question; tapping one sends it as that question.
  const suggestions = messages.length > 0 || chat.isPending ? []
    : staff ? STAFF_SUGGESTIONS : mode === 'tenant' ? TENANT_SUGGESTIONS : roomId === undefined ? GENERAL_SUGGESTIONS : ROOM_SUGGESTIONS

  function ask(text: string) {
    if (abortRef.current) return
    const controller = new AbortController()
    abortRef.current = controller
    setDraft(current => current.trim() === text ? '' : current)
    chat.mutate({ next: [...messages, { role: 'user', content: text, quote, ...(image ? { imageUrl: imageSrc(image) } : {}) }], image, signal: controller.signal })
    setImage(null) // The photo now belongs to the sent message; it returns to the box only if the send fails or is stopped.
  }
  function stopReply() {
    const pending = chat.variables
    if (!pending || !abortRef.current) return
    abortRef.current.abort()
    abortRef.current = null
    setDraft(current => current.trim() ? current : pending.next[pending.next.length - 1].content)
    setImage(current => current ?? pending.image)
    chat.reset()
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (canSend) ask(question)
  }
  // CHAT-11: type and 5 MB are checked here; a picked image replaces the previous one (one per question).
  async function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    await attachImage(file)
  }
  async function attachImage(file?: File) {
    if (!file) return
    const error = pickImageError(file)
    setImageError(error)
    if (error) return
    try {
      setImage(await prepareImage(file))
    } catch {
      setImageError('chat.imageBad')
    }
  }
  function close() {
    if (fullPage) { leavePage?.(); return }
    setOpen(false)
    setManagerEntry(undefined)
    if (linkedEntry) closeLinkedChat?.()
    const pageTrigger = linkedEntry && 'source' in linkedEntry ? document.getElementById('tenant-manager-chat-link') : null
    const trigger = pageTrigger ?? toggleRef.current?.querySelector('button')
    trigger?.focus()
  }
  // The manager chat has no bot history of its own, so going back just drops the manager entry and shows the assistant again.
  function backToAssistant() {
    setManagerEntry(undefined)
    if (linkedEntry) closeLinkedChat?.()
  }
  function onKeyDown(event: KeyboardEvent) {
    if (!fullPage && event.key === 'Escape') close()
  }

  const errorKey = chat.isError && !isAbortError(chat.error) ? chatErrorKey(chat.error) : null
  // CHAT-03/06: the phone of the room on screen (already loaded by its page), else the general contact.
  const roomOnScreen = roomId === undefined ? undefined : (
    queryClient.getQueryData<Pick<PublicRoomDetail, 'contact'>>(publicQueryKeys.roomInventory(roomId, lang))
    ?? queryClient.getQueryData<PublicRoomDetail>([...publicQueryKeys.room(roomId), lang])
  )
  const phone = roomOnScreen?.contact?.phone ?? fallbackPhone ?? null

  const assistantLabel = t('chat.page.assistant')
  const greeting = t(staff ? 'chat.staff.intro' : mode === 'tenant' ? 'chat.tenant.intro' : 'chat.intro')
  function replyAction(role: ChatQuote['role'], content: string) {
    return <ChatReplyAction onClick={() => {
      setQuote({ role, excerpt: Array.from(content).slice(0, 160).join('') })
      composer.current?.querySelector('textarea')?.focus()
    }} />
  }
  function quoteAuthor(selected: ChatQuote) {
    return selected.role === 'user' ? t('chat.you') : assistantLabel
  }
  const managerLabel = t('chat.page.manager')
  const hotlineLabel = t('chat.contactHotline')
  const hotlineHref = fallbackPhone ? `tel:${fallbackPhone}` : '/timphong#lien-he'
  const channels = [
    { manager: false, label: assistantLabel, description: t('chat.page.botHint') },
    ...(chatAccountId || staff ? [{ manager: true, label: staff ? t('chat.page.staffInbox') : managerLabel,
      description: t(staff ? 'chat.page.staffHint' : 'chat.page.managerHint') }] : []),
  ]
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd')
  const visibleChannels = channels.filter(item => normalize(item.label + ' ' + item.description).includes(normalize(filter.trim())))
  const panel = <div className={fullPage ? 'chat-widget support-chat' : 'chat-widget'} ref={launcher.group}
    style={panelOpen ? undefined : launcher.style} data-moved={!panelOpen && launcher.style ? '' : undefined}>
    {fullPage && <aside className="support-sidebar" aria-label={t('chat.page.channels')}>
      <header className="support-intro">
        <span>{t('chat.page.eyebrow')}</span><h1>{t('chat.page.heading')}</h1>
        <p>{t(tenantId ? 'chat.page.tenantIntro' : staff ? 'chat.page.staffIntro' : 'chat.page.intro')}</p>
      </header>
      <TextField label={t('chat.page.search')} name="chatFilter" value={filter} placeholder={t('chat.page.search')}
        onChange={event => setFilter(event.target.value)} autoComplete="off" />
      <div className="support-channels">{visibleChannels.map(item => {
        const content = <><span className="support-avatar">{item.manager ? ICON_BUILDING : ASSISTANT_LOGO}</span><span><strong>{item.label}</strong><small>{item.description}</small></span></>
        return item.manager && staff ? <Link key="manager-link" className="support-channel"
          to="/ql/tin-nhan">{content}</Link>
          : <button key={item.label} type="button" className="support-channel" aria-current={isManager === item.manager ? 'true' : undefined}
            onClick={() => {
              if (isManager === item.manager) return
              setManagerEntry(undefined)
              showPage?.(item.manager)
            }}>{content}</button>
      })}{!visibleChannels.length && <p>{t('chat.page.noMatch')}</p>}</div>
      {(signedOut || fallbackPhone) && <a className="support-hotline" href={hotlineHref}><span>{signedOut ? hotlineLabel : t('chat.page.hotline')}</span><strong>{fallbackPhone}</strong></a>}
    </aside>}
    {panelOpen && <section id={panelId} className={`chat-widget-panel${isManager ? ' manager-chat-panel' : ''}`} aria-label={panelTitle} onKeyDown={onKeyDown}>
      <div className="chat-widget-head">
        <span className="support-avatar">{isManager ? ICON_BUILDING : ASSISTANT_LOGO}</span>
        <div className="chat-widget-title">
          <h2 ref={managerHeading} tabIndex={isManager ? -1 : undefined}>{isManager ? (fullPage ? managerLabel : panelTitle) : assistantLabel}</h2>
          {!isManager && <small className="chat-widget-status">{t('chat.online')}</small>}
        </div>
        {fullPage && <nav className="support-links" aria-label={t('chat.page.shortcuts')}>
          {tenantId ? <><Link to="/thue/hop-dong">{t('chat.page.contract')}</Link><Link to="/thue/yeu-cau">{t('chat.page.request')}</Link></>
            : staff ? <Link to="/ql/tin-nhan">{t('chat.page.staffInbox')}</Link> : <Link to="/phong">{t('nav.findRoom')}</Link>}
        </nav>}
        <div className="chat-widget-actions">
          <RoomsButton variant="outline" magnetic={false} className="chat-widget-icon" aria-label={t(fullPage ? 'chat.shrink' : 'chat.expand')}
            onClick={() => {
              if (fullPage) { leavePage?.(); return }
              if (entry) setManagerEntry(entry)
              showPage?.(isManager, entry && 'conversationId' in entry ? entry.conversationId : undefined)
            }}>{fullPage ? ICON_RESTORE : ICON_EXPAND}</RoomsButton>
          {!fullPage && <RoomsButton variant="outline" magnetic={false} className="chat-widget-icon" aria-label={t(isManager ? 'chat.manager.close' : 'chat.close')} onClick={close}>{ICON_CLOSE}</RoomsButton>}
        </div>
      </div>
      {entry && chatAccountId ? <>
        {!fullPage && <RoomsButton variant="outline" magnetic={false} className="manager-chat-direct manager-chat-back" onClick={backToAssistant}>{ICON_BACK}{t('chat.manager.back')}</RoomsButton>}
        <ManagerChatPanel key={managerKey} entry={entry} tenantId={chatAccountId} />
      </> : <>
      {signedOut && !fullPage && <a className="manager-chat-direct" href={hotlineHref}>{hotlineLabel}{fallbackPhone && ` · ${fallbackPhone}`}{ICON_PHONE}</a>}
      {chatAccountId && !fullPage && <RoomsButton variant="outline" magnetic={false} className="manager-chat-direct"
        onClick={() => setManagerEntry({ source: 'DIRECT', draft: '' })}>{t('chat.manager.direct')}</RoomsButton>}
      <div className="chat-widget-body" ref={bodyRef}>
        {!staff && !isManager && <p className="chat-widget-day">{t('chat.today')}</p>}
        <ol className="chat-widget-log" aria-live="polite">
          <li className="chat-widget-msg chat-widget-msg--assistant rooms-chat-reply-target"><span className="rooms-visually-hidden">{t('chat.bot')}: </span>{greeting}{replyAction('assistant', greeting)}</li>
          {(chat.isPending ? chat.variables.next : messages).map((m, i) => <li key={i} className={`chat-widget-msg chat-widget-msg--${m.role} rooms-chat-reply-target`}>
            {m.quote && <ChatReplyQuote author={quoteAuthor(m.quote)} excerpt={m.quote.excerpt} />}
            <span className="rooms-visually-hidden">{t(m.role === 'user' ? 'chat.you' : 'chat.bot')}: </span>
            {m.imageUrl && <img className="chat-widget-msg-image" src={m.imageUrl} alt={t('chat.imageAlt')} />}
            {splitRoomLinks(m.content).map((part, j) => part.href ? <a key={j} href={part.href}>{part.text}</a> : part.text)}
            {replyAction(m.role, m.content)}
            {m.role === 'assistant' && !staff && roomIdsOfReply(m.content).map(id => <ChatRoomCard key={id} roomId={id} />)}
            {m.role === 'assistant' && chatAccountId && <RoomsButton variant="outline" magnetic={false} className="manager-chat-handoff"
              onClick={() => {
                const lastQuestion = (chat.isPending ? chat.variables.next : messages).findLast(message => message.role === 'user')
                setManagerEntry({ source: 'BOT_HANDOFF', draft: lastQuestion?.content ?? '' })
                if (fullPage) showPage?.(true)
              }}>{t('chat.manager.handoff')}</RoomsButton>}
            {/* CHAT-58: no account, no manager chat; the latest reply offers the call instead. */}
            {m.role === 'assistant' && signedOut && fallbackPhone && !chat.isPending && i === messages.length - 1
              && <a className="manager-chat-handoff" href={hotlineHref}>{hotlineLabel} · {fallbackPhone}</a>}
          </li>)}
        </ol>
        {suggestions.length > 0 && <ul className="chat-widget-suggest" aria-label={t('chat.suggest.label')}>
          {suggestions.map(key => <li key={key}>
            <RoomsButton variant="outline" magnetic={false} className="chat-widget-chip" onClick={() => ask(t(key))}>{t(key)}</RoomsButton>
          </li>)}
        </ul>}
        {chat.isPending && <div className="chat-widget-thinking" role="status">{t('chat.thinking')}<span aria-hidden="true" /></div>}
      </div>
      <FormError>{(errorKey || imageError) && <>
        {imageError && <p>{t(imageError)}</p>}
        {/* CHAT-21 / CHAT-31: out of questions → the reports page (staff) or the tenant home instead of a building phone. */}
        {staff && errorKey === 'chat.limit'
          ? <p>{t('chat.staff.limit')} <a href="/ql/bao-cao">{t('chat.staff.reports')}</a></p>
          : mode === 'tenant' && errorKey === 'chat.limit'
          ? <p>{t('chat.tenant.limit')} <a href="/thue">{t('chat.tenant.home')}</a></p>
          : errorKey && <p>{t(errorKey)}</p>}
        {mode === 'public' && errorKey && errorKey !== 'chat.failed' && phone && <p>{t('chat.phone', { phone })}</p>}
      </>}</FormError>
      <form ref={composer} className="chat-widget-form" onSubmit={submit} onKeyDown={chatKeyDown} onPaste={event => {
        if (!chat.isPending) void attachImage(pastedPhotos(event)[0])
      }}>
          {quote && <ChatReplyQuote author={quoteAuthor(quote)} excerpt={quote.excerpt} onCancel={() => setQuote(undefined)} />}
          {image && <div className="chat-widget-attached">
            <img src={imageSrc(image)} alt={t('chat.imageAlt')} />
            <RoomsButton variant="outline" magnetic={false} className="chat-widget-icon" aria-label={t('chat.removeImage')}
              disabled={chat.isPending} onClick={() => setImage(null)}>{ICON_CLOSE}</RoomsButton>
          </div>}
          <div className="chat-widget-pill">
            <input ref={fileRef} type="file" accept={CHAT_IMAGE_TYPES.join(',')} hidden onChange={pickImage} />
            <RoomsButton variant="outline" magnetic={false} className="chat-widget-attach" aria-label={t('chat.attach')}
              disabled={chat.isPending} onClick={() => fileRef.current?.click()}><AttachFolder /></RoomsButton>
            <TextAreaField rows={1} label={t('chat.label')} name="chatQuestion" value={draft} maxLength={CHAT_MAX_CHARS} autoComplete="off"
              placeholder={t('chat.placeholder')} onChange={event => setDraft(event.target.value)} />
            {chat.isPending
              ? <RoomsButton key="stop" type="button" magnetic={false} className="chat-widget-round chat-widget-round--stop" aria-label={t('chat.stop')}
                onClick={stopReply}>{ICON_STOP}</RoomsButton>
              : <RoomsButton type="submit" magnetic={false} className="chat-widget-round" aria-label={t('chat.send')} disabled={!canSend}>{ICON_SEND}</RoomsButton>}
          </div>
        </form>
      </>}
    </section>}
    {/* Always mounted, so Escape / close can give focus back to it (KIT-05). */}
    {!fullPage && <span ref={toggleRef} className="chat-widget-toggle">
      <RoomsButton magnetic={false} aria-expanded={panelOpen} aria-controls={panelOpen ? panelId : undefined}
        {...(panelOpen ? { onClick: close } : launcher.button(() => setOpen(true)))}>
        <span className="rooms-visually-hidden">{t('chat.open')}</span>
      </RoomsButton>
    </span>}
    {!panelOpen && !inDialog && <BackToTop button={launcher.button} />}
  </div>
  return host ? createPortal(panel, host) : panel
}
