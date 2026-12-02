import * as THREE from 'three';
import { TerrainBiome, TerrainEngine } from '../engine/terrainEngine';

/** Deterministic PRNG (Mulberry32) for reproducible angular rock and cliff sculpting. */
function makeRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// 1. PROCEDURAL STONE & MASONRY DETAIL TEXTURES (100% Node-safe DataTexture)
// ============================================================================

let cachedStoneDetailTextures: {
  albedoMap: THREE.DataTexture;
  bumpMap: THREE.DataTexture;
} | null = null;

/**
 * Generates a seamless 128x128 weathered stone/granite grain albedo & bump map.
 * Used on natural arches, cliff faces, bridges, lighthouse masonry, and quarry stone
 * so procedural architecture matches the surface richness of textured GLB assets.
 */
export function getStoneDetailTextures(): {
  albedoMap: THREE.DataTexture;
  bumpMap: THREE.DataTexture;
} {
  if (cachedStoneDetailTextures) return cachedStoneDetailTextures;
  const size = 128;
  const albedoData = new Uint8Array(size * size * 4);
  const bumpData = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Sedimentary horizontal strata + diagonal fracture veins + mineral speckle
      const strata = Math.sin(v * tau * 4 + Math.sin(u * tau * 2) * 0.65) * 0.42;
      const cross = Math.cos(u * tau * 6 - v * tau * 5) * 0.28;
      const vein = Math.abs(Math.sin((u * 3 + v * 2) * tau + Math.cos(v * tau * 4) * 0.8));
      const crevice = vein < 0.09 ? -0.58 : 0.0;
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const mineral = (hash - Math.floor(hash) - 0.5) * 0.34;

      const combined = Math.max(-1, Math.min(1, strata + cross + crevice + mineral));
      // Keep albedo near neutral-bright (196..255) so material color tint controls biome hue cleanly
      const lum = Math.round(228 + combined * 25);
      const warm = Math.round(strata * 6);
      const idx = (y * size + x) * 4;
      albedoData[idx] = Math.max(180, Math.min(255, lum + warm));
      albedoData[idx + 1] = Math.max(180, Math.min(255, lum + Math.round(warm * 0.5)));
      albedoData[idx + 2] = Math.max(178, Math.min(255, lum - warm));
      albedoData[idx + 3] = 255;

      const bump = Math.max(0, Math.min(255, Math.round(128 + combined * 112)));
      bumpData[idx] = bump;
      bumpData[idx + 1] = bump;
      bumpData[idx + 2] = bump;
      bumpData[idx + 3] = 255;
    }
  }

  const albedoMap = new THREE.DataTexture(albedoData, size, size, THREE.RGBAFormat);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(2, 2);
  albedoMap.magFilter = THREE.LinearFilter;
  albedoMap.minFilter = THREE.LinearMipmapLinearFilter;
  albedoMap.generateMipmaps = true;
  albedoMap.needsUpdate = true;

  const bumpMap = new THREE.DataTexture(bumpData, size, size, THREE.RGBAFormat);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.minFilter = THREE.LinearMipmapLinearFilter;
  bumpMap.generateMipmaps = true;
  bumpMap.needsUpdate = true;

  cachedStoneDetailTextures = { albedoMap, bumpMap };
  return cachedStoneDetailTextures;
}

const STONE_MAT_CACHE = new Map<string, THREE.MeshStandardMaterial>();

/** Shared textured PBR stone material (cached to keep draw state & GPU memory lean). */
export function createTexturedStoneMaterial(
  colorHex: number,
  roughness = 0.89,
  metalness = 0.04,
  bumpScale = 0.16,
  flatShading = false
): THREE.MeshStandardMaterial {
  const key = `${colorHex}_${Math.round(roughness * 100)}_${Math.round(metalness * 100)}_${Math.round(bumpScale * 100)}_${flatShading ? 1 : 0}`;
  let mat = STONE_MAT_CACHE.get(key);
  if (!mat) {
    const tex = getStoneDetailTextures();
    mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      map: tex.albedoMap,
      bumpMap: tex.bumpMap,
      bumpScale,
      roughness,
      metalness,
      flatShading,
    });
    STONE_MAT_CACHE.set(key, mat);
  }
  return mat;
}

// ============================================================================
// 2. BIOME-AWARE ROCK PALETTES & SCULPTED ANGULAR ROCK GEOMETRIES
// ============================================================================

/**
 * Returns a natural biome-matched rock base hex color for rocks, cliffs, and outcrops.
 * Prevents monotonous plain grey rocks across coastal sand, mossy forest, and alpine granite.
 */
