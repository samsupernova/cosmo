// LOD Landmark Markers:
// Renders interactive clickable markers, accretion disks (Sgr A*, M87, 3C 273, TON 618),
// nebula clouds (Orion, Crab, Eagle), pulsar beacons, and selection rings/labels
// ONLY for non-planetary catalog landmarks inside their active LOD view distance window.

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";

import { CELESTIAL_OBJECTS, type CelestialObject } from "../data/catalog";
import { createDragSafeHtmlClickHandlers } from "../data/dynamicCatalog";
import type { CosmicPalette } from "../useCosmicPalette";
import type { CosmicCameraState } from "./cosmicCamera";
import { spectrumToShaderIndex, type SpectrumBand } from "./cosmicShaders";
import {
  createAccretionDiskShaderMaterial,
  createBlackHoleLensingMaterial,
  createRelativisticJetMaterial,
} from "./galaxyShader";

const SPECTRAL_HEX: Record<string, string> = {
  O: "#9bb8ff",
  B: "#b0caff",
  A: "#ddeeff",
  F: "#fff8f0",
  G: "#ffeecc",
  K: "#ffcc88",
  M: "#ff9966",
  LBV: "#ffeaa0",
};

function rand(seed: number): number {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return v - Math.floor(v);
}

const NO_RAYCAST: THREE.Object3D["raycast"] = () => {};

function makeCircleTexture(): THREE.CanvasTexture {
  const size = 64;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d")!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, "rgba(255,255,255,1.0)");
  g.addColorStop(0.25, "rgba(255,255,255,0.88)");
  g.addColorStop(0.6, "rgba(255,255,255,0.28)");
  g.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(cv);
  t.needsUpdate = true;
  return t;
}

function AccretionDiskViz({
  spectrumBand,
  isQuasar,
  hasJets,
}: {
  spectrumBand: SpectrumBand;
  isQuasar: boolean;
  hasJets: boolean;
}) {
  const billboardRef = useRef<THREE.Mesh>(null);
  const parentQuatRef = useRef(new THREE.Quaternion());
  const lensingMat = useMemo(() => createBlackHoleLensingMaterial(isQuasar), [isQuasar]);
  const diskMat = useMemo(() => createAccretionDiskShaderMaterial(), []);
  const jetMat = useMemo(() => (hasJets ? createRelativisticJetMaterial() : null), [hasJets]);

  useEffect(() => () => {
    lensingMat.dispose();
    diskMat.dispose();
    jetMat?.dispose();
  }, [lensingMat, diskMat, jetMat]);

  useFrame(({ camera }, dt) => {
    const modeIdx = spectrumToShaderIndex(spectrumBand);
    lensingMat.uniforms["uTime"]!.value += dt;
    lensingMat.uniforms["uSpectrumMode"]!.value = modeIdx;

    diskMat.uniforms["uTime"]!.value += dt;
    diskMat.uniforms["uSpectrumMode"]!.value = modeIdx;
    diskMat.uniforms["uViewAngle"]!.value = camera.rotation.y + 0.35;

    if (jetMat) {
      jetMat.uniforms["uTime"]!.value += dt;
      jetMat.uniforms["uSpectrumMode"]!.value = modeIdx;
    }

    if (billboardRef.current && billboardRef.current.parent) {
      billboardRef.current.parent.getWorldQuaternion(parentQuatRef.current);
      billboardRef.current.quaternion.copy(parentQuatRef.current.invert().multiply(camera.quaternion));
    }
  });

  return (
    <group>
      {/* Screen-facing Relativistic Photon Ring & Gravitational Lensing Halo */}
      <mesh ref={billboardRef} material={lensingMat} raycast={NO_RAYCAST}>
        <planeGeometry args={[5.8, 5.8]} />
      </mesh>

      {/* Tilted Differential Keplerian Accretion Disk with Doppler Beaming */}
      <mesh rotation={[-1.18, 0.2, 0.12]} material={diskMat} raycast={NO_RAYCAST}>
        <planeGeometry args={[6.8, 6.8]} />
      </mesh>

      {/* Twin Relativistic Polar Jets for AGN, Quasars & Microquasars */}
      {jetMat ? (
        <group rotation={[0.35, 0.2, 0.12]}>
          <mesh material={jetMat} raycast={NO_RAYCAST}>
            <planeGeometry args={[2.1, 9.2]} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]} material={jetMat} raycast={NO_RAYCAST}>
            <planeGeometry args={[2.1, 9.2]} />
          </mesh>
        </group>
      ) : null}

      {/* Central Event Horizon Shadow */}
      <mesh raycast={NO_RAYCAST}>
        <sphereGeometry args={[0.72, 22, 22]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
    </group>
  );
}

