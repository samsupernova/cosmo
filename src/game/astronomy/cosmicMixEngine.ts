// Cosmic Mix N-Body + Relativistic Physics & Planetary Habitability Engine
// Simulation units:
//   Distance: AU (1 AU = 149,597,870.7 km)
//   Time:     Julian Year (yr) -> Kepler's Constant G_ASTRO = 4 * pi^2 AU^3 / (Msun * yr^2)
//   Mass:     Solar Masses (Msun)

import type { Vec3 } from "./coordinates";

export const G_ASTRO = 4 * Math.PI * Math.PI; // ~39.4784176 AU^3 / (Msun * yr^2)
export const G_SI = 6.6743e-11; // m^3 / (kg * s^2)
export const C_SI_KM_S = 299_792.458; // km/s
export const C_ASTRO_AU_PER_YR = 63_241.077084; // exact AU/yr
export const EARTH_MASS_IN_MSUN = 3.003489e-6;
export const JUPITER_MASS_IN_MSUN = 9.547919e-4;
export const SUN_RADIUS_AU = 0.00465047;
export const EARTH_RADIUS_AU = 4.2635e-5;

export type CosmicBodyKind = "star" | "planet" | "black-hole";

export interface UniverseConstants {
  /** Gravity multiplier relative to real G (0.1 .. 5.0) */
  gScale: number;
  /** Speed of light multiplier relative to real c (0.002 .. 3.0) */
  cScale: number;
  /** Stellar radiative luminosity multiplier (0.2 .. 5.0) */
  luminosityScale: number;
  /** Cosmological expansion / dark-energy constant multiplier (-0.5 .. 3.0) */
  lambdaScale: number;
  /** Background cosmic/UV radiation flux multiplier (0.2 .. 4.0) */
  radiationScale: number;
}

export const DEFAULT_UNIVERSE_CONSTANTS: UniverseConstants = {
  gScale: 1.0,
  cScale: 1.0,
  luminosityScale: 1.0,
  lambdaScale: 0.0,
  radiationScale: 1.0,
};

export interface CosmicMixBody {
  id: string;
  name: string;
  kind: CosmicBodyKind;
  color: string;
  posAU: Vec3;
  velAUYr: Vec3;
  /** Mass in Solar Masses (Msun) */
  massMsun: number;
  /** Visual radius multiplier for 3D scene rendering (AU display hint) */
  displayRadiusAU: number;
  /** Star properties */
  luminosityLsun?: number;
  tempK?: number;
  /** Planet physical & atmospheric properties */
  massEarth?: number;
  radiusEarth?: number;
  atmosphereBar?: number;
  greenhouseDeltaK?: number;
  albedo?: number;
  magneticFieldGauss?: number;
  waterCoverage?: number;
  /** Black hole X-ray accretion factor */
  accretionLsun?: number;
  /** Recent positions in AU for orbit trail */
  trail: Vec3[];
}

export interface PlanetaryLifeAssessment {
  bodyId: string;
  lifeProbabilityPct: number;
  biosphereVerdict: string;
  surfaceTempK: number;
  surfaceTempC: number;
  equilibriumTempK: number;
  stellarFluxEarth: number;
  escapeVelocityKmS: number;
  schwarzschildRisk: boolean;
  rocheRisk: boolean;
  rogueRisk: boolean;
  timeDilationRate: number;
  factors: {
    temperature: number;
    atmosphere: number;
    radiation: number;
    stability: number;
  };
  notes: string[];
}

export interface CosmicMixEvent {
  id: string;
  message: string;
  severity: "info" | "warn" | "critical";
}

export type GridBoundaryMode = "auto-expand" | "contain" | "open";

export interface StepCosmicMixOptions {
  gridRadiusAU?: number;
  boundaryMode?: GridBoundaryMode;
  collisionsEnabled?: boolean;
}

export interface BodyOrbitDiagnostics {
  speedKmS: number;
  distancePrimaryAU: number;
  primaryName: string | null;
  periodYr: number | null;
  eccentricity: number | null;
  isBound: boolean;
}

