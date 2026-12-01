import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  CHARACTER_ANIMATION_LIBRARY,
  CHARACTER_ANIMATION_STATE_CLIPS,
  CHARACTER_HAIR_CATALOG,
  CHARACTER_MODEL_CATALOG,
  CHARACTER_TEXTURE_VARIATIONS,
  CharacterAnimState,
} from '../src/assets/assetManifests';
import { WorldSimulationFactory } from '../src/engine/worldSimulationFactory';
import {
  CharacterAnimationController,
  mapNpcStateToCharacterAnim,
  mapPlayerAnimStateToCharacterAnim,
  resolveCharacterClipName,
} from '../src/gl/characterAnimationController';
import {
  selectCharacterVariantForHero,
  selectCharacterVariantForNpc,
} from '../src/gl/characterAssetManager';
import {
  HeroAttireStyle,
  HeroBodyBuild,
  HeroFacePreset,
  HeroGender,
  HeroHairStyle,
  createDefaultHeroProfile,
  createDefaultWorldConfig,
} from '../src/model/blueprintModels';
import {
  LifeStage,
  NpcAccessory,
  NpcEntity,
  NpcLodTier,
  Occupation,
  Personality,
  PlayerAnimState,
  ResourceItem,
} from '../src/model/worldModels';

const ROOT_DIR = process.cwd();

interface GlbJsonChunk {
  nodes?: Array<{ name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }>;
  meshes?: Array<{ name?: string; primitives?: Array<{ attributes?: Record<string, number>; material?: number }> }>;
  materials?: Array<{ name?: string }>;
  skins?: Array<{ joints: number[] }>;
  animations?: Array<{ name?: string; channels?: unknown[] }>;
  accessors?: Array<{ min?: number[]; max?: number[]; count?: number; type?: string }>;
}

