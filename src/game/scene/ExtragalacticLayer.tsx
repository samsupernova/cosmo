// LOD Extragalactic & Cosmological Web Layer:
//   1. Local Group galaxies (M31, M33, LMC, SMC, M32, M110, IC 10, NGC 6822, Fornax) at true 3D ICRS coords & scales
//   2. GLADE+ Nearby Universe & Laniakea galaxies (2,000+ galaxies, 6 - 280 Mpc)
//   3. ESA Planck PSZ2 Galaxy Clusters (all 1,094 Sunyaev-Zel'dovich clusters, z = 0.011 - 0.972)
//   4. GLADE+ Deep Cosmic Web Galaxies & Quasars (1,600 luminous galaxies & quasars out to z ~ 4.2)
//   5. Laniakea gravitational flow filaments + 46.5 Gly Observable Universe CMB Horizon sphere

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import {
  LY_PER_MPC,
  OBSERVABLE_UNIVERSE_RADIUS_LY,
  icrsToGalacticXYZ,
  luminosityDistanceMpcToComovingLY,
  redshiftToComovingLY,
  type Vec3,
} from "../astronomy/coordinates";
import {
  ESA_GLADE_DEEP,
  ESA_GLADE_LANIAKEA,
  ESA_PLANCK_CLUSTERS,
  type GalaxyTuple,
} from "../data/esaBundleData";
import type { CosmicCameraState } from "./cosmicCamera";
import {
  createCosmicPointMaterial,
  spectrumToShaderIndex,
  type SpectrumBand,
} from "./cosmicShaders";
import { createCmbHorizonShaderMaterial } from "./galaxyShader";

const INV_MLY = 1 / 1_000_000;
const INV_GLY = 1 / 1_000_000_000;

