// Run current schema.prisma + constraints.sql in embedded PostgreSQL, without the configured DB.
// Usage: node check-constraints.mjs <dependency directory> <schema/constraints directory>
// A SQL-only directory may supply schema.sql explicitly; a model always takes precedence.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadCheckSchema } from './check-schema.mjs';

const [deps, dbDir] = process.argv.slice(2);
let schema;
try { schema = loadCheckSchema(deps, dbDir); }
catch (error) { console.error(error.message); process.exit(1); }
const { PGlite } = await import(pathToFileURL(join(deps, 'node_modules/@electric-sql/pglite/dist/index.js')).href);
const db = new PGlite();

console.log(`DB-07: ${schema.source}; PostgreSQL nhúng, không kết nối DATABASE_URL/DIRECT_URL.`);
try {
  await db.exec(schema.sql);
  await db.exec(readFileSync(join(dbDir, 'constraints.sql'), 'utf8'));
} catch (error) {
  console.error(`DB-07: khởi tạo DB kiểm thử thất bại: ${error.message}`);
  await db.close();
  process.exit(1);
}

// Dữ liệu nền dùng chung cho mọi tình huống
await db.exec(`
INSERT INTO users (id, role, phone, full_name, password_hash, updated_at) VALUES
  (1, 'BOSS',    '0900000001', 'Boss',      'x', now()),
  (2, 'MANAGER', '0900000002', 'Quản lý 1', 'x', now()),
  (3, 'MANAGER', '0900000003', 'Quản lý 2', 'x', now()),
  (4, 'TENANT',  '0900000004', 'Người thuê 1', 'x', now()),
  (5, 'TENANT',  '0900000005', 'Người thuê 2', 'x', now()),
  (6, 'GUEST',   '0900000006', 'Khách 1',   'x', now());
INSERT INTO buildings (id, code, name, address, district, ward, manager_id, water_mode, updated_at) VALUES
  (1, 'CG01', 'Tòa Cầu Giấy',  '1 Xuân Thủy', 'Cầu Giấy', 'Dịch Vọng Hậu', 2, 'PER_M3', now()),
  (2, 'DD01', 'Tòa Đống Đa',   '2 Tây Sơn',   'Đống Đa',  'Quang Trung',   2, 'PER_PERSON', now()),
  (3, 'HM01', 'Tòa Hoàng Mai', '3 Giải Phóng','Hoàng Mai','Giáp Bát',      NULL, 'PER_M3', now());
INSERT INTO rooms (id, building_id, code, floor, area_m2, price, updated_at) VALUES
  (1, 1, '203', 2, 24, 2500000, now()),
  (2, 1, '204', 2, 22, 2400000, now()),
  (3, 2, '101', 1, 20, 2200000, now());
INSERT INTO services (id, building_id, name, unit) VALUES
  (1, 1, 'Wifi', 'ROOM'), (2, 1, 'Gửi xe máy', 'VEHICLE'), (3, 2, 'Wifi', 'ROOM');
INSERT INTO contracts (id, code, building_id, room_id, tenant_id, start_date, term_months, end_date, rent, deposit, status, created_by_id, updated_at) VALUES
  (1, 'HD000001', 1, 1, 4, '2026-09-15', 6, '2027-03-14', 2500000, 2500000, 'HOLD', 2, now());
INSERT INTO invoices (id, contract_id, type, period_no, issue_date, due_date, total, status, updated_at) VALUES
  (1, 1, 'DEPOSIT', 0, '2026-09-10', '2026-09-15', 2500000, 'UNPAID', now());
INSERT INTO invoice_lines (invoice_id, kind, label, quantity, unit_price, amount) VALUES
  (1, 'DEPOSIT', 'Tiền cọc', 1, 2500000, 2500000);
INSERT INTO announcements (id, building_id, title, body, author_id) VALUES (1, 1, 'Lịch vệ sinh', '...', 2);
SELECT setval(pg_get_serial_sequence(t, 'id'), 100)
  FROM unnest(ARRAY['users','buildings','rooms','services','contracts','invoices','announcements']) AS t;
`);

const C = `INSERT INTO contracts (code, building_id, room_id, tenant_id, start_date, term_months, end_date, rent, deposit, status, created_by_id, updated_at) VALUES`;
const RENEWAL = C.replace('code,', 'code, previous_contract_id,');
const ACTIVATE_SOURCE = "UPDATE contracts SET status = 'ACTIVE', signed_at = now(), moved_in_at = now() WHERE id = 1;";
const HOLD_RENEWAL = `${RENEWAL} ('HD8',1,1,1,4,'2027-03-15',3,'2027-06-14',2500000,2500000,'HOLD',2,now());`;
const NEXT_RENEWAL = `${RENEWAL} ('HD9',1,1,1,4,'2027-03-15',3,'2027-06-14',2500000,2500000,'HOLD',2,now());`;
const ACTIVATE_RENEWAL = "UPDATE contracts SET status = 'ACTIVE', signed_at = now(), moved_in_at = now() WHERE code = 'HD8';";
const OTP = `INSERT INTO email_otps (email, code_hash, expires_at)`;
const IDEM = `INSERT INTO pricing_idempotency_keys (actor_id, key, route, request_hash, status_code, response_json, expires_at)`;
const VCALL = `INSERT INTO viewings (room_id,guest_name,guest_phone,visit_at,updated_at,status,deposit_cancelled_by_contract_id,called_by_id,called_at) VALUES`;
const SERVICE_INQUIRY = `INSERT INTO service_inquiries (building_id,contract_id,service_key,customer_name,phone,room_label,note,updated_at)`;

// [nhóm, tình huống, SQL, kết quả mong đợi: 'ok' hoặc tên ràng buộc/mã lỗi phải xuất hiện]
const reviewFixture = `INSERT INTO requests (id, contract_id, type, status, title, created_by_id, updated_at)
  VALUES (710, 1, 'INCIDENT', 'CLOSED', 'Repair', 4, now());`;
