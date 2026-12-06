import type { MouseEvent, PointerEvent } from "react";
import * as THREE from "three";

import {
  AU_PER_LY,
  LY_PER_AU,
  bpRpToTeff,
  bvToTeff,
  eclipticJ2000ToGalacticXYZ,
  icrsToGalacticXYZ,
  luminosityDistanceMpcToComovingLY,
  parallaxMasToLY,
  redshiftToComovingLY,
  type Vec3,
} from "../astronomy/coordinates";
import {
  computeObserverFrame,
  galacticDirToAltAz,
  galacticDirToRaDec,
  type ObserverSite,
} from "../astronomy/earthObserver";
import { computeSolarBodyPositionLY } from "../astronomy/solarEphemeris";
import {
  TRACKED_SATELLITES,
  computeSatelliteHorizonPosition,
  type LiveIssFix,
} from "../astronomy/satelliteTracker";
import { CONSTELLATIONS, CONSTELLATION_STARS, type ConstellationDef } from "./constellationsData";
import {
  CELESTIAL_OBJECTS,
  getCelestialObject,
  getObjectPositionLY,
  type CelestialObject,
  type CosmicTone,
} from "./catalog";
import {
  ESA_GLADE_DEEP,
  ESA_GLADE_LANIAKEA,
  ESA_HIPPARCOS_STARS,
  ESA_PLANCK_CLUSTERS,
  type GaiaStarTuple,
  type GalaxyTuple,
  type HipparcosTuple,
  type PlanckClusterTuple,
} from "./esaBundleData";
import type { CosmicCameraState } from "../scene/cosmicCamera";
import { GALACTIC_CENTER_POSITION_LY } from "./realStarData";


const HIP_TO_FEATURED_ID: Record<number, string> = {
  8102: "tau-ceti",
  16537: "epsilon-eridani",
  11767: "polaris",
  21421: "aldebaran",
  24436: "rigel",
  24608: "capella",
  27989: "betelgeuse",
  30438: "canopus",
  32349: "sirius",
  37279: "procyon",
  65474: "spica",
  69673: "arcturus",
  71683: "alpha-centauri",
  80763: "antares",
  91262: "vega",
  97649: "altair",
  102098: "deneb",
  113368: "fomalhaut",
};

const FAMOUS_HIP_NAMES: Record<number, string> = {
  677: "Alpheratz",
  746: "Caph",
  2081: "Ankaa",
  3179: "Schedar",
  3419: "Diphda",
  4427: "Gamma Cassiopeiae",
  5447: "Mirach",
  7588: "Achernar",
  9640: "Almach",
  9884: "Hamal",
  14576: "Algol",
  15863: "Mirfak",
  25336: "Bellatrix",
  25428: "Elnath",
  25930: "Mintaka",
  26311: "Alnilam",
  26727: "Alnitak",
  27366: "Saiph",
  30324: "Mirzam",
  31681: "Alhena",
  33579: "Adhara",
  34444: "Wezen",
  35904: "Aludra",
  36850: "Castor",
  37826: "Pollux",
  41037: "Avior",
  42913: "Alsephina",
  44816: "Suhail",
  45238: "Miaplacidus",
  46390: "Alphard",
  49669: "Regulus",
  50583: "Algieba",
  53910: "Merak",
  54061: "Dubhe",
  57632: "Denebola",
  58001: "Phecda",
  59774: "Megrez",
  60718: "Acrux",
  61084: "Gacrux",
  62434: "Mimosa",
  62956: "Alioth",
  63608: "Vindemiatrix",
  65378: "Mizar",
  67301: "Alkaid",
  68702: "Hadar",
  68933: "Menkent",
  71681: "Toliman (Alpha Cen B)",
  72105: "Izar",
  72607: "Kochab",
  76267: "Alphecca",
  82273: "Atria",
  85927: "Shaula",
  86032: "Rasalhague",
  86228: "Sargas",
  87833: "Eltanin",
  90185: "Kaus Australis",
  92855: "Nunki",
  95947: "Albireo",
  97165: "Delta Cygni",
  100453: "Sadr",
  100751: "Peacock",
  105199: "Alderamin",
  107315: "Enif",
  109268: "Alnair",
  112122: "Beta Gruis",
  113881: "Scheat",
  113963: "Markab",
};

interface CachedCatalogIndexes {
  hipById: Map<number, HipparcosTuple>;
  conByAbbr: Map<string, ConstellationDef>;
  conByHip: Map<number, ConstellationDef>;
  gaiaById: Map<string, { tuple: GaiaStarTuple; posLY: Vec3 }>;
  hipPositions: Float64Array;
  hipDirs: Float64Array;
  extraConStars: Array<{ hipId: number; ra: number; dec: number; plx: number; mag: number; bv: number; pos: Vec3 }>;
  gaiaNearPositions: Float64Array;
  gaiaDiskPositions: Float64Array;
  planckPositions: Float64Array;
  gladeNearPositions: Float64Array;
  gladeDeepPositions: Float64Array;
  conRenderData: Array<{
    abbr: string;
    name: string;
    centroidDir: Vec3;
    centroidPosLY: Vec3;
    centroidRa: number;
    centroidDec: number;
    starCount: number;
    brightestMag: number | null;
    brightestHip: number | null;
    segments: Array<[Vec3, Vec3]>;
  }>;
  beltPositionsAU: Float64Array;
  kuiperPositionsAU: Float64Array;
}

let cachedIndexes: CachedCatalogIndexes | null = null;
let liveGaiaExtra: Array<{ tuple: GaiaStarTuple; posLY: Vec3 }> = [];
let liveGladeExtra: Array<{ tuple: GalaxyTuple; posLY: Vec3 }> = [];

export function registerLiveCosmicPickData(
  gaiaStars: Array<{ tuple: GaiaStarTuple; posLY: Vec3 }>,
  galaxies: Array<{ tuple: GalaxyTuple; posLY: Vec3 }>
) {
  liveGaiaExtra = gaiaStars;
  liveGladeExtra = galaxies;
  if (cachedIndexes) {
    for (const item of gaiaStars) {
      cachedIndexes.gaiaById.set(item.tuple[0], item);
    }
  }
}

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

function teffToSpectral(teff: number): { cls: string; tone: CosmicTone } {
  if (teff >= 30_000) return { cls: "O", tone: "ice" };
  if (teff >= 10_000) return { cls: "B", tone: "ice" };
  if (teff >= 7_500) return { cls: "A", tone: "ice" };
  if (teff >= 6_000) return { cls: "F", tone: "radiance" };
  if (teff >= 5_200) return { cls: "G", tone: "radiance" };
  if (teff >= 3_700) return { cls: "K", tone: "ember" };
  return { cls: "M", tone: "rose" };
}

function buildBeltPositions(count: number, rMin: number, rMax: number, incMax: number): Float64Array {
  const out = new Float64Array(count * 3);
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
    out[i * 3] = gx;
    out[i * 3 + 1] = gy;
    out[i * 3 + 2] = gz;
  }
  return out;
}

