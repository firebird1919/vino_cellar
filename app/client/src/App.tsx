import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Wine = State["wines"][number];
type Delivery = State["deliveries"][number];
type Tasting = State["tastings"][number];
type Location = State["locations"][number];
type Slot = State["slots"][number];
type SavedList = State["lists"][number];
type Priority = State["settings"]["priorities"][number];

type Tab = "home" | "cellar" | "deliveries" | "slots" | "drink" | "journal" | "lists" | "insights" | "more";
type Sheet =
  | { kind: "wine"; wine?: Wine }
  | { kind: "delivery"; delivery?: Delivery }
  | { kind: "tasting"; tasting?: Tasting }
  | { kind: "open"; wine: Wine }
  | { kind: "receive"; delivery: Delivery }
  | { kind: "location"; location?: Location }
  | { kind: "slot"; location: Location; shelf: number; position: number; slot?: Slot }
  | { kind: "import" }
  | { kind: "ask" }
  | { kind: "scan" }
  | { kind: "addToList"; wine: Wine }
  | null;

const label = (w: { producer: string; name: string; vintage: number | null }) =>
  [w.producer, w.name].filter(Boolean).join(" — ");
const money = (cents: number | null) =>
  cents === null ? "" : `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const sizeLabel = (ml: number) => (ml === 750 ? "750ml" : ml >= 1000 ? `${ml / 1000}L` : `${ml}ml`);
const today = () => new Date().toISOString().slice(0, 10);

type DrinkStatus = "past" | "now" | "soon" | "hold" | "unknown";
function drinkStatus(w: Wine): DrinkStatus {
  const y = new Date().getFullYear();
  if (w.drinkFromYear === null && w.drinkToYear === null) return "unknown";
  if (w.drinkToYear !== null && y > w.drinkToYear) return "past";
  if (w.drinkFromYear !== null && y < w.drinkFromYear)
    return w.drinkFromYear - y <= 2 ? "soon" : "hold";
  return "now";
}
const STATUS_META: Record<DrinkStatus, { text: string; cls: string }> = {
  past: { text: "Past its peak", cls: "bg-[#4a2320] text-[#f0a08e]" },
  now: { text: "Ready to drink", cls: "bg-[#173d2e] text-[#7fd6ae]" },
  soon: { text: "Opening soon", cls: "bg-[#453311] text-[#eec27a]" },
  hold: { text: "Hold", cls: "bg-[#453311] text-[#eec27a]" },
  unknown: { text: "Window not set", cls: "bg-[var(--surface2)] text-[var(--dim)]" },
};

const PRIORITY_META: Record<Priority, { title: string; blurb: string }> = {
  know: { title: "Know what I have", blurb: "Every bottle, every slot, at a glance" },
  peak: { title: "Drink every bottle at its peak", blurb: "Windows tracked, urgency first" },
  diversify: { title: "Diversify my collection", blurb: "See concentration and gaps" },
  buy: { title: "Buy with intention", blurb: "Wishlist first, impulse last" },
  remember: { title: "Remember what I've opened", blurb: "The journal keeps the story" },
};

const SPARKLING_WORDS = ["champagne","prosecco","cava","sparkling","crémant","cremant","sekt","pet-nat","pét-nat"];
const WHITE_WORDS = ["chardonnay","sauvignon","riesling","pinot grigio","pinot gris","chenin","albari","viognier","gewurz","muscat","blanc de","white","grüner","gruner","semillon","sémillon","marsanne","roussanne","vermentino","godello","verdejo","torront","chablis","sancerre","muscadet","soave","pinot blanc","fiano","assyrtiko"];
const RED_WORDS = ["cabernet","merlot","pinot noir","syrah","shiraz","grenache","tempranillo","sangiovese","nebbiolo","malbec","zinfandel","mourvedre","carmenere","petit verdot","barbera","dolcetto","aglianico","touriga","red blend","tannat","petite sirah","gamay","corvina","montepulciano","primitivo"];
function wineType(w: { varietal: string; name: string }): string {
  const hay = `${w.varietal} ${w.name}`.toLowerCase();
  if (SPARKLING_WORDS.some((k) => hay.includes(k))) return "sparkling";
  if (hay.includes("rosé") || hay.includes("rose wine")) return "rosé";
  if (RED_WORDS.some((k) => hay.includes(k))) return "red";
  if (WHITE_WORDS.some((k) => hay.includes(k))) return "white";
  return "other";
}
function urgencyRank(w: Wine): number {
  const st = drinkStatus(w);
  const base = { past: 0, now: 1, soon: 2, hold: 3, unknown: 4 }[st];
  return base * 10000 + (w.drinkToYear ?? w.drinkFromYear ?? 9999);
}
function pillText(w: Wine): string {
  const st = drinkStatus(w);
  const y = new Date().getFullYear();
  if (st === "past") return w.drinkToYear ? `Past peak · was by ${w.drinkToYear}` : "Past its peak";
  if (st === "now") return w.drinkToYear !== null && w.drinkToYear - y <= 1 ? `Drink by ${w.drinkToYear}` : "Ready to drink";
  if (st === "soon" || st === "hold") return w.drinkFromYear ? `Hold until ${w.drinkFromYear}` : "Hold";
  return "Window not set";
}

/** Segmented drink-window bar: too young (amber) / in window (green) /
 *  past peak (red), with a Today marker. */
function DrinkTimeline({ wine, showToday = false }: { wine: Wine; showToday?: boolean }) {
  const { drinkFromYear: from, drinkToYear: to } = wine;
  if (from === null && to === null) {
    return (
      <p className="mt-2 text-xs italic text-[var(--dim)]">
        Drink window not set — ask Muse in chat to research this wine.
      </p>
    );
  }
  const y = new Date().getFullYear() + (new Date().getMonth() / 12);
  const lo = Math.min(wine.vintage ?? (from ?? y) - 5, (from ?? y) - 2, y - 1);
  const hi = Math.max((to ?? y) + Math.max(3, ((to ?? y) - (from ?? y)) * 0.35), y + 1);
  const pct = (yr: number) => Math.max(0, Math.min(100, ((yr - lo) / (hi - lo)) * 100));
  const fromPct = from !== null ? pct(from) : 0;
  const toPct = to !== null ? pct(to + 1) : 100;
  const todayPct = pct(y);
  return (
    <div className="mt-3" aria-label={`Drink window ${from ?? "…"} to ${to ?? "…"}, today ${new Date().getFullYear()}`}>
      <div className="relative h-1.5 rounded-full">
        <div className="absolute inset-y-0 left-0 rounded-l-full bg-[#d9a441]" style={{ width: `${fromPct}%` }} />
        <div className="absolute inset-y-0 bg-[#57b08a]" style={{ left: `${fromPct}%`, width: `${Math.max(0, toPct - fromPct)}%` }} />
        <div className="absolute inset-y-0 right-0 rounded-r-full bg-[#d95f4e]" style={{ width: `${Math.max(0, 100 - toPct)}%` }} />
        <div
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--bg)] bg-[var(--text)]"
          style={{ left: `${todayPct}%` }}
        />
      </div>
      {showToday && (
        <div className="relative mt-1 h-4 text-[11px] text-[var(--dim)]">
          <span className="absolute -translate-x-1/2" style={{ left: `${Math.max(6, Math.min(94, todayPct))}%` }}>Today</span>
        </div>
      )}
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const [tab, setTab] = useState<Tab>("home");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [cellarQuery, setCellarQuery] = useState("");
  const [highlight, setHighlight] = useState("");

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const done = (msg: string) => {
    refresh();
    setSheet(null);
    setToast(msg);
  };
  const go = (t: Tab) => setTab(t);
  const findWine = (q: string) => { setCellarQuery(q); setTab("cellar"); };
  const showSlot = (address: string) => { setHighlight(address); setTab("slots"); };

  if (state.isPending) {
    return (
      <div className="min-h-dvh bg-[var(--bg)] px-5 py-16 text-center">
        <p className="font-serif text-3xl italic text-[var(--text)]">Opening the cellar…</p>
      </div>
    );
  }
  if (state.isError || !state.data) {
    return (
      <div className="min-h-dvh bg-[var(--bg)] px-5 py-16 text-center">
        <p className="font-serif text-3xl italic text-[var(--text)]">The cellar door stuck.</p>
        <p className="mt-2 text-sm text-[var(--dim)]">{state.error?.message ?? "Could not load."}</p>
        <button
          className="mt-5 rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]"
          onClick={() => state.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }

  const data = state.data;
  const pending = data.deliveries.filter((d) => d.status === "pending");
  const drinkNow = data.wines.filter((w) => w.quantity > 0 && ["past", "now"].includes(drinkStatus(w)));

  const addSheet: Sheet =
    tab === "deliveries" ? { kind: "delivery" }
    : tab === "journal" ? { kind: "tasting" }
    : tab === "slots" ? { kind: "location" }
    : { kind: "wine" };

  const bottom: { id: Tab; text: string; badge?: number }[] = [
    { id: "home", text: "Home" },
    { id: "cellar", text: "Cellar", badge: pending.length || undefined },
    { id: "drink", text: "Drink", badge: drinkNow.length || undefined },
    { id: "more", text: "More" },
  ];
  const bottomActive = (id: Tab) =>
    tab === id || (id === "more" && ["deliveries", "slots", "journal", "lists", "insights"].includes(tab));

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <header className="mx-auto flex max-w-3xl items-center gap-2 px-4 pt-4">
        <button
          className="flex min-w-0 items-center gap-2 rounded-full bg-[var(--surface)] py-2.5 pl-3 pr-4 ring-1 ring-[var(--border)]"
          onClick={() => go("home")}
          aria-label="My Collection, go home"
        >
          <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] text-sm font-bold text-[var(--on-accent)]">◆</span>
          <span className="truncate font-semibold">My Collection</span>
        </button>
        <div className="ml-auto flex shrink-0 gap-2">
          <button
            aria-label="Scan a label with Muse"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface)] text-lg ring-1 ring-[var(--border)]"
            onClick={() => setSheet({ kind: "scan" })}
          >
            ◎
          </button>
          <button
            className="rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]"
            onClick={() => setSheet(addSheet)}
          >
            + Add
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-36 pt-4">
        {tab === "home" && (
          <HomeTab data={data} open={setSheet} done={done} go={go} findWine={findWine} />
        )}
        {tab === "cellar" && (
          <CellarTab data={data} open={setSheet} done={done} goSlots={() => go("slots")} showSlot={showSlot} externalQuery={cellarQuery} />
        )}
        {tab === "deliveries" && <DeliveriesTab data={data} open={setSheet} done={done} />}
        {tab === "slots" && <SlotsTab data={data} open={setSheet} done={done} highlight={highlight} setHighlight={setHighlight} />}
        {tab === "drink" && <DrinkTab data={data} open={setSheet} />}
        {tab === "journal" && <JournalTab data={data} open={setSheet} done={done} />}
        {tab === "lists" && <ListsTab data={data} done={done} />}
        {tab === "insights" && <InsightsTab data={data} go={go} />}
        {tab === "more" && <MoreTab data={data} open={setSheet} done={done} go={go} />}
      </main>

      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-28 z-40 mx-auto max-w-md rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 text-center font-semibold text-[var(--on-accent)] shadow-lg"
        >
          {toast}
        </div>
      )}

      <nav
        aria-label="Sections"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[#141210]/95 backdrop-blur"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-[1fr_1fr_1.5fr_1fr_1fr] items-center px-2">
          {bottom.slice(0, 2).map((t) => (
            <button
              key={t.id}
              aria-current={bottomActive(t.id) ? "page" : undefined}
              className={`relative py-3.5 text-sm ${bottomActive(t.id) ? "font-bold text-[var(--accent)]" : "text-[var(--dim)]"}`}
              onClick={() => go(t.id)}
            >
              {t.text}
              {t.badge !== undefined && (
                <span className="ml-1 inline-block -translate-y-0.5 rounded-full bg-[var(--wine)] px-1.5 align-middle text-[11px] font-bold text-white">
                  {t.badge}
                </span>
              )}
            </button>
          ))}
          <button
            className="mx-1 my-2 rounded-full bg-[var(--accent)] py-3 font-bold text-[var(--on-accent)] shadow-lg"
            onClick={() => setSheet({ kind: "ask" })}
            aria-label="Ask Muse, your cellar connector"
          >
            ✦ Ask Muse
          </button>
          {bottom.slice(2).map((t) => (
            <button
              key={t.id}
              aria-current={bottomActive(t.id) ? "page" : undefined}
              className={`relative py-3.5 text-sm ${bottomActive(t.id) ? "font-bold text-[var(--accent)]" : "text-[var(--dim)]"}`}
              onClick={() => go(t.id)}
            >
              {t.text}
              {t.badge !== undefined && (
                <span className="ml-1 inline-block -translate-y-0.5 rounded-full bg-[var(--wine)] px-1.5 align-middle text-[11px] font-bold text-white">
                  {t.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>

      {sheet && (
        <SheetShell onClose={() => setSheet(null)}>
          {sheet.kind === "wine" && <WineForm wine={sheet.wine} data={data} done={done} />}
          {sheet.kind === "delivery" && <DeliveryForm delivery={sheet.delivery} done={done} />}
          {sheet.kind === "tasting" && <TastingForm tasting={sheet.tasting} done={done} />}
          {sheet.kind === "open" && <OpenBottleForm wine={sheet.wine} done={done} />}
          {sheet.kind === "receive" && (
            <ReceiveForm delivery={sheet.delivery} data={data} done={done} />
          )}
          {sheet.kind === "location" && <LocationForm location={sheet.location} done={done} />}
          {sheet.kind === "slot" && (
            <SlotForm
              location={sheet.location}
              shelf={sheet.shelf}
              position={sheet.position}
              slot={sheet.slot}
              data={data}
              done={done}
              open={setSheet}
            />
          )}
          {sheet.kind === "import" && <ImportForm done={done} />}
          {sheet.kind === "ask" && <AskSheet done={done} open={setSheet} />}
          {sheet.kind === "scan" && <ScanSheet done={done} />}
          {sheet.kind === "addToList" && <AddToListForm wine={sheet.wine} data={data} done={done} />}
        </SheetShell>
      )}
    </div>
  );
}

// ---------- shared bits ----------
function SheetShell({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" role="dialog" aria-modal="true">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:rounded-3xl">
        <div className="mb-3 flex justify-end">
          <button
            aria-label="Close"
            className="rounded-full bg-[var(--surface2)] px-3 py-1.5 text-sm"
            onClick={onClose}
          >
            ✕ Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label: text, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">
        {text}
      </span>
      {children}
    </label>
  );
}

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-[var(--text)]";
const primaryCls =
  "w-full rounded-full bg-[var(--accent)] py-3 font-semibold text-[var(--on-accent)] disabled:opacity-50";
const ghostCls =
  "rounded-full bg-[var(--surface2)] px-3.5 py-2 text-sm font-medium text-[var(--text)]";

function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm font-medium text-[var(--danger)]">
      {error instanceof Error ? error.message : "Something went wrong — try again."}
    </p>
  );
}

function ConfirmButton({
  text,
  confirmText,
  onConfirm,
  className,
}: {
  text: string;
  confirmText: string;
  onConfirm: () => void;
  className?: string;
}) {
  const [arming, setArming] = useState(false);
  useEffect(() => {
    if (!arming) return;
    const t = setTimeout(() => setArming(false), 4000);
    return () => clearTimeout(t);
  }, [arming]);
  return (
    <button
      className={className ?? ghostCls}
      onClick={() => (arming ? onConfirm() : setArming(true))}
    >
      {arming ? confirmText : text}
    </button>
  );
}

function EmptyState({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius)] bg-[var(--surface)] px-5 py-10 text-center ring-1 ring-[var(--border)]">
      <p className="font-serif text-2xl italic">{title}</p>
      <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--dim)]">{body}</p>
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

function StatusChip({ wine }: { wine: Wine }) {
  const meta = STATUS_META[drinkStatus(wine)];
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.cls}`}>
      {pillText(wine)}
    </span>
  );
}

