// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  AU_PER_LY,
  ECLIPTIC_NORTH_IN_GALACTIC,
  LY_PER_AU,
  OBSERVABLE_UNIVERSE_RADIUS_LY,
  SUN_GALACTIC_CENTER_DISTANCE_LY,
  formatLightTravelTime,
  galacticDistanceLY,
  galacticLBToXYZ,
  icrsToGalacticXYZ,
  parallaxMasToLY,
  redshiftToComovingMpc,
} from "@/game/astronomy/coordinates";
import {
  SOLAR_SYSTEM_SPECS,
  computeSolarBodyPositionLY,
  getSolarBodyPositionAU,
} from "@/game/astronomy/solarEphemeris";
import {
  CELESTIAL_OBJECTS,
  getObjectPositionLY,
  scaleFromViewDistance,
} from "@/game/data/catalog";
import {
  altAzToGalacticDir,
  computeObserverFrame,
  galacticDirToAltAz,
  galacticDirToRaDec,
} from "@/game/astronomy/earthObserver";
import { CONSTELLATIONS, CONSTELLATION_STARS } from "@/game/data/constellationsData";
import {
  ESA_GAIA_DISK_STARS,
  ESA_GAIA_NEARBY_STARS,
  ESA_GLADE_DEEP,
  ESA_GLADE_LANIAKEA,
  ESA_HIPPARCOS_STARS,
  ESA_OUTREACH_IMAGES,
  ESA_PLANCK_CLUSTERS,
} from "@/game/data/esaBundleData";
import { findBundledEsaImage } from "@/game/data/esaLiveService";
import { COSMIC_TOURS } from "@/game/data/tours";
import {
  DEFAULT_UNIVERSE_CONSTANTS,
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
} from "@/game/astronomy/cosmicMixEngine";
import { formatRelativeSpaceDate } from "@/game/data/spaceNewsService";
import { analyzeEsaStellarPopulations, classifyStarHR } from "@/game/ml/stellarClassifier";
import { detectCosmicWebStructures } from "@/game/ml/cosmicWebClustering";
import { matchExoplanetTwin, predictOrbitalStabilityML } from "@/game/ml/habitabilityML";
import { sampleConstellationPlateSpots, solveStarFieldSpots } from "@/game/ml/skyPlateSolver";
import { extractMentionedCatalogObjects, runLocalCopilotFallback } from "@/game/ai/localCopilotFallback";
import {
  computeBlendedUp,
  createFlyToGoal,
  evaluateFlyTo,
} from "@/game/scene/cosmicCamera";
import {
  SPECTRUM_BANDS,
  createCosmicPointMaterial,
  spectrumToShaderIndex,
} from "@/game/scene/cosmicShaders";
import {
  createAccretionDiskShaderMaterial,
  createBlackHoleLensingMaterial,
  createCmbHorizonShaderMaterial,
  createEarthAtmosphereDomeMaterial,
  createEarthRidgeMaterial,
  createEarthTerrainMaterial,
  createRelativisticJetMaterial,
} from "@/game/scene/galaxyShader";
import { computeSonificationProfile } from "@/game/audio/cosmicSonification";
import { OBSERVER_PRESETS } from "@/game/astronomy/earthObserver";
import {
  compute24hVisibilityCurve,
  computeMoonPhaseInfo,
  computeSkyTwilight,
  computeTonightBestTargets,
  getBortleSpec,
} from "@/game/astronomy/skyPlanner";
import {
  TRACKED_SATELLITES,
  computeSatelliteHorizonPosition,
  predictUpcomingSatellitePasses,
  sampleSatelliteSkyTrail,
} from "@/game/astronomy/satelliteTracker";
import {
  computeBestMixLifePct,
  generateMixShortCode,
} from "@/game/backend/cosmoBackend";
import { getSupabaseConfig } from "@/lib/supabaseClient";
import {
  pickCosmicObjectFromRay,
  pickVisibleEarthSkyTarget,
  resolveCelestialObject,
} from "@/game/data/dynamicCatalog";
import * as THREE from "three";

describe("Unified astronomical coordinate frame", () => {
  it("maps the North Galactic Pole to +Y and Sagittarius A* near +X", () => {
    const ngp = icrsToGalacticXYZ(192.85948, 27.12825, 1000);
    expect(Math.abs(ngp[0])).toBeLessThan(0.1);
    expect(ngp[1]).toBeCloseTo(1000, 1);
    expect(Math.abs(ngp[2])).toBeLessThan(0.1);

    const sgrA = icrsToGalacticXYZ(266.4168, -29.0078, SUN_GALACTIC_CENTER_DISTANCE_LY);
    expect(sgrA[0]).toBeGreaterThan(26_600);
    expect(Math.abs(sgrA[1])).toBeLessThan(50);
    expect(Math.abs(sgrA[2])).toBeLessThan(50);
  });

  it("aligns ICRS->Galactic with Galactic (l, b) coordinates for Proxima Centauri", () => {
    const dist = parallaxMasToLY(768.0665);
    const fromIcrs = icrsToGalacticXYZ(217.3923, -62.6761, dist);
    const fromGal = galacticLBToXYZ(313.9255, -1.9178, dist);
    expect(fromIcrs[0]).toBeCloseTo(fromGal[0], 2);
    expect(fromIcrs[1]).toBeCloseTo(fromGal[1], 2);
    expect(fromIcrs[2]).toBeCloseTo(fromGal[2], 2);
  });

  it("tilts Ecliptic North by ~60.2 degrees relative to Galactic North", () => {
    const dot = ECLIPTIC_NORTH_IN_GALACTIC[1]; // dot with [0, 1, 0]
    const angleDeg = (Math.acos(dot) * 180) / Math.PI;
    expect(angleDeg).toBeGreaterThan(59.5);
    expect(angleDeg).toBeLessThan(61.0);
  });

  it("computes Planck 2018 comoving distances cleanly", () => {
    expect(redshiftToComovingMpc(0)).toBe(0);
    // At z = 1.0 in flat Planck 2018 cosmology, comoving radial distance is ~3395 Mpc
    const dc1 = redshiftToComovingMpc(1.0);
    expect(dc1).toBeGreaterThan(3250);
    expect(dc1).toBeLessThan(3550);
  });
});

