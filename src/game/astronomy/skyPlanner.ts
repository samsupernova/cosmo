// Night-Sky Planning Math for /earth Observer View:
//   - Bortle dark-sky scale & naked-eye limiting magnitude (NELM)
//   - Solar depression & Twilight status
//   - Lunar phase angle, illumination %, and phase label from J2000 ephemerides
//   - 24-hour Altitude vs Time visibility curve + Rise/Transit/Set finder
//   - "Tonight's Best" deep-sky and planetary target ranking for any Lat/Lon

import * as THREE from "three";

import { galacticDistanceLY } from "./coordinates";
import {
  computeObserverFrame,
  galacticDirToAltAz,
  type ObserverSite,
} from "./earthObserver";
import { computeSolarBodyPositionLY } from "./solarEphemeris";
import {
  CELESTIAL_OBJECTS,
  getCelestialObject,
  getObjectPositionLY,
  type CelestialObject,
} from "../data/catalog";

export interface BortleLevelSpec {
  level: number;
  label: string;
  nelm: number;
  skyGlowStrength: number;
  milkyWayFactor: number;
  description: string;
}

export const BORTLE_LEVELS: BortleLevelSpec[] = [
  { level: 1, label: "Excellent Dark Sky", nelm: 7.8, skyGlowStrength: 0.04, milkyWayFactor: 1.0, description: "Zodiacal band visible, Milky Way casts shadows" },
  { level: 2, label: "Typical Dark Site", nelm: 7.3, skyGlowStrength: 0.09, milkyWayFactor: 0.92, description: "Detailed summer & winter Milky Way dust lanes" },
  { level: 3, label: "Rural Sky", nelm: 6.8, skyGlowStrength: 0.16, milkyWayFactor: 0.78, description: "Some horizon light domes, Milky Way still textured" },
  { level: 4, label: "Rural / Suburban Transition", nelm: 6.3, skyGlowStrength: 0.28, milkyWayFactor: 0.58, description: "Light domes visible in multiple directions" },
  { level: 5, label: "Suburban Sky", nelm: 5.8, skyGlowStrength: 0.42, milkyWayFactor: 0.36, description: "Milky Way washed out near horizon" },
  { level: 6, label: "Bright Suburban Sky", nelm: 5.3, skyGlowStrength: 0.56, milkyWayFactor: 0.2, description: "Milky Way only faintly visible near zenith" },
  { level: 7, label: "Suburban / Urban Transition", nelm: 4.8, skyGlowStrength: 0.72, milkyWayFactor: 0.08, description: "Bright orange/grayish sky background" },
  { level: 8, label: "City Sky", nelm: 4.3, skyGlowStrength: 0.86, milkyWayFactor: 0.02, description: "Bright constellations visible; faint DSOs washed out" },
  { level: 9, label: "Inner-City Sky", nelm: 3.9, skyGlowStrength: 1.0, milkyWayFactor: 0.0, description: "Only brightest stars, Moon & planets visible" },
];

export function getBortleSpec(level: number): BortleLevelSpec {
  const clamped = Math.max(1, Math.min(9, Math.round(level)));
  return BORTLE_LEVELS[clamped - 1]!;
}

export interface MoonPhaseInfo {
  illuminationPct: number;
  phaseAngleDeg: number;
  ageDays: number;
  phaseName: string;
  isWaxing: boolean;
}

/** Computes real Moon illumination & waxing/waning phase from heliocentric Earth/Moon/Sun vectors. */
export function computeMoonPhaseInfo(date: Date): MoonPhaseInfo {
  const earth = computeSolarBodyPositionLY("earth", date);
  const sun = computeSolarBodyPositionLY("sun", date);
  const moon = computeSolarBodyPositionLY("moon", date);

  // Vectors from Earth -> Sun and Earth -> Moon
  const es = new THREE.Vector3(sun[0] - earth[0], sun[1] - earth[1], sun[2] - earth[2]).normalize();
  const em = new THREE.Vector3(moon[0] - earth[0], moon[1] - earth[1], moon[2] - earth[2]).normalize();

  // Ecliptic/galactic elongation cosine: -1 at Full Moon (opposite Sun), +1 at New Moon (toward Sun)
  const cosElong = Math.max(-1, Math.min(1, es.dot(em)));
  const elongationRad = Math.acos(cosElong);
  const illuminationPct = Math.round(((1 - cosElong) * 0.5) * 100);

  // Determine waxing vs waning via cross product projected on ecliptic North (+Y galactic component is positive dot)
  const cross = new THREE.Vector3().crossVectors(es, em);
  const eclipticUp = new THREE.Vector3(0.184, 0.878, -0.442).normalize();
  const isWaxing = cross.dot(eclipticUp) >= 0;

  const elongDeg = (elongationRad * 180) / Math.PI;
  const phaseAngleDeg = isWaxing ? elongDeg : 360 - elongDeg;
  const ageDays = Math.round(((phaseAngleDeg / 360) * 29.530588) * 10) / 10;

  let phaseName = "Full Moon";
  if (phaseAngleDeg < 18 || phaseAngleDeg >= 342) phaseName = "New Moon";
  else if (phaseAngleDeg < 72) phaseName = "Waxing Crescent";
  else if (phaseAngleDeg < 108) phaseName = "First Quarter";
  else if (phaseAngleDeg < 162) phaseName = "Waxing Gibbous";
  else if (phaseAngleDeg < 198) phaseName = "Full Moon";
  else if (phaseAngleDeg < 252) phaseName = "Waning Gibbous";
  else if (phaseAngleDeg < 288) phaseName = "Last Quarter";
  else phaseName = "Waning Crescent";

  return {
    illuminationPct,
    phaseAngleDeg: Math.round(phaseAngleDeg),
    ageDays,
    phaseName,
    isWaxing,
  };
}

