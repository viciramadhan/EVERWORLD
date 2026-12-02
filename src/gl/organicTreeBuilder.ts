import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NatureAssetId } from '../assets/assetManifests';
import { TerrainBiome } from '../engine/terrainEngine';

export type OrganicTreeStyle = 'CONIFER' | 'DECIDUOUS' | 'BIRCH' | 'MAPLE' | 'PALM' | 'JUNGLE' | 'DEAD' | 'ARCH_PINE';

export interface OrganicProceduralTreeOptions {
  style: OrganicTreeStyle;
  scale: number;
  seed: number;
  isDead?: boolean;
  isWilting?: boolean;
  isAging?: boolean;
  isFlowering?: boolean;
  isFruiting?: boolean;
}

/** Deterministic PRNG helper (Mulberry32) so organic geometry is 100% reproducible across sessions & tests. */
function makeRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normalizes any primitive BufferGeometry so mergeGeometries never fails due to index/attribute mismatch. */
function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  // Keep only position + normal so all parts have identical attribute layouts
  const attrNames = Object.keys(geo.attributes);
  for (const name of attrNames) {
    if (name !== 'position' && name !== 'normal') {
      geo.deleteAttribute(name);
    }
  }
  return geo;
}

/**
 * Creates a subtly displaced, faceted organic volume from a dodecahedron.
 * Produces natural irregular foliage tufts instead of smooth spheres or geometric cones.
 */
function createOrganicLobeGeometry(
  rx: number,
  ry: number,
  rz: number,
  tx: number,
  ty: number,
  tz: number,
  seed: number,
  detail: number = 1,
  jaggedness: number = 0.16,
  rotY: number = 0
): THREE.BufferGeometry {
  const base = new THREE.DodecahedronGeometry(1, detail);
  const pos = base.getAttribute('position');
  const rng = makeRng(seed);

  // Build vertex-position-keyed displacement so shared vertices stay seamless (no cracks!)
  const dispMap = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const key = `${Math.round(vx * 100)}_${Math.round(vy * 100)}_${Math.round(vz * 100)}`;
    let disp = dispMap.get(key);
    if (disp === undefined) {
      // Slight droop on underside and natural irregularity across facets
      const droop = vy < -0.25 ? 0.9 : 1.0;
      disp = (1 - jaggedness * 0.5 + rng() * jaggedness) * droop;
      dispMap.set(key, disp);
    }
    pos.setXYZ(i, vx * rx * disp, vy * ry * disp, vz * rz * disp);
  }
  pos.needsUpdate = true;

  if (rotY !== 0) {
    base.rotateY(rotY);
  }
  base.translate(tx, ty, tz);
  base.computeVertexNormals();
  const normalized = normalizeForMerge(base);
  base.dispose();
  return normalized;
}

/** Creates a tapered bark segment (cylinder with distinct top/bottom radius, zero ConeGeometry). */
function createBarkSegment(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  tx: number,
  ty: number,
  tz: number,
  rotX: number = 0,
  rotY: number = 0,
  rotZ: number = 0,
  radialSegments: number = 6
): THREE.BufferGeometry {
  const cyl = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, 1);
  if (rotZ !== 0) cyl.rotateZ(rotZ);
  if (rotX !== 0) cyl.rotateX(rotX);
  if (rotY !== 0) cyl.rotateY(rotY);
  cyl.translate(tx, ty, tz);
  const normalized = normalizeForMerge(cyl);
  cyl.dispose();
  return normalized;
}

function safeMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    throw new Error('Failed to merge organic vegetation geometry parts.');
  }
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

// ============================================================================
// INSTANCED BIO-PLANT ORGANIC GEOMETRIES (Unit height ~1.0, grounded at y = 0)
// Replaces geometric ConeGeometry & floating trunkless DodecahedronGeometry!
// ============================================================================

/**
 * Tapered bark trunk + root flare + angled structural limbs for instanced bio-trees.
 * Grounded at y = 0, reaching up into the foliage canopy (~0.74 height).
 */