export interface SystemTelemetrySummary {
  maxBodyRadiusAU: number;
  totalMassMsun: number;
  totalEnergyApprox: number;
  transitFlux: number;
  transitBodyName: string | null;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Fluid Roche tidal disruption radius (AU) around a star or black hole. */
export function computeRocheLimitAU(primary: CosmicMixBody): number {
  return primary.kind === "black-hole"
    ? Math.max(0.11, Math.pow(primary.massMsun, 1 / 3) * 0.045)
    : primary.displayRadiusAU * 2.1;
}

/** Real Schwarzschild radius R_s = 2GM/c^2 in AU. */
export function computeSchwarzschildRadiusAU(massMsun: number, constants: UniverseConstants): number {
  const c = Math.max(1e-4, constants.cScale) * C_ASTRO_AU_PER_YR;
  return (2 * G_ASTRO * constants.gScale * massMsun) / (c * c);
}

/** Compute habitable zone [innerAU, outerAU] for a given star luminosity & constants. */
export function computeHabitableZoneAU(
  luminosityLsun: number,
  constants: UniverseConstants
): [number, number] {
  const effL = Math.max(1e-5, luminosityLsun * constants.luminosityScale);
  const sqrtL = Math.sqrt(effL);
  // Conservative moist greenhouse inner (~0.95 AU) to max CO2 greenhouse outer (~1.67 AU)
  return [0.95 * sqrtL, 1.67 * sqrtL];
}

/** Compute Keplerian circular tangential velocity around the dominant attractor in XZ plane. */
export function computeCircularOrbitVelocity(
  posAU: Vec3,
  bodies: CosmicMixBody[],
  constants: UniverseConstants,
  speedRatio = 1.0
): Vec3 {
  if (bodies.length === 0 || speedRatio === 0) return [0, 0, 0];

  // Pick attractor yielding strongest gravitational pull at posAU
  let anchor: CosmicMixBody | null = null;
  let maxPull = -1;
  for (const b of bodies) {
    const dx = posAU[0] - b.posAU[0];
    const dy = posAU[1] - b.posAU[1];
    const dz = posAU[2] - b.posAU[2];
    const r2 = dx * dx + dy * dy + dz * dz + 0.01;
    const pull = b.massMsun / r2;
    if (pull > maxPull) {
      maxPull = pull;
      anchor = b;
    }
  }
  if (!anchor) return [0, 0, 0];

  const rx = posAU[0] - anchor.posAU[0];
  const rz = posAU[2] - anchor.posAU[2];
  const r = Math.hypot(rx, rz);
  if (r < 0.04) return [...anchor.velAUYr];

  const vMag = Math.sqrt((G_ASTRO * constants.gScale * anchor.massMsun) / r) * speedRatio;
  // Counter-clockwise orbit in XZ plane: tangent = (rz / r, 0, -rx / r)
  return [
    anchor.velAUYr[0] + (rz / r) * vMag,
    anchor.velAUYr[1],
    anchor.velAUYr[2] + (-rx / r) * vMag,
  ];
}

/** Advance N-body system by dtYears with Velocity-Verlet + 1PN GR precession + Lambda + mergers & grid boundaries. */
export function stepCosmicMix(
  bodies: CosmicMixBody[],
  constants: UniverseConstants,
  dtYears: number,
  recordTrail = true,
  options: StepCosmicMixOptions = {}
): { bodies: CosmicMixBody[]; events: CosmicMixEvent[] } {
  const n = bodies.length;
  if (n === 0 || dtYears <= 0) return { bodies, events: [] };

  const collisionsEnabled = options.collisionsEnabled ?? true;
  const gridRadiusAU = Math.max(2, options.gridRadiusAU ?? 16);
  const boundaryMode = options.boundaryMode ?? "open";

  const substeps = 4;
  const h = dtYears / substeps;
  const gEff = G_ASTRO * constants.gScale;
  const cEff = Math.max(1e-4, constants.cScale) * C_ASTRO_AU_PER_YR;
  const c2 = cEff * cEff;
  const eps2 = 0.0025; // softening ~0.05 AU^2 prevents NaN singularities

  // Clone mutable kinematics & dynamic properties for fast sub-stepping and mergers
  const pos: Vec3[] = bodies.map((b) => [...b.posAU]);
  const vel: Vec3[] = bodies.map((b) => [...b.velAUYr]);
  const acc: Vec3[] = bodies.map(() => [0, 0, 0]);
  const dynBodies: CosmicMixBody[] = bodies.map((b) => ({ ...b }));
  const absorbed = new Set<number>();
  const events: CosmicMixEvent[] = [];

  const computeAcc = () => {
    for (let i = 0; i < n; i++) {
      acc[i]![0] = constants.lambdaScale * 0.18 * pos[i]![0];
      acc[i]![1] = constants.lambdaScale * 0.18 * pos[i]![1];
      acc[i]![2] = constants.lambdaScale * 0.18 * pos[i]![2];
    }

    for (let i = 0; i < n; i++) {
      if (absorbed.has(i)) continue;
      for (let j = i + 1; j < n; j++) {
        if (absorbed.has(j)) continue;
        const dx = pos[j]![0] - pos[i]![0];
        const dy = pos[j]![1] - pos[i]![1];
        const dz = pos[j]![2] - pos[i]![2];
        const r2 = dx * dx + dy * dy + dz * dz + eps2;
        const r = Math.sqrt(r2);

        // Relativistic 1PN perihelion precession boost (~ 3 * G*(m1+m2) / (c^2 * r))
        const mi = dynBodies[i]!.massMsun;
        const mj = dynBodies[j]!.massMsun;
        const massSum = mi + mj;
        const pnFactor = 1 + clamp((3 * gEff * massSum) / (c2 * Math.max(0.08, r)), 0, 0.45);
        const fBase = (gEff * pnFactor) / (r2 * r);

        acc[i]![0] += dx * fBase * mj;
        acc[i]![1] += dy * fBase * mj;
        acc[i]![2] += dz * fBase * mj;

        acc[j]![0] -= dx * fBase * mi;
        acc[j]![1] -= dy * fBase * mi;
        acc[j]![2] -= dz * fBase * mi;
      }
    }
  };

  computeAcc();

  for (let s = 0; s < substeps; s++) {
    for (let i = 0; i < n; i++) {
      if (absorbed.has(i)) continue;
      vel[i]![0] += 0.5 * h * acc[i]![0];
      vel[i]![1] += 0.5 * h * acc[i]![1];
      vel[i]![2] += 0.5 * h * acc[i]![2];

      pos[i]![0] += h * vel[i]![0];
      pos[i]![1] += h * vel[i]![1];
      pos[i]![2] += h * vel[i]![2];
    }

    // Optional reflective arena wall keeps bodies inside the expandable grid
    if (boundaryMode === "contain") {
      const boundR = gridRadiusAU * 0.96;
      for (let i = 0; i < n; i++) {
        if (absorbed.has(i)) continue;
        const rx = pos[i]![0];
        const rz = pos[i]![2];
        const r = Math.hypot(rx, rz);
        if (r > boundR && r > 1e-6) {
          const nx = rx / r;
          const nz = rz / r;
          pos[i]![0] = nx * boundR;
          pos[i]![2] = nz * boundR;
          const vRad = vel[i]![0] * nx + vel[i]![2] * nz;
          if (vRad > 0) {
            vel[i]![0] -= 1.88 * vRad * nx;
            vel[i]![2] -= 1.88 * vRad * nz;
          }
        }
      }
    }

    computeAcc();

    for (let i = 0; i < n; i++) {
      if (absorbed.has(i)) continue;
      vel[i]![0] += 0.5 * h * acc[i]![0];
      vel[i]![1] += 0.5 * h * acc[i]![1];
      vel[i]![2] += 0.5 * h * acc[i]![2];
    }

    // Check Event Horizon engulfment & momentum-conserving mergers
    for (let i = 0; i < n; i++) {
      if (absorbed.has(i)) continue;
      for (let j = i + 1; j < n; j++) {
        if (absorbed.has(j)) continue;
        const dist = Math.hypot(
          pos[i]![0] - pos[j]![0],
          pos[i]![1] - pos[j]![1],
          pos[i]![2] - pos[j]![2]
        );
        const bi = dynBodies[i]!;
        const bj = dynBodies[j]!;
        const heavierIdx = bi.massMsun >= bj.massMsun ? i : j;
        const lighterIdx = bi.massMsun >= bj.massMsun ? j : i;
        const heavy = dynBodies[heavierIdx]!;
        const light = dynBodies[lighterIdx]!;

        const rsAU = computeSchwarzschildRadiusAU(heavy.massMsun, constants);
        const captureRadius =
          heavy.kind === "black-hole"
            ? Math.max(0.06, Math.min(0.45, rsAU * 2.5 + heavy.displayRadiusAU * 0.85))
            : heavy.kind === "star" && light.kind === "planet"
              ? heavy.displayRadiusAU * 0.72
              : collisionsEnabled
                ? (heavy.displayRadiusAU + light.displayRadiusAU) * 0.72
                : -1;

        if (captureRadius > 0 && dist < captureRadius) {
          absorbed.add(lighterIdx);
          const totalM = heavy.massMsun + light.massMsun;
          if (totalM > 0) {
            pos[heavierIdx]![0] = (pos[heavierIdx]![0] * heavy.massMsun + pos[lighterIdx]![0] * light.massMsun) / totalM;
            pos[heavierIdx]![1] = (pos[heavierIdx]![1] * heavy.massMsun + pos[lighterIdx]![1] * light.massMsun) / totalM;
            pos[heavierIdx]![2] = (pos[heavierIdx]![2] * heavy.massMsun + pos[lighterIdx]![2] * light.massMsun) / totalM;

            vel[heavierIdx]![0] = (vel[heavierIdx]![0] * heavy.massMsun + vel[lighterIdx]![0] * light.massMsun) / totalM;
            vel[heavierIdx]![1] = (vel[heavierIdx]![1] * heavy.massMsun + vel[lighterIdx]![1] * light.massMsun) / totalM;
            vel[heavierIdx]![2] = (vel[heavierIdx]![2] * heavy.massMsun + vel[lighterIdx]![2] * light.massMsun) / totalM;
          }

          if (heavy.kind === "black-hole") {
            dynBodies[heavierIdx] = {
              ...heavy,
              massMsun: totalM,
              accretionLsun: Math.min(8.0, (heavy.accretionLsun ?? 0.2) + (light.kind === "star" ? 1.1 : 0.12)),
            };
            events.push({
              id: `abs-${light.id}-${heavy.id}-${Date.now()}`,
              message: `${light.name} crossed ${heavy.name}'s event horizon — accretion flare triggered!`,
              severity: "critical",
            });
          } else if (heavy.kind === "star" && light.kind === "star") {
            const boostRatio = Math.pow(totalM / Math.max(0.05, heavy.massMsun), 2.4);
            dynBodies[heavierIdx] = {
              ...heavy,
              massMsun: totalM,
              luminosityLsun: Math.min(60, (heavy.luminosityLsun ?? 1) * boostRatio),
              displayRadiusAU: Math.min(0.45, Math.cbrt(heavy.displayRadiusAU ** 3 + light.displayRadiusAU ** 3)),
            };
            events.push({
              id: `merge-${light.id}-${heavy.id}-${Date.now()}`,
              message: `Stellar merger: ${heavy.name} + ${light.name} formed a ${totalM.toFixed(2)} M☉ star!`,
              severity: "warn",
            });
          } else if (heavy.kind === "planet" && light.kind === "planet") {
            const newMassE = (heavy.massEarth ?? 1) + (light.massEarth ?? 1);
            const newRadE = Math.cbrt((heavy.radiusEarth ?? 1) ** 3 + (light.radiusEarth ?? 1) ** 3);
            dynBodies[heavierIdx] = {
              ...heavy,
              massMsun: totalM,
              massEarth: Math.round(newMassE * 10) / 10,
              radiusEarth: Math.round(newRadE * 100) / 100,
              displayRadiusAU: Math.min(0.18, Math.cbrt(heavy.displayRadiusAU ** 3 + light.displayRadiusAU ** 3)),
              greenhouseDeltaK: Math.min(180, (heavy.greenhouseDeltaK ?? 33) + 28),
            };
            events.push({
              id: `impact-${light.id}-${heavy.id}-${Date.now()}`,
              message: `Giant impact: ${light.name} merged into ${heavy.name} (${newMassE.toFixed(1)} M⊕)!`,
              severity: "warn",
            });
          } else {
            events.push({
              id: `abs-${light.id}-${heavy.id}-${Date.now()}`,
              message: `${light.name} was engulfed by ${heavy.name}.`,
              severity: "critical",
            });
          }
        }
      }
    }
  }

  const nextBodies: CosmicMixBody[] = [];
  for (let i = 0; i < n; i++) {
    if (absorbed.has(i)) continue;
    const orig = dynBodies[i]!;
    const p = pos[i]!;
    let trail = orig.trail;
    if (recordTrail) {
      const last = trail[trail.length - 1];
      const minStep = Math.max(0.04, gridRadiusAU * 0.006);
      const movedEnough =
        !last || Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) > minStep;
      if (movedEnough) {
        trail = trail.length >= 96 ? [...trail.slice(1), [...p]] : [...trail, [...p]];
      }
    }
    nextBodies.push({
      ...orig,
      posAU: p,
      velAUYr: vel[i]!,
      trail,
    });
  }

