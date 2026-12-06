// Full-screen Star & Sky Pattern Analyzer (/skyAnalyzer):
//   1. H-R Stellar Classifier & Interactive Diagram (Gaia DR3 / Hipparcos)
//   2. 3D Cosmic Web Structure Cluster Finder (DBSCAN over GLADE+ & Planck PSZ2)
//   3. Night-Sky Constellation Plate Solver (Triangle Geometric Matching)

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  Camera,
  Upload,
} from "lucide-react";
import {
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatDistanceLY, type Vec3 } from "../astronomy/coordinates";
import { CopyrightLink } from "./CopyrightLink";
import { PageLoader } from "./PageLoader";
import {
  listRecentSolvedPlates,
  saveSolvedPlateToPinboard,
  type SolvedPlateRecord,
} from "../backend/cosmoBackend";
import { detectCosmicWebStructures } from "../ml/cosmicWebClustering";
import {
  sampleConstellationPlateSpots,
  solveNightSkyImageFile,
  solveStarFieldSpots,
  type PlateSolveMatch,
} from "../ml/skyPlateSolver";
import {
  STELLAR_CLASSES,
  analyzeEsaStellarPopulations,
  classifyStarHR,
  type StellarPopulationId,
} from "../ml/stellarClassifier";

type AnalyzerTab = "hr" | "dbscan" | "plate";

