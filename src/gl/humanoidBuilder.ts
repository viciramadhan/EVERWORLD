import * as THREE from 'three';
import {
  HERO_ATTIRE_META,
  HERO_BODY_META,
  HeroAttireStyle,
  HeroBodyBuild,
  HeroFacePreset,
  HeroGender,
  HeroHairStyle,
} from '../model/blueprintModels';
import { NpcAccessory, PlayerAnimState, ResourceItem } from '../model/worldModels';
import { glbAssetManager } from './glbAssetManager';

export interface HumanoidAppearanceInput {
  skinHex: number;
  tunicHex: number;
  accentHex: number;
  hairHex: number;
  eyeHex: number;
  bodyBuild: HeroBodyBuild;
  gender: HeroGender;
  attireStyle: HeroAttireStyle;
  hairStyle: HeroHairStyle;
  facePreset: HeroFacePreset;
  accessory: NpcAccessory;
  heldTool: ResourceItem | null;
  glbWeaponId?: 'axe_battle' | 'hammer_war' | null;
  isHero: boolean;
  isNight: boolean;
  showSelectionRing: boolean;
  enableShadows: boolean;
}

// Shared primitive geometries (never re-created per character)
const GEO_BOX = new THREE.BoxGeometry(1, 1, 1);
const GEO_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const GEO_SPHERE = new THREE.SphereGeometry(0.5, 12, 10);
const GEO_RING = new THREE.RingGeometry(0.45, 0.62, 24);
GEO_RING.rotateX(-Math.PI / 2);

export interface HumanoidRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftShinPivot: THREE.Group;
  rightShinPivot: THREE.Group;
  torsoGroup: THREE.Group;
  vestMesh: THREE.Mesh;
  leftPauldron: THREE.Mesh;
  rightPauldron: THREE.Mesh;
  backpackMesh: THREE.Mesh;
  capePivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  toolGroup: THREE.Group;
  toolHandle: THREE.Mesh;
  toolHeadMesh: THREE.Mesh;
  toolGlbContainer: THREE.Group;
  headGroup: THREE.Group;
  headSphere: THREE.Mesh;
  beardMesh: THREE.Mesh;
  hairGroup: THREE.Group;
  accessoryGroup: THREE.Group;
  shadowDisk: THREE.Mesh;
  selectionRing: THREE.Mesh;
  materials: {
    skin: THREE.MeshStandardMaterial;
    tunic: THREE.MeshStandardMaterial;
    vest: THREE.MeshStandardMaterial;
    accent: THREE.MeshStandardMaterial;
    hair: THREE.MeshStandardMaterial;
    eye: THREE.MeshStandardMaterial;
    boot: THREE.MeshStandardMaterial;
    trousers: THREE.MeshStandardMaterial;
    toolHead: THREE.MeshStandardMaterial;
    cape: THREE.MeshStandardMaterial;
    lamp: THREE.MeshStandardMaterial;
  };
  lastAppearanceKey: string;
}