export function getBiomeRockColorHex(
  biome: TerrainBiome,
  x: number,
  z: number,
  seed: number = 0
): number {
  const rng = makeRng(Math.abs(Math.round(x * 37 + z * 91 + seed * 13)) + 17);
  const v = (rng() - 0.5) * 0.08;
  const c = new THREE.Color();

  // Check special sub-regions (Frostpeak snow granite, Veridia mossy jungle stone, Ironcrest dark basalt)
  const nearFrostpeak = Math.hypot(x - 116, z + 92) < 55;
  const nearVeridia = Math.hypot(x + 102, z + 88) < 56;
  const nearIroncrest = Math.hypot(x - 122, z - 88) < 54;

  if (nearFrostpeak) {
    c.setHex(0x6e7884);
    c.offsetHSL(0.0, 0.0, v);
  } else if (nearIroncrest) {
    c.setHex(0x52555c);
    c.offsetHSL(-0.01, 0.03, v);
  } else if (nearVeridia) {
    c.setHex(0x566157);
    c.offsetHSL(0.02, 0.04, v);
  } else if (biome === TerrainBiome.BEACH) {
    // Warm sunlit coastal limestone & weathered sandstone
    c.setHex(0x9a8f7b);
    c.offsetHSL((rng() - 0.5) * 0.02, 0.02, v);
  } else if (biome === TerrainBiome.FOREST) {
    // Cool mossy woodland stone
    c.setHex(0x5f6860);
    c.offsetHSL(0.01, 0.03, v);
  } else if (biome === TerrainBiome.MOUNTAIN) {
    // Crisp dark alpine slate & granite
    c.setHex(0x636a73);
    c.offsetHSL(0.0, 0.01, v);
  } else if (biome === TerrainBiome.HIGHLAND) {
    // Warm weathered highland granite
    c.setHex(0x76746e);
    c.offsetHSL(0.0, 0.02, v);
  } else {
    // VALLEY: warm natural meadow limestone
    c.setHex(0x7c7b74);
    c.offsetHSL(0.0, 0.01, v);
  }
  return c.getHex();
}

/**
 * Returns a gentle biome tint multiplier (for GLB `InstancedMesh` rocks that already have albedo maps).
 */
export function getBiomeRockInstanceTint(
  biome: TerrainBiome,
  roll: number,
  x: number = 0,
  z: number = 0
): number {
  const shade = 0.84 + roll * 0.22;
  let rM = 1.0;
  let gM = 1.0;
  let bM = 0.99;

  if (Math.hypot(x - 116, z + 92) < 55 || biome === TerrainBiome.MOUNTAIN) {
    rM = 0.92;
    gM = 0.96;
    bM = 1.04;
  } else if (biome === TerrainBiome.BEACH) {
    rM = 1.08;
    gM = 1.01;
    bM = 0.86;
  } else if (biome === TerrainBiome.FOREST || Math.hypot(x + 102, z + 88) < 56) {
    rM = 0.88;
    gM = 0.98;
    bM = 0.89;
  } else if (biome === TerrainBiome.HIGHLAND) {
    rM = 1.01;
    gM = 0.97;
    bM = 0.92;
  } else {
    rM = 1.02;
    gM = 1.0;
    bM = 0.95;
  }

  const r = Math.min(255, Math.round(255 * shade * rM));
  const g = Math.min(255, Math.round(255 * shade * gM));
  const b = Math.min(255, Math.round(255 * shade * bM));
  return (r << 16) | (g << 8) | b;
}

/**
 * Sculpts a faceted, angular, non-spherical rock BufferGeometry grounded cleanly at y = 0.
 * Uses seamless vertex-keyed directional plane-shearing and stratified crags so rocks read
 * like real fractured boulders rather than inflated spheres or uniform dodecahedrons.
 */
