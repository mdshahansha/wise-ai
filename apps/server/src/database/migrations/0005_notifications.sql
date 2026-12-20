-- In-app notifications. They point at a payment; names and amounts are read from it, never copied.
CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  kind TEXT NOT NULL CHECK (kind IN ('PAYMENT_REQUEST','PAYMENT_APPROVED','PAYMENT_REJECTED')),
  payment_id TEXT NOT NULL REFERENCES payments(id),
  created_at TEXT NOT NULL,
  read_at TEXT,
  UNIQUE (member_id, kind, payment_id)
);
CREATE INDEX idx_notifications_member ON notifications(member_id, created_at);
