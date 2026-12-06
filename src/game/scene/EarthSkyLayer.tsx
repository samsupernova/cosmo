// Earth Observer / Planetarium Sky Layer:
// Renders all 88 IAU constellations (verified ESA Hipparcos vertices), constellation names
// (frustum-culled LOD), celestial RA/Dec & Ecliptic grids, and optional local horizon ground mask
// with N/NE/E/SE/S/SW/W/NW compass markers computed from live Sidereal Time + Lat/Lon.

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";

import { createDragSafeHtmlClickHandlers } from "../data/dynamicCatalog";

import {
  bvToTeff,
  eclipticJ2000ToGalacticXYZ,
  icrsToGalacticXYZ,
  teffToRGB,
  type Vec3,
} from "../astronomy/coordinates";
import {
  altAzToGalacticDir,
  computeObserverFrame,
  galacticDirToAltAz,
  type ObserverFrame,
  type ObserverSite,
} from "../astronomy/earthObserver";
import { computeSolarBodyPositionLY } from "../astronomy/solarEphemeris";
import { getBortleSpec } from "../astronomy/skyPlanner";
import {
  TRACKED_SATELLITES,
  computeSatelliteHorizonPosition,
  sampleSatelliteSkyTrail,
  type LiveIssFix,
} from "../astronomy/satelliteTracker";
import { CONSTELLATIONS, CONSTELLATION_STARS } from "../data/constellationsData";
import type { CosmicCameraState } from "./cosmicCamera";
import {
  createCosmicPointMaterial,
  spectrumToShaderIndex,
  type SpectrumBand,
} from "./cosmicShaders";
import {
  createCmbHorizonShaderMaterial,
  createEarthAtmosphereDomeMaterial,
  createEarthTerrainMaterial,
} from "./galaxyShader";

const SKY_DOME_RADIUS = 3850;
const GRID_RADIUS = 3920;
const HORIZON_RADIUS = 3240;
// Inside closest lunar approach (~0.238 WebGL units at 1 AU = 100) and outside near clip (0.005)
// so opaque solid Earth terrain automatically depth-occludes all below-horizon stars, planets & lines.
const TERRAIN_SHELL_RADIUS = 0.16;
const NO_RAYCAST: THREE.Object3D["raycast"] = () => {};

export interface EarthViewOptions {
  enabled: boolean;
  showConstellations: boolean;
  showGrid: boolean;
  showHorizon: boolean;
  latDeg: number;
  lonDeg: number;
  skyDate: Date;
  spectrumBand?: SpectrumBand;
  bortleLevel?: number;
  solidHorizon?: boolean;
  showSatellites?: boolean;
  liveIssFix?: LiveIssFix | null;
}

const COMPASS_POINTS: Array<{ label: string; azDeg: number }> = [
  { label: "N · 0°", azDeg: 0 },
  { label: "NE · 45°", azDeg: 45 },
  { label: "E · 90°", azDeg: 90 },
  { label: "SE · 135°", azDeg: 135 },
  { label: "S · 180°", azDeg: 180 },
  { label: "SW · 225°", azDeg: 225 },
  { label: "W · 270°", azDeg: 270 },
  { label: "NW · 315°", azDeg: 315 },
];

const ALTITUDE_RINGS_DEG = [15, 30, 60] as const;

interface ConstellationCentroid {
  abbr: string;
  name: string;
  dir: THREE.Vector3;
}

function horizonRidgeDeg(azRad: number): number {
  const raw =
    1.75 +
    1.25 * Math.sin(azRad * 3.0 + 0.5) +
    0.85 * Math.sin(azRad * 7.0 - 1.1) +
    0.48 * Math.cos(azRad * 13.0 + 0.9);
  return Math.max(0.35, Math.min(4.4, raw));
}

