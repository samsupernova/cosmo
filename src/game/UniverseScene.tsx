import { useEffect, useMemo } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Html, OrbitControls, Stars } from "@react-three/drei";
import * as THREE from "three";

import { CELESTIAL_OBJECTS, type CelestialObject, type ScaleId } from "./data/catalog";
import type { CosmicPalette } from "./useCosmicPalette";

const SCENE_DISTANCE: Record<ScaleId, number> = {
  "solar-system": 18,
  "milky-way": 26,
  "local-group": 29,
  "cosmic-web": 36,
};

function makeRandom(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

function CameraRig({ scale, zoomStep }: { scale: ScaleId; zoomStep: number }) {
  const camera = useThree((state) => state.camera);

  useEffect(() => {
    const distance = SCENE_DISTANCE[scale] * Math.pow(1.2, -zoomStep);
    camera.position.set(0, distance * 0.14, distance);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, scale, zoomStep]);

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan
      enableRotate
      enableZoom
      maxDistance={120}
      minDistance={2.2}
      minPolarAngle={0.38}
      maxPolarAngle={2.74}
      zoomSpeed={0.78}
    />
  );
}

function GalaxyDust({ palette }: { palette: CosmicPalette }) {
  const geometry = useMemo(() => {
    const count = 9400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const geometry = new THREE.BufferGeometry();

    for (let index = 0; index < count; index += 1) {
      const offset = index * 3;
      const radius = Math.pow(makeRandom(index * 4 + 1), 0.74) * 9.2;
      const arm = Math.floor(makeRandom(index * 4 + 2) * 4);
      const angle = arm * (Math.PI / 2) + radius * 0.68 + (makeRandom(index * 4 + 3) - 0.5) * 0.8;
      positions[offset] = Math.cos(angle) * radius;
      positions[offset + 1] = Math.sin(angle) * radius * 0.75;
      positions[offset + 2] = (makeRandom(index * 4 + 4) - 0.5) * (0.18 + radius * 0.055);

      const tint = makeRandom(index * 4 + 5);
      const token = tint > 0.84 ? palette.rose : tint > 0.61 ? palette.ember : palette.radiance;
      const brightness = 0.64 + makeRandom(index * 4 + 6) * 0.45;
      new THREE.Color(token).multiplyScalar(brightness).toArray(colors, offset);
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geometry;
  }, [palette]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <>
      <mesh rotation={[0.08, -0.11, 0.03]} scale={[9.9, 7.55, 0.1]}>
        <sphereGeometry args={[1, 56, 38]} />
        <meshBasicMaterial color={palette.radiance} transparent opacity={0.035} depthWrite={false} />
      </mesh>
      <points geometry={geometry} rotation={[0.08, -0.11, 0.03]}>
        <pointsMaterial
          size={0.043}
          vertexColors
          transparent
          opacity={0.82}
          sizeAttenuation
          depthWrite={false}
        />
      </points>
      <mesh rotation={[0.08, -0.11, 0.03]}>
        <ringGeometry args={[0.35, 0.4, 80]} />
        <meshBasicMaterial color={palette.ember} transparent opacity={0.68} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

function SolarSystem({ palette }: { palette: CosmicPalette }) {
  const orbitRadii = [1.35, 2.15, 3.05, 4.1, 5.2, 6.2];

  return (
    <group>
      <mesh scale={[1, 1, 1]}>
        <sphereGeometry args={[1.8, 24, 24]} />
        <meshBasicMaterial color={palette.ember} transparent opacity={0.055} depthWrite={false} />
      </mesh>
      {orbitRadii.map((radius, index) => (
        <mesh key={radius} rotation={[0.02 * index, 0, 0.06 * index]}>
          <ringGeometry args={[radius, radius + 0.006, 144]} />
          <meshBasicMaterial
            color={index % 2 === 0 ? palette.ice : palette.radiance}
            transparent
            opacity={0.21}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
      <mesh position={[2.15, 0, 0.18]}>
        <sphereGeometry args={[0.1, 14, 14]} />
        <meshBasicMaterial color={palette.ice} />
      </mesh>
      <mesh position={[-5.15, -0.7, -0.22]}>
        <sphereGeometry args={[0.28, 18, 18]} />
        <meshBasicMaterial color={palette.ember} />
      </mesh>
      <mesh position={[0, 0, 0.2]}>
        <sphereGeometry args={[0.8, 30, 30]} />
        <meshBasicMaterial color={palette.ember} transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

function LocalGroupScenery({ palette }: { palette: CosmicPalette }) {
  return (
    <group>
      {[[-5.5, 1.4, -0.7], [5.4, 1.3, -1.3], [-4.5, -0.7, 1.4], [1.25, -4.25, 0.5]].map(
        (position, index) => (
          <group key={index} position={position as [number, number, number]}>
            <mesh rotation={[0.25, index * 0.12, 0.1]} scale={[1.5, 1.12, 0.12]}>
              <sphereGeometry args={[1, 22, 18]} />
              <meshBasicMaterial
                color={[palette.radiance, palette.ice, palette.rose, palette.ember][index] ?? palette.radiance}
                transparent
                opacity={0.075}
                depthWrite={false}
              />
            </mesh>
            <mesh rotation={[0.1, 0.28, 0]}>
              <ringGeometry args={[0.72, 0.735, 48]} />
              <meshBasicMaterial
                color={[palette.radiance, palette.ice, palette.rose, palette.ember][index] ?? palette.radiance}
                transparent
                opacity={0.22}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        ),
      )}
    </group>
  );
}

function CosmicFilaments({ palette }: { palette: CosmicPalette }) {
  const geometry = useMemo(() => {
    const positions: number[] = [];
    const colors: number[] = [];
    const shades = [palette.ice, palette.radiance, palette.leaf, palette.rose];

    for (let thread = 0; thread < 8; thread += 1) {
      for (let step = 0; step < 190; step += 1) {
        const progress = step / 189;
        const x = (progress - 0.5) * 26;
        const phase = thread * 0.79;
        const y = Math.sin(progress * Math.PI * 2.15 + phase) * (2.1 + (thread % 3) * 0.95);
        const z = Math.cos(progress * Math.PI * 1.45 + phase) * 2.5 + (thread - 3.5) * 0.34;
        positions.push(x, y, z);
        const color = new THREE.Color(shades[thread % shades.length] ?? palette.ice).multiplyScalar(
          0.6 + makeRandom(thread * 190 + step) * 0.54,
        );
        colors.push(color.r, color.g, color.b);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    return geometry;
  }, [palette]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <points geometry={geometry}>
      <pointsMaterial size={0.045} vertexColors transparent opacity={0.79} depthWrite={false} />
    </points>
  );
}

function CelestialMarker({
  object,
  scale,
  palette,
  selected,
  onSelect,
}: {
  object: CelestialObject;
    scale: ScaleId;
  palette: CosmicPalette;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const position = object.scale[scale];
  const color = palette[object.tone];
  const radius = object.radius ?? 0.22;

  if (!position) return null;

  return (
    <group
      position={position}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(object.id);
      }}
      onPointerEnter={() => {
        document.body.style.cursor = "pointer";
      }}
      onPointerLeave={() => {
        document.body.style.cursor = "";
      }}
    >
      <mesh>
        <sphereGeometry args={[radius * 1.5, 22, 22]} />
        <meshBasicMaterial color={color} transparent opacity={object.secret ? 0.09 : 0.14} depthWrite={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[radius, 26, 26]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={object.kind === "black hole" ? 0.55 : 0.85}
          roughness={0.32}
          metalness={0.1}
        />
      </mesh>
      {selected ? (
        <>
          <mesh>
            <ringGeometry args={[radius * 1.55, radius * 1.62, 48]} />
            <meshBasicMaterial color={color} transparent opacity={0.8} side={THREE.DoubleSide} />
          </mesh>
          <Html center position={[0, radius + 0.45, 0]} distanceFactor={11}>
            <div className="pointer-events-none whitespace-nowrap rounded-md border border-border/70 bg-void/90 px-2.5 py-1.5 font-mono text-[10px] text-foreground">
              {object.name}
            </div>
          </Html>
        </>
      ) : null}
    </group>
  );
}

export function UniverseScene({
  scale,
  palette,
  selectedId,
  zoomStep,
  onSelect,
}: {
  scale: ScaleId;
  palette: CosmicPalette;
  selectedId: string | null;
  zoomStep: number;
  onSelect: (id: string) => void;
}) {
  const scaleObjects = CELESTIAL_OBJECTS.filter((object) => Boolean(object.scale[scale]));

  return (
    <div className="europa-canvas-layer absolute inset-0" aria-label={`${scale} 3D universe map`}>
      <Canvas camera={{ fov: 40, position: [0, 5, 28] }} dpr={[1, 1.55]} gl={{ antialias: true, alpha: true }}>
        <ambientLight color={palette.ice} intensity={0.55} />
        <pointLight color={palette.radiance} intensity={38} distance={44} position={[0, 1.5, 8]} />
        <pointLight color={palette.ember} intensity={17} distance={32} position={[-7, -4, 1]} />
        <CameraRig scale={scale} zoomStep={zoomStep} />
        <Stars radius={112} depth={82} count={2400} factor={2.6} saturation={0} fade speed={0.28} />
        {scale === "solar-system" ? <SolarSystem palette={palette} /> : null}
        {scale === "milky-way" ? <GalaxyDust palette={palette} /> : null}
        {scale === "local-group" ? <LocalGroupScenery palette={palette} /> : null}
        {scale === "cosmic-web" ? <CosmicFilaments palette={palette} /> : null}
        {scaleObjects.map((object) => (
          <CelestialMarker
            key={object.id}
            object={object}
            scale={scale}
            palette={palette}
            selected={selectedId === object.id}
            onSelect={onSelect}
          />
        ))}
      </Canvas>
    </div>
  );
}