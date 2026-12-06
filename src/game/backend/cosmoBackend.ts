import type { User } from "@supabase/supabase-js";

import { getSupabaseClient } from "@/lib/supabaseClient";
import type { ObserverSite } from "../astronomy/earthObserver";
import {
  evaluatePlanetaryLife,
  type CosmicMixBody,
  type GridBoundaryMode,
  type UniverseConstants,
} from "../astronomy/cosmicMixEngine";
import type { PlateSolveMatch } from "../ml/skyPlateSolver";
import type { SpectrumBand } from "../scene/cosmicShaders";

export interface CloudProfile {
  id: string;
  callsign: string;
  savedIds: string[];
  observerSite: ObserverSite | null;
  bortleLevel: number;
  spectrumBand: SpectrumBand;
  nightVision: boolean;
}

export interface PublishedCosmicMix {
  id: string;
  shortCode: string;
  title: string;
  authorName: string;
  userId: string | null;
  constants: UniverseConstants;
  gridRadiusAU: number;
  boundaryMode: GridBoundaryMode;
  bodies: CosmicMixBody[];
  bodyCount: number;
  bestLifePct: number;
  starsCount: number;
  createdAt: string;
}

export interface ObservationLogEntry {
  id: string;
  userId: string;
  authorName: string;
  objectId: string;
  objectName: string;
  siteLabel: string;
  bortleLevel: number;
  altDeg: number | null;
  azDeg: number | null;
  notes: string;
  observedAt: string;
}

export interface SolvedPlateRecord {
  id: string;
  userId: string | null;
  authorName: string;
  constellationAbbr: string;
  constellationName: string;
  confidencePct: number;
  raDeg: number;
  decDeg: number;
  matchedTriangles: number;
  imageUrl: string | null;
  createdAt: string;
}

export interface BackendResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  needsSchema?: boolean;
}

const CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";

export function generateMixShortCode(length = 7): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)] ?? "c";
  }
  return out;
}

function formatSupabaseError(message: string): { error: string; needsSchema: boolean } {
  const lower = message.toLowerCase();
  if (
    lower.includes("does not exist") ||
    lower.includes("could not find the table") ||
    lower.includes("schema cache")
  ) {
    return {
      error: "Database tables are not created yet — run the COSMO setup SQL in your Supabase SQL Editor.",
      needsSchema: true,
    };
  }
  return { error: message, needsSchema: false };
}

export async function getActiveAuthUser(): Promise<User | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getUser();
    return data.user ?? null;
  } catch {
    return null;
  }
}

export function subscribeAuthState(cb: (user: User | null) => void): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    cb(session?.user ?? null);
  });
  return () => data.subscription.unsubscribe();
}

export async function signInWithPassword(
  email: string,
  password: string
): Promise<BackendResult<{ user: User | null }>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: { user: data.user } };
}

export async function signUpWithPassword(
  email: string,
  password: string,
  callsign: string
): Promise<BackendResult<{ user: User | null; emailConfirmationRequired: boolean }>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      data: { callsign: callsign.trim() || "Observer" },
    },
  });
  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    data: {
      user: data.user,
      emailConfirmationRequired: Boolean(data.user && !data.session),
    },
  };
}

export async function sendMagicLinkEmail(email: string): Promise<BackendResult<null>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };
  const redirectTo = typeof window !== "undefined" ? window.location.origin : undefined;
  const { error } = await client.auth.signInWithOtp({
    email,
    ...(redirectTo ? { options: { emailRedirectTo: redirectTo } } : {}),
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: null };
}