export interface SkyTwilightStatus {
  sunAltDeg: number;
  sunAzDeg: number;
  label: "Daylight" | "Civil Twilight" | "Nautical Twilight" | "Astronomical Twilight" | "Dark Night";
}

export function computeSkyTwilight(date: Date, latDeg: number, lonDeg: number): SkyTwilightStatus {
  const frame = computeObserverFrame(date, latDeg, lonDeg);
  const earth = computeSolarBodyPositionLY("earth", date);
  const sun = computeSolarBodyPositionLY("sun", date);
  const dir = new THREE.Vector3(sun[0] - earth[0], sun[1] - earth[1], sun[2] - earth[2]).normalize();
  const { altDeg, azDeg } = galacticDirToAltAz(dir, frame);

  let label: SkyTwilightStatus["label"] = "Dark Night";
  if (altDeg >= -0.5) label = "Daylight";
  else if (altDeg >= -6) label = "Civil Twilight";
  else if (altDeg >= -12) label = "Nautical Twilight";
  else if (altDeg >= -18) label = "Astronomical Twilight";

  return { sunAltDeg: altDeg, sunAzDeg: azDeg, label };
}

export interface VisibilitySamplePoint {
  hourOffset: number;
  timeLabel: string;
  altDeg: number;
  azDeg: number;
  sunAltDeg: number;
}

export interface ObjectVisibilityCurve {
  object: CelestialObject;
  points: VisibilitySamplePoint[];
  currentAltDeg: number;
  currentAzDeg: number;
  maxAltDeg: number;
  bestTimeLabel: string;
  riseTimeLabel: string;
  setTimeLabel: string;
  tonightScore: number;
}

