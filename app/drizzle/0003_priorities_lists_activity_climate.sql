ALTER TABLE wines ADD COLUMN tags TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE wines ADD COLUMN photo_url TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE storage_locations ADD COLUMN kind TEXT NOT NULL DEFAULT 'fridge';
--> statement-breakpoint
ALTER TABLE storage_locations ADD COLUMN note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE collection_settings (
  id INTEGER PRIMARY KEY,
  priorities TEXT NOT NULL DEFAULT '["know","peak","diversify"]',
  dismissed_cards TEXT NOT NULL DEFAULT '[]'
);
--> statement-breakpoint
INSERT OR IGNORE INTO collection_settings (id, priorities, dismissed_cards) VALUES (1, '["know","peak","diversify"]', '[]');
--> statement-breakpoint
CREATE TABLE saved_lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'custom',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO saved_lists (name, kind, created_at) SELECT 'Wishlist', 'wishlist', CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE NOT EXISTS (SELECT 1 FROM saved_lists WHERE kind = 'wishlist');
--> statement-breakpoint
CREATE TABLE list_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL,
  wine_id INTEGER,
  producer TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  vintage INTEGER,
  region TEXT NOT NULL DEFAULT '',
  varietal TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  target_price_cents INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  summary TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE climate_readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  location_id INTEGER NOT NULL,
  zone TEXT NOT NULL DEFAULT 'upper',
  temp_f REAL,
  humidity_pct INTEGER,
  recorded_date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE saved_filters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  query TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  varietal TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
