// Accurate Solar System J2000 Keplerian + secular rate ephemeris (JPL / Standish 1992)
// Computes true 3D heliocentric ecliptic positions and converts them into our unified
// Galactic Cartesian coordinate frame (light-years relative to the Sun).

import {
  AU_PER_LY,
  KM_PER_AU,
  LY_PER_AU,
  eclipticJ2000ToGalacticXYZ,
  type Vec3,
} from "./coordinates";

export interface OrbitalElements {
  /** Semi-major axis at J2000 (AU) and rate per Julian century */
  a0: number;
  aDot: number;
  /** Eccentricity at J2000 and rate per century */
  e0: number;
  eDot: number;
  /** Inclination at J2000 (deg) and rate per century */
  i0: number;
  iDot: number;
  /** Mean longitude at J2000 (deg) and rate per century */
  l0: number;
  lDot: number;
  /** Longitude of perihelion at J2000 (deg) and rate per century */
  wBar0: number;
  wBarDot: number;
  /** Longitude of ascending node at J2000 (deg) and rate per century */
  node0: number;
  nodeDot: number;
}

export interface SolarBodySpec {
  id: string;
  radiusKm: number;
  radiusAU: number;
  radiusLY: number;
  axialTiltDeg: number;
  orbitColor: string;
  elements?: OrbitalElements;
  /** Optional additional trigonometric perturbation terms for outer planets (Standish 1992) */
  outerPerturb?: { b: number; c: number; s: number; f: number };
}

