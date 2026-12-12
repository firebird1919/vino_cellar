import { integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = () => new Date();

export const storageLocations = sqliteTable("storage_locations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  code: text("code").notNull().default("C"),
  model: text("model").notNull().default(""),
  // JSON array, top shelf first: [{ slots: 11, zone: "upper"|"lower", half?: true }]
  shelfConfig: text("shelf_config").notNull().default("[]"),
  upperTempF: integer("upper_temp_f"),
  lowerTempF: integer("lower_temp_f"),
  upperDesignation: text("upper_designation").notNull().default(""),
  lowerDesignation: text("lower_designation").notNull().default(""),
  kind: text("kind", { enum: ["fridge", "rack", "bin", "case"] }).notNull().default("fridge"),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});

export const wines = sqliteTable("wines", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  producer: text("producer").notNull(),
  name: text("name").notNull().default(""),
  vintage: integer("vintage"),
  region: text("region").notNull().default(""),
  varietal: text("varietal").notNull().default(""),
  quantity: integer("quantity").notNull().default(1),
  bottleSizeMl: integer("bottle_size_ml").notNull().default(750),
  purchasePriceCents: integer("purchase_price_cents"),
  purchaseSource: text("purchase_source").notNull().default(""),
  purchaseDate: text("purchase_date"),
  drinkFromYear: integer("drink_from_year"),
  drinkToYear: integer("drink_to_year"),
  notes: text("notes").notNull().default(""),
  tags: text("tags").notNull().default(""),
  photoUrl: text("photo_url").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});

export const bottleSlots = sqliteTable(
  "bottle_slots",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    wineId: integer("wine_id").notNull(),
    locationId: integer("location_id").notNull(),
    shelf: integer("shelf").notNull(),
    position: integer("position").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex("bottle_slots_location_slot").on(t.locationId, t.shelf, t.position)],
);

export const deliveries = sqliteTable("deliveries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  producer: text("producer").notNull(),
  name: text("name").notNull().default(""),
  vintage: integer("vintage"),
  region: text("region").notNull().default(""),
  varietal: text("varietal").notNull().default(""),
  quantity: integer("quantity").notNull().default(1),
  bottleSizeMl: integer("bottle_size_ml").notNull().default(750),
  purchasePriceCents: integer("purchase_price_cents"),
  purchaseSource: text("purchase_source").notNull().default(""),
  orderedDate: text("ordered_date"),
  expectedDate: text("expected_date"),
  drinkFromYear: integer("drink_from_year"),
  drinkToYear: integer("drink_to_year"),
  notes: text("notes").notNull().default(""),
  status: text("status", { enum: ["pending", "received", "cancelled"] })
    .notNull()
    .default("pending"),
  receivedDate: text("received_date"),
  wineId: integer("wine_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});

export const tastings = sqliteTable("tastings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  wineId: integer("wine_id"),
  producer: text("producer").notNull(),
  name: text("name").notNull().default(""),
  vintage: integer("vintage"),
  tastedDate: text("tasted_date").notNull(),
  place: text("place").notNull().default(""),
  companions: text("companions").notNull().default(""),
  occasion: text("occasion").notNull().default(""),
  rating: integer("rating"),
  notes: text("notes").notNull().default(""),
  foodPairing: text("food_pairing").notNull().default(""),
  photoUrl: text("photo_url").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});

export const collectionSettings = sqliteTable("collection_settings", {
  id: integer("id").primaryKey(),
  priorities: text("priorities").notNull().default('["know","peak","diversify"]'),
  dismissedCards: text("dismissed_cards").notNull().default("[]"),
});

export const savedLists = sqliteTable("saved_lists", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["wishlist", "custom"] }).notNull().default("custom"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});

export const listItems = sqliteTable("list_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  listId: integer("list_id").notNull(),
  wineId: integer("wine_id"),
  producer: text("producer").notNull(),
  name: text("name").notNull().default(""),
  vintage: integer("vintage"),
  region: text("region").notNull().default(""),
  varietal: text("varietal").notNull().default(""),
  notes: text("notes").notNull().default(""),
  targetPriceCents: integer("target_price_cents"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});

export const activityLog = sqliteTable("activity_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull(),
  summary: text("summary").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});

export const climateReadings = sqliteTable("climate_readings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  locationId: integer("location_id").notNull(),
  zone: text("zone", { enum: ["upper", "lower", "whole"] }).notNull().default("upper"),
  tempF: real("temp_f"),
  humidityPct: integer("humidity_pct"),
  recordedDate: text("recorded_date").notNull(),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});

export const savedFilters = sqliteTable("saved_filters", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  query: text("query").notNull().default(""),
  region: text("region").notNull().default(""),
  varietal: text("varietal").notNull().default(""),
  status: text("status").notNull().default(""),
  type: text("type").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(now),
});
