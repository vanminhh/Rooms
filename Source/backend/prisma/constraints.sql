-- Ràng buộc bổ sung chạy sau schema.sql (đặt vào cùng file migration đầu tiên).
-- Prisma không khai báo được: partial unique index, CHECK, trigger.

-- ── Tài khoản ──
CREATE UNIQUE INDEX users_one_boss ON users (role) WHERE role = 'BOSS';
ALTER TABLE users ADD CONSTRAINT users_phone_vn CHECK (phone ~ '^0[0-9]{9}$');
ALTER TABLE users ADD CONSTRAINT users_contact_phone_vn CHECK (contact_phone IS NULL OR contact_phone ~ '^0[0-9]{9}$');
ALTER TABLE users ADD CONSTRAINT users_locale CHECK (locale IN ('vi', 'en')); -- AUTH-15 (EX-1)
-- Google sign-in (D-50): the link is a pair, and staff never hold one (AUTH-17, AUTH-20)
ALTER TABLE users ADD CONSTRAINT users_google_pair CHECK ((google_sub IS NULL) = (google_email IS NULL));
ALTER TABLE users ADD CONSTRAINT users_google_sub_not_staff CHECK (google_sub IS NULL OR role IN ('GUEST', 'TENANT'));
-- ACC-14: safety net only; the BE checks "not after today" in Asia/Ho_Chi_Minh. CURRENT_DATE is the server's (UTC) day, so +1.
ALTER TABLE users ADD CONSTRAINT users_dob_range CHECK (date_of_birth IS NULL OR (date_of_birth >= DATE '1900-01-01' AND date_of_birth <= CURRENT_DATE + 1));

-- Mã xác minh email (AUTH-13, EX-1): email chữ thường, tối đa 5 lượt sai, mỗi email chỉ một mã chưa dùng
ALTER TABLE email_otps ADD CONSTRAINT email_otps_email_format CHECK (email = lower(email) AND email LIKE '%_@_%._%' AND length(email) <= 255);
ALTER TABLE email_otps ADD CONSTRAINT email_otps_tries CHECK (tries BETWEEN 0 AND 5);
CREATE UNIQUE INDEX email_otps_one_active ON email_otps (email) WHERE used_at IS NULL;

-- ── Tòa, phòng ──
ALTER TABLE buildings ADD CONSTRAINT buildings_code_format CHECK (code ~ '^[A-Z0-9]{2,6}$');
ALTER TABLE buildings ADD CONSTRAINT buildings_due_days CHECK (due_days BETWEEN 1 AND 31);
ALTER TABLE buildings ADD CONSTRAINT buildings_floor_count_positive CHECK (floor_count > 0);
ALTER TABLE buildings ADD CONSTRAINT buildings_planned_rooms_nonnegative CHECK (planned_room_count >= 0);
ALTER TABLE rooms ADD CONSTRAINT rooms_price_positive CHECK (price IS NULL OR price > 0);
ALTER TABLE rooms ADD CONSTRAINT rooms_area_positive CHECK (area_m2 > 0);
ALTER TABLE rooms ADD CONSTRAINT rooms_max_occupants CHECK (max_occupants >= 1);

-- Quản lý của tòa phải là tài khoản MANAGER đang hoạt động, mỗi quản lý tối đa 2 tòa
CREATE FUNCTION check_building_manager() RETURNS trigger AS $$
DECLARE
  r "Role";
  n int;
BEGIN
  IF NEW.manager_id IS NULL THEN RETURN NEW; END IF;
  -- khóa dòng quản lý để hai lệnh gán song song không cùng lọt qua
  SELECT role INTO r FROM users WHERE id = NEW.manager_id AND is_active FOR UPDATE;
  IF r IS DISTINCT FROM 'MANAGER' THEN
    RAISE EXCEPTION 'BUILDING_MANAGER_ROLE: manager_id phải là tài khoản MANAGER đang hoạt động';
  END IF;
  SELECT count(*) INTO n FROM buildings WHERE manager_id = NEW.manager_id AND id <> NEW.id;
  IF n >= 2 THEN
    RAISE EXCEPTION 'MANAGER_MAX_2_BUILDINGS: một quản lý tối đa 2 tòa';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER buildings_manager_check BEFORE INSERT OR UPDATE OF manager_id ON buildings
  FOR EACH ROW EXECUTE FUNCTION check_building_manager();

