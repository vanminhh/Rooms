// TEAM-23: replay production SQL on disposable PostgreSQL and compare it to the current Prisma schema.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { loadCheckSchema } from './check-schema.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const migrations = join(root, 'migrations');
const target = '20261209020000_staff_direct_messages';
const sql = name => readFileSync(join(migrations, name, 'migration.sql'), 'utf8');

async function legacyHistory(db) {
  const queries = [
    'SELECT id,kind,user_id,created_at,updated_at,bot_memory,next_memory_id,memory_after_id FROM team_threads ORDER BY id',
    'SELECT * FROM team_messages ORDER BY id',
    'SELECT thread_id,user_id,last_read_at FROM team_read_marks ORDER BY thread_id,user_id',
  ];
  return Promise.all(queries.map(async query => (await db.query(query)).rows));
}

async function catalog(db) {
  const tables = "('team_threads','team_messages','team_message_photos','team_read_marks')";
  const queries = [
    `SELECT table_name,column_name,udt_name,is_nullable,column_default,character_maximum_length,datetime_precision
     FROM information_schema.columns WHERE table_schema='public' AND table_name IN ${tables} ORDER BY table_name,column_name`,
    `SELECT conname,pg_get_constraintdef(c.oid) AS definition FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
     WHERE t.relname IN ${tables} ORDER BY conname`,
    `SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename IN ${tables} ORDER BY indexname`,
    `SELECT pg_get_triggerdef(g.oid) AS definition FROM pg_trigger g JOIN pg_class t ON t.oid=g.tgrelid
     WHERE t.relname IN ${tables} AND NOT g.tgisinternal ORDER BY g.tgname`,
    `SELECT pg_get_functiondef(oid) AS definition FROM pg_proc
     WHERE proname IN ('team_check_message_photo','team_sync_first_photo','team_keep_direct_pair','team_check_direct_message') ORDER BY proname`,
    `SELECT enumlabel FROM pg_enum WHERE enumtypid='"TeamThreadKind"'::regtype ORDER BY enumsortorder`,
  ];
  return Promise.all(queries.map(async query => (await db.query(query)).rows));
}

