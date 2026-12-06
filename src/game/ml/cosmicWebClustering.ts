// In-Browser Machine Learning: 3D DBSCAN Spatial Clustering on Extragalactic Catalogs
// Discovers galaxy supercluster cores, filaments, and field/void populations directly
// in 3D Galactic Cartesian space (Mly) from ESA Planck SZ & GLADE+ datasets.

import {
  LY_PER_MPC,
  icrsToGalacticXYZ,
  luminosityDistanceMpcToComovingLY,
  redshiftToComovingLY,
  type Vec3,
} from "../astronomy/coordinates";
import { ESA_GLADE_LANIAKEA, ESA_PLANCK_CLUSTERS } from "../data/esaBundleData";

export interface CosmicClusterDiscovery {
  clusterId: number;
  label: string;
  centroidLY: Vec3;
  distanceMly: number;
  memberCount: number;
  szClusterCount: number;
  totalPlanckMass1e14: number;
}

export interface CosmicWebDbscanResult {
  clusters: CosmicClusterDiscovery[];
  clusteredCount: number;
  fieldVoidCount: number;
  totalPoints: number;
  epsMly: number;
}

interface SpatialPoint {
  xyzMly: Vec3;
  isPlanckSz: boolean;
  mass14: number;
  name: string | null;
}

/** Run 3D DBSCAN spatial clustering over GLADE+ Laniakea galaxies and Planck PSZ2 clusters. */
export function detectCosmicWebStructures(
  epsMly = 32,
  minPts = 8,
  maxRadiusMly = 650
): CosmicWebDbscanResult {
  const points: SpatialPoint[] = [];

  for (const [ra, dec, dLMpc, z, , label] of ESA_GLADE_LANIAKEA) {
    const distLY = luminosityDistanceMpcToComovingLY(dLMpc, z);
    const distMly = distLY / 1_000_000;
    if (distMly <= 2 || distMly > maxRadiusMly) continue;
    const [x, y, zPos] = icrsToGalacticXYZ(ra, dec, distMly);
    points.push({ xyzMly: [x, y, zPos], isPlanckSz: false, mass14: 0, name: label });
  }

  for (const [name, ra, dec, z, m500] of ESA_PLANCK_CLUSTERS) {
    const distMly = redshiftToComovingLY(z) / 1_000_000;
    if (distMly <= 2 || distMly > maxRadiusMly) continue;
    const [x, y, zPos] = icrsToGalacticXYZ(ra, dec, distMly);
    points.push({ xyzMly: [x, y, zPos], isPlanckSz: true, mass14: m500 ?? 2.5, name });
  }

  const n = points.length;
  const eps2 = epsMly * epsMly;
  const labels = new Int32Array(n).fill(-2); // -2 unvisited, -1 noise/void, >=0 clusterId

  const regionQuery = (idx: number): number[] => {
    const p = points[idx]!.xyzMly;
    const res: number[] = [];
    for (let j = 0; j < n; j++) {
      const q = points[j]!.xyzMly;
      const dx = p[0] - q[0];
      const dy = p[1] - q[1];
      const dz = p[2] - q[2];
      if (dx * dx + dy * dy + dz * dz <= eps2) {
        res.push(j);
      }
    }
    return res;
  };

  let clusterId = 0;
  for (let i = 0; i < n; i++) {
    if (labels[i] !== -2) continue;
    const neighbors = regionQuery(i);
    if (neighbors.length < minPts) {
      labels[i] = -1;
      continue;
    }

    labels[i] = clusterId;
    const queue = [...neighbors];
    for (let qi = 0; qi < queue.length; qi++) {
      const nbIdx = queue[qi]!;
      if (labels[nbIdx] === -1) {
        labels[nbIdx] = clusterId;
      }
      if (labels[nbIdx] !== -2) continue;
      labels[nbIdx] = clusterId;
      const nbNeighbors = regionQuery(nbIdx);
      if (nbNeighbors.length >= minPts) {
        for (const cand of nbNeighbors) {
          if (labels[cand] === -2 || labels[cand] === -1) {
            queue.push(cand);
          }
        }
      }
    }
    clusterId += 1;
  }

  const groups = new Map<
    number,
    { sumX: number; sumY: number; sumZ: number; count: number; sz: number; mass: number; tag: string | null }
  >();
  let fieldVoidCount = 0;
  let clusteredCount = 0;

  for (let i = 0; i < n; i++) {
    const cid = labels[i]!;
    if (cid < 0) {
      fieldVoidCount += 1;
      continue;
    }
    clusteredCount += 1;
    const pt = points[i]!;
    const existing = groups.get(cid) ?? {
      sumX: 0,
      sumY: 0,
      sumZ: 0,
      count: 0,
      sz: 0,
      mass: 0,
      tag: null,
    };
    existing.sumX += pt.xyzMly[0];
    existing.sumY += pt.xyzMly[1];
    existing.sumZ += pt.xyzMly[2];
    existing.count += 1;
    if (pt.isPlanckSz) {
      existing.sz += 1;
      existing.mass += pt.mass14;
      if (!existing.tag && pt.name) existing.tag = pt.name;
    } else if (!existing.tag && pt.name) {
      existing.tag = pt.name;
    }
    groups.set(cid, existing);
  }

  const clusters: CosmicClusterDiscovery[] = [];
  for (const [cid, g] of groups.entries()) {
    const cx = g.sumX / g.count;
    const cy = g.sumY / g.count;
    const cz = g.sumZ / g.count;
    const distMly = Math.hypot(cx, cy, cz);
    clusters.push({
      clusterId: cid + 1,
      label: g.tag ? `${g.tag} Node` : `DBSCAN Supercluster #${cid + 1}`,
      centroidLY: [cx * 1_000_000, cy * 1_000_000, cz * 1_000_000],
      distanceMly: Math.round(distMly * 10) / 10,
      memberCount: g.count,
      szClusterCount: g.sz,
      totalPlanckMass1e14: Math.round(g.mass * 10) / 10,
    });
  }

  clusters.sort((a, b) => b.memberCount - a.memberCount);
  void LY_PER_MPC;

  return {
    clusters: clusters.slice(0, 14),
    clusteredCount,
    fieldVoidCount,
    totalPoints: n,
    epsMly,
  };
}