  return { bodies: nextBodies, events };
}

/** Evaluate probability of life (0-99%) and planetary habitability diagnostics under active constants. */
export function evaluatePlanetaryLife(
  planet: CosmicMixBody,
  allBodies: CosmicMixBody[],
  constants: UniverseConstants
): PlanetaryLifeAssessment {
  const massE = planet.massEarth ?? 1.0;
  const radE = planet.radiusEarth ?? 1.0;
  const albedo = planet.albedo ?? 0.3;
  const atmoBar = planet.atmosphereBar ?? 1.0;
  const baseGreenhouse = planet.greenhouseDeltaK ?? 33;
  const magGauss = planet.magneticFieldGauss ?? 0.45;
  const waterCov = planet.waterCoverage ?? 0.7;

  // 1. Escape velocity directly depends on gravitational constant G
  const escapeVelocityKmS = 11.186 * Math.sqrt(Math.max(0.01, (constants.gScale * massE) / Math.max(0.15, radE)));

  // Atmospheric retention drops sharply when v_esc < 7.5 km/s
  const retentionEff = clamp((escapeVelocityKmS - 3.0) / 7.2, 0, 1);
  const pressureScore =
    atmoBar <= 0.01
      ? 0.05
      : atmoBar < 0.25
        ? clamp(atmoBar / 0.25, 0.1, 0.7)
        : atmoBar <= 6.0
          ? 1.0
          : clamp(1 - (atmoBar - 6.0) / 55.0, 0.15, 0.95);
  const atmoScore = clamp(retentionEff * pressureScore, 0, 1);

  // 2. Total irradiance, gravitational potential & Roche/Horizon proximity across stars & BHs
  let fluxEarth = 0;
  let dominantAttractor: CosmicMixBody | null = null;
  let maxPull = -1;
  let rsSumOverR = 0;
  let bhRadiationPenalty = 0;
  let rocheRisk = false;
  let schwarzschildRisk = false;

  const cEff = Math.max(1e-4, constants.cScale) * C_ASTRO_AU_PER_YR;
  const c2 = cEff * cEff;

  for (const other of allBodies) {
    if (other.id === planet.id) continue;
    const dx = planet.posAU[0] - other.posAU[0];
    const dy = planet.posAU[1] - other.posAU[1];
    const dz = planet.posAU[2] - other.posAU[2];
    const distAU = Math.max(0.02, Math.hypot(dx, dy, dz));

    const pull = other.massMsun / (distAU * distAU);
    if (pull > maxPull) {
      maxPull = pull;
      dominantAttractor = other;
    }

    const rsOther = (2 * G_ASTRO * constants.gScale * other.massMsun) / c2;
    rsSumOverR += rsOther / distAU;

    if (other.kind === "black-hole") {
      if (distAU < Math.max(0.12, rsOther * 5)) {
        schwarzschildRisk = true;
      }
      const accL = other.accretionLsun ?? 0.02;
      fluxEarth += (accL * constants.luminosityScale) / (distAU * distAU);
      bhRadiationPenalty += clamp((0.35 * accL * constants.radiationScale) / (distAU * distAU), 0, 0.95);
    }

    if (other.kind === "star") {
      const lStar = (other.luminosityLsun ?? 1.0) * constants.luminosityScale;
      fluxEarth += lStar / (distAU * distAU);

      // UV flare penalty for close-in planets around bright/M stars
      const tStar = other.tempK ?? 5778;
      if (tStar > 9000 || distAU < 0.2) {
        bhRadiationPenalty += clamp((0.18 * constants.radiationScale) / Math.max(0.04, distAU), 0, 0.6);
      }
    }

    // Fluid Roche limit via shared helper
    if (distAU < computeRocheLimitAU(other)) {
      rocheRisk = true;
    }
  }

  // Relativistic clock dilation factor tau/t = sqrt(1 - R_s/r - v^2/c^2)
  const v2 =
    planet.velAUYr[0] * planet.velAUYr[0] +
    planet.velAUYr[1] * planet.velAUYr[1] +
    planet.velAUYr[2] * planet.velAUYr[2];
  const metricTerm = clamp(1 - rsSumOverR - v2 / c2, 0.01, 1);
  const timeDilationRate = Math.sqrt(metricTerm);

  // 3. Surface temperature calculation (Stefan-Boltzmann + retained greenhouse)
  // Calibrated to Earth at 1 AU (flux = 1, albedo = 0.30) -> Teq = 255 K (-18 C) + 33 K = 288 K (+15 C)
  const equilibriumTempK =
    fluxEarth > 1e-6 ? 255.0 * Math.pow((fluxEarth * (1 - albedo)) / 0.7, 0.25) : 3.0;
  const effectiveGreenhouse = baseGreenhouse * (0.2 + 0.8 * retentionEff);
  const tidalHeatK = rocheRisk ? 140 : 0;
  const surfaceTempK = clamp(equilibriumTempK + effectiveGreenhouse + tidalHeatK, 2.7, 4500);
  const surfaceTempC = surfaceTempK - 273.15;

  // 4. Liquid water temperature curve (peak near 15 C / 288 K)
  const liquidWindowBonus = atmoBar * retentionEff >= 0.4 ? 1.0 : 0.45;
  const tempDiff = (surfaceTempK - 288) / 48;
  const tempScore =
    surfaceTempK < 185 || surfaceTempK > 430
      ? 0.02
      : clamp(Math.exp(-tempDiff * tempDiff) * liquidWindowBonus, 0.02, 1);

  // 5. Radiation shielding (magnetic field * atmosphere vs radiationScale & BH/stellar flares)
  const shieldStrength = clamp(magGauss / 0.45, 0.15, 1.35) * 0.65 + atmoScore * 0.35;
  const ambientRadStress = clamp(constants.radiationScale * 0.25 + bhRadiationPenalty, 0, 1.4);
  const radiationScore = clamp(shieldStrength - ambientRadStress * 0.52 + 0.22, 0.02, 1);

  // 6. Orbital stability (bound check around dominant body & low cosmological expansion disruption)
  let rogueRisk = false;
  let stabilityScore = 0.9;
  if (!dominantAttractor) {
    rogueRisk = true;
    stabilityScore = 0.08;
  } else {
    const rVec: Vec3 = [
      planet.posAU[0] - dominantAttractor.posAU[0],
      planet.posAU[1] - dominantAttractor.posAU[1],
      planet.posAU[2] - dominantAttractor.posAU[2],
    ];
    const r = Math.max(0.02, Math.hypot(...rVec));
    const relV2 =
      (planet.velAUYr[0] - dominantAttractor.velAUYr[0]) ** 2 +
      (planet.velAUYr[1] - dominantAttractor.velAUYr[1]) ** 2 +
      (planet.velAUYr[2] - dominantAttractor.velAUYr[2]) ** 2;
    const specEnergy = 0.5 * relV2 - (G_ASTRO * constants.gScale * dominantAttractor.massMsun) / r;
    if (specEnergy >= 0 || Math.abs(constants.lambdaScale) > 1.4) {
      rogueRisk = specEnergy >= 0;
      stabilityScore = specEnergy >= 0 ? 0.12 : 0.45;
    } else {
      stabilityScore = clamp(1 - Math.abs(constants.lambdaScale) * 0.25, 0.35, 0.98);
    }
  }
  if (rocheRisk || schwarzschildRisk) stabilityScore = 0.04;

  // 7. Combine weighted factors + water factor into final Probability of Life (0..99%)
  const waterFactor = 0.55 + 0.45 * clamp(waterCov, 0, 1);
  const rawScore =
    tempScore * 0.4 +
    atmoScore * 0.24 +
    radiationScore * 0.18 +
    stabilityScore * 0.18;
  // Geometric bottleneck prevents dead-frozen or airless planets from scoring high
  const bottleneck = Math.pow(
    Math.max(0.01, tempScore * atmoScore * radiationScore * stabilityScore),
    0.25
  );
  const combined = (0.45 * rawScore + 0.55 * bottleneck) * waterFactor;
  const lifeProbabilityPct =
    massE > 45 || rocheRisk || schwarzschildRisk
      ? Math.round(clamp(combined * 18, 0, 12))
      : Math.round(clamp(combined * 99, 0, 99));

  const notes: string[] = [];
  if (schwarzschildRisk) notes.push("Extreme relativistic gravity & horizon X-rays dominate.");
  else if (rocheRisk) notes.push("Inside Roche tidal disruption zone.");
  if (retentionEff < 0.4) notes.push("Weak surface gravity cannot hold atmospheric volatiles.");
  if (surfaceTempC > 105) notes.push("Surface water vaporizes in runaway greenhouse heat.");
  else if (surfaceTempC < -25) notes.push("Oceans lock solid; only deep hydrothermal extremophiles viable.");
  else if (tempScore > 0.72 && atmoScore > 0.6) notes.push("Sustained liquid-water surface conditions detected.");
  if (rogueRisk) notes.push("Planet is on an unbound trajectory out of its star system.");
  if (timeDilationRate < 0.92) {
    notes.push(`Time runs at ${(timeDilationRate * 100).toFixed(1)}% of deep-space speed here.`);
  }
  if (massE > 45) notes.push("Gas/ice giant envelope lacks a solid terrestrial crust.");

  let biosphereVerdict = "Marginal Habitat";
  if (schwarzschildRisk || rocheRisk) biosphereVerdict = "Tidal / Horizon Hazard";
  else if (massE > 45) biosphereVerdict = "Gas Giant · No Solid Surface";
  else if (rogueRisk) biosphereVerdict = "Unbound Rogue World";
  else if (lifeProbabilityPct >= 75) biosphereVerdict = "Complex Biosphere Viable";
  else if (lifeProbabilityPct >= 45) biosphereVerdict = "Oceanic / Microbial Niche";
  else if (lifeProbabilityPct >= 18) biosphereVerdict = "Extremophile Frontier";
  else if (surfaceTempC > 120) biosphereVerdict = "Torrid Greenhouse";
  else biosphereVerdict = "Frozen / Sterile World";

  return {
    bodyId: planet.id,
    lifeProbabilityPct,
    biosphereVerdict,
    surfaceTempK,
    surfaceTempC,
    equilibriumTempK,
    stellarFluxEarth: fluxEarth,
    escapeVelocityKmS,
    schwarzschildRisk,
    rocheRisk,
    rogueRisk,
    timeDilationRate,
    factors: {
      temperature: Math.round(tempScore * 100),
      atmosphere: Math.round(atmoScore * 100),
      radiation: Math.round(radiationScore * 100),
      stability: Math.round(stabilityScore * 100),
    },
    notes,
  };
}