function ensureIndexes(): CachedCatalogIndexes {
  if (cachedIndexes) return cachedIndexes;

  const hipById = new Map<number, HipparcosTuple>();
  const hipPositions = new Float64Array(ESA_HIPPARCOS_STARS.length * 3);
  const hipDirs = new Float64Array(ESA_HIPPARCOS_STARS.length * 3);

  for (let i = 0; i < ESA_HIPPARCOS_STARS.length; i++) {
    const tuple = ESA_HIPPARCOS_STARS[i]!;
    hipById.set(tuple[0], tuple);
    const distLY = parallaxMasToLY(Math.max(tuple[3], 0.1));
    const [x, y, z] = icrsToGalacticXYZ(tuple[1], tuple[2], distLY);
    hipPositions[i * 3] = x;
    hipPositions[i * 3 + 1] = y;
    hipPositions[i * 3 + 2] = z;
    const len = Math.hypot(x, y, z) || 1;
    hipDirs[i * 3] = x / len;
    hipDirs[i * 3 + 1] = y / len;
    hipDirs[i * 3 + 2] = z / len;
  }

  const conByAbbr = new Map<string, ConstellationDef>();
  const conByHip = new Map<number, ConstellationDef>();
  const conRenderData: CachedCatalogIndexes["conRenderData"] = [];

  for (const con of CONSTELLATIONS) {
    conByAbbr.set(con.abbr.toLowerCase(), con);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let count = 0;
    const starIds = new Set<number>();
    const segments: Array<[Vec3, Vec3]> = [];
    let brightestMag: number | null = null;
    let brightestHip: number | null = null;

    for (const chain of con.lines) {
      for (const hid of chain) {
        starIds.add(hid);
        if (!conByHip.has(hid)) conByHip.set(hid, con);
        const s = CONSTELLATION_STARS[hid];
        if (s && (brightestMag == null || s[3] < brightestMag)) {
          brightestMag = s[3];
          brightestHip = hid;
        }
      }
      for (let i = 0; i < chain.length - 1; i++) {
        const sA = CONSTELLATION_STARS[chain[i]!];
        const sB = CONSTELLATION_STARS[chain[i + 1]!];
        if (!sA || !sB) continue;
        const pA = icrsToGalacticXYZ(sA[0], sA[1], 1);
        const pB = icrsToGalacticXYZ(sB[0], sB[1], 1);
        segments.push([pA, pB]);
        sx += pA[0] + pB[0];
        sy += pA[1] + pB[1];
        sz += pA[2] + pB[2];
        count += 2;
      }
    }

    if (count > 0) {
      const len = Math.hypot(sx, sy, sz) || 1;
      const dirVec = new THREE.Vector3(sx / len, sy / len, sz / len);
      const { raDeg, decDeg } = galacticDirToRaDec(dirVec);
      conRenderData.push({
        abbr: con.abbr,
        name: con.name,
        centroidDir: [dirVec.x, dirVec.y, dirVec.z],
        centroidPosLY: [dirVec.x * 450, dirVec.y * 450, dirVec.z * 450],
        centroidRa: raDeg,
        centroidDec: decDeg,
        starCount: starIds.size,
        brightestMag,
        brightestHip,
        segments,
      });
    }
  }

  const extraConStars: CachedCatalogIndexes["extraConStars"] = [];
  for (const [idStr, [ra, dec, plx, mag, bv]] of Object.entries(CONSTELLATION_STARS)) {
    const hipId = Number(idStr);
    if (!hipById.has(hipId)) {
      const distLY = parallaxMasToLY(Math.max(plx, 0.1));
      extraConStars.push({
        hipId,
        ra,
        dec,
        plx,
        mag,
        bv,
        pos: icrsToGalacticXYZ(ra, dec, distLY),
      });
    }
  }

  const gaiaById = new Map<string, { tuple: GaiaStarTuple; posLY: Vec3 }>();
  const buildGaiaArr = (list: GaiaStarTuple[]) => {
    const arr = new Float64Array(list.length * 3);
    for (let i = 0; i < list.length; i++) {
      const t = list[i]!;
      const posLY = icrsToGalacticXYZ(t[1], t[2], parallaxMasToLY(Math.max(t[3], 0.01)));
      arr[i * 3] = posLY[0];
      arr[i * 3 + 1] = posLY[1];
      arr[i * 3 + 2] = posLY[2];
      gaiaById.set(t[0], { tuple: t, posLY });
    }
    return arr;
  };

  // Lazy import of Gaia arrays from esaBundleData without duplicating source
  const gaiaNearPositions = buildGaiaArr(ESA_GAIA_NEARBY_STARS_REF());
  const gaiaDiskPositions = buildGaiaArr(ESA_GAIA_DISK_STARS_REF());
  for (const item of liveGaiaExtra) {
    gaiaById.set(item.tuple[0], item);
  }

  const planckPositions = new Float64Array(ESA_PLANCK_CLUSTERS.length * 3);
  for (let i = 0; i < ESA_PLANCK_CLUSTERS.length; i++) {
    const [, ra, dec, z] = ESA_PLANCK_CLUSTERS[i]!;
    const [x, y, zc] = icrsToGalacticXYZ(ra, dec, redshiftToComovingLY(z));
    planckPositions[i * 3] = x;
    planckPositions[i * 3 + 1] = y;
    planckPositions[i * 3 + 2] = zc;
  }

  const gladeNearPositions = new Float64Array(ESA_GLADE_LANIAKEA.length * 3);
  for (let i = 0; i < ESA_GLADE_LANIAKEA.length; i++) {
    const [ra, dec, dlMpc, z] = ESA_GLADE_LANIAKEA[i]!;
    const [x, y, zc] = icrsToGalacticXYZ(ra, dec, luminosityDistanceMpcToComovingLY(dlMpc, z));
    gladeNearPositions[i * 3] = x;
    gladeNearPositions[i * 3 + 1] = y;
    gladeNearPositions[i * 3 + 2] = zc;
  }

  const gladeDeepPositions = new Float64Array(ESA_GLADE_DEEP.length * 3);
  for (let i = 0; i < ESA_GLADE_DEEP.length; i++) {
    const [ra, dec, dlMpc, z] = ESA_GLADE_DEEP[i]!;
    const distLY = z > 0.05 ? redshiftToComovingLY(z) : luminosityDistanceMpcToComovingLY(dlMpc, z);
    const [x, y, zc] = icrsToGalacticXYZ(ra, dec, distLY);
    gladeDeepPositions[i * 3] = x;
    gladeDeepPositions[i * 3 + 1] = y;
    gladeDeepPositions[i * 3 + 2] = zc;
  }

  cachedIndexes = {
    hipById,
    conByAbbr,
    conByHip,
    gaiaById,
    hipPositions,
    hipDirs,
    extraConStars,
    gaiaNearPositions,
    gaiaDiskPositions,
    planckPositions,
    gladeNearPositions,
    gladeDeepPositions,
    conRenderData,
    beltPositionsAU: buildBeltPositions(2200, 2.15, 3.25, 0.14),
    kuiperPositionsAU: buildBeltPositions(1800, 30.0, 50.0, 0.22),
  };
  return cachedIndexes;
}