function makeMat(color: number, roughness = 0.72, metalness = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

export function createHumanoidRig(): HumanoidRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const materials = {
    skin: makeMat(0xe6ba95, 0.65, 0.02),
    tunic: makeMat(0x286b72, 0.78, 0.04),
    vest: makeMat(0x573826, 0.68, 0.15),
    accent: makeMat(0xd9ad5b, 0.35, 0.65),
    hair: makeMat(0x2b2118, 0.85, 0.02),
    eye: makeMat(0x3e6e8c, 0.25, 0.1),
    boot: makeMat(0x473021, 0.72, 0.12),
    trousers: makeMat(0x3b332e, 0.85, 0.02),
    toolHead: makeMat(0x8f949e, 0.3, 0.75),
    cape: makeMat(0x20575d, 0.85, 0.02),
    lamp: new THREE.MeshStandardMaterial({
      color: 0xfff073,
      emissive: 0xffd033,
      emissiveIntensity: 0.7,
      roughness: 0.3,
    }),
  };

  // Shadow & Selection Ring
  const shadowDisk = new THREE.Mesh(
    GEO_CYL,
    new THREE.MeshBasicMaterial({ color: 0x081009, transparent: true, opacity: 0.42, depthWrite: false })
  );
  shadowDisk.scale.set(0.82, 0.03, 0.82);
  shadowDisk.position.y = 0.03;
  root.add(shadowDisk);

  const selectionRing = new THREE.Mesh(
    GEO_RING,
    new THREE.MeshBasicMaterial({
      color: 0xe0b257,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  selectionRing.position.y = 0.04;
  root.add(selectionRing);

  // Legs
  const buildLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.14, 0.72, 0);
    const thigh = new THREE.Mesh(GEO_CYL, materials.trousers);
    thigh.scale.set(0.17, 0.38, 0.18);
    thigh.position.y = -0.18;
    hip.add(thigh);

    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.35, 0);
    const boot = new THREE.Mesh(GEO_CYL, materials.boot);
    boot.scale.set(0.16, 0.38, 0.19);
    boot.position.y = -0.17;
    shinPivot.add(boot);
    hip.add(shinPivot);
    bodyPivot.add(hip);
    return { hip, shinPivot };
  };
  const leftL = buildLeg(-1);
  const rightL = buildLeg(1);

  // Torso
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.06, 0);
  bodyPivot.add(torsoGroup);

  const torsoCore = new THREE.Mesh(GEO_BOX, materials.tunic);
  torsoCore.scale.set(0.5, 0.64, 0.29);
  torsoGroup.add(torsoCore);

  const vestMesh = new THREE.Mesh(GEO_BOX, materials.vest);
  vestMesh.scale.set(0.53, 0.48, 0.32);
  vestMesh.position.y = 0.04;
  torsoGroup.add(vestMesh);

  const leftPauldron = new THREE.Mesh(GEO_SPHERE, materials.vest);
  leftPauldron.scale.set(0.24, 0.18, 0.26);
  leftPauldron.position.set(-0.32, 0.26, 0);
  torsoGroup.add(leftPauldron);

  const rightPauldron = new THREE.Mesh(GEO_SPHERE, materials.vest);
  rightPauldron.scale.set(0.24, 0.18, 0.26);
  rightPauldron.position.set(0.32, 0.26, 0);
  torsoGroup.add(rightPauldron);

  const belt = new THREE.Mesh(GEO_BOX, materials.boot);
  belt.scale.set(0.53, 0.12, 0.31);
  belt.position.y = -0.22;
  torsoGroup.add(belt);

  const buckle = new THREE.Mesh(GEO_BOX, materials.accent);
  buckle.scale.set(0.12, 0.11, 0.04);
  buckle.position.set(0, -0.22, 0.16);
  torsoGroup.add(buckle);

  const backpackMesh = new THREE.Mesh(GEO_BOX, makeMat(0x704a29, 0.8));
  backpackMesh.scale.set(0.36, 0.44, 0.2);
  backpackMesh.position.set(0, 0.05, -0.21);
  torsoGroup.add(backpackMesh);

  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.22, -0.18);
  const capeMesh = new THREE.Mesh(GEO_BOX, materials.cape);
  capeMesh.scale.set(0.52, 0.88, 0.04);
  capeMesh.position.set(0, -0.44, -0.04);
  capePivot.add(capeMesh);
  torsoGroup.add(capePivot);

  // Arms
  const buildArm = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.34, 0.22, 0);
    const sleeve = new THREE.Mesh(GEO_CYL, materials.tunic);
    sleeve.scale.set(0.15, 0.32, 0.15);
    sleeve.position.y = -0.14;
    shoulder.add(sleeve);

    const forearm = new THREE.Mesh(GEO_CYL, materials.boot);
    forearm.scale.set(0.13, 0.26, 0.13);
    forearm.position.y = -0.38;
    shoulder.add(forearm);

    const hand = new THREE.Mesh(GEO_SPHERE, materials.skin);
    hand.scale.set(0.12, 0.12, 0.12);
    hand.position.y = -0.53;
    shoulder.add(hand);

    torsoGroup.add(shoulder);
    return shoulder;
  };
  const leftArmPivot = buildArm(-1);
  const rightArmPivot = buildArm(1);

  // Held Tool attached to rightArmPivot (with optional GLB Battle Axe / War Hammer mount)
  const toolGroup = new THREE.Group();
  toolGroup.position.set(0.05, -0.5, 0.16);
  toolGroup.rotation.x = Math.PI * 0.3;
  const toolHandle = new THREE.Mesh(GEO_CYL, makeMat(0x704724, 0.85));
  toolHandle.scale.set(0.055, 0.85, 0.055);
  toolHandle.position.y = 0.2;
  toolGroup.add(toolHandle);

  const toolHeadMesh = new THREE.Mesh(GEO_BOX, materials.toolHead);
  toolHeadMesh.scale.set(0.1, 0.24, 0.32);
  toolHeadMesh.position.set(0, 0.56, 0.1);
  toolGroup.add(toolHeadMesh);

  const toolGlbContainer = new THREE.Group();
  toolGlbContainer.position.set(0, -0.05, 0);
  toolGroup.add(toolGlbContainer);
  rightArmPivot.add(toolGroup);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.56, 0);
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(GEO_CYL, materials.skin);
  neck.scale.set(0.18, 0.18, 0.18);
  neck.position.y = -0.18;
  headGroup.add(neck);

  const headSphere = new THREE.Mesh(GEO_SPHERE, materials.skin);
  headSphere.scale.set(0.4, 0.44, 0.41);
  headGroup.add(headSphere);

  const nose = new THREE.Mesh(GEO_BOX, materials.skin);
  nose.scale.set(0.06, 0.1, 0.07);
  nose.position.set(0, -0.01, 0.19);
  headGroup.add(nose);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(GEO_SPHERE, materials.eye);
    eye.scale.set(0.052, 0.042, 0.03);
    eye.position.set(side * 0.075, 0.03, 0.18);
    headGroup.add(eye);
  }

  const beardMesh = new THREE.Mesh(GEO_SPHERE, materials.hair);
  beardMesh.scale.set(0.34, 0.19, 0.32);
  beardMesh.position.set(0, -0.1, 0.08);
  headGroup.add(beardMesh);

  const hairGroup = new THREE.Group();
  headGroup.add(hairGroup);

  const accessoryGroup = new THREE.Group();
  headGroup.add(accessoryGroup);

  bodyPivot.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

  return {
    root,
    bodyPivot,
    leftLegPivot: leftL.hip,
    rightLegPivot: rightL.hip,
    leftShinPivot: leftL.shinPivot,
    rightShinPivot: rightL.shinPivot,
    torsoGroup,
    vestMesh,
    leftPauldron,
    rightPauldron,
    backpackMesh,
    capePivot,
    leftArmPivot,
    rightArmPivot,
    toolGroup,
    toolHandle,
    toolHeadMesh,
    toolGlbContainer,
    headGroup,
    headSphere,
    beardMesh,
    hairGroup,
    accessoryGroup,
    shadowDisk,
    selectionRing,
    materials,
    lastAppearanceKey: '',
  };
}

