#!/usr/bin/env node
/**
 * Packs optimized, self-contained game-ready GLB human characters, modular hairstyles,
 * variation textures, and unified 65-bone UAL1+UAL2 humanoid animation library from
 * assets_library/characters/ into public/assets/models/characters/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'assets_library', 'characters');
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'models', 'characters');
const TEX_OUT_DIR = path.join(OUT_DIR, 'textures');
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'everworld-charpack-'));

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TEX_OUT_DIR, { recursive: true });

const COMPONENT_SIZES = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4, // FLOAT
};
const TYPE_COUNTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

function pad4(buf) {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

function writeGlb(gltfJson, binBuffer, outPath) {
  const jsonBuf = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  const jsonChunk = jsonPad
    ? Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)])
    : jsonBuf;
  const binChunk = pad4(binBuffer);
  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;

  const header = Buffer.alloc(12);
  header.write('glTF', 0, 4, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonChunk.length, 0);
  jsonHdr.writeUInt32LE(0x4e4f534a, 4); // JSON

  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binChunk.length, 0);
  binHdr.writeUInt32LE(0x004e4942, 4); // BIN

  const glb = Buffer.concat([header, jsonHdr, jsonChunk, binHdr, binChunk]);
  fs.writeFileSync(outPath, glb);
  return glb.length;
}

function loadGltfOrGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  if (filePath.endsWith('.glb')) {
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    const binStart = 20 + jsonLen;
    let bin = Buffer.alloc(0);
    if (binStart + 8 <= buf.length) {
      const binLen = buf.readUInt32LE(binStart);
      bin = buf.subarray(binStart + 8, binStart + 8 + binLen);
    }
    return { json, bin, baseDir: path.dirname(filePath) };
  }
  const json = JSON.parse(buf.toString('utf8'));
  const binUri = json.buffers?.[0]?.uri;
  const bin = binUri ? fs.readFileSync(path.join(path.dirname(filePath), binUri)) : Buffer.alloc(0);
  return { json, bin, baseDir: path.dirname(filePath) };
}

function readAccessorSlice(src, accIdx) {
  const acc = src.json.accessors[accIdx];
  const bv = src.json.bufferViews[acc.bufferView];
  const compSize = COMPONENT_SIZES[acc.componentType];
  const numComp = TYPE_COUNTS[acc.type];
  const elemSize = compSize * numComp;
  const stride = bv.byteStride || elemSize;
  const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);

  // Always pack tightly (no stride) into a fresh Buffer
  const out = Buffer.alloc(acc.count * elemSize);
  for (let i = 0; i < acc.count; i++) {
    src.bin.copy(out, i * elemSize, baseOffset + i * stride, baseOffset + i * stride + elemSize);
  }
  return { acc, buf: out, elemSize, compSize, numComp };
}

function readAccessorFloats(src, accIdx) {
  const { acc, buf, numComp } = readAccessorSlice(src, accIdx);
  const floats = new Float32Array(acc.count * numComp);
  for (let i = 0; i < floats.length; i++) {
    floats[i] = buf.readFloatLE(i * 4);
  }
  return floats;
}

function readIndicesArray(src, accIdx) {
  const { acc, buf } = readAccessorSlice(src, accIdx);
  const out = new Uint32Array(acc.count);
  if (acc.componentType === 5123) {
    for (let i = 0; i < acc.count; i++) out[i] = buf.readUInt16LE(i * 2);
  } else if (acc.componentType === 5125) {
    for (let i = 0; i < acc.count; i++) out[i] = buf.readUInt32LE(i * 4);
  } else {
    for (let i = 0; i < acc.count; i++) out[i] = buf.readUInt8(i);
  }
  return out;
}

const resizedTexCache = new Map();
function resizeTextureToBuffer(absPath, size = 512, format = 'jpeg', quality = 86) {
  const key = `${absPath}|${size}|${format}|${quality}`;
  if (resizedTexCache.has(key)) return resizedTexCache.get(key);
  const ext = format === 'png' ? 'png' : 'jpg';
  const tmpOut = path.join(TMP_DIR, `${resizedTexCache.size}_${path.basename(absPath, path.extname(absPath))}.${ext}`);
  const args = [absPath, '-resize', `${size}x${size}!`, '-strip'];
  if (format === 'jpeg') {
    args.push('-quality', String(quality));
  } else {
    args.push('-define', 'png:compression-level=9');
  }
  args.push(tmpOut);
  execFileSync('convert', args);
  const data = fs.readFileSync(tmpOut);
  const res = { data, mimeType: format === 'png' ? 'image/png' : 'image/jpeg' };
  resizedTexCache.set(key, res);
  return res;
}

class GlbBuilder {
  constructor() {
    this.chunks = [];
    this.byteOffset = 0;
    this.bufferViews = [];
    this.accessors = [];
    this.images = [];
    this.textures = [];
    this.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    this.materials = [];
    this.meshes = [];
    this.nodes = [];
    this.skins = [];
    this.animations = [];
    this.imageCache = new Map();
  }

  addBufferView(rawBuf, target) {
    const aligned = pad4(rawBuf);
    const bv = {
      buffer: 0,
      byteOffset: this.byteOffset,
      byteLength: rawBuf.length,
    };
    if (target) bv.target = target;
    const idx = this.bufferViews.length;
    this.bufferViews.push(bv);
    this.chunks.push(aligned);
    this.byteOffset += aligned.length;
    return idx;
  }

  addAccessor(rawBuf, componentType, type, count, min, max, target) {
    const bvIdx = this.addBufferView(rawBuf, target);
    const acc = {
      bufferView: bvIdx,
      componentType,
      count,
      type,
    };
    if (min) acc.min = min;
    if (max) acc.max = max;
    const idx = this.accessors.length;
    this.accessors.push(acc);
    return idx;
  }

  copyAccessor(src, accIdx, target) {
    const { acc, buf } = readAccessorSlice(src, accIdx);
    return this.addAccessor(buf, acc.componentType, acc.type, acc.count, acc.min, acc.max, target);
  }

  addImageTexture(absPath, size = 512, format = 'jpeg', quality = 86) {
    const cacheKey = `${absPath}|${size}|${format}|${quality}`;
    if (this.imageCache.has(cacheKey)) return this.imageCache.get(cacheKey);
    const { data, mimeType } = resizeTextureToBuffer(absPath, size, format, quality);
    const bvIdx = this.addBufferView(data);
    const imgIdx = this.images.length;
    this.images.push({ bufferView: bvIdx, mimeType });
    const texIdx = this.textures.length;
    this.textures.push({ sampler: 0, source: imgIdx });
    this.imageCache.set(cacheKey, texIdx);
    return texIdx;
  }

  copyMaterial(src, matIdx, opts = {}) {
    const m = src.json.materials[matIdx];
    const out = {
      name: opts.nameOverride || m.name || `Mat_${this.materials.length}`,
      pbrMetallicRoughness: {
        baseColorFactor: m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1],
        metallicFactor: m.pbrMetallicRoughness?.metallicFactor ?? 0.0,
        roughnessFactor: m.pbrMetallicRoughness?.roughnessFactor ?? 0.85,
      },
      doubleSided: Boolean(m.doubleSided),
    };

    const baseTexIdx = m.pbrMetallicRoughness?.baseColorTexture?.index;
    if (baseTexIdx !== undefined) {
      const img = src.json.images[src.json.textures[baseTexIdx].source];
      if (img?.uri) {
        const abs = path.join(src.baseDir, img.uri);
        const texSize = opts.baseSize ?? 512;
        out.pbrMetallicRoughness.baseColorTexture = {
          index: this.addImageTexture(abs, texSize, 'jpeg', 86),
        };
      }
    }

    // Include compact 256px normal map for cloth/skin surface detail without blowing VRAM
    if (!opts.skipNormal && m.normalTexture?.index !== undefined) {
      const img = src.json.images[src.json.textures[m.normalTexture.index].source];
      if (img?.uri) {
        const abs = path.join(src.baseDir, img.uri);
        out.normalTexture = {
          index: this.addImageTexture(abs, opts.normalSize ?? 256, 'jpeg', 82),
          scale: m.normalTexture.scale ?? 0.85,
        };
      }
    }

    // Clamp roughness/metalness cleanly for realistic skin/cloth PBR
    const lowerName = out.name.toLowerCase();
    if (lowerName.includes('eye')) {
      out.pbrMetallicRoughness.metallicFactor = 0.0;
      out.pbrMetallicRoughness.roughnessFactor = 0.25;
    } else if (lowerName.includes('hair')) {
      out.pbrMetallicRoughness.metallicFactor = 0.0;
      out.pbrMetallicRoughness.roughnessFactor = 0.78;
    } else if (lowerName.includes('superhero') || lowerName.includes('regular')) {
      out.pbrMetallicRoughness.metallicFactor = 0.0;
      out.pbrMetallicRoughness.roughnessFactor = 0.68;
    } else {
      out.pbrMetallicRoughness.metallicFactor = Math.min(0.18, out.pbrMetallicRoughness.metallicFactor);
      out.pbrMetallicRoughness.roughnessFactor = Math.max(0.62, out.pbrMetallicRoughness.roughnessFactor);
    }

    const idx = this.materials.length;
    this.materials.push(out);
    return idx;
  }

  build(sceneRoots, outPath) {
    const bin = Buffer.concat(this.chunks);
    const json = {
      asset: { version: '2.0', generator: 'EVERWORLD Character GLB Packer' },
      scene: 0,
      scenes: [{ name: 'Scene', nodes: sceneRoots }],
      nodes: this.nodes,
      meshes: this.meshes.length ? this.meshes : undefined,
      skins: this.skins.length ? this.skins : undefined,
      materials: this.materials.length ? this.materials : undefined,
      textures: this.textures.length ? this.textures : undefined,
      images: this.images.length ? this.images : undefined,
      samplers: this.textures.length ? this.samplers : undefined,
      animations: this.animations.length ? this.animations : undefined,
      accessors: this.accessors,
      bufferViews: this.bufferViews,
      buffers: [{ byteLength: bin.length }],
    };
    return writeGlb(json, bin, outPath);
  }
}

function getWorldMatrix(gltf, nodeIdx) {
  const parentMap = new Map();
  gltf.nodes.forEach((n, idx) => (n.children || []).forEach((c) => parentMap.set(c, idx)));
  const chain = [];
  let cur = nodeIdx;
  while (cur !== undefined) {
    chain.unshift(cur);
    cur = parentMap.get(cur);
  }
  const mat = new THREE.Matrix4();
  for (const idx of chain) {
    const n = gltf.nodes[idx];
    const m = new THREE.Matrix4();
    if (n.matrix) m.fromArray(n.matrix);
    else {
      const t = n.translation ? new THREE.Vector3(...n.translation) : new THREE.Vector3();
      const q = n.rotation ? new THREE.Quaternion(...n.rotation) : new THREE.Quaternion();
      const s = n.scale ? new THREE.Vector3(...n.scale) : new THREE.Vector3(1, 1, 1);
      m.compose(t, q, s);
    }
    mat.multiply(m);
  }
  return mat;
}

/**
 * Copies a mesh primitive from src into builder, optionally culling triangles whose centroid
 * falls inside a covered region (preventing underlying skin from poking through clothes).
 */