export function EarthSkyLayer({
  cameraRef,
  options,
  onSelect,
  onMarkNativeClickHandled,
  canClickDirectionRef,
}: {
  cameraRef: React.MutableRefObject<CosmicCameraState>;
  options: EarthViewOptions;
  onSelect?: ((id: string) => void) | undefined;
  onMarkNativeClickHandled?: ((ev: MouseEvent) => void) | undefined;
  canClickDirectionRef?: React.MutableRefObject<((dir: THREE.Vector3) => boolean) | null> | undefined;
}) {
  const { camera } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const linesRef = useRef<THREE.LineSegments>(null);
  const vertexStarsRef = useRef<THREE.Points>(null);
  const gridRef = useRef<THREE.Group>(null);
  const horizonGroupRef = useRef<THREE.Group>(null);
  const horizonRingRef = useRef<THREE.LineSegments>(null);

  const labelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const compassElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const altElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const satElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const forwardVecRef = useRef(new THREE.Vector3());
  const sunLocalDirScratchRef = useRef(new THREE.Vector3());

  // 1. Build all 88 IAU constellation stick-figure segments & centroids on unit celestial sphere
  const { conLineGeo, conLineMat, conStarGeo, conStarMat, centroids } = useMemo(() => {
    const segPositions: number[] = [];
    const centroidList: ConstellationCentroid[] = [];

    for (const c of CONSTELLATIONS) {
      const sum = new THREE.Vector3();
      let count = 0;

      for (const chain of c.lines) {
        for (let i = 0; i < chain.length - 1; i++) {
          const sA = CONSTELLATION_STARS[chain[i]!];
          const sB = CONSTELLATION_STARS[chain[i + 1]!];
          if (!sA || !sB) continue;

          const pA = icrsToGalacticXYZ(sA[0], sA[1], SKY_DOME_RADIUS);
          const pB = icrsToGalacticXYZ(sB[0], sB[1], SKY_DOME_RADIUS);
          segPositions.push(pA[0], pA[1], pA[2], pB[0], pB[1], pB[2]);

          sum.x += pA[0] + pB[0];
          sum.y += pA[1] + pB[1];
          sum.z += pA[2] + pB[2];
          count += 2;
        }
      }

      if (count > 0) {
        centroidList.push({
          abbr: c.abbr,
          name: c.name,
          dir: sum.normalize(),
        });
      }
    }

    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(segPositions, 3));
    const lm = new THREE.LineBasicMaterial({
      color: "#6ba4d9",
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });

    // Render all 710 ESA Hipparcos constellation anchor stars cleanly so even fainter
    // constellation endpoints (> 5.3 mag) always appear at line vertices
    const starEntries = Object.values(CONSTELLATION_STARS);
    const sp = new Float32Array(starEntries.length * 3);
    const sc = new Float32Array(starEntries.length * 3);
    const ss = new Float32Array(starEntries.length);

    starEntries.forEach(([ra, dec, , mag, bv], i) => {
      const [x, y, z] = icrsToGalacticXYZ(ra, dec, SKY_DOME_RADIUS);
      sp[i * 3] = x;
      sp[i * 3 + 1] = y;
      sp[i * 3 + 2] = z;
      const [r, g, b] = teffToRGB(bvToTeff(bv));
      const br = Math.max(0.5, Math.min(1.0, 1.05 - mag * 0.09));
      sc[i * 3] = r * br;
      sc[i * 3 + 1] = g * br;
      sc[i * 3 + 2] = b * br;
      ss[i] = Math.max(1.8, Math.min(6.5, 5.2 - mag * 0.55));
    });

    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    sg.setAttribute("aColor", new THREE.BufferAttribute(sc, 3));
    sg.setAttribute("aSize", new THREE.BufferAttribute(ss, 1));
    const sm = createCosmicPointMaterial({
      opacity: 0.9,
      sizeScale: 1.0,
      maxShellDist: 0,
    });

    return {
      conLineGeo: lg,
      conLineMat: lm,
      conStarGeo: sg,
      conStarMat: sm,
      centroids: centroidList,
    };
  }, []);

  // 2. Build Equatorial RA/Dec Sky Grid + Ecliptic Circle
  const { eqGridGeo, eqGridMat, eclipticGeo, eclipticMat } = useMemo(() => {
    const pos: number[] = [];

    // Dec parallels (-60, -30, 0 celestial equator, +30, +60)
    for (const dec of [-60, -30, 0, 30, 60]) {
      const steps = 96;
      for (let s = 0; s < steps; s++) {
        const ra1 = (s / steps) * 360;
        const ra2 = ((s + 1) / steps) * 360;
        const p1 = icrsToGalacticXYZ(ra1, dec, GRID_RADIUS);
        const p2 = icrsToGalacticXYZ(ra2, dec, GRID_RADIUS);
        pos.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
      }
    }

    // RA hour circles every 30 deg (2h)
    for (let ra = 0; ra < 360; ra += 30) {
      const steps = 48;
      for (let s = 0; s < steps; s++) {
        const d1 = -85 + (s / steps) * 170;
        const d2 = -85 + ((s + 1) / steps) * 170;
        const p1 = icrsToGalacticXYZ(ra, d1, GRID_RADIUS);
        const p2 = icrsToGalacticXYZ(ra, d2, GRID_RADIUS);
        pos.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
      }
    }

    const eg = new THREE.BufferGeometry();
    eg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const em = new THREE.LineBasicMaterial({
      color: "#2b4d6e",
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });

    // Ecliptic plane ring (path of Sun, Moon, and Planets across the zodiac)
    const eclPos: number[] = [];
    const eSteps = 120;
    for (let s = 0; s < eSteps; s++) {
      const a1 = (s / eSteps) * Math.PI * 2;
      const a2 = ((s + 1) / eSteps) * Math.PI * 2;
      const p1 = eclipticJ2000ToGalacticXYZ(Math.cos(a1), Math.sin(a1), 0, GRID_RADIUS);
      const p2 = eclipticJ2000ToGalacticXYZ(Math.cos(a2), Math.sin(a2), 0, GRID_RADIUS);
      eclPos.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    }
    const eclG = new THREE.BufferGeometry();
    eclG.setAttribute("position", new THREE.Float32BufferAttribute(eclPos, 3));
    const eclM = new THREE.LineBasicMaterial({
      color: "#d4a656",
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });

    return { eqGridGeo: eg, eqGridMat: em, eclipticGeo: eclG, eclipticMat: eclM };
  }, []);

  // 3. Build Interpretive 3D Horizon: 0° ring (translucent mode) + crest azimuth ticks +
  //    mountain skyline rim + +15°/+30°/+60° altitude dome + meridian arc + unified solid Earth cap + sky dome
  const {
    horizonRingGeo,
    horizonRingMat,
    crestTicksGeo,
    crestTicksMat,
    ridgeLineGeo,
    ridgeLineMat,
    altGridGeo,
    altGridMat,
    meridianGeo,
    meridianMat,
    groundGeo,
    groundMat,
    atmDomeGeo,
    atmDomeMat,
  } = useMemo(() => {
    const ringPts: number[] = [];
    const steps = 240;
    for (let s = 0; s < steps; s++) {
      const a1 = (s / steps) * Math.PI * 2;
      const a2 = ((s + 1) / steps) * Math.PI * 2;
      ringPts.push(
        Math.cos(a1) * HORIZON_RADIUS,
        0,
        Math.sin(a1) * HORIZON_RADIUS,
        Math.cos(a2) * HORIZON_RADIUS,
        0,
        Math.sin(a2) * HORIZON_RADIUS
      );
    }

    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.Float32BufferAttribute(ringPts, 3));
    const rm = new THREE.LineBasicMaterial({
      color: "#738a9c",
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });

    // Azimuth tick marks rising cleanly above the mountain ridge crest every 15 deg
    const tickPts: number[] = [];
    for (let azDeg = 0; azDeg < 360; azDeg += 15) {
      const azRad = (azDeg * Math.PI) / 180;
      const crestDeg = horizonRidgeDeg(azRad);
      const r0 = ((crestDeg + 0.1) * Math.PI) / 180;
      const r1 = ((crestDeg + (azDeg % 45 === 0 ? 1.1 : 0.6)) * Math.PI) / 180;
      tickPts.push(
        Math.cos(azRad) * Math.cos(r0) * HORIZON_RADIUS,
        Math.sin(r0) * HORIZON_RADIUS,
        Math.cos(r0) * Math.sin(azRad) * HORIZON_RADIUS,
        Math.cos(azRad) * Math.cos(r1) * HORIZON_RADIUS,
        Math.sin(r1) * HORIZON_RADIUS,
        Math.cos(r1) * Math.sin(azRad) * HORIZON_RADIUS
      );
    }
    const ctg = new THREE.BufferGeometry();
    ctg.setAttribute("position", new THREE.Float32BufferAttribute(tickPts, 3));
    const ctm = new THREE.LineBasicMaterial({
      color: "#7e95a8",
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });

    // Crisp mountain skyline rim curve aligned inside solid terrain crest
    const ridgeSteps = 240;
    const ridgeLinePts: number[] = [];
    const ridgeRadius = TERRAIN_SHELL_RADIUS * 0.996;
    for (let s = 0; s < ridgeSteps; s++) {
      const a = (s / ridgeSteps) * Math.PI * 2;
      const nextA = ((s + 1) / ridgeSteps) * Math.PI * 2;
      const elev1 = (horizonRidgeDeg(a) * Math.PI) / 180;
      const elev2 = (horizonRidgeDeg(nextA) * Math.PI) / 180;
      ridgeLinePts.push(
        Math.cos(a) * Math.cos(elev1) * ridgeRadius,
        Math.sin(elev1) * ridgeRadius,
        Math.sin(a) * Math.cos(elev1) * ridgeRadius,
        Math.cos(nextA) * Math.cos(elev2) * ridgeRadius,
        Math.sin(elev2) * ridgeRadius,
        Math.sin(nextA) * Math.cos(elev2) * ridgeRadius
      );
    }

    const ridgeLG = new THREE.BufferGeometry();
    ridgeLG.setAttribute("position", new THREE.Float32BufferAttribute(ridgeLinePts, 3));
    const ridgeLM = new THREE.LineBasicMaterial({
      color: "#8fa6b8",
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });

    // Unified seamless spherical Earth cap spanning from sculpted ridge crest down to nadir (-90 deg)
    const capAzSteps = 240;
    const capRingSteps = 44;
    const ggVerts: number[] = [];
    const ggIdx: number[] = [];
    const stride = capAzSteps + 1;
    for (let r = 0; r <= capRingSteps; r++) {
      const frac = Math.pow(r / capRingSteps, 1.65);
      for (let s = 0; s <= capAzSteps; s++) {
        const az = (s / capAzSteps) * Math.PI * 2;
        const crestRad = (horizonRidgeDeg(az) * Math.PI) / 180;
        const elevRad = crestRad * (1 - frac) + (-Math.PI / 2) * frac;
        const hR = Math.cos(elevRad) * TERRAIN_SHELL_RADIUS;
        ggVerts.push(Math.cos(az) * hR, Math.sin(elevRad) * TERRAIN_SHELL_RADIUS, Math.sin(az) * hR);
      }
    }
    for (let r = 0; r < capRingSteps; r++) {
      for (let s = 0; s < capAzSteps; s++) {
        const v00 = r * stride + s;
        const v10 = (r + 1) * stride + s;
        const v01 = v00 + 1;
        const v11 = v10 + 1;
        ggIdx.push(v00, v10, v01, v01, v10, v11);
      }
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute("position", new THREE.Float32BufferAttribute(ggVerts, 3));
    gg.setIndex(ggIdx);
    const gm = createEarthTerrainMaterial();

    // Altitude Elevation Reference Rings (+15°, +30°, +60°) at sky dome
    const altPts: number[] = [];
    const altRingR = HORIZON_RADIUS + 420;
    for (const altDeg of ALTITUDE_RINGS_DEG) {
      const altRad = (altDeg * Math.PI) / 180;
      const yRing = Math.sin(altRad) * altRingR;
      const rRing = Math.cos(altRad) * altRingR;
      const segs = 96;
      for (let s = 0; s < segs; s++) {
        const a1 = (s / segs) * Math.PI * 2;
        const a2 = ((s + 1) / segs) * Math.PI * 2;
        altPts.push(
          Math.cos(a1) * rRing,
          yRing,
          Math.sin(a1) * rRing,
          Math.cos(a2) * rRing,
          yRing,
          Math.sin(a2) * rRing
        );
      }
    }
    const ag = new THREE.BufferGeometry();
    ag.setAttribute("position", new THREE.Float32BufferAttribute(altPts, 3));
    const am = new THREE.LineBasicMaterial({
      color: "#3b7699",
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });

    // Celestial Meridian Arc (North 0° -> Zenith +90° -> South 0°)
    const merPts: number[] = [];
    const merSteps = 72;
    for (let s = 0; s < merSteps; s++) {
      const p1 = (s / merSteps) * Math.PI;
      const p2 = ((s + 1) / merSteps) * Math.PI;
      merPts.push(
        Math.cos(p1) * altRingR,
        Math.sin(p1) * altRingR,
        0,
        Math.cos(p2) * altRingR,
        Math.sin(p2) * altRingR,
        0
      );
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute("position", new THREE.Float32BufferAttribute(merPts, 3));
    const mm = new THREE.LineBasicMaterial({
      color: "#738a9c",
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });

    // Bortle Skyglow & Solar Twilight Sky Dome
    const adg = new THREE.SphereGeometry(SKY_DOME_RADIUS - 110, 48, 32);
    const adm = createEarthAtmosphereDomeMaterial();

    return {
      horizonRingGeo: rg,
      horizonRingMat: rm,
      crestTicksGeo: ctg,
      crestTicksMat: ctm,
      ridgeLineGeo: ridgeLG,
      ridgeLineMat: ridgeLM,
      altGridGeo: ag,
      altGridMat: am,
      meridianGeo: mg,
      meridianMat: mm,
      groundGeo: gg,
      groundMat: gm,
      atmDomeGeo: adg,
      atmDomeMat: adm,
    };
  }, []);

  const { cmbDomeGeo, cmbDomeMat } = useMemo(() => {
    const g = new THREE.SphereGeometry(GRID_RADIUS + 40, 48, 32);
    const m = createCmbHorizonShaderMaterial(0.0);
    return { cmbDomeGeo: g, cmbDomeMat: m };
  }, []);

  useEffect(() => () => {
    conLineGeo.dispose(); conLineMat.dispose();
    conStarGeo.dispose(); conStarMat.dispose();
    eqGridGeo.dispose(); eqGridMat.dispose();
    eclipticGeo.dispose(); eclipticMat.dispose();
    horizonRingGeo.dispose(); horizonRingMat.dispose();
    crestTicksGeo.dispose(); crestTicksMat.dispose();
    ridgeLineGeo.dispose(); ridgeLineMat.dispose();
    altGridGeo.dispose(); altGridMat.dispose();
    meridianGeo.dispose(); meridianMat.dispose();
    groundGeo.dispose(); groundMat.dispose();
    atmDomeGeo.dispose(); atmDomeMat.dispose();
    cmbDomeGeo.dispose(); cmbDomeMat.dispose();
  }, [
    conLineGeo, conLineMat, conStarGeo, conStarMat, eqGridGeo, eqGridMat, eclipticGeo, eclipticMat,
    horizonRingGeo, horizonRingMat, crestTicksGeo, crestTicksMat, ridgeLineGeo, ridgeLineMat,
    altGridGeo, altGridMat, meridianGeo, meridianMat, groundGeo, groundMat, atmDomeGeo, atmDomeMat,
    cmbDomeGeo, cmbDomeMat,
  ]);

  const observerFrame: ObserverFrame = useMemo(
    () => computeObserverFrame(options.skyDate, options.latDeg, options.lonDeg),
    [options.skyDate, options.latDeg, options.lonDeg]
  );

  useEffect(() => {
    if (!canClickDirectionRef) return;
    if (!options.enabled || !options.showHorizon || options.solidHorizon === false) {
      canClickDirectionRef.current = null;
      return;
    }
    canClickDirectionRef.current = (dir: THREE.Vector3) => {
      const { altDeg, azDeg } = galacticDirToAltAz(dir, observerFrame);
      return altDeg >= horizonRidgeDeg((azDeg * Math.PI) / 180) - 0.35;
    };
    return () => {
      canClickDirectionRef.current = null;
    };
  }, [options.enabled, options.showHorizon, options.solidHorizon, observerFrame, canClickDirectionRef]);

  // Align horizontal ring & ground mask so local +Y matches Zenith, +X matches North, +Z matches East
  const horizonQuaternion = useMemo(() => {
    const m = new THREE.Matrix4().makeBasis(
      observerFrame.north,
      observerFrame.zenith,
      observerFrame.east
    );
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }, [observerFrame]);

  const compassVectors = useMemo(
    () =>
      COMPASS_POINTS.map((c) => {
        const alt = horizonRidgeDeg((c.azDeg * Math.PI) / 180) + 1.2;
        const dir = altAzToGalacticDir(alt, c.azDeg, observerFrame);
        return {
          ...c,
          pos: [dir[0] * HORIZON_RADIUS, dir[1] * HORIZON_RADIUS, dir[2] * HORIZON_RADIUS] as Vec3,
          dirVec: new THREE.Vector3(dir[0], dir[1], dir[2]),
        };
      }),
    [observerFrame]
  );

  const altitudeMarkers = useMemo(() => {
    const list: Array<{ id: string; label: string; pos: Vec3; dirVec: THREE.Vector3 }> = [];
    const badgeAzimuths = [0, 90, 180, 270];
    for (const altDeg of ALTITUDE_RINGS_DEG) {
      for (const az of badgeAzimuths) {
        const dir = altAzToGalacticDir(altDeg, az, observerFrame);
        list.push({
          id: `alt-${altDeg}-${az}`,
          label: `+${altDeg}°`,
          pos: [dir[0] * (HORIZON_RADIUS + 420), dir[1] * (HORIZON_RADIUS + 420), dir[2] * (HORIZON_RADIUS + 420)],
          dirVec: new THREE.Vector3(dir[0], dir[1], dir[2]),
        });
      }
    }
    const zDir = observerFrame.zenith;
    list.push({
      id: "zenith",
      label: "ZENITH +90°",
      pos: [zDir.x * (HORIZON_RADIUS + 420), zDir.y * (HORIZON_RADIUS + 420), zDir.z * (HORIZON_RADIUS + 420)],
      dirVec: zDir.clone(),
    });
    return list;
  }, [observerFrame]);

  const siteSpec: ObserverSite = useMemo(
    () => ({ id: "active", label: "Site", latDeg: options.latDeg, lonDeg: options.lonDeg }),
    [options.latDeg, options.lonDeg]
  );

  const satelliteRenderables = useMemo(() => {
    const r = SKY_DOME_RADIUS - 120;
    return TRACKED_SATELLITES.map((sat) => {
      const livePos = computeSatelliteHorizonPosition(sat, options.skyDate, siteSpec, options.liveIssFix ?? null);
      const pts = sampleSatelliteSkyTrail(sat, options.skyDate, siteSpec, r, options.liveIssFix ?? null);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: sat.color,
        transparent: true,
        opacity: livePos.aboveHorizon ? 0.55 : 0.14,
        depthWrite: false,
      });
      const lineObj = new THREE.Line(geo, mat);
      return {
        sat,
        livePos,
        posVec: new THREE.Vector3(
          livePos.galacticDir[0] * r,
          livePos.galacticDir[1] * r,
          livePos.galacticDir[2] * r
        ),
        dirVec: new THREE.Vector3(livePos.galacticDir[0], livePos.galacticDir[1], livePos.galacticDir[2]),
        lineObj,
        geo,
        mat,
      };
    });
  }, [options.skyDate, siteSpec, options.liveIssFix]);

  useEffect(
    () => () => {
      satelliteRenderables.forEach((s) => {
        s.geo.dispose();
        s.mat.dispose();
      });
    },
    [satelliteRenderables]
  );

  useFrame((_, dt) => {
    const cam = cameraRef.current;
    const isEarth = options.enabled;
    if (rootRef.current) rootRef.current.visible = isEarth;
    if (!isEarth) return;

    const specIdx = spectrumToShaderIndex(options.spectrumBand ?? "optical");
    const bortle = getBortleSpec(options.bortleLevel ?? 3);
    const solid = options.solidHorizon !== false;

    conLineMat.color.set(
      specIdx === 1 ? "#f59e0b" : specIdx === 2 ? "#38bdf8" : specIdx === 3 ? "#93c5fd" : "#6ba4d9"
    );
    conLineMat.opacity = specIdx === 0 ? Math.max(0.18, 0.24 + bortle.milkyWayFactor * 0.2) : 0.36;

    if (linesRef.current) linesRef.current.visible = options.showConstellations;
    if (vertexStarsRef.current) {
      vertexStarsRef.current.visible = true;
      conStarMat.uniforms["uCamPos"]!.value.set(0, 0, 0);
      conStarMat.uniforms["uWorldScale"]!.value = 1.0;
      conStarMat.uniforms["uSpectrumMode"]!.value = specIdx;
      conStarMat.uniforms["uBortleDim"]!.value =
        specIdx === 0 ? Math.max(0.32, 0.4 + bortle.milkyWayFactor * 0.6) : 1.0;
    }

    cmbDomeMat.uniforms["uTime"]!.value += dt;
    cmbDomeMat.uniforms["uOpacity"]!.value = specIdx === 3 ? 0.52 : 0.0;
    if (gridRef.current) gridRef.current.visible = options.showGrid;

    if (horizonGroupRef.current) {
      horizonGroupRef.current.visible = options.showHorizon;
      horizonGroupRef.current.quaternion.copy(horizonQuaternion);

      // Update solar depression & local sun direction for sky twilight + Bortle glow + nocturnal Earth terrain
      const earthPos = computeSolarBodyPositionLY("earth", options.skyDate);
      const sunPos = computeSolarBodyPositionLY("sun", options.skyDate);
      sunLocalDirScratchRef.current
        .set(sunPos[0] - earthPos[0], sunPos[1] - earthPos[1], sunPos[2] - earthPos[2])
        .normalize();
      const { altDeg: sunAltDeg } = galacticDirToAltAz(sunLocalDirScratchRef.current, observerFrame);

      const sunLocalX = sunLocalDirScratchRef.current.dot(observerFrame.north);
      const sunLocalY = sunLocalDirScratchRef.current.dot(observerFrame.zenith);
      const sunLocalZ = sunLocalDirScratchRef.current.dot(observerFrame.east);

      const wantTransparent = !solid;
      if (groundMat.transparent !== wantTransparent) {
        groundMat.transparent = wantTransparent;
        groundMat.depthWrite = solid;
        groundMat.needsUpdate = true;
      }
      groundMat.uniforms["uOpacity"]!.value = solid ? 1.0 : 0.36;
      groundMat.uniforms["uSunAltDeg"]!.value = sunAltDeg;
      groundMat.uniforms["uBortleGlow"]!.value = bortle.skyGlowStrength;
      groundMat.uniforms["uSpectrumMode"]!.value = specIdx;
      groundMat.uniforms["uSunDirLocal"]!.value.set(sunLocalX, sunLocalY, sunLocalZ);

      if (horizonRingRef.current) {
        horizonRingRef.current.visible = !solid;
      }

      atmDomeMat.uniforms["uBortleGlow"]!.value = bortle.skyGlowStrength;
      atmDomeMat.uniforms["uSunAltDeg"]!.value = sunAltDeg;
      atmDomeMat.uniforms["uSpectrumMode"]!.value = specIdx;
      atmDomeMat.uniforms["uSunDirLocal"]!.value.set(sunLocalX, sunLocalY, sunLocalZ);
    }

    // Frustum LOD for constellation, compass, altitude & satellite badges
    camera.getWorldDirection(forwardVecRef.current);
    const cosLimit = Math.cos(((cam.fovDeg * 0.65) * Math.PI) / 180);

    for (const c of centroids) {
      const el = labelElsRef.current[c.abbr];
      if (!el) continue;
      if (!options.showConstellations) {
        el.style.display = "none";
        continue;
      }
      const inView = c.dir.dot(forwardVecRef.current) > cosLimit;
      const aboveHorizon = !options.showHorizon || !solid || c.dir.dot(observerFrame.zenith) > -0.02;
      el.style.display = inView && aboveHorizon ? "block" : "none";
    }

    for (const cp of compassVectors) {
      const el = compassElsRef.current[cp.label];
      if (!el) continue;
      const inView = options.showHorizon && cp.dirVec.dot(forwardVecRef.current) > cosLimit * 0.85;
      el.style.display = inView ? "block" : "none";
    }

    for (const am of altitudeMarkers) {
      const el = altElsRef.current[am.id];
      if (!el) continue;
      const inView = options.showHorizon && options.showGrid && am.dirVec.dot(forwardVecRef.current) > cosLimit;
      el.style.display = inView ? "block" : "none";
    }

    for (const sr of satelliteRenderables) {
      const el = satElsRef.current[sr.sat.id];
      if (!el) continue;
      const showSat = (options.showSatellites ?? true) && sr.livePos.aboveHorizon;
      const inView = sr.dirVec.dot(forwardVecRef.current) > cosLimit;
      el.style.display = showSat && inView ? "block" : "none";
    }
  });

  if (!options.enabled) return null;

  return (
    <group ref={rootRef}>
      {/* Full-Sky Planck 2.725 K CMB Dome (active in CMB microwave mode) */}
      <mesh
        geometry={cmbDomeGeo}
        material={cmbDomeMat}
        visible={(options.spectrumBand ?? "optical") === "cmb"}
        frustumCulled={false}
      />

      {/* All 710 ESA Hipparcos constellation vertex stars */}
      <points ref={vertexStarsRef} geometry={conStarGeo} material={conStarMat} frustumCulled={false} />

      {/* 88 IAU Constellation Stick Figures */}
      <lineSegments ref={linesRef} geometry={conLineGeo} material={conLineMat} frustumCulled={false} />

      {/* Equatorial RA/Dec Grid + Ecliptic Plane */}
      <group ref={gridRef}>
        <lineSegments geometry={eqGridGeo} material={eqGridMat} frustumCulled={false} />
        <lineSegments geometry={eclipticGeo} material={eclipticMat} frustumCulled={false} />
      </group>

      {/* Local Horizon Plane, Mountain Ridge Silhouette, Altitude Rings, Meridian, and Atmospheric Dome */}
      <group ref={horizonGroupRef}>
        <mesh geometry={atmDomeGeo} material={atmDomeMat} frustumCulled={false} raycast={NO_RAYCAST} />
        <mesh geometry={groundGeo} material={groundMat} frustumCulled={false} raycast={NO_RAYCAST} />
        <lineSegments geometry={ridgeLineGeo} material={ridgeLineMat} frustumCulled={false} raycast={NO_RAYCAST} />
        <lineSegments geometry={crestTicksGeo} material={crestTicksMat} frustumCulled={false} raycast={NO_RAYCAST} />
        <lineSegments
          ref={horizonRingRef}
          geometry={horizonRingGeo}
          material={horizonRingMat}
          frustumCulled={false}
          raycast={NO_RAYCAST}
        />
        {options.showGrid ? (
          <>
            <lineSegments geometry={altGridGeo} material={altGridMat} frustumCulled={false} raycast={NO_RAYCAST} />
            <lineSegments geometry={meridianGeo} material={meridianMat} frustumCulled={false} raycast={NO_RAYCAST} />
          </>
        ) : null}
      </group>

      {/* Live Satellites & Predicted Orbital Sky Arcs */}
      {(options.showSatellites ?? true) ? (
        <group>
          {satelliteRenderables.map((sr) => (
            <group key={sr.sat.id} visible={sr.livePos.aboveHorizon}>
              <primitive object={sr.lineObj} />
              <mesh position={sr.posVec} raycast={NO_RAYCAST}>
                <sphereGeometry args={[18, 12, 12]} />
                <meshBasicMaterial color={sr.sat.color} />
              </mesh>
              <mesh
                position={sr.posVec}
                onClick={(e) => {
                  if (e.button !== 0 || !options.enabled || !sr.livePos.aboveHorizon || e.delta > 10) return;
                  e.stopPropagation();
                  onMarkNativeClickHandled?.(e.nativeEvent);
                  onSelect?.(`sat:${sr.sat.id}`);
                }}
                onPointerEnter={(e) => {
                  if (!options.enabled || !sr.livePos.aboveHorizon) return;
                  e.stopPropagation();
                  document.body.style.cursor = "pointer";
                }}
                onPointerLeave={() => {
                  document.body.style.cursor = "";
                }}
              >
                <sphereGeometry args={[95, 10, 10]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
              <Html center position={sr.posVec} style={{ pointerEvents: "none" }}>
                <div
                  ref={(node) => {
                    satElsRef.current[sr.sat.id] = node;
                  }}
                  style={{ display: "none" }}
                  {...createDragSafeHtmlClickHandlers(() => onSelect?.(`sat:${sr.sat.id}`))}
                  className="pointer-events-auto cursor-pointer select-none whitespace-nowrap rounded border border-white/[0.14] bg-[#080a0f]/90 px-1.5 py-0.5 font-mono text-[8.5px] uppercase text-zinc-200 shadow transition-colors hover:border-white/40 hover:text-white"
                >
                  {sr.sat.name.split(" ")[0]} · {Math.round(sr.livePos.altDeg)}°{sr.livePos.sunlit ? " ☀" : ""}
                </div>
              </Html>
            </group>
          ))}
        </group>
      ) : null}

      {/* Frustum-LOD Constellation Name Badges */}
      {centroids.map((c) => (
        <Html
          key={c.abbr}
          center
          position={[c.dir.x * SKY_DOME_RADIUS, c.dir.y * SKY_DOME_RADIUS, c.dir.z * SKY_DOME_RADIUS]}
          style={{ pointerEvents: "none" }}
        >
          <div
            ref={(node) => {
              labelElsRef.current[c.abbr] = node;
            }}
            style={{ display: "none" }}
            {...createDragSafeHtmlClickHandlers(() => onSelect?.(`con:${c.abbr}`))}
            className="pointer-events-auto cursor-pointer select-none whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-widest text-slate-300/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] transition-colors hover:bg-[#080a0f]/80 hover:text-white"
          >
            {c.name}
          </div>
        </Html>
      ))}

      {/* Horizon Cardinal & Degree Compass Badges */}
      {compassVectors.map((cp) => (
        <Html key={cp.label} center position={cp.pos} style={{ pointerEvents: "none" }}>
          <div
            ref={(node) => {
              compassElsRef.current[cp.label] = node;
            }}
            style={{ display: "none" }}
            className="pointer-events-none select-none whitespace-nowrap rounded border border-white/20 bg-[#080a0f]/90 px-1.5 py-0.5 font-mono text-[9px] font-medium text-zinc-100 shadow"
          >
            {cp.label}
          </div>
        </Html>
      ))}

      {/* Altitude Elevation & Zenith Indicators */}
      {altitudeMarkers.map((am) => (
        <Html key={am.id} center position={am.pos} style={{ pointerEvents: "none" }}>
          <div
            ref={(node) => {
              altElsRef.current[am.id] = node;
            }}
            style={{ display: "none" }}
            className="pointer-events-none select-none whitespace-nowrap rounded bg-[#080a0f]/75 px-1.5 py-0.5 font-mono text-[8px] text-zinc-400"
          >
            {am.label}
          </div>
        </Html>
      ))}
    </group>
  );
}