export function SkyAnalyzerView({
  authorName = "Observer",
  onFlyToCoordinates,
  onPointEarthSky,
}: {
  authorName?: string;
  onFlyToCoordinates: (targetLY: Vec3, distanceLY: number) => void;
  onPointEarthSky: (targetLY: Vec3) => void;
}) {
  const [tab, setTab] = useState<AnalyzerTab>("hr");
  const [selectedClass, setSelectedClass] = useState<StellarPopulationId | "all">("all");
  const [epsMly, setEpsMly] = useState(32);
  const [minPts, setMinPts] = useState(8);

  const [plateMatches, setPlateMatches] = useState<PlateSolveMatch[]>(() => {
    const spots = sampleConstellationPlateSpots("Ori");
    return solveStarFieldSpots(spots);
  });
  const [plateStatus, setPlateStatus] = useState(
    "Loaded Orion test star pattern from Hipparcos astrometry — upload your own night-sky photo or test another constellation."
  );
  const [solvingPlate, setSolvingPlate] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [savingPin, setSavingPin] = useState(false);
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [recentPins, setRecentPins] = useState<SolvedPlateRecord[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tab !== "plate") return;
    let cancelled = false;
    void listRecentSolvedPlates(6).then((res) => {
      if (!cancelled && res.ok && res.data) setRecentPins(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const hrSummary = useMemo(() => analyzeEsaStellarPopulations(1050), []);
  const dbscanResult = useMemo(() => detectCosmicWebStructures(epsMly, minPts, 850), [epsMly, minPts]);

  const chartStars = useMemo(() => {
    const filtered =
      selectedClass === "all"
        ? hrSummary.stars
        : hrSummary.stars.filter((s) => s.predictedClass === selectedClass);
    return filtered.slice(0, 320);
  }, [hrSummary.stars, selectedClass]);

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFile(file);
    setPinMsg(null);
    setSolvingPlate(true);
    setPlateStatus(`Extracting star centroids from ${file.name}...`);
    try {
      const res = await solveNightSkyImageFile(file);
      setPlateMatches(res.matches);
      setPlateStatus(
        res.matches.length > 0
          ? `Detected ${res.detectedStars} star centroids -> Best match: ${res.matches[0]!.name} (${res.matches[0]!.confidencePct}% confidence).`
          : `Detected ${res.detectedStars} star peaks, but could not isolate a clean asterism triangle. Try a clearer dark-sky crop.`
      );
    } finally {
      setSolvingPlate(false);
    }
  }

  function runSamplePlate(abbr: string, title: string) {
    setUploadedFile(null);
    setPinMsg(null);
    const spots = sampleConstellationPlateSpots(abbr);
    const matches = solveStarFieldSpots(spots);
    setPlateMatches(matches);
    setPlateStatus(
      matches.length > 0
        ? `Test plate (${title}): solved ${spots.length} stars -> top match ${matches[0]!.name} (${matches[0]!.confidencePct}%).`
        : "No match found."
    );
  }

  async function handleSaveTopPlate(match: PlateSolveMatch) {
    if (savingPin) return;
    setSavingPin(true);
    setPinMsg(null);
    const res = await saveSolvedPlateToPinboard({
      match,
      authorName,
      file: uploadedFile,
    });
    setSavingPin(false);
    if (res.ok && res.data) {
      setRecentPins((prev) => [res.data!, ...prev].slice(0, 6));
      setPinMsg(`Pinned ${res.data.constellationName} to community skyboard.`);
    } else {
      setPinMsg(res.error ?? "Could not save plate solve.");
    }
  }

  return (
    <div className="relative flex h-full w-full flex-col overflow-y-auto bg-[#06070a] px-4 pb-12 pt-[76px] sm:px-8 sm:pt-[84px]">
      <div className="mx-auto w-full max-w-[1360px] space-y-5">
        {/* Top Banner */}
        <section className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0a0c10] p-5 lg:flex-row lg:items-center sm:p-6">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
              Star & Sky Pattern Analyzer
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Stellar Classification, Cosmic Web & Plate Solving
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Client-side astronomy analysis over Gaia DR3, Hipparcos, GLADE+, and Planck PSZ2 datasets — select any target to inspect in 3D or Earth Sky View.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Analyzer tools"
            className="grid shrink-0 grid-cols-3 gap-1 rounded-lg border border-white/[0.08] bg-white/[0.02] p-1"
          >
            {[
              { id: "hr" as const, label: "H–R Classifier" },
              { id: "dbscan" as const, label: "3D Clusters" },
              { id: "plate" as const, label: "Plate Solver" },
            ].map(({ id, label }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active ? "bg-white/[0.12] text-white" : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </section>

        {tab === "hr" ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="flex flex-col rounded-xl border border-white/[0.08] bg-[#0a0c10] p-5 lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Hertzsprung–Russell Stellar Diagram
                  </h2>
                  <p className="font-mono text-[10px] text-zinc-500">
                    BP−RP vs Absolute Magnitude (M_G) · Gaussian Naive Bayes + 4-Centroid K-Means
                  </p>
                </div>
                <span className="rounded border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] tabular-nums text-zinc-300">
                  {hrSummary.stars.length} stars · {hrSummary.meanConfidencePct}% conf
                </span>
              </div>

              <div className="h-[320px] w-full rounded-lg border border-white/[0.07] bg-[#050608] p-3">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 10, right: 16, bottom: 8, left: -12 }}>
                    <XAxis
                      type="number"
                      dataKey="bpRp"
                      domain={[-0.4, 3.6]}
                      tick={{ fontSize: 10, fill: "#71717a" }}
                      stroke="#27272a"
                      name="BP-RP"
                    />
                    <YAxis
                      type="number"
                      dataKey="absMag"
                      reversed
                      domain={[-6, 16]}
                      tick={{ fontSize: 10, fill: "#71717a" }}
                      stroke="#27272a"
                      name="M_G"
                    />
                    <Tooltip
                      cursor={{ strokeDasharray: "3 3" }}
                      contentStyle={{
                        backgroundColor: "#0a0c10",
                        borderColor: "#27272a",
                        fontSize: "11px",
                        borderRadius: "6px",
                      }}
                    />
                    <Scatter data={chartStars}>
                      {chartStars.map((entry) => {
                        const cls = STELLAR_CLASSES.find((c) => c.id === entry.predictedClass);
                        return <Cell key={entry.id} fill={cls?.color ?? "#fde68a"} fillOpacity={0.85} />;
                      })}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedClass("all")}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    selectedClass === "all"
                      ? "bg-white/[0.12] text-white"
                      : "bg-white/[0.03] text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  All ({hrSummary.stars.length})
                </button>
                {STELLAR_CLASSES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClass(c.id)}
                    className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      selectedClass === c.id
                        ? "bg-white/[0.12] text-white"
                        : "bg-white/[0.03] text-zinc-400 hover:text-zinc-100"
                    }`}
                  >
                    <span className="size-1.5 rounded-full" style={{ backgroundColor: c.color }} />
                    {c.label} ({hrSummary.classCounts[c.id]})
                  </button>
                ))}
              </div>
            </section>

            <section className="flex flex-col space-y-4 rounded-xl border border-white/[0.08] bg-[#0a0c10] p-5 lg:col-span-5">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  K-Means Population Centroids
                </h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {hrSummary.kmeansCentroids.map((c, idx) => {
                    const cls = classifyStarHR(c.bpRp, c.absMag);
                    const meta = STELLAR_CLASSES.find((s) => s.id === cls.predictedClass);
                    return (
                      <div
                        key={`centroid-${idx}`}
                        className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 font-mono text-[10px]"
                      >
                        <p className="font-sans text-xs font-medium text-zinc-100">{meta?.label ?? cls.predictedClass}</p>
                        <p className="mt-0.5 tabular-nums text-zinc-500">
                          BP−RP {c.bpRp.toFixed(2)} · M_G {c.absMag.toFixed(1)}
                        </p>
                        <p className="mt-0.5 tabular-nums text-zinc-300">{c.count} stars</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex-1 space-y-2">
                <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
                  Catalog Stars (Click to fly in 3D)
                </p>
                <div className="max-h-[300px] space-y-1 overflow-y-auto pr-1">
                  {chartStars.slice(0, 14).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onFlyToCoordinates(s.posLY, Math.max(0.4, s.distLY * 0.12))}
                      className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-left text-xs transition-colors hover:border-white/[0.2] hover:bg-white/[0.05]"
                    >
                      <span className="truncate font-medium text-zinc-100">{s.id}</span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-400">
                        {Math.round(s.teffK)} K · {formatDistanceLY(s.distLY)} ·{" "}
                        <span className="text-zinc-200">{s.confidencePct}%</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
        ) : null}

        {tab === "dbscan" ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0a0c10] p-5 lg:col-span-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Spatial Density Parameters
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Tune 3D neighborhood radius and threshold over GLADE+ & Planck cluster coordinates.
                </p>
              </div>

              <div className="space-y-3.5 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3.5">
                <div>
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300">Neighborhood Radius (ε)</span>
                    <span className="font-mono text-[11px] tabular-nums text-white">{epsMly} Mly</span>
                  </div>
                  <input
                    type="range"
                    aria-label="DBSCAN epsilon radius in million light years"
                    min={16}
                    max={65}
                    step={2}
                    value={epsMly}
                    onChange={(e) => setEpsMly(Number(e.target.value))}
                    className="cosmic-scrubber mt-2 w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-300">Minimum Core Points</span>
                    <span className="font-mono text-[11px] tabular-nums text-white">{minPts} galaxies</span>
                  </div>
                  <input
                    type="range"
                    aria-label="DBSCAN minimum core galaxies"
                    min={4}
                    max={16}
                    step={1}
                    value={minPts}
                    onChange={(e) => setMinPts(Number(e.target.value))}
                    className="cosmic-scrubber mt-2 w-full"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-3 text-center font-mono">
                  <div>
                    <p className="text-[9px] uppercase text-zinc-500">Clusters</p>
                    <p className="text-sm font-semibold tabular-nums text-white">{dbscanResult.clusters.length}</p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase text-zinc-500">Clustered</p>
                    <p className="text-sm font-semibold tabular-nums text-emerald-300">{dbscanResult.clusteredCount}</p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase text-zinc-500">Field/Void</p>
                    <p className="text-sm font-semibold tabular-nums text-zinc-400">{dbscanResult.fieldVoidCount}</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-white/[0.08] bg-[#0a0c10] p-5 lg:col-span-8">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  Detected Large-Scale Overdensities
                </h2>
                <span className="font-mono text-[10px] tabular-nums text-zinc-500">
                  {dbscanResult.totalPoints} extragalactic objects
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {dbscanResult.clusters.map((cl) => (
                  <div
                    key={cl.clusterId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-100">{cl.label}</p>
                      <p className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-500">
                        {cl.memberCount} members · {cl.distanceMly} Mly
                        {cl.totalPlanckMass1e14 > 0 ? ` · ${cl.totalPlanckMass1e14}×10¹⁴ M☉` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onFlyToCoordinates(cl.centroidLY, Math.max(25_000_000, cl.distanceMly * 420_000))}
                      className="h-8 shrink-0 rounded-md border border-white/[0.1] bg-white/[0.03] px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                    >
                      Inspect
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : null}

        {tab === "plate" ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section className="space-y-4 rounded-xl border border-white/[0.08] bg-[#0a0c10] p-5 lg:col-span-5">
              <div className="rounded-lg border border-dashed border-white/[0.16] bg-white/[0.02] p-5 text-center">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <Camera aria-hidden="true" className="mx-auto size-7 text-zinc-300" />
                <h2 className="mt-2.5 font-display text-base font-semibold text-white">
                  Night-Sky Plate Solver
                </h2>
                <p className="mt-1 text-xs leading-5 text-zinc-400">{plateStatus}</p>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-md bg-zinc-100 px-3.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white"
                >
                  <Upload className="size-3.5" />
                  Upload Night Sky Photo
                </button>
              </div>

              <div>
                <p className="mb-2 font-mono text-[9.5px] uppercase tracking-[0.12em] text-zinc-500">
                  Test bundled Hipparcos asterisms
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ["Ori", "Orion"],
                    ["Cyg", "Cygnus"],
                    ["UMa", "Ursa Major"],
                    ["Cas", "Cassiopeia"],
                    ["Sco", "Scorpius"],
                  ].map(([abbr, label]) => (
                    <button
                      key={abbr}
                      type="button"
                      onClick={() => runSamplePlate(abbr!, label!)}
                      className="rounded-md border border-white/[0.08] bg-white/[0.02] px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-white/[0.08] bg-[#0a0c10] p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Matched Constellation Identifications
                  </h3>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Scale- and rotation-invariant triangle matching across all 88 IAU constellations.
                  </p>
                </div>
                {plateMatches[0] && !solvingPlate ? (
                  <button
                    type="button"
                    disabled={savingPin}
                    onClick={() => void handleSaveTopPlate(plateMatches[0]!)}
                    className="h-8 rounded-md bg-zinc-100 px-3 text-xs font-semibold text-zinc-950 transition-colors hover:bg-white disabled:opacity-50"
                  >
                    {savingPin ? "Saving..." : "Pin Match"}
                  </button>
                ) : null}
              </div>

              {pinMsg ? (
                <p className="mt-2 font-mono text-[10px] text-zinc-300">{pinMsg}</p>
              ) : null}

              {solvingPlate ? (
                <PageLoader variant="inline" label="Extracting star centroids & solving asterisms..." />
              ) : plateMatches.length > 0 ? (
                <div className="mt-4 space-y-2.5">
                  {plateMatches.map((m) => (
                    <div
                      key={m.abbr}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-white/[0.02] p-3.5"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white">{m.name}</span>
                          <span className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-200">
                            {m.confidencePct}% match
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] tabular-nums text-zinc-500">
                          RA {m.raDeg.toFixed(1)}° · Dec {m.decDeg.toFixed(1)}° · {m.matchedTriangles} hits
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onPointEarthSky(m.targetLY)}
                        className="h-8 rounded-md border border-white/[0.1] bg-white/[0.03] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                      >
                        Point Earth Sky
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-xs text-zinc-500">No constellation match found yet.</p>
              )}

              {recentPins.length > 0 ? (
                <div className="mt-6 border-t border-white/[0.07] pt-4">
                  <p className="mb-2.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
                    Community Pinned Sky Plates
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {recentPins.map((pin) => (
                      <div
                        key={pin.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-zinc-100">{pin.constellationName}</p>
                          <p className="truncate font-mono text-[9.5px] text-zinc-500">
                            {pin.authorName} · {pin.confidencePct}% · RA {pin.raDeg.toFixed(1)}°
                          </p>
                        </div>
                        {pin.imageUrl ? (
                          <a
                            href={pin.imageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 font-mono text-[9.5px] text-zinc-300 underline-offset-2 hover:text-white hover:underline"
                          >
                            Photo
                          </a>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        ) : null}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-5 text-xs text-zinc-500">
          <span>COSMO Observatory</span>
          <CopyrightLink />
        </footer>
      </div>
    </div>
  );
}