function NebulaCloudViz({ circleTex }: { circleTex: THREE.CanvasTexture }) {
  const geo = useMemo(() => {
    const count = 220;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const shades = ["#ff4d8a", "#ff944d", "#a654ff", "#4d94ff", "#4dffcc"];
    for (let i = 0; i < count; i++) {
      const phi = Math.acos(2 * rand(i * 3) - 1);
      const th = rand(i * 3 + 1) * Math.PI * 2;
      const r = 0.5 + rand(i * 3 + 2) * 1.4;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(th) * 0.7;
      pos[i * 3 + 2] = r * Math.cos(phi);
      new THREE.Color(shades[i % shades.length]!).multiplyScalar(0.5 + rand(i * 3 + 3) * 0.5).toArray(col, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);

  useEffect(() => () => geo.dispose(), [geo]);

  return (
    <points geometry={geo}>
      <pointsMaterial
        map={circleTex}
        vertexColors
        transparent
        alphaTest={0.01}
        size={6.0}
        sizeAttenuation={false}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

function M87JetOverlay({ spectrumBand }: { spectrumBand: SpectrumBand }) {
  const jetMat = useMemo(() => createRelativisticJetMaterial(), []);
  useEffect(() => () => jetMat.dispose(), [jetMat]);
  useFrame((_, dt) => {
    jetMat.uniforms["uTime"]!.value += dt;
    jetMat.uniforms["uSpectrumMode"]!.value = spectrumToShaderIndex(spectrumBand);
  });
  return (
    <group rotation={[0.45, 0.3, -0.5]}>
      <mesh material={jetMat} raycast={NO_RAYCAST}>
        <planeGeometry args={[1.4, 7.2]} />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]} material={jetMat} raycast={NO_RAYCAST}>
        <planeGeometry args={[1.4, 7.2]} />
      </mesh>
    </group>
  );
}

function LandmarkNode({
  object,
  cameraRef,
  palette,
  circleTex,
  selected,
  spectrumBand,
  onSelect,
  onMarkNativeClickHandled,
  canClickDirectionRef,
}: {
  object: CelestialObject;
  cameraRef: React.MutableRefObject<CosmicCameraState>;
  palette: CosmicPalette;
  circleTex: THREE.CanvasTexture;
  selected: boolean;
  spectrumBand: SpectrumBand;
  onSelect: (id: string) => void;
  onMarkNativeClickHandled?: ((ev: MouseEvent) => void) | undefined;
  canClickDirectionRef?: React.MutableRefObject<((dir: THREE.Vector3) => boolean) | null> | undefined;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const visualRef = useRef<THREE.Group>(null);
  const hitMeshRef = useRef<THREE.Mesh>(null);
  const spriteMatRef = useRef<THREE.SpriteMaterial>(null);
  const reticleMeshRef = useRef<THREE.Mesh>(null);
  const reticleMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(false);
  const activeStateRef = useRef(false);
  const positionedRef = useRef(false);
  const hoveredRef = useRef(false);
  const fwdVecRef = useRef(new THREE.Vector3());
  const dirVecRef = useRef(new THREE.Vector3());
  const pickDirScratchRef = useRef(new THREE.Vector3());
  const [isActive, setIsActive] = useState(false);

  const raycastHit = useRef(function raycastHit(
    this: THREE.Mesh,
    raycaster: THREE.Raycaster,
    intersects: THREE.Intersection[],
  ) {
    if (!activeRef.current || !positionedRef.current) return;
    if (cameraRef.current.earthView && canClickDirectionRef?.current && groupRef.current) {
      pickDirScratchRef.current.copy(groupRef.current.position).normalize();
      if (!canClickDirectionRef.current(pickDirScratchRef.current)) return;
    }
    THREE.Mesh.prototype.raycast.call(this, raycaster, intersects);
  }).current;

  const color =
    object.kind === "star" && object.spectralClass
      ? SPECTRAL_HEX[object.spectralClass] ?? palette[object.tone]
      : palette[object.tone];

  useFrame(({ camera }) => {
    const group = groupRef.current;
    if (!group) return;
    const cam = cameraRef.current;
    const [minView, maxView] = object.lodRangeLY;
    const inLod = cam.distanceLY >= minView && cam.distanceLY <= maxView;

    const visibleInEarthSky =
      cam.earthView &&
      !object.secret &&
      object.id !== "cosmic-web" &&
      object.id !== "earth";

    // Always allow selected non-solar landmark if reasonably close to its scale
    const active =
      visibleInEarthSky ||
      inLod ||
      (selected && cam.distanceLY >= minView * 0.25 && cam.distanceLY <= maxView * 2.5);

    activeRef.current = active;
    group.visible = active;

    if (!active) {
      positionedRef.current = false;
      if (hitMeshRef.current) hitMeshRef.current.visible = false;
      if (hoveredRef.current) {
        hoveredRef.current = false;
        document.body.style.cursor = "";
      }
      if (labelRef.current) {
        labelRef.current.style.display = "none";
      }
      if (activeStateRef.current) {
        activeStateRef.current = false;
        setIsActive(false);
      }
      return;
    }

    const dx = object.positionLY[0] - cam.cameraPosLY[0];
    const dy = object.positionLY[1] - cam.cameraPosLY[1];
    const dz = object.positionLY[2] - cam.cameraPosLY[2];
    const distFromCamLY = Math.hypot(dx, dy, dz);
    const scale = cam.worldScale;

    let wx = dx * scale;
    let wy = dy * scale;
    let wz = dz * scale;
    const worldDist = Math.hypot(wx, wy, wz);

    // Clamp distant landmarks inside frustum when zoomed closer
    const maxShell = cam.earthView ? 3720 : 3800;
    if (worldDist > maxShell) {
      const f = maxShell / worldDist;
      wx *= f;
      wy *= f;
      wz *= f;
    }

    group.position.set(wx, wy, wz);

    if (!activeStateRef.current) {
      activeStateRef.current = true;
      setIsActive(true);
    }

    // Scale visual marker smoothly so it matches physical proportions when close
    // and stays comfortably visible & clickable as an LOD reticle from afar.
    const clampedWorldDist = Math.min(worldDist, maxShell);
    const fovFactor = cam.earthView ? cam.fovDeg / 44 : 1;
    const physicalWorldR = object.physicalRadiusLY * scale;
    const minVisual = Math.max(0.11, clampedWorldDist * 0.014 * fovFactor);
    const maxVisual = Math.max(0.32, clampedWorldDist * 0.045 * fovFactor);
    const markerSize = Math.max(minVisual, Math.min(maxVisual, Math.max(minVisual, physicalWorldR * 0.45)));

    if (visualRef.current) {
      visualRef.current.scale.setScalar(markerSize);
    }
    if (hitMeshRef.current) {
      hitMeshRef.current.visible = true;
    }
    positionedRef.current = true;

    const isFocused = selected || hoveredRef.current;
    if (spriteMatRef.current) {
      spriteMatRef.current.opacity = Math.min(
        1,
        (isFocused ? 0.92 : isGalaxyOrCluster ? 0.45 : 0.68) * spriteOpacityScale
      );
    }
    if (reticleMeshRef.current && reticleMatRef.current) {
      const showReticle = selected || hoveredRef.current || isGalaxyOrCluster || Boolean(object.secret);
      reticleMeshRef.current.visible = showReticle;
      if (showReticle) {
        reticleMeshRef.current.scale.setScalar(selected ? 1.36 : 1.0);
        reticleMatRef.current.opacity = selected ? 0.92 : hoveredRef.current ? 0.72 : 0.22;
      }
    }

    if (labelRef.current) {
      camera.getWorldDirection(fwdVecRef.current);
      dirVecRef.current.set(wx, wy, wz).sub(camera.position);
      const camRelDist = dirVecRef.current.length();
      const effectiveFovDeg = cam.earthView ? cam.fovDeg : 48;
      const cosLimit = Math.cos(THREE.MathUtils.degToRad(Math.min(72, effectiveFovDeg * 0.7)));
      const inFrustum =
        camRelDist > 0.05 && dirVecRef.current.divideScalar(camRelDist).dot(fwdVecRef.current) > cosLimit;

      const earthBrightTarget =
        object.id === "sirius" ||
        object.id === "canopus" ||
        object.id === "arcturus" ||
        object.id === "vega" ||
        object.id === "capella" ||
        object.id === "rigel" ||
        object.id === "procyon" ||
        object.id === "betelgeuse" ||
        object.id === "altair" ||
        object.id === "aldebaran" ||
        object.id === "spica" ||
        object.id === "antares" ||
        object.id === "fomalhaut" ||
        object.id === "polaris" ||
        object.id === "pleiades" ||
        object.id === "orion-nebula" ||
        object.id === "andromeda" ||
        object.id === "sagittarius-a" ||
        object.id === "large-magellanic-cloud" ||
        object.id === "centaurus-a";
      const autoLabel = cam.earthView
        ? !object.secret && (cam.fovDeg <= 26 || (cam.fovDeg <= 56 && earthBrightTarget))
        : !object.secret &&
          camRelDist >= 0.4 &&
          worldDist <= 2900 &&
          distFromCamLY <= Math.max(object.idealViewDistanceLY * 3.4, cam.distanceLY * 1.15) &&
          cam.distanceLY <= Math.min(maxView * 0.72, Math.max(object.idealViewDistanceLY * 4.5, minView * 6));

      const showLabel = inFrustum && (isFocused || autoLabel);
      labelRef.current.style.display = showLabel ? "block" : "none";
      if (showLabel) {
        labelRef.current.style.opacity = isFocused ? "1" : "0.86";
        labelRef.current.style.transform = isFocused
          ? "translateY(-26px) scale(1)"
          : "translate(10px, -16px) scale(0.92)";
        labelRef.current.className = isFocused
          ? "object-label pointer-events-auto cursor-pointer select-none whitespace-nowrap rounded border border-radiance/60 bg-void/95 px-2.5 py-1 font-mono text-[10px] text-foreground shadow-lg"
          : "object-label pointer-events-auto cursor-pointer select-none whitespace-nowrap rounded border border-white/15 bg-void/75 px-1.5 py-0.5 font-mono text-[9px] text-foreground/85 shadow hover:border-white/40 hover:text-white";
      }
    }
  });

  const isBlackHole = object.kind === "black hole";
  const isNebula = object.kind === "nebula";
  const isPulsar = object.kind === "neutron star";
  const isGalaxyOrCluster =
    object.kind === "galaxy" || object.kind === "cluster" || object.kind === "supercluster";
  const isQuasar = object.id === "quasar-3c273" || object.id === "ton-618";
  const hasJets = isQuasar || object.id === "cygnus-x1";

  const bandTint =
    spectrumBand === "infrared"
      ? isNebula || isGalaxyOrCluster
        ? "#ff8447"
        : "#ffb86c"
      : spectrumBand === "xray"
        ? isBlackHole || isPulsar || object.id === "crab-nebula" || object.id === "m87" || object.kind === "cluster"
          ? "#5be8ff"
          : "#6c76a8"
        : spectrumBand === "cmb"
          ? "#7da7eb"
          : color;

  const spriteOpacityScale =
    spectrumBand === "infrared"
      ? isNebula
        ? 1.25
        : 0.9
      : spectrumBand === "xray"
        ? isBlackHole || isPulsar || object.kind === "cluster" || object.id === "m87" || object.id === "crab-nebula"
          ? 1.2
          : 0.35
        : spectrumBand === "cmb"
          ? 0.42
          : 1.0;

  return (
    <group ref={groupRef} visible={false}>
      {isActive ? (
        <>
          <group ref={visualRef}>
        {isBlackHole && (
          <AccretionDiskViz
            spectrumBand={spectrumBand}
            isQuasar={isQuasar}
            hasJets={hasJets}
          />
        )}
        {object.id === "m87" && <M87JetOverlay spectrumBand={spectrumBand} />}
        {isNebula && <NebulaCloudViz circleTex={circleTex} />}

        {/* Core glow sprite */}
        {!isBlackHole && (
          <sprite scale={[isGalaxyOrCluster ? 2.6 : 2.1, isGalaxyOrCluster ? 2.6 : 2.1, 1]} raycast={NO_RAYCAST}>
            <spriteMaterial
              ref={spriteMatRef}
              map={circleTex}
              color={bandTint}
              transparent
              opacity={Math.min(1, (selected ? 0.92 : isGalaxyOrCluster ? 0.45 : 0.68) * spriteOpacityScale)}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </sprite>
        )}

        {/* Reticle ring for galaxies / clusters / hovered / selected */}
        <mesh
          ref={reticleMeshRef}
          visible={selected || isGalaxyOrCluster || Boolean(object.secret)}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={NO_RAYCAST}
        >
          <ringGeometry args={[1.15, 1.24, 48]} />
          <meshBasicMaterial
            ref={reticleMatRef}
            color={bandTint}
            transparent
            opacity={selected ? 0.92 : 0.22}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

            {/* Raycast-gated pick sphere sized to match visual aura & accretion disks */}
            <mesh
              ref={hitMeshRef}
              raycast={raycastHit}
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
              <sphereGeometry
                args={[
                  isBlackHole ? 2.5 : isNebula || isGalaxyOrCluster ? 1.85 : 1.55,
                  10,
                  10,
                ]}
              />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
            </mesh>
          </group>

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
        </>
      ) : null}
    </group>
  );
}

export function LandmarkMarkers({
  cameraRef,
  palette,
  selectedId,
  spectrumBand = "optical",
  onSelect,
  onMarkNativeClickHandled,
  canClickDirectionRef,
}: {
  cameraRef: React.MutableRefObject<CosmicCameraState>;
  palette: CosmicPalette;
  selectedId: string | null;
  spectrumBand?: SpectrumBand;
  onSelect: (id: string) => void;
  onMarkNativeClickHandled?: ((ev: MouseEvent) => void) | undefined;
  canClickDirectionRef?: React.MutableRefObject<((dir: THREE.Vector3) => boolean) | null> | undefined;
}) {
  const circleTex = useMemo(() => makeCircleTexture(), []);
  useEffect(() => () => circleTex.dispose(), [circleTex]);

  const nonSolarLandmarks = useMemo(
    () => CELESTIAL_OBJECTS.filter((o) => !o.isDynamicSolarBody),
    []
  );

  return (
    <group>
      {nonSolarLandmarks.map((object) => (
        <LandmarkNode
          key={object.id}
          object={object}
          cameraRef={cameraRef}
          palette={palette}
          circleTex={circleTex}
          selected={selectedId === object.id}
          spectrumBand={spectrumBand}
          onSelect={onSelect}
          onMarkNativeClickHandled={onMarkNativeClickHandled}
          canClickDirectionRef={canClickDirectionRef}
        />
      ))}
    </group>
  );
}
