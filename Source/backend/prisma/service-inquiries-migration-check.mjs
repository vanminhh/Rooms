import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

// Disposable embedded PostgreSQL only. Never reads or connects to the configured database.
const root = fileURLToPath(new URL('./migrations/', import.meta.url));
const target = '20261201000000_service_inquiries';
const db = new PGlite();
try {
  const previous = readdirSync(root, { withFileTypes: true }).filter(item => item.isDirectory() && item.name < target).map(item => item.name).sort((a, b) => a.localeCompare(b));
  for (const name of previous) await db.exec(readFileSync(join(root, name, 'migration.sql'), 'utf8'));
  await db.exec(`
    INSERT INTO users(id,role,phone,full_name,password_hash,updated_at) VALUES (1,'BOSS','0900000001','Boss','test',now()),(4,'TENANT','0900000004','Existing tenant','test',now());
    INSERT INTO buildings(id,code,name,address,district,ward,water_mode,updated_at) VALUES (1,'CG01','Existing building','Existing address','District','Ward','PER_M3',now());
    INSERT INTO rooms(id,building_id,code,floor,area_m2,price,updated_at) VALUES (1,1,'203',2,24,2500000,now());
    INSERT INTO contracts(id,code,building_id,room_id,tenant_id,start_date,term_months,end_date,rent,deposit,status,created_by_id,updated_at)
      VALUES (1,'HD000001',1,1,4,'2026-12-01',3,'2027-02-28',2500000,2500000,'HOLD',1,now());
  `);
  await db.exec(readFileSync(join(root, target, 'migration.sql'), 'utf8'));
  const counts = await db.query('SELECT (SELECT count(*)::int FROM contracts) AS contracts, (SELECT count(*)::int FROM rooms) AS rooms, (SELECT count(*)::int FROM users) AS users');
  assert.deepEqual(counts.rows[0], { contracts: 1, rooms: 1, users: 2 });
  await db.exec("INSERT INTO service_inquiries(building_id,contract_id,service_key,customer_name,phone,room_label,note,updated_at) VALUES(1,1,'cleaning','Existing tenant','0900000004','203','Please call',now())");
  const result = await db.query('SELECT status FROM service_inquiries');
  assert.deepEqual(result.rows, [{ status: 'NEW' }]);
  console.log(`SVC-02: replayed ${previous.length} existing migrations plus ${target}; existing data preserved and inquiry insert passed.`);
} finally { await db.close(); }
