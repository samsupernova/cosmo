// Live Orbital Satellite & Space Station Pass Tracker for /earth View:
// Propagates bright LEO spacecraft (ISS, Tiangong, Hubble, NOAA-19) in Earth-Centered Inertial (ECI)
// geometry -> topocentric Local Horizon (Azimuth, Altitude, Range km, sunlit state), supports optional
// live ISS telemetry lock via Open-API (api.wheretheiss.at) with clean offline Keplerian propagation,
// and computes upcoming 12-hour visible horizon passes over the observer's coordinates.

import * as THREE from "three";

import { icrsToGalacticXYZ, type Vec3 } from "./coordinates";
import {
  altAzToGalacticDir,
  computeGmstDeg,
  computeObserverFrame,
  type ObserverSite,
} from "./earthObserver";
import { computeSolarBodyPositionLY } from "./solarEphemeris";

const EARTH_RADIUS_KM = 6371.0;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

export interface SatelliteCatalogEntry {
  id: string;
  noradId: number;
  name: string;
  role: string;
  altitudeKm: number;
  inclinationDeg: number;
  raanAtJ2000Deg: number;
  raanPrecessionDegPerDay: number;
  meanMotionRevPerDay: number;
  phaseAtJ2000Deg: number;
  visualMag: number;
  color: string;
}

export const TRACKED_SATELLITES: SatelliteCatalogEntry[] = [
  {
    id: "iss",
    noradId: 25544,
    name: "ISS (Zarya)",
    role: "Crewed Orbital Station",
    altitudeKm: 419,
    inclinationDeg: 51.64,
    raanAtJ2000Deg: 118.4,
    raanPrecessionDegPerDay: -4.98,
    meanMotionRevPerDay: 15.502,
    phaseAtJ2000Deg: 38.0,
    visualMag: -3.4,
    color: "#7fffe0",
  },
  {
    id: "css",
    noradId: 48274,
    name: "Tiangong (CSS)",
    role: "Modular Space Station",
    altitudeKm: 392,
    inclinationDeg: 41.47,
    raanAtJ2000Deg: 245.1,
    raanPrecessionDegPerDay: -5.85,
    meanMotionRevPerDay: 15.61,
    phaseAtJ2000Deg: 142.0,
    visualMag: -1.8,
    color: "#ffd074",
  },
  {
    id: "hst",
    noradId: 20580,
    name: "Hubble Space Telescope",
    role: "Optical/UV Observatory",
    altitudeKm: 528,
    inclinationDeg: 28.47,
    raanAtJ2000Deg: 74.2,
    raanPrecessionDegPerDay: -6.48,
    meanMotionRevPerDay: 15.13,
    phaseAtJ2000Deg: 215.0,
    visualMag: 1.4,
    color: "#80c8ff",
  },
  {
    id: "noaa19",
    noradId: 33591,
    name: "NOAA-19",
    role: "Polar Weather Satellite",
    altitudeKm: 848,
    inclinationDeg: 98.7,
    raanAtJ2000Deg: 192.0,
    raanPrecessionDegPerDay: 0.9856, // sun-synchronous precession
    meanMotionRevPerDay: 14.13,
    phaseAtJ2000Deg: 310.0,
    visualMag: 2.9,
    color: "#d4b5ff",
  },
];

export interface LiveIssFix {
  latitudeDeg: number;
  longitudeDeg: number;
  altitudeKm: number;
  timestampMs: number;
  fetchedLive: boolean;
}

export interface SatelliteHorizonPosition {
  sat: SatelliteCatalogEntry;
  altDeg: number;
  azDeg: number;
  rangeKm: number;
  subLatDeg: number;
  subLonDeg: number;
  sunlit: boolean;
  galacticDir: Vec3;
  aboveHorizon: boolean;
  fetchedLive: boolean;
}

export interface SatellitePassPrediction {
  sat: SatelliteCatalogEntry;
  startTimeLabel: string;
  peakTimeLabel: string;
  maxAltDeg: number;
  riseAzDeg: number;
  setAzDeg: number;
  durationMin: number;
  sunlitPeak: boolean;
  targetGalacticDir: Vec3;
}