describe("Solar System real-time ephemeris & true physical scale", () => {
  it("places Earth at ~1 AU and Moon at ~0.00257 AU from Earth", () => {
    const now = new Date("2026-06-15T00:00:00Z");
    const earthAU = getSolarBodyPositionAU("earth", now);
    const rEarth = Math.hypot(earthAU[0], earthAU[1], earthAU[2]);
    expect(rEarth).toBeGreaterThan(0.98);
    expect(rEarth).toBeLessThan(1.02);

    const moonAU = getSolarBodyPositionAU("moon", now);
    const distEarthMoonAU = Math.hypot(
      moonAU[0] - earthAU[0],
      moonAU[1] - earthAU[1],
      moonAU[2] - earthAU[2]
    );
    expect(distEarthMoonAU).toBeGreaterThan(0.0022);
    expect(distEarthMoonAU).toBeLessThan(0.0029);
  });

  it("places Jupiter, Saturn, Uranus, and Neptune at true heliocentric distances", () => {
    const now = new Date("2026-06-15T00:00:00Z");
    const rJup = Math.hypot(...getSolarBodyPositionAU("jupiter", now));
    const rSat = Math.hypot(...getSolarBodyPositionAU("saturn", now));
    const rUra = Math.hypot(...getSolarBodyPositionAU("uranus", now));
    const rNep = Math.hypot(...getSolarBodyPositionAU("neptune", now));

    expect(rJup).toBeGreaterThan(4.9);
    expect(rJup).toBeLessThan(5.5);
    expect(rSat).toBeGreaterThan(9.0);
    expect(rSat).toBeLessThan(10.1);
    expect(rUra).toBeGreaterThan(18.2);
    expect(rUra).toBeLessThan(20.2);
    expect(rNep).toBeGreaterThan(29.7);
    expect(rNep).toBeLessThan(30.5);
  });

  it("stores true physical planetary radii relative to AU", () => {
    expect(SOLAR_SYSTEM_SPECS["earth"]!.radiusAU).toBeCloseTo(6371 / 149_597_870.7, 7);
    expect(SOLAR_SYSTEM_SPECS["sun"]!.radiusAU).toBeGreaterThan(
      SOLAR_SYSTEM_SPECS["jupiter"]!.radiusAU * 9
    );
    expect(computeSolarBodyPositionLY("sun")[0]).toBe(0);
    expect(1 * LY_PER_AU * AU_PER_LY).toBeCloseTo(1, 10);
  });
});

describe("Continuous cosmic scale transitions & ESA data integrity", () => {
  it("transitions monotonically from Solar System to Milky Way to Local Group to Observable Universe", () => {
    expect(scaleFromViewDistance(12 * LY_PER_AU)).toBe("solar-system");
    expect(scaleFromViewDistance(0.01)).toBe("solar-system");
    expect(scaleFromViewDistance(4.24)).toBe("milky-way");
    expect(scaleFromViewDistance(92_000)).toBe("milky-way");
    expect(scaleFromViewDistance(2_537_000)).toBe("local-group");
    expect(scaleFromViewDistance(220_000_000)).toBe("cosmic-web");
    expect(scaleFromViewDistance(OBSERVABLE_UNIVERSE_RADIUS_LY)).toBe("cosmic-web");
  });

  it("gives every catalog landmark valid 3D positions and LOD ranges", () => {
    for (const obj of CELESTIAL_OBJECTS) {
      const pos = getObjectPositionLY(obj);
      expect(Number.isFinite(pos[0])).toBe(true);
      expect(Number.isFinite(pos[1])).toBe(true);
      expect(Number.isFinite(pos[2])).toBe(true);
      expect(obj.lodRangeLY[0]).toBeLessThan(obj.lodRangeLY[1]);
      expect(obj.idealViewDistanceLY).toBeGreaterThan(0);
    }
  });

  it("includes real multi-scale datasets fetched from ESA ESASky TAP", () => {
    expect(ESA_HIPPARCOS_STARS.length).toBeGreaterThanOrEqual(1500);
    expect(ESA_GAIA_NEARBY_STARS.length).toBeGreaterThanOrEqual(1000);
    expect(ESA_GAIA_DISK_STARS.length).toBeGreaterThanOrEqual(1500);
    expect(ESA_PLANCK_CLUSTERS.length).toBeGreaterThanOrEqual(1000);
    expect(ESA_GLADE_LANIAKEA.length).toBeGreaterThanOrEqual(1500);
    expect(ESA_GLADE_DEEP.length).toBeGreaterThanOrEqual(1000);
    expect(ESA_OUTREACH_IMAGES.length).toBeGreaterThanOrEqual(40);
  });

  it("blends camera up vector smoothly from Ecliptic North to Galactic North and flies smoothly across scales", () => {
    const upSolar = computeBlendedUp(12 * LY_PER_AU, new THREE.Vector3());
    expect(upSolar.x).toBeCloseTo(ECLIPTIC_NORTH_IN_GALACTIC[0], 4);
    expect(upSolar.y).toBeCloseTo(ECLIPTIC_NORTH_IN_GALACTIC[1], 4);

    const upGalaxy = computeBlendedUp(50_000, new THREE.Vector3());
    expect(upGalaxy.x).toBeCloseTo(0, 5);
    expect(upGalaxy.y).toBeCloseTo(1, 5);
    expect(upGalaxy.z).toBeCloseTo(0, 5);

    const earthPos = getObjectPositionLY(CELESTIAL_OBJECTS.find((o) => o.id === "earth")!);
    const m31Pos = getObjectPositionLY(CELESTIAL_OBJECTS.find((o) => o.id === "andromeda")!);
    const goal = createFlyToGoal(earthPos, 12 * LY_PER_AU, m31Pos, 4_200_000, 0);
    const outTarget: [number, number, number] = [0, 0, 0];

    const mid = evaluateFlyTo(goal, goal.durationSec * 0.5, outTarget);
    expect(mid.done).toBe(false);
    expect(mid.distanceLY).toBeGreaterThan(100);

    const end = evaluateFlyTo(goal, goal.durationSec + 0.1, outTarget);
    expect(end.done).toBe(true);
    expect(end.distanceLY).toBeCloseTo(4_200_000, 0);
    expect(outTarget[0]).toBeCloseTo(m31Pos[0], 1);
  });

  it("matches bundled ESA outreach photography by sky coordinates or name", () => {
    const ngc6822 = CELESTIAL_OBJECTS.find((o) => o.id === "ngc-6822")!;
    const match = findBundledEsaImage(ngc6822.raDeg!, ngc6822.decDeg!, ngc6822.name);
    if (match) {
      expect(match.url).toMatch(/^https:\/\/cdn\.esa/);
    }
    const sampleImg = ESA_OUTREACH_IMAGES[0]!;
    const directMatch = findBundledEsaImage(sampleImg.ra, sampleImg.dec, sampleImg.objectName ?? undefined);
    expect(directMatch?.url).toBe(sampleImg.url);
  });
});

