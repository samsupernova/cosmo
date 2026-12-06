import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import * as THREE from "three";
import {
  Check,
  Copy,
  Crosshair,
  Globe,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { Input } from "@/components/ui/input";
import { CopyrightLink } from "./CopyrightLink";
import { PageLoader } from "./PageLoader";
import {
  fetchCosmicMixByShortCode,
  listCommunityMixes,
  publishCosmicMix,
  starCommunityMix,
  type PublishedCosmicMix,
} from "../backend/cosmoBackend";
import type { Vec3 } from "../astronomy/coordinates";
import {
  createAccretionDiskShaderMaterial,
  createBlackHoleLensingMaterial,
} from "../scene/galaxyShader";
import {
  C_SI_KM_S,
  DEFAULT_UNIVERSE_CONSTANTS,
  G_SI,
  MIX_BLUEPRINTS,
  buildMixPreset,
  computeBodyOrbitDiagnostics,
  computeCircularOrbitVelocity,
  computeHabitableZoneAU,
  computeRocheLimitAU,
  computeSchwarzschildRadiusAU,
  computeSystemTelemetry,
  decodeMixSharePayload,
  encodeMixSharePayload,
  evaluatePlanetaryLife,
  stepCosmicMix,
  type CosmicMixBody,
  type CosmicMixEvent,
  type GridBoundaryMode,
  type MixPresetId,
  type UniverseConstants,
} from "../astronomy/cosmicMixEngine";
import {
  matchExoplanetTwin,
  predictOrbitalStabilityML,
} from "../ml/habitabilityML";

export interface CosmicMixAiPatch {
  preset?: MixPresetId;
  gScale?: number;
  cScale?: number;
  luminosityScale?: number;
  lambdaScale?: number;
  radiationScale?: number;
  nonce: number;
}

const WORLD_UNITS_PER_AU = 4.2;
const MAX_TRAIL_POINTS = 96;
const GRID_RADIUS_TIERS = [4, 8, 16, 32, 64] as const;
const EARTH_MASS_IN_SOLAR = 3.003e-6;

interface CameraCommand {
  type: "fit-grid" | "focus-body";
  nonce: number;
  targetAU?: Vec3;
}

interface MixVisualOptions {
  paused: boolean;
  timeScaleYrPerSec: number;
  showTrails: boolean;
  showHabitableZones: boolean;
  showSpacetimeGrid: boolean;
  showRocheRings: boolean;
  showVelocityVectors: boolean;
  placementEnabled: boolean;
  gridRadiusAU: number;
  boundaryMode: GridBoundaryMode;
  collisionsEnabled: boolean;
}

function SpacetimeWellMesh({
  bodiesRef,
  constantsRef,
  visible,
  gridRadiusAU,
}: {
  bodiesRef: React.MutableRefObject<CosmicMixBody[]>;
  constantsRef: React.MutableRefObject<UniverseConstants>;
  visible: boolean;
  gridRadiusAU: number;
}) {
  const segs = 48;
  const spanWorld = gridRadiusAU * 2 * WORLD_UNITS_PER_AU;
  const { geo, baseXZ } = useMemo(() => {
    const g = new THREE.PlaneGeometry(spanWorld, spanWorld, segs, segs);
    g.rotateX(-Math.PI / 2);
    const posAttr = g.attributes["position"] as THREE.BufferAttribute;
    const count = posAttr.count;
    const xz = new Float32Array(count * 2);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      xz[i * 2] = posAttr.getX(i);
      xz[i * 2 + 1] = posAttr.getZ(i);
      col[i * 3] = 0.22;
      col[i * 3 + 1] = 0.65;
      col[i * 3 + 2] = 0.72;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return { geo: g, baseXZ: xz };
  }, [spanWorld]);

  useEffect(() => () => { geo.dispose(); }, [geo]);

  useFrame(() => {
    if (!visible) return;
    const posAttr = geo.attributes["position"] as THREE.BufferAttribute;
    const colAttr = geo.attributes["color"] as THREE.BufferAttribute;
    const bodies = bodiesRef.current;
    const constants = constantsRef.current;
    const relBoost = 1 + Math.min(4, (1 / Math.max(0.08, constants.cScale) - 1) * 0.25);

    for (let i = 0; i < posAttr.count; i++) {
      const wx = baseXZ[i * 2]!;
      const wz = baseXZ[i * 2 + 1]!;
      const ax = wx / WORLD_UNITS_PER_AU;
      const az = wz / WORLD_UNITS_PER_AU;
      let well = 0;
      for (const b of bodies) {
        if (b.kind === "planet" && b.massMsun < 0.005) continue;
        const dx = ax - b.posAU[0];
        const dz = az - b.posAU[2];
        const dist2 = dx * dx + dz * dz + (b.kind === "black-hole" ? 0.035 : 0.09);
        const pull = (b.massMsun * constants.gScale * relBoost) / Math.sqrt(dist2);
        well += pull;
      }
      const depth = -Math.min(4.6, well * 0.62);
      posAttr.setY(i, depth - 0.55);

      const t = Math.min(1, Math.abs(depth) / 3.4);
      colAttr.setXYZ(i, 0.14 + t * 0.82, 0.62 - t * 0.3, 0.72 - t * 0.45);
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  });

  if (!visible) return null;

  return (
    <mesh geometry={geo}>
      <meshBasicMaterial wireframe vertexColors transparent opacity={0.28} depthWrite={false} />
    </mesh>
  );
}

function MixBodyVisual({
  body,
  bodiesRef,
  constantsRef,
  selected,
  showTrails,
  showHabitableZones,
  showRocheRings,
  showVelocityVectors,
  placementEnabled,
  onSelect,
}: {
  body: CosmicMixBody;
  bodiesRef: React.MutableRefObject<CosmicMixBody[]>;
  constantsRef: React.MutableRefObject<UniverseConstants>;
  selected: boolean;
  showTrails: boolean;
  showHabitableZones: boolean;
  showRocheRings: boolean;
  showVelocityVectors: boolean;
  placementEnabled: boolean;
  onSelect: (id: string) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const hzRef = useRef<THREE.Mesh>(null);
  const rocheRef = useRef<THREE.Mesh>(null);
  const diskRef = useRef<THREE.Mesh>(null);
  const lensRef = useRef<THREE.Mesh>(null);
  const parentQuatRef = useRef(new THREE.Quaternion());
  const coreRef = useRef<THREE.Mesh>(null);

  const bhLensingMat = useMemo(
    () => (body.kind === "black-hole" ? createBlackHoleLensingMaterial(false) : null),
    [body.kind]
  );
  const bhDiskMat = useMemo(
    () => (body.kind === "black-hole" ? createAccretionDiskShaderMaterial() : null),
    [body.kind]
  );

  useEffect(() => () => {
    bhLensingMat?.dispose();
    bhDiskMat?.dispose();
  }, [bhLensingMat, bhDiskMat]);

  const lineObj = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(MAX_TRAIL_POINTS * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({
      color: body.color,
      transparent: true,
      opacity: body.kind === "planet" ? 0.48 : 0.34,
      depthWrite: false,
    });
    return { geo, mat, line: new THREE.Line(geo, mat) };
  }, [body.color, body.kind]);

  const velLineObj = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(6);
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    geo.setDrawRange(0, 2);
    const mat = new THREE.LineBasicMaterial({
      color: "#38bdf8",
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    return { geo, mat, line: new THREE.Line(geo, mat) };
  }, []);

  useEffect(() => () => {
    lineObj.geo.dispose();
    lineObj.mat.dispose();
    velLineObj.geo.dispose();
    velLineObj.mat.dispose();
  }, [lineObj, velLineObj]);

  useFrame(({ camera }, dt) => {
    const live = bodiesRef.current.find((b) => b.id === body.id);
    if (!live || !groupRef.current) return;

    groupRef.current.position.set(
      live.posAU[0] * WORLD_UNITS_PER_AU,
      live.posAU[1] * WORLD_UNITS_PER_AU,
      live.posAU[2] * WORLD_UNITS_PER_AU
    );

    if (coreRef.current && live.kind === "black-hole") {
      const rs = computeSchwarzschildRadiusAU(live.massMsun, constantsRef.current);
      const rsWorld = Math.min(2.2, Math.max(0.28, live.displayRadiusAU * WORLD_UNITS_PER_AU + Math.sqrt(rs * 8)));
      coreRef.current.scale.setScalar(rsWorld);
      if (bhLensingMat) {
        bhLensingMat.uniforms["uTime"]!.value += dt;
      }
      if (bhDiskMat) {
        bhDiskMat.uniforms["uTime"]!.value += dt;
        bhDiskMat.uniforms["uViewAngle"]!.value = camera.rotation.y + 0.3;
      }
      if (diskRef.current) {
        diskRef.current.scale.setScalar(rsWorld * 2.4);
      }
      if (lensRef.current && lensRef.current.parent) {
        lensRef.current.scale.setScalar(rsWorld * 2.1);
        lensRef.current.parent.getWorldQuaternion(parentQuatRef.current);
        lensRef.current.quaternion.copy(parentQuatRef.current.invert().multiply(camera.quaternion));
      }
    }

    if (hzRef.current && live.kind === "star") {
      hzRef.current.visible = showHabitableZones;
      if (showHabitableZones) {
        const [rIn, rOut] = computeHabitableZoneAU(live.luminosityLsun ?? 1, constantsRef.current);
        const rMid = (rIn + rOut) * 0.5 * WORLD_UNITS_PER_AU;
        const halfBand = Math.max(0.25, (rOut - rIn) * 0.5 * WORLD_UNITS_PER_AU);
        hzRef.current.scale.set(rMid, rMid, 1);
        const mat = hzRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = selected ? 0.22 : 0.13;
        void halfBand;
      }
    }

    if (rocheRef.current && (live.kind === "star" || live.kind === "black-hole")) {
      rocheRef.current.visible = showRocheRings;
      if (showRocheRings) {
        const rocheWorld = computeRocheLimitAU(live) * WORLD_UNITS_PER_AU;
        rocheRef.current.scale.set(rocheWorld, rocheWorld, 1);
      }
    }

    velLineObj.line.visible = showVelocityVectors;
    if (showVelocityVectors) {
      const posAttr = velLineObj.geo.attributes["position"] as THREE.BufferAttribute;
      const sx = live.posAU[0] * WORLD_UNITS_PER_AU;
      const sy = live.posAU[1] * WORLD_UNITS_PER_AU;
      const sz = live.posAU[2] * WORLD_UNITS_PER_AU;
      const vMag = Math.hypot(live.velAUYr[0], live.velAUYr[1], live.velAUYr[2]);
      const vecLenWorld = vMag > 1e-4 ? Math.min(1.65 * WORLD_UNITS_PER_AU, vMag * 0.22 * WORLD_UNITS_PER_AU) / vMag : 0;
      posAttr.setXYZ(0, sx, sy, sz);
      posAttr.setXYZ(1, sx + live.velAUYr[0] * vecLenWorld, sy + live.velAUYr[1] * vecLenWorld, sz + live.velAUYr[2] * vecLenWorld);
      posAttr.needsUpdate = true;
    }

    lineObj.line.visible = showTrails;
    if (showTrails && live.trail.length > 1) {
      const posAttr = lineObj.geo.attributes["position"] as THREE.BufferAttribute;
      const pts = live.trail;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i]!;
        posAttr.setXYZ(
          i,
          p[0] * WORLD_UNITS_PER_AU,
          p[1] * WORLD_UNITS_PER_AU,
          p[2] * WORLD_UNITS_PER_AU
        );
      }
      posAttr.needsUpdate = true;
      lineObj.geo.setDrawRange(0, pts.length);
    } else {
      lineObj.geo.setDrawRange(0, 0);
    }
  });

  const visualRadius =
    body.kind === "star"
      ? Math.max(0.32, body.displayRadiusAU * WORLD_UNITS_PER_AU)
      : body.kind === "black-hole"
        ? 1.0
        : Math.max(0.18, body.displayRadiusAU * WORLD_UNITS_PER_AU);

  const assessment =
    body.kind === "planet"
      ? evaluatePlanetaryLife(body, bodiesRef.current, constantsRef.current)
      : null;

  return (
    <>
      <primitive object={lineObj.line} />
      <primitive object={velLineObj.line} />
      <group ref={groupRef}>
        {body.kind === "star" ? (
          <>
            <pointLight color={body.color} intensity={2.4} distance={140} decay={0.45} />
            <mesh
              onClick={(e) => {
                if (placementEnabled || e.delta > 6) return;
                e.stopPropagation();
                onSelect(body.id);
              }}
            >
              <sphereGeometry args={[visualRadius, 32, 24]} />
              <meshBasicMaterial color={body.color} />
            </mesh>
            <mesh>
              <sphereGeometry args={[visualRadius * 1.45, 24, 18]} />
              <meshBasicMaterial color={body.color} transparent opacity={0.18} depthWrite={false} />
            </mesh>
            {/* Dynamic Habitable Zone Goldilocks Ring */}
            <mesh ref={hzRef} rotation={[-Math.PI / 2, 0, 0]} visible={showHabitableZones}>
              <ringGeometry args={[0.72, 1.28, 96]} />
              <meshBasicMaterial color="#4ade80" transparent opacity={0.14} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            {/* Roche Tidal Disruption Ring */}
            <mesh ref={rocheRef} rotation={[-Math.PI / 2, 0, 0]} visible={showRocheRings}>
              <ringGeometry args={[0.92, 1.0, 64]} />
              <meshBasicMaterial color="#f43f5e" transparent opacity={0.34} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
          </>
        ) : body.kind === "black-hole" && bhLensingMat && bhDiskMat ? (
          <>
            <mesh ref={lensRef} material={bhLensingMat}>
              <planeGeometry args={[2.2, 2.2]} />
            </mesh>
            <mesh
              ref={coreRef}
              onClick={(e) => {
                if (placementEnabled || e.delta > 6) return;
                e.stopPropagation();
                onSelect(body.id);
              }}
            >
              <sphereGeometry args={[visualRadius * 0.72, 32, 24]} />
              <meshBasicMaterial color="#010104" />
            </mesh>
            <mesh ref={diskRef} rotation={[-Math.PI / 2 + 0.24, 0.15, 0]} material={bhDiskMat}>
              <planeGeometry args={[2.4, 2.4]} />
            </mesh>
            {/* Roche Tidal Disruption Ring */}
            <mesh ref={rocheRef} rotation={[-Math.PI / 2, 0, 0]} visible={showRocheRings}>
              <ringGeometry args={[0.92, 1.0, 64]} />
              <meshBasicMaterial color="#fb7185" transparent opacity={0.42} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
          </>
        ) : (
          <mesh
            onClick={(e) => {
              if (placementEnabled || e.delta > 6) return;
              e.stopPropagation();
              onSelect(body.id);
            }}
          >
            <sphereGeometry args={[visualRadius, 28, 20]} />
            <meshStandardMaterial color={body.color} roughness={0.65} metalness={0.08} />
          </mesh>
        )}

        {selected ? (
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[visualRadius * 1.45, visualRadius * 1.65, 48]} />
            <meshBasicMaterial color="#f4f4f6" transparent opacity={0.9} side={THREE.DoubleSide} />
          </mesh>
        ) : null}

        <Html center position={[0, visualRadius + 0.35, 0]}>
          <div
            onClick={(e) => {
              e.stopPropagation();
              onSelect(body.id);
            }}
            className={`cursor-pointer whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[9px] transition-colors ${
              selected
                ? "border-white/35 bg-[#0a0c10]/95 text-white shadow-lg"
                : "border-white/[0.12] bg-[#0a0c10]/80 text-zinc-300 hover:border-white/30"
            }`}
          >
            <span>{body.name}</span>
            {assessment ? (
              <span
                className={`ml-1.5 font-medium ${
                  assessment.lifeProbabilityPct >= 65
                    ? "text-emerald-300"
                    : assessment.lifeProbabilityPct >= 25
                      ? "text-amber-200"
                      : "text-rose-300"
                }`}
              >
                {assessment.lifeProbabilityPct}%
              </span>
            ) : null}
          </div>
        </Html>
      </group>
    </>
  );
}