const reviewUpdate = values => reviewFixture + ' UPDATE requests SET ' + values + ' WHERE id=710';
const cases = [
  ['BLD-09', 'Allow one override for a building', `INSERT INTO building_settings (building_id,key,value,updated_at) VALUES (1,'bank_account','{}',now())`, 'ok'],
  ['BLD-09', 'Reject duplicate setting for a building', `INSERT INTO building_settings (building_id,key,value,updated_at) VALUES (1,'bank_account','{}',now()),(1,'bank_account','{}',now())`, 'building_settings_pkey'],
  ['BLD-09', 'Reject an override for a missing building', `INSERT INTO building_settings (building_id,key,value,updated_at) VALUES (9999,'bank_account','{}',now())`, 'building_settings_building_id_fkey'],
  ['BLD-12', 'Accept a paired location', 'UPDATE buildings SET latitude=21.034883, longitude=105.787744 WHERE id=1', 'ok'],
  ['BLD-12', 'Reject latitude without longitude', 'UPDATE buildings SET latitude=21.034883 WHERE id=1', 'buildings_coords_pair'],
  ['BLD-12', 'Reject out-of-range latitude', 'UPDATE buildings SET latitude=91, longitude=105 WHERE id=1', 'buildings_coords_range'],
  ['BLD-12', 'Reject out-of-range longitude', 'UPDATE buildings SET latitude=21, longitude=181 WHERE id=1', 'buildings_coords_range'],
  ['Archive', 'Reject timestamp without actor', 'UPDATE invoices SET archived_at=now() WHERE id=1', 'invoices_archive_pair'],
  ['Archive', 'Reject actor without timestamp', 'UPDATE invoices SET archived_by_id=1 WHERE id=1', 'invoices_archive_pair'],
  ['Archive', 'Reject missing actor', 'UPDATE invoices SET archived_at=now(), archived_by_id=-1 WHERE id=1', 'invoices_archived_by_id_fkey'],
  ['Archive', 'Accept timestamp and actor together', 'UPDATE invoices SET archived_at=now(), archived_by_id=1 WHERE id=1', 'ok'],
  ['REQ-09', 'Reject zero stars', reviewUpdate('review_rating=0'), 'requests_review_rating'],
  ['REQ-09', 'Reject six stars', reviewUpdate('review_rating=6'), 'requests_review_rating'],
  ['REQ-09', 'Reject rating on a renewal', reviewUpdate("type='RENEW', status='APPROVED', review_rating=3"), 'requests_review_rating'],
  ['REQ-09', 'Accept one star', reviewUpdate('review_rating=1, review_at=now()'), 'ok'],
  ['REQ-09', 'Reject hide reason without time', reviewUpdate("review_rating=4, review_hidden_reason='private'"), 'requests_review_hide_pair'],
  ['REQ-09', 'Reject hide time without reason', reviewUpdate('review_rating=4, review_hidden_at=now()'), 'requests_review_hide_pair'],
  ['REQ-09', 'Reject hiding an unrated repair', reviewUpdate("review_hidden_at=now(), review_hidden_reason='private'"), 'requests_review_hide_requires_rating'],
  ['REQ-09', 'Reject unknown moderator', reviewUpdate("review_rating=5, review_hidden_at=now(), review_hidden_reason='private', review_hidden_by_id=-10"), 'requests_review_hidden_by_id_fkey'],
  ['REQ-09', 'Keep hidden five-star review when moderator is deleted',
    reviewUpdate("review_rating=5, review_hidden_at=now(), review_hidden_reason='private', review_hidden_by_id=6") +
    `; DELETE FROM users WHERE id=6;
     DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM requests WHERE id=710 AND review_rating=5 AND review_hidden_by_id IS NULL
       AND review_hidden_reason='private' AND review_hidden_at IS NOT NULL) THEN RAISE EXCEPTION 'hidden review lost'; END IF; END $$`, 'ok'],
  ['BIL-08', 'Late September invoice keeps October month-end', "INSERT INTO invoices (contract_id,type,period_no,period_start,period_end,status,issue_date,due_date,updated_at) VALUES (1,'MONTHLY',1,'2026-09-15','2026-09-30','UNPAID','2026-11-02','2026-10-31',now())", 'ok'],
  ['BIL-08', 'Reject arbitrary backdated deadline', "INSERT INTO invoices (contract_id,type,period_no,period_start,period_end,status,issue_date,due_date,updated_at) VALUES (1,'MONTHLY',1,'2026-09-15','2026-09-30','UNPAID','2026-11-02','2026-10-30',now())", 'invoices_issued_dates'],
  ['BIL-08', 'Deposit still requires ordered dates', "UPDATE invoices SET due_date=issue_date-1 WHERE id=1", 'invoices_issued_dates'],
  ['Viewings', 'VIEW-08: no exact time or legacy slot', `INSERT INTO viewings (room_id,guest_name,guest_phone,updated_at) VALUES (1,'Guest','0900000006',now())`, 'viewings_time_present'],
  ['Viewings', 'VIEW-08: incomplete legacy time', `INSERT INTO viewings (room_id,guest_name,guest_phone,visit_date,updated_at) VALUES (1,'Guest','0900000006','2026-11-15',now())`, 'viewings_time_present'],
  ['Viewings', 'VIEW-08: legacy slot stays valid', `INSERT INTO viewings (room_id,guest_name,guest_phone,visit_date,time_slot,updated_at) VALUES (1,'Guest','0900000006','2026-11-15','MORNING',now())`, 'ok'],
  ['Viewings', 'VIEW-08: exact hour without legacy columns', `INSERT INTO viewings (room_id,user_id,guest_name,guest_phone,visit_at,updated_at) VALUES (1,6,'Guest','0900000006','2026-11-15T10:00:00+07:00',now())`, 'ok'],
  ['Viewings', 'VIEW-02a: NEW and CONFIRMED same user/room conflict', `INSERT INTO viewings (room_id,user_id,guest_name,guest_phone,visit_at,status,updated_at) VALUES (1,6,'Guest','0900000006','2026-11-15T10:00:00+07:00','NEW',now()),(1,6,'Guest','0900000006','2026-11-16T10:00:00+07:00','CONFIRMED',now())`, 'viewings_one_open_per_user_room'],
  ['Viewings', 'VIEW-02a: closed viewing permits another booking', `INSERT INTO viewings (room_id,user_id,guest_name,guest_phone,visit_at,status,updated_at) VALUES (1,6,'Guest','0900000006','2026-11-15T10:00:00+07:00','CANCELLED',now()),(1,6,'Guest','0900000006','2026-11-16T10:00:00+07:00','NEW',now())`, 'ok'],
  ['Viewings', 'VIEW-02a: distinct users may book the same room', `INSERT INTO viewings (room_id,user_id,guest_name,guest_phone,visit_at,updated_at) VALUES (1,6,'Guest','0900000006','2026-11-15T10:00:00+07:00',now()),(1,4,'Tenant','0900000004','2026-11-16T10:00:00+07:00',now())`, 'ok'],
  ['Viewings', 'VIEW-03: ownerless manual rows are not deduplicated', `INSERT INTO viewings (room_id,guest_name,guest_phone,visit_at,source,updated_at) VALUES (1,'Caller','0900000006','2026-11-15T10:00:00+07:00','MANUAL',now()),(1,'Caller','0900000006','2026-11-16T10:00:00+07:00','MANUAL',now())`, 'ok'],
  ['Viewings', 'VIEW-01: nonexistent owner rejected', `INSERT INTO viewings (room_id,user_id,guest_name,guest_phone,visit_at,updated_at) VALUES (1,99999,'Guest','0900000006',now(),now())`, 'viewings_user_id_fkey'],
  ['Viewings', 'VIEW-04: DONE available', `INSERT INTO viewings (room_id,guest_name,guest_phone,visit_at,status,updated_at) VALUES (1,'Guest','0900000006',now(),'DONE',now())`, 'ok'],
  ['Viewings', 'VIEW-04: NO_SHOW is not a status', `INSERT INTO viewings (room_id,guest_name,guest_phone,visit_at,status,updated_at) VALUES (1,'Guest','0900000006',now(),'NO_SHOW',now())`, 'invalid input value for enum'],
  ['Viewings', 'VIEW-15/18: no confirmation or cancellation metadata columns', `DO $$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='viewings' AND column_name IN ('confirmed_via','confirmed_at','cancelled_by')) THEN RAISE EXCEPTION 'unexpected viewing metadata'; END IF; END $$`, 'ok'],
  ['Viewings', 'VIEW-15/18: no confirmation or cancellation metadata enums', `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_type WHERE typname IN ('ViewingConfirmation','ViewingCancelledBy')) THEN RAISE EXCEPTION 'unexpected viewing enums'; END IF; END $$`, 'ok'],
  ['Viewings', 'VIEW-02a: DONE permits another open booking', `INSERT INTO viewings (room_id,user_id,guest_name,guest_phone,visit_at,status,updated_at) VALUES (1,6,'Guest','0900000006','2026-11-15T10:00:00+07:00','DONE',now()),(1,6,'Guest','0900000006','2026-11-16T10:00:00+07:00','NEW',now())`, 'ok'],
  ['Viewings', 'VIEW-02a/16: one account may hold different rooms in the same building and hour', `INSERT INTO viewings (room_id,user_id,guest_name,guest_phone,visit_at,updated_at) VALUES (1,6,'Guest','0900000006','2026-11-15T10:00:00+07:00',now()),(2,6,'Guest','0900000006','2026-11-15T10:00:00+07:00',now())`, 'ok'],
  ['Viewings', 'VIEW-01: owner with viewing history cannot be deleted', `INSERT INTO viewings (room_id,user_id,guest_name,guest_phone,visit_at,updated_at) VALUES (1,6,'Guest','0900000006',now(),now()); DELETE FROM users WHERE id=6`, 'viewings_user_id_fkey'],
  ['Viewings', 'VIEW-06: ordinary cancellations do not require a contract or call', `${VCALL} (1,'Guest','0900000006',now(),now(),'CANCELLED',NULL,NULL,NULL)`, 'ok'],
  ['Viewings', 'VIEW-06: a deposit cancellation can be waiting for a call', `${VCALL} (1,'Guest','0900000006',now(),now(),'CANCELLED',1,NULL,NULL)`, 'ok'],
  ['Viewings', 'VIEW-06: a completed call keeps both actor and time', `${VCALL} (1,'Guest','0900000006',now(),now(),'CANCELLED',1,2,now())`, 'ok'],
  ['Viewings', 'VIEW-06: reject a caller without a call time', `${VCALL} (1,'Guest','0900000006',now(),now(),'CANCELLED',1,2,NULL)`, 'viewings_called_pair'],
  ['Viewings', 'VIEW-06: reject a call time without a caller', `${VCALL} (1,'Guest','0900000006',now(),now(),'CANCELLED',1,NULL,now())`, 'viewings_called_pair'],
  ['Viewings', 'VIEW-06: reject a call on an ordinary cancellation', `${VCALL} (1,'Guest','0900000006',now(),now(),'CANCELLED',NULL,2,now())`, 'viewings_called_requires_deposit_cancellation'],
  ['Viewings', 'VIEW-06: reject a deposit cancellation marker on an open viewing', `${VCALL} (1,'Guest','0900000006',now(),now(),'CONFIRMED',1,NULL,NULL)`, 'viewings_deposit_cancellation_status'],
  ['Viewings', 'VIEW-06: reject a nonexistent caller', `${VCALL} (1,'Guest','0900000006',now(),now(),'CANCELLED',1,99999,now())`, 'viewings_called_by_id_fkey'],
  ['Viewings', 'VIEW-06: reject a nonexistent cancelling contract', `${VCALL} (1,'Guest','0900000006',now(),now(),'CANCELLED',99999,NULL,NULL)`, 'viewings_deposit_cancelled_by_contract_id_fkey'],

  ['Tài khoản', 'Thêm Boss thứ hai', `INSERT INTO users (role, phone, full_name, password_hash, updated_at) VALUES ('BOSS','0900000009','B2','x',now())`, 'users_one_boss'],
  ['Tài khoản', 'SĐT sai định dạng', `INSERT INTO users (role, phone, full_name, password_hash, updated_at) VALUES ('TENANT','12345','X','x',now())`, 'users_phone_vn'],
  ['Tài khoản', 'SĐT trùng người khác', `INSERT INTO users (role, phone, full_name, password_hash, updated_at) VALUES ('TENANT','0900000004','X','x',now())`, 'users_phone_key'],
  ['Tài khoản', 'Ngôn ngữ ngoài vi/en (AUTH-15)', `UPDATE users SET locale = 'fr' WHERE id = 6`, 'users_locale'],
  ['Tài khoản', 'ACC-14: ngày sinh ở tương lai', `UPDATE users SET date_of_birth = CURRENT_DATE + 30 WHERE id = 6`, 'users_dob_range'],
  ['Tài khoản', 'ACC-14: ngày sinh trước 1900-01-01', `UPDATE users SET date_of_birth = DATE '1899-12-31' WHERE id = 6`, 'users_dob_range'],
  ['Tài khoản', 'ACC-14: giới tính ngoài Nam/Nữ/Khác', `UPDATE users SET gender = 'X' WHERE id = 6`, 'invalid input value for enum'],
  ['Tài khoản', 'ACC-14: giới tính và ngày sinh hợp lệ, xóa lại được', `UPDATE users SET gender = 'FEMALE', date_of_birth = DATE '1990-05-20' WHERE id = 4; UPDATE users SET gender = 'OTHER', date_of_birth = DATE '1900-01-01' WHERE id = 6; UPDATE users SET gender = NULL, date_of_birth = NULL WHERE id = 6`, 'ok'],
  ['Tài khoản', 'ACC-14: tài khoản mới để trống cả hai', `INSERT INTO users (id, role, phone, full_name, password_hash, updated_at) VALUES (51,'GUEST','0900000051','K','x',now()); DO $$ BEGIN IF (SELECT gender IS NOT NULL OR date_of_birth IS NOT NULL FROM users WHERE id=51) THEN RAISE EXCEPTION 'profile not null'; END IF; END $$`, 'ok'],
  ['Google', 'AUTH-20: one Google account links to one user', "UPDATE users SET google_sub='g-1', google_email='a@gmail.com' WHERE id=4; UPDATE users SET google_sub='g-1', google_email='b@gmail.com' WHERE id=6", 'users_google_sub_key'],
  ['Google', 'AUTH-17: a BOSS or MANAGER never holds a Google link', "UPDATE users SET google_sub='g-2', google_email='boss@gmail.com' WHERE id=1", 'users_google_sub_not_staff'],
  ['Google', 'AUTH-20: Google id without its email is rejected', "UPDATE users SET google_sub='g-3' WHERE id=6", 'users_google_pair'],
  ['Google', 'AUTH-17/CON-07: GUEST and TENANT links, and a linked GUEST becoming TENANT', "UPDATE users SET google_sub='g-4', google_email='t@gmail.com' WHERE id=4; UPDATE users SET google_sub='g-5', google_email='k@gmail.com' WHERE id=6; UPDATE users SET role='TENANT' WHERE id=6", 'ok'],
  ['Tài khoản', 'Ngôn ngữ mặc định là vi (AUTH-15)', `INSERT INTO users (id, role, phone, full_name, password_hash, updated_at) VALUES (50,'GUEST','0900000050','K','x',now()); DO $$ BEGIN IF (SELECT locale FROM users WHERE id=50) <> 'vi' THEN RAISE EXCEPTION 'locale khác vi'; END IF; END $$`, 'ok'],
  ['Tòa', 'Gán khách có tài khoản làm quản lý tòa (SCOPE-05)', `UPDATE buildings SET manager_id = 6 WHERE id = 3`, 'BUILDING_MANAGER_ROLE'],
  ['Hợp đồng', 'Khách có tài khoản đứng tên hợp đồng (CON-07: BE đổi sang TENANT trước)', `${C} ('HD9',1,2,6,'2026-11-01',3,'2027-01-31',2400000,0,'HOLD',2,now())`, 'CONTRACT_TENANT_ROLE'],
  ['Mã email', 'Hai mã chưa dùng cho cùng email (AUTH-13)', `${OTP} VALUES ('khach@example.com','h1',now()+interval '5 minutes'),('khach@example.com','h2',now()+interval '5 minutes')`, 'email_otps_one_active'],
  ['Mã email', 'Mã cũ đã bị thay, mã mới chưa dùng', `${OTP.replace(', expires_at', ', expires_at, used_at')} VALUES ('khach@example.com','h1',now(),now()),('khach@example.com','h2',now()+interval '5 minutes',NULL)`, 'ok'],
  ['Mã email', 'Email sai định dạng (AUTH-13)', `${OTP} VALUES ('12345','h1',now())`, 'email_otps_email_format'],
  ['Mã email', 'Email viết hoa (AUTH-13: lưu chữ thường)', `${OTP} VALUES ('Khach@Example.com','h1',now())`, 'email_otps_email_format'],
  ['Mã email', 'Lượt nhập sai thứ 6 (AUTH-13: tối đa 5)', `${OTP} VALUES ('khach@example.com','h1',now()); UPDATE email_otps SET tries = 6`, 'email_otps_tries'],
  ['Phòng', 'Nhiều nhãn loại phòng (ROOM-10)', `UPDATE rooms SET room_types = '{HOUSING,LOFT}' WHERE id = 1; DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM rooms WHERE id = 1 AND room_types @> '{LOFT}' AND room_types @> '{HOUSING}') THEN RAISE EXCEPTION 'missing labels'; END IF; END $$`, 'ok'],
  ['Phòng', 'Nhãn ngoài danh mục (ROOM-10)', `UPDATE rooms SET room_types = '{DUPLEX}' WHERE id = 1`, 'invalid input value for enum'],
  ['Phòng', 'Loại phòng ngoài 4 giá trị (ROOM-10)', `UPDATE rooms SET room_type = 'DUPLEX' WHERE id = 1`, 'invalid input value for enum'],
  ['Phòng', 'Phòng mới không ghi 4 thuộc tính: cả 4 là chưa nhập (ROOM-10)', `INSERT INTO rooms (id, building_id, code, floor, area_m2, updated_at) VALUES (60,1,'260',2,20,now()); DO $$ BEGIN IF (SELECT room_types IS DISTINCT FROM '{}' OR room_type IS NOT NULL OR has_balcony IS NOT NULL OR has_window IS NOT NULL OR pets_allowed IS NOT NULL FROM rooms WHERE id=60) THEN RAISE EXCEPTION 'thuộc tính không null'; END IF; END $$`, 'ok'],
  ['Phòng', 'Ban công = false khác chưa nhập (ROOM-10)', `UPDATE rooms SET has_balcony = false WHERE id = 1; DO $$ BEGIN IF (SELECT has_balcony IS NULL OR has_balcony FROM rooms WHERE id=1) THEN RAISE EXCEPTION 'false bị đổi'; END IF; END $$`, 'ok'],
  ['Tòa', 'Giao tòa thứ 3 cho cùng một quản lý', `UPDATE buildings SET manager_id = 2 WHERE id = 3`, 'ok'],
  ['Tòa', 'BLD-03: inactive manager', `UPDATE users SET is_active=false WHERE id=3; UPDATE buildings SET manager_id=3 WHERE id=3`, 'BUILDING_MANAGER_ROLE'],
  ['Tòa', 'Gán người thuê làm quản lý tòa', `UPDATE buildings SET manager_id = 4 WHERE id = 3`, 'BUILDING_MANAGER_ROLE'],
  ['Tòa', 'Gán quản lý thứ hai cho tòa trống', `UPDATE buildings SET manager_id = 3 WHERE id = 3`, 'ok'],
  ['Tòa', 'Xóa tòa còn phòng', `DELETE FROM buildings WHERE id = 1`, 'violates foreign key'],
  ['Phòng', 'Trùng mã phòng trong cùng tòa', `INSERT INTO rooms (building_id, code, floor, area_m2, updated_at) VALUES (1,'203',2,20,now())`, 'rooms_building_id_code_key'],
  ['Phòng', 'Cùng mã phòng ở tòa khác', `INSERT INTO rooms (building_id, code, floor, area_m2, updated_at) VALUES (2,'203',2,20,now())`, 'ok'],
  ['Giá', 'Hai đề xuất giá phòng cùng chờ duyệt', `INSERT INTO room_prices (room_id, price, effective_from, proposed_by_id) VALUES (1,2600000,'2026-11-01',2),(1,2700000,'2026-11-01',2)`, 'room_prices_one_pending'],
  ['Giá', 'Bảng giá dịch vụ thiếu dịch vụ', `INSERT INTO rate_plans (building_id, kind, effective_from, proposed_by_id) VALUES (1,'SERVICE','2026-11-01',2)`, 'rate_plans_service_iff'],
  ['Giá', 'Hai đề xuất giá điện cùng chờ duyệt', `INSERT INTO rate_plans (building_id, kind, effective_from, proposed_by_id) VALUES (1,'ELECTRIC','2026-11-01',2),(1,'ELECTRIC','2026-12-01',2)`, 'rate_plans_one_pending'],
  ['Giá', 'Bảng giá dịch vụ dùng dịch vụ của tòa khác', `INSERT INTO rate_plans (building_id, kind, service_id, effective_from, proposed_by_id) VALUES (1,'SERVICE',3,'2026-11-01',2)`, 'rate_plans_service_id_building_id_fkey'],
  ['Hợp đồng', 'Hợp đồng 2 tháng', `${C} ('HD9',1,2,5,'2026-11-01',2,'2026-12-31',2400000,0,'HOLD',2,now())`, 'contracts_term_min_3'],
  ['Hợp đồng', 'Hợp đồng thứ hai cho phòng đang giữ chỗ', `${C} ('HD9',1,1,5,'2026-11-01',3,'2027-01-31',2500000,0,'HOLD',2,now())`, 'contracts_one_open_per_room'],
  ['Hợp đồng', 'D-45 (1): Gia hạn HOLD đứng cạnh hợp đồng ACTIVE cùng phòng',
    `${ACTIVATE_SOURCE} ${HOLD_RENEWAL}`, 'ok'],
  ['Hợp đồng', 'D-45 (1): Hợp đồng mới HOLD cho phòng đã có hợp đồng ACTIVE',
    `${ACTIVATE_SOURCE} ${C} ('HD9',1,1,5,'2027-03-15',3,'2027-06-14',2500000,0,'HOLD',2,now())`, 'contracts_one_open_per_room'],
  ['Hợp đồng', 'D-45 (1): Không chuyển gia hạn sang ACTIVE khi nguồn vẫn ACTIVE',
    `${ACTIVATE_SOURCE} ${HOLD_RENEWAL} ${ACTIVATE_RENEWAL}`, 'contracts_one_open_per_room'],
  ['Hợp đồng', 'CON-18: Chuyển gia hạn sang ACTIVE khi hợp đồng nguồn đã kết thúc',
    `${ACTIVATE_SOURCE} ${HOLD_RENEWAL} UPDATE contracts SET status = 'ENDED', ended_at = now() WHERE id = 1; ${ACTIVATE_RENEWAL}`, 'ok'],
  ['Hợp đồng', 'Phòng của tòa 1 nhưng ghi tòa 2', `${C} ('HD9',2,2,5,'2026-11-01',3,'2027-01-31',2400000,0,'HOLD',2,now())`, 'contracts_room_id_building_id_fkey'],
  ['Hợp đồng', 'Người ký là tài khoản quản lý', `${C} ('HD9',1,2,3,'2026-11-01',3,'2027-01-31',2400000,0,'HOLD',2,now())`, 'CONTRACT_TENANT_ROLE'],
  ['Hợp đồng', 'Chuyển Hiệu lực khi chưa ghi ngày vào ở', `UPDATE contracts SET status='ACTIVE', signed_at=now() WHERE id=1`, 'contracts_active_ready'],
  ['Hợp đồng', 'Hợp đồng cũ kết thúc rồi cho thuê lại phòng', `UPDATE contracts SET status='ENDED' WHERE id=1; ${C} ('HD9',1,1,5,'2027-03-15',6,'2027-09-14',2500000,0,'HOLD',2,now())`, 'ok'],
  ['Hợp đồng', 'Một người thuê thêm phòng thứ hai', `${C} ('HD9',1,2,4,'2026-11-01',3,'2027-01-31',2400000,0,'HOLD',2,now())`, 'ok'],
  ['Hợp đồng', 'CON-17: Hai hợp đồng cùng gia hạn từ một hợp đồng cũ',
    `${ACTIVATE_SOURCE} ${HOLD_RENEWAL} ${NEXT_RENEWAL}`, 'contracts_previous_contract_id_key'],
  ['Hợp đồng', 'CON-17: Lần gia hạn thứ hai vẫn bị chặn khi bản đầu đã hủy',
    `${ACTIVATE_SOURCE} ${HOLD_RENEWAL} UPDATE contracts SET status = 'CANCELLED', cancel_reason = 'Thay đổi kế hoạch' WHERE code = 'HD8'; ${NEXT_RENEWAL}`, 'contracts_previous_contract_id_key'],
  ['Hợp đồng', 'Chọn dịch vụ của tòa khác', `INSERT INTO contract_services VALUES (1,3,1)`, 'contract_services_service_id_building_id_fkey'],
  ['Hợp đồng', 'Chọn dịch vụ cùng tòa', `INSERT INTO contract_services VALUES (1,1,1)`, 'ok'],
  ['Hợp đồng', 'Hai người ký trên một hợp đồng', `INSERT INTO occupants (contract_id, full_name, is_signer, move_in_date) VALUES (1,'A',true,'2026-09-15'),(1,'B',true,'2026-09-15')`, 'occupants_one_signer'],
  ['Hợp đồng', 'CON-06 / D-37: từ chối ID bản scan rỗng',
    "UPDATE contracts SET signed_scan_asset_id = '' WHERE id = 1", 'contracts_signed_scan_asset_id_nonblank'],
  ['Hợp đồng', 'CON-16 / D-37: từ chối ID ảnh mặt trước chỉ có dấu cách',
    "INSERT INTO occupants (contract_id, full_name, move_in_date, id_front_asset_id) VALUES (1,'A','2026-09-15','  ')", 'occupants_id_front_asset_id_nonblank'],
  ['Hợp đồng', 'CON-16 / D-37: từ chối ID ảnh mặt sau chỉ có ký tự tab',
    "INSERT INTO occupants (contract_id, full_name, move_in_date, id_back_asset_id) VALUES (1,'A','2026-09-15',chr(9))", 'occupants_id_back_asset_id_nonblank'],
  ['Hợp đồng', 'D-37: lưu được ID của bản scan và cả hai ảnh CCCD',
    `UPDATE contracts SET signed_scan_asset_id = 'scan-asset-id' WHERE id = 1;
     INSERT INTO occupants (contract_id, full_name, move_in_date, id_front_asset_id, id_back_asset_id)
       VALUES (1,'A','2026-09-15','front-asset-id','back-asset-id')`, 'ok'],
  ['Hợp đồng', 'D-37: cho phép để trống các ID khi chưa tải tài liệu lên',
    `UPDATE contracts SET signed_scan_asset_id = NULL WHERE id = 1;
     INSERT INTO occupants (contract_id, full_name, move_in_date, id_front_asset_id, id_back_asset_id)
       VALUES (1,'A','2026-09-15',NULL,NULL)`, 'ok'],
  ['Hợp đồng', 'D-37 / D-40: đã bỏ các cột URL cũ và billing_day',
    `DO $$ BEGIN
       IF EXISTS (
         SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND (
           (table_name = 'contracts' AND column_name IN ('signed_scan_url', 'billing_day'))
           OR (table_name = 'occupants' AND column_name IN ('id_front_url', 'id_back_url'))
         )
       ) THEN RAISE EXCEPTION 'legacy contract columns still exist'; END IF;
     END $$`, 'ok'],
  ['Xe', 'Xe gửi theo dịch vụ của tòa khác', `INSERT INTO vehicles (contract_id, building_id, service_id, plate, type, registered_at) VALUES (1,1,3,'29A12345','MOTORBIKE','2026-09-15')`, 'vehicles_service_id_building_id_fkey'],
  ['Xe', 'Một biển số đang gửi ở hai nơi', `INSERT INTO vehicles (contract_id, building_id, service_id, plate, type, registered_at) VALUES (1,1,2,'29A12345','MOTORBIKE','2026-09-15'),(1,1,2,'29A12345','MOTORBIKE','2026-09-16')`, 'vehicles_plate_active'],
  ['Xe', 'Biển số cũ đã ngừng gửi, đăng ký lại', `INSERT INTO vehicles (contract_id, building_id, service_id, plate, type, registered_at, is_active, removed_at) VALUES (1,1,2,'29A12345','MOTORBIKE','2026-09-15',false,'2026-10-01'),(1,1,2,'29A12345','MOTORBIKE','2026-10-02',true,NULL)`, 'ok'],
  ['Điện nước', 'MTR-02: hai số điện chưa gắn hợp đồng cùng ngày cho một phòng', `INSERT INTO meter_readings (room_id, kind, value, read_on, read_by_id) VALUES (1,'ELECTRIC',1284,'2026-09-15',2),(1,'ELECTRIC',1290,'2026-09-15',2)`, 'meter_readings_room_daily_unassigned_key'],
  ['Điện nước', 'CON-10: opening bắt buộc gắn hợp đồng', `INSERT INTO meter_readings (room_id, kind, value, read_on, read_by_id, is_opening) VALUES (1,'ELECTRIC',1290,'2026-11-30',2,true)`, 'meter_readings_opening_contract'],
  ['Điện nước', 'CON-10: chỉ một opening mỗi hợp đồng và loại, kể cả khác ngày', `INSERT INTO meter_readings (room_id, contract_id, kind, value, read_on, read_by_id, is_opening) VALUES (1,1,'ELECTRIC',1290,'2026-11-29',2,true),(1,1,'ELECTRIC',1295,'2026-11-30',2,true)`, 'meter_readings_contract_opening_key'],
  ['Điện nước', 'CON-10 / MTR-06: opening điện và nước riêng của hợp đồng', `INSERT INTO meter_readings (room_id, contract_id, kind, value, read_on, read_by_id, is_opening) VALUES (1,1,'ELECTRIC',1290,'2026-11-30',2,true),(1,1,'WATER',100,'2026-11-30',2,true)`, 'ok'],
  ['Điện nước', 'MTR-02: chỉ số thường trùng hợp đồng, phòng, loại và ngày', `INSERT INTO meter_readings (room_id, contract_id, kind, value, read_on, read_by_id) VALUES (1,1,'ELECTRIC',1350,'2026-11-30',2),(1,1,'ELECTRIC',1355,'2026-11-30',2)`, 'meter_readings_contract_daily_key'],
  ['Điện nước', 'MTR-02: chỉ số thường khác ngày của cùng hợp đồng', `INSERT INTO meter_readings (room_id, contract_id, kind, value, read_on, read_by_id) VALUES (1,1,'ELECTRIC',1350,'2026-11-29',2),(1,1,'ELECTRIC',1355,'2026-11-30',2)`, 'ok'],
  ['Điện nước', 'CON-10 / MTR-02: opening và chốt tháng cùng hợp đồng, phòng, loại, ngày',
    `INSERT INTO meter_readings (room_id, contract_id, kind, value, read_on, read_by_id, is_opening) VALUES (1,1,'ELECTRIC',1290,'2026-11-30',2,true),(1,1,'ELECTRIC',1350,'2026-11-30',2,false);
     DO $$ BEGIN
       IF (SELECT max(value) FILTER (WHERE NOT is_opening) - max(value) FILTER (WHERE is_opening) FROM meter_readings WHERE contract_id=1 AND kind='ELECTRIC') <> 60
       THEN RAISE EXCEPTION 'incorrect opening baseline'; END IF;
     END $$`, 'ok'],
  ['Điện nước', 'MTR-02: chỉ số chưa gắn hợp đồng không chặn chỉ số hợp đồng cùng ngày', `INSERT INTO meter_readings (room_id, contract_id, kind, value, read_on, read_by_id) VALUES (1,NULL,'ELECTRIC',1284,'2026-11-30',2),(1,1,'ELECTRIC',1350,'2026-11-30',2)`, 'ok'],
  ['Điện nước', 'CON-10: không được bỏ liên kết hợp đồng của opening', `INSERT INTO meter_readings (room_id, contract_id, kind, value, read_on, read_by_id, is_opening) VALUES (1,1,'ELECTRIC',1290,'2026-11-30',2,true); UPDATE meter_readings SET contract_id=NULL WHERE is_opening`, 'meter_readings_opening_contract'],
  ['Điện nước', 'MTR-02: chỉ số cũ mặc định là regular, giữ nguyên dữ liệu',
    `INSERT INTO meter_readings (id,room_id,contract_id,kind,value,read_on,read_by_id,note) VALUES (500,1,1,'ELECTRIC',1284,'2026-11-30',2,'historic reading');
     DO $$ BEGIN
       IF NOT EXISTS (SELECT 1 FROM meter_readings WHERE id=500 AND value=1284 AND contract_id=1 AND read_on='2026-11-30' AND note='historic reading' AND NOT is_opening)
       THEN RAISE EXCEPTION 'regular default changed historic reading'; END IF;
     END $$`, 'ok'],
  ['Điện nước', 'CON-10 / MTR-02: khách cũ chốt, khách mới opening và chốt tháng cùng ngày, không tính phòng trống',
    `UPDATE contracts SET status='ENDED' WHERE id=1;
     INSERT INTO contracts (id,code,building_id,room_id,tenant_id,start_date,term_months,end_date,rent,deposit,status,created_by_id,updated_at)
       VALUES (2,'HD000002',1,1,5,'2026-11-30',3,'2027-02-27',2500000,0,'HOLD',2,now());
     INSERT INTO meter_readings (id,room_id,contract_id,kind,value,read_on,read_by_id,is_opening) VALUES
       (500,1,1,'ELECTRIC',1284,'2026-11-30',2,false),
       (501,1,2,'ELECTRIC',1290,'2026-11-30',2,true),
       (502,1,2,'ELECTRIC',1350,'2026-11-30',2,false);
     DO $$ BEGIN
       IF (SELECT count(*) FROM meter_readings WHERE room_id=1 AND kind='ELECTRIC' AND read_on='2026-11-30') <> 3
         OR (SELECT value FROM meter_readings WHERE id=500) <> 1284
         OR (SELECT max(value) FILTER (WHERE NOT is_opening) - max(value) FILTER (WHERE is_opening) FROM meter_readings WHERE contract_id=2 AND kind='ELECTRIC') <> 60
       THEN RAISE EXCEPTION 'handover lost history or charged vacancy'; END IF;
     END $$`, 'ok'],
  ['Điện nước', 'Thay đồng hồ mà không ghi số cuối đồng hồ cũ', `INSERT INTO meter_readings (room_id, kind, value, read_on, read_by_id, is_meter_replaced) VALUES (1,'ELECTRIC',0,'2026-09-20',2,true)`, 'meter_readings_values'],
  ['Hóa đơn', 'Hai hóa đơn cho cùng kỳ 1', `INSERT INTO invoices (contract_id, type, period_no, period_start, period_end, updated_at) VALUES (1,'MONTHLY',1,'2026-09-15','2026-10-14',now()),(1,'MONTHLY',1,'2026-09-15','2026-10-14',now())`, 'invoices_one_per_period'],
  ['Hóa đơn', 'Hủy hóa đơn kỳ 1 rồi lập lại', `INSERT INTO invoices (id, contract_id, type, period_no, period_start, period_end, status, cancel_reason, updated_at) VALUES (20,1,'MONTHLY',1,'2026-09-15','2026-10-14','CANCELLED','Sai chỉ số',now()); INSERT INTO invoices (contract_id, type, period_no, period_start, period_end, replaces_id, updated_at) VALUES (1,'MONTHLY',1,'2026-09-15','2026-10-14',20,now())`, 'ok'],
  ['Hóa đơn', 'Hủy hóa đơn không ghi lý do', `UPDATE invoices SET status='CANCELLED' WHERE id=1`, 'invoices_cancel_reason'],
  ['Hóa đơn', 'Phát hành mà không có hạn đóng', `INSERT INTO invoices (contract_id, type, period_no, period_start, period_end, status, updated_at) VALUES (1,'MONTHLY',1,'2026-09-15','2026-10-14','UNPAID',now())`, 'invoices_issued_dates'],
  ['Hóa đơn', 'Dòng tiền tính sai (84 × 3.500 ≠ 290.000)', `INSERT INTO invoice_lines (invoice_id, kind, label, quantity, unit_price, amount) VALUES (1,'ELECTRIC','Điện',84,3500,290000)`, 'invoice_lines_amount'],
  ['Hóa đơn', 'Đơn giá âm ở dòng tiền điện', `INSERT INTO invoice_lines (invoice_id, kind, label, quantity, unit_price, amount) VALUES (1,'ELECTRIC','Điện',1,-1000,-1000)`, 'invoice_lines_sign'],
  ['Thanh toán', 'Ghi thu thiếu tiền', `INSERT INTO payments (invoice_id, amount, method, source, recorded_by_id, paid_at) VALUES (1,2000000,'CASH','MANUAL',2,now())`, 'PAYMENT_AMOUNT_MISMATCH'],
  ['Thanh toán', 'Ghi thu đủ tiền → hóa đơn tự thành Đã thanh toán', `INSERT INTO payments (invoice_id, amount, method, source, recorded_by_id, paid_at) VALUES (1,2500000,'CASH','MANUAL',2,now()); DO $$ BEGIN IF (SELECT status FROM invoices WHERE id=1) <> 'PAID' THEN RAISE EXCEPTION 'không chuyển PAID'; END IF; END $$`, 'ok'],
  ['Thanh toán', 'Thu lần hai cho hóa đơn đã trả', `INSERT INTO payments (invoice_id, amount, method, source, recorded_by_id, paid_at) VALUES (1,2500000,'CASH','MANUAL',2,now()); INSERT INTO payments (invoice_id, amount, method, source, recorded_by_id, paid_at) VALUES (1,2500000,'CARD','MANUAL',2,now())`, 'INVOICE_NOT_UNPAID'],
  ['Thanh toán', 'Ghi nguồn webhook mà không có giao dịch ngân hàng', `INSERT INTO payments (invoice_id, amount, method, source, paid_at) VALUES (1,2500000,'BANK_TRANSFER','WEBHOOK',now())`, 'payments_source'],
  ['Thanh toán', 'Webhook đúng mã + đúng tiền', `INSERT INTO bank_transactions (id, provider, provider_tx_id, amount, content, account_number, received_at, raw, status, invoice_id) VALUES (1,'SEPAY','tx-1',2500000,'TT1 P203','0123',now(),'{}','MATCHED',1); INSERT INTO payments (invoice_id, amount, method, source, bank_transaction_id, paid_at) VALUES (1,2500000,'BANK_TRANSFER','WEBHOOK',1,now())`, 'ok'],
  ['Thanh toán', 'Webhook gửi lại cùng một giao dịch', `INSERT INTO bank_transactions (provider, provider_tx_id, amount, content, account_number, received_at, raw, status) VALUES ('SEPAY','tx-1',100,'x','0123',now(),'{}','UNMATCHED'),('SEPAY','tx-1',100,'x','0123',now(),'{}','UNMATCHED')`, 'bank_transactions_provider_provider_tx_id_key'],
  ['Thanh toán', 'Giao dịch ghi đã khớp nhưng không có hóa đơn', `INSERT INTO bank_transactions (provider, provider_tx_id, amount, content, account_number, received_at, raw, status) VALUES ('SEPAY','tx-2',100,'x','0123',now(),'{}','MATCHED')`, 'bank_tx_invoice_link'],
  ['Thanh lý', 'Quyết toán cộng trừ sai', `INSERT INTO settlements (contract_id, move_out_date, deposit, last_period_amount, net, settled_by_id) VALUES (1,'2027-03-14',2500000,3000000,0,2)`, 'settlements_net'],
  ['Thanh lý', 'Khách còn thiếu mà không có hóa đơn cuối', `INSERT INTO settlements (contract_id, move_out_date, deposit, last_period_amount, net, settled_by_id) VALUES (1,'2027-03-14',2500000,3000000,-500000,2)`, 'settlements_final_invoice'],
  ['Thanh lý', 'Khách còn dư cọc, không cần hóa đơn cuối', `INSERT INTO settlements (contract_id, move_out_date, deposit, last_period_amount, net, settled_by_id) VALUES (1,'2027-03-14',2500000,2000000,500000,2)`, 'ok'],
  ['Yêu cầu', 'Hai yêu cầu trả phòng cùng chờ', `INSERT INTO requests (contract_id, type, title, created_by_id, updated_at) VALUES (1,'MOVE_OUT','Trả phòng',4,now()),(1,'RENEW','Gia hạn',4,now())`, 'requests_one_pending_moveout_renew'],
  ['Yêu cầu', 'Sự cố mang trạng thái Đã duyệt', `INSERT INTO requests (contract_id, type, status, title, created_by_id, updated_at) VALUES (1,'INCIDENT','APPROVED','Hỏng đèn',4,now())`, 'requests_status_by_type'],
  ['Yêu cầu', 'Ghi chi phí sửa cho yêu cầu gia hạn', `INSERT INTO requests (contract_id, type, title, cost, created_by_id, updated_at) VALUES (1,'RENEW','Gia hạn',100000,4,now())`, 'requests_cost'],
  ['Thông báo', 'Thông báo cho phòng của tòa khác', `INSERT INTO announcements (building_id, room_id, title, body, author_id) VALUES (2,1,'x','x',2)`, 'announcements_room_id_building_id_fkey'],
  ['Thông báo', 'Gửi một thông báo hai lần cho cùng người', `INSERT INTO notifications (user_id, kind, title, announcement_id) VALUES (4,'ANNOUNCEMENT','x',1),(4,'ANNOUNCEMENT','x',1)`, 'notifications_once_per_announcement'],
  ['Idempotency', 'Cùng người, cùng khóa, cùng đường dẫn hai lần', `${IDEM} VALUES (2,'k-1','POST /room-prices','h1',201,'{}',now()+interval '1 day'),(2,'k-1','POST /room-prices','h2',201,'{}',now()+interval '1 day')`, 'pricing_idempotency_keys_actor_route_key_key'],
  ['Idempotency', 'Cùng khóa nhưng khác đường dẫn', `${IDEM} VALUES (2,'k-1','POST /room-prices','h1',201,'{}',now()+interval '1 day'),(2,'k-1','POST /room-prices/:id/approve','h1',201,'{}',now()+interval '1 day')`, 'ok'],
  ['Idempotency', 'Cùng khóa, cùng đường dẫn, khác người', `${IDEM} VALUES (2,'k-1','POST /room-prices','h1',201,'{}',now()+interval '1 day'),(3,'k-1','POST /room-prices','h1',201,'{}',now()+interval '1 day')`, 'ok'],
  ['Idempotency', 'Bản ghi thiếu thời điểm hết hạn', `${IDEM.replace(', expires_at', '')} VALUES (2,'k-2','POST /room-prices','h1',201,'{}')`, 'null value in column "expires_at"'],
];

