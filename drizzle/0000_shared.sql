CREATE TABLE IF NOT EXISTS shared_rooms (
  id INTEGER PRIMARY KEY,
  data TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS shared_student_links (
  token TEXT PRIMARY KEY,
  room_id INTEGER NOT NULL,
  student_index INTEGER NOT NULL,
  UNIQUE(room_id, student_index)
);