// Physical radii from IAU / NASA Planetary Fact Sheets
export const SOLAR_SYSTEM_SPECS: Record<string, SolarBodySpec> = {
  sun: {
    id: "sun",
    radiusKm: 696_340,
    radiusAU: 696_340 / KM_PER_AU,
    radiusLY: (696_340 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 7.25,
    orbitColor: "#ffbb44",
  },
  mercury: {
    id: "mercury",
    radiusKm: 2_439.7,
    radiusAU: 2_439.7 / KM_PER_AU,
    radiusLY: (2_439.7 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 0.03,
    orbitColor: "#8ea0b5",
    elements: {
      a0: 0.38709927, aDot: 0.00000037,
      e0: 0.20563593, eDot: 0.00001906,
      i0: 7.00497902, iDot: -0.00594749,
      l0: 252.2503235, lDot: 149472.67411175,
      wBar0: 77.45779628, wBarDot: 0.16047689,
      node0: 48.33076593, nodeDot: -0.12534081,
    },
  },
  venus: {
    id: "venus",
    radiusKm: 6_051.8,
    radiusAU: 6_051.8 / KM_PER_AU,
    radiusLY: (6_051.8 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 177.36,
    orbitColor: "#d8b878",
    elements: {
      a0: 0.72333566, aDot: 0.0000039,
      e0: 0.00677672, eDot: -0.00004107,
      i0: 3.39467605, iDot: -0.0007889,
      l0: 181.9790995, lDot: 58517.81538729,
      wBar0: 131.60246718, wBarDot: 0.00268329,
      node0: 76.67984255, nodeDot: -0.27769418,
    },
  },
  earth: {
    id: "earth",
    radiusKm: 6_371.0,
    radiusAU: 6_371.0 / KM_PER_AU,
    radiusLY: (6_371.0 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 23.44,
    orbitColor: "#6fb6ff",
    elements: {
      a0: 1.00000261, aDot: 0.00000562,
      e0: 0.01671123, eDot: -0.00004392,
      i0: -0.00001531, iDot: -0.01294668,
      l0: 100.46457166, lDot: 35999.37244981,
      wBar0: 102.93768193, wBarDot: 0.32327364,
      node0: 0.0, nodeDot: 0.0,
    },
  },
  moon: {
    id: "moon",
    radiusKm: 1_737.4,
    radiusAU: 1_737.4 / KM_PER_AU,
    radiusLY: (1_737.4 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 6.68,
    orbitColor: "#a8b4c4",
  },
  mars: {
    id: "mars",
    radiusKm: 3_389.5,
    radiusAU: 3_389.5 / KM_PER_AU,
    radiusLY: (3_389.5 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 25.19,
    orbitColor: "#d97a54",
    elements: {
      a0: 1.52371034, aDot: 0.00001847,
      e0: 0.0933941, eDot: 0.00007882,
      i0: 1.84969142, iDot: -0.00813131,
      l0: -4.55343205, lDot: 19140.30268499,
      wBar0: -23.94362959, wBarDot: 0.44441088,
      node0: 49.55953891, nodeDot: -0.29257343,
    },
  },
  ceres: {
    id: "ceres",
    radiusKm: 469.7,
    radiusAU: 469.7 / KM_PER_AU,
    radiusLY: (469.7 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 4.0,
    orbitColor: "#9c9488",
    elements: {
      a0: 2.769165, aDot: 0,
      e0: 0.0797, eDot: 0,
      i0: 10.6, iDot: 0,
      l0: 161.223, lDot: 7816.35,
      wBar0: 153.5, wBarDot: 0,
      node0: 80.2, nodeDot: 0,
    },
  },
  "asteroid-belt": {
    id: "asteroid-belt",
    radiusKm: 469.7, // Ceres mean radius
    radiusAU: 469.7 / KM_PER_AU,
    radiusLY: (469.7 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 4.0,
    orbitColor: "#9c8f78",
    elements: {
      a0: 2.7675, aDot: 0,
      e0: 0.0758, eDot: 0,
      i0: 10.593, iDot: 0,
      l0: 170.0, lDot: 7820.2,
      wBar0: 153.9, wBarDot: 0,
      node0: 80.3, nodeDot: 0,
    },
  },
  jupiter: {
    id: "jupiter",
    radiusKm: 69_911,
    radiusAU: 69_911 / KM_PER_AU,
    radiusLY: (69_911 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 3.13,
    orbitColor: "#d49b6a",
    elements: {
      a0: 5.202887, aDot: -0.00011607,
      e0: 0.04838624, eDot: -0.00013253,
      i0: 1.30439695, iDot: -0.00183714,
      l0: 34.39644051, lDot: 3034.74612775,
      wBar0: 14.72847983, wBarDot: 0.21252668,
      node0: 100.47390909, nodeDot: 0.20469106,
    },
    outerPerturb: { b: -0.00012452, c: 0.0606406, s: -0.35635438, f: 38.35125 },
  },
  europa: {
    id: "europa",
    radiusKm: 1_560.8,
    radiusAU: 1_560.8 / KM_PER_AU,
    radiusLY: (1_560.8 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 0.1,
    orbitColor: "#c8b9a6",
  },
  ganymede: {
    id: "ganymede",
    radiusKm: 2_631.2,
    radiusAU: 2_631.2 / KM_PER_AU,
    radiusLY: (2_631.2 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 0.33,
    orbitColor: "#a89f96",
  },
  saturn: {
    id: "saturn",
    radiusKm: 58_232,
    radiusAU: 58_232 / KM_PER_AU,
    radiusLY: (58_232 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 26.73,
    orbitColor: "#e0c280",
    elements: {
      a0: 9.53667594, aDot: -0.0012506,
      e0: 0.05386179, eDot: -0.00050991,
      i0: 2.48599187, iDot: 0.00193609,
      l0: 49.95424423, lDot: 1222.49362201,
      wBar0: 92.59887831, wBarDot: -0.41897216,
      node0: 113.66242448, nodeDot: -0.28867794,
    },
    outerPerturb: { b: 0.00025899, c: -0.13434469, s: 0.87320147, f: 38.35125 },
  },
  titan: {
    id: "titan",
    radiusKm: 2_575.5,
    radiusAU: 2_575.5 / KM_PER_AU,
    radiusLY: (2_575.5 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 0.3,
    orbitColor: "#d9a95b",
  },
  uranus: {
    id: "uranus",
    radiusKm: 25_362,
    radiusAU: 25_362 / KM_PER_AU,
    radiusLY: (25_362 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 97.77,
    orbitColor: "#7fd7e0",
    elements: {
      a0: 19.18916464, aDot: -0.00196176,
      e0: 0.04725744, eDot: -0.00004397,
      i0: 0.77263783, iDot: -0.00242939,
      l0: 313.23810451, lDot: 428.48202785,
      wBar0: 170.9542763, wBarDot: 0.40805281,
      node0: 74.01692503, nodeDot: 0.04240589,
    },
    outerPerturb: { b: 0.00058331, c: -0.97731848, s: 0.17689245, f: 7.67025 },
  },
  neptune: {
    id: "neptune",
    radiusKm: 24_622,
    radiusAU: 24_622 / KM_PER_AU,
    radiusLY: (24_622 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 28.32,
    orbitColor: "#6387ef",
    elements: {
      a0: 30.06992276, aDot: 0.00026291,
      e0: 0.00859048, eDot: 0.00005105,
      i0: 1.77004347, iDot: 0.00035372,
      l0: -55.12002969, lDot: 218.45945325,
      wBar0: 44.96476227, wBarDot: -0.32241464,
      node0: 131.78422574, nodeDot: -0.00508664,
    },
    outerPerturb: { b: -0.00041348, c: 0.68346318, s: -0.10162547, f: 7.67025 },
  },
  pluto: {
    id: "pluto",
    radiusKm: 1_188.3,
    radiusAU: 1_188.3 / KM_PER_AU,
    radiusLY: (1_188.3 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 122.53,
    orbitColor: "#b4a99d",
    elements: {
      a0: 39.48211675, aDot: -0.00031596,
      e0: 0.2488273, eDot: 0.0000517,
      i0: 17.14001206, iDot: 0.00004818,
      l0: 238.92903833, lDot: 145.20780515,
      wBar0: 224.06891629, wBarDot: -0.04062942,
      node0: 110.30393684, nodeDot: -0.01183482,
    },
    outerPerturb: { b: -0.01262724, c: 0, s: 0, f: 0 },
  },
  eris: {
    id: "eris",
    radiusKm: 1_163,
    radiusAU: 1_163 / KM_PER_AU,
    radiusLY: (1_163 / KM_PER_AU) * LY_PER_AU,
    axialTiltDeg: 78.0,
    orbitColor: "#9eb8d6",
    elements: {
      a0: 67.9, aDot: 0,
      e0: 0.438, eDot: 0,
      i0: 43.9, iDot: 0,
      l0: 22.006, lDot: 64.284,
      wBar0: 187.0, wBarDot: 0,
      node0: 36.0, nodeDot: 0,
    },
  },
};

interface PlanetaryMoonOrbit {
  parentId: "jupiter" | "saturn";
  aAU: number;
  e: number;
  iDeg: number;
  nodeDeg: number;
  wDeg: number;
  m0Deg: number;
  nDegPerDay: number;
}

// Planetocentric J2000 Ecliptic elements queried from JPL Horizons
const PLANETARY_MOONS: Record<string, PlanetaryMoonOrbit> = {
  europa: {
    parentId: "jupiter",
    aAU: 671_248.49769 / KM_PER_AU,
    e: 0.0098128,
    iDeg: 1.79097,
    nodeDeg: 332.62873,
    wDeg: 254.64714,
    m0Deg: 345.41104,
    nDegPerDay: 101.3169478,
  },
  ganymede: {
    parentId: "jupiter",
    aAU: 1_070_497.48102 / KM_PER_AU,
    e: 0.0014572,
    iDeg: 2.21415,
    nodeDeg: 343.17285,
    wDeg: 319.80781,
    m0Deg: 277.04877,
    nDegPerDay: 50.3123498,
  },
  titan: {
    parentId: "saturn",
    aAU: 1_221_934.80091 / KM_PER_AU,
    e: 0.0286007,
    iDeg: 27.71834,
    nodeDeg: 169.23916,
    wDeg: 164.40913,
    m0Deg: 163.43620,
    nDegPerDay: 22.574287,
  },
};

const DEG_TO_RAD = Math.PI / 180;

/** Julian Ephemeris Date from JS Date and centuries past J2000.0 (JD 2451545.0). */
export function julianCenturiesFromJ2000(date: Date = new Date()): number {
  const jd = date.getTime() / 86_400_000 + 2_440_587.5;
  return (jd - 2_451_545.0) / 36_525.0;
}

/** Solve Kepler's equation M = E - e sin(E) via Newton-Raphson. */
function solveEccentricAnomaly(meanAnomalyRad: number, e: number): number {
  let M = meanAnomalyRad % (Math.PI * 2);
  if (M > Math.PI) M -= Math.PI * 2;
  if (M < -Math.PI) M += Math.PI * 2;
  let E = M + e * Math.sin(M);
  for (let iter = 0; iter < 8; iter++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const delta = f / fp;
    E -= delta;
    if (Math.abs(delta) < 1e-11) break;
  }
  return E;
}

/** Evaluate orbital frame heliocentric ecliptic XYZ (AU) at eccentric anomaly E. */
function orbitalPositionEclipticAU(
  a: number,
  e: number,
  iRad: number,
  omegaRad: number,
  nodeRad: number,
  ERad: number
): Vec3 {
  const xOrb = a * (Math.cos(ERad) - e);
  const yOrb = a * Math.sqrt(1 - e * e) * Math.sin(ERad);

  const cosO = Math.cos(omegaRad);
  const sinO = Math.sin(omegaRad);
  const cosN = Math.cos(nodeRad);
  const sinN = Math.sin(nodeRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);

  const xEcl =
    (cosO * cosN - sinO * sinN * cosI) * xOrb +
    (-sinO * cosN - cosO * sinN * cosI) * yOrb;
  const yEcl =
    (cosO * sinN + sinO * cosN * cosI) * xOrb +
    (-sinO * sinN + cosO * cosN * cosI) * yOrb;
  const zEcl = sinO * sinI * xOrb + cosO * sinI * yOrb;

  return [xEcl, yEcl, zEcl];
}

/** Compute true heliocentric position in Galactic Cartesian light-years for a Solar System body. */
export function computeSolarBodyPositionLY(id: string, date: Date = new Date()): Vec3 {
  if (id === "sun") return [0, 0, 0];

  const T = julianCenturiesFromJ2000(date);

  if (id === "moon") {
    const [ex, ey, ez] = computeSolarBodyPositionEclipticAU("earth", T);
    // Low-precision lunar geocentric ecliptic position (Schlyter / Meeus truncated, ~0.2° accuracy)
    const dDays = T * 36_525.0;
    const N = (125.1228 - 0.0529538083 * dDays) * DEG_TO_RAD;
    const i = 5.1454 * DEG_TO_RAD;
    const w = (318.0634 + 0.1643573223 * dDays) * DEG_TO_RAD;
    const aMoonAU = (60.2666 * 6378.137) / KM_PER_AU; // ~0.0025695 AU (~384,400 km)
    const eMoon = 0.0549;
    const M = (115.3654 + 13.0649929509 * dDays) * DEG_TO_RAD;
    const E = solveEccentricAnomaly(M, eMoon);
    const [mx, my, mz] = orbitalPositionEclipticAU(aMoonAU, eMoon, i, w, N, E);
    return eclipticJ2000ToGalacticXYZ(ex + mx, ey + my, ez + mz, LY_PER_AU);
  }

  const satMoon = PLANETARY_MOONS[id];
  if (satMoon) {
    const [px, py, pz] = computeSolarBodyPositionEclipticAU(satMoon.parentId, T);
    const dDays = T * 36_525.0;
    const M = (satMoon.m0Deg + satMoon.nDegPerDay * dDays) * DEG_TO_RAD;
    const E = solveEccentricAnomaly(M, satMoon.e);
    const [ox, oy, oz] = orbitalPositionEclipticAU(
      satMoon.aAU,
      satMoon.e,
      satMoon.iDeg * DEG_TO_RAD,
      satMoon.wDeg * DEG_TO_RAD,
      satMoon.nodeDeg * DEG_TO_RAD,
      E,
    );
    return eclipticJ2000ToGalacticXYZ(px + ox, py + oy, pz + oz, LY_PER_AU);
  }

  const [xEcl, yEcl, zEcl] = computeSolarBodyPositionEclipticAU(id, T);
  return eclipticJ2000ToGalacticXYZ(xEcl, yEcl, zEcl, LY_PER_AU);
}

export function computeSolarBodyPositionEclipticAU(id: string, T: number): Vec3 {
  const spec = SOLAR_SYSTEM_SPECS[id];
  if (!spec?.elements) return [0, 0, 0];
  const el = spec.elements;

  const a = el.a0 + el.aDot * T;
  const e = el.e0 + el.eDot * T;
  const i = (el.i0 + el.iDot * T) * DEG_TO_RAD;
  const L = el.l0 + el.lDot * T;
  const wBar = el.wBar0 + el.wBarDot * T;
  const node = (el.node0 + el.nodeDot * T) * DEG_TO_RAD;
  const omega = (wBar - (el.node0 + el.nodeDot * T)) * DEG_TO_RAD;

  let Mdeg = L - wBar;
  if (spec.outerPerturb) {
    const { b, c, s, f } = spec.outerPerturb;
    Mdeg += b * T * T + c * Math.cos(f * T * DEG_TO_RAD) + s * Math.sin(f * T * DEG_TO_RAD);
  }
  const E = solveEccentricAnomaly(Mdeg * DEG_TO_RAD, e);
  return orbitalPositionEclipticAU(a, e, i, omega, node, E);
}

/** Sample full 3D orbital ellipse in Galactic light-years (or AU if unitScale = AU_PER_LY) for rendering. */
export function sampleOrbitPath(
  id: string,
  segments = 192,
  date: Date = new Date(),
  inAU = false
): Vec3[] {
  const spec = SOLAR_SYSTEM_SPECS[id];
  if (!spec?.elements) return [];
  const T = julianCenturiesFromJ2000(date);
  const el = spec.elements;

  const a = el.a0 + el.aDot * T;
  const e = el.e0 + el.eDot * T;
  const i = (el.i0 + el.iDot * T) * DEG_TO_RAD;
  const node = (el.node0 + el.nodeDot * T) * DEG_TO_RAD;
  const omega = (el.wBar0 + el.wBarDot * T - (el.node0 + el.nodeDot * T)) * DEG_TO_RAD;
  const scale = inAU ? 1 : LY_PER_AU;

  const pts: Vec3[] = [];
  for (let s = 0; s <= segments; s++) {
    const E = (s / segments) * Math.PI * 2;
    const [xe, ye, ze] = orbitalPositionEclipticAU(a, e, i, omega, node, E);
    pts.push(eclipticJ2000ToGalacticXYZ(xe, ye, ze, scale));
  }
  return pts;
}

export function getSolarBodyPositionAU(id: string, date: Date = new Date()): Vec3 {
  const [x, y, z] = computeSolarBodyPositionLY(id, date);
  return [x * AU_PER_LY, y * AU_PER_LY, z * AU_PER_LY];
}