export async function signOutAuth(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

export async function loadCloudProfile(userId: string): Promise<BackendResult<CloudProfile | null>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const { data, error } = await client
    .from("profiles")
    .select("id, callsign, saved_ids, observer_site, bortle_level, spectrum_band, night_vision")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }
  if (!data) return { ok: true, data: null };

  return {
    ok: true,
    data: {
      id: String(data["id"]),
      callsign: typeof data["callsign"] === "string" ? data["callsign"] : "Wanderer",
      savedIds: Array.isArray(data["saved_ids"]) ? (data["saved_ids"] as string[]) : [],
      observerSite: (data["observer_site"] as ObserverSite | null) ?? null,
      bortleLevel: typeof data["bortle_level"] === "number" ? data["bortle_level"] : 3,
      spectrumBand: (data["spectrum_band"] as SpectrumBand) ?? "optical",
      nightVision: Boolean(data["night_vision"]),
    },
  };
}

export async function upsertCloudProfile(profile: CloudProfile): Promise<BackendResult<null>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const { error } = await client.from("profiles").upsert(
    {
      id: profile.id,
      callsign: profile.callsign,
      saved_ids: profile.savedIds,
      observer_site: profile.observerSite,
      bortle_level: profile.bortleLevel,
      spectrum_band: profile.spectrumBand,
      night_vision: profile.nightVision,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }
  return { ok: true, data: null };
}

export function computeBestMixLifePct(
  bodies: CosmicMixBody[],
  constants: UniverseConstants
): number {
  let best = 0;
  for (const b of bodies) {
    if (b.kind !== "planet") continue;
    const report = evaluatePlanetaryLife(b, bodies, constants);
    if (report.lifeProbabilityPct > best) best = report.lifeProbabilityPct;
  }
  return best;
}

export async function publishCosmicMix(params: {
  title: string;
  authorName: string;
  constants: UniverseConstants;
  gridRadiusAU: number;
  boundaryMode: GridBoundaryMode;
  bodies: CosmicMixBody[];
}): Promise<BackendResult<PublishedCosmicMix>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const user = await getActiveAuthUser();
  const shortCode = generateMixShortCode(7);
  const compactBodies = params.bodies.map((b) => ({ ...b, trail: [] }));
  const bestLifePct = computeBestMixLifePct(params.bodies, params.constants);

  const { data, error } = await client
    .from("cosmic_mixes")
    .insert({
      short_code: shortCode,
      title: params.title.trim() || "Untitled Star System",
      author_name: params.authorName.trim() || "Observer",
      user_id: user?.id ?? null,
      constants: params.constants,
      grid_radius_au: params.gridRadiusAU,
      boundary_mode: params.boundaryMode,
      bodies: compactBodies,
      body_count: compactBodies.length,
      best_life_pct: bestLifePct,
    })
    .select("*")
    .single();

  if (error || !data) {
    const parsed = formatSupabaseError(error?.message ?? "Failed to publish Cosmic Mix.");
    return { ok: false, ...parsed };
  }

  return { ok: true, data: mapCosmicMixRow(data) };
}

function mapCosmicMixRow(row: Record<string, unknown>): PublishedCosmicMix {
  return {
    id: String(row["id"]),
    shortCode: String(row["short_code"]),
    title: String(row["title"]),
    authorName: String(row["author_name"] ?? "Observer"),
    userId: typeof row["user_id"] === "string" ? row["user_id"] : null,
    constants: row["constants"] as UniverseConstants,
    gridRadiusAU: Number(row["grid_radius_au"] ?? 8),
    boundaryMode: (row["boundary_mode"] as GridBoundaryMode) ?? "auto-expand",
    bodies: Array.isArray(row["bodies"]) ? (row["bodies"] as CosmicMixBody[]) : [],
    bodyCount: Number(row["body_count"] ?? 0),
    bestLifePct: Number(row["best_life_pct"] ?? 0),
    starsCount: Number(row["stars_count"] ?? 0),
    createdAt: String(row["created_at"] ?? new Date().toISOString()),
  };
}

export async function fetchCosmicMixByShortCode(
  shortCode: string
): Promise<BackendResult<PublishedCosmicMix | null>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const { data, error } = await client
    .from("cosmic_mixes")
    .select("*")
    .eq("short_code", shortCode)
    .maybeSingle();

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }
  return { ok: true, data: data ? mapCosmicMixRow(data) : null };
}