function readGlbJson(relPublicPath: string): GlbJsonChunk {
  const fullPath = path.join(ROOT_DIR, 'public', relPublicPath.replace(/^\//, ''));
  assert.ok(fs.existsSync(fullPath), `Missing GLB file: ${fullPath}`);
  const buf = fs.readFileSync(fullPath);
  assert.equal(buf.toString('ascii', 0, 4), 'glTF', `Invalid GLB magic header in ${relPublicPath}`);
  assert.equal(buf.readUInt32LE(4), 2, `Expected glTF 2.0 in ${relPublicPath}`);
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  assert.equal(jsonType, 0x4e4f534a, `Expected JSON chunk first in ${relPublicPath}`);
  return JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as GlbJsonChunk;
}

function parseGlbWithThree(relPublicPath: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
  const fullPath = path.join(ROOT_DIR, 'public', relPublicPath.replace(/^\//, ''));
  const buf = fs.readFileSync(fullPath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(
      ab,
      '',
      (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations }),
      (err) => reject(err)
    );
  });
}

function makeTestNpc(overrides: Partial<NpcEntity>): NpcEntity {
  return {
    id: overrides.id ?? 'npc_test_1',
    name: overrides.name ?? 'Warga Uji',
    ageYears: overrides.ageYears ?? 28,
    genderPresentation: overrides.genderPresentation ?? 'Pria',
    lifeStage: overrides.lifeStage ?? LifeStage.ADULT,
    personality: Personality.RAJIN,
    occupation: overrides.occupation ?? Occupation.FARMER,
    previousOccupation: Occupation.UNEMPLOYED,
    energy: 80,
    hunger: 20,
    social: 70,
    happiness: 75,
    coins: 50,
    skillLevel: 2,
    householdId: 'hh_1',
    homeBuildingId: 'bld_1',
    homeRegionId: 'reg_everdale',
    isCaravan: overrides.isCaravan ?? false,
    caravanRouteIndex: 0,
    partnerId: null,
    parentIds: [],
    childrenIds: [],
    relationships: {},
    x: 0,
    z: 0,
    y: 0,
    facingDeg: 0,
    targetX: 0,
    targetZ: 0,
    waypoints: [],
    lodTier: NpcLodTier.FULL,
    currentAction: overrides.currentAction ?? 'Bekerja',
    workSpotX: 0,
    workSpotZ: 0,
    appearance: {
      skinColorHex: 0xe6ba95,
      hairColorHex: 0x3b2a1d,
      outfitPrimaryHex: 0x5d8a42,
      outfitAccentHex: 0xe3b954,
      accessory: NpcAccessory.NONE,
      ...(overrides.appearance ?? {}),
    },
    memoryLog: [],
  };
}

test('All 10 packed character GLBs and 4 variation textures exist on disk and match manifests', () => {
  const glbManifest = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/assets/metadata/glb_manifest.json'), 'utf8')
  ) as {
    packF_characters: Array<{ id: string; file: string; category: string }>;
    characterTextures: Array<{ id: string; file: string }>;
  };
  const animManifest = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public/assets/metadata/animation_manifest.json'), 'utf8')
  ) as {
    profiles: {
      HUMANOID_65BONE: {
        models: string[];
        animationLibrary: string;
        stateMap: Record<string, string[]>;
      };
    };
  };

  assert.equal(glbManifest.packF_characters.length, 10, 'packF_characters should register 10 GLBs');
  assert.equal(glbManifest.characterTextures.length, 4, 'characterTextures should register 4 variation textures');

  // Verify every body GLB has 65 joints, skinned meshes, and standard material names
  for (const model of CHARACTER_MODEL_CATALOG) {
    const manifestItem = glbManifest.packF_characters.find((x) => x.id === model.id);
    assert.ok(manifestItem, `Manifest missing character model ${model.id}`);
    assert.equal(manifestItem.file, model.file);

    const json = readGlbJson(model.file);
    assert.ok(json.skins && json.skins.length >= 1, `${model.id} must contain a skeleton skin`);
    assert.equal(json.skins[0].joints.length, 65, `${model.id} must have unified 65-bone rig`);

    const matNames = new Set((json.materials ?? []).map((m) => m.name));
    assert.ok(matNames.has('MAT_SKIN'), `${model.id} missing MAT_SKIN`);
    assert.ok(matNames.has('MAT_OUTFIT'), `${model.id} missing MAT_OUTFIT`);
    assert.ok(matNames.has('MAT_EYES'), `${model.id} missing MAT_EYES`);
    assert.ok(matNames.has('MAT_EYEBROWS'), `${model.id} missing MAT_EYEBROWS`);

    const nodeNames = new Set((json.nodes ?? []).map((n) => n.name));
    assert.ok(nodeNames.has('Head'), `${model.id} missing Head attachment bone`);
    assert.ok(nodeNames.has('hand_r'), `${model.id} missing hand_r attachment bone`);
    assert.ok(nodeNames.has('hand_l'), `${model.id} missing hand_l attachment bone`);
    assert.ok(nodeNames.has('spine_02'), `${model.id} missing spine_02 attachment bone`);

    if (model.pauldronMeshName) {
      assert.ok(nodeNames.has(model.pauldronMeshName), `${model.id} missing modular pauldron ${model.pauldronMeshName}`);
    }
    if (model.hoodMeshName) {
      assert.ok(nodeNames.has(model.hoodMeshName), `${model.id} missing modular hood ${model.hoodMeshName}`);
    }
  }

  // Verify every hair/beard GLB exists and has MAT_HAIR
  for (const hair of CHARACTER_HAIR_CATALOG) {
    const json = readGlbJson(hair.file);
    assert.ok((json.meshes?.length ?? 0) >= 1, `${hair.id} must contain geometry mesh`);
    const matNames = new Set((json.materials ?? []).map((m) => m.name));
    assert.ok(matNames.has('MAT_HAIR'), `${hair.id} missing MAT_HAIR`);
  }

  // Verify all 4 variation JPEG textures exist and have valid JPEG magic bytes (FF D8 FF)
  for (const [texId, texUrl] of Object.entries(CHARACTER_TEXTURE_VARIATIONS)) {
    const fullPath = path.join(ROOT_DIR, 'public', texUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(fullPath), `Missing variation texture ${texId} at ${fullPath}`);
    const bytes = fs.readFileSync(fullPath);
    assert.equal(bytes[0], 0xff, `${texId} invalid JPEG header`);
    assert.equal(bytes[1], 0xd8, `${texId} invalid JPEG header`);
  }

  // Verify animation_manifest.json HUMANOID_65BONE syncs with CHARACTER_MODEL_CATALOG
  const profile = animManifest.profiles.HUMANOID_65BONE;
  assert.ok(profile, 'animation_manifest.json missing HUMANOID_65BONE profile');
  assert.equal(profile.animationLibrary, CHARACTER_ANIMATION_LIBRARY.file);
  assert.deepEqual(
    profile.models.slice().sort(),
    CHARACTER_MODEL_CATALOG.map((m) => m.id).sort()
  );
});