describe("Earth Observer sky view & 88 IAU constellations", () => {
  it("contains all 88 IAU constellations backed by ESA Hipparcos stars", () => {
    expect(CONSTELLATIONS.length).toBe(88);
    expect(Object.keys(CONSTELLATION_STARS).length).toBeGreaterThanOrEqual(700);
    // Orion (Ori) includes Betelgeuse (HIP 27989) and Rigel (HIP 24436)
    const orion = CONSTELLATIONS.find((c) => c.abbr === "Ori");
    expect(orion).toBeDefined();
    expect(CONSTELLATION_STARS[27989]).toBeDefined();
    expect(CONSTELLATION_STARS[24436]).toBeDefined();
  });

  it("constructs a right-handed orthonormal horizon frame and preserves RA/Dec & Alt/Az round-trips", () => {
    const date = new Date("2026-12-02T00:00:00Z");
    const frame = computeObserverFrame(date, 28.6139, 77.209);
    expect(frame.north.dot(frame.zenith)).toBeCloseTo(0, 6);
    expect(frame.east.dot(frame.zenith)).toBeCloseTo(0, 6);
    expect(frame.north.dot(frame.east)).toBeCloseTo(0, 6);

    const handedness = new THREE.Vector3().crossVectors(frame.north, frame.zenith).dot(frame.east);
    expect(handedness).toBeCloseTo(1, 6);

    const dir = altAzToGalacticDir(42.5, 137.25, frame);
    const { altDeg, azDeg } = galacticDirToAltAz(new THREE.Vector3(...dir), frame);
    expect(altDeg).toBeCloseTo(42.5, 4);
    expect(azDeg).toBeCloseTo(137.25, 4);

    // Round-trip ICRS RA/Dec for M31 Andromeda (RA 10.6847, Dec +41.2688)
    const m31Unit = icrsToGalacticXYZ(10.6847, 41.2688, 1);
    const recovered = galacticDirToRaDec(new THREE.Vector3(...m31Unit));
    expect(recovered.raDeg).toBeCloseTo(10.6847, 4);
    expect(recovered.decDeg).toBeCloseTo(41.2688, 4);
  });

  it("places Polaris due North at an altitude equal to the observer latitude", () => {
    const polaris = CONSTELLATION_STARS[11767]!; // HIP 11767 from ESA Hipparcos
    const polarisDir = icrsToGalacticXYZ(polaris[0], polaris[1], 1);
    const lat = 51.4769; // Greenwich
    const frame = computeObserverFrame(new Date("2026-06-21T22:00:00Z"), lat, 0);
    const { altDeg, azDeg } = galacticDirToAltAz(new THREE.Vector3(...polarisDir), frame);

    expect(altDeg).toBeGreaterThan(lat - 1.0);
    expect(altDeg).toBeLessThan(lat + 1.0);
    // Due North means Azimuth within ~2° of 0° or 360°
    const distFromNorth = Math.min(azDeg, 360 - azDeg);
    expect(distFromNorth).toBeLessThan(2.0);
  });
});