export async function listCommunityMixes(
  sortBy: "popular" | "life" | "recent" = "popular",
  limit = 18
): Promise<BackendResult<PublishedCosmicMix[]>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const orderCol =
    sortBy === "popular" ? "stars_count" : sortBy === "life" ? "best_life_pct" : "created_at";

  const { data, error } = await client
    .from("cosmic_mixes")
    .select("*")
    .order(orderCol, { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }
  return {
    ok: true,
    data: (data ?? []).map((r) => mapCosmicMixRow(r as Record<string, unknown>)),
  };
}

export async function starCommunityMix(mixId: string): Promise<BackendResult<number>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const { data, error } = await client.rpc("star_cosmic_mix", { mix_id: mixId });
  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }
  return { ok: true, data: Number(data ?? 0) };
}

function mapObservationLogRow(r: Record<string, unknown>): ObservationLogEntry {
  return {
    id: String(r["id"]),
    userId: String(r["user_id"]),
    authorName: String(r["author_name"] ?? "Observer"),
    objectId: String(r["object_id"]),
    objectName: String(r["object_name"]),
    siteLabel: String(r["site_label"]),
    bortleLevel: Number(r["bortle_level"] ?? 3),
    altDeg: typeof r["alt_deg"] === "number" ? r["alt_deg"] : null,
    azDeg: typeof r["az_deg"] === "number" ? r["az_deg"] : null,
    notes: String(r["notes"] ?? ""),
    observedAt: String(r["observed_at"] ?? ""),
  };
}

function mapSolvedPlateRow(r: Record<string, unknown>): SolvedPlateRecord {
  return {
    id: String(r["id"]),
    userId: typeof r["user_id"] === "string" ? r["user_id"] : null,
    authorName: String(r["author_name"] ?? "Observer"),
    constellationAbbr: String(r["constellation_abbr"]),
    constellationName: String(r["constellation_name"]),
    confidencePct: Number(r["confidence_pct"] ?? 0),
    raDeg: Number(r["ra_deg"] ?? 0),
    decDeg: Number(r["dec_deg"] ?? 0),
    matchedTriangles: Number(r["matched_triangles"] ?? 0),
    imageUrl: typeof r["image_url"] === "string" ? r["image_url"] : null,
    createdAt: String(r["created_at"] ?? ""),
  };
}

export async function fetchObjectObservationLogs(
  objectId: string,
  limit = 10
): Promise<BackendResult<ObservationLogEntry[]>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const { data, error } = await client
    .from("observation_logs")
    .select("*")
    .eq("object_id", objectId)
    .order("observed_at", { ascending: false })
    .limit(limit);

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }

  return {
    ok: true,
    data: (data ?? []).map((r) => mapObservationLogRow(r as Record<string, unknown>)),
  };
}

export async function fetchUserObservationLogs(
  userId: string,
  limit = 30
): Promise<BackendResult<ObservationLogEntry[]>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Account service unavailable." };

  const { data, error } = await client
    .from("observation_logs")
    .select("*")
    .eq("user_id", userId)
    .order("observed_at", { ascending: false })
    .limit(limit);

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }

  return {
    ok: true,
    data: (data ?? []).map((r) => mapObservationLogRow(r as Record<string, unknown>)),
  };
}

export async function deleteUserObservationLog(logId: string): Promise<BackendResult<null>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Account service unavailable." };

  const user = await getActiveAuthUser();
  if (!user) return { ok: false, error: "Sign in to manage observation logs." };

  const { error } = await client
    .from("observation_logs")
    .delete()
    .eq("id", logId)
    .eq("user_id", user.id);

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }

  return { ok: true, data: null };
}

