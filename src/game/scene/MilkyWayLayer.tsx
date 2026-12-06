// LOD Milky Way Layer:
// Connects Solar System seamlessly to the Galaxy through real ESA catalogs:
//   1. ESA Hipparcos 1,800 bright stars (sky-dome stars from Earth -> true 3D stars as you zoom out)
//   2. ESA Gaia DR3 1,200 nearby stars (< 95 ly) + live Gaia cone/shell enrichments
//   3. ESA Gaia DR3 2,200 Galactic disk & spiral arm tracers (1,000 - 40,000 ly)
//   4. Milky Way Barred Spiral Disk & Dust Lanes centered on Sgr A* (26,673 ly from Sun)
//   5. Local Group proxy LOD (replaces 20k stars when zoomed out past 500 kly)

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import {
  bpRpToTeff,
  bvToTeff,
  icrsToGalacticXYZ,
  parallaxMasToLY,
  teffToRGB,
  type Vec3,
} from "../astronomy/coordinates";
import {
  ESA_GAIA_DISK_STARS,
  ESA_GAIA_NEARBY_STARS,
  ESA_HIPPARCOS_STARS,
  type GaiaStarTuple,
} from "../data/esaBundleData";
import { GALACTIC_CENTER_POSITION_LY } from "../data/realStarData";
import { getBortleSpec } from "../astronomy/skyPlanner";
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

function makeBulgeTexture(): THREE.CanvasTexture {
  const size = 256;
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d")!;
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, "rgba(255, 240, 205, 1.0)");
  g.addColorStop(0.12, "rgba(255, 218, 158, 0.85)");
  g.addColorStop(0.3, "rgba(235, 175, 105, 0.42)");
  g.addColorStop(0.65, "rgba(180, 120, 70, 0.12)");
  g.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(cv);
  t.needsUpdate = true;
  return t;
}

function buildStarGeometryFromGaia(
  stars: Array<GaiaStarTuple | { tuple: GaiaStarTuple; posLY?: Vec3 }>,
  sizeBase: number,
  magScale: number
): THREE.BufferGeometry {
  const n = stars.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const sizes = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const item = stars[i]!;
    const tuple = Array.isArray(item) ? item : item.tuple;
    const [, ra, dec, plx, gMag, bpRp, teff] = tuple;
    const [x, y, z] =
      !Array.isArray(item) && item.posLY
        ? item.posLY
        : icrsToGalacticXYZ(ra, dec, parallaxMasToLY(Math.max(plx, 0.01)));
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;

    const kelvin = teff ?? bpRpToTeff(bpRp ?? 0.8);
    const [r, g, b] = teffToRGB(kelvin);
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = b;

    const absApprox = gMag - 5 * Math.log10(Math.max(100 / Math.max(plx, 0.01), 0.1));
    sizes[i] = Math.max(1.2, Math.min(7.5, sizeBase - absApprox * magScale));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  return geo;
}

