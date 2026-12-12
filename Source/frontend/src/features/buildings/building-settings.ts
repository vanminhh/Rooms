import type { BuildingSettingKey, BuildingSettingValue } from './api'

export const buildingSettingKeys: BuildingSettingKey[] = ['bank_account', 'contract_template', 'default_contact']
export const buildingSettingNames: Record<BuildingSettingKey, string> = {
  bank_account: 'Tài khoản ngân hàng', contract_template: 'Mẫu hợp đồng', default_contact: 'Liên hệ mặc định',
}
export const fieldLabels: Record<'bank_account' | 'default_contact', Record<string, string>> = {
  bank_account: { bankBin: 'Mã BIN ngân hàng', bankName: 'Tên ngân hàng', accountNo: 'Số tài khoản', accountName: 'Chủ tài khoản' },
  default_contact: { phone: 'Điện thoại', zaloUrl: 'Zalo', facebookUrl: 'Facebook', instagramUrl: 'Instagram', tiktokUrl: 'TikTok' },
}

export function emptyBuildingSetting(key: BuildingSettingKey): BuildingSettingValue {
  return key === 'contract_template' ? { content: '', isDraft: true }
    : Object.fromEntries(Object.keys(fieldLabels[key]).map(name => [name, '']))
}

// Empty contact fields become null, which the shared settings validator accepts.
export function normalizeBuildingSetting(kind: BuildingSettingKey, value: BuildingSettingValue): BuildingSettingValue {
  if (kind === 'contract_template') return { content: String(value.content ?? ''), isDraft: value.isDraft !== false }
  return Object.fromEntries(Object.keys(fieldLabels[kind]).map(name => {
    const text = typeof value[name] === 'string' ? (value[name] as string).trim() : ''
    return [name, kind === 'default_contact' ? text || null : text]
  }))
}