describe("Expanded catalog, planetary moons, and LOD separation", () => {
  it("contains over 70 unique astronomical objects with valid coordinates", () => {
    expect(CELESTIAL_OBJECTS.length).toBeGreaterThanOrEqual(75);
    const ids = new Set(CELESTIAL_OBJECTS.map((o) => o.id));
    expect(ids.size).toBe(CELESTIAL_OBJECTS.length);
  });

  it("places Europa, Ganymede, Titan, Ceres, and Eris along their true JPL/Horizons orbits", () => {
    const epoch = new Date("2026-06-15T00:00:00Z");
    const jup = getSolarBodyPositionAU("jupiter", epoch);
    const eur = getSolarBodyPositionAU("europa", epoch);
    const gan = getSolarBodyPositionAU("ganymede", epoch);
    const dEur = Math.hypot(eur[0] - jup[0], eur[1] - jup[1], eur[2] - jup[2]);
    const dGan = Math.hypot(gan[0] - jup[0], gan[1] - jup[1], gan[2] - jup[2]);
    expect(dEur).toBeGreaterThan(0.0042);
    expect(dEur).toBeLessThan(0.0048);
    expect(dGan).toBeGreaterThan(0.0068);
    expect(dGan).toBeLessThan(0.0075);

    const sat = getSolarBodyPositionAU("saturn", epoch);
    const tit = getSolarBodyPositionAU("titan", epoch);
    const dTit = Math.hypot(tit[0] - sat[0], tit[1] - sat[1], tit[2] - sat[2]);
    expect(dTit).toBeGreaterThan(0.0077);
    expect(dTit).toBeLessThan(0.0086);

    const rCeres = Math.hypot(...getSolarBodyPositionAU("ceres", epoch));
    const rEris = Math.hypot(...getSolarBodyPositionAU("eris", epoch));
    expect(rCeres).toBeGreaterThan(2.5);
    expect(rCeres).toBeLessThan(3.1);
    expect(rEris).toBeGreaterThan(37.5);
    expect(rEris).toBeLessThan(98.5);
  });

  it("keeps deep-scale landmarks out of inner Solar System and Milky Way LOD windows", () => {
    const proxima = CELESTIAL_OBJECTS.find((o) => o.id === "proxima-centauri")!;
    const milkyWay = CELESTIAL_OBJECTS.find((o) => o.id === "milky-way")!;
    const cosmicWeb = CELESTIAL_OBJECTS.find((o) => o.id === "cosmic-web")!;

    expect(proxima.lodRangeLY[0]).toBeGreaterThanOrEqual(0.01);
    expect(milkyWay.lodRangeLY[0]).toBeGreaterThan(92_000);
    expect(cosmicWeb.lodRangeLY[0]).toBeGreaterThanOrEqual(1_000_000_000);
  });

  it("locates newly added Gaia black holes, Messier galaxies, and GN-z11 accurately", () => {
    const bh1 = CELESTIAL_OBJECTS.find((o) => o.id === "gaia-bh1")!;
    const bh3 = CELESTIAL_OBJECTS.find((o) => o.id === "gaia-bh3")!;
    const cenA = CELESTIAL_OBJECTS.find((o) => o.id === "centaurus-a")!;
    const gnz11 = CELESTIAL_OBJECTS.find((o) => o.id === "gn-z11")!;

    expect(Math.hypot(...bh1.positionLY)).toBeCloseTo(1575, 0);
    expect(Math.hypot(...bh3.positionLY)).toBeCloseTo(1984, 0);
    expect(Math.hypot(...cenA.positionLY)).toBeCloseTo(12_296_095, -2);
    expect(Math.hypot(...gnz11.positionLY)).toBeGreaterThan(30_000_000_000);
  });

  it("computes light-travel time accurately and validates all guided tour stops", () => {
    expect(formatLightTravelTime(1 * LY_PER_AU)).toBe("8.32 light-min");
    expect(formatLightTravelTime(4.2465)).toBe("4.25 yr");
    expect(galacticDistanceLY([3, 4, 0], [0, 0, 0])).toBe(5);

    const catalogIds = new Set(CELESTIAL_OBJECTS.map((o) => o.id));
    expect(COSMIC_TOURS.length).toBeGreaterThanOrEqual(4);
    for (const tour of COSMIC_TOURS) {
      expect(tour.stops.length).toBeGreaterThanOrEqual(6);
      for (const stop of tour.stops) {
        expect(catalogIds.has(stop.objectId)).toBe(true);
      }
    }
  });
});

describe("Cosmic Mix N-body engine, physics constants, and life probability", () => {
  it("evaluates high life probability for an Earth-like planet at 1.05 AU under real constants", () => {
    const bodies = buildMixPreset("solar-twin");
    const gaia = bodies.find((b) => b.id === "planet-gaia")!;
    const ember = bodies.find((b) => b.id === "planet-ember")!;
    const reportGaia = evaluatePlanetaryLife(gaia, bodies, DEFAULT_UNIVERSE_CONSTANTS);
    const reportEmber = evaluatePlanetaryLife(ember, bodies, DEFAULT_UNIVERSE_CONSTANTS);

    expect(reportGaia.lifeProbabilityPct).toBeGreaterThanOrEqual(80);
    expect(reportGaia.surfaceTempC).toBeGreaterThan(0);
    expect(reportGaia.surfaceTempC).toBeLessThan(35);
    expect(reportGaia.escapeVelocityKmS).toBeCloseTo(11.19, 1);

    // Inner dry rocky planet is hotter and has far lower habitability
    expect(reportEmber.lifeProbabilityPct).toBeLessThan(reportGaia.lifeProbabilityPct * 0.4);
  });

  it("drops atmospheric retention and escape velocity when G is reduced, and dilates time when c drops near a BH", () => {
    const bodies = buildMixPreset("solar-twin");
    const gaia = bodies.find((b) => b.id === "planet-gaia")!;
    const lowG = evaluatePlanetaryLife(gaia, bodies, { ...DEFAULT_UNIVERSE_CONSTANTS, gScale: 0.15 });
    expect(lowG.escapeVelocityKmS).toBeLessThan(5.0);
    expect(lowG.factors.atmosphere).toBeLessThan(40);
    expect(lowG.lifeProbabilityPct).toBeLessThan(50);

    const bhBodies = buildMixPreset("black-hole-world");
    const miller = bhBodies.find((b) => b.id === "planet-miller")!;
    const lowCConsts = { ...DEFAULT_UNIVERSE_CONSTANTS, cScale: 0.002 };
    const bhReport = evaluatePlanetaryLife(miller, bhBodies, lowCConsts);
    const bh = bhBodies.find((b) => b.kind === "black-hole")!;
    expect(computeSchwarzschildRadiusAU(bh.massMsun, lowCConsts)).toBeGreaterThan(0.02);
    expect(bhReport.timeDilationRate).toBeLessThan(0.99);
  });

  it("advances Keplerian orbits conservatively and expands habitable zone with luminosity", () => {
    let bodies = buildMixPreset("solar-twin");
    const [hzIn1, hzOut1] = computeHabitableZoneAU(1.0, DEFAULT_UNIVERSE_CONSTANTS);
    const [hzIn4, hzOut4] = computeHabitableZoneAU(1.0, {
      ...DEFAULT_UNIVERSE_CONSTANTS,
      luminosityScale: 4.0,
    });
    expect(hzIn4).toBeCloseTo(hzIn1 * 2, 5);
    expect(hzOut4).toBeCloseTo(hzOut1 * 2, 5);

    const sun = bodies.find((b) => b.id === "star-sol")!;
    const vNew = computeCircularOrbitVelocity([2.0, 0, 0], [sun], DEFAULT_UNIVERSE_CONSTANTS, 1.0);
    expect(Math.hypot(...vNew)).toBeCloseTo(Math.sqrt(39.4784176 / 2.0), 3);

    // Integrate 1 full simulated year across 60 steps; Gaia Prime stays near ~1.05 AU
    for (let s = 0; s < 60; s++) {
      bodies = stepCosmicMix(bodies, DEFAULT_UNIVERSE_CONSTANTS, 1 / 60, true).bodies;
    }
    const gaiaEnd = bodies.find((b) => b.id === "planet-gaia")!;
    const solEnd = bodies.find((b) => b.id === "star-sol")!;
    const r = Math.hypot(gaiaEnd.posAU[0] - solEnd.posAU[0], gaiaEnd.posAU[2] - solEnd.posAU[2]);
    expect(r).toBeGreaterThan(0.98);
    expect(r).toBeLessThan(1.12);
    expect(gaiaEnd.trail.length).toBeGreaterThan(10);
  });

  it("formats past and upcoming launch timestamps cleanly", () => {
    const now = Date.UTC(2026, 11, 3, 12, 0, 0);
    expect(formatRelativeSpaceDate(new Date(now - 3 * 3600_000).toISOString(), now)).toBe("3h ago");
    expect(formatRelativeSpaceDate(new Date(now + 6 * 3600_000).toISOString(), now)).toBe("T−6h");
  });
});

