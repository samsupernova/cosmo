// Unified Continuous 3D Universe Scene + Earth Observer Sky View:
// Connects Solar System -> Solar Neighborhood -> Milky Way -> Local Group -> Laniakea -> Observable Universe
// in one shared 64-bit Heliocentric Galactic coordinate frame with floating-origin rendering and strict LOD,
// plus an interactive Earth-surface Alt/Az night sky planetarium view.

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

import { PageLoader } from "./ui/PageLoader";

import {
  LY_PER_AU,
  OBSERVABLE_UNIVERSE_RADIUS_LY,
  type Vec3,
} from "./astronomy/coordinates";
import {
  altAzToGalacticDir,
  computeObserverFrame,
  galacticDirToAltAz,
  galacticDirToRaDec,
} from "./astronomy/earthObserver";
import { computeSolarBodyPositionLY, SOLAR_SYSTEM_SPECS } from "./astronomy/solarEphemeris";
import {
  CELESTIAL_OBJECTS,
  MAP_SCALES,
  getObjectPositionLY,
  scaleFromViewDistance,
  type ScaleId,
} from "./data/catalog";
import { pickCosmicObjectFromRay, registerLiveCosmicPickData } from "./data/dynamicCatalog";
import type { GaiaStarTuple, GalaxyTuple } from "./data/esaBundleData";
import type { CosmicPalette } from "./useCosmicPalette";
import {
  MAX_VIEW_DISTANCE_LY,
  MIN_VIEW_DISTANCE_LY,
  WORLD_TARGET_DISTANCE,
  computeBlendedUp,
  computeOrbitOffsetUnit,
  createFlyToGoal,
  evaluateFlyTo,
  type CameraFlyToGoal,
  type CosmicCameraState,
} from "./scene/cosmicCamera";
import { SolarSystemLayer } from "./scene/SolarSystemLayer";
import { MilkyWayLayer } from "./scene/MilkyWayLayer";
import { ExtragalacticLayer } from "./scene/ExtragalacticLayer";
import { LandmarkMarkers } from "./scene/LandmarkMarkers";
import { EarthSkyLayer, type EarthViewOptions } from "./scene/EarthSkyLayer";
import type { SpectrumBand } from "./scene/cosmicShaders";

export interface FlyToRequest {
  targetLY: Vec3;
  distanceLY: number;
  nonce: number;
}

export interface EarthLookRequest {
  targetLY?: Vec3;
  azDeg?: number;
  altDeg?: number;
  fovDeg?: number;
  nonce: number;
}

export interface ZoomCommand {
  /** -1 = zoom out, +1 = zoom in, 0 = reset */
  direction: -1 | 0 | 1;
  nonce: number;
}

export interface DistanceCommand {
  distanceLY: number;
  nonce: number;
}

export interface EarthSkyTelemetry {
  azDeg: number;
  altDeg: number;
  raDeg: number;
  decDeg: number;
  fovDeg: number;
}

export interface CosmicTelemetry {
  distanceLY: number;
  scale: ScaleId;
  lodDescription: string;
  simTimeMs: number;
  earthSky?: EarthSkyTelemetry;
}