export function createOrganicBioTrunkGeometry(kind: 'CONIFER' | 'DECIDUOUS'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'CONIFER') {
    // Root flare collar
    parts.push(createBarkSegment(0.11, 0.17, 0.14, 0, 0.07, 0, 0, 0, 0, 6));
    // Straight tapered highland pine trunk
    parts.push(createBarkSegment(0.04, 0.115, 0.72, 0, 0.44, 0, 0.02, 0, -0.02, 6));
    // Exposed angled lower & mid bough branches
    parts.push(createBarkSegment(0.018, 0.042, 0.26, 0.12, 0.42, 0.04, 0.1, 0, -1.02, 5));
    parts.push(createBarkSegment(0.018, 0.04, 0.24, -0.11, 0.48, -0.05, -0.12, 0, 1.05, 5));
    parts.push(createBarkSegment(0.015, 0.034, 0.22, 0.02, 0.62, 0.11, 0.96, 0, -0.15, 5));
  } else {
    // Broadleaf root flare
    parts.push(createBarkSegment(0.13, 0.2, 0.14, 0, 0.07, 0, 0, 0, 0, 6));
    // Gently leaning lower trunk
    parts.push(createBarkSegment(0.095, 0.13, 0.36, 0.01, 0.29, 0, 0.02, 0, -0.04, 6));
    // Forked primary boughs reaching into asymmetric crown lobes
    parts.push(createBarkSegment(0.042, 0.078, 0.32, 0.12, 0.56, 0.04, 0.14, 0, -0.58, 5));
    parts.push(createBarkSegment(0.04, 0.074, 0.3, -0.11, 0.55, -0.06, -0.18, 0, 0.55, 5));
    parts.push(createBarkSegment(0.035, 0.065, 0.28, -0.02, 0.58, 0.12, 0.52, 0, 0.1, 5));
  }
  return safeMerge(parts);
}

/**
 * Multi-bough asymmetric conifer foliage canopy (ZERO ConeGeometry!).
 * Starts above y = 0.32 so the tapered brown trunk & lower branches show clearly.
 */
export function createOrganicBioConiferCanopyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Lower bough tier — 3 irregular spread bough clusters
    createOrganicLobeGeometry(0.32, 0.12, 0.27, 0.16, 0.41, 0.06, 101, 0, 0.22, 0.3),
    createOrganicLobeGeometry(0.3, 0.12, 0.28, -0.15, 0.43, -0.07, 102, 0, 0.22, 1.4),
    createOrganicLobeGeometry(0.28, 0.11, 0.3, -0.02, 0.39, 0.15, 103, 0, 0.2, 2.5),
    // Mid bough tier — slightly tighter, wind-offset
    createOrganicLobeGeometry(0.26, 0.13, 0.24, -0.09, 0.6, 0.07, 104, 0, 0.2, 0.8),
    createOrganicLobeGeometry(0.25, 0.12, 0.24, 0.1, 0.58, -0.08, 105, 0, 0.22, 2.1),
    // Upper crown boughs — irregular alpine silhouette
    createOrganicLobeGeometry(0.21, 0.14, 0.2, 0.03, 0.77, 0.02, 106, 0, 0.18, 0.5),
    createOrganicLobeGeometry(0.14, 0.13, 0.14, -0.02, 0.91, -0.01, 107, 0, 0.18, 1.7),
  ];
  return safeMerge(parts);
}

/**
 * Multi-volume organic deciduous broadleaf canopy (ZERO single floating sphere/dodecahedron!).
 * Starts above y = 0.44 to sit naturally on the forked bark limbs.
 */
export function createOrganicBioDeciduousCanopyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    createOrganicLobeGeometry(0.36, 0.23, 0.34, 0.0, 0.68, 0.0, 201, 1, 0.16, 0.2),
    createOrganicLobeGeometry(0.29, 0.2, 0.28, 0.22, 0.64, 0.08, 202, 0, 0.18, 1.1),
    createOrganicLobeGeometry(0.28, 0.19, 0.27, -0.21, 0.63, -0.1, 203, 0, 0.18, 2.0),
    createOrganicLobeGeometry(0.25, 0.2, 0.26, -0.04, 0.69, 0.2, 204, 0, 0.18, 2.9),
    createOrganicLobeGeometry(0.25, 0.21, 0.24, 0.06, 0.85, -0.05, 205, 0, 0.16, 0.7),
  ];
  return safeMerge(parts);
}