describe("Client ML & AI Copilot modules", () => {
  it("classifies Gaia/Hipparcos H-R stellar branches and runs K-Means centroids", () => {
    expect(classifyStarHR(-0.1, -3.0).predictedClass).toBe("blue-supergiant");
    expect(classifyStarHR(2.5, 11.0).predictedClass).toBe("red-dwarf");
    expect(classifyStarHR(1.5, 0.0).predictedClass).toBe("red-giant");

    const hr = analyzeEsaStellarPopulations(600);
    expect(hr.stars.length).toBeGreaterThanOrEqual(300);
    expect(hr.kmeansCentroids.length).toBe(4);
    expect(hr.meanConfidencePct).toBeGreaterThan(70);
  });

  it("clusters GLADE+ galaxies and Planck SZ clusters with 3D DBSCAN", () => {
    const db = detectCosmicWebStructures(32, 8, 650);
    expect(db.totalPoints).toBeGreaterThan(500);
    expect(db.clusters.length).toBeGreaterThanOrEqual(2);
    expect(db.clusteredCount).toBeGreaterThan(0);
    expect(db.fieldVoidCount).toBeGreaterThan(0);
  });

  it("matches Earth-like planets to real exoplanet twins and predicts orbital chaos", () => {
    const bodies = buildMixPreset("solar-twin");
    const gaia = bodies.find((b) => b.id === "planet-gaia")!;
    const report = evaluatePlanetaryLife(gaia, bodies, DEFAULT_UNIVERSE_CONSTANTS);
    const twin = matchExoplanetTwin(gaia, report);
    expect(twin.twin.name).toBe("Earth");
    expect(twin.similarityPct).toBeGreaterThanOrEqual(80);

    const stable = predictOrbitalStabilityML(gaia, bodies, DEFAULT_UNIVERSE_CONSTANTS);
    expect(stable.survivalPct).toBeGreaterThanOrEqual(75);

    const unstable = predictOrbitalStabilityML(gaia, bodies, {
      ...DEFAULT_UNIVERSE_CONSTANTS,
      lambdaScale: 2.2,
    });
    expect(unstable.survivalPct).toBeLessThan(stable.survivalPct);
  });

  it("solves synthetic Hipparcos constellation star triangles and links Space News objects", () => {
    const orionSpots = sampleConstellationPlateSpots("Ori");
    const orionMatches = solveStarFieldSpots(orionSpots);
    expect(orionMatches.some((m) => m.abbr === "Ori")).toBe(true);

    const cygSpots = sampleConstellationPlateSpots("Cyg");
    const cygMatches = solveStarFieldSpots(cygSpots);
    expect(cygMatches.some((m) => m.abbr === "Cyg")).toBe(true);

    const hits = extractMentionedCatalogObjects("ESA Webb captures new jets around Andromeda and Europa");
    expect(hits.map((h) => h.id)).toContain("andromeda");
    expect(hits.map((h) => h.id)).toContain("europa");

    const copilot = runLocalCopilotFallback("Fly to the closest black hole", {
      activeSection: "observatory",
      selectedObjectId: "earth",
      earthViewEnabled: false,
      observerSiteLabel: "Greenwich",
      scale: "solar-system",
      distanceLabel: "1.0 AU",
    });
    expect(copilot.action).toEqual({ type: "fly", objectId: "gaia-bh1" });
  });
});

