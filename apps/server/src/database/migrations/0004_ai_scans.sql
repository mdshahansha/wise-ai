-- Bill images already scanned, by content hash, so the same bill is flagged if scanned twice.
-- Only the hash is stored; the image and its text are never kept.
CREATE TABLE ai_scans (
  sha256 TEXT NOT NULL,
  flat_id TEXT NOT NULL REFERENCES flats(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  scanned_at TEXT NOT NULL,
  PRIMARY KEY (flat_id, sha256)
);