import { ESA_GAIA_DISK_STARS, ESA_GAIA_NEARBY_STARS } from "./esaBundleData";
function ESA_GAIA_NEARBY_STARS_REF() {
  return ESA_GAIA_NEARBY_STARS;
}
function ESA_GAIA_DISK_STARS_REF() {
  return ESA_GAIA_DISK_STARS;
}

export const KUIPER_BELT_OBJECT: CelestialObject = {
  id: "kuiper-belt",
  name: "Kuiper Belt",
  kind: "asteroid belt",
  region: "Outer Solar System · 30–50 AU",
  introduction: "A vast circumstellar disc of icy planetesimals extending beyond Neptune's orbit.",
  description:
    "Spanning roughly 30 AU to 50 AU from the Sun, the Kuiper Belt preserves frozen remnants of the protoplanetary disk—including Pluto, Haumea, Makemake, Eris's inner scattered kin, and Arrokoth.",
  distance: "30–50 AU from the Sun",
  atmosphere: "Vacuum · frozen methane, nitrogen & water ices",
  temperature: "−225 °C to −240 °C",
  detail: { label: "Resonant anchor", value: "Pluto–Neptune 2:3 resonance" },
  note: "More than 20× wider and orders of magnitude more massive than the inner Main Asteroid Belt.",
  tone: "ice",
  primaryScale: "solar-system",
  distanceLY: 40 * LY_PER_AU,
  esaCatalogId: "IAU Outer Solar System Minor Bodies",
  positionLY: computeSolarBodyPositionLY("pluto"),
  physicalRadiusLY: 10 * LY_PER_AU,
  idealViewDistanceLY: 95 * LY_PER_AU,
  lodRangeLY: [0.00015, 0.08],
  scale: { "solar-system": computeSolarBodyPositionLY("pluto") },
};

const LOCAL_GROUP_CLICK_TARGETS: Array<{ id: string; ra: number; dec: number; distLY: number; radiusLY: number }> = [
  { id: "andromeda", ra: 10.6847, dec: 41.2688, distLY: 2_537_000, radiusLY: 76_000 },
  { id: "triangulum", ra: 23.4621, dec: 30.6602, distLY: 2_730_000, radiusLY: 30_500 },
  { id: "large-magellanic-cloud", ra: 80.8942, dec: -69.7561, distLY: 163_000, radiusLY: 16_000 },
  { id: "small-magellanic-cloud", ra: 13.1583, dec: -72.8003, distLY: 203_700, radiusLY: 9_450 },
  { id: "messier-32", ra: 10.6743, dec: 40.8652, distLY: 2_490_000, radiusLY: 3_250 },
  { id: "messier-110", ra: 10.0919, dec: 41.6854, distLY: 2_690_000, radiusLY: 8_500 },
  { id: "ic-10", ra: 5.0722, dec: 59.3038, distLY: 2_200_000, radiusLY: 3_000 },
  { id: "ngc-6822", ra: 296.2342, dec: -14.7976, distLY: 1_630_000, radiusLY: 3_500 },
  { id: "fornax-dwarf", ra: 39.9971, dec: -34.4492, distLY: 480_000, radiusLY: 3_500 },
];

function buildHipparcosObject(hipId: number, tuple: HipparcosTuple): CelestialObject {
  const [id, ra, dec, plx, mag, bv] = tuple;
  const idx = ensureIndexes();
  const con = idx.conByHip.get(hipId);
  const distLY = parallaxMasToLY(Math.max(plx, 0.1));
  const teff = Math.round(bvToTeff(bv));
  const { cls, tone } = teffToSpectral(teff);
  const posLY = icrsToGalacticXYZ(ra, dec, distLY);
  const knownName = FAMOUS_HIP_NAMES[id];
  const displayName = knownName ? `${knownName} (HIP ${id})` : `HIP ${id}`;
  const region = con ? `${con.name} · Hipparcos Star` : "Milky Way · ESA Hipparcos";

  return {
    id: `hip:${id}`,
    name: displayName,
    kind: "star",
    spectralClass: cls,
    region,
    introduction: knownName
      ? `${knownName} is a magnitude ${mag.toFixed(2)} spectral ${cls}-type star${con ? ` in ${con.name}` : ""}, mapped astrometrically by ESA Hipparcos.`
      : `ESA Hipparcos catalog star (magnitude ${mag.toFixed(2)}, spectral class ${cls})${con ? ` in ${con.name}` : ""}.`,
    description: `A ${teff.toLocaleString()} K star located roughly ${distLY.toFixed(distLY < 100 ? 1 : 0)} light-years from the Solar System (Hipparcos parallax ${plx.toFixed(2)} mas, color index B−V ${bv >= 0 ? "+" : ""}${bv.toFixed(2)}).`,
    distance: `${distLY < 100 ? distLY.toFixed(2) : Math.round(distLY).toLocaleString()} light-years`,
    atmosphere: `Type-${cls} stellar photosphere`,
    temperature: `${teff.toLocaleString()} K`,
    detail: { label: "Visual magnitude", value: `Hp ${mag.toFixed(2)}` },
    note: con
      ? `Anchor member along the classical stick figure of ${con.name} (${con.abbr}).`
      : `Measured directly by ESA's Hipparcos space astrometry mission.`,
    tone,
    primaryScale: "milky-way",
    raDeg: ra,
    decDeg: dec,
    distanceLY: distLY,
    esaCatalogId: `ESA Hipparcos HIP ${id}`,
    positionLY: posLY,
    physicalRadiusLY: 1e-7,
    idealViewDistanceLY: Math.max(1.5, Math.min(800, distLY * 0.45)),
    lodRangeLY: [0.02, 100_000],
    scale: { "milky-way": posLY },
  };
}

