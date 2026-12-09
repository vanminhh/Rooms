import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../common/prisma/prisma.service.js';
import { destroyAuthenticatedAsset } from '../modules/files/files.service.js';

const logger = new Logger('TeamPhotoPurgeJob');
export const TEAM_PHOTO_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

// TEAM-18/23: purge each attachment independently, even when another image in the same message has failed.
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
    const due = await this.db.teamMessagePhoto.findMany({
      where: { deletedAt: null, message: { createdAt: { lt: new Date(now.getTime() - TEAM_PHOTO_RETENTION_MS) } } },
      orderBy: [{ messageId: 'asc' }, { position: 'asc' }], select: { messageId: true, position: true, assetId: true },
    });
    for (const { messageId, position, assetId } of due) {
      try {
        await destroyAuthenticatedAsset(assetId);
        if (position === 1) {
          // The database trigger mirrors the legacy column to slot 1.
          await this.db.teamMessage.updateMany({ where: { id: messageId, imageDeletedAt: null }, data: { imageDeletedAt: now } });
        } else {
          await this.db.teamMessagePhoto.updateMany({ where: { messageId, position, deletedAt: null }, data: { deletedAt: now } });
        }
      } catch {
        logger.warn(`Team photo cleanup pending for message ${messageId}`); // no content, no asset id (TEAM-17)
      }
    }
  }
}
