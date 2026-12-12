// Wine Cellar & Tasting Journal actions.
// Two halves: cellar manager (wines, pending deliveries, cabinet slot map,
// drink windows) and tasting journal. Actions are also the chat interface:
// Muse can add bottles, receive deliveries with auto slot assignment, find
// open slots, and log tastings in one sentence. Payloads stay small.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

// ---------- shared field schemas ----------
const text120 = z.string().trim().max(120).default("");
const text500 = z.string().trim().max(500).default("");
const text2000 = z.string().trim().max(2000).default("");
const vintage = z.number().int().min(1900).max(2100).nullable().default(null);
const year = z.number().int().min(1900).max(2200).nullable().default(null);
const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .nullable()
  .default(null);
const quantity = z.number().int().min(0).max(10000).default(1);
const bottleSizeMl = z.number().int().min(50).max(20000).default(750);
const priceCents = z.number().int().min(0).max(100_000_000).nullable().default(null);

const wineFields = {
  producer: z.string().trim().min(1, "Producer is required").max(120),
  name: text120,
  vintage,
  region: text120,
  varietal: text120,
  quantity,
  bottleSizeMl,
  purchasePriceCents: priceCents,
  purchaseSource: text120,
  purchaseDate: dateStr,
  drinkFromYear: year,
  drinkToYear: year,
  notes: text2000,
  tags: z.string().trim().max(300).default(""),
  photoUrl: z.string().trim().max(1000).default(""),
};

const deliveryFields = {
  producer: z.string().trim().min(1, "Producer is required").max(120),
  name: text120,
  vintage,
  region: text120,
  varietal: text120,
  quantity: z.number().int().min(1).max(10000).default(1),
  bottleSizeMl,
  purchasePriceCents: priceCents,
  purchaseSource: text120,
  orderedDate: dateStr,
  expectedDate: dateStr,
  drinkFromYear: year,
  drinkToYear: year,
  notes: text2000,
};

const tastingFields = {
  producer: z.string().trim().min(1, "Producer is required").max(120),
  name: text120,
  vintage,
  tastedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  place: text120,
  companions: text500,
  occasion: text500,
  rating: z.number().int().min(1).max(5).nullable().default(null),
  notes: text2000,
  foodPairing: text500,
  photoUrl: z.string().trim().max(1000).default(""),
};

// ---------- response shapes ----------
const wineOut = z.object({
  id: z.number(),
  producer: z.string(),
  name: z.string(),
  vintage: z.number().nullable(),
  region: z.string(),
  varietal: z.string(),
  quantity: z.number(),
  bottleSizeMl: z.number(),
  purchasePriceCents: z.number().nullable(),
  purchaseSource: z.string(),
  purchaseDate: z.string().nullable(),
  drinkFromYear: z.number().nullable(),
  drinkToYear: z.number().nullable(),
  notes: z.string(),
  tags: z.string(),
  photoUrl: z.string(),
  slots: z.array(z.string()),
});
const deliveryOut = z.object({
  id: z.number(),
  producer: z.string(),
  name: z.string(),
  vintage: z.number().nullable(),
  region: z.string(),
  varietal: z.string(),
  quantity: z.number(),
  bottleSizeMl: z.number(),
  purchasePriceCents: z.number().nullable(),
  purchaseSource: z.string(),
  orderedDate: z.string().nullable(),
  expectedDate: z.string().nullable(),
  drinkFromYear: z.number().nullable(),
  drinkToYear: z.number().nullable(),
  notes: z.string(),
  status: z.enum(["pending", "received", "cancelled"]),
  receivedDate: z.string().nullable(),
  wineId: z.number().nullable(),
});
const tastingOut = z.object({
  id: z.number(),
  wineId: z.number().nullable(),
  producer: z.string(),
  name: z.string(),
  vintage: z.number().nullable(),
  tastedDate: z.string(),
  place: z.string(),
  companions: z.string(),
  occasion: z.string(),
  rating: z.number().nullable(),
  notes: z.string(),
  foodPairing: z.string(),
  photoUrl: z.string(),
});
const shelfOut = z.object({
  slots: z.number(),
  zone: z.enum(["upper", "lower"]),
  half: z.boolean(),
  occupied: z.number(),
});
const locationOut = z.object({
  id: z.number(),
  name: z.string(),
  code: z.string(),
  model: z.string(),
  shelves: z.array(shelfOut),
  upperTempF: z.number().nullable(),
  lowerTempF: z.number().nullable(),
  upperDesignation: z.string(),
  lowerDesignation: z.string(),
  kind: z.enum(["fridge", "rack", "bin", "case"]),
  note: z.string(),
  occupied: z.number(),
  capacity: z.number(),
  upperOccupied: z.number(),
  upperCapacity: z.number(),
  lowerOccupied: z.number(),
  lowerCapacity: z.number(),
});
const shelfIn = z.object({
  slots: z.number().int().min(1).max(30),
  zone: z.enum(["upper", "lower"]),
  half: z.boolean().default(false),
});
const slotOut = z.object({
  id: z.number(),
  wineId: z.number(),
  locationId: z.number(),
  shelf: z.number(),
  position: z.number(),
  address: z.string(),
});
const priorityEnum = z.enum(["know", "peak", "diversify", "buy", "remember"]);
const listItemOut = z.object({
  id: z.number(), listId: z.number(), wineId: z.number().nullable(),
  producer: z.string(), name: z.string(), vintage: z.number().nullable(),
  region: z.string(), varietal: z.string(), notes: z.string(),
  targetPriceCents: z.number().nullable(),
});
const savedListOut = z.object({
  id: z.number(), name: z.string(), kind: z.enum(["wishlist", "custom"]),
  items: z.array(listItemOut),
});
const activityOut = z.object({
  id: z.number(), kind: z.string(), summary: z.string(), detail: z.string(),
  createdAt: z.string(),
});
const climateOut = z.object({
  id: z.number(), locationId: z.number(), locationName: z.string(),
  zone: z.enum(["upper", "lower", "whole"]), tempF: z.number().nullable(),
  humidityPct: z.number().nullable(), recordedDate: z.string(), note: z.string(),
});
const savedFilterOut = z.object({
  id: z.number(), name: z.string(), query: z.string(), region: z.string(),
  varietal: z.string(), status: z.string(), type: z.string(),
});
const bucketOut = z.object({ label: z.string(), bottles: z.number(), pct: z.number() });