cases.push(
  ['SVC-02', 'A valid service inquiry is persisted', `${SERVICE_INQUIRY} VALUES (1,1,'cleaning','Resident','0900000004','203','Please call',now())`, 'ok'],
  ['SVC-02', 'Service inquiries preserve the contract building', `${SERVICE_INQUIRY} VALUES (2,1,'cleaning','Resident','0900000004','203','Please call',now())`, 'service_inquiries_contract_id_building_id_fkey'],
  ['SVC-02', 'Invalid phone is refused', `${SERVICE_INQUIRY} VALUES (1,1,'cleaning','Resident','abc','203','Please call',now())`, 'service_inquiries_phone'],
  ['SVC-02', 'Unknown service is refused', `${SERVICE_INQUIRY} VALUES (1,1,'unknown','Resident','0900000004','203','Please call',now())`, 'service_inquiries_service'],
  ['SVC-02', 'Blank inquiry note is refused', `${SERVICE_INQUIRY} VALUES (1,1,'cleaning','Resident','0900000004','203','  ',now())`, 'service_inquiries_content'],
  ['SVC-04', 'Completion needs contact and completion times', `${SERVICE_INQUIRY.replace('updated_at)', 'updated_at,status)')} VALUES (1,1,'cleaning','Resident','0900000004','203','Please call',now(),'DONE')`, 'service_inquiries_progress'],
);

