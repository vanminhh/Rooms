import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EditDialog, FormError, RoomsButton, SectionHeading, Spinner } from '../../components'
import { useStaffText } from '../../shared/i18n/staff'
import { BuildingSettingFields } from './BuildingSettingFields'
import { buildingSettingKeys, buildingSettingNames, emptyBuildingSetting, fieldLabels, normalizeBuildingSetting } from './building-settings'
import { getBuildingSettings, resetBuildingSetting, updateBuildingSetting } from './api'
import type { BuildingOverride, BuildingSettingKey, BuildingSettingValue, BuildingSettings } from './api'

function BuildingSettingEditor({ buildingId, kind, initial, onClose }: {
  buildingId: number; kind: BuildingSettingKey; initial: BuildingSettingValue | null; onClose(): void
}) {
  const tr = useStaffText()
  const client = useQueryClient()
  const [value, setValue] = useState<BuildingSettingValue>(() => initial ? { ...initial } : emptyBuildingSetting(kind))
  const save = useMutation({ mutationFn: (entry: BuildingOverride) => updateBuildingSetting(buildingId, entry), onSuccess: async data => {
    await client.cancelQueries({ queryKey: ['buildings', buildingId, 'settings'], exact: true })
    client.setQueryData<BuildingSettings>(['buildings', buildingId, 'settings'], previous => previous ? { ...previous, [kind]: data[kind] } : data)
    void client.invalidateQueries({ queryKey: ['audit-logs'] })
    void client.invalidateQueries({ queryKey: ['public'] })
    onClose()
  } })
  return <form className="building-setup" aria-busy={save.isPending} onSubmit={event => { event.preventDefault(); save.mutate({ key: kind, value: normalizeBuildingSetting(kind, value) }) }}>
    <BuildingSettingFields kind={kind} value={value} onChange={setValue} disabled={save.isPending} />
    {save.isError && <FormError>{save.error.message}</FormError>}
    <div className="building-setup-actions"><RoomsButton type="submit" disabled={save.isPending}>{tr('Lưu')}</RoomsButton>
      <RoomsButton type="button" variant="outline" disabled={save.isPending} onClick={onClose}>{tr('Hủy')}</RoomsButton></div>
  </form>
}

function SettingCard({ buildingId, kind, entry, detail }: { buildingId: number; kind: BuildingSettingKey; entry: BuildingSettings[BuildingSettingKey]; detail: boolean }) {
  const tr = useStaffText()
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const reset = useMutation({ mutationFn: () => resetBuildingSetting(buildingId, kind), onSuccess: async data => {
    await client.cancelQueries({ queryKey: ['buildings', buildingId, 'settings'], exact: true })
    client.setQueryData<BuildingSettings>(['buildings', buildingId, 'settings'], previous => previous ? { ...previous, [kind]: data[kind] } : data)
    void client.invalidateQueries({ queryKey: ['audit-logs'] })
    void client.invalidateQueries({ queryKey: ['public'] })
  } })
  const sourceText = tr(entry.source === 'BUILDING' ? 'Đang dùng cài đặt riêng của tòa.' : 'Đang dùng cài đặt mặc định toàn hệ thống.')
  const fields = kind === 'contract_template' ? [] : detail ? Object.entries(fieldLabels[kind])
    : Object.keys(entry.value ?? {}).map(key => [key, fieldLabels[kind][key] ?? key])
  const actions = <div className="building-setup-actions"><RoomsButton type="button" variant="outline" aria-label={`${tr('Sửa')} ${tr(buildingSettingNames[kind])}`} disabled={reset.isPending || editing} onClick={() => setEditing(true)}>{tr('Sửa')}</RoomsButton>
    {entry.source === 'BUILDING' && <RoomsButton type="button" variant="outline" disabled={reset.isPending || editing} onClick={() => reset.mutate()}>{tr('Dùng form chung')}</RoomsButton>}</div>
  return <section className="building-setup-block">
    {detail ? <header className="building-setting-heading"><div><h3>{tr(buildingSettingNames[kind])}</h3><p>{sourceText}</p></div>{actions}</header>
      : <><h3>{tr(buildingSettingNames[kind])}</h3><p>{sourceText}</p></>}
    {kind === 'contract_template'
      ? <p className={detail ? 'building-setting-template' : undefined}>{!entry.value ? tr('Chưa nhập') : entry.value.isDraft === true ? tr('BẢN NHÁP - chưa dùng để ký') : tr('Đang dùng bản chính thức.')}</p>
      : <dl className={detail ? 'buildings-facts building-setting-facts' : 'buildings-facts'} data-setting-kind={detail ? kind : undefined}>{fields.map(([key, label]) =>
        <div key={key}><dt>{tr(label)}</dt><dd>{String(entry.value?.[key] || '—')}</dd></div>)}</dl>}
    {!detail && actions}
    {reset.isError && <FormError>{reset.error.message}</FormError>}
    {editing && <EditDialog title={`${tr('Sửa')} · ${tr(buildingSettingNames[kind])}`} closeLabel={tr('Đóng biểu mẫu')} onClose={() => setEditing(false)}>
      <BuildingSettingEditor buildingId={buildingId} kind={kind} initial={entry.value} onClose={() => setEditing(false)} />
    </EditDialog>}
  </section>
}

export function BuildingSettingsPanel({ buildingId, detail = false }: { buildingId: number; detail?: boolean }) {
  const tr = useStaffText()
  const query = useQuery({ queryKey: ['buildings', buildingId, 'settings'], queryFn: () => getBuildingSettings(buildingId) })
  return <section className={detail ? 'building-settings-panel' : undefined}><SectionHeading>{tr('Cài đặt riêng cho tòa')}</SectionHeading>
    {query.isPending && <Spinner block label={tr('Đang tải cài đặt')} />}
    {query.isError && <><FormError>{query.error.message}</FormError><RoomsButton onClick={() => void query.refetch()}>{tr('Thử lại')}</RoomsButton></>}
    {query.data && buildingSettingKeys.map(kind => <SettingCard key={kind} buildingId={buildingId} kind={kind} entry={query.data[kind]} detail={detail} />)}
  </section>
}