export type MixPresetId =
  | "solar-twin"
  | "binary-dancers"
  | "black-hole-world"
  | "trappist-compact"
  | "three-body"
  | "hot-jupiter"
  | "empty-void";

/** Computes orbital speed, eccentricity, period, and binding energy relative to primary attractor. */
export function computeBodyOrbitDiagnostics(
  body: CosmicMixBody,
  bodies: CosmicMixBody[],
  constants: UniverseConstants
): BodyOrbitDiagnostics {
  const speedAUYr = Math.hypot(body.velAUYr[0], body.velAUYr[1], body.velAUYr[2]);
  const speedKmS = Math.round(speedAUYr * 4.74047 * 10) / 10;

  let primary: CosmicMixBody | null = null;
  let maxPull = -1;
  for (const other of bodies) {
    if (other.id === body.id) continue;
    const dx = body.posAU[0] - other.posAU[0];
    const dy = body.posAU[1] - other.posAU[1];
    const dz = body.posAU[2] - other.posAU[2];
    const d2 = dx * dx + dy * dy + dz * dz + 0.01;
    const pull = other.massMsun / d2;
    if (pull > maxPull) {
      maxPull = pull;
      primary = other;
    }
  }

  if (!primary) {
    return {
      speedKmS,
      distancePrimaryAU: Math.round(Math.hypot(body.posAU[0], body.posAU[2]) * 100) / 100,
      primaryName: null,
      periodYr: null,
      eccentricity: null,
      isBound: true,
    };
  }

  const rx = body.posAU[0] - primary.posAU[0];
  const ry = body.posAU[1] - primary.posAU[1];
  const rz = body.posAU[2] - primary.posAU[2];
  const r = Math.max(0.02, Math.hypot(rx, ry, rz));
  const vx = body.velAUYr[0] - primary.velAUYr[0];
  const vy = body.velAUYr[1] - primary.velAUYr[1];
  const vz = body.velAUYr[2] - primary.velAUYr[2];
  const relSpeedKmS = Math.round(Math.hypot(vx, vy, vz) * 4.74047 * 10) / 10;
  const v2 = vx * vx + vy * vy + vz * vz;

  const mu = G_ASTRO * constants.gScale * (primary.massMsun + body.massMsun);
  const specEnergy = 0.5 * v2 - mu / r;
  const isBound = specEnergy < 0;

  // Angular momentum L = r x v -> Laplace-Runge-Lenz eccentricity magnitude
  const lx = ry * vz - rz * vy;
  const ly = rz * vx - rx * vz;
  const lz = rx * vy - ry * vx;
  const l2 = lx * lx + ly * ly + lz * lz;
  const e2 = Math.max(0, 1 + (2 * specEnergy * l2) / Math.max(1e-8, mu * mu));
  const eccentricity = Math.round(Math.sqrt(e2) * 100) / 100;

  let periodYr: number | null = null;
  if (isBound && specEnergy < -1e-5) {
    const a = -mu / (2 * specEnergy);
    if (a > 0 && a < 500) {
      periodYr = Math.round(Math.sqrt((4 * Math.PI * Math.PI * a * a * a) / mu) * 100) / 100;
    }
  }

  return {
    speedKmS: relSpeedKmS,
    distancePrimaryAU: Math.round(r * 100) / 100,
    primaryName: primary.name,
    periodYr,
    eccentricity,
    isBound,
  };
}

