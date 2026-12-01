CREATE TABLE proposal_instances (
 id TEXT PRIMARY KEY, slot TEXT NOT NULL, starts_at TEXT NOT NULL, dungeon_id TEXT NOT NULL,
 creator_id TEXT NOT NULL, revision INTEGER NOT NULL, cancelled INTEGER NOT NULL,
 is_current INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX current_proposal_slot ON proposal_instances(slot) WHERE is_current=1;
INSERT INTO proposal_instances
 SELECT lower(hex(randomblob(16))),slot,starts_at,dungeon_id,creator_id,revision,cancelled,1,updated_at,updated_at FROM groups;
CREATE TABLE telegram_outbox (
 proposal_id TEXT PRIMARY KEY REFERENCES proposal_instances(id) ON DELETE CASCADE,
 version INTEGER NOT NULL DEFAULT 1, delivered_version INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL, next_at INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
 message_id INTEGER, chat_id TEXT, bot_id INTEGER, last_error TEXT, updated_at TEXT NOT NULL
);
CREATE INDEX telegram_pending ON telegram_outbox(state,next_at);
CREATE TABLE telegram_control (
 id INTEGER PRIMARY KEY CHECK(id=1), lease_token TEXT, lease_until INTEGER NOT NULL DEFAULT 0,
 next_at INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 0,
 config_hash TEXT, bot_id INTEGER
);
INSERT INTO telegram_control(id) VALUES(1);
CREATE TABLE oauth_destinations (
 state_hash TEXT PRIMARY KEY REFERENCES oauth_transactions(state_hash) ON DELETE CASCADE,
 proposal_id TEXT NOT NULL
);
