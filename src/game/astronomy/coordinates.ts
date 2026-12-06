// Exact IAU / ESA astronomical constants and 64-bit coordinate transformations.
// Unified coordinate frame: Heliocentric Galactic Cartesian (Three.js right-handed Y-up)
//   +X : Galactic Center (l = 0°, b = 0°)
//   +Y : North Galactic Pole (b = +90°)
//   -Z : Galactic Rotation Direction (l = 90°, b = 0°)
// Origin [0, 0, 0] is the Solar System Barycenter / Sun.
// Base unit is light-years (ly), computed in IEEE-754 Float64 before floating-origin shift.

export const AU_IN_METERS = 149_597_870_700;
export const KM_PER_AU = 149_597_870.7;
export const SPEED_OF_LIGHT_KM_S = 299_792.458;
export const JULIAN_YEAR_SECONDS = 31_557_600;
export const LY_IN_METERS = SPEED_OF_LIGHT_KM_S * 1000 * JULIAN_YEAR_SECONDS; // 9.4607304725808e15 m
export const AU_PER_LY = LY_IN_METERS / AU_IN_METERS; // ~63,241.077084 AU/ly
export const LY_PER_AU = AU_IN_METERS / LY_IN_METERS; // ~1.58125074e-5 ly/AU
export const PARSEC_IN_AU = 648_000 / Math.PI; // ~206,264.806247 AU/pc
export const LY_PER_PC = PARSEC_IN_AU * LY_PER_AU; // ~3.261563777 ly/pc
export const LY_PER_KPC = LY_PER_PC * 1_000;
export const LY_PER_MPC = LY_PER_PC * 1_000_000;
export const LY_PER_GPC = LY_PER_PC * 1_000_000_000;

export const SUN_GALACTIC_CENTER_DISTANCE_LY = 26_673; // GRAVITY Collaboration (2019): 8.178 kpc
export const OBSERVABLE_UNIVERSE_RADIUS_LY = 46_500_000_000; // 46.5 Gly comoving radius (~93 Gly diameter)

const DEG_TO_RAD = Math.PI / 180;

// J2000 Mean Obliquity of the Ecliptic (IAU 2006 / 2000B)
const OBLIQUITY_J2000_RAD = 23.43929111 * DEG_TO_RAD;
const COS_EPS = Math.cos(OBLIQUITY_J2000_RAD);
const SIN_EPS = Math.sin(OBLIQUITY_J2000_RAD);

// ESA Hipparcos / Gaia DR3 ICRS-to-Galactic orthogonal rotation matrix A_G
// Maps unit ICRS [x_eq, y_eq, z_eq] -> Galactic [U (l=0,b=0), V (l=90,b=0), W (b=90)]
const AG_00 = -0.0548755604162154;
const AG_01 = -0.873437090234885;
const AG_02 = -0.4838350155487132;
const AG_10 = 0.4941094278755837;
const AG_11 = -0.4448296299600112;
const AG_12 = 0.746982244497219;
const AG_20 = -0.8676661490190047;
const AG_21 = -0.1980763734312015;
const AG_22 = 0.4559837761750669;

export type Vec3 = [number, number, number];

/** Convert ICRS equatorial coordinates (RA deg, Dec deg, distance in ly) to Three.js Galactic XYZ (ly). */
export function icrsToGalacticXYZ(raDeg: number, decDeg: number, distanceLY: number): Vec3 {
  const ra = raDeg * DEG_TO_RAD;
  const dec = decDeg * DEG_TO_RAD;
  const cosDec = Math.cos(dec);
  const xEq = cosDec * Math.cos(ra);
  const yEq = cosDec * Math.sin(ra);
  const zEq = Math.sin(dec);

  const u = AG_00 * xEq + AG_01 * yEq + AG_02 * zEq;
  const v = AG_10 * xEq + AG_11 * yEq + AG_12 * zEq;
  const w = AG_20 * xEq + AG_21 * yEq + AG_22 * zEq;

  return [u * distanceLY, w * distanceLY, -v * distanceLY];
}

/** Convert Galactic longitude/latitude (l deg, b deg, distance in ly) to Three.js Galactic XYZ (ly). */
export function galacticLBToXYZ(lDeg: number, bDeg: number, distanceLY: number): Vec3 {
  const l = lDeg * DEG_TO_RAD;
  const b = bDeg * DEG_TO_RAD;
  const cosB = Math.cos(b);
  const u = cosB * Math.cos(l);
  const v = cosB * Math.sin(l);
  const w = Math.sin(b);
  return [u * distanceLY, w * distanceLY, -v * distanceLY];
}

/** Convert J2000 Heliocentric Ecliptic XYZ (any unit, scaled by unitToLY) to Three.js Galactic XYZ (ly). */
export function eclipticJ2000ToGalacticXYZ(xEcl: number, yEcl: number, zEcl: number, unitToLY = 1): Vec3 {
  // Ecliptic J2000 -> ICRS Equatorial J2000 (rotation around +X by +epsilon)
  const xEq = xEcl;
  const yEq = yEcl * COS_EPS - zEcl * SIN_EPS;
  const zEq = yEcl * SIN_EPS + zEcl * COS_EPS;

  const u = AG_00 * xEq + AG_01 * yEq + AG_02 * zEq;
  const v = AG_10 * xEq + AG_11 * yEq + AG_12 * zEq;
  const w = AG_20 * xEq + AG_21 * yEq + AG_22 * zEq;

  return [u * unitToLY, w * unitToLY, -v * unitToLY];
}

