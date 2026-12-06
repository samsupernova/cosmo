// Continuous 64-bit floating-origin cosmic camera controller.
// Operates seamlessly across 17+ orders of magnitude:
//   1e-9 ly (~9,500 km, Earth closeup) -> 1e-4 ly (Solar System) -> 1e5 ly (Milky Way) -> 1e11 ly (Observable Universe)
// Stores camera focus target and view distance in Float64 (JS number) and transforms the scene
// relative to the camera each frame so WebGL Float32 always sees values around ~10 units.

import * as THREE from "three";
import { ECLIPTIC_NORTH_IN_GALACTIC, GALACTIC_NORTH, type Vec3 } from "../astronomy/coordinates";

export const MIN_VIEW_DISTANCE_LY = 2e-9; // ~19,000 km (close-up on Earth/Moon/planets)
export const MAX_VIEW_DISTANCE_LY = 9.5e10; // 95 billion light-years (full Observable Universe)
export const WORLD_TARGET_DISTANCE = 10; // Target sits 10 WebGL units in front of camera

export interface CosmicCameraState {
  /** 64-bit Galactic Cartesian target position in light-years */
  targetLY: Vec3;
  /** Current radial distance from camera to targetLY in light-years */
  distanceLY: number;
  /** Camera position in 64-bit Galactic Cartesian light-years */
  cameraPosLY: Vec3;
  /** Scaling factor: worldUnits = ly * worldScale */
  worldScale: number;
  /** Orbit orientation */
  yaw: number;
  pitch: number;
  /** Current blended local-up vector (Ecliptic North -> Galactic North) */
  upVec: THREE.Vector3;
  /** True when standing on Earth looking outward at the night sky */
  earthView: boolean;
  /** Current camera vertical field of view (degrees) */
  fovDeg: number;
}

export interface CameraFlyToGoal {
  startTargetLY: Vec3;
  endTargetLY: Vec3;
  startLogDist: number;
  endLogDist: number;
  peakLogDist: number;
  startTimeSec: number;
  durationSec: number;
  endYaw?: number;
  endPitch?: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Blend smoothly from Ecliptic North (Solar System) to Galactic North (Milky Way & beyond). */
export function computeBlendedUp(distanceLY: number, out: THREE.Vector3): THREE.Vector3 {
  const logD = Math.log10(Math.max(1e-12, distanceLY));
  // Blend between 0.005 ly (~316 AU, logD = -2.3) and 2.5 ly (logD = 0.4)
  const w = smoothstep(-2.3, 0.4, logD);
  out
    .set(
      ECLIPTIC_NORTH_IN_GALACTIC[0] * (1 - w) + GALACTIC_NORTH[0] * w,
      ECLIPTIC_NORTH_IN_GALACTIC[1] * (1 - w) + GALACTIC_NORTH[1] * w,
      ECLIPTIC_NORTH_IN_GALACTIC[2] * (1 - w) + GALACTIC_NORTH[2] * w
    )
    .normalize();
  return out;
}

/** Compute an orthonormal basis (right, up, forward-away) around localUp and (yaw, pitch). */
export function computeOrbitOffsetUnit(yaw: number, pitch: number, localUp: THREE.Vector3): Vec3 {
  // Reference horizontal vector orthogonal to localUp
  const ref: THREE.Vector3 =
    Math.abs(localUp.y) < 0.95 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
  const basisX = new THREE.Vector3().crossVectors(ref, localUp).normalize();
  const basisZ = new THREE.Vector3().crossVectors(localUp, basisX).normalize();

  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const ox = basisX.x * (cosP * sinY) + basisZ.x * (cosP * cosY) + localUp.x * sinP;
  const oy = basisX.y * (cosP * sinY) + basisZ.y * (cosP * cosY) + localUp.y * sinP;
  const oz = basisX.z * (cosP * sinY) + basisZ.z * (cosP * cosY) + localUp.z * sinP;
  return [ox, oy, oz];
}

export function createFlyToGoal(
  fromTarget: Vec3,
  fromDistLY: number,
  toTarget: Vec3,
  toDistLY: number,
  nowSec: number
): CameraFlyToGoal {
  const startLogDist = Math.log10(clamp(fromDistLY, MIN_VIEW_DISTANCE_LY, MAX_VIEW_DISTANCE_LY));
  const endLogDist = Math.log10(clamp(toDistLY, MIN_VIEW_DISTANCE_LY, MAX_VIEW_DISTANCE_LY));
  const dx = toTarget[0] - fromTarget[0];
  const dy = toTarget[1] - fromTarget[1];
  const dz = toTarget[2] - fromTarget[2];
  const sep = Math.hypot(dx, dy, dz);

  // Arc up smoothly when hopping across distant cosmic landmarks
  const sepLog = sep > 0 ? Math.log10(sep * 0.75) : -Infinity;
  const peakLogDist = Math.max(startLogDist, endLogDist, sepLog);

  const logDelta = Math.abs(endLogDist - startLogDist) + Math.max(0, peakLogDist - Math.max(startLogDist, endLogDist));
  const durationSec = clamp(0.85 + logDelta * 0.16, 0.9, 2.4);

  return {
    startTargetLY: [...fromTarget],
    endTargetLY: [...toTarget],
    startLogDist,
    endLogDist,
    peakLogDist,
    startTimeSec: nowSec,
    durationSec,
  };
}

/** Evaluate eased fly-to trajectory at time nowSec. Returns true when complete. */
export function evaluateFlyTo(
  goal: CameraFlyToGoal,
  nowSec: number,
  outTarget: Vec3
): { distanceLY: number; done: boolean } {
  const rawT = clamp((nowSec - goal.startTimeSec) / goal.durationSec, 0, 1);
  // Quintic smoothstep
  const t = rawT * rawT * rawT * (rawT * (rawT * 6 - 15) + 10);

  outTarget[0] = goal.startTargetLY[0] + (goal.endTargetLY[0] - goal.startTargetLY[0]) * t;
  outTarget[1] = goal.startTargetLY[1] + (goal.endTargetLY[1] - goal.startTargetLY[1]) * t;
  outTarget[2] = goal.startTargetLY[2] + (goal.endTargetLY[2] - goal.startTargetLY[2]) * t;

  // Quadratic Bezier in log10(distance) using peakLogDist as midpoint pull-back
  const oneMinusT = 1 - t;
  const controlLog = goal.peakLogDist * 2 - 0.5 * (goal.startLogDist + goal.endLogDist);
  const clampedControl = clamp(
    Math.max(goal.startLogDist, goal.endLogDist, controlLog),
    Math.min(goal.startLogDist, goal.endLogDist),
    Math.log10(MAX_VIEW_DISTANCE_LY)
  );
  const logDist =
    oneMinusT * oneMinusT * goal.startLogDist +
    2 * oneMinusT * t * clampedControl +
    t * t * goal.endLogDist;

  return {
    distanceLY: clamp(Math.pow(10, logDist), MIN_VIEW_DISTANCE_LY, MAX_VIEW_DISTANCE_LY),
    done: rawT >= 1,
  };
}
