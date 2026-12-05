-- FlatMate schema v1 (Phase 3). Money columns are INTEGER paise.
CREATE TABLE flats (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE members (
  id TEXT PRIMARY KEY,
  flat_id TEXT NOT NULL REFERENCES flats(id),
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN','MEMBER')),
  avatar_path TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (flat_id, display_name)
);

CREATE TABLE user_credentials (
  member_id TEXT PRIMARY KEY REFERENCES members(id),
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  name TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_devices_member ON devices(member_id);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  device_id TEXT NOT NULL REFERENCES devices(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  flat_id TEXT NOT NULL REFERENCES flats(id),
  name TEXT NOT NULL,
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE UNIQUE INDEX uq_rooms_name ON rooms(flat_id, name) WHERE deleted_at IS NULL;

CREATE TABLE rent_schedules (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  monthly_rent_paise INTEGER NOT NULL CHECK (monthly_rent_paise >= 0),
  effective_from TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL,
  UNIQUE (room_id, effective_from)
);

CREATE TABLE room_assignments (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  start_date TEXT NOT NULL,
  end_date TEXT,
  share_type TEXT NOT NULL CHECK (share_type IN ('EQUAL','FIXED')),
  fixed_share_paise INTEGER CHECK (fixed_share_paise IS NULL OR fixed_share_paise >= 0),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_date IS NULL OR end_date >= start_date),
  CHECK (share_type = 'EQUAL' OR fixed_share_paise IS NOT NULL)
);
CREATE INDEX idx_assign_member ON room_assignments(member_id, start_date);
CREATE INDEX idx_assign_room ON room_assignments(room_id, start_date);

CREATE TABLE accounting_periods (
  id TEXT PRIMARY KEY,
  flat_id TEXT NOT NULL REFERENCES flats(id),
  year_month TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('OPEN','CLOSED')) DEFAULT 'OPEN',
  closed_at TEXT,
  UNIQUE (flat_id, year_month)
);

CREATE TABLE expense_categories (
  id TEXT PRIMARY KEY,
  flat_id TEXT NOT NULL REFERENCES flats(id),
  name TEXT NOT NULL,
  icon TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('RENT','BILL','RENTOMOJO','EXTRA')),
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (flat_id, name)
);

CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  period_id TEXT NOT NULL REFERENCES accounting_periods(id),
  category_id TEXT NOT NULL REFERENCES expense_categories(id),
  source TEXT NOT NULL CHECK (source IN ('RENT','SHARED','RENTOMOJO','EXTRA')),
  title TEXT NOT NULL,
  description TEXT,
  notes TEXT,
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  expense_date TEXT NOT NULL,
  billing_from TEXT,
  billing_to TEXT,
  due_date TEXT,
  allocation_method TEXT NOT NULL CHECK (allocation_method IN ('EQUAL','CUSTOM','PERCENT','WEIGHTED','ROOM')),
  allocation_input TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','CONFIRMED','VOID')),
  generation_key TEXT UNIQUE,
  created_by TEXT NOT NULL REFERENCES members(id),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_expenses_period ON expenses(period_id, status);

CREATE TABLE expense_shares (
  id TEXT PRIMARY KEY,
  expense_id TEXT NOT NULL REFERENCES expenses(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  share_paise INTEGER NOT NULL CHECK (share_paise >= 0),
  basis TEXT,
  UNIQUE (expense_id, member_id)
);
CREATE INDEX idx_shares_member ON expense_shares(member_id);

CREATE TABLE expense_payers (
  expense_id TEXT NOT NULL REFERENCES expenses(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  paid_paise INTEGER NOT NULL CHECK (paid_paise > 0),
  PRIMARY KEY (expense_id, member_id)
);

CREATE TABLE expense_revisions (
  id TEXT PRIMARY KEY,
  expense_id TEXT NOT NULL REFERENCES expenses(id),
  version INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  changed_by TEXT NOT NULL REFERENCES members(id),
  reason TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (expense_id, version)
);

CREATE TABLE member_period_rent (
  id TEXT PRIMARY KEY,
  period_id TEXT NOT NULL REFERENCES accounting_periods(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  room_id TEXT NOT NULL REFERENCES rooms(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  days INTEGER NOT NULL,
  source_schedule_id TEXT NOT NULL REFERENCES rent_schedules(id),
  source_assignment_id TEXT NOT NULL REFERENCES room_assignments(id),
  expense_id TEXT NOT NULL REFERENCES expenses(id),
  UNIQUE (period_id, member_id, room_id)
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_member_id TEXT,
  device_id TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  before_json TEXT,
  after_json TEXT,
  at TEXT NOT NULL
);
CREATE INDEX idx_audit_entity ON audit_logs(entity, entity_id);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_logs BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;

CREATE TABLE change_logs (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  entity TEXT NOT NULL,
  record_id TEXT NOT NULL,
  op TEXT NOT NULL CHECK (op IN ('UPSERT','DELETE')),
  version INTEGER NOT NULL,
  visible_to TEXT,
  at TEXT NOT NULL
);

CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
