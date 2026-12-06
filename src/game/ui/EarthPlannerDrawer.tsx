// Earth Observatory Planner & Live Pass Drawer (/earth):
//   1. 24-Hour Object Visibility Altitude Curve + Rise/Transit/Set + Moon Phase & Twilight
//   2. "Tonight's Best Targets" ranked by nighttime horizon altitude from observer Lat/Lon
//   3. Live Overhead Satellites (ISS, Tiangong, Hubble, NOAA-19) & 12-hour Visible Pass Predictor

import { useMemo, useState } from "react";
import {
  Compass,
  Moon,
  Radio,
  Sun,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Vec3 } from "../astronomy/coordinates";
import type { ObserverSite } from "../astronomy/earthObserver";
import {
  TRACKED_SATELLITES,
  computeSatelliteHorizonPosition,
  predictUpcomingSatellitePasses,
  type LiveIssFix,
} from "../astronomy/satelliteTracker";
import {
  compute24hVisibilityCurve,
  computeMoonPhaseInfo,
  computeSkyTwilight,
  computeTonightBestTargets,
  getBortleSpec,
} from "../astronomy/skyPlanner";
import { CELESTIAL_OBJECTS, type CelestialObject } from "../data/catalog";

type PlannerTab = "visibility" | "tonight" | "satellites";

function MoonPhaseIconSvg({ illuminationPct, isWaxing }: { illuminationPct: number; isWaxing: boolean }) {
  const frac = illuminationPct / 100;
  // Simple symmetric SVG representation showing illuminated disk portion accurately
  const rx = Math.abs(1 - 2 * frac) * 14;
  const sweepLeft = frac >= 0.5 ? 1 : 0;
  return (
    <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="#0f172a" stroke="#475569" strokeWidth="1" />
      {illuminationPct > 2 ? (
        illuminationPct >= 98 ? (
          <circle cx="16" cy="16" r="14" fill="#fde68a" />
        ) : (
          <path
            d={
              isWaxing
                ? `M 16 2 A 14 14 0 0 1 16 30 A ${rx} 14 0 0 ${sweepLeft} 16 2 Z`
                : `M 16 2 A 14 14 0 0 0 16 30 A ${rx} 14 0 0 ${1 - sweepLeft} 16 2 Z`
            }
            fill="#fde68a"
          />
        )
      ) : null}
    </svg>
  );
}