test('human_animations.glb parses natively in Three.js with all 24 real clips and drives SkeletonUtils clone cleanly', async () => {
  const { scene, animations } = await parseGlbWithThree(CHARACTER_ANIMATION_LIBRARY.file);
  assert.equal(animations.length, 24, 'human_animations.glb must contain exactly 24 gameplay clips');

  const clipNames = new Set(animations.map((c) => c.name));
  for (const expectedName of CHARACTER_ANIMATION_LIBRARY.clips) {
    assert.ok(clipNames.has(expectedName), `Missing expected animation clip: ${expectedName}`);
  }

  // Every state in CHARACTER_ANIMATION_STATE_CLIPS must resolve to a real clip in human_animations.glb
  for (const state of Object.keys(CHARACTER_ANIMATION_STATE_CLIPS) as CharacterAnimState[]) {
    const resolved = resolveCharacterClipName(state, clipNames);
    assert.ok(resolved && clipNames.has(resolved), `State ${state} failed to resolve to a real clip`);
  }

  // Clone skeleton hierarchy via SkeletonUtils.clone() and step CharacterAnimationController across key states
  const cloneA = SkeletonUtils.clone(scene);
  const cloneB = SkeletonUtils.clone(scene);
  const ctrlA = new CharacterAnimationController(cloneA, animations, 'IDLE', 0.4);
  const ctrlB = new CharacterAnimationController(cloneB, animations, 'WALK', 0.9);

  assert.equal(ctrlA.getAvailableClipCount(), 24);
  assert.equal(ctrlA.getCurrentClipName(), 'Idle_Loop');
  assert.equal(ctrlB.getCurrentClipName(), 'Walk_Loop');

  const testStates: CharacterAnimState[] = [
    'WALK',
    'RUN',
    'JUMP',
    'FALL',
    'LAND',
    'CROUCH_IDLE',
    'CROUCH_WALK',
    'CHOP',
    'FARM_HARVEST',
    'WORK_KNEEL',
    'ATTACK',
    'TALK',
    'SIT',
    'IDLE_GUARD',
    'IDLE_LANTERN',
  ];
  for (const st of testStates) {
    ctrlA.setState(st, 1.0);
    ctrlA.update(0.05);
    ctrlB.update(0.05);
    const activeClip = ctrlA.getCurrentClipName();
    assert.ok(activeClip && clipNames.has(activeClip), `Controller entered invalid clip for state ${st}`);
  }

  // Verify zero NaN bone positions/quaternions after stepping through 15 cross-faded animation transitions
  cloneA.updateMatrixWorld(true);
  let checkedNodes = 0;
  cloneA.traverse((obj) => {
    checkedNodes++;
    assert.ok(Number.isFinite(obj.position.x) && Number.isFinite(obj.position.y) && Number.isFinite(obj.position.z));
    assert.ok(
      Number.isFinite(obj.quaternion.x) &&
        Number.isFinite(obj.quaternion.y) &&
        Number.isFinite(obj.quaternion.z) &&
        Number.isFinite(obj.quaternion.w)
    );
  });
  assert.ok(checkedNodes >= 65, 'Cloned animation skeleton must preserve all 65 bone nodes');

  ctrlA.dispose();
  ctrlB.dispose();
});