/**
 * Virtual Transit Photometer: evaluates fractional brightness along canonical +Z observer sightline
 * whenever planets cross directly in front of a host star (TESS/Kepler transit lightcurve dip).
 */
export function computeSystemTelemetry(
  bodies: CosmicMixBody[],
  constants: UniverseConstants
): SystemTelemetrySummary {
  let maxBodyRadiusAU = 0;
  let totalMassMsun = 0;
  let kinetic = 0;
  let potential = 0;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i]!;
    maxBodyRadiusAU = Math.max(maxBodyRadiusAU, Math.hypot(b.posAU[0], b.posAU[2]));
    totalMassMsun += b.massMsun;
    const v2 = b.velAUYr[0] ** 2 + b.velAUYr[1] ** 2 + b.velAUYr[2] ** 2;
    kinetic += 0.5 * b.massMsun * v2;
    for (let j = i + 1; j < bodies.length; j++) {
      const o = bodies[j]!;
      const r = Math.max(0.05, Math.hypot(b.posAU[0] - o.posAU[0], b.posAU[1] - o.posAU[1], b.posAU[2] - o.posAU[2]));
      potential -= (G_ASTRO * constants.gScale * b.massMsun * o.massMsun) / r;
    }
  }

  // Evaluate planet transits across the brightest luminous star along +Z telescope axis
  const primaryStar = [...bodies]
    .filter((b) => b.kind === "star")
    .sort((a, b) => (b.luminosityLsun ?? 1) - (a.luminosityLsun ?? 1))[0];

  let transitFlux = 1.0;
  let transitBodyName: string | null = null;
  if (primaryStar) {
    const starR = Math.max(0.14, primaryStar.displayRadiusAU);
    for (const b of bodies) {
      if (b.kind !== "planet" || b.posAU[2] <= primaryStar.posAU[2]) continue;
      const bImpact = Math.hypot(b.posAU[0] - primaryStar.posAU[0], b.posAU[1] - primaryStar.posAU[1]);
      if (bImpact < starR + b.displayRadiusAU * 0.4) {
        const limbFactor = Math.max(0, 1 - Math.pow(bImpact / (starR + 0.04), 2));
        const depth = Math.min(0.045, Math.pow(b.displayRadiusAU / starR, 2) * 0.14 * (0.45 + 0.55 * limbFactor));
        transitFlux = Math.max(0.92, transitFlux - depth);
        transitBodyName = b.name;
      }
    }
  }

  return {
    maxBodyRadiusAU,
    totalMassMsun,
    totalEnergyApprox: kinetic + potential,
    transitFlux: Math.round(transitFlux * 10000) / 10000,
    transitBodyName,
  };
}

