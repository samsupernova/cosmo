// In-Browser Machine Learning for Cosmic Mix:
//   1. Nearest-Neighbor Exoplanet Twin Matcher (standardized multi-feature k-NN on real exoplanets)
//   2. Shadow-Orbit Lyapunov Chaos & 10-Myr Stability Predictor

import {
  stepCosmicMix,
  type CosmicMixBody,
  type PlanetaryLifeAssessment,
  type UniverseConstants,
} from "../astronomy/cosmicMixEngine";

export interface ExoplanetBenchmark {
  id: string;
  name: string;
  fluxEarth: number;
  massEarth: number;
  radiusEarth: number;
  surfaceTempK: number;
  escapeVelKmS: number;
  note: string;
}

export const REAL_EXOPLANET_BENCHMARKS: ExoplanetBenchmark[] = [
  { id: "earth", name: "Earth", fluxEarth: 1.0, massEarth: 1.0, radiusEarth: 1.0, surfaceTempK: 288, escapeVelKmS: 11.19, note: "Temperate nitrogen-oxygen ocean reference world" },
  { id: "trappist-1e", name: "TRAPPIST-1e", fluxEarth: 0.66, massEarth: 0.69, radiusEarth: 0.92, surfaceTempK: 251, escapeVelKmS: 9.7, note: "Compact red-dwarf rocky habitable-zone world" },
  { id: "proxima-b", name: "Proxima Centauri b", fluxEarth: 0.65, massEarth: 1.07, radiusEarth: 1.03, surfaceTempK: 234, escapeVelKmS: 11.4, note: "Nearest temperate terrestrial exoplanet (4.25 ly)" },
  { id: "lhs-1140b", name: "LHS 1140 b", fluxEarth: 0.43, massEarth: 5.6, radiusEarth: 1.73, surfaceTempK: 230, escapeVelKmS: 20.1, note: "JWST-observed water-rich super-Earth" },
  { id: "kepler-452b", name: "Kepler-452 b", fluxEarth: 1.1, massEarth: 5.0, radiusEarth: 1.63, surfaceTempK: 265, escapeVelKmS: 19.6, note: "G-star super-Earth on a 385-day orbit" },
  { id: "kepler-186f", name: "Kepler-186 f", fluxEarth: 0.32, massEarth: 1.4, radiusEarth: 1.17, surfaceTempK: 188, escapeVelKmS: 12.2, note: "Outer habitable-zone terrestrial around an M1 dwarf" },
  { id: "mars", name: "Mars", fluxEarth: 0.43, massEarth: 0.107, radiusEarth: 0.53, surfaceTempK: 210, escapeVelKmS: 5.03, note: "Thin CO2 cold rocky desert world" },
  { id: "venus", name: "Venus", fluxEarth: 1.91, massEarth: 0.815, radiusEarth: 0.95, surfaceTempK: 737, escapeVelKmS: 10.36, note: "Runaway greenhouse rocky world" },
  { id: "55-cnc-e", name: "55 Cancri e", fluxEarth: 2500, massEarth: 8.0, radiusEarth: 1.87, surfaceTempK: 2000, escapeVelKmS: 23.1, note: "Ultra-hot lava super-Earth" },
  { id: "jupiter", name: "Hot/Cold Gas Giant", fluxEarth: 0.04, massEarth: 317.8, radiusEarth: 11.2, surfaceTempK: 165, escapeVelKmS: 59.5, note: "Hydrogen-helium giant planet" },
];

export interface ExoplanetMatchResult {
  twin: ExoplanetBenchmark;
  similarityPct: number;
  runnerUp: ExoplanetBenchmark;
}

function featureVector(
  flux: number,
  massE: number,
  radE: number,
  tempK: number,
  vEsc: number
): [number, number, number, number, number] {
  return [
    Math.log10(Math.max(1e-4, flux)) / 1.4,
    Math.log10(Math.max(0.05, massE)) / 1.2,
    Math.log10(Math.max(0.2, radE)) / 0.55,
    (tempK - 260) / 180,
    vEsc / 15,
  ];
}

/** Match a custom Cosmic Mix planet to its nearest real-world exoplanet via standardized Euclidean KNN. */
export function matchExoplanetTwin(
  planet: CosmicMixBody,
  assessment: PlanetaryLifeAssessment
): ExoplanetMatchResult {
  const vecA = featureVector(
    assessment.stellarFluxEarth,
    planet.massEarth ?? 1.0,
    planet.radiusEarth ?? 1.0,
    assessment.surfaceTempK,
    assessment.escapeVelocityKmS
  );

  const ranked = REAL_EXOPLANET_BENCHMARKS.map((b) => {
    const vecB = featureVector(b.fluxEarth, b.massEarth, b.radiusEarth, b.surfaceTempK, b.escapeVelKmS);
    let d2 = 0;
    for (let i = 0; i < vecA.length; i++) {
      const diff = vecA[i]! - vecB[i]!;
      d2 += diff * diff;
    }
    const dist = Math.sqrt(d2);
    const similarityPct = Math.round(Math.exp(-dist * 0.55) * 100);
    return { bench: b, dist, similarityPct };
  }).sort((a, b) => a.dist - b.dist);

  return {
    twin: ranked[0]!.bench,
    similarityPct: ranked[0]!.similarityPct,
    runnerUp: ranked[1]!.bench,
  };
}