function createSculptedRockVariant(variant: number): THREE.BufferGeometry {
  const detail = variant === 1 ? 1 : 1;
  const geo = new THREE.IcosahedronGeometry(0.5, detail);
  const pos = geo.getAttribute('position');
  const rng = makeRng(9001 + variant * 7919);

  // Variant shape profiles:
  // 0: Craggy asymmetrical boulder
  // 1: Wide layered slate slab / flat-topped cliff rock
  // 2: Sharp angular alpine outcrop crag
  // 3: Low broad river/scree boulder
  const sx = variant === 1 ? 1.28 : variant === 2 ? 0.92 : variant === 3 ? 1.18 : 1.08;
  const sy = variant === 1 ? 0.68 : variant === 2 ? 1.24 : variant === 3 ? 0.76 : 0.95;
  const sz = variant === 1 ? 1.06 : variant === 2 ? 0.88 : variant === 3 ? 1.12 : 0.96;

  // Deterministic fracture planes for crisp chisel-like rock facets
  const planes: Array<[number, number, number, number]> = [];
  for (let p = 0; p < 5; p++) {
    const a = rng() * Math.PI * 2;
    const e = (rng() - 0.35) * 1.1;
    planes.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), 0.28 + rng() * 0.18]);
  }

  const dispCache = new Map<string, [number, number, number]>();
  let minY = Number.POSITIVE_INFINITY;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const key = `${Math.round(vx * 200)}_${Math.round(vy * 200)}_${Math.round(vz * 200)}`;
    let mapped = dispCache.get(key);
    if (!mapped) {
      // Base multi-frequency angular rock perturbation
      const crag =
        Math.sin(vx * 7.3 + vy * 5.1 + variant * 1.9) * 0.14 +
        Math.cos(vz * 6.7 - vx * 4.4 + variant * 2.7) * 0.12 +
        (rng() - 0.5) * 0.15;
      let nx = vx * (1 + crag);
      let ny = vy * (1 + crag * 0.85);
      let nz = vz * (1 + crag);

      // Slice flat angular facets along fracture planes
      for (const [px, py, pz, dist] of planes) {
        const dot = nx * px + ny * py + nz * pz;
        if (dot > dist) {
          const pull = (dot - dist) * 0.68;
          nx -= px * pull;
          ny -= py * pull;
          nz -= pz * pull;
        }
      }

      // Flatten bottom slightly so rock embeds stably onto sloped ground
      if (ny < -0.22) {
        ny = -0.22 + (ny + 0.22) * 0.42;
      }

      // Apply horizontal sedimentary strata ridge on slate variant
      if (variant === 1) {
        const ridge = Math.sin(ny * 18) * 0.04;
        nx *= 1 + ridge;
        nz *= 1 + ridge;
      }

      mapped = [nx * sx, ny * sy, nz * sz];
      dispCache.set(key, mapped);
    }

    pos.setXYZ(i, mapped[0], mapped[1], mapped[2]);
    if (mapped[1] < minY) minY = mapped[1];
  }

  // Ground cleanly at y = 0 (with a tiny base footprint resting flat on y = 0)
  if (Number.isFinite(minY)) {
    geo.translate(0, -minY, 0);
  }
  pos.needsUpdate = true;

  // Compute crisp faceted normals via non-indexed geometry so light catches rock planes cleanly
  const faceted = geo.index ? geo.toNonIndexed() : geo;
  if (faceted !== geo) geo.dispose();
  faceted.computeVertexNormals();
  faceted.computeBoundingBox();
  faceted.computeBoundingSphere();
  return faceted;
}

let cachedRockGeos: THREE.BufferGeometry[] | null = null;

/** Returns one of 4 shared sculpted angular rock geometries (grounded at y = 0, unit ~1m). */
export function getSculptedRockGeometry(variantIndex: number): THREE.BufferGeometry {
  if (!cachedRockGeos) {
    cachedRockGeos = [
      createSculptedRockVariant(0),
      createSculptedRockVariant(1),
      createSculptedRockVariant(2),
      createSculptedRockVariant(3),
    ];
  }
  const idx = ((variantIndex % cachedRockGeos.length) + cachedRockGeos.length) % cachedRockGeos.length;
  return cachedRockGeos[idx];
}

export interface OrganicRockClusterOptions {
  seed: number;
  scale: number;
  biome: TerrainBiome;
  worldX: number;
  worldZ: number;
  isOre?: boolean;
  withMossCap?: boolean;
  rockCount?: number;
}

/**
 * Builds a grounded multi-boulder angular rock formation (main crag + nested scree stones + optional moss).
 * Used for resource node fallbacks, cliff footings, quarry edges, and coastal sea-stacks.
 */
