CREATE TABLE participants (id TEXT PRIMARY KEY, nickname TEXT NOT NULL UNIQUE COLLATE NOCASE, token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE participant_characters (participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE, character_id TEXT NOT NULL UNIQUE, PRIMARY KEY(participant_id, character_id));
--> statement-breakpoint
CREATE TABLE groups (slot TEXT PRIMARY KEY, starts_at TEXT NOT NULL, dungeon_id TEXT NOT NULL, creator_id TEXT NOT NULL REFERENCES participants(id), revision INTEGER NOT NULL DEFAULT 1, cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1)), updated_at TEXT NOT NULL);
--> statement-breakpoint
CREATE VIEW seats AS SELECT 0 AS seat,'tank' AS role UNION ALL SELECT 1,'healer' UNION ALL SELECT 2,'dps' UNION ALL SELECT 3,'dps' UNION ALL SELECT 4,'dps';
--> statement-breakpoint
CREATE TABLE reservations (slot TEXT NOT NULL REFERENCES groups(slot) ON DELETE CASCADE, participant_id TEXT NOT NULL, character_id TEXT NOT NULL, seat INTEGER NOT NULL CHECK(seat IN(0,1,2,3,4)), confirmed_revision INTEGER NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(slot,participant_id), UNIQUE(slot,seat), UNIQUE(slot,character_id), FOREIGN KEY(participant_id,character_id) REFERENCES participant_characters(participant_id,character_id) ON DELETE CASCADE);
--> statement-breakpoint
CREATE TABLE completions (participant_id TEXT NOT NULL, character_id TEXT NOT NULL, dungeon_id TEXT NOT NULL, confirmed_at TEXT NOT NULL, PRIMARY KEY(character_id,dungeon_id), FOREIGN KEY(participant_id,character_id) REFERENCES participant_characters(participant_id,character_id) ON DELETE CASCADE);
--> statement-breakpoint
CREATE TABLE commands (participant_id TEXT NOT NULL, request_id TEXT NOT NULL, body_hash TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(participant_id,request_id));
--> statement-breakpoint
CREATE TABLE audit (id TEXT PRIMARY KEY, participant_id TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE _checks (ok INTEGER NOT NULL CHECK(ok=1));
--> statement-breakpoint
