import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FormError, RoomsButton, Spinner } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { ApiError } from '../../shared/api'
import { CHAT_IMAGE_TYPES, pickImageError, prepareChatPhoto } from '../public/chat'
import type { RoomImageAsset } from '../rooms/api'
import { sendDm, sendGroup, teamKeys, uploadGroupPhoto, type Thread } from './team-api'
import { GroupMentionField } from './GroupMentionField'
import { mentionsForSend, type TeamDraft } from './team-mentions'

export function TeamComposer({ scope, thread, userId, botName }: { scope: string; thread: Thread; userId: number; botName?: string | null }) {
  const client = useQueryClient()
  const [draft, setDraft] = useState<TeamDraft>({ text: '', mentions: [] })
  const [photo, setPhoto] = useState<{ file: File; asset?: RoomImageAsset } | null>(null)
  const [photoError, setPhotoError] = useState('')
  const chooser = useRef<HTMLInputElement>(null)
  const lifetime = useRef<AbortController>(null)
  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    return () => controller.abort()
  }, [])

  const group = thread.kind === 'GROUP'
  const direct = thread.kind === 'STAFF_DM'
  const body = draft.text.trim()
  const invalid = draft.text.includes('\0') ? 'Tin nhắn chứa ký tự không hợp lệ.'
    : Array.from(body).length > 2000 ? 'Tin nhắn dài tối đa 2000 ký tự.' : ''
  const send = useMutation({
    gcTime: 0,
    mutationFn: async (signal: AbortSignal) => {
      if (!group) return sendDm(thread.id, body, signal)
      let asset = photo?.asset
      if (photo && !asset) {
        const file = await prepareChatPhoto(photo.file)
        signal.throwIfAborted()
        asset = await uploadGroupPhoto(file, signal)
        signal.throwIfAborted()
        setPhoto({ file: photo.file, asset })
      }
      signal.throwIfAborted()
      return sendGroup(body, asset, signal, mentionsForSend(draft))
    },
    onSuccess: () => {
      setDraft({ text: '', mentions: [] })
      setPhoto(null)
    },
    onError: (error) => {
      if (error instanceof ApiError && error.fields?.mentions) {
        void client.invalidateQueries({ queryKey: teamKeys.members(scope) })
      }
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: teamKeys.threads(scope) })
      void client.invalidateQueries({ queryKey: teamKeys.messages(scope, thread.id) })
    },
  })
  const canSend = !invalid && !send.isPending && (body.length > 0 || (group && photo !== null))
  function submit(event: FormEvent) {
    event.preventDefault()
    if (canSend && lifetime.current) {
      setPhotoError('')
      send.mutate(lifetime.current.signal)
    }
  }
  return <form onSubmit={submit} className="team-compose" aria-label={group ? 'Gửi tin vào nhóm' : direct ? 'Nhắn với ' + thread.title : 'Hỏi ' + thread.title}>
    <FormError>{invalid || photoError || (send.error instanceof ApiError && send.error.fields?.mentions) || send.error?.message}</FormError>
    {photo && <div className="team-attachment"><span>{photo.file.name}</span>
      <RoomsButton variant="outline" disabled={send.isPending} onClick={() => setPhoto(null)}>Bỏ ảnh</RoomsButton></div>}
    <div className="team-compose-row">
      {group && <>
        <input ref={chooser} type="file" hidden accept={CHAT_IMAGE_TYPES.join(',')} onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          const problem = pickImageError(file)
          setPhotoError(problem === 'chat.imageTooBig' ? 'Ảnh vượt quá 5 MB.' : problem ? 'Chọn ảnh JPG, PNG hoặc WebP.' : '')
          setPhoto(problem ? null : { file })
        }} />
        <RoomsButton variant="outline" aria-label="Đính kèm ảnh" title="Đính kèm ảnh" disabled={send.isPending}
          onClick={() => chooser.current?.click()}><StaffIcon name="photo" /></RoomsButton>
      </>}
      {group ? <GroupMentionField scope={scope} userId={userId} botName={botName} draft={draft} onChange={setDraft} disabled={send.isPending} />
        : <textarea className="rooms-field-input" name="teamMessage" rows={1} aria-label={direct ? 'Tin nhắn riêng' : 'Câu hỏi riêng'}
          placeholder={direct ? `Nhắn cho ${thread.title}…` : 'Hỏi bot về công việc hoặc tòa nhà…'} value={draft.text} disabled={send.isPending}
          onChange={event => setDraft({ text: event.target.value, mentions: [] })} />}
      <RoomsButton type="submit" disabled={!canSend}>{send.isPending ? <Spinner label="Đang gửi" /> : <><StaffIcon name="send" /> Gửi</>}</RoomsButton>
    </div>
  </form>
}
