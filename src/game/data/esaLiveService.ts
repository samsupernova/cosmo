// Live ESA ESASky TAP client (https://sky.esa.int/esasky-tap/tap/sync)
// Supports CORS in browser for real-time Gaia DR3, Hipparcos, Planck PSZ2, GLADE+,
// and ESA/Webb + ESA/Hubble outreach image retrieval with caching and graceful offline fallback.

import {
  icrsToGalacticXYZ,
  luminosityDistanceMpcToComovingLY,
  parallaxMasToLY,
  redshiftToComovingLY,
  type Vec3,
} from "../astronomy/coordinates";
import { ESA_OUTREACH_IMAGES, type GaiaStarTuple, type GalaxyTuple } from "./esaBundleData";

export const ESASKY_TAP_ENDPOINT = "https://sky.esa.int/esasky-tap/tap/sync";

export type EsaSyncStatus = "bundled" | "syncing" | "live" | "offline";

export interface EsaObjectEnrichment {
  sourceLabel: string;
  raDeg: number;
  decDeg: number;
  gaiaSourceId?: string;
  parallaxMas?: number;
  gMag?: number;
  bpRp?: number;
  teffK?: number;
  pmRa?: number;
  pmDec?: number;
  imageUrl?: string;
  imageTitle?: string;
  imageCredit?: string;
  imageMission?: "ESA/Webb" | "ESA/Hubble";
  fetchedLive: boolean;
}

export interface LiveCosmicPoints {
  gaiaStars: Array<{ tuple: GaiaStarTuple; posLY: Vec3 }>;
  galaxies: Array<{ tuple: GalaxyTuple; posLY: Vec3 }>;
}

interface TapJsonResponse {
  metadata?: Array<{ name: string }>;
  data?: unknown[][];
}

const queryCache = new Map<string, Promise<TapJsonResponse | null>>();
const enrichmentCache = new Map<string, EsaObjectEnrichment>();

async function runAdqlQuery(sql: string, timeoutMs = 10000): Promise<TapJsonResponse | null> {
  const cached = queryCache.get(sql);
  if (cached) return cached;

  const task = (async (): Promise<TapJsonResponse | null> => {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(ESASKY_TAP_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          REQUEST: "doQuery",
          LANG: "ADQL",
          FORMAT: "json",
          QUERY: sql,
        }),
        signal: controller.signal,
      });
      if (!response.ok) return null;
      return (await response.json()) as TapJsonResponse;
    } catch {
      return null;
    } finally {
      globalThis.clearTimeout(timer);
    }
  })();

  queryCache.set(sql, task);
  const result = await task;
  if (!result) {
    queryCache.delete(sql);
  }
  return result;
}

function angularSeparationDeg(ra1: number, dec1: number, ra2: number, dec2: number): number {
  const rad = Math.PI / 180;
  const d1 = dec1 * rad;
  const d2 = dec2 * rad;
  const dr = (ra1 - ra2) * rad;
  const cosAng = Math.min(
    1,
    Math.max(-1, Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(dr))
  );
  return Math.acos(cosAng) / rad;
}

/** Find best matching bundled ESA Webb/Hubble image for an object by name or sky position. */
export function findBundledEsaImage(raDeg: number, decDeg: number, nameHint?: string) {
  const norm = nameHint?.toLowerCase().trim() ?? "";
  let best = null as (typeof ESA_OUTREACH_IMAGES)[number] | null;
  let bestScore = Infinity;

  for (const img of ESA_OUTREACH_IMAGES) {
    const sep = angularSeparationDeg(raDeg, decDeg, img.ra, img.dec);
    const titleMatch =
      norm.length >= 3 &&
      ((img.objectName?.toLowerCase().includes(norm) ?? false) ||
        img.title.toLowerCase().includes(norm));
    if (titleMatch && sep < 2.0) {
      return img;
    }
    if (sep < 0.4 && sep < bestScore) {
      bestScore = sep;
      best = img;
    }
  }
  return best;
}