function describeLodLayer(distanceLY: number, earthView: boolean): string {
  if (earthView) return "Earth Sky View · 88 Constellations & ESA Hipparcos";
  if (distanceLY < 0.00008) return "Planetary & Lunar Close-Up";
  if (distanceLY < 0.002) return "Inner & Outer Solar System";
  if (distanceLY < 0.08) return "Kuiper Belt & Heliopause";
  if (distanceLY < 150) return "Solar Neighborhood · ESA Gaia DR3";
  if (distanceLY < 220_000) return "Milky Way · Hipparcos & Gaia Disk";
  if (distanceLY < 18_000_000) return "Local Group Galaxies";
  if (distanceLY < 1_200_000_000) return "Laniakea · GLADE+ & Virgo Flow";
  if (distanceLY < 12_000_000_000) return "Cosmic Web · ESA Planck PSZ2";
  return "Observable Universe · 93 Gly Horizon";
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function shortestAngleDiffDeg(target: number, current: number): number {
  let diff = ((target - current + 180) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

function CosmicCameraRig({
  cameraRef,
  simTimeMsRef,
  simSpeedDaysPerSec,
  timeResetNonce,
  selectedId,
  autoOrbit,
  flyRequest,
  earthLookRequest,
  zoomCommand,
  distanceCommand,
  earthViewOptions,
  onTelemetry,
}: {
  cameraRef: React.MutableRefObject<CosmicCameraState>;
  simTimeMsRef: React.MutableRefObject<number>;
  simSpeedDaysPerSec: number;
  timeResetNonce: number;
  selectedId: string | null;
  autoOrbit: boolean;
  flyRequest: FlyToRequest | null;
  earthLookRequest: EarthLookRequest | null;
  zoomCommand: ZoomCommand | null;
  distanceCommand: DistanceCommand | null;
  earthViewOptions: EarthViewOptions;
  onTelemetry: (telemetry: CosmicTelemetry) => void;
}) {
  const { camera, gl } = useThree();

  const desiredTargetRef = useRef<Vec3>([...cameraRef.current.targetLY]);
  const desiredLogDistRef = useRef<number>(Math.log10(cameraRef.current.distanceLY));
  const desiredYawRef = useRef<number>(cameraRef.current.yaw);
  const desiredPitchRef = useRef<number>(cameraRef.current.pitch);
  const draggingRef = useRef(false);
  const userPannedRef = useRef(false);

  // Earth View Alt/Az + Telescope FOV state
  const earthAzRef = useRef<number>(180);
  const desiredEarthAzRef = useRef<number>(180);
  const earthAltRef = useRef<number>(34);
  const desiredEarthAltRef = useRef<number>(34);
  const desiredFovRef = useRef<number>(58);
  const appliedFovRef = useRef<number>(44);

  const flyGoalRef = useRef<CameraFlyToGoal | null>(null);
  const lastFlyNonceRef = useRef<number>(-1);
  const lastEarthLookNonceRef = useRef<number>(-1);
  const lastZoomNonceRef = useRef<number>(-1);
  const lastDistNonceRef = useRef<number>(-1);
  const lastTimeResetNonceRef = useRef<number>(-1);
  const clockSecRef = useRef<number>(0);
  const lastTelemetryTimeRef = useRef<number>(0);
  const lastReportedScaleRef = useRef<ScaleId>(scaleFromViewDistance(cameraRef.current.distanceLY));
  const lastReportedLogDistRef = useRef<number>(Math.log10(cameraRef.current.distanceLY));
  const lastReportedEarthModeRef = useRef<boolean>(earthViewOptions.enabled);

  const earthOptsRef = useRef<EarthViewOptions>(earthViewOptions);
  earthOptsRef.current = earthViewOptions;
  const simSpeedRef = useRef(simSpeedDaysPerSec);
  simSpeedRef.current = simSpeedDaysPerSec;
  const autoOrbitRef = useRef(autoOrbit);
  autoOrbitRef.current = autoOrbit;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  useEffect(() => {
    userPannedRef.current = false;
  }, [selectedId]);

  useEffect(() => {
    if (timeResetNonce === lastTimeResetNonceRef.current) return;
    lastTimeResetNonceRef.current = timeResetNonce;
    simTimeMsRef.current = Date.now();
  }, [timeResetNonce, simTimeMsRef]);

  // Trigger smooth 3D fly-to transition
  useEffect(() => {
    if (!flyRequest || flyRequest.nonce === lastFlyNonceRef.current) return;
    lastFlyNonceRef.current = flyRequest.nonce;
    userPannedRef.current = false;
    flyGoalRef.current = createFlyToGoal(
      cameraRef.current.targetLY,
      cameraRef.current.distanceLY,
      flyRequest.targetLY,
      flyRequest.distanceLY,
      clockSecRef.current
    );
  }, [flyRequest, cameraRef]);

  // Smoothly pan Earth sky camera onto a selected object's real RA/Dec or Cardinal Az/Alt
  useEffect(() => {
    if (!earthLookRequest || earthLookRequest.nonce === lastEarthLookNonceRef.current) return;
    lastEarthLookNonceRef.current = earthLookRequest.nonce;
    if (earthLookRequest.azDeg != null) {
      desiredEarthAzRef.current =
        earthAzRef.current + shortestAngleDiffDeg(earthLookRequest.azDeg, earthAzRef.current);
      if (earthLookRequest.altDeg != null) {
        desiredEarthAltRef.current = clamp(earthLookRequest.altDeg, -85, 88);
      }
      if (earthLookRequest.fovDeg != null) {
        desiredFovRef.current = clamp(earthLookRequest.fovDeg, 4, 78);
      }
      return;
    }
    if (!earthLookRequest.targetLY) return;
    const opts = earthOptsRef.current;
    const earthPos = computeSolarBodyPositionLY("earth", opts.skyDate);
    const dir = new THREE.Vector3(
      earthLookRequest.targetLY[0] - earthPos[0],
      earthLookRequest.targetLY[1] - earthPos[1],
      earthLookRequest.targetLY[2] - earthPos[2]
    ).normalize();
    const frame = computeObserverFrame(opts.skyDate, opts.latDeg, opts.lonDeg);
    const { azDeg, altDeg } = galacticDirToAltAz(dir, frame);
    desiredEarthAzRef.current = earthAzRef.current + shortestAngleDiffDeg(azDeg, earthAzRef.current);
    desiredEarthAltRef.current = clamp(altDeg, -85, 88);
    if (earthLookRequest.fovDeg != null) {
      desiredFovRef.current = clamp(earthLookRequest.fovDeg, 4, 78);
    }
  }, [earthLookRequest]);

  // Direct distance setter for continuous scale scrubber
  useEffect(() => {
    if (!distanceCommand || distanceCommand.nonce === lastDistNonceRef.current) return;
    lastDistNonceRef.current = distanceCommand.nonce;
    flyGoalRef.current = null;
    desiredLogDistRef.current = clamp(
      Math.log10(distanceCommand.distanceLY),
      Math.log10(MIN_VIEW_DISTANCE_LY),
      Math.log10(MAX_VIEW_DISTANCE_LY)
    );
  }, [distanceCommand]);

  // Handle + / - buttons (zoom distance in 3D mode, telescope FOV in Earth View)
  useEffect(() => {
    if (!zoomCommand || zoomCommand.nonce === lastZoomNonceRef.current) return;
    lastZoomNonceRef.current = zoomCommand.nonce;
    flyGoalRef.current = null;
    if (earthOptsRef.current.enabled) {
      if (zoomCommand.direction !== 0) {
        const nextFov =
          zoomCommand.direction > 0 ? desiredFovRef.current * 0.72 : desiredFovRef.current * 1.38;
        desiredFovRef.current = clamp(nextFov, 4, 78);
      } else {
        desiredFovRef.current = 58;
      }
      return;
    }

    if (zoomCommand.direction !== 0) {
      const step = zoomCommand.direction > 0 ? -0.32 : 0.32;
      desiredLogDistRef.current = clamp(
        desiredLogDistRef.current + step,
        Math.log10(MIN_VIEW_DISTANCE_LY),
        Math.log10(MAX_VIEW_DISTANCE_LY)
      );
    }
  }, [zoomCommand]);

  // Pointer, wheel, and touch handlers directly on canvas DOM element
  useEffect(() => {
    const dom = gl.domElement;
    let dragging = false;
    let panning = false;
    let lastX = 0;
    let lastY = 0;
    let pinchStartDist = 0;

    const cancelFly = () => {
      if (flyGoalRef.current) {
        desiredTargetRef.current = [...cameraRef.current.targetLY];
        desiredLogDistRef.current = Math.log10(cameraRef.current.distanceLY);
        flyGoalRef.current = null;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      cancelFly();
      dragging = true;
      draggingRef.current = true;
      panning = !earthOptsRef.current.enabled && (e.button === 2 || e.shiftKey || e.button === 1);
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      if (earthOptsRef.current.enabled) {
        const sens = 0.14 * (desiredFovRef.current / 58);
        desiredEarthAzRef.current -= dx * sens;
        desiredEarthAltRef.current = clamp(desiredEarthAltRef.current + dy * sens, -88, 88);
        return;
      }

      if (panning) {
        userPannedRef.current = true;
        const camState = cameraRef.current;
        const unitOffset = computeOrbitOffsetUnit(camState.yaw, camState.pitch, camState.upVec);
        const viewDir = new THREE.Vector3(-unitOffset[0], -unitOffset[1], -unitOffset[2]).normalize();
        const right = new THREE.Vector3().crossVectors(viewDir, camState.upVec).normalize();
        const screenUp = new THREE.Vector3().crossVectors(right, viewDir).normalize();
        const panScale = camState.distanceLY * 0.0014;
        desiredTargetRef.current[0] += (-right.x * dx + screenUp.x * dy) * panScale;
        desiredTargetRef.current[1] += (-right.y * dx + screenUp.y * dy) * panScale;
        desiredTargetRef.current[2] += (-right.z * dx + screenUp.z * dy) * panScale;
      } else {
        desiredYawRef.current -= dx * 0.0055;
        desiredPitchRef.current = clamp(desiredPitchRef.current + dy * 0.0055, -1.48, 1.48);
      }
    };

    const onPointerUp = () => {
      dragging = false;
      draggingRef.current = false;
      panning = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelFly();
      const normDelta = clamp(e.deltaY, -180, 180) / 100;

      if (earthOptsRef.current.enabled) {
        const scaleFactor = Math.exp(normDelta * 0.18);
        desiredFovRef.current = clamp(desiredFovRef.current * scaleFactor, 4, 78);
        return;
      }

      const step = normDelta * 0.16;
      desiredLogDistRef.current = clamp(
        desiredLogDistRef.current + step,
        Math.log10(MIN_VIEW_DISTANCE_LY),
        Math.log10(MAX_VIEW_DISTANCE_LY)
      );
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const t0 = e.touches[0]!;
        const t1 = e.touches[1]!;
        pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        cancelFly();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        const t0 = e.touches[0]!;
        const t1 = e.touches[1]!;
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const ratio = pinchStartDist / Math.max(10, dist);
        pinchStartDist = dist;

        if (earthOptsRef.current.enabled) {
          desiredFovRef.current = clamp(desiredFovRef.current * ratio, 4, 78);
          return;
        }

        desiredLogDistRef.current = clamp(
          desiredLogDistRef.current + Math.log10(ratio) * 1.1,
          Math.log10(MIN_VIEW_DISTANCE_LY),
          Math.log10(MAX_VIEW_DISTANCE_LY)
        );
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const prevTouchAction = dom.style.touchAction;
    dom.style.touchAction = "none";

    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("wheel", onWheel, { passive: false });
    dom.addEventListener("touchstart", onTouchStart, { passive: true });
    dom.addEventListener("touchmove", onTouchMove, { passive: true });
    dom.addEventListener("contextmenu", onContextMenu);

    return () => {
      dom.style.touchAction = prevTouchAction;
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("touchstart", onTouchStart);
      dom.removeEventListener("touchmove", onTouchMove);
      dom.removeEventListener("contextmenu", onContextMenu);
    };
  }, [gl, cameraRef]);

  useFrame((_, dt) => {
    const stepDt = Math.min(dt, 0.05);
    clockSecRef.current += stepDt;
    const camState = cameraRef.current;
    const opts = earthOptsRef.current;
    const persp = camera as THREE.PerspectiveCamera;

    if (opts.enabled) {
      camState.earthView = true;
      simTimeMsRef.current = opts.skyDate.getTime();
      const damp = 1 - Math.exp(-12 * stepDt);
      earthAzRef.current += (desiredEarthAzRef.current - earthAzRef.current) * damp;
      earthAltRef.current += (desiredEarthAltRef.current - earthAltRef.current) * damp;
      camState.fovDeg += (desiredFovRef.current - camState.fovDeg) * damp;

      if (Math.abs(appliedFovRef.current - camState.fovDeg) > 0.02) {
        persp.fov = camState.fovDeg;
        persp.updateProjectionMatrix();
        appliedFovRef.current = camState.fovDeg;
      }

      const earthPos = computeSolarBodyPositionLY("earth", opts.skyDate);
      camState.cameraPosLY = [...earthPos];
      camState.targetLY = [...earthPos];
      camState.worldScale = 100 / LY_PER_AU; // 1 AU = 100 WebGL units in Earth View

      const frame = computeObserverFrame(opts.skyDate, opts.latDeg, opts.lonDeg);
      const lookDir = altAzToGalacticDir(earthAltRef.current, earthAzRef.current, frame);
      camState.upVec.copy(frame.zenith);

      camera.position.set(0, 0, 0);
      camera.up.copy(frame.zenith);
      camera.lookAt(lookDir[0] * 100, lookDir[1] * 100, lookDir[2] * 100);
      camera.updateMatrixWorld();

      if (
        !lastReportedEarthModeRef.current ||
        clockSecRef.current - lastTelemetryTimeRef.current > 0.1
      ) {
        lastTelemetryTimeRef.current = clockSecRef.current;
        lastReportedEarthModeRef.current = true;
        const { raDeg, decDeg } = galacticDirToRaDec(
          new THREE.Vector3(lookDir[0], lookDir[1], lookDir[2])
        );
        const wrappedAz = ((earthAzRef.current % 360) + 360) % 360;
        onTelemetry({
          distanceLY: camState.distanceLY,
          scale: "solar-system",
          lodDescription: describeLodLayer(camState.distanceLY, true),
          simTimeMs: simTimeMsRef.current,
          earthSky: {
            azDeg: wrappedAz,
            altDeg: earthAltRef.current,
            raDeg,
            decDeg,
            fovDeg: camState.fovDeg,
          },
        });
      }
      return;
    }

    // Exiting Earth View restores standard 44° 3D camera FOV
    camState.earthView = false;
    simTimeMsRef.current += stepDt * simSpeedRef.current * 86_400_000;
    if (Math.abs(appliedFovRef.current - 44) > 0.05) {
      camState.fovDeg = 44;
      persp.fov = 44;
      persp.updateProjectionMatrix();
      appliedFovRef.current = 44;
    }

    if (flyGoalRef.current) {
      const { distanceLY, done } = evaluateFlyTo(
        flyGoalRef.current,
        clockSecRef.current,
        camState.targetLY
      );
      camState.distanceLY = distanceLY;
      desiredTargetRef.current = [...camState.targetLY];
      desiredLogDistRef.current = Math.log10(distanceLY);
      if (done) {
        flyGoalRef.current = null;
      }
    } else {
      // Track moving Solar System body smoothly while time-lapse runs
      const followId = selectedIdRef.current;
      if (!userPannedRef.current && simSpeedRef.current > 0 && followId && SOLAR_SYSTEM_SPECS[followId]) {
        const livePos = computeSolarBodyPositionLY(followId, new Date(simTimeMsRef.current));
        desiredTargetRef.current[0] = livePos[0];
        desiredTargetRef.current[1] = livePos[1];
        desiredTargetRef.current[2] = livePos[2];
        camState.targetLY[0] = livePos[0];
        camState.targetLY[1] = livePos[1];
        camState.targetLY[2] = livePos[2];
      } else {
        const damp = 1 - Math.exp(-10 * stepDt);
        camState.targetLY[0] += (desiredTargetRef.current[0] - camState.targetLY[0]) * damp;
        camState.targetLY[1] += (desiredTargetRef.current[1] - camState.targetLY[1]) * damp;
        camState.targetLY[2] += (desiredTargetRef.current[2] - camState.targetLY[2]) * damp;
      }

      const damp = 1 - Math.exp(-10 * stepDt);
      const curLog = Math.log10(camState.distanceLY);
      const nextLog = curLog + (desiredLogDistRef.current - curLog) * damp;
      camState.distanceLY = clamp(Math.pow(10, nextLog), MIN_VIEW_DISTANCE_LY, MAX_VIEW_DISTANCE_LY);
    }

    if (autoOrbitRef.current && !draggingRef.current) {
      desiredYawRef.current += stepDt * 0.16;
    }

    const rotDamp = 1 - Math.exp(-12 * stepDt);
    camState.yaw += (desiredYawRef.current - camState.yaw) * rotDamp;
    camState.pitch += (desiredPitchRef.current - camState.pitch) * rotDamp;

    // Blend local up from Ecliptic North (Solar System) to Galactic North (Milky Way+)
    computeBlendedUp(camState.distanceLY, camState.upVec);

    // Floating origin: camera sits at WebGL [0,0,0], target sits 10 units in front
    const offsetUnit = computeOrbitOffsetUnit(camState.yaw, camState.pitch, camState.upVec);
    camState.cameraPosLY[0] = camState.targetLY[0] + offsetUnit[0] * camState.distanceLY;
    camState.cameraPosLY[1] = camState.targetLY[1] + offsetUnit[1] * camState.distanceLY;
    camState.cameraPosLY[2] = camState.targetLY[2] + offsetUnit[2] * camState.distanceLY;
    camState.worldScale = WORLD_TARGET_DISTANCE / camState.distanceLY;

    camera.position.set(0, 0, 0);
    camera.up.copy(camState.upVec);
    camera.lookAt(
      -offsetUnit[0] * WORLD_TARGET_DISTANCE,
      -offsetUnit[1] * WORLD_TARGET_DISTANCE,
      -offsetUnit[2] * WORLD_TARGET_DISTANCE
    );
    camera.updateMatrixWorld();

    // Throttled UI telemetry emission
    const curScale = scaleFromViewDistance(camState.distanceLY);
    const curLog = Math.log10(camState.distanceLY);
    const timeTickDue = simSpeedRef.current > 0.01 && clockSecRef.current - lastTelemetryTimeRef.current > 0.25;
    if (
      lastReportedEarthModeRef.current ||
      curScale !== lastReportedScaleRef.current ||
      timeTickDue ||
      (clockSecRef.current - lastTelemetryTimeRef.current > 0.1 &&
        Math.abs(curLog - lastReportedLogDistRef.current) > 0.015)
    ) {
      lastReportedEarthModeRef.current = false;
      lastTelemetryTimeRef.current = clockSecRef.current;
      lastReportedScaleRef.current = curScale;
      lastReportedLogDistRef.current = curLog;
      onTelemetry({
        distanceLY: camState.distanceLY,
        scale: curScale,
        lodDescription: describeLodLayer(camState.distanceLY, false),
        simTimeMs: simTimeMsRef.current,
      });
    }
  });

  return null;
}

function UniverseClickResolver({
  cameraRef,
  simTimeMsRef,
  earthViewOptions,
  handledNativeEventRef,
  canClickDirectionRef,
  onSelect,
}: {
  cameraRef: React.MutableRefObject<CosmicCameraState>;
  simTimeMsRef: React.MutableRefObject<number>;
  earthViewOptions: EarthViewOptions;
  handledNativeEventRef: React.MutableRefObject<Event | null>;
  canClickDirectionRef: React.MutableRefObject<((dir: THREE.Vector3) => boolean) | null>;
  onSelect: (id: string) => void;
}) {
  const { camera, gl } = useThree();
  const earthOptsRef = useRef(earthViewOptions);
  earthOptsRef.current = earthViewOptions;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const raycasterRef = useRef(new THREE.Raycaster());
  const ndcRef = useRef(new THREE.Vector2());

  useEffect(() => {
    const dom = gl.domElement;
    let downX = 0;
    let downY = 0;
    let downButton = -1;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downButton = e.button;
    };

    const onClick = (e: MouseEvent) => {
      if (downButton !== 0) return;
      if (handledNativeEventRef.current === e) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 10) return;

      const rect = dom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      ndcRef.current.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );

      camera.updateMatrixWorld();
      raycasterRef.current.setFromCamera(ndcRef.current, camera);

      const opts = earthOptsRef.current;
      const cam = cameraRef.current;
      const simDate = new Date(cam.earthView ? opts.skyDate.getTime() : simTimeMsRef.current);

      const hitId = pickCosmicObjectFromRay({
        rayDir: raycasterRef.current.ray.direction,
        cam,
        skyDate: simDate,
        earthSite: { id: "active", label: "Observer", latDeg: opts.latDeg, lonDeg: opts.lonDeg },
        liveIssFix: opts.liveIssFix ?? null,
        showConstellations: opts.showConstellations,
        showSatellites: opts.showSatellites ?? true,
        canClickDirection: canClickDirectionRef.current ?? undefined,
      });

      if (hitId) {
        onSelectRef.current(hitId);
      }
    };

    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("click", onClick);
    return () => {
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("click", onClick);
    };
  }, [gl, camera, cameraRef, simTimeMsRef, handledNativeEventRef, canClickDirectionRef]);

  return null;
}

export function UniverseScene({
  palette,
  selectedId,
  initialScale = "solar-system",
  flyRequest,
  earthLookRequest,
  zoomCommand,
  distanceCommand = null,
  simSpeedDaysPerSec = 1 / 86_400,
  timeResetNonce = 0,
  autoOrbit = false,
  earthViewOptions,
  spectrumBand = "optical",
  extraGaiaStars = [],
  extraGalaxies = [],
  onSelect,
  onTelemetry,
}: {
  palette: CosmicPalette;
  selectedId: string | null;
  initialScale?: ScaleId;
  flyRequest: FlyToRequest | null;
  earthLookRequest: EarthLookRequest | null;
  zoomCommand: ZoomCommand | null;
  distanceCommand?: DistanceCommand | null;
  simSpeedDaysPerSec?: number;
  timeResetNonce?: number;
  autoOrbit?: boolean;
  earthViewOptions: EarthViewOptions;
  spectrumBand?: SpectrumBand;
  extraGaiaStars?: Array<{ tuple: GaiaStarTuple; posLY: Vec3 }>;
  extraGalaxies?: Array<{ tuple: GalaxyTuple; posLY: Vec3 }>;
  onSelect: (id: string) => void;
  onTelemetry: (telemetry: CosmicTelemetry) => void;
}) {
  const epoch = useMemo(() => new Date(), []);
  const simTimeMsRef = useRef<number>(epoch.getTime());

  // Initialize camera state once cleanly without reading/mutating refs during render
  const initialCameraState = useMemo<CosmicCameraState>(() => {
    const scaleDef = MAP_SCALES.find((s) => s.id === initialScale) ?? MAP_SCALES[0]!;
    const targetObj = CELESTIAL_OBJECTS.find((o) => o.id === scaleDef.defaultTargetId);
    const targetLY: Vec3 = targetObj ? [...getObjectPositionLY(targetObj, epoch)] : [0, 0, 0];
    const distanceLY = scaleDef.defaultViewDistanceLY;
    return {
      targetLY,
      distanceLY,
      cameraPosLY: [targetLY[0], targetLY[1], targetLY[2]],
      worldScale: WORLD_TARGET_DISTANCE / distanceLY,
      yaw: 0.65,
      pitch: 0.42,
      upVec: new THREE.Vector3(0, 1, 0),
      earthView: earthViewOptions.enabled,
      fovDeg: earthViewOptions.enabled ? 58 : 44,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epoch, initialScale]);

  const cameraRef = useRef<CosmicCameraState>(initialCameraState);
  const handledNativeEventRef = useRef<Event | null>(null);
  const canClickDirectionRef = useRef<((dir: THREE.Vector3) => boolean) | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);

  const markNativeClickHandled = useMemo(
    () => (ev: MouseEvent) => {
      handledNativeEventRef.current = ev;
    },
    []
  );

  useEffect(() => {
    registerLiveCosmicPickData(extraGaiaStars, extraGalaxies);
  }, [extraGaiaStars, extraGalaxies]);

  const mergedEarthViewOptions = useMemo<EarthViewOptions>(
    () => ({
      ...earthViewOptions,
      spectrumBand: earthViewOptions.spectrumBand ?? spectrumBand,
    }),
    [earthViewOptions, spectrumBand]
  );

  return (
    <div
      className="europa-canvas-layer absolute inset-0"
      aria-label={mergedEarthViewOptions.enabled ? "Earth sky planetarium view" : "Continuous 3D observable universe map"}
      data-max-horizon-ly={OBSERVABLE_UNIVERSE_RADIUS_LY}
    >
      {!canvasReady ? <PageLoader variant="viewport" label="Initializing 3D renderer..." /> : null}
      <Canvas
        camera={{ fov: 44, near: 0.005, far: 25000, position: [0, 0, 0] }}
        dpr={[1, 1.8]}
        gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
        style={{ background: "#000005" }}
        onCreated={() => setCanvasReady(true)}
      >
        <color attach="background" args={["#000005"]} />
        <ambientLight intensity={0.07} />

        <CosmicCameraRig
          cameraRef={cameraRef}
          simTimeMsRef={simTimeMsRef}
          simSpeedDaysPerSec={simSpeedDaysPerSec}
          timeResetNonce={timeResetNonce}
          selectedId={selectedId}
          autoOrbit={autoOrbit}
          flyRequest={flyRequest}
          earthLookRequest={earthLookRequest}
          zoomCommand={zoomCommand}
          distanceCommand={distanceCommand}
          earthViewOptions={mergedEarthViewOptions}
          onTelemetry={onTelemetry}
        />

        {/* Multi-scale LOD cosmic layers inside one continuous Galactic coordinate frame */}
        <MilkyWayLayer
          cameraRef={cameraRef}
          extraGaiaStars={extraGaiaStars}
          spectrumBand={spectrumBand}
          bortleLevel={mergedEarthViewOptions.bortleLevel ?? 3}
          onSelect={onSelect}
          onMarkNativeClickHandled={markNativeClickHandled}
        />
        <SolarSystemLayer
          cameraRef={cameraRef}
          epoch={mergedEarthViewOptions.enabled ? mergedEarthViewOptions.skyDate : epoch}
          simTimeMsRef={simTimeMsRef}
          selectedId={selectedId}
          spectrumBand={spectrumBand}
          onSelect={onSelect}
          onMarkNativeClickHandled={markNativeClickHandled}
          canClickDirectionRef={canClickDirectionRef}
        />
        <ExtragalacticLayer
          cameraRef={cameraRef}
          extraGalaxies={extraGalaxies}
          spectrumBand={spectrumBand}
        />
        <LandmarkMarkers
          cameraRef={cameraRef}
          palette={palette}
          selectedId={selectedId}
          spectrumBand={spectrumBand}
          onSelect={onSelect}
          onMarkNativeClickHandled={markNativeClickHandled}
          canClickDirectionRef={canClickDirectionRef}
        />
        <EarthSkyLayer
          cameraRef={cameraRef}
          options={mergedEarthViewOptions}
          onSelect={onSelect}
          onMarkNativeClickHandled={markNativeClickHandled}
          canClickDirectionRef={canClickDirectionRef}
        />
        <UniverseClickResolver
          cameraRef={cameraRef}
          simTimeMsRef={simTimeMsRef}
          earthViewOptions={mergedEarthViewOptions}
          handledNativeEventRef={handledNativeEventRef}
          canClickDirectionRef={canClickDirectionRef}
          onSelect={onSelect}
        />
      </Canvas>
    </div>
  );
}
