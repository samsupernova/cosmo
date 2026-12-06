// LOD Solar System Layer:
// Renders planets, Moon, Sun, elliptical orbits, Asteroid Belt, and Kuiper Belt at their
// exact real-time J2000 ephemeris positions in Galactic coordinates and true physical radii.
// Applies strict LOD:
//   - High-detail 3D spheres only when apparent angular radius > ~0.0018 rad
//   - Crisp clickable LOD beacons when zoomed out to system overview
//   - Entire Solar System layer unmounts when viewDistanceLY > 0.20 ly

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";

import {
  AU_PER_LY,
  LY_PER_AU,
  eclipticJ2000ToGalacticXYZ,
} from "../astronomy/coordinates";
import {
  SOLAR_SYSTEM_SPECS,
  computeSolarBodyPositionLY,
  sampleOrbitPath,
} from "../astronomy/solarEphemeris";
import { CELESTIAL_OBJECTS, type CelestialObject } from "../data/catalog";
import { createDragSafeHtmlClickHandlers } from "../data/dynamicCatalog";
import type { CosmicCameraState } from "./cosmicCamera";
import {
  createCosmicPointMaterial,
  spectrumToShaderIndex,
  type SpectrumBand,
} from "./cosmicShaders";

function rand(seed: number): number {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return v - Math.floor(v);
}

const NO_RAYCAST: THREE.Object3D["raycast"] = () => {};

const PLANET_PALETTES: Record<
  string,
  { core: string; mid: string; edge: string; atmo: string; bands?: string[] }
> = {
  mercury: { core: "#d4c8b8", mid: "#a89888", edge: "#705040", atmo: "#c0b0a0" },
  venus: { core: "#f4e8c0", mid: "#d8b870", edge: "#a07830", atmo: "#f0d890", bands: ["#e8c880", "#d0a858"] },
  earth: { core: "#70c8f8", mid: "#2070c0", edge: "#104888", atmo: "#60b8f0", bands: ["#48a858", "#388048"] },
  moon: { core: "#d0c8c0", mid: "#a89888", edge: "#706858", atmo: "#c0b8b0" },
  mars: { core: "#e06838", mid: "#b04020", edge: "#601808", atmo: "#d05828" },
  ceres: { core: "#aba396", mid: "#7e766b", edge: "#4f4942", atmo: "#8f877b" },
  "asteroid-belt": { core: "#b5a690", mid: "#8d7e6b", edge: "#584e42", atmo: "#9c8f78" },
  jupiter: {
    core: "#e8c898",
    mid: "#c09060",
    edge: "#804020",
    atmo: "#d8b880",
    bands: ["#b87848", "#d8a870", "#c89060", "#e8b888", "#a06030"],
  },
  europa: { core: "#eee7da", mid: "#c8b9a6", edge: "#8d7866", atmo: "#dfecf2" },
  ganymede: { core: "#c5bcb2", mid: "#8c8379", edge: "#5a5149", atmo: "#b4aca2" },
  saturn: {
    core: "#f0dc98",
    mid: "#c8a858",
    edge: "#906828",
    atmo: "#e8d090",
    bands: ["#d8b868", "#ecd080", "#c0a050"],
  },
  titan: { core: "#f0c878", mid: "#d49a42", edge: "#8c5b1e", atmo: "#ebb55c", bands: ["#dfa54d", "#c78935"] },
  uranus: { core: "#a8f0f0", mid: "#60d0d8", edge: "#209898", atmo: "#90e8e8" },
  neptune: { core: "#6888f0", mid: "#2840c0", edge: "#102080", atmo: "#5070e0" },
  pluto: { core: "#d8d0c0", mid: "#b0a890", edge: "#807060", atmo: "#c8c0b0" },
  eris: { core: "#eef2f8", mid: "#b8c2d2", edge: "#788396", atmo: "#ccd6e6" },
};

function makeGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d")!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.22, "rgba(255,255,255,0.82)");
  g.addColorStop(0.55, "rgba(255,255,255,0.22)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(cv);
  t.needsUpdate = true;
  return t;
}