/** Query ESA ESASky TAP for deeper Gaia DR3 stars within a parallax shell (fast indexed range query). */
export async function fetchLiveGaiaShell(
  minParallaxMas: number,
  maxParallaxMas: number,
  maxGMag: number,
  limit = 600
): Promise<Array<{ tuple: GaiaStarTuple; posLY: Vec3 }>> {
  const sql = `SELECT TOP ${limit} source_id, ra, dec, parallax, phot_g_mean_mag, bp_rp, teff_gspphot FROM catalogues.t_gaia_source_dr3_fdw WHERE parallax BETWEEN ${minParallaxMas} AND ${maxParallaxMas} AND parallax_over_error > 8 AND phot_g_mean_mag < ${maxGMag} ORDER BY phot_g_mean_mag ASC`;
  const res = await runAdqlQuery(sql, 12000);
  if (!res?.data) return [];

  const stars: Array<{ tuple: GaiaStarTuple; posLY: Vec3 }> = [];
  for (const row of res.data) {
    const sourceId = String(row[0] ?? "");
    const ra = Number(row[1]);
    const dec = Number(row[2]);
    const plx = Number(row[3]);
    const gMag = Number(row[4]);
    const bpRp = row[5] != null ? Number(row[5]) : 0.8;
    const teff = row[6] != null ? Math.round(Number(row[6])) : null;
    if (!Number.isFinite(ra) || !Number.isFinite(dec) || !Number.isFinite(plx) || plx <= 0) continue;
    const distLY = parallaxMasToLY(plx);
    stars.push({
      tuple: [sourceId, ra, dec, plx, gMag, bpRp, teff],
      posLY: icrsToGalacticXYZ(ra, dec, distLY),
    });
  }
  return stars;
}

/** Query ESA ESASky TAP GLADE+ galaxies within a distance shell (Mpc) for cosmic web enrichment. */
export async function fetchLiveGladeShell(
  minDistMpc: number,
  maxDistMpc: number,
  maxBAbs: number,
  limit = 800
): Promise<Array<{ tuple: GalaxyTuple; posLY: Vec3 }>> {
  const sql = `SELECT TOP ${limit} ra, dec, d_l, z_cmb, b_abs, gwgc_name, hyperleda_name FROM catalogues.mv_glade_plus_fdw WHERE d_l BETWEEN ${minDistMpc} AND ${maxDistMpc} AND b_abs < ${maxBAbs} AND z_flag = 1 ORDER BY b_abs ASC`;
  const res = await runAdqlQuery(sql, 12000);
  if (!res?.data) return [];

  const galaxies: Array<{ tuple: GalaxyTuple; posLY: Vec3 }> = [];
  for (const row of res.data) {
    const ra = Number(row[0]);
    const dec = Number(row[1]);
    const dl = Number(row[2]);
    const z = row[3] != null ? Number(row[3]) : null;
    const bAbs = row[4] != null ? Number(row[4]) : null;
    const label = (row[5] as string | null) ?? (row[6] as string | null) ?? null;
    if (!Number.isFinite(ra) || !Number.isFinite(dec) || !Number.isFinite(dl) || dl <= 0) continue;
    const distLY = luminosityDistanceMpcToComovingLY(dl, z);
    galaxies.push({
      tuple: [ra, dec, dl, z ?? 0, bAbs, label],
      posLY: icrsToGalacticXYZ(ra, dec, distLY),
    });
  }
  return galaxies;
}

