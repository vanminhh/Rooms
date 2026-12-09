import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EditDialog, FormError, RoomsButton, TextField } from '../../components'
import { ApiError, allPages } from '../../shared/api'
import { listBuildings } from '../buildings/api'
import { SelectField } from '../buildings/fields'
import { todayHanoi } from '../pricing/labels'
import { createTask, editTask, teamKeys, type Task, type TaskChange, type TeamPerson } from './team-api'

const schema = z.object({
  title: z.string().trim().refine(title => !!title && !title.includes('\0') && Array.from(title).length <= 200,
    'Nhập tên việc từ 1 đến 200 ký tự hợp lệ.'),
  assigneeId: z.string().regex(/^[1-9]\d*$/, 'Chọn người nhận việc.'),
  repeat: z.enum(['NONE', 'DAILY']), buildingId: z.string(), dueDate: z.string(),
})
type Draft = z.infer<typeof schema>

export function TaskEditor({ task, people, self, scope, onClose }: {
  task?: Task; people: TeamPerson[]; self: TeamPerson; scope: string; onClose: () => void
}) {
  const client = useQueryClient()
  const form = useForm<Draft>({
    resolver: zodResolver(schema),
    defaultValues: { title: task?.title ?? '', assigneeId: String(task?.assigneeId ?? self.userId),
      buildingId: task?.buildingId ? String(task.buildingId) : '', repeat: task?.repeat ?? 'NONE', dueDate: task?.dueDate ?? '' },
  })
  const { register, formState: { errors }, setError } = form
  const assignee = Number(useWatch({ control: form.control, name: 'assigneeId' }))
  const buildings = useQuery({ queryKey: [...teamKeys.root(scope), 'building-options'],
    queryFn: () => allPages(page => listBuildings({ page, limit: 100, sort: 'code' })), gcTime: 0, retry: false })
  const options = (buildings.data ?? []).filter(b => b.isActive && (people.some(p => p.userId === assignee && p.role === 'BOSS') || b.managerId === assignee))
  const save = useMutation({
    mutationFn: async (draft: Draft) => {
      const dueDate = draft.dueDate || null
      const buildingId = draft.buildingId ? Number(draft.buildingId) : null
      if (!task) return createTask({ title: draft.title, repeat: draft.repeat, assigneeId: Number(draft.assigneeId),
        dueDate: dueDate ?? undefined, buildingId: buildingId ?? undefined })
      const changes: TaskChange = {}
      if (task.title !== draft.title) changes.title = draft.title
      if (task.dueDate !== dueDate) changes.dueDate = dueDate
      if (task.buildingId !== buildingId) changes.buildingId = buildingId
      if (!Object.keys(changes).length) throw new Error('Không có thay đổi nào.')
      return editTask(task.id, changes)
    },
    onError: error => {
      if (error instanceof ApiError) {
        for (const field of ['title', 'assigneeId', 'buildingId', 'dueDate', 'repeat'] as const) {
          if (error.fields?.[field]) setError(field, { message: error.fields[field] })
        }
        if (error.status === 409 || error.status === 404) void client.invalidateQueries({ queryKey: teamKeys.tasks(scope) })
      }
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: teamKeys.root(scope) })
      onClose()
    },
  })
  const submit = form.handleSubmit(draft => {
    if (draft.dueDate && draft.dueDate !== task?.dueDate && draft.dueDate < todayHanoi()) {
      setError('dueDate', { message: 'Hạn phải từ hôm nay trở đi.' })
      return
    }
    if (!save.isPending) save.mutate(draft)
  })
  return <EditDialog title={task ? 'Sửa việc' : 'Giao việc'} onClose={() => { if (!save.isPending) onClose() }}>
    <form className="team-form" noValidate aria-busy={save.isPending} onSubmit={submit}>
      <TextField label="Tên việc" placeholder="Nhập nội dung công việc…" autoFocus {...register('title')} error={errors.title?.message} />
      {!task && self.role === 'BOSS' ? <SelectField label="Người nhận" {...register('assigneeId', { onChange: () => form.setValue('buildingId', '') })} error={errors.assigneeId?.message}>
        {people.map(p => <option key={p.userId} value={p.userId}>{p.fullName}</option>)}
      </SelectField> : <p>Người nhận · <strong>{task?.assigneeName ?? self.fullName}</strong></p>}
      <SelectField label="Tòa nhà" {...register('buildingId')} error={errors.buildingId?.message}>
        <option value="">Không gắn tòa</option>
        {task?.buildingId && !options.some(b => b.id === task.buildingId) && <option value={task.buildingId}>{task.buildingCode}</option>}
        {options.map(b => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
      </SelectField>
      <FormError>{buildings.error?.message}</FormError>
      {!task && <SelectField label="Lặp lại" {...register('repeat')} error={errors.repeat?.message}>
        <option value="NONE">Một lần</option><option value="DAILY">Hằng ngày</option>
      </SelectField>}
      <TextField label="Hạn" type="date" min={todayHanoi()} {...register('dueDate')} error={errors.dueDate?.message} />
      <FormError>{save.error?.message}</FormError>
      <div className="team-actions"><RoomsButton type="submit" disabled={save.isPending}>{task ? 'Lưu thay đổi' : 'Giao việc'}</RoomsButton>
        <RoomsButton variant="outline" disabled={save.isPending} onClick={onClose}>Hủy</RoomsButton></div>
    </form>
  </EditDialog>
}
