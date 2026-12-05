-- Phase 4: payments (append-only), allocations, Rentomojo inventory.
CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  flat_id TEXT NOT NULL REFERENCES flats(id),
  from_member_id TEXT NOT NULL REFERENCES members(id),
  to_member_id TEXT NOT NULL REFERENCES members(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  paid_on TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('UPI','CASH','BANK_TRANSFER','CARD','OTHER')),
  reference TEXT,
  notes TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('PAYMENT','REVERSAL')),
  reverses_payment_id TEXT UNIQUE REFERENCES payments(id),
  status TEXT NOT NULL CHECK (status IN ('PENDING_VERIFICATION','VERIFIED','REJECTED')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  verified_by TEXT REFERENCES members(id),
  verified_at TEXT,
  CHECK (from_member_id != to_member_id),
  CHECK (kind = 'PAYMENT' OR reverses_payment_id IS NOT NULL)
);
CREATE INDEX idx_payments_flat ON payments(flat_id, paid_on);
CREATE INDEX idx_payments_from ON payments(from_member_id);
-- Financial facts never change; only the verification decision may be recorded, once.
CREATE TRIGGER payments_no_delete BEFORE DELETE ON payments BEGIN SELECT RAISE(ABORT, 'payments are append-only'); END;
CREATE TRIGGER payments_immutable BEFORE UPDATE ON payments
WHEN NEW.amount_paise != OLD.amount_paise OR NEW.from_member_id != OLD.from_member_id OR NEW.to_member_id != OLD.to_member_id
  OR NEW.paid_on != OLD.paid_on OR NEW.kind != OLD.kind OR NEW.idempotency_key != OLD.idempotency_key
  OR NEW.method != OLD.method OR NEW.reference IS NOT OLD.reference OR NEW.notes IS NOT OLD.notes
  OR OLD.status != 'PENDING_VERIFICATION'
BEGIN SELECT RAISE(ABORT, 'payments are append-only'); END;

CREATE TABLE payment_allocations (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES payments(id),
  expense_share_id TEXT NOT NULL REFERENCES expense_shares(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_alloc_payment ON payment_allocations(payment_id);
CREATE INDEX idx_alloc_share ON payment_allocations(expense_share_id);

CREATE TABLE rentomojo_items (
  id TEXT PRIMARY KEY,
  flat_id TEXT NOT NULL REFERENCES flats(id),
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('FURNITURE','APPLIANCE','ELECTRONICS','OTHER')),
  icon TEXT NOT NULL,
  description TEXT,
  deposit_paise INTEGER NOT NULL DEFAULT 0 CHECK (deposit_paise >= 0),
  start_date TEXT NOT NULL,
  end_date TEXT,
  order_ref TEXT,
  room_id TEXT REFERENCES rooms(id),
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX idx_rmj_flat ON rentomojo_items(flat_id);

CREATE TABLE rentomojo_price_history (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES rentomojo_items(id),
  monthly_rent_paise INTEGER NOT NULL CHECK (monthly_rent_paise >= 0),
  effective_from TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  UNIQUE (item_id, effective_from)
);

CREATE TABLE rentomojo_item_members (
  item_id TEXT NOT NULL REFERENCES rentomojo_items(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  PRIMARY KEY (item_id, member_id)
);

CREATE TABLE rentomojo_charge_lines (
  id TEXT PRIMARY KEY,
  expense_id TEXT NOT NULL REFERENCES expenses(id),
  item_id TEXT NOT NULL REFERENCES rentomojo_items(id),
  days_charged INTEGER NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  UNIQUE (expense_id, item_id)
);