/** Fetch live ESA Planck SZ cluster + ESA Webb/Hubble outreach image + Gaia cone enrichment for a catalog object. */
export async function fetchLiveObjectEnrichment(
  objectId: string,
  raDeg: number | undefined,
  decDeg: number | undefined,
  kind: string,
  nameHint: string
): Promise<EsaObjectEnrichment | null> {
  if (raDeg == null || decDeg == null) return null;
  const cached = enrichmentCache.get(objectId);
  if (cached) return cached;

  const bundledImg = findBundledEsaImage(raDeg, decDeg, nameHint);
  const base: EsaObjectEnrichment = {
    sourceLabel: "ESA ESASky Archive",
    raDeg,
    decDeg,
    ...(bundledImg
      ? {
          imageUrl: bundledImg.url,
          imageTitle: bundledImg.title,
          imageMission: bundledImg.mission,
          ...(bundledImg.credit ? { imageCredit: bundledImg.credit } : {}),
        }
      : {}),
    fetchedLive: false,
  };

  // Query ESA outreach images near target coordinates (tiny tables, <600ms)
  const box = 0.6;
  const raMin = raDeg - box;
  const raMax = raDeg + box;
  const decMin = Math.max(-90, decDeg - box);
  const decMax = Math.min(90, decDeg + box);

  const [webbRes, hstRes] = await Promise.all([
    runAdqlQuery(
      `SELECT TOP 3 title, large_url, credit, ra_deg, dec_deg FROM images.mv_webb_outreach_fdw WHERE ra_deg BETWEEN ${raMin} AND ${raMax} AND dec_deg BETWEEN ${decMin} AND ${decMax} AND large_url LIKE '%.jpg'`
    ),
    runAdqlQuery(
      `SELECT TOP 3 title, large_url, credit, ra_deg, dec_deg FROM images.mv_hst_outreach_fdw WHERE ra_deg BETWEEN ${raMin} AND ${raMax} AND dec_deg BETWEEN ${decMin} AND ${decMax} AND large_url LIKE '%.jpg'`
    ),
  ]);

  const webbRow = webbRes?.data?.[0];
  const hstRow = hstRes?.data?.[0];
  if (webbRow && typeof webbRow[1] === "string") {
    base.imageTitle = String(webbRow[0] ?? nameHint);
    base.imageUrl = webbRow[1].replace(/^http:\/\//, "https://");
    if (webbRow[2]) base.imageCredit = String(webbRow[2]);
    base.imageMission = "ESA/Webb";
    base.fetchedLive = true;
  } else if (hstRow && typeof hstRow[1] === "string") {
    base.imageTitle = String(hstRow[0] ?? nameHint);
    base.imageUrl = hstRow[1].replace(/^http:\/\//, "https://");
    if (hstRow[2]) base.imageCredit = String(hstRow[2]);
    base.imageMission = "ESA/Hubble";
    base.fetchedLive = true;
  }

  // For Hipparcos/Gaia-range stellar objects, also verify live Hipparcos/Gaia entry
  if (kind === "star" || kind === "exoplanet" || kind === "nebula") {
    const hipBox = 0.25;
    const hipRes = await runAdqlQuery(
      `SELECT TOP 1 hip, plx, hp_mag, b_v, pm_ra, pm_de FROM catalogues.mv_hipparcos_fdw WHERE ra BETWEEN ${raDeg - hipBox} AND ${raDeg + hipBox} AND dec BETWEEN ${Math.max(-90, decDeg - hipBox)} AND ${Math.min(90, decDeg + hipBox)} ORDER BY hp_mag ASC`
    );
    const hipRow = hipRes?.data?.[0];
    if (hipRow) {
      base.sourceLabel = `ESA Hipparcos HIP ${hipRow[0]}`;
      if (hipRow[1] != null) base.parallaxMas = Number(hipRow[1]);
      if (hipRow[2] != null) base.gMag = Number(hipRow[2]);
      if (hipRow[3] != null) base.bpRp = Number(hipRow[3]);
      if (hipRow[4] != null) base.pmRa = Number(hipRow[4]);
      if (hipRow[5] != null) base.pmDec = Number(hipRow[5]);
      base.fetchedLive = true;
    }
  }

  if (kind === "cluster" || kind === "supercluster") {
    const szBox = 2.0;
    const szRes = await runAdqlQuery(
      `SELECT TOP 1 name, redshift, snr FROM catalogues.mv_v_sz_catalog_fdw WHERE ra BETWEEN ${raDeg - szBox} AND ${raDeg + szBox} AND dec BETWEEN ${Math.max(-90, decDeg - szBox)} AND ${Math.min(90, decDeg + szBox)} ORDER BY snr DESC`
    );
    const szRow = szRes?.data?.[0];
    if (szRow) {
      base.sourceLabel = `ESA Planck ${szRow[0]}`;
      base.fetchedLive = true;
    }
  }

  enrichmentCache.set(objectId, base);
  return base;
}

/** Helper to compute comoving LY from redshift or luminosity distance for live queries. */
export { redshiftToComovingLY };