function copyPrimitiveWithCull(builder, src, prim, matIdx, shouldKeepTriangle) {
  const posFloats = readAccessorFloats(src, prim.attributes.POSITION);
  const oldIndices = readIndicesArray(src, prim.indices);

  let keptIndices;
  if (!shouldKeepTriangle) {
    keptIndices = oldIndices;
  } else {
    const kept = [];
    for (let i = 0; i < oldIndices.length; i += 3) {
      const a = oldIndices[i];
      const b = oldIndices[i + 1];
      const c = oldIndices[i + 2];
      const cx = (posFloats[a * 3] + posFloats[b * 3] + posFloats[c * 3]) / 3;
      const cy = (posFloats[a * 3 + 1] + posFloats[b * 3 + 1] + posFloats[c * 3 + 1]) / 3;
      const cz = (posFloats[a * 3 + 2] + posFloats[b * 3 + 2] + posFloats[c * 3 + 2]) / 3;
      if (shouldKeepTriangle(cx, cy, cz)) {
        kept.push(a, b, c);
      }
    }
    keptIndices = new Uint32Array(kept);
  }

  // Re-index to keep only referenced vertices (shrinks GLB size dramatically!)
  const remap = new Int32Array(posFloats.length / 3).fill(-1);
  const usedVerts = [];
  const newIndices = new Uint32Array(keptIndices.length);
  for (let i = 0; i < keptIndices.length; i++) {
    const oldV = keptIndices[i];
    let nv = remap[oldV];
    if (nv === -1) {
      nv = usedVerts.length;
      remap[oldV] = nv;
      usedVerts.push(oldV);
    }
    newIndices[i] = nv;
  }

  const outAttrs = {};
  for (const [attrName, accIdx] of Object.entries(prim.attributes)) {
    const { acc, buf, elemSize } = readAccessorSlice(src, accIdx);
    const outBuf = Buffer.alloc(usedVerts.length * elemSize);
    for (let i = 0; i < usedVerts.length; i++) {
      const oldV = usedVerts[i];
      buf.copy(outBuf, i * elemSize, oldV * elemSize, oldV * elemSize + elemSize);
    }
    let min;
    let max;
    if (attrName === 'POSITION' && usedVerts.length > 0) {
      min = [Infinity, Infinity, Infinity];
      max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < usedVerts.length; i++) {
        const x = outBuf.readFloatLE(i * 12);
        const y = outBuf.readFloatLE(i * 12 + 4);
        const z = outBuf.readFloatLE(i * 12 + 8);
        if (x < min[0]) min[0] = x;
        if (y < min[1]) min[1] = y;
        if (z < min[2]) min[2] = z;
        if (x > max[0]) max[0] = x;
        if (y > max[1]) max[1] = y;
        if (z > max[2]) max[2] = z;
      }
    }
    outAttrs[attrName] = builder.addAccessor(
      outBuf,
      acc.componentType,
      acc.type,
      usedVerts.length,
      min,
      max,
      34962
    );
  }

  // Write compact indices (Uint16 if < 65535 verts)
  let idxBuf;
  let idxCompType;
  if (usedVerts.length < 65535) {
    idxCompType = 5123;
    idxBuf = Buffer.alloc(newIndices.length * 2);
    for (let i = 0; i < newIndices.length; i++) idxBuf.writeUInt16LE(newIndices[i], i * 2);
  } else {
    idxCompType = 5125;
    idxBuf = Buffer.alloc(newIndices.length * 4);
    for (let i = 0; i < newIndices.length; i++) idxBuf.writeUInt32LE(newIndices[i], i * 4);
  }
  const indicesAcc = builder.addAccessor(
    idxBuf,
    idxCompType,
    'SCALAR',
    newIndices.length,
    undefined,
    undefined,
    34963
  );

  return {
    attributes: outAttrs,
    indices: indicesAcc,
    material: matIdx,
    mode: prim.mode ?? 4,
  };
}

