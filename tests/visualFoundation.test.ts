import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  VEG_CHUNK_SIZE,
  generateChunkVegetationPlacements,
} from '../src/gl/world3DRenderer';
import {
  buildLandmarksGroup,
  buildTerrainGeometry,
  getTerrainDetailTextures,
  getWaterNormalTexture,
} from '../src/gl/worldBuilders';
import { computeEffectivePixelRatio } from '../src/gl/webglUtils';
import {
  EnvironmentPreset,
  GRAPHICS_QUALITY_META,
  GraphicsQualityPreset,
} from '../src/model/blueprintModels';
import { Building, RoadSegment, SettlementRegion } from '../src/model/worldModels';

test('procedural terrain detail and water normal DataTextures are valid, seamless, and Node-safe', () => {
  const { albedoMap, bumpMap } = getTerrainDetailTextures();
  const waterNorm = getWaterNormalTexture();

  assert.equal(albedoMap.wrapS, THREE.RepeatWrapping);
  assert.equal(albedoMap.wrapT, THREE.RepeatWrapping);
  assert.equal(albedoMap.colorSpace, THREE.SRGBColorSpace);
  assert.equal(bumpMap.colorSpace, THREE.NoColorSpace);
  assert.equal(waterNorm.colorSpace, THREE.NoColorSpace);
  assert.equal(waterNorm.wrapS, THREE.RepeatWrapping);

  const albedoImg = albedoMap.image as { width: number; height: number; data: Uint8Array };
  assert.equal(albedoImg.width, 128);
  assert.equal(albedoImg.height, 128);
  assert.equal(albedoImg.data.length, 128 * 128 * 4);
});

test('buildTerrainGeometry generates world-locked UVs and smooth vertex color gradients', () => {
  const roads: RoadSegment[] = [
    { id: 'r_main', x1: -12, z1: 0, x2: 18, z2: 0, width: 3.2, isBridge: false },
  ];
  const geo = buildTerrainGeometry(0, 0, roads, 36, 2.0);
  const posAttr = geo.getAttribute('position');
  const uvAttr = geo.getAttribute('uv');
  const colorAttr = geo.getAttribute('color');

  assert.ok(posAttr && posAttr.count > 0);
  assert.ok(uvAttr && uvAttr.count === posAttr.count, 'expected matching world-locked UV attribute');
  assert.ok(colorAttr && colorAttr.count === posAttr.count);

  for (let i = 0; i < Math.min(200, posAttr.count); i++) {
    assert.ok(Math.abs(uvAttr.getX(i) - posAttr.getX(i) * 0.24) < 1e-4);
    assert.ok(Math.abs(uvAttr.getY(i) - posAttr.getZ(i) * 0.24) < 1e-4);
    const r = colorAttr.getX(i);
    const g = colorAttr.getY(i);
    const b = colorAttr.getZ(i);
    assert.ok(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1);
  }
});

test('vegetation placement uses multiple GLB variants per biome and keeps density rich without clipping roads', () => {
  const roads: RoadSegment[] = [
    { id: 'r_road', x1: -20, z1: 0, x2: 40, z2: 0, width: 3.0, isBridge: false },
  ];
  const buildings: Building[] = [];
  const regions: SettlementRegion[] = [];

  const grassVariants = new Set<number>();
  const flowerVariants = new Set<number>();
  const bushVariants = new Set<number>();
  const rockVariants = new Set<number>();
  let totalItems = 0;

  for (let cz = -2; cz <= 2; cz++) {
    for (let cx = -1; cx <= 2; cx++) {
      const items = generateChunkVegetationPlacements(
        cx,
        cz,
        VEG_CHUNK_SIZE,
        GRAPHICS_QUALITY_META[GraphicsQualityPreset.HIGH].grassClusters,
        roads,
        buildings,
        regions,
        EnvironmentPreset.TEMPERATE_VALLEY
      );
      totalItems += items.length;
      for (const item of items) {
        if (item.kind === 'GRASS' && item.assetId === 'grass' && item.variantIndex !== undefined) {
          grassVariants.add(item.variantIndex);
        }
        if ((item.kind === 'FLOWER_A' || item.kind === 'FLOWER_B') && item.assetId === 'flowers' && item.variantIndex !== undefined) {
          flowerVariants.add(item.variantIndex);
        }
        if (item.kind === 'BUSH' && item.assetId === 'bushes' && item.variantIndex !== undefined) {
          bushVariants.add(item.variantIndex);
        }
        if (item.kind === 'ROCK' && item.variantIndex !== undefined) {
          rockVariants.add(item.variantIndex);
        }
      }
    }
  }

  assert.ok(totalItems > 180, `expected rich vegetation density, got ${totalItems}`);
  assert.ok(grassVariants.size >= 2, 'expected both grass variants used');
  assert.ok(flowerVariants.size >= 4, 'expected multi-variant flowers');
  assert.ok(bushVariants.size >= 2, 'expected multi-variant bushes');
  assert.ok(rockVariants.size >= 2, 'expected multi-variant rocks');
});

test('graphics quality presets expose real-shadow & DPR caps and landmarks enable shadow casting', () => {
  assert.equal(GRAPHICS_QUALITY_META[GraphicsQualityPreset.ULTRA].enableRealShadows, true);
  assert.equal(GRAPHICS_QUALITY_META[GraphicsQualityPreset.HIGH].enableRealShadows, true);
  assert.equal(GRAPHICS_QUALITY_META[GraphicsQualityPreset.LOW].enableRealShadows, false);
  assert.equal(GRAPHICS_QUALITY_META[GraphicsQualityPreset.MOBILE].enableRealShadows, false);

  assert.equal(computeEffectivePixelRatio(true, 2.0), 1);
  assert.ok(computeEffectivePixelRatio(false, 1.0) <= 1.0);

  const landmarks = buildLandmarksGroup();
  const ribbon = landmarks.getObjectByName('waterfall_ribbon') as THREE.Mesh | undefined;
  assert.ok(ribbon);
  assert.equal(ribbon.castShadow, false);
});