// ---------- helpers ----------
type Db = ReturnType<Ctx["db"]>;
const pad = (n: number) => String(n).padStart(2, "0");
type ShelfConfig = { slots: number; zone: "upper" | "lower"; half?: boolean }[];
// Vinotemp EL-142SDST manual layout: upper 7 full shelves x 11 = 77;
// lower 6 full x 11 + 2 half display x 6 = 78; ~155 bottles per unit.
const VINOTEMP_SHELVES: ShelfConfig = [
  ...Array.from({ length: 7 }, () => ({ slots: 11, zone: "upper" as const })),
  ...Array.from({ length: 6 }, () => ({ slots: 11, zone: "lower" as const })),
  { slots: 6, zone: "lower" as const, half: true },
  { slots: 6, zone: "lower" as const, half: true },
];
function parseConfig(json: string): ShelfConfig {
  try {
    const raw = JSON.parse(json) as ShelfConfig;
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}
/** Address like L-U3-07 / R-L2-04: cabinet, zone-relative shelf, position. */
function slotAddress(code: string, config: ShelfConfig, shelf: number, position: number) {
  const zone = config[shelf]?.zone ?? "lower";
  const zoneIndex = config.slice(0, shelf + 1).filter((sh) => sh.zone === zone).length;
  return `${code}-${zone === "upper" ? "U" : "L"}${zoneIndex}-${pad(position + 1)}`;
}
const UPPER_KEYWORDS = [
  "chardonnay", "sauvignon", "riesling", "pinot grigio", "pinot gris", "chenin",
  "albari", "viognier", "gewurz", "gewürz", "muscat", "champagne", "prosecco",
  "cava", "sparkling", "blanc de", "rosé", "rose wine", "white", "grüner", "gruner",
  "semillon", "sémillon", "marsanne", "roussanne", "vermentino", "godello",
  "verdejo", "torront", "chablis", "sancerre", "muscadet", "soave", "pinot blanc",
  "fiano", "assyrtiko", "cremant", "crémant", "sekt", "pet-nat", "pét-nat",
];
const LOWER_KEYWORDS = [
  "cabernet", "merlot", "pinot noir", "syrah", "shiraz", "grenache", "tempranillo",
  "sangiovese", "nebbiolo", "malbec", "zinfandel", "mourvedre", "mourvèdre",
  "carmenere", "carménère", "petit verdot", "barbera", "dolcetto", "aglianico",
  "touriga", "red blend", "bordeaux rouge", "tannat", "petite sirah", "gamay",
  "corvina", "montepulciano", "primitivo", "nero d'avola", "xinomavro",
];
/** Whites/sparkling prefer the cooler upper zone; reds the warmer lower. */
function preferredZone(w: { varietal: string; name: string }): "upper" | "lower" | null {
  const hay = `${w.varietal} ${w.name}`.toLowerCase();
  if (LOWER_KEYWORDS.some((k) => hay.includes(k))) return "lower";
  if (UPPER_KEYWORDS.some((k) => hay.includes(k))) return "upper";
  return null;
}
function serializeLocation(
  l: typeof schema.storageLocations.$inferSelect,
  slots: (typeof schema.bottleSlots.$inferSelect)[],
) {
  const config = parseConfig(l.shelfConfig);
  const mine = slots.filter((s) => s.locationId === l.id);
  const shelves = config.map((sh, i) => ({
    slots: sh.slots,
    zone: sh.zone,
    half: sh.half ?? false,
    occupied: mine.filter((s) => s.shelf === i).length,
  }));
  const zoneTotals = (zone: "upper" | "lower") => ({
    occupied: shelves.filter((sh) => sh.zone === zone).reduce((n, sh) => n + sh.occupied, 0),
    capacity: shelves.filter((sh) => sh.zone === zone).reduce((n, sh) => n + sh.slots, 0),
  });
  const upper = zoneTotals("upper");
  const lower = zoneTotals("lower");
  return {
    id: l.id,
    name: l.name,
    code: l.code,
    model: l.model,
    shelves,
    upperTempF: l.upperTempF,
    lowerTempF: l.lowerTempF,
    upperDesignation: l.upperDesignation,
    lowerDesignation: l.lowerDesignation,
    kind: l.kind,
    note: l.note,
    occupied: mine.length,
    capacity: shelves.reduce((n, sh) => n + sh.slots, 0),
    upperOccupied: upper.occupied,
    upperCapacity: upper.capacity,
    lowerOccupied: lower.occupied,
    lowerCapacity: lower.capacity,
  };
}
const wineLabel = (w: { producer: string; name: string; vintage: number | null }) =>
  [w.vintage ?? "NV", w.producer, w.name].filter(Boolean).join(" ");
const today = () => new Date().toISOString().slice(0, 10);

async function loadLocations(db: Db) {
  return db.select().from(schema.storageLocations).orderBy(asc(schema.storageLocations.id));
}
async function loadSlots(db: Db) {
  return db.select().from(schema.bottleSlots).orderBy(asc(schema.bottleSlots.id));
}

/** First open slots. Whites/sparkling/rosé prefer the coldest upper zone
 *  (Right-upper, 51°F, designated Whites); reds and everything else prefer
 *  the 55°F zones, avoiding the whites zone until it's the only space left.
 *  Magnums try the removable top shelf first. */
async function openSlots(
  db: Db,
  limit: number,
  opts: { locationId?: number; preferZone?: "upper" | "lower" | null; magnum?: boolean } = {},
) {
  const locations = (await loadLocations(db)).filter(
    (l) => opts.locationId === undefined || l.id === opts.locationId,
  );
  const taken = new Set(
    (await loadSlots(db)).map((s) => `${s.locationId}:${s.shelf}:${s.position}`),
  );
  type Candidate = {
    loc: (typeof locations)[number];
    config: ShelfConfig;
    shelf: number;
    key: number[];
  };
  const candidates: Candidate[] = [];
  locations.forEach((loc, locIdx) => {
    const config = parseConfig(loc.shelfConfig);
    config.forEach((sh, shelf) => {
      const temp = sh.zone === "upper" ? loc.upperTempF : loc.lowerTempF;
      const coldUpper = sh.zone === "upper" && temp !== null && temp < 55;
      let zoneRank: number;
      if (opts.preferZone === "upper") {
        // Coldest upper first (whites zone), then other uppers, then lowers.
        zoneRank = sh.zone === "upper" ? (temp ?? 60) : 100 + (temp ?? 60);
      } else {
        // 55F zones: lowers, then warm uppers, cold whites zone last.
        zoneRank = coldUpper ? 2 : sh.zone === "lower" ? 0 : 1;
      }
      candidates.push({
        loc,
        config,
        shelf,
        key: [opts.magnum && shelf !== 0 ? 1 : 0, zoneRank, locIdx, shelf],
      });
    });
  });
  candidates.sort((a, b) => {
    for (let i = 0; i < a.key.length; i++) {
      const diff = (a.key[i] ?? 0) - (b.key[i] ?? 0);
      if (diff !== 0) return diff;
    }
    return 0;
  });
  const out: { locationId: number; shelf: number; position: number; address: string }[] = [];
  for (const cand of candidates) {
    const sh = cand.config[cand.shelf];
    if (!sh) continue;
    for (let position = 0; position < sh.slots && out.length < limit; position++) {
      if (!taken.has(`${cand.loc.id}:${cand.shelf}:${position}`)) {
        out.push({
          locationId: cand.loc.id,
          shelf: cand.shelf,
          position,
          address: slotAddress(cand.loc.code, cand.config, cand.shelf, position),
        });
      }
    }
    if (out.length >= limit) break;
  }
  return out;
}

/** Place up to `count` unplaced bottles of a wine into open slots. */
async function autoAssign(
  db: Db,
  wine: { id: number; varietal: string; name: string; bottleSizeMl: number },
  count: number,
  locationId?: number,
) {
  if (count <= 0) return [] as string[];
  const spots = await openSlots(db, count, {
    locationId,
    preferZone: preferredZone(wine),
    magnum: wine.bottleSizeMl >= 1500,
  });
  const addresses: string[] = [];
  for (const spot of spots) {
    await db.insert(schema.bottleSlots).values({
      wineId: wine.id,
      locationId: spot.locationId,
      shelf: spot.shelf,
      position: spot.position,
    });
    addresses.push(spot.address);
  }
  return addresses;
}

async function wineWithSlots(db: Db, wineId: number) {
  const [wine] = await db.select().from(schema.wines).where(eq(schema.wines.id, wineId));
  if (!wine) return null;
  const locations = await loadLocations(db);
  const locOf = new Map(locations.map((l) => [l.id, l]));
  const slots = (await loadSlots(db))
    .filter((s) => s.wineId === wineId)
    .map((s) => {
      const loc = locOf.get(s.locationId);
      return loc ? slotAddress(loc.code, parseConfig(loc.shelfConfig), s.shelf, s.position) : "?";
    })
    .sort();
  return { ...serializeWine(wine), slots };
}

function serializeWine(w: typeof schema.wines.$inferSelect) {
  const { createdAt: _c, updatedAt: _u, ...rest } = w;
  return rest;
}
function serializeDelivery(d: typeof schema.deliveries.$inferSelect) {
  const { createdAt: _c, updatedAt: _u, ...rest } = d;
  return rest;
}
function serializeTasting(t: typeof schema.tastings.$inferSelect) {
  const { createdAt: _c, updatedAt: _u, ...rest } = t;
  return rest;
}

function drinkStatus(
  w: { drinkFromYear: number | null; drinkToYear: number | null },
  thisYear: number,
): "past" | "now" | "soon" | "hold" | "unknown" {
  const { drinkFromYear: from, drinkToYear: to } = w;
  if (from === null && to === null) return "unknown";
  if (to !== null && thisYear > to) return "past";
  if (from !== null && thisYear < from) return from - thisYear <= 2 ? "soon" : "hold";
  return "now";
}

// Minimal CSV parser (quoted fields, commas, CRLF).
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function parseJsonArray(json: string): string[] {
  try { const v = JSON.parse(json) as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; }
  catch { return []; }
}
async function logActivity(db: Db, kind: string, summary: string, detail = "") {
  await db.insert(schema.activityLog).values({ kind, summary: summary.slice(0, 300), detail: detail.slice(0, 500) });
}
const SPARKLING = ["champagne","prosecco","cava","sparkling","crémant","cremant","sekt","pet-nat","pét-nat","blanc de blancs","blanc de noirs"];
function wineType(w: { varietal: string; name: string }): "red" | "white" | "sparkling" | "rosé" | "other" {
  const hay = `${w.varietal} ${w.name}`.toLowerCase();
  if (SPARKLING.some((k) => hay.includes(k))) return "sparkling";
  if (hay.includes("rosé") || hay.includes("rose wine") || hay.includes(" rosado")) return "rosé";
  if (LOWER_KEYWORDS.some((k) => hay.includes(k))) return "red";
  if (UPPER_KEYWORDS.some((k) => hay.includes(k))) return "white";
  return "other";
}
function buckets(entries: [string, number][], total: number) {
  const map = new Map<string, number>();
  for (const [label, n] of entries) map.set(label || "Unspecified", (map.get(label || "Unspecified") ?? 0) + n);
  return [...map.entries()].map(([label, bottles]) => ({
    label, bottles, pct: total > 0 ? Math.round((bottles / total) * 1000) / 10 : 0,
  })).sort((a, b) => b.bottles - a.bottles);
}

async function loadState(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const [locations, wines, deliveries, tastings, slots, settingsRows, lists, listItems, activity, climate, filters] = await Promise.all([
    loadLocations(db),
    db.select().from(schema.wines).orderBy(asc(schema.wines.producer), asc(schema.wines.vintage)),
    db.select().from(schema.deliveries).orderBy(desc(schema.deliveries.id)),
    db
      .select()
      .from(schema.tastings)
      .orderBy(desc(schema.tastings.tastedDate), desc(schema.tastings.id)),
    loadSlots(db),
    db.select().from(schema.collectionSettings),
    db.select().from(schema.savedLists).orderBy(asc(schema.savedLists.id)),
    db.select().from(schema.listItems).orderBy(desc(schema.listItems.id)),
    db.select().from(schema.activityLog).orderBy(desc(schema.activityLog.id)).limit(50),
    db.select().from(schema.climateReadings).orderBy(desc(schema.climateReadings.recordedDate), desc(schema.climateReadings.id)).limit(60),
    db.select().from(schema.savedFilters).orderBy(asc(schema.savedFilters.id)),
  ]);
  const locOf = new Map(locations.map((l) => [l.id, l]));
  const addrOf = (slot: (typeof slots)[number]) => {
    const loc = locOf.get(slot.locationId);
    return loc
      ? slotAddress(loc.code, parseConfig(loc.shelfConfig), slot.shelf, slot.position)
      : "?";
  };
  const slotsByWine = new Map<number, string[]>();
  for (const slot of slots) {
    slotsByWine.set(slot.wineId, [...(slotsByWine.get(slot.wineId) ?? []), addrOf(slot)]);
  }
  return {
    locations: locations.map((l) => serializeLocation(l, slots)),
    wines: wines.map((w) => ({
      ...serializeWine(w),
      slots: (slotsByWine.get(w.id) ?? []).sort(),
    })),
    deliveries: deliveries.map(serializeDelivery),
    tastings: tastings.map(serializeTasting),
    slots: slots.map((slot) => ({
      id: slot.id,
      wineId: slot.wineId,
      locationId: slot.locationId,
      shelf: slot.shelf,
      position: slot.position,
      address: addrOf(slot),
    })),
    settings: {
      priorities: (settingsRows[0] ? parseJsonArray(settingsRows[0].priorities) : ["know", "peak", "diversify"])
        .filter((x): x is "know" | "peak" | "diversify" | "buy" | "remember" =>
          ["know", "peak", "diversify", "buy", "remember"].includes(x)),
      dismissedCards: settingsRows[0] ? parseJsonArray(settingsRows[0].dismissedCards) : [],
    },
    lists: lists.map((l) => ({
      id: l.id, name: l.name, kind: l.kind,
      items: listItems.filter((i) => i.listId === l.id).map(({ createdAt: _c, ...rest }) => rest),
    })),
    activity: activity.map((a) => ({
      id: a.id, kind: a.kind, summary: a.summary, detail: a.detail,
      createdAt: a.createdAt.toISOString(),
    })),
    climateReadings: climate.map((c) => ({
      id: c.id, locationId: c.locationId,
      locationName: locOf.get(c.locationId)?.name ?? "Storage",
      zone: c.zone, tempF: c.tempF, humidityPct: c.humidityPct,
      recordedDate: c.recordedDate, note: c.note,
    })),
    savedFilters: filters.map(({ createdAt: _c, ...rest }) => rest),
  };
}

export const Actions = {
  // ----- whole-app state for the UI -----
  getState: defineAction({
    description:
      "Returns the full cellar state: cabinets, wines with slot addresses, deliveries, slots, and tasting journal entries.",
    request: z.object({}),
    response: z.object({
      locations: z.array(locationOut),
      wines: z.array(wineOut),
      deliveries: z.array(deliveryOut),
      tastings: z.array(tastingOut),
      slots: z.array(slotOut),
      settings: z.object({ priorities: z.array(priorityEnum), dismissedCards: z.array(z.string()) }),
      lists: z.array(savedListOut),
      activity: z.array(activityOut),
      climateReadings: z.array(climateOut),
      savedFilters: z.array(savedFilterOut),
    }),
    async handler(ctx) {
      return loadState(ctx);
    },
  }),

  // ----- cabinets -----
  setupCabinets: defineAction({
    description:
      "Creates the two Vinotemp EL-142SDST cabinets (Left 'L', Right 'R'; 15 shelves each, ~155 bottles per unit; Right-upper set 51F for whites, other zones 55F) if no storage exists yet; safe to call again.",
    request: z.object({}),
    response: z.object({ created: z.number(), locations: z.array(locationOut) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await loadLocations(db);
      let created = 0;
      if (existing.length === 0) {
        const base = {
          model: "Vinotemp EL-142SDST",
          shelfConfig: JSON.stringify(VINOTEMP_SHELVES),
        };
        // Example setpoints: Right-upper 51F for whites; all other zones 55F (editable).
        await db.insert(schema.storageLocations).values([
          { name: "Left", code: "L", ...base, upperTempF: 55, lowerTempF: 55 },
          {
            name: "Right",
            code: "R",
            ...base,
            upperTempF: 51,
            lowerTempF: 55,
            upperDesignation: "Whites",
          },
        ]);
        created = 2;
        await logActivity(db, "setup", "Left and Right Vinotemp cabinets set up", "Right-upper 51°F for whites; other zones 55°F");
        ctx.invalidateQueries();
      }
      const locations = await loadLocations(db);
      const slots = await loadSlots(db);
      return { created, locations: locations.map((l) => serializeLocation(l, slots)) };
    },
  }),

  addLocation: defineAction({
    description:
      "Adds a storage cabinet with a name, slot code, model, per-shelf slot counts/zones, and optional zone set temperatures (°F).",
    request: z.object({
      name: z.string().trim().min(1).max(60),
      code: z.string().trim().min(1).max(3),
      model: z.string().trim().max(80).default(""),
      shelves: z.array(shelfIn).min(1).max(40),
      upperTempF: z.number().int().min(32).max(80).nullable().default(null),
      lowerTempF: z.number().int().min(32).max(80).nullable().default(null),
      upperDesignation: z.string().trim().max(60).default(""),
      lowerDesignation: z.string().trim().max(60).default(""),
      kind: z.enum(["fridge", "rack", "bin", "case"]).default("fridge"),
      note: z.string().trim().max(300).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .insert(schema.storageLocations)
        .values({
          name: args.name,
          code: args.code.toUpperCase(),
          model: args.model,
          shelfConfig: JSON.stringify(args.shelves),
          upperTempF: args.upperTempF,
          lowerTempF: args.lowerTempF,
          upperDesignation: args.upperDesignation,
          lowerDesignation: args.lowerDesignation,
          kind: args.kind,
          note: args.note,
        })
        .returning();
      if (!row) throw new Error("Could not add cabinet");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateLocation: defineAction({
    description:
      "Renames a cabinet, adjusts shelf slot counts/zones or zone set temperatures; refuses changes that would strand placed bottles.",
    request: z.object({
      id: z.number().int(),
      name: z.string().trim().min(1).max(60),
      code: z.string().trim().min(1).max(3),
      model: z.string().trim().max(80).default(""),
      shelves: z.array(shelfIn).min(1).max(40),
      upperTempF: z.number().int().min(32).max(80).nullable().default(null),
      lowerTempF: z.number().int().min(32).max(80).nullable().default(null),
      upperDesignation: z.string().trim().max(60).default(""),
      lowerDesignation: z.string().trim().max(60).default(""),
      kind: z.enum(["fridge", "rack", "bin", "case"]).default("fridge"),
      note: z.string().trim().max(300).default(""),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const placed = (await loadSlots(db)).filter((s) => s.locationId === args.id);
      for (const slot of placed) {
        const shelf = args.shelves[slot.shelf];
        if (!shelf || slot.position >= shelf.slots) {
          throw new Error(
            "A bottle sits on a shelf you're removing or shrinking — move it before saving.",
          );
        }
      }
      await db
        .update(schema.storageLocations)
        .set({
          name: args.name,
          code: args.code.toUpperCase(),
          model: args.model,
          shelfConfig: JSON.stringify(args.shelves),
          upperTempF: args.upperTempF,
          lowerTempF: args.lowerTempF,
          upperDesignation: args.upperDesignation,
          lowerDesignation: args.lowerDesignation,
          kind: args.kind,
          note: args.note,
        })
        .where(eq(schema.storageLocations.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteLocation: defineAction({
    description: "Deletes an empty cabinet; refuses while bottles are placed in it.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const placed = (await loadSlots(db)).filter((s) => s.locationId === args.id);
      if (placed.length > 0) throw new Error("Cabinet still holds bottles — unassign them first.");
      await db.delete(schema.storageLocations).where(eq(schema.storageLocations.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ----- wines -----
  addBottle: defineAction({
    description:
      "Adds a wine to the cellar inventory (producer required; vintage/region/varietal/quantity/price/drink window optional) and optionally auto-assigns open slots.",
    request: z.object({ ...wineFields, autoAssign: z.boolean().default(false) }),
    response: z.object({ wine: wineOut, assignedSlots: z.array(z.string()) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { autoAssign: doAssign, ...fields } = args;
      const [row] = await db.insert(schema.wines).values(fields).returning();
      if (!row) throw new Error("Could not add wine");
      const assignedSlots = doAssign ? await autoAssign(db, row, row.quantity) : [];
      await logActivity(db, "added", `Added ${row.quantity} × ${wineLabel(row)}`, assignedSlots.length ? `Placed at ${assignedSlots.join(", ")}` : "");
      ctx.invalidateQueries();
      const wine = await wineWithSlots(db, row.id);
      if (!wine) throw new Error("Wine vanished after insert");
      return { wine, assignedSlots };
    },
  }),

  updateWine: defineAction({
    description: "Updates a wine's details; if quantity drops below placed bottles, excess slots are released.",
    request: z.object({ id: z.number().int(), ...wineFields }),
    response: z.object({ wine: wineOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { id, ...fields } = args;
      await db
        .update(schema.wines)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(schema.wines.id, id));
      const placed = (await loadSlots(db)).filter((s) => s.wineId === id);
      const excess = placed.slice(fields.quantity);
      for (const s of excess) {
        await db.delete(schema.bottleSlots).where(eq(schema.bottleSlots.id, s.id));
      }
      ctx.invalidateQueries();
      const wine = await wineWithSlots(db, id);
      if (!wine) throw new Error("Wine not found");
      return { wine };
    },
  }),

  deleteWine: defineAction({
    description: "Removes a wine from inventory and releases its slots (journal entries are kept).",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.bottleSlots).where(eq(schema.bottleSlots.wineId, args.id));
      await db.delete(schema.wines).where(eq(schema.wines.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listInventory: defineAction({
    description:
      "Lists cellar inventory as compact lines (id, label, qty, region, varietal, slots, drink status); optional text filter.",
    request: z.object({
      query: z.string().trim().max(120).default(""),
      limit: z.number().int().min(1).max(200).default(50),
    }),
    response: z.object({
      totalBottles: z.number(),
      wines: z.array(
        z.object({
          id: z.number(),
          label: z.string(),
          quantity: z.number(),
          region: z.string(),
          varietal: z.string(),
          slots: z.array(z.string()),
          drinkStatus: z.enum(["past", "now", "soon", "hold", "unknown"]),
        }),
      ),
    }),
    async handler(ctx, args) {
      const state = await loadState(ctx);
      const q = args.query.toLowerCase();
      const thisYear = new Date().getFullYear();
      const filtered = state.wines.filter(
        (w) =>
          !q ||
          `${w.producer} ${w.name} ${w.region} ${w.varietal} ${w.vintage ?? ""}`
            .toLowerCase()
            .includes(q),
      );
      return {
        totalBottles: state.wines.reduce((n, w) => n + w.quantity, 0),
        wines: filtered.slice(0, args.limit).map((w) => ({
          id: w.id,
          label: wineLabel(w),
          quantity: w.quantity,
          region: w.region,
          varietal: w.varietal,
          slots: w.slots,
          drinkStatus: drinkStatus(w, thisYear),
        })),
      };
    },
  }),

  drinkNowList: defineAction({
    description:
      "Lists bottles in or past their drink window (and those opening within two years), most urgent first.",
    request: z.object({ limit: z.number().int().min(1).max(100).default(30) }),
    response: z.object({
      items: z.array(
        z.object({
          id: z.number(),
          label: z.string(),
          quantity: z.number(),
          slots: z.array(z.string()),
          drinkFromYear: z.number().nullable(),
          drinkToYear: z.number().nullable(),
          status: z.enum(["past", "now", "soon"]),
        }),
      ),
    }),
    async handler(ctx, args) {
      const state = await loadState(ctx);
      const thisYear = new Date().getFullYear();
      const rank = { past: 0, now: 1, soon: 2 } as const;
      const items = state.wines
        .map((w) => ({ w, status: drinkStatus(w, thisYear) }))
        .filter(
          (x): x is { w: (typeof state.wines)[number]; status: "past" | "now" | "soon" } =>
            x.status === "past" || x.status === "now" || x.status === "soon",
        )
        .sort(
          (a, b) =>
            rank[a.status] - rank[b.status] ||
            (a.w.drinkToYear ?? 9999) - (b.w.drinkToYear ?? 9999),
        )
        .slice(0, args.limit)
        .map(({ w, status }) => ({
          id: w.id,
          label: wineLabel(w),
          quantity: w.quantity,
          slots: w.slots,
          drinkFromYear: w.drinkFromYear,
          drinkToYear: w.drinkToYear,
          status,
        }));
      return { items };
    },
  }),

  // ----- slots -----
  findOpenSlots: defineAction({
    description: "Finds the next open slot addresses (e.g. L-U3-07), optionally within one cabinet.",
    request: z.object({
      count: z.number().int().min(1).max(100).default(12),
      locationId: z.number().int().nullable().default(null),
    }),
    response: z.object({
      open: z.array(z.string()),
      cabinets: z.array(
        z.object({ name: z.string(), code: z.string(), occupied: z.number(), capacity: z.number() }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const spots = await openSlots(db, args.count, { locationId: args.locationId ?? undefined });
      const state = await loadState(ctx);
      return {
        open: spots.map((s) => s.address),
        cabinets: state.locations.map((l) => ({
          name: l.name,
          code: l.code,
          occupied: l.occupied,
          capacity: l.capacity,
        })),
      };
    },
  }),

  assignSlot: defineAction({
    description: "Places one bottle of a wine into a specific cabinet shelf/position (0-based shelf and position).",
    request: z.object({
      wineId: z.number().int(),
      locationId: z.number().int(),
      shelf: z.number().int().min(0).max(59),
      position: z.number().int().min(0).max(59),
    }),
    response: z.object({ address: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [loc] = await db
        .select()
        .from(schema.storageLocations)
        .where(eq(schema.storageLocations.id, args.locationId));
      if (!loc) throw new Error("Cabinet not found");
      const config = parseConfig(loc.shelfConfig);
      const shelfCfg = config[args.shelf];
      if (!shelfCfg || args.position >= shelfCfg.slots) {
        throw new Error(`That slot is outside ${loc.name}'s shelf layout.`);
      }
      const [wine] = await db.select().from(schema.wines).where(eq(schema.wines.id, args.wineId));
      if (!wine) throw new Error("Wine not found");
      const placed = (await loadSlots(db)).filter((s) => s.wineId === args.wineId).length;
      if (placed >= wine.quantity) {
        throw new Error(`All ${wine.quantity} bottle(s) of ${wineLabel(wine)} are already placed.`);
      }
      try {
        await db.insert(schema.bottleSlots).values(args);
      } catch {
        throw new Error(`${slotAddress(loc.code, config, args.shelf, args.position)} is already occupied.`);
      }
      ctx.invalidateQueries();
      return { address: slotAddress(loc.code, config, args.shelf, args.position) };
    },
  }),

  unassignSlot: defineAction({
    description: "Removes the bottle from a slot (the wine stays in inventory, unplaced).",
    request: z.object({ slotId: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.bottleSlots).where(eq(schema.bottleSlots.id, args.slotId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  autoAssignWine: defineAction({
    description: "Auto-assigns open slots to all unplaced bottles of a wine; returns the addresses used.",
    request: z.object({
      wineId: z.number().int(),
      locationId: z.number().int().nullable().default(null),
    }),
    response: z.object({ assignedSlots: z.array(z.string()), unplaced: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [wine] = await db.select().from(schema.wines).where(eq(schema.wines.id, args.wineId));
      if (!wine) throw new Error("Wine not found");
      const placed = (await loadSlots(db)).filter((s) => s.wineId === args.wineId).length;
      const need = Math.max(0, wine.quantity - placed);
      const assignedSlots = await autoAssign(db, wine, need, args.locationId ?? undefined);
      ctx.invalidateQueries();
      return { assignedSlots, unplaced: need - assignedSlots.length };
    },
  }),

  // ----- deliveries -----
  addPendingDelivery: defineAction({
    description:
      "Records an ordered-but-not-received delivery (producer, quantity, expected date, source, price, drink window).",
    request: z.object(deliveryFields),
    response: z.object({ delivery: deliveryOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.deliveries).values(args).returning();
      if (!row) throw new Error("Could not add delivery");
      await logActivity(db, "delivery", `Delivery expected: ${row.quantity} × ${wineLabel(row)}`, row.expectedDate ? `Expected ${row.expectedDate}` : "");
      ctx.invalidateQueries();
      return { delivery: serializeDelivery(row) };
    },
  }),

  updateDelivery: defineAction({
    description: "Updates a pending delivery's details.",
    request: z.object({ id: z.number().int(), ...deliveryFields }),
    response: z.object({ delivery: deliveryOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { id, ...fields } = args;
      const [row] = await db
        .update(schema.deliveries)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(schema.deliveries.id, id))
        .returning();
      if (!row) throw new Error("Delivery not found");
      ctx.invalidateQueries();
      return { delivery: serializeDelivery(row) };
    },
  }),

  cancelDelivery: defineAction({
    description: "Cancels a pending delivery (kept in history, no bottles added).",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.deliveries)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(schema.deliveries.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteDelivery: defineAction({
    description: "Deletes a delivery record entirely.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.deliveries).where(eq(schema.deliveries.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listPendingDeliveries: defineAction({
    description: "Lists deliveries still pending (ordered, not yet received), oldest expected first.",
    request: z.object({}),
    response: z.object({
      pending: z.array(
        z.object({
          id: z.number(),
          label: z.string(),
          quantity: z.number(),
          source: z.string(),
          orderedDate: z.string().nullable(),
          expectedDate: z.string().nullable(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.deliveries)
        .where(eq(schema.deliveries.status, "pending"))
        .orderBy(asc(schema.deliveries.expectedDate), asc(schema.deliveries.id));
      return {
        pending: rows.map((d) => ({
          id: d.id,
          label: wineLabel(d),
          quantity: d.quantity,
          source: d.purchaseSource,
          orderedDate: d.orderedDate,
          expectedDate: d.expectedDate,
        })),
      };
    },
  }),

  markDeliveryReceived: defineAction({
    description:
      "Marks a pending delivery received: adds its bottles to inventory and, by default, auto-assigns open slots; returns the slot addresses.",
    request: z.object({
      id: z.number().int(),
      autoAssign: z.boolean().default(true),
      locationId: z.number().int().nullable().default(null),
      receivedDate: dateStr,
    }),
    response: z.object({
      wine: wineOut,
      assignedSlots: z.array(z.string()),
      unplaced: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [delivery] = await db
        .select()
        .from(schema.deliveries)
        .where(eq(schema.deliveries.id, args.id));
      if (!delivery) throw new Error("Delivery not found");
      if (delivery.status !== "pending") {
        throw new Error(`That delivery is already ${delivery.status}.`);
      }
      const receivedDate = args.receivedDate ?? today();
      const [wine] = await db
        .insert(schema.wines)
        .values({
          producer: delivery.producer,
          name: delivery.name,
          vintage: delivery.vintage,
          region: delivery.region,
          varietal: delivery.varietal,
          quantity: delivery.quantity,
          bottleSizeMl: delivery.bottleSizeMl,
          purchasePriceCents: delivery.purchasePriceCents,
          purchaseSource: delivery.purchaseSource,
          purchaseDate: delivery.orderedDate ?? receivedDate,
          drinkFromYear: delivery.drinkFromYear,
          drinkToYear: delivery.drinkToYear,
          notes: delivery.notes,
        })
        .returning();
      if (!wine) throw new Error("Could not add received bottles");
      await db
        .update(schema.deliveries)
        .set({ status: "received", receivedDate, wineId: wine.id, updatedAt: new Date() })
        .where(eq(schema.deliveries.id, args.id));
      const assignedSlots = args.autoAssign
        ? await autoAssign(db, wine, wine.quantity, args.locationId ?? undefined)
        : [];
      await logActivity(db, "received", `Delivery received: ${wine.quantity} × ${wineLabel(wine)}`, assignedSlots.length ? `Placed at ${assignedSlots.join(", ")}` : "Added unplaced");
      ctx.invalidateQueries();
      const full = await wineWithSlots(db, wine.id);
      if (!full) throw new Error("Wine vanished after receiving");
      return { wine: full, assignedSlots, unplaced: wine.quantity - assignedSlots.length };
    },
  }),

  // ----- tasting journal -----
  logTasting: defineAction({
    description:
      "Logs a tasting journal entry (date, wine, place, companions, occasion, 1–5 rating, notes, food pairing, photo link); works for wines not in the cellar.",
    request: z.object({ ...tastingFields, wineId: z.number().int().nullable().default(null) }),
    response: z.object({ tasting: tastingOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.tastings).values(args).returning();
      if (!row) throw new Error("Could not log tasting");
      await logActivity(db, "tasting", `Tasted ${wineLabel(row)}`, [row.place, row.companions ? `with ${row.companions}` : ""].filter(Boolean).join(" · "));
      ctx.invalidateQueries();
      return { tasting: serializeTasting(row) };
    },
  }),

  updateTasting: defineAction({
    description: "Updates a tasting journal entry.",
    request: z.object({
      id: z.number().int(),
      ...tastingFields,
      wineId: z.number().int().nullable().default(null),
    }),
    response: z.object({ tasting: tastingOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { id, ...fields } = args;
      const [row] = await db
        .update(schema.tastings)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(schema.tastings.id, id))
        .returning();
      if (!row) throw new Error("Tasting not found");
      ctx.invalidateQueries();
      return { tasting: serializeTasting(row) };
    },
  }),

  deleteTasting: defineAction({
    description: "Deletes a tasting journal entry.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.tastings).where(eq(schema.tastings.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  openBottle: defineAction({
    description:
      "Opens one bottle from the cellar: decrements inventory, frees one slot, and creates a tasting journal entry from the details given.",
    request: z.object({
      wineId: z.number().int(),
      tastedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").default(today()),
      place: text120,
      companions: text500,
      occasion: text500,
      rating: z.number().int().min(1).max(5).nullable().default(null),
      notes: text2000,
      foodPairing: text500,
      photoUrl: z.string().trim().max(1000).default(""),
    }),
    response: z.object({
      tasting: tastingOut,
      remaining: z.number(),
      freedSlot: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [wine] = await db.select().from(schema.wines).where(eq(schema.wines.id, args.wineId));
      if (!wine) throw new Error("Wine not found");
      if (wine.quantity <= 0) throw new Error(`No bottles of ${wineLabel(wine)} left to open.`);
      const locations = await loadLocations(db);
      const locOf = new Map(locations.map((l) => [l.id, l]));
      const placed = (await loadSlots(db)).filter((s) => s.wineId === args.wineId);
      const last = placed[placed.length - 1];
      let freedSlot: string | null = null;
      if (last) {
        const loc = locOf.get(last.locationId);
        freedSlot = loc
          ? slotAddress(loc.code, parseConfig(loc.shelfConfig), last.shelf, last.position)
          : null;
        await db.delete(schema.bottleSlots).where(eq(schema.bottleSlots.id, last.id));
      }
      const remaining = wine.quantity - 1;
      await db
        .update(schema.wines)
        .set({ quantity: remaining, updatedAt: new Date() })
        .where(eq(schema.wines.id, args.wineId));
      const [tasting] = await db
        .insert(schema.tastings)
        .values({
          wineId: wine.id,
          producer: wine.producer,
          name: wine.name,
          vintage: wine.vintage,
          tastedDate: args.tastedDate,
          place: args.place,
          companions: args.companions,
          occasion: args.occasion,
          rating: args.rating,
          notes: args.notes,
          foodPairing: args.foodPairing,
          photoUrl: args.photoUrl,
        })
        .returning();
      if (!tasting) throw new Error("Could not log tasting");
      await logActivity(db, "opened", `Opened ${wineLabel(wine)}`, [freedSlot ? `Slot ${freedSlot} freed` : "", `${remaining} remaining`].filter(Boolean).join(" · "));
      ctx.invalidateQueries();
      return { tasting: serializeTasting(tasting), remaining, freedSlot };
    },
  }),

  // ----- priorities, tips, lists, activity, analytics, climate -----
  updatePriorities: defineAction({
    description: "Sets the collection priorities (up to three of know/peak/diversify/buy/remember); Home sections follow this order.",
    request: z.object({ priorities: z.array(priorityEnum).min(1).max(3) }),
    response: z.object({ priorities: z.array(priorityEnum) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const unique = [...new Set(args.priorities)];
      const [existing] = await db.select().from(schema.collectionSettings);
      if (existing) {
        await db.update(schema.collectionSettings)
          .set({ priorities: JSON.stringify(unique) })
          .where(eq(schema.collectionSettings.id, existing.id));
      } else {
        await db.insert(schema.collectionSettings).values({ id: 1, priorities: JSON.stringify(unique) });
      }
      ctx.invalidateQueries();
      return { priorities: unique };
    },
  }),

  dismissCard: defineAction({
    description: "Dismisses a Home tip card by id; the dismissal is remembered.",
    request: z.object({ cardId: z.string().trim().min(1).max(60) }),
    response: z.object({ dismissedCards: z.array(z.string()) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.collectionSettings);
      const dismissed = [...new Set([...(existing ? parseJsonArray(existing.dismissedCards) : []), args.cardId])];
      if (existing) {
        await db.update(schema.collectionSettings)
          .set({ dismissedCards: JSON.stringify(dismissed) })
          .where(eq(schema.collectionSettings.id, existing.id));
      } else {
        await db.insert(schema.collectionSettings).values({ id: 1, dismissedCards: JSON.stringify(dismissed) });
      }
      ctx.invalidateQueries();
      return { dismissedCards: dismissed };
    },
  }),

  restoreCards: defineAction({
    description: "Brings back all dismissed Home tip cards.",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.collectionSettings);
      if (existing) {
        await db.update(schema.collectionSettings).set({ dismissedCards: "[]" })
          .where(eq(schema.collectionSettings.id, existing.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createList: defineAction({
    description: "Creates a saved list (e.g. Wishlist, Dinner party picks, Gifts) for wines in or out of the cellar.",
    request: z.object({ name: z.string().trim().min(1).max(60) }),
    response: z.object({ list: savedListOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.savedLists).values({ name: args.name, kind: "custom" }).returning();
      if (!row) throw new Error("Could not create list");
      await logActivity(db, "list", `Created list “${row.name}”`);
      ctx.invalidateQueries();
      return { list: { id: row.id, name: row.name, kind: row.kind, items: [] } };
    },
  }),

  deleteList: defineAction({
    description: "Deletes a saved list and its entries (the Wishlist itself is kept).",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [list] = await db.select().from(schema.savedLists).where(eq(schema.savedLists.id, args.id));
      if (!list) throw new Error("List not found");
      if (list.kind === "wishlist") throw new Error("The Wishlist stays — remove its entries instead.");
      await db.delete(schema.listItems).where(eq(schema.listItems.listId, args.id));
      await db.delete(schema.savedLists).where(eq(schema.savedLists.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addListItem: defineAction({
    description: "Adds a wine to a saved list/wishlist, either from cellar inventory (wineId) or as a free-form entry for a bottle not owned yet.",
    request: z.object({
      listId: z.number().int(),
      wineId: z.number().int().nullable().default(null),
      producer: z.string().trim().max(120).default(""),
      name: text120,
      vintage,
      region: text120,
      varietal: text120,
      notes: text500,
      targetPriceCents: priceCents,
    }),
    response: z.object({ item: listItemOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [list] = await db.select().from(schema.savedLists).where(eq(schema.savedLists.id, args.listId));
      if (!list) throw new Error("List not found");
      let fields = {
        producer: args.producer, name: args.name, vintage: args.vintage,
        region: args.region, varietal: args.varietal,
      };
      if (args.wineId !== null) {
        const [wine] = await db.select().from(schema.wines).where(eq(schema.wines.id, args.wineId));
        if (!wine) throw new Error("Wine not found");
        fields = { producer: wine.producer, name: wine.name, vintage: wine.vintage, region: wine.region, varietal: wine.varietal };
      }
      if (!fields.producer) throw new Error("Producer is required for a list entry.");
      const [row] = await db.insert(schema.listItems).values({
        listId: args.listId, wineId: args.wineId, ...fields,
        notes: args.notes, targetPriceCents: args.targetPriceCents,
      }).returning();
      if (!row) throw new Error("Could not add to list");
      await logActivity(db, "list", `Added ${wineLabel(row)} to ${list.name}`);
      ctx.invalidateQueries();
      const { createdAt: _c, ...item } = row;
      return { item };
    },
  }),

  removeListItem: defineAction({
    description: "Removes an entry from a saved list/wishlist.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.listItems).where(eq(schema.listItems.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listActivity: defineAction({
    description: "Lists recent cellar activity (adds, deliveries received, bottles opened, tastings, imports), newest first.",
    request: z.object({ limit: z.number().int().min(1).max(100).default(30) }),
    response: z.object({ activity: z.array(activityOut) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.activityLog)
        .orderBy(desc(schema.activityLog.id)).limit(args.limit);
      return {
        activity: rows.map((a) => ({
          id: a.id, kind: a.kind, summary: a.summary, detail: a.detail,
          createdAt: a.createdAt.toISOString(),
        })),
      };
    },
  }),

  findBottle: defineAction({
    description: "Finds bottles matching a search (producer, name, region, varietal, tag, or slot) and returns their exact slot addresses.",
    request: z.object({ query: z.string().trim().min(1).max(120) }),
    response: z.object({
      matches: z.array(z.object({
        id: z.number(), label: z.string(), quantity: z.number(),
        region: z.string(), varietal: z.string(), type: z.string(),
        slots: z.array(z.string()),
        drinkStatus: z.enum(["past", "now", "soon", "hold", "unknown"]),
      })),
    }),
    async handler(ctx, args) {
      const state = await loadState(ctx);
      const q = args.query.toLowerCase();
      const thisYear = new Date().getFullYear();
      return {
        matches: state.wines
          .filter((w) => `${w.producer} ${w.name} ${w.region} ${w.varietal} ${w.tags} ${w.vintage ?? ""} ${w.slots.join(" ")}`.toLowerCase().includes(q))
          .slice(0, 30)
          .map((w) => ({
            id: w.id, label: wineLabel(w), quantity: w.quantity, region: w.region,
            varietal: w.varietal, type: wineType(w), slots: w.slots,
            drinkStatus: drinkStatus(w, thisYear),
          })),
      };
    },
  }),

  collectionAnalytics: defineAction({
    description: "Summarizes the collection for diversification review: bottles by region, grape, type, vintage decade, cabinet occupancy, spending and consumption by year, and concentration notes. Descriptive only.",
    request: z.object({}),
    response: z.object({
      totalBottles: z.number(), totalWines: z.number(), atCostCents: z.number(),
      byRegion: z.array(bucketOut), byVarietal: z.array(bucketOut),
      byType: z.array(bucketOut), byDecade: z.array(bucketOut),
      cabinets: z.array(z.object({ name: z.string(), occupied: z.number(), capacity: z.number() })),
      spendingByYear: z.array(z.object({ year: z.number(), cents: z.number() })),
      consumptionByYear: z.array(z.object({ year: z.number(), count: z.number() })),
      notes: z.array(z.string()),
    }),
    async handler(ctx) {
      const state = await loadState(ctx);
      const total = state.wines.reduce((n, w) => n + w.quantity, 0);
      const byRegion = buckets(state.wines.map((w) => [w.region, w.quantity]), total);
      const byVarietal = buckets(state.wines.map((w) => [w.varietal, w.quantity]), total);
      const byType = buckets(state.wines.map((w) => [wineType(w), w.quantity]), total);
      const byDecade = buckets(state.wines.map((w) => [
        w.vintage ? `${Math.floor(w.vintage / 10) * 10}s` : "NV / unknown", w.quantity,
      ]), total);
      const spend = new Map<number, number>();
      for (const w of state.wines) {
        if (w.purchasePriceCents !== null && w.purchaseDate) {
          const y = parseInt(w.purchaseDate.slice(0, 4), 10);
          if (Number.isFinite(y)) spend.set(y, (spend.get(y) ?? 0) + w.purchasePriceCents * w.quantity);
        }
      }
      const consumed = new Map<number, number>();
      for (const t of state.tastings) {
        const y = parseInt(t.tastedDate.slice(0, 4), 10);
        if (Number.isFinite(y)) consumed.set(y, (consumed.get(y) ?? 0) + 1);
      }
      const notes: string[] = [];
      if (total === 0) notes.push("No bottles yet — diversification appears once the first wines land.");
      const topR = byRegion[0]; const topV = byVarietal[0];
      if (topR && topR.pct >= 40) notes.push(`${topR.label} is ${topR.pct}% of the cellar — the biggest regional concentration.`);
      if (topV && topV.pct >= 40) notes.push(`${topV.label} is ${topV.pct}% of the cellar — the biggest grape concentration.`);
      for (const t of ["red", "white", "sparkling", "rosé"]) {
        if (total > 0 && !byType.some((b) => b.label === t)) notes.push(`No ${t} wines in the cellar right now.`);
      }
      const noWindow = state.wines.filter((w) => w.quantity > 0 && w.drinkFromYear === null && w.drinkToYear === null).length;
      if (noWindow > 0) notes.push(`${noWindow} wine(s) have no drink window set.`);
      return {
        totalBottles: total,
        totalWines: state.wines.length,
        atCostCents: state.wines.reduce((n, w) => n + (w.purchasePriceCents ?? 0) * w.quantity, 0),
        byRegion, byVarietal, byType, byDecade,
        cabinets: state.locations.map((l) => ({ name: l.name, occupied: l.occupied, capacity: l.capacity })),
        spendingByYear: [...spend.entries()].map(([year, cents]) => ({ year, cents })).sort((a, b) => a.year - b.year),
        consumptionByYear: [...consumed.entries()].map(([year, count]) => ({ year, count })).sort((a, b) => a.year - b.year),
        notes,
      };
    },
  }),

  addClimateReading: defineAction({
    description: "Records a manual temperature/humidity reading for a cabinet zone (no sensor is connected; readings are entered manually).",
    request: z.object({
      locationId: z.number().int(),
      zone: z.enum(["upper", "lower", "whole"]).default("whole"),
      tempF: z.number().min(0).max(120).nullable().default(null),
      humidityPct: z.number().int().min(0).max(100).nullable().default(null),
      recordedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
      note: z.string().trim().max(300).default(""),
    }),
    response: z.object({ reading: climateOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [loc] = await db.select().from(schema.storageLocations).where(eq(schema.storageLocations.id, args.locationId));
      if (!loc) throw new Error("Cabinet not found");
      if (args.tempF === null && args.humidityPct === null) throw new Error("Enter a temperature, a humidity, or both.");
      const [row] = await db.insert(schema.climateReadings).values(args).returning();
      if (!row) throw new Error("Could not save reading");
      ctx.invalidateQueries();
      return { reading: {
        id: row.id, locationId: row.locationId, locationName: loc.name, zone: row.zone,
        tempF: row.tempF, humidityPct: row.humidityPct, recordedDate: row.recordedDate, note: row.note,
      } };
    },
  }),

  deleteClimateReading: defineAction({
    description: "Deletes a manual climate reading.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.climateReadings).where(eq(schema.climateReadings.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveFilter: defineAction({
    description: "Saves a named cellar filter (search text, region, varietal, drink status, type) for one-tap reuse.",
    request: z.object({
      name: z.string().trim().min(1).max(60),
      query: z.string().trim().max(120).default(""),
      region: text120, varietal: text120,
      status: z.string().trim().max(20).default(""),
      type: z.string().trim().max(20).default(""),
    }),
    response: z.object({ filter: savedFilterOut }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.savedFilters).values(args).returning();
      if (!row) throw new Error("Could not save filter");
      ctx.invalidateQueries();
      const { createdAt: _c, ...filter } = row;
      return { filter };
    },
  }),

  deleteSavedFilter: defineAction({
    description: "Deletes a saved cellar filter.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.savedFilters).where(eq(schema.savedFilters.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ----- CSV import -----
  importCsv: defineAction({
    description:
      "Imports wines from CSV text with a header row (producer,name,vintage,region,varietal,quantity,bottle_size_ml,price,source,purchase_date,drink_from,drink_to,notes); optionally auto-assigns slots.",
    request: z.object({
      csv: z.string().min(1).max(500_000),
      autoAssign: z.boolean().default(false),
    }),
    response: z.object({
      imported: z.number(),
      bottles: z.number(),
      assigned: z.number(),
      skipped: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = parseCsv(args.csv);
      if (rows.length < 2) throw new Error("CSV needs a header row plus at least one wine row.");
      const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"));
      const col = (names: string[]) => header.findIndex((h) => names.includes(h));
      const idx = {
        producer: col(["producer", "winery", "maker"]),
        name: col(["name", "wine", "wine_name", "cuvee", "cuvée"]),
        vintage: col(["vintage", "year"]),
        region: col(["region", "appellation", "origin"]),
        varietal: col(["varietal", "grape", "variety"]),
        quantity: col(["quantity", "qty", "bottles", "count"]),
        size: col(["bottle_size_ml", "size_ml", "size"]),
        price: col(["price", "purchase_price", "cost"]),
        source: col(["source", "purchase_source", "store", "vendor"]),
        purchaseDate: col(["purchase_date", "date_purchased", "bought"]),
        drinkFrom: col(["drink_from", "drink_from_year", "window_start"]),
        drinkTo: col(["drink_to", "drink_to_year", "window_end"]),
        notes: col(["notes", "note"]),
      };
      if (idx.producer < 0) throw new Error("CSV must have a 'producer' column.");
      const cell = (row: string[], i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");
      const intOrNull = (s: string) => {
        const n = parseInt(s.replace(/[^0-9-]/g, ""), 10);
        return Number.isFinite(n) ? n : null;
      };
      let imported = 0;
      let bottles = 0;
      let assigned = 0;
      const skipped: string[] = [];
      for (let r = 1; r < rows.length && r <= 1000; r++) {
        const row = rows[r] ?? [];
        const producer = cell(row, idx.producer);
        if (!producer) {
          skipped.push(`Row ${r + 1}: no producer`);
          continue;
        }
        const qty = intOrNull(cell(row, idx.quantity)) ?? 1;
        const priceRaw = cell(row, idx.price).replace(/[$,]/g, "");
        const price = priceRaw ? Math.round(parseFloat(priceRaw) * 100) : null;
        const [wine] = await db
          .insert(schema.wines)
          .values({
            producer: producer.slice(0, 120),
            name: cell(row, idx.name).slice(0, 120),
            vintage: intOrNull(cell(row, idx.vintage)),
            region: cell(row, idx.region).slice(0, 120),
            varietal: cell(row, idx.varietal).slice(0, 120),
            quantity: Math.max(0, Math.min(10000, qty)),
            bottleSizeMl: intOrNull(cell(row, idx.size)) ?? 750,
            purchasePriceCents: price !== null && Number.isFinite(price) ? price : null,
            purchaseSource: cell(row, idx.source).slice(0, 120),
            purchaseDate: /^\d{4}-\d{2}-\d{2}$/.test(cell(row, idx.purchaseDate))
              ? cell(row, idx.purchaseDate)
              : null,
            drinkFromYear: intOrNull(cell(row, idx.drinkFrom)),
            drinkToYear: intOrNull(cell(row, idx.drinkTo)),
            notes: cell(row, idx.notes).slice(0, 2000),
          })
          .returning();
        if (!wine) continue;
        imported++;
        bottles += wine.quantity;
        if (args.autoAssign) {
          assigned += (await autoAssign(db, wine, wine.quantity)).length;
        }
      }
      await logActivity(db, "import", `Imported ${imported} wine(s), ${bottles} bottle(s)`, assigned ? `${assigned} placed in slots` : "");
      ctx.invalidateQueries();
      return { imported, bottles, assigned, skipped: skipped.slice(0, 20) };
    },
  }),
} satisfies ActionsModule;