export async function fetchUserCosmicMixes(
  userId: string,
  limit = 24
): Promise<BackendResult<PublishedCosmicMix[]>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Account service unavailable." };

  const { data, error } = await client
    .from("cosmic_mixes")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }

  return {
    ok: true,
    data: (data ?? []).map((r) => mapCosmicMixRow(r as Record<string, unknown>)),
  };
}

export async function createObservationLog(params: {
  objectId: string;
  objectName: string;
  siteLabel: string;
  bortleLevel: number;
  altDeg?: number | null;
  azDeg?: number | null;
  notes: string;
  authorName: string;
}): Promise<BackendResult<ObservationLogEntry>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const user = await getActiveAuthUser();
  if (!user) return { ok: false, error: "Sign in to save personal field observation logs." };

  const { data, error } = await client
    .from("observation_logs")
    .insert({
      user_id: user.id,
      author_name: params.authorName.trim() || "Observer",
      object_id: params.objectId,
      object_name: params.objectName,
      site_label: params.siteLabel,
      bortle_level: params.bortleLevel,
      alt_deg: params.altDeg ?? null,
      az_deg: params.azDeg ?? null,
      notes: params.notes.trim(),
    })
    .select("*")
    .single();

  if (error || !data) {
    const parsed = formatSupabaseError(error?.message ?? "Failed to log sighting.");
    return { ok: false, ...parsed };
  }

  return {
    ok: true,
    data: mapObservationLogRow(data as Record<string, unknown>),
  };
}

export async function saveSolvedPlateToPinboard(params: {
  match: PlateSolveMatch;
  authorName: string;
  file?: File | null;
}): Promise<BackendResult<SolvedPlateRecord>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const user = await getActiveAuthUser();
  let imageUrl: string | null = null;

  if (params.file) {
    const ext = params.file.name.split(".").pop()?.toLowerCase() ?? "jpg";
    const safeExt = /^[a-z0-9]{2,5}$/.test(ext) ? ext : "jpg";
    const filePath = `${user?.id ?? "guest"}/${Date.now()}-${generateMixShortCode(5)}.${safeExt}`;
    const up = await client.storage.from("sky-plates").upload(filePath, params.file, {
      upsert: false,
      contentType: params.file.type || "image/jpeg",
    });
    if (!up.error) {
      const pub = client.storage.from("sky-plates").getPublicUrl(filePath);
      imageUrl = pub.data.publicUrl;
    }
  }

  const { data, error } = await client
    .from("solved_plates")
    .insert({
      user_id: user?.id ?? null,
      author_name: params.authorName.trim() || "Observer",
      constellation_abbr: params.match.abbr,
      constellation_name: params.match.name,
      confidence_pct: params.match.confidencePct,
      ra_deg: params.match.raDeg,
      dec_deg: params.match.decDeg,
      matched_triangles: params.match.matchedTriangles,
      image_url: imageUrl,
    })
    .select("*")
    .single();

  if (error || !data) {
    const parsed = formatSupabaseError(error?.message ?? "Failed to save plate solve.");
    return { ok: false, ...parsed };
  }

  return {
    ok: true,
    data: mapSolvedPlateRow(data as Record<string, unknown>),
  };
}

export async function listRecentSolvedPlates(
  limit = 8
): Promise<BackendResult<SolvedPlateRecord[]>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Supabase is not configured." };

  const { data, error } = await client
    .from("solved_plates")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }

  return {
    ok: true,
    data: (data ?? []).map((r) => mapSolvedPlateRow(r as Record<string, unknown>)),
  };
}

export async function fetchUserSolvedPlates(
  userId: string,
  limit = 24
): Promise<BackendResult<SolvedPlateRecord[]>> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Account service unavailable." };

  const { data, error } = await client
    .from("solved_plates")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    const parsed = formatSupabaseError(error.message);
    return { ok: false, ...parsed };
  }

  return {
    ok: true,
    data: (data ?? []).map((r) => mapSolvedPlateRow(r as Record<string, unknown>)),
  };
}