function buildGaiaObject(sourceId: string, item: { tuple: GaiaStarTuple; posLY: Vec3 }): CelestialObject {
  const [, ra, dec, plx, gMag, bpRp, rawTeff] = item.tuple;
  const distLY = parallaxMasToLY(Math.max(plx, 0.01));
  const teff = Math.round(rawTeff ?? bpRpToTeff(bpRp ?? 0.8));
  const { cls, tone } = teffToSpectral(teff);
  const shortId = sourceId.length > 10 ? `Gaia ${sourceId.slice(-8)}` : `Gaia DR3 ${sourceId}`;

  return {
    id: `gaia:${sourceId}`,
    name: `Gaia DR3 ${sourceId}`,
    kind: "star",
    spectralClass: cls,
    region: distLY < 100 ? "Solar Neighborhood · Gaia DR3" : "Milky Way Disk · Gaia DR3",
    introduction: `A ${teff.toLocaleString()} K spectral ${cls}-type star from ESA Gaia Data Release 3 (G = ${gMag.toFixed(2)} mag).`,
    description: `Triangulated at parallax ${plx.toFixed(2)} mas (~${distLY < 100 ? distLY.toFixed(1) : Math.round(distLY).toLocaleString()} light-years from Earth) with color index Bp−Rp ${(bpRp ?? 0.8).toFixed(2)}.`,
    distance: `${distLY < 100 ? distLY.toFixed(2) : Math.round(distLY).toLocaleString()} light-years`,
    atmosphere: `Type-${cls} stellar photosphere`,
    temperature: `${teff.toLocaleString()} K`,
    detail: { label: "Gaia G-mag", value: `${gMag.toFixed(2)} (${shortId})` },
    note: `Part of ESA Gaia DR3's billion-star 3D kinematic atlas of our galaxy.`,
    tone,
    primaryScale: "milky-way",
    raDeg: ra,
    decDeg: dec,
    distanceLY: distLY,
    esaCatalogId: `ESA Gaia DR3 ${sourceId}`,
    positionLY: item.posLY,
    physicalRadiusLY: 1e-7,
    idealViewDistanceLY: Math.max(1.2, Math.min(2500, distLY * 0.35)),
    lodRangeLY: [0.02, 120_000],
    scale: { "milky-way": item.posLY },
  };
}

function buildConstellationObject(abbr: string): CelestialObject | undefined {
  const idx = ensureIndexes();
  const con = idx.conByAbbr.get(abbr.toLowerCase());
  const meta = idx.conRenderData.find((c) => c.abbr.toLowerCase() === abbr.toLowerCase());
  if (!con || !meta) return undefined;

  const brightInfo =
    meta.brightestHip != null
      ? FAMOUS_HIP_NAMES[meta.brightestHip]
        ? `${FAMOUS_HIP_NAMES[meta.brightestHip]} (mag ${meta.brightestMag?.toFixed(2)})`
        : `HIP ${meta.brightestHip} (mag ${meta.brightestMag?.toFixed(2)})`
      : "Hipparcos vertex stars";

  return {
    id: `con:${con.abbr}`,
    name: `${con.name}${con.meaning ? ` — ${con.meaning}` : ""}`,
    kind: "constellation",
    region: `IAU Constellation · ${con.abbr}`,
    introduction: `${con.name} (${con.abbr})${con.meaning ? `, "${con.meaning}",` : ""} is one of the 88 official IAU sky regions charted on Earth's celestial sphere.`,
    description: `Connected in COSMO across ${meta.starCount} verified ESA Hipparcos anchor stars along the Western Stellarium asterism pattern. Apparent sky alignments bring stars at vast ranges of light-year distances onto a shared Earth-sky direction.`,
    distance: `${meta.starCount} asterism stars`,
    atmosphere: "Earth sky celestial region",
    temperature: brightInfo,
    detail: { label: "Brightest vertex", value: brightInfo },
    note: `Click From Earth anytime to center ${con.name}, or log tonight's visual sightings in Observation Logbook.`,
    tone: "ice",
    primaryScale: "milky-way",
    raDeg: meta.centroidRa,
    decDeg: meta.centroidDec,
    distanceLY: 450,
    esaCatalogId: `IAU ${con.abbr} · ESA Hipparcos`,
    positionLY: meta.centroidPosLY,
    physicalRadiusLY: 80,
    idealViewDistanceLY: 450,
    lodRangeLY: [1, 80_000],
    scale: { "milky-way": meta.centroidPosLY },
  };
}

function buildSatelliteObject(
  satId: string,
  earthOpts?: { skyDate: Date; latDeg: number; lonDeg: number; liveIssFix?: LiveIssFix | null }
): CelestialObject | undefined {
  const sat = TRACKED_SATELLITES.find((s) => s.id === satId);
  if (!sat) return undefined;

  const skyDate = earthOpts?.skyDate ?? new Date();
  const site: ObserverSite = {
    id: "active",
    label: "Observer",
    latDeg: earthOpts?.latDeg ?? 28.6139,
    lonDeg: earthOpts?.lonDeg ?? 77.209,
  };
  const livePos = computeSatelliteHorizonPosition(sat, skyDate, site, earthOpts?.liveIssFix ?? null);
  const earthPos = computeSolarBodyPositionLY("earth", skyDate);
  const nominalDistLY = 200 * LY_PER_AU;
  const posLY: Vec3 = [
    earthPos[0] + livePos.galacticDir[0] * nominalDistLY,
    earthPos[1] + livePos.galacticDir[1] * nominalDistLY,
    earthPos[2] + livePos.galacticDir[2] * nominalDistLY,
  ];
  const { raDeg, decDeg } = galacticDirToRaDec(
    new THREE.Vector3(livePos.galacticDir[0], livePos.galacticDir[1], livePos.galacticDir[2])
  );

  return {
    id: `sat:${sat.id}`,
    name: sat.name,
    kind: "spacecraft",
    region: `LEO · NORAD ${sat.noradId}`,
    introduction: `${sat.role} orbiting Earth at ~${sat.altitudeKm} km altitude (${sat.inclinationDeg.toFixed(1)}° inclination, ${sat.meanMotionRevPerDay.toFixed(2)} orbits/day).`,
    description: `Current pass over sub-satellite point ${Math.abs(livePos.subLatDeg).toFixed(1)}°${livePos.subLatDeg >= 0 ? "N" : "S"}, ${Math.abs(livePos.subLonDeg).toFixed(1)}°${livePos.subLonDeg >= 0 ? "E" : "W"} at slant range ${Math.round(livePos.rangeKm).toLocaleString()} km (${livePos.sunlit ? "Sunlit in orbit" : "Inside Earth's shadow cone"}).`,
    distance: `${sat.altitudeKm} km altitude`,
    atmosphere: livePos.sunlit ? "Sunlit pass" : "Earth umbra",
    temperature: `Mag ${sat.visualMag.toFixed(1)}`,
    detail: { label: "NORAD / Inclination", value: `${sat.noradId} · ${sat.inclinationDeg.toFixed(2)}°` },
    note: `Track upcoming evening & dawn visible passes from Sky Planner.`,
    tone: "leaf",
    primaryScale: "solar-system",
    raDeg,
    decDeg,
    distanceLY: nominalDistLY,
    esaCatalogId: `NORAD Catalog ${sat.noradId}`,
    positionLY: posLY,
    physicalRadiusLY: 0.00001 * LY_PER_AU,
    idealViewDistanceLY: 0.00045 * LY_PER_AU,
    lodRangeLY: [1e-9, 0.03],
    scale: { "solar-system": posLY },
  };
}