-- ── Giá ──
ALTER TABLE room_prices ADD CONSTRAINT room_prices_positive CHECK (price > 0);
CREATE UNIQUE INDEX room_prices_one_pending ON room_prices (room_id) WHERE status = 'PENDING';

ALTER TABLE rate_plans ADD CONSTRAINT rate_plans_service_iff CHECK ((kind = 'SERVICE') = (service_id IS NOT NULL));
CREATE UNIQUE INDEX rate_plans_one_pending ON rate_plans (building_id, kind, COALESCE(service_id, 0)) WHERE status = 'PENDING';
CREATE UNIQUE INDEX rate_plans_one_per_day ON rate_plans (building_id, kind, COALESCE(service_id, 0), effective_from) WHERE status = 'APPROVED';
ALTER TABLE rate_tiers ADD CONSTRAINT rate_tiers_values CHECK (tier_no >= 1 AND unit_price >= 0 AND (up_to IS NULL OR up_to > 0));

-- ── Khách, hợp đồng ──
ALTER TABLE viewings ADD CONSTRAINT viewings_phone_vn CHECK (guest_phone ~ '^0[0-9]{9}$');
-- VIEW-06 / D-39: calls are recorded only on viewings cancelled by a HOLD creation.
ALTER TABLE viewings
  ADD CONSTRAINT viewings_called_pair CHECK ((called_by_id IS NULL) = (called_at IS NULL)),
  ADD CONSTRAINT viewings_deposit_cancellation_status
    CHECK (deposit_cancelled_by_contract_id IS NULL OR status = 'CANCELLED'),
  ADD CONSTRAINT viewings_called_requires_deposit_cancellation
    CHECK (called_at IS NULL OR deposit_cancelled_by_contract_id IS NOT NULL);

ALTER TABLE contracts ADD CONSTRAINT contracts_term_min_3 CHECK (term_months >= 3);
ALTER TABLE contracts ADD CONSTRAINT contracts_dates CHECK (end_date > start_date);
ALTER TABLE contracts ADD CONSTRAINT contracts_money CHECK (rent > 0 AND deposit >= 0);
ALTER TABLE contracts ADD CONSTRAINT contracts_active_ready CHECK (status <> 'ACTIVE' OR (signed_at IS NOT NULL AND moved_in_at IS NOT NULL));
ALTER TABLE contracts ADD CONSTRAINT contracts_not_self_renewal CHECK (previous_contract_id IS DISTINCT FROM id);
ALTER TABLE contracts ADD CONSTRAINT contracts_signed_scan_asset_id_nonblank
  CHECK (signed_scan_asset_id IS NULL OR signed_scan_asset_id ~ '[^[:space:]]');
-- D-45 (1): Gia hạn HOLD có thể chờ cùng hợp đồng ACTIVE của phòng.
CREATE UNIQUE INDEX contracts_one_open_per_room ON contracts (room_id)
  WHERE status = 'ACTIVE' OR (status = 'HOLD' AND previous_contract_id IS NULL);

-- Người ký hợp đồng phải là tài khoản TENANT
CREATE FUNCTION check_contract_tenant() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.tenant_id AND role = 'TENANT') THEN
    RAISE EXCEPTION 'CONTRACT_TENANT_ROLE: tenant_id phải là tài khoản TENANT';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER contracts_tenant_check BEFORE INSERT OR UPDATE OF tenant_id ON contracts
  FOR EACH ROW EXECUTE FUNCTION check_contract_tenant();

CREATE UNIQUE INDEX occupants_one_signer ON occupants (contract_id) WHERE is_signer;
ALTER TABLE occupants ADD CONSTRAINT occupants_dates CHECK (move_out_date IS NULL OR move_out_date >= move_in_date);
ALTER TABLE occupants ADD CONSTRAINT occupants_id_front_asset_id_nonblank
  CHECK (id_front_asset_id IS NULL OR id_front_asset_id ~ '[^[:space:]]');
ALTER TABLE occupants ADD CONSTRAINT occupants_id_back_asset_id_nonblank
  CHECK (id_back_asset_id IS NULL OR id_back_asset_id ~ '[^[:space:]]');

CREATE UNIQUE INDEX vehicles_plate_active ON vehicles (plate) WHERE is_active;
ALTER TABLE vehicles ADD CONSTRAINT vehicles_removed CHECK (is_active OR removed_at IS NOT NULL);

