-- Offline outbox replays may send the same create twice. A client-chosen key makes the create idempotent.
ALTER TABLE expenses ADD COLUMN idempotency_key TEXT;
CREATE UNIQUE INDEX idx_expenses_idempotency_key ON expenses(idempotency_key) WHERE idempotency_key IS NOT NULL;