function buildPlanckClusterObject(index: number): CelestialObject | undefined {
  const row: PlanckClusterTuple | undefined = ESA_PLANCK_CLUSTERS[index];
  if (!row) return undefined;
  const [clusterName, ra, dec, z, msz, snr] = row;
  const distLY = redshiftToComovingLY(z);
  const posLY = icrsToGalacticXYZ(ra, dec, distLY);

  return {
    id: `psz2:${index}`,
    name: clusterName,
    kind: "cluster",
    region: `Planck PSZ2 · z = ${z.toFixed(4)}`,
    introduction: `Massive Sunyaev-Zel'dovich galaxy cluster detected by ESA's Planck space observatory at SNR ${snr.toFixed(1)}.`,
    description: `At cosmological redshift z = ${z.toFixed(4)} (~${(distLY / 1_000_000).toFixed(1)} million light-years comoving distance), superheated intracluster plasma scatters cosmic microwave background photons cleanly enough for Planck all-sky detection.`,
    distance: `${distLY >= 1e9 ? `${(distLY / 1e9).toFixed(2)} Gly` : `${Math.round(distLY / 1e6).toLocaleString()} Mly`}`,
    atmosphere: "Sunyaev-Zel'dovich X-ray intracluster plasma",
    temperature: msz != null ? `${msz.toFixed(2)} × 10¹⁴ M☉ (M500)` : `SNR ${snr.toFixed(1)}`,
    detail: { label: "ESA Planck PSZ2", value: `z = ${z.toFixed(4)} · SNR ${snr.toFixed(1)}` },
    note: `Verified entry from the Second Planck Catalogue of Sunyaev-Zel'dovich Sources.`,
    tone: msz != null && msz > 5 ? "ember" : "leaf",
    primaryScale: "cosmic-web",
    raDeg: ra,
    decDeg: dec,
    redshift: z,
    distanceLY: distLY,
    esaCatalogId: clusterName,
    positionLY: posLY,
    physicalRadiusLY: 8_000_000,
    idealViewDistanceLY: Math.max(40_000_000, distLY * 0.25),
    lodRangeLY: [20_000_000, 9.5e10],
    scale: { "cosmic-web": posLY },
  };
}

function buildGladeObject(
  source: "near" | "deep" | "live",
  index: number
): CelestialObject | undefined {
  let tuple: GalaxyTuple | undefined;
  let posLY: Vec3 | undefined;

  if (source === "near") {
    tuple = ESA_GLADE_LANIAKEA[index];
  } else if (source === "deep") {
    tuple = ESA_GLADE_DEEP[index];
  } else {
    const item = liveGladeExtra[index];
    tuple = item?.tuple;
    posLY = item?.posLY;
  }
  if (!tuple) return undefined;

  const [ra, dec, dlMpc, z, absMag, rawLabel] = tuple;
  const distLY =
    source === "deep" && z > 0.05 ? redshiftToComovingLY(z) : luminosityDistanceMpcToComovingLY(dlMpc, z);
  const resolvedPos = posLY ?? icrsToGalacticXYZ(ra, dec, distLY);
  const isQso = source === "deep" && (absMag === -25.5 || (rawLabel != null && rawLabel !== "G"));
  const cleanLabel = rawLabel && rawLabel !== "G" ? rawLabel.trim() : null;
  const name = cleanLabel
    ? cleanLabel
    : isQso
      ? `Cosmic Web Quasar (z = ${z.toFixed(2)})`
      : `GLADE+ ${z >= 0.1 ? "Deep " : ""}Galaxy (${ra.toFixed(2)}°, ${dec >= 0 ? "+" : ""}${dec.toFixed(2)}°)`;

  return {
    id: `glade:${source}:${index}`,
    name,
    kind: isQso ? "black hole" : "galaxy",
    region:
      distLY >= 1e9
        ? `Cosmic Web · ${(distLY / 1e9).toFixed(2)} Gly`
        : `Laniakea / Local Web · ${Math.round(distLY / 1e6)} Mly`,
    introduction: isQso
      ? `Luminous high-redshift active galactic nucleus / quasar shining across cosmological expansion at z = ${z.toFixed(3)}.`
      : `Extragalactic host mapped by the GLADE+ all-sky redshift catalog (${Math.round(dlMpc).toLocaleString()} Mpc luminosity distance).`,
    description: `Located at ICRS RA ${ra.toFixed(3)}°, Dec ${dec.toFixed(3)}° (z = ${z.toFixed(4)})${absMag != null ? `, absolute B-magnitude ${absMag.toFixed(1)}` : ""}. Traces the large-scale filaments and supercluster walls of the cosmic web.`,
    distance: `${distLY >= 1e9 ? `${(distLY / 1e9).toFixed(2)} Gly` : `${Math.round(distLY / 1e6).toLocaleString()} Mly`}`,
    atmosphere: isQso ? "Relativistic quasar accretion disk" : "Extragalactic stellar & H II disk",
    temperature: absMag != null ? `M_B = ${absMag.toFixed(1)}` : `z = ${z.toFixed(4)}`,
    detail: { label: "Redshift", value: `z = ${z.toFixed(4)} (dL ${Math.round(dlMpc)} Mpc)` },
    note: `Resolved directly from the bundled ESA ESASky / GLADE+ cosmological galaxy survey.`,
    tone: isQso ? "ember" : "ice",
    primaryScale: "cosmic-web",
    raDeg: ra,
    decDeg: dec,
    redshift: z,
    distanceLY: distLY,
    esaCatalogId: cleanLabel ?? `GLADE+ z=${z.toFixed(4)}`,
    positionLY: resolvedPos,
    physicalRadiusLY: 80_000,
    idealViewDistanceLY: Math.max(12_000_000, distLY * 0.22),
    lodRangeLY: [5_000_000, 9.5e10],
    scale: { "cosmic-web": resolvedPos },
  };
}

/** Resolve any featured OR dynamically picked catalog object ID across Universe & EarthSky. */
export function resolveCelestialObject(
  id: string | null | undefined,
  earthOpts?: { skyDate: Date; latDeg: number; lonDeg: number; liveIssFix?: LiveIssFix | null }
): CelestialObject | undefined {
  if (!id) return undefined;
  const staticMatch = getCelestialObject(id);
  if (staticMatch) return staticMatch;
  if (id === "kuiper-belt") return KUIPER_BELT_OBJECT;

  const idx = ensureIndexes();

  if (id.startsWith("hip:")) {
    const hipId = Number(id.slice(4));
    const featuredId = HIP_TO_FEATURED_ID[hipId];
    if (featuredId) return getCelestialObject(featuredId);
    const hipTuple = idx.hipById.get(hipId);
    if (hipTuple) return buildHipparcosObject(hipId, hipTuple);
    const cStar = CONSTELLATION_STARS[hipId];
    if (cStar) {
      return buildHipparcosObject(hipId, [hipId, cStar[0], cStar[1], cStar[2], cStar[3], cStar[4]]);
    }
    return undefined;
  }

  if (id.startsWith("gaia:")) {
    const sourceId = id.slice(5);
    const entry = idx.gaiaById.get(sourceId);
    if (entry) return buildGaiaObject(sourceId, entry);
    return undefined;
  }

  if (id.startsWith("con:")) {
    return buildConstellationObject(id.slice(4));
  }

  if (id.startsWith("sat:")) {
    return buildSatelliteObject(id.slice(4), earthOpts);
  }

  if (id.startsWith("psz2:")) {
    const rowIdx = Number(id.slice(5));
    if (Number.isInteger(rowIdx)) return buildPlanckClusterObject(rowIdx);
    return undefined;
  }

  if (id.startsWith("glade:")) {
    const parts = id.split(":");
    const src = parts[1];
    const rowIdx = Number(parts[2]);
    if ((src === "near" || src === "deep" || src === "live") && Number.isInteger(rowIdx)) {
      return buildGladeObject(src, rowIdx);
    }
    return undefined;
  }

  return undefined;
}