const CHAT_CONV = `INSERT INTO chat_conversations (id, building_id, tenant_id, last_exchange_at, updated_at) VALUES (900,1,4,now(),now());`;
const BOSS_CHAT = `INSERT INTO chat_conversations (building_id, tenant_id, last_exchange_at, updated_at) VALUES (NULL,4,now(),now());`;
const CHAT_MSG = `${CHAT_CONV} INSERT INTO chat_messages (conversation_id, kind, sender_id, body, image_asset_id) VALUES`;
const CHAT_SOURCE = `${CHAT_CONV} INSERT INTO chat_messages (id, conversation_id, kind, sender_id, body) VALUES (910,900,'TEXT',4,'Source');`;
const CHAT_REPLY = "INSERT INTO chat_messages (id,conversation_id,kind,sender_id,body,reply_to_message_id) VALUES";
cases.push(
  ['CHAT-51', 'A tenant text message is stored', `${CHAT_MSG} (900,'TEXT',4,'Phòng em bị dột',NULL)`, 'ok'],
  ['CHAT-51', 'A staff image-only message is stored', `${CHAT_MSG} (900,'TEXT',2,NULL,'a1')`, 'ok'],
  ['CHAT-52', 'A reply requires an existing source', `${CHAT_CONV} ${CHAT_REPLY} (911,900,'TEXT',2,'Reply',910)`, 'chat_messages_reply_source_fkey'],
  ['CHAT-52', 'A reply cannot quote another conversation', `${CHAT_SOURCE} INSERT INTO chat_conversations (id,building_id,tenant_id,last_exchange_at,updated_at) VALUES (901,1,5,now(),now()); ${CHAT_REPLY} (911,901,'TEXT',2,'Reply',910)`, 'chat_messages_reply_source_fkey'],
  ['CHAT-52', 'A reply cannot quote itself', `${CHAT_CONV} ${CHAT_REPLY} (911,900,'TEXT',2,'Reply',911)`, 'chat_messages_reply_not_self'],
  ['CHAT-56', 'Purging a conversation removes its source and reply together', `${CHAT_SOURCE} ${CHAT_REPLY} (911,900,'TEXT',2,'Reply',910); DELETE FROM chat_conversations WHERE id=900; DO $$ BEGIN IF EXISTS (SELECT FROM chat_messages WHERE conversation_id=900) THEN RAISE EXCEPTION 'reply_purge_failed'; END IF; END $$`, 'ok'],
  ['CHAT-60', 'A system message is stored', `${CHAT_MSG} (900,'SYSTEM',NULL,'Đã chuyển từ trợ lý ảo',NULL)`, 'ok'],
  ['CHAT-51', 'A text message needs a body or an image', `${CHAT_MSG} (900,'TEXT',4,NULL,NULL)`, 'chat_messages_kind_shape'],
  ['CHAT-52', 'A blank body is refused', `${CHAT_MSG} (900,'TEXT',4,'   ',NULL)`, 'chat_messages_body_not_blank'],
  ['CHAT-52', 'A body over 2000 characters is refused', `${CHAT_MSG} (900,'TEXT',4,repeat('a',2001),NULL)`, 'value too long'],
  ['CHAT-51', 'A text message needs a sender', `${CHAT_MSG} (900,'TEXT',NULL,'x',NULL)`, 'chat_messages_kind_shape'],
  ['CHAT-60', 'A system message has no sender', `${CHAT_MSG} (900,'SYSTEM',2,'x',NULL)`, 'chat_messages_kind_shape'],
  ['CHAT-60', 'A system message has no image', `${CHAT_MSG} (900,'SYSTEM',NULL,'x','a1')`, 'chat_messages_kind_shape'],
  ['CHAT-55', 'One image asset is stored once', `${CHAT_MSG} (900,'TEXT',4,NULL,'a1'),(900,'TEXT',2,NULL,'a1')`, 'chat_messages_image_asset_id_key'],
  ['CHAT-50', 'One conversation per tenant and building', `${CHAT_CONV} INSERT INTO chat_conversations (building_id, tenant_id, last_exchange_at, updated_at) VALUES (1,4,now(),now())`, 'chat_conversations_tenant_id_building_id_key'],
  ['CHAT-50', 'Boss and building conversations can coexist', CHAT_CONV + BOSS_CHAT, 'ok'],
  ['CHAT-50', 'Handing the Boss thread to a previous building preserves both histories',
    CHAT_CONV + BOSS_CHAT + `UPDATE chat_conversations SET archived_at=now() WHERE id=900;
      UPDATE chat_conversations SET building_id=1 WHERE building_id IS NULL AND tenant_id=4;
      DO $$ BEGIN IF (SELECT count(*) FROM chat_conversations WHERE tenant_id=4 AND building_id=1) <> 2
      THEN RAISE EXCEPTION 'lost_handoff_history'; END IF; END $$`, 'ok'],
  ['CHAT-50', 'One private Boss conversation per account', BOSS_CHAT + BOSS_CHAT, 'chat_conversations_one_boss_thread'],
  ['CHAT-50', 'The same tenant may chat with another building', `${CHAT_CONV} INSERT INTO chat_conversations (building_id, tenant_id, last_exchange_at, updated_at) VALUES (2,4,now(),now())`, 'ok'],
  ['CHAT-56', 'Deleting a conversation deletes its messages', `${CHAT_MSG} (900,'TEXT',4,'x',NULL); DELETE FROM chat_conversations WHERE id=900; DO $$ BEGIN IF (SELECT count(*) FROM chat_messages) <> 0 OR (SELECT count(*) FROM users WHERE id=4) <> 1 THEN RAISE EXCEPTION 'chat_cascade_failed'; END IF; END $$`, 'ok'],
  ['CHAT-56', 'A building with a conversation cannot be deleted', `INSERT INTO chat_conversations (building_id, tenant_id, last_exchange_at, updated_at) VALUES (3,4,now(),now()); DELETE FROM buildings WHERE id=3`, 'chat_conversations_building_id_fkey'],
  ['CHAT-57', 'A chat notification is stored', `INSERT INTO notifications (user_id, kind, title, link) VALUES (4,'CHAT_MESSAGE','Tin nhắn mới','/thue?chat=900')`, 'ok'],
);

