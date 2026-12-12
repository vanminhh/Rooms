import { z } from 'zod'
import type { ServiceView } from './api'
import type { RatePlanView } from '../pricing/api'
import { groupRatePlans, todayHanoi } from '../pricing/labels'

const MAX = 2147483647
const nonnegative = (value: string) => value.trim() !== '' && Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= MAX
const positive = (value: string) => nonnegative(value) && Number(value) > 0
const tier = z.object({ upTo: z.string(), unitPrice: z.string() })
export const buildingSetupSchema = z.object({
  services: z.array(z.object({ name: z.string().trim().min(1, 'Tên dịch vụ không hợp lệ').max(50),
    unit: z.enum(['ROOM', 'PERSON', 'VEHICLE']), unitPrice: z.string().refine(value => !value.trim() || nonnegative(value), 'Đơn giá không hợp lệ') })),
  includeUtilityRates: z.boolean(),
  utilityRates: z.array(z.object({ kind: z.enum(['ELECTRIC', 'WATER']), tiers: z.array(tier).min(1) })),
}).superRefine((data, ctx) => {
  const names = new Set<string>()
  data.services.forEach((service, index) => {
    if (names.has(service.name)) ctx.addIssue({ code: 'custom', path: ['services', index, 'name'], message: 'Tên dịch vụ đã có trong danh sách' })
    names.add(service.name)
  })
  if (!data.includeUtilityRates) return
  data.utilityRates.forEach((rate, index) => {
    let previous = 0
    rate.tiers.forEach((item, tierIndex) => {
      if (!nonnegative(item.unitPrice)) ctx.addIssue({ code: 'custom', path: ['utilityRates', index, 'tiers', tierIndex, 'unitPrice'], message: 'Đơn giá không hợp lệ' })
      const last = tierIndex === rate.tiers.length - 1
      if (last && item.upTo.trim()) ctx.addIssue({ code: 'custom', path: ['utilityRates', index, 'tiers', tierIndex, 'upTo'], message: 'Bậc cuối phải không giới hạn' })
      if (!last && (!positive(item.upTo) || Number(item.upTo) <= previous)) ctx.addIssue({ code: 'custom', path: ['utilityRates', index, 'tiers', tierIndex, 'upTo'], message: 'Cận trên phải tăng dần' })
      if (item.upTo.trim()) previous = Number(item.upTo)
    })
    if (rate.kind === 'WATER' && rate.tiers.length !== 1) ctx.addIssue({ code: 'custom', path: ['utilityRates', index, 'tiers'], message: 'Giá nước chỉ có một bậc' })
  })
})
export type BuildingSetupDraft = z.infer<typeof buildingSetupSchema>

export function setupFromSource(services: ServiceView[], plans: RatePlanView[], today = todayHanoi()): BuildingSetupDraft {
  const current = (kind: RatePlanView['kind'], serviceId: number | null) =>
    groupRatePlans(plans.filter(plan => plan.kind === kind && plan.serviceId === serviceId), today).current
  return {
    services: services.filter(item => item.isActive).map(item => ({ name: item.name, unit: item.unit,
      unitPrice: current('SERVICE', item.id)?.tiers[0]?.unitPrice?.toString() ?? '' })),
    includeUtilityRates: true,
    utilityRates: (['ELECTRIC', 'WATER'] as const).flatMap(kind => {
      const plan = current(kind, null)
      return plan ? [{ kind, tiers: plan.tiers.map(item => ({ upTo: item.upTo?.toString() ?? '', unitPrice: String(item.unitPrice) })) }] : []
    }),
  }
}