/**
 * Merges a base human body (head, face, eyes, eyebrows, exposed hands) + a clothing outfit
 * onto ONE unified 65-bone skeleton, with separate skin inverseBindMatrices so deformation is exact.
 */
function packClothedHuman(cfg) {
  const baseSrc = loadGltfOrGlb(path.join(SRC_DIR, cfg.baseFile));
  const outfitSrc = loadGltfOrGlb(path.join(SRC_DIR, cfg.outfitFile));
  const builder = new GlbBuilder();

  // 1. Copy the 65-bone skeleton tree from baseSrc
  const baseSkin = baseSrc.json.skins[0];
  const baseJointSet = new Set(baseSkin.joints);
  const oldToNewBone = new Map();
  const boneNameToNewIdx = new Map();

  // Find root bone (joint whose parent is not in baseJointSet)
  const parentOf = new Map();
  baseSrc.json.nodes.forEach((n, idx) => (n.children || []).forEach((c) => parentOf.set(c, idx)));
  let rootBoneOld = baseSkin.joints.find((j) => !baseJointSet.has(parentOf.get(j)));
  if (rootBoneOld === undefined) rootBoneOld = baseSkin.joints[0];

  function cloneBoneTree(oldIdx) {
    const n = baseSrc.json.nodes[oldIdx];
    const newIdx = builder.nodes.length;
    const nodeObj = { name: n.name };
    if (n.translation) nodeObj.translation = n.translation;
    if (n.rotation) nodeObj.rotation = n.rotation;
    if (n.scale) nodeObj.scale = n.scale;
    builder.nodes.push(nodeObj);
    oldToNewBone.set(oldIdx, newIdx);
    if (n.name) boneNameToNewIdx.set(n.name, newIdx);

    const boneChildren = (n.children || []).filter((c) => baseJointSet.has(c));
    if (boneChildren.length > 0) {
      nodeObj.children = boneChildren.map((c) => cloneBoneTree(c));
    }
    return newIdx;
  }

  const rootBoneNew = cloneBoneTree(rootBoneOld);

  // Skin 0: Base Body inverseBindMatrices mapped to unified 65 bones
  const baseJointsNew = baseSkin.joints.map((j) => oldToNewBone.get(j));
  const baseIbmAcc = builder.copyAccessor(baseSrc, baseSkin.inverseBindMatrices);
  const baseSkinIdx = builder.skins.length;
  builder.skins.push({
    name: 'Skin_BaseBody',
    joints: baseJointsNew,
    inverseBindMatrices: baseIbmAcc,
    skeleton: rootBoneNew,
  });

  // Skin 1: Outfit inverseBindMatrices mapped by exact bone name to the SAME 65 bones!
  const outfitSkin = outfitSrc.json.skins[0];
  const outfitJointsNew = outfitSkin.joints.map((j) => {
    const bName = outfitSrc.json.nodes[j].name;
    const mapped = boneNameToNewIdx.get(bName);
    if (mapped === undefined) throw new Error(`Missing bone ${bName} in ${cfg.outName}`);
    return mapped;
  });
  const outfitIbmAcc = builder.copyAccessor(outfitSrc, outfitSkin.inverseBindMatrices);
  const outfitSkinIdx = builder.skins.length;
  builder.skins.push({
    name: 'Skin_Outfit',
    joints: outfitJointsNew,
    inverseBindMatrices: outfitIbmAcc,
    skeleton: rootBoneNew,
  });

  // 2. Copy Materials cleanly with distinct semantic names for runtime tinting/swapping
  const baseMatMap = new Map();
  baseSrc.json.materials.forEach((m, idx) => {
    const lname = (m.name || '').toLowerCase();
    let nameOverride = m.name;
    if (lname.includes('superhero')) nameOverride = 'MAT_SKIN';
    else if (lname.includes('eye')) nameOverride = 'MAT_EYES';
    else if (lname.includes('hair')) nameOverride = 'MAT_EYEBROWS';
    baseMatMap.set(idx, builder.copyMaterial(baseSrc, idx, { nameOverride, baseSize: 512, normalSize: 256 }));
  });

  const outfitMatMap = new Map();
  outfitSrc.json.materials.forEach((m, idx) => {
    const lname = (m.name || '').toLowerCase();
    // Reuse MAT_SKIN for any exposed skin material on outfit arms so skin color always matches!
    if (lname.includes('regular_male') || lname.includes('regular_female')) {
      const skinIdx = [...baseMatMap.values()].find((mi) => builder.materials[mi].name === 'MAT_SKIN');
      outfitMatMap.set(idx, skinIdx);
    } else {
      outfitMatMap.set(
        idx,
        builder.copyMaterial(outfitSrc, idx, { nameOverride: 'MAT_OUTFIT', baseSize: 512, normalSize: 256 })
      );
    }
  });

  const childNodes = [rootBoneNew];

  // 3. Copy Base Human Head, Face, Eyes, Eyebrows & Exposed Limbs (with covered body triangles culled!)
  baseSrc.json.nodes.forEach((n) => {
    if (n.mesh === undefined) return;
    const srcMesh = baseSrc.json.meshes[n.mesh];
    const isFullBody = srcMesh.primitives.some((p) => {
      const mName = (baseSrc.json.materials[p.material]?.name || '').toLowerCase();
      return mName.includes('superhero');
    });
    const outPrims = srcMesh.primitives
      .map((p) =>
        copyPrimitiveWithCull(
          builder,
          baseSrc,
          p,
          baseMatMap.get(p.material),
          isFullBody ? cfg.keepBaseBodyTri : null
        )
      )
      .filter((p) => builder.accessors[p.indices].count > 0);
    if (outPrims.length === 0) return;

    const meshIdx = builder.meshes.length;
    builder.meshes.push({ name: isFullBody ? 'Base_HeadAndSkin' : srcMesh.name, primitives: outPrims });
    const nodeIdx = builder.nodes.length;
    builder.nodes.push({
      name: isFullBody ? 'Base_HeadAndSkin' : n.name || srcMesh.name,
      mesh: meshIdx,
      skin: baseSkinIdx,
    });
    childNodes.push(nodeIdx);
  });

  // 4. Copy Outfit Skinned Meshes (preserving individual modular names like Acc_Pauldron, Head_Hood, Belts!)
  outfitSrc.json.nodes.forEach((n) => {
    if (n.mesh === undefined) return;
    const srcMesh = outfitSrc.json.meshes[n.mesh];
    const outPrims = srcMesh.primitives.map((p) =>
      copyPrimitiveWithCull(builder, outfitSrc, p, outfitMatMap.get(p.material), null)
    );
    const meshIdx = builder.meshes.length;
    builder.meshes.push({ name: n.name || srcMesh.name, primitives: outPrims });
    const nodeIdx = builder.nodes.length;
    builder.nodes.push({
      name: n.name || srcMesh.name,
      mesh: meshIdx,
      skin: outfitSkinIdx,
    });
    childNodes.push(nodeIdx);
  });

  const rootGroupIdx = builder.nodes.length;
  builder.nodes.push({ name: cfg.rootName, children: childNodes });

  const outPath = path.join(OUT_DIR, cfg.outName);
  const bytes = builder.build([rootGroupIdx], outPath);
  console.log(`Packed ${cfg.outName}: ${Math.round(bytes / 1024)} KB (${builder.meshes.length} meshes, 65 bones)`);
}

