import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FormError, RoomsButton, Spinner } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { CHAT_IMAGE_TYPES, pickImageError, prepareChatPhoto } from '../public/chat'
import type { RoomImageAsset } from '../rooms/api'
import { sendDm, sendGroup, teamKeys, uploadGroupPhoto, type Thread } from './team-api'

export function TeamComposer({ scope, thread }: { scope: string; thread: Thread }) {
  const client = useQueryClient()
  const [draft, setDraft] = useState('')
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
  const body = draft.trim()
  const invalid = draft.includes('\0') ? 'Tin nhắn chứa ký tự không hợp lệ.'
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
      return sendGroup(body, asset, signal)
    },
    onSuccess: () => {
      setDraft('')
      setPhoto(null)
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
  return <form onSubmit={submit} className="team-compose" aria-label={group ? 'Gửi tin vào nhóm' : 'Hỏi Bot nhắc việc'}>
    <FormError>{invalid || photoError || send.error?.message}</FormError>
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
      <textarea className="rooms-field-input" name="teamMessage" rows={2} aria-label={group ? 'Tin nhắn nhóm' : 'Câu hỏi riêng'}
        placeholder={group ? 'Viết tin nhắn, hoặc gõ @bot để nhờ trợ lý…' : 'Hỏi bot về công việc hoặc tòa nhà…'}
        value={draft} disabled={send.isPending} onChange={event => setDraft(event.target.value)} />
      <RoomsButton type="submit" disabled={!canSend}>{send.isPending ? <Spinner label="Đang gửi" /> : <><StaffIcon name="send" /> Gửi</>}</RoomsButton>
    </div>
  </form>
}
