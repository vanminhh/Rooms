import { Checkbox, TextField } from '../../components'
import { useStaffText } from '../../shared/i18n/staff'
import { TextAreaField } from './fields'
import type { BuildingSettingKey, BuildingSettingValue } from './api'
import { fieldLabels } from './building-settings'

export function BuildingSettingFields({ kind, value, onChange, disabled }: {
  kind: BuildingSettingKey; value: BuildingSettingValue; onChange(next: BuildingSettingValue): void; disabled?: boolean
}) {
  const tr = useStaffText()
  if (kind === 'contract_template') return <>
    <TextAreaField name="settingOverrides.contract_template.content" label={tr('Nội dung mẫu hợp đồng')} rows={7} disabled={disabled} value={String(value.content ?? '')}
      onChange={event => onChange({ ...value, content: event.target.value })} />
    <Checkbox label={tr('Bản chính thức (bỏ nhãn BẢN NHÁP khi in)')} disabled={disabled} checked={value.isDraft === false}
      onChange={event => onChange({ ...value, isDraft: !event.target.checked })} />
  </>
  return <div className="building-setup-grid">{Object.entries(fieldLabels[kind]).map(([name, label]) => <TextField
    key={name} name={`settingOverrides.${kind}.${name}`} label={tr(label)} disabled={disabled} value={typeof value[name] === 'string' ? value[name] as string : ''}
    onChange={event => onChange({ ...value, [name]: event.target.value })} />)}</div>
}