-- ── Điện nước, hóa đơn ──
ALTER TABLE meter_readings ADD CONSTRAINT meter_readings_values CHECK (value >= 0 AND (NOT is_meter_replaced OR old_meter_final IS NOT NULL));
ALTER TABLE meter_readings ADD CONSTRAINT meter_readings_opening_contract CHECK (NOT is_opening OR contract_id IS NOT NULL);
CREATE UNIQUE INDEX meter_readings_contract_opening_key ON meter_readings (contract_id, kind) WHERE is_opening;
CREATE UNIQUE INDEX meter_readings_contract_daily_key ON meter_readings (room_id, contract_id, kind, read_on) WHERE NOT is_opening AND contract_id IS NOT NULL;
CREATE UNIQUE INDEX meter_readings_room_daily_unassigned_key ON meter_readings (room_id, kind, read_on) WHERE NOT is_opening AND contract_id IS NULL;

ALTER TABLE invoices ADD CONSTRAINT invoices_total CHECK (total >= 0);
ALTER TABLE invoices ADD CONSTRAINT invoices_issued_dates CHECK (
  status IN ('DRAFT', 'CANCELLED') OR (
    issue_date IS NOT NULL AND due_date IS NOT NULL AND (
      due_date >= issue_date OR (
        type = 'MONTHLY' AND period_end IS NOT NULL
        AND due_date = (date_trunc('month', period_end::timestamp) + interval '2 months' - interval '1 day')::date
      )
    )
  )
);
ALTER TABLE invoices ADD CONSTRAINT invoices_monthly_period CHECK (type <> 'MONTHLY' OR (period_no >= 1 AND period_start IS NOT NULL AND period_end IS NOT NULL AND period_end >= period_start));
ALTER TABLE invoices ADD CONSTRAINT invoices_settled_link CHECK ((status = 'SETTLED') = (settlement_id IS NOT NULL));
ALTER TABLE invoices ADD CONSTRAINT invoices_cancel_reason CHECK (status <> 'CANCELLED' OR cancel_reason IS NOT NULL);
-- Mỗi hợp đồng: 1 hóa đơn cọc, 1 hóa đơn mỗi kỳ, 1 hóa đơn cuối (không tính hóa đơn đã hủy)
CREATE UNIQUE INDEX invoices_one_per_period ON invoices (contract_id, type, period_no) WHERE status <> 'CANCELLED';

ALTER TABLE invoice_lines ADD CONSTRAINT invoice_lines_amount CHECK (amount = quantity * unit_price);
ALTER TABLE invoice_lines ADD CONSTRAINT invoice_lines_sign CHECK (quantity >= 0 AND (kind = 'DEPOSIT_OFFSET' OR unit_price >= 0));

ALTER TABLE bank_transactions ADD CONSTRAINT bank_tx_amount CHECK (amount > 0);
ALTER TABLE bank_transactions ADD CONSTRAINT bank_tx_invoice_link CHECK ((status IN ('MATCHED', 'ASSIGNED')) = (invoice_id IS NOT NULL));

ALTER TABLE payments ADD CONSTRAINT payments_amount CHECK (amount > 0);
ALTER TABLE payments ADD CONSTRAINT payments_source CHECK (
  (source = 'WEBHOOK'  AND bank_transaction_id IS NOT NULL AND recorded_by_id IS NULL AND method = 'BANK_TRANSFER') OR
  (source = 'ASSIGNED' AND bank_transaction_id IS NOT NULL AND recorded_by_id IS NOT NULL AND method = 'BANK_TRANSFER') OR
  (source = 'MANUAL'   AND bank_transaction_id IS NULL AND recorded_by_id IS NOT NULL)
);

-- Thanh toán phải đúng tổng hóa đơn và hóa đơn phải đang chờ trả
CREATE FUNCTION check_payment_invoice() RETURNS trigger AS $$
DECLARE
  inv record;