function makePlanetSurfaceTexture(id: string): THREE.CanvasTexture {
  const data = PLANET_PALETTES[id] ?? PLANET_PALETTES["mercury"]!;
  const W = 512;
  const H = 256;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d")!;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, data.core);
  bg.addColorStop(0.45, data.mid);
  bg.addColorStop(1, data.edge);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (data.bands) {
    const bandH = H / (data.bands.length * 2 + 1);
    data.bands.forEach((color, i) => {
      const y = bandH * (i * 2 + 0.5);
      const h = bandH * 1.2;
      const grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, `${color}00`);
      grad.addColorStop(0.3, `${color}cc`);
      grad.addColorStop(0.7, `${color}cc`);
      grad.addColorStop(1, `${color}00`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, W, h);
    });
  }

  if (id === "earth") {
    ctx.fillStyle = "#3a9955cc";
    ctx.beginPath(); ctx.ellipse(90, 100, 22, 60, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(100, 170, 16, 40, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(260, 90, 18, 30, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(270, 150, 20, 55, 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(350, 85, 60, 35, -0.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(390, 165, 20, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#eeeeeebb";
    ctx.beginPath(); ctx.ellipse(256, 10, 180, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(256, 246, 160, 14, 0, 0, Math.PI * 2); ctx.fill();
  } else if (id === "mars") {
    ctx.fillStyle = "#c8402888";
    ctx.beginPath(); ctx.ellipse(200, 115, 55, 20, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff99";
    ctx.beginPath(); ctx.ellipse(256, 12, 90, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(256, 244, 70, 10, 0, 0, Math.PI * 2); ctx.fill();
  } else if (id === "europa") {
    ctx.strokeStyle = "#8a5c44aa";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 24; i++) {
      ctx.beginPath();
      ctx.moveTo(rand(i * 4 + 1) * W, rand(i * 4 + 2) * H);
      ctx.lineTo(rand(i * 4 + 3) * W, rand(i * 4 + 4) * H);
      ctx.stroke();
    }
  } else if (id === "moon" || id === "mercury" || id === "ceres" || id === "ganymede" || id === "eris") {
    ctx.strokeStyle = "#00000033";
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const cx = rand(i * 5 + 1) * W;
      const cy = 30 + rand(i * 5 + 2) * (H - 60);
      const cr = 8 + rand(i * 5 + 3) * 18;
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const t = new THREE.CanvasTexture(cv);
  t.needsUpdate = true;
  return t;
}

function SaturnRingsMesh() {
  const tex = useMemo(() => {
    const W = 512;
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = 1;
    const ctx = cv.getContext("2d")!;
    const rings = [
      { start: 0.0, end: 0.08, alpha: 0.0, color: "#000000" },
      { start: 0.08, end: 0.42, alpha: 0.9, color: "#e8d4a0" },
      { start: 0.42, end: 0.52, alpha: 0.08, color: "#302010" },
      { start: 0.52, end: 0.78, alpha: 0.65, color: "#d4b878" },
      { start: 0.78, end: 0.88, alpha: 0.16, color: "#b09060" },
      { start: 0.88, end: 1.0, alpha: 0.0, color: "#000000" },
    ];
    for (const r of rings) {
      const x0 = Math.floor(r.start * W);
      const x1 = Math.floor(r.end * W);
      ctx.globalAlpha = r.alpha;
      ctx.fillStyle = r.color;
      ctx.fillRect(x0, 0, x1 - x0, 1);
    }
    const t = new THREE.CanvasTexture(cv);
    t.needsUpdate = true;
    return t;
  }, []);

  const geo = useMemo(() => {
    const innerR = 1.22;
    const outerR = 2.45;
    const g = new THREE.RingGeometry(innerR, outerR, 128);
    const uv = g.attributes["uv"];
    const pos = g.attributes["position"];
    if (uv && pos) {
      for (let i = 0; i < uv.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const r = Math.hypot(x, y);
        uv.setX(i, (r - innerR) / (outerR - innerR));
        uv.setY(i, 0.5);
      }
      uv.needsUpdate = true;
    }
    return g;
  }, []);

  useEffect(() => () => { tex.dispose(); geo.dispose(); }, [tex, geo]);

  return (
    <mesh rotation={[-Math.PI / 2 + 0.46, 0, 0]} geometry={geo} raycast={NO_RAYCAST}>
      <meshBasicMaterial map={tex} transparent opacity={0.92} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

function SolarBodyNode({
  object,
  cameraRef,
  epoch,
  simTimeMsRef,
  selected,
  glowTex,
  spectrumBand,
  onSelect,
  onMarkNativeClickHandled,
  canClickDirectionRef,
}: {
  object: CelestialObject;
  cameraRef: React.MutableRefObject<CosmicCameraState>;
  epoch: Date;
  simTimeMsRef?: React.MutableRefObject<number> | undefined;
  selected: boolean;
  glowTex: THREE.CanvasTexture;
  spectrumBand: SpectrumBand;
  onSelect: (id: string) => void;
  onMarkNativeClickHandled?: ((ev: MouseEvent) => void) | undefined;
  canClickDirectionRef?: React.MutableRefObject<((dir: THREE.Vector3) => boolean) | null> | undefined;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const sphereGroupRef = useRef<THREE.Group>(null);
  const spinMeshRef = useRef<THREE.Mesh>(null);
  const beaconRef = useRef<THREE.Sprite>(null);
  const selectRingRef = useRef<THREE.Mesh>(null);
  const pickMeshRef = useRef<THREE.Mesh>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(false);
  const positionedRef = useRef(false);
  const hoveredRef = useRef(false);
  const fwdVecRef = useRef(new THREE.Vector3());
  const dirVecRef = useRef(new THREE.Vector3());
  const pickDirScratchRef = useRef(new THREE.Vector3());

  const raycastPick = useRef(function raycastPick(
    this: THREE.Mesh,
    raycaster: THREE.Raycaster,
    intersects: THREE.Intersection[],
  ) {
    if (!activeRef.current || !positionedRef.current) return;
    if (cameraRef.current.earthView && canClickDirectionRef?.current && rootRef.current) {
      pickDirScratchRef.current.copy(rootRef.current.position).normalize();
      if (!canClickDirectionRef.current(pickDirScratchRef.current)) return;
    }
    THREE.Mesh.prototype.raycast.call(this, raycaster, intersects);
  }).current;

  const spec = SOLAR_SYSTEM_SPECS[object.id];
  const radiusLY = spec?.radiusLY ?? object.physicalRadiusLY;
  const palette = PLANET_PALETTES[object.id];
  const beaconColor = spec?.orbitColor ?? "#ffffff";

  const surfaceTex = useMemo(
    () => (object.id === "sun" ? null : makePlanetSurfaceTexture(object.id)),
    [object.id]
  );
  useEffect(() => () => { surfaceTex?.dispose(); }, [surfaceTex]);

  const scratchDateRef = useRef<Date>(new Date(epoch.getTime()));

  useFrame(({ camera }, dt) => {
    const root = rootRef.current;
    if (!root) return;
    const cam = cameraRef.current;
    if ((!cam.earthView && cam.distanceLY > 0.25) || (cam.earthView && object.id === "earth")) {
      activeRef.current = false;
      positionedRef.current = false;
      root.visible = false;
      if (pickMeshRef.current) pickMeshRef.current.visible = false;
      if (beaconRef.current) beaconRef.current.visible = false;
      if (sphereGroupRef.current) sphereGroupRef.current.visible = false;
      if (hoveredRef.current) {
        hoveredRef.current = false;
        document.body.style.cursor = "";
      }
      if (labelRef.current) labelRef.current.style.display = "none";
      return;
    }
    root.visible = true;

    const liveMs = cam.earthView ? epoch.getTime() : simTimeMsRef?.current ?? epoch.getTime();
    scratchDateRef.current.setTime(liveMs);
    const bodyPosLY = computeSolarBodyPositionLY(object.id, scratchDateRef.current);

    const dx = bodyPosLY[0] - cam.cameraPosLY[0];
    const dy = bodyPosLY[1] - cam.cameraPosLY[1];
    const dz = bodyPosLY[2] - cam.cameraPosLY[2];
    const distFromCamLY = Math.hypot(dx, dy, dz);
    const scale = cam.worldScale;

    root.visible = true;
    root.position.set(dx * scale, dy * scale, dz * scale);

    // LOD check based on apparent angular radius in radians (scaled by telescope FOV in Earth View)
    const fovFactor = cam.earthView ? cam.fovDeg / 44 : 1;
    const apparentAngRad = radiusLY / Math.max(distFromCamLY, 1e-12);
    const show3DSphere = apparentAngRad > 0.0018 * fovFactor;
    const worldRadius = Math.max(radiusLY * scale, 0.0005);

    if (sphereGroupRef.current) {
      sphereGroupRef.current.visible = show3DSphere;
      if (show3DSphere) {
        sphereGroupRef.current.scale.setScalar(worldRadius);
      }
    }
    if (spinMeshRef.current && show3DSphere) {
      spinMeshRef.current.rotation.y += dt * 0.14;
    }

    if (beaconRef.current) {
      // Beacon handles orbital/system overview LOD when true sphere is sub-pixel
      const showBeacon = !show3DSphere || object.id === "sun";
      beaconRef.current.visible = showBeacon;
      if (showBeacon) {
        const camDistWorld = distFromCamLY * scale;
        const fovBoost = cam.earthView ? Math.max(0.22, fovFactor) : 1;
        const baseDot =
          object.id === "sun"
            ? Math.max(worldRadius * 2.8, camDistWorld * 0.03 * fovBoost)
            : camDistWorld * 0.017 * fovBoost;
        const clamped = Math.max(cam.earthView ? 0.015 : 0.08, Math.min(2.6, baseDot));
        const fadeLimit = object.id === "sun" ? 0.2 : 0.04;
        const fade = cam.earthView
          ? 1
          : Math.max(0, Math.min(1, 1 - (cam.distanceLY - fadeLimit * 0.4) / (fadeLimit * 0.6)));
        beaconRef.current.scale.set(clamped, clamped, 1);
        beaconRef.current.material.opacity = (object.id === "sun" ? 0.95 : 0.85) * fade;
      }
    }

    if (selectRingRef.current) {
      const ringSize = show3DSphere
        ? worldRadius * 1.9
        : Math.max(cam.earthView ? 0.04 : 0.25, distFromCamLY * scale * 0.032 * fovFactor);
      selectRingRef.current.scale.setScalar(ringSize);
    }
    if (pickMeshRef.current) {
      const isMoon = object.kind === "moon";
      const isSaturn = object.id === "saturn";
      const isSun = object.id === "sun";
      const distWorld = distFromCamLY * scale;
      const pickRadius = cam.earthView
        ? isMoon
          ? Math.max(worldRadius * 1.45, distWorld * 0.018 * fovFactor)
          : isSun
            ? Math.max(worldRadius * 2.2, distWorld * 0.025 * fovFactor)
            : Math.max(worldRadius * 1.5, distWorld * 0.022 * fovFactor)
        : show3DSphere
          ? isSaturn
            ? Math.max(0.08, worldRadius * 2.45)
            : Math.max(isMoon ? 0.04 : 0.06, worldRadius * 1.38)
          : isMoon && cam.distanceLY > 0.0003
            ? 0.05
            : Math.max(0.11, Math.min(4.5, distWorld * 0.026));
      pickMeshRef.current.scale.setScalar(pickRadius);
      pickMeshRef.current.visible = true;
    }
    activeRef.current = true;
    positionedRef.current = true;

    if (labelRef.current) {
      camera.getWorldDirection(fwdVecRef.current);
      dirVecRef.current.copy(root.position).sub(camera.position);
      const camRelDist = dirVecRef.current.length();
      const effectiveFovDeg = cam.earthView ? cam.fovDeg : 46;
      const cosLimit = Math.cos(THREE.MathUtils.degToRad(Math.min(72, effectiveFovDeg * 0.7)));
      const inFrustum =
        camRelDist > 0.02 && dirVecRef.current.divideScalar(camRelDist).dot(fwdVecRef.current) > cosLimit;

      const isFocused = selected || hoveredRef.current;
      const nakedEye =
        object.id === "sun" ||
        object.id === "moon" ||
        object.id === "mercury" ||
        object.id === "venus" ||
        object.id === "mars" ||
        object.id === "jupiter" ||
        object.id === "saturn";
      const autoLabel = cam.earthView
        ? nakedEye
          ? cam.fovDeg <= 58
          : cam.fovDeg <= 24
        : object.kind === "moon"
          ? distFromCamLY <= 0.000035 && camRelDist >= 0.25
          : cam.distanceLY <= 0.012 && camRelDist >= 0.25;

      const showLabel = inFrustum && (isFocused || autoLabel);
      labelRef.current.style.display = showLabel ? "block" : "none";
      if (showLabel) {
        labelRef.current.style.opacity = isFocused ? "1" : "0.88";
        labelRef.current.style.transform = isFocused
          ? "translateY(-26px) scale(1)"
          : "translate(10px, -16px) scale(0.92)";
        labelRef.current.className = isFocused
          ? "object-label pointer-events-auto cursor-pointer select-none whitespace-nowrap rounded border border-radiance/60 bg-void/95 px-2 py-0.5 font-mono text-[10px] text-foreground shadow-lg"
          : "object-label pointer-events-auto cursor-pointer select-none whitespace-nowrap rounded border border-white/15 bg-void/75 px-1.5 py-0.5 font-mono text-[9px] text-foreground/85 shadow hover:border-white/40 hover:text-white";
      }
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      {/* Close-up 3D True-Scale LOD */}
      <group ref={sphereGroupRef}>
        {object.id === "sun" ? (
          <mesh ref={spinMeshRef} raycast={NO_RAYCAST}>
            <sphereGeometry args={[1, 48, 36]} />
            <meshBasicMaterial color="#ffe488" />
          </mesh>
        ) : (
          <>
            {palette && (
              <mesh raycast={NO_RAYCAST}>
                <sphereGeometry args={[1.18, 24, 24]} />
                <meshBasicMaterial
                  color={palette.atmo}
                  transparent
                  opacity={object.id === "venus" ? 0.2 : object.id === "earth" ? 0.16 : 0.07}
                  depthWrite={false}
                  side={THREE.BackSide}
                />
              </mesh>
            )}
            <mesh ref={spinMeshRef} raycast={NO_RAYCAST}>
              <sphereGeometry args={[1, 48, 36]} />
              <meshStandardMaterial
                map={surfaceTex}
                roughness={object.id === "mercury" || object.id === "moon" ? 0.92 : 0.68}
                metalness={0.04}
              />
            </mesh>
            {object.id === "saturn" && <SaturnRingsMesh />}
          </>
        )}
      </group>

      {/* System-Scale Beacon LOD (renders when body is sub-pixel) */}
      <sprite ref={beaconRef} raycast={NO_RAYCAST}>
        <spriteMaterial
          map={glowTex}
          color={
            object.id === "sun" && spectrumBand === "xray"
              ? "#5ee8ff"
              : object.id === "sun" && spectrumBand === "infrared"
                ? "#ff7a33"
                : beaconColor
          }
          transparent
          opacity={0.9}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>

      {/* Invisible raycast-gated pick sphere for comfortable clicking */}
      <mesh
        ref={pickMeshRef}
        raycast={raycastPick}
        onClick={(e) => {
          if (e.button !== 0 || !activeRef.current || !positionedRef.current || e.delta > 10) return;
          e.stopPropagation();
          onMarkNativeClickHandled?.(e.nativeEvent);
          onSelect(object.id);
        }}
        onPointerEnter={(e) => {
          if (!activeRef.current || !positionedRef.current) return;
          e.stopPropagation();
          hoveredRef.current = true;
          document.body.style.cursor = "pointer";
        }}
        onPointerLeave={() => {
          hoveredRef.current = false;
          document.body.style.cursor = "";
        }}
      >
        <sphereGeometry args={[1, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {selected && (
        <mesh ref={selectRingRef} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
          <ringGeometry args={[0.92, 1.0, 48]} />
          <meshBasicMaterial color="#6fe7c4" transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      )}

      <Html center position={[0, 0, 0]} style={{ pointerEvents: "none" }}>
        <div
          ref={labelRef}
          style={{ display: "none" }}
          {...createDragSafeHtmlClickHandlers(() => onSelect(object.id))}
          className="object-label pointer-events-auto cursor-pointer select-none whitespace-nowrap"
        >
          {object.name}
        </div>
      </Html>
    </group>
  );
}

export function SolarSystemLayer({
  cameraRef,
  epoch,
  simTimeMsRef,
  selectedId,
  spectrumBand = "optical",
  onSelect,
  onMarkNativeClickHandled,
  canClickDirectionRef,
}: {
  cameraRef: React.MutableRefObject<CosmicCameraState>;
  epoch: Date;
  simTimeMsRef?: React.MutableRefObject<number> | undefined;
  selectedId: string | null;
  spectrumBand?: SpectrumBand;
  onSelect: (id: string) => void;
  onMarkNativeClickHandled?: ((ev: MouseEvent) => void) | undefined;
  canClickDirectionRef?: React.MutableRefObject<((dir: THREE.Vector3) => boolean) | null> | undefined;
}) {
  const layerRef = useRef<THREE.Group>(null);
  const sunLightRef = useRef<THREE.PointLight>(null);
  const orbitsGroupRef = useRef<THREE.Group>(null);
  const beltRef = useRef<THREE.Points>(null);
  const kuiperRef = useRef<THREE.Points>(null);

  const glowTex = useMemo(() => makeGlowSpriteTexture(), []);
  useEffect(() => () => glowTex.dispose(), [glowTex]);

  const solarObjects = useMemo(
    () => CELESTIAL_OBJECTS.filter((o) => o.isDynamicSolarBody),
    []
  );

  // Build exact 3D tilted elliptical orbit lines in AU
  const orbitLines = useMemo(() => {
    const ids = ["mercury", "venus", "earth", "mars", "ceres", "jupiter", "saturn", "uranus", "neptune", "pluto", "eris"];
    return ids.map((id) => {
      const pts = sampleOrbitPath(id, 180, epoch, true);
      const positions = new Float32Array(pts.length * 3);
      pts.forEach((p, idx) => {
        positions[idx * 3] = p[0];
        positions[idx * 3 + 1] = p[1];
        positions[idx * 3 + 2] = p[2];
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.LineBasicMaterial({
        color: SOLAR_SYSTEM_SPECS[id]?.orbitColor ?? "#7799bb",
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const lineObj = new THREE.Line(geo, mat);
      return { id, lineObj, geo, mat };
    });
  }, [epoch]);

  useEffect(() => () => {
    orbitLines.forEach(({ geo, mat }) => {
      geo.dispose();
      mat.dispose();
    });
  }, [orbitLines]);

  // Build Main Asteroid Belt & Kuiper Belt point clouds in Galactic coordinates (AU units)
  const { beltGeo, beltMat, kuiperGeo, kuiperMat } = useMemo(() => {
    const buildRing = (count: number, rMin: number, rMax: number, incMax: number, colorHex: string) => {
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const c = new THREE.Color(colorHex);
      for (let i = 0; i < count; i++) {
        const angle = rand(i * 5 + 1) * Math.PI * 2;
        const r = rMin + rand(i * 5 + 2) * (rMax - rMin);
        const zEcl = (rand(i * 5 + 3) - 0.5) * r * incMax;
        const [gx, gy, gz] = eclipticJ2000ToGalacticXYZ(
          Math.cos(angle) * r,
          Math.sin(angle) * r,
          zEcl,
          1
        );
        pos[i * 3] = gx;
        pos[i * 3 + 1] = gy;
        pos[i * 3 + 2] = gz;
        const br = 0.4 + rand(i * 5 + 4) * 0.55;
        col[i * 3] = c.r * br;
        col[i * 3 + 1] = c.g * br;
        col[i * 3 + 2] = c.b * br;
        sizes[i] = 1.6 + rand(i * 5 + 5) * 1.6;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
      g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
      return g;
    };

    const bg = buildRing(2200, 2.15, 3.25, 0.14, "#baa98f");
    const kg = buildRing(1800, 30.0, 50.0, 0.22, "#87a9c8");
    const bm = createCosmicPointMaterial({ opacity: 0.5, sizeScale: 1.0, maxShellDist: 0 });
    const km = createCosmicPointMaterial({ opacity: 0.35, sizeScale: 1.0, maxShellDist: 0 });
    return { beltGeo: bg, beltMat: bm, kuiperGeo: kg, kuiperMat: km };
  }, []);

  useEffect(() => () => {
    beltGeo.dispose();
    beltMat.dispose();
    kuiperGeo.dispose();
    kuiperMat.dispose();
  }, [beltGeo, beltMat, kuiperGeo, kuiperMat]);

  useFrame(() => {
    const cam = cameraRef.current;
    const layer = layerRef.current;
    if (!layer) return;

    // Strict LOD culling outside 0.25 light-years (~15,800 AU), except Earth View
    const active = cam.earthView || cam.distanceLY <= 0.25;
    layer.visible = active;
    if (!active) return;

    const auScale = LY_PER_AU * cam.worldScale;
    const camAuX = cam.cameraPosLY[0] * AU_PER_LY;
    const camAuY = cam.cameraPosLY[1] * AU_PER_LY;
    const camAuZ = cam.cameraPosLY[2] * AU_PER_LY;

    if (sunLightRef.current) {
      sunLightRef.current.position.set(-camAuX * auScale, -camAuY * auScale, -camAuZ * auScale);
    }

    if (orbitsGroupRef.current) {
      const orbitFade = cam.earthView ? 0 : Math.max(0, Math.min(1, 1 - (cam.distanceLY - 0.003) / 0.025));
      orbitsGroupRef.current.visible = orbitFade > 0.01;
      orbitsGroupRef.current.position.set(-camAuX * auScale, -camAuY * auScale, -camAuZ * auScale);
      orbitsGroupRef.current.scale.setScalar(auScale);
      orbitLines.forEach(({ mat }) => {
        mat.opacity = 0.28 * orbitFade;
      });
    }

    if (beltRef.current) {
      const showBelt = !cam.earthView && cam.distanceLY > 1e-5 && cam.distanceLY < 0.012;
      beltRef.current.visible = showBelt;
      if (showBelt) {
        const specIdx = spectrumToShaderIndex(spectrumBand);
        beltMat.uniforms["uCamPos"]!.value.set(camAuX, camAuY, camAuZ);
        beltMat.uniforms["uWorldScale"]!.value = auScale;
        beltMat.uniforms["uSpectrumMode"]!.value = specIdx;
        beltMat.uniforms["uOpacity"]!.value =
          (specIdx === 1 ? 0.65 : 0.48) * Math.max(0, Math.min(1, 1 - (cam.distanceLY - 0.002) / 0.01));
      }
    }

    if (kuiperRef.current) {
      const showKuiper = !cam.earthView && cam.distanceLY > 1.5e-4 && cam.distanceLY < 0.08;
      kuiperRef.current.visible = showKuiper;
      if (showKuiper) {
        const specIdx = spectrumToShaderIndex(spectrumBand);
        kuiperMat.uniforms["uCamPos"]!.value.set(camAuX, camAuY, camAuZ);
        kuiperMat.uniforms["uWorldScale"]!.value = auScale;
        kuiperMat.uniforms["uSpectrumMode"]!.value = specIdx;
        kuiperMat.uniforms["uOpacity"]!.value =
          (specIdx === 1 ? 0.5 : 0.35) * Math.max(0, Math.min(1, 1 - (cam.distanceLY - 0.015) / 0.065));
      }
    }
  });

  return (
    <group ref={layerRef}>
      <pointLight ref={sunLightRef} color="#fff7e6" intensity={2.6} distance={0} decay={0} />

      <group ref={orbitsGroupRef}>
        {orbitLines.map(({ id, lineObj }) => (
          <primitive key={id} object={lineObj} />
        ))}
      </group>

      <points ref={beltRef} geometry={beltGeo} material={beltMat} frustumCulled={false} />
      <points ref={kuiperRef} geometry={kuiperGeo} material={kuiperMat} frustumCulled={false} />

      {solarObjects.map((obj) => (
        <SolarBodyNode
          key={obj.id}
          object={obj}
          cameraRef={cameraRef}
          epoch={epoch}
          simTimeMsRef={simTimeMsRef}
          selected={selectedId === obj.id}
          glowTex={glowTex}
          spectrumBand={spectrumBand}
          onSelect={onSelect}
          onMarkNativeClickHandled={onMarkNativeClickHandled}
          canClickDirectionRef={canClickDirectionRef}
        />
      ))}
    </group>
  );
}