function windowText(w: { drinkFromYear: number | null; drinkToYear: number | null }) {
  if (w.drinkFromYear === null && w.drinkToYear === null) return "";
  return `Drink ${w.drinkFromYear ?? "…"}–${w.drinkToYear ?? "…"}`;
}

// ---------- Cellar ----------
function CellarTab({
  data,
  open,
  done,
  goSlots,
  showSlot,
  externalQuery,
}: {
  data: State;
  open: (s: Sheet) => void;
  done: (msg: string) => void;
  goSlots: () => void;
  showSlot: (address: string) => void;
  externalQuery: string;
}) {
  const [query, setQuery] = useState(externalQuery);
  useEffect(() => { if (externalQuery) setQuery(externalQuery); }, [externalQuery]);
  const [region, setRegion] = useState("");
  const [varietal, setVarietal] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState("producer");
  const [filterName, setFilterName] = useState("");
  const saveFilter = useMutation({
    mutationFn: () => api.saveFilter({ name: filterName.trim(), query, region, varietal, status, type }),
    onSuccess: () => { setFilterName(""); done("Filter saved."); },
  });
  const deleteFilter = useMutation({
    mutationFn: (id: number) => api.deleteSavedFilter({ id }),
    onSuccess: () => done("Saved filter deleted."),
  });

  const place = useMutation({
    mutationFn: (wineId: number) => api.autoAssignWine({ wineId, locationId: null }),
    onSuccess: (r) =>
      done(
        r.assignedSlots.length
          ? `Placed at ${r.assignedSlots.join(", ")}${r.unplaced ? ` — ${r.unplaced} still unplaced (no open slots)` : ""}`
          : "No open slots available.",
      ),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteWine({ id }),
    onSuccess: () => done("Wine removed from the cellar."),
  });
  const setup = useMutation({
    mutationFn: () => api.setupCabinets({}),
    onSuccess: () => done("Left and Right Vinotemp cabinets are ready — ~155 bottles each. Adjust anytime in Slots."),
  });

  const regions = useMemo(
    () => [...new Set(data.wines.map((w) => w.region).filter(Boolean))].sort(),
    [data.wines],
  );
  const varietals = useMemo(
    () => [...new Set(data.wines.map((w) => w.varietal).filter(Boolean))].sort(),
    [data.wines],
  );

  const wines = useMemo(() => {
    const q = query.toLowerCase();
    const filtered = data.wines.filter(
      (w) =>
        (!q ||
          `${w.producer} ${w.name} ${w.region} ${w.varietal} ${w.tags} ${wineType(w)} ${w.vintage ?? ""} ${w.slots.join(" ")}`
            .toLowerCase()
            .includes(q)) &&
        (!region || w.region === region) &&
        (!varietal || w.varietal === varietal) &&
        (!type || wineType(w) === type) &&
        (!status || drinkStatus(w) === status),
    );
    const by: Record<string, (a: Wine, b: Wine) => number> = {
      producer: (a, b) => a.producer.localeCompare(b.producer) || (a.vintage ?? 0) - (b.vintage ?? 0),
      vintage: (a, b) => (a.vintage ?? 9999) - (b.vintage ?? 9999),
      quantity: (a, b) => b.quantity - a.quantity,
      window: (a, b) => (a.drinkToYear ?? 9999) - (b.drinkToYear ?? 9999),
      value: (a, b) =>
        (b.purchasePriceCents ?? 0) * b.quantity - (a.purchasePriceCents ?? 0) * a.quantity,
    };
    return [...filtered].sort(by[sort] ?? by.producer);
  }, [data.wines, query, region, varietal, status, type, sort]);

  const exportCsv = () => {
    const esc = (v: string | number | null) => {
      const s = v === null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      "producer,name,vintage,region,varietal,quantity,bottle_size_ml,price,source,purchase_date,drink_from,drink_to,slots,notes",
      ...data.wines.map((w) =>
        [
          w.producer, w.name, w.vintage, w.region, w.varietal, w.quantity, w.bottleSizeMl,
          w.purchasePriceCents === null ? "" : (w.purchasePriceCents / 100).toFixed(2),
          w.purchaseSource, w.purchaseDate, w.drinkFromYear, w.drinkToYear,
          w.slots.join(" "), w.notes,
        ].map(esc).join(","),
      ),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "wine-cellar.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (data.wines.length === 0) {
    return (
      <div className="space-y-4">
        {data.locations.length === 0 && (
          <EmptyState
            title="Two cabinets, ready when you are"
            body="Example setup: two Vinotemp EL-142SDST coolers, modeled as Left and Right: 15 shelves each (upper zone 7×11, lower 6×11 + 2 half-display ×6), ~155 bottles per unit, addresses like L-U3-07. Everything is editable in the Slots tab."
          >
            <button className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]" onClick={() => setup.mutate()} disabled={setup.isPending}>
              Set up Left & Right cabinets
            </button>
          </EmptyState>
        )}
        <EmptyState
          title="The racks are empty — for now"
          body="No bottles on file yet. Add your first wine, record a delivery that's on its way, or import a spreadsheet. You can also just tell Muse in chat: “add 6 bottles of … and put them in open slots.”"
        >
          <button className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]" onClick={() => open({ kind: "wine" })}>
            Add a bottle
          </button>
          <button className={ghostCls} onClick={() => open({ kind: "delivery" })}>
            Record a delivery
          </button>
          <button className={ghostCls} onClick={() => open({ kind: "import" })}>
            Import CSV
          </button>
          <button className={ghostCls} onClick={() => open({ kind: "scan" })}>
            ◎ Send label photos to Muse
          </button>
        </EmptyState>
        <ErrorText error={setup.error} />
      </div>
    );
  }

  const exportWineList = () => {
    const lines = [
      "My Collection — wine list",
      "",
      ...data.wines.map((w) =>
        `${w.vintage ?? "NV"} ${label(w)} ×${w.quantity}` +
        `${w.region ? ` · ${w.region}` : ""}${windowText(w) ? ` · ${windowText(w)}` : ""}` +
        `${w.slots.length ? ` · ${w.slots.join(", ")}` : ""}`),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url; a.download = "wine-list.txt"; a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-3">
      <h1 className="font-serif text-4xl italic">Cellar</h1>
      <input
        {...FIELDS.saveFilter.query}
        aria-label="Search wines"
        className={inputCls}
        placeholder="Search producer, region, grape, tag, slot (R-U3)…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <select aria-label="Filter by region" className={inputCls} value={region} onChange={(e) => setRegion(e.target.value)}>
          <option value="">All regions</option>
          {regions.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select aria-label="Filter by varietal" className={inputCls} value={varietal} onChange={(e) => setVarietal(e.target.value)}>
          <option value="">All varietals</option>
          {varietals.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        <select aria-label="Filter by drink status" className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any window</option>
          <option value="past">Past window</option>
          <option value="now">Drink now</option>
          <option value="soon">Opening soon</option>
          <option value="hold">Hold</option>
          <option value="unknown">No window set</option>
        </select>
        <select aria-label="Filter by type" className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          <option value="red">Red</option>
          <option value="white">White</option>
          <option value="sparkling">Sparkling</option>
          <option value="rosé">Rosé</option>
          <option value="other">Other</option>
        </select>
        <select aria-label="Sort wines" className={inputCls} value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="producer">Sort: producer</option>
          <option value="vintage">Sort: vintage</option>
          <option value="quantity">Sort: quantity</option>
          <option value="window">Sort: window ends</option>
          <option value="value">Sort: value</option>
        </select>
      </div>

      {(data.savedFilters.length > 0 || query || region || varietal || status || type) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {data.savedFilters.map((f) => (
            <span key={f.id} className="flex items-center rounded-full bg-[var(--surface2)] pl-3 pr-1 py-1 text-xs font-semibold">
              <button onClick={() => { setQuery(f.query); setRegion(f.region); setVarietal(f.varietal); setStatus(f.status); setType(f.type); }}>{f.name}</button>
              <button aria-label={`Delete saved filter ${f.name}`} className="ml-1 flex h-6 w-6 items-center justify-center rounded-full text-[var(--dim)]" onClick={() => deleteFilter.mutate(f.id)}>×</button>
            </span>
          ))}
          <input {...FIELDS.saveFilter.name} aria-label="Saved filter name" className="w-36 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm" placeholder="Filter name…" value={filterName} onChange={(e) => setFilterName(e.target.value)} />
          <button className="rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs font-semibold disabled:opacity-40" disabled={!filterName.trim() || saveFilter.isPending} onClick={() => saveFilter.mutate()}>
            Save filter
          </button>
        </div>
      )}
      {wines.length === 0 && (
        <p className="py-8 text-center text-sm text-[var(--dim)]">No wines match those filters.</p>
      )}
      {wines.map((w) => (
        <article key={w.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-serif text-lg leading-snug">
                <span className="text-[var(--brass)]">{w.vintage ?? "NV"}</span> {label(w)}
              </h3>
              <p className="text-sm text-[var(--dim)]">
                {[w.region, w.varietal, wineType(w), sizeLabel(w.bottleSizeMl)].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-serif text-2xl italic leading-none">×{w.quantity}</p>
              <div className="mt-1"><StatusChip wine={w} /></div>
            </div>
          </div>
          {w.photoUrl && (
            <img src={w.photoUrl} alt={`Label of ${label(w)}`} className="mt-3 max-h-44 w-auto rounded-xl object-cover" loading="lazy" />
          )}
          <DrinkTimeline wine={w} />
          <p className="mt-2 text-sm text-[var(--dim)]">
            {[
              windowText(w),
              w.purchasePriceCents !== null ? `${money(w.purchasePriceCents)}/btl` : "",
              w.purchaseSource,
              w.purchaseDate ?? "",
            ].filter(Boolean).join(" · ")}
          </p>
          {w.slots.length > 0 ? (
            <p className="mt-2 flex flex-wrap gap-1.5">
              {w.slots.map((s) => (
                <button key={s} className="rounded-md bg-[var(--surface2)] px-2 py-1 font-mono text-xs font-semibold" onClick={() => showSlot(s)} aria-label={`Slot ${s}, highlight on slot map`}>
                  {s}
                </button>
              ))}
              {w.quantity > w.slots.length && (
                <span className="px-1 py-1 text-xs text-[var(--danger)]">
                  {w.quantity - w.slots.length} unplaced
                </span>
              )}
            </p>
          ) : (
            w.quantity > 0 && <p className="mt-2 text-xs font-medium text-[var(--danger)]">Not placed in a slot yet</p>
          )}
          {w.tags && (
            <p className="mt-2 flex flex-wrap gap-1.5">
              {w.tags.split(",").map((t) => t.trim()).filter(Boolean).map((t) => (
                <button key={t} className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-medium text-[var(--accent)]" onClick={() => setQuery(t)}>{t}</button>
              ))}
            </p>
          )}
          {w.notes && <p className="mt-2 text-sm">{w.notes}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {w.quantity > 0 && (
              <button className="rounded-full bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold text-[var(--on-accent)]" onClick={() => open({ kind: "open", wine: w })}>
                Open a bottle
              </button>
            )}
            {w.quantity > w.slots.length && data.locations.length > 0 && (
              <button className={ghostCls} onClick={() => place.mutate(w.id)} disabled={place.isPending}>
                Place in open slots
              </button>
            )}
            <button className={ghostCls} onClick={() => open({ kind: "addToList", wine: w })}>Add to list</button>
            <button className={ghostCls} onClick={() => open({ kind: "wine", wine: w })}>Edit</button>
            <ConfirmButton text="Remove" confirmText="Tap again to remove" onConfirm={() => remove.mutate(w.id)} />
          </div>
        </article>
      ))}
      <ErrorText error={place.error ?? remove.error} />
      <div className="flex gap-2 pt-2">
        <button className={ghostCls} onClick={() => open({ kind: "import" })}>Import CSV</button>
        <button className={ghostCls} onClick={exportCsv}>Export CSV</button>
        <button className={ghostCls} onClick={exportWineList}>Export wine list</button>
        <button className={ghostCls} onClick={goSlots}>Slot map</button>
      </div>
    </div>
  );
}

// ---------- Deliveries ----------
function DeliveriesTab({
  data,
  open,
  done,
}: {
  data: State;
  open: (s: Sheet) => void;
  done: (msg: string) => void;
}) {
  const cancel = useMutation({
    mutationFn: (id: number) => api.cancelDelivery({ id }),
    onSuccess: () => done("Delivery cancelled."),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteDelivery({ id }),
    onSuccess: () => done("Delivery record deleted."),
  });
  const pending = data.deliveries.filter((d) => d.status === "pending");
  const history = data.deliveries.filter((d) => d.status !== "pending");

  if (data.deliveries.length === 0) {
    return (
      <EmptyState
        title="Nothing in transit"
        body="When you order wine, record it here as a pending delivery. When the box arrives — even with no reception at the garage — one tap marks it received and assigns open slots. Or tell Muse: “the Outpost delivery arrived, put it in open slots.”"
      >
        <button className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]" onClick={() => open({ kind: "delivery" })}>
          Record a pending delivery
        </button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-3">
      <h1 className="font-serif text-4xl italic">Deliveries</h1>
      {pending.length === 0 && (
        <p className="py-4 text-center text-sm text-[var(--dim)]">No pending deliveries. Everything ordered has arrived.</p>
      )}
      {pending.map((d) => (
        <article key={d.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-serif text-lg leading-snug">
                <span className="text-[var(--brass)]">{d.vintage ?? "NV"}</span> {label(d)}
              </h3>
              <p className="text-sm text-[var(--dim)]">
                {[d.region, d.varietal, sizeLabel(d.bottleSizeMl)].filter(Boolean).join(" · ")}
              </p>
            </div>
            <p className="shrink-0 font-serif text-2xl italic leading-none">×{d.quantity}</p>
          </div>
          <p className="mt-2 text-sm text-[var(--dim)]">
            {[
              d.purchaseSource,
              d.orderedDate ? `ordered ${d.orderedDate}` : "",
              d.expectedDate ? `expected ${d.expectedDate}${d.expectedDate < today() ? " — OVERDUE" : ""}` : "",
              d.purchasePriceCents !== null ? `${money(d.purchasePriceCents)}/btl` : "",
              windowText(d),
            ].filter(Boolean).join(" · ")}
          </p>
          {d.notes && <p className="mt-2 text-sm">{d.notes}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)]" onClick={() => open({ kind: "receive", delivery: d })}>
              Mark received + assign slots
            </button>
            <button className={ghostCls} onClick={() => open({ kind: "delivery", delivery: d })}>Edit</button>
            <ConfirmButton text="Cancel order" confirmText="Tap again to cancel" onConfirm={() => cancel.mutate(d.id)} />
          </div>
        </article>
      ))}
      <ErrorText error={cancel.error ?? remove.error} />
      {history.length > 0 && (
        <details className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
          <summary className="cursor-pointer font-medium">Past deliveries ({history.length})</summary>
          <ul className="mt-3 space-y-2 text-sm">
            {history.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2">
                <span>
                  {d.vintage ?? "NV"} {label(d)} ×{d.quantity}{" "}
                  <span className="text-[var(--dim)]">
                    — {d.status}{d.receivedDate ? ` ${d.receivedDate}` : ""}
                  </span>
                </span>
                <ConfirmButton text="Delete" confirmText="Confirm?" onConfirm={() => remove.mutate(d.id)} className="shrink-0 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs font-medium" />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// ---------- Slots ----------
function shelfLabel(location: Location, shelf: number) {
  const zone = location.shelves[shelf]?.zone ?? "lower";
  const idx = location.shelves.slice(0, shelf + 1).filter((sh) => sh.zone === zone).length;
  return `${zone === "upper" ? "U" : "L"}${idx}`;
}
function slotAddr(location: Location, shelf: number, position: number) {
  return `${location.code}-${shelfLabel(location, shelf)}-${String(position + 1).padStart(2, "0")}`;
}

function CabinetElevation({
  location, data, open, highlightSet, mini, onFocus,
}: {
  location: Location;
  data: State;
  open: (s: Sheet) => void;
  highlightSet: Set<string>;
  mini?: boolean;
  onFocus?: () => void;
}) {
  const slotAt = new Map(
    data.slots.filter((s) => s.locationId === location.id).map((s) => [`${s.shelf}:${s.position}`, s]),
  );
  const wineOf = new Map(data.wines.map((w) => [w.id, w]));
  const maxSlots = Math.max(1, ...location.shelves.map((sh) => sh.slots));
  return (
    <div className="rounded-[var(--radius)] bg-[#141210] p-2.5 ring-1 ring-[var(--border)]">
      <button className="mb-2 flex w-full items-baseline justify-between gap-2 px-1 text-left" onClick={onFocus} aria-label={`${location.name} cabinet, ${location.occupied} of ${location.capacity} bottles${mini ? ", tap to enlarge" : ""}`}>
        <span className={`font-serif italic ${mini ? "text-lg" : "text-2xl"}`}>{location.name}</span>
        <span className="text-xs text-[var(--dim)]">{location.occupied}/{location.capacity}{mini ? " · enlarge ›" : ""}</span>
      </button>
      <div className="rounded-xl bg-[var(--surface)] p-2 ring-1 ring-inset ring-[var(--border)]">
        {location.shelves.map((sh, shelf) => {
          const prevZone = shelf > 0 ? location.shelves[shelf - 1]?.zone : null;
          const zoneHead = sh.zone !== prevZone;
          const setTemp = sh.zone === "upper" ? location.upperTempF : location.lowerTempF;
          const designation = sh.zone === "upper" ? location.upperDesignation : location.lowerDesignation;
          return (
            <div key={shelf}>
              {zoneHead && (
                <div className={`flex items-baseline justify-between gap-2 border-[var(--border)] ${shelf > 0 ? "mt-2 border-t pt-1.5" : ""}`}>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                    {sh.zone === "upper" ? "Upper" : "Lower"}{designation ? ` · ${designation}` : ""}{setTemp !== null ? ` · ${setTemp}°F` : ""}
                  </span>
                  {!mini && (
                    <span className="text-[11px] text-[var(--dim)]">
                      {sh.zone === "upper" ? `${location.upperOccupied}/${location.upperCapacity}` : `${location.lowerOccupied}/${location.lowerCapacity}`}
                    </span>
                  )}
                </div>
              )}
              <div className="flex items-center gap-1 py-[2px]">
                {!mini && (
                  <span className="w-7 shrink-0 text-right font-mono text-[11px] font-semibold text-[var(--dim)]">
                    {shelfLabel(location, shelf)}
                  </span>
                )}
                <div className="grid flex-1 gap-[3px]" style={{ gridTemplateColumns: `repeat(${maxSlots}, minmax(0, 1fr))` }}>
                  {Array.from({ length: sh.slots }, (_, position) => {
                    const slot = slotAt.get(`${shelf}:${position}`);
                    const wine = slot ? wineOf.get(slot.wineId) : undefined;
                    const address = slotAddr(location, shelf, position);
                    const highlighted = highlightSet.has(address);
                    const dimmed = highlightSet.size > 0 && !highlighted;
                    return (
                      <button
                        key={position}
                        aria-label={slot && wine ? `${address}: ${wine.vintage ?? "NV"} ${label(wine)}` : `${address}: empty`}
                        className={`flex items-center justify-center rounded-[4px] font-bold leading-none ${mini ? "aspect-square min-h-0 text-[7px]" : "aspect-[3/4] min-h-0 text-[10px]"} ${
                          highlighted
                            ? "bg-[var(--accent)] text-[var(--on-accent)] ring-2 ring-white"
                            : slot
                              ? "bg-[var(--wine)] text-white"
                              : "bg-[var(--slot-empty)] text-[var(--dim)] ring-1 ring-inset ring-[var(--border)]"
                        } ${dimmed ? "opacity-35" : ""}`}
                        onClick={() => open({ kind: "slot", location, shelf, position, slot })}
                      >
                        {mini ? (slot ? "●" : "·") : slot && wine ? (wine.vintage ? `’${String(wine.vintage).slice(2)}` : "NV") : "·"}
                      </button>
                    );
                  })}
                </div>
              </div>
              {sh.half && !mini && <p className="pl-8 text-[11px] italic text-[var(--dim)]">half display shelf</p>}
            </div>
          );
        })}
      </div>
      {location.note && <p className="px-1 pt-2 text-xs text-[var(--dim)]">{location.note}</p>}
    </div>
  );
}

function ClimateSection({ data, done }: { data: State; done: (m: string) => void }) {
  const [locationId, setLocationId] = useState<string>(data.locations[0] ? String(data.locations[0].id) : "");
  const [zone, setZone] = useState<"upper" | "lower" | "whole">("upper");
  const [temp, setTemp] = useState("");
  const [humidity, setHumidity] = useState("");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => api.addClimateReading({
      locationId: parseInt(locationId, 10), zone,
      tempF: temp.trim() ? parseFloat(temp) : null,
      humidityPct: humidity.trim() ? parseInt(humidity, 10) : null,
      recordedDate: date, note: note.trim(),
    }),
    onSuccess: () => { setTemp(""); setHumidity(""); setNote(""); done("Reading logged."); },
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteClimateReading({ id }),
    onSuccess: () => done("Reading deleted."),
  });
  if (data.locations.length === 0) return null;
  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold text-[var(--dim)]">Temperature & humidity log</h2>
      <p className="mt-1 text-sm text-[var(--dim)]">
        Manual readings only — no sensor is connected, so nothing here is live monitoring. Jot a
        reading when you check the displays (garage summers especially).
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)] sm:grid-cols-3">
        <Field label="Cabinet">
          <select className={inputCls} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
            {data.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </Field>
        <Field label="Zone">
          <select className={inputCls} value={zone} onChange={(e) => setZone(e.target.value as "upper" | "lower" | "whole")}>
            <option value="upper">Upper</option>
            <option value="lower">Lower</option>
            <option value="whole">Whole unit</option>
          </select>
        </Field>
        <Field label="Date"><input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Temp °F"><input {...FIELDS.addClimateReading.tempF} className={inputCls} inputMode="decimal" placeholder="55" value={temp} onChange={(e) => setTemp(e.target.value)} /></Field>
        <Field label="Humidity %"><input {...FIELDS.addClimateReading.humidityPct} className={inputCls} inputMode="numeric" placeholder="65" value={humidity} onChange={(e) => setHumidity(e.target.value)} /></Field>
        <Field label="Note"><input {...FIELDS.addClimateReading.note} className={inputCls} placeholder="optional" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="col-span-2 sm:col-span-3">
          {error && <p role="alert" className="mb-2 text-sm font-medium text-[var(--danger)]">{error}</p>}
          <ErrorText error={add.error ?? remove.error} />
          <button
            className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-40"
            disabled={add.isPending || !locationId}
            onClick={() => {
              if (!temp.trim() && !humidity.trim()) { setError("Enter a temperature, a humidity, or both."); return; }
              setError(null); add.mutate();
            }}
          >
            Log reading
          </button>
        </div>
      </div>
      {data.climateReadings.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--dim)]">No readings yet. Setpoints: Right-upper 51°F (whites), all other zones 55°F.</p>
      ) : (
        <ul className="mt-3 space-y-1.5 text-sm">
          {data.climateReadings.slice(0, 12).map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface)] px-3.5 py-2.5 ring-1 ring-[var(--border)]">
              <span>
                {r.recordedDate} · {r.locationName} {r.zone}
                {r.tempF !== null ? ` · ${r.tempF}°F` : ""}
                {r.humidityPct !== null ? ` · ${r.humidityPct}% RH` : ""}
                {r.note ? <span className="text-[var(--dim)]"> · {r.note}</span> : null}
              </span>
              <ConfirmButton text="Delete" confirmText="Confirm?" onConfirm={() => remove.mutate(r.id)} className="shrink-0 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs font-medium" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SlotsTab({
  data, open, done, highlight, setHighlight,
}: {
  data: State;
  open: (s: Sheet) => void;
  done: (msg: string) => void;
  highlight: string;
  setHighlight: (a: string) => void;
}) {
  const [focusId, setFocusId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const setup = useMutation({
    mutationFn: () => api.setupCabinets({}),
    onSuccess: () => done("Left and Right Vinotemp cabinets are ready — ~155 bottles each, ~310 total."),
  });

  if (data.locations.length === 0) {
    return (
      <div className="space-y-3">
        <h1 className="font-serif text-4xl italic">Cellars & fridges</h1>
        <EmptyState
          title="Set up the example two-fridge cellar"
          body="Left and Right EL-142SDST dual-zone coolers: upper zone 40–55°F (7 shelves × 11), lower zone 55–72°F (6 × 11 + 2 half-display × 6) — about 155 standard Bordeaux bottles per unit, ~310 across both. Example setpoints are seeded: Right-upper 51°F for whites, the other three zones 55°F — edit them to match your own cellar. Addresses read like R-U3-07."
        >
          <button className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]" onClick={() => setup.mutate()} disabled={setup.isPending}>
            Create Left & Right
          </button>
          <button className={ghostCls} onClick={() => open({ kind: "location" })}>Custom storage</button>
        </EmptyState>
        <ErrorText error={setup.error} />
      </div>
    );
  }

  const fridges = data.locations.filter((l) => l.kind === "fridge");
  const others = data.locations.filter((l) => l.kind !== "fridge");
  const focused = data.locations.find((l) => l.id === focusId) ?? null;
  const unplacedCount = data.wines.reduce((n, w) => n + Math.max(0, w.quantity - w.slots.length), 0);
  const totalCapacity = data.locations.reduce((n, l) => n + l.capacity, 0);
  const totalOccupied = data.locations.reduce((n, l) => n + l.occupied, 0);

  const q = (search || highlight).toLowerCase();
  const highlightSet = new Set<string>();
  if (q) {
    for (const w of data.wines) {
      const hay = `${w.producer} ${w.name} ${w.region} ${w.varietal} ${w.tags} ${w.vintage ?? ""}`.toLowerCase();
      for (const addr of w.slots) {
        if (addr.toLowerCase() === q || hay.includes(q)) highlightSet.add(addr);
      }
    }
    if (highlight && highlightSet.size === 0) highlightSet.add(highlight);
  }

  return (
    <div>
      <h1 className="font-serif text-4xl italic">Cellars & fridges</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">
        Front view of your cabinets, side by side like the garage. {totalOccupied} of ~{totalCapacity} slots filled
        {unplacedCount > 0 ? ` · ${unplacedCount} unplaced` : ""}. Tap a slot to see the bottle; tap a cabinet name to enlarge it.
      </p>
      <div className="mt-3 flex gap-2">
        <input
          aria-label="Find a bottle on the slot map"
          className={inputCls}
          placeholder="Find a bottle — producer, grape, or R-U3-07…"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setHighlight(""); }}
        />
        {(search || highlight) && (
          <button className={`${ghostCls} shrink-0`} onClick={() => { setSearch(""); setHighlight(""); }}>Clear</button>
        )}
      </div>
      {q && (
        <p className="mt-2 text-sm text-[var(--accent)]" role="status">
          {highlightSet.size > 0 ? `Highlighted: ${[...highlightSet].sort().join(", ")}` : "No placed bottle matches that search."}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className={`rounded-full px-4 py-2.5 font-medium ${focused === null ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)] ring-1 ring-[var(--border)]"}`}
          onClick={() => setFocusId(null)}
        >
          Both fridges
        </button>
        {data.locations.map((l) => (
          <button
            key={l.id}
            className={`rounded-full px-4 py-2.5 font-medium ${focused?.id === l.id ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)] ring-1 ring-[var(--border)]"}`}
            onClick={() => setFocusId(l.id)}
          >
            {l.name} · {l.occupied}/{l.capacity}
          </button>
        ))}
        <button className={ghostCls} onClick={() => open({ kind: "location" })}>+ Storage (bin / case / rack)</button>
        {focused && (
          <button className={ghostCls} onClick={() => open({ kind: "location", location: focused })}>{focused.name} settings</button>
        )}
      </div>

      {focused ? (
        <div className="mt-4">
          <CabinetElevation location={focused} data={data} open={open} highlightSet={highlightSet} />
          <p className="mt-3 text-center text-xs text-[var(--dim)]">
            U1 is the top shelf (removable for Champagne / magnums) · filled cells show the vintage ·
            whites, sparkling & rosé auto-place in Right-upper (51°F), everything else in the 55°F zones ·
            capacity is approximate for standard Bordeaux bottles
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 items-start gap-2">
          {(fridges.length > 0 ? fridges : data.locations).map((l) => (
            <CabinetElevation key={l.id} location={l} data={data} open={open} highlightSet={highlightSet} mini onFocus={() => setFocusId(l.id)} />
          ))}
        </div>
      )}

      {others.length > 0 && focused === null && (
        <>
          <h2 className="mb-2 mt-6 text-lg font-semibold text-[var(--dim)]">Bins, cases & racks</h2>
          <div className="grid grid-cols-2 items-start gap-2">
            {others.map((l) => (
              <CabinetElevation key={l.id} location={l} data={data} open={open} highlightSet={highlightSet} mini onFocus={() => setFocusId(l.id)} />
            ))}
          </div>
        </>
      )}
      <ClimateSection data={data} done={done} />
    </div>
  );
}

// ---------- Drink ----------
function DrinkTab({ data, open }: { data: State; open: (s: Sheet) => void }) {
  const wines = data.wines.filter((w) => w.quantity > 0).sort((a, b) => urgencyRank(a) - urgencyRank(b));
  const withWindow = wines.filter((w) => drinkStatus(w) !== "unknown");
  const noWindow = wines.filter((w) => drinkStatus(w) === "unknown");
  return (
    <div>
      <h1 className="font-serif text-4xl italic">At its peak, on time.</h1>
      <p className="mt-2 text-sm text-[var(--dim)]">
        Sorted by urgency — past peak first, then drink-by soonest, ready, and holding.
      </p>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--dim)]">
        <span><span className="mr-1.5 inline-block h-1.5 w-5 rounded-full bg-[#d9a441] align-middle" />Too young</span>
        <span><span className="mr-1.5 inline-block h-1.5 w-5 rounded-full bg-[#57b08a] align-middle" />In its window</span>
        <span><span className="mr-1.5 inline-block h-1.5 w-5 rounded-full bg-[#d95f4e] align-middle" />Past its peak</span>
      </p>
      {wines.length === 0 ? (
        <div className="mt-5">
          <EmptyState
            title="No bottles, no windows — yet"
            body="Add a drink-from / drink-to window when you enter a wine, and this view surfaces what's ready, what's peaking, and what's been waiting too long."
          >
            <button className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]" onClick={() => open({ kind: "wine" })}>Add a bottle</button>
            <button className={ghostCls} onClick={() => open({ kind: "ask" })}>✦ Ask Muse what to open</button>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-5 space-y-2">
          {withWindow.map((w) => (
            <article key={w.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-medium leading-snug">{w.vintage ?? "NV"} {label(w)} <span className="text-[var(--dim)]">×{w.quantity}</span></h3>
                  <p className="text-sm text-[var(--dim)]">{[w.region, windowText(w), w.slots.join(", ")].filter(Boolean).join(" · ")}</p>
                </div>
                <StatusChip wine={w} />
              </div>
              <DrinkTimeline wine={w} showToday />
              <button className="mt-2 rounded-full bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold text-[var(--on-accent)]" onClick={() => open({ kind: "open", wine: w })}>
                Open a bottle
              </button>
            </article>
          ))}
          {noWindow.length > 0 && (
            <>
              <h2 className="pt-4 text-lg font-semibold text-[var(--dim)]">Window not set</h2>
              {noWindow.map((w) => (
                <article key={w.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-medium">{w.vintage ?? "NV"} {label(w)} ×{w.quantity}</h3>
                      <p className="text-sm text-[var(--dim)]">{[w.region, w.slots.join(", ")].filter(Boolean).join(" · ")}</p>
                    </div>
                    <StatusChip wine={w} />
                  </div>
                  <DrinkTimeline wine={w} />
                  <div className="mt-2 flex gap-2">
                    <button className={ghostCls} onClick={() => open({ kind: "wine", wine: w })}>Set window</button>
                    <button className={ghostCls} onClick={() => open({ kind: "ask" })}>✦ Ask Muse to research</button>
                  </div>
                </article>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Journal ----------
function JournalTab({
  data,
  open,
  done,
}: {
  data: State;
  open: (s: Sheet) => void;
  done: (msg: string) => void;
}) {
  const [query, setQuery] = useState("");
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteTasting({ id }),
    onSuccess: () => done("Journal entry deleted."),
  });
  const q = query.toLowerCase();
  const entries = data.tastings.filter(
    (t) =>
      !q ||
      `${t.producer} ${t.name} ${t.place} ${t.companions} ${t.occasion} ${t.notes}`
        .toLowerCase()
        .includes(q),
  );

  if (data.tastings.length === 0) {
    return (
      <EmptyState
        title="The journal is blank"
        body="Every bottle you open can land here — where, with whom, what it tasted like, what you ate with it. Wines from restaurants and friends' cellars count too. Opening a cellar bottle logs an entry and decrements inventory in one step."
      >
        <button className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]" onClick={() => open({ kind: "tasting" })}>
          Log a tasting
        </button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-3">
      <h1 className="font-serif text-4xl italic">Tasting journal</h1>
      <input
        aria-label="Search journal"
        className={inputCls}
        placeholder="Search wines, places, people…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {entries.length === 0 && (
        <p className="py-8 text-center text-sm text-[var(--dim)]">No entries match.</p>
      )}
      {entries.map((t) => (
        <article key={t.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-serif text-lg leading-snug">
                <span className="text-[var(--brass)]">{t.vintage ?? "NV"}</span> {label(t)}
              </h3>
              <p className="text-sm text-[var(--dim)]">
                {[t.tastedDate, t.place, t.companions ? `with ${t.companions}` : "", t.occasion]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            {t.rating !== null && (
              <p aria-label={`Rated ${t.rating} of 5`} className="shrink-0 text-[var(--brass)]">
                {"★".repeat(t.rating)}
                <span className="text-[var(--border)]">{"★".repeat(5 - t.rating)}</span>
              </p>
            )}
          </div>
          {t.notes && <p className="mt-2 text-sm leading-relaxed">{t.notes}</p>}
          {t.foodPairing && (
            <p className="mt-1.5 text-sm text-[var(--dim)]">With: {t.foodPairing}</p>
          )}
          {t.photoUrl && (
            <a className="mt-2 inline-block text-sm font-medium text-[var(--accent)] underline" href={t.photoUrl} target="_blank" rel="noreferrer">
              View photo
            </a>
          )}
          <div className="mt-3 flex gap-2">
            <button className={ghostCls} onClick={() => open({ kind: "tasting", tasting: t })}>Edit</button>
            <ConfirmButton text="Delete" confirmText="Tap again to delete" onConfirm={() => remove.mutate(t.id)} />
          </div>
        </article>
      ))}
      <ErrorText error={remove.error} />
    </div>
  );
}

// ---------- forms ----------
type FormState = Record<string, string>;
const intOrNull = (v: string) => {
  const n = parseInt(v, 10);
  return v.trim() !== "" && Number.isFinite(n) ? n : null;
};
const priceToCents = (v: string) => {
  const n = parseFloat(v.replace(/[$,]/g, ""));
  return v.trim() !== "" && Number.isFinite(n) ? Math.round(n * 100) : null;
};
const centsToPrice = (c: number | null) => (c === null ? "" : String(c / 100));

function useForm(initial: FormState) {
  const [f, setF] = useState<FormState>(initial);
  const set = (key: string) => (e: { target: { value: string } }) =>
    setF((prev) => ({ ...prev, [key]: e.target.value }));
  return { f, set, setF };
}

function WineFields({
  f,
  set,
  kind,
}: {
  f: FormState;
  set: (key: string) => (e: { target: { value: string } }) => void;
  kind: "wine" | "delivery";
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Producer *">
          <input className={inputCls} value={f.producer ?? ""} onChange={set("producer")} placeholder="e.g. Ridge" autoFocus />
        </Field>
        <Field label="Wine name">
          <input className={inputCls} value={f.name ?? ""} onChange={set("name")} placeholder="e.g. Monte Bello" />
        </Field>
        <Field label="Vintage (blank = NV)">
          <input className={inputCls} inputMode="numeric" value={f.vintage ?? ""} onChange={set("vintage")} placeholder="2019" />
        </Field>
        <Field label="Quantity">
          <input className={inputCls} inputMode="numeric" value={f.quantity ?? "1"} onChange={set("quantity")} />
        </Field>
        <Field label="Region">
          <input className={inputCls} value={f.region ?? ""} onChange={set("region")} placeholder="e.g. Napa Valley" />
        </Field>
        <Field label="Varietal">
          <input className={inputCls} value={f.varietal ?? ""} onChange={set("varietal")} placeholder="e.g. Cabernet Sauvignon" />
        </Field>
        <Field label="Bottle size (ml)">
          <input className={inputCls} inputMode="numeric" value={f.bottleSizeMl ?? "750"} onChange={set("bottleSizeMl")} />
        </Field>
        <Field label="Price per bottle ($)">
          <input className={inputCls} inputMode="decimal" value={f.price ?? ""} onChange={set("price")} placeholder="85" />
        </Field>
        <Field label={kind === "delivery" ? "Ordered from" : "Purchased from"}>
          <input className={inputCls} value={f.purchaseSource ?? ""} onChange={set("purchaseSource")} placeholder="e.g. winery direct" />
        </Field>
        {kind === "wine" ? (
          <Field label="Purchase date">
            <input className={inputCls} type="date" value={f.purchaseDate ?? ""} onChange={set("purchaseDate")} />
          </Field>
        ) : (
          <>
            <Field label="Ordered date">
              <input className={inputCls} type="date" value={f.orderedDate ?? ""} onChange={set("orderedDate")} />
            </Field>
            <Field label="Expected date">
              <input className={inputCls} type="date" value={f.expectedDate ?? ""} onChange={set("expectedDate")} />
            </Field>
          </>
        )}
        <Field label="Drink from (year)">
          <input className={inputCls} inputMode="numeric" value={f.drinkFromYear ?? ""} onChange={set("drinkFromYear")} placeholder="2026" />
        </Field>
        <Field label="Drink to (year)">
          <input className={inputCls} inputMode="numeric" value={f.drinkToYear ?? ""} onChange={set("drinkToYear")} placeholder="2036" />
        </Field>
      </div>
      <Field label="Notes">
        <textarea className={inputCls} rows={3} value={f.notes ?? ""} onChange={set("notes")} />
      </Field>
      {kind === "wine" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tags (comma-separated)">
            <input className={inputCls} value={f.tags ?? ""} onChange={set("tags")} placeholder="e.g. anniversary, gift" />
          </Field>
          <Field label="Label photo link">
            <input className={inputCls} inputMode="url" value={f.photoUrl ?? ""} onChange={set("photoUrl")} placeholder="https://…" />
          </Field>
        </div>
      )}
    </div>
  );
}

function winePayload(f: FormState) {
  return {
    producer: (f.producer ?? "").trim(),
    name: (f.name ?? "").trim(),
    vintage: intOrNull(f.vintage ?? ""),
    region: (f.region ?? "").trim(),
    varietal: (f.varietal ?? "").trim(),
    quantity: intOrNull(f.quantity ?? "") ?? 1,
    bottleSizeMl: intOrNull(f.bottleSizeMl ?? "") ?? 750,
    purchasePriceCents: priceToCents(f.price ?? ""),
    purchaseSource: (f.purchaseSource ?? "").trim(),
    drinkFromYear: intOrNull(f.drinkFromYear ?? ""),
    drinkToYear: intOrNull(f.drinkToYear ?? ""),
    notes: (f.notes ?? "").trim(),
  };
}

function WineForm({
  wine,
  data,
  done,
}: {
  wine?: Wine;
  data: State;
  done: (msg: string) => void;
}) {
  const { f, set } = useForm({
    producer: wine?.producer ?? "",
    name: wine?.name ?? "",
    vintage: wine?.vintage ? String(wine.vintage) : "",
    quantity: String(wine?.quantity ?? 1),
    region: wine?.region ?? "",
    varietal: wine?.varietal ?? "",
    bottleSizeMl: String(wine?.bottleSizeMl ?? 750),
    price: centsToPrice(wine?.purchasePriceCents ?? null),
    purchaseSource: wine?.purchaseSource ?? "",
    purchaseDate: wine?.purchaseDate ?? "",
    drinkFromYear: wine?.drinkFromYear ? String(wine.drinkFromYear) : "",
    drinkToYear: wine?.drinkToYear ? String(wine.drinkToYear) : "",
    notes: wine?.notes ?? "",
    tags: wine?.tags ?? "",
    photoUrl: wine?.photoUrl ?? "",
  });
  const [autoAssign, setAutoAssign] = useState(data.locations.length > 0);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        ...winePayload(f),
        purchaseDate: f.purchaseDate ? f.purchaseDate : null,
        tags: (f.tags ?? "").trim(),
        photoUrl: (f.photoUrl ?? "").trim(),
      };
      if (wine) return { msg: "Wine updated.", slots: [] as string[] };
      const r = await api.addBottle({ ...payload, autoAssign });
      return {
        msg: r.assignedSlots.length
          ? `Added and placed at ${r.assignedSlots.join(", ")}.`
          : "Added to the cellar.",
        slots: r.assignedSlots,
      };
    },
    onSuccess: (r) => done(r.msg),
  });
  const update = useMutation({
    mutationFn: () =>
      api.updateWine({
        id: wine?.id ?? 0,
        ...winePayload(f),
        purchaseDate: f.purchaseDate ? f.purchaseDate : null,
        tags: (f.tags ?? "").trim(),
        photoUrl: (f.photoUrl ?? "").trim(),
      }),
    onSuccess: () => done("Wine updated."),
  });
  const submit = () => {
    if (!(f.producer ?? "").trim()) {
      setError("Producer is required — everything else can wait.");
      return;
    }
    setError(null);
    if (wine) update.mutate();
    else save.mutate();
  };
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl italic">{wine ? "Edit wine" : "Add a bottle"}</h2>
      <WineFields f={f} set={set} kind="wine" />
      {!wine && data.locations.length > 0 && (
        <label className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 accent-[#d2a24c]"
            checked={autoAssign}
            onChange={(e) => setAutoAssign(e.target.checked)}
          />
          Place in open slots now (whites/sparkling/rosé → Right-upper 51°F, everything else → 55°F zones)
        </label>
      )}
      {error && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{error}</p>}
      <ErrorText error={save.error ?? update.error} />
      <button className={primaryCls} onClick={submit} disabled={save.isPending || update.isPending}>
        {wine ? "Save changes" : "Add to cellar"}
      </button>
    </div>
  );
}

function DeliveryForm({
  delivery,
  done,
}: {
  delivery?: Delivery;
  done: (msg: string) => void;
}) {
  const { f, set } = useForm({
    producer: delivery?.producer ?? "",
    name: delivery?.name ?? "",
    vintage: delivery?.vintage ? String(delivery.vintage) : "",
    quantity: String(delivery?.quantity ?? 1),
    region: delivery?.region ?? "",
    varietal: delivery?.varietal ?? "",
    bottleSizeMl: String(delivery?.bottleSizeMl ?? 750),
    price: centsToPrice(delivery?.purchasePriceCents ?? null),
    purchaseSource: delivery?.purchaseSource ?? "",
    orderedDate: delivery?.orderedDate ?? today(),
    expectedDate: delivery?.expectedDate ?? "",
    drinkFromYear: delivery?.drinkFromYear ? String(delivery.drinkFromYear) : "",
    drinkToYear: delivery?.drinkToYear ? String(delivery.drinkToYear) : "",
    notes: delivery?.notes ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        ...winePayload(f),
        orderedDate: f.orderedDate ? f.orderedDate : null,
        expectedDate: f.expectedDate ? f.expectedDate : null,
      };
      if (delivery) await api.updateDelivery({ id: delivery.id, ...payload });
      else await api.addPendingDelivery(payload);
    },
    onSuccess: () => done(delivery ? "Delivery updated." : "Pending delivery recorded."),
  });
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl italic">{delivery ? "Edit delivery" : "Pending delivery"}</h2>
      <p className="text-sm text-[var(--dim)]">
        Ordered but not yet in the cellar. When it arrives, mark it received and slots assign
        themselves.
      </p>
      <WineFields f={f} set={set} kind="delivery" />
      {error && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{error}</p>}
      <ErrorText error={save.error} />
      <button
        className={primaryCls}
        disabled={save.isPending}
        onClick={() => {
          if (!(f.producer ?? "").trim()) {
            setError("Producer is required.");
            return;
          }
          setError(null);
          save.mutate();
        }}
      >
        {delivery ? "Save changes" : "Record delivery"}
      </button>
    </div>
  );
}

function ReceiveForm({
  delivery,
  data,
  done,
}: {
  delivery: Delivery;
  data: State;
  done: (msg: string) => void;
}) {
  const [autoAssign, setAutoAssign] = useState(true);
  const [locationId, setLocationId] = useState<string>("");
  const [receivedDate, setReceivedDate] = useState(today());
  const receive = useMutation({
    mutationFn: () =>
      api.markDeliveryReceived({
        id: delivery.id,
        autoAssign,
        locationId: locationId ? parseInt(locationId, 10) : null,
        receivedDate,
      }),
    onSuccess: (r) =>
      done(
        r.assignedSlots.length
          ? `Received — placed at ${r.assignedSlots.join(", ")}${r.unplaced ? `. ${r.unplaced} bottle(s) couldn't fit` : ""}.`
          : "Received and added to the cellar (no slots assigned).",
      ),
  });
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl italic">Delivery arrived</h2>
      <p>
        <span className="text-[var(--brass)]">{delivery.vintage ?? "NV"}</span> {label(delivery)} ×
        {delivery.quantity}
        {delivery.purchaseSource ? ` from ${delivery.purchaseSource}` : ""}
      </p>
      {data.locations.length === 0 ? (
        <p className="text-sm text-[var(--dim)]">
          No cabinets set up yet — bottles will be added unplaced. Set up Left & Right in the Slots
          tab, then use “Place in open slots”.
        </p>
      ) : (
        <>
          <label className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5 accent-[#d2a24c]"
              checked={autoAssign}
              onChange={(e) => setAutoAssign(e.target.checked)}
            />
            Auto-assign open slots (whites/sparkling/rosé → Right-upper 51°F, everything else → 55°F zones)
          </label>
          <Field label="Cabinet">
            <select
              className={inputCls}
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              disabled={!autoAssign}
            >
              <option value="">Either cabinet (Left first)</option>
              {data.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} only ({l.capacity - l.occupied} open)
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
      <Field label="Received date">
        <input className={inputCls} type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} />
      </Field>
      <ErrorText error={receive.error} />
      <button className={primaryCls} onClick={() => receive.mutate()} disabled={receive.isPending}>
        Mark received
      </button>
    </div>
  );
}

function RatingInput({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? "s" : ""}`}
          className={`px-1.5 py-1 text-3xl leading-none ${value !== null && n <= value ? "text-[var(--brass)]" : "text-[var(--border)]"}`}
          onClick={() => onChange(value === n ? null : n)}
        >
          ★
        </button>
      ))}
      {value !== null && <span className="ml-1 text-sm text-[var(--dim)]">{value}/5</span>}
    </div>
  );
}

function TastingFields({
  f,
  set,
  rating,
  setRating,
}: {
  f: FormState;
  set: (key: string) => (e: { target: { value: string } }) => void;
  rating: number | null;
  setRating: (v: number | null) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          <input className={inputCls} type="date" value={f.tastedDate ?? ""} onChange={set("tastedDate")} />
        </Field>
        <Field label="Where">
          <input className={inputCls} value={f.place ?? ""} onChange={set("place")} placeholder="e.g. home, Napa" />
        </Field>
        <Field label="With whom">
          <input className={inputCls} value={f.companions ?? ""} onChange={set("companions")} placeholder="e.g. Alex, Sam" />
        </Field>
        <Field label="Occasion">
          <input className={inputCls} value={f.occasion ?? ""} onChange={set("occasion")} placeholder="e.g. anniversary dinner" />
        </Field>
      </div>
      <Field label="Rating">
        <RatingInput value={rating} onChange={setRating} />
      </Field>
      <Field label="Tasting notes">
        <textarea className={inputCls} rows={4} value={f.notes ?? ""} onChange={set("notes")} placeholder="Aroma, palate, finish — how was it drinking?" />
      </Field>
      <Field label="Food pairing">
        <input className={inputCls} value={f.foodPairing ?? ""} onChange={set("foodPairing")} placeholder="e.g. ribeye, mushroom risotto" />
      </Field>
      <Field label="Photo link (optional)">
        <input className={inputCls} inputMode="url" value={f.photoUrl ?? ""} onChange={set("photoUrl")} placeholder="https://…" />
      </Field>
    </div>
  );
}

function TastingForm({
  tasting,
  done,
}: {
  tasting?: Tasting;
  done: (msg: string) => void;
}) {
  const { f, set } = useForm({
    producer: tasting?.producer ?? "",
    name: tasting?.name ?? "",
    vintage: tasting?.vintage ? String(tasting.vintage) : "",
    tastedDate: tasting?.tastedDate ?? today(),
    place: tasting?.place ?? "",
    companions: tasting?.companions ?? "",
    occasion: tasting?.occasion ?? "",
    notes: tasting?.notes ?? "",
    foodPairing: tasting?.foodPairing ?? "",
    photoUrl: tasting?.photoUrl ?? "",
  });
  const [rating, setRating] = useState<number | null>(tasting?.rating ?? null);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        producer: (f.producer ?? "").trim(),
        name: (f.name ?? "").trim(),
        vintage: intOrNull(f.vintage ?? ""),
        tastedDate: f.tastedDate || today(),
        place: (f.place ?? "").trim(),
        companions: (f.companions ?? "").trim(),
        occasion: (f.occasion ?? "").trim(),
        rating,
        notes: (f.notes ?? "").trim(),
        foodPairing: (f.foodPairing ?? "").trim(),
        photoUrl: (f.photoUrl ?? "").trim(),
        wineId: tasting?.wineId ?? null,
      };
      if (tasting) await api.updateTasting({ id: tasting.id, ...payload });
      else await api.logTasting(payload);
    },
    onSuccess: () => done(tasting ? "Journal entry updated." : "Tasting logged."),
  });
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl italic">{tasting ? "Edit tasting" : "Log a tasting"}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Producer *">
          <input {...FIELDS.logTasting.producer} className={inputCls} value={f.producer ?? ""} onChange={set("producer")} autoFocus />
        </Field>
        <Field label="Wine name">
          <input {...FIELDS.logTasting.name} className={inputCls} value={f.name ?? ""} onChange={set("name")} />
        </Field>
        <Field label="Vintage (blank = NV)">
          <input className={inputCls} inputMode="numeric" value={f.vintage ?? ""} onChange={set("vintage")} />
        </Field>
      </div>
      <TastingFields f={f} set={set} rating={rating} setRating={setRating} />
      {error && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{error}</p>}
      <ErrorText error={save.error} />
      <button
        className={primaryCls}
        disabled={save.isPending}
        onClick={() => {
          if (!(f.producer ?? "").trim()) {
            setError("Producer is required.");
            return;
          }
          setError(null);
          save.mutate();
        }}
      >
        {tasting ? "Save changes" : "Save to journal"}
      </button>
    </div>
  );
}

function OpenBottleForm({ wine, done }: { wine: Wine; done: (msg: string) => void }) {
  const { f, set } = useForm({
    tastedDate: today(),
    place: "",
    companions: "",
    occasion: "",
    notes: "",
    foodPairing: "",
    photoUrl: "",
  });
  const [rating, setRating] = useState<number | null>(null);
  const open = useMutation({
    mutationFn: () =>
      api.openBottle({
        wineId: wine.id,
        tastedDate: f.tastedDate || today(),
        place: (f.place ?? "").trim(),
        companions: (f.companions ?? "").trim(),
        occasion: (f.occasion ?? "").trim(),
        rating,
        notes: (f.notes ?? "").trim(),
        foodPairing: (f.foodPairing ?? "").trim(),
        photoUrl: (f.photoUrl ?? "").trim(),
      }),
    onSuccess: (r) =>
      done(
        `Opened — ${r.remaining} left${r.freedSlot ? `, slot ${r.freedSlot} freed` : ""}. Journal entry saved.`,
      ),
  });
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl italic">Open a bottle</h2>
      <p>
        <span className="text-[var(--brass)]">{wine.vintage ?? "NV"}</span> {label(wine)} —{" "}
        {wine.quantity} in the cellar
        {wine.slots.length > 0 ? ` at ${wine.slots.join(", ")}` : ""}. This decrements inventory
        and starts a journal entry; fill in as much or as little as you like.
      </p>
      <TastingFields f={f} set={set} rating={rating} setRating={setRating} />
      <ErrorText error={open.error} />
      <button className={primaryCls} onClick={() => open.mutate()} disabled={open.isPending}>
        Open it & log to journal
      </button>
    </div>
  );
}

type ShelfDraft = { slots: string; zone: "upper" | "lower"; half: boolean };
const vinotempDraft = (): ShelfDraft[] => [
  ...Array.from({ length: 7 }, () => ({ slots: "11", zone: "upper" as const, half: false })),
  ...Array.from({ length: 6 }, () => ({ slots: "11", zone: "lower" as const, half: false })),
  { slots: "6", zone: "lower", half: true },
  { slots: "6", zone: "lower", half: true },
];

function LocationForm({
  location,
  done,
}: {
  location?: Location;
  done: (msg: string) => void;
}) {
  const { f, set } = useForm({
    name: location?.name ?? "",
    code: location?.code ?? "",
    model: location?.model ?? "",
    upperTempF: location?.upperTempF ? String(location.upperTempF) : "",
    lowerTempF: location?.lowerTempF ? String(location.lowerTempF) : "",
    upperDesignation: location?.upperDesignation ?? "",
    lowerDesignation: location?.lowerDesignation ?? "",
    kind: location?.kind ?? "fridge",
    note: location?.note ?? "",
  });
  const [shelves, setShelves] = useState<ShelfDraft[]>(
    location
      ? location.shelves.map((sh) => ({ slots: String(sh.slots), zone: sh.zone, half: sh.half }))
      : vinotempDraft(),
  );
  const [error, setError] = useState<string | null>(null);
  const capacity = shelves.reduce((n, sh) => n + (intOrNull(sh.slots) ?? 0), 0);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        name: (f.name ?? "").trim(),
        code: (f.code ?? "").trim() || (f.name ?? "C").trim().charAt(0).toUpperCase(),
        model: (f.model ?? "").trim(),
        shelves: shelves.map((sh) => ({
          slots: Math.max(1, Math.min(30, intOrNull(sh.slots) ?? 11)),
          zone: sh.zone,
          half: sh.half,
        })),
        upperTempF: intOrNull(f.upperTempF ?? ""),
        lowerTempF: intOrNull(f.lowerTempF ?? ""),
        upperDesignation: (f.upperDesignation ?? "").trim(),
        lowerDesignation: (f.lowerDesignation ?? "").trim(),
        kind: (f.kind ?? "fridge") as "fridge" | "rack" | "bin" | "case",
        note: (f.note ?? "").trim(),
      };
      if (location) await api.updateLocation({ id: location.id, ...payload });
      else await api.addLocation(payload);
    },
    onSuccess: () => done(location ? "Cabinet settings saved." : "Storage added."),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteLocation({ id: location?.id ?? 0 }),
    onSuccess: () => done("Cabinet deleted."),
  });

  const patchShelf = (i: number, patch: Partial<ShelfDraft>) =>
    setShelves((prev) => prev.map((sh, j) => (j === i ? { ...sh, ...patch } : sh)));

  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl italic">{location ? `${location.name} settings` : "Add storage"}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name *">
          <input {...FIELDS.addLocation.name} className={inputCls} value={f.name ?? ""} onChange={set("name")} placeholder="e.g. Left" autoFocus />
        </Field>
        <Field label="Slot code">
          <input {...FIELDS.addLocation.code} className={inputCls} value={f.code ?? ""} onChange={set("code")} placeholder="L" />
        </Field>
        <Field label="Model">
          <input {...FIELDS.addLocation.model} className={inputCls} value={f.model ?? ""} onChange={set("model")} placeholder="Vinotemp EL-142SDST" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Upper set °F">
            <input className={inputCls} inputMode="numeric" value={f.upperTempF ?? ""} onChange={set("upperTempF")} placeholder="45" />
          </Field>
          <Field label="Lower set °F">
            <input className={inputCls} inputMode="numeric" value={f.lowerTempF ?? ""} onChange={set("lowerTempF")} placeholder="58" />
          </Field>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Upper zone designation">
          <input {...FIELDS.addLocation.upperDesignation} className={inputCls} value={f.upperDesignation ?? ""} onChange={set("upperDesignation")} placeholder="e.g. Whites" />
        </Field>
        <Field label="Lower zone designation">
          <input {...FIELDS.addLocation.lowerDesignation} className={inputCls} value={f.lowerDesignation ?? ""} onChange={set("lowerDesignation")} placeholder="e.g. Reds" />
        </Field>
      </div>
      <p className="text-sm text-[var(--dim)]">
        EL-142SDST zones: upper 40–55°F, lower 55–72°F. Example setup: Right-upper 51°F for whites,
        all other zones 55°F — auto-assign follows that. Capacity below is approximate for
        standard Bordeaux bottles.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Storage type">
          <select className={inputCls} value={f.kind ?? "fridge"} onChange={set("kind")}>
            <option value="fridge">Wine fridge</option>
            <option value="rack">Rack</option>
            <option value="bin">Bin</option>
            <option value="case">Case</option>
          </select>
        </Field>
        <Field label="Location note">
          <input {...FIELDS.addLocation.note} className={inputCls} value={f.note ?? ""} onChange={set("note")} placeholder="e.g. garage, by the door" />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={ghostCls} onClick={() => setShelves(vinotempDraft())}>
          Vinotemp layout (15 shelves)
        </button>
        <button className={ghostCls} onClick={() => setShelves([{ slots: "12", zone: "lower", half: false }])}>
          Case of 12
        </button>
        <button className={ghostCls} onClick={() => setShelves([{ slots: "6", zone: "lower", half: false }])}>
          Case of 6
        </button>
        <button className={ghostCls} onClick={() => setShelves([{ slots: "24", zone: "lower", half: false }])}>
          Bin (24)
        </button>
        <button
          className={ghostCls}
          onClick={() =>
            setShelves(Array.from({ length: 6 }, () => ({ slots: "12", zone: "lower" as const, half: false })))
          }
        >
          Simple rack (6 × 12)
        </button>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">
          Shelves, top to bottom — {shelves.length} shelves, ~{capacity} bottles
        </p>
        <div className="space-y-1.5">
          {shelves.map((sh, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-8 shrink-0 font-mono text-xs text-[var(--dim)]">#{i + 1}</span>
              <select
                aria-label={`Shelf ${i + 1} zone`}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2"
                value={sh.zone}
                onChange={(e) => patchShelf(i, { zone: e.target.value as "upper" | "lower" })}
              >
                <option value="upper">Upper</option>
                <option value="lower">Lower</option>
              </select>
              <input
                aria-label={`Shelf ${i + 1} bottle slots`}
                className="w-20 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-2"
                inputMode="numeric"
                value={sh.slots}
                onChange={(e) => patchShelf(i, { slots: e.target.value })}
              />
              <label className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#d2a24c]"
                  checked={sh.half}
                  onChange={(e) => patchShelf(i, { half: e.target.checked })}
                />
                half
              </label>
              <button
                aria-label={`Remove shelf ${i + 1}`}
                className="ml-auto rounded-full bg-[var(--surface2)] px-2.5 py-1.5 text-sm"
                onClick={() => setShelves((prev) => prev.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        <button
          className={`${ghostCls} mt-2`}
          onClick={() => setShelves((prev) => [...prev, { slots: "11", zone: "lower", half: false }])}
        >
          + Add shelf
        </button>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{error}</p>}
      <ErrorText error={save.error ?? remove.error} />
      <button
        className={primaryCls}
        disabled={save.isPending}
        onClick={() => {
          if (!(f.name ?? "").trim()) {
            setError("Give the cabinet a name (Left, Right, …).");
            return;
          }
          if (shelves.length === 0) {
            setError("At least one shelf is needed.");
            return;
          }
          setError(null);
          save.mutate();
        }}
      >
        {location ? "Save settings" : "Add storage"}
      </button>
      {location && (
        <ConfirmButton
          text="Delete this cabinet"
          confirmText="Tap again to delete (must be empty)"
          onConfirm={() => remove.mutate()}
          className="w-full rounded-full bg-[var(--surface2)] py-2.5 text-sm font-medium text-[var(--danger)]"
        />
      )}
    </div>
  );
}

function SlotForm({
  location,
  shelf,
  position,
  slot,
  data,
  done,
  open,
}: {
  location: Location;
  shelf: number;
  position: number;
  slot?: Slot;
  data: State;
  done: (msg: string) => void;
  open: (s: Sheet) => void;
}) {
  const address = slotAddr(location, shelf, position);
  const wine = slot ? data.wines.find((w) => w.id === slot.wineId) : undefined;
  const unplaced = data.wines.filter((w) => w.quantity > w.slots.length);
  const [wineId, setWineId] = useState<string>(unplaced[0] ? String(unplaced[0].id) : "");
  const assign = useMutation({
    mutationFn: () =>
      api.assignSlot({ wineId: parseInt(wineId, 10), locationId: location.id, shelf, position }),
    onSuccess: (r) => done(`Placed at ${r.address}.`),
  });
  const unassign = useMutation({
    mutationFn: () => api.unassignSlot({ slotId: slot?.id ?? 0 }),
    onSuccess: () => done(`${address} is now empty; the bottle stays in inventory, unplaced.`),
  });

  if (slot && wine) {
    return (
      <div className="space-y-4">
        <h2 className="font-serif text-2xl italic">{address}</h2>
        <p>
          <span className="text-[var(--brass)]">{wine.vintage ?? "NV"}</span> {label(wine)}
        </p>
        <p className="text-sm text-[var(--dim)]">
          {[
            wine.region,
            wine.varietal,
            `×${wine.quantity} in cellar`,
            windowText(wine),
            wine.slots.length > 1 ? `also at ${wine.slots.filter((s) => s !== address).join(", ")}` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <ErrorText error={unassign.error} />
        <button className={primaryCls} onClick={() => open({ kind: "open", wine })}>
          Open this bottle
        </button>
        <ConfirmButton
          text="Remove from slot (keep in inventory)"
          confirmText="Tap again to unassign"
          onConfirm={() => unassign.mutate()}
          className="w-full rounded-full bg-[var(--surface2)] py-2.5 text-sm font-medium"
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl italic">{address} is empty</h2>
      {unplaced.length === 0 ? (
        <p className="text-sm text-[var(--dim)]">
          Every bottle in inventory is already placed. Add a wine or receive a delivery, then put
          it here.
        </p>
      ) : (
        <>
          <Field label="Place an unplaced bottle">
            <select className={inputCls} value={wineId} onChange={(e) => setWineId(e.target.value)}>
              {unplaced.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.vintage ?? "NV"} {label(w)} ({w.quantity - w.slots.length} unplaced)
                </option>
              ))}
            </select>
          </Field>
          <ErrorText error={assign.error} />
          <button
            className={primaryCls}
            disabled={assign.isPending || !wineId}
            onClick={() => assign.mutate()}
          >
            Place at {address}
          </button>
        </>
      )}
    </div>
  );
}

function ImportForm({ done }: { done: (msg: string) => void }) {
  const [csv, setCsv] = useState("");
  const [autoAssign, setAutoAssign] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const importCsv = useMutation({
    mutationFn: () => api.importCsv({ csv, autoAssign }),
    onSuccess: (r) =>
      done(
        `Imported ${r.imported} wine(s), ${r.bottles} bottle(s)${r.assigned ? `, ${r.assigned} placed in slots` : ""}${r.skipped.length ? `. Skipped: ${r.skipped.join("; ")}` : ""}.`,
      ),
  });
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl italic">Import CSV</h2>
      <p className="text-sm text-[var(--dim)]">
        Paste rows or pick a file. First row is headers; only <code>producer</code> is required.
        Example header (not your data):
      </p>
      <code className="block overflow-x-auto rounded-lg bg-[var(--surface2)] px-3 py-2 text-xs">
        producer,name,vintage,region,varietal,quantity,price,source,drink_from,drink_to
      </code>
      <Field label="CSV file">
        <input
          className={inputCls}
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) setCsv(await file.text());
          }}
        />
      </Field>
      <Field label="…or paste CSV">
        <textarea
          {...FIELDS.importCsv.csv}
          className={`${inputCls} font-mono text-sm`}
          rows={8}
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
          placeholder={"producer,name,vintage,quantity\n…"}
        />
      </Field>
      <label className="flex items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5 accent-[#d2a24c]"
          checked={autoAssign}
          onChange={(e) => setAutoAssign(e.target.checked)}
        />
        Auto-assign open slots after import
      </label>
      {error && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{error}</p>}
      <ErrorText error={importCsv.error} />
      <button
        className={primaryCls}
        disabled={importCsv.isPending}
        onClick={() => {
          if (!csv.trim()) {
            setError("Paste CSV or choose a file first.");
            return;
          }
          setError(null);
          importCsv.mutate();
        }}
      >
        Import wines
      </button>
    </div>
  );
}

// ---------- analytics helpers (client) ----------
function bucketize(entries: [string, number][], total: number) {
  const map = new Map<string, number>();
  for (const [label, n] of entries) {
    const key = label || "Unspecified";
    map.set(key, (map.get(key) ?? 0) + n);
  }
  return [...map.entries()]
    .map(([label, bottles]) => ({ label, bottles, pct: total > 0 ? Math.round((bottles / total) * 1000) / 10 : 0 }))
    .sort((a, b) => b.bottles - a.bottles);
}
function BarList({ title, rows, empty }: { title: string; rows: { label: string; bottles: number; pct: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.bottles));
  return (
    <section className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
      <h3 className="font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--dim)]">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {rows.slice(0, 8).map((r) => (
            <li key={r.label}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{r.label}</span>
                <span className="shrink-0 text-[var(--dim)]">{r.bottles} · {r.pct}%</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface2)]">
                <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${(r.bottles / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
function SectionHead({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="mb-2 mt-7 flex items-baseline justify-between gap-3">
      <h2 className="text-lg font-semibold text-[var(--dim)]">{title}</h2>
      {action && onAction && (
        <button className="shrink-0 font-semibold text-[var(--accent)]" onClick={onAction}>{action}</button>
      )}
    </div>
  );
}

// ---------- Home ----------
const TIP_CARDS = [
  {
    id: "ask-claude",
    title: "One sentence does the logging",
    body: "Muse is the connector for this cellar. Say “mark my delivery received and assign open slots” in chat and it happens here — no tapping through racks with no reception.",
    cta: "See example commands",
  },
  {
    id: "label-photos",
    title: "Snap labels, skip typing",
    body: "Send label, receipt, or whole-case photos to Muse in chat. Muse reads them and logs every bottle, then slots them into your fridges.",
    cta: "How scanning works",
  },
  {
    id: "drink-windows",
    title: "Every bottle at its peak",
    body: "Add a drink window when a wine lands and the Drink view sorts by urgency — past peak first, then drink-by soonest. No window? Ask Muse to research it.",
    cta: "Open Drink view",
  },
];

function HomeTab({
  data, open, done, go, findWine,
}: {
  data: State;
  open: (s: Sheet) => void;
  done: (msg: string) => void;
  go: (t: Tab) => void;
  findWine: (q: string) => void;
}) {
  const [search, setSearch] = useState("");
  const dismiss = useMutation({
    mutationFn: (cardId: string) => api.dismissCard({ cardId }),
    onSuccess: () => done("Tip dismissed — restore tips anytime in More."),
  });
  const totalBottles = data.wines.reduce((n, w) => n + w.quantity, 0);
  const occupied = data.locations.reduce((n, l) => n + l.occupied, 0);
  const capacity = data.locations.reduce((n, l) => n + l.capacity, 0);
  const unplaced = data.wines.reduce((n, w) => n + Math.max(0, w.quantity - w.slots.length), 0);
  const atCost = data.wines.reduce((n, w) => n + (w.purchasePriceCents ?? 0) * w.quantity, 0);
  const pending = data.deliveries.filter((d) => d.status === "pending");
  const urgent = data.wines
    .filter((w) => w.quantity > 0 && ["past", "now", "soon"].includes(drinkStatus(w)))
    .sort((a, b) => urgencyRank(a) - urgencyRank(b))
    .slice(0, 3);
  const byRegion = bucketize(data.wines.map((w) => [w.region, w.quantity]), totalBottles);
  const byType = bucketize(data.wines.map((w) => [wineType(w), w.quantity]), totalBottles);
  const tips = TIP_CARDS.filter((c) => !data.settings.dismissedCards.includes(c.id));
  const priorities = data.settings.priorities;

  return (
    <div>
      <h1 className="font-serif text-4xl italic leading-tight">Know what you have.<br />Drink it at its peak.</h1>
      <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Your priorities">
        {priorities.map((p) => (
          <span key={p} className="rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] ring-1 ring-[var(--border)]">
            {PRIORITY_META[p].title}
          </span>
        ))}
        <button className="rounded-full px-2 py-1.5 text-xs font-semibold text-[var(--dim)] underline" onClick={() => go("more")}>
          Edit priorities
        </button>
      </div>

      <form
        className="mt-4 flex items-center gap-2 rounded-full bg-[var(--surface)] py-1.5 pl-4 pr-1.5 ring-1 ring-[var(--border)]"
        onSubmit={(e) => { e.preventDefault(); if (search.trim()) findWine(search.trim()); }}
      >
        <span aria-hidden className="text-[var(--dim)]">⌕</span>
        <input
          aria-label="Search all wines"
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--dim)]"
          placeholder="Search all wines — find any bottle instantly"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          type="button"
          aria-label="Scan a label with Muse"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-lg"
          onClick={() => open({ kind: "scan" })}
        >
          ◎
        </button>
        <button type="submit" className="shrink-0 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]">
          Find
        </button>
      </form>

      {tips.slice(0, 1).map((tip) => (
        <article key={tip.id} className="relative mt-4 rounded-[var(--radius)] bg-[var(--wine)] p-5 text-white">
          <button
            aria-label={`Dismiss tip: ${tip.title}`}
            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/30 text-lg"
            onClick={() => dismiss.mutate(tip.id)}
          >
            ×
          </button>
          <h2 className="pr-10 font-serif text-2xl italic italic">{tip.title}</h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-white/85">{tip.body}</p>
          <button
            className="mt-4 rounded-full bg-white/20 px-4 py-2.5 text-sm font-semibold"
            onClick={() => (tip.id === "drink-windows" ? go("drink") : open({ kind: tip.id === "label-photos" ? "scan" : "ask" }))}
          >
            {tip.cta} →
          </button>
        </article>
      ))}

      {totalBottles === 0 && (
        <>
          <SectionHead title="First bottles" />
          <p className="-mt-1 mb-2 text-sm text-[var(--dim)]">Four ways to start filling the racks.</p>
          <div className="overflow-hidden rounded-[var(--radius)] bg-[var(--surface)] ring-1 ring-[var(--border)]">
            {[
              { text: "+  Add bottles", act: () => open({ kind: "wine" }) },
              { text: "◎  Send label photos to Muse", act: () => open({ kind: "scan" }) },
              { text: "⇪  Import a spreadsheet (CSV)", act: () => open({ kind: "import" }) },
              { text: "▦  Record a pending delivery", act: () => open({ kind: "delivery" }) },
            ].map((row, i) => (
              <button
                key={row.text}
                className={`flex w-full items-center justify-between px-4 py-4 text-left font-medium ${i > 0 ? "border-t border-[var(--border)]" : ""}`}
                onClick={row.act}
              >
                {row.text}<span aria-hidden className="text-[var(--dim)]">›</span>
              </button>
            ))}
          </div>
        </>
      )}

      <SectionHead title="Your collection at a glance" action="Cellar" onAction={() => go("cellar")} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { big: String(totalBottles), small: totalBottles === 1 ? "bottle" : "bottles" },
          { big: `${occupied}/${capacity}`, small: "slots filled" },
          { big: String(unplaced), small: "unplaced" },
          { big: atCost > 0 ? money(atCost) : "—", small: "at purchase cost" },
        ].map((s) => (
          <div key={s.small} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
            <p className="font-serif text-3xl text-[var(--accent)]">{s.big}</p>
            <p className="text-sm text-[var(--dim)]">{s.small}</p>
          </div>
        ))}
      </div>

      <SectionHead title="Cellars & fridges" action="Slot map" onAction={() => go("slots")} />
      {data.locations.length === 0 ? (
        <EmptyState title="No cabinets yet" body="Set up your fridges in the slot map (an example two-Vinotemp layout is included).">
          <button className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]" onClick={() => go("slots")}>Set up cabinets</button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {data.locations.map((l) => (
            <button key={l.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 text-left ring-1 ring-[var(--border)]" onClick={() => go("slots")}>
              <p className="font-serif text-xl italic">{l.name}</p>
              <p className="text-xs capitalize text-[var(--dim)]">{l.kind}{l.model ? ` · ${l.model}` : ""}</p>
              <p className="mt-2 text-sm">{l.occupied} of ~{l.capacity} bottles</p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--surface2)]">
                <div className="h-full bg-[var(--accent)]" style={{ width: `${l.capacity ? (l.occupied / l.capacity) * 100 : 0}%` }} />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                Upper {l.upperTempF !== null ? `${l.upperTempF}°F` : "—"}{l.upperDesignation ? ` · ${l.upperDesignation}` : ""} ({l.upperOccupied}/{l.upperCapacity})<br />
                Lower {l.lowerTempF !== null ? `${l.lowerTempF}°F` : "—"}{l.lowerDesignation ? ` · ${l.lowerDesignation}` : ""} ({l.lowerOccupied}/{l.lowerCapacity})
              </p>
            </button>
          ))}
        </div>
      )}

      <SectionHead title="Drink at its peak" action="Drink view" onAction={() => go("drink")} />
      {urgent.length === 0 ? (
        <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4 text-sm text-[var(--dim)] ring-1 ring-[var(--border)]">
          {totalBottles === 0
            ? "Nothing to open yet. Once bottles land with drink windows, the most urgent pours surface here."
            : "Nothing is in or near its window right now — everything can rest."}
        </div>
      ) : (
        <div className="space-y-2">
          {urgent.map((w) => (
            <article key={w.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-medium leading-snug">{w.vintage ?? "NV"} {label(w)} <span className="text-[var(--dim)]">×{w.quantity}</span></h3>
                  <p className="text-sm text-[var(--dim)]">{[w.region, windowText(w), w.slots.join(", ")].filter(Boolean).join(" · ")}</p>
                </div>
                <StatusChip wine={w} />
              </div>
              <DrinkTimeline wine={w} showToday />
            </article>
          ))}
        </div>
      )}

      <SectionHead title="Diversification" action="Insights" onAction={() => go("insights")} />
      {totalBottles === 0 ? (
        <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4 text-sm text-[var(--dim)] ring-1 ring-[var(--border)]">
          Region, grape, and type mix will chart here as the cellar fills — concentration and gaps, no sales pitch.
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <BarList title="By region" rows={byRegion} empty="No regions recorded yet." />
          <BarList title="By type" rows={byType} empty="No types yet." />
        </div>
      )}

      <SectionHead title="Upcoming deliveries" action="View all" onAction={() => go("deliveries")} />
      {pending.length === 0 ? (
        <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
          <p className="font-medium">Deliveries, handled in one tap</p>
          <p className="mt-1 text-sm text-[var(--dim)]">Log what's ordered; when the box lands, one tap — or one sentence to Muse — receives it into open slots.</p>
          <button className="mt-3 rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-semibold" onClick={() => open({ kind: "delivery" })}>
            Record a delivery →
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {pending.slice(0, 3).map((d) => {
            const overdue = d.expectedDate !== null && d.expectedDate < today();
            return (
              <article key={d.id} className="flex items-center justify-between gap-3 rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
                <div>
                  <h3 className="font-medium">{d.vintage ?? "NV"} {label(d)} ×{d.quantity}</h3>
                  <p className="text-sm text-[var(--dim)]">
                    {[d.purchaseSource, d.expectedDate ? `expected ${d.expectedDate}` : ""].filter(Boolean).join(" · ")}
                    {overdue && <span className="ml-2 rounded-full bg-[#4a2320] px-2 py-0.5 text-[11px] font-bold text-[#f0a08e]">Overdue</span>}
                  </p>
                </div>
                <button className="shrink-0 rounded-full bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold text-[var(--on-accent)]" onClick={() => open({ kind: "receive", delivery: d })}>
                  Received
                </button>
              </article>
            );
          })}
        </div>
      )}

      <SectionHead title="Saved lists" action="View all" onAction={() => go("lists")} />
      <div className="grid grid-cols-2 gap-2">
        {data.lists.slice(0, 3).map((l) => (
          <button key={l.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 text-left ring-1 ring-[var(--border)]" onClick={() => go("lists")}>
            <p className="font-serif text-xl italic">{l.name}</p>
            <p className="text-sm text-[var(--dim)]">{l.items.length} {l.items.length === 1 ? "wine" : "wines"}</p>
            <p aria-hidden className="mt-3 text-3xl leading-none text-[var(--surface2)]">▮▮▮</p>
          </button>
        ))}
        <button className="rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] p-4 text-left" onClick={() => go("lists")}>
          <p className="text-2xl text-[var(--accent)]">+</p>
          <p className="font-medium">Create new list</p>
        </button>
      </div>

      <SectionHead title="Recent activity" />
      {data.activity.length === 0 ? (
        <div className="rounded-[var(--radius)] bg-[var(--surface)] px-4 py-8 text-center text-[var(--dim)] ring-1 ring-[var(--border)]">
          No activity yet
        </div>
      ) : (
        <ul className="space-y-2">
          {data.activity.slice(0, 6).map((a) => (
            <li key={a.id} className="rounded-[var(--radius)] bg-[var(--surface)] px-4 py-3 ring-1 ring-[var(--border)]">
              <p className="text-sm font-medium">{a.summary}</p>
              <p className="text-xs text-[var(--dim)]">
                {new Date(a.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                {a.detail ? ` · ${a.detail}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- More / settings / ideas ----------
function MoreTab({ data, open, done, go }: { data: State; open: (s: Sheet) => void; done: (m: string) => void; go: (t: Tab) => void }) {
  const [selected, setSelected] = useState<Priority[]>(data.settings.priorities);
  useEffect(() => { setSelected(data.settings.priorities); }, [data.settings.priorities]);
  const savePriorities = useMutation({
    mutationFn: () => api.updatePriorities({ priorities: selected }),
    onSuccess: () => done("Priorities saved — Home follows them."),
  });
  const restore = useMutation({
    mutationFn: () => api.restoreCards({}),
    onSuccess: () => done("Tips restored on Home."),
  });
  const menu: { text: string; sub: string; tab: Tab }[] = [
    { text: "Deliveries", sub: "Pending orders, overdue flags, one-tap receive", tab: "deliveries" },
    { text: "Slot map & fridges", sub: "Front view of both Vinotemps, bins & cases, climate log", tab: "slots" },
    { text: "Tasting journal", sub: "What you opened, where, and with whom", tab: "journal" },
    { text: "Saved lists", sub: "Wishlist and your own lists", tab: "lists" },
    { text: "Insights", sub: "Diversification, spending, consumption", tab: "insights" },
  ];
  return (
    <div>
      <h1 className="font-serif text-4xl italic">More</h1>
      <div className="mt-4 overflow-hidden rounded-[var(--radius)] bg-[var(--surface)] ring-1 ring-[var(--border)]">
        {menu.map((m, i) => (
          <button key={m.tab} className={`flex w-full items-center justify-between px-4 py-4 text-left ${i > 0 ? "border-t border-[var(--border)]" : ""}`} onClick={() => go(m.tab)}>
            <span>
              <span className="block font-medium">{m.text}</span>
              <span className="block text-sm text-[var(--dim)]">{m.sub}</span>
            </span>
            <span aria-hidden className="text-[var(--dim)]">›</span>
          </button>
        ))}
      </div>

      <SectionHead title="Your priorities" />
      <p className="-mt-1 mb-3 text-sm text-[var(--dim)]">Choose up to three. Home is ordered around them.</p>
      <div className="space-y-2">
        {(Object.keys(PRIORITY_META) as Priority[]).map((p) => {
          const on = selected.includes(p);
          const full = !on && selected.length >= 3;
          return (
            <button
              key={p}
              aria-pressed={on}
              disabled={full}
              className={`flex w-full items-center justify-between rounded-[var(--radius)] px-4 py-4 text-left ring-1 ${on ? "bg-[var(--surface2)] ring-[var(--text)]" : "bg-[var(--surface)] ring-[var(--border)]"} ${full ? "opacity-40" : ""}`}
              onClick={() => setSelected(on ? selected.filter((x) => x !== p) : [...selected, p])}
            >
              <span>
                <span className="block font-medium">{PRIORITY_META[p].title}</span>
                <span className="block text-sm text-[var(--dim)]">{PRIORITY_META[p].blurb}</span>
              </span>
              {on && <span aria-hidden className="text-lg">✓</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">{selected.length} of 3 chosen</p>
      <ErrorText error={savePriorities.error} />
      <button
        className="mt-3 w-full rounded-full bg-[var(--accent)] py-3.5 font-bold text-[var(--on-accent)] disabled:opacity-40"
        disabled={selected.length === 0 || savePriorities.isPending}
        onClick={() => savePriorities.mutate()}
      >
        Set my priorities
      </button>
      <button className={`${ghostCls} mt-3`} onClick={() => restore.mutate()}>Restore dismissed tips</button>

      <SectionHead title="Ideas for later" />
      <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--dim)] ring-1 ring-[var(--border)]">
        <p>Not built — and not faked: market values and price history, critic scores, barcode/NFC labels, a true 3D cellar model, restaurant-menu scanning, and sharing the cellar with family or staff. The slot map is a front-elevation view of your fridges instead, and temperature/humidity are manual readings (no sensor is connected).</p>
        <p className="mt-3">
          Inspired by{" "}
          <a className="text-[var(--accent)] underline" href="https://www.instagram.com/p/DgtBf5RARoC/?dmpr=dmg2YjdoczBwemF2" target="_blank" rel="noreferrer">@clayfu.wine's post</a>{" "}
          on AI-assisted cellar logging. Here, Muse is the connector — just ask in chat.
        </p>
        <button className="mt-4 rounded-full bg-[var(--surface2)] px-4 py-2.5 font-semibold text-[var(--text)]" onClick={() => open({ kind: "ask" })}>
          ✦ Ask Muse — example commands
        </button>
      </div>
    </div>
  );
}

// ---------- Lists ----------
function ListsTab({ data, done }: { data: State; done: (m: string) => void }) {
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () => api.createList({ name: newName.trim() }),
    onSuccess: (r) => { setNewName(""); done(`List “${r.list.name}” created.`); },
  });
  const removeList = useMutation({
    mutationFn: (id: number) => api.deleteList({ id }),
    onSuccess: () => done("List deleted."),
  });
  const removeItem = useMutation({
    mutationFn: (id: number) => api.removeListItem({ id }),
    onSuccess: () => done("Removed from list."),
  });
  return (
    <div>
      <h1 className="font-serif text-4xl italic">Saved lists</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">A wishlist for bottles you don't own yet, plus lists for dinners, gifts, or a case you're assembling.</p>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newName.trim()) { setError("Give the list a name first."); return; }
          setError(null); create.mutate();
        }}
      >
        <input {...FIELDS.createList.name} aria-label="New list name" className={inputCls} placeholder="New list name…" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="shrink-0 rounded-full bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)]" disabled={create.isPending}>Create</button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-[var(--danger)]">{error}</p>}
      <ErrorText error={create.error ?? removeList.error ?? removeItem.error} />
      <div className="mt-5 space-y-5">
        {data.lists.map((list) => (
          <section key={list.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-serif text-2xl italic italic">{list.name}</h2>
              <span className="text-sm text-[var(--dim)]">{list.items.length} {list.items.length === 1 ? "wine" : "wines"}</span>
            </div>
            {list.items.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--dim)]">
                {list.kind === "wishlist" ? "Nothing wished for yet — add a bottle below, or tell Muse “add … to my wishlist”." : "Empty for now."}
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {list.items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 rounded-xl bg-[var(--surface2)] px-3.5 py-3">
                    <div>
                      <p className="font-medium">{item.vintage ?? "NV"} {[item.producer, item.name].filter(Boolean).join(" — ")}</p>
                      <p className="text-sm text-[var(--dim)]">
                        {[item.region, item.varietal, item.targetPriceCents !== null ? `target ${money(item.targetPriceCents)}` : "", item.wineId ? "in cellar" : ""].filter(Boolean).join(" · ")}
                      </p>
                      {item.notes && <p className="mt-1 text-sm">{item.notes}</p>}
                    </div>
                    <ConfirmButton text="Remove" confirmText="Confirm?" onConfirm={() => removeItem.mutate(item.id)} className="shrink-0 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-medium" />
                  </li>
                ))}
              </ul>
            )}
            <AddListItemForm list={list} data={data} done={done} />
            {list.kind !== "wishlist" && (
              <div className="mt-3">
                <ConfirmButton text="Delete list" confirmText="Tap again to delete list" onConfirm={() => removeList.mutate(list.id)} />
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function AddListItemForm({ list, data, done }: { list: SavedList; data: State; done: (m: string) => void }) {
  const [openForm, setOpenForm] = useState(false);
  const { f, set } = useForm({ producer: "", name: "", vintage: "", region: "", varietal: "", price: "", notes: "", wineId: "" });
  const [error, setError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => api.addListItem({
      listId: list.id,
      wineId: f.wineId ? parseInt(f.wineId, 10) : null,
      producer: (f.producer ?? "").trim(),
      name: (f.name ?? "").trim(),
      vintage: intOrNull(f.vintage ?? ""),
      region: (f.region ?? "").trim(),
      varietal: (f.varietal ?? "").trim(),
      notes: (f.notes ?? "").trim(),
      targetPriceCents: priceToCents(f.price ?? ""),
    }),
    onSuccess: () => { setOpenForm(false); done(`Added to ${list.name}.`); },
  });
  if (!openForm) {
    return (
      <button className="mt-3 rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-semibold" onClick={() => setOpenForm(true)}>
        + Add to {list.name}
      </button>
    );
  }
  return (
    <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
      {data.wines.length > 0 && (
        <Field label="From your cellar (optional)">
          <select className={inputCls} value={f.wineId ?? ""} onChange={set("wineId")}>
            <option value="">A bottle I don't own yet…</option>
            {data.wines.map((w) => <option key={w.id} value={w.id}>{w.vintage ?? "NV"} {label(w)}</option>)}
          </select>
        </Field>
      )}
      {!f.wineId && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Producer *"><input {...FIELDS.addListItem.producer} className={inputCls} value={f.producer ?? ""} onChange={set("producer")} /></Field>
          <Field label="Wine name"><input {...FIELDS.addListItem.name} className={inputCls} value={f.name ?? ""} onChange={set("name")} /></Field>
          <Field label="Vintage"><input className={inputCls} inputMode="numeric" value={f.vintage ?? ""} onChange={set("vintage")} /></Field>
          <Field label="Region"><input {...FIELDS.addListItem.region} className={inputCls} value={f.region ?? ""} onChange={set("region")} /></Field>
          <Field label="Varietal"><input {...FIELDS.addListItem.varietal} className={inputCls} value={f.varietal ?? ""} onChange={set("varietal")} /></Field>
          <Field label="Target price ($)"><input className={inputCls} inputMode="decimal" value={f.price ?? ""} onChange={set("price")} /></Field>
        </div>
      )}
      <Field label="Notes"><input {...FIELDS.addListItem.notes} className={inputCls} value={f.notes ?? ""} onChange={set("notes")} placeholder="Why this bottle?" /></Field>
      {error && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{error}</p>}
      <ErrorText error={add.error} />
      <div className="flex gap-2">
        <button
          className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)]"
          disabled={add.isPending}
          onClick={() => {
            if (!f.wineId && !(f.producer ?? "").trim()) { setError("Producer is required."); return; }
            setError(null); add.mutate();
          }}
        >
          Add
        </button>
        <button className={ghostCls} onClick={() => setOpenForm(false)}>Cancel</button>
      </div>
    </div>
  );
}

function AddToListForm({ wine, data, done }: { wine: Wine; data: State; done: (m: string) => void }) {
  const [listId, setListId] = useState<string>(data.lists[0] ? String(data.lists[0].id) : "");
  const add = useMutation({
    mutationFn: () => api.addListItem({
      listId: parseInt(listId, 10), wineId: wine.id, producer: "", name: "",
      vintage: null, region: "", varietal: "", notes: "", targetPriceCents: null,
    }),
    onSuccess: () => done(`Added to ${data.lists.find((l) => l.id === parseInt(listId, 10))?.name ?? "list"}.`),
  });
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-2xl italic italic">Add to a list</h2>
      <p>{wine.vintage ?? "NV"} {label(wine)}</p>
      <Field label="List">
        <select className={inputCls} value={listId} onChange={(e) => setListId(e.target.value)}>
          {data.lists.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.items.length})</option>)}
        </select>
      </Field>
      <ErrorText error={add.error} />
      <button className={primaryCls} disabled={add.isPending || !listId} onClick={() => add.mutate()}>Add to list</button>
    </div>
  );
}