cases.push(
  ['BLD-02', 'Legacy building planning fields default to null', `DO $$ BEGIN IF EXISTS (SELECT 1 FROM buildings WHERE floor_count IS NOT NULL OR planned_room_count IS NOT NULL OR internal_note IS NOT NULL) THEN RAISE EXCEPTION 'unexpected planning values'; END IF; END $$`, 'ok'],
  ['BLD-02', 'One floor and zero planned rooms are valid', `UPDATE buildings SET floor_count=1, planned_room_count=0, internal_note='staff' WHERE id=1`, 'ok'],
  ['BLD-02', 'Floor count must be positive', `UPDATE buildings SET floor_count=0 WHERE id=1`, 'buildings_floor_count_positive'],
  ['BLD-02', 'Planned room count cannot be negative', `UPDATE buildings SET planned_room_count=-1 WHERE id=1`, 'buildings_planned_rooms_nonnegative'],
  ['ROOM-01', 'A room note can be set and cleared independently', `UPDATE rooms SET internal_note='staff room' WHERE id=1; UPDATE rooms SET internal_note=NULL WHERE id=1`, 'ok'],
);

// TEAM-02..18 (D-55): team group, bot threads, tasks.
const TEAM_GROUP = `INSERT INTO team_threads (id, kind, updated_at) VALUES (950,'GROUP',now());`;
const TEAM_MSG = `${TEAM_GROUP} INSERT INTO team_messages (thread_id, kind, sender_id, body, image_asset_id, payload, proposal_state) VALUES`;
const TASK = `INSERT INTO tasks (id, title, assignee_id, building_id, created_by_id, repeat, done_at, updated_at) VALUES`;
cases.push(
  ['TEAM-02', 'A manager text message in the group is stored', `${TEAM_MSG} (950,'TEXT',2,'Khách 203 hẹn 9h',NULL,NULL,NULL)`, 'ok'],
  ['TEAM-18', 'A photo-only message is stored', `${TEAM_MSG} (950,'TEXT',1,NULL,'t1',NULL,NULL)`, 'ok'],
  ['TEAM-07', 'A bot message with link ids is stored', `${TEAM_MSG} (950,'BOT',NULL,'Lịch hẹn mới',NULL,'{"viewingId":1}',NULL)`, 'ok'],
  ['TEAM-10', 'A pending task card is stored', `${TEAM_MSG} (950,'TASK_PROPOSAL',NULL,'Giao việc',NULL,'{"action":"CREATE"}','PENDING')`, 'ok'],
  ['TEAM-02', 'A second group is refused', TEAM_GROUP + `INSERT INTO team_threads (kind, updated_at) VALUES ('GROUP',now())`, 'team_threads_one_group'],
  ['TEAM-15', 'One bot thread per manager', `INSERT INTO team_threads (kind, user_id, updated_at) VALUES ('BOT_DM',2,now()),('BOT_DM',2,now())`, 'team_threads_one_bot_dm'],
  ['TEAM-15', 'Two managers each get a bot thread', `INSERT INTO team_threads (kind, user_id, updated_at) VALUES ('BOT_DM',2,now()),('BOT_DM',3,now())`, 'ok'],
  ['TEAM-02', 'The group has no user', `INSERT INTO team_threads (kind, user_id, updated_at) VALUES ('GROUP',2,now())`, 'team_threads_shape'],
  ['TEAM-15', 'A bot thread needs its user', `INSERT INTO team_threads (kind, updated_at) VALUES ('BOT_DM',now())`, 'team_threads_shape'],
  ['TEAM-20', 'An owner can keep notes in a private thread', `INSERT INTO team_threads (kind,user_id,updated_at,bot_memory,next_memory_id) VALUES ('BOT_DM',2,now(),'{"1":"Rio"}',2)`, 'ok'],
  ['TEAM-20', 'The group cannot store personal memory', TEAM_GROUP + `UPDATE team_threads SET bot_memory='{"1":"Rio"}' WHERE id=950`, 'team_threads_private_memory'],
  ['TEAM-20', 'The group cannot carry a private history cutoff', TEAM_GROUP + `UPDATE team_threads SET memory_after_id=1 WHERE id=950`, 'team_threads_private_memory'],
  ['TEAM-03', 'A text message needs a body or a photo', `${TEAM_MSG} (950,'TEXT',2,NULL,NULL,NULL,NULL)`, 'team_messages_kind_shape'],
  ['TEAM-03', 'A blank body is refused', `${TEAM_MSG} (950,'TEXT',2,'   ',NULL,NULL,NULL)`, 'team_messages_body_not_blank'],
  ['TEAM-03', 'A body over 2000 characters is refused', `${TEAM_MSG} (950,'TEXT',2,repeat('a',2001),NULL,NULL,NULL)`, 'value too long'],
  ['TEAM-02', 'A text message needs a sender', `${TEAM_MSG} (950,'TEXT',NULL,'x',NULL,NULL,NULL)`, 'team_messages_kind_shape'],
  ['TEAM-02', 'A text message has no card state', `${TEAM_MSG} (950,'TEXT',2,'x',NULL,'{}','PENDING')`, 'team_messages_kind_shape'],
  ['TEAM-02', 'A bot message has no sender', `${TEAM_MSG} (950,'BOT',2,'x',NULL,NULL,NULL)`, 'team_messages_kind_shape'],
  ['TEAM-02', 'A bot message has no photo', `${TEAM_MSG} (950,'BOT',NULL,'x','t1',NULL,NULL)`, 'team_messages_kind_shape'],
  ['TEAM-02', 'A bot message needs a body', `${TEAM_MSG} (950,'BOT',NULL,NULL,NULL,NULL,NULL)`, 'team_messages_kind_shape'],
  ['TEAM-10', 'A card needs a state', `${TEAM_MSG} (950,'TASK_PROPOSAL',NULL,'x',NULL,'{}',NULL)`, 'team_messages_kind_shape'],
  ['TEAM-10', 'A card needs a payload', `${TEAM_MSG} (950,'TASK_PROPOSAL',NULL,'x',NULL,NULL,'PENDING')`, 'team_messages_kind_shape'],
  ['TEAM-10', 'A card has no sender', `${TEAM_MSG} (950,'TASK_PROPOSAL',1,'x',NULL,'{}','PENDING')`, 'team_messages_kind_shape'],
  ['TEAM-18', 'A purge mark needs a photo', `${TEAM_MSG} (950,'TEXT',2,'x',NULL,NULL,NULL); UPDATE team_messages SET image_deleted_at=now()`, 'team_messages_image_deleted'],
  ['TEAM-18', 'A purged photo keeps its message', `${TEAM_MSG} (950,'TEXT',2,NULL,'t1',NULL,NULL); UPDATE team_messages SET image_deleted_at=now()`, 'ok'],
  ['TEAM-18', 'One photo asset is stored once', `${TEAM_MSG} (950,'TEXT',2,NULL,'t1',NULL,NULL),(950,'TEXT',3,NULL,'t1',NULL,NULL)`, 'team_messages_image_asset_id_key'],
  ['TEAM-05', 'One read mark per thread and user', `${TEAM_GROUP} INSERT INTO team_read_marks (thread_id, user_id, last_read_at) VALUES (950,2,now()),(950,2,now())`, 'team_read_marks_pkey'],
  ['TEAM-12', 'A one-time task is stored and ticked', `${TASK} (960,'Liên hệ khách',2,1,1,'NONE',now(),now())`, 'ok'],
  ['TEAM-12', 'A blank title is refused', `${TASK} (960,'  ',2,1,1,'NONE',NULL,now())`, 'tasks_title_not_blank'],
  ['TEAM-12', 'A title over 200 characters is refused', `${TASK} (960,repeat('a',201),2,1,1,'NONE',NULL,now())`, 'value too long'],
  ['TEAM-12', 'A daily task is never done once', `${TASK} (960,'Liên hệ khách',2,1,1,'DAILY',now(),now())`, 'tasks_daily_not_done_once'],
  ['TEAM-12', 'A daily task is ticked once per day', `${TASK} (960,'Liên hệ khách',2,1,1,'DAILY',NULL,now()); INSERT INTO task_completions (task_id, on_date) VALUES (960,'2026-12-08'),(960,'2026-12-08')`, 'task_completions_pkey'],
  ['TEAM-10', 'A card creates at most one task', `${TEAM_MSG} (950,'TASK_PROPOSAL',NULL,'x',NULL,'{}','CONFIRMED'); ${TASK} (960,'a',2,NULL,1,'NONE',NULL,now()),(961,'b',2,NULL,1,'NONE',NULL,now()); UPDATE tasks SET source_message_id=(SELECT id FROM team_messages LIMIT 1)`, 'tasks_source_message_id_key'],
  ['TEAM-13', 'A building with a task cannot be deleted', `${TASK} (960,'a',1,3,1,'NONE',NULL,now()); DELETE FROM buildings WHERE id=3`, 'tasks_building_id_fkey'],
  ['TEAM-13', 'A user with a task cannot be deleted', `${TASK} (960,'a',3,NULL,1,'NONE',NULL,now()); DELETE FROM users WHERE id=3`, 'tasks_assignee_id_fkey'],
  ['TEAM-19', 'One membership row per manager', `INSERT INTO team_group_members (user_id, updated_by_id, updated_at) VALUES (2,1,now()),(2,1,now())`, 'team_group_members_pkey'],
  ['TEAM-19', 'A member with a group row cannot be deleted', `INSERT INTO team_group_members (user_id, updated_by_id, updated_at) VALUES (3,1,now()); DELETE FROM users WHERE id=3`, 'team_group_members_user_id_fkey'],
);

