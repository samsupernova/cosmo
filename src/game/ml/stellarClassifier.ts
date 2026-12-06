// In-Browser Machine Learning: Gaia DR3 & Hipparcos Stellar Population Classifier + H-R Analysis
// Uses calibrated Gaussian Naive Bayes likelihoods in (BP-RP color, Absolute Magnitude M_G) space
// plus K-Means centroid discovery across real ESA star catalogs.

import {
  bpRpToTeff,
  bvToTeff,
  icrsToGalacticXYZ,
  parallaxMasToLY,
  type Vec3,
} from "../astronomy/coordinates";
import {
  ESA_GAIA_DISK_STARS,
  ESA_GAIA_NEARBY_STARS,
  ESA_HIPPARCOS_STARS,
} from "../data/esaBundleData";

export type StellarPopulationId =
  | "blue-supergiant"
  | "main-sequence"
  | "red-giant"
  | "red-dwarf"
  | "white-dwarf";

export interface ClassifiedStar {
  id: string;
  source: "Hipparcos" | "Gaia Nearby" | "Gaia Disk";
  raDeg: number;
  decDeg: number;
  distLY: number;
  posLY: Vec3;
  apparentMag: number;
  absMag: number;
  bpRp: number;
  teffK: number;
  predictedClass: StellarPopulationId;
  confidencePct: number;
}

export interface ClassCentroid {
  id: StellarPopulationId;
  label: string;
  color: string;
  meanBpRp: number;
  stdBpRp: number;
  meanAbsMag: number;
  stdAbsMag: number;
  prior: number;
}

export const STELLAR_CLASSES: ClassCentroid[] = [
  {
    id: "blue-supergiant",
    label: "O/B Hot Giants",
    color: "#7dd3fc",
    meanBpRp: -0.1,
    stdBpRp: 0.25,
    meanAbsMag: -2.2,
    stdAbsMag: 1.8,
    prior: 0.08,
  },
  {
    id: "main-sequence",
    label: "Main Sequence (A–K)",
    color: "#fde68a",
    meanBpRp: 0.72,
    stdBpRp: 0.48,
    meanAbsMag: 3.1,
    stdAbsMag: 2.1,
    prior: 0.56,
  },
  {
    id: "red-giant",
    label: "Red Giants (RGB/AGB)",
    color: "#fb923c",
    meanBpRp: 1.52,
    stdBpRp: 0.45,
    meanAbsMag: -0.15,
    stdAbsMag: 1.35,
    prior: 0.16,
  },
  {
    id: "red-dwarf",
    label: "Red Dwarfs (M-Type)",
    color: "#f87171",
    meanBpRp: 2.45,
    stdBpRp: 0.58,
    meanAbsMag: 10.6,
    stdAbsMag: 2.2,
    prior: 0.16,
  },
  {
    id: "white-dwarf",
    label: "White Dwarfs",
    color: "#c4b5fd",
    meanBpRp: 0.12,
    stdBpRp: 0.35,
    meanAbsMag: 11.4,
    stdAbsMag: 1.7,
    prior: 0.04,
  },
];

function gaussianLogPdf(x: number, mean: number, std: number): number {
  const z = (x - mean) / std;
  return -0.5 * z * z - Math.log(std);
}

/** Classify a star from Gaia (BP-RP, M_G) using calibrated Gaussian Naive Bayes posteriors. */
export function classifyStarHR(
  bpRp: number,
  absMag: number
): { predictedClass: StellarPopulationId; confidencePct: number } {
  const logScores = STELLAR_CLASSES.map((c) => ({
    id: c.id,
    score:
      Math.log(c.prior) +
      gaussianLogPdf(bpRp, c.meanBpRp, c.stdBpRp) +
      gaussianLogPdf(absMag, c.meanAbsMag, c.stdAbsMag),
  }));

  let maxScore = -Infinity;
  let bestId: StellarPopulationId = "main-sequence";
  for (const s of logScores) {
    if (s.score > maxScore) {
      maxScore = s.score;
      bestId = s.id;
    }
  }

  let expSum = 0;
  for (const s of logScores) {
    expSum += Math.exp(s.score - maxScore);
  }
  const posterior = 1 / Math.max(1e-9, expSum);
  return {
    predictedClass: bestId,
    confidencePct: Math.round(posterior * 100),
  };
}

export interface HRAnalysisSummary {
  stars: ClassifiedStar[];
  classCounts: Record<StellarPopulationId, number>;
  kmeansCentroids: Array<{ bpRp: number; absMag: number; count: number }>;
  meanConfidencePct: number;
}