describe("Multi-Wavelength Shaders & Cosmic Sonification", () => {
  it("constructs multi-wavelength point, black hole lensing, accretion, jet, and CMB shader materials", () => {
    expect(SPECTRUM_BANDS.map((b) => b.id)).toEqual(["optical", "infrared", "xray", "cmb"]);
    expect(spectrumToShaderIndex("optical")).toBe(0);
    expect(spectrumToShaderIndex("infrared")).toBe(1);
    expect(spectrumToShaderIndex("xray")).toBe(2);
    expect(spectrumToShaderIndex("cmb")).toBe(3);

    const ptMat = createCosmicPointMaterial({ layerEnergy: 0.9 });
    expect(ptMat.uniforms["uSpectrumMode"]?.value).toBe(0);
    expect(ptMat.uniforms["uLayerEnergy"]?.value).toBe(0.9);
    ptMat.dispose();

    const lensMat = createBlackHoleLensingMaterial(true);
    expect(lensMat.uniforms["uIntensity"]?.value).toBe(1.25);
    expect(lensMat.uniforms["uSpectrumMode"]?.value).toBe(0);
    lensMat.dispose();

    const diskMat = createAccretionDiskShaderMaterial();
    expect(diskMat.uniforms["uViewAngle"]?.value).toBe(0);
    expect(diskMat.uniforms["uSpectrumMode"]?.value).toBe(0);
    diskMat.dispose();

    const jetMat = createRelativisticJetMaterial();
    expect(jetMat.uniforms["uTime"]?.value).toBe(0);
    jetMat.dispose();

    const cmbMat = createCmbHorizonShaderMaterial(0.45);
    expect(cmbMat.uniforms["uOpacity"]?.value).toBe(0.45);
    cmbMat.dispose();
  });

  it("maps cosmic scales, pulsar spin, black holes, X-ray clicks, and CMB static into acoustic profiles", () => {
    const solar = computeSonificationProfile({
      distanceLY: 1e-4,
      scale: "solar-system",
      spectrumBand: "optical",
      earthViewEnabled: false,
      selectedObject: null,
    });
    const cosmicWeb = computeSonificationProfile({
      distanceLY: 1e10,
      scale: "cosmic-web",
      spectrumBand: "optical",
      earthViewEnabled: false,
      selectedObject: null,
    });
    expect(solar.baseHz).toBeGreaterThan(cosmicWeb.baseHz);
    expect(solar.fifthHz).toBeGreaterThan(solar.baseHz);

    const pulsarObj = CELESTIAL_OBJECTS.find((o) => o.id === "crab-pulsar")!;
    const pulsar = computeSonificationProfile({
      distanceLY: 6500,
      scale: "milky-way",
      spectrumBand: "xray",
      earthViewEnabled: false,
      selectedObject: pulsarObj,
    });
    expect(pulsar.pulseRateHz).toBeGreaterThanOrEqual(10);
    expect(pulsar.xrayClickIntervalMs).toBeGreaterThan(0);

    const sgrA = CELESTIAL_OBJECTS.find((o) => o.id === "sagittarius-a")!;
    const bhCmb = computeSonificationProfile({
      distanceLY: 1000,
      scale: "milky-way",
      spectrumBand: "cmb",
      earthViewEnabled: false,
      selectedObject: sgrA,
    });
    expect(bhCmb.pulseRateHz).toBeCloseTo(2.4, 1);
    expect(bhCmb.noiseLevel).toBeGreaterThanOrEqual(0.14);
  });
});