function rebuildHairAndAccessory(rig: HumanoidRig, app: HumanoidAppearanceInput): void {
  rig.hairGroup.clear();
  rig.accessoryGroup.clear();

  const hairMat = rig.materials.hair;
  switch (app.hairStyle) {
    case HeroHairStyle.SHORT_CROP: {
      const cap = new THREE.Mesh(GEO_SPHERE, hairMat);
      cap.scale.set(0.43, 0.28, 0.43);
      cap.position.set(0, 0.09, -0.02);
      rig.hairGroup.add(cap);
      break;
    }
    case HeroHairStyle.SWEEPING: {
      const cap = new THREE.Mesh(GEO_SPHERE, hairMat);
      cap.scale.set(0.45, 0.3, 0.45);
      cap.position.set(0, 0.09, -0.02);
      const lock = new THREE.Mesh(GEO_BOX, hairMat);
      lock.scale.set(0.09, 0.26, 0.18);
      lock.position.set(-0.17, -0.04, 0.02);
      lock.rotation.z = (12 * Math.PI) / 180;
      rig.hairGroup.add(cap, lock);
      break;
    }
    case HeroHairStyle.LONG_FLOW: {
      const cap = new THREE.Mesh(GEO_SPHERE, hairMat);
      cap.scale.set(0.46, 0.31, 0.46);
      cap.position.set(0, 0.09, -0.02);
      const back = new THREE.Mesh(GEO_BOX, hairMat);
      back.scale.set(0.38, 0.46, 0.14);
      back.position.set(0, -0.14, -0.14);
      back.rotation.x = (-8 * Math.PI) / 180;
      rig.hairGroup.add(cap, back);
      break;
    }
    case HeroHairStyle.BRAIDED: {
      const cap = new THREE.Mesh(GEO_SPHERE, hairMat);
      cap.scale.set(0.44, 0.28, 0.44);
      cap.position.set(0, 0.09, -0.02);
      const braid = new THREE.Mesh(GEO_CYL, hairMat);
      braid.scale.set(0.12, 0.52, 0.12);
      braid.position.set(0, -0.18, -0.18);
      braid.rotation.x = (-14 * Math.PI) / 180;
      rig.hairGroup.add(cap, braid);
      break;
    }
    case HeroHairStyle.HOODED: {
      const hood = new THREE.Mesh(GEO_SPHERE, rig.materials.cape);
      hood.scale.set(0.52, 0.48, 0.52);
      hood.position.set(0, 0.04, -0.03);
      rig.hairGroup.add(hood);
      break;
    }
  }

  switch (app.accessory) {
    case NpcAccessory.STRAW_HAT: {
      const brim = new THREE.Mesh(GEO_CYL, makeMat(0xe0c26b, 0.85));
      brim.scale.set(0.78, 0.07, 0.78);
      brim.position.y = 0.18;
      const crown = new THREE.Mesh(GEO_CYL, makeMat(0xd1ad52, 0.85));
      crown.scale.set(0.44, 0.18, 0.44);
      crown.position.y = 0.28;
      rig.accessoryGroup.add(brim, crown);
      break;
    }
    case NpcAccessory.BUILDER_HARD_HAT: {
      const hat = new THREE.Mesh(GEO_SPHERE, makeMat(0xf0b829, 0.45, 0.15));
      hat.scale.set(0.52, 0.26, 0.52);
      hat.position.y = 0.18;
      rig.accessoryGroup.add(hat);
      break;
    }
    case NpcAccessory.MINER_LAMP_HELMET: {
      const helm = new THREE.Mesh(GEO_SPHERE, makeMat(0x475966, 0.4, 0.6));
      helm.scale.set(0.5, 0.26, 0.5);
      helm.position.y = 0.18;
      const lamp = new THREE.Mesh(GEO_SPHERE, rig.materials.lamp);
      lamp.scale.set(0.15, 0.15, 0.15);
      lamp.position.set(0, 0.2, 0.22);
      rig.accessoryGroup.add(helm, lamp);
      break;
    }
    case NpcAccessory.WORK_HAT: {
      const hat = new THREE.Mesh(GEO_CYL, makeMat(0x855433, 0.8));
      hat.scale.set(0.5, 0.16, 0.5);
      hat.position.y = 0.18;
      rig.accessoryGroup.add(hat);
      break;
    }
    case NpcAccessory.GUARD_CREST: {
      const helm = new THREE.Mesh(GEO_SPHERE, makeMat(0x9eadbf, 0.25, 0.8));
      helm.scale.set(0.52, 0.3, 0.52);
      helm.position.y = 0.18;
      rig.accessoryGroup.add(helm);
      break;
    }
    case NpcAccessory.STUDENT_SATCHEL: {
      const bag = new THREE.Mesh(GEO_BOX, makeMat(0x7a4d2e, 0.8));
      bag.scale.set(0.2, 0.34, 0.34);
      bag.position.set(-0.24, -0.56, 0);
      rig.accessoryGroup.add(bag);
      break;
    }
    default:
      break;
  }
}

