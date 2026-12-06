import type { User } from "@supabase/supabase-js";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Minus,
  MoonStar,
  Orbit,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LY_PER_AU, formatDistanceLY, type Vec3 } from "./astronomy/coordinates";
import {
  OBSERVER_PRESETS,
  formatDecDeg,
  formatRaHours,
  type ObserverSite,
} from "./astronomy/earthObserver";
import { computeSolarBodyPositionLY } from "./astronomy/solarEphemeris";
import { getBortleSpec } from "./astronomy/skyPlanner";
import { fetchLiveIssTelemetry, type LiveIssFix } from "./astronomy/satelliteTracker";
import {
  CELESTIAL_OBJECTS,
  MAP_SCALES,
  getCelestialObject,
  getObjectPositionLY,
  type CelestialObject,
  type CosmicTone,
  type ScaleId,
} from "./data/catalog";
import { pickVisibleEarthSkyTarget, resolveCelestialObject } from "./data/dynamicCatalog";
import { ESA_METADATA, type GaiaStarTuple, type GalaxyTuple } from "./data/esaBundleData";
import {
  fetchLiveGaiaShell,
  fetchLiveGladeShell,
  fetchLiveObjectEnrichment,
  type EsaObjectEnrichment,
  type EsaSyncStatus,
} from "./data/esaLiveService";
import type { CosmicTour } from "./data/tours";
import {
  SPECTRUM_BANDS,
  type SpectrumBand,
} from "./scene/cosmicShaders";
import { MAX_VIEW_DISTANCE_LY, MIN_VIEW_DISTANCE_LY } from "./scene/cosmicCamera";
import {
  CosmicSonifier,
  computeSonificationProfile,
} from "./audio/cosmicSonification";
import type {
  CosmicTelemetry,
  DistanceCommand,
  EarthLookRequest,
  FlyToRequest,
  ZoomCommand,
} from "./UniverseScene";
import type { EarthViewOptions } from "./scene/EarthSkyLayer";
import { formatTimeOffsetLabel } from "./scene/earthTimeLabel";
import { PaletteProbe, type CosmicPalette } from "./useCosmicPalette";
import { CatalogPanel } from "./ui/CatalogPanel";
import type { CosmicMixAiPatch } from "./ui/CosmicMixLab";
import { CopyrightLink } from "./ui/CopyrightLink";
import { PageLoader } from "./ui/PageLoader";
import { TourBanner } from "./ui/TourBanner";
import type { CopilotAction, CopilotContextSnapshot } from "./ai/copilotTypes";

const LazyUniverseScene = lazy(() =>
  import("./UniverseScene").then((m) => ({ default: m.UniverseScene }))
);
const LazyCosmicMixLab = lazy(() =>
  import("./ui/CosmicMixLab").then((m) => ({ default: m.CosmicMixLab }))
);
const LazySpaceNewsView = lazy(() =>
  import("./ui/SpaceNewsView").then((m) => ({ default: m.SpaceNewsView }))
);
const LazySkyAnalyzerView = lazy(() =>
  import("./ui/SkyAnalyzerView").then((m) => ({ default: m.SkyAnalyzerView }))
);
const LazyAtlasDrawer = lazy(() =>
  import("./ui/AtlasDrawer").then((m) => ({ default: m.AtlasDrawer }))
);
const LazyCopilotDrawer = lazy(() =>
  import("./ui/CopilotDrawer").then((m) => ({ default: m.CopilotDrawer }))
);
const LazyEarthPlannerDrawer = lazy(() =>
  import("./ui/EarthPlannerDrawer").then((m) => ({ default: m.EarthPlannerDrawer }))
);
const LazyAuthModal = lazy(() =>
  import("./ui/AuthModal").then((m) => ({ default: m.AuthModal }))
);
const LazyUserProfileView = lazy(() =>
  import("./ui/UserProfileView").then((m) => ({ default: m.UserProfileView }))
);
const LazyAboutView = lazy(() =>
  import("./ui/AboutView").then((m) => ({ default: m.AboutView }))
);
import {
  getActiveAuthUser,
  loadCloudProfile,
  subscribeAuthState,
  upsertCloudProfile,
} from "./backend/cosmoBackend";
import {
  consumePendingMixPatch,
  consumePendingObservatoryAction,
  getExplorerSession,
  patchExplorerSession,
} from "./session/explorerSession";

export type AppSection =
  | "observatory"
  | "earth"
  | "cosmic-mix"
  | "space-news"
  | "sky-analyzer"
  | "user"
  | "about";

const TONE_CLASSES: Record<CosmicTone, string> = {
  radiance: "bg-zinc-200",
  ember: "bg-amber-300/80",
  ice: "bg-sky-300/80",
  rose: "bg-rose-300/80",
  leaf: "bg-emerald-300/80",
};

const TIME_PRESETS: Array<{ label: string; shortLabel: string; daysPerSec: number }> = [
  { label: "Paused", shortLabel: "Paused", daysPerSec: 0 },
  { label: "Real Time (1×)", shortLabel: "1×", daysPerSec: 1 / 86_400 },
  { label: "1 Day / sec", shortLabel: "1d/s", daysPerSec: 1 },
  { label: "1 Week / sec", shortLabel: "7d/s", daysPerSec: 7 },
  { label: "1 Month / sec", shortLabel: "30d/s", daysPerSec: 30 },
  { label: "1 Year / sec", shortLabel: "1y/s", daysPerSec: 365.25 },
];

const LOG_MIN = Math.log10(MIN_VIEW_DISTANCE_LY);
const LOG_MAX = Math.log10(MAX_VIEW_DISTANCE_LY);