/** Run real-time H-R classification + unsupervised K-Means cluster discovery on ESA star catalogs. */
export function analyzeEsaStellarPopulations(maxSamples = 1400): HRAnalysisSummary {
  const stars: ClassifiedStar[] = [];
  const counts: Record<StellarPopulationId, number> = {
    "blue-supergiant": 0,
    "main-sequence": 0,
    "red-giant": 0,
    "red-dwarf": 0,
    "white-dwarf": 0,
  };

  let confSum = 0;
  const addStar = (
    id: string,
    source: ClassifiedStar["source"],
    ra: number,
    dec: number,
    plx: number,
    mag: number,
    bpRp: number,
    teffK: number
  ) => {
    if (plx <= 0.05 || !Number.isFinite(mag) || !Number.isFinite(bpRp)) return;
    const distPc = 1000 / plx;
    const distLY = parallaxMasToLY(plx);
    const absMag = mag + 5 - 5 * Math.log10(distPc);
    if (absMag < -10 || absMag > 20 || bpRp < -0.6 || bpRp > 4.5) return;

    const { predictedClass, confidencePct } = classifyStarHR(bpRp, absMag);
    counts[predictedClass] += 1;
    confSum += confidencePct;
    stars.push({
      id,
      source,
      raDeg: ra,
      decDeg: dec,
      distLY,
      posLY: icrsToGalacticXYZ(ra, dec, distLY),
      apparentMag: mag,
      absMag,
      bpRp,
      teffK,
      predictedClass,
      confidencePct,
    });
  };

  // Sample evenly across Hipparcos, Gaia Nearby, and Gaia Disk so all HR branches appear
  const quotaEach = Math.floor(maxSamples / 3);
  const hipStep = Math.max(1, Math.floor(ESA_HIPPARCOS_STARS.length / quotaEach));
  for (let i = 0; i < ESA_HIPPARCOS_STARS.length && stars.length < quotaEach; i += hipStep) {
    const [hipId, ra, dec, plx, hpMag, bv] = ESA_HIPPARCOS_STARS[i]!;
    const bpRp = bv * 1.26 + 0.12;
    addStar(`HIP ${hipId}`, "Hipparcos", ra, dec, plx, hpMag, bpRp, bvToTeff(bv));
  }

  const nearStep = Math.max(1, Math.floor(ESA_GAIA_NEARBY_STARS.length / quotaEach));
  for (let i = 0; i < ESA_GAIA_NEARBY_STARS.length && stars.length < quotaEach * 2; i += nearStep) {
    const [gid, ra, dec, plx, gMag, bpRp, teff] = ESA_GAIA_NEARBY_STARS[i]!;
    addStar(`Gaia ${gid}`, "Gaia Nearby", ra, dec, plx, gMag, bpRp, teff ?? bpRpToTeff(bpRp));
  }

  const diskStep = Math.max(1, Math.floor(ESA_GAIA_DISK_STARS.length / quotaEach));
  for (let i = 0; i < ESA_GAIA_DISK_STARS.length && stars.length < maxSamples; i += diskStep) {
    const [gid, ra, dec, plx, gMag, bpRp, teff] = ESA_GAIA_DISK_STARS[i]!;
    addStar(`Gaia ${gid}`, "Gaia Disk", ra, dec, plx, gMag, bpRp, teff ?? bpRpToTeff(bpRp));
  }

  // Unsupervised K-Means (k=4) in standardized (BP-RP, M_G) space
  const k = 4;
  let centers = [
    { bpRp: 0.0, absMag: -1.5, count: 0 },
    { bpRp: 0.65, absMag: 3.5, count: 0 },
    { bpRp: 1.5, absMag: 0.2, count: 0 },
    { bpRp: 2.35, absMag: 10.5, count: 0 },
  ];

  if (stars.length >= k) {
    for (let iter = 0; iter < 8; iter++) {
      const accum = Array.from({ length: k }, () => ({ b: 0, m: 0, n: 0 }));
      for (const s of stars) {
        let bestIdx = 0;
        let bestD = Infinity;
        for (let ci = 0; ci < k; ci++) {
          const c = centers[ci]!;
          const db = (s.bpRp - c.bpRp) / 0.75;
          const dm = (s.absMag - c.absMag) / 3.5;
          const d = db * db + dm * dm;
          if (d < bestD) {
            bestD = d;
            bestIdx = ci;
          }
        }
        accum[bestIdx]!.b += s.bpRp;
        accum[bestIdx]!.m += s.absMag;
        accum[bestIdx]!.n += 1;
      }
      centers = centers.map((prev, ci) => {
        const a = accum[ci]!;
        return a.n > 0
          ? { bpRp: +(a.b / a.n).toFixed(2), absMag: +(a.m / a.n).toFixed(2), count: a.n }
          : { ...prev, count: 0 };
      });
    }
  }

  return {
    stars,
    classCounts: counts,
    kmeansCentroids: centers,
    meanConfidencePct: stars.length > 0 ? Math.round(confSum / stars.length) : 0,
  };
}