function formatClockHHMM(date: Date): string {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function interpolateCrossingTime(
  tA: Date,
  altA: number,
  tB: Date,
  altB: number
): string {
  const denom = Math.abs(altB - altA) < 1e-4 ? 1 : altB - altA;
  const frac = Math.max(0, Math.min(1, -altA / denom));
  const crossMs = tA.getTime() + frac * (tB.getTime() - tA.getTime());
  return formatClockHHMM(new Date(crossMs));
}

/** Computes a 24-hour altitude/azimuth curve and rise/set/transit summary for a target. */
export function compute24hVisibilityCurve(
  objectOrId: CelestialObject | string,
  baseDate: Date,
  site: ObserverSite
): ObjectVisibilityCurve | null {
  const obj = typeof objectOrId === "string" ? getCelestialObject(objectOrId) : objectOrId;
  if (!obj || obj.id === "earth" || obj.id === "cosmic-web" || obj.id === "solar-system" || obj.id === "milky-way") {
    return null;
  }

  const points: VisibilitySamplePoint[] = [];
  let maxAltDeg = -90;
  let bestTimeLabel = "Now";
  let riseTimeLabel = "";
  let setTimeLabel = "";
  let bestNightAlt = -90;

  let prevAlt = 0;
  let prevDate = baseDate;
  let allAbove = true;
  let allBelow = true;

  for (let h = 0; h <= 24; h++) {
    const sampleDate = new Date(baseDate.getTime() + h * 3_600_000);
    const frame = computeObserverFrame(sampleDate, site.latDeg, site.lonDeg);
    const earth = computeSolarBodyPositionLY("earth", sampleDate);
    const sun = computeSolarBodyPositionLY("sun", sampleDate);
    const targetPos = getObjectPositionLY(obj, sampleDate);

    const sunDir = new THREE.Vector3(sun[0] - earth[0], sun[1] - earth[1], sun[2] - earth[2]).normalize();
    const { altDeg: sunAltDeg } = galacticDirToAltAz(sunDir, frame);

    const dist = galacticDistanceLY(earth, targetPos);
    const dir =
      dist > 1e-12
        ? new THREE.Vector3(
            (targetPos[0] - earth[0]) / dist,
            (targetPos[1] - earth[1]) / dist,
            (targetPos[2] - earth[2]) / dist
          )
        : new THREE.Vector3(0, 1, 0);
    const { altDeg, azDeg } = galacticDirToAltAz(dir, frame);

    if (altDeg > 0) allBelow = false;
    else allAbove = false;

    if (h > 0) {
      if (prevAlt <= 0 && altDeg > 0 && !riseTimeLabel) {
        riseTimeLabel = interpolateCrossingTime(prevDate, prevAlt, sampleDate, altDeg);
      } else if (prevAlt >= 0 && altDeg < 0 && !setTimeLabel) {
        setTimeLabel = interpolateCrossingTime(prevDate, prevAlt, sampleDate, altDeg);
      }
    }

    const timeLabel = formatClockHHMM(sampleDate);
    if (altDeg > maxAltDeg) {
      maxAltDeg = altDeg;
      bestTimeLabel = timeLabel;
    }
    if (sunAltDeg < -6 && altDeg > bestNightAlt) {
      bestNightAlt = altDeg;
    }

    points.push({
      hourOffset: h,
      timeLabel,
      altDeg: Math.round(altDeg * 10) / 10,
      azDeg: Math.round(azDeg),
      sunAltDeg: Math.round(sunAltDeg * 10) / 10,
    });

    prevAlt = altDeg;
    prevDate = sampleDate;
  }

  if (!riseTimeLabel) {
    riseTimeLabel = allAbove ? "Circumpolar" : allBelow ? "Below horizon" : "Already up";
  }
  if (!setTimeLabel) {
    setTimeLabel = allAbove ? "Never sets" : allBelow ? "Never rises" : "Sets >24h";
  }

  const cur = points[0]!;
  const nightBonus = bestNightAlt > 15 ? 40 : bestNightAlt > 0 ? 18 : 0;
  const heightScore = Math.max(0, Math.min(60, (maxAltDeg / 85) * 60));
  const tonightScore = Math.round(nightBonus + heightScore);

  return {
    object: obj,
    points,
    currentAltDeg: cur.altDeg,
    currentAzDeg: cur.azDeg,
    maxAltDeg: Math.round(maxAltDeg * 10) / 10,
    bestTimeLabel,
    riseTimeLabel,
    setTimeLabel,
    tonightScore,
  };
}

const BRIGHT_NIGHT_STAR_IDS = new Set([
  "sirius",
  "canopus",
  "arcturus",
  "vega",
  "capella",
  "rigel",
  "procyon",
  "betelgeuse",
  "altair",
  "aldebaran",
  "spica",
  "antares",
  "fomalhaut",
  "polaris",
]);

/** Rank notable planets, bright stars, nebulae, and galaxies visible tonight for an observer site. */
export function computeTonightBestTargets(
  baseDate: Date,
  site: ObserverSite,
  limit = 12
): ObjectVisibilityCurve[] {
  const candidates = CELESTIAL_OBJECTS.filter(
    (o) =>
      !o.secret &&
      o.id !== "earth" &&
      o.id !== "sun" &&
      o.id !== "asteroid-belt" &&
      o.id !== "solar-system" &&
      o.id !== "milky-way" &&
      o.id !== "cosmic-web" &&
      (o.kind === "planet" ||
        o.kind === "moon" ||
        o.kind === "nebula" ||
        o.kind === "cluster" ||
        (o.kind === "galaxy" && (o.primaryScale === "local-group" || o.id === "centaurus-a" || o.id === "whirlpool-galaxy" || o.id === "sombrero-galaxy")) ||
        (o.kind === "star" && BRIGHT_NIGHT_STAR_IDS.has(o.id)))
  );

  const ranked: ObjectVisibilityCurve[] = [];
  for (const obj of candidates) {
    const curve = compute24hVisibilityCurve(obj, baseDate, site);
    if (curve && curve.maxAltDeg > 12) {
      ranked.push(curve);
    }
  }

  return ranked
    .sort((a, b) => {
      const aNow = a.currentAltDeg > 10 ? 15 : 0;
      const bNow = b.currentAltDeg > 10 ? 15 : 0;
      return b.tonightScore + bNow - (a.tonightScore + aNow);
    })
    .slice(0, limit);
}