export function MilkyWayLayer({
  cameraRef,
  extraGaiaStars = [],
  spectrumBand = "optical",
  bortleLevel = 3,
  onSelect,
  onMarkNativeClickHandled,
}: {
  cameraRef: React.MutableRefObject<CosmicCameraState>;
  extraGaiaStars?: Array<{ tuple: GaiaStarTuple; posLY: Vec3 }>;
  spectrumBand?: SpectrumBand;
  bortleLevel?: number;
  onSelect?: ((id: string) => void) | undefined;
  onMarkNativeClickHandled?: ((ev: MouseEvent) => void) | undefined;
}) {
  const hipRef = useRef<THREE.Points>(null);
  const gaiaNearRef = useRef<THREE.Points>(null);
  const gaiaDiskRef = useRef<THREE.Points>(null);
  const mwStarsRef = useRef<THREE.Points>(null);
  const mwDustRef = useRef<THREE.Points>(null);
  const mwProxyRef = useRef<THREE.Points>(null);
  const bulgeSpriteRef = useRef<THREE.Sprite>(null);
  const sunMarkerRef = useRef<THREE.Sprite>(null);
  const sunPickRef = useRef<THREE.Mesh>(null);
  const sunActiveRef = useRef(false);

  const raycastSun = useRef(function raycastSun(
    this: THREE.Mesh,
    raycaster: THREE.Raycaster,
    intersects: THREE.Intersection[]
  ) {
    if (!sunActiveRef.current) return;
    THREE.Mesh.prototype.raycast.call(this, raycaster, intersects);
  }).current;

  const bulgeTex = useMemo(() => makeBulgeTexture(), []);
  useEffect(() => () => bulgeTex.dispose(), [bulgeTex]);

  // 1. ESA Hipparcos Bright Sky Stars
  const { hipGeo, hipMat } = useMemo(() => {
    const n = ESA_HIPPARCOS_STARS.length;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const sizes = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const [, ra, dec, plx, hpMag, bv] = ESA_HIPPARCOS_STARS[i]!;
      const distLY = parallaxMasToLY(plx);
      const [x, y, z] = icrsToGalacticXYZ(ra, dec, distLY);
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      const [r, g, b] = teffToRGB(bvToTeff(bv));
      const brightness = Math.max(0.55, Math.min(1.15, 1.1 - hpMag * 0.09));
      col[i * 3] = Math.min(1, r * brightness);
      col[i * 3 + 1] = Math.min(1, g * brightness);
      col[i * 3 + 2] = Math.min(1, b * brightness);

      sizes[i] = Math.max(1.5, Math.min(8.5, 5.4 - hpMag * 0.56));
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    const m = createCosmicPointMaterial({ opacity: 0.95, sizeScale: 1.0, maxShellDist: 4200 });
    return { hipGeo: g, hipMat: m };
  }, []);

  // 2. ESA Gaia DR3 Solar Neighborhood (< 95 ly) + live additions
  const { nearGeo, nearMat } = useMemo(() => {
    const merged: Array<GaiaStarTuple | { tuple: GaiaStarTuple; posLY: Vec3 }> = [
      ...ESA_GAIA_NEARBY_STARS,
      ...extraGaiaStars,
    ];
    const g = buildStarGeometryFromGaia(merged, 3.8, 0.16);
    const m = createCosmicPointMaterial({ opacity: 0.9, sizeScale: 1.0, maxShellDist: 4200 });
    return { nearGeo: g, nearMat: m };
  }, [extraGaiaStars]);

  // 3. ESA Gaia DR3 Galactic Disk Tracers (1,000 - 40,000 ly)
  const { diskGeo, diskMat } = useMemo(() => {
    const g = buildStarGeometryFromGaia(ESA_GAIA_DISK_STARS, 3.2, 0.12);
    const m = createCosmicPointMaterial({ opacity: 0.88, sizeScale: 1.0, maxShellDist: 4200 });
    return { diskGeo: g, diskMat: m };
  }, []);

  // 4. Milky Way Barred-Spiral Volumetric Continuum centered on Galactic Center
  // Oriented so Sun [0,0,0] = [-26673, +21, -26] relative to GC sits in the Orion-Cygnus Spur
  const { mwStarGeo, mwStarMat, mwDustGeo, mwDustMat, mwProxyGeo, mwProxyMat } = useMemo(() => {
    const starCount = 20_000;
    const dustCount = 4_000;
    const proxyCount = 1_600;

    const sPos = new Float32Array(starCount * 3);
    const sCol = new Float32Array(starCount * 3);
    const sSizes = new Float32Array(starCount);

    // Sun sits at angle PI relative to GC at r = 26,673 ly.
    // Trailing logarithmic spiral arms satisfy phi(r) = phi0 - k * ln(r / r0).
    // Two primary arms (Perseus & Scutum-Centaurus) + two secondary arms (Sagittarius-Carina & Norma)
    // + local Orion-Cygnus Spur passing through Sun at R = 26,673 ly, phi = PI.
    const rSun = 26_673;
    const kWind = 2.35;

    for (let i = 0; i < starCount; i++) {
      const u = rand(i * 7 + 1);
      let x = 0;
      let y = 0;
      let z = 0;
      let hex = "#fff4e0";
      let br = 0.7;
      let sz = 1.6;

      if (u < 0.14) {
        // Central bulge (triaxial old K/M stellar bulge)
        const phi = Math.acos(2 * rand(i * 7 + 2) - 1);
        const theta = rand(i * 7 + 3) * Math.PI * 2;
        const r = Math.pow(rand(i * 7 + 4), 1.55) * 9_500;
        x = r * Math.sin(phi) * Math.cos(theta);
        y = r * Math.cos(phi) * 0.42;
        z = r * Math.sin(phi) * Math.sin(theta) * 0.72;
        hex = rand(i * 7 + 5) > 0.45 ? "#ffd498" : "#ffbb72";
        br = 0.45 + rand(i * 7 + 6) * 0.5;
        sz = 1.4 + rand(i * 7 + 7) * 1.6;
      } else if (u < 0.22) {
        // Galactic bar (~14 kly half-length, tilted ~27° to Sun-GC line)
        const barAngle = -27 * (Math.PI / 180);
        const along = (rand(i * 7 + 2) - 0.5) * 26_000;
        const across = (rand(i * 7 + 3) - 0.5) * 5_200;
        x = along * Math.cos(barAngle) - across * Math.sin(barAngle);
        z = along * Math.sin(barAngle) + across * Math.cos(barAngle);
        y = (rand(i * 7 + 4) - 0.5) * 2_200;
        hex = "#ffd8a6";
        br = 0.45 + rand(i * 7 + 5) * 0.45;
        sz = 1.3 + rand(i * 7 + 6) * 1.4;
      } else if (u < 0.25) {
        // Diffuse globular/stellar halo
        const phi = Math.acos(2 * rand(i * 7 + 2) - 1);
        const theta = rand(i * 7 + 3) * Math.PI * 2;
        const r = 12_000 + Math.pow(rand(i * 7 + 4), 0.7) * 58_000;
        x = r * Math.sin(phi) * Math.cos(theta);
        y = r * Math.cos(phi) * 0.6;
        z = r * Math.sin(phi) * Math.sin(theta);
        hex = "#b8d0ff";
        br = 0.16 + rand(i * 7 + 5) * 0.22;
        sz = 1.1 + rand(i * 7 + 6) * 1.0;
      } else if (u < 0.31) {
        // Local Orion-Cygnus Spur passing through Sun (-rSun, 0, 0)
        const t = rand(i * 7 + 2) * 2 - 1; // -1..1 along spur
        const r = rSun + t * 4_500;
        const phi = Math.PI + t * 0.42 + (rand(i * 7 + 3) - 0.5) * 0.12;
        x = r * Math.cos(phi);
        z = -r * Math.sin(phi);
        y = (rand(i * 7 + 4) - 0.5) * 1_100;
        hex = rand(i * 7 + 5) < 0.4 ? "#b6d6ff" : "#fff1da";
        br = 0.45 + rand(i * 7 + 6) * 0.5;
        sz = 1.3 + rand(i * 7 + 7) * 1.5;
      } else {
        // 4 logarithmic spiral arms
        const armIdx = Math.floor(rand(i * 7 + 2) * 4);
        // Set base angles so Sagittarius-Carina passes inside Sun (~20 kly) and Perseus outside (~33 kly)
        const armOffsets = [Math.PI + 0.55, Math.PI + 0.55 + Math.PI, Math.PI - 0.58, Math.PI - 0.58 + Math.PI];
        const rMin = 7_500;
        const rMax = 56_000;
        const r = rMin + Math.pow(rand(i * 7 + 3), 0.65) * (rMax - rMin);
        const phi = armOffsets[armIdx]! - kWind * Math.log(r / 18_000);
        const spreadAngle = (0.09 + (r / rMax) * 0.14) * (rand(i * 7 + 4) + rand(i * 7 + 5) - 1);
        const radialScatter = (rand(i * 7 + 6) - 0.5) * (1_800 + r * 0.08);
        const rr = r + radialScatter;
        const ang = phi + spreadAngle;
        x = rr * Math.cos(ang);
        z = -rr * Math.sin(ang);
        y = (rand(i * 7 + 7) - 0.5) * (700 + r * 0.045);

        const youngBias = Math.max(0, 1 - Math.abs(spreadAngle) * 7);
        const colorPick = rand(i * 7 + 8);
        if (colorPick < 0.35 * youngBias) hex = "#a8caff";
        else if (colorPick < 0.55) hex = "#fff2de";
        else if (colorPick < 0.8) hex = "#ffd29e";
        else hex = "#ffb27d";
        br = 0.35 + rand(i * 7 + 9) * 0.58;
        sz = 1.2 + rand(i * 7 + 10) * 1.8;
      }

      sPos[i * 3] = x;
      sPos[i * 3 + 1] = y;
      sPos[i * 3 + 2] = z;
      const c = new THREE.Color(hex);
      sCol[i * 3] = c.r * br;
      sCol[i * 3 + 1] = c.g * br;
      sCol[i * 3 + 2] = c.b * br;
      sSizes[i] = sz;
    }

    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
    sg.setAttribute("aColor", new THREE.BufferAttribute(sCol, 3));
    sg.setAttribute("aSize", new THREE.BufferAttribute(sSizes, 1));
    const sm = createCosmicPointMaterial({ opacity: 0.72, sizeScale: 1.0, maxShellDist: 0 });

    // Dust lanes along inner edge of spiral arms
    const dPos = new Float32Array(dustCount * 3);
    const dCol = new Float32Array(dustCount * 3);
    const dSizes = new Float32Array(dustCount);
    const dustColor = new THREE.Color("#441c0d");
    for (let i = 0; i < dustCount; i++) {
      const armIdx = Math.floor(rand(i * 5 + 1) * 4);
      const armOffsets = [Math.PI + 0.55, Math.PI + 0.55 + Math.PI, Math.PI - 0.58, Math.PI - 0.58 + Math.PI];
      const r = 6_000 + Math.pow(rand(i * 5 + 2), 0.7) * 46_000;
      const phi = armOffsets[armIdx]! - kWind * Math.log(r / 18_000) + 0.14;
      const scatter = (rand(i * 5 + 3) - 0.5) * 0.14;
      dPos[i * 3] = r * Math.cos(phi + scatter);
      dPos[i * 3 + 2] = -r * Math.sin(phi + scatter);
      dPos[i * 3 + 1] = (rand(i * 5 + 4) - 0.5) * 450;
      const br = 0.25 + rand(i * 5 + 5) * 0.4;
      dCol[i * 3] = dustColor.r * br;
      dCol[i * 3 + 1] = dustColor.g * br;
      dCol[i * 3 + 2] = dustColor.b * br;
      dSizes[i] = 3.2 + rand(i * 5 + 6) * 3.0;
    }

    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(dPos, 3));
    dg.setAttribute("aColor", new THREE.BufferAttribute(dCol, 3));
    dg.setAttribute("aSize", new THREE.BufferAttribute(dSizes, 1));
    const dm = createCosmicPointMaterial({
      opacity: 0.35,
      sizeScale: 1.0,
      maxShellDist: 0,
      blending: THREE.NormalBlending,
      isDust: true,
    });

    // Lightweight Local-Group LOD proxy (first 1,600 stars sampled from sPos/sCol)
    const pPos = sPos.slice(0, proxyCount * 3);
    const pCol = sCol.slice(0, proxyCount * 3);
    const pSizes = new Float32Array(proxyCount);
    for (let i = 0; i < proxyCount; i++) pSizes[i] = 1.8;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    pg.setAttribute("aColor", new THREE.BufferAttribute(pCol, 3));
    pg.setAttribute("aSize", new THREE.BufferAttribute(pSizes, 1));
    const pm = createCosmicPointMaterial({ opacity: 0.78, sizeScale: 1.0, maxShellDist: 0 });

    return {
      mwStarGeo: sg,
      mwStarMat: sm,
      mwDustGeo: dg,
      mwDustMat: dm,
      mwProxyGeo: pg,
      mwProxyMat: pm,
    };
  }, []);

  useEffect(() => () => {
    hipGeo.dispose(); hipMat.dispose();
    nearGeo.dispose(); nearMat.dispose();
    diskGeo.dispose(); diskMat.dispose();
    mwStarGeo.dispose(); mwStarMat.dispose();
    mwDustGeo.dispose(); mwDustMat.dispose();
    mwProxyGeo.dispose(); mwProxyMat.dispose();
  }, [hipGeo, hipMat, nearGeo, nearMat, diskGeo, diskMat, mwStarGeo, mwStarMat, mwDustGeo, mwDustMat, mwProxyGeo, mwProxyMat]);

  useFrame(() => {
    const cam = cameraRef.current;
    const d = cam.distanceLY;
    const scale = cam.worldScale;
    const [cx, cy, cz] = cam.cameraPosLY;
    const [gcx, gcy, gcz] = GALACTIC_CENTER_POSITION_LY;
    const isEarthView = cam.earthView;
    const specIdx = spectrumToShaderIndex(spectrumBand);
    const bortleSpec = getBortleSpec(bortleLevel);
    const starBortleDim = isEarthView && specIdx === 0 ? Math.max(0.28, 0.35 + bortleSpec.milkyWayFactor * 0.65) : 1.0;
    const mwBortleFactor = isEarthView && specIdx === 0 ? bortleSpec.milkyWayFactor : 1.0;

    // 1. ESA Hipparcos bright sky stars (always crisp in Earth View; Solar System -> Milky Way in 3D)
    if (hipRef.current) {
      const op = isEarthView ? 1.0 : smoothWindow(Math.log10(Math.max(1e-10, d)), -10, -8, 4.9, 5.45);
      hipRef.current.visible = op > 0.01;
      if (hipRef.current.visible) {
        hipMat.uniforms["uCamPos"]!.value.set(cx, cy, cz);
        hipMat.uniforms["uWorldScale"]!.value = scale;
        hipMat.uniforms["uOpacity"]!.value = op * 0.95;
        hipMat.uniforms["uSpectrumMode"]!.value = specIdx;
        hipMat.uniforms["uBortleDim"]!.value = starBortleDim;
      }
    }

    // 2. ESA Gaia DR3 Solar Neighborhood (< 95 ly)
    if (gaiaNearRef.current) {
      const op = isEarthView ? 0.55 : smoothWindow(Math.log10(Math.max(1e-10, d)), -2.1, -0.4, 3.3, 4.2);
      gaiaNearRef.current.visible = op > 0.01;
      if (gaiaNearRef.current.visible) {
        nearMat.uniforms["uCamPos"]!.value.set(cx, cy, cz);
        nearMat.uniforms["uWorldScale"]!.value = scale;
        nearMat.uniforms["uOpacity"]!.value = op * 0.9;
        nearMat.uniforms["uSpectrumMode"]!.value = specIdx;
        nearMat.uniforms["uBortleDim"]!.value = isEarthView ? Math.max(0.1, bortleSpec.milkyWayFactor) : 1.0;
      }
    }

    // 3. ESA Gaia DR3 Galactic Disk Tracers (1,000 - 40,000 ly)
    if (gaiaDiskRef.current) {
      const op = isEarthView ? 0.5 : smoothWindow(Math.log10(Math.max(1e-10, d)), 1.7, 2.7, 5.1, 5.65);
      gaiaDiskRef.current.visible = op > 0.01;
      if (gaiaDiskRef.current.visible) {
        diskMat.uniforms["uCamPos"]!.value.set(cx, cy, cz);
        diskMat.uniforms["uWorldScale"]!.value = scale;
        diskMat.uniforms["uOpacity"]!.value = op * 0.88;
        diskMat.uniforms["uSpectrumMode"]!.value = specIdx;
        diskMat.uniforms["uBortleDim"]!.value = mwBortleFactor;
      }
    }

    // 4. Milky Way Continuum (high-res 20k stars when inside/near galaxy or subtle band in Earth View)
    const logD = Math.log10(Math.max(1e-10, d));
    const mwFullOp = isEarthView ? 0.28 * mwBortleFactor : smoothWindow(logD, 2.4, 3.6, 5.4, 5.95);
    const mwProxyOp = isEarthView ? 0 : smoothWindow(logD, 5.4, 5.8, 7.0, 7.6);
    const relGcX = cx - gcx;
    const relGcY = cy - gcy;
    const relGcZ = cz - gcz;

    if (mwStarsRef.current) {
      mwStarsRef.current.visible = mwFullOp > 0.01;
      if (mwStarsRef.current.visible) {
        mwStarMat.uniforms["uCamPos"]!.value.set(relGcX, relGcY, relGcZ);
        mwStarMat.uniforms["uWorldScale"]!.value = scale;
        mwStarMat.uniforms["uOpacity"]!.value = mwFullOp * (specIdx === 2 ? 0.52 : 0.72);
        mwStarMat.uniforms["uMaxShellDist"]!.value = isEarthView ? 4150.0 : 0.0;
        mwStarMat.uniforms["uSpectrumMode"]!.value = specIdx;
      }
    }

    if (mwDustRef.current) {
      mwDustRef.current.visible = isEarthView || (mwFullOp > 0.05 && d > 1500);
      if (mwDustRef.current.visible) {
        mwDustMat.blending = specIdx === 1 ? THREE.AdditiveBlending : THREE.NormalBlending;
        mwDustMat.uniforms["uCamPos"]!.value.set(relGcX, relGcY, relGcZ);
        mwDustMat.uniforms["uWorldScale"]!.value = scale;
        mwDustMat.uniforms["uOpacity"]!.value =
          specIdx === 1
            ? isEarthView
              ? 0.42
              : mwFullOp * 0.72
            : specIdx >= 2
              ? 0.04
              : isEarthView
                ? 0.14
                : mwFullOp * 0.34;
        mwDustMat.uniforms["uMaxShellDist"]!.value = isEarthView ? 4100.0 : 0.0;
        mwDustMat.uniforms["uSpectrumMode"]!.value = specIdx;
      }
    }

    if (mwProxyRef.current) {
      mwProxyRef.current.visible = mwProxyOp > 0.01;
      if (mwProxyRef.current.visible) {
        mwProxyMat.uniforms["uCamPos"]!.value.set(relGcX, relGcY, relGcZ);
        mwProxyMat.uniforms["uWorldScale"]!.value = scale;
        mwProxyMat.uniforms["uOpacity"]!.value = mwProxyOp * 0.78;
        mwProxyMat.uniforms["uSpectrumMode"]!.value = specIdx;
      }
    }

    if (bulgeSpriteRef.current) {
      const baseBulgeOp = isEarthView ? 0.16 : Math.max(mwFullOp * 0.75, mwProxyOp * 0.55);
      const bulgeOp =
        specIdx === 1 ? Math.min(0.95, baseBulgeOp * 1.25) : specIdx === 2 ? baseBulgeOp * 0.48 : specIdx === 3 ? baseBulgeOp * 0.22 : baseBulgeOp;
      bulgeSpriteRef.current.visible = bulgeOp > 0.01;
      if (bulgeSpriteRef.current.visible) {
        let bx = -relGcX * scale;
        let by = -relGcY * scale;
        let bz = -relGcZ * scale;
        const bDist = Math.hypot(bx, by, bz);
        if (isEarthView && bDist > 4000) {
          const f = 4000 / bDist;
          bx *= f;
          by *= f;
          bz *= f;
          bulgeSpriteRef.current.scale.set(1800, 1200, 1);
        } else {
          const s = Math.max(0.25, 36_000 * scale);
          bulgeSpriteRef.current.scale.set(s, s, 1);
        }
        bulgeSpriteRef.current.position.set(bx, by, bz);
        bulgeSpriteRef.current.material.color.set(
          specIdx === 1 ? "#ff823d" : specIdx === 2 ? "#59dcff" : specIdx === 3 ? "#74a8ff" : "#ffffff"
        );
        bulgeSpriteRef.current.material.opacity = bulgeOp;
      }
    }

    // Subtle Sun beacon when zoomed out to Milky Way scale (0.25 ly -> 180 kly)
    if (sunMarkerRef.current) {
      const sunOp = isEarthView ? 0 : smoothWindow(logD, -0.6, 0.2, 4.9, 5.4);
      const sunVisible = sunOp > 0.01;
      sunActiveRef.current = sunVisible;
      sunMarkerRef.current.visible = sunVisible;
      if (sunPickRef.current) sunPickRef.current.visible = sunVisible;
      if (sunVisible) {
        sunMarkerRef.current.position.set(-cx * scale, -cy * scale, -cz * scale);
        const distFromSunWorld = Math.hypot(cx, cy, cz) * scale;
        const dotSize = Math.max(0.1, Math.min(0.42, distFromSunWorld * 0.014));
        sunMarkerRef.current.scale.set(dotSize, dotSize, 1);
        sunMarkerRef.current.material.opacity = sunOp * 0.85;
        if (sunPickRef.current) {
          sunPickRef.current.position.set(-cx * scale, -cy * scale, -cz * scale);
          sunPickRef.current.scale.setScalar(Math.max(0.16, distFromSunWorld * 0.025));
        }
      }
    }
  });

  return (
    <group>
      <points ref={hipRef} geometry={hipGeo} material={hipMat} frustumCulled={false} />
      <points ref={gaiaNearRef} geometry={nearGeo} material={nearMat} frustumCulled={false} />
      <points ref={gaiaDiskRef} geometry={diskGeo} material={diskMat} frustumCulled={false} />
      <points ref={mwDustRef} geometry={mwDustGeo} material={mwDustMat} frustumCulled={false} />
      <points ref={mwStarsRef} geometry={mwStarGeo} material={mwStarMat} frustumCulled={false} />
      <points ref={mwProxyRef} geometry={mwProxyGeo} material={mwProxyMat} frustumCulled={false} />

      <sprite ref={bulgeSpriteRef}>
        <spriteMaterial
          map={bulgeTex}
          transparent
          opacity={0.7}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>

      <sprite ref={sunMarkerRef}>
        <spriteMaterial
          map={bulgeTex}
          color="#ffdd66"
          transparent
          opacity={0.85}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>

      <mesh
        ref={sunPickRef}
        raycast={raycastSun}
        onClick={(e) => {
          if (!sunActiveRef.current || e.delta > 10) return;
          e.stopPropagation();
          onMarkNativeClickHandled?.(e.nativeEvent);
          onSelect?.("sun");
        }}
        onPointerEnter={(e) => {
          if (!sunActiveRef.current) return;
          e.stopPropagation();
          document.body.style.cursor = "pointer";
        }}
        onPointerLeave={() => {
          document.body.style.cursor = "";
        }}
      >
        <sphereGeometry args={[1, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
}