test('Player and NPC animation state mappers cover every gameplay state with verified clips', () => {
  const realClips = new Set<string>(CHARACTER_ANIMATION_LIBRARY.clips);

  const playerStates = Object.values(PlayerAnimState);
  for (const ps of playerStates) {
    for (const tool of [null, ResourceItem.WOOD_AXE, ResourceItem.STONE_PICK, ResourceItem.IRON_TOOLS]) {
      const mapped = mapPlayerAnimStateToCharacterAnim(ps, tool, true);
      const clip = resolveCharacterClipName(mapped, realClips);
      assert.ok(clip && realClips.has(clip), `Player state ${ps} (${tool}) resolved to invalid clip`);
    }
  }

  assert.equal(mapPlayerAnimStateToCharacterAnim(PlayerAnimState.GATHER, ResourceItem.WOOD_AXE), 'CHOP');
  assert.equal(mapPlayerAnimStateToCharacterAnim(PlayerAnimState.GATHER, ResourceItem.STONE_PICK), 'ATTACK');
  assert.equal(mapPlayerAnimStateToCharacterAnim(PlayerAnimState.GATHER, null), 'GATHER');
  assert.equal(mapPlayerAnimStateToCharacterAnim(PlayerAnimState.CROUCH, null, false), 'CROUCH_IDLE');
  assert.equal(mapPlayerAnimStateToCharacterAnim(PlayerAnimState.CROUCH, null, true), 'CROUCH_WALK');

  const npcActionChecks: Array<[Partial<NpcEntity>, boolean, boolean, CharacterAnimState]> = [
    [{ occupation: Occupation.FARMER, currentAction: 'Panen gandum di ladang' }, false, false, 'FARM_HARVEST'],
    [{ occupation: Occupation.WOODCUTTER, currentAction: 'Menebang kayu hutan' }, false, false, 'CHOP'],
    [{ occupation: Occupation.BLACKSMITH, currentAction: 'Menempa baja di tungku' }, false, false, 'ATTACK'],
    [{ occupation: Occupation.BUILDER, currentAction: 'Membangun rumah warga' }, false, false, 'WORK_KNEEL'],
    [{ occupation: Occupation.GUARD, currentAction: 'Patroli gerbang desa' }, false, false, 'IDLE_GUARD'],
    [{ occupation: Occupation.GUARD, currentAction: 'Berjaga malam' }, false, true, 'IDLE_TORCH'],
    [{ occupation: Occupation.MERCHANT, currentAction: 'Berdagang di pasar' }, false, false, 'TALK'],
    [{ occupation: Occupation.MERCHANT, isCaravan: true, currentAction: 'Karavan antarwilayah' }, true, false, 'WALK_CARRY'],
    [{ occupation: Occupation.UNEMPLOYED, currentAction: 'Tidur di rumah' }, false, true, 'SIT'],
    [{ occupation: Occupation.FARMER, currentAction: 'Menuju ladang' }, true, false, 'WALK'],
  ];

  for (const [patch, moving, night, expected] of npcActionChecks) {
    const mapped = mapNpcStateToCharacterAnim(makeTestNpc(patch), moving, night);
    assert.equal(mapped, expected);
    const clip = resolveCharacterClipName(mapped, realClips);
    assert.ok(clip && realClips.has(clip));
  }
});

test('Profession-based NPC appearance produces distinct structural models, armor toggles, headgear, tools & scales', () => {
  const guard = selectCharacterVariantForNpc(
    makeTestNpc({ id: 'npc_guard_1', occupation: Occupation.GUARD, genderPresentation: 'Pria' })
  );
  const farmer = selectCharacterVariantForNpc(
    makeTestNpc({ id: 'npc_farmer_1', occupation: Occupation.FARMER, genderPresentation: 'Wanita' })
  );
  const blacksmith = selectCharacterVariantForNpc(
    makeTestNpc({ id: 'npc_smith_1', occupation: Occupation.BLACKSMITH, genderPresentation: 'Pria' })
  );
  const woodcutter = selectCharacterVariantForNpc(
    makeTestNpc({ id: 'npc_wood_1', occupation: Occupation.WOODCUTTER, genderPresentation: 'Pria' })
  );
  const miner = selectCharacterVariantForNpc(
    makeTestNpc({ id: 'npc_miner_1', occupation: Occupation.MINER, genderPresentation: 'Pria' })
  );
  const caravanMerchant = selectCharacterVariantForNpc(
    makeTestNpc({ id: 'npc_merch_1', occupation: Occupation.MERCHANT, isCaravan: true, genderPresentation: 'Wanita' })
  );
  const child = selectCharacterVariantForNpc(
    makeTestNpc({ id: 'npc_child_1', occupation: Occupation.STUDENT, lifeStage: LifeStage.CHILD, genderPresentation: 'Wanita' })
  );
  const elder = selectCharacterVariantForNpc(
    makeTestNpc({ id: 'npc_elder_1', occupation: Occupation.UNEMPLOYED, lifeStage: LifeStage.ELDER, genderPresentation: 'Pria' })
  );

  assert.equal(guard.modelId, 'human_male_ranger');
  assert.equal(guard.showPauldrons, true);
  assert.equal(guard.headgear, NpcAccessory.GUARD_CREST);
  assert.equal(guard.rightHandProp, 'AXE_BATTLE');
  assert.equal(guard.leftHandProp, 'WOOD_SHIELD');

  assert.equal(farmer.modelId, 'human_female_peasant');
  assert.equal(farmer.headgear, NpcAccessory.STRAW_HAT);
  assert.equal(farmer.rightHandProp, 'FARM_HOE');

  assert.equal(blacksmith.modelId, 'human_male_ranger');
  assert.equal(blacksmith.showPauldrons, false);
  assert.equal(blacksmith.rightHandProp, 'HAMMER_WAR');
  assert.equal(blacksmith.hasBeard, true);

  assert.equal(woodcutter.modelId, 'human_male_peasant');
  assert.equal(woodcutter.headgear, NpcAccessory.WORK_HAT);
  assert.equal(woodcutter.rightHandProp, 'AXE_BATTLE');

  assert.equal(miner.modelId, 'human_male_ranger');
  assert.equal(miner.headgear, NpcAccessory.MINER_LAMP_HELMET);
  assert.equal(miner.leftHandProp, 'LANTERN');

  assert.equal(caravanMerchant.modelId, 'human_female_ranger');
  assert.equal(caravanMerchant.showHood, true);
  assert.equal(caravanMerchant.hairAssetId, null, 'Hooded merchant hides scalp hair to prevent clipping');
  assert.equal(caravanMerchant.backProp, 'MERCHANT_SATCHEL');

  assert.ok(child.heightScale < 0.85, 'Child NPC should be visibly shorter than adults');
  assert.equal(child.backProp, 'STUDENT_SATCHEL');
  assert.equal(child.hasBeard, false);

  assert.ok(elder.heightScale < 0.96, 'Elder NPC should have slightly shorter posture scale');
  assert.equal(elder.rightHandProp, 'WALKING_STAFF');

  // Verify real initial world population produces rich visual variety across all 4 body GLBs
  const world = WorldSimulationFactory.createNewWorld(
    createDefaultWorldConfig(),
    createDefaultHeroProfile()
  );
  const specs = world.npcs.map((n) => selectCharacterVariantForNpc(n));
  const distinctModels = new Set(specs.map((s) => s.modelId));
  const distinctVariantKeys = new Set(specs.map((s) => s.variantKey));
  assert.ok(distinctModels.size >= 3, `Expected at least 3 distinct body GLBs in initial world, got ${distinctModels.size}`);
  assert.equal(distinctVariantKeys.size, world.npcs.length, 'Every NPC in the world should have a distinct variant signature');
});

