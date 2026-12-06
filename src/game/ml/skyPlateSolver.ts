// In-Browser Computer Vision & Geometric Triangle Plate Solver for Earth Sky View
// Extracts star centroids from an uploaded sky image (or preset plate) and matches
// scale- & rotation-invariant 3-star triangle ratios against ESA Hipparcos 88 constellations.

import { icrsToGalacticXYZ, type Vec3 } from "../astronomy/coordinates";
import { CONSTELLATIONS, CONSTELLATION_STARS } from "../data/constellationsData";

export interface PlateSolveMatch {
  abbr: string;
  name: string;
  confidencePct: number;
  raDeg: number;
  decDeg: number;
  targetLY: Vec3;
  matchedTriangles: number;
}

interface TriangleSignature {
  abbr: string;
  name: string;
  raDeg: number;
  decDeg: number;
  ratioMidMax: number;
  ratioMinMax: number;
}

interface Spot2D {
  x: number;
  y: number;
  brightness: number;
}

function buildConstellationTriangleIndex(): {
  triangles: TriangleSignature[];
  centers: Map<string, { name: string; raDeg: number; decDeg: number; targetLY: Vec3 }>;
} {
  const triangles: TriangleSignature[] = [];
  const centers = new Map<string, { name: string; raDeg: number; decDeg: number; targetLY: Vec3 }>();

  for (const con of CONSTELLATIONS) {
    const hipIds = new Set<number>();
    for (const chain of con.lines) {
      for (const h of chain) hipIds.add(h);
    }
    const stars: Array<{ hip: number; ra: number; dec: number; mag: number; vec: Vec3 }> = [];
    for (const hip of hipIds) {
      const tuple = CONSTELLATION_STARS[hip];
      if (!tuple) continue;
      stars.push({
        hip,
        ra: tuple[0],
        dec: tuple[1],
        mag: tuple[2],
        vec: icrsToGalacticXYZ(tuple[0], tuple[1], 1),
      });
    }
    if (stars.length < 3) continue;

    // Sort brightest first, keep up to 6 key geometric anchor stars per constellation
    stars.sort((a, b) => a.mag - b.mag);
    const anchors = stars.slice(0, 6);

    // Compute unit sphere centroid
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const st of anchors) {
      sx += st.vec[0];
      sy += st.vec[1];
      sz += st.vec[2];
    }
    const sLen = Math.hypot(sx, sy, sz) || 1;
    // Approximate mean RA/Dec directly from brightest star for clean camera centering
    const brightest = anchors[0]!;
    centers.set(con.abbr, {
      name: con.name,
      raDeg: brightest.ra,
      decDeg: brightest.dec,
      targetLY: [(sx / sLen) * 500, (sy / sLen) * 500, (sz / sLen) * 500],
    });

    for (let i = 0; i < anchors.length; i++) {
      for (let j = i + 1; j < anchors.length; j++) {
        for (let k = j + 1; k < anchors.length; k++) {
          const a = anchors[i]!.vec;
          const b = anchors[j]!.vec;
          const c = anchors[k]!.vec;
          const d1 = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          const d2 = Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]);
          const d3 = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
          const sides = [d1, d2, d3].sort((x, y) => x - y);
          const minS = sides[0]!;
          const midS = sides[1]!;
          const maxS = sides[2]!;
          if (maxS < 0.015 || minS / maxS < 0.14) continue; // avoid near-collinear triangles
          triangles.push({
            abbr: con.abbr,
            name: con.name,
            raDeg: brightest.ra,
            decDeg: brightest.dec,
            ratioMidMax: midS / maxS,
            ratioMinMax: minS / maxS,
          });
        }
      }
    }
  }

  return { triangles, centers };
}

let cachedIndex: ReturnType<typeof buildConstellationTriangleIndex> | null = null;

function getTriangleIndex() {
  if (!cachedIndex) cachedIndex = buildConstellationTriangleIndex();
  return cachedIndex;
}

