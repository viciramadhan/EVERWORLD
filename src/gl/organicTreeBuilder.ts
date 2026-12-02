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

/**
 * Gnarled multi-branched dead snag geometry (replaces bare CylinderGeometry stick!).
 * Grounded at y = 0, unit height ~1.0.
 */
export function createOrganicBioDeadSnagGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    // Buttressed root flare
    createBarkSegment(0.14, 0.22, 0.16, 0, 0.08, 0, 0, 0, 0, 6),
    // Slightly crooked lower trunk
    createBarkSegment(0.095, 0.145, 0.44, 0.015, 0.34, 0, 0.03, 0, -0.06, 6),
    // Weathered upper trunk leaning subtly
    createBarkSegment(0.045, 0.095, 0.42, -0.02, 0.72, 0.02, -0.05, 0, 0.09, 5),
    // 3 jagged asymmetric dead limbs
    createBarkSegment(0.018, 0.046, 0.34, 0.15, 0.62, 0.04, 0.12, 0, -0.82, 5),
    createBarkSegment(0.016, 0.042, 0.3, -0.14, 0.7, -0.06, -0.22, 0, 0.76, 5),
    createBarkSegment(0.014, 0.036, 0.25, 0.03, 0.82, 0.13, 0.74, 0, -0.18, 5),
  ];
  return safeMerge(parts);
}

/**
 * Multi-stalk organic wheat sheaf geometry (replaces single CylinderGeometry stalk).
 * Grounded at y = 0, unit height ~1.0.
 */
export function createOrganicBioWheatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stalks: ReadonlyArray<[number, number, number, number, number]> = [
    [0.0, 0.0, 0.03, -0.02, 0.96],
    [0.14, 0.08, 0.16, -0.22, 0.88],
    [-0.14, 0.06, 0.14, 0.24, 0.9],
    [0.08, -0.14, -0.2, -0.14, 0.84],
    [-0.1, -0.12, -0.18, 0.2, 0.86],
  ];
  for (let i = 0; i < stalks.length; i++) {
    const [ox, oz, rx, rz, h] = stalks[i];
    // Slender stalk
    parts.push(createBarkSegment(0.028, 0.044, h * 0.78, ox * 0.6, h * 0.39, oz * 0.6, rx, 0, rz, 4));
    // Plump drooping wheat ear head
    parts.push(
      createOrganicLobeGeometry(
        0.075,
        0.16,
        0.068,
        ox * 1.15,
        h * 0.84,
        oz * 1.15,
        510 + i * 17,
        0,
        0.16,
        i * 0.9
      )
    );
  }
  return safeMerge(parts);
}

/**
 * Leafy multi-frond botanical herb tuft (replaces single DodecahedronGeometry blob).
 * Grounded at y = 0, unit height ~0.78.
 */
export function createOrganicBioHerbGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    createBarkSegment(0.04, 0.065, 0.24, 0, 0.12, 0, 0, 0, 0, 5),
  ];
  const leaves = 5;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + 0.35;
    parts.push(
      createOrganicLobeGeometry(
        0.24,
        0.095,
        0.14,
        Math.cos(a) * 0.18,
        0.26 + (i % 2) * 0.11,
        Math.sin(a) * 0.18,
        620 + i * 23,
        0,
        0.18,
        -a
      )
    );
  }
  parts.push(createOrganicLobeGeometry(0.14, 0.15, 0.14, 0, 0.44, 0, 699, 0, 0.16, 0.4));
  return safeMerge(parts);
}

/**
 * Multi-blade organic grass tuft (replaces single ConeGeometry fallback grass!).
 * Grounded at y = 0, unit height ~0.68.
 */
export function createOrganicFallbackGrassGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blades: ReadonlyArray<[number, number, number, number, number]> = [
    [0.0, 0.0, 0.06, -0.04, 0.66],
    [0.09, 0.05, 0.24, -0.32, 0.56],
    [-0.09, 0.06, 0.28, 0.28, 0.58],
    [0.05, -0.09, -0.3, -0.18, 0.52],
    [-0.07, -0.08, -0.26, 0.26, 0.54],
  ];
  for (const [ox, oz, rx, rz, h] of blades) {
    // Tapered grass blade built from 4-sided cylinder (top radius narrow, ZERO ConeGeometry)
    parts.push(createBarkSegment(0.012, 0.052, h, ox, h * 0.48, oz, rx, 0, rz, 4));
  }
  return safeMerge(parts);
}

