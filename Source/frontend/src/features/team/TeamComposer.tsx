import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChatReplyQuote, FormError, RoomsButton, Spinner } from '../../components'
import { StaffIcon } from '../../layouts/StaffQuickNav'
import { ApiError } from '../../shared/api'
import { CHAT_IMAGE_TYPES, pickImageError, prepareChatPhoto } from '../public/chat'
import type { RoomImageAsset } from '../rooms/api'
import { sendDm, sendGroup, teamKeys, uploadTeamPhoto, type TeamQuote, type Thread } from './team-api'
import { chatKeyDown, pastedPhotos } from '../public/chat-input'
import { GroupMentionField } from './GroupMentionField'
import { mentionsForSend, type TeamDraft } from './team-mentions'

interface PendingPhoto { id: number; file: File; asset?: RoomImageAsset }
const MAX_DIRECT_PHOTOS = 5

export function TeamComposer({ scope, thread, userId, botName, reply, clearReply }: {
  scope: string; thread: Thread; userId: number; botName?: string | null
  reply: TeamQuote | null; clearReply: (sent: TeamQuote | null) => void
}) {
  const client = useQueryClient()
  const [draft, setDraft] = useState<TeamDraft>({ text: '', mentions: [] })
  const [photos, setPhotos] = useState<PendingPhoto[]>([])
  const nextPhotoId = useRef(0)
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
    mutationFn: async ({ signal, quote }: { signal: AbortSignal; quote: TeamQuote | null }) => {
      const assets: RoomImageAsset[] = []
      for (const photo of photos) {
        let asset = photo.asset
        if (!asset) {
          try {
            const file = await prepareChatPhoto(photo.file)
            signal.throwIfAborted()
            asset = await uploadTeamPhoto(file, signal, group ? undefined : thread.id)
            signal.throwIfAborted()
            const uploaded = asset
            setPhotos(current => current.map(item => item.id === photo.id ? { ...item, asset: uploaded } : item))
          } catch (error) {
            signal.throwIfAborted()
            if (!direct) throw error
            throw new Error(`${photo.file.name} — ${error instanceof Error ? error.message : 'Tải ảnh lên không thành công.'}`, { cause: error })
          }
        }
        assets.push(asset)
      }
      signal.throwIfAborted()
      if (group) return sendGroup(body, assets[0], signal, mentionsForSend(draft), quote?.messageId)
      return sendDm(thread.id, body, signal, direct ? { images: assets } : { image: assets[0] }, quote?.messageId)
    },
    onSuccess: (_, { quote }) => {
      clearReply(quote)
      setDraft({ text: '', mentions: [] })
      setPhotos([])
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
  const canSend = !invalid && !send.isPending && (body.length > 0 || photos.length > 0)
  function selectPhotos(files: File[]) {
    if (!files.length) return
    if (direct && photos.length + files.length > MAX_DIRECT_PHOTOS) {
      setPhotoError('Mỗi tin nhắn được đính kèm tối đa 5 ảnh.')
      return
    }
    for (const file of files) {
      const problem = pickImageError(file)
      if (problem) {
        setPhotoError(problem === 'chat.imageTooBig' ? 'Ảnh vượt quá 5 MB.' : 'Chọn ảnh JPG, PNG hoặc WebP.')
        return
      }
    }
    setPhotoError('')
    const added = files.map(file => ({ id: ++nextPhotoId.current, file }))
    setPhotos(current => direct ? [...current, ...added] : added.slice(0, 1))
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (canSend && lifetime.current) {
      setPhotoError('')
      send.mutate({ signal: lifetime.current.signal, quote: reply })
    }
  }
  return <form onSubmit={submit} onKeyDown={chatKeyDown} onPaste={event => {
    if (!send.isPending) selectPhotos(pastedPhotos(event))
  }} className="team-compose" aria-label={group ? 'Gửi tin vào nhóm' : direct ? 'Nhắn với ' + thread.title : 'Hỏi ' + thread.title}>
    {reply && <ChatReplyQuote {...reply} onCancel={() => clearReply(reply)} />}
    <FormError>{invalid || photoError || (send.error instanceof ApiError && send.error.fields?.mentions) || send.error?.message}</FormError>
    {direct && photos.length > 0 && <span className="team-muted" role="status">{photos.length}/5 ảnh</span>}
    {photos.length > 0 && <div className={direct ? 'team-attachments' : undefined}>
      {photos.map(photo => <div key={photo.id} className="team-attachment"><span>{photo.file.name}</span>
        <RoomsButton variant="outline" disabled={send.isPending} aria-label={`Bỏ ảnh ${photo.file.name}`} onClick={() => {
          setPhotos(current => current.filter(item => item.id !== photo.id))
          setPhotoError('')
        }}>Bỏ ảnh</RoomsButton></div>)}
    </div>}
    <div className="team-compose-row">
      <>
        <input ref={chooser} type="file" hidden multiple={direct} disabled={send.isPending} accept={CHAT_IMAGE_TYPES.join(',')} onChange={event => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          selectPhotos(files)
        }} />
        <RoomsButton variant="outline" aria-label="Đính kèm ảnh" title="Đính kèm ảnh" disabled={send.isPending}
          onClick={() => chooser.current?.click()}><StaffIcon name="photo" /></RoomsButton>
      </>
      {group ? <GroupMentionField scope={scope} userId={userId} botName={botName} draft={draft} onChange={setDraft} disabled={send.isPending} />
        : <textarea className="rooms-field-input" name="teamMessage" rows={1} aria-label={direct ? 'Tin nhắn riêng' : 'Câu hỏi riêng'}
          placeholder={direct ? `Nhắn cho ${thread.title}…` : 'Hỏi bot về công việc hoặc tòa nhà…'} value={draft.text} disabled={send.isPending}
          onChange={event => setDraft({ text: event.target.value, mentions: [] })} />}
      <RoomsButton type="submit" disabled={!canSend}>{send.isPending ? <Spinner label="Đang gửi" /> : <><StaffIcon name="send" /> Gửi</>}</RoomsButton>
    </div>
  </form>
}
