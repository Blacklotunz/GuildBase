-- User corrections are preferences, not re-dated Blizzard observations.
-- Existing positive confirmations and bookings remain unchanged.
CREATE TABLE completion_overrides (
 participant_id TEXT NOT NULL,
 character_id TEXT NOT NULL,
 dungeon_id TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(character_id,dungeon_id),
 FOREIGN KEY(participant_id,character_id) REFERENCES participant_characters(participant_id,character_id) ON DELETE CASCADE
);
CREATE INDEX audit_proposal_week ON audit(action,participant_id,created_at);