export function buildOrganicRockClusterGroup(opts: OrganicRockClusterOptions): THREE.Group {
  const {
    seed,
    scale: s,
    biome,
    worldX,
    worldZ,
    isOre = false,
    withMossCap = biome === TerrainBiome.FOREST || biome === TerrainBiome.VALLEY,
    rockCount = 3,
  } = opts;

  const g = new THREE.Group();
  const rng = makeRng(seed + 431);
  const baseHex = isOre ? 0x454b54 : getBiomeRockColorHex(biome, worldX, worldZ, seed);
  const darkColor = new THREE.Color(baseHex).multiplyScalar(0.82).getHex();

  const mainMat = createTexturedStoneMaterial(baseHex, isOre ? 0.84 : 0.9, isOre ? 0.14 : 0.04, 0.18, true);
  const subMat = createTexturedStoneMaterial(darkColor, 0.92, 0.04, 0.16, true);

  // Main primary angular boulder
  const mainVar = Math.floor(rng() * 4);
  const mainMesh = new THREE.Mesh(getSculptedRockGeometry(mainVar), mainMat);
  const mainSx = (1.42 + rng() * 0.34) * s;
  const mainSy = (0.98 + rng() * 0.32) * s;
  const mainSz = (1.28 + rng() * 0.34) * s;
  mainMesh.scale.set(mainSx, mainSy, mainSz);
  mainMesh.position.set(0, -0.06 * s, 0);
  mainMesh.rotation.set((rng() - 0.5) * 0.16, rng() * Math.PI * 2, (rng() - 0.5) * 0.16);
  mainMesh.castShadow = true;
  mainMesh.receiveShadow = true;
  g.add(mainMesh);

  // 2..3 nestled flanking wedge / scree stones for natural silhouette breakup
  const extras = Math.max(1, Math.min(4, rockCount - 1));
  for (let i = 0; i < extras; i++) {
    const angle = (i / extras) * Math.PI * 2 + (rng() - 0.5) * 0.75;
    const dist = (0.58 + rng() * 0.32) * s;
    const subMesh = new THREE.Mesh(getSculptedRockGeometry((mainVar + i + 1) % 4), i % 2 === 0 ? subMat : mainMat);
    const subS = (0.55 + rng() * 0.38) * s;
    subMesh.scale.set(subS * (0.9 + rng() * 0.35), subS * (0.65 + rng() * 0.45), subS * (0.85 + rng() * 0.35));
    subMesh.position.set(Math.cos(angle) * dist, -0.08 * s, Math.sin(angle) * dist);
    subMesh.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
    subMesh.castShadow = true;
    subMesh.receiveShadow = true;
    g.add(subMesh);
  }

  // Optional thin organic moss crest on shaded/forest boulders
  if (withMossCap && !isOre && rng() > 0.3) {
    const mossMat = createTexturedStoneMaterial(0x3f6f3b, 0.94, 0.02, 0.12, true);
    const moss = new THREE.Mesh(getSculptedRockGeometry(1), mossMat);
    moss.scale.set(mainSx * 0.68, 0.18 * s, mainSz * 0.64);
    moss.position.set((rng() - 0.5) * 0.14 * s, mainSy * 0.72, (rng() - 0.5) * 0.14 * s);
    moss.rotation.y = rng() * Math.PI;
    moss.castShadow = false;
    moss.receiveShadow = true;
    g.add(moss);
  }

  return g;
}

// ============================================================================
// 3. ARCHITECTURALLY PROPORTIONED NATURAL STONE ARCH & WATERFALL CLIFFS
//    Replaces giant stretched GEO_SPHERE pillars & giant flat grey GEO_BOX slabs!
// ============================================================================

export interface NaturalStoneArchOptions {
  x: number;
  z: number;
  yawRad?: number;
  /** Center-to-center distance between left & right rock piers (meters). */
  spanWidth: number;
  /** Clear headroom height under the arch keystone (meters, scaled vs 1.82m hero). */
  clearHeight: number;
  thickness: number;
  rockHex: number;
  darkRockHex: number;
  topAccentHex: number; // moss or alpine snow
  seed: number;
  isSnowy?: boolean;
}

/**
 * Builds a stratified, naturally arched rock bridge/gateway grounded individually on each pier
 * to exact TerrainEngine heights. Zero giant spheres, zero flat untextured rectangular lintel slabs.
 */