/**
 * Delicate 2-leaf forked organic sprout (replaces geometric ConeGeometry sprout!).
 */
export function createOrganicBioSproutGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Slender shoot stem
    createBarkSegment(0.055, 0.085, 0.68, 0, 0.34, 0, 0.04, 0, -0.03, 5),
    // Two unfurling opposite leaf blades
    createOrganicLobeGeometry(0.26, 0.09, 0.15, 0.19, 0.66, 0.03, 301, 0, 0.14, 0.3),
    createOrganicLobeGeometry(0.24, 0.085, 0.14, -0.18, 0.74, -0.04, 302, 0, 0.14, -0.4),
    // Tiny central bud
    createOrganicLobeGeometry(0.11, 0.13, 0.11, 0.01, 0.84, 0.0, 303, 0, 0.12, 0.9),
  ];
  return safeMerge(parts);
}

/**
 * Multi-cluster organic bush geometry (grounded at y = 0, irregular natural shrub profile).
 */
export function createOrganicBioBushGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    createOrganicLobeGeometry(0.38, 0.3, 0.36, 0.0, 0.3, 0.0, 401, 0, 0.2, 0.2),
    createOrganicLobeGeometry(0.3, 0.24, 0.28, 0.24, 0.24, 0.1, 402, 0, 0.2, 1.3),
    createOrganicLobeGeometry(0.28, 0.25, 0.29, -0.22, 0.25, -0.09, 403, 0, 0.2, 2.4),
    createOrganicLobeGeometry(0.24, 0.22, 0.25, -0.05, 0.44, 0.08, 404, 0, 0.18, 0.9),
  ];
  return safeMerge(parts);
}

// ============================================================================
// PROCEDURAL FALLBACK TREE BUILDER (Used when GLB not yet loaded & on landmarks)
// 100% ZERO ConeGeometry! Every tree has visible tapered bark trunk, branches,
// and asymmetric multi-volume organic foliage suited to its biome & species.
// ============================================================================

const SHARED_LOBE_GEO = new THREE.DodecahedronGeometry(0.5, 1);
const SHARED_CRISP_LOBE_GEO = new THREE.DodecahedronGeometry(0.5, 0);
const SHARED_TRUNK_GEO = new THREE.CylinderGeometry(0.34, 0.5, 1, 7);
const SHARED_BRANCH_GEO = new THREE.CylinderGeometry(0.24, 0.45, 1, 6);
const SHARED_ACCENT_GEO = new THREE.SphereGeometry(0.5, 6, 5);

const MAT_CACHE = new Map<string, THREE.MeshStandardMaterial>();
function cachedTreeMat(colorHex: number, roughness: number): THREE.MeshStandardMaterial {
  const key = `${colorHex}_${Math.round(roughness * 100)}`;
  let mat = MAT_CACHE.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness,
      metalness: 0.02,
      flatShading: true,
    });
    MAT_CACHE.set(key, mat);
  }
  return mat;
}