/** Resolve angular click pick across shader point clouds, constellation lines, satellites & sky objects. */
export function pickCosmicObjectFromRay(params: {
  rayDir: THREE.Vector3;
  cam: CosmicCameraState;
  skyDate: Date;
  earthSite: ObserverSite;
  liveIssFix?: LiveIssFix | null;
  showConstellations: boolean;
  showSatellites: boolean;
  canClickDirection?: ((dir: THREE.Vector3) => boolean) | undefined;
}): string | null {
  const {
    rayDir,
    cam,
    skyDate,
    earthSite,
    liveIssFix,
    showConstellations,
    showSatellites,
    canClickDirection,
  } = params;

  if (canClickDirection && !canClickDirection(rayDir)) {
    return null;
  }

  const idx = ensureIndexes();
  const rx = rayDir.x;
  const ry = rayDir.y;
  const rz = rayDir.z;
  const fovDeg = cam.earthView ? cam.fovDeg : 44;
  const fovScale = fovDeg / 44;
  const [cx, cy, cz] = cam.cameraPosLY;
  const d = cam.distanceLY;
  const logD = Math.log10(Math.max(1e-10, d));

  let bestId: string | null = null;
  let bestScore = Infinity; // lower normalized angular distance wins

  const considerDirection = (
    id: string,
    dx: number,
    dy: number,
    dz: number,
    maxAngleRad: number,
    priorityWeight = 1.0
  ) => {
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-12) return;
    const dot = Math.max(-1, Math.min(1, (dx * rx + dy * ry + dz * rz) / len));
    if (dot < 0.8) return; // fast reject outside ~36°
    const ang = Math.acos(dot);
    if (ang <= maxAngleRad) {
      const score = (ang / maxAngleRad) * priorityWeight;
      if (score < bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
  };

  if (cam.earthView) {
    const earthPos = computeSolarBodyPositionLY("earth", skyDate);

    // 1. Tracked Satellites (when above horizon)
    if (showSatellites) {
      for (const sat of TRACKED_SATELLITES) {
        const livePos = computeSatelliteHorizonPosition(sat, skyDate, earthSite, liveIssFix ?? null);
        if (!livePos.aboveHorizon) continue;
        considerDirection(
          `sat:${sat.id}`,
          livePos.galacticDir[0],
          livePos.galacticDir[1],
          livePos.galacticDir[2],
          0.024 * fovScale,
          0.35
        );
      }
    }

    // 2. Solar System bodies visible from Earth (fallback if pick sphere edge was grazed)
    for (const obj of CELESTIAL_OBJECTS) {
      if (obj.secret || obj.id === "earth" || obj.id === "cosmic-web") continue;
      if (obj.isDynamicSolarBody) {
        const pos = computeSolarBodyPositionLY(obj.id, skyDate);
        considerDirection(
          obj.id,
          pos[0] - earthPos[0],
          pos[1] - earthPos[1],
          pos[2] - earthPos[2],
          0.022 * fovScale,
          0.42
        );
      } else {
        considerDirection(
          obj.id,
          obj.positionLY[0] - earthPos[0],
          obj.positionLY[1] - earthPos[1],
          obj.positionLY[2] - earthPos[2],
          0.017 * fovScale,
          obj.primaryScale === "milky-way" || obj.primaryScale === "local-group" ? 0.48 : 0.62
        );
      }
    }

    // 3. ESA Hipparcos 1,800 Bright Sky Stars
    const starCone = Math.max(0.005, 0.013 * fovScale);
    for (let i = 0; i < ESA_HIPPARCOS_STARS.length; i++) {
      const hip = ESA_HIPPARCOS_STARS[i]!;
      const targetId = HIP_TO_FEATURED_ID[hip[0]] ?? `hip:${hip[0]}`;
      // Brighter stars get a slightly nicer priority weight
      const magBoost = 0.72 + clamp01((hip[4] + 1.5) / 8.0) * 0.35;
      considerDirection(
        targetId,
        idx.hipDirs[i * 3]!,
        idx.hipDirs[i * 3 + 1]!,
        idx.hipDirs[i * 3 + 2]!,
        starCone,
        magBoost
      );
    }

    // 4. Faint Constellation Anchor Stars (not in top-1800 Hipparcos subset)
    for (const cs of idx.extraConStars) {
      considerDirection(`hip:${cs.hipId}`, cs.pos[0], cs.pos[1], cs.pos[2], starCone * 0.9, 0.92);
    }

    // 5. Gaia Nearby / Disk Stars visible in EarthSky
    for (let i = 0; i < ESA_GAIA_NEARBY_STARS.length; i++) {
      const tuple = ESA_GAIA_NEARBY_STARS[i]!;
      considerDirection(
        `gaia:${tuple[0]}`,
        idx.gaiaNearPositions[i * 3]! - earthPos[0],
        idx.gaiaNearPositions[i * 3 + 1]! - earthPos[1],
        idx.gaiaNearPositions[i * 3 + 2]! - earthPos[2],
        starCone * 0.85,
        1.02
      );
    }
    for (let i = 0; i < ESA_GAIA_DISK_STARS.length; i++) {
      const tuple = ESA_GAIA_DISK_STARS[i]!;
      considerDirection(
        `gaia:${tuple[0]}`,
        idx.gaiaDiskPositions[i * 3]! - earthPos[0],
        idx.gaiaDiskPositions[i * 3 + 1]! - earthPos[1],
        idx.gaiaDiskPositions[i * 3 + 2]! - earthPos[2],
        starCone * 0.78,
        1.08
      );
    }

    // 6. Constellation line segments (if user clicked along a stick figure between stars)
    if (showConstellations && bestId == null) {
      const lineThreshold = Math.max(0.004, 0.009 * fovScale);
      const vA = new THREE.Vector3();
      const vB = new THREE.Vector3();
      const crossAB = new THREE.Vector3();
      const proj = new THREE.Vector3();
      let bestLineAng = lineThreshold;

      for (const con of idx.conRenderData) {
        for (const [pA, pB] of con.segments) {
          vA.set(pA[0], pA[1], pA[2]);
          vB.set(pB[0], pB[1], pB[2]);
          crossAB.crossVectors(vA, vB);
          const nLen = crossAB.length();
          if (nLen < 1e-6) continue;
          crossAB.divideScalar(nLen);
          // Closest point on great circle plane to rayDir
          const signedDist = rayDir.dot(crossAB);
          if (Math.abs(signedDist) > lineThreshold) continue;
          proj.copy(rayDir).addScaledVector(crossAB, -signedDist).normalize();
          // Ensure proj lies between endpoints vA and vB along the minor arc
          const chordDot = vA.dot(vB);
          if (proj.dot(vA) >= chordDot - 0.002 && proj.dot(vB) >= chordDot - 0.002) {
            const ang = Math.abs(Math.asin(Math.max(-1, Math.min(1, signedDist))));
            if (ang < bestLineAng) {
              bestLineAng = ang;
              bestId = `con:${con.abbr}`;
            }
          }
        }
      }
    }

    return bestId;
  }

  // ── 3D UNIVERSE MODE ──────────────────────────────────────────────────────────
  // 1. Asteroid Belt & Kuiper Belt particles when in Solar System view
  if (d <= 0.25) {
    if (d > 1e-5 && d < 0.012) {
      const camAuX = cx * AU_PER_LY;
      const camAuY = cy * AU_PER_LY;
      const camAuZ = cz * AU_PER_LY;
      for (let i = 0; i < 2200; i++) {
        considerDirection(
          "asteroid-belt",
          idx.beltPositionsAU[i * 3]! - camAuX,
          idx.beltPositionsAU[i * 3 + 1]! - camAuY,
          idx.beltPositionsAU[i * 3 + 2]! - camAuZ,
          0.011,
          0.95
        );
      }
    }
    if (d > 1.5e-4 && d < 0.08) {
      const camAuX = cx * AU_PER_LY;
      const camAuY = cy * AU_PER_LY;
      const camAuZ = cz * AU_PER_LY;
      for (let i = 0; i < 1800; i++) {
        considerDirection(
          "kuiper-belt",
          idx.kuiperPositionsAU[i * 3]! - camAuX,
          idx.kuiperPositionsAU[i * 3 + 1]! - camAuY,
          idx.kuiperPositionsAU[i * 3 + 2]! - camAuZ,
          0.011,
          0.95
        );
      }
    }
  }

  // 2. Solar bodies fallback in Solar System / Nearby interstellar view
  if (d <= 0.25) {
    for (const obj of CELESTIAL_OBJECTS) {
      if (!obj.isDynamicSolarBody) continue;
      const pos = getObjectPositionLY(obj, skyDate);
      const dx = pos[0] - cx;
      const dy = pos[1] - cy;
      const dz = pos[2] - cz;
      const dist = Math.hypot(dx, dy, dz) || 1e-9;
      const appRad = Math.min(0.45, (obj.physicalRadiusLY / dist) * 1.15);
      considerDirection(obj.id, dx, dy, dz, Math.max(0.024, appRad), 0.45);
    }
  } else if (logD <= 5.4) {
    // Glowing Sun beacon in Milky Way layer
    considerDirection("sun", -cx, -cy, -cz, 0.024, 0.5);
  }

  // 3. Featured catalog landmarks & bright stars across LOD boundaries
  for (const obj of CELESTIAL_OBJECTS) {
    if (obj.isDynamicSolarBody) continue;
    const dx = obj.positionLY[0] - cx;
    const dy = obj.positionLY[1] - cy;
    const dz = obj.positionLY[2] - cz;
    const distFromCam = Math.hypot(dx, dy, dz);
    if (distFromCam < 1e-6) continue;
    // Allow featured Milky Way bright stars on sky shell when inside Solar System or Milky Way,
    // and galaxies/clusters across Local Group & Cosmic Web
    const [minView, maxView] = obj.lodRangeLY;
    const expandedVisible =
      (d <= 200_000 && obj.primaryScale === "milky-way" && !obj.secret) ||
      (d >= minView * 0.2 && d <= maxView * 2.5);
    if (!expandedVisible) continue;
    const angRadius = Math.max(0.016, Math.min(0.06, (obj.physicalRadiusLY / distFromCam) * 0.9));
    considerDirection(obj.id, dx, dy, dz, angRadius, 0.52);
  }

  // 4. Milky Way star point clouds matching MilkyWayLayer shader visibility windows
  const hipOp = smoothWindow(logD, -10, -8, 4.9, 5.45);
  if (hipOp > 0.01) {
    for (let i = 0; i < ESA_HIPPARCOS_STARS.length; i++) {
      const hip = ESA_HIPPARCOS_STARS[i]!;
      const dx = idx.hipPositions[i * 3]! - cx;
      const dy = idx.hipPositions[i * 3 + 1]! - cy;
      const dz = idx.hipPositions[i * 3 + 2]! - cz;
      const targetId = HIP_TO_FEATURED_ID[hip[0]] ?? `hip:${hip[0]}`;
      considerDirection(targetId, dx, dy, dz, 0.014, 0.8 + clamp01((hip[4] + 1.5) / 8.0) * 0.3);
    }
  }

  const nearOp = smoothWindow(logD, -2.1, -0.4, 3.3, 4.2);
  if (nearOp > 0.01) {
    for (let i = 0; i < ESA_GAIA_NEARBY_STARS.length; i++) {
      const tuple = ESA_GAIA_NEARBY_STARS[i]!;
      considerDirection(
        `gaia:${tuple[0]}`,
        idx.gaiaNearPositions[i * 3]! - cx,
        idx.gaiaNearPositions[i * 3 + 1]! - cy,
        idx.gaiaNearPositions[i * 3 + 2]! - cz,
        0.013,
        0.92
      );
    }
    for (const extra of liveGaiaExtra) {
      considerDirection(
        `gaia:${extra.tuple[0]}`,
        extra.posLY[0] - cx,
        extra.posLY[1] - cy,
        extra.posLY[2] - cz,
        0.013,
        0.9
      );
    }
  }

  const diskOp = smoothWindow(logD, 1.7, 2.7, 5.1, 5.65);
  if (diskOp > 0.01) {
    for (let i = 0; i < ESA_GAIA_DISK_STARS.length; i++) {
      const tuple = ESA_GAIA_DISK_STARS[i]!;
      considerDirection(
        `gaia:${tuple[0]}`,
        idx.gaiaDiskPositions[i * 3]! - cx,
        idx.gaiaDiskPositions[i * 3 + 1]! - cy,
        idx.gaiaDiskPositions[i * 3 + 2]! - cz,
        0.012,
        0.98
      );
    }
  }

  // 5. Milky Way Galaxy / Bulge when zoomed out (>= 35,000 ly)
  if (d >= 35_000 && d <= 40_000_000) {
    const gx = GALACTIC_CENTER_POSITION_LY[0] - cx;
    const gy = GALACTIC_CENTER_POSITION_LY[1] - cy;
    const gz = GALACTIC_CENTER_POSITION_LY[2] - cz;
    const distGc = Math.hypot(gx, gy, gz) || 1;
    const diskAng = Math.max(0.03, Math.min(0.18, (48_000 / distGc) * 0.85));
    considerDirection(d >= 160_000 ? "milky-way" : "sagittarius-a", gx, gy, gz, diskAng, 0.72);
  }

  // 6. Local Group 3D Spiral & Elliptical Galaxies
  const lgOp = smoothWindow(logD, 4.7, 5.4, 7.0, 7.55);
  if (lgOp > 0.01) {
    for (const gal of LOCAL_GROUP_CLICK_TARGETS) {
      const pos = icrsToGalacticXYZ(gal.ra, gal.dec, gal.distLY);
      const dx = pos[0] - cx;
      const dy = pos[1] - cy;
      const dz = pos[2] - cz;
      const distGal = Math.hypot(dx, dy, dz) || 1;
      const ang = Math.max(0.02, Math.min(0.14, (gal.radiusLY / distGal) * 0.95));
      considerDirection(gal.id, dx, dy, dz, ang, 0.55);
    }
  }

  // 7. ESA Planck PSZ2 Clusters, GLADE+ Laniakea & Deep Cosmic Web
  const planckOp = smoothWindow(logD, 7.45, 8.1, 10.75, 11.2);
  if (planckOp > 0.01) {
    for (let i = 0; i < ESA_PLANCK_CLUSTERS.length; i++) {
      considerDirection(
        `psz2:${i}`,
        idx.planckPositions[i * 3]! - cx,
        idx.planckPositions[i * 3 + 1]! - cy,
        idx.planckPositions[i * 3 + 2]! - cz,
        0.014,
        0.85
      );
    }
  }

  const lanOp = smoothWindow(logD, 6.55, 7.2, 9.7, 10.25);
  if (lanOp > 0.01) {
    for (let i = 0; i < ESA_GLADE_LANIAKEA.length; i++) {
      const label = ESA_GLADE_LANIAKEA[i]![5];
      const featuredId = label === "M 87" ? "m87" : `glade:near:${i}`;
      considerDirection(
        featuredId,
        idx.gladeNearPositions[i * 3]! - cx,
        idx.gladeNearPositions[i * 3 + 1]! - cy,
        idx.gladeNearPositions[i * 3 + 2]! - cz,
        0.012,
        0.94
      );
    }
    for (let i = 0; i < liveGladeExtra.length; i++) {
      const item = liveGladeExtra[i]!;
      considerDirection(
        `glade:live:${i}`,
        item.posLY[0] - cx,
        item.posLY[1] - cy,
        item.posLY[2] - cz,
        0.013,
        0.92
      );
    }
  }

  const deepOp = smoothWindow(logD, 8.4, 9.0, 10.85, 11.3);
  if (deepOp > 0.01) {
    for (let i = 0; i < ESA_GLADE_DEEP.length; i++) {
      considerDirection(
        `glade:deep:${i}`,
        idx.gladeDeepPositions[i * 3]! - cx,
        idx.gladeDeepPositions[i * 3 + 1]! - cy,
        idx.gladeDeepPositions[i * 3 + 2]! - cz,
        0.012,
        0.98
      );
    }
  }

  return bestId;
}

export function getConstellationCenters(): Array<{ abbr: string; name: string; dir: THREE.Vector3 }> {
  return ensureIndexes().conRenderData.map((c) => ({
    abbr: c.abbr,
    name: c.name,
    dir: new THREE.Vector3(c.centroidDir[0], c.centroidDir[1], c.centroidDir[2]),
  }));
}

export function createDragSafeHtmlClickHandlers(onClickAction: () => void) {
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      e.currentTarget.dataset["dx"] = String(e.clientX);
      e.currentTarget.dataset["dy"] = String(e.clientY);
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      const dx = Number(e.currentTarget.dataset["dx"] ?? e.clientX);
      const dy = Number(e.currentTarget.dataset["dy"] ?? e.clientY);
      if (Math.hypot(e.clientX - dx, e.clientY - dy) > 10) return;
      e.stopPropagation();
      onClickAction();
    },
  };
}

