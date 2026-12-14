import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { getSetting } from '../../common/settings/get-setting.js';

export interface PublicContact {
  tiktokUrl?: string;
  instagramUrl?: string;
  phone: string | null;
  zaloUrl: string | null;
  facebookUrl: string | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

// PUB-ADS-01: an unconfigured site starts enabled. Invalid stored values fail closed.
export function studentPromo(value: unknown) {
  return { enabled: value === undefined ||
    (typeof value === 'object' && value !== null && 'enabled' in value && value.enabled === true) };
}

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getStudentPromo() {
    const row = await this.prisma.setting.findUnique({ where: { key: 'student_promo' }, select: { value: true } });
    return studentPromo(row?.value);
  }

  // AUTH-10, D-02: only public contact fields leave the server (P11).
  async getDefaultContact(buildingId?: number): Promise<PublicContact | null> {
    const value = await getSetting(this.prisma, 'default_contact', buildingId);
    if (value === undefined) return null;
    const v = (typeof value === 'object' && value !== null && !Array.isArray(value)
      ? value
      : {}) as Record<string, unknown>;
    return { phone: str(v.phone), zaloUrl: str(v.zaloUrl), facebookUrl: str(v.facebookUrl), ...(typeof v.tiktokUrl === 'string' && { tiktokUrl: v.tiktokUrl }), ...(typeof v.instagramUrl === 'string' && { instagramUrl: v.instagramUrl }) };
  }
}