export function updateHumanoidRig(
  rig: HumanoidRig,
  app: HumanoidAppearanceInput,
  animState: PlayerAnimState,
  animTime: number,
  x: number,
  y: number,
  z: number,
  groundY: number,
  facingDeg: number
): void {
  const desiredGlbWeapon: 'axe_battle' | 'hammer_war' | null =
    app.glbWeaponId ??
    (app.heldTool === ResourceItem.WOOD_AXE || app.heldTool === ResourceItem.IRON_TOOLS
      ? 'axe_battle'
      : app.heldTool === ResourceItem.STONE_PICK
        ? 'hammer_war'
        : null);
  const glbWeaponReady = desiredGlbWeapon && glbAssetManager.hasPropBundle(desiredGlbWeapon) ? 1 : 0;

  const key = [
    app.skinHex,
    app.tunicHex,
    app.accentHex,
    app.hairHex,
    app.eyeHex,
    app.bodyBuild,
    app.gender,
    app.attireStyle,
    app.hairStyle,
    app.facePreset,
    app.accessory,
    app.heldTool ?? 'none',
    desiredGlbWeapon ?? 'none',
    glbWeaponReady,
    app.isHero ? 1 : 0,
  ].join('|');

  if (rig.lastAppearanceKey !== key) {
    rig.lastAppearanceKey = key;
    rig.materials.skin.color.setHex(app.skinHex);
    rig.materials.tunic.color.setHex(app.tunicHex);
    rig.materials.cape.color.setHex(app.tunicHex).multiplyScalar(0.84);
    rig.materials.accent.color.setHex(app.accentHex);
    rig.materials.hair.color.setHex(app.hairHex);
    rig.materials.eye.color.setHex(app.eyeHex);

    const isChain = app.attireStyle === HeroAttireStyle.MILITIA_CHAIN;
    const attireMeta = HERO_ATTIRE_META[app.attireStyle];
    rig.materials.boot.color.setHex(isChain ? 0x616670 : 0x473021);
    rig.materials.boot.metalness = attireMeta.accentMetal ? 0.55 : 0.1;

    const showVest = app.isHero && app.attireStyle !== HeroAttireStyle.TRAVELER;
    rig.vestMesh.visible = showVest;
    rig.leftPauldron.visible = showVest;
    rig.rightPauldron.visible = showVest;
    if (showVest) {
      if (app.attireStyle === HeroAttireStyle.RANGER_LEATHER) {
        rig.materials.vest.color.setHex(0x573826);
        rig.materials.vest.metalness = 0.15;
      } else if (app.attireStyle === HeroAttireStyle.MILITIA_CHAIN) {
        rig.materials.vest.color.setHex(0x7a828f);
        rig.materials.vest.metalness = 0.72;
      } else {
        rig.materials.vest.color.setHex(app.tunicHex).multiplyScalar(0.75);
        rig.materials.vest.metalness = 0.3;
      }
    }

    rig.backpackMesh.visible = app.isHero;
    rig.capePivot.visible = app.isHero;

    rig.toolGlbContainer.clear();
    const glbWeaponMesh = desiredGlbWeapon
      ? glbAssetManager.instantiateWeaponGlbSync(
          desiredGlbWeapon,
          desiredGlbWeapon === 'axe_battle' ? 0.94 : 0.84
        )
      : null;
    if (glbWeaponMesh) {
      glbWeaponMesh.rotation.y = Math.PI * 0.5;
      rig.toolGlbContainer.add(glbWeaponMesh);
      rig.toolGroup.visible = true;
      rig.toolHandle.visible = false;
      rig.toolHeadMesh.visible = false;
    } else {
      rig.toolGroup.visible = app.heldTool !== null;
      rig.toolHandle.visible = app.heldTool !== null;
      rig.toolHeadMesh.visible = app.heldTool !== null;
      if (app.heldTool === ResourceItem.IRON_TOOLS) {
        rig.materials.toolHead.color.setHex(0xc2d1e0);
      } else {
        rig.materials.toolHead.color.setHex(0x8f949e);
      }
    }

    const jawWidth =
      app.facePreset === HeroFacePreset.RUGGED
        ? 0.43
        : app.facePreset === HeroFacePreset.NOBLE
          ? 0.38
          : app.facePreset === HeroFacePreset.MYSTIC
            ? 0.37
            : 0.4;
    rig.headSphere.scale.set(jawWidth, 0.44, 0.41);
    rig.beardMesh.visible =
      app.facePreset === HeroFacePreset.RUGGED && app.gender !== HeroGender.FEMALE;

    const bodyMeta = HERO_BODY_META[app.bodyBuild];
    const wScale = bodyMeta.widthScale * (app.gender === HeroGender.FEMALE ? 0.92 : 1.0);
    const hScale = bodyMeta.heightScale;
    rig.bodyPivot.scale.set(wScale, hScale, wScale);
    rig.shadowDisk.scale.set(0.82 * wScale, 0.03, 0.82 * wScale);

    rebuildHairAndAccessory(rig, app);
  }

  rig.materials.lamp.emissiveIntensity = app.isNight ? 1.2 : 0.45;
  rig.shadowDisk.visible = app.enableShadows;
  rig.selectionRing.visible = app.showSelectionRing;

  rig.root.position.set(x, y, z);
  rig.shadowDisk.position.y = Math.max(-0.4, groundY - y + 0.03);
  rig.selectionRing.position.y = Math.max(-0.4, groundY - y + 0.04);
  rig.bodyPivot.rotation.y = (facingDeg * Math.PI) / 180;

  const isCrouch = animState === PlayerAnimState.CROUCH;
  const freq =
    animState === PlayerAnimState.RUN
      ? 12.5
      : animState === PlayerAnimState.WALK
        ? 7.8
        : animState === PlayerAnimState.CROUCH
          ? 4.8
          : animState === PlayerAnimState.SWIM
            ? 6.5
            : animState === PlayerAnimState.GATHER
              ? 16
              : 2.1;
  const phase = animTime * freq;
  const deg2rad = Math.PI / 180;

  let legSwingDeg = 0;
  if (animState === PlayerAnimState.WALK) legSwingDeg = Math.sin(phase) * 28;
  else if (animState === PlayerAnimState.RUN) legSwingDeg = Math.sin(phase) * 46;
  else if (animState === PlayerAnimState.CROUCH) legSwingDeg = -32 + Math.sin(phase) * 10;
  else if (animState === PlayerAnimState.JUMP) legSwingDeg = 22;
  else if (animState === PlayerAnimState.FALL) legSwingDeg = -18;
  else if (animState === PlayerAnimState.LAND) legSwingDeg = 14;
  else if (animState === PlayerAnimState.SWIM) legSwingDeg = Math.sin(phase) * 24;

  let armSwingDeg = -legSwingDeg * 0.85;
  if (animState === PlayerAnimState.GATHER) armSwingDeg = -65 + Math.sin(phase) * 48;
  else if (animState === PlayerAnimState.SWIM) armSwingDeg = 70 + Math.cos(phase) * 32;
  else if (animState === PlayerAnimState.FALL) armSwingDeg = 125;
  else if (animState === PlayerAnimState.JUMP) armSwingDeg = 45;
  else if (animState === PlayerAnimState.CROUCH) armSwingDeg = -16 + Math.sin(phase) * 8;

  const breathBob =
    animState === PlayerAnimState.IDLE
      ? Math.sin(animTime * 2.2) * 0.018
      : animState === PlayerAnimState.RUN
        ? Math.abs(Math.sin(phase)) * 0.06
        : animState === PlayerAnimState.WALK
          ? Math.abs(Math.sin(phase)) * 0.03
          : animState === PlayerAnimState.CROUCH
            ? Math.abs(Math.sin(phase)) * 0.015
            : animState === PlayerAnimState.LAND
              ? -0.1
              : 0;

  const leanDeg =
    animState === PlayerAnimState.RUN
      ? 14
      : animState === PlayerAnimState.WALK
        ? 5
        : animState === PlayerAnimState.CROUCH
          ? 24
          : animState === PlayerAnimState.SWIM
            ? 32
            : animState === PlayerAnimState.LAND
              ? 10
              : 0;

  rig.bodyPivot.position.y = breathBob - (isCrouch ? 0.24 : 0);

  const lSwing = isCrouch ? legSwingDeg : legSwingDeg;
  const rSwing = isCrouch ? -32 - Math.sin(phase) * 10 : -legSwingDeg;

  rig.leftLegPivot.rotation.x = lSwing * deg2rad;
  rig.rightLegPivot.rotation.x = rSwing * deg2rad;
  rig.leftShinPivot.rotation.x = (isCrouch ? 52 : Math.max(0, -lSwing * 0.35)) * deg2rad;
  rig.rightShinPivot.rotation.x = (isCrouch ? 52 : Math.max(0, -rSwing * 0.35)) * deg2rad;

  rig.torsoGroup.rotation.x = leanDeg * deg2rad;
  rig.leftArmPivot.rotation.x = -armSwingDeg * deg2rad;
  rig.rightArmPivot.rotation.x = armSwingDeg * deg2rad;
  rig.capePivot.rotation.x =
    (10 + leanDeg + Math.abs(legSwingDeg) * 0.32 + Math.sin(animTime * 3.1) * 3.5) * deg2rad;
}