export function clearDynamicCatalogPickCacheForTest() {
  cachedIndexes = null;
  void getObjectPositionLY;
}

const INITIAL_EARTH_SKY_CANDIDATES = [
  "orion-nebula",
  "sirius",
  "vega",
  "jupiter",
  "saturn",
  "mars",
  "venus",
  "moon",
  "polaris",
  "arcturus",
  "altair",
  "capella",
  "rigel",
  "procyon",
  "betelgeuse",
  "aldebaran",
  "spica",
  "antares",
  "deneb",
  "canopus",
  "andromeda",
  "pleiades",
  "sun",
] as const;

export interface VisibleEarthSkyTarget {
  object: CelestialObject;
  azDeg: number;
  altDeg: number;
  positionLY: Vec3;
}

/**
 * Pick an Earth-Sky target guaranteed to sit comfortably above the local horizon (+12 deg or higher),
 * ensuring opening Earth Sky View starts aimed upward into the sky instead of below the terrain.
 */
export function pickVisibleEarthSkyTarget(
  preferredId: string | null | undefined,
  skyDate: Date,
  earthSite: ObserverSite,
  liveIssFix?: LiveIssFix | null
): VisibleEarthSkyTarget | null {
  const frame = computeObserverFrame(skyDate, earthSite.latDeg, earthSite.lonDeg);
  const earthPos = computeSolarBodyPositionLY("earth", skyDate);
  const dir = new THREE.Vector3();

  const evaluateCandidate = (id: string): VisibleEarthSkyTarget | null => {
    const obj = resolveCelestialObject(id, {
      skyDate,
      latDeg: earthSite.latDeg,
      lonDeg: earthSite.lonDeg,
      liveIssFix: liveIssFix ?? null,
    });
    if (!obj || obj.id === "earth" || obj.id === "cosmic-web") return null;
    const pos = getObjectPositionLY(obj, skyDate);
    dir.set(pos[0] - earthPos[0], pos[1] - earthPos[1], pos[2] - earthPos[2]);
    if (dir.lengthSq() < 1e-18) return null;
    dir.normalize();
    const { azDeg, altDeg } = galacticDirToAltAz(dir, frame);
    return { object: obj, azDeg, altDeg, positionLY: pos };
  };

  if (preferredId && preferredId !== "earth") {
    const pref = evaluateCandidate(preferredId);
    if (pref && pref.altDeg >= 12) {
      return pref;
    }
  }

  let bestNightTarget: VisibleEarthSkyTarget | null = null;
  let bestNightScore = -Infinity;
  let highestAny: VisibleEarthSkyTarget | null = null;

  for (const candId of INITIAL_EARTH_SKY_CANDIDATES) {
    const evaled = evaluateCandidate(candId);
    if (!evaled) continue;
    if (!highestAny || evaled.altDeg > highestAny.altDeg) {
      highestAny = evaled;
    }
    if (evaled.object.id === "sun") continue;
    if (evaled.altDeg < 14) continue;
    const midSkyScore = 40 - Math.abs(evaled.altDeg - 38);
    if (midSkyScore > bestNightScore) {
      bestNightScore = midSkyScore;
      bestNightTarget = evaled;
    }
  }

  if (bestNightTarget) return bestNightTarget;
  if (highestAny && highestAny.altDeg >= 12) return highestAny;
  return null;
}