/**
 * Packs a modular hair or beard glTF into a self-contained GLB transformed into Head-bone local space!
 */
function packHairAsset(cfg) {
  const src = loadGltfOrGlb(path.join(SRC_DIR, cfg.srcFile));
  const refBody = loadGltfOrGlb(path.join(SRC_DIR, cfg.refBodyFile));
  const headIdx = refBody.json.nodes.findIndex((n) => n.name === 'Head');
  const headWorld = getWorldMatrix(refBody.json, headIdx);
  const invHeadWorld = headWorld.clone().invert();

  const builder = new GlbBuilder();
  const matIdx = builder.copyMaterial(src, 0, {
    nameOverride: 'MAT_HAIR',
    baseSize: 256,
    normalSize: 256,
    skipNormal: true,
  });

  const meshNodes = [];
  src.json.nodes.forEach((n, idx) => {
    if (n.mesh === undefined) return;
    const nodeWorld = getWorldMatrix(src.json, idx);
    // Bake (invHeadWorld * nodeWorld) directly into vertex positions & normals!
    const bakedMat = invHeadWorld.clone().multiply(nodeWorld);
    const normalMat = new THREE.Matrix3().getNormalMatrix(bakedMat);

    const srcMesh = src.json.meshes[n.mesh];
    const outPrims = srcMesh.primitives.map((p) => {
      const posFloats = readAccessorFloats(src, p.attributes.POSITION);
      const vCount = posFloats.length / 3;
      const newPos = Buffer.alloc(vCount * 12);
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      const v = new THREE.Vector3();
      for (let i = 0; i < vCount; i++) {
        v.set(posFloats[i * 3], posFloats[i * 3 + 1], posFloats[i * 3 + 2]).applyMatrix4(bakedMat);
        newPos.writeFloatLE(v.x, i * 12);
        newPos.writeFloatLE(v.y, i * 12 + 4);
        newPos.writeFloatLE(v.z, i * 12 + 8);
        if (v.x < min[0]) min[0] = v.x;
        if (v.y < min[1]) min[1] = v.y;
        if (v.z < min[2]) min[2] = v.z;
        if (v.x > max[0]) max[0] = v.x;
        if (v.y > max[1]) max[1] = v.y;
        if (v.z > max[2]) max[2] = v.z;
      }

      const attrs = {
        POSITION: builder.addAccessor(newPos, 5126, 'VEC3', vCount, min, max, 34962),
      };

      if (p.attributes.NORMAL !== undefined) {
        const normFloats = readAccessorFloats(src, p.attributes.NORMAL);
        const newNorm = Buffer.alloc(vCount * 12);
        for (let i = 0; i < vCount; i++) {
          v.set(normFloats[i * 3], normFloats[i * 3 + 1], normFloats[i * 3 + 2])
            .applyMatrix3(normalMat)
            .normalize();
          newNorm.writeFloatLE(v.x, i * 12);
          newNorm.writeFloatLE(v.y, i * 12 + 4);
          newNorm.writeFloatLE(v.z, i * 12 + 8);
        }
        attrs.NORMAL = builder.addAccessor(newNorm, 5126, 'VEC3', vCount, undefined, undefined, 34962);
      }
      if (p.attributes.TEXCOORD_0 !== undefined) {
        attrs.TEXCOORD_0 = builder.copyAccessor(src, p.attributes.TEXCOORD_0, 34962);
      }

      return {
        attributes: attrs,
        indices: builder.copyAccessor(src, p.indices, 34963),
        material: matIdx,
        mode: p.mode ?? 4,
      };
    });

    const mIdx = builder.meshes.length;
    builder.meshes.push({ name: cfg.meshName, primitives: outPrims });
    const outNode = builder.nodes.length;
    builder.nodes.push({ name: cfg.meshName, mesh: mIdx });
    meshNodes.push(outNode);
  });

  const outPath = path.join(OUT_DIR, cfg.outName);
  const bytes = builder.build(meshNodes, outPath);
  console.log(`Packed ${cfg.outName}: ${Math.round(bytes / 1024)} KB (Head-local space)`);
}

