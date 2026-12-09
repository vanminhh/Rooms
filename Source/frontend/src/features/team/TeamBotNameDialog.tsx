import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { EditDialog, FormError, RoomsButton, TextField } from '../../components'
import { ApiError } from '../../shared/api'
import { renameTeamBot, teamKeys, type Thread, type ThreadList } from './team-api'

export function TeamBotNameDialog({ scope, thread, onClose }: { scope: string; thread: Thread; onClose: () => void }) {
  const [value, setValue] = useState(thread.botName ?? '')
  const name = value.trim().normalize('NFC').replace(/ +/gu, ' ') || null
  const client = useQueryClient()
  const rename = useMutation({
    mutationFn: () => renameTeamBot(thread.id, name),
    onSuccess: updated => {
      client.setQueryData<ThreadList>(teamKeys.threads(scope), old => old && ({
        ...old, threads: old.threads.map(item => item.id === thread.id ? { ...item, ...updated } : item),
      }))
      void client.invalidateQueries({ queryKey: teamKeys.threads(scope) })
      onClose()
    },
  })
  const fieldError = name && (Array.from(name).length > 40 || /[@\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name))
    ? 'Chọn tên tối đa 40 ký tự, không chứa @, xuống dòng hoặc ký tự điều khiển.' : undefined
  const canSave = !fieldError && !rename.isPending && name !== (thread.botName ?? null)
  return <EditDialog title="Đổi tên bot" onClose={onClose}>
    <form className="team-form" aria-busy={rename.isPending} onSubmit={e => { e.preventDefault(); if (canSave) rename.mutate() }}>
      <TextField name="botName" label="Tên bot nội bộ" value={value} placeholder="Bot nhắc việc"
        disabled={rename.isPending} onChange={e => { setValue(e.target.value); if (rename.isError) rename.reset() }}
        error={fieldError || (rename.error instanceof ApiError ? rename.error.fields?.name : undefined)} />
      <p className="team-muted">Cả nhóm sẽ thấy tên này trên tin nhắn của bot, tab riêng và gợi ý @. Để trống để dùng tên mặc định.</p>
      <FormError>{rename.error && !(rename.error instanceof ApiError && rename.error.fields?.name) && rename.error.message}</FormError>
      <div className="team-actions"><RoomsButton type="submit" disabled={!canSave}>Lưu tên</RoomsButton>
        <RoomsButton variant="outline" disabled={rename.isPending} onClick={onClose}>Hủy</RoomsButton></div>
    </form>
  </EditDialog>
}