let upgradedCatalog;
const db = new PGlite();
try {
  const previous = readdirSync(migrations, { withFileTypes: true })
    .filter(d => d.isDirectory() && d.name < target).map(d => d.name).sort((a, b) => a.localeCompare(b));
  for (const name of previous) await db.exec(sql(name));
  await db.exec(`
    INSERT INTO users (id,role,phone,full_name,password_hash,updated_at) VALUES
      (21,'BOSS','0900000021','Boss','test',now()), (22,'MANAGER','0900000022','Manager','test',now());
    INSERT INTO team_threads (id,kind,user_id,bot_memory,updated_at) VALUES (900,'BOT_DM',22,'{"1":"note"}',now());
    INSERT INTO team_messages (id,thread_id,kind,sender_id,body,image_asset_id,image_deleted_at)
      SELECT v.id,t.id,'TEXT',21,v.body,v.asset,v.expiry::timestamptz FROM team_threads t CROSS JOIN (VALUES
        (901,'note',NULL,NULL),(902,NULL,'old-image',NULL),(903,'expired','old-expired','2026-11-01T03:00Z')
      ) AS v(id,body,asset,expiry) WHERE t.kind='GROUP';
    INSERT INTO team_messages (id,thread_id,kind,body) VALUES (904,900,'BOT','reminder');
    INSERT INTO team_read_marks (thread_id,user_id,last_read_at) SELECT id,22,now() FROM team_threads;
  `);
  const before = await legacyHistory(db);
  await db.exec(sql(target));
  assert.deepEqual(await legacyHistory(db), before);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM team_read_marks WHERE last_read_message_id IS NOT NULL')).rows[0].n, 0);
  assert.deepEqual((await db.query(`SELECT message_id,position,asset_id,deleted_at IS NOT NULL AS expired
    FROM team_message_photos ORDER BY message_id`)).rows, [
    { message_id: 902, position: 1, asset_id: 'old-image', expired: false },
    { message_id: 903, position: 1, asset_id: 'old-expired', expired: true },
  ]);
  console.log(`PASS TEAM-02/05/18/23: upgraded after ${previous.length} migrations, preserving history, read marks and both legacy photo states.`);

  await db.exec(`INSERT INTO team_messages (id,thread_id,kind,sender_id,image_asset_id)
    SELECT 905,id,'TEXT',22,'rolling-image' FROM team_threads WHERE kind='GROUP';
    UPDATE team_messages SET image_deleted_at=now() WHERE id=905;`);
  assert.deepEqual((await db.query(`SELECT p.asset_id, p.deleted_at=m.image_deleted_at AS purge_matches FROM team_message_photos p
    JOIN team_messages m ON m.id=p.message_id WHERE p.message_id=905 AND p.position=1`)).rows, [{ asset_id: 'rolling-image', purge_matches: true }]);
  console.log('PASS TEAM-18: an older writer and its purge job keep slot one in sync.');

  await db.exec(`INSERT INTO team_threads(id,kind,participant_low_id,participant_high_id,updated_at) VALUES (910,'STAFF_DM',21,22,now());`);
  await assert.rejects(db.transaction(async tx => {
    await tx.exec(`INSERT INTO team_messages(id,thread_id,kind,sender_id,image_asset_id) VALUES (911,910,'TEXT',21,'first');`);
    await tx.exec(`INSERT INTO team_message_photos(message_id,position,asset_id)
      SELECT 911,n,'extra-'||n FROM generate_series(2,6) n;`);
  }), /team_message_photos_position/);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM team_messages WHERE thread_id=910')).rows[0].n, 0);
  await db.transaction(async tx => {
    await tx.exec(`INSERT INTO team_messages(id,thread_id,kind,sender_id,image_asset_id) VALUES (911,910,'TEXT',21,'first');
      INSERT INTO team_message_photos(message_id,position,asset_id) SELECT 911,n,'extra-'||n FROM generate_series(2,5) n;`);
  });
  const unread = `SELECT count(*)::int AS n FROM team_messages m
    LEFT JOIN team_read_marks r ON r.thread_id=m.thread_id AND r.user_id=22
    WHERE m.thread_id=910 AND m.sender_id<>22 AND m.id>coalesce(r.last_read_message_id,0)`;
  assert.equal((await db.query(unread)).rows[0].n, 1);
  await db.exec('INSERT INTO team_read_marks(thread_id,user_id,last_read_at,last_read_message_id) VALUES (910,22,now(),911)');
  assert.equal((await db.query(unread)).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM team_message_photos WHERE message_id=911')).rows[0].n, 5);
  console.log('PASS TEAM-05/23: six photos roll back, five photos commit as a single unread message and one read cursor clears it.');

  const competingSends = await Promise.allSettled([
    db.transaction(tx => tx.exec(`INSERT INTO team_messages(id,thread_id,kind,sender_id,image_asset_id)
      VALUES (912,910,'TEXT',21,'shared-upload')`)),
    db.transaction(tx => tx.exec(`INSERT INTO team_messages(id,thread_id,kind,sender_id,image_asset_id)
      VALUES (913,910,'TEXT',22,'another-primary');
      INSERT INTO team_message_photos(message_id,position,asset_id) VALUES (913,2,'shared-upload')`)),
  ]);
  assert.equal(competingSends.filter(send => send.status === 'fulfilled').length, 1);
  assert.match(competingSends.find(send => send.status === 'rejected').reason.message, /team_message_photos_asset_id_key/);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM team_message_photos WHERE asset_id='shared-upload'")).rows[0].n, 1);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM team_messages WHERE id IN (912,913)')).rows[0].n, 1);
  console.log('PASS TEAM-18/23: two sends on one embedded PostgreSQL connection reserve the shared asset once. The other transaction rolls back.');
  upgradedCatalog = await catalog(db);
} finally {
  await db.close();
}

const fresh = new PGlite();
try {
  await fresh.exec(loadCheckSchema(join(root, '..'), root).sql);
  await fresh.exec(readFileSync(join(root, 'constraints.sql'), 'utf8'));
  assert.deepEqual(upgradedCatalog, await catalog(fresh));
  console.log('PASS DB-07: upgraded and fresh columns, constraints, indexes, triggers, functions and enum match.');
} finally {
  await fresh.close();
}