// ============================================================================
// PROCEDURAL FALLBACK TREE BUILDER (Used when GLB not yet loaded & on landmarks)
// 100% ZERO ConeGeometry! Every tree has visible tapered bark trunk, branches,
// and asymmetric multi-volume organic foliage suited to its biome & species.
// ============================================================================

// Pre-sculpted irregular organic foliage lobes (eliminates uniform polyhedron/ball look)
const SHARED_LOBE_GEO = createOrganicLobeGeometry(0.52, 0.48, 0.5, 0, 0, 0, 7711, 1, 0.22, 0.3);
const SHARED_CRISP_LOBE_GEO = createOrganicLobeGeometry(0.54, 0.46, 0.51, 0, 0, 0, 8821, 0, 0.26, 0.7);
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

/** Applies a small quantized HSL shade shift (-1, 0, or +1 step) to keep MAT_CACHE compact while avoiding clone-like uniform canopies. */
function shiftHexShade(hex: number, step: -1 | 0 | 1): number {
  if (step === 0) return hex;
  const c = new THREE.Color(hex);
  c.offsetHSL(step * 0.008, step * 0.02, step * 0.035);
  return c.getHex();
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
 * Every tree seed varies trunk height, gentle lean, branch count/angles, foliage cluster distribution, and quantized
 * foliage shade so neighboring trees look organically distinct while staying 100% deterministic.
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

  // Deterministic per-tree organic proportions (bounded so trees stay grounded and well-proportioned)
  const hVar = 0.88 + rng() * 0.26; // 0.88x .. 1.14x height
  const spreadVar = 0.88 + rng() * 0.24; // 0.88x .. 1.12x crown spread
  const leanX = (rng() - 0.5) * 0.08;
  const leanZBase = (rng() - 0.5) * 0.08;
  const shadeRoll = rng();
  const shadeStep: -1 | 0 | 1 = shadeRoll < 0.33 ? -1 : shadeRoll > 0.66 ? 1 : 0;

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

  const leafMatA = cachedTreeMat(shiftHexShade(foliageHexes[0], shadeStep), 0.86);
  const leafMatB = cachedTreeMat(shiftHexShade(foliageHexes[1], shadeStep), 0.85);
  const leafMatC = cachedTreeMat(shiftHexShade(foliageHexes[2], shadeStep), 0.84);

  if (style === 'DEAD' || isDead) {
    // Gnarled dead snag with buttressed root base & 3..5 asymmetrical broken boughs
    const snagH = 2.75 * hVar;
    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, 0, 0.4 * s, 0, (0.86 + rng() * 0.16) * s, 0.84 * s, (0.86 + rng() * 0.16) * s);
    addMesh(
      pivot,
      SHARED_TRUNK_GEO,
      barkMat,
      leanZBase * -0.6 * s,
      (0.35 + snagH * 0.5) * s,
      leanX * 0.5 * s,
      0.55 * s,
      snagH * s,
      0.55 * s,
      leanX,
      0,
      leanZBase - 0.04
    );
    const branchCount = 3 + Math.floor(rng() * 3); // 3..5 broken limbs
    for (let i = 0; i < branchCount; i++) {
      const a = (i / branchCount) * Math.PI * 2 + (rng() - 0.5) * 0.55;
      const by = (1.95 + (i / branchCount) * (snagH - 1.1) + rng() * 0.25) * s;
      const len = (0.8 + rng() * 0.65) * s;
      const rad = (0.15 + rng() * 0.1) * s;
      const tilt = 0.58 + rng() * 0.36;
      addMesh(
        pivot,
        SHARED_BRANCH_GEO,
        barkMat,
        Math.cos(a) * len * 0.34,
        by,
        Math.sin(a) * len * 0.34,
        rad,
        len,
        rad,
        Math.sin(a) * tilt,
        0,
        -Math.cos(a) * tilt
      );
    }
    return pivot;
  }

  if (style === 'PALM') {
    // Gently curved segmented coastal palm trunk + 6..8 arching segmented fronds
    const curve = (0.85 + rng() * 0.38) * (rng() < 0.5 ? 1 : -1);
    const palmH = hVar;
    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, 0, 0.35 * s, 0, 0.76 * s, 0.72 * s, 0.76 * s);
    addMesh(pivot, SHARED_TRUNK_GEO, barkMat, 0.08 * curve * s, 1.45 * palmH * s, 0.04 * s, 0.54 * s, 1.72 * palmH * s, 0.54 * s, 0.04, 0, -0.09 * curve);
    addMesh(pivot, SHARED_TRUNK_GEO, barkMat, 0.28 * curve * s, 2.85 * palmH * s, 0.12 * s, 0.42 * s, 1.56 * palmH * s, 0.42 * s, 0.06, 0, -0.15 * curve);
    addMesh(pivot, SHARED_TRUNK_GEO, barkMat, 0.52 * curve * s, 4.05 * palmH * s, 0.22 * s, 0.32 * s, 1.16 * palmH * s, 0.32 * s, 0.05, 0, -0.13 * curve);

    const cx = 0.62 * curve * s;
    const cy = 4.55 * palmH * s;
    const cz = 0.26 * s;
    const frondCount = 6 + Math.floor(rng() * 3); // 6..8 fronds
    for (let i = 0; i < frondCount; i++) {
      const a = (i / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.32;
      const fx = Math.cos(a);
      const fz = Math.sin(a);
      const fLen = (0.9 + rng() * 0.24) * spreadVar;
      const mat = i % 2 === 0 ? leafMatB : leafMatC;
      // Inner rising frond
      addMesh(
        pivot,
        SHARED_CRISP_LOBE_GEO,
        mat,
        cx + fx * 0.75 * fLen * s,
        cy + (0.14 + rng() * 0.12) * s,
        cz + fz * 0.75 * fLen * s,
        1.55 * fLen * s,
        0.22 * s,
        0.52 * s,
        0,
        -a,
        0.12 + rng() * 0.12
      );
      // Drooping outer frond tip
      addMesh(
        pivot,
        SHARED_CRISP_LOBE_GEO,
        leafMatA,
        cx + fx * 1.45 * fLen * s,
        cy - (0.14 + rng() * 0.14) * s,
        cz + fz * 1.45 * fLen * s,
        1.15 * fLen * s,
        0.18 * s,
        0.42 * s,
        0,
        -a,
        -(0.36 + rng() * 0.16)
      );
    }
    return pivot;
  }

  if (style === 'CONIFER' || style === 'ARCH_PINE') {
    const isArch = style === 'ARCH_PINE';
    const hMult = (isArch ? 0.68 : 1.0) * hVar;
    const leanZ = isArch ? -0.11 + (rng() - 0.5) * 0.04 : leanZBase;

    // Visible flared root base + tapered bark trunk + exposed angled pine boughs
    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, 0, 0.38 * s * hMult, 0, (0.86 + rng() * 0.14) * s, 0.82 * s * hMult, (0.86 + rng() * 0.14) * s);
    addMesh(
      pivot,
      SHARED_TRUNK_GEO,
      barkMat,
      0,
      2.15 * s * hMult,
      0,
      (0.52 + rng() * 0.08) * s,
      3.8 * s * hMult,
      (0.52 + rng() * 0.08) * s,
      leanX * 0.4,
      0,
      leanZ
    );

    // Staggered irregular alpine bough tiers (built from multiple offset organic clusters — ZERO ConeGeometry!)
    const extraMidTier = !isArch && rng() > 0.45;
    const tiers = isArch
      ? [
          { y: 1.55, r: 1.45, h: 0.78, count: 3, mat: leafMatA },
          { y: 2.35, r: 1.15, h: 0.72, count: 3, mat: leafMatB },
          { y: 3.1, r: 0.8, h: 0.64, count: 2, mat: leafMatC },
        ]
      : extraMidTier
        ? [
            { y: 1.95, r: 1.82, h: 0.84, count: 4, mat: leafMatA },
            { y: 2.75, r: 1.52, h: 0.8, count: 3 + Math.floor(rng() * 2), mat: leafMatA },
            { y: 3.55, r: 1.24, h: 0.78, count: 3, mat: leafMatB },
            { y: 4.3, r: 0.94, h: 0.74, count: 3, mat: leafMatB },
            { y: 4.95, r: 0.68, h: 0.68, count: 2, mat: leafMatC },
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
      // Add visible woody bough limbs under lower tiers
      if (t < 2) {
        const limbCount = t === 0 ? 2 : 1;
        for (let lb = 0; lb < limbCount; lb++) {
          const bAngle = baseAngle + 0.5 + lb * Math.PI + (rng() - 0.5) * 0.6;
          addMesh(
            pivot,
            SHARED_BRANCH_GEO,
            barkMat,
            Math.cos(bAngle) * 0.48 * spreadVar * s,
            (tier.y - 0.18) * s * hMult,
            Math.sin(bAngle) * 0.48 * spreadVar * s,
            0.18 * s,
            0.95 * spreadVar * s,
            0.18 * s,
            Math.sin(bAngle) * 0.9,
            0,
            -Math.cos(bAngle) * 0.9
          );
        }
      }

      for (let k = 0; k < tier.count; k++) {
        const a = baseAngle + (k / tier.count) * Math.PI * 2 + (rng() - 0.5) * 0.48;
        const offsetDist = tier.r * spreadVar * (0.32 + rng() * 0.18) * s;
        const bx = Math.cos(a) * offsetDist + leanZ * -tier.y * 0.35 * s;
        const bz = Math.sin(a) * offsetDist + leanX * tier.y * 0.25 * s;
        const by = (tier.y + (rng() - 0.5) * 0.26) * s * hMult;
        const bw = tier.r * spreadVar * (0.92 + rng() * 0.34) * s;
        const bh = tier.h * (0.84 + rng() * 0.32) * s * hMult;
        const bd = tier.r * spreadVar * (0.84 + rng() * 0.34) * s;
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
          (rng() - 0.5) * 0.24,
          a,
          (rng() - 0.5) * 0.24
        );
      }
    }

    // Irregular natural leader tip tuft (perturbed dodecahedron, NOT a cone)
    addMesh(
      pivot,
      SHARED_CRISP_LOBE_GEO,
      leafMatC,
      leanZ * -3.5 * s * hMult,
      (isArch ? 3.55 : extraMidTier ? 5.5 : 5.3) * s * hMult,
      0.04 * s,
      (0.66 + rng() * 0.18) * s,
      (0.88 + rng() * 0.22) * s * hMult,
      (0.64 + rng() * 0.16) * s,
      0.05,
      rng() * 3,
      -0.06
    );
  } else if (style === 'JUNGLE') {
    // Buttress-rooted tall jungle canopy tree with wide multi-tiered irregular crown
    const buttressCount = 4 + Math.floor(rng() * 2); // 4..5 buttress roots
    for (let r = 0; r < buttressCount; r++) {
      const ra = (r / buttressCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      addMesh(
        pivot,
        SHARED_BRANCH_GEO,
        rootMat,
        Math.cos(ra) * 0.45 * s,
        0.65 * s,
        Math.sin(ra) * 0.45 * s,
        0.34 * s,
        (1.38 + rng() * 0.24) * s,
        0.34 * s,
        -Math.sin(ra) * 0.42,
        0,
        Math.cos(ra) * 0.42
      );
    }
    const trunkH = 4.5 * hVar;
    addMesh(pivot, SHARED_TRUNK_GEO, barkMat, 0, trunkH * 0.52 * s, 0, 0.72 * s, trunkH * s, 0.72 * s, leanX * 0.5, 0, leanZBase * 0.5);

    // 3..4 spreading high jungle limbs
    const limbCount = 3 + Math.floor(rng() * 2);
    for (let l = 0; l < limbCount; l++) {
      const la = (l / limbCount) * Math.PI * 2 + rng() * 0.45;
      const limbLen = (1.5 + rng() * 0.4) * spreadVar * s;
      addMesh(
        pivot,
        SHARED_BRANCH_GEO,
        barkMat,
        Math.cos(la) * 0.62 * spreadVar * s,
        (trunkH - 0.45 + rng() * 0.25) * s,
        Math.sin(la) * 0.62 * spreadVar * s,
        0.28 * s,
        limbLen,
        0.28 * s,
        Math.sin(la) * 0.66,
        0,
        -Math.cos(la) * 0.66
      );
    }

    // Broad overlapping layered canopy volumes (5..7 irregular clusters)
    const canopyBaseY = (trunkH + 0.42) * s;
    addMesh(pivot, SHARED_LOBE_GEO, leafMatA, 0.0, canopyBaseY, 0.0, 3.5 * spreadVar * s, 1.62 * s, 3.25 * spreadVar * s, 0, rng() * 2, 0);
    const lobeCount = 4 + Math.floor(rng() * 3); // 4..6 satellite lobes around core
    for (let k = 0; k < lobeCount; k++) {
      const ka = (k / lobeCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const dist = (0.75 + rng() * 0.65) * spreadVar * s;
      const upper = k >= lobeCount - 2;
      const ly = canopyBaseY + (upper ? 0.55 + rng() * 0.35 : (rng() - 0.4) * 0.35) * s;
      const lw = (upper ? 1.85 + rng() * 0.55 : 2.15 + rng() * 0.55) * spreadVar * s;
      const lh = (upper ? 1.15 + rng() * 0.32 : 1.32 + rng() * 0.3) * s;
      addMesh(
        pivot,
        SHARED_LOBE_GEO,
        upper ? leafMatC : leafMatB,
        Math.cos(ka) * dist,
        ly,
        Math.sin(ka) * dist,
        lw,
        lh,
        lw * (0.9 + rng() * 0.16),
        (rng() - 0.5) * 0.16,
        ka,
        (rng() - 0.5) * 0.16
      );
    }
  } else if (style === 'BIRCH') {
    // Tall, airy, slender pale-barked Birch with visible dark bark rings and open sunlit foliage tufts
    const trunkW = 0.36 + rng() * 0.08;
    const trunkH = 3.15 * hVar;
    const crownY = trunkH + 0.55;

    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, 0, 0.32 * s, 0, (trunkW + 0.22) * s, 0.65 * s, (trunkW + 0.22) * s);
    addMesh(
      pivot,
      SHARED_TRUNK_GEO,
      barkMat,
      leanZBase * -0.4 * s,
      (0.32 + trunkH * 0.5) * s,
      0,
      trunkW * s,
      trunkH * s,
      trunkW * s,
      leanX * 0.6,
      0,
      leanZBase
    );
    // Subtle dark birch bark knot collars for unmistakable silhouette
    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, leanZBase * -0.2 * s, trunkH * 0.42 * s, 0, (trunkW + 0.03) * s, 0.12 * s, (trunkW + 0.03) * s);
    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, leanZBase * -0.35 * s, trunkH * 0.72 * s, 0, (trunkW + 0.02) * s, 0.1 * s, (trunkW + 0.02) * s);

    // 3..4 slender upward-angled birch branches
    const branchCount = 3 + Math.floor(rng() * 2);
    for (let i = 0; i < branchCount; i++) {
      const a = (i / branchCount) * Math.PI * 2 + (rng() - 0.5) * 0.5;
      const bLen = (1.1 + rng() * 0.42) * s;
      addMesh(
        pivot,
        SHARED_BRANCH_GEO,
        barkMat,
        Math.cos(a) * 0.34 * s,
        (trunkH - 0.2 + rng() * 0.4) * s,
        Math.sin(a) * 0.34 * s,
        0.16 * s,
        bLen,
        0.16 * s,
        Math.sin(a) * 0.44,
        0,
        -Math.cos(a) * 0.44
      );
    }

    // 5..7 lighter, airier scattered birch leaf clusters (tall open crown)
    const clusterCount = 5 + Math.floor(rng() * 3);
    for (let k = 0; k < clusterCount; k++) {
      const isTop = k === clusterCount - 1;
      const a = (k / Math.max(1, clusterCount - 1)) * Math.PI * 2 + (rng() - 0.5) * 0.6;
      const dist = isTop ? 0.12 * s : (0.55 + rng() * 0.52) * spreadVar * s;
      const cy = (crownY + (isTop ? 0.95 : (k % 2 === 0 ? -0.15 : 0.35) + (rng() - 0.5) * 0.3)) * s;
      const cw = (isTop ? 1.55 : 1.45 + rng() * 0.55) * spreadVar * s;
      const ch = (isTop ? 1.35 : 1.18 + rng() * 0.42) * s;
      addMesh(
        pivot,
        SHARED_LOBE_GEO,
        k % 3 === 0 ? leafMatC : k % 2 === 0 ? leafMatB : leafMatA,
        Math.cos(a) * dist + leanZBase * -1.1 * s,
        cy,
        Math.sin(a) * dist,
        cw,
        ch,
        cw * (0.88 + rng() * 0.2),
        (rng() - 0.5) * 0.18,
        a,
        (rng() - 0.5) * 0.18
      );
    }
  } else {
    // DECIDUOUS (Oak) / MAPLE: Flared roots, organic leaning trunk, 3..5 forked boughs, 5..8 asymmetric crown lobes
    const trunkW = (style === 'MAPLE' ? 0.56 : 0.62) * (0.92 + rng() * 0.16);
    const trunkH = 2.6 * hVar;
    const crownY = trunkH + 0.65;

    addMesh(pivot, SHARED_TRUNK_GEO, rootMat, 0, 0.35 * s, 0, (trunkW + 0.28) * s, 0.72 * s, (trunkW + 0.28) * s);
    addMesh(
      pivot,
      SHARED_TRUNK_GEO,
      barkMat,
      leanZBase * -0.45 * s,
      (0.32 + trunkH * 0.5) * s,
      leanX * 0.3 * s,
      trunkW * s,
      trunkH * s,
      trunkW * s,
      leanX * 0.5,
      0,
      leanZBase
    );

    // 3..5 forked boughs visibly supporting the canopy
    const branchCount = 3 + Math.floor(rng() * 3);
    for (let i = 0; i < branchCount; i++) {
      const a = (i / branchCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const bLen = (1.15 + rng() * 0.38) * spreadVar * s;
      const tilt = 0.48 + rng() * 0.18;
      addMesh(
        pivot,
        SHARED_BRANCH_GEO,
        barkMat,
        Math.cos(a) * 0.44 * spreadVar * s,
        (trunkH + 0.05 + rng() * 0.25) * s,
        Math.sin(a) * 0.44 * spreadVar * s,
        (0.21 + rng() * 0.05) * s,
        bLen,
        (0.21 + rng() * 0.05) * s,
        Math.sin(a) * tilt,
        0,
        -Math.cos(a) * tilt
      );
    }

    // Core canopy volume + 4..7 irregular overlapping satellite crown lobes
    const coreW = (2.55 + rng() * 0.4) * spreadVar * s;
    addMesh(
      pivot,
      SHARED_LOBE_GEO,
      leafMatA,
      leanZBase * -0.9 * s,
      crownY * s,
      leanX * 0.6 * s,
      coreW,
      (1.72 + rng() * 0.3) * s,
      coreW * (0.9 + rng() * 0.14),
      0,
      rng() * Math.PI,
      0
    );

    const lobeCount = 4 + Math.floor(rng() * 4); // 4..7 satellite lobes (5..8 total)
    for (let k = 0; k < lobeCount; k++) {
      const isCrownCap = k >= lobeCount - 2;
      const a = (k / lobeCount) * Math.PI * 2 + (rng() - 0.5) * 0.55;
      const dist = (isCrownCap ? 0.28 + rng() * 0.35 : 0.72 + rng() * 0.45) * spreadVar * s;
      const ly = (crownY + (isCrownCap ? 0.75 + rng() * 0.32 : (rng() - 0.35) * 0.42)) * s;
      const lw = (isCrownCap ? 1.45 + rng() * 0.45 : 1.75 + rng() * 0.45) * spreadVar * s;
      const lh = (isCrownCap ? 1.18 + rng() * 0.3 : 1.38 + rng() * 0.3) * s;
      addMesh(
        pivot,
        SHARED_LOBE_GEO,
        isCrownCap ? leafMatC : k % 2 === 0 ? leafMatB : leafMatA,
        Math.cos(a) * dist + leanZBase * -1.0 * s,
        ly,
        Math.sin(a) * dist + leanX * 0.7 * s,
        lw,
        lh,
        lw * (0.88 + rng() * 0.18),
        (rng() - 0.5) * 0.2,
        a,
        (rng() - 0.5) * 0.2
      );
    }
  }

  if (isWilting) {
    pivot.scale.set(0.94, 0.85, 0.94);
    pivot.rotation.z = 0.06;
  }

  if (isFlowering || isFruiting) {
    const accentMat = cachedTreeMat(isFruiting ? 0xd9483b : 0xfce1ef, 0.55);
    const accentOffsets: ReadonlyArray<[number, number, number]> = [
      [0.85 * spreadVar, 3.35 * hVar, 0.55 * spreadVar],
      [-0.78 * spreadVar, 3.65 * hVar, -0.45 * spreadVar],
      [0.12 * spreadVar, 4.15 * hVar, 0.62 * spreadVar],
      [-0.45 * spreadVar, 3.1 * hVar, 0.72 * spreadVar],
    ];
    for (const [ox, oy, oz] of accentOffsets) {
      addMesh(pivot, SHARED_ACCENT_GEO, accentMat, ox * s, oy * s, oz * s, 0.26 * s, 0.26 * s, 0.26 * s);
    }
  }

  return pivot;
}