test('Hero variant selector accurately reflects gender, attire, hairstyle, hood, beard, build & equipped tool', () => {
  const maleRanger = selectCharacterVariantForHero(
    {
      ...createDefaultHeroProfile(),
      gender: HeroGender.MALE,
      attireStyle: HeroAttireStyle.MILITIA_CHAIN,
      hairStyle: HeroHairStyle.SWEEPING,
      facePreset: HeroFacePreset.RUGGED,
      bodyBuild: HeroBodyBuild.BROAD,
    },
    ResourceItem.WOOD_AXE
  );
  assert.equal(maleRanger.modelId, 'human_male_ranger');
  assert.equal(maleRanger.showPauldrons, true);
  assert.equal(maleRanger.useAltOutfitTexture, true);
  assert.equal(maleRanger.hairAssetId, 'hair_parted');
  assert.equal(maleRanger.hasBeard, true);
  assert.equal(maleRanger.rightHandProp, 'AXE_BATTLE');
  assert.ok(maleRanger.widthScale > 1.05);

  const femaleHooded = selectCharacterVariantForHero(
    {
      ...createDefaultHeroProfile(),
      gender: HeroGender.FEMALE,
      attireStyle: HeroAttireStyle.ARCANE_ROBE,
      hairStyle: HeroHairStyle.HOODED,
      facePreset: HeroFacePreset.MYSTIC,
      bodyBuild: HeroBodyBuild.SLIM,
    },
    ResourceItem.IRON_TOOLS
  );
  assert.equal(femaleHooded.modelId, 'human_female_ranger');
  assert.equal(femaleHooded.showHood, true);
  assert.equal(femaleHooded.hairAssetId, null, 'Hooded hero hides scalp hair to prevent hood clipping');
  assert.equal(femaleHooded.hasBeard, false);
  assert.equal(femaleHooded.rightHandProp, 'HAMMER_WAR');

  const femaleTraveler = selectCharacterVariantForHero(
    {
      ...createDefaultHeroProfile(),
      gender: HeroGender.FEMALE,
      attireStyle: HeroAttireStyle.TRAVELER,
      hairStyle: HeroHairStyle.BRAIDED,
      bodyBuild: HeroBodyBuild.BALANCED,
    },
    ResourceItem.STONE_PICK
  );
  assert.equal(femaleTraveler.modelId, 'human_female_peasant');
  assert.equal(femaleTraveler.hairAssetId, 'hair_buns');
  assert.equal(femaleTraveler.rightHandProp, 'PICKAXE');
});
