import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/prisma/prisma.service.js';
import type { AuthUser } from '../../common/guards/auth.decorators.js';
import { activeBuildingInventoryRoomWhere } from '../../common/rooms/public-room.js';
import { deletedBuildingCodeKey, deletedInquiryKey, deletedViewingQuotaKey } from '../../common/building-deletion/markers.js';
import { todayHanoi } from '../../common/date/today.js';
import { openIsolatedPrisma } from '../../../test/fixtures/pglite-wire.mjs';
import { deleteBuildingWithoutContracts } from './building-deletion.js';
import { BuildingsService } from './buildings.service.js';
import { AuditService } from '../audit/audit.service.js';
import { ReportsService } from '../reports/reports.service.js';
import { reportRange } from '../reports/report-math.js';
import { PublicInquiriesService } from '../requests/public-inquiries.service.js';
import { PublicBuildingsService } from './public-buildings.service.js';
import { pricingReplayExists } from '../pricing/deletion-replay.js';
import { PricingService } from '../pricing/pricing.service.js';
import { hashRequest } from '../pricing/pricing-idempotency.js';

const boss = { id: 1, role: 'BOSS', buildingIds: null } as AuthUser;
const manager = { id: 3, role: 'MANAGER', buildingIds: [10] } as AuthUser;
let isolated: Awaited<ReturnType<typeof openIsolatedPrisma>>;

beforeAll(async () => {
  isolated = await openIsolatedPrisma();
  await isolated.db.exec(`
    INSERT INTO users (id,role,phone,full_name,password_hash,updated_at) VALUES
      (1,'BOSS','0900000001','Boss','x',now()),
      (2,'GUEST','0900000002','Guest','x',now()),
      (3,'MANAGER','0900000003','Manager','x',now()),
      (4,'TENANT','0900000004','Tenant','x',now());
    INSERT INTO buildings (id,code,name,address,district,ward,water_mode,updated_at) VALUES
      (10,'CG01','Delete me','A','','P','PER_M3',now()),
      (11,'DD01','Other','B','','P','PER_M3',now()),
      (20,'AA01','Has history','C','','P','PER_M3',now());
    INSERT INTO building_settings (building_id,key,value,updated_at) VALUES (10,'legacy_model_origin','"none"',now());
    INSERT INTO rooms (id,building_id,code,floor,area_m2,updated_at) VALUES
      (100,10,'101',1,25,now()), (110,11,'101',1,25,now()), (200,20,'201',2,25,now());
    INSERT INTO room_images (id,room_id,url,public_id,asset_id,sort_order)
      VALUES (1,100,'https://example.test/r','rooms/10/100/p','asset-room',0);
    INSERT INTO team_threads (id,kind,updated_at) VALUES (1,'GROUP',now());
    INSERT INTO team_messages (id,thread_id,kind,payload,proposal_state)
      VALUES (1,1,'TASK_PROPOSAL','{"type":"proposal","inquiryId":30}','CONFIRMED');
    INSERT INTO tasks (id,title,assignee_id,building_id,created_by_id,repeat,source_message_id,updated_at) VALUES
      (20,'Inquiry task',3,10,1,'DAILY',1,now()), (21,'Private task',3,10,1,'NONE',NULL,now()),
      (22,'Cross-building inquiry task',3,11,1,'NONE',NULL,now()),
      (23,'Other inquiry at deleted building',3,10,1,'NONE',NULL,now());
    INSERT INTO task_completions (task_id,on_date) VALUES (20,current_date);
    INSERT INTO public_inquiries (id,submission_key,source,customer_name,phone,building_id,recipient_id,task_id,updated_at) VALUES
      (30,'eb219ec4-f0d0-4148-bdc8-777777777771','CONTACT','Guest','0900000002',10,1,20,now()),
      (31,'eb219ec4-f0d0-4148-bdc8-777777777772','CONTACT','Guest','0900000002',10,1,22,now()),
      (32,'eb219ec4-f0d0-4148-bdc8-777777777773','CONTACT','Guest','0900000002',11,1,23,now());
    INSERT INTO viewings (id,room_id,guest_name,guest_phone,user_id,visit_at,source,status,updated_at) VALUES
      (31,100,'Guest','0900000002',2,now(),'WEB','CANCELLED',now()),
      (32,100,'Guest','0900000002',2,now(),'WEB','CANCELLED',now()),
      (33,100,'Guest','0900000002',2,now(),'WEB','CANCELLED',now());
    INSERT INTO chat_conversations (id,building_id,tenant_id,last_exchange_at,updated_at) VALUES (40,10,2,now(),now());
    INSERT INTO chat_messages (id,conversation_id,kind,sender_id,body,image_asset_id) VALUES (41,40,'TEXT',2,'Hello','asset-chat');
    INSERT INTO announcements (id,building_id,title,body,author_id) VALUES (50,10,'News','Message',1);
    INSERT INTO notifications (id,user_id,kind,title,link,announcement_id) VALUES (51,2,'ANNOUNCEMENT','News','/thue/thong-bao',50),
      (52,2,'CHAT_MESSAGE','Reply','/thue?chat=40',NULL);
    INSERT INTO meter_readings (id,room_id,kind,value,read_on,read_by_id) VALUES (60,100,'ELECTRIC',100,current_date,1);
    INSERT INTO services (id,building_id,name,unit) VALUES (70,10,'Wifi','ROOM');
    INSERT INTO room_prices (id,room_id,price,effective_from,proposed_by_id) VALUES (80,100,1000000,current_date,1);
    INSERT INTO rate_plans (id,building_id,kind,service_id,effective_from,proposed_by_id) VALUES (90,10,'SERVICE',70,current_date,1);
    INSERT INTO rate_tiers (rate_plan_id,tier_no,up_to,unit_price) VALUES (90,1,NULL,100000);
    INSERT INTO contracts (id,code,building_id,room_id,tenant_id,start_date,term_months,end_date,rent,deposit,status,created_by_id,updated_at)
      VALUES (1,'HD1',20,200,4,'2026-01-01',3,'2026-03-31',1000000,1000000,'HOLD',1,now());
    INSERT INTO invoices (id,contract_id,type,period_no,period_start,period_end,issue_date,due_date,total,status,updated_at)
      VALUES (1,1,'MONTHLY',1,'2026-01-01','2026-01-31','2026-01-31','2026-02-05',1000000,'UNPAID',now());
    INSERT INTO payments (invoice_id,amount,method,source,recorded_by_id,paid_at)
      VALUES (1,1000000,'CASH','MANUAL',1,'2026-02-03T03:00:00Z');
  `);
}, 60_000);

