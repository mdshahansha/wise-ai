-- Phase 3: groups for trips, movies and dinners. Their money lives only in these tables, so no flat
-- balance, total, report, export or assistant answer can ever include it.
CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  flat_id TEXT NOT NULL REFERENCES flats(id),
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('TRIP','MOVIE','DINNER','OTHER')),
  /** Manages the group. Moves to the longest-standing member if they leave the flat. */
  owner_member_id TEXT NOT NULL REFERENCES members(id),
  status TEXT NOT NULL CHECK (status IN ('OPEN','CLOSED')) DEFAULT 'OPEN',
  created_by TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  closed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_groups_flat ON groups(flat_id);

CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  joined_at TEXT NOT NULL,
  PRIMARY KEY (group_id, member_id)
);
CREATE INDEX idx_group_members_member ON group_members(member_id);

CREATE TABLE group_expenses (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id),
  category TEXT NOT NULL CHECK (category IN ('FOOD','TRAVEL','STAY','TICKETS','SHOPPING','OTHER')),
  title TEXT NOT NULL,
  notes TEXT,
  total_paise INTEGER NOT NULL CHECK (total_paise > 0),
  expense_date TEXT NOT NULL,
  allocation_method TEXT NOT NULL,
  allocation_input TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('CONFIRMED','VOID')),
  idempotency_key TEXT UNIQUE,
  created_by TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_group_expenses_group ON group_expenses(group_id, expense_date);

CREATE TABLE group_expense_shares (
  expense_id TEXT NOT NULL REFERENCES group_expenses(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  share_paise INTEGER NOT NULL CHECK (share_paise >= 0),
  PRIMARY KEY (expense_id, member_id)
);
CREATE TABLE group_expense_payers (
  expense_id TEXT NOT NULL REFERENCES group_expenses(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  paid_paise INTEGER NOT NULL CHECK (paid_paise > 0),
  PRIMARY KEY (expense_id, member_id)
);

CREATE TABLE group_payments (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id),
  from_member_id TEXT NOT NULL REFERENCES members(id),
  to_member_id TEXT NOT NULL REFERENCES members(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  paid_on TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('UPI','CASH','BANK_TRANSFER','CARD','OTHER')),
  reference TEXT,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING_VERIFICATION','VERIFIED','REJECTED')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  verified_by TEXT REFERENCES members(id),
  verified_at TEXT,
  CHECK (from_member_id != to_member_id)
);
CREATE INDEX idx_group_payments_group ON group_payments(group_id, paid_on);
CREATE TRIGGER group_payments_no_delete BEFORE DELETE ON group_payments BEGIN SELECT RAISE(ABORT, 'payments are append-only'); END;
CREATE TRIGGER group_payments_immutable BEFORE UPDATE ON group_payments
WHEN NEW.amount_paise != OLD.amount_paise OR NEW.from_member_id != OLD.from_member_id OR NEW.to_member_id != OLD.to_member_id
  OR NEW.paid_on != OLD.paid_on OR NEW.group_id != OLD.group_id OR NEW.idempotency_key != OLD.idempotency_key
  OR NEW.method != OLD.method OR NEW.reference IS NOT OLD.reference OR NEW.notes IS NOT OLD.notes OR OLD.status != 'PENDING_VERIFICATION'
BEGIN SELECT RAISE(ABORT, 'payments are append-only'); END;

/** What happened in a group. Only its members can read it; it is not in the flat's activity log. */
CREATE TABLE group_activity (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id),
  actor_member_id TEXT REFERENCES members(id),
  action TEXT NOT NULL,
  entity_id TEXT,
  detail TEXT,
  at TEXT NOT NULL
);
CREATE INDEX idx_group_activity ON group_activity(group_id, at);
CREATE TRIGGER group_activity_no_update BEFORE UPDATE ON group_activity BEGIN SELECT RAISE(ABORT, 'activity is append-only'); END;
CREATE TRIGGER group_activity_no_delete BEFORE DELETE ON group_activity BEGIN SELECT RAISE(ABORT, 'activity is append-only'); END;

-- Notifications can now be about a group payment as well as a flat payment.
CREATE TABLE notifications_v2 (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  kind TEXT NOT NULL CHECK (kind IN ('PAYMENT_REQUEST','PAYMENT_APPROVED','PAYMENT_REJECTED')),
  payment_id TEXT REFERENCES payments(id),
  group_payment_id TEXT REFERENCES group_payments(id),
  created_at TEXT NOT NULL,
  read_at TEXT,
  CHECK ((payment_id IS NULL) != (group_payment_id IS NULL)),
  UNIQUE (member_id, kind, payment_id),
  UNIQUE (member_id, kind, group_payment_id)
);
INSERT INTO notifications_v2 (id, member_id, kind, payment_id, created_at, read_at) SELECT id, member_id, kind, payment_id, created_at, read_at FROM notifications;
DROP TABLE notifications;
ALTER TABLE notifications_v2 RENAME TO notifications;
CREATE INDEX idx_notifications_member ON notifications(member_id, created_at);