function formatSimClock(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy} ${mm} ${dd}`;
}

function EntryGate({
  onEnter,
}: {
  onEnter: (name: string, preset?: "solar-system" | "earth" | "milky-way" | "cosmic-web") => void;
}) {
  const [callsign, setCallsign] = useState("Wanderer");

  function submitEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onEnter(callsign.trim() || "Wanderer");
  }

  return (
    <section className="pointer-events-none absolute inset-0 z-20 flex items-center justify-start px-5 pb-8 pt-20 sm:px-10">
      <div className="pointer-events-auto w-full max-w-[436px] rounded-xl border border-white/[0.09] bg-[#0a0c10]/92 p-7 shadow-2xl backdrop-blur-xl sm:p-8">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-400">
          Gaia DR3 · Hipparcos · Planck · JPL Horizons
        </p>
        <h1 className="mt-3 max-w-[360px] font-display text-[32px] font-semibold leading-[1.08] tracking-tight text-white sm:text-[38px]">
          Map the living universe at true scale.
        </h1>
        <p className="mt-3.5 text-[13.5px] leading-6 text-zinc-400">
          Travel seamlessly from Solar System ephemerides and ocean moons out across 100,000 light-years of the Milky Way, Local Group galaxies, and the cosmic web—or inspect the night sky from Earth.
        </p>

        <form className="mt-6 space-y-4" onSubmit={submitEntry}>
          <div className="space-y-1.5">
            <label
              className="block font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500"
              htmlFor="cosmo-callsign"
            >
              Observer Callsign
            </label>
            <Input
              id="cosmo-callsign"
              type="text"
              placeholder="Wanderer"
              maxLength={24}
              value={callsign}
              onChange={(event) => setCallsign(event.target.value)}
              className="h-10 rounded-lg border-white/[0.1] bg-white/[0.03] text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-white/25"
            />
          </div>

          <Button
            type="submit"
            size="lg"
            className="h-10 w-full rounded-lg bg-zinc-100 text-[13px] font-semibold text-zinc-950 hover:bg-white"
          >
            Launch Observatory
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </Button>
        </form>

        <div className="mt-6 border-t border-white/[0.07] pt-4">
          <p className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
            Direct Destinations
          </p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: "earth" as const, label: "Earth Night Sky" },
              { id: "milky-way" as const, label: "Milky Way Core" },
              { id: "solar-system" as const, label: "Solar Ephemeris" },
              { id: "cosmic-web" as const, label: "93 Gly Horizon" },
            ].map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => onEnter(callsign.trim() || "Wanderer", id)}
                className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-left text-xs font-medium text-zinc-300 transition-colors hover:border-white/[0.2] hover:bg-white/[0.06] hover:text-white"
              >
                <span className="truncate">{label}</span>
                <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-zinc-500" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Header({
  entered,
  activeSection,
  explorerName,
  signedIn,
  searchTerm,
  searchOpen,
  results,
  earthViewEnabled,
  simTimeMs,
  timePresetIndex,
  atlasOpen,
  copilotOpen,
  savedCount,
  nightVision,
  soundEnabled,
  searchInputRef,
  onSearchChange,
  onFocusSearch,
  onCloseSearch,
  onSelectObject,
  onCycleTimePreset,
  onTogglePauseTime,
  onResetTimeNow,
  onToggleAtlas,
  onToggleCopilot,
  onToggleSound,
  onToggleNightVision,
  onToggleZen,
  onOpenAuth,
}: {
  entered: boolean;
  activeSection: AppSection;
  explorerName: string;
  signedIn: boolean;
  searchTerm: string;
  searchOpen: boolean;
  results: CelestialObject[];
  earthViewEnabled: boolean;
  simTimeMs: number;
  timePresetIndex: number;
  atlasOpen: boolean;
  copilotOpen: boolean;
  savedCount: number;
  nightVision: boolean;
  soundEnabled: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSearchChange: (value: string) => void;
  onFocusSearch: () => void;
  onCloseSearch: () => void;
  onSelectObject: (id: string) => void;
  onCycleTimePreset: () => void;
  onTogglePauseTime: () => void;
  onResetTimeNow: () => void;
  onToggleAtlas: () => void;
  onToggleCopilot: () => void;
  onToggleSound: () => void;
  onToggleNightVision: () => void;
  onToggleZen: () => void;
  onOpenAuth: () => void;
}) {
  const preset = TIME_PRESETS[timePresetIndex] ?? TIME_PRESETS[1]!;
  const sceneActive = activeSection === "observatory" || activeSection === "earth";

  const navItems: Array<{
    to: "/" | "/earth" | "/cosmicMix" | "/news" | "/skyAnalyzer";
    section: AppSection;
    label: string;
  }> = [
    { to: "/", section: "observatory", label: "Universe" },
    { to: "/earth", section: "earth", label: "Earth Sky" },
    { to: "/cosmicMix", section: "cosmic-mix", label: "Cosmic Mix" },
    { to: "/news", section: "space-news", label: "News" },
    { to: "/skyAnalyzer", section: "sky-analyzer", label: "Sky Analyzer" },
  ];

  return (
    <header className="pointer-events-auto fixed inset-x-0 top-0 z-30 border-b border-white/[0.08] bg-[#07080c]/88 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1680px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <Link
            to="/"
            className="font-wordmark shrink-0 text-[15px] font-bold tracking-[0.3em] text-white transition-opacity hover:opacity-80"
            aria-label="COSMO home"
          >
            COSMO
          </Link>

          <span aria-hidden="true" className="hidden h-4 w-px bg-white/[0.1] sm:block" />

          {/* Clean Text-Only Primary Navigation */}
          <nav
            aria-label="Primary observatory sections"
            className="flex min-w-0 items-center gap-0.5 overflow-x-auto sm:gap-1"
          >
            {navItems.map(({ to, section, label }) => {
              const active = activeSection === section;
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? "page" : undefined}
                  className={`relative shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[12.5px] font-medium transition-colors sm:px-3 ${
                    active
                      ? "bg-white/[0.09] text-white"
                      : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {entered && sceneActive ? (
            <div className="relative hidden md:block md:w-52 xl:w-64">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-500"
              />
              <Input
                ref={searchInputRef}
                aria-label="Search the celestial catalog"
                aria-autocomplete="list"
                placeholder="Search catalog..."
                value={searchTerm}
                onFocus={onFocusSearch}
                onBlur={() => setTimeout(onCloseSearch, 140)}
                onChange={(event) => onSearchChange(event.target.value)}
                className="h-8 rounded-md border-white/[0.09] bg-white/[0.03] pl-8 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-white/25 focus:bg-white/[0.05]"
              />
              {searchTerm ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  title="Clear search"
                  onClick={() => {
                    onSearchChange("");
                    onCloseSearch();
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-white/[0.1] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9px] text-zinc-500">
                  /
                </kbd>
              )}

              {searchOpen && results.length > 0 ? (
                <div
                  aria-label="Celestial search results"
                  role="listbox"
                  className="search-results absolute inset-x-0 top-10 z-40 overflow-hidden rounded-lg border border-white/[0.1] bg-[#0b0d12]/98 p-1 shadow-2xl backdrop-blur-xl"
                >
                  {results.map((object) => (
                    <button
                      key={object.id}
                      type="button"
                      role="option"
                      aria-selected="false"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        onSelectObject(object.id);
                        onSearchChange("");
                        onCloseSearch();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-white/[0.07]"
                    >
                      <span className={`size-1.5 shrink-0 rounded-full ${TONE_CLASSES[object.tone]}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-zinc-100">{object.name}</span>
                        <span className="block truncate text-[10px] text-zinc-500">
                          {object.region} · {object.distance}
                        </span>
                      </span>
                      <span className="font-mono text-[9px] uppercase text-zinc-500">{object.kind}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              {searchOpen && searchTerm.trim() && results.length === 0 ? (
                <div className="absolute inset-x-0 top-10 z-40 rounded-lg border border-white/[0.1] bg-[#0b0d12]/98 px-3.5 py-2.5 text-xs text-zinc-400 shadow-2xl">
                  No objects matching &ldquo;{searchTerm}&rdquo;.
                </div>
              ) : null}
            </div>
          ) : null}

          {entered && sceneActive && !earthViewEnabled ? (
            <div className="hidden h-8 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.02] px-1.5 2xl:flex">
              <button
                type="button"
                onClick={onTogglePauseTime}
                title={preset.daysPerSec === 0 ? "Resume orbital clock (Space)" : "Pause orbital clock (Space)"}
                aria-label="Toggle orbital time-lapse"
                className="grid size-6 place-items-center rounded text-zinc-400 transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                {preset.daysPerSec === 0 ? (
                  <Play aria-hidden="true" className="size-3" />
                ) : (
                  <Pause aria-hidden="true" className="size-3" />
                )}
              </button>
              <button
                type="button"
                onClick={onCycleTimePreset}
                title="Cycle simulation speed"
                className="rounded px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 hover:bg-white/[0.06]"
              >
                {preset.shortLabel}
              </button>
              <span className="px-1 font-mono text-[10px] tabular-nums text-zinc-400">
                {formatSimClock(simTimeMs)}
              </span>
              <button
                type="button"
                onClick={onResetTimeNow}
                title="Reset clock to current time"
                aria-label="Reset simulation date to now"
                className="grid size-6 place-items-center rounded text-zinc-500 hover:text-zinc-200"
              >
                <RotateCcw aria-hidden="true" className="size-3" />
              </button>
            </div>
          ) : null}

          {entered && sceneActive ? (
            <button
              type="button"
              aria-pressed={atlasOpen}
              onClick={onToggleAtlas}
              className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                atlasOpen
                  ? "border-white/25 bg-white/[0.1] text-white"
                  : "border-white/[0.08] bg-white/[0.02] text-zinc-300 hover:border-white/[0.16] hover:text-white"
              }`}
            >
              <span>Atlas</span>
              {savedCount > 0 ? (
                <span className="font-mono text-[10px] tabular-nums text-zinc-400">{savedCount}</span>
              ) : null}
            </button>
          ) : null}

          <button
            type="button"
            aria-pressed={copilotOpen}
            onClick={onToggleCopilot}
            title="COSMO AI Astrophysics & Navigation Copilot"
            className={`flex h-8 items-center rounded-md border px-2.5 text-xs font-medium transition-colors ${
              copilotOpen
                ? "border-white/30 bg-white text-zinc-950"
                : "border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:border-white/[0.22] hover:text-white"
            }`}
          >
            Ask AI
          </button>

          <div className="hidden items-center gap-1 border-l border-white/[0.08] pl-2 sm:flex">
            {sceneActive ? (
              <button
                type="button"
                aria-pressed={soundEnabled}
                onClick={onToggleSound}
                title={soundEnabled ? "Mute cosmic sonification (M)" : "Enable cosmic sonification (M)"}
                aria-label="Toggle cosmic audio sonification"
                className={`grid size-8 place-items-center rounded-md transition-colors ${
                  soundEnabled ? "bg-white/[0.1] text-white" : "text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200"
                }`}
              >
                {soundEnabled ? <Volume2 aria-hidden="true" className="size-3.5" /> : <VolumeX aria-hidden="true" className="size-3.5" />}
              </button>
            ) : null}

            <button
              type="button"
              aria-pressed={nightVision}
              onClick={onToggleNightVision}
              title="Red night-vision astronomy mode"
              aria-label="Toggle night-vision mode"
              className={`grid size-8 place-items-center rounded-md transition-colors ${
                nightVision ? "bg-rose-500/15 text-rose-300" : "text-zinc-500 hover:bg-white/[0.05] hover:text-zinc-200"
              }`}
            >
              <MoonStar aria-hidden="true" className="size-3.5" />
            </button>

            {entered && sceneActive ? (
              <button
                type="button"
                onClick={onToggleZen}
                title="Hide UI overlay (H)"
                aria-label="Hide interface for Zen viewing"
                className="grid size-8 place-items-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.05] hover:text-zinc-200"
              >
                <EyeOff aria-hidden="true" className="size-3.5" />
              </button>
            ) : null}
          </div>

          {signedIn || activeSection === "user" ? (
            <Link
              to="/user"
              aria-current={activeSection === "user" ? "page" : undefined}
              title={signedIn ? `${explorerName} profile` : "Observer profile"}
              aria-label={signedIn ? `${explorerName} profile` : "Observer profile"}
              className={`flex h-8 shrink-0 items-center justify-center rounded-full border px-1.5 text-xs font-medium transition-colors lg:gap-2 lg:pl-1.5 lg:pr-3 ${
                activeSection === "user"
                  ? "border-white/25 bg-white/[0.1] text-white"
                  : "border-white/[0.1] bg-white/[0.03] text-zinc-200 hover:border-white/25 hover:bg-white/[0.07]"
              }`}
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-white/[0.12] font-wordmark text-[10px] font-bold text-white">
                {explorerName.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden max-w-[92px] truncate text-xs font-medium text-zinc-200 lg:inline">
                {explorerName}
              </span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              title="Sign in"
              aria-label="Sign in"
              className="flex h-8 shrink-0 items-center justify-center rounded-md border border-white/[0.09] bg-white/[0.02] px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
            >
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

function ScaleNavigation({
  currentScale,
  earthViewEnabled,
  onSelectEarthView,
  onChange,
  onQuickTour,
}: {
  currentScale: ScaleId;
  earthViewEnabled: boolean;
  onSelectEarthView: () => void;
  onChange: (scale: ScaleId) => void;
  onQuickTour: () => void;
}) {
  return (
    <nav aria-label="Cosmic distance" className="p-2">
      <p className="px-2 pb-1.5 pt-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
        Vantage Point
      </p>
      <button
        type="button"
        aria-pressed={earthViewEnabled}
        onClick={onSelectEarthView}
        className={`scale-nav-button flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left ${
          earthViewEnabled
            ? "bg-white/[0.1] text-white"
            : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
        }`}
      >
        <span className="min-w-0">
          <span className="block truncate text-xs font-medium text-inherit">Earth Sky View</span>
          <span className="block truncate font-mono text-[9px] text-zinc-500">88 Constellations</span>
        </span>
        <span className="font-mono text-[9px] text-zinc-600">E</span>
      </button>

      <p className="mt-2.5 border-t border-white/[0.06] px-2 pb-1.5 pt-2.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
        Cosmic Tiers
      </p>
      <div className="space-y-0.5">
        {MAP_SCALES.map(({ id, label, eyebrow }, idx) => {
          const active = !earthViewEnabled && currentScale === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(id)}
              className={`scale-nav-button flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left ${
                active
                  ? "bg-white/[0.1] text-white"
                  : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
              }`}
            >
              <span className="min-w-0 pr-2">
                <span className="block truncate text-xs font-medium text-inherit">{label}</span>
                <span className="block truncate font-mono text-[9px] text-zinc-500">{eyebrow}</span>
              </span>
              <span className="font-mono text-[9px] tabular-nums text-zinc-600">{idx + 1}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onQuickTour}
        className="mt-2 flex w-full items-center justify-between rounded-md border border-white/[0.07] bg-white/[0.02] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/[0.16] hover:bg-white/[0.05] hover:text-white"
      >
        <span>Guided Tours</span>
        <ChevronRight aria-hidden="true" className="size-3.5 text-zinc-500" />
      </button>
    </nav>
  );
}

function MobileScaleBar({
  currentScale,
  earthViewEnabled,
  onSelectEarthView,
  onChange,
}: {
  currentScale: ScaleId;
  earthViewEnabled: boolean;
  onSelectEarthView: () => void;
  onChange: (scale: ScaleId) => void;
}) {
  return (
    <nav
      aria-label="Cosmic distance"
      className="fixed inset-x-3 top-[66px] z-20 grid grid-cols-5 gap-1 rounded-lg border border-white/[0.08] bg-[#090b10]/92 p-1 shadow-xl backdrop-blur-xl sm:hidden"
    >
      <button
        type="button"
        aria-label="Earth Sky View"
        aria-pressed={earthViewEnabled}
        onClick={onSelectEarthView}
        className={`rounded py-1.5 text-[10px] font-medium transition-colors ${
          earthViewEnabled ? "bg-white/[0.12] text-white" : "text-zinc-400"
        }`}
      >
        Earth
      </button>
      {MAP_SCALES.map(({ id, label }) => {
        const active = !earthViewEnabled && currentScale === id;
        const mobileLabel: Record<ScaleId, string> = {
          "solar-system": "Solar",
          "milky-way": "Galaxy",
          "local-group": "Group",
          "cosmic-web": "Web",
        };

        return (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={active}
            title={label}
            onClick={() => onChange(id)}
            className={`rounded py-1.5 text-[10px] font-medium transition-colors ${
              active ? "bg-white/[0.12] text-white" : "text-zinc-400"
            }`}
          >
            {mobileLabel[id]}
          </button>
        );
      })}
    </nav>
  );
}

function SpectrumSelector({
  band,
  onChange,
}: {
  band: SpectrumBand;
  onChange: (band: SpectrumBand) => void;
}) {
  const activeSpec = SPECTRUM_BANDS.find((s) => s.id === band) ?? SPECTRUM_BANDS[0]!;
  return (
    <section aria-label="Observatory wavelength spectrum" className="p-2.5">
      <div className="mb-1.5 flex items-center justify-between px-0.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
        <span>Spectrum</span>
        <span className="text-zinc-300">{activeSpec.wavelengthLabel}</span>
      </div>
      <div className="grid grid-cols-4 gap-0.5 rounded-md border border-white/[0.06] bg-white/[0.02] p-0.5">
        {SPECTRUM_BANDS.map((spec) => {
          const active = spec.id === band;
          return (
            <button
              key={spec.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(spec.id)}
              title={`${spec.label} (${spec.wavelengthLabel}): ${spec.description}`}
              className={`rounded py-1 font-mono text-[9.5px] uppercase transition-colors ${
                active ? "bg-white/[0.12] text-white" : "text-zinc-500 hover:text-zinc-200"
              }`}
            >
              {spec.shortLabel}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 truncate px-0.5 text-[10px] text-zinc-500">{activeSpec.description}</p>
    </section>
  );
}

function EarthSkyControls({
  site,
  timeOffsetHours,
  bortleLevel,
  showConstellations,
  showGrid,
  showHorizon,
  solidHorizon,
  showSatellites,
  plannerOpen,
  onChangeSite,
  onUseGps,
  onChangeTimeOffset,
  onChangeBortle,
  onLookCardinal,
  onToggleConstellations,
  onToggleGrid,
  onToggleHorizon,
  onToggleSolidHorizon,
  onToggleSatellites,
  onTogglePlanner,
}: {
  site: ObserverSite;
  timeOffsetHours: number;
  bortleLevel: number;
  showConstellations: boolean;
  showGrid: boolean;
  showHorizon: boolean;
  solidHorizon: boolean;
  showSatellites: boolean;
  plannerOpen: boolean;
  onChangeSite: (site: ObserverSite) => void;
  onUseGps: () => void;
  onChangeTimeOffset: (hours: number) => void;
  onChangeBortle: (level: number) => void;
  onLookCardinal: (azDeg: number, altDeg: number) => void;
  onToggleConstellations: () => void;
  onToggleGrid: () => void;
  onToggleHorizon: () => void;
  onToggleSolidHorizon: () => void;
  onToggleSatellites: () => void;
  onTogglePlanner: () => void;
}) {
  const bortleSpec = getBortleSpec(bortleLevel);
  return (
    <section aria-label="Earth sky controls" className="p-2.5">
      <div className="flex items-center justify-between gap-2 pb-1.5">
        <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
          Observer Site
        </span>
        <button
          type="button"
          onClick={onUseGps}
          className="font-mono text-[9px] uppercase text-zinc-300 underline-offset-2 hover:text-white hover:underline"
          title="Use browser location"
        >
          Use GPS
        </button>
      </div>

      <select
        aria-label="Observer location"
        value={site.id}
        onChange={(e) => {
          const found = OBSERVER_PRESETS.find((s) => s.id === e.target.value);
          if (found) onChangeSite(found);
        }}
        className="w-full rounded-md border border-white/[0.09] bg-white/[0.03] px-2 py-1.5 text-[11px] text-zinc-100 outline-none focus:border-white/25"
      >
        {!OBSERVER_PRESETS.some((s) => s.id === site.id) && (
          <option value={site.id} className="bg-[#0a0c10]">{site.label}</option>
        )}
        {OBSERVER_PRESETS.map((s) => (
          <option key={s.id} value={s.id} className="bg-[#0a0c10] text-zinc-100">
            {s.label}
          </option>
        ))}
      </select>

      <div className="mt-3 flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.12em] text-zinc-500">
        <span>Sky Time</span>
        <span className="text-zinc-200">{formatTimeOffsetLabel(timeOffsetHours)}</span>
      </div>
      <div className="mt-1 grid grid-cols-5 gap-1">
        {[-6, 0, 3, 6, 12].map((hrs) => (
          <button
            key={hrs}
            type="button"
            onClick={() => onChangeTimeOffset(hrs)}
            className={`rounded py-1 font-mono text-[9.5px] transition-colors ${
              timeOffsetHours === hrs
                ? "bg-white/[0.12] text-white"
                : "bg-white/[0.02] text-zinc-500 hover:text-zinc-200"
            }`}
          >
            {hrs === 0 ? "Now" : hrs > 0 ? `+${hrs}h` : `${hrs}h`}
          </button>
        ))}
      </div>

      <p className="mt-3 font-mono text-[9.5px] uppercase tracking-[0.12em] text-zinc-500">
        Horizon Slew
      </p>
      <div className="mt-1 grid grid-cols-5 gap-1">
        {[
          { label: "N", az: 0, alt: 24 },
          { label: "E", az: 90, alt: 24 },
          { label: "S", az: 180, alt: 24 },
          { label: "W", az: 270, alt: 24 },
          { label: "Zen", az: 180, alt: 86 },
        ].map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onLookCardinal(c.az, c.alt)}
            className="rounded border border-white/[0.06] bg-white/[0.02] py-1 font-mono text-[9.5px] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-white"
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-0.5 border-t border-white/[0.06] pt-2">
        {[
          { label: "Constellations", on: showConstellations, toggle: onToggleConstellations },
          { label: "RA/Dec & Ecliptic", on: showGrid, toggle: onToggleGrid },
          { label: "Horizon & Ridge", on: showHorizon, toggle: onToggleHorizon },
          { label: "Live Satellites", on: showSatellites, toggle: onToggleSatellites },
        ].map((row) => (
          <button
            key={row.label}
            type="button"
            aria-pressed={row.on}
            onClick={row.toggle}
            className="flex w-full items-center justify-between rounded px-2 py-1 text-[11px] transition-colors hover:bg-white/[0.04]"
          >
            <span className={row.on ? "text-zinc-200" : "text-zinc-500"}>{row.label}</span>
            <span className={`font-mono text-[9.5px] uppercase ${row.on ? "text-zinc-100" : "text-zinc-600"}`}>
              {row.on ? "On" : "Off"}
            </span>
          </button>
        ))}
        {showHorizon ? (
          <button
            type="button"
            aria-pressed={solidHorizon}
            onClick={onToggleSolidHorizon}
            className="flex w-full items-center justify-between rounded px-2 py-1 text-[11px] text-zinc-400 transition-colors hover:bg-white/[0.04] hover:text-zinc-200"
          >
            <span>Earth Ground</span>
            <span className="font-mono text-[9.5px] uppercase text-zinc-200">
              {solidHorizon ? "Solid" : "See-Thru"}
            </span>
          </button>
        ) : null}
      </div>

      <div className="mt-2.5 border-t border-white/[0.06] pt-2.5">
        <div className="flex items-center justify-between font-mono text-[9.5px] text-zinc-500">
          <span>Bortle {bortleSpec.level} · NELM {bortleSpec.nelm}</span>
          <span className="max-w-[74px] truncate text-zinc-300">{bortleSpec.label.split(" ")[0]}</span>
        </div>
        <input
          type="range"
          aria-label="Bortle light pollution sky scale"
          min={1}
          max={9}
          step={1}
          value={bortleLevel}
          onChange={(e) => onChangeBortle(Number(e.target.value))}
          className="cosmic-scrubber mt-2 w-full"
        />
      </div>

      <button
        type="button"
        aria-pressed={plannerOpen}
        onClick={onTogglePlanner}
        className={`mt-3 flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
          plannerOpen
            ? "border-white/25 bg-white/[0.1] text-white"
            : "border-white/[0.08] bg-white/[0.02] text-zinc-300 hover:border-white/[0.18] hover:text-white"
        }`}
      >
        <span>Sky Planner & Passes</span>
        <ChevronRight aria-hidden="true" className="size-3.5 text-zinc-500" />
      </button>
    </section>
  );
}

export function UniverseExplorer({
  routeSection = "observatory",
}: {
  routeSection?: AppSection;
}) {
  const navigate = useNavigate();
  const initialSession = getExplorerSession();
  const activeSection = routeSection;
  const sceneActive = activeSection === "observatory" || activeSection === "earth";

  const [palette, setPalette] = useState<CosmicPalette | null>(null);
  const [entered, setEntered] = useState<boolean>(
    () => (routeSection !== "observatory" ? true : initialSession.entered)
  );
  const [explorerName, setExplorerName] = useState<string>(() => initialSession.explorerName);
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    routeSection === "earth" && initialSession.selectedId === "earth"
      ? "orion-nebula"
      : initialSession.selectedId
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState<boolean>(() => initialSession.copilotOpen);
  const [aiMixPatch, setAiMixPatch] = useState<CosmicMixAiPatch | null>(() =>
    routeSection === "cosmic-mix" ? initialSession.pendingMixPatch : null
  );
  const [atlasInitialTab, setAtlasInitialTab] = useState<"catalog" | "tours" | "saved">("catalog");
  const [savedIds, setSavedIds] = useState<string[]>(() => initialSession.savedIds);
  const [pinnedCompareId, setPinnedCompareId] = useState<string | null>(() => initialSession.pinnedCompareId);
  const [nightVision, setNightVision] = useState<boolean>(() => initialSession.nightVision);
  const [spectrumBand, setSpectrumBand] = useState<SpectrumBand>(() => initialSession.spectrumBand);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const sonifierRef = useRef<CosmicSonifier | null>(null);

  // Orbital simulation speed & turntable auto-orbit
  const [timePresetIndex, setTimePresetIndex] = useState<number>(() => initialSession.timePresetIndex);
  const [timeResetNonce, setTimeResetNonce] = useState(0);
  const [autoOrbit, setAutoOrbit] = useState<boolean>(() => initialSession.autoOrbit);

  const [telemetry, setTelemetry] = useState<CosmicTelemetry>(() => {
    const startScaleDef = MAP_SCALES.find((s) => s.id === initialSession.scale);
    return {
      distanceLY: startScaleDef?.defaultViewDistanceLY ?? 12 * LY_PER_AU,
      scale: initialSession.scale,
      lodDescription:
        initialSession.scale === "cosmic-web"
          ? "Observable Universe"
          : initialSession.scale === "local-group"
            ? "Local Group Galaxies"
            : initialSession.scale === "milky-way"
              ? "Milky Way Galaxy"
              : "Inner & Outer Solar System",
      simTimeMs: Date.now(),
    };
  });

  const [flyRequest, setFlyRequest] = useState<FlyToRequest | null>(null);
  const [earthLookRequest, setEarthLookRequest] = useState<EarthLookRequest | null>(null);
  const [zoomCommand, setZoomCommand] = useState<ZoomCommand | null>(null);
  const [distanceCommand, setDistanceCommand] = useState<DistanceCommand | null>(null);
  const nonceRef = useRef(1);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Earth Sky View state (synced with /earth route)
  const [earthViewEnabled, setEarthViewEnabled] = useState<boolean>(() => routeSection === "earth");
  const [observerSite, setObserverSite] = useState<ObserverSite>(() => initialSession.observerSite);
  const [skyTimeOffsetHours, setSkyTimeOffsetHours] = useState(0);
  const [skyClockMs, setSkyClockMs] = useState<number>(() => Date.now());
  const [bortleLevel, setBortleLevel] = useState<number>(() => initialSession.bortleLevel);
  const [solidHorizon, setSolidHorizon] = useState<boolean>(() => initialSession.solidHorizon);
  const [showSatellites, setShowSatellites] = useState<boolean>(() => initialSession.showSatellites);
  const [plannerOpen, setPlannerOpen] = useState(false);
  const [liveIssFix, setLiveIssFix] = useState<LiveIssFix | null>(null);
  const [showConstellations, setShowConstellations] = useState(true);
  const [showSkyGrid, setShowSkyGrid] = useState(true);
  const [showHorizon, setShowHorizon] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const loadedCloudUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    void getActiveAuthUser().then((user) => setAuthUser(user));
    return subscribeAuthState((user) => {
      setAuthUser(user);
      if (!user) loadedCloudUserIdRef.current = null;
    });
  }, []);

  useEffect(() => {
    if (!authUser || loadedCloudUserIdRef.current === authUser.id) return;
    loadedCloudUserIdRef.current = authUser.id;
    const metaCallsign =
      typeof authUser.user_metadata?.["callsign"] === "string"
        ? authUser.user_metadata["callsign"]
        : undefined;
    void loadCloudProfile(authUser.id).then((res) => {
      if (!res.ok) return;
      if (res.data) {
        setExplorerName(res.data.callsign);
        setSavedIds(res.data.savedIds);
        if (res.data.observerSite) setObserverSite(res.data.observerSite);
        setBortleLevel(res.data.bortleLevel);
        setSpectrumBand(res.data.spectrumBand);
        setNightVision(res.data.nightVision);
      } else if (metaCallsign) {
        setExplorerName(metaCallsign);
      }
    });
  }, [authUser]);

  useEffect(() => {
    if (!authUser || loadedCloudUserIdRef.current !== authUser.id) return;
    const timer = window.setTimeout(() => {
      void upsertCloudProfile({
        id: authUser.id,
        callsign: explorerName,
        savedIds,
        observerSite,
        bortleLevel,
        spectrumBand,
        nightVision,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [authUser, explorerName, savedIds, observerSite, bortleLevel, spectrumBand, nightVision]);

  useEffect(() => {
    setEarthViewEnabled(routeSection === "earth");
    setZenMode(false);
    setSearchOpen(false);
    setAtlasOpen(false);
    if (routeSection !== "earth") setPlannerOpen(false);
    if (routeSection !== "observatory") {
      setEntered(true);
      patchExplorerSession({ entered: true });
    }
    if (routeSection === "cosmic-mix") {
      const nextPatch = consumePendingMixPatch();
      if (nextPatch) setAiMixPatch(nextPatch);
    }
  }, [routeSection]);

  useEffect(() => {
    if (!earthViewEnabled) return;
    setSkyClockMs(Date.now());
    const id = window.setInterval(() => setSkyClockMs(Date.now()), 15_000);
    let cancelled = false;
    void fetchLiveIssTelemetry().then((fix) => {
      if (!cancelled && fix) setLiveIssFix(fix);
    });
    return () => {
      window.clearInterval(id);
      cancelled = true;
    };
  }, [earthViewEnabled]);

  useEffect(() => {
    patchExplorerSession({
      entered,
      explorerName,
      selectedId,
      savedIds,
      pinnedCompareId,
      nightVision,
      spectrumBand,
      bortleLevel,
      solidHorizon,
      showSatellites,
      copilotOpen,
      timePresetIndex,
      autoOrbit,
      observerSite,
      scale: telemetry.scale,
    });
  }, [
    entered,
    explorerName,
    selectedId,
    savedIds,
    pinnedCompareId,
    nightVision,
    spectrumBand,
    bortleLevel,
    solidHorizon,
    showSatellites,
    copilotOpen,
    timePresetIndex,
    autoOrbit,
    observerSite,
    telemetry.scale,
  ]);

  const toggleSound = useCallback(async () => {
    const next = !soundEnabled;
    if (!sonifierRef.current) {
      sonifierRef.current = new CosmicSonifier();
    }
    const active = await sonifierRef.current.setEnabled(next);
    setSoundEnabled(active);
  }, [soundEnabled]);

  useEffect(() => {
    if (!sceneActive && soundEnabled && sonifierRef.current) {
      void sonifierRef.current.setEnabled(false);
      setSoundEnabled(false);
    }
  }, [sceneActive, soundEnabled]);

  useEffect(() => () => {
    sonifierRef.current?.dispose();
    sonifierRef.current = null;
  }, []);

  // Guided Tour state
  const [activeTour, setActiveTour] = useState<CosmicTour | null>(null);
  const [tourStopIdx, setTourStopIdx] = useState(0);
  const [tourAutoPlay, setTourAutoPlay] = useState(false);

  const earthViewOptions: EarthViewOptions = useMemo(
    () => ({
      enabled: earthViewEnabled,
      showConstellations,
      showGrid: showSkyGrid,
      showHorizon,
      latDeg: observerSite.latDeg,
      lonDeg: observerSite.lonDeg,
      skyDate: new Date(skyClockMs + skyTimeOffsetHours * 3_600_000),
      spectrumBand,
      bortleLevel,
      solidHorizon,
      showSatellites,
      liveIssFix,
    }),
    [
      earthViewEnabled,
      showConstellations,
      showSkyGrid,
      showHorizon,
      observerSite,
      skyClockMs,
      skyTimeOffsetHours,
      spectrumBand,
      bortleLevel,
      solidHorizon,
      showSatellites,
      liveIssFix,
    ]
  );

  const [esaSyncStatus, setEsaSyncStatus] = useState<EsaSyncStatus>("bundled");
  const [extraGaiaStars, setExtraGaiaStars] = useState<Array<{ tuple: GaiaStarTuple; posLY: Vec3 }>>([]);
  const [extraGalaxies, setExtraGalaxies] = useState<Array<{ tuple: GalaxyTuple; posLY: Vec3 }>>([]);
  const [enrichment, setEnrichment] = useState<EsaObjectEnrichment | null>(null);

  const selectedObject = useMemo(
    () =>
      resolveCelestialObject(selectedId, {
        skyDate: earthViewOptions.skyDate,
        latDeg: observerSite.latDeg,
        lonDeg: observerSite.lonDeg,
        liveIssFix,
      }),
    [selectedId, earthViewOptions.skyDate, observerSite.latDeg, observerSite.lonDeg, liveIssFix]
  );
  const earthObject = getCelestialObject("earth");
  const pinnedCompareObject = useMemo(
    () =>
      resolveCelestialObject(pinnedCompareId, {
        skyDate: earthViewOptions.skyDate,
        latDeg: observerSite.latDeg,
        lonDeg: observerSite.lonDeg,
        liveIssFix,
      }) ?? null,
    [pinnedCompareId, earthViewOptions.skyDate, observerSite.latDeg, observerSite.lonDeg, liveIssFix]
  );

  const sonificationProfile = useMemo(
    () =>
      computeSonificationProfile({
        distanceLY: telemetry.distanceLY,
        scale: telemetry.scale,
        spectrumBand,
        earthViewEnabled,
        selectedObject,
      }),
    [telemetry.distanceLY, telemetry.scale, spectrumBand, earthViewEnabled, selectedObject]
  );

  useEffect(() => {
    if (!soundEnabled || !sonifierRef.current) return;
    sonifierRef.current.updateState({
      distanceLY: telemetry.distanceLY,
      scale: telemetry.scale,
      spectrumBand,
      earthViewEnabled,
      selectedObject,
    });
  }, [soundEnabled, telemetry.distanceLY, telemetry.scale, spectrumBand, earthViewEnabled, selectedObject]);

  const lastChimeIdRef = useRef<string | null>(selectedId);
  useEffect(() => {
    if (selectedObject && selectedObject.id !== lastChimeIdRef.current) {
      lastChimeIdRef.current = selectedObject.id;
      if (soundEnabled && sonifierRef.current) {
        sonifierRef.current.playSelectionChime(selectedObject.kind, spectrumBand);
      }
    }
  }, [selectedObject, soundEnabled, spectrumBand]);
  const activeTimePreset = TIME_PRESETS[timePresetIndex] ?? TIME_PRESETS[1]!;

  const totalBundledCount = useMemo(
    () =>
      ESA_METADATA.counts.hipparcos +
      ESA_METADATA.counts.gaiaNearby +
      ESA_METADATA.counts.gaiaDisk +
      ESA_METADATA.counts.planckSZ +
      ESA_METADATA.counts.gladeLaniakea +
      ESA_METADATA.counts.gladeDeep,
    []
  );

  const searchResults = CELESTIAL_OBJECTS.filter(
    (object) =>
      !object.secret &&
      `${object.name} ${object.kind} ${object.region}`.toLowerCase().includes(searchTerm.trim().toLowerCase())
  ).slice(0, 8);

  const scaleNeighbors = useMemo(() => {
    if (!selectedObject) return { prev: null, next: null };
    const peers = CELESTIAL_OBJECTS.filter(
      (o) => !o.secret && o.primaryScale === selectedObject.primaryScale
    );
    const idx = peers.findIndex((o) => o.id === selectedObject.id);
    if (idx < 0) return { prev: null, next: null };
    return {
      prev: idx > 0 ? peers[idx - 1]! : null,
      next: idx < peers.length - 1 ? peers[idx + 1]! : null,
    };
  }, [selectedObject]);

  useEffect(() => {
    if (!selectedObject || selectedObject.kind === "spacecraft" || selectedObject.kind === "constellation") {
      setEnrichment(null);
      return;
    }
    let cancelled = false;
    fetchLiveObjectEnrichment(
      selectedObject.id,
      selectedObject.raDeg,
      selectedObject.decDeg,
      selectedObject.kind,
      selectedObject.name
    ).then((res) => {
      if (!cancelled) setEnrichment(res);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedObject]);

  const flyToPosition = useCallback((targetLY: Vec3, distanceLY: number) => {
    nonceRef.current += 1;
    setFlyRequest({ targetLY, distanceLY, nonce: nonceRef.current });
  }, []);

  const lookAtFromEarth = useCallback((targetLY: Vec3, fovDeg?: number) => {
    nonceRef.current += 1;
    setEarthLookRequest({
      targetLY,
      ...(fovDeg != null ? { fovDeg } : {}),
      nonce: nonceRef.current,
    });
  }, []);

  const lookAtCardinal = useCallback((azDeg: number, altDeg: number) => {
    nonceRef.current += 1;
    setEarthLookRequest({ azDeg, altDeg, nonce: nonceRef.current });
  }, []);

  const enterEarthView = useCallback(() => {
    setAtlasOpen(false);
    const resolved = pickVisibleEarthSkyTarget(
      selectedId,
      earthViewOptions.skyDate,
      observerSite,
      liveIssFix
    );
    const fallbackTarget = resolved?.object ?? getCelestialObject("polaris");
    if (routeSection !== "earth") {
      patchExplorerSession({
        entered: true,
        ...(fallbackTarget ? { selectedId: fallbackTarget.id } : {}),
        pendingAction: resolved
          ? { type: "earth-object", objectId: resolved.object.id }
          : {
              type: "earth-look",
              targetLY: fallbackTarget?.positionLY ?? [0, 0, 0],
              fovDeg: 58,
            },
      });
      void navigate({ to: "/earth" });
      return;
    }
    setEarthViewEnabled(true);
    if (resolved) {
      setSelectedId(resolved.object.id);
      lookAtFromEarth(resolved.positionLY, 58);
    } else {
      lookAtCardinal(180, 34);
    }
  }, [
    routeSection,
    selectedId,
    navigate,
    lookAtFromEarth,
    lookAtCardinal,
    earthViewOptions.skyDate,
    observerSite,
    liveIssFix,
  ]);

  const flyToScale = useCallback(
    (scale: ScaleId, liveDateMs: number) => {
      const scaleDef = MAP_SCALES.find((s) => s.id === scale);
      if (!scaleDef) return;
      const targetObj = getCelestialObject(scaleDef.defaultTargetId);
      setSelectedId(scaleDef.defaultTargetId);
      const liveDate = new Date(liveDateMs);

      if (scale === "local-group") {
        const m31 = getCelestialObject("andromeda");
        const m31Pos = m31 ? getObjectPositionLY(m31, liveDate) : ([0, 0, 0] as Vec3);
        flyToPosition([m31Pos[0] * 0.45, m31Pos[1] * 0.45, m31Pos[2] * 0.45], scaleDef.defaultViewDistanceLY);
      } else if (scale === "cosmic-web") {
        flyToPosition([0, 0, 0], scaleDef.defaultViewDistanceLY);
      } else {
        const pos = targetObj ? getObjectPositionLY(targetObj, liveDate) : ([0, 0, 0] as Vec3);
        flyToPosition(pos, scaleDef.defaultViewDistanceLY);
      }
    },
    [flyToPosition]
  );

  const selectObject = useCallback(
    (id: string) => {
      const object = resolveCelestialObject(id, {
        skyDate: earthViewOptions.skyDate,
        latDeg: observerSite.latDeg,
        lonDeg: observerSite.lonDeg,
        liveIssFix,
      });
      if (!object) return;
      setSelectedId(object.id);
      setAtlasOpen(false);
      setCopilotOpen(false);
      setPlannerOpen(false);
      const simDate = new Date(earthViewEnabled ? earthViewOptions.skyDate.getTime() : telemetry.simTimeMs);
      if (earthViewEnabled) {
        if (object.id === "earth") {
          patchExplorerSession({
            entered: true,
            selectedId: object.id,
            pendingAction: { type: "fly-object", objectId: object.id },
          });
          if (routeSection !== "observatory") {
            void navigate({ to: "/" });
          } else {
            setEarthViewEnabled(false);
            flyToPosition(getObjectPositionLY(object, simDate), object.idealViewDistanceLY);
          }
        } else {
          lookAtFromEarth(getObjectPositionLY(object, earthViewOptions.skyDate));
        }
        return;
      }
      const flyTarget =
        object.kind === "spacecraft" && earthObject
          ? getObjectPositionLY(earthObject, simDate)
          : getObjectPositionLY(object, simDate);
      const flyDist =
        object.kind === "spacecraft" && earthObject
          ? earthObject.idealViewDistanceLY
          : object.idealViewDistanceLY;
      flyToPosition(flyTarget, flyDist);
    },
    [
      routeSection,
      navigate,
      earthViewEnabled,
      flyToPosition,
      lookAtFromEarth,
      earthViewOptions.skyDate,
      observerSite.latDeg,
      observerSite.lonDeg,
      liveIssFix,
      telemetry.simTimeMs,
      earthObject,
    ]
  );

  const changeScale = useCallback(
    (scale: ScaleId) => {
      const scaleDef = MAP_SCALES.find((s) => s.id === scale);
      if (!scaleDef) return;
      setAtlasOpen(false);

      if (routeSection !== "observatory") {
        patchExplorerSession({
          entered: true,
          scale,
          selectedId: scaleDef.defaultTargetId,
          pendingAction: { type: "scale", scale },
        });
        void navigate({ to: "/" });
        return;
      }

      setEarthViewEnabled(false);
      flyToScale(scale, telemetry.simTimeMs);
    },
    [routeSection, navigate, flyToScale, telemetry.simTimeMs]
  );

  useEffect(() => {
    if (!sceneActive) return;
    const pending = consumePendingObservatoryAction();
    if (!pending) {
      if (routeSection === "earth") {
        const resolved = pickVisibleEarthSkyTarget(
          selectedId,
          earthViewOptions.skyDate,
          observerSite,
          liveIssFix
        );
        if (resolved) {
          setSelectedId(resolved.object.id);
          lookAtFromEarth(resolved.positionLY, 58);
        } else {
          lookAtCardinal(180, 34);
        }
      }
      return;
    }

    if (pending.type === "fly-object") {
      const obj = resolveCelestialObject(pending.objectId, {
        skyDate: earthViewOptions.skyDate,
        latDeg: observerSite.latDeg,
        lonDeg: observerSite.lonDeg,
        liveIssFix,
      });
      if (obj) {
        setSelectedId(obj.id);
        const focusTarget =
          obj.kind === "spacecraft" && earthObject ? earthObject : obj;
        flyToPosition(
          getObjectPositionLY(focusTarget, new Date(telemetry.simTimeMs)),
          focusTarget.idealViewDistanceLY
        );
      }
    } else if (pending.type === "fly-coordinates") {
      setSelectedId(null);
      flyToPosition(pending.targetLY, pending.distanceLY);
    } else if (pending.type === "scale") {
      flyToScale(pending.scale, telemetry.simTimeMs);
    } else if (pending.type === "earth-look") {
      lookAtFromEarth(pending.targetLY, pending.fovDeg ?? 48);
    } else if (pending.type === "earth-object") {
      const obj = resolveCelestialObject(pending.objectId, {
        skyDate: earthViewOptions.skyDate,
        latDeg: observerSite.latDeg,
        lonDeg: observerSite.lonDeg,
        liveIssFix,
      });
      if (obj && obj.id !== "earth") {
        setSelectedId(obj.id);
        lookAtFromEarth(getObjectPositionLY(obj, earthViewOptions.skyDate), 54);
      }
    }
    // Consume cross-route intent once on route transition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSection, sceneActive]);

  const goToTourStop = useCallback(
    (tour: CosmicTour, idx: number) => {
      const stop = tour.stops[idx];
      if (!stop) return;
      const obj = getCelestialObject(stop.objectId);
      if (!obj) return;
      setSelectedId(obj.id);
      if (tour.mode === "earth") {
        setEarthViewEnabled(true);
        lookAtFromEarth(getObjectPositionLY(obj, earthViewOptions.skyDate), 34);
      } else {
        setEarthViewEnabled(false);
        flyToPosition(getObjectPositionLY(obj, new Date(telemetry.simTimeMs)), obj.idealViewDistanceLY);
      }
    },
    [earthViewOptions.skyDate, flyToPosition, lookAtFromEarth, telemetry.simTimeMs]
  );

  const startTour = useCallback(
    (tour: CosmicTour) => {
      setActiveTour(tour);
      setTourStopIdx(0);
      setTourAutoPlay(false);
      setAtlasOpen(false);
      goToTourStop(tour, 0);
    },
    [goToTourStop]
  );

  // Auto-advance guided tour every 6.5s when enabled
  useEffect(() => {
    if (!activeTour || !tourAutoPlay) return;
    const id = window.setInterval(() => {
      setTourStopIdx((curr) => {
        if (curr >= activeTour.stops.length - 1) {
          setTourAutoPlay(false);
          return curr;
        }
        const next = curr + 1;
        goToTourStop(activeTour, next);
        return next;
      });
    }, 6500);
    return () => window.clearInterval(id);
  }, [activeTour, tourAutoPlay, goToTourStop]);

  function triggerZoom(direction: -1 | 1) {
    nonceRef.current += 1;
    setZoomCommand({ direction, nonce: nonceRef.current });
  }

  function scrubDistance(logDist: number) {
    if (earthViewEnabled) setEarthViewEnabled(false);
    nonceRef.current += 1;
    setDistanceCommand({ distanceLY: Math.pow(10, logDist), nonce: nonceRef.current });
  }

  function centerCurrentView() {
    if (earthViewEnabled) {
      if (selectedObject && selectedObject.id !== "earth") {
        lookAtFromEarth(getObjectPositionLY(selectedObject, earthViewOptions.skyDate), 26);
      } else {
        nonceRef.current += 1;
        setZoomCommand({ direction: 0, nonce: nonceRef.current });
      }
      return;
    }
    if (selectedObject) {
      flyToPosition(
        getObjectPositionLY(selectedObject, new Date(telemetry.simTimeMs)),
        selectedObject.idealViewDistanceLY
      );
    } else {
      changeScale(telemetry.scale);
    }
  }

  function useBrowserGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const lat = Math.round(pos.coords.latitude * 100) / 100;
      const lon = Math.round(pos.coords.longitude * 100) / 100;
      setObserverSite({
        id: "gps",
        label: `My Sky (${lat >= 0 ? `${lat}° N` : `${Math.abs(lat)}° S`})`,
        latDeg: lat,
        lonDeg: lon,
      });
    });
  }

  async function syncLiveEsaData() {
    if (esaSyncStatus === "syncing") return;
    setEsaSyncStatus("syncing");
    try {
      const [gaiaStars, galaxies] = await Promise.all([
        fetchLiveGaiaShell(3.5, 32.6, 9.2, 650),
        fetchLiveGladeShell(12, 220, -21.2, 750),
      ]);
      if (gaiaStars.length > 0 || galaxies.length > 0) {
        if (gaiaStars.length > 0) setExtraGaiaStars(gaiaStars);
        if (galaxies.length > 0) setExtraGalaxies(galaxies);
        setEsaSyncStatus("live");
      } else {
        setEsaSyncStatus("offline");
      }
    } catch {
      setEsaSyncStatus("offline");
    }
  }

  // Observatory keyboard shortcuts
  useEffect(() => {
    if (!entered || !sceneActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.key === "Escape") {
        if (searchOpen) {
          setSearchOpen(false);
          searchInputRef.current?.blur();
        } else if (atlasOpen) {
          setAtlasOpen(false);
        } else if (zenMode) {
          setZenMode(false);
        }
        return;
      }
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "/") {
        e.preventDefault();
        setZenMode(false);
        setSearchOpen(true);
        searchInputRef.current?.focus();
      } else if (e.key === "=" || e.key === "+") triggerZoom(1);
      else if (e.key === "-") triggerZoom(-1);
      else if (e.key === "e" || e.key === "E") {
        if (earthViewEnabled) changeScale(telemetry.scale);
        else enterEarthView();
      } else if (e.key === "o" || e.key === "O") setAutoOrbit((v) => !v);
      else if (e.key === "h" || e.key === "H") setZenMode((v) => !v);
      else if (e.key === "m" || e.key === "M") void toggleSound();
      else if (e.key === "b" || e.key === "B") {
        setSpectrumBand((curr) => {
          const idx = SPECTRUM_BANDS.findIndex((s) => s.id === curr);
          return SPECTRUM_BANDS[(idx + 1) % SPECTRUM_BANDS.length]!.id;
        });
      }
      else if (e.key === " ") {
        e.preventDefault();
        setTimePresetIndex((idx) => (idx === 0 ? 2 : 0));
      } else if (e.key === "1") changeScale("solar-system");
      else if (e.key === "2") changeScale("milky-way");
      else if (e.key === "3") changeScale("local-group");
      else if (e.key === "4") changeScale("cosmic-web");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [entered, sceneActive, searchOpen, atlasOpen, zenMode, earthViewEnabled, telemetry.scale, changeScale, enterEarthView, toggleSound]);

  function enterObservatory(
    name: string,
    preset?: "solar-system" | "earth" | "milky-way" | "cosmic-web"
  ) {
    setExplorerName(name);
    setEntered(true);
    patchExplorerSession({ explorerName: name, entered: true });
    if (preset === "earth") enterEarthView();
    else if (preset === "milky-way") changeScale("milky-way");
    else if (preset === "cosmic-web") changeScale("cosmic-web");
    else if (preset === "solar-system") changeScale("solar-system");
  }

  function toggleSavedObject() {
    if (!selectedId) return;
    setSavedIds((current) =>
      current.includes(selectedId) ? current.filter((id) => id !== selectedId) : [...current, selectedId]
    );
  }

  const totalRenderedCatalog = totalBundledCount + extraGaiaStars.length + extraGalaxies.length;
  const activeSimDate = earthViewEnabled ? earthViewOptions.skyDate : new Date(telemetry.simTimeMs);
  const currentLogDist = Math.max(LOG_MIN, Math.min(LOG_MAX, Math.log10(Math.max(MIN_VIEW_DISTANCE_LY, telemetry.distanceLY))));

  function executeCopilotAction(action: CopilotAction) {
    setEntered(true);
    setAtlasOpen(false);
    if (action.type === "fly") {
      if (routeSection !== "observatory") {
        patchExplorerSession({
          entered: true,
          selectedId: action.objectId,
          pendingAction: { type: "fly-object", objectId: action.objectId },
        });
        void navigate({ to: "/" });
      } else {
        setEarthViewEnabled(false);
        selectObject(action.objectId);
      }
    } else if (action.type === "earth-sky") {
      const target = action.objectId ? getCelestialObject(action.objectId) : undefined;
      if (routeSection !== "earth") {
        patchExplorerSession({
          entered: true,
          ...(target && target.id !== "earth"
            ? {
              selectedId: target.id,
              pendingAction: { type: "earth-object", objectId: target.id },
            }
            : {}),
        });
        void navigate({ to: "/earth" });
      } else if (target && target.id !== "earth") {
        setSelectedId(target.id);
        lookAtFromEarth(getObjectPositionLY(target, earthViewOptions.skyDate), 44);
      }
    } else if (action.type === "scale") {
      changeScale(action.scale);
    } else if (action.type === "news") {
      void navigate({ to: "/news" });
    } else if (action.type === "sky-analyzer") {
      void navigate({ to: "/skyAnalyzer" });
    } else if (action.type === "cosmic-mix") {
      nonceRef.current += 1;
      const nextPatch: CosmicMixAiPatch = {
        ...(action.preset ? { preset: action.preset } : {}),
        ...(action.gScale != null ? { gScale: action.gScale } : {}),
        ...(action.cScale != null ? { cScale: action.cScale } : {}),
        ...(action.luminosityScale != null ? { luminosityScale: action.luminosityScale } : {}),
        ...(action.lambdaScale != null ? { lambdaScale: action.lambdaScale } : {}),
        ...(action.radiationScale != null ? { radiationScale: action.radiationScale } : {}),
        nonce: nonceRef.current,
      };
      setAiMixPatch(nextPatch);
      patchExplorerSession({ pendingMixPatch: nextPatch });
      if (routeSection !== "cosmic-mix") {
        void navigate({ to: "/cosmicMix" });
      }
    }
  }

  const copilotContext: CopilotContextSnapshot = {
    activeSection,
    selectedObjectId: selectedId,
    ...(selectedObject
      ? { selectedObjectSummary: `${selectedObject.name} (${selectedObject.kind}, ${selectedObject.distance})` }
      : {}),
    earthViewEnabled,
    observerSiteLabel: observerSite.label,
    scale: telemetry.scale,
    distanceLabel: formatDistanceLY(telemetry.distanceLY),
  };

  return (
    <main
      id="observatory"
      className={`dark europa-shell relative h-dvh min-h-[620px] overflow-hidden selection:bg-accent ${nightVision ? "europa-night-vision" : ""
        }`}
    >
      <PaletteProbe onReady={setPalette} />
      {sceneActive ? (
        palette ? (
          <Suspense fallback={<PageLoader variant="viewport" label="Loading 3D observatory..." />}>
            <LazyUniverseScene
              palette={palette}
              selectedId={selectedId}
              initialScale={telemetry.scale}
              flyRequest={flyRequest}
              earthLookRequest={earthLookRequest}
              zoomCommand={zoomCommand}
              distanceCommand={distanceCommand}
              simSpeedDaysPerSec={activeTimePreset.daysPerSec}
              timeResetNonce={timeResetNonce}
              autoOrbit={autoOrbit}
              earthViewOptions={earthViewOptions}
              spectrumBand={spectrumBand}
              extraGaiaStars={extraGaiaStars}
              extraGalaxies={extraGalaxies}
              onSelect={selectObject}
              onTelemetry={setTelemetry}
            />
          </Suspense>
        ) : (
          <PageLoader variant="viewport" label="Preparing observatory..." />
        )
      ) : null}
      <div className="europa-grid pointer-events-none absolute inset-0 z-[1] opacity-25" aria-hidden="true" />

      {!zenMode || !sceneActive ? (
        <Header
          entered={entered}
          activeSection={activeSection}
          explorerName={explorerName}
          signedIn={Boolean(authUser)}
          searchTerm={searchTerm}
          searchOpen={searchOpen}
          results={searchResults}
          earthViewEnabled={earthViewEnabled}
          simTimeMs={telemetry.simTimeMs}
          timePresetIndex={timePresetIndex}
          atlasOpen={atlasOpen}
          copilotOpen={copilotOpen}
          savedCount={savedIds.length}
          nightVision={nightVision}
          soundEnabled={soundEnabled}
          searchInputRef={searchInputRef}
          onSearchChange={setSearchTerm}
          onFocusSearch={() => setSearchOpen(true)}
          onCloseSearch={() => setSearchOpen(false)}
          onSelectObject={selectObject}
          onCycleTimePreset={() => setTimePresetIndex((idx) => (idx + 1) % TIME_PRESETS.length)}
          onTogglePauseTime={() => setTimePresetIndex((idx) => (idx === 0 ? 2 : 0))}
          onResetTimeNow={() => setTimeResetNonce((n) => n + 1)}
          onToggleAtlas={() => {
            setAtlasInitialTab("catalog");
            setCopilotOpen(false);
            setPlannerOpen(false);
            setAtlasOpen((v) => !v);
          }}
          onToggleCopilot={() => {
            setAtlasOpen(false);
            setPlannerOpen(false);
            setCopilotOpen((v) => !v);
          }}
          onToggleSound={() => void toggleSound()}
          onToggleNightVision={() => setNightVision((v) => !v)}
          onToggleZen={() => setZenMode(true)}
          onOpenAuth={() => setAuthOpen(true)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setZenMode(false)}
          className="fixed right-5 top-3.5 z-30 flex h-8 items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#090b10]/90 px-3 font-mono text-[10px] uppercase text-zinc-300 shadow-lg backdrop-blur-xl transition-colors hover:border-white/25 hover:text-white"
        >
          <Eye aria-hidden="true" className="size-3.5" />
          Show HUD (H)
        </button>
      )}

      {activeSection === "cosmic-mix" ? (
        <Suspense fallback={<PageLoader variant="fullscreen" label="Loading Cosmic Mix..." />}>
          <LazyCosmicMixLab aiPatch={aiMixPatch} authorName={explorerName} />
        </Suspense>
      ) : null}
      {activeSection === "space-news" ? (
        <Suspense fallback={<PageLoader variant="fullscreen" label="Loading Space News..." />}>
          <LazySpaceNewsView
            onSelectSpaceObject={(id) => {
              patchExplorerSession({
                entered: true,
                selectedId: id,
                pendingAction: { type: "fly-object", objectId: id },
              });
              void navigate({ to: "/" });
            }}
          />
        </Suspense>
      ) : null}
      {activeSection === "sky-analyzer" ? (
        <Suspense fallback={<PageLoader variant="fullscreen" label="Loading Sky Analyzer..." />}>
          <LazySkyAnalyzerView
            authorName={explorerName}
            onFlyToCoordinates={(targetLY, distanceLY) => {
              patchExplorerSession({
                entered: true,
                selectedId: null,
                pendingAction: { type: "fly-coordinates", targetLY, distanceLY },
              });
              void navigate({ to: "/" });
            }}
            onPointEarthSky={(targetLY) => {
              patchExplorerSession({
                entered: true,
                pendingAction: { type: "earth-look", targetLY, fovDeg: 48 },
              });
              void navigate({ to: "/earth" });
            }}
          />
        </Suspense>
      ) : null}
      {activeSection === "user" ? (
        <Suspense fallback={<PageLoader variant="fullscreen" label="Loading Profile..." />}>
          <LazyUserProfileView
            user={authUser}
            callsign={explorerName}
            savedIds={savedIds}
            observerSite={observerSite}
            bortleLevel={bortleLevel}
            spectrumBand={spectrumBand}
            nightVision={nightVision}
            solidHorizon={solidHorizon}
            autoOrbit={autoOrbit}
            onUpdateCallsign={(next) => setExplorerName(next)}
            onChangeObserverSite={setObserverSite}
            onChangeBortle={setBortleLevel}
            onChangeSpectrum={setSpectrumBand}
            onToggleNightVision={() => setNightVision((v) => !v)}
            onToggleSolidHorizon={() => setSolidHorizon((s) => !s)}
            onToggleAutoOrbit={() => setAutoOrbit((v) => !v)}
            onRemoveSaved={(id) => setSavedIds((curr) => curr.filter((x) => x !== id))}
            onOpenObject3D={(id) => {
              patchExplorerSession({
                entered: true,
                selectedId: id,
                pendingAction: { type: "fly-object", objectId: id },
              });
              void navigate({ to: "/" });
            }}
            onOpenObjectEarth={(id) => {
              patchExplorerSession({
                entered: true,
                selectedId: id,
                pendingAction: { type: "earth-object", objectId: id },
              });
              void navigate({ to: "/earth" });
            }}
            onOpenCosmicMix={(shortCode) => {
              void navigate({
                to: "/cosmicMix",
                ...(shortCode ? { search: { id: shortCode } } : {}),
              });
            }}
          />
        </Suspense>
      ) : null}
      {activeSection === "about" ? (
        <Suspense fallback={<PageLoader variant="fullscreen" label="Loading About..." />}>
          <LazyAboutView />
        </Suspense>
      ) : null}

      {sceneActive ? (
        entered ? (
          !zenMode ? (
            <>
              {activeTour ? (
                <TourBanner
                  tour={activeTour}
                  stopIndex={tourStopIdx}
                  autoAdvance={tourAutoPlay}
                  onPrev={() => {
                    const prev = Math.max(0, tourStopIdx - 1);
                    setTourStopIdx(prev);
                    goToTourStop(activeTour, prev);
                  }}
                  onNext={() => {
                    const next = Math.min(activeTour.stops.length - 1, tourStopIdx + 1);
                    setTourStopIdx(next);
                    goToTourStop(activeTour, next);
                  }}
                  onToggleAuto={() => setTourAutoPlay((v) => !v)}
                  onClose={() => {
                    setActiveTour(null);
                    setTourAutoPlay(false);
                  }}
                />
              ) : null}

              <div className="fixed left-5 top-[72px] z-20 hidden max-h-[calc(100dvh-146px)] w-[224px] flex-col divide-y divide-white/[0.06] overflow-y-auto rounded-xl border border-white/[0.08] bg-[#090b10]/90 shadow-2xl backdrop-blur-xl sm:flex">
                <ScaleNavigation
                  currentScale={telemetry.scale}
                  earthViewEnabled={earthViewEnabled}
                  onSelectEarthView={enterEarthView}
                  onChange={changeScale}
                  onQuickTour={() => {
                    setAtlasInitialTab("tours");
                    setPlannerOpen(false);
                    setAtlasOpen(true);
                  }}
                />
                <SpectrumSelector band={spectrumBand} onChange={setSpectrumBand} />
                {earthViewEnabled ? (
                  <EarthSkyControls
                    site={observerSite}
                    timeOffsetHours={skyTimeOffsetHours}
                    bortleLevel={bortleLevel}
                    showConstellations={showConstellations}
                    showGrid={showSkyGrid}
                    showHorizon={showHorizon}
                    solidHorizon={solidHorizon}
                    showSatellites={showSatellites}
                    plannerOpen={plannerOpen}
                    onChangeSite={setObserverSite}
                    onUseGps={useBrowserGps}
                    onChangeTimeOffset={setSkyTimeOffsetHours}
                    onChangeBortle={setBortleLevel}
                    onLookCardinal={lookAtCardinal}
                    onToggleConstellations={() => setShowConstellations((c) => !c)}
                    onToggleGrid={() => setShowSkyGrid((c) => !c)}
                    onToggleHorizon={() => setShowHorizon((c) => !c)}
                    onToggleSolidHorizon={() => setSolidHorizon((s) => !s)}
                    onToggleSatellites={() => setShowSatellites((s) => !s)}
                    onTogglePlanner={() => {
                      setAtlasOpen(false);
                      setCopilotOpen(false);
                      setPlannerOpen((p) => !p);
                    }}
                  />
                ) : null}
              </div>

              <MobileScaleBar
                currentScale={telemetry.scale}
                earthViewEnabled={earthViewEnabled}
                onSelectEarthView={enterEarthView}
                onChange={changeScale}
              />

              <div className="fixed inset-x-3 top-[108px] z-20 flex items-center justify-between gap-1 rounded-lg border border-white/[0.08] bg-[#090b10]/90 px-2.5 py-1 shadow-xl backdrop-blur-xl sm:hidden">
                <span className="font-mono text-[9px] uppercase text-zinc-500">Band</span>
                <div className="flex gap-1">
                  {SPECTRUM_BANDS.map((spec) => (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => setSpectrumBand(spec.id)}
                      className={`rounded px-2 py-0.5 font-mono text-[9px] uppercase ${
                        spectrumBand === spec.id ? "bg-white/[0.12] text-white" : "text-zinc-500"
                      }`}
                    >
                      {spec.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              {earthViewEnabled ? (
                <div className="fixed inset-x-3 top-[146px] z-20 flex flex-wrap items-center justify-between gap-1 rounded-lg border border-white/[0.08] bg-[#090b10]/90 px-2 py-1.5 shadow-xl backdrop-blur-xl sm:hidden">
                  <button
                    type="button"
                    onClick={() => setShowConstellations((c) => !c)}
                    className={`rounded px-2 py-1 text-[10px] font-medium ${
                      showConstellations ? "bg-white/[0.12] text-white" : "text-zinc-500"
                    }`}
                  >
                    Constellations
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSkyGrid((c) => !c)}
                    className={`rounded px-2 py-1 text-[10px] font-medium ${
                      showSkyGrid ? "bg-white/[0.12] text-white" : "text-zinc-500"
                    }`}
                  >
                    Grid
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHorizon((c) => !c)}
                    className={`rounded px-2 py-1 text-[10px] font-medium ${
                      showHorizon ? "bg-white/[0.12] text-white" : "text-zinc-500"
                    }`}
                  >
                    Horizon
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkyTimeOffsetHours((h) => (h + 3) % 24)}
                    className="rounded bg-white/[0.05] px-2 py-1 font-mono text-[10px] text-zinc-200"
                  >
                    {formatTimeOffsetLabel(skyTimeOffsetHours)}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAtlasOpen(false);
                      setCopilotOpen(false);
                      setPlannerOpen((p) => !p);
                    }}
                    className={`rounded px-2 py-1 text-[10px] font-medium ${
                      plannerOpen ? "bg-white/[0.12] text-white" : "text-zinc-300"
                    }`}
                  >
                    Planner
                  </button>
                </div>
              ) : null}

              {/* Camera Zoom & Orbit Controls */}
              <div className="fixed bottom-4 right-4 z-20 flex items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#090b10]/90 p-1 shadow-2xl backdrop-blur-xl sm:bottom-5 sm:right-5">
                {!earthViewEnabled ? (
                  <button
                    type="button"
                    aria-pressed={autoOrbit}
                    title="Auto-orbit around target (O)"
                    aria-label="Toggle auto-orbit"
                    onClick={() => setAutoOrbit((v) => !v)}
                    className={`zoom-control-btn grid size-8 place-items-center rounded-md ${
                      autoOrbit ? "bg-white/[0.12] text-white" : "text-zinc-400 hover:text-zinc-100"
                    }`}
                  >
                    <Orbit aria-hidden="true" className="size-3.5" />
                  </button>
                ) : null}
                <button
                  type="button"
                  title={earthViewEnabled ? "Widen telescope FOV (−)" : "Zoom out (−)"}
                  aria-label="Zoom out"
                  onClick={() => triggerZoom(-1)}
                  className="zoom-control-btn grid size-8 place-items-center rounded-md text-zinc-400 hover:text-zinc-100"
                >
                  <Minus aria-hidden="true" className="size-3.5" />
                </button>
                <button
                  type="button"
                  title={earthViewEnabled ? "Zoom to selected sky object" : "Focus selected object"}
                  aria-label="Center the view"
                  onClick={centerCurrentView}
                  className="zoom-control-btn grid size-8 place-items-center rounded-md text-zinc-200 hover:text-white"
                >
                  <Compass aria-hidden="true" className="size-3.5" />
                </button>
                <button
                  type="button"
                  title={earthViewEnabled ? "Magnify telescope FOV (+)" : "Zoom in (+)"}
                  aria-label="Zoom in"
                  onClick={() => triggerZoom(1)}
                  className="zoom-control-btn grid size-8 place-items-center rounded-md text-zinc-400 hover:text-zinc-100"
                >
                  <Plus aria-hidden="true" className="size-3.5" />
                </button>
              </div>

              {/* Bottom Telemetry Bar + Monochrome Cosmic Scale Scrubber */}
              <div className="fixed bottom-5 left-5 z-20 hidden items-center gap-3 rounded-lg border border-white/[0.08] bg-[#090b10]/90 px-3.5 py-2 font-mono text-[10px] text-zinc-400 shadow-2xl backdrop-blur-xl sm:flex">
                <span className="flex items-center gap-2 text-zinc-200">
                  <span className="size-1.5 rounded-full bg-zinc-200" />
                  {telemetry.lodDescription}
                </span>
                <span aria-hidden="true" className="text-white/15">·</span>
                {earthViewEnabled && telemetry.earthSky ? (
                  <span className="tabular-nums text-zinc-200">
                    Az {Math.round(telemetry.earthSky.azDeg)}° · Alt {Math.round(telemetry.earthSky.altDeg)}° ·{" "}
                    {formatRaHours(telemetry.earthSky.raDeg)} {formatDecDeg(telemetry.earthSky.decDeg)} · FOV{" "}
                    {Math.round(telemetry.earthSky.fovDeg)}°
                  </span>
                ) : (
                  <>
                    <span className="min-w-[68px] tabular-nums text-zinc-100">{formatDistanceLY(telemetry.distanceLY)}</span>
                    <div className="hidden items-center gap-2.5 xl:flex" title="Continuous Cosmic Scale Scrubber (20 orders of magnitude)">
                      <span className="text-[9px] uppercase text-zinc-500">AU</span>
                      <input
                        type="range"
                        aria-label="Continuous logarithmic cosmic scale"
                        min={LOG_MIN}
                        max={LOG_MAX}
                        step={0.05}
                        value={currentLogDist}
                        onChange={(e) => scrubDistance(Number(e.target.value))}
                        className="cosmic-scrubber w-36"
                      />
                      <span className="text-[9px] uppercase text-zinc-500">Gly</span>
                    </div>
                  </>
                )}
                <span aria-hidden="true" className="text-white/15">·</span>
                <button
                  type="button"
                  onClick={syncLiveEsaData}
                  className="flex items-center gap-1.5 text-zinc-400 transition-colors hover:text-zinc-100"
                  title="Sync additional Gaia DR3 stars and GLADE+ galaxies"
                >
                  {esaSyncStatus === "syncing" ? (
                    <RefreshCw aria-hidden="true" className="size-3 animate-spin text-zinc-200" />
                  ) : null}
                  <span className="tabular-nums">
                    {esaSyncStatus === "live"
                      ? `Live Catalog (${totalRenderedCatalog.toLocaleString()})`
                      : esaSyncStatus === "syncing"
                        ? "Syncing..."
                        : `Deep Catalog (${totalRenderedCatalog.toLocaleString()})`}
                  </span>
                </button>
                {soundEnabled ? (
                  <>
                    <span aria-hidden="true" className="text-white/15">·</span>
                    <span className="hidden items-center gap-1.5 text-zinc-200 xl:flex">
                      <Volume2 aria-hidden="true" className="size-3" />
                      {sonificationProfile.signatureLabel}
                    </span>
                  </>
                ) : null}
                <span aria-hidden="true" className="text-white/15">·</span>
                <CopyrightLink />
              </div>

              <div className="fixed bottom-4 left-4 z-20 sm:hidden">
                <CopyrightLink variant="pill" />
              </div>

              {selectedObject && !atlasOpen && !copilotOpen && !plannerOpen ? (
                <CatalogPanel
                  object={selectedObject}
                  earthObject={earthObject}
                  enrichment={enrichment}
                  saved={savedIds.includes(selectedObject.id)}
                  pinnedCompare={pinnedCompareObject}
                  observerSite={observerSite}
                  skyDate={activeSimDate}
                  bortleLevel={bortleLevel}
                  authorName={explorerName}
                  isSignedIn={Boolean(authUser)}
                  neighbors={scaleNeighbors}
                  onRequestAuth={() => setAuthOpen(true)}
                  onSelectNeighbor={selectObject}
                  onFocus3D={() => {
                    if (routeSection !== "observatory") {
                      patchExplorerSession({
                        entered: true,
                        selectedId: selectedObject.id,
                        pendingAction: { type: "fly-object", objectId: selectedObject.id },
                      });
                      void navigate({ to: "/" });
                    } else {
                      setEarthViewEnabled(false);
                      const target =
                        selectedObject.kind === "spacecraft" && earthObject ? earthObject : selectedObject;
                      flyToPosition(
                        getObjectPositionLY(target, new Date(telemetry.simTimeMs)),
                        target.idealViewDistanceLY
                      );
                    }
                  }}
                  onPointEarthSky={() => {
                    if (routeSection !== "earth") {
                      patchExplorerSession({
                        entered: true,
                        selectedId: selectedObject.id,
                        pendingAction: { type: "earth-object", objectId: selectedObject.id },
                      });
                      void navigate({ to: "/earth" });
                    } else {
                      setEarthViewEnabled(true);
                      lookAtFromEarth(getObjectPositionLY(selectedObject, earthViewOptions.skyDate), 34);
                    }
                  }}
                  onToggleCompare={() =>
                    setPinnedCompareId((curr) => (curr === selectedObject.id ? null : selectedObject.id))
                  }
                  onClearCompare={() => setPinnedCompareId(null)}
                  onSave={toggleSavedObject}
                  onClose={() => setSelectedId(null)}
                />
              ) : null}

              {atlasOpen ? (
                <Suspense
                  fallback={
                    <aside className="fixed inset-x-3 bottom-16 top-[68px] z-30 flex items-center justify-center rounded-xl border border-white/[0.08] bg-[#0a0c10]/95 backdrop-blur-xl sm:inset-x-auto sm:bottom-16 sm:right-5 sm:top-[72px] sm:w-[404px]">
                      <PageLoader variant="inline" label="Loading Atlas..." />
                    </aside>
                  }
                >
                  <LazyAtlasDrawer
                    selectedId={selectedId}
                    savedIds={savedIds}
                    activeTourId={activeTour?.id ?? null}
                    initialTab={atlasInitialTab}
                    onSelectObject={selectObject}
                    onStartTour={startTour}
                    onRemoveSaved={(id) => setSavedIds((curr) => curr.filter((x) => x !== id))}
                    onClose={() => setAtlasOpen(false)}
                  />
                </Suspense>
              ) : null}

              {earthViewEnabled && plannerOpen && !atlasOpen && !copilotOpen ? (
                <Suspense
                  fallback={
                    <aside className="fixed inset-x-3 bottom-16 top-[68px] z-30 flex items-center justify-center rounded-xl border border-white/[0.08] bg-[#0a0c10]/95 backdrop-blur-xl sm:inset-x-auto sm:bottom-16 sm:right-5 sm:top-[72px] sm:w-[424px]">
                      <PageLoader variant="inline" label="Loading Planner..." />
                    </aside>
                  }
                >
                  <LazyEarthPlannerDrawer
                    site={observerSite}
                    skyDate={earthViewOptions.skyDate}
                    bortleLevel={bortleLevel}
                    selectedObject={selectedObject ?? null}
                    liveIssFix={liveIssFix}
                    onSelectObject={(id) => {
                      selectObject(id);
                    }}
                    onLookGalacticDir={(dir, fovDeg) => {
                      const earthPos = computeSolarBodyPositionLY("earth", earthViewOptions.skyDate);
                      lookAtFromEarth(
                        [
                          earthPos[0] + dir[0] * 1000,
                          earthPos[1] + dir[1] * 1000,
                          earthPos[2] + dir[2] * 1000,
                        ],
                        fovDeg ?? 42
                      );
                    }}
                    onClose={() => setPlannerOpen(false)}
                  />
                </Suspense>
              ) : null}
            </>
          ) : null
        ) : (
          <>
            <EntryGate onEnter={enterObservatory} />
            <div className="fixed bottom-5 left-5 z-20">
              <CopyrightLink variant="pill" />
            </div>
          </>
        )
      ) : null}

      {copilotOpen ? (
        <Suspense
          fallback={
            <aside className="fixed inset-x-3 bottom-16 top-[68px] z-30 flex items-center justify-center rounded-xl border border-white/[0.08] bg-[#0a0c10]/95 backdrop-blur-xl sm:inset-x-auto sm:bottom-16 sm:right-5 sm:top-[72px] sm:w-[392px]">
              <PageLoader variant="inline" label="Loading Copilot..." />
            </aside>
          }
        >
          <LazyCopilotDrawer
            context={copilotContext}
            onExecuteAction={executeCopilotAction}
            onClose={() => setCopilotOpen(false)}
          />
        </Suspense>
      ) : null}

      {authOpen ? (
        <Suspense fallback={<PageLoader variant="fullscreen" label="Opening Account..." />}>
          <LazyAuthModal
            user={authUser}
            callsign={explorerName}
            savedCount={savedIds.length}
            observerSiteLabel={observerSite.label}
            bortleLevel={bortleLevel}
            onUpdateCallsign={(next) => setExplorerName(next)}
            onOpenProfile={() => void navigate({ to: "/user" })}
            onClose={() => setAuthOpen(false)}
          />
        </Suspense>
      ) : null}

      {sceneActive && entered && !zenMode ? (
        <span className="pointer-events-none absolute bottom-[69px] right-4 z-10 font-mono text-[8px] uppercase text-muted-foreground sm:hidden">
          {earthViewEnabled && telemetry.earthSky
            ? `Az ${Math.round(telemetry.earthSky.azDeg)}° Alt ${Math.round(telemetry.earthSky.altDeg)}° · FOV ${Math.round(telemetry.earthSky.fovDeg)}°`
            : `${telemetry.lodDescription} · ${formatDistanceLY(telemetry.distanceLY)}`}
        </span>
      ) : null}
    </main>
  );
}
