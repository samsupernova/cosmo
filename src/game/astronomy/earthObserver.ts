// Spherical astronomy helpers for Earth Observer / Planetarium view.
// Converts between ICRS Equatorial (RA, Dec), Local Horizon (Azimuth, Altitude),
// and our unified Galactic Cartesian Three.js frame.

import * as THREE from "three";
import { icrsToGalacticXYZ, type Vec3 } from "./coordinates";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

// Transpose of ESA ICRS->Galactic matrix A_G for inverse Galactic -> ICRS conversion
const AG_00 = -0.0548755604162154;
const AG_01 = -0.873437090234885;
const AG_02 = -0.4838350155487132;
const AG_10 = 0.4941094278755837;
const AG_11 = -0.4448296299600112;
const AG_12 = 0.746982244497219;
const AG_20 = -0.8676661490190047;
const AG_21 = -0.1980763734312015;
const AG_22 = 0.4559837761750669;

export interface ObserverSite {
  id: string;
  label: string;
  latDeg: number;
  lonDeg: number;
}

export const OBSERVER_PRESETS: ObserverSite[] = [
  { id: "new-delhi", label: "New Delhi (28.6° N)", latDeg: 28.6139, lonDeg: 77.209 },
  { id: "atacama", label: "Atacama ALMA (23.0° S)", latDeg: -23.0234, lonDeg: -67.7538 },
  { id: "greenwich", label: "Greenwich (51.5° N)", latDeg: 51.4769, lonDeg: -0.0005 },
  { id: "mauna-kea", label: "Mauna Kea (19.8° N)", latDeg: 19.8207, lonDeg: -155.4681 },
  { id: "equator", label: "Quito Equator (0.0°)", latDeg: 0.0, lonDeg: -78.4678 },
];

export interface ObserverFrame {
  zenith: THREE.Vector3;
  north: THREE.Vector3;
  east: THREE.Vector3;
  lstDeg: number;
}

/** Greenwich Mean Sidereal Time in degrees [0, 360). */
export function computeGmstDeg(date: Date): number {
  const jd = date.getTime() / 86_400_000 + 2_440_587.5;
  const d = jd - 2_451_545.0;
  const t = d / 36_525.0;
  const gmst =
    280.46061837 +
    360.98564736629 * d +
    0.000387933 * t * t -
    (t * t * t) / 38_710_000;
  return ((gmst % 360) + 360) % 360;
}

/** Compute local observer orthonormal basis (North, East, Zenith) in Three.js Galactic space. */
export function computeObserverFrame(
  date: Date,
  latDeg: number,
  lonDeg: number
): ObserverFrame {
  const lstDeg = (((computeGmstDeg(date) + lonDeg) % 360) + 360) % 360;
  const zArr = icrsToGalacticXYZ(lstDeg, latDeg, 1);
  const ncpArr = icrsToGalacticXYZ(0, 90, 1);

  const zenith = new THREE.Vector3(zArr[0], zArr[1], zArr[2]).normalize();
  const ncp = new THREE.Vector3(ncpArr[0], ncpArr[1], ncpArr[2]).normalize();

  // Handle exact pole gracefully
  const east = new THREE.Vector3().crossVectors(ncp, zenith);
  if (east.lengthSq() < 1e-8) {
    const fallbackEq = icrsToGalacticXYZ(lstDeg + 90, 0, 1);
    east.set(fallbackEq[0], fallbackEq[1], fallbackEq[2]);
  }
  east.normalize();
  const north = new THREE.Vector3().crossVectors(zenith, east).normalize();

  return { zenith, north, east, lstDeg };
}

/** Convert local Horizon (Azimuth deg clockwise from N, Altitude deg) -> unit Galactic Three.js vector. */
export function altAzToGalacticDir(
  altDeg: number,
  azDeg: number,
  frame: ObserverFrame
): Vec3 {
  const alt = altDeg * DEG_TO_RAD;
  const az = azDeg * DEG_TO_RAD;
  const cosAlt = Math.cos(alt);
  const sinAlt = Math.sin(alt);
  const cosAz = Math.cos(az);
  const sinAz = Math.sin(az);

  const x =
    cosAlt * (cosAz * frame.north.x + sinAz * frame.east.x) + sinAlt * frame.zenith.x;
  const y =
    cosAlt * (cosAz * frame.north.y + sinAz * frame.east.y) + sinAlt * frame.zenith.y;
  const z =
    cosAlt * (cosAz * frame.north.z + sinAz * frame.east.z) + sinAlt * frame.zenith.z;
  return [x, y, z];
}

/** Convert unit Galactic Three.js look vector -> local Azimuth (0=N..360) and Altitude (-90..+90). */
export function galacticDirToAltAz(
  dir: THREE.Vector3,
  frame: ObserverFrame
): { altDeg: number; azDeg: number } {
  const unit = dir.clone().normalize();
  const altRad = Math.asin(Math.max(-1, Math.min(1, unit.dot(frame.zenith))));
  const eComp = unit.dot(frame.east);
  const nComp = unit.dot(frame.north);
  const azDeg = (((Math.atan2(eComp, nComp) * RAD_TO_DEG) % 360) + 360) % 360;
  return { altDeg: altRad * RAD_TO_DEG, azDeg };
}

/** Convert unit Galactic Three.js vector -> ICRS RA [0,360) and Dec [-90,90] degrees. */
export function galacticDirToRaDec(dir: THREE.Vector3): { raDeg: number; decDeg: number } {
  const unit = dir.clone().normalize();
  const u = unit.x;
  const v = -unit.z;
  const w = unit.y;

  const xEq = AG_00 * u + AG_10 * v + AG_20 * w;
  const yEq = AG_01 * u + AG_11 * v + AG_21 * w;
  const zEq = AG_02 * u + AG_12 * v + AG_22 * w;

  const decDeg = Math.asin(Math.max(-1, Math.min(1, zEq))) * RAD_TO_DEG;
  const raDeg = (((Math.atan2(yEq, xEq) * RAD_TO_DEG) % 360) + 360) % 360;
  return { raDeg, decDeg };
}

export function formatRaHours(raDeg: number): string {
  const totalHours = (((raDeg / 15) % 24) + 24) % 24;
  const h = Math.floor(totalHours);
  const m = Math.floor((totalHours - h) * 60);
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`;
}

export function formatDecDeg(decDeg: number): string {
  const sign = decDeg >= 0 ? "+" : "−";
  const abs = Math.abs(decDeg);
  const d = Math.floor(abs);
  const m = Math.floor((abs - d) * 60);
  return `${sign}${String(d).padStart(2, "0")}° ${String(m).padStart(2, "0")}′`;
}
