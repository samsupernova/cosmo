import { useMemo, useState } from "react";
import {
  Bookmark,
  ChevronRight,
  Play,
  Search,
  Trash2,
  X,
} from "lucide-react";

import { Input } from "@/components/ui/input";
import {
  CELESTIAL_OBJECTS,
  type CelestialObject,
  type CosmicTone,
  type ScaleId,
} from "../data/catalog";
import { resolveCelestialObject } from "../data/dynamicCatalog";
import { COSMIC_TOURS, type CosmicTour } from "../data/tours";

const TONE_DOT: Record<CosmicTone, string> = {
  radiance: "bg-zinc-200",
  ember: "bg-amber-300/80",
  ice: "bg-sky-300/80",
  rose: "bg-rose-300/80",
  leaf: "bg-emerald-300/80",
};

type DrawerTab = "catalog" | "tours" | "saved";
type CategoryFilter = "all" | ScaleId | "stars" | "nebulae";

const CATEGORY_CHIPS: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "solar-system", label: "Solar" },
  { id: "stars", label: "Stars" },
  { id: "nebulae", label: "Nebulae & BH" },
  { id: "local-group", label: "Local Group" },
  { id: "cosmic-web", label: "Cosmic Web" },
];

export function AtlasDrawer({
  selectedId,
  savedIds,
  activeTourId,
  initialTab = "catalog",
  onSelectObject,
  onStartTour,
  onRemoveSaved,
  onClose,
}: {
  selectedId: string | null;
  savedIds: string[];
  activeTourId: string | null;
  initialTab?: DrawerTab;
  onSelectObject: (id: string) => void;
  onStartTour: (tour: CosmicTour) => void;
  onRemoveSaved: (id: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const [filterText, setFilterText] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");

  const visibleObjects = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return CELESTIAL_OBJECTS.filter((obj) => {
      if (obj.secret) return false;
      if (category === "solar-system" && obj.primaryScale !== "solar-system") return false;
      if (category === "local-group" && obj.primaryScale !== "local-group") return false;
      if (category === "cosmic-web" && obj.primaryScale !== "cosmic-web") return false;
      if (
        category === "stars" &&
        !(obj.primaryScale === "milky-way" && (obj.kind === "star" || obj.kind === "exoplanet"))
      ) {
        return false;
      }
      if (
        category === "nebulae" &&
        !(
          obj.primaryScale === "milky-way" &&
          (obj.kind === "nebula" || obj.kind === "black hole" || obj.kind === "neutron star" || obj.kind === "cluster")
        )
      ) {
        return false;
      }
      if (!q) return true;
      return `${obj.name} ${obj.kind} ${obj.region}`.toLowerCase().includes(q);
    });
  }, [category, filterText]);

  const savedObjects = useMemo(
    () => savedIds.map((id) => resolveCelestialObject(id)).filter((o): o is CelestialObject => Boolean(o)),
    [savedIds]
  );

  return (
    <aside
      aria-label="Observatory Atlas & Tours"
      className="catalog-panel fixed inset-x-3 bottom-16 top-[68px] z-30 flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0a0c10]/95 shadow-2xl backdrop-blur-xl sm:inset-x-auto sm:bottom-16 sm:right-5 sm:top-[72px] sm:w-[404px]"
    >
      <header className="flex shrink-0 items-center justify-between border-b border-white/[0.07] px-4 py-3.5">
        <div>
          <p className="font-display text-sm font-semibold text-white">Observatory Atlas</p>
          <p className="font-mono text-[10px] text-zinc-500">
            {CELESTIAL_OBJECTS.filter((o) => !o.secret).length} Cataloged Landmarks · Tours
          </p>
        </div>
        <button
          type="button"
          aria-label="Close atlas"
          onClick={onClose}
          className="grid size-7 place-items-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </header>

      {/* Tabs */}
      <div className="grid shrink-0 grid-cols-3 border-b border-white/[0.07] px-2 pt-1">
        {[
          { id: "catalog" as const, label: "Catalog" },
          { id: "tours" as const, label: "Guided Tours" },
          { id: "saved" as const, label: `Saved (${savedObjects.length})` },
        ].map(({ id, label }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`border-b-2 py-2 text-center text-xs font-medium transition-colors ${
                active
                  ? "border-white text-white"
                  : "border-transparent text-zinc-500 hover:text-zinc-200"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {tab === "catalog" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 space-y-2.5 border-b border-white/[0.06] p-3">
            <div className="relative">
              <Search aria-hidden="true" className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500" />
              <Input
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter by name, constellation, or kind..."
                className="h-8 border-white/[0.09] bg-white/[0.03] pl-8 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {CATEGORY_CHIPS.map((chip) => {
                const active = category === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setCategory(chip.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? "bg-white/[0.12] text-white"
                        : "bg-white/[0.02] text-zinc-500 hover:text-zinc-200"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
            {visibleObjects.map((obj) => {
              const selected = obj.id === selectedId;
              const isSaved = savedIds.includes(obj.id);
              return (
                <button
                  key={obj.id}
                  type="button"
                  onClick={() => {
                    onSelectObject(obj.id);
                    onClose();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? "bg-white/[0.1] text-white"
                      : "hover:bg-white/[0.05]"
                  }`}
                >
                  <span className={`size-1.5 shrink-0 rounded-full ${TONE_DOT[obj.tone]}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-100">
                      <span className="truncate">{obj.name}</span>
                      {isSaved ? <Bookmark aria-hidden="true" className="size-3 shrink-0 fill-zinc-200 text-zinc-200" /> : null}
                    </span>
                    <span className="block truncate font-mono text-[10px] text-zinc-500">
                      {obj.region} · {obj.distance}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-zinc-600" />
                </button>
              );
            })}
            {visibleObjects.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500">No catalog matches found.</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === "tours" ? (
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5">
          {COSMIC_TOURS.map((tour) => {
            const running = activeTourId === tour.id;
            return (
              <div
                key={tour.id}
                className={`rounded-lg border p-3.5 transition-colors ${
                  running ? "border-white/25 bg-white/[0.06]" : "border-white/[0.07] bg-white/[0.02] hover:border-white/[0.15]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-white">{tour.title}</h3>
                    <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-zinc-500">
                      <span>{tour.mode === "earth" ? "Earth Sky" : "3D Flight"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tour.durationEstimate}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onStartTour(tour);
                      onClose();
                    }}
                    className="flex h-7 items-center gap-1 rounded-md bg-zinc-100 px-2.5 text-[11px] font-semibold text-zinc-950 transition-colors hover:bg-white"
                  >
                    <Play aria-hidden="true" className="size-3" />
                    <span>{running ? "Restart" : "Start"}</span>
                  </button>
                </div>
                <p className="mt-2 text-xs leading-4 text-zinc-400">{tour.subtitle}</p>
              </div>
            );
          })}

          <div className="mt-4 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
              Observatory Shortcuts
            </p>
            <div className="mt-2 grid grid-cols-2 gap-y-1.5 font-mono text-[10px] text-zinc-400">
              <span><kbd className="rounded border border-white/10 bg-white/[0.04] px-1 text-zinc-200">/</kbd> Quick search</span>
              <span><kbd className="rounded border border-white/10 bg-white/[0.04] px-1 text-zinc-200">E</kbd> Earth Sky View</span>
              <span><kbd className="rounded border border-white/10 bg-white/[0.04] px-1 text-zinc-200">1–4</kbd> Cosmic scales</span>
              <span><kbd className="rounded border border-white/10 bg-white/[0.04] px-1 text-zinc-200">+ / -</kbd> Zoom / FOV</span>
              <span><kbd className="rounded border border-white/10 bg-white/[0.04] px-1 text-zinc-200">Space</kbd> Time-lapse</span>
              <span><kbd className="rounded border border-white/10 bg-white/[0.04] px-1 text-zinc-200">O</kbd> Auto-orbit</span>
              <span><kbd className="rounded border border-white/10 bg-white/[0.04] px-1 text-zinc-200">H</kbd> Zen / Hide HUD</span>
              <span><kbd className="rounded border border-white/10 bg-white/[0.04] px-1 text-zinc-200">Shift+Drag</kbd> Pan camera</span>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "saved" ? (
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
          {savedObjects.length === 0 ? (
            <div className="py-10 text-center">
              <Bookmark aria-hidden="true" className="mx-auto size-5 text-zinc-600" />
              <p className="mt-2 text-xs text-zinc-400">No saved cosmic landmarks yet.</p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Click &ldquo;Save&rdquo; on any planet, star, nebula, or galaxy to bookmark it here.
              </p>
            </div>
          ) : (
            savedObjects.map((obj) => (
              <div
                key={obj.id}
                className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectObject(obj.id);
                    onClose();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <span className={`size-1.5 shrink-0 rounded-full ${TONE_DOT[obj.tone]}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-zinc-100">{obj.name}</span>
                    <span className="block truncate font-mono text-[10px] text-zinc-500">{obj.region}</span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${obj.name} from saved`}
                  onClick={() => onRemoveSaved(obj.id)}
                  className="grid size-7 place-items-center rounded text-zinc-500 transition-colors hover:bg-white/[0.05] hover:text-rose-300"
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      ) : null}
    </aside>
  );
}