BEGIN
  SELECT total, status INTO inv FROM invoices WHERE id = NEW.invoice_id FOR UPDATE;
  IF inv.status <> 'UNPAID' THEN
    RAISE EXCEPTION 'INVOICE_NOT_UNPAID: hóa đơn % đang ở trạng thái %', NEW.invoice_id, inv.status;
  END IF;
  IF NEW.amount <> inv.total THEN
    RAISE EXCEPTION 'PAYMENT_AMOUNT_MISMATCH: trả % nhưng hóa đơn là %', NEW.amount, inv.total;
  END IF;
  UPDATE invoices SET status = 'PAID', updated_at = now() WHERE id = NEW.invoice_id;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER payments_invoice_check BEFORE INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION check_payment_invoice();

ALTER TABLE settlements ADD CONSTRAINT settlements_parts CHECK (deposit >= 0 AND last_period_amount >= 0 AND remaining_rent >= 0 AND previous_debt >= 0 AND damages >= 0 AND deposit_forfeit >= 0);
ALTER TABLE settlements ADD CONSTRAINT settlements_net CHECK (net = deposit - last_period_amount - remaining_rent - previous_debt - damages - deposit_forfeit);
ALTER TABLE settlements ADD CONSTRAINT settlements_final_invoice CHECK ((net < 0) = (final_invoice_id IS NOT NULL));
ALTER TABLE settlements ADD CONSTRAINT settlements_refund CHECK (refund_paid_at IS NULL OR net > 0);

