import { useRef, useState } from 'react'
import { apiRequest } from '../../shared/api'
import { useI18n } from '../../shared/i18n'

export type Inquiry = {
  source: 'CONTACT' | 'QUICK_VIEWING'
  customerName: string
  phone: string
  buildingCode?: string
  buildingId?: number
  email?: string
  topic?: 'rent' | 'technical' | 'contract' | 'feedback'
  message?: string
}

export function usePublicInquiry() {
  const { t } = useI18n()
  const attempt = useRef<{ body: string; key: string } | null>(null)
  const busy = useRef(false)
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<Inquiry | null>(null)

  async function send(inquiry: Inquiry) {
    if (busy.current || status === 'sent') return
    busy.current = true
    setStatus('sending')
    try {
      const body = JSON.stringify(inquiry)
      if (attempt.current?.body !== body) attempt.current = { body, key: crypto.randomUUID() }
      const result = await apiRequest<{ received: boolean }>('/public/inquiries', {
        method: 'POST', body: { ...inquiry, submissionKey: attempt.current.key },
      })
      if (!result?.received) throw new Error(t('inquiry.error'))
      setStatus('sent')
      setReceipt(inquiry)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('inquiry.error'))
      setStatus('error')
    } finally {
      busy.current = false
    }
  }

  return { send, status, error, receipt, dismiss: () => setReceipt(null), clearFeedback: () => { if (!busy.current) setStatus('idle') } }
}