afterAll(async () => { if (isolated) await isolated.close(); }, 30_000);

describe('BLD-13 / D-71 · Prisma against isolated PostgreSQL', () => {
  it('keeps original parking rules while allowing room 101 in a replacement building', async () => {
    const rooms = await isolated.prisma.room.findMany({ where: activeBuildingInventoryRoomWhere(), select: { id: true } });
    expect(rooms.map(room => room.id)).toContain(100);
    expect(rooms.map(room => room.id)).not.toContain(110);
  });

  it('SCOPE-02/API-05: a manager cannot replay either kind of price after losing the building', async () => {
    const tx = isolated.prisma as unknown as Parameters<typeof pricingReplayExists>[0];
    await isolated.prisma.building.update({ where: { id: 10 }, data: { managerId: 3 } });
    await expect(pricingReplayExists(tx, { id: 80 }, 'room', manager)).resolves.toBe(true);
    await expect(pricingReplayExists(tx, { id: 90 }, 'rate', manager)).resolves.toBe(true);
    await isolated.prisma.room.update({ where: { id: 100 }, data: { isActive: false } });
    await expect(pricingReplayExists(tx, { id: 80 }, 'room', manager)).resolves.toBe(true);
    await isolated.prisma.room.update({ where: { id: 100 }, data: { isActive: true } });
    await isolated.prisma.building.update({ where: { id: 10 }, data: { managerId: null } });
    await expect(pricingReplayExists(tx, { id: 80 }, 'room', manager)).rejects.toMatchObject({ status: 403 });
    await expect(pricingReplayExists(tx, { id: 90 }, 'rate', manager)).rejects.toMatchObject({ status: 403 });
  });

  it('SCOPE-02/API-05: pricing service checks manager scope before returning either cached proposal', async () => {
    const db = isolated.prisma as unknown as PrismaService;
    const service = new PricingService(db, new AuditService(db));
    const price = { roomId: 100, price: 1_200_000, effectiveFrom: '2099-01-01' };
    const rate = { buildingId: 10, kind: 'SERVICE' as const, serviceId: 70, effectiveFrom: '2099-01-01',
      tiers: [{ tierNo: 1, upTo: null, unitPrice: 100_000 }] };
    const expiry = new Date(Date.now() + 3_600_000);
    await isolated.prisma.pricingIdempotencyKey.createMany({ data: [
      { actorId: 3, key: 'scope-room', route: 'POST /room-prices', requestHash: hashRequest({ ...price, reason: null }),
        statusCode: 201, responseJson: { id: 80 }, expiresAt: expiry },
      { actorId: 3, key: 'scope-rate', route: 'POST /rate-plans', requestHash: hashRequest({ buildingId: 10, kind: 'SERVICE',
        serviceId: 70, effectiveFrom: rate.effectiveFrom, reason: null, tiers: rate.tiers }),
        statusCode: 201, responseJson: { id: 90 }, expiresAt: expiry },
    ] });
    await isolated.prisma.building.update({ where: { id: 10 }, data: { managerId: 3 } });
    await expect(service.proposeRoomPrice(manager, price, undefined, 'scope-room')).resolves.toMatchObject({ id: 80 });
    await expect(service.proposeRatePlan(manager, rate, undefined, 'scope-rate')).resolves.toMatchObject({ id: 90 });
    await isolated.prisma.building.update({ where: { id: 10 }, data: { managerId: null } });
    await expect(service.proposeRoomPrice(manager, price, undefined, 'scope-room')).rejects.toMatchObject({ status: 403 });
    await expect(service.proposeRatePlan(manager, rate, undefined, 'scope-rate')).rejects.toMatchObject({ status: 403 });
  }, 30_000);

  it('refuses any contract history and refuses non-Boss without touching the building', async () => {
    const db = isolated.prisma as unknown as PrismaService;
    await expect(deleteBuildingWithoutContracts(db, manager, 10)).rejects.toMatchObject({ status: 403 });
    await expect(deleteBuildingWithoutContracts(db, boss, 20)).rejects.toMatchObject({ status: 409 });
    expect(await isolated.prisma.contract.count({ where: { buildingId: 20 } })).toBe(1);
    expect(await isolated.prisma.building.findUnique({ where: { id: 20 } })).not.toBeNull();
  });

  it('previews every affected record including cross-building inquiry tasks', async () => {
    const db = isolated.prisma as unknown as PrismaService;
    const preview = await new BuildingsService(db, new AuditService(db)).deletionPreview(boss, 10);
    expect(preview.counts).toMatchObject({ rooms: 1, viewings: 3, publicInquiries: 2, roomPrices: 1,
      ratePlans: 1, services: 1, privateTasks: 1, inquiryTasksToStop: 2, survivingTasksToDetach: 1,
      announcements: 1, meterReadings: 1, chatConversations: 1, roomImages: 1, chatPhotos: 1 });
  });

  it('archives/restores only after HOLD ends, keeps history and includes the building in both reports', async () => {
    const db = isolated.prisma as unknown as PrismaService;
    const buildings = new BuildingsService(db, new AuditService(db));
    const reports = new ReportsService(db);
    await expect(buildings.update(boss, 20, { isActive: false })).rejects.toMatchObject({ status: 409 });
    await isolated.prisma.contract.update({ where: { id: 1 }, data: { status: 'CANCELLED' } });
    await isolated.prisma.building.update({ where: { id: 20 }, data: { managerId: 3 } });
    const beforeOccupancy = await reports.occupancy([20], true);
    const beforeRevenue = await reports.revenue([20], true, reportRange('2026-02', '2026-02'));
    expect(beforeRevenue.months[0].revenue).toBe(1_000_000);
    await buildings.update(boss, 20, { isActive: false });
    expect(await isolated.prisma.building.findUnique({ where: { id: 20 } })).toMatchObject({ isActive: false, managerId: null });
    expect(await reports.occupancy([20], true)).toEqual(beforeOccupancy);
    expect(await reports.revenue([20], true, reportRange('2026-02', '2026-02'))).toEqual(beforeRevenue);
    expect(await isolated.prisma.payment.count()).toBe(1);
    await expect(deleteBuildingWithoutContracts(db, boss, 20)).rejects.toMatchObject({ status: 409 });
    await buildings.update(boss, 20, { isActive: true });
    expect(await isolated.prisma.building.findUnique({ where: { id: 20 } })).toMatchObject({ isActive: true, managerId: null });
    expect(await isolated.prisma.contract.count({ where: { buildingId: 20 } })).toBe(1);
  }, 30_000);

  it('rolls back every mutation and cleanup marker when audit insertion fails', async () => {
    const db = isolated.prisma as unknown as PrismaService;
    await expect(deleteBuildingWithoutContracts(db, boss, 10, 'x'.repeat(46))).rejects.toBeDefined();
    expect(await isolated.prisma.building.findUnique({ where: { id: 10 } })).not.toBeNull();
    expect(await isolated.prisma.publicInquiry.count({ where: { buildingId: 10 } })).toBe(2);
    expect(await isolated.prisma.task.findUnique({ where: { id: 20 } })).toMatchObject({ isActive: true, buildingId: 10 });
    expect(await isolated.prisma.setting.findUnique({ where: { key: 'building-cleanup:10' } })).toBeNull();
  });

  it('deletes only authorized rows and carries quotas, retained tasks, team messages and audit atomically', async () => {
    const db = isolated.prisma as unknown as PrismaService;
    await expect(deleteBuildingWithoutContracts(db, boss, 10)).resolves.toMatchObject({ id: 10, cleanupPending: true });
    expect(await isolated.prisma.building.findUnique({ where: { id: 10 } })).toBeNull();
    expect(await isolated.prisma.room.findUnique({ where: { id: 100 } })).toBeNull();
    expect(await isolated.prisma.viewing.count({ where: { roomId: 100 } })).toBe(0);
    expect(await isolated.prisma.publicInquiry.findUnique({ where: { id: 30 } })).toBeNull();
    expect(await isolated.prisma.task.findUnique({ where: { id: 21 } })).toBeNull();
    expect(await isolated.prisma.task.findUnique({ where: { id: 20 } })).toMatchObject({ isActive: false, buildingId: null });
    expect(await isolated.prisma.task.findUnique({ where: { id: 22 } })).toMatchObject({ isActive: false, buildingId: 11 });
    expect(await isolated.prisma.task.findUnique({ where: { id: 23 } })).toMatchObject({ isActive: true, buildingId: null });
    expect(await isolated.prisma.publicInquiry.findUnique({ where: { id: 32 } })).toMatchObject({ taskId: 23, buildingId: 11 });
    expect(await isolated.prisma.taskCompletion.count({ where: { taskId: 20 } })).toBe(1);
    expect(await isolated.prisma.teamMessage.findUnique({ where: { id: 1 } })).not.toBeNull();
    expect(await isolated.prisma.chatMessage.count({ where: { conversationId: 40 } })).toBe(0);
    expect(await isolated.prisma.notification.count({ where: { id: { in: [51, 52] } } })).toBe(0);
    expect(await isolated.prisma.setting.findUnique({ where: { key: deletedViewingQuotaKey(2, todayHanoi()) } })).toMatchObject({ value: 3 });
    expect(await isolated.prisma.setting.findUnique({ where: { key: deletedInquiryKey('eb219ec4-f0d0-4148-bdc8-777777777771') } })).not.toBeNull();
    expect(await isolated.prisma.setting.findUnique({ where: { key: deletedBuildingCodeKey('CG01') } })).not.toBeNull();
    expect(await isolated.prisma.setting.findUnique({ where: { key: 'chat-quota:2:40' } })).not.toBeNull();
    const queue = await isolated.prisma.setting.findUnique({ where: { key: 'building-cleanup:10' } });
    expect(queue?.value).toMatchObject({ buildingId: 10, roomPhotos: ['asset-room'], chatPhotos: ['asset-chat'] });
    expect(await isolated.prisma.auditLog.findFirst({ where: { action: 'building.delete', entityId: 10 } })).not.toBeNull();
    expect(await isolated.prisma.building.findUnique({ where: { id: 11 } })).not.toBeNull();
  }, 30_000);

  it('marks a previous code on rename so old forms cannot target a replacement, while original model identity follows the old building', async () => {
    const db = isolated.prisma as unknown as PrismaService;
    const buildings = new BuildingsService(db, new AuditService(db));
    await buildings.update(boss, 11, { code: 'DD02' });
    const replacement = await buildings.create(boss, { code: 'DD01', name: 'Replacement', address: '1 Phố Mới',
      district: '', ward: 'Phường Ba Đình', waterMode: 'PER_M3', latitude: 21, longitude: 105 });
    await isolated.prisma.room.create({ data: { buildingId: replacement.id, code: '101', floor: 1, areaM2: 25 } });
    const directory = await new PublicBuildingsService(db, {} as never).directory();
    expect(directory.find(item => item.id === 11)).toMatchObject({ code: 'DD02', legacyOriginCode: 'DD01' });
    expect(directory.find(item => item.id === replacement.id)).toMatchObject({ code: 'DD01', legacyOriginCode: null });
    const inventory = await isolated.prisma.room.findMany({ where: activeBuildingInventoryRoomWhere(), select: { buildingId: true } });
    expect(inventory.map(room => room.buildingId)).toContain(replacement.id);
    expect(inventory.map(room => room.buildingId)).not.toContain(11);
    const inquiries = new PublicInquiriesService(db, { publish: vi.fn() } as never);
    await expect(inquiries.create({ submissionKey: 'eb219ec4-f0d0-4148-bdc8-777777777774', source: 'CONTACT',
      customerName: 'Guest', phone: '0900000002', buildingCode: 'DD01' }, '127.0.0.1')).rejects.toMatchObject({ status: 409 });
    expect(await isolated.prisma.publicInquiry.count({ where: { buildingId: replacement.id } })).toBe(0);
  }, 30_000);
});