export interface MixShareState {
  constants: UniverseConstants;
  gridRadiusAU: number;
  boundaryMode: GridBoundaryMode;
  bodies: CosmicMixBody[];
}

export function encodeMixSharePayload(state: MixShareState): string {
  const compactBodies = state.bodies.slice(0, 12).map((b) => ({ ...b, trail: [] }));
  const raw = JSON.stringify({
    c: state.constants,
    g: state.gridRadiusAU,
    m: state.boundaryMode,
    b: compactBodies,
  });
  return encodeURIComponent(raw);
}

export function decodeMixSharePayload(encoded: string): MixShareState | null {
  try {
    const parsed = JSON.parse(decodeURIComponent(encoded)) as {
      c?: UniverseConstants;
      g?: number;
      m?: GridBoundaryMode;
      b?: CosmicMixBody[];
    };
    if (!parsed?.c || !Array.isArray(parsed.b)) return null;
    return {
      constants: parsed.c,
      gridRadiusAU: typeof parsed.g === "number" ? clamp(parsed.g, 4, 64) : 8,
      boundaryMode: parsed.m === "contain" || parsed.m === "open" ? parsed.m : "auto-expand",
      bodies: parsed.b.map((item) => ({
        ...item,
        trail: [[...item.posAU]],
      })),
    };
  } catch {
    return null;
  }
}

export interface MixBlueprint {
  id: string;
  label: string;
  kind: CosmicBodyKind;
  subtitle: string;
  create: (id: string, posAU: Vec3, existing: CosmicMixBody[], constants: UniverseConstants, speedRatio: number) => CosmicMixBody;
}

export const MIX_BLUEPRINTS: MixBlueprint[] = [
  {
    id: "g-star",
    label: "Yellow G-Star",
    kind: "star",
    subtitle: "1.0 M☉ · Sun-like",
    create: (id, posAU, existing, constants, speedRatio) => ({
      id,
      name: `G-Star ${id.slice(-3)}`,
      kind: "star",
      color: "#ffdf91",
      posAU,
      velAUYr: existing.length > 0 ? computeCircularOrbitVelocity(posAU, existing, constants, speedRatio) : [0, 0, 0],
      massMsun: 1.0,
      displayRadiusAU: 0.18,
      luminosityLsun: 1.0,
      tempK: 5778,
      trail: [[...posAU]],
    }),
  },
  {
    id: "m-dwarf",
    label: "Red Dwarf (M)",
    kind: "star",
    subtitle: "0.25 M☉ · Long-lived",
    create: (id, posAU, existing, constants, speedRatio) => ({
      id,
      name: `Red Dwarf ${id.slice(-3)}`,
      kind: "star",
      color: "#ff7e5f",
      posAU,
      velAUYr: existing.length > 0 ? computeCircularOrbitVelocity(posAU, existing, constants, speedRatio) : [0, 0, 0],
      massMsun: 0.25,
      displayRadiusAU: 0.12,
      luminosityLsun: 0.08,
      tempK: 3300,
      trail: [[...posAU]],
    }),
  },
  {
    id: "b-giant",
    label: "Blue Giant (O/B)",
    kind: "star",
    subtitle: "4.5 M☉ · Luminous UV",
    create: (id, posAU, existing, constants, speedRatio) => ({
      id,
      name: `Blue Giant ${id.slice(-3)}`,
      kind: "star",
      color: "#88c4ff",
      posAU,
      velAUYr: existing.length > 0 ? computeCircularOrbitVelocity(posAU, existing, constants, speedRatio) : [0, 0, 0],
      massMsun: 4.5,
      displayRadiusAU: 0.25,
      luminosityLsun: 18.0,
      tempK: 14500,
      trail: [[...posAU]],
    }),
  },
  {
    id: "terrestrial",
    label: "Earth-like World",
    kind: "planet",
    subtitle: "1 M⊕ · N₂/O₂ sky · Oceans",
    create: (id, posAU, existing, constants, speedRatio) => ({
      id,
      name: `Terra ${id.slice(-3)}`,
      kind: "planet",
      color: "#57b8ff",
      posAU,
      velAUYr: computeCircularOrbitVelocity(posAU, existing, constants, speedRatio),
      massMsun: EARTH_MASS_IN_MSUN,
      displayRadiusAU: 0.065,
      massEarth: 1.0,
      radiusEarth: 1.0,
      atmosphereBar: 1.0,
      greenhouseDeltaK: 33,
      albedo: 0.3,
      magneticFieldGauss: 0.5,
      waterCoverage: 0.71,
      trail: [[...posAU]],
    }),
  },
  {
    id: "super-earth",
    label: "Super-Earth",
    kind: "planet",
    subtitle: "3.2 M⊕ · Thick shield",
    create: (id, posAU, existing, constants, speedRatio) => ({
      id,
      name: `Super-Earth ${id.slice(-3)}`,
      kind: "planet",
      color: "#5eead4",
      posAU,
      velAUYr: computeCircularOrbitVelocity(posAU, existing, constants, speedRatio),
      massMsun: 3.2 * EARTH_MASS_IN_MSUN,
      displayRadiusAU: 0.08,
      massEarth: 3.2,
      radiusEarth: 1.42,
      atmosphereBar: 2.1,
      greenhouseDeltaK: 42,
      albedo: 0.28,
      magneticFieldGauss: 0.85,
      waterCoverage: 0.85,
      trail: [[...posAU]],
    }),
  },
  {
    id: "gas-giant",
    label: "Gas Giant",
    kind: "planet",
    subtitle: "300 M⊕ · Heavy Jupiter",
    create: (id, posAU, existing, constants, speedRatio) => ({
      id,
      name: `Jovian ${id.slice(-3)}`,
      kind: "planet",
      color: "#e6b078",
      posAU,
      velAUYr: computeCircularOrbitVelocity(posAU, existing, constants, speedRatio),
      massMsun: 0.00095,
      displayRadiusAU: 0.115,
      massEarth: 300,
      radiusEarth: 11.2,
      atmosphereBar: 100,
      greenhouseDeltaK: 50,
      albedo: 0.5,
      magneticFieldGauss: 4.2,
      waterCoverage: 0,
      trail: [[...posAU]],
    }),
  },
  {
    id: "black-hole",
    label: "Black Hole",
    kind: "black-hole",
    subtitle: "3.8 M☉ · Singularity",
    create: (id, posAU, existing, constants, speedRatio) => ({
      id,
      name: `Singularity ${id.slice(-3)}`,
      kind: "black-hole",
      color: "#ff7052",
      posAU,
      velAUYr: existing.length > 0 ? computeCircularOrbitVelocity(posAU, existing, constants, speedRatio) : [0, 0, 0],
      massMsun: 3.8,
      displayRadiusAU: 0.14,
      accretionLsun: 0.22,
      trail: [[...posAU]],
    }),
  },
];