export function buildNaturalStoneArchGroup(opts: NaturalStoneArchOptions): {
  group: THREE.Group;
  crestWorldY: number;
} {
  const {
    x,
    z,
    yawRad = 0,
    spanWidth,
    clearHeight,
    thickness,
    rockHex,
    darkRockHex,
    topAccentHex,
    seed,
    isSnowy = false,
  } = opts;

  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = yawRad;

  const rng = makeRng(seed);
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const localToWorld = (lx: number, lz: number): [number, number] => [
    x + lx * cosY + lz * sinY,
    z - lx * sinY + lz * cosY,
  ];

  const mainMat = createTexturedStoneMaterial(rockHex, 0.9, 0.04, 0.22, true);
  const darkMat = createTexturedStoneMaterial(darkRockHex, 0.93, 0.04, 0.2, true);
  const accentMat = createTexturedStoneMaterial(topAccentHex, isSnowy ? 0.8 : 0.92, 0.02, 0.14, true);

  const halfSpan = spanWidth * 0.5;
  const centerGroundY = TerrainEngine.getHeight(x, z);
  const crownInnerY = centerGroundY + clearHeight;
  const springY = crownInnerY - clearHeight * 0.34; // Where curved vault springs from piers

  // 1. Stratified angular stone piers (each grounded deep into its actual hillside elevation)
  for (const side of [-1, 1]) {
    const pierX = side * halfSpan;
    const [wx, wz] = localToWorld(pierX, 0);
    const pierGroundY = TerrainEngine.getHeight(wx, wz);
    const baseBottomY = pierGroundY - 0.95; // Embedded cleanly into hillside slope
    const pierTopY = springY + 0.35;
    const totalPierH = Math.max(2.6, pierTopY - baseBottomY);

    // Build 4 stacked offset angular strata blocks tapering gently upward
    const strataCount = 4;
    for (let st = 0; st < strataCount; st++) {
      const frac = st / strataCount;
      const layerH = (totalPierH / strataCount) * 1.24;
      const yPos = baseBottomY + frac * totalPierH;
      const taper = 1.18 - frac * 0.26;
      const wLayer = thickness * taper * (0.94 + rng() * 0.14);
      const dLayer = thickness * (0.98 + rng() * 0.16) * (1.08 - frac * 0.14);
      const mesh = new THREE.Mesh(
        getSculptedRockGeometry((st + (side > 0 ? 1 : 0)) % 4),
        st === 0 ? darkMat : mainMat
      );
      mesh.position.set(
        pierX + side * (0.28 - frac * 0.35) + (rng() - 0.5) * 0.18,
        yPos,
        (rng() - 0.5) * 0.22
      );
      mesh.scale.set(wLayer, layerH, dLayer);
      mesh.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, side * (0.06 - frac * 0.12));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    // Flanking buttress talus boulders grounded at pier foot
    for (let b = 0; b < 3; b++) {
      const bx = pierX + side * (thickness * 0.52 + b * 0.55) + (rng() - 0.5) * 0.4;
      const bz = (b === 0 ? 0.95 : b === 1 ? -0.95 : 0.2) * (thickness * 0.42);
      const [bwx, bwz] = localToWorld(bx, bz);
      const by = TerrainEngine.getHeight(bwx, bwz) - 0.18;
      const boulder = new THREE.Mesh(getSculptedRockGeometry((b + 2) % 4), b === 0 ? darkMat : mainMat);
      const bs = 1.05 + (2 - b) * 0.32 + rng() * 0.25;
      boulder.position.set(bx, by, bz);
      boulder.scale.set(bs * 1.18, bs * (0.72 + rng() * 0.22), bs * 0.95);
      boulder.rotation.set((rng() - 0.5) * 0.15, rng() * Math.PI * 2, (rng() - 0.5) * 0.15);
      boulder.castShadow = true;
      boulder.receiveShadow = true;
      group.add(boulder);
    }
  }

  // 2. Curved natural vaulted rock arch span (7 sculpted voussoir/strata segments following a parabolic arch)
  const archSegments = 7;
  const archRise = crownInnerY - springY;
  let crestTopY = crownInnerY + 1.2;

  for (let i = 0; i < archSegments; i++) {
    const u = -1 + (2 * i) / (archSegments - 1); // -1 .. +1
    const segX = u * (halfSpan * 0.96);
    const curveY = springY + archRise * (1 - u * u);
    const slopeAngle = Math.atan2(-2 * archRise * u, halfSpan * 0.96);

    // Center keystone is slightly sleeker while haunches thicken gracefully into piers
    const segThicknessY = (1.12 + u * u * 0.48) * (0.92 + rng() * 0.14);
    const segWidthX = (spanWidth / (archSegments - 1)) * 1.48;
    const segDepthZ = thickness * (0.86 + Math.abs(u) * 0.14) * (0.94 + rng() * 0.12);

    const block = new THREE.Mesh(getSculptedRockGeometry((i + 1) % 4), i % 3 === 0 ? darkMat : mainMat);
    block.position.set(segX, curveY - 0.08, (rng() - 0.5) * 0.16);
    block.scale.set(segWidthX, segThicknessY, segDepthZ);
    block.rotation.set((rng() - 0.5) * 0.06, (rng() - 0.5) * 0.28, slopeAngle * 0.72);
    block.castShadow = true;
    block.receiveShadow = true;
    group.add(block);

    const topSurfaceY = curveY + segThicknessY * 0.78;
    if (Math.abs(u) < 0.2) {
      crestTopY = Math.max(crestTopY, topSurfaceY);
    }

    // Layered moss or wind-drifted snow mantle resting organically along the arch crest
    if (i >= 1 && i <= archSegments - 2) {
      const cap = new THREE.Mesh(getSculptedRockGeometry(1), accentMat);
      cap.position.set(segX, topSurfaceY - 0.1, (rng() - 0.5) * 0.14);
      cap.scale.set(segWidthX * 0.88, isSnowy ? 0.34 : 0.28, segDepthZ * 0.82);
      cap.rotation.set(0, rng() * 0.4, slopeAngle * 0.58);
      cap.castShadow = false;
      cap.receiveShadow = true;
      group.add(cap);
    }
  }

  return { group, crestWorldY: crestTopY };
}