describe("Earth Horizon, Night-Sky Planner & Satellite Tracker", () => {
  it("computes Moon phase, Bortle attenuation, twilight status, and 24-hour target visibility curves", () => {
    const site = OBSERVER_PRESETS[0]!;
    const date = new Date("2026-12-03T18:00:00Z");

    const moon = computeMoonPhaseInfo(date);
    expect(moon.illuminationPct).toBeGreaterThanOrEqual(0);
    expect(moon.illuminationPct).toBeLessThanOrEqual(100);
    expect(moon.ageDays).toBeGreaterThanOrEqual(0);
    expect(moon.ageDays).toBeLessThanOrEqual(29.6);

    const b1 = getBortleSpec(1);
    const b9 = getBortleSpec(9);
    expect(b1.milkyWayFactor).toBeGreaterThan(b9.milkyWayFactor);
    expect(b9.skyGlowStrength).toBeGreaterThan(b1.skyGlowStrength);

    const twilight = computeSkyTwilight(date, site.latDeg, site.lonDeg);
    expect(twilight.sunAltDeg).toBeGreaterThanOrEqual(-90);
    expect(twilight.sunAltDeg).toBeLessThanOrEqual(90);

    const orionCurve = compute24hVisibilityCurve("orion-nebula", date, site);
    expect(orionCurve).not.toBeNull();
    expect(orionCurve!.points.length).toBe(25);
    expect(orionCurve!.maxAltDeg).toBeGreaterThan(30);

    const best = computeTonightBestTargets(date, site, 8);
    expect(best.length).toBeGreaterThanOrEqual(5);

    const atmMat = createEarthAtmosphereDomeMaterial();
    expect(atmMat.uniforms["uBortleGlow"]?.value).toBeDefined();
    atmMat.dispose();

    const terrainMat = createEarthTerrainMaterial();
    expect(terrainMat.transparent).toBe(false);
    expect(terrainMat.depthWrite).toBe(true);
    expect(terrainMat.depthTest).toBe(true);
    expect(terrainMat.uniforms["uOpacity"]?.value).toBe(1.0);
    expect(terrainMat.uniforms["uSunAltDeg"]?.value).toBe(-25.0);
    terrainMat.dispose();

    const ridgeMat = createEarthRidgeMaterial();
    expect(ridgeMat.uniforms["uOpacity"]?.value).toBe(1.0);
    expect(ridgeMat.uniforms["uBortleGlow"]?.value).toBe(0.16);
    ridgeMat.dispose();
  });

  it("propagates bright satellites into Horizon Alt/Az, sky trails, and upcoming 12-hour passes", () => {
    const site = OBSERVER_PRESETS[0]!;
    const date = new Date("2026-12-03T18:00:00Z");

    const iss = TRACKED_SATELLITES[0]!;
    const pos = computeSatelliteHorizonPosition(iss, date, site);
    expect(pos.altDeg).toBeGreaterThanOrEqual(-90);
    expect(pos.altDeg).toBeLessThanOrEqual(90);
    expect(pos.azDeg).toBeGreaterThanOrEqual(0);
    expect(pos.azDeg).toBeLessThan(360);
    expect(pos.rangeKm).toBeGreaterThan(300);

    const trail = sampleSatelliteSkyTrail(iss, date, site, 3700);
    expect(trail.length).toBe(29 * 3);

    const passes = predictUpcomingSatellitePasses(date, site, 12);
    expect(Array.isArray(passes)).toBe(true);
    expect(passes.length).toBeGreaterThan(0);
  });

  it("supports expandable grid containment, mergers, Roche limits, transit photometry, new presets, and share payloads", () => {
    const rogue = {
      id: "rogue-1",
      name: "Hypervelocity Planet",
      kind: "planet" as const,
      massMsun: 3e-6,
      displayRadiusAU: 0.09,
      color: "#6fe7c4",
      posAU: [3.75, 0, 0] as [number, number, number],
      velAUYr: [18, 0, 0] as [number, number, number],
      trail: [],
    };

    const contained = stepCosmicMix([rogue], DEFAULT_UNIVERSE_CONSTANTS, 0.08, false, {
      gridRadiusAU: 4,
      boundaryMode: "contain",
      collisionsEnabled: false,
    });
    expect(Math.hypot(contained.bodies[0]!.posAU[0], contained.bodies[0]!.posAU[2])).toBeLessThanOrEqual(4);
    expect(contained.bodies[0]!.velAUYr[0]).toBeLessThan(0);

    const openVoid = stepCosmicMix([rogue], DEFAULT_UNIVERSE_CONSTANTS, 0.08, false, {
      gridRadiusAU: 4,
      boundaryMode: "open",
      collisionsEnabled: false,
    });
    expect(openVoid.bodies[0]!.posAU[0]).toBeGreaterThan(4);

    // Momentum-conserving collision merge
    const impA = { ...rogue, id: "p-a", name: "Alpha", posAU: [0, 0, 0] as [number, number, number], velAUYr: [2, 0, 0] as [number, number, number] };
    const impB = { ...rogue, id: "p-b", name: "Beta", posAU: [0.05, 0, 0] as [number, number, number], velAUYr: [-2, 0, 0] as [number, number, number] };
    const merged = stepCosmicMix([impA, impB], DEFAULT_UNIVERSE_CONSTANTS, 0.002, false, {
      gridRadiusAU: 8,
      boundaryMode: "open",
      collisionsEnabled: true,
    });
    expect(merged.bodies.length).toBe(1);
    expect(merged.bodies[0]!.massMsun).toBeCloseTo(6e-6, 9);
    expect(merged.events.length).toBeGreaterThan(0);

    // Presets & Roche limit & orbit diagnostics
    const threeBody = buildMixPreset("three-body");
    const hotJupiter = buildMixPreset("hot-jupiter");
    expect(threeBody.length).toBeGreaterThanOrEqual(4);
    expect(hotJupiter.some((b) => b.kind === "planet")).toBe(true);

    const solar = buildMixPreset("solar-twin");
    const sol = solar.find((b) => b.kind === "star")!;
    const gaia = solar.find((b) => b.id === "planet-gaia")!;
    expect(computeRocheLimitAU(sol)).toBeGreaterThan(0.001);

    const diag = computeBodyOrbitDiagnostics(gaia, solar, DEFAULT_UNIVERSE_CONSTANTS);
    expect(diag.isBound).toBe(true);
    expect(diag.speedKmS).toBeGreaterThan(20);
    expect(diag.periodYr).not.toBeNull();
    expect(diag.eccentricity).toBeLessThan(0.2);

    // Transit dip along +Z
    const transitSys = [
      sol,
      { ...gaia, posAU: [0, 0, 0.5] as [number, number, number] },
    ];
    const telemetry = computeSystemTelemetry(transitSys, DEFAULT_UNIVERSE_CONSTANTS);
    expect(telemetry.transitFlux).toBeLessThan(1);
    expect(telemetry.transitBodyName).toBe(gaia.name);

    // URL Share round-trip
    const encoded = encodeMixSharePayload({
      constants: DEFAULT_UNIVERSE_CONSTANTS,
      gridRadiusAU: 16,
      boundaryMode: "contain",
      bodies: solar,
    });
    const decoded = decodeMixSharePayload(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded!.gridRadiusAU).toBe(16);
    expect(decoded!.boundaryMode).toBe("contain");
    expect(decoded!.bodies.length).toBe(solar.length);
  });

  it("generates URL-safe mix short codes and computes best planet life score safely", () => {
    const code = generateMixShortCode(7);
    expect(code).toMatch(/^[a-z0-9]{7}$/);

    const solar = buildMixPreset("solar-twin");
    const bestPct = computeBestMixLifePct(solar, DEFAULT_UNIVERSE_CONSTANTS);
    expect(bestPct).toBeGreaterThanOrEqual(70);

    const cfg = getSupabaseConfig();
    expect(typeof cfg.url).toBe("string");
    expect(typeof cfg.key).toBe("string");
  });
});

