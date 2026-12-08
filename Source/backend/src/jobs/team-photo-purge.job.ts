import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service.js';
import { destroyAuthenticatedAsset } from '../modules/files/files.service.js';

const logger = new Logger('TeamPhotoPurgeJob');
export const TEAM_PHOTO_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

// TEAM-18: destroy group photos 90 days after their message; the message stays and shows "Ảnh đã hết hạn".
// Idempotent without job state: a destroyed photo has image_deleted_at set and is never selected again.
@Injectable()
export class TeamPhotoPurgeJob implements OnApplicationBootstrap {
  constructor(private readonly db: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV !== 'test') void this.scheduled();
  }

  @Cron('50 3 * * *', { name: 'team-photo-purge', timeZone: 'Asia/Ho_Chi_Minh' })
  async scheduled() {
    try { await this.run(); }
    catch { logger.warn('Team photo cleanup pending for the next run'); }
  }

  async run(now = new Date()) {
    const due = await this.db.teamMessage.findMany({
      where: { imageAssetId: { not: null }, imageDeletedAt: null, createdAt: { lt: new Date(now.getTime() - TEAM_PHOTO_RETENTION_MS) } },
      orderBy: { id: 'asc' }, select: { id: true, imageAssetId: true },
    });
    for (const { id, imageAssetId } of due) {
      try {
        await destroyAuthenticatedAsset(imageAssetId!);
        await this.db.teamMessage.updateMany({ where: { id, imageDeletedAt: null }, data: { imageDeletedAt: now } });
      } catch {
        logger.warn(`Team photo cleanup pending for message ${id}`); // no content, no asset id (TEAM-17)
      }
    }
  }
}
