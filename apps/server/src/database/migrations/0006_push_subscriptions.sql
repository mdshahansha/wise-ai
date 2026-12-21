-- Phase 2: one push address per signed-in device. Removed on sign-out.
CREATE TABLE push_subscriptions (
  device_id TEXT PRIMARY KEY REFERENCES devices(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  kind TEXT NOT NULL CHECK (kind IN ('WEB','FCM')),
  /** Web Push endpoint URL, or the Firebase registration token. */
  address TEXT NOT NULL UNIQUE,
  p256dh TEXT,
  auth TEXT,
  locale TEXT NOT NULL DEFAULT 'en',
  /** 0: alerts say only that there is an update. 1: names and amounts too. */
  show_details INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (kind = 'FCM' OR (p256dh IS NOT NULL AND auth IS NOT NULL))
);
CREATE INDEX idx_push_member ON push_subscriptions(member_id);