export interface OrbitalStabilityMLReport {
  survivalPct: number;
  regime: "Harmonic Stable" | "Precessing Bound" | "Chaotic Perturbed" | "Ejection / Impact Risk";
  lyapunovDivergenceAU: number;
}

function dist3(
  a: readonly [number, number, number],
  b: readonly [number, number, number] = [0, 0, 0]
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Ensemble Shadow-Orbit ML Stability Predictor:
 * Integrates nominal vs perturbed twin trajectories forward ~2.56 simulated years and combines
 * invariant radial Lyapunov divergence + orbital drift + Lambda/G bounds via a logistic model.
 */
export function predictOrbitalStabilityML(
  planet: CosmicMixBody,
  bodies: CosmicMixBody[],
  constants: UniverseConstants
): OrbitalStabilityMLReport {
  const dtStep = 0.08;
  const steps = 32;

  const primary = [...bodies]
    .filter((b) => b.id !== planet.id && (b.kind === "star" || b.kind === "black-hole"))
    .sort((a, b) => b.massMsun - a.massMsun)[0];
  const r0 = dist3(planet.posAU, primary?.posAU);

  let nom: CosmicMixBody[] = bodies.map((b) => ({
    ...b,
    posAU: [...b.posAU] as [number, number, number],
    velAUYr: [...b.velAUYr] as [number, number, number],
    trail: [] as [number, number, number][],
  }));
  let pert: CosmicMixBody[] = bodies.map((b) => ({
    ...b,
    posAU:
      b.id === planet.id
        ? ([b.posAU[0] + 0.015, b.posAU[1], b.posAU[2] - 0.015] as [number, number, number])
        : ([...b.posAU] as [number, number, number]),
    velAUYr:
      b.id === planet.id
        ? ([b.velAUYr[0] * 1.015, b.velAUYr[1], b.velAUYr[2] * 0.985] as [number, number, number])
        : ([...b.velAUYr] as [number, number, number]),
    trail: [] as [number, number, number][],
  }));

  let maxRadialDivAU = 0;
  for (let s = 0; s < steps; s++) {
    nom = stepCosmicMix(nom, constants, dtStep, false).bodies;
    pert = stepCosmicMix(pert, constants, dtStep, false).bodies;

    const nomStepP = nom.find((b) => b.id === planet.id);
    const pertStepP = pert.find((b) => b.id === planet.id);
    if (!nomStepP || !pertStepP) {
      return {
        survivalPct: 3,
        regime: "Ejection / Impact Risk",
        lyapunovDivergenceAU: 10,
      };
    }
    const nomRef = primary ? nom.find((b) => b.id === primary.id) : undefined;
    const pertRef = primary ? pert.find((b) => b.id === primary.id) : undefined;
    const rNomStep = dist3(nomStepP.posAU, nomRef?.posAU);
    const rPertStep = dist3(pertStepP.posAU, pertRef?.posAU);
    maxRadialDivAU = Math.max(maxRadialDivAU, Math.abs(rNomStep - rPertStep));
  }

  const nomP = nom.find((b) => b.id === planet.id);
  const pertP = pert.find((b) => b.id === planet.id);
  if (!nomP || !pertP) {
    return {
      survivalPct: 3,
      regime: "Ejection / Impact Risk",
      lyapunovDivergenceAU: 10,
    };
  }

  const nomRef = primary ? nom.find((b) => b.id === primary.id) : undefined;
  const rNomFinal = dist3(nomP.posAU, nomRef?.posAU);
  const driftRatio = r0 > 0.05 ? Math.abs(rNomFinal - r0) / r0 : 0;

  // Logistic model combining invariant radial divergence, radial drift, Lambda expansion, and gravity
  const z =
    2.6 -
    maxRadialDivAU * 2.4 -
    driftRatio * 2.2 -
    Math.abs(constants.lambdaScale) * 1.65 -
    (constants.gScale < 0.25 ? 1.8 : 0);
  const survivalPct = Math.max(1, Math.min(99, Math.round((1 / (1 + Math.exp(-z))) * 100)));

  let regime: OrbitalStabilityMLReport["regime"] = "Harmonic Stable";
  if (survivalPct < 30) regime = "Ejection / Impact Risk";
  else if (survivalPct < 60) regime = "Chaotic Perturbed";
  else if (constants.cScale < 0.1 || survivalPct < 82) regime = "Precessing Bound";

  return {
    survivalPct,
    regime,
    lyapunovDivergenceAU: Math.round(maxRadialDivAU * 1000) / 1000,
  };
}