/** Unit vector of J2000 Ecliptic North Pole in Three.js Galactic coordinates (~60.2° tilt to Galactic North). */
export const ECLIPTIC_NORTH_IN_GALACTIC: Vec3 = (() => {
  const [x, y, z] = eclipticJ2000ToGalacticXYZ(0, 0, 1, 1);
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
})();

export const GALACTIC_NORTH: Vec3 = [0, 1, 0];

/** Convert parallax in milliarcseconds (mas) to distance in light-years. */
export function parallaxMasToLY(parallaxMas: number): number {
  if (parallaxMas <= 0) return 0;
  return (1000 / parallaxMas) * LY_PER_PC;
}

// Planck 2018 flat Lambda-CDM cosmological parameters
const H0_KM_S_MPC = 67.4;
const OMEGA_M = 0.315;
const OMEGA_LAMBDA = 0.685;
const HUBBLE_DISTANCE_MPC = SPEED_OF_LIGHT_KM_S / H0_KM_S_MPC; // ~4447.96 Mpc

/**
 * Compute comoving radial distance in Mpc from cosmological redshift z
 * using 24-step Simpson integration (Planck 2018 flat Lambda-CDM).
 */
export function redshiftToComovingMpc(z: number): number {
  if (z <= 0) return 0;
  const n = 24; // must be even
  const h = z / n;
  const invE = (zp: number) => 1 / Math.sqrt(OMEGA_M * (1 + zp) ** 3 + OMEGA_LAMBDA);
  let sum = invE(0) + invE(z);
  for (let i = 1; i < n; i++) {
    sum += (i % 2 === 0 ? 2 : 4) * invE(i * h);
  }
  return HUBBLE_DISTANCE_MPC * (h / 3) * sum;
}

export function redshiftToComovingLY(z: number): number {
  return redshiftToComovingMpc(z) * LY_PER_MPC;
}

/** Convert luminosity distance d_L (Mpc) and redshift z to comoving spatial distance (ly). */
export function luminosityDistanceMpcToComovingLY(dLMpc: number, z: number | null): number {
  if (dLMpc <= 0) return 0;
  if (z != null && z > 0.004) {
    return (dLMpc / (1 + z)) * LY_PER_MPC;
  }
  return dLMpc * LY_PER_MPC;
}

/** Approximate stellar effective temperature (K) from Johnson B-V color index (Ballesteros 2012). */
export function bvToTeff(bv: number): number {
  const clamped = Math.max(-0.35, Math.min(2.2, bv));
  return 4600 * (1 / (0.92 * clamped + 1.7) + 1 / (0.92 * clamped + 0.62));
}

/** Approximate stellar effective temperature (K) from Gaia DR3 BP-RP color index. */
export function bpRpToTeff(bpRp: number): number {
  // Empirical mapping from Gaia DR3 main-sequence BP-RP (-0.4 -> ~25000K, 0.82 -> ~5778K, 3.0 -> ~3000K)
  const bv = (bpRp - 0.12) * 0.78;
  return bvToTeff(bv);
}

/** Convert effective temperature (K) to sRGB hex color (Tanner Helland / Planckian approximation). */
export function teffToRGB(kelvin: number): [number, number, number] {
  const temp = Math.max(1500, Math.min(40000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    b = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    b = 255;
  }

  return [
    Math.max(0, Math.min(1, r / 255)),
    Math.max(0, Math.min(1, g / 255)),
    Math.max(0, Math.min(1, b / 255)),
  ];
}

export function formatDistanceLY(ly: number): string {
  if (!Number.isFinite(ly) || ly < 0) return "—";
  if (ly < 1e-6) {
    const km = ly * (LY_IN_METERS / 1000);
    return km < 1e5 ? `${Math.round(km).toLocaleString()} km` : `${(km / 1e6).toFixed(2)} million km`;
  }
  if (ly < 0.01) {
    const au = ly * AU_PER_LY;
    if (au < 0.01) {
      const km = au * KM_PER_AU;
      return `${Math.round(km).toLocaleString()} km`;
    }
    return `${au < 10 ? au.toFixed(2) : au.toFixed(1)} AU`;
  }
  if (ly < 1_000) return `${ly < 10 ? ly.toFixed(2) : ly.toFixed(1)} ly`;
  if (ly < 1_000_000) return `${(ly / 1_000).toFixed(1)} kly`;
  if (ly < 1_000_000_000) return `${(ly / 1_000_000).toFixed(2)} Mly`;
  return `${(ly / 1_000_000_000).toFixed(2)} Gly`;
}

export function galacticDistanceLY(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function formatLightTravelTime(ly: number): string {
  if (!Number.isFinite(ly) || ly < 0) return "—";
  if (ly === 0) return "0 s";
  const totalSec = ly * JULIAN_YEAR_SECONDS;
  if (totalSec < 60) return `${totalSec < 10 ? totalSec.toFixed(2) : totalSec.toFixed(1)} light-s`;
  const totalMin = totalSec / 60;
  if (totalMin < 60) return `${totalMin < 10 ? totalMin.toFixed(2) : totalMin.toFixed(1)} light-min`;
  const totalHr = totalMin / 60;
  if (totalHr < 24) return `${totalHr.toFixed(1)} light-hr`;
  const totalDays = totalHr / 24;
  if (totalDays < 180) return `${totalDays.toFixed(1)} light-days`;
  if (ly < 1_000) return `${ly < 10 ? ly.toFixed(2) : ly.toFixed(1)} yr`;
  if (ly < 1_000_000) return `${(ly / 1_000).toFixed(1)} kyr`;
  if (ly < 1_000_000_000) return `${(ly / 1_000_000).toFixed(2)} Myr`;
  return `${(ly / 1_000_000_000).toFixed(2)} Gyr`;
}