/**
 * Extracts curated real humanoid animation clips from UAL1_Standard.glb + UAL2_Standard.glb
 * into ONE lightweight animation-only GLB targeting the unified 65-bone skeleton.
 * Keeps all 65 bone rotations + pelvis translation (in-place, no limb stretching!).
 */
function packUnifiedAnimations() {
  const ual1 = loadGltfOrGlb(path.join(SRC_DIR, 'animations/UAL1_Standard.glb'));
  const ual2 = loadGltfOrGlb(path.join(SRC_DIR, 'animations/UAL2_Standard.glb'));

  const WANTED_UAL1 = [
    'Idle_Loop',
    'Idle_Talking_Loop',
    'Idle_Torch_Loop',
    'Walk_Loop',
    'Jog_Fwd_Loop',
    'Sprint_Loop',
    'Jump_Start',
    'Jump_Loop',
    'Jump_Land',
    'Crouch_Idle_Loop',
    'Crouch_Fwd_Loop',
    'Interact',
    'PickUp_Table',
    'Fixing_Kneeling',
    'Sword_Attack',
    'Sitting_Idle_Loop',
    'Dance_Loop',
  ];

  const WANTED_UAL2 = [
    'Idle_FoldArms_Loop',
    'Idle_Lantern_Loop',
    'Walk_Carry_Loop',
    'TreeChopping_Loop',
    'Farm_Harvest',
    'Farm_Watering',
    'Consume',
  ];

  const builder = new GlbBuilder();

  // Clone the 65-bone skeleton hierarchy from ual1 (NO dummy mannequin mesh!)
  const skin = ual1.json.skins[0];
  const jointSet = new Set(skin.joints);
  const parentOf = new Map();
  ual1.json.nodes.forEach((n, idx) => (n.children || []).forEach((c) => parentOf.set(c, idx)));
  const rootOld = skin.joints.find((j) => !jointSet.has(parentOf.get(j))) ?? skin.joints[0];
  const boneNameToNewIdx = new Map();

  function cloneBone(oldIdx) {
    const n = ual1.json.nodes[oldIdx];
    const newIdx = builder.nodes.length;
    const nodeObj = { name: n.name };
    if (n.translation) nodeObj.translation = n.translation;
    if (n.rotation) nodeObj.rotation = n.rotation;
    if (n.scale) nodeObj.scale = n.scale;
    builder.nodes.push(nodeObj);
    if (n.name) boneNameToNewIdx.set(n.name, newIdx);
    const children = (n.children || []).filter((c) => jointSet.has(c));
    if (children.length) nodeObj.children = children.map(cloneBone);
    return newIdx;
  }

  const rootNew = cloneBone(rootOld);

  function importClips(src, clipNames) {
    for (const clipName of clipNames) {
      const anim = (src.json.animations || []).find((a) => a.name === clipName);
      if (!anim) {
        throw new Error(`Animation clip ${clipName} not found!`);
      }
      const newSamplers = [];
      const newChannels = [];
      const samplerCache = new Map();

      for (const ch of anim.channels) {
        if (ch.target.node === undefined) continue;
        const targetNodeName = src.json.nodes[ch.target.node]?.name;
        const mappedNode = boneNameToNewIdx.get(targetNodeName);
        if (mappedNode === undefined) continue;

        const prop = ch.target.path;
        // Keep ALL bone rotations, plus pelvis translation (vertical bob/crouch/jump),
        // stripping limb translation & scale tracks so Male/Female/Child proportions never stretch!
        if (prop === 'scale') continue;
        if (prop === 'translation' && targetNodeName !== 'pelvis') continue;

        let newSamplerIdx = samplerCache.get(ch.sampler);
        if (newSamplerIdx === undefined) {
          const s = anim.samplers[ch.sampler];
          const inAcc = builder.copyAccessor(src, s.input);
          const outAcc = builder.copyAccessor(src, s.output);
          newSamplerIdx = newSamplers.length;
          newSamplers.push({
            input: inAcc,
            output: outAcc,
            interpolation: s.interpolation || 'LINEAR',
          });
          samplerCache.set(ch.sampler, newSamplerIdx);
        }

        newChannels.push({
          sampler: newSamplerIdx,
          target: { node: mappedNode, path: prop },
        });
      }

      builder.animations.push({
        name: anim.name,
        samplers: newSamplers,
        channels: newChannels,
      });
    }
  }

  importClips(ual1, WANTED_UAL1);
  importClips(ual2, WANTED_UAL2);

  const outPath = path.join(OUT_DIR, 'human_animations.glb');
  const bytes = builder.build([rootNew], outPath);
  console.log(
    `Packed human_animations.glb: ${Math.round(bytes / 1024)} KB (${builder.animations.length} clips)`
  );
}