// TEAM-23: sorted staff pairs, same-thread read cursors and five photos on one message.
const PAIRS = `INSERT INTO team_threads (id, kind, participant_low_id, participant_high_id, updated_at) VALUES`;
const DIRECT = `${PAIRS} (951,'STAFF_DM',2,3,now());`;
const DIRECT_PHOTO = `${DIRECT} INSERT INTO team_messages (id,thread_id,kind,sender_id,image_asset_id)
  VALUES (961,951,'TEXT',2,'first-photo');`;
const PHOTOS = `INSERT INTO team_message_photos (message_id,position,asset_id) VALUES`;
const MARK = `INSERT INTO team_read_marks (thread_id,user_id,last_read_at,last_read_message_id) VALUES`;
cases.push(
  ['TEAM-23', 'Both Boss-manager and manager-manager pairs can open', DIRECT + `${PAIRS} (952,'STAFF_DM',1,2,now())`, 'ok'],
  ['TEAM-23', 'A pair is unique', DIRECT + `${PAIRS} (952,'STAFF_DM',2,3,now())`, 'team_threads_staff_pair_key'],
  ['TEAM-23', 'A third account cannot inherit the history by replacing a participant', DIRECT_PHOTO +
    `UPDATE team_threads SET participant_low_id=1 WHERE id=951`, 'team_threads_direct_pair_immutable'],
  ['TEAM-23', 'A private gallery cannot become another account’s bot history', DIRECT_PHOTO + `${PHOTOS} (961,2,'dm-b');
    UPDATE team_threads SET kind='BOT_DM',user_id=1,participant_low_id=NULL,participant_high_id=NULL WHERE id=951`, 'team_threads_direct_pair_immutable'],
  ['TEAM-23', 'Group history cannot be repurposed as a private conversation', TEAM_GROUP +
    `UPDATE team_threads SET kind='STAFF_DM',participant_low_id=1,participant_high_id=2 WHERE id=950`, 'team_threads_direct_pair_immutable'],
  ['TEAM-23', 'A reversed pair is refused', `${PAIRS} (951,'STAFF_DM',3,2,now())`, 'team_threads_shape'],
  ['TEAM-23', 'A self conversation is refused', `${PAIRS} (951,'STAFF_DM',2,2,now())`, 'team_threads_shape'],
  ['TEAM-23', 'Both participant ids are required', `${PAIRS} (951,'STAFF_DM',NULL,2,now())`, 'team_threads_shape'],
  ['TEAM-23', 'The second participant is required', `${PAIRS} (951,'STAFF_DM',2,NULL,now())`, 'team_threads_shape'],
  ['TEAM-23', 'A DM cannot also belong to a bot owner', DIRECT + `UPDATE team_threads SET user_id=2 WHERE id=951`, 'team_threads_shape'],
  ['TEAM-23', 'A group cannot carry participant ids', `${PAIRS} (951,'GROUP',1,2,now())`, 'team_threads_shape'],
  ['TEAM-23', 'A bot thread cannot carry participant ids', `INSERT INTO team_threads (kind,user_id,participant_low_id,updated_at) VALUES ('BOT_DM',2,1,now())`, 'team_threads_shape'],
  ['TEAM-23', 'A missing participant is refused', `${PAIRS} (951,'STAFF_DM',2,3000,now())`, 'team_threads_participant_high_id_fkey'],
  ['TEAM-23', 'A participant with history cannot be deleted', DIRECT + `DELETE FROM users WHERE id=3`, 'team_threads_participant_high_id_fkey'],
  ['TEAM-20/23', 'Direct threads cannot carry bot memory', DIRECT + `UPDATE team_threads SET next_memory_id=2 WHERE id=951`, 'team_threads_private_memory'],
  ['TEAM-23', 'The Boss cannot be the sender in a pair of other managers', DIRECT +
    `INSERT INTO team_messages(thread_id,kind,sender_id,body) VALUES (951,'TEXT',1,'hello')`, 'team_messages_direct_sender'],
  ['TEAM-23', 'A bot cannot write in a staff pair', DIRECT +
    `INSERT INTO team_messages(thread_id,kind,body) VALUES (951,'BOT','hello')`, 'team_messages_direct_sender'],
  ['TEAM-23', 'Even a text-only private message cannot move into the group', DIRECT + TEAM_GROUP +
    `INSERT INTO team_messages(id,thread_id,kind,sender_id,body) VALUES (961,951,'TEXT',2,'hello');
    UPDATE team_messages SET thread_id=950 WHERE id=961`, 'team_messages_thread_immutable'],
  ['TEAM-05/23', 'An open tab can have no read cursor', DIRECT + `${MARK} (951,2,now(),NULL)`, 'ok'],
  ['TEAM-05/23', 'A cursor can point to a message of its thread', DIRECT_PHOTO + `${MARK} (951,3,now(),961)`, 'ok'],
  ['TEAM-05/23', 'A cursor cannot point to another thread', DIRECT_PHOTO + TEAM_GROUP + `${MARK} (950,2,now(),961)`, 'team_read_marks_thread_message_fkey'],
  ['TEAM-05/23', 'A cursor cannot point to a missing message', DIRECT + `${MARK} (951,3,now(),999)`, 'team_read_marks_thread_message_fkey'],
  ['TEAM-18/23', 'One DM may contain five ordered photos and no caption', DIRECT_PHOTO + `${PHOTOS}
    (961,2,'dm-b'),(961,3,'dm-c'),(961,4,'dm-d'),(961,5,'dm-e');
    DO $$ BEGIN IF (SELECT array_agg(asset_id::text ORDER BY position) FROM team_message_photos WHERE message_id=961)
      IS DISTINCT FROM ARRAY['first-photo','dm-b','dm-c','dm-d','dm-e'] THEN RAISE EXCEPTION 'wrong photo order'; END IF; END $$`, 'ok'],
  ['TEAM-18/23', 'Photo slot six is refused', DIRECT_PHOTO + `${PHOTOS} (961,6,'dm-f')`, 'team_message_photos_position'],
  ['TEAM-18/23', 'Photo slot zero is refused', DIRECT_PHOTO + `${PHOTOS} (961,0,'dm-zero')`, 'team_message_photos_position'],
  ['TEAM-18/23', 'A photo slot is unique within its message', DIRECT_PHOTO + `${PHOTOS} (961,2,'b'),(961,2,'c')`, 'team_message_photos_pkey'],
  ['TEAM-18/23', 'Slot one cannot be reused as an extra photo', DIRECT_PHOTO + `${PHOTOS} (961,2,'first-photo')`, 'team_message_photos_asset_id_key'],
  ['TEAM-18/23', 'An extra photo cannot become another message’s primary asset', DIRECT_PHOTO + `${PHOTOS} (961,2,'dm-b');
    INSERT INTO team_messages(thread_id,kind,sender_id,image_asset_id) VALUES (951,'TEXT',3,'dm-b')`, 'team_message_photos_asset_id_key'],
  ['TEAM-18/23', 'Extra photos require the primary photo', DIRECT + `INSERT INTO team_messages(id,thread_id,kind,sender_id,body)
    VALUES (961,951,'TEXT',2,'hello'); ${PHOTOS} (961,2,'dm-b')`, 'team_message_photos_direct'],
  ['TEAM-18/23', 'A GROUP message remains limited to one photo', TEAM_GROUP + `INSERT INTO team_messages(id,thread_id,kind,sender_id,image_asset_id)
    VALUES (961,950,'TEXT',2,'group-a'); ${PHOTOS} (961,2,'group-b')`, 'team_message_photos_direct'],
  ['TEAM-18/23', 'An extra photo needs an existing message', `${PHOTOS} (999,2,'dm-b')`, 'team_message_photos_message_id_fkey'],
  ['TEAM-18/23', 'A published photo keeps its asset reservation', DIRECT_PHOTO + `DELETE FROM team_message_photos WHERE message_id=961`, 'team_message_photos_immutable'],
  ['TEAM-18/23', 'The first slot cannot diverge from the legacy purge state', DIRECT_PHOTO + `UPDATE team_message_photos SET deleted_at=now() WHERE message_id=961 AND position=1`, 'team_message_photos_primary'],
  ['TEAM-18/23', 'A purged extra asset cannot be reused in the group', DIRECT_PHOTO + TEAM_GROUP + `${PHOTOS} (961,2,'dm-b');
    UPDATE team_message_photos SET deleted_at=now() WHERE message_id=961 AND position=2;
    INSERT INTO team_messages(thread_id,kind,sender_id,image_asset_id) VALUES (950,'TEXT',2,'dm-b')`, 'team_message_photos_asset_id_key'],
  ['DB-03/TEAM-23', 'A parent cascade removes its photos and read marks together', DIRECT_PHOTO + `${PHOTOS} (961,2,'dm-b');
    ${MARK} (951,3,now(),961); DELETE FROM team_threads WHERE id=951;
    DO $$ BEGIN IF EXISTS (SELECT 1 FROM team_message_photos WHERE message_id=961) OR EXISTS (SELECT 1 FROM team_read_marks WHERE thread_id=951)
      THEN RAISE EXCEPTION 'cascade left children'; END IF; END $$`, 'ok'],
);

let failed = 0;
const rows = [];
for (const [group, name, sql, expect] of cases) {
  let got = 'ok';
  await db.exec('BEGIN');
  try { await db.exec(sql); } catch (e) { got = e.message; }
  await db.exec('ROLLBACK');
  const pass = expect === 'ok' ? got === 'ok' : got.includes(expect);
  if (!pass) failed++;
  rows.push({ group, name, expect, pass, got: got === 'ok' ? 'ok' : got.slice(0, 140) });
}
for (const r of rows) console.log(`${r.pass ? 'PASS' : 'FAIL'} | ${r.group} | ${r.name} | mong đợi: ${r.expect}${r.pass ? '' : ` | thực tế: ${r.got}`}`);
console.log(`\n${rows.length - failed}/${rows.length} tình huống đúng như mong đợi`);
await db.close();
process.exit(failed ? 1 : 0);
