DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE storage_locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT 'C',
  model TEXT NOT NULL DEFAULT '',
  shelf_config TEXT NOT NULL DEFAULT '[]',
  upper_temp_f INTEGER,
  lower_temp_f INTEGER,
  upper_designation TEXT NOT NULL DEFAULT '',
  lower_designation TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE wines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  producer TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  vintage INTEGER,
  region TEXT NOT NULL DEFAULT '',
  varietal TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  bottle_size_ml INTEGER NOT NULL DEFAULT 750,
  purchase_price_cents INTEGER,
  purchase_source TEXT NOT NULL DEFAULT '',
  purchase_date TEXT,
  drink_from_year INTEGER,
  drink_to_year INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE bottle_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wine_id INTEGER NOT NULL,
  location_id INTEGER NOT NULL,
  shelf INTEGER NOT NULL,
  position INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(location_id, shelf, position)
);
--> statement-breakpoint
CREATE TABLE deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  producer TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  vintage INTEGER,
  region TEXT NOT NULL DEFAULT '',
  varietal TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 1,
  bottle_size_ml INTEGER NOT NULL DEFAULT 750,
  purchase_price_cents INTEGER,
  purchase_source TEXT NOT NULL DEFAULT '',
  ordered_date TEXT,
  expected_date TEXT,
  drink_from_year INTEGER,
  drink_to_year INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  received_date TEXT,
  wine_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE tastings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wine_id INTEGER,
  producer TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  vintage INTEGER,
  tasted_date TEXT NOT NULL,
  place TEXT NOT NULL DEFAULT '',
  companions TEXT NOT NULL DEFAULT '',
  occasion TEXT NOT NULL DEFAULT '',
  rating INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  food_pairing TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