function addMesh(
  parent: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Resolves the organic procedural tree style from biome + chosen GLB asset id. */
export function resolveOrganicTreeStyle(
  biome: TerrainBiome,
  assetId: NatureAssetId,
  isDead: boolean
): OrganicTreeStyle {
  if (isDead || assetId === 'dead_trees_a' || assetId === 'dead_trees_b') return 'DEAD';
  if (assetId === 'palm_trees' || assetId === 'palm_sapling' || biome === TerrainBiome.BEACH) {
    return 'PALM';
  }
  if (assetId === 'buttress_root_tree' || assetId === 'jungle_canopy_tree') {
    return 'JUNGLE';
  }
  if (assetId === 'pine_trees' || biome === TerrainBiome.HIGHLAND || biome === TerrainBiome.MOUNTAIN) {
    return 'CONIFER';
  }
  if (assetId === 'birch_trees') return 'BIRCH';
  if (assetId === 'maple_trees') return 'MAPLE';
  return 'DECIDUOUS';
}

/**
 * Builds a complete, multi-part organic 3D tree group (trunk + root flare + branches + irregular foliage clusters).
 * Guaranteed zero ConeGeometry — used as fallback before GLBs load and for architectural/cliffside pine landmarks.
 */
export function buildOrganicProceduralTreeGroup(opts: OrganicProceduralTreeOptions): THREE.Group {
  const {
    style,
    scale: s,
    seed,
    isDead = false,
    isWilting = false,
    isAging = false,
    isFlowering = false,
    isFruiting = false,
  } = opts;

  const rng = makeRng(seed + 7919);
  const pivot = new THREE.Group();
  pivot.name = 'sway_pivot';
  pivot.rotation.y = rng() * Math.PI * 2;

  const barkHex =
    style === 'DEAD' || isDead
      ? 0x5c4f44
      : style === 'BIRCH'
        ? 0xd6cfc2
        : style === 'PALM'
          ? 0x7c5a3c
          : style === 'JUNGLE'
            ? 0x543a25
            : style === 'CONIFER' || style === 'ARCH_PINE'
              ? 0x563924
              : 0x614027;
  const darkBarkHex =
    style === 'BIRCH' ? 0x4b463f : style === 'DEAD' || isDead ? 0x4d4137 : 0x4b311e;

  const barkMat = cachedTreeMat(barkHex, 0.92);
  const rootMat = cachedTreeMat(darkBarkHex, 0.94);

  // Palette selection by style & lifecycle state
  let foliageHexes: [number, number, number];
  if (isWilting) {
    foliageHexes = [0x7d652f, 0x8f7438, 0x9e8141];
  } else if (isAging) {
    foliageHexes = [0x8f8737, 0xa3973e, 0xb5a648];
  } else if (style === 'CONIFER' || style === 'ARCH_PINE') {
    foliageHexes = [0x214f2b, 0x2a6134, 0x35723d];
  } else if (style === 'BIRCH') {
    foliageHexes = [0x4c8f3e, 0x62a84a, 0x7ab855];
  } else if (style === 'MAPLE') {
    foliageHexes = [0xa84b26, 0xc76428, 0xd98532];
  } else if (style === 'PALM') {
    foliageHexes = [0x3d8232, 0x4c993b, 0x5fab44];
  } else if (style === 'JUNGLE') {
    foliageHexes = [0x1f5c2a, 0x2b7534, 0x3a8a3d];
  } else {
    foliageHexes = [0x2b6830, 0x387d39, 0x489143];
  }

  const leafMatA = cachedTreeMat(foliageHexes[0], 0.86);
  const leafMatB = cachedTreeMat(foliageHexes[1], 0.85);
  const leafMatC = cachedTreeMat(foliageHexes[2], 0.84);

  if (style === 'DEAD' || isDead) {
    // Gnarled dead snag with buttressed root base & asymmetrical broken boughs
    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, 0, 0.4 * s, 0, 0.92 * s, 0.85 * s, 0.92 * s);
    addMesh(pivot, SHARED_TRUNK_GEO, barkMat, 0.04 * s, 1.7 * s, 0, 0.56 * s, 2.75 * s, 0.56 * s, 0.03, 0, -0.05);
    addMesh(pivot, SHARED_BRANCH_GEO, barkMat, 0.45 * s, 2.55 * s, 0.12 * s, 0.24 * s, 1.35 * s, 0.24 * s, 0.12, 0, -0.78);
    addMesh(pivot, SHARED_BRANCH_GEO, barkMat, -0.4 * s, 2.95 * s, -0.15 * s, 0.2 * s, 1.15 * s, 0.2 * s, -0.18, 0, 0.72);
    addMesh(pivot, SHARED_BRANCH_GEO, barkMat, 0.08 * s, 3.35 * s, 0.3 * s, 0.16 * s, 0.9 * s, 0.16 * s, 0.65, 0, -0.2);
    return pivot;
  }

  if (style === 'PALM') {
    // Gently curved segmented coastal palm trunk + 6 arching segmented fronds
    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, 0, 0.35 * s, 0, 0.76 * s, 0.7 * s, 0.76 * s);
    addMesh(pivot, SHARED_TRUNK_GEO, barkMat, 0.08 * s, 1.45 * s, 0.04 * s, 0.54 * s, 1.7 * s, 0.54 * s, 0.04, 0, -0.09);
    addMesh(pivot, SHARED_TRUNK_GEO, barkMat, 0.28 * s, 2.85 * s, 0.12 * s, 0.42 * s, 1.55 * s, 0.42 * s, 0.06, 0, -0.16);
    addMesh(pivot, SHARED_TRUNK_GEO, barkMat, 0.52 * s, 4.05 * s, 0.22 * s, 0.32 * s, 1.15 * s, 0.32 * s, 0.05, 0, -0.14);

    const cx = 0.62 * s;
    const cy = 4.55 * s;
    const cz = 0.26 * s;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rng() * 0.35;
      const fx = Math.cos(a);
      const fz = Math.sin(a);
      const mat = i % 2 === 0 ? leafMatB : leafMatC;
      // Inner rising frond
      addMesh(
        pivot,
        SHARED_CRISP_LOBE_GEO,
        mat,
        cx + fx * 0.75 * s,
        cy + 0.18 * s,
        cz + fz * 0.75 * s,
        1.55 * s,
        0.22 * s,
        0.55 * s,
        0,
        -a,
        0.16
      );
      // Drooping outer frond tip
      addMesh(
        pivot,
        SHARED_CRISP_LOBE_GEO,
        leafMatA,
        cx + fx * 1.45 * s,
        cy - 0.18 * s,
        cz + fz * 1.45 * s,
        1.15 * s,
        0.18 * s,
        0.44 * s,
        0,
        -a,
        -0.42
      );
    }
    return pivot;
  }

  if (style === 'CONIFER' || style === 'ARCH_PINE') {
    const isArch = style === 'ARCH_PINE';
    const hMult = isArch ? 0.68 : 1.0;
    const leanZ = isArch ? -0.12 : (rng() - 0.5) * 0.07;

    // Visible flared root base + tapered bark trunk + exposed angled pine boughs
    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, 0, 0.38 * s * hMult, 0, 0.9 * s, 0.8 * s * hMult, 0.9 * s);
    addMesh(
      pivot,
      SHARED_TRUNK_GEO,
      barkMat,
      0,
      2.15 * s * hMult,
      0,
      0.56 * s,
      3.8 * s * hMult,
      0.56 * s,
      0.02,
      0,
      leanZ
    );

    // 4 staggered irregular alpine bough tiers (built from multiple offset organic clusters — ZERO ConeGeometry!)
    const tiers = isArch
      ? [
          { y: 1.55, r: 1.45, h: 0.78, count: 3, mat: leafMatA },
          { y: 2.35, r: 1.15, h: 0.72, count: 3, mat: leafMatB },
          { y: 3.1, r: 0.8, h: 0.64, count: 2, mat: leafMatC },
        ]
      : [
          { y: 2.05, r: 1.75, h: 0.85, count: 4, mat: leafMatA },
          { y: 3.0, r: 1.42, h: 0.82, count: 3, mat: leafMatB },
          { y: 3.9, r: 1.08, h: 0.78, count: 3, mat: leafMatB },
          { y: 4.72, r: 0.72, h: 0.72, count: 2, mat: leafMatC },
        ];

    for (let t = 0; t < tiers.length; t++) {
      const tier = tiers[t];
      const baseAngle = rng() * Math.PI * 2;
      // Add visible woody bough limb under lower tiers
      if (t < 2) {
        const bAngle = baseAngle + 0.5;
        addMesh(
          pivot,
          SHARED_BRANCH_GEO,
          barkMat,
          Math.cos(bAngle) * 0.48 * s,
          (tier.y - 0.18) * s * hMult,
          Math.sin(bAngle) * 0.48 * s,
          0.18 * s,
          0.95 * s,
          0.18 * s,
          Math.sin(bAngle) * 0.9,
          0,
          -Math.cos(bAngle) * 0.9
        );
      }

      for (let k = 0; k < tier.count; k++) {
        const a = baseAngle + (k / tier.count) * Math.PI * 2 + (rng() - 0.5) * 0.45;
        const offsetDist = tier.r * (0.34 + rng() * 0.16) * s;
        const bx = Math.cos(a) * offsetDist + leanZ * -tier.y * 0.35 * s;
        const bz = Math.sin(a) * offsetDist;
        const by = (tier.y + (rng() - 0.5) * 0.24) * s * hMult;
        const bw = tier.r * (0.95 + rng() * 0.32) * s;
        const bh = tier.h * (0.85 + rng() * 0.3) * s * hMult;
        const bd = tier.r * (0.85 + rng() * 0.32) * s;
        addMesh(
          pivot,
          SHARED_CRISP_LOBE_GEO,
          k === 0 && t === tiers.length - 1 ? leafMatC : tier.mat,
          bx,
          by,
          bz,
          bw,
          bh,
          bd,
          (rng() - 0.5) * 0.22,
          a,
          (rng() - 0.5) * 0.22
        );
      }
    }

    // Irregular natural leader tip tuft (perturbed dodecahedron, NOT a cone)
    addMesh(
      pivot,
      SHARED_CRISP_LOBE_GEO,
      leafMatC,
      leanZ * -3.5 * s * hMult,
      (isArch ? 3.55 : 5.3) * s * hMult,
      0.04 * s,
      0.72 * s,
      0.95 * s * hMult,
      0.68 * s,
      0.05,
      rng() * 3,
      -0.06
    );
  } else if (style === 'JUNGLE') {
    // Buttress-rooted tall jungle canopy tree with wide multi-tiered irregular crown
    for (let r = 0; r < 4; r++) {
      const ra = (r / 4) * Math.PI * 2 + 0.3;
      addMesh(
        pivot,
        SHARED_BRANCH_GEO,
        rootMat,
        Math.cos(ra) * 0.45 * s,
        0.65 * s,
        Math.sin(ra) * 0.45 * s,
        0.34 * s,
        1.45 * s,
        0.34 * s,
        -Math.sin(ra) * 0.42,
        0,
        Math.cos(ra) * 0.42
      );
    }
    addMesh(pivot, SHARED_TRUNK_GEO, barkMat, 0, 2.35 * s, 0, 0.72 * s, 4.5 * s, 0.72 * s, 0.02, 0, -0.03);
    // Spreading high jungle limbs
    addMesh(pivot, SHARED_BRANCH_GEO, barkMat, 0.65 * s, 4.15 * s, 0.2 * s, 0.3 * s, 1.75 * s, 0.3 * s, 0.15, 0, -0.68);
    addMesh(pivot, SHARED_BRANCH_GEO, barkMat, -0.6 * s, 4.05 * s, -0.25 * s, 0.28 * s, 1.65 * s, 0.28 * s, -0.2, 0, 0.65);
    addMesh(pivot, SHARED_BRANCH_GEO, barkMat, 0.05 * s, 4.25 * s, 0.62 * s, 0.26 * s, 1.55 * s, 0.26 * s, 0.64, 0, 0.08);
    // Broad overlapping layered canopy volumes
    addMesh(pivot, SHARED_LOBE_GEO, leafMatA, 0.0, 4.95 * s, 0.0, 3.6 * s, 1.65 * s, 3.3 * s, 0, 0.4, 0);
    addMesh(pivot, SHARED_LOBE_GEO, leafMatB, 1.15 * s, 4.75 * s, 0.45 * s, 2.55 * s, 1.45 * s, 2.4 * s, 0.08, 1.2, -0.06);
    addMesh(pivot, SHARED_LOBE_GEO, leafMatB, -1.1 * s, 4.65 * s, -0.5 * s, 2.45 * s, 1.38 * s, 2.35 * s, -0.07, 2.1, 0.05);
    addMesh(pivot, SHARED_LOBE_GEO, leafMatC, 0.15 * s, 5.55 * s, 0.55 * s, 2.3 * s, 1.35 * s, 2.15 * s, 0.04, 0.8, 0);
    addMesh(pivot, SHARED_LOBE_GEO, leafMatC, -0.4 * s, 5.65 * s, -0.35 * s, 1.95 * s, 1.2 * s, 1.9 * s, -0.05, 1.9, 0.05);
  } else {
    // DECIDUOUS / BIRCH / MAPLE: Flared roots, slightly curving trunk, forked branches, asymmetric 6-lobe organic crown
    const isBirch = style === 'BIRCH';
    const trunkW = isBirch ? 0.44 : 0.62;
    const crownY = isBirch ? 3.55 : 3.25;

    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, 0, 0.35 * s, 0, (trunkW + 0.28) * s, 0.72 * s, (trunkW + 0.28) * s);
    addMesh(
      pivot,
      SHARED_TRUNK_GEO,
      barkMat,
      0.03 * s,
      1.55 * s,
      0,
      trunkW * s,
      2.6 * s,
      trunkW * s,
      0.02,
      0,
      -0.04
    );
    // Forked boughs visibly supporting the canopy
    addMesh(pivot, SHARED_BRANCH_GEO, barkMat, 0.48 * s, 2.7 * s, 0.15 * s, 0.25 * s, 1.35 * s, 0.25 * s, 0.16, 0, -0.56);
    addMesh(pivot, SHARED_BRANCH_GEO, barkMat, -0.45 * s, 2.65 * s, -0.18 * s, 0.24 * s, 1.28 * s, 0.24 * s, -0.18, 0, 0.54);
    addMesh(pivot, SHARED_BRANCH_GEO, barkMat, -0.06 * s, 2.8 * s, 0.42 * s, 0.22 * s, 1.2 * s, 0.22 * s, 0.52, 0, 0.1);

    // 6 irregular overlapping organic crown lobes
    addMesh(pivot, SHARED_LOBE_GEO, leafMatA, 0.0, crownY * s, 0.0, 2.75 * s, 1.85 * s, 2.6 * s, 0, 0.3, 0);
    addMesh(pivot, SHARED_LOBE_GEO, leafMatB, 0.92 * s, (crownY + 0.2) * s, 0.28 * s, 2.05 * s, 1.55 * s, 1.95 * s, 0.1, 1.1, -0.08);
    addMesh(pivot, SHARED_LOBE_GEO, leafMatA, -0.88 * s, (crownY + 0.12) * s, -0.36 * s, 2.0 * s, 1.5 * s, 1.9 * s, -0.08, 2.2, 0.07);
    addMesh(pivot, SHARED_LOBE_GEO, leafMatB, -0.22 * s, (crownY + 0.38) * s, 0.82 * s, 1.85 * s, 1.48 * s, 1.75 * s, 0.06, 2.9, 0.04);
    addMesh(pivot, SHARED_LOBE_GEO, leafMatC, 0.25 * s, (crownY + 0.92) * s, -0.18 * s, 1.8 * s, 1.38 * s, 1.72 * s, -0.04, 0.8, -0.05);
    addMesh(pivot, SHARED_LOBE_GEO, leafMatC, -0.52 * s, (crownY + 0.84) * s, 0.22 * s, 1.45 * s, 1.22 * s, 1.42 * s, 0.05, 1.7, 0.06);
  }

  if (isWilting) {
    pivot.scale.set(0.94, 0.85, 0.94);
    pivot.rotation.z = 0.06;
  }

  if (isFlowering || isFruiting) {
    const accentMat = cachedTreeMat(isFruiting ? 0xd9483b : 0xfce1ef, 0.55);
    const accentOffsets: ReadonlyArray<[number, number, number]> = [
      [0.85, 3.35, 0.55],
      [-0.78, 3.65, -0.45],
      [0.12, 4.15, 0.62],
      [-0.45, 3.1, 0.72],
    ];
    for (const [ox, oy, oz] of accentOffsets) {
      addMesh(pivot, SHARED_ACCENT_GEO, accentMat, ox * s, oy * s, oz * s, 0.26 * s, 0.26 * s, 0.26 * s);
    }
  }

  return pivot;
}
