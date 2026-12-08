-- One row per shared yearbook link. Only the numbers summary (date, hour, tool, model, token
-- counts) and the square card picture the visitor chose to share; never log content.
CREATE TABLE reports (
  id TEXT PRIMARY KEY,           -- 8 random base62 characters, the /r/<id> link
  summary TEXT NOT NULL,         -- cleaned summary JSON, see worker.js clean()
  theme TEXT NOT NULL,
  card BLOB NOT NULL,            -- JPEG shown as the link preview
  key_hash TEXT NOT NULL,        -- SHA-256 of the delete key kept only on the sharer's computer
  ip_hash TEXT NOT NULL,         -- salted hash, only for the hourly limit
  created_at INTEGER NOT NULL
);
CREATE INDEX reports_ip_time ON reports (ip_hash, created_at);