/** Build curated starting sandboxes for Cosmic Mix. */
export function buildMixPreset(preset: MixPresetId): CosmicMixBody[] {
  const c = DEFAULT_UNIVERSE_CONSTANTS;
  if (preset === "empty-void") return [];

  if (preset === "solar-twin") {
    const sun: CosmicMixBody = {
      id: "star-sol",
      name: "Helios",
      kind: "star",
      color: "#ffdf91",
      posAU: [0, 0, 0],
      velAUYr: [0, 0, 0],
      massMsun: 1.0,
      displayRadiusAU: 0.22,
      luminosityLsun: 1.0,
      tempK: 5778,
      trail: [[0, 0, 0]],
    };
    const ember: CosmicMixBody = {
      id: "planet-ember",
      name: "Pyre (0.48 AU)",
      kind: "planet",
      color: "#e0724c",
      posAU: [0.48, 0, 0],
      velAUYr: computeCircularOrbitVelocity([0.48, 0, 0], [sun], c, 1.0),
      massMsun: 0.7 * EARTH_MASS_IN_MSUN,
      displayRadiusAU: 0.055,
      massEarth: 0.7,
      radiusEarth: 0.88,
      atmosphereBar: 0.4,
      greenhouseDeltaK: 65,
      albedo: 0.18,
      magneticFieldGauss: 0.2,
      waterCoverage: 0.02,
      trail: [[0.48, 0, 0]],
    };
    const gaia: CosmicMixBody = {
      id: "planet-gaia",
      name: "Gaia Prime (1.05 AU)",
      kind: "planet",
      color: "#57b8ff",
      posAU: [-1.05, 0, 0],
      velAUYr: computeCircularOrbitVelocity([-1.05, 0, 0], [sun], c, 1.0),
      massMsun: EARTH_MASS_IN_MSUN,
      displayRadiusAU: 0.07,
      massEarth: 1.0,
      radiusEarth: 1.0,
      atmosphereBar: 1.0,
      greenhouseDeltaK: 33,
      albedo: 0.3,
      magneticFieldGauss: 0.5,
      waterCoverage: 0.72,
      trail: [[-1.05, 0, 0]],
    };
    const jove: CosmicMixBody = {
      id: "planet-jove",
      name: "Boreas Giant (2.6 AU)",
      kind: "planet",
      color: "#e6b078",
      posAU: [0, 0, 2.6],
      velAUYr: computeCircularOrbitVelocity([0, 0, 2.6], [sun], c, 1.0),
      massMsun: JUPITER_MASS_IN_MSUN,
      displayRadiusAU: 0.12,
      massEarth: 317.8,
      radiusEarth: 11.2,
      atmosphereBar: 100,
      greenhouseDeltaK: 40,
      albedo: 0.52,
      magneticFieldGauss: 4.1,
      waterCoverage: 0,
      trail: [[0, 0, 2.6]],
    };
    return [sun, ember, gaia, jove];
  }

  if (preset === "binary-dancers") {
    const d = 0.35;
    const vOrb = Math.sqrt((G_ASTRO * 0.8) / (4 * d));
    const starA: CosmicMixBody = {
      id: "star-a",
      name: "Castor Alpha",
      kind: "star",
      color: "#ffe39f",
      posAU: [-d, 0, 0],
      velAUYr: [0, 0, vOrb],
      massMsun: 0.8,
      displayRadiusAU: 0.17,
      luminosityLsun: 0.65,
      tempK: 5400,
      trail: [[-d, 0, 0]],
    };
    const starB: CosmicMixBody = {
      id: "star-b",
      name: "Castor Beta",
      kind: "star",
      color: "#ff9b6b",
      posAU: [d, 0, 0],
      velAUYr: [0, 0, -vOrb],
      massMsun: 0.8,
      displayRadiusAU: 0.15,
      luminosityLsun: 0.45,
      tempK: 4700,
      trail: [[d, 0, 0]],
    };
    const exo: CosmicMixBody = {
      id: "planet-tatooine",
      name: "Kepler-Twin World",
      kind: "planet",
      color: "#6ef0c8",
      posAU: [0, 0, 1.45],
      velAUYr: [Math.sqrt((G_ASTRO * 1.6) / 1.45), 0, 0],
      massMsun: 1.8 * EARTH_MASS_IN_MSUN,
      displayRadiusAU: 0.075,
      massEarth: 1.8,
      radiusEarth: 1.2,
      atmosphereBar: 1.3,
      greenhouseDeltaK: 36,
      albedo: 0.29,
      magneticFieldGauss: 0.7,
      waterCoverage: 0.68,
      trail: [[0, 0, 1.45]],
    };
    return [starA, starB, exo];
  }

  if (preset === "black-hole-world") {
    const bh: CosmicMixBody = {
      id: "bh-gargantua",
      name: "Gargantua Core",
      kind: "black-hole",
      color: "#ff6b4a",
      posAU: [0, 0, 0],
      velAUYr: [0, 0, 0],
      massMsun: 5.2,
      displayRadiusAU: 0.16,
      accretionLsun: 0.9,
      trail: [[0, 0, 0]],
    };
    const miller: CosmicMixBody = {
      id: "planet-miller",
      name: "Relativistic Ocean",
      kind: "planet",
      color: "#57b8ff",
      posAU: [1.15, 0, 0],
      velAUYr: computeCircularOrbitVelocity([1.15, 0, 0], [bh], c, 0.96),
      massMsun: 1.4 * EARTH_MASS_IN_MSUN,
      displayRadiusAU: 0.07,
      massEarth: 1.4,
      radiusEarth: 1.12,
      atmosphereBar: 1.4,
      greenhouseDeltaK: 34,
      albedo: 0.24,
      magneticFieldGauss: 0.9,
      waterCoverage: 0.95,
      trail: [[1.15, 0, 0]],
    };
    const companionStar: CosmicMixBody = {
      id: "star-donor",
      name: "Donor Sun",
      kind: "star",
      color: "#ffd080",
      posAU: [-2.4, 0, 0],
      velAUYr: computeCircularOrbitVelocity([-2.4, 0, 0], [bh], c, 1.0),
      massMsun: 0.9,
      displayRadiusAU: 0.16,
      luminosityLsun: 0.95,
      tempK: 5600,
      trail: [[-2.4, 0, 0]],
    };
    return [bh, miller, companionStar];
  }

  if (preset === "three-body") {
    const m = 0.85;
    const sA: CosmicMixBody = {
      id: "star-tb-1",
      name: "Trisolaris Alpha",
      kind: "star",
      color: "#ffd98e",
      posAU: [-1.1, 0, -0.45],
      velAUYr: [0.65, 0, 2.25],
      massMsun: m,
      displayRadiusAU: 0.17,
      luminosityLsun: 0.85,
      tempK: 5600,
      trail: [[-1.1, 0, -0.45]],
    };
    const sB: CosmicMixBody = {
      id: "star-tb-2",
      name: "Trisolaris Beta",
      kind: "star",
      color: "#8cc5ff",
      posAU: [1.15, 0, -0.3],
      velAUYr: [1.2, 0, -2.05],
      massMsun: m,
      displayRadiusAU: 0.16,
      luminosityLsun: 1.4,
      tempK: 6800,
      trail: [[1.15, 0, -0.3]],
    };
    const sC: CosmicMixBody = {
      id: "star-tb-3",
      name: "Trisolaris Gamma",
      kind: "star",
      color: "#ff8c66",
      posAU: [0.05, 0, 1.35],
      velAUYr: [-1.85, 0, -0.2],
      massMsun: 0.75,
      displayRadiusAU: 0.15,
      luminosityLsun: 0.55,
      tempK: 4700,
      trail: [[0.05, 0, 1.35]],
    };
    const wanderer: CosmicMixBody = {
      id: "planet-trisolaran",
      name: "Trisolaris IV",
      kind: "planet",
      color: "#6fe7c4",
      posAU: [3.2, 0, 0],
      velAUYr: computeCircularOrbitVelocity([3.2, 0, 0], [sA, sB, sC], c, 1.0),
      massMsun: 1.5 * EARTH_MASS_IN_MSUN,
      displayRadiusAU: 0.075,
      massEarth: 1.5,
      radiusEarth: 1.15,
      atmosphereBar: 1.4,
      greenhouseDeltaK: 38,
      albedo: 0.28,
      magneticFieldGauss: 0.7,
      waterCoverage: 0.6,
      trail: [[3.2, 0, 0]],
    };
    return [sA, sB, sC, wanderer];
  }

  if (preset === "hot-jupiter") {
    const host: CosmicMixBody = {
      id: "star-peg",
      name: "51 Pegasi Twin",
      kind: "star",
      color: "#ffe19c",
      posAU: [0, 0, 0],
      velAUYr: [0, 0, 0],
      massMsun: 1.08,
      displayRadiusAU: 0.24,
      luminosityLsun: 1.25,
      tempK: 5850,
      trail: [[0, 0, 0]],
    };
    const hotJ: CosmicMixBody = {
      id: "planet-51pegb",
      name: "Dimidium Hot Jupiter",
      kind: "planet",
      color: "#f28c52",
      posAU: [0.42, 0, 0],
      velAUYr: computeCircularOrbitVelocity([0.42, 0, 0], [host], c, 1.0),
      massMsun: 0.65 * JUPITER_MASS_IN_MSUN,
      displayRadiusAU: 0.11,
      massEarth: 205,
      radiusEarth: 12.1,
      atmosphereBar: 140,
      greenhouseDeltaK: 160,
      albedo: 0.14,
      magneticFieldGauss: 3.8,
      waterCoverage: 0,
      trail: [[0.42, 0, 0]],
    };
    const outerEarth: CosmicMixBody = {
      id: "planet-outer-ocean",
      name: "Thalassa (1.28 AU)",
      kind: "planet",
      color: "#4cc9ff",
      posAU: [0, 0, 1.28],
      velAUYr: computeCircularOrbitVelocity([0, 0, 1.28], [host], c, 1.0),
      massMsun: 1.35 * EARTH_MASS_IN_MSUN,
      displayRadiusAU: 0.072,
      massEarth: 1.35,
      radiusEarth: 1.08,
      atmosphereBar: 1.2,
      greenhouseDeltaK: 34,
      albedo: 0.28,
      magneticFieldGauss: 0.65,
      waterCoverage: 0.88,
      trail: [[0, 0, 1.28]],
    };
    return [host, hotJ, outerEarth];
  }

  // trappist-compact
  const mStar: CosmicMixBody = {
    id: "star-trappist",
    name: "M-Dwarf Core",
    kind: "star",
    color: "#ff785a",
    posAU: [0, 0, 0],
    velAUYr: [0, 0, 0],
    massMsun: 0.35,
    displayRadiusAU: 0.14,
    luminosityLsun: 0.25,
    tempK: 3450,
    trail: [[0, 0, 0]],
  };
  const p1: CosmicMixBody = {
    id: "planet-t1d",
    name: "Inner Temperate",
    kind: "planet",
    color: "#5eead4",
    posAU: [0.58, 0, 0],
    velAUYr: computeCircularOrbitVelocity([0.58, 0, 0], [mStar], c, 1.0),
    massMsun: 0.9 * EARTH_MASS_IN_MSUN,
    displayRadiusAU: 0.06,
    massEarth: 0.9,
    radiusEarth: 0.96,
    atmosphereBar: 1.1,
    greenhouseDeltaK: 32,
    albedo: 0.28,
    magneticFieldGauss: 0.45,
    waterCoverage: 0.78,
    trail: [[0.58, 0, 0]],
  };
  const p2: CosmicMixBody = {
    id: "planet-t1f",
    name: "Outer Ice World",
    kind: "planet",
    color: "#8dc6ff",
    posAU: [-1.15, 0, 0],
    velAUYr: computeCircularOrbitVelocity([-1.15, 0, 0], [mStar], c, 1.0),
    massMsun: 1.2 * EARTH_MASS_IN_MSUN,
    displayRadiusAU: 0.065,
    massEarth: 1.2,
    radiusEarth: 1.06,
    atmosphereBar: 1.8,
    greenhouseDeltaK: 58,
    albedo: 0.42,
    magneticFieldGauss: 0.55,
    waterCoverage: 0.9,
    trail: [[-1.15, 0, 0]],
  };
  return [mStar, p1, p2];
}
