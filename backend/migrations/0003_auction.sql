CREATE TABLE auction_favorites (account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, item_id INTEGER NOT NULL CHECK(item_id>0), created_at TEXT NOT NULL, PRIMARY KEY(account_id,item_id));
CREATE TABLE auction_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, checked_at TEXT NOT NULL, failed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE auction_gate (id INTEGER PRIMARY KEY CHECK(id=1), next_at INTEGER NOT NULL);
