import { useEffect, useMemo, useState, type FormEvent } from "react";
import * as THREE from "three";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";

import { Input } from "@/components/ui/input";
import {
  createObservationLog,
  fetchObjectObservationLogs,
  type ObservationLogEntry,
} from "../backend/cosmoBackend";

import {
  formatDistanceLY,
  formatLightTravelTime,
  galacticDistanceLY,
} from "../astronomy/coordinates";
import {
  computeObserverFrame,
  formatDecDeg,
  formatRaHours,
  galacticDirToAltAz,
  type ObserverSite,
} from "../astronomy/earthObserver";
import { CelestialArtwork } from "../CelestialArtwork";
import {
  getObjectPositionLY,
  type CelestialObject,
  type CosmicTone,
} from "../data/catalog";
import type { EsaObjectEnrichment } from "../data/esaLiveService";

const TONE_DOT: Record<CosmicTone, string> = {
  radiance: "bg-zinc-200",
  ember: "bg-amber-300/80",
  ice: "bg-sky-300/80",
  rose: "bg-rose-300/80",
  leaf: "bg-emerald-300/80",
};

export function CatalogPanel({
  object,
  earthObject,
  enrichment,
  saved,
  pinnedCompare,
  observerSite,
  skyDate,
  bortleLevel = 3,
  authorName = "Observer",
  isSignedIn = false,
  neighbors,
  onSelectNeighbor,
  onFocus3D,
  onPointEarthSky,
  onToggleCompare,
  onClearCompare,
  onSave,
  onClose,
  onRequestAuth,
}: {
  object: CelestialObject;
  earthObject: CelestialObject | undefined;
  enrichment: EsaObjectEnrichment | null;
  saved: boolean;
  pinnedCompare: CelestialObject | null;
  observerSite: ObserverSite;
  skyDate: Date;
  bortleLevel?: number;
  authorName?: string;
  isSignedIn?: boolean;
  neighbors: { prev: CelestialObject | null; next: CelestialObject | null };
  onSelectNeighbor: (id: string) => void;
  onFocus3D: () => void;
  onPointEarthSky: () => void;
  onToggleCompare: () => void;
  onClearCompare: () => void;
  onSave: () => void;
  onClose: () => void;
  onRequestAuth?: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [logs, setLogs] = useState<ObservationLogEntry[]>([]);
  const [logText, setLogText] = useState("");
  const [logging, setLogging] = useState(false);
  const [logFeedback, setLogFeedback] = useState<string | null>(null);

  useEffect(() => {
    setImgFailed(false);
    setLogFeedback(null);
    let cancelled = false;
    void fetchObjectObservationLogs(object.id, 6).then((res) => {
      if (!cancelled && res.ok && res.data) {
        setLogs(res.data);
      } else if (!cancelled) {
        setLogs([]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [object.id, enrichment?.imageUrl]);

  const showEsaPhoto = Boolean(enrichment?.imageUrl) && !imgFailed;

  const liveMetrics = useMemo(() => {
    const pos = getObjectPositionLY(object, skyDate);
    const earthPos = earthObject ? getObjectPositionLY(earthObject, skyDate) : ([0, 0, 0] as const);
    const referencePos = object.id === "earth" ? ([0, 0, 0] as const) : earthPos;
    const refLabel = object.id === "earth" ? "From Sun (live)" : "From Earth (live)";
    const distFromRefLY = galacticDistanceLY(pos, [referencePos[0], referencePos[1], referencePos[2]]);

    // Local observer Alt/Az calculation for any non-Earth target
    let skyBearing: { altDeg: number; azDeg: number } | null = null;
    if (object.id !== "earth" && distFromRefLY > 0) {
      const frame = computeObserverFrame(skyDate, observerSite.latDeg, observerSite.lonDeg);
      const dir = new THREE.Vector3(
        pos[0] - earthPos[0],
        pos[1] - earthPos[1],
        pos[2] - earthPos[2]
      ).normalize();
      skyBearing = galacticDirToAltAz(dir, frame);
    }

    let compareData: { targetName: string; distLY: number } | null = null;
    if (pinnedCompare && pinnedCompare.id !== object.id) {
      const comparePos = getObjectPositionLY(pinnedCompare, skyDate);
      compareData = {
        targetName: pinnedCompare.name,
        distLY: galacticDistanceLY(pos, comparePos),
      };
    }

    return {
      refLabel,
      distFromRefLY,
      lightTime: formatLightTravelTime(distFromRefLY),
      skyBearing,
      compareData,
    };
  }, [object, earthObject, skyDate, observerSite, pinnedCompare]);

  const isPinned = pinnedCompare?.id === object.id;

  return (
    <aside
      aria-label={`${object.name} catalog entry`}
      className="catalog-panel fixed bottom-16 left-3 z-20 max-h-[46dvh] w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-white/[0.08] bg-[#0a0c10]/94 p-5 shadow-2xl backdrop-blur-xl sm:bottom-16 sm:left-auto sm:right-5 sm:top-[72px] sm:max-h-[calc(100dvh-136px)] sm:w-[390px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`size-1.5 shrink-0 rounded-full ${TONE_DOT[object.tone]}`} />
          <p className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
            {object.region}
          </p>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!neighbors.prev}
            title={neighbors.prev ? `Previous: ${neighbors.prev.name}` : "Start of tier"}
            aria-label="Previous object in tier"
            onClick={() => neighbors.prev && onSelectNeighbor(neighbors.prev.id)}
            className="grid size-7 place-items-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-30"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            disabled={!neighbors.next}
            title={neighbors.next ? `Next: ${neighbors.next.name}` : "End of tier"}
            aria-label="Next object in tier"
            onClick={() => neighbors.next && onSelectNeighbor(neighbors.next.id)}
            className="grid size-7 place-items-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-30"
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Close catalog entry"
            title="Close catalog entry"
            onClick={onClose}
            className="grid size-7 place-items-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-[22px] font-semibold leading-tight tracking-tight text-white">
              {object.name}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-400">
              <span className="capitalize">{object.kind}</span>
              {liveMetrics.skyBearing ? (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className={liveMetrics.skyBearing.altDeg > 0 ? "text-emerald-300/90" : "text-zinc-500"}>
                    {liveMetrics.skyBearing.altDeg > 0
                      ? `Visible +${Math.round(liveMetrics.skyBearing.altDeg)}°`
                      : `Below Horizon (${Math.round(liveMetrics.skyBearing.altDeg)}°)`}
                  </span>
                </>
              ) : null}
              {enrichment?.fetchedLive ? (
                <>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span className="text-zinc-300">Live Survey</span>
                </>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            aria-pressed={saved}
            onClick={onSave}
            className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${saved
              ? "border-white/25 bg-white/[0.1] text-white"
              : "border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:border-white/[0.18] hover:text-zinc-100"
              }`}
          >
            {saved ? <Check aria-hidden="true" className="size-3.5" /> : <Bookmark aria-hidden="true" className="size-3.5" />}
            <span>{saved ? "Saved" : "Save"}</span>
          </button>
        </div>

        {/* Clean Action Strip */}
        <div className="mt-4 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onFocus3D}
            className="h-8 rounded-md bg-zinc-100 px-2 text-[11.5px] font-semibold text-zinc-950 transition-colors hover:bg-white"
          >
            Fly 3D
          </button>
          {object.id !== "earth" ? (
            <button
              type="button"
              onClick={onPointEarthSky}
              className="h-8 rounded-md border border-white/[0.1] bg-white/[0.03] px-2 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.2] hover:bg-white/[0.07]"
            >
              From Earth
            </button>
          ) : (
            <div />
          )}
          <button
            type="button"
            aria-pressed={isPinned}
            onClick={onToggleCompare}
            className={`h-8 rounded-md border px-2 text-[11.5px] font-medium transition-colors ${isPinned
              ? "border-amber-300/45 bg-amber-300/10 text-amber-200"
              : "border-white/[0.1] bg-white/[0.03] text-zinc-400 hover:border-white/[0.2] hover:text-zinc-100"
              }`}
          >
            {isPinned ? "Pinned" : "Compare"}
          </button>
        </div>
      </div>

      {/* Live Distance Comparison Banner */}
      {liveMetrics.compareData ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-amber-300/30 bg-amber-300/[0.06] px-3 py-2 font-mono text-[10px]">
          <div className="min-w-0">
            <p className="truncate text-[9.5px] uppercase tracking-wider text-amber-200/80">
              Separation vs {liveMetrics.compareData.targetName}
            </p>
            <p className="mt-0.5 font-medium tabular-nums text-zinc-100">
              {formatDistanceLY(liveMetrics.compareData.distLY)} ·{" "}
              <span className="text-amber-200">{formatLightTravelTime(liveMetrics.compareData.distLY)}</span> light-time
            </p>
          </div>
          <button
            type="button"
            aria-label="Clear pinned comparison"
            onClick={onClearCompare}
            className="grid size-6 shrink-0 place-items-center rounded text-amber-200/80 hover:bg-amber-300/15"
          >
            <X aria-hidden="true" className="size-3" />
          </button>
        </div>
      ) : null}

      <div className="relative mt-4 h-[128px] overflow-hidden rounded-lg border border-white/[0.08] bg-[#06080d]">
        {showEsaPhoto ? (
          <div className="relative h-full w-full bg-[#06080d]">
            <img
              src={enrichment!.imageUrl}
              alt={enrichment?.imageTitle ?? object.name}
              className="h-full w-full object-cover"
              onError={() => setImgFailed(true)}
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 border-t border-white/[0.06] bg-[#07080c]/82 px-3 py-1.5 backdrop-blur-sm">
              <p className="truncate font-mono text-[9.5px] uppercase tracking-wider text-zinc-300">
                {enrichment?.imageMission ?? "Observatory"} · {enrichment?.imageTitle ?? object.name}
              </p>
            </div>
          </div>
        ) : (
          <CelestialArtwork object={object} />
        )}
      </div>

      <p className="mt-4 text-[13px] leading-relaxed text-zinc-300">{object.introduction}</p>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
          <p className="font-mono text-[9.5px] uppercase tracking-wider text-zinc-500">
            {object.kind === "spacecraft"
              ? "Altitude"
              : object.kind === "constellation"
                ? "Asterism"
                : liveMetrics.refLabel}
          </p>
          <p className="mt-1 font-mono text-xs font-medium tabular-nums text-zinc-100">
            {object.kind === "spacecraft" || object.kind === "constellation"
              ? object.distance
              : formatDistanceLY(liveMetrics.distFromRefLY)}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
          <p className="font-mono text-[9.5px] uppercase tracking-wider text-zinc-500">
            {object.kind === "spacecraft"
              ? "Illumination"
              : object.kind === "constellation"
                ? "Registry"
                : "Light Delay"}
          </p>
          <p className="mt-1 font-mono text-xs font-medium tabular-nums text-zinc-100">
            {object.kind === "spacecraft"
              ? object.atmosphere
              : object.kind === "constellation"
                ? object.region
                : liveMetrics.lightTime}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
          <p className="font-mono text-[9.5px] uppercase tracking-wider text-zinc-500">
            {object.kind === "spacecraft" || object.kind === "constellation" ? "Catalog ID" : "Catalog Span"}
          </p>
          <p className="mt-1 truncate font-mono text-xs font-medium tabular-nums text-zinc-100">
            {object.kind === "spacecraft" || object.kind === "constellation"
              ? object.esaCatalogId ?? object.detail.value
              : object.distance}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5">
          <p className="font-mono text-[9.5px] uppercase tracking-wider text-zinc-500">
            {object.kind === "spacecraft"
              ? "Visual Mag"
              : object.kind === "constellation"
                ? "Brightest"
                : "Temperature"}
          </p>
          <p className="mt-1 truncate font-mono text-xs font-medium tabular-nums text-zinc-100">{object.temperature}</p>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <p className="text-xs leading-5 text-zinc-400">{object.description}</p>
        <div className="flex flex-wrap gap-x-1.5 text-[11px] text-zinc-500">
          <span>{object.detail.label}:</span>
          <span className="font-medium text-zinc-200">{object.detail.value}</span>
          <span aria-hidden="true">·</span>
          <span>{object.atmosphere}</span>
        </div>
      </div>

      {(object.esaCatalogId || object.raDeg != null || liveMetrics.skyBearing) && (
        <div className="mt-4 space-y-1 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 font-mono text-[10px] text-zinc-500">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-zinc-300">{enrichment?.sourceLabel ?? object.esaCatalogId}</span>
            {object.raDeg != null && object.decDeg != null ? (
              <span className="shrink-0 tabular-nums text-zinc-300">
                {formatRaHours(object.raDeg)} {formatDecDeg(object.decDeg)}
              </span>
            ) : null}
          </div>
          {liveMetrics.skyBearing ? (
            <p className="tabular-nums text-zinc-400">
              {observerSite.label}: Az {Math.round(((liveMetrics.skyBearing.azDeg % 360) + 360) % 360)}° · Alt{" "}
              {liveMetrics.skyBearing.altDeg.toFixed(1)}°
            </p>
          ) : null}
          {enrichment?.parallaxMas != null ? (
            <p className="tabular-nums text-zinc-300">
              Live Survey: π = {enrichment.parallaxMas.toFixed(2)} mas
              {enrichment.gMag != null ? ` · mag ${enrichment.gMag.toFixed(2)}` : ""}
            </p>
          ) : null}
        </div>
      )}

      <p className="mt-4 border-l border-white/20 pl-3 text-[11px] leading-4 text-zinc-400">
        {object.note}
      </p>

      {/* Observer Field Logbook */}
      <div className="mt-5 border-t border-white/[0.07] pt-4">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
            Observation Logbook
          </p>
          <span className="font-mono text-[9.5px] tabular-nums text-zinc-500">
            {logs.length} sightings
          </span>
        </div>

        {isSignedIn ? (
          <form
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              if (!logText.trim() || logging) return;
              setLogging(true);
              setLogFeedback(null);
              const res = await createObservationLog({
                objectId: object.id,
                objectName: object.name,
                siteLabel: observerSite.label,
                bortleLevel,
                altDeg: liveMetrics.skyBearing ? Math.round(liveMetrics.skyBearing.altDeg * 10) / 10 : null,
                azDeg: liveMetrics.skyBearing ? Math.round(((liveMetrics.skyBearing.azDeg % 360) + 360) % 360) : null,
                notes: logText,
                authorName,
              });
              setLogging(false);
              if (res.ok && res.data) {
                setLogs((prev) => [res.data!, ...prev]);
                setLogText("");
              } else {
                setLogFeedback(res.error ?? "Could not save sighting.");
              }
            }}
            className="mt-2.5 flex gap-1.5"
          >
            <Input
              value={logText}
              onChange={(e) => setLogText(e.target.value)}
              placeholder={`Log ${object.name} sighting...`}
              maxLength={240}
              className="h-8 border-white/[0.09] bg-white/[0.03] text-xs text-zinc-100"
            />
            <button
              type="submit"
              disabled={logging || !logText.trim()}
              className="h-8 shrink-0 rounded-md bg-zinc-100 px-2.5 text-[11px] font-semibold text-zinc-950 hover:bg-white disabled:opacity-45"
            >
              {logging ? "..." : "Log"}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={onRequestAuth}
            className="mt-2 w-full rounded-md border border-white/[0.08] bg-white/[0.02] py-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:border-white/20 hover:text-white"
          >
            Sign in to log your sighting
          </button>
        )}

        {logFeedback ? (
          <p className="mt-1.5 text-[11px] text-rose-300">{logFeedback}</p>
        ) : null}

        {logs.length > 0 ? (
          <div className="mt-2.5 space-y-1.5">
            {logs.slice(0, 3).map((entry) => (
              <div
                key={entry.id}
                className="rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-2 text-[11px]"
              >
                <div className="flex items-center justify-between font-mono text-[9px] text-zinc-500">
                  <span className="text-zinc-300">{entry.authorName} · Bortle {entry.bortleLevel}</span>
                  <span className="truncate pl-2">{entry.siteLabel}</span>
                </div>
                <p className="mt-1 leading-4 text-zinc-300">{entry.notes}</p>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
