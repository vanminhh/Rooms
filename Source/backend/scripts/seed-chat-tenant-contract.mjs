import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { BUILDINGS, DEV_ACCOUNTS } from '../prisma/seed.ts';
import { contractEndDate } from '../dist/common/date/period.js';
import { formatDateOnly, todayHanoi } from '../dist/common/date/today.js';
import { publicRoomWhere } from '../dist/common/rooms/public-room.js';
import { lockViewingMapping } from '../dist/common/viewings/viewing-lock.js';

const tenantFixture = DEV_ACCOUNTS.find(account => account.key === 'lockedTenant');
const termMonths = 6;
const terms = 'Hợp đồng mẫu trên dev để kiểm thử chat.';
/** @satisfies {import('@prisma/client').Prisma.ContractSelect} */
const contractView = {
  code: true, status: true, startDate: true, endDate: true, termMonths: true, rent: true,
  room: { select: { code: true, building: { select: { code: true, name: true } } } },
};

class FixtureError extends Error {}

/** @param {unknown} condition @param {string} message @returns {asserts condition} */
function check(condition, message) {
  if (!condition) throw new FixtureError(message);
}

/** @param {import('@prisma/client').Prisma.TransactionClient} tx */
async function createFixture(tx) {
  check(tenantFixture, 'Thiếu tài khoản mẫu trong cấu hình seed.');
  await lockViewingMapping(tx, true);
  const boss = await tx.user.findUnique({ where: { phone: '0900000001' } });
  const reference = await tx.contract.findFirst({
    where: { code: 'HD000001', tenant: { phone: '0900000004', role: 'TENANT' } },
    select: { id: true },
  });
  check(boss?.role === 'BOSS' && boss.isActive && reference, 'Thiếu dữ liệu seed của Rooms dev.');

  await tx.$queryRaw`SELECT id FROM users WHERE phone = ${tenantFixture.phone} FOR UPDATE`;
  const tenant = await tx.user.findUnique({ where: { phone: tenantFixture.phone } });
  check(tenant?.fullName === tenantFixture.fullName && tenant.role === 'TENANT' && tenant.isActive,
    'Tài khoản mẫu 0900000005 phải ở trạng thái hoạt động và có vai trò người thuê.');
  const startDate = todayHanoi();
  const existing = await tx.contract.findMany({ where: { tenantId: tenant.id }, select: contractView, take: 2 });
  if (existing.length === 1 && existing[0].status === 'ACTIVE' &&
    existing[0].termMonths === termMonths && existing[0].startDate <= startDate && existing[0].endDate >= startDate) {
    return { result: 'ALREADY_ACTIVE', contract: existing[0] };
  }
  check(existing.length === 0, 'Tài khoản đã có lịch sử hợp đồng. Dừng để tránh thay đổi dữ liệu sẵn có.');

  /** @type {import('@prisma/client').Prisma.RoomWhereInput} */
  const roomWhere = {
    AND: [
      publicRoomWhere(startDate),
      {
        building: { manager: { is: { isActive: true, role: 'MANAGER' } } },
        OR: BUILDINGS.map(building => ({
          building: { code: building.code },
          code: { in: building.rooms.map(room => room.code) },
        })),
        viewings: { none: { status: { in: ['NEW', 'CONFIRMED'] } } },
        meterReadings: { none: {} },
      },
    ],
  };
  const candidate = await tx.room.findFirst({
    where: roomWhere, orderBy: [{ buildingId: 'asc' }, { code: 'asc' }], select: { id: true },
  });
  check(candidate, 'Không tìm thấy phòng mẫu trống, có quản lý và chưa có lịch xem đang mở hoặc chỉ số đồng hồ.');
  await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${candidate.id} FOR UPDATE`;
  const room = await tx.room.findFirst({
    where: { id: candidate.id, ...roomWhere },
    select: { id: true, buildingId: true, price: true, building: { select: { code: true } } },
  });
  check(room && room.price !== null && room.price > 0, 'Phòng mẫu vừa đổi trạng thái. Hãy thử chạy lại.');

  const now = new Date();
  const meterKinds = /** @type {const} */ (['ELECTRIC', 'WATER']);
  const { id } = await tx.contract.create({
    data: {
      code: `tmp-${randomUUID().slice(0, 12)}`,
      buildingId: room.buildingId, roomId: room.id, tenantId: tenant.id, createdById: boss.id,
      startDate, endDate: contractEndDate(startDate, termMonths), termMonths,
      rent: room.price, deposit: 0, status: 'ACTIVE', signedAt: now, movedInAt: now, terms,
      occupants: { create: { fullName: tenant.fullName, phone: tenant.phone, isSigner: true, moveInDate: startDate } },
      meterReadings: {
        create: meterKinds.map(kind => ({
          kind, roomId: room.id, value: 0, readOn: startDate, isOpening: true, readById: boss.id, note: terms,
        })),
      },
    },
    select: { id: true },
  });
  const code = `${room.building.code}-${String(id).padStart(6, '0')}`;
  const contract = await tx.contract.update({ where: { id }, data: { code }, select: contractView });
  await tx.auditLog.create({
    data: {
      action: 'contract.seed_chat_fixture', entity: 'contract', entityId: id,
      after: { code, roomId: room.id, tenantId: tenant.id, termMonths },
    },
  });
  return { result: 'CREATED', contract };
}

async function main() {
  const appHost = process.env.APP_URL ? new URL(process.env.APP_URL).hostname : '';
  check(process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(appHost),
    'Script chỉ chạy với cấu hình backend dev trên localhost.');
  const directUrl = process.env.DIRECT_URL;
  check(directUrl && new URL(directUrl).port === '5432', 'Cần DIRECT_URL của Supabase dev (cổng 5432).');
  const direct = new URL(directUrl);
  const runtime = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL) : null;
  check(runtime && runtime.hostname === direct.hostname && runtime.username === direct.username &&
    runtime.pathname === direct.pathname, 'DATABASE_URL và DIRECT_URL phải trỏ tới cùng database dev.');

  const db = new PrismaClient({ datasourceUrl: directUrl });
  try {
    const { result, contract } = await db.$transaction(createFixture, { timeout: 20_000 });
    console.log(JSON.stringify({
      result, code: contract.code, status: contract.status, room: contract.room.code, building: contract.room.building.name,
      termMonths: contract.termMonths, rent: contract.rent,
      startDate: formatDateOnly(contract.startDate), endDate: formatDateOnly(contract.endDate),
    }));
  } finally {
    await db.$disconnect();
  }
}

try {
  await main();
} catch (error) {
  const code = error instanceof Error
    ? ('code' in error ? error.code : 'errorCode' in error ? error.errorCode : error.name)
    : 'UNKNOWN';
  console.error(error instanceof FixtureError ? error.message
    : `Không ghi được hợp đồng mẫu (${typeof code === 'string' ? code : 'UNKNOWN'}).`);
  process.exitCode = 1;
}