function CosmicMixScene({
  bodiesRef,
  uiBodies,
  constantsRef,
  visualOpts,
  selectedId,
  cameraCmd,
  onSelectBody,
  onPlaceAtAU,
  onSnapshot,
  onEvents,
}: {
  bodiesRef: React.MutableRefObject<CosmicMixBody[]>;
  uiBodies: CosmicMixBody[];
  constantsRef: React.MutableRefObject<UniverseConstants>;
  visualOpts: MixVisualOptions;
  selectedId: string | null;
  cameraCmd: CameraCommand | null;
  onSelectBody: (id: string) => void;
  onPlaceAtAU: (posAU: Vec3) => void;
  onSnapshot: (bodies: CosmicMixBody[]) => void;
  onEvents: (events: CosmicMixEvent[]) => void;
}) {
  const ghostRef = useRef<THREE.Group>(null);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const lastSnapRef = useRef(0);
  const { camera } = useThree();

  const worldSpan = visualOpts.gridRadiusAU * 2 * WORLD_UNITS_PER_AU;
  const ringRadiusWorld = visualOpts.gridRadiusAU * WORLD_UNITS_PER_AU;
  const gridDivisions = Math.min(32, visualOpts.gridRadiusAU * 2);

  useEffect(() => {
    camera.far = Math.max(400, ringRadiusWorld * 6);
    camera.updateProjectionMatrix();
  }, [camera, ringRadiusWorld]);

  useEffect(() => {
    if (!cameraCmd || !controlsRef.current) return;
    const ctrl = controlsRef.current;
    if (cameraCmd.type === "fit-grid") {
      ctrl.target.set(0, 0, 0);
      camera.position.set(0, ringRadiusWorld * 0.95, ringRadiusWorld * 1.45);
      ctrl.update();
    } else if (cameraCmd.type === "focus-body" && cameraCmd.targetAU) {
      const tx = cameraCmd.targetAU[0] * WORLD_UNITS_PER_AU;
      const ty = cameraCmd.targetAU[1] * WORLD_UNITS_PER_AU;
      const tz = cameraCmd.targetAU[2] * WORLD_UNITS_PER_AU;
      ctrl.target.set(tx, ty, tz);
      camera.position.set(tx + 4.5, ty + 4.2, tz + 6.8);
      ctrl.update();
    }
  }, [cameraCmd, camera, ringRadiusWorld]);

  useFrame(({ clock }, dt) => {
    const stepDt = Math.min(dt, 0.04);
    if (!visualOpts.paused) {
      const { bodies, events } = stepCosmicMix(
        bodiesRef.current,
        constantsRef.current,
        stepDt * visualOpts.timeScaleYrPerSec,
        true,
        {
          gridRadiusAU: visualOpts.gridRadiusAU,
          boundaryMode: visualOpts.boundaryMode,
          collisionsEnabled: visualOpts.collisionsEnabled,
        }
      );
      bodiesRef.current = bodies;
      if (events.length > 0) onEvents(events);
    }

    if (clock.elapsedTime - lastSnapRef.current > 0.1) {
      lastSnapRef.current = clock.elapsedTime;
      onSnapshot(bodiesRef.current);
    }
  });

  const handlePlaneMove = (e: ThreeEvent<PointerEvent>) => {
    if (!visualOpts.placementEnabled || !ghostRef.current) return;
    ghostRef.current.visible = true;
    ghostRef.current.position.set(e.point.x, 0, e.point.z);
  };

  const handlePlaneClick = (e: ThreeEvent<MouseEvent>) => {
    if (!visualOpts.placementEnabled || e.delta > 6) return;
    e.stopPropagation();
    const posAU: Vec3 = [
      Math.round((e.point.x / WORLD_UNITS_PER_AU) * 100) / 100,
      0,
      Math.round((e.point.z / WORLD_UNITS_PER_AU) * 100) / 100,
    ];
    onPlaceAtAU(posAU);
  };

  const ringColor =
    visualOpts.boundaryMode === "contain"
      ? "#d4a96a"
      : visualOpts.boundaryMode === "auto-expand"
        ? "#a1a1aa"
        : "#3f3f46";

  return (
    <>
      <color attach="background" args={["#050608"]} />
      <ambientLight intensity={0.28} />
      <OrbitControls
        ref={controlsRef}
        enableDamping
        dampingFactor={0.07}
        minDistance={2.2}
        maxDistance={Math.max(52, ringRadiusWorld * 2.8)}
        maxPolarAngle={Math.PI * 0.48}
      />

      {/* Interactive Ecliptic Placement Plane */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        onPointerMove={handlePlaneMove}
        onPointerLeave={() => {
          if (ghostRef.current) ghostRef.current.visible = false;
        }}
        onClick={handlePlaneClick}
      >
        <planeGeometry args={[worldSpan * 1.4, worldSpan * 1.4]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <gridHelper
        key={`grid-${visualOpts.gridRadiusAU}`}
        args={[worldSpan, gridDivisions, "#27272a", "#141418"]}
        position={[0, -0.58, 0]}
      />

      {/* Grid Perimeter Boundary Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.52, 0]}>
        <ringGeometry args={[Math.max(0.5, ringRadiusWorld - 0.16), ringRadiusWorld, 128]} />
        <meshBasicMaterial
          color={ringColor}
          transparent
          opacity={visualOpts.boundaryMode === "open" ? 0.28 : 0.65}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      <SpacetimeWellMesh
        bodiesRef={bodiesRef}
        constantsRef={constantsRef}
        visible={visualOpts.showSpacetimeGrid}
        gridRadiusAU={visualOpts.gridRadiusAU}
      />

      <group ref={ghostRef} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.25, 0.34, 32]} />
          <meshBasicMaterial color="#f4f4f6" transparent opacity={0.85} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {uiBodies.map((body) => (
        <MixBodyVisual
          key={body.id}
          body={body}
          bodiesRef={bodiesRef}
          constantsRef={constantsRef}
          selected={selectedId === body.id}
          showTrails={visualOpts.showTrails}
          showHabitableZones={visualOpts.showHabitableZones}
          showRocheRings={visualOpts.showRocheRings}
          showVelocityVectors={visualOpts.showVelocityVectors}
          placementEnabled={visualOpts.placementEnabled}
          onSelect={onSelectBody}
        />
      ))}
    </>
  );
}

export function CosmicMixLab({
  aiPatch = null,
  authorName = "Observer",
}: {
  aiPatch?: CosmicMixAiPatch | null;
  authorName?: string;
} = {}) {
  const [constants, setConstants] = useState<UniverseConstants>(DEFAULT_UNIVERSE_CONSTANTS);
  const constantsRef = useRef<UniverseConstants>(constants);
  constantsRef.current = constants;

  const initialPreset = useMemo(() => buildMixPreset("solar-twin"), []);
  const bodiesRef = useRef<CosmicMixBody[]>(initialPreset);
  const [uiBodies, setUiBodies] = useState<CosmicMixBody[]>(initialPreset);
  const [activePresetId, setActivePresetId] = useState<MixPresetId>("solar-twin");
  const [selectedId, setSelectedId] = useState<string | null>("planet-gaia");
  const [activeBlueprintId, setActiveBlueprintId] = useState<string>("terrestrial");
  const [speedRatio, setSpeedRatio] = useState(1.0);
  const [placementEnabled, setPlacementEnabled] = useState(true);
  const [paused, setPaused] = useState(false);
  const [timeScaleYrPerSec, setTimeScaleYrPerSec] = useState(0.22);
  const [gridRadiusAU, setGridRadiusAU] = useState<number>(8);
  const [boundaryMode, setBoundaryMode] = useState<GridBoundaryMode>("auto-expand");
  const [collisionsEnabled, setCollisionsEnabled] = useState(true);
  const [showTrails, setShowTrails] = useState(true);
  const [showHabitableZones, setShowHabitableZones] = useState(true);
  const [showSpacetimeGrid, setShowSpacetimeGrid] = useState(true);
  const [showRocheRings, setShowRocheRings] = useState(false);
  const [showVelocityVectors, setShowVelocityVectors] = useState(true);
  const [cameraCmd, setCameraCmd] = useState<CameraCommand | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const [transitHistory, setTransitHistory] = useState<Array<{ idx: number; flux: number }>>([]);
  const [copiedShare, setCopiedShare] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [gallerySort, setGallerySort] = useState<"popular" | "life" | "recent">("popular");
  const [galleryItems, setGalleryItems] = useState<PublishedCosmicMix[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishTitle, setPublishTitle] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [eventsLog, setEventsLog] = useState<CosmicMixEvent[]>([
    { id: "init", message: "Click anywhere on the grid to spawn the active body blueprint.", severity: "info" },
  ]);
  const counterRef = useRef(1);
  const lastAiNonceRef = useRef(-1);
  const lastExpandAtRef = useRef(0);
  const transitTickRef = useRef(0);
  const didHydrateShareRef = useRef(false);

  const appendEvents = useCallback((newEvents: CosmicMixEvent[]) => {
    setEventsLog((prev) => [...newEvents, ...prev].slice(0, 4));
  }, []);

  const refreshGallery = useCallback(async (sortMode: "popular" | "life" | "recent") => {
    setGalleryLoading(true);
    setGalleryError(null);
    const res = await listCommunityMixes(sortMode, 18);
    if (res.ok && res.data) {
      setGalleryItems(res.data);
    } else {
      setGalleryError(res.error ?? "Could not fetch community universes.");
    }
    setGalleryLoading(false);
  }, []);

  useEffect(() => {
    if (!galleryOpen) return;
    void refreshGallery(gallerySort);
  }, [galleryOpen, gallerySort, refreshGallery]);

  // Hydrate shareable ?id=<shortCode> (Supabase) or legacy ?mix=... URL once on client mount
  useEffect(() => {
    if (didHydrateShareRef.current || typeof window === "undefined") return;
    didHydrateShareRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const shortCode = params.get("id");
    if (shortCode) {
      void fetchCosmicMixByShortCode(shortCode).then((res) => {
        if (!res.ok || !res.data) return;
        const m = res.data;
        bodiesRef.current = m.bodies;
        setUiBodies(m.bodies);
        setConstants(m.constants);
        setGridRadiusAU(m.gridRadiusAU);
        setBoundaryMode(m.boundaryMode);
        const first = m.bodies.find((b) => b.kind === "planet") ?? m.bodies[0] ?? null;
        setSelectedId(first?.id ?? null);
        setCameraCmd({ type: "fit-grid", nonce: Date.now() });
        appendEvents([{ id: `db-${m.id}`, message: `Loaded "${m.title}" by ${m.authorName}.`, severity: "info" }]);
      });
      return;
    }

    const raw = params.get("mix");
    if (!raw) return;
    const restored = decodeMixSharePayload(raw);
    if (!restored) return;
    bodiesRef.current = restored.bodies;
    setUiBodies(restored.bodies);
    setConstants(restored.constants);
    setGridRadiusAU(restored.gridRadiusAU);
    setBoundaryMode(restored.boundaryMode);
    const first = restored.bodies.find((b) => b.kind === "planet") ?? restored.bodies[0] ?? null;
    setSelectedId(first?.id ?? null);
    appendEvents([{ id: `url-${Date.now()}`, message: "Loaded shared Cosmic Mix configuration from URL.", severity: "info" }]);
  }, [appendEvents]);

  useEffect(() => {
    if (!aiPatch || aiPatch.nonce === lastAiNonceRef.current) return;
    lastAiNonceRef.current = aiPatch.nonce;
    if (aiPatch.preset) {
      const next = buildMixPreset(aiPatch.preset);
      bodiesRef.current = next;
      setUiBodies(next);
      setActivePresetId(aiPatch.preset);
      const firstPlanet = next.find((b) => b.kind === "planet") ?? next[0] ?? null;
      setSelectedId(firstPlanet?.id ?? null);
    }
    setConstants((prev) => ({
      gScale: aiPatch.gScale ?? prev.gScale,
      cScale: aiPatch.cScale ?? prev.cScale,
      luminosityScale: aiPatch.luminosityScale ?? prev.luminosityScale,
      lambdaScale: aiPatch.lambdaScale ?? prev.lambdaScale,
      radiationScale: aiPatch.radiationScale ?? prev.radiationScale,
    }));
    appendEvents([
      {
        id: `ai-${aiPatch.nonce}`,
        message: "Applied AI Copilot configuration to Cosmic Mix.",
        severity: "info",
      },
    ]);
  }, [aiPatch, appendEvents]);

  const handleSnapshot = useCallback(
    (bodies: CosmicMixBody[]) => {
      setUiBodies(bodies);
      const telemetry = computeSystemTelemetry(bodies, constantsRef.current);
      transitTickRef.current += 1;
      setTransitHistory((prev) =>
        [...prev, { idx: transitTickRef.current, flux: Number(telemetry.transitFlux.toFixed(5)) }].slice(-36)
      );

      if (
        boundaryMode === "auto-expand" &&
        telemetry.maxBodyRadiusAU > gridRadiusAU * 0.9 &&
        gridRadiusAU < 64
      ) {
        const now = Date.now();
        if (now - lastExpandAtRef.current > 700) {
          lastExpandAtRef.current = now;
          const nextTier = GRID_RADIUS_TIERS.find((t) => t > gridRadiusAU) ?? 64;
          setGridRadiusAU(nextTier);
          appendEvents([
            {
              id: `expand-${now}`,
              message: `Auto-expanded simulation grid to ±${nextTier} AU to track escaping orbits.`,
              severity: "info",
            },
          ]);
        }
      }
    },
    [boundaryMode, gridRadiusAU, appendEvents]
  );

  const selectedBody = useMemo(
    () => uiBodies.find((b) => b.id === selectedId) ?? null,
    [uiBodies, selectedId]
  );

  const selectedDiagnostics = useMemo(() => {
    if (!selectedBody) return null;
    return computeBodyOrbitDiagnostics(selectedBody, uiBodies, constants);
  }, [selectedBody, uiBodies, constants]);

  const systemTelemetry = useMemo(
    () => computeSystemTelemetry(uiBodies, constants),
    [uiBodies, constants]
  );

  const lifeReport = useMemo(() => {
    if (!selectedBody || selectedBody.kind !== "planet") return null;
    return evaluatePlanetaryLife(selectedBody, uiBodies, constants);
  }, [selectedBody, uiBodies, constants]);

  const mlInsights = useMemo(() => {
    if (!selectedBody || selectedBody.kind !== "planet" || !lifeReport) return null;
    return {
      exoTwin: matchExoplanetTwin(selectedBody, lifeReport),
      stability: predictOrbitalStabilityML(selectedBody, uiBodies, constants),
    };
  }, [selectedBody, lifeReport, uiBodies, constants]);

  const selectGridTier = (nextAU: number) => {
    setGridRadiusAU(nextAU);
    setCameraCmd({ type: "fit-grid", nonce: Date.now() });
    appendEvents([
      {
        id: `grid-${Date.now()}`,
        message: `Resized simulation grid to ±${nextAU} AU.`,
        severity: "info",
      },
    ]);
  };

  const stepGridTier = (dir: -1 | 1) => {
    const idx = GRID_RADIUS_TIERS.indexOf(gridRadiusAU as (typeof GRID_RADIUS_TIERS)[number]);
    const currentIdx = idx === -1 ? 1 : idx;
    const nextIdx = Math.max(0, Math.min(GRID_RADIUS_TIERS.length - 1, currentIdx + dir));
    const nextTier = GRID_RADIUS_TIERS[nextIdx];
    if (nextTier !== undefined && nextTier !== gridRadiusAU) {
      selectGridTier(nextTier);
    }
  };

  const loadPreset = (preset: MixPresetId) => {
    const next = buildMixPreset(preset);
    bodiesRef.current = next;
    setUiBodies(next);
    setActivePresetId(preset);
    setTransitHistory([]);
    const firstPlanet = next.find((b) => b.kind === "planet") ?? next[0] ?? null;
    setSelectedId(firstPlanet?.id ?? null);
    setCameraCmd({ type: "fit-grid", nonce: Date.now() });
    appendEvents([{ id: `pre-${Date.now()}`, message: `Loaded sandbox preset: ${preset.replace("-", " ")}.`, severity: "info" }]);
  };

  const placeBodyAt = (posAU: Vec3) => {
    const bp = MIX_BLUEPRINTS.find((b) => b.id === activeBlueprintId) ?? MIX_BLUEPRINTS[3]!;
    counterRef.current += 1;
    const id = `${bp.id}-${100 + counterRef.current}`;
    const nextBody = bp.create(id, posAU, bodiesRef.current, constantsRef.current, speedRatio);
    const updated = [...bodiesRef.current, nextBody];
    bodiesRef.current = updated;
    setUiBodies(updated);
    setSelectedId(id);
    const r = Math.hypot(posAU[0], posAU[2]).toFixed(2);
    appendEvents([
      {
        id: `add-${id}`,
        message: `Placed ${nextBody.name} at r = ${r} AU (${Math.round(speedRatio * 100)}% circular v).`,
        severity: "info",
      },
    ]);
  };

  const mutateSelected = (patch: Partial<CosmicMixBody>) => {
    if (!selectedId) return;
    const updated = bodiesRef.current.map((b) => (b.id === selectedId ? { ...b, ...patch } : b));
    bodiesRef.current = updated;
    setUiBodies(updated);
  };

  const circularizeSelected = () => {
    if (!selectedId) return;
    const target = bodiesRef.current.find((b) => b.id === selectedId);
    if (!target) return;
    const others = bodiesRef.current.filter((b) => b.id !== selectedId);
    const vel = computeCircularOrbitVelocity(target.posAU, others, constantsRef.current, 1.0);
    mutateSelected({ velAUYr: vel });
    appendEvents([{ id: `circ-${Date.now()}`, message: `Circularized orbit of ${target.name}.`, severity: "info" }]);
  };

  const scaleSelectedVelocity = (factor: number, label: string) => {
    if (!selectedId) return;
    const target = bodiesRef.current.find((b) => b.id === selectedId);
    if (!target) return;
    mutateSelected({
      velAUYr: [
        target.velAUYr[0] * factor,
        target.velAUYr[1] * factor,
        target.velAUYr[2] * factor,
      ],
    });
    appendEvents([{ id: `thr-${Date.now()}`, message: `${label} applied to ${target.name}.`, severity: "info" }]);
  };

  const handleCopyShareLink = async () => {
    if (typeof window === "undefined") return;
    const encoded = encodeMixSharePayload({
      constants,
      gridRadiusAU,
      boundaryMode,
      bodies: bodiesRef.current,
    });
    const shareUrl = `${window.location.origin}/cosmicMix?mix=${encoded}`;
    try {
      await navigator.clipboard?.writeText(shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
      appendEvents([{ id: `share-${Date.now()}`, message: "Copied shareable /cosmicMix URL to clipboard.", severity: "info" }]);
    } catch {
      appendEvents([{ id: `share-err-${Date.now()}`, message: "Share URL ready in address query format.", severity: "warn" }]);
    }
  };

  const handlePublishMix = async () => {
    if (publishing) return;
    setPublishing(true);
    setPublishError(null);
    const titleToUse = publishTitle.trim() || `${activePresetId.replace("-", " ")} System`;
    const res = await publishCosmicMix({
      title: titleToUse,
      authorName,
      constants,
      gridRadiusAU,
      boundaryMode,
      bodies: bodiesRef.current,
    });
    setPublishing(false);
    if (!res.ok || !res.data) {
      setPublishError(res.error ?? "Failed to publish Cosmic Mix.");
      return;
    }
    const shortUrl =
      typeof window !== "undefined" ? `${window.location.origin}/cosmicMix?id=${res.data.shortCode}` : "";
    if (shortUrl) {
      try {
        await navigator.clipboard?.writeText(shortUrl);
      } catch {
        // Ignore clipboard errors cleanly
      }
    }
    setPublishOpen(false);
    setPublishTitle("");
    appendEvents([
      {
        id: `pub-${res.data.id}`,
        message: `Published "${res.data.title}" (${res.data.shortCode}) — short URL copied!`,
        severity: "info",
      },
    ]);
    if (galleryOpen) void refreshGallery(gallerySort);
  };

  const handleLoadCommunityMix = (mix: PublishedCosmicMix) => {
    bodiesRef.current = mix.bodies;
    setUiBodies(mix.bodies);
    setConstants(mix.constants);
    setGridRadiusAU(mix.gridRadiusAU);
    setBoundaryMode(mix.boundaryMode);
    const first = mix.bodies.find((b) => b.kind === "planet") ?? mix.bodies[0] ?? null;
    setSelectedId(first?.id ?? null);
    setTransitHistory([]);
    setCameraCmd({ type: "fit-grid", nonce: Date.now() });
    setGalleryOpen(false);
    appendEvents([{ id: `load-${mix.id}`, message: `Loaded "${mix.title}" by ${mix.authorName}.`, severity: "info" }]);
  };

  const handleStarCommunityMix = async (mixId: string) => {
    const res = await starCommunityMix(mixId);
    if (res.ok && res.data !== undefined) {
      setGalleryItems((prev) =>
        prev.map((m) => (m.id === mixId ? { ...m, starsCount: res.data! } : m))
      );
    }
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    const updated = bodiesRef.current.filter((b) => b.id !== selectedId);
    bodiesRef.current = updated;
    setUiBodies(updated);
    setSelectedId(updated[0]?.id ?? null);
  };

  const gValueFormatted = (G_SI * constants.gScale).toExponential(2);
  const cValueFormatted = Math.round(C_SI_KM_S * constants.cScale).toLocaleString();

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#050608] pt-14">
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Sidebar: Physics Constants & System Builder */}
        <aside className="z-20 flex w-full shrink-0 flex-col divide-y divide-white/[0.06] overflow-y-auto border-b border-white/[0.08] bg-[#090b10] lg:w-[308px] lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-2 px-4 py-3.5">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">Cosmic Mix</h2>
              <p className="font-mono text-[10px] text-zinc-500">
                Constants · N-Body Orbits · Habitability
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={paused ? "Resume simulation" : "Pause simulation"}
                onClick={() => setPaused((p) => !p)}
                className="grid size-7 place-items-center rounded-md border border-white/[0.08] bg-white/[0.03] text-zinc-200 transition-colors hover:bg-white/[0.09]"
              >
                {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
              </button>
              <button
                type="button"
                aria-label="Copy shareable cosmic mix URL"
                title="Copy shareable /cosmicMix link"
                onClick={handleCopyShareLink}
                className="grid size-7 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
              >
                {copiedShare ? <Check className="size-3.5 text-emerald-300" /> : <Copy className="size-3.5" />}
              </button>
              <button
                type="button"
                aria-label="Reset constants to our universe"
                title="Reset G, c, L, Lambda to real-universe values"
                onClick={() => setConstants(DEFAULT_UNIVERSE_CONSTANTS)}
                className="grid size-7 place-items-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
              >
                <RotateCcw className="size-3.5" />
              </button>
            </div>
          </div>

          {/* Sandbox Presets */}
          <div className="px-4 py-3">
            <p className="mb-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
              Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["solar-twin", "Solar Twin"],
                  ["binary-dancers", "Binary Stars"],
                  ["black-hole-world", "Black Hole"],
                  ["trappist-compact", "Red Dwarf"],
                  ["three-body", "Chaotic 3-Body"],
                  ["hot-jupiter", "Hot Jupiter"],
                  ["empty-void", "Blank"],
                ] as const
              ).map(([id, label]) => {
                const active = activePresetId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => loadPreset(id)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-white/25 bg-white/[0.11] text-white"
                        : "border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/[0.16] hover:text-zinc-100"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fundamental Constants Sliders */}
          <div className="space-y-2.5 px-4 py-3">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
              Physical Constants
            </p>
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300">Gravity (G)</span>
                <span className="font-mono text-[10px] tabular-nums text-zinc-100">{constants.gScale.toFixed(2)}× · {gValueFormatted}</span>
              </div>
              <input
                type="range"
                aria-label="Gravitational constant G"
                min={0.1}
                max={4.5}
                step={0.05}
                value={constants.gScale}
                onChange={(e) => setConstants((c) => ({ ...c, gScale: Number(e.target.value) }))}
                className="cosmic-scrubber mt-1.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300">Speed of Light (c)</span>
                <span className="font-mono text-[10px] tabular-nums text-zinc-100">{constants.cScale.toFixed(constants.cScale < 0.1 ? 3 : 2)}× · {cValueFormatted} km/s</span>
              </div>
              <input
                type="range"
                aria-label="Speed of light c"
                min={Math.log10(0.002)}
                max={Math.log10(3.0)}
                step={0.02}
                value={Math.log10(constants.cScale)}
                onChange={(e) => setConstants((c) => ({ ...c, cScale: Math.pow(10, Number(e.target.value)) }))}
                className="cosmic-scrubber mt-1.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300">Stellar Luminosity (L)</span>
                <span className="font-mono text-[10px] tabular-nums text-zinc-100">{constants.luminosityScale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                aria-label="Stellar luminosity multiplier"
                min={0.15}
                max={4.0}
                step={0.05}
                value={constants.luminosityScale}
                onChange={(e) => setConstants((c) => ({ ...c, luminosityScale: Number(e.target.value) }))}
                className="cosmic-scrubber mt-1.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300">Dark Energy (Λ)</span>
                <span className="font-mono text-[10px] tabular-nums text-zinc-100">{constants.lambdaScale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                aria-label="Cosmological expansion Lambda"
                min={-0.6}
                max={2.4}
                step={0.05}
                value={constants.lambdaScale}
                onChange={(e) => setConstants((c) => ({ ...c, lambdaScale: Number(e.target.value) }))}
                className="cosmic-scrubber mt-1.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300">Cosmic Radiation</span>
                <span className="font-mono text-[10px] tabular-nums text-zinc-100">{constants.radiationScale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                aria-label="Radiation stress multiplier"
                min={0.2}
                max={3.5}
                step={0.05}
                value={constants.radiationScale}
                onChange={(e) => setConstants((c) => ({ ...c, radiationScale: Number(e.target.value) }))}
                className="cosmic-scrubber mt-1.5 w-full"
              />
            </div>
          </div>

          {/* Place Anywhere Object Palette */}
          <div className="space-y-2.5 px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
                Body Spawner
              </span>
              <button
                type="button"
                aria-pressed={placementEnabled}
                onClick={() => setPlacementEnabled((v) => !v)}
                className={`rounded border px-2 py-0.5 font-mono text-[9px] uppercase transition-colors ${
                  placementEnabled
                    ? "border-white/25 bg-white/[0.1] text-white"
                    : "border-white/[0.08] bg-white/[0.02] text-zinc-400"
                }`}
              >
                {placementEnabled ? "Placement On" : "Inspect Mode"}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {MIX_BLUEPRINTS.map((bp) => {
                const active = activeBlueprintId === bp.id;
                return (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => {
                      setActiveBlueprintId(bp.id);
                      setPlacementEnabled(true);
                    }}
                    className={`rounded-md border px-2.5 py-1.5 text-left transition-colors ${
                      active
                        ? "border-white/25 bg-white/[0.1] text-white"
                        : "border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/[0.16] hover:text-zinc-100"
                    }`}
                  >
                    <p className="truncate text-[11px] font-medium">{bp.label}</p>
                    <p className="truncate font-mono text-[9px] text-zinc-500">{bp.subtitle}</p>
                  </button>
                );
              })}
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-400">Launch Orbit Speed</span>
                <span className="font-mono text-[10px] tabular-nums text-zinc-200">{Math.round(speedRatio * 100)}% v_circ</span>
              </div>
              <input
                type="range"
                aria-label="Initial orbital velocity ratio"
                min={0}
                max={1.55}
                step={0.05}
                value={speedRatio}
                onChange={(e) => setSpeedRatio(Number(e.target.value))}
                className="cosmic-scrubber mt-1.5 w-full"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 pt-0.5">
              {[
                ["Trails", showTrails, () => setShowTrails((v) => !v)],
                ["Goldilocks", showHabitableZones, () => setShowHabitableZones((v) => !v)],
                ["Gravity Grid", showSpacetimeGrid, () => setShowSpacetimeGrid((v) => !v)],
                ["Roche Limit", showRocheRings, () => setShowRocheRings((v) => !v)],
                ["Vectors", showVelocityVectors, () => setShowVelocityVectors((v) => !v)],
                ["Mergers", collisionsEnabled, () => setCollisionsEnabled((v) => !v)],
              ].map(([label, state, toggle]) => (
                <button
                  key={label as string}
                  type="button"
                  onClick={toggle as () => void}
                  className={`rounded border py-1 font-mono text-[9px] uppercase transition-colors ${
                    state
                      ? "border-white/[0.16] bg-white/[0.1] text-white"
                      : "border-transparent bg-white/[0.02] text-zinc-500 hover:text-zinc-200"
                  }`}
                >
                  {label as string}
                </button>
              ))}
            </div>
          </div>

          {/* Expandable Grid & Boundary Containment */}
          <div className="space-y-2.5 px-4 py-3">
            <div className="flex items-center justify-between font-mono text-[9.5px] uppercase">
              <span className="tracking-[0.14em] text-zinc-500">Grid Radius</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Shrink grid radius"
                  disabled={gridRadiusAU <= 4}
                  onClick={() => stepGridTier(-1)}
                  className="rounded border border-white/[0.1] bg-white/[0.03] p-1 text-zinc-300 hover:border-white/25 disabled:opacity-35"
                >
                  <Minus className="size-2.5" />
                </button>
                <span className="min-w-[48px] text-center font-medium tabular-nums text-zinc-100">
                  ±{gridRadiusAU} AU
                </span>
                <button
                  type="button"
                  aria-label="Expand grid radius"
                  disabled={gridRadiusAU >= 64}
                  onClick={() => stepGridTier(1)}
                  className="rounded border border-white/[0.1] bg-white/[0.03] p-1 text-zinc-300 hover:border-white/25 disabled:opacity-35"
                >
                  <Plus className="size-2.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1">
              {GRID_RADIUS_TIERS.map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => selectGridTier(tier)}
                  className={`rounded py-1 font-mono text-[9.5px] tabular-nums transition-colors ${
                    gridRadiusAU === tier
                      ? "bg-white/[0.12] text-white"
                      : "bg-white/[0.02] text-zinc-500 hover:text-zinc-200"
                  }`}
                >
                  {tier} AU
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ["auto-expand", "Auto-Expand"],
                  ["contain", "Contain Wall"],
                  ["open", "Open Void"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setBoundaryMode(mode)}
                  className={`rounded py-1 font-mono text-[9px] uppercase transition-colors ${
                    boundaryMode === mode
                      ? mode === "contain"
                        ? "border border-amber-300/40 bg-amber-300/10 text-amber-200"
                        : "bg-white/[0.11] text-white"
                      : "bg-white/[0.02] text-zinc-500 hover:text-zinc-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between px-4 py-3 font-mono text-[10px] text-zinc-500">
            <span>Sim Speed</span>
            <div className="flex gap-1">
              {[0.1, 0.22, 0.6, 1.4].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setTimeScaleYrPerSec(spd)}
                  className={`rounded px-1.5 py-0.5 tabular-nums transition-colors ${
                    timeScaleYrPerSec === spd ? "bg-white/[0.12] text-white" : "bg-white/[0.02] hover:text-zinc-200"
                  }`}
                >
                  {spd} yr/s
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Center 3D Gravitational Viewport */}
        <div className="relative min-h-[340px] flex-1">
          {!canvasReady ? <PageLoader variant="viewport" label="Building gravity arena..." /> : null}
          <Canvas
            camera={{ fov: 46, position: [0, 14, 21], near: 0.05, far: 1600 }}
            onCreated={() => setCanvasReady(true)}
          >
            <CosmicMixScene
              bodiesRef={bodiesRef}
              uiBodies={uiBodies}
              constantsRef={constantsRef}
              visualOpts={{
                paused,
                timeScaleYrPerSec,
                showTrails,
                showHabitableZones,
                showSpacetimeGrid,
                showRocheRings,
                showVelocityVectors,
                placementEnabled,
                gridRadiusAU,
                boundaryMode,
                collisionsEnabled,
              }}
              selectedId={selectedId}
              cameraCmd={cameraCmd}
              onSelectBody={setSelectedId}
              onPlaceAtAU={placeBodyAt}
              onSnapshot={handleSnapshot}
              onEvents={appendEvents}
            />
          </Canvas>

          {/* Top Canvas Mode Banner */}
          <div className="pointer-events-none absolute left-4 top-3.5 z-10 flex flex-wrap items-center gap-1.5">
            <span className="rounded-md border border-white/[0.08] bg-[#090b10]/88 px-2.5 py-1 font-mono text-[9.5px] text-zinc-200 backdrop-blur-md">
              {placementEnabled ? `Place: ${activeBlueprintId}` : "Inspect Mode"}
            </span>
            <span className="rounded-md border border-white/[0.08] bg-[#090b10]/88 px-2.5 py-1 font-mono text-[9.5px] tabular-nums text-zinc-400 backdrop-blur-md">
              {uiBodies.length} bodies · ±{gridRadiusAU} AU · {boundaryMode === "contain" ? "Contain" : boundaryMode === "auto-expand" ? "Auto-Expand" : "Open"}
            </span>
          </div>

          {/* Top-Right Viewport Framing & Backend Registry Controls */}
          <div className="absolute right-4 top-3.5 z-10 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPublishOpen((p) => !p);
                setPublishError(null);
              }}
              className="flex h-7 items-center gap-1 rounded-md border border-white/[0.12] bg-zinc-100 px-2.5 font-mono text-[9.5px] font-semibold text-zinc-950 transition-colors hover:bg-white"
            >
              <Upload className="size-3" />
              Publish
            </button>
            <button
              type="button"
              onClick={() => setGalleryOpen((g) => !g)}
              className={`flex h-7 items-center gap-1 rounded-md border px-2.5 font-mono text-[9.5px] backdrop-blur-md transition-colors ${
                galleryOpen
                  ? "border-white/30 bg-white/[0.14] text-white"
                  : "border-white/[0.08] bg-[#090b10]/88 text-zinc-200 hover:border-white/25 hover:text-white"
              }`}
            >
              <Globe className="size-3 text-zinc-400" />
              Gallery
            </button>
            <button
              type="button"
              onClick={() => setCameraCmd({ type: "fit-grid", nonce: Date.now() })}
              className="flex h-7 items-center gap-1 rounded-md border border-white/[0.08] bg-[#090b10]/88 px-2.5 font-mono text-[9.5px] text-zinc-200 backdrop-blur-md transition-colors hover:border-white/25 hover:text-white"
            >
              <Maximize2 className="size-3 text-zinc-400" />
              Fit ±{gridRadiusAU} AU
            </button>
            <button
              type="button"
              disabled={!selectedBody}
              onClick={() => {
                if (!selectedBody) return;
                setCameraCmd({
                  type: "focus-body",
                  targetAU: [...selectedBody.posAU],
                  nonce: Date.now(),
                });
              }}
              className="flex h-7 items-center gap-1 rounded-md border border-white/[0.08] bg-[#090b10]/88 px-2.5 font-mono text-[9.5px] text-zinc-200 backdrop-blur-md transition-colors hover:border-white/25 hover:text-white disabled:opacity-40"
            >
              <Crosshair className="size-3 text-zinc-400" />
              Focus
            </button>
            <button
              type="button"
              onClick={() => loadPreset(activePresetId)}
              className="flex h-7 items-center gap-1 rounded-md border border-white/[0.08] bg-[#090b10]/88 px-2.5 font-mono text-[9.5px] text-zinc-400 backdrop-blur-md transition-colors hover:border-white/25 hover:text-zinc-100"
            >
              <RotateCcw className="size-3" />
              Reset
            </button>
          </div>

          {/* Publish Short-URL Popover */}
          {publishOpen ? (
            <div className="absolute right-4 top-12 z-20 w-72 rounded-lg border border-white/[0.1] bg-[#0a0c10]/96 p-3.5 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  Publish to Registry
                </p>
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="text-zinc-500 hover:text-white"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <Input
                value={publishTitle}
                onChange={(e) => setPublishTitle(e.target.value)}
                placeholder="Name this star system..."
                maxLength={48}
                className="mt-2.5 h-8 border-white/[0.1] bg-white/[0.03] text-xs text-zinc-100"
              />
              {publishError ? (
                <p className="mt-2 text-[11px] text-rose-300">{publishError}</p>
              ) : null}
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublishMix()}
                className="mt-2.5 flex h-8 w-full items-center justify-center rounded-md bg-zinc-100 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
              >
                {publishing ? "Publishing..." : "Publish & Copy Short URL"}
              </button>
            </div>
          ) : null}

          {/* Community Cosmic Mix Registry Panel */}
          {galleryOpen ? (
            <div className="absolute inset-y-3 right-3 z-20 flex w-[calc(100%-24px)] max-w-[360px] flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#0a0c10]/96 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
                <div>
                  <p className="font-display text-sm font-semibold text-white">Community Universes</p>
                  <p className="font-mono text-[9.5px] text-zinc-500">Load & remix custom systems</p>
                </div>
                <button
                  type="button"
                  aria-label="Close community gallery"
                  onClick={() => setGalleryOpen(false)}
                  className="grid size-7 place-items-center rounded-md text-zinc-500 hover:bg-white/[0.06] hover:text-white"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 border-b border-white/[0.07] px-2 pt-1">
                {[
                  { id: "popular" as const, label: "Top Starred" },
                  { id: "life" as const, label: "Best Life %" },
                  { id: "recent" as const, label: "Recent" },
                ].map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setGallerySort(tabItem.id)}
                    className={`border-b-2 py-2 text-[11px] font-medium transition-colors ${
                      gallerySort === tabItem.id
                        ? "border-white text-white"
                        : "border-transparent text-zinc-500 hover:text-zinc-200"
                    }`}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
                {galleryLoading ? (
                  <PageLoader variant="inline" label="Loading universes..." />
                ) : galleryError ? (
                  <p className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3 text-xs text-zinc-400">
                    {galleryError}
                  </p>
                ) : galleryItems.length === 0 ? (
                  <p className="py-8 text-center text-xs text-zinc-500">
                    No published universes yet — be the first to publish!
                  </p>
                ) : (
                  galleryItems.map((mix) => (
                    <div
                      key={mix.id}
                      className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-3 transition-colors hover:border-white/[0.16]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">{mix.title}</p>
                          <p className="mt-0.5 font-mono text-[9.5px] text-zinc-500">
                            by {mix.authorName} · {mix.bodyCount} bodies · ±{mix.gridRadiusAU} AU
                          </p>
                        </div>
                        <span className="shrink-0 rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums text-emerald-300">
                          {mix.bestLifePct}% life
                        </span>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleStarCommunityMix(mix.id)}
                          className="flex h-7 items-center gap-1 rounded border border-white/[0.08] bg-white/[0.03] px-2 font-mono text-[9.5px] tabular-nums text-zinc-300 hover:border-white/25 hover:text-white"
                        >
                          <Star className="size-3" />
                          <span>{mix.starsCount}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoadCommunityMix(mix)}
                          className="h-7 rounded bg-zinc-100 px-3 text-[11px] font-semibold text-zinc-950 hover:bg-white"
                        >
                          Load System
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {/* Bottom-Right Live System Telemetry & Exoplanet Transit Photometry */}
          <div className="pointer-events-none absolute bottom-3.5 right-4 z-10 hidden w-60 rounded-lg border border-white/[0.08] bg-[#090b10]/90 p-3 backdrop-blur-xl sm:block">
            <div className="flex items-center justify-between font-mono text-[9px] uppercase text-zinc-500">
              <span>Transit Flux (+Z)</span>
              <span className={systemTelemetry.transitBodyName ? "font-medium text-amber-200" : "tabular-nums text-zinc-300"}>
                {systemTelemetry.transitBodyName
                  ? `Transit: ${systemTelemetry.transitBodyName}`
                  : `${(systemTelemetry.transitFlux * 100).toFixed(2)}%`}
              </span>
            </div>
            <div className="mt-1.5 h-[50px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={transitHistory}>
                  <YAxis domain={["auto", 1.002]} hide />
                  <Line
                    type="monotone"
                    dataKey="flux"
                    stroke="#e4e4e7"
                    strokeWidth={1.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-1.5 flex items-center justify-between font-mono text-[9px] tabular-nums text-zinc-500">
              <span>ΣM {systemTelemetry.totalMassMsun.toFixed(2)} M☉</span>
              <span className={systemTelemetry.totalEnergyApprox < 0 ? "text-emerald-300/90" : "text-amber-200/90"}>
                {systemTelemetry.totalEnergyApprox < 0 ? "Bound System" : "Unbound E ≥ 0"}
              </span>
            </div>
          </div>

          {/* Bottom Event Log Feed & Attribution */}
          <div className="pointer-events-none absolute bottom-3.5 left-4 z-10 max-w-md space-y-1">
            {eventsLog.slice(0, 2).map((ev) => (
              <div
                key={ev.id}
                className={`rounded-md border border-white/[0.08] bg-[#090b10]/88 px-2.5 py-1 font-mono text-[9.5px] backdrop-blur-md ${
                  ev.severity === "critical" ? "border-rose-400/40 text-rose-300" : "text-zinc-400"
                }`}
              >
                {ev.message}
              </div>
            ))}
            <div className="pointer-events-auto pt-1">
              <CopyrightLink variant="pill" />
            </div>
          </div>
        </div>

        {/* Right Inspector: Planet Life Probability & Body Tuning */}
        {selectedBody ? (
          <aside className="z-20 flex w-full shrink-0 flex-col gap-3.5 overflow-y-auto border-t border-white/[0.08] bg-[#090b10] p-4 lg:w-[336px] lg:border-l lg:border-t-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  value={selectedBody.name}
                  aria-label="Rename selected body"
                  onChange={(e) => mutateSelected({ name: e.target.value })}
                  className="h-8 border-white/[0.09] bg-white/[0.03] font-display text-sm font-semibold text-white"
                />
              </div>
              <button
                type="button"
                aria-label="Delete selected body"
                onClick={deleteSelected}
                className="grid size-8 shrink-0 place-items-center rounded-md text-zinc-500 transition-colors hover:bg-white/[0.06] hover:text-rose-300"
              >
                <Trash2 className="size-4" />
              </button>
            </div>

            {selectedDiagnostics ? (
              <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                  <span className="text-[9px] uppercase text-zinc-500">Speed</span>
                  <p className="mt-0.5 font-medium tabular-nums text-zinc-100">
                    {selectedDiagnostics.speedKmS.toFixed(1)} km/s
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                  <span className="text-[9px] uppercase text-zinc-500">
                    {selectedDiagnostics.primaryName ? `Orbit (${selectedDiagnostics.primaryName})` : "Origin Dist"}
                  </span>
                  <p className="mt-0.5 font-medium tabular-nums text-zinc-100">
                    {selectedDiagnostics.distancePrimaryAU.toFixed(2)} AU
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                  <span className="text-[9px] uppercase text-zinc-500">Period / e</span>
                  <p className="mt-0.5 font-medium tabular-nums text-zinc-100">
                    {selectedDiagnostics.periodYr !== null
                      ? `${selectedDiagnostics.periodYr.toFixed(2)} yr`
                      : "Open"}
                    {selectedDiagnostics.eccentricity !== null
                      ? ` · e=${selectedDiagnostics.eccentricity.toFixed(2)}`
                      : ""}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2">
                  <span className="text-[9px] uppercase text-zinc-500">State</span>
                  <p className={`mt-0.5 font-medium ${selectedDiagnostics.isBound ? "text-emerald-300/90" : "text-rose-300"}`}>
                    {selectedDiagnostics.isBound ? "Bound Orbit" : "Escaping"}
                  </p>
                </div>
              </div>
            ) : null}

            {selectedBody.kind === "planet" && lifeReport ? (
              <div className="space-y-3.5 rounded-lg border border-white/[0.08] bg-white/[0.02] p-3.5">
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                  <div>
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
                      Probability of Life
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-zinc-200">
                      {lifeReport.biosphereVerdict}
                    </p>
                  </div>
                  <div
                    className={`rounded-md border px-2.5 py-1 font-display text-xl font-semibold tabular-nums ${
                      lifeReport.lifeProbabilityPct >= 65
                        ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
                        : lifeReport.lifeProbabilityPct >= 25
                          ? "border-amber-300/35 bg-amber-300/10 text-amber-200"
                          : "border-rose-400/35 bg-rose-400/10 text-rose-300"
                    }`}
                  >
                    {lifeReport.lifeProbabilityPct}%
                  </div>
                </div>

                {/* Live Environmental Diagnostics */}
                <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
                  <div className="rounded-md border border-white/[0.06] bg-white/[0.02] p-2">
                    <span className="text-[9px] text-zinc-500">Surface Temp</span>
                    <p className="mt-0.5 font-medium tabular-nums text-zinc-100">
                      {Math.round(lifeReport.surfaceTempC)}°C ({Math.round(lifeReport.surfaceTempK)} K)
                    </p>
                  </div>
                  <div className="rounded-md border border-white/[0.06] bg-white/[0.02] p-2">
                    <span className="text-[9px] text-zinc-500">Escape Speed (G)</span>
                    <p className="mt-0.5 font-medium tabular-nums text-zinc-100">
                      {lifeReport.escapeVelocityKmS.toFixed(1)} km/s
                    </p>
                  </div>
                  <div className="rounded-md border border-white/[0.06] bg-white/[0.02] p-2">
                    <span className="text-[9px] text-zinc-500">Stellar Flux</span>
                    <p className="mt-0.5 font-medium tabular-nums text-zinc-100">
                      {lifeReport.stellarFluxEarth.toFixed(2)} S⊕
                    </p>
                  </div>
                  <div className="rounded-md border border-white/[0.06] bg-white/[0.02] p-2">
                    <span className="text-[9px] text-zinc-500">Time Dilation τ/t</span>
                    <p className="mt-0.5 font-medium tabular-nums text-zinc-100">
                      {(lifeReport.timeDilationRate * 100).toFixed(2)}%
                    </p>
                  </div>
                </div>

                {/* Factor Bars */}
                <div className="space-y-2">
                  {[
                    ["Temperature Window", lifeReport.factors.temperature],
                    ["Atmosphere Retention", lifeReport.factors.atmosphere],
                    ["Radiation Shield", lifeReport.factors.radiation],
                    ["Orbital Stability", lifeReport.factors.stability],
                  ].map(([label, pct]) => (
                    <div key={label as string} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400">
                        <span>{label as string}</span>
                        <span className="font-mono text-[10px] tabular-nums text-zinc-200">{pct as number}%</span>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-zinc-200 transition-all"
                          style={{ width: `${pct as number}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {lifeReport.notes.length > 0 ? (
                  <ul className="space-y-1 border-t border-white/[0.06] pt-2.5 text-[11px] leading-4 text-zinc-400">
                    {lifeReport.notes.map((n) => (
                      <li key={n}>• {n}</li>
                    ))}
                  </ul>
                ) : null}

                {mlInsights ? (
                  <div className="space-y-1.5 rounded-lg border border-white/[0.07] bg-white/[0.02] p-2.5 font-mono text-[10px]">
                    <p className="text-[9px] uppercase tracking-[0.12em] text-zinc-500">
                      ML Exoplanet & Chaos Model
                    </p>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Nearest Twin</span>
                      <span className="font-medium text-zinc-100">
                        {mlInsights.exoTwin.twin.name} ({mlInsights.exoTwin.similarityPct}%)
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">10-Myr Stability</span>
                      <span
                        className={`font-medium ${
                          mlInsights.stability.survivalPct >= 75
                            ? "text-emerald-300"
                            : mlInsights.stability.survivalPct >= 45
                              ? "text-amber-200"
                              : "text-rose-300"
                        }`}
                      >
                        {mlInsights.stability.regime} · {mlInsights.stability.survivalPct}%
                      </span>
                    </div>
                    <p className="text-[9px] text-zinc-500">
                      Lyapunov divergence: {mlInsights.stability.lyapunovDivergenceAU} AU · {mlInsights.exoTwin.twin.note}
                    </p>
                  </div>
                ) : null}

                {/* Planet Bio-Engineering Sliders */}
                <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-zinc-500">
                    Planet Engineering
                  </p>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-300">Planet Mass</span>
                      <span className="font-mono text-[10px] tabular-nums text-zinc-100">
                        {(selectedBody.massMsun / EARTH_MASS_IN_SOLAR).toFixed(1)} M⊕
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Planet mass in Earth masses"
                      min={0.1}
                      max={25}
                      step={0.1}
                      value={Math.max(0.1, Math.min(25, selectedBody.massMsun / EARTH_MASS_IN_SOLAR))}
                      onChange={(e) => {
                        const mEarth = Number(e.target.value);
                        mutateSelected({
                          massMsun: mEarth * EARTH_MASS_IN_SOLAR,
                          displayRadiusAU: Math.min(0.24, Math.max(0.06, 0.088 * Math.cbrt(mEarth))),
                        });
                      }}
                      className="cosmic-scrubber mt-1.5 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-300">Atmosphere</span>
                      <span className="font-mono text-[10px] tabular-nums text-zinc-100">{(selectedBody.atmosphereBar ?? 1).toFixed(2)} bar</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={0.05}
                      value={selectedBody.atmosphereBar ?? 1}
                      onChange={(e) => mutateSelected({ atmosphereBar: Number(e.target.value) })}
                      className="cosmic-scrubber mt-1.5 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-300">Greenhouse Boost</span>
                      <span className="font-mono text-[10px] tabular-nums text-zinc-100">+{Math.round(selectedBody.greenhouseDeltaK ?? 33)} K</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={180}
                      step={2}
                      value={selectedBody.greenhouseDeltaK ?? 33}
                      onChange={(e) => mutateSelected({ greenhouseDeltaK: Number(e.target.value) })}
                      className="cosmic-scrubber mt-1.5 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-300">Magnetic Field</span>
                      <span className="font-mono text-[10px] tabular-nums text-zinc-100">{(selectedBody.magneticFieldGauss ?? 0.5).toFixed(2)} G</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.5}
                      step={0.05}
                      value={selectedBody.magneticFieldGauss ?? 0.5}
                      onChange={(e) => mutateSelected({ magneticFieldGauss: Number(e.target.value) })}
                      className="cosmic-scrubber mt-1.5 w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-300">Ocean Cover</span>
                      <span className="font-mono text-[10px] tabular-nums text-zinc-100">{Math.round((selectedBody.waterCoverage ?? 0.7) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selectedBody.waterCoverage ?? 0.7}
                      onChange={(e) => mutateSelected({ waterCoverage: Number(e.target.value) })}
                      className="cosmic-scrubber mt-1.5 w-full"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border border-white/[0.08] bg-white/[0.02] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Mass</span>
                  <span className="font-mono text-[11px] font-medium tabular-nums text-zinc-100">{selectedBody.massMsun.toFixed(2)} M☉</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={14}
                  step={0.1}
                  value={selectedBody.massMsun}
                  onChange={(e) => mutateSelected({ massMsun: Number(e.target.value) })}
                  className="cosmic-scrubber w-full"
                />

                {selectedBody.kind === "star" ? (
                  <>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-zinc-400">Luminosity</span>
                      <span className="font-mono text-[11px] font-medium tabular-nums text-zinc-100">{(selectedBody.luminosityLsun ?? 1).toFixed(2)} L☉</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={20}
                      step={0.1}
                      value={selectedBody.luminosityLsun ?? 1}
                      onChange={(e) => mutateSelected({ luminosityLsun: Number(e.target.value) })}
                      className="cosmic-scrubber w-full"
                    />
                    <p className="font-mono text-[10px] text-zinc-500">
                      Habitable Zone:{" "}
                      {computeHabitableZoneAU(selectedBody.luminosityLsun ?? 1, constants)
                        .map((v) => v.toFixed(2))
                        .join(" – ")}{" "}
                      AU
                    </p>
                  </>
                ) : (
                  <p className="font-mono text-[10px] text-rose-300">
                    Event Horizon R_s ={" "}
                    {(computeSchwarzschildRadiusAU(selectedBody.massMsun, constants) * 1.496e8).toFixed(1)} km (
                    {computeSchwarzschildRadiusAU(selectedBody.massMsun, constants).toExponential(2)} AU)
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => scaleSelectedVelocity(0.85, "Retro-burn (-15% v)")}
                  className="h-7 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 font-mono text-[9px] uppercase text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                >
                  -15% Brake
                </button>
                <button
                  type="button"
                  onClick={() => scaleSelectedVelocity(1.15, "Prograde burn (+15% v)")}
                  className="h-7 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 font-mono text-[9px] uppercase text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                >
                  +15% Boost
                </button>
                <button
                  type="button"
                  onClick={() => scaleSelectedVelocity(-1, "Orbital reversal")}
                  className="h-7 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 font-mono text-[9px] uppercase text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                >
                  Reverse
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={circularizeSelected}
                  className="flex h-8 items-center justify-center rounded-md border border-white/[0.1] bg-white/[0.04] text-[11px] font-medium text-zinc-100 transition-colors hover:bg-white/[0.09]"
                >
                  Circularize Orbit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pos: Vec3 = [
                      selectedBody.posAU[0] + 1.05,
                      0,
                      selectedBody.posAU[2],
                    ];
                    setActiveBlueprintId("terrestrial");
                    const bp = MIX_BLUEPRINTS.find((b) => b.id === "terrestrial")!;
                    counterRef.current += 1;
                    const id = `terrestrial-${100 + counterRef.current}`;
                    const child = bp.create(id, pos, bodiesRef.current, constantsRef.current, 1.0);
                    const next = [...bodiesRef.current, child];
                    bodiesRef.current = next;
                    setUiBodies(next);
                    setSelectedId(id);
                  }}
                  className="flex h-8 items-center justify-center gap-1 rounded-md bg-zinc-100 text-[11px] font-semibold text-zinc-950 transition-colors hover:bg-white"
                >
                  <Plus className="size-3.5" />
                  Add Planet
                </button>
              </div>
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
