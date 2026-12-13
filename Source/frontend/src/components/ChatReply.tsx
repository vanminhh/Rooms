import { useI18n } from '../shared/i18n'
import './chat-reply.css'

export function ChatReplyAction({ onClick }: { onClick: () => void }) {
  const { t } = useI18n()
  return <button type="button" className="rooms-chat-reply-action" title={t('chat.reply.action')}
    aria-label={t('chat.reply.action')} onClick={onClick}>↩</button>
}

export function ChatReplyQuote({ author, excerpt, onCancel }: { author: string; excerpt: string; onCancel?: () => void }) {
  const { t } = useI18n()
  return <blockquote className="rooms-chat-reply-quote">
    <div><strong>{author}</strong><span>{excerpt}</span></div>
    {onCancel && <button type="button" aria-label={t('chat.reply.cancel')} title={t('chat.reply.cancel')} onClick={onCancel}>×</button>}
  </blockquote>
}