// === EXECUTE PACKING PIPELINE ===
console.log('Packing EVERWORLD 3D Human Character GLB Library...');

// 1. Clothed Human Characters (4 gender x archetype GLBs)
packClothedHuman({
  outName: 'human_male_peasant.glb',
  rootName: 'Human_Male_Peasant',
  baseFile: 'base_characters/Superhero_Male_FullBody.gltf',
  outfitFile: 'modular_outfits/Male_Peasant.gltf',
  // Keep head/neck (y >= 1.46) AND exposed bare forearms/hands (|x| >= 0.44)
  keepBaseBodyTri: (x, y) => y >= 1.46 || Math.abs(x) >= 0.44,
});

packClothedHuman({
  outName: 'human_female_peasant.glb',
  rootName: 'Human_Female_Peasant',
  baseFile: 'base_characters/Superhero_Female_FullBody.gltf',
  outfitFile: 'modular_outfits/Female_Peasant.gltf',
  // Keep head/neck (y >= 1.42) AND hands (|x| >= 0.64)
  keepBaseBodyTri: (x, y) => y >= 1.42 || Math.abs(x) >= 0.64,
});

packClothedHuman({
  outName: 'human_male_ranger.glb',
  rootName: 'Human_Male_Ranger',
  baseFile: 'base_characters/Superhero_Male_FullBody.gltf',
  outfitFile: 'modular_outfits/Male_Ranger.gltf',
  // Ranger outfit covers torso, legs, boots, arms & hands; keep head/neck (y >= 1.47) & fingertips
  keepBaseBodyTri: (x, y) => y >= 1.47 || Math.abs(x) >= 0.72,
});