// ---------- Insights ----------
function InsightsTab({ data, go }: { data: State; go: (t: Tab) => void }) {
  const total = data.wines.reduce((n, w) => n + w.quantity, 0);
  const byRegion = bucketize(data.wines.map((w) => [w.region, w.quantity]), total);
  const byVarietal = bucketize(data.wines.map((w) => [w.varietal, w.quantity]), total);
  const byType = bucketize(data.wines.map((w) => [wineType(w), w.quantity]), total);
  const byDecade = bucketize(data.wines.map((w) => [w.vintage ? `${Math.floor(w.vintage / 10) * 10}s` : "NV / unknown", w.quantity]), total);
  const spend = new Map<number, number>();
  for (const w of data.wines) {
    if (w.purchasePriceCents !== null && w.purchaseDate) {
      const y = parseInt(w.purchaseDate.slice(0, 4), 10);
      if (Number.isFinite(y)) spend.set(y, (spend.get(y) ?? 0) + w.purchasePriceCents * w.quantity);
    }
  }
  const consumed = new Map<number, number>();
  for (const t of data.tastings) {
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
  const noWindow = data.wines.filter((w) => w.quantity > 0 && w.drinkFromYear === null && w.drinkToYear === null).length;
  if (noWindow > 0) notes.push(`${noWindow} wine(s) have no drink window set.`);
  if (total > 0 && notes.length === 0) notes.push("No single region or grape dominates, and every style is represented.");

  return (
    <div>
      <h1 className="font-serif text-4xl italic">Insights</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">Diversification at a glance — descriptive only, from what's actually in the cellar.</p>
      <div className="mt-4 rounded-[var(--radius)] bg-[var(--wine)] p-5 text-white">
        <h2 className="font-serif text-2xl italic italic">Concentration & gaps</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/90">
          {notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
        {total === 0 && (
          <button className="mt-4 rounded-full bg-white/20 px-4 py-2.5 text-sm font-semibold" onClick={() => go("cellar")}>Add the first bottles →</button>
        )}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <BarList title="Bottles by region" rows={byRegion} empty="Add wines with regions to see the mix." />
        <BarList title="Bottles by grape" rows={byVarietal} empty="Add wines with varietals to see the mix." />
        <BarList title="Bottles by type" rows={byType} empty="Red, white, sparkling, rosé — once bottles land." />
        <BarList title="Bottles by vintage decade" rows={byDecade} empty="Vintages will chart here." />
      </div>
      <SectionHead title="Cabinets & zones" />
      <div className="space-y-2">
        {data.locations.map((l) => (
          <div key={l.id} className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
            <div className="flex justify-between text-sm"><span className="font-medium">{l.name}</span><span className="text-[var(--dim)]">{l.occupied}/{l.capacity}</span></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--surface2)]">
              <div className="h-full bg-[var(--accent)]" style={{ width: `${l.capacity ? (l.occupied / l.capacity) * 100 : 0}%` }} />
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">
              Upper {l.upperOccupied}/{l.upperCapacity}{l.upperTempF !== null ? ` at ${l.upperTempF}°F` : ""} · Lower {l.lowerOccupied}/{l.lowerCapacity}{l.lowerTempF !== null ? ` at ${l.lowerTempF}°F` : ""}
            </p>
          </div>
        ))}
        {data.locations.length === 0 && <p className="text-sm text-[var(--dim)]">No cabinets set up yet.</p>}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
          <h3 className="font-semibold">Spending by year</h3>
          {spend.size === 0 ? <p className="mt-2 text-sm text-[var(--dim)]">From purchase price + date on each wine. Nothing recorded yet.</p> : (
            <ul className="mt-2 space-y-1.5 text-sm">
              {[...spend.entries()].sort((a, b) => a[0] - b[0]).map(([y, cents]) => (
                <li key={y} className="flex justify-between"><span>{y}</span><span className="text-[var(--accent)]">{money(cents)}</span></li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-[var(--radius)] bg-[var(--surface)] p-4 ring-1 ring-[var(--border)]">
          <h3 className="font-semibold">Consumption by year</h3>
          {consumed.size === 0 ? <p className="mt-2 text-sm text-[var(--dim)]">From journal entries and opened bottles. Nothing logged yet.</p> : (
            <ul className="mt-2 space-y-1.5 text-sm">
              {[...consumed.entries()].sort((a, b) => a[0] - b[0]).map(([y, count]) => (
                <li key={y} className="flex justify-between"><span>{y}</span><span className="text-[var(--accent)]">{count} opened</span></li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

// ---------- Ask Muse / Scan ----------
const EXAMPLE_COMMANDS = [
  "Mark my delivery received and assign open slots",
  "What should I open tonight?",
  "Where is the [wine]?",
  "Log that we opened the [wine] with friends",
  "Add these bottles from the label photos I'm sending",
  "Add [wine] to my wishlist",
  "Which bottles are past their peak?",
  "How diversified is my cellar?",
];
function CopyCommand({ text, done }: { text: string; done: (m: string) => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="flex w-full items-center justify-between gap-3 rounded-xl bg-[var(--surface2)] px-4 py-3.5 text-left"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); } catch { /* clipboard may be unavailable */ }
        setCopied(true);
        done("Copied — paste it to Muse in chat.");
      }}
    >
      <span className="text-sm font-medium">“{text}”</span>
      <span className="shrink-0 text-xs font-bold text-[var(--accent)]">{copied ? "Copied ✓" : "Copy"}</span>
    </button>
  );
}
function AskSheet({ done, open }: { done: (m: string) => void; open: (s: Sheet) => void }) {
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-3xl italic">Ask Muse</h2>
      <p className="text-sm leading-relaxed text-[var(--dim)]">
        Muse operates this cellar from chat — that's the connector. One sentence can receive a
        delivery and slot every bottle, find where a wine lives, log an opening, or read label
        photos you send. Tap a command to copy it, then paste it in chat.
      </p>
      <div className="space-y-2">
        {EXAMPLE_COMMANDS.map((c) => <CopyCommand key={c} text={c} done={done} />)}
      </div>
      <button className={primaryCls} onClick={() => open({ kind: "scan" })}>◎ Scan labels via chat</button>
    </div>
  );
}
function ScanSheet({ done }: { done: (m: string) => void }) {
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-3xl italic">Labels in, bottles logged</h2>
      <p className="text-sm leading-relaxed text-[var(--dim)]">
        There's no in-app camera recognition here — honestly, chat does it better. Send label,
        receipt, or whole-case photos to Muse in chat; Muse reads them and logs every bottle,
        then assigns open slots (whites to Right-upper at 51°F, everything else to the 55°F zones).
      </p>
      <div className="space-y-2">
        <CopyCommand text="Add these bottles from the label photos I'm sending, and assign open slots" done={done} />
        <CopyCommand text="Here's my receipt — add every bottle on it as a pending delivery" done={done} />
        <CopyCommand text="Here's a photo of the case — log all of them and slot them" done={done} />
      </div>
      <p className="text-xs text-[var(--dim)]">Tip: one clear label per photo reads best; a case photo works when every label faces the camera.</p>
    </div>
  );
}
