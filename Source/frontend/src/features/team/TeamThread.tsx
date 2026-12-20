import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormError, RoomsButton, Spinner } from '../../components'
import { accessDenied } from '../public/manager-chat'
import { staffChatStamp, useStaffChatDay } from '../public/staff-chat-display'
import { getHistory, readThread, teamKeys, type TeamQuote, type Thread, type ThreadList } from './team-api'
import { tasksQuery, TEAM_REFRESH_MS, type TeamConnection } from './use-team-workspace'
import { TeamComposer } from './TeamComposer'
import { TeamMessageItem } from './TeamMessageItem'
import { messageRuns } from './team-grouping'

export function TeamThread({ thread, threadsUpdatedAt, scope, userId, boss, connection, botName, onOpenPerson, onOpenBot }: {
  thread: Thread; threadsUpdatedAt: number; scope: string; userId: number; boss: boolean; connection: TeamConnection; botName?: string | null
  onOpenPerson?: (userId: number) => void
  onOpenBot?: () => void
}) {
  const client = useQueryClient()
  const [reply, setReply] = useState<TeamQuote | null>(null)
  const section = useRef<HTMLElement>(null)
  const writable = thread.kind === 'GROUP' || (thread.kind === 'STAFF_DM' ? thread.canSend : boss)
  function selectReply(quote: TeamQuote) {
    setReply(quote)
    section.current?.querySelector('textarea')?.focus()
  }
  const history = useInfiniteQuery({
    queryKey: teamKeys.messages(scope, thread.id),
    queryFn: async ({ pageParam, signal }) => {
      try {
        return { ...await getHistory(thread.id, pageParam, signal), accessError: null }
      } catch (error) {
        if (signal.aborted || !(error instanceof Error) || !accessDenied(error)) throw error
        // Replace this page's cached messages until the server authorizes a fresh read.
        return { messages: [], hasMore: false, accessError: error }
      }
    },
    initialPageParam: undefined as number | undefined,
    getNextPageParam: page => page.hasMore ? page.messages.at(-1)?.id : undefined,
    refetchInterval: connection === 'online' ? false : TEAM_REFRESH_MS,
    gcTime: 0, retry: false,
  })
  const day = useStaffChatDay()
  const historyDenied = history.data?.pages.find(page => page.accessError)?.accessError
  const messages = historyDenied ? [] : (history.data?.pages.flatMap(p => p.messages) ?? []).reverse()
  const tasks = useQuery({ ...tasksQuery(scope, boss ? {} : { assigneeId: userId }),
    enabled: messages.some(m => m.payload?.type === 'task_done') })
  const runs = messageRuns(messages, day)
  const doneTasks = new Set(tasks.data?.tasks.filter(t => t.doneToday).map(t => t.id))
  const scroll = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const previous = useRef({ height: 0, first: 0, last: 0 })
  const first = messages[0]?.id ?? 0
  const newest = messages.at(-1)
  const last = newest?.id ?? 0
  // Direct reads follow IDs, even if concurrent sends happen to share a timestamp.
  const expectedId = thread.kind === 'STAFF_DM' ? thread.lastMessageId : null
  const newestTime = newest?.createdAt
  const latestLoaded = expectedId == null
    ? !!newestTime && !!thread.lastMessageAt && Date.parse(newestTime) >= Date.parse(thread.lastMessageAt)
    : last >= expectedId
  const reconciled = useRef(0)
  const { refetch: refreshHistory } = history
  useEffect(() => {
    if (historyDenied || !history.isSuccess || history.isFetching || !thread.lastMessageAt || reconciled.current === threadsUpdatedAt || latestLoaded) return
    reconciled.current = threadsUpdatedAt
    void refreshHistory()
  }, [historyDenied, history.isSuccess, history.isFetching, thread.lastMessageAt, threadsUpdatedAt, latestLoaded, refreshHistory])
  useLayoutEffect(() => {
    const list = scroll.current
    if (!list || !last) return
    if (!previous.current.last || (last !== previous.current.last && pinned.current)) list.scrollTop = list.scrollHeight
    else if (first < previous.current.first) list.scrollTop += list.scrollHeight - previous.current.height
    previous.current = { height: list.scrollHeight, first, last }
  }, [first, last])

  useEffect(() => {
    const list = scroll.current
    const log = list?.querySelector('.team-log')
    if (!list || !log || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (pinned.current) list.scrollTop = list.scrollHeight
      previous.current.height = list.scrollHeight
    })
    observer.observe(log)
    return () => observer.disconnect()
  }, [historyDenied])

  const lastRead = useRef(0)
  const { mutate: mark, error: readError } = useMutation({
    mutationFn: (messageId: number) => readThread(thread.id, thread.kind === 'STAFF_DM' ? messageId : undefined),
    onSuccess: () => { void client.invalidateQueries({ queryKey: teamKeys.threads(scope) }) },
    onError: () => { lastRead.current = 0 },
  })
  const threadId = thread.id
  const denied = !!historyDenied || accessDenied(readError)
  const atLatest = expectedId == null ? newestTime === thread.lastMessageAt : last === expectedId
  useEffect(() => {
    if (!denied) return
    const key = teamKeys.threads(scope)
    client.setQueryData<ThreadList>(key, list => list && { ...list, threads: list.threads.filter(t => t.id !== threadId) })
    void client.invalidateQueries({ queryKey: key })
  }, [denied, client, scope, threadId])
  useEffect(() => {
    if (history.isError || denied || !last || !thread.unread || history.isFetching || !atLatest) return
    const privateLog = thread.kind === 'STAFF_DM' ? scroll.current : null
    const visible = () => {
      if (document.visibilityState === 'hidden' || lastRead.current >= last) return
      if (privateLog && privateLog.scrollHeight - privateLog.scrollTop - privateLog.clientHeight > 2) return
      lastRead.current = last
      mark(last)
    }
    visible()
    document.addEventListener('visibilitychange', visible)
    privateLog?.addEventListener('scroll', visible, { passive: true })
    return () => {
      document.removeEventListener('visibilitychange', visible)
      privateLog?.removeEventListener('scroll', visible)
    }
  }, [denied, history.isError, history.isFetching, last, mark, atLatest, thread.kind, thread.unread, threadsUpdatedAt])
  if (denied) return <FormError>{historyDenied?.message ?? readError?.message}</FormError>
  return <section ref={section} className="team-thread" aria-label={thread.title}>
    {connection === 'offline' && <p className="team-connection" role="status">Đang kết nối lại · Tin nhắn cập nhật mỗi 15 giây.</p>}
    <div className="team-scroll" ref={scroll} onScroll={e => {
      const el = e.currentTarget
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    }}>
      {history.isPending && <Spinner block label="Đang tải tin nhắn" />}
      {history.hasNextPage && <RoomsButton variant="outline" disabled={history.isFetching} onClick={() => void history.fetchNextPage()}>Xem tin cũ hơn</RoomsButton>}
      {history.isSuccess && !messages.length && <p className="team-empty">{thread.kind === 'GROUP' ? 'Chưa có tin nhắn trong nhóm.'
        : thread.kind === 'STAFF_DM' ? `Bạn chưa có tin nhắn với ${thread.title}.` : 'Bạn chưa có tin nhắn với bot.'}</p>}
      <ol className="team-log" aria-live="polite" aria-label="Lịch sử tin nhắn">{messages.map((message, i) => {
        const stamp = staffChatStamp(message.createdAt, day)
        const firstOfDay = i === 0 || staffChatStamp(messages[i - 1].createdAt, day)?.day !== stamp?.day
        return <Fragment key={message.id}>
          {firstOfDay && <li className="team-day">{stamp?.heading}</li>}
          <TeamMessageItem {...{ message, scope, userId, boss, day, doneTasks, botName, onOpenPerson, onOpenBot }} onReply={writable ? selectReply : undefined}
            continued={runs[i] && !firstOfDay} ends={!runs[i + 1]} />
        </Fragment>
      })}</ol>
      <FormError>{history.error?.message || readError?.message}</FormError>
      {history.isError && <RoomsButton variant="outline" onClick={() => void history.refetch()}>Tải lại tin nhắn</RoomsButton>}
    </div>
    {history.data && (thread.kind === 'BOT_DM' && !boss
      ? <p className="team-compose team-muted">Rio gửi lời nhắc lịch và công việc tại đây. Bạn có thể nhắn trong Nhóm Rooms hoặc hỏi chatbot trợ lý.</p>
      : thread.kind === 'STAFF_DM' && !thread.canSend
      ? <p className="team-compose team-muted">Cuộc trò chuyện này chỉ còn chế độ xem.</p>
      : <TeamComposer {...{ scope, thread, userId, botName, reply }} clearReply={sent => setReply(current => current === sent ? null : current)} />)}
  </section>
}