function rand(seed: number): number {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return v - Math.floor(v);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothWindow(x: number, inStart: number, inEnd: number, outStart: number, outEnd: number): number {
  if (x <= inStart || x >= outEnd) return 0;
  if (x < inEnd) {
    const t = clamp01((x - inStart) / (inEnd - inStart));
    return t * t * (3 - 2 * t);
  }
  if (x > outStart) {
    const t = clamp01(1 - (x - outStart) / (outEnd - outStart));
    return t * t * (3 - 2 * t);
  }
  return 1;
}

interface LocalGalaxySpec {
  id: string;
  ra: number;
  dec: number;
  distLY: number;
  radiusLY: number;
  type: "spiral" | "elliptical" | "irregular";
  color: string;
  tiltX: number;
  tiltZ: number;
  count: number;
}

const LOCAL_GROUP_GALAXIES: LocalGalaxySpec[] = [
  { id: "andromeda", ra: 10.6847, dec: 41.2688, distLY: 2_537_000, radiusLY: 76_000, type: "spiral", color: "#cde0ff", tiltX: 1.18, tiltZ: 0.42, count: 1800 },
  { id: "triangulum", ra: 23.4621, dec: 30.6602, distLY: 2_730_000, radiusLY: 30_500, type: "spiral", color: "#9ee2ff", tiltX: 0.85, tiltZ: -0.35, count: 900 },
  { id: "lmc", ra: 80.8942, dec: -69.7561, distLY: 163_000, radiusLY: 16_000, type: "irregular", color: "#ffd59a", tiltX: 0.55, tiltZ: 0.25, count: 650 },
  { id: "smc", ra: 13.1583, dec: -72.8003, distLY: 203_700, radiusLY: 9_450, type: "irregular", color: "#cbe2ff", tiltX: -0.45, tiltZ: 0.5, count: 450 },
  { id: "m32", ra: 10.6743, dec: 40.8652, distLY: 2_490_000, radiusLY: 3_250, type: "elliptical", color: "#ffe1ad", tiltX: 0.2, tiltZ: 0.1, count: 320 },
  { id: "m110", ra: 10.0919, dec: 41.6854, distLY: 2_690_000, radiusLY: 8_500, type: "elliptical", color: "#d8e7ff", tiltX: 0.65, tiltZ: -0.2, count: 320 },
  { id: "ic10", ra: 5.0722, dec: 59.3038, distLY: 2_200_000, radiusLY: 3_000, type: "irregular", color: "#9effca", tiltX: 0.3, tiltZ: 0.4, count: 280 },
  { id: "ngc6822", ra: 296.2342, dec: -14.7976, distLY: 1_630_000, radiusLY: 3_500, type: "irregular", color: "#a8ecff", tiltX: 0.4, tiltZ: -0.3, count: 280 },
  { id: "fornax", ra: 39.9971, dec: -34.4492, distLY: 480_000, radiusLY: 3_500, type: "elliptical", color: "#ffe5ba", tiltX: 0.1, tiltZ: 0.2, count: 240 },
];

function buildGalaxyPointsGeo(galaxies: LocalGalaxySpec[]): THREE.BufferGeometry {
  const total = galaxies.reduce((s, g) => s + g.count, 0);
  const pos = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const sizes = new Float32Array(total);

  let ptr = 0;
  const euler = new THREE.Euler();
  const vec = new THREE.Vector3();

  galaxies.forEach((gal, gi) => {
    const center = icrsToGalacticXYZ(gal.ra, gal.dec, gal.distLY);
    const baseColor = new THREE.Color(gal.color);
    const coreColor = new THREE.Color("#fff3d6");
    euler.set(gal.tiltX, gi * 0.7, gal.tiltZ);

    for (let i = 0; i < gal.count; i++) {
      const seed = gi * 10000 + i * 7;
      let lx = 0;
      let ly = 0;
      let lz = 0;
      let radialNorm = 0;

      if (gal.type === "spiral") {
        const arm = i % 2;
        const rFrac = Math.pow(rand(seed + 1), 0.72);
        radialNorm = rFrac;
        const r = (0.04 + rFrac * 0.96) * gal.radiusLY;
        const angle = arm * Math.PI + 3.2 * rFrac + (rand(seed + 2) - 0.5) * (0.45 + 0.4 * rFrac);
        lx = Math.cos(angle) * r;
        lz = Math.sin(angle) * r;
        ly = (rand(seed + 3) - 0.5) * gal.radiusLY * (0.04 + 0.08 * (1 - rFrac));
      } else if (gal.type === "elliptical") {
        const phi = Math.acos(2 * rand(seed + 1) - 1);
        const theta = rand(seed + 2) * Math.PI * 2;
        const rFrac = Math.pow(rand(seed + 3), 1.6);
        radialNorm = rFrac;
        const r = rFrac * gal.radiusLY;
        lx = r * Math.sin(phi) * Math.cos(theta);
        ly = r * Math.cos(phi) * 0.65;
        lz = r * Math.sin(phi) * Math.sin(theta) * 0.8;
      } else {
        const phi = Math.acos(2 * rand(seed + 1) - 1);
        const theta = rand(seed + 2) * Math.PI * 2;
        const rFrac = Math.pow(rand(seed + 3), 0.9);
        radialNorm = rFrac;
        const r = rFrac * gal.radiusLY;
        lx = r * Math.sin(phi) * Math.cos(theta);
        ly = r * Math.cos(phi) * 0.35;
        lz = r * Math.sin(phi) * Math.sin(theta) * 0.7;
      }

      vec.set(lx, ly, lz).applyEuler(euler);
      pos[ptr * 3] = (center[0] + vec.x) * INV_MLY;
      pos[ptr * 3 + 1] = (center[1] + vec.y) * INV_MLY;
      pos[ptr * 3 + 2] = (center[2] + vec.z) * INV_MLY;

      const c = coreColor.clone().lerp(baseColor, Math.min(1, radialNorm * 1.35));
      const br = 0.35 + (1 - radialNorm * 0.55) * 0.65;
      col[ptr * 3] = c.r * br;
      col[ptr * 3 + 1] = c.g * br;
      col[ptr * 3 + 2] = c.b * br;
      sizes[ptr] = radialNorm < 0.15 ? 2.5 : 1.5 + rand(seed + 4) * 1.3;
      ptr++;
    }
  });

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  return g;
}

function buildGladeGeometry(
  tuples: GalaxyTuple[],
  extra: Array<{ tuple: GalaxyTuple; posLY: Vec3 }>,
  isDeep: boolean
): THREE.BufferGeometry {
  const n = tuples.length + extra.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const sizes = new Float32Array(n);

  const warmCluster = new THREE.Color("#ffdba6");
  const filamentBlue = new THREE.Color("#9bc9ff");
  const quasarGold = new THREE.Color("#ff9a68");

  for (let i = 0; i < n; i++) {
    let xLY = 0;
    let yLY = 0;
    let zLY = 0;
    let bAbs: number | null = null;
    let isQso = false;

    if (i < tuples.length) {
      const [ra, dec, dlMpc, z, absMag, label] = tuples[i]!;
      const distLY = isDeep && z > 0.05 ? redshiftToComovingLY(z) : luminosityDistanceMpcToComovingLY(dlMpc, z);
      [xLY, yLY, zLY] = icrsToGalacticXYZ(ra, dec, distLY);
      bAbs = absMag;
      isQso = isDeep && (absMag === -25.5 || (label != null && label !== "G"));
    } else {
      const item = extra[i - tuples.length]!;
      [xLY, yLY, zLY] = item.posLY;
      bAbs = item.tuple[4];
    }

    pos[i * 3] = xLY * INV_MLY;
    pos[i * 3 + 1] = yLY * INV_MLY;
    pos[i * 3 + 2] = zLY * INV_MLY;

    const c = isQso
      ? quasarGold
      : bAbs != null && bAbs < -21.5
        ? warmCluster
        : filamentBlue;
    const br = isQso ? 0.95 : bAbs != null ? Math.max(0.42, Math.min(1.0, (-bAbs - 17) / 7)) : 0.65;
    col[i * 3] = c.r * br;
    col[i * 3 + 1] = c.g * br;
    col[i * 3 + 2] = c.b * br;
    sizes[i] = isQso ? 2.4 : isDeep ? 1.8 : 2.1;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  return g;
}

export function ExtragalacticLayer({
  cameraRef,
  extraGalaxies = [],
  spectrumBand = "optical",
}: {
  cameraRef: React.MutableRefObject<CosmicCameraState>;
  extraGalaxies?: Array<{ tuple: GalaxyTuple; posLY: Vec3 }>;
  spectrumBand?: SpectrumBand;
}) {
  const localGroupRef = useRef<THREE.Points>(null);
  const laniakeaRef = useRef<THREE.Points>(null);
  const planckRef = useRef<THREE.Points>(null);
  const deepRef = useRef<THREE.Points>(null);
  const filamentsRef = useRef<THREE.LineSegments>(null);
  const horizonRef = useRef<THREE.Group>(null);

  // 1. Local Group 3D Galaxies (positions in Mly)
  const { lgGeo, lgMat } = useMemo(() => {
    const g = buildGalaxyPointsGeo(LOCAL_GROUP_GALAXIES);
    const m = createCosmicPointMaterial({ opacity: 0.9, sizeScale: 1.0, maxShellDist: 0, layerEnergy: 0.3 });
    return { lgGeo: g, lgMat: m };
  }, []);

  // 2. GLADE+ Laniakea & Nearby Universe galaxies (positions in Mly)
  const { laniakeaGeo, laniakeaMat } = useMemo(() => {
    const g = buildGladeGeometry(ESA_GLADE_LANIAKEA, extraGalaxies, false);
    const m = createCosmicPointMaterial({ opacity: 0.85, sizeScale: 1.0, maxShellDist: 0, layerEnergy: 0.35 });
    return { laniakeaGeo: g, laniakeaMat: m };
  }, [extraGalaxies]);

  // 3. Planck PSZ2 Galaxy Clusters (hot intracluster X-ray plasma + SZ reservoirs)
  const { planckGeo, planckMat } = useMemo(() => {
    const n = ESA_PLANCK_CLUSTERS.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const cLow = new THREE.Color("#6fe7c4");
    const cHigh = new THREE.Color("#ffc36b");

    for (let i = 0; i < n; i++) {
      const [, ra, dec, z, msz, snr] = ESA_PLANCK_CLUSTERS[i]!;
      const distLY = redshiftToComovingLY(z);
      const [x, y, zc] = icrsToGalacticXYZ(ra, dec, distLY);
      pos[i * 3] = x * INV_MLY;
      pos[i * 3 + 1] = y * INV_MLY;
      pos[i * 3 + 2] = zc * INV_MLY;

      const massWeight = msz != null ? clamp01((msz - 1.0) / 8.0) : 0.4;
      const c = cLow.clone().lerp(cHigh, massWeight);
      const br = clamp01(0.55 + (snr - 4.5) * 0.04);
      col[i * 3] = c.r * br;
      col[i * 3 + 1] = c.g * br;
      col[i * 3 + 2] = c.b * br;
      sizes[i] = 2.6 + massWeight * 2.2;
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    const m = createCosmicPointMaterial({ opacity: 0.9, sizeScale: 1.0, maxShellDist: 0, layerEnergy: 0.92 });
    return { planckGeo: g, planckMat: m };
  }, []);

  // 4. GLADE+ Deep Cosmic Web & Quasars (positions in Mly)
  const { deepGeo, deepMat } = useMemo(() => {
    const g = buildGladeGeometry(ESA_GLADE_DEEP, [], true);
    const m = createCosmicPointMaterial({ opacity: 0.78, sizeScale: 1.0, maxShellDist: 0, layerEnergy: 0.72 });
    return { deepGeo: g, deepMat: m };
  }, []);

  // 5. Laniakea / Regional Supercluster Streamlines (connecting real cluster landmarks in Mly)
  const { filGeo, filMat } = useMemo(() => {
    const hubs: Vec3[] = [
      [0, 0, 0], // Milky Way / Local Group
      icrsToGalacticXYZ(187.6991, 12.3852, 53_800_000), // Virgo
      icrsToGalacticXYZ(54.6212, -35.4507, 62_000_000), // Fornax
      icrsToGalacticXYZ(192.2051, -41.3047, redshiftToComovingLY(0.0114)), // Centaurus
      icrsToGalacticXYZ(243.5938, -60.8686, redshiftToComovingLY(0.016)), // Norma / Great Attractor
      icrsToGalacticXYZ(49.9507, 41.5117, redshiftToComovingLY(0.0178)), // Perseus
      icrsToGalacticXYZ(194.8988, 27.9592, redshiftToComovingLY(0.0231)), // Coma
      icrsToGalacticXYZ(196.5, -33.0667, 650_000_000), // Shapley
    ];
    const edges: Array<[number, number]> = [
      [0, 1], // MW -> Virgo infall
      [1, 3], // Virgo -> Centaurus
      [3, 4], // Centaurus -> Great Attractor
      [0, 2], // MW -> Fornax
      [1, 6], // Virgo -> Coma / CfA2
      [4, 7], // Great Attractor -> Shapley
      [0, 5], // MW -> Perseus
    ];

    const pos = new Float32Array(edges.length * 2 * 3);
    edges.forEach(([a, b], i) => {
      const pa = hubs[a]!;
      const pb = hubs[b]!;
      pos[i * 6] = pa[0] * INV_MLY;
      pos[i * 6 + 1] = pa[1] * INV_MLY;
      pos[i * 6 + 2] = pa[2] * INV_MLY;
      pos[i * 6 + 3] = pb[0] * INV_MLY;
      pos[i * 6 + 4] = pb[1] * INV_MLY;
      pos[i * 6 + 5] = pb[2] * INV_MLY;
    });

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const m = new THREE.LineBasicMaterial({
      color: "#5fc5a8",
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    return { filGeo: g, filMat: m };
  }, []);

  // 6. Observable Universe 46.5 Gly Comoving Horizon Wireframe + Planck 2.725 K CMB Membrane
  const { horizonGeo, horizonMat, cmbSphereGeo, cmbSphereMat } = useMemo(() => {
    const rGly = OBSERVABLE_UNIVERSE_RADIUS_LY * INV_GLY;
    const wireSphere = new THREE.SphereGeometry(rGly, 36, 24);
    const wire = new THREE.WireframeGeometry(wireSphere);
    wireSphere.dispose();
    const m = new THREE.LineBasicMaterial({
      color: "#4d7aa8",
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const cmbG = new THREE.SphereGeometry(rGly * 0.994, 56, 40);
    const cmbM = createCmbHorizonShaderMaterial(0.08);
    return { horizonGeo: wire, horizonMat: m, cmbSphereGeo: cmbG, cmbSphereMat: cmbM };
  }, []);

  useEffect(() => () => {
    lgGeo.dispose(); lgMat.dispose();
    laniakeaGeo.dispose(); laniakeaMat.dispose();
    planckGeo.dispose(); planckMat.dispose();
    deepGeo.dispose(); deepMat.dispose();
    filGeo.dispose(); filMat.dispose();
    horizonGeo.dispose(); horizonMat.dispose();
    cmbSphereGeo.dispose(); cmbSphereMat.dispose();
  }, [lgGeo, lgMat, laniakeaGeo, laniakeaMat, planckGeo, planckMat, deepGeo, deepMat, filGeo, filMat, horizonGeo, horizonMat, cmbSphereGeo, cmbSphereMat]);

  useFrame((_, dt) => {
    const cam = cameraRef.current;
    const d = cam.distanceLY;
    const logD = Math.log10(Math.max(1, d));
    const specIdx = spectrumToShaderIndex(spectrumBand);
    const scaleMly = cam.worldScale * 1_000_000;
    const scaleGly = cam.worldScale * 1_000_000_000;
    const camMlyX = cam.cameraPosLY[0] * INV_MLY;
    const camMlyY = cam.cameraPosLY[1] * INV_MLY;
    const camMlyZ = cam.cameraPosLY[2] * INV_MLY;

    // 1. Local Group 3D galaxies (50 kly -> 35 Mly)
    if (localGroupRef.current) {
      const op = smoothWindow(logD, 4.7, 5.4, 7.0, 7.55);
      localGroupRef.current.visible = op > 0.01;
      if (localGroupRef.current.visible) {
        lgMat.uniforms["uCamPos"]!.value.set(camMlyX, camMlyY, camMlyZ);
        lgMat.uniforms["uWorldScale"]!.value = scaleMly;
        lgMat.uniforms["uOpacity"]!.value = op * 0.92;
        lgMat.uniforms["uSpectrumMode"]!.value = specIdx;
      }
    }

    // 2. GLADE+ Laniakea & Nearby Universe (4 Mly -> 15 Gly)
    if (laniakeaRef.current) {
      const op = smoothWindow(logD, 6.55, 7.2, 9.7, 10.25);
      laniakeaRef.current.visible = op > 0.01;
      if (laniakeaRef.current.visible) {
        laniakeaMat.uniforms["uCamPos"]!.value.set(camMlyX, camMlyY, camMlyZ);
        laniakeaMat.uniforms["uWorldScale"]!.value = scaleMly;
        laniakeaMat.uniforms["uOpacity"]!.value = op * 0.84;
        laniakeaMat.uniforms["uSpectrumMode"]!.value = specIdx;
      }
    }

    // 3. Planck PSZ2 Galaxy Clusters (35 Mly -> 95 Gly)
    if (planckRef.current) {
      const op = smoothWindow(logD, 7.45, 8.1, 10.75, 11.2);
      planckRef.current.visible = op > 0.01;
      if (planckRef.current.visible) {
        planckMat.uniforms["uCamPos"]!.value.set(camMlyX, camMlyY, camMlyZ);
        planckMat.uniforms["uWorldScale"]!.value = scaleMly;
        planckMat.uniforms["uOpacity"]!.value = op * (specIdx === 2 ? 1.15 : 0.9);
        planckMat.uniforms["uSpectrumMode"]!.value = specIdx;
      }
    }

    // 4. GLADE+ Deep Web & Quasars (280 Mly -> 95 Gly)
    if (deepRef.current) {
      const op = smoothWindow(logD, 8.4, 9.0, 10.85, 11.3);
      deepRef.current.visible = op > 0.01;
      if (deepRef.current.visible) {
        deepMat.uniforms["uCamPos"]!.value.set(camMlyX, camMlyY, camMlyZ);
        deepMat.uniforms["uWorldScale"]!.value = scaleMly;
        deepMat.uniforms["uOpacity"]!.value = op * (specIdx === 2 ? 0.98 : 0.8);
        deepMat.uniforms["uSpectrumMode"]!.value = specIdx;
      }
    }

    // 5. Laniakea Flow Lines (30 Mly -> 4 Gly)
    if (filamentsRef.current) {
      const op = smoothWindow(logD, 7.4, 8.0, 9.1, 9.65);
      filamentsRef.current.visible = op > 0.01;
      if (filamentsRef.current.visible) {
        filamentsRef.current.position.set(-camMlyX * scaleMly, -camMlyY * scaleMly, -camMlyZ * scaleMly);
        filamentsRef.current.scale.setScalar(scaleMly);
        filMat.color.set(specIdx === 1 ? "#ff9248" : specIdx === 2 ? "#59dcff" : specIdx === 3 ? "#6b93d6" : "#5fc5a8");
        filMat.opacity = op * 0.25;
      }
    }

    // 6. Observable Universe 46.5 Gly Horizon Sphere & CMB Anisotropy Surface
    if (horizonRef.current) {
      const cmbActive = specIdx === 3;
      const op = cmbActive
        ? smoothWindow(logD, 5.2, 6.4, 11.6, 12.1)
        : smoothWindow(logD, 9.75, 10.35, 11.5, 12.0);
      horizonRef.current.visible = !cam.earthView && op > 0.01;
      if (horizonRef.current.visible) {
        const camGlyX = cam.cameraPosLY[0] * INV_GLY;
        const camGlyY = cam.cameraPosLY[1] * INV_GLY;
        const camGlyZ = cam.cameraPosLY[2] * INV_GLY;
        horizonRef.current.position.set(-camGlyX * scaleGly, -camGlyY * scaleGly, -camGlyZ * scaleGly);
        horizonRef.current.scale.setScalar(scaleGly);
        horizonMat.opacity = op * (cmbActive ? 0.22 : 0.14);
        cmbSphereMat.uniforms["uTime"]!.value += dt;
        cmbSphereMat.uniforms["uOpacity"]!.value = op * (cmbActive ? 0.56 : 0.11);
      }
    }

    void LY_PER_MPC;
  });

  return (
    <group>
      <points ref={localGroupRef} geometry={lgGeo} material={lgMat} frustumCulled={false} />
      <points ref={laniakeaRef} geometry={laniakeaGeo} material={laniakeaMat} frustumCulled={false} />
      <points ref={planckRef} geometry={planckGeo} material={planckMat} frustumCulled={false} />
      <points ref={deepRef} geometry={deepGeo} material={deepMat} frustumCulled={false} />
      <lineSegments ref={filamentsRef} geometry={filGeo} material={filMat} frustumCulled={false} />
      <group ref={horizonRef}>
        <mesh geometry={cmbSphereGeo} material={cmbSphereMat} frustumCulled={false} />
        <lineSegments geometry={horizonGeo} material={horizonMat} frustumCulled={false} />
      </group>
    </group>
  );
}