export interface WaterfallCliffOptions {
  x: number;
  z: number;
  baseY: number;
  topY: number;
  width: number;
  yawRad?: number;
  rockHex: number;
  wetRockHex: number;
  mossHex: number;
  waterColorHex: number;
  waterEmissiveHex: number;
  foamColorHex: number;
  ribbonName: string;
  foamName: string;
  seed: number;
}

/**
 * Builds a multi-tiered angular cliffside waterfall with wet dark basalt base boulders,
 * mossy overhangs, and layered translucent cascading water ribbons (zero giant spheres).
 */
export function buildWaterfallCliffGroup(opts: WaterfallCliffOptions): {
  group: THREE.Group;
  ribbon: THREE.Mesh;
  foam: THREE.Mesh;
} {
  const {
    x,
    z,
    baseY,
    topY,
    width,
    yawRad = 0,
    rockHex,
    wetRockHex,
    mossHex,
    waterColorHex,
    waterEmissiveHex,
    foamColorHex,
    ribbonName,
    foamName,
    seed,
  } = opts;

  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = yawRad;

  const rng = makeRng(seed);
  const fallH = Math.max(4.5, topY - baseY);
  const cliffMat = createTexturedStoneMaterial(rockHex, 0.9, 0.04, 0.22, true);
  const wetBasaltMat = createTexturedStoneMaterial(wetRockHex, 0.56, 0.08, 0.2, true);
  const mossMat = createTexturedStoneMaterial(mossHex, 0.92, 0.02, 0.12, true);

  // 1. Stepped angular cliff wall backing (3 vertical tiers x 3 horizontal rock buttresses)
  const tiers = 3;
  for (let t = 0; t < tiers; t++) {
    const ty = baseY - 0.6 + (t / tiers) * fallH;
    const tierH = (fallH / tiers) * 1.38;
    const backOffset = -1.75 - t * 0.35;

    for (const side of [-1, 0, 1]) {
      const rock = new THREE.Mesh(
        getSculptedRockGeometry((t + Math.abs(side) + 1) % 4),
        t === 0 ? wetBasaltMat : cliffMat
      );
      const sx = width * (side === 0 ? 1.15 : 0.92) * (0.9 + rng() * 0.2);
      const sz = width * (side === 0 ? 0.72 : 0.65) * (0.9 + rng() * 0.18);
      rock.position.set(
        side * width * 0.72 + (rng() - 0.5) * 0.35,
        ty,
        backOffset + (side === 0 ? -0.35 : 0.25)
      );
      rock.scale.set(sx, tierH, sz);
      rock.rotation.set((rng() - 0.5) * 0.1, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      rock.castShadow = true;
      rock.receiveShadow = true;
      group.add(rock);
    }
  }

  // Mossy cliff crown overhang framing the water lip
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(getSculptedRockGeometry(1), mossMat);
    cap.position.set(side * width * 0.65, topY - 0.25, -2.1);
    cap.scale.set(width * 0.85, 0.65, width * 0.65);
    cap.rotation.y = rng() * Math.PI;
    cap.receiveShadow = true;
    group.add(cap);
  }

  // 2. Wet dark splash boulders framing the plunge pool shoreline
  const poolRocks: ReadonlyArray<[number, number, number, number]> = [
    [-width * 0.68, 0.72, 1.55, 1.05],
    [width * 0.66, 0.82, 1.72, 1.15],
    [-width * 0.98, 0.18, 1.22, 0.85],
    [width * 0.96, 0.22, 1.28, 0.88],
  ];
  for (let i = 0; i < poolRocks.length; i++) {
    const [rx, rz, rs, ryScale] = poolRocks[i];
    const b = new THREE.Mesh(getSculptedRockGeometry(i % 4), wetBasaltMat);
    b.position.set(rx, baseY - 0.32, rz);
    b.scale.set(rs * 1.15, rs * ryScale, rs);
    b.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
    b.castShadow = true;
    b.receiveShadow = true;
    group.add(b);

    if (i < 2) {
      const mCap = new THREE.Mesh(getSculptedRockGeometry(1), mossMat);
      mCap.position.set(rx, baseY + rs * ryScale * 0.68 - 0.28, rz);
      mCap.scale.set(rs * 0.78, 0.28, rs * 0.72);
      mCap.rotation.y = rng() * Math.PI;
      mCap.receiveShadow = true;
      group.add(mCap);
    }
  }

  // 3. Multi-layered cascading waterfall sheet (curved outward slightly from cliff crest to plunge pool)
  const fallMat = new THREE.MeshStandardMaterial({
    color: waterColorHex,
    emissive: waterEmissiveHex,
    emissiveIntensity: 0.66,
    transparent: true,
    opacity: 0.82,
    roughness: 0.14,
    metalness: 0.08,
  });
  const ribbonGeo = new THREE.PlaneGeometry(width * 0.86, fallH, 6, 12);
  const rPos = ribbonGeo.getAttribute('position');
  for (let i = 0; i < rPos.count; i++) {
    const py = rPos.getY(i);
    const px = rPos.getX(i);
    const t = 0.5 - py / fallH; // 0 at top crest -> 1 at bottom plunge
    // Parabolic free-fall arc + subtle organic curtain ripple
    const arcZ = Math.sin(t * Math.PI * 0.5) * 1.15 + Math.sin(px * 3.1 + t * 5.0) * 0.08;
    rPos.setZ(i, arcZ);
  }
  ribbonGeo.computeVertexNormals();

  const ribbon = new THREE.Mesh(ribbonGeo, fallMat);
  ribbon.name = ribbonName;
  ribbon.position.set(0, baseY + fallH * 0.5, -1.15);
  ribbon.castShadow = false;
  ribbon.receiveShadow = false;
  group.add(ribbon);

  // Secondary misty veil sheet slightly behind the main curtain for depth
  const veilMat = new THREE.MeshStandardMaterial({
    color: foamColorHex,
    emissive: waterEmissiveHex,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.36,
    roughness: 0.22,
    depthWrite: false,
  });
  const veil = new THREE.Mesh(ribbonGeo, veilMat);
  veil.position.set(0, baseY + fallH * 0.48, -0.96);
  veil.scale.set(1.12, 0.98, 1.04);
  veil.castShadow = false;
  group.add(veil);

  // Plunge pool foam ring
  const foamGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
  const foam = new THREE.Mesh(
    foamGeo,
    new THREE.MeshBasicMaterial({
      color: foamColorHex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  foam.name = foamName;
  foam.position.set(0, baseY + 0.07, 0.38);
  foam.scale.set(width * 1.48, 0.1, width * 1.32);
  group.add(foam);

  return { group, ribbon, foam };
}

// ============================================================================
// 4. REALISTIC SUBDIVIDED WATER MESH & SHORELINE-AWARE SHADER MATERIAL
// ============================================================================

export interface WaterShaderUniforms {
  uTime: { value: number };
  uWind: { value: number };
  uSkyColor: { value: THREE.Color };
  uShallowColor: { value: THREE.Color };
  uDeepColor: { value: THREE.Color };
}

/**
 * Builds a world-locked subdivided water plane with exact per-vertex water depth (`aWaterDepth`)
 * sampled from TerrainEngine.getHeight(wx, wz). Rebuilt cleanly alongside terrain chunks.
 */
export function buildWaterSurfaceGeometry(
  centerX: number,
  centerZ: number,
  radiusMeters: number = 112,
  segments: number = 44
): THREE.BufferGeometry {
  const snapX = Math.floor(centerX / 8) * 8;
  const snapZ = Math.floor(centerZ / 8) * 8;
  const span = radiusMeters * 2;
  const segs = Math.max(12, Math.min(64, Math.floor(segments)));
  const grid = segs + 1;
  const vertCount = grid * grid;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const depths = new Float32Array(vertCount);

  const startX = snapX - radiusMeters;
  const startZ = snapZ - radiusMeters;
  const step = span / segs;

  for (let rz = 0; rz < grid; rz++) {
    const wz = startZ + rz * step;
    for (let cx = 0; cx < grid; cx++) {
      const wx = startX + cx * step;
      const vIdx = rz * grid + cx;
      const i3 = vIdx * 3;
      const i2 = vIdx * 2;

      positions[i3] = wx;
      positions[i3 + 1] = 0;
      positions[i3 + 2] = wz;

      normals[i3] = 0;
      normals[i3 + 1] = 1;
      normals[i3 + 2] = 0;

      // World-locked UVs so normal-map ripples never jump when the water grid re-centers
      uvs[i2] = wx * 0.11;
      uvs[i2 + 1] = wz * 0.11;

      const groundH = TerrainEngine.getHeight(wx, wz);
      // Positive = submerged water depth; negative = dry ground above water level
      depths[vIdx] = Math.max(-2.5, Math.min(8.0, TerrainEngine.WATER_LEVEL - groundH));
    }
  }

  const indices: number[] = [];
  for (let rz = 0; rz < segs; rz++) {
    for (let cx = 0; cx < segs; cx++) {
      const a = rz * grid + cx;
      const b = (rz + 1) * grid + cx;
      const c = (rz + 1) * grid + cx + 1;
      const d = rz * grid + cx + 1;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aWaterDepth', new THREE.BufferAttribute(depths, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Creates a lightweight, Android-WebView-safe realistic water MeshStandardMaterial
 * enhanced via onBeforeCompile with:
 * - Shore-damped gentle vertex wave ripples
 * - Depth-based shallow turquoise clarity -> deep teal absorption
 * - Animated shoreline foam crest where water meets sand/riverbanks
 * - Grazing-angle Fresnel sky reflection & crisp solar wave shimmer
 * - Soft shoreline alpha feathering (eliminates harsh polygonal water-ground seams)
 */
export function createRealisticWaterMaterial(normalMap: THREE.Texture): {
  material: THREE.MeshStandardMaterial;
  uniforms: WaterShaderUniforms;
} {
  const uniforms: WaterShaderUniforms = {
    uTime: { value: 0 },
    uWind: { value: 0.35 },
    uSkyColor: { value: new THREE.Color(0x88c8f5) },
    uShallowColor: { value: new THREE.Color(0x3ab6b2) },
    uDeepColor: { value: new THREE.Color(0x134a66) },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0x227694,
    emissive: 0x061c28,
    emissiveIntensity: 0.28,
    normalMap,
    normalScale: new THREE.Vector2(0.46, 0.46),
    roughness: 0.14,
    metalness: 0.24,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.uniforms.uSkyColor = uniforms.uSkyColor;
    shader.uniforms.uShallowColor = uniforms.uShallowColor;
    shader.uniforms.uDeepColor = uniforms.uDeepColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aWaterDepth;
        uniform float uTime;
        uniform float uWind;
        varying float vWaterDepth;
        varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vWaterDepth = aWaterDepth;
        float shoreDamp = smoothstep(0.0, 0.48, aWaterDepth);
        float wAmp = (0.032 + uWind * 0.022) * shoreDamp;
        float w1 = sin(position.x * 0.48 + uTime * 1.65 + position.z * 0.28);
        float w2 = cos(position.z * 0.62 - uTime * 1.32 + position.x * 0.22);
        transformed.y += (w1 * 0.62 + w2 * 0.38) * wAmp;
        vec4 wpTemp = modelMatrix * vec4(transformed, 1.0);
        vWaterWorldPos = wpTemp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWind;
        uniform vec3 uSkyColor;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        varying float vWaterDepth;
        varying vec3 vWaterWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float depthT = clamp(vWaterDepth / 2.2, 0.0, 1.0);
        vec3 depthTint = mix(uShallowColor, uDeepColor, smoothstep(0.04, 0.92, depthT));

        // Dual animated ripple bands for subtle aquatic light caustics & surface motion
        float ripA = sin(vWaterWorldPos.x * 1.35 + vWaterWorldPos.z * 0.95 + uTime * 1.9);
        float ripB = cos(vWaterWorldPos.x * 1.05 - vWaterWorldPos.z * 1.45 - uTime * 1.45);
        float ripplePattern = (ripA * 0.5 + ripB * 0.5);
        depthTint += vec3(0.03, 0.06, 0.065) * ripplePattern * (1.0 - depthT * 0.55);

        // Animated shoreline foam lace along sandbars & riverbanks
        float foamNoise = sin(vWaterWorldPos.x * 2.1 - vWaterWorldPos.z * 1.7 + uTime * 2.2) * 0.075
                        + cos(vWaterWorldPos.x * 3.4 + vWaterWorldPos.z * 2.9 - uTime * 1.6) * 0.045;
        float foamBand = (1.0 - smoothstep(0.02, 0.34, vWaterDepth + foamNoise))
                       * smoothstep(-0.08, 0.05, vWaterDepth + foamNoise);
        float foamCrest = smoothstep(0.32, 0.78, foamBand * (0.72 + 0.35 * sin(vWaterWorldPos.x * 1.8 + uTime * 2.4)));

        // Grazing-angle Fresnel sky reflection
        vec3 waterViewDir = normalize(cameraPosition - vWaterWorldPos);
        float fresnel = pow(1.0 - clamp(waterViewDir.y, 0.0, 1.0), 3.0);
        vec3 waterFinal = mix(depthTint, uSkyColor * 0.94, fresnel * 0.44);
        waterFinal = mix(waterFinal, vec3(0.90, 0.96, 0.98), foamCrest * 0.72);

        diffuseColor.rgb = waterFinal;
        float shoreFeather = smoothstep(-0.06, 0.15, vWaterDepth);
        float depthOpacity = mix(0.46, 0.90, smoothstep(0.0, 1.45, vWaterDepth));
        diffuseColor.a = clamp(max(depthOpacity, foamCrest * 0.85) * shoreFeather, 0.0, 0.94);`
      );
  };

  material.customProgramCacheKey = () => 'everworld_realistic_water_v1';
  return { material, uniforms };
}