/** Generate clean 2D projected test stars for a constellation (for instant live testing). */
export function sampleConstellationPlateSpots(abbr: string): Spot2D[] {
  const con = CONSTELLATIONS.find((c) => c.abbr === abbr);
  if (!con) return [];
  const hipIds = new Set<number>();
  for (const chain of con.lines) {
    for (const h of chain) hipIds.add(h);
  }
  const stars = [...hipIds]
    .map((h) => CONSTELLATION_STARS[h])
    .filter((s): s is NonNullable<typeof s> => Boolean(s))
    .sort((a, b) => a[2] - b[2])
    .slice(0, 6);

  return stars.map(([ra, dec, mag]) => {
    const cosD = Math.cos((stars[0]![1] * Math.PI) / 180);
    return {
      x: (ra - stars[0]![0]) * cosD,
      y: dec - stars[0]![1],
      brightness: Math.max(10, 255 - mag * 35),
    };
  });
}

/** Solve 2D star centroid spots against all 88 ESA Hipparcos constellations. */
export function solveStarFieldSpots(spots: Spot2D[]): PlateSolveMatch[] {
  if (spots.length < 3) return [];
  const sorted = [...spots].sort((a, b) => b.brightness - a.brightness).slice(0, 8);
  const { triangles, centers } = getTriangleIndex();
  const votes = new Map<string, number>();

  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      for (let k = j + 1; k < sorted.length; k++) {
        const a = sorted[i]!;
        const b = sorted[j]!;
        const c = sorted[k]!;
        const d1 = Math.hypot(a.x - b.x, a.y - b.y);
        const d2 = Math.hypot(b.x - c.x, b.y - c.y);
        const d3 = Math.hypot(a.x - c.x, a.y - c.y);
        const sides = [d1, d2, d3].sort((x, y) => x - y);
        const minS = sides[0]!;
        const midS = sides[1]!;
        const maxS = sides[2]!;
        if (maxS < 1e-4 || minS / maxS < 0.14) continue;

        const rMid = midS / maxS;
        const rMin = minS / maxS;
        for (const sig of triangles) {
          const err = Math.hypot(sig.ratioMidMax - rMid, sig.ratioMinMax - rMin);
          if (err < 0.025) {
            const weight = Math.max(0.2, 1 - err / 0.025);
            votes.set(sig.abbr, (votes.get(sig.abbr) ?? 0) + weight);
          }
        }
      }
    }
  }

  const ranked = [...votes.entries()]
    .map(([abbr, score]) => {
      const info = centers.get(abbr)!;
      return {
        abbr,
        name: info.name,
        confidencePct: Math.min(99, Math.round(score * 16)),
        raDeg: info.raDeg,
        decDeg: info.decDeg,
        targetLY: info.targetLY,
        matchedTriangles: Math.round(score),
      };
    })
    .sort((a, b) => b.matchedTriangles - a.matchedTriangles)
    .slice(0, 4);

  return ranked;
}

/** Extract bright star peaks from a browser HTMLImageElement and solve the night-sky field. */
export async function solveNightSkyImageFile(file: File): Promise<{
  detectedStars: number;
  matches: PlateSolveMatch[];
}> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode uploaded image"));
      el.src = url;
    });

    const w = 160;
    const h = Math.max(60, Math.round((img.height / Math.max(1, img.width)) * w));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { detectedStars: 0, matches: [] };
    ctx.drawImage(img, 0, 0, w, h);

    const data = ctx.getImageData(0, 0, w, h).data;
    const luma = new Float32Array(w * h);
    let maxLuma = 0;
    let sumLuma = 0;
    for (let i = 0; i < w * h; i++) {
      const yVal = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
      luma[i] = yVal;
      sumLuma += yVal;
      if (yVal > maxLuma) maxLuma = yVal;
    }

    const mean = sumLuma / (w * h);
    const threshold = Math.max(mean + 42, maxLuma * 0.52);
    const peaks: Spot2D[] = [];

    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        const idx = y * w + x;
        const val = luma[idx]!;
        if (val < threshold) continue;
        let isLocalMax = true;
        for (let dy = -2; dy <= 2 && isLocalMax; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (luma[(y + dy) * w + (x + dx)]! > val) {
              isLocalMax = false;
              break;
            }
          }
        }
        if (isLocalMax) {
          peaks.push({ x, y, brightness: val });
        }
      }
    }

    const matches = solveStarFieldSpots(peaks);
    return { detectedStars: peaks.length, matches };
  } finally {
    URL.revokeObjectURL(url);
  }
}