packClothedHuman({
  outName: 'human_female_ranger.glb',
  rootName: 'Human_Female_Ranger',
  baseFile: 'base_characters/Superhero_Female_FullBody.gltf',
  outfitFile: 'modular_outfits/Female_Ranger.gltf',
  // Keep head/neck (y >= 1.43) & fingertips
  keepBaseBodyTri: (x, y) => y >= 1.43 || Math.abs(x) >= 0.65,
});

// 2. Modular 3D Hairstyles & Beard (in Head-bone local space)
packHairAsset({
  outName: 'hair_parted.glb',
  meshName: 'Hair_Parted',
  srcFile: 'base_characters/Hair_SimpleParted.gltf',
  refBodyFile: 'base_characters/Superhero_Male_FullBody.gltf',
});
packHairAsset({
  outName: 'hair_buzzed.glb',
  meshName: 'Hair_Buzzed',
  srcFile: 'base_characters/Hair_Buzzed.gltf',
  refBodyFile: 'base_characters/Superhero_Male_FullBody.gltf',
});
packHairAsset({
  outName: 'hair_long.glb',
  meshName: 'Hair_Long',
  srcFile: 'base_characters/Hair_Long.gltf',
  refBodyFile: 'base_characters/Superhero_Female_FullBody.gltf',
});
packHairAsset({
  outName: 'hair_buns.glb',
  meshName: 'Hair_Buns',
  srcFile: 'base_characters/Hair_Buns.gltf',
  refBodyFile: 'base_characters/Superhero_Female_FullBody.gltf',
});
packHairAsset({
  outName: 'hair_beard.glb',
  meshName: 'Hair_Beard',
  srcFile: 'base_characters/Hair_Beard.gltf',
  refBodyFile: 'base_characters/Superhero_Male_FullBody.gltf',
});

// 3. Optimized 512x512 Variation Texture Maps
const texJobs = [
  ['modular_outfits/variations/T_Peasant_2_BaseColor.png', 'peasant_alt.jpg'],
  ['modular_outfits/variations/T_Ranger_3_BaseColor.png', 'ranger_alt.jpg'],
  ['base_characters/variations/T_Superhero_Male_Ligh.png', 'skin_male_light.jpg'],
  ['base_characters/variations/T_Superhero_Female_Light_BaseColor.png', 'skin_female_light.jpg'],
];
for (const [relSrc, outName] of texJobs) {
  const { data } = resizeTextureToBuffer(path.join(SRC_DIR, relSrc), 512, 'jpeg', 86);
  const outPath = path.join(TEX_OUT_DIR, outName);
  fs.writeFileSync(outPath, data);
  console.log(`Packed textures/${outName}: ${Math.round(data.length / 1024)} KB`);
}

// 4. Unified 24-clip Humanoid Animation Library GLB
packUnifiedAnimations();

fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log('All character GLBs packed cleanly!');