export function EarthPlannerDrawer({
  site,
  skyDate,
  bortleLevel,
  selectedObject,
  liveIssFix,
  onSelectObject,
  onLookGalacticDir,
  onClose,
}: {
  site: ObserverSite;
  skyDate: Date;
  bortleLevel: number;
  selectedObject: CelestialObject | null;
  liveIssFix: LiveIssFix | null;
  onSelectObject: (id: string) => void;
  onLookGalacticDir: (dir: Vec3, fovDeg?: number) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<PlannerTab>("visibility");
  const [targetIdOverride, setTargetIdOverride] = useState<string | null>(null);

  const selectableTargets = useMemo(
    () =>
      CELESTIAL_OBJECTS.filter(
        (o) =>
          !o.secret &&
          o.id !== "earth" &&
          o.id !== "asteroid-belt" &&
          o.id !== "solar-system" &&
          o.id !== "milky-way" &&
          o.id !== "cosmic-web" &&
          o.primaryScale !== "cosmic-web"
      ).slice(0, 42),
    []
  );

  const activeTargetId =
    targetIdOverride ??
    (selectedObject && selectedObject.id !== "earth" && selectedObject.id !== "cosmic-web"
      ? selectedObject.id
      : "orion-nebula");

  const moonInfo = useMemo(() => computeMoonPhaseInfo(skyDate), [skyDate]);
  const twilight = useMemo(
    () => computeSkyTwilight(skyDate, site.latDeg, site.lonDeg),
    [skyDate, site.latDeg, site.lonDeg]
  );
  const bortleSpec = getBortleSpec(bortleLevel);

  const visibility = useMemo(
    () => compute24hVisibilityCurve(activeTargetId, skyDate, site),
    [activeTargetId, skyDate, site]
  );

  const tonightBest = useMemo(
    () => computeTonightBestTargets(skyDate, site, 12),
    [skyDate, site]
  );

  const liveSatellites = useMemo(
    () =>
      TRACKED_SATELLITES.map((sat) =>
        computeSatelliteHorizonPosition(sat, skyDate, site, liveIssFix)
      ),
    [skyDate, site, liveIssFix]
  );

  const upcomingPasses = useMemo(
    () => predictUpcomingSatellitePasses(skyDate, site, 12, liveIssFix),
    [skyDate, site, liveIssFix]
  );

  return (
    <aside
      aria-label="Earth Night Sky Planner"
      className="catalog-panel fixed inset-x-3 bottom-16 top-[68px] z-30 flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0a0c10]/95 shadow-2xl backdrop-blur-xl sm:inset-x-auto sm:bottom-16 sm:right-5 sm:top-[72px] sm:w-[424px]"
    >
      <header className="flex shrink-0 items-center justify-between border-b border-white/[0.07] px-4 py-3.5">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-semibold text-white">Night Sky Planner</p>
          <p className="truncate font-mono text-[10px] text-zinc-500">
            {site.label} · Bortle {bortleSpec.level} (NELM {bortleSpec.nelm})
          </p>
        </div>
        <button
          type="button"
          aria-label="Close Sky Planner"
          onClick={onClose}
          className="grid size-7 shrink-0 place-items-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </header>

      {/* Condition Strip: Moon + Sun Twilight */}
      <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-white/[0.07] bg-white/[0.02] px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <MoonPhaseIconSvg illuminationPct={moonInfo.illuminationPct} isWaxing={moonInfo.isWaxing} />
          <div className="min-w-0 font-mono text-[10px]">
            <p className="truncate font-medium text-zinc-100">{moonInfo.phaseName}</p>
            <p className="text-zinc-500">
              {moonInfo.illuminationPct}% lit · Day {moonInfo.ageDays}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 font-mono text-[10px]">
          <div className="text-right">
            <p className="flex items-center justify-end gap-1 font-medium text-zinc-100">
              {twilight.sunAltDeg >= -0.5 ? (
                <Sun className="size-3 text-amber-300/80" />
              ) : (
                <Moon className="size-3 text-zinc-400" />
              )}
              {twilight.label}
            </p>
            <p className="tabular-nums text-zinc-500">Sun Alt {twilight.sunAltDeg.toFixed(1)}°</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid shrink-0 grid-cols-3 border-b border-white/[0.07] px-2 pt-1">
        {[
          { id: "visibility" as const, label: "24h Curve" },
          { id: "tonight" as const, label: "Tonight's Best" },
          { id: "satellites" as const, label: "Satellites" },
        ].map(({ id, label }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`border-b-2 py-2 text-center text-xs font-medium transition-colors ${
                active ? "border-white text-white" : "border-transparent text-zinc-500 hover:text-zinc-200"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {tab === "visibility" ? (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <div className="flex items-center gap-2">
            <select
              aria-label="Target object for visibility curve"
              value={activeTargetId}
              onChange={(e) => setTargetIdOverride(e.target.value)}
              className="flex-1 rounded-md border border-white/[0.09] bg-white/[0.03] px-2.5 py-1.5 text-xs text-zinc-100 outline-none focus:border-white/25"
            >
              {selectableTargets.map((o) => (
                <option key={o.id} value={o.id} className="bg-[#0a0c10] text-zinc-100">
                  {o.name} ({o.kind})
                </option>
              ))}
            </select>
            {visibility ? (
              <button
                type="button"
                onClick={() => onSelectObject(visibility.object.id)}
                className="flex h-8 shrink-0 items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] px-2.5 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.09]"
              >
                <Compass className="size-3.5" />
                Point
              </button>
            ) : null}
          </div>

          {visibility ? (
            <>
              <div className="rounded-lg border border-white/[0.07] bg-[#06080c] p-3">
                <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] uppercase text-zinc-500">
                  <span>24-Hour Altitude · Horizon 0°</span>
                  <span className="tabular-nums text-zinc-200">Peak +{visibility.maxAltDeg}°</span>
                </div>
                <div className="h-[190px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={visibility.points} margin={{ top: 8, right: 8, bottom: 2, left: -22 }}>
                      <XAxis
                        dataKey="timeLabel"
                        interval={4}
                        tick={{ fontSize: 9, fill: "#71717a" }}
                        stroke="#27272a"
                      />
                      <YAxis
                        domain={[-90, 90]}
                        ticks={[-60, -30, 0, 30, 60, 90]}
                        tick={{ fontSize: 9, fill: "#71717a" }}
                        stroke="#27272a"
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0a0c10",
                          borderColor: "#27272a",
                          fontSize: "11px",
                          borderRadius: "6px",
                        }}
                      />
                      <ReferenceLine y={0} stroke="#52525b" strokeDasharray="3 3" />
                      <Area
                        type="monotone"
                        dataKey="altDeg"
                        name="Altitude (°)"
                        stroke="#e4e4e7"
                        fill="#e4e4e7"
                        fillOpacity={0.12}
                        strokeWidth={1.75}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 font-mono text-[10px]">
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-[9px] uppercase text-zinc-500">Rise / Status</p>
                  <p className="mt-0.5 font-medium tabular-nums text-zinc-100">{visibility.riseTimeLabel}</p>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-[9px] uppercase text-zinc-500">Peak Transit</p>
                  <p className="mt-0.5 font-medium tabular-nums text-zinc-100">
                    {visibility.bestTimeLabel} ({visibility.maxAltDeg}°)
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-[9px] uppercase text-zinc-500">Set</p>
                  <p className="mt-0.5 font-medium tabular-nums text-zinc-100">{visibility.setTimeLabel}</p>
                </div>
              </div>

              <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3 text-xs leading-5 text-zinc-400">
                Currently at <span className="font-mono text-zinc-100">Az {visibility.currentAzDeg}° · Alt {visibility.currentAltDeg}°</span>.
                {visibility.currentAltDeg > 15
                  ? " Well above atmospheric horizon extinction — prime viewing elevation."
                  : visibility.currentAltDeg > 0
                    ? " Low above the horizon — look toward the highlighted azimuth ridge to spot it."
                    : " Currently below your local Earth horizon; check Peak Transit to find when it rises."}
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {tab === "tonight" ? (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3.5">
          <p className="font-mono text-[9.5px] uppercase text-zinc-500">
            Ranked by dark-sky elevation · {bortleSpec.label}
          </p>
          {tonightBest.map((item) => (
            <button
              key={item.object.id}
              type="button"
              onClick={() => onSelectObject(item.object.id)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 text-left transition-colors hover:border-white/[0.18] hover:bg-white/[0.05]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs font-medium text-zinc-100">{item.object.name}</span>
                  <span className="text-[10px] text-zinc-500">{item.object.kind}</span>
                </div>
                <p className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-500">
                  Peak +{item.maxAltDeg}° @ {item.bestTimeLabel} · Rise {item.riseTimeLabel}
                </p>
              </div>
              <div className="shrink-0 text-right font-mono text-[10px] tabular-nums">
                <span className={item.currentAltDeg > 10 ? "text-emerald-300/90" : "text-zinc-400"}>
                  {item.currentAltDeg > 0 ? `Now +${Math.round(item.currentAltDeg)}°` : "Below 0°"}
                </span>
                <p className="text-[9px] text-zinc-500">Az {item.currentAzDeg}°</p>
              </div>
            </button>
          ))}
        </div>
      ) : null}

      {tab === "satellites" ? (
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-3.5">
          <div>
            <div className="mb-1.5 flex items-center justify-between font-mono text-[9.5px] uppercase text-zinc-500">
              <span>Live Orbital Spacecraft</span>
              <span className="flex items-center gap-1 text-zinc-300">
                <Radio className="size-3" />
                {liveIssFix?.fetchedLive ? "ISS Live Fix" : "Keplerian Propagator"}
              </span>
            </div>
            <div className="space-y-1.5">
              {liveSatellites.map((s) => (
                <div
                  key={s.sat.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="size-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: s.sat.color }}
                      />
                      <span className="truncate text-xs font-medium text-zinc-100">{s.sat.name}</span>
                      {s.aboveHorizon ? (
                        <span className="rounded bg-emerald-400/10 px-1.5 py-0.5 font-mono text-[8.5px] uppercase text-emerald-300">
                          Overhead
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 font-mono text-[9.5px] tabular-nums text-zinc-500">
                      Az {s.azDeg}° · Alt {s.altDeg}° · {s.rangeKm.toLocaleString()} km
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLookGalacticDir(s.galacticDir, 42)}
                    className="h-7 shrink-0 rounded-md border border-white/[0.1] bg-white/[0.03] px-2.5 font-mono text-[9.5px] uppercase text-zinc-200 transition-colors hover:bg-white/[0.08]"
                  >
                    Track
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 font-mono text-[9.5px] uppercase text-zinc-500">
              Upcoming 12-Hour High Passes (&gt; 12° Alt)
            </p>
            {upcomingPasses.length > 0 ? (
              <div className="space-y-1.5">
                {upcomingPasses.map((p, idx) => (
                  <button
                    key={`${p.sat.id}-${idx}`}
                    type="button"
                    onClick={() => onLookGalacticDir(p.targetGalacticDir, 46)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 text-left transition-colors hover:border-white/[0.18]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-zinc-100">
                        {p.sat.name} · <span className="text-zinc-300">Max {p.maxAltDeg}°</span>
                      </p>
                      <p className="font-mono text-[9.5px] tabular-nums text-zinc-500">
                        {p.startTimeLabel} (Peak {p.peakTimeLabel}) · Az {p.riseAzDeg}° → {p.setAzDeg}° · {p.durationMin}m
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-[9px] uppercase ${
                        p.sunlitPeak ? "text-amber-200/90" : "text-zinc-500"
                      }`}
                    >
                      {p.sunlitPeak ? "Sunlit" : "Shadow"}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500">No passes &gt; 12° predicted in the next 12h window.</p>
            )}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