/** Attempt lightweight live ISS sub-satellite position fetch cleanly (null on failure/offline). */
export async function fetchLiveIssTelemetry(): Promise<LiveIssFix | null> {
  if (typeof fetch === "undefined") return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch("https://api.wheretheiss.at/v1/satellites/25544", {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      latitude?: number;
      longitude?: number;
      altitude?: number;
      timestamp?: number;
    };
    if (
      typeof json.latitude === "number" &&
      typeof json.longitude === "number" &&
      typeof json.altitude === "number"
    ) {
      return {
        latitudeDeg: json.latitude,
        longitudeDeg: json.longitude,
        altitudeKm: json.altitude,
        timestampMs: (json.timestamp ?? Math.floor(Date.now() / 1000)) * 1000,
        fetchedLive: true,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function eciFromKepler(sat: SatelliteCatalogEntry, date: Date): {
  xKm: number;
  yKm: number;
  zKm: number;
  rKm: number;
} {
  const daysSinceJ2000 = (date.getTime() - J2000_MS) / 86_400_000;
  const raan = (sat.raanAtJ2000Deg + sat.raanPrecessionDegPerDay * daysSinceJ2000) * DEG_TO_RAD;
  const u = (sat.phaseAtJ2000Deg + sat.meanMotionRevPerDay * 360 * daysSinceJ2000) * DEG_TO_RAD;
  const inc = sat.inclinationDeg * DEG_TO_RAD;
  const rKm = EARTH_RADIUS_KM + sat.altitudeKm;

  const cosRaan = Math.cos(raan);
  const sinRaan = Math.sin(raan);
  const cosU = Math.cos(u);
  const sinU = Math.sin(u);
  const cosInc = Math.cos(inc);
  const sinInc = Math.sin(inc);

  const xKm = rKm * (cosRaan * cosU - sinRaan * sinU * cosInc);
  const yKm = rKm * (sinRaan * cosU + cosRaan * sinU * cosInc);
  const zKm = rKm * (sinU * sinInc);
  return { xKm, yKm, zKm, rKm };
}

/** Check whether satellite is outside Earth's cylindrical umbra using Galactic -> ECI alignment. */
function isSatelliteSunlit(satGalDir: Vec3, satRadiusKm: number, date: Date): boolean {
  const earthPos = computeSolarBodyPositionLY("earth", date);
  const sunPos = computeSolarBodyPositionLY("sun", date);
  const sunDir = new THREE.Vector3(
    sunPos[0] - earthPos[0],
    sunPos[1] - earthPos[1],
    sunPos[2] - earthPos[2]
  ).normalize();
  const satVecKm = new THREE.Vector3(
    satGalDir[0] * satRadiusKm,
    satGalDir[1] * satRadiusKm,
    satGalDir[2] * satRadiusKm
  );
  const projOnSun = satVecKm.dot(sunDir);
  if (projOnSun >= 0) return true; // day side
  const perpDistSq = satVecKm.lengthSq() - projOnSun * projOnSun;
  return perpDistSq > EARTH_RADIUS_KM * EARTH_RADIUS_KM;
}

/** Propagate any tracked satellite into topocentric Horizon Alt/Az for the observer site & sky time. */
export function computeSatelliteHorizonPosition(
  sat: SatelliteCatalogEntry,
  date: Date,
  site: ObserverSite,
  liveIssFix: LiveIssFix | null = null
): SatelliteHorizonPosition {
  const frame = computeObserverFrame(date, site.latDeg, site.lonDeg);
  const gmstDeg = computeGmstDeg(date);

  let satGeocentricEci: { xKm: number; yKm: number; zKm: number; rKm: number };
  let fetchedLive = false;

  // Apply live telemetry fix if looking near real-time (< 90s drift from live timestamp)
  if (
    sat.id === "iss" &&
    liveIssFix &&
    Math.abs(date.getTime() - liveIssFix.timestampMs) < 90_000
  ) {
    fetchedLive = true;
    const rKm = EARTH_RADIUS_KM + liveIssFix.altitudeKm;
    const lat = liveIssFix.latitudeDeg * DEG_TO_RAD;
    const raSatDeg = liveIssFix.longitudeDeg + gmstDeg;
    const lonEci = raSatDeg * DEG_TO_RAD;
    satGeocentricEci = {
      xKm: rKm * Math.cos(lat) * Math.cos(lonEci),
      yKm: rKm * Math.cos(lat) * Math.sin(lonEci),
      zKm: rKm * Math.sin(lat),
      rKm,
    };
  } else {
    satGeocentricEci = eciFromKepler(sat, date);
  }

  // Sub-satellite lat/lon
  const raDeg = ((Math.atan2(satGeocentricEci.yKm, satGeocentricEci.xKm) * RAD_TO_DEG) + 360) % 360;
  const decDeg = Math.asin(Math.max(-1, Math.min(1, satGeocentricEci.zKm / satGeocentricEci.rKm))) * RAD_TO_DEG;
  let subLonDeg = ((raDeg - gmstDeg + 180) % 360) - 180;
  if (subLonDeg < -180) subLonDeg += 360;

  // Observer geocentric position in ECI (Earth radius along LST/lat)
  const lst = frame.lstDeg * DEG_TO_RAD;
  const obsLat = site.latDeg * DEG_TO_RAD;
  const obsX = EARTH_RADIUS_KM * Math.cos(obsLat) * Math.cos(lst);
  const obsY = EARTH_RADIUS_KM * Math.cos(obsLat) * Math.sin(lst);
  const obsZ = EARTH_RADIUS_KM * Math.sin(obsLat);

  const dxKm = satGeocentricEci.xKm - obsX;
  const dyKm = satGeocentricEci.yKm - obsY;
  const dzKm = satGeocentricEci.zKm - obsZ;
  const rangeKm = Math.max(1, Math.hypot(dxKm, dyKm, dzKm));

  // Topocentric RA/Dec direction -> Galactic frame
  const topoRaDeg = ((Math.atan2(dyKm, dxKm) * RAD_TO_DEG) + 360) % 360;
  const topoDecDeg = Math.asin(Math.max(-1, Math.min(1, dzKm / rangeKm))) * RAD_TO_DEG;
  const galDir = icrsToGalacticXYZ(topoRaDeg, topoDecDeg, 1);

  const galVec = new THREE.Vector3(galDir[0], galDir[1], galDir[2]).normalize();
  const altDeg = Math.asin(Math.max(-1, Math.min(1, galVec.dot(frame.zenith)))) * RAD_TO_DEG;
  const eComp = galVec.dot(frame.east);
  const nComp = galVec.dot(frame.north);
  const azDeg = (((Math.atan2(eComp, nComp) * RAD_TO_DEG) % 360) + 360) % 360;

  // Compute satellite sunlit status using geocentric galactic vector
  const geoGal = icrsToGalacticXYZ(raDeg, decDeg, 1);
  const sunlit = isSatelliteSunlit(geoGal, satGeocentricEci.rKm, date);

  return {
    sat,
    altDeg: Math.round(altDeg * 10) / 10,
    azDeg: Math.round(azDeg),
    rangeKm: Math.round(rangeKm),
    subLatDeg: Math.round(decDeg * 10) / 10,
    subLonDeg: Math.round(subLonDeg * 10) / 10,
    sunlit,
    galacticDir: altAzToGalacticDir(altDeg, azDeg, frame),
    aboveHorizon: altDeg > 0,
    fetchedLive,
  };
}

/** Sample +/-6 minutes of orbital sky trajectory arc across the celestial sphere for rendering. */
export function sampleSatelliteSkyTrail(
  sat: SatelliteCatalogEntry,
  date: Date,
  site: ObserverSite,
  radius: number,
  liveIssFix: LiveIssFix | null = null
): Float32Array {
  const steps = 28;
  const arr = new Float32Array((steps + 1) * 3);
  for (let i = 0; i <= steps; i++) {
    const dtMin = -4 + (i / steps) * 10; // -4m behind .. +6m ahead
    const t = new Date(date.getTime() + dtMin * 60_000);
    const pos = computeSatelliteHorizonPosition(sat, t, site, liveIssFix);
    arr[i * 3] = pos.galacticDir[0] * radius;
    arr[i * 3 + 1] = pos.galacticDir[1] * radius;
    arr[i * 3 + 2] = pos.galacticDir[2] * radius;
  }
  return arr;
}

function fmtHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Predict upcoming horizon passes over the next `hours` from `startDate`. */
export function predictUpcomingSatellitePasses(
  startDate: Date,
  site: ObserverSite,
  hours = 12,
  liveIssFix: LiveIssFix | null = null
): SatellitePassPrediction[] {
  const passes: SatellitePassPrediction[] = [];
  const totalMinutes = hours * 60;

  for (const sat of TRACKED_SATELLITES) {
    let inPass = false;
    let startMin = 0;
    let riseAz = 0;
    let peakAlt = 0;
    let peakMin = 0;
    let peakSunlit = false;
    let peakDir: Vec3 = [0, 1, 0];

    for (let m = 0; m <= totalMinutes; m++) {
      const t = new Date(startDate.getTime() + m * 60_000);
      const p = computeSatelliteHorizonPosition(sat, t, site, liveIssFix);
      if (p.altDeg >= 5) {
        if (!inPass) {
          inPass = true;
          startMin = m;
          riseAz = p.azDeg;
          peakAlt = p.altDeg;
          peakMin = m;
          peakSunlit = p.sunlit;
          peakDir = p.galacticDir;
        } else if (p.altDeg > peakAlt) {
          peakAlt = p.altDeg;
          peakMin = m;
          peakSunlit = p.sunlit;
          peakDir = p.galacticDir;
        }
      } else if (inPass) {
        inPass = false;
        const durationMin = Math.max(1, m - startMin);
        if (peakAlt >= 12) {
          passes.push({
            sat,
            startTimeLabel: fmtHHMM(new Date(startDate.getTime() + startMin * 60_000)),
            peakTimeLabel: fmtHHMM(new Date(startDate.getTime() + peakMin * 60_000)),
            maxAltDeg: Math.round(peakAlt),
            riseAzDeg: riseAz,
            setAzDeg: p.azDeg,
            durationMin,
            sunlitPeak: peakSunlit,
            targetGalacticDir: peakDir,
          });
        }
      }
    }
  }

  return passes
    .sort((a, b) => (a.sunlitPeak === b.sunlitPeak ? b.maxAltDeg - a.maxAltDeg : a.sunlitPeak ? -1 : 1))
    .slice(0, 8);
}
