import type { Lang } from '../i18n/locale.js';
import { ESTIMATE_EN } from '../i18n/messages.js';
import type { PublicEstimate, PublicRateView } from '../../modules/rooms/public.types.js';

// One active service of the building (SVC-04: locked services are never passed in).
export interface EstimateService {
  name: string;
  unit: 'ROOM' | 'PERSON' | 'VEHICLE';
  rate: PublicRateView | null; // null = no rate in effect today
}

export interface MonthlyEstimateInput {
  price: number;
  waterMode: 'PER_M3' | 'PER_PERSON';
  water: PublicRateView | null;
  services: EstimateService[];
}

const METERED_NOTE = 'chưa gồm điện, nước – tính theo đồng hồ của phòng';

// ROOM-08 / A-05: integer đồng at today's rates. Electricity and per-m³ water are never added.
// Rate tiers are validated non-empty on approval (pricing.dto), so tiers[0] is the unit price.
export function buildEstimate(input: MonthlyEstimateInput, lang: Lang = 'vi'): {
  deposit: number; monthlyEstimate: number; estimate: PublicEstimate;
} {
  const items: { label: string; amount: number }[] = [{ label: lang === 'en' ? ESTIMATE_EN.rent : 'Giá thuê', amount: input.price }];
  const missing: string[] = [];
  for (const service of input.services) {
    if (!service.rate) missing.push(lang === 'en' ? ESTIMATE_EN.missing(service.name) : `chưa gồm: ${service.name} (chưa có giá)`);
    else if (service.unit !== 'VEHICLE') {
      // ROOM-08: a PERSON service is one person's share; the label says so, like water, so a reader can scale it.
      const label = service.unit === 'PERSON'
        ? (lang === 'en' ? ESTIMATE_EN.perPerson(service.name) : `${service.name} (1 người)`)
        : service.name;
      items.push({ label, amount: service.rate.tiers[0].unitPrice });
    }
  }
  if (input.waterMode === 'PER_PERSON' && input.water) {
    items.push({ label: lang === 'en' ? ESTIMATE_EN.waterPerPerson : 'Nước (1 người)', amount: input.water.tiers[0].unitPrice });
  }
  return {
    deposit: input.price,
    monthlyEstimate: items.reduce((sum, item) => sum + item.amount, 0),
    estimate: { items, missing, meteredNote: lang === 'en' ? ESTIMATE_EN.meteredNote : METERED_NOTE },
  };
}
