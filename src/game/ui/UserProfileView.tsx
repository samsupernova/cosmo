import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Bookmark,
  Camera,
  Check,
  Compass,
  Eye,
  EyeOff,
  LogOut,
  Mail,
  MapPin,
  Orbit,
  Pencil,
  Sparkles,
  Star,
  Telescope,
  Trash2,
} from "lucide-react";

import { Input } from "@/components/ui/input";
import { OBSERVER_PRESETS, type ObserverSite } from "../astronomy/earthObserver";
import { getBortleSpec } from "../astronomy/skyPlanner";
import { resolveCelestialObject } from "../data/dynamicCatalog";
import { SPECTRUM_BANDS, type SpectrumBand } from "../scene/cosmicShaders";
import {
  deleteUserObservationLog,
  fetchUserCosmicMixes,
  fetchUserObservationLogs,
  fetchUserSolvedPlates,
  sendMagicLinkEmail,
  signInWithPassword,
  signOutAuth,
  signUpWithPassword,
  type ObservationLogEntry,
  type PublishedCosmicMix,
  type SolvedPlateRecord,
} from "../backend/cosmoBackend";
import { CopyrightLink } from "./CopyrightLink";
import { PageLoader } from "./PageLoader";

type ProfileTab = "saved" | "logs" | "mixes" | "plates";

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Recent";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function UserProfileView({
  user,
  callsign,
  savedIds,
  observerSite,
  bortleLevel,
  spectrumBand,
  nightVision,
  solidHorizon,
  autoOrbit,
  onUpdateCallsign,
  onChangeObserverSite,
  onChangeBortle,
  onChangeSpectrum,
  onToggleNightVision,
  onToggleSolidHorizon,
  onToggleAutoOrbit,
  onRemoveSaved,
  onOpenObject3D,
  onOpenObjectEarth,
  onOpenCosmicMix,
}: {
  user: User | null;
  callsign: string;
  savedIds: string[];
  observerSite: ObserverSite;
  bortleLevel: number;
  spectrumBand: SpectrumBand;
  nightVision: boolean;
  solidHorizon: boolean;
  autoOrbit: boolean;
  onUpdateCallsign: (nextCallsign: string) => void;
  onChangeObserverSite: (site: ObserverSite) => void;
  onChangeBortle: (level: number) => void;
  onChangeSpectrum: (band: SpectrumBand) => void;
  onToggleNightVision: () => void;
  onToggleSolidHorizon: () => void;
  onToggleAutoOrbit: () => void;
  onRemoveSaved: (id: string) => void;
  onOpenObject3D: (id: string) => void;
  onOpenObjectEarth: (id: string) => void;
  onOpenCosmicMix: (shortCode?: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<ProfileTab>("saved");
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(callsign);

  // User account archive state
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [logs, setLogs] = useState<ObservationLogEntry[]>([]);
  const [mixes, setMixes] = useState<PublishedCosmicMix[]>([]);
  const [plates, setPlates] = useState<SolvedPlateRecord[]>([]);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);

  // Signed-out authentication state
  const [authMode, setAuthMode] = useState<"signin" | "signup" | "magic">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [signupName, setSignupName] = useState(callsign === "Wanderer" ? "" : callsign);
  const [authBusy, setAuthBusy] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  useEffect(() => {
    setDraftName(callsign);
  }, [callsign]);

  const loadArchive = useCallback(async (userId: string) => {
    setArchiveLoading(true);
    setArchiveError(null);
    try {
      const [logsRes, mixesRes, platesRes] = await Promise.all([
        fetchUserObservationLogs(userId, 30),
        fetchUserCosmicMixes(userId, 24),
        fetchUserSolvedPlates(userId, 24),
      ]);
      if (logsRes.ok && logsRes.data) setLogs(logsRes.data);
      if (mixesRes.ok && mixesRes.data) setMixes(mixesRes.data);
      if (platesRes.ok && platesRes.data) setPlates(platesRes.data);
      if (!logsRes.ok || !mixesRes.ok || !platesRes.ok) {
        setArchiveError(
          logsRes.error ?? mixesRes.error ?? platesRes.error ?? "Some activity records could not be loaded."
        );
      }
    } finally {
      setArchiveLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setLogs([]);
      setMixes([]);
      setPlates([]);
      setArchiveError(null);
      return;
    }
    void loadArchive(user.id);
  }, [user, loadArchive]);

  const resolvedSavedObjects = useMemo(() => {
    const now = new Date();
    return savedIds
      .map((id) => ({
        id,
        object: resolveCelestialObject(id, {
          skyDate: now,
          latDeg: observerSite.latDeg,
          lonDeg: observerSite.lonDeg,
        }),
      }))
      .filter((entry): entry is { id: string; object: NonNullable<typeof entry.object> } => Boolean(entry.object));
  }, [savedIds, observerSite.latDeg, observerSite.lonDeg]);

  const bortleSpec = useMemo(() => getBortleSpec(bortleLevel), [bortleLevel]);
  const initial = (callsign.trim() || user?.email || "O").slice(0, 1).toUpperCase();
  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString("en-US", { month: "short", year: "numeric" })
    : "Local Session";

  function handleSaveCallsign(e: FormEvent) {
    e.preventDefault();
    const cleaned = draftName.trim();
    if (cleaned) {
      onUpdateCallsign(cleaned.slice(0, 24));
    }
    setEditingName(false);
  }

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || authBusy) return;
    setAuthBusy(true);
    setAuthFeedback(null);

    try {
      if (authMode === "magic") {
        const res = await sendMagicLinkEmail(email.trim());
        setAuthFeedback(
          res.ok
            ? { kind: "ok", text: "Sign-in link sent. Check your email inbox to continue." }
            : { kind: "error", text: res.error ?? "Could not send sign-in link." }
        );
      } else if (authMode === "signin") {
        const res = await signInWithPassword(email.trim(), password);
        if (!res.ok) {
          setAuthFeedback({ kind: "error", text: res.error ?? "Invalid email or password." });
        }
      } else {
        const res = await signUpWithPassword(email.trim(), password, signupName || callsign || "Wanderer");
        if (res.ok) {
          setAuthFeedback(
            res.data?.emailConfirmationRequired
              ? { kind: "ok", text: "Account created. Check your inbox to confirm your email address." }
              : { kind: "ok", text: "Account created cleanly." }
          );
        } else {
          setAuthFeedback({ kind: "error", text: res.error ?? "Could not create account." });
        }
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDeleteLog(logId: string) {
    setDeletingLogId(logId);
    const res = await deleteUserObservationLog(logId);
    setDeletingLogId(null);
    if (res.ok) {
      setLogs((prev) => prev.filter((item) => item.id !== logId));
    } else if (res.error) {
      setArchiveError(res.error);
    }
  }

  return (
    <div className="relative flex h-full w-full flex-col overflow-y-auto bg-[#06070a] px-4 pb-12 pt-[76px] sm:px-8 sm:pt-[84px]">
      <div className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-6">
        {/* Hero Profile Banner */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#0a0c10] p-6 sm:p-7">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="flex items-start gap-4 sm:items-center">
              <div className="flex size-16 shrink-0 items-center justify-center rounded-full border border-white/[0.15] bg-white/[0.05] font-wordmark text-2xl font-bold text-white shadow-inner">
                {initial}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {editingName ? (
                    <form onSubmit={handleSaveCallsign} className="flex items-center gap-1.5">
                      <Input
                        autoFocus
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        maxLength={24}
                        aria-label="Display name"
                        className="h-9 w-52 rounded-lg border-white/[0.14] bg-[#07090d] px-3 text-sm text-white"
                      />
                      <button
                        type="submit"
                        aria-label="Save display name"
                        className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-zinc-950 transition-colors hover:bg-zinc-200"
                      >
                        <Check className="size-4" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <h1 className="truncate font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">
                        {callsign}
                      </h1>
                      <button
                        type="button"
                        onClick={() => {
                          setDraftName(callsign);
                          setEditingName(true);
                        }}
                        title="Edit display name"
                        aria-label="Edit display name"
                        className="grid size-7 shrink-0 place-items-center rounded-md border border-white/[0.08] bg-white/[0.02] text-zinc-400 transition-colors hover:border-white/20 hover:text-white"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    </>
                  )}
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                  <span>{user?.email ?? "Local guest observer"}</span>
                  <span aria-hidden="true" className="text-zinc-600">&middot;</span>
                  <span>Member since {memberSince}</span>
                  <span aria-hidden="true" className="text-zinc-600">&middot;</span>
                  <span>{observerSite.label}</span>
                </div>
              </div>
            </div>

            {user ? (
              <div className="flex shrink-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadArchive(user.id)}
                  className="h-9 rounded-lg border border-white/[0.09] bg-white/[0.03] px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
                >
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => void signOutAuth()}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.09] bg-transparent px-3.5 text-xs font-medium text-zinc-300 transition-colors hover:border-rose-400/35 hover:bg-rose-500/[0.08] hover:text-rose-200"
                >
                  <LogOut className="size-3.5" />
                  <span>Sign out</span>
                </button>
              </div>
            ) : null}
          </div>

          {/* Key Stats Strip */}
          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-white/[0.07] pt-5 sm:grid-cols-4">
            {[
              { label: "Saved Objects", value: resolvedSavedObjects.length, icon: Bookmark },
              { label: "Field Logs", value: logs.length, icon: Telescope },
              { label: "Star Systems", value: mixes.length, icon: Sparkles },
              { label: "Sky Plates", value: plates.length, icon: Camera },
            ].map(({ label, value, icon: Icon }) => (
              <div
                key={label}
                className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#0d1016] px-4 py-3"
              >
                <div>
                  <p className="text-[11px] text-zinc-400">{label}</p>
                  <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-white">
                    {value}
                  </p>
                </div>
                <Icon aria-hidden="true" className="size-4 text-zinc-500" />
              </div>
            ))}
          </div>
        </section>

        {/* Main Content Split */}
        <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
          {/* Left Column: Observatory Preferences (plus inline Auth card when signed out) */}
          <div className="space-y-6">
            {!user ? (
              <section className="rounded-2xl border border-white/[0.08] bg-[#0a0c10] p-5">
                <h2 className="font-display text-base font-semibold text-white">
                  {authMode === "signin"
                    ? "Sign in"
                    : authMode === "signup"
                      ? "Create account"
                      : "Email sign-in link"}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Save your catalog bookmarks, observation logs, and custom star systems across sessions.
                </p>

                <div className="mt-4 grid grid-cols-2 rounded-lg border border-white/[0.08] bg-[#0d1016] p-1">
                  {[
                    { id: "signin" as const, label: "Sign in" },
                    { id: "signup" as const, label: "Create account" },
                  ].map((tab) => {
                    const active = authMode === tab.id || (authMode === "magic" && tab.id === "signin");
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setAuthMode(tab.id);
                          setAuthFeedback(null);
                        }}
                        className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "bg-white/[0.1] text-white"
                            : "text-zinc-500 hover:text-zinc-200"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3.5">
                  {authMode === "signup" ? (
                    <div className="space-y-1">
                      <label htmlFor="profile-auth-name" className="block text-xs text-zinc-300">
                        Display name
                      </label>
                      <Input
                        id="profile-auth-name"
                        value={signupName}
                        onChange={(e) => setSignupName(e.target.value)}
                        placeholder="Your name or callsign"
                        maxLength={24}
                        className="h-9 border-white/[0.1] bg-[#0d1016] text-xs text-white placeholder:text-zinc-600"
                      />
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <label htmlFor="profile-auth-email" className="block text-xs text-zinc-300">
                      Email
                    </label>
                    <Input
                      id="profile-auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="h-9 border-white/[0.1] bg-[#0d1016] text-xs text-white placeholder:text-zinc-600"
                    />
                  </div>

                  {authMode !== "magic" ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label htmlFor="profile-auth-pass" className="block text-xs text-zinc-300">
                          Password
                        </label>
                        {authMode === "signin" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAuthMode("magic");
                              setAuthFeedback(null);
                            }}
                            className="text-[11px] text-zinc-400 hover:text-white"
                          >
                            Use magic link
                          </button>
                        ) : null}
                      </div>
                      <div className="relative">
                        <Input
                          id="profile-auth-pass"
                          type={showPassword ? "text" : "password"}
                          required
                          minLength={6}
                          autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                          className="h-9 border-white/[0.1] bg-[#0d1016] pr-9 text-xs text-white placeholder:text-zinc-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
                        >
                          {showPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode("signin");
                          setAuthFeedback(null);
                        }}
                        className="text-[11px] text-zinc-400 hover:text-white"
                      >
                        Sign in with password instead
                      </button>
                    </div>
                  )}

                  {authFeedback ? (
                    <div
                      className={`rounded-lg border px-3 py-2 text-xs ${
                        authFeedback.kind === "ok"
                          ? "border-white/[0.14] bg-white/[0.04] text-zinc-200"
                          : "border-rose-500/25 bg-rose-500/[0.08] text-rose-200"
                      }`}
                    >
                      {authFeedback.text}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-white text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-50"
                  >
                    {authMode === "magic" ? <Mail className="size-3.5" /> : null}
                    <span>
                      {authBusy
                        ? "Please wait..."
                        : authMode === "signin"
                          ? "Sign in"
                          : authMode === "signup"
                            ? "Create account"
                            : "Send sign-in link"}
                    </span>
                  </button>
                </form>
              </section>
            ) : null}

            <section className="rounded-2xl border border-white/[0.08] bg-[#0a0c10] p-5">
              <h2 className="font-display text-base font-semibold text-white">
                Observatory Settings
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Configure your default viewing location, sky darkness, and viewport mode.
              </p>

              <div className="mt-5 space-y-5">
                {/* Observing Location */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-site-select"
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                  >
                    <MapPin className="size-3.5 text-zinc-500" />
                    <span>Observing Site</span>
                  </label>
                  <select
                    id="profile-site-select"
                    value={observerSite.id}
                    onChange={(e) => {
                      const nextSite = OBSERVER_PRESETS.find((s) => s.id === e.target.value);
                      if (nextSite) onChangeObserverSite(nextSite);
                    }}
                    className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#0d1016] px-3 text-xs text-zinc-100 outline-none focus:border-white/25"
                  >
                    {!OBSERVER_PRESETS.some((s) => s.id === observerSite.id) ? (
                      <option value={observerSite.id}>{observerSite.label}</option>
                    ) : null}
                    {OBSERVER_PRESETS.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.label}
                      </option>
                    ))}
                  </select>
                  <p className="font-mono text-[10px] text-zinc-500">
                    Lat {observerSite.latDeg.toFixed(2)}&deg; &middot; Lon {observerSite.lonDeg.toFixed(2)}&deg;
                  </p>
                </div>

                {/* Bortle Sky Quality */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-300">Bortle Sky Class</span>
                    <span className="font-mono text-zinc-100">
                      Bortle {bortleLevel} &middot; {bortleSpec.label}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Default Bortle sky quality"
                    min={1}
                    max={9}
                    step={1}
                    value={bortleLevel}
                    onChange={(e) => onChangeBortle(Number(e.target.value))}
                    className="cosmic-scrubber w-full"
                  />
                  <p className="text-[11px] text-zinc-500">
                    Limiting magnitude ~{bortleSpec.nelm.toFixed(1)} mag
                  </p>
                </div>

                {/* Default Spectrum Band */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-zinc-300">Default Spectrum</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SPECTRUM_BANDS.map((band) => {
                      const active = spectrumBand === band.id;
                      return (
                        <button
                          key={band.id}
                          type="button"
                          onClick={() => onChangeSpectrum(band.id)}
                          className={`rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                            active
                              ? "border-white/25 bg-white/[0.1] font-medium text-white"
                              : "border-white/[0.07] bg-[#0d1016] text-zinc-400 hover:border-white/15 hover:text-zinc-200"
                          }`}
                        >
                          {band.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Toggles */}
                <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#0d1016]">
                  {[
                    {
                      label: "Red Night Vision",
                      desc: "Dark-adapted monochrome filter",
                      active: nightVision,
                      onToggle: onToggleNightVision,
                    },
                    {
                      label: "Solid Earth Horizon",
                      desc: "Opaque mountain silhouette ground",
                      active: solidHorizon,
                      onToggle: onToggleSolidHorizon,
                    },
                    {
                      label: "Auto-Orbit",
                      desc: "Gentle camera rotation around targets",
                      active: autoOrbit,
                      onToggle: onToggleAutoOrbit,
                    },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-3 px-3.5 py-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-200">{item.label}</p>
                        <p className="text-[11px] text-zinc-500">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.active}
                        onClick={item.onToggle}
                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                          item.active ? "bg-white" : "bg-white/[0.12]"
                        }`}
                      >
                        <span
                          className={`block size-3.5 rounded-full transition-transform ${
                            item.active
                              ? "translate-x-[18px] bg-zinc-950"
                              : "translate-x-[3px] bg-zinc-400"
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Library & Activity Tabs */}
          <section className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#0a0c10] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "saved" as const, label: `Saved (${resolvedSavedObjects.length})` },
                  { id: "logs" as const, label: `Field Logs (${logs.length})` },
                  { id: "mixes" as const, label: `Star Systems (${mixes.length})` },
                  { id: "plates" as const, label: `Sky Plates (${plates.length})` },
                ].map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "bg-white/[0.1] text-white"
                          : "border border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:text-zinc-100"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {archiveError ? (
              <div className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2.5 text-xs text-amber-200">
                {archiveError}
              </div>
            ) : null}

            {archiveLoading ? (
              <div className="flex flex-1 items-center justify-center py-16">
                <PageLoader variant="inline" label="Loading observer archive..." />
              </div>
            ) : null}

            {!archiveLoading && activeTab === "saved" ? (
              resolvedSavedObjects.length > 0 ? (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {resolvedSavedObjects.map(({ id, object }) => (
                    <div
                      key={id}
                      className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0d1016] p-4 transition-colors hover:border-white/[0.16]"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-display text-sm font-semibold text-white">
                              {object.name}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                              {object.kind} &middot; {object.region}
                            </p>
                          </div>
                          <span className="shrink-0 rounded border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                            {object.distance}
                          </span>
                        </div>
                        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                          {object.description}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center gap-1.5 border-t border-white/[0.06] pt-3">
                        <button
                          type="button"
                          onClick={() => onOpenObject3D(id)}
                          className="flex h-7 flex-1 items-center justify-center gap-1 rounded-md border border-white/[0.09] bg-white/[0.04] px-2 text-[11px] font-medium text-zinc-100 transition-colors hover:border-white/20 hover:bg-white/[0.09]"
                        >
                          <Orbit className="size-3" />
                          <span>3D View</span>
                        </button>
                        {object.id !== "earth" && object.id !== "cosmic-web" ? (
                          <button
                            type="button"
                            onClick={() => onOpenObjectEarth(id)}
                            className="flex h-7 flex-1 items-center justify-center gap-1 rounded-md border border-white/[0.09] bg-white/[0.02] px-2 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
                          >
                            <Compass className="size-3" />
                            <span>Earth Sky</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onRemoveSaved(id)}
                          aria-label={`Remove ${object.name} from saved`}
                          title="Remove from saved"
                          className="grid size-7 shrink-0 place-items-center rounded-md border border-white/[0.07] text-zinc-500 transition-colors hover:border-rose-400/30 hover:text-rose-200"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                  <Bookmark aria-hidden="true" className="size-7 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-200">No saved celestial targets yet</p>
                  <p className="mt-1 max-w-sm text-xs text-zinc-500">
                    Click any planet, star, nebula, galaxy, or satellite in Universe or Earth Sky and save it from the catalog panel.
                  </p>
                </div>
              )
            ) : null}

            {!archiveLoading && activeTab === "logs" ? (
              !user ? (
                <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                  <Eye aria-hidden="true" className="size-7 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-200">Sign in to view field observation logs</p>
                  <p className="mt-1 max-w-sm text-xs text-zinc-500">
                    Log sightings from any celestial object card to build your observing journal.
                  </p>
                </div>
              ) : logs.length > 0 ? (
                <div className="mt-5 space-y-3">
                  {logs.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-white/[0.08] bg-[#0d1016] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <button
                            type="button"
                            onClick={() => onOpenObject3D(entry.objectId)}
                            className="font-display text-sm font-semibold text-white hover:underline"
                          >
                            {entry.objectName}
                          </button>
                          <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                            {entry.siteLabel} &middot; Bortle {entry.bortleLevel}
                            {entry.altDeg != null && entry.azDeg != null
                              ? ` · Alt ${Math.round(entry.altDeg)}° Az ${Math.round(entry.azDeg)}°`
                              : ""}
                            {" · "}
                            {formatShortDate(entry.observedAt)}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={deletingLogId === entry.id}
                          onClick={() => void handleDeleteLog(entry.id)}
                          aria-label="Delete observation log"
                          title="Delete observation log"
                          className="grid size-7 place-items-center rounded-md border border-white/[0.07] text-zinc-500 transition-colors hover:border-rose-400/30 hover:text-rose-200 disabled:opacity-40"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-zinc-300">{entry.notes}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                  <Telescope aria-hidden="true" className="size-7 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-200">No field observations logged yet</p>
                  <p className="mt-1 max-w-sm text-xs text-zinc-500">
                    Open an object in Universe or Earth Sky and save a sighting note inside its detail panel.
                  </p>
                </div>
              )
            ) : null}

            {!archiveLoading && activeTab === "mixes" ? (
              !user ? (
                <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                  <Sparkles aria-hidden="true" className="size-7 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-200">Sign in to view published star systems</p>
                  <p className="mt-1 max-w-sm text-xs text-zinc-500">
                    Design orbital systems in Cosmic Mix and publish shareable presets to your profile.
                  </p>
                </div>
              ) : mixes.length > 0 ? (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {mixes.map((mix) => (
                    <div
                      key={mix.id}
                      className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0d1016] p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate font-display text-sm font-semibold text-white">
                            {mix.title}
                          </p>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                            <Star className="size-2.5" />
                            {mix.starsCount}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[10.5px] text-zinc-400">
                          {mix.bodyCount} bodies &middot; Peak life {Math.round(mix.bestLifePct)}% &middot; {formatShortDate(mix.createdAt)}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3">
                        <span className="font-mono text-[10px] text-zinc-500">
                          #{mix.shortCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenCosmicMix(mix.shortCode)}
                          className="h-7 rounded-md border border-white/[0.09] bg-white/[0.04] px-3 text-[11px] font-medium text-zinc-100 transition-colors hover:border-white/20 hover:bg-white/[0.09]"
                        >
                          Open in Mix Lab
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                  <Sparkles aria-hidden="true" className="size-7 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-200">No published star systems yet</p>
                  <button
                    type="button"
                    onClick={() => onOpenCosmicMix()}
                    className="mt-4 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200"
                  >
                    Launch Cosmic Mix
                  </button>
                </div>
              )
            ) : null}

            {!archiveLoading && activeTab === "plates" ? (
              !user ? (
                <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                  <Camera aria-hidden="true" className="size-7 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-200">Sign in to view solved sky plates</p>
                  <p className="mt-1 max-w-sm text-xs text-zinc-500">
                    Plate-solve night-sky photos in Sky Analyzer and pin solved constellations to your profile.
                  </p>
                </div>
              ) : plates.length > 0 ? (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {plates.map((plate) => (
                    <div
                      key={plate.id}
                      className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0d1016] p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-display text-sm font-semibold text-white">
                            {plate.constellationName}
                          </p>
                          <span className="rounded border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                            {plate.confidencePct}%
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[10.5px] text-zinc-400">
                          RA {plate.raDeg.toFixed(1)}&deg; &middot; Dec {plate.decDeg.toFixed(1)}&deg; &middot; {plate.matchedTriangles} stars matched
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3">
                        <span className="font-mono text-[10px] text-zinc-500">
                          {formatShortDate(plate.createdAt)}
                        </span>
                        <div className="flex items-center gap-2">
                          {plate.imageUrl ? (
                            <a
                              href={plate.imageUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-zinc-300 hover:text-white hover:underline"
                            >
                              Photo
                            </a>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => onOpenObjectEarth(`con:${plate.constellationAbbr}`)}
                            className="h-7 rounded-md border border-white/[0.09] bg-white/[0.04] px-2.5 text-[11px] font-medium text-zinc-100 transition-colors hover:border-white/20 hover:bg-white/[0.09]"
                          >
                            Point Sky
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
                  <Camera aria-hidden="true" className="size-7 text-zinc-600" />
                  <p className="mt-3 text-sm font-medium text-zinc-200">No solved sky plates yet</p>
                  <p className="mt-1 max-w-sm text-xs text-zinc-500">
                    Upload a night-sky photo in Sky Analyzer and pin matched constellations to save them here.
                  </p>
                </div>
              )
            ) : null}
          </section>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-5 text-xs text-zinc-500">
          <span>COSMO Observatory</span>
          <CopyrightLink />
        </footer>
      </div>
    </div>
  );
}