-- ── Yêu cầu, thông báo ──
ALTER TABLE requests ADD CONSTRAINT requests_status_by_type CHECK (
  (type = 'INCIDENT' AND status IN ('PENDING', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'CANCELLED')) OR
  (type IN ('MOVE_OUT', 'RENEW', 'OCCUPANT_CHANGE', 'VEHICLE_CHANGE') AND status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')) OR
  (type = 'PAYMENT_ISSUE' AND status IN ('PENDING', 'ESCALATED', 'RESOLVED', 'REJECTED', 'CANCELLED'))
);
ALTER TABLE requests ADD CONSTRAINT requests_cost CHECK (cost IS NULL OR (cost >= 0 AND type = 'INCIDENT'));
ALTER TABLE requests
  ADD CONSTRAINT requests_review_rating CHECK (
    review_rating IS NULL OR (review_rating BETWEEN 1 AND 5 AND type = 'INCIDENT')
  ),
  ADD CONSTRAINT requests_review_hide_pair CHECK (
    (review_hidden_reason IS NULL) = (review_hidden_at IS NULL)
  ),
  ADD CONSTRAINT requests_review_hide_requires_rating CHECK (
    review_hidden_at IS NULL OR review_rating IS NOT NULL
  );
CREATE UNIQUE INDEX requests_one_pending_moveout_renew ON requests (contract_id) WHERE type IN ('MOVE_OUT', 'RENEW') AND status = 'PENDING';

ALTER TABLE announcements ADD CONSTRAINT announcements_room_needs_building CHECK (room_id IS NULL OR building_id IS NOT NULL);
CREATE UNIQUE INDEX notifications_once_per_announcement ON notifications (announcement_id, user_id) WHERE announcement_id IS NOT NULL;

-- VIEW-08: preserve legacy slots and require one usable time representation.
ALTER TABLE viewings ADD CONSTRAINT viewings_time_present
  CHECK (visit_at IS NOT NULL OR (visit_date IS NOT NULL AND time_slot IS NOT NULL));

-- VIEW-02a: one open viewing per account/room; legacy and manual rows have no owner.
-- VIEW-16 capacity and cross-building conflicts are checked under backend transaction locks.
CREATE UNIQUE INDEX viewings_one_open_per_user_room ON viewings (user_id, room_id)
  WHERE user_id IS NOT NULL AND status IN ('NEW', 'CONFIRMED');
ALTER TABLE invoices ADD CONSTRAINT invoices_archive_pair CHECK ((archived_at IS NULL) = (archived_by_id IS NULL));

-- SVC-02/04: verified service callback requests, separate from tenant incidents.
ALTER TABLE service_inquiries
  ADD CONSTRAINT service_inquiries_phone CHECK (phone ~ '^0[0-9]{9}$'),
  ADD CONSTRAINT service_inquiries_service CHECK (service_key IN ('cleaning', 'drains', 'curtains', 'mattress', 'furniture')),
  ADD CONSTRAINT service_inquiries_content CHECK (length(btrim(customer_name)) > 0 AND length(btrim(room_label)) > 0 AND length(btrim(note)) > 0),
  ADD CONSTRAINT service_inquiries_progress CHECK (
    (status = 'NEW' AND contacted_at IS NULL AND completed_at IS NULL)
    OR (status = 'CONTACTED' AND contacted_at IS NOT NULL AND completed_at IS NULL)
    OR (status = 'DONE' AND contacted_at IS NOT NULL AND completed_at IS NOT NULL AND completed_at >= contacted_at)
  );

-- CHAT-51 (D-53): a TEXT message has a sender and a body or image; a SYSTEM message has neither sender nor image.
ALTER TABLE chat_messages
  ADD CONSTRAINT chat_messages_body_not_blank CHECK (body IS NULL OR length(btrim(body)) > 0),
  ADD CONSTRAINT chat_messages_kind_shape CHECK (
    (kind = 'TEXT' AND sender_id IS NOT NULL AND (body IS NOT NULL OR image_asset_id IS NOT NULL))
    OR (kind = 'SYSTEM' AND sender_id IS NULL AND image_asset_id IS NULL AND body IS NOT NULL)
  );
-- CHAT-50: preserve older threads when a Boss conversation takes over at the same building.
CREATE UNIQUE INDEX IF NOT EXISTS "chat_conversations_tenant_id_building_id_key"
  ON "chat_conversations" ("tenant_id", "building_id") WHERE "archived_at" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "chat_conversations_one_boss_thread"
  ON "chat_conversations" ("tenant_id") WHERE "building_id" IS NULL;

-- TEAM-02 (D-55): one GROUP for the chain; one BOT_DM per manager; a BOT_DM always names its user.
CREATE UNIQUE INDEX IF NOT EXISTS "team_threads_one_group" ON "team_threads" ("kind") WHERE "kind" = 'GROUP';
CREATE UNIQUE INDEX IF NOT EXISTS "team_threads_one_bot_dm" ON "team_threads" ("user_id") WHERE "kind" = 'BOT_DM';
ALTER TABLE team_threads ADD CONSTRAINT team_threads_shape CHECK (
  (kind = 'GROUP' AND user_id IS NULL) OR (kind = 'BOT_DM' AND user_id IS NOT NULL));
ALTER TABLE team_threads ADD CONSTRAINT team_threads_private_memory CHECK (
  jsonb_typeof(bot_memory) = 'object' AND next_memory_id >= 1 AND memory_after_id >= 0 AND
  (kind = 'BOT_DM' OR (bot_memory = '{}'::jsonb AND next_memory_id = 1 AND memory_after_id = 0)));
-- TEAM-02/18: a TEXT message has a sender and a body or image; BOT and TASK_PROPOSAL have no sender and no image;
-- only a TASK_PROPOSAL has a state, and it always has a payload.
ALTER TABLE team_messages
  ADD CONSTRAINT team_messages_body_not_blank CHECK (body IS NULL OR length(btrim(body)) > 0),
  ADD CONSTRAINT team_messages_image_deleted CHECK (image_deleted_at IS NULL OR image_asset_id IS NOT NULL),
  ADD CONSTRAINT team_messages_kind_shape CHECK (
    (kind = 'TEXT' AND sender_id IS NOT NULL AND proposal_state IS NULL
       AND (body IS NOT NULL OR image_asset_id IS NOT NULL))
    OR (kind = 'BOT' AND sender_id IS NULL AND image_asset_id IS NULL
       AND proposal_state IS NULL AND body IS NOT NULL)
    OR (kind = 'TASK_PROPOSAL' AND sender_id IS NULL AND image_asset_id IS NULL
       AND proposal_state IS NOT NULL AND payload IS NOT NULL)
  );
-- TEAM-12: a title is not blank; a DAILY task is ticked per day in task_completions, never by done_at.
ALTER TABLE tasks
  ADD CONSTRAINT tasks_title_not_blank CHECK (length(btrim(title)) > 0),
  ADD CONSTRAINT tasks_daily_not_done_once CHECK (repeat <> 'DAILY' OR done_at IS NULL);

-- Public inquiry intake (DB-07).
ALTER TABLE "public_inquiries"
  ADD CONSTRAINT "public_inquiries_name" CHECK (length(btrim(customer_name)) > 0),
  ADD CONSTRAINT "public_inquiries_phone" CHECK (phone ~ '^0[0-9]{9}$'),
  ADD CONSTRAINT "public_inquiries_progress" CHECK ((status = 'HANDLED') = (handled_at IS NOT NULL));