describe("Dynamic catalog resolution & ray picking across Universe and EarthSky", () => {
  it("resolves Hipparcos stars, constellations, satellites, Kuiper belt, Planck clusters & GLADE+ galaxies", () => {
    const sirius = resolveCelestialObject("hip:32349");
    expect(sirius?.id).toBe("sirius");

    const bellatrix = resolveCelestialObject("hip:25336");
    expect(bellatrix?.name).toContain("Bellatrix");
    expect(bellatrix?.kind).toBe("star");

    const orion = resolveCelestialObject("con:Ori");
    expect(orion?.kind).toBe("constellation");
    expect(orion?.name).toContain("Orion");

    const site = OBSERVER_PRESETS[0]!;
    const iss = resolveCelestialObject("sat:iss", {
      skyDate: new Date("2026-12-06T18:00:00Z"),
      latDeg: site.latDeg,
      lonDeg: site.lonDeg,
    });
    expect(iss?.kind).toBe("spacecraft");
    expect(iss?.name).toContain("ISS");

    expect(resolveCelestialObject("kuiper-belt")?.id).toBe("kuiper-belt");
    expect(resolveCelestialObject("psz2:0")?.kind).toBe("cluster");
    expect(resolveCelestialObject("glade:near:0")?.kind).toBe("galaxy");
    expect(resolveCelestialObject("glade:deep:0")).toBeDefined();
  });

  it("picks stars, constellations, galaxies & Sun from ray direction and respects EarthSky terrain blocks", () => {
    const site = OBSERVER_PRESETS[0]!;
    const skyDate = new Date("2026-12-06T18:00:00Z");
    const earthPos = computeSolarBodyPositionLY("earth", skyDate);

    // 1. EarthSky picking toward Bellatrix (HIP 25336)
    const bellatrixPos = icrsToGalacticXYZ(81.2828, 6.3497, parallaxMasToLY(12.92));
    const dirToBellatrix = new THREE.Vector3(
      bellatrixPos[0] - earthPos[0],
      bellatrixPos[1] - earthPos[1],
      bellatrixPos[2] - earthPos[2]
    ).normalize();

    const hitStar = pickCosmicObjectFromRay({
      rayDir: dirToBellatrix,
      cam: {
        targetLY: [...earthPos],
        distanceLY: 0.001,
        cameraPosLY: [...earthPos],
        worldScale: 100 / LY_PER_AU,
        yaw: 0,
        pitch: 0,
        upVec: new THREE.Vector3(0, 1, 0),
        earthView: true,
        fovDeg: 58,
      },
      skyDate,
      earthSite: site,
      showConstellations: true,
      showSatellites: true,
    });
    expect(hitStar).toBe("hip:25336");

    // Terrain occlusion blocks clicks below horizon
    const blocked = pickCosmicObjectFromRay({
      rayDir: dirToBellatrix,
      cam: {
        targetLY: [...earthPos],
        distanceLY: 0.001,
        cameraPosLY: [...earthPos],
        worldScale: 100 / LY_PER_AU,
        yaw: 0,
        pitch: 0,
        upVec: new THREE.Vector3(0, 1, 0),
        earthView: true,
        fovDeg: 58,
      },
      skyDate,
      earthSite: site,
      showConstellations: true,
      showSatellites: true,
      canClickDirection: () => false,
    });
    expect(blocked).toBeNull();

    // 2. 3D Milky Way scale Sun beacon pick
    const camPos3D: [number, number, number] = [0, 1000, 1000];
    const dirToSun = new THREE.Vector3(-camPos3D[0], -camPos3D[1], -camPos3D[2]).normalize();
    const hitSun = pickCosmicObjectFromRay({
      rayDir: dirToSun,
      cam: {
        targetLY: [0, 0, 0],
        distanceLY: Math.hypot(...camPos3D),
        cameraPosLY: camPos3D,
        worldScale: 10 / Math.hypot(...camPos3D),
        yaw: 0,
        pitch: 0,
        upVec: new THREE.Vector3(0, 1, 0),
        earthView: false,
        fovDeg: 44,
      },
      skyDate,
      earthSite: site,
      showConstellations: true,
      showSatellites: true,
    });
    expect(hitSun).toBe("sun");

    // 3. Local Group spiral galaxy disk pick (Andromeda)
    const m31Pos = icrsToGalacticXYZ(10.6847, 41.2688, 2_537_000);
    const lgCam: [number, number, number] = [0, 0, 0];
    const m31EdgeDir = new THREE.Vector3(m31Pos[0] + 25_000, m31Pos[1], m31Pos[2]).normalize();
    const hitM31 = pickCosmicObjectFromRay({
      rayDir: m31EdgeDir,
      cam: {
        targetLY: [0, 0, 0],
        distanceLY: 3_000_000,
        cameraPosLY: lgCam,
        worldScale: 10 / 3_000_000,
        yaw: 0,
        pitch: 0,
        upVec: new THREE.Vector3(0, 1, 0),
        earthView: false,
        fovDeg: 44,
      },
      skyDate,
      earthSite: site,
      showConstellations: true,
      showSatellites: true,
    });
    expect(hitM31).toBe("andromeda");
  });

  it("picks an above-horizon EarthSky launch target across day, night, and underground preferences", () => {
    for (const site of OBSERVER_PRESETS) {
      for (let h = 0; h < 24; h += 4) {
        const dt = new Date(Date.UTC(2026, 6, 15, h, 30, 0));
        const pickFromEarth = pickVisibleEarthSkyTarget("earth", dt, site);
        expect(pickFromEarth).not.toBeNull();
        expect(pickFromEarth!.altDeg).toBeGreaterThanOrEqual(12);
        expect(pickFromEarth!.object.id).not.toBe("earth");
      }
    }

    // Even when user selected "sun" at New Delhi midnight (sun well below horizon), launch aims at open sky
    const delhiMidnight = new Date("2026-06-15T18:30:00Z"); // 00:00 IST
    const pickMidnight = pickVisibleEarthSkyTarget("sun", delhiMidnight, OBSERVER_PRESETS[0]!);
    expect(pickMidnight).not.toBeNull();
    expect(pickMidnight!.altDeg).toBeGreaterThanOrEqual(12);
    expect(pickMidnight!.object.id).not.toBe("sun");
  });
});
