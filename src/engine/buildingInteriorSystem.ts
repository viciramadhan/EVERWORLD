import {
  BUILDING_TYPE_META,
  Building,
  BuildingType,
  EverworldUiState,
  NpcEntity,
  Occupation,
  RoadSegment,
  getBuildingDepth,
  getBuildingWidth,
} from '../model/worldModels';
import { TerrainEngine } from './terrainEngine';

export type InteriorArchetype =
  | 'RESIDENT_HOME'
  | 'FARMER_HOME'
  | 'MERCHANT_SHOP'
  | 'BLACKSMITH_FORGE'
  | 'INN_TAVERN'
  | 'VILLAGE_HALL'
  | 'HERBAL_CLINIC'
  | 'GRANARY_BARN';

export type InteriorFurnitureKind =
  | 'BED'
  | 'TABLE'
  | 'CHAIR'
  | 'BENCH'
  | 'HEARTH'
  | 'WARDROBE'
  | 'SHELF'
  | 'RUG'
  | 'FORGE'
  | 'ANVIL'
  | 'QUENCH_BARREL'
  | 'WORKBENCH'
  | 'WEAPON_RACK'
  | 'MARKET_COUNTER'
  | 'CRATE'
  | 'BARREL'
  | 'CHEST'
  | 'GRAIN_SACK'
  | 'TOOL_RACK'
  | 'HAY_BALE'
  | 'CAULDRON'
  | 'APOTHECARY_DESK'
  | 'MAP_TABLE'
  | 'TAVERN_BAR';

export type InteriorInteractAction = 'REST' | 'CRAFT' | 'MARKET' | 'HEARTH';

export interface InteriorFurnitureItem {
  id: string;
  kind: InteriorFurnitureKind;
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  collidable: boolean;
  interactAction?: InteriorInteractAction;
  interactRadius?: number;
}

export interface InteriorNpcSlot {
  slotId: string;
  role: 'WORK' | 'REST' | 'SOCIAL' | 'QUEUE';
  x: number;
  z: number;
  facingDeg: number;
}

export interface InteriorRoomSpec {
  archetype: InteriorArchetype;
  titleLabel: string;
  ambientHex: number;
  floorHex: number;
  wallHex: number;
  trimHex: number;
  hearthLightHex: number;
  width: number;
  depth: number;
  height: number;
  entrySpawn: { x: number; z: number; facingAngle: number };
  exitDoor: { x: number; z: number; width: number; triggerRadius: number };
  furniture: InteriorFurnitureItem[];
  indoorSlots: InteriorNpcSlot[];
  windows: Array<{ side: 'NORTH' | 'EAST' | 'WEST'; offset: number; y: number }>;
}

export type ExteriorSlotRole = 'DOOR_ENTRY' | 'WORK' | 'QUEUE' | 'SOCIAL' | 'REST';

export interface ExteriorActivitySlot {
  slotId: string;
  buildingId: string;
  role: ExteriorSlotRole;
  x: number;
  z: number;
  facingDeg: number;
}

export interface BuildingDoorSpot {
  doorX: number;
  doorZ: number;
  approachX: number;
  approachZ: number;
  outwardX: number;
  outwardZ: number;
  facingDeg: number;
}

export type InteriorInteractable =
  | { kind: 'EXIT_DOOR'; label: string; dist: number }
  | { kind: 'NPC'; npcId: string; label: string; dist: number }
  | { kind: 'STATION'; action: InteriorInteractAction; label: string; dist: number };

const ENTERABLE_BUILDING_TYPES = new Set<BuildingType>([
  BuildingType.STARTER_HOUSE,
  BuildingType.PLAYER_CABIN,
  BuildingType.WORKSHOP,
  BuildingType.FORGE,
  BuildingType.MARKET,
  BuildingType.INN,
  BuildingType.CLINIC,
  BuildingType.GUARDHOUSE,
  BuildingType.GRANARY,
  BuildingType.TOWNHOUSE,
  BuildingType.SHOP,
  BuildingType.TAVERN,
  BuildingType.BAKERY,
  BuildingType.TOWN_HALL,
  BuildingType.SCHOOL,
  BuildingType.TEMPLE,
  BuildingType.WAREHOUSE,
  BuildingType.MILL,
  BuildingType.CIVIC_HALL,
]);

export function isEnterableBuildingType(type: BuildingType): boolean {
  return ENTERABLE_BUILDING_TYPES.has(type);
}

export function isEnterableBuilding(bld: Building): boolean {
  return bld.hasInterior !== false && ENTERABLE_BUILDING_TYPES.has(bld.type);
}

export function getInteriorArchetype(bld: Building, npcs?: NpcEntity[]): InteriorArchetype {
  switch (bld.type) {
    case BuildingType.FORGE:
    case BuildingType.WORKSHOP:
    case BuildingType.MILL:
      return 'BLACKSMITH_FORGE';
    case BuildingType.MARKET:
    case BuildingType.SHOP:
    case BuildingType.BAKERY:
      return 'MERCHANT_SHOP';
    case BuildingType.INN:
    case BuildingType.TAVERN:
      return 'INN_TAVERN';
    case BuildingType.GUARDHOUSE:
    case BuildingType.TOWN_HALL:
    case BuildingType.SCHOOL:
    case BuildingType.TEMPLE:
    case BuildingType.CIVIC_HALL:
      return 'VILLAGE_HALL';
    case BuildingType.CLINIC:
      return 'HERBAL_CLINIC';
    case BuildingType.GRANARY:
    case BuildingType.WAREHOUSE:
      return 'GRANARY_BARN';
    case BuildingType.STARTER_HOUSE:
    case BuildingType.PLAYER_CABIN:
    case BuildingType.TOWNHOUSE: {
      if (npcs && npcs.length > 0) {
        const residents = npcs.filter(
          (n) => n.homeBuildingId === bld.id || bld.ownerNpcIds.includes(n.id)
        );
        if (residents.some((r) => r.occupation === Occupation.FARMER)) {
          return 'FARMER_HOME';
        }
        if (residents.some((r) => r.occupation === Occupation.MERCHANT)) {
          return 'MERCHANT_SHOP';
        }
      }
      const lowerName = bld.name.toLowerCase();
      if (lowerName.includes('tani') || lowerName.includes('ladang') || lowerName.includes('farm')) {
        return 'FARMER_HOME';
      }
      return 'RESIDENT_HOME';
    }
    default:
      return 'RESIDENT_HOME';
  }
}

/**
 * Computes the exterior front door threshold and safe outside approach position,
 * aligned with the building's local +Z front facade rotated by rotationDeg.
 */
export function getBuildingDoorWorldSpot(bld: Building): BuildingDoorSpot {
  const meta = BUILDING_TYPE_META[bld.type];
  const rad = (bld.rotationDeg * Math.PI) / 180;
  // Local +Z rotates to (sin(rad), cos(rad)) in Three.js Y-up rotation
  const outwardX = Math.sin(rad);
  const outwardZ = Math.cos(rad);
  const halfFront = meta.depth * 0.5;
  const doorX = bld.x + outwardX * (halfFront + 0.35);
  const doorZ = bld.z + outwardZ * (halfFront + 0.35);
  const approachX = bld.x + outwardX * (halfFront + 1.45);
  const approachZ = bld.z + outwardZ * (halfFront + 1.45);
  // Facing inward toward the door
  const facingDeg = ((Math.atan2(-outwardX, -outwardZ) * 180) / Math.PI + 360) % 360;
  return {
    doorX,
    doorZ,
    approachX,
    approachZ,
    outwardX,
    outwardZ,
    facingDeg,
  };
}

export function getSafeBuildingExitSpot(
  bld: Building,
  buildings: Building[],
  roads: RoadSegment[]
): { x: number; y: number; z: number; facingAngle: number } {
  const door = getBuildingDoorWorldSpot(bld);
  const candidates: Array<[number, number]> = [
    [door.approachX, door.approachZ],
    [door.approachX + door.outwardX * 0.75, door.approachZ + door.outwardZ * 0.75],
    [door.approachX - door.outwardZ * 0.9, door.approachZ + door.outwardX * 0.9],
    [door.approachX + door.outwardZ * 0.9, door.approachZ - door.outwardX * 0.9],
  ];

  for (const [cx, cz] of candidates) {
    if (Math.abs(cx) > TerrainEngine.WORLD_MAX - 2 || Math.abs(cz) > TerrainEngine.WORLD_MAX - 2) {
      continue;
    }
    const nearby = TerrainEngine.queryNearbyBuildings(cx, cz, 12, buildings);
    const blocked = nearby.some((other) =>
      TerrainEngine.isPointInsideBuilding(cx, cz, other, 0.35)
    );
    const groundY = TerrainEngine.getHeight(cx, cz);
    const surfaceY = TerrainEngine.getSurfaceHeight(cx, cz, roads);
    const onBridge = surfaceY > groundY + 0.12;
    if (!blocked && (onBridge || groundY >= TerrainEngine.WATER_LEVEL + 0.15)) {
      return {
        x: cx,
        y: surfaceY,
        z: cz,
        facingAngle: Math.atan2(door.outwardZ, door.outwardX),
      };
    }
  }

  const [sx, sz] = TerrainEngine.getSafeBuildingApproachSpot(bld, buildings, roads, 0, 1.5);
  return {
    x: sx,
    y: TerrainEngine.getSurfaceHeight(sx, sz, roads),
    z: sz,
    facingAngle: Math.atan2(door.outwardZ, door.outwardX),
  };
}

export function isPlayerNearBuildingDoor(px: number, pz: number, bld: Building): boolean {
  if (!isEnterableBuilding(bld)) return false;
  const door = getBuildingDoorWorldSpot(bld);
  const distToDoor = Math.hypot(px - door.doorX, pz - door.doorZ);
  if (distToDoor <= 2.95) return true;
  const distToApproach = Math.hypot(px - door.approachX, pz - door.approachZ);
  if (distToApproach <= 2.55) return true;
  const halfMax = Math.max(getBuildingWidth(bld), getBuildingDepth(bld)) * 0.5;
  const distToCenter = Math.hypot(px - bld.x, pz - bld.z);
  return distToCenter <= halfMax + 2.15;
}

/**
 * Generates deterministic, well-spaced, walkable exterior slots for a building so multiple NPCs
 * targeting the same market/inn/forge/house never stack on one coordinate.
 */
export function getBuildingExteriorSlots(
  bld: Building,
  buildings: Building[],
  roads: RoadSegment[]
): ExteriorActivitySlot[] {
  const door = getBuildingDoorWorldSpot(bld);
  const rightX = -door.outwardZ;
  const rightZ = door.outwardX;
  const hw = getBuildingWidth(bld) * 0.5;
  const hd = getBuildingDepth(bld) * 0.5;

  const rawDefs: Array<{
    suffix: string;
    role: ExteriorSlotRole;
    forward: number;
    lateral: number;
    faceOffsetDeg: number;
  }> = [
    { suffix: 'door_entry', role: 'DOOR_ENTRY', forward: hd + 1.35, lateral: 0.0, faceOffsetDeg: 0 },
    { suffix: 'work_0', role: 'WORK', forward: hd + 1.65, lateral: -1.65, faceOffsetDeg: 15 },
    { suffix: 'work_1', role: 'WORK', forward: hd + 1.65, lateral: 1.65, faceOffsetDeg: -15 },
    { suffix: 'work_2', role: 'WORK', forward: 0.25, lateral: hw + 1.75, faceOffsetDeg: -90 },
    { suffix: 'work_3', role: 'WORK', forward: 0.25, lateral: -(hw + 1.75), faceOffsetDeg: 90 },
    { suffix: 'queue_0', role: 'QUEUE', forward: hd + 2.85, lateral: -0.95, faceOffsetDeg: 10 },
    { suffix: 'queue_1', role: 'QUEUE', forward: hd + 3.05, lateral: 0.85, faceOffsetDeg: -10 },
    { suffix: 'queue_2', role: 'QUEUE', forward: hd + 4.35, lateral: -0.1, faceOffsetDeg: 0 },
    { suffix: 'social_0', role: 'SOCIAL', forward: hd + 2.45, lateral: -2.45, faceOffsetDeg: 55 },
    { suffix: 'social_1', role: 'SOCIAL', forward: hd + 2.45, lateral: 2.45, faceOffsetDeg: -55 },
    { suffix: 'rest_0', role: 'REST', forward: -(hd + 1.65), lateral: 0.9, faceOffsetDeg: 180 },
  ];

  const slots: ExteriorActivitySlot[] = [];
  for (const def of rawDefs) {
    const sx = bld.x + door.outwardX * def.forward + rightX * def.lateral;
    const sz = bld.z + door.outwardZ * def.forward + rightZ * def.lateral;
    if (
      Math.abs(sx) > TerrainEngine.WORLD_MAX - 2 ||
      Math.abs(sz) > TerrainEngine.WORLD_MAX - 2
    ) {
      continue;
    }
    const nearby = TerrainEngine.queryNearbyBuildings(sx, sz, 12, buildings);
    const insideAny = nearby.some((other) =>
      TerrainEngine.isPointInsideBuilding(sx, sz, other, 0.35)
    );
    const groundY = TerrainEngine.getHeight(sx, sz);
    const surfaceY = TerrainEngine.getSurfaceHeight(sx, sz, roads);
    const onBridge = surfaceY > groundY + 0.12;
    if (insideAny || (!onBridge && groundY < TerrainEngine.WATER_LEVEL + 0.12)) {
      continue;
    }
    slots.push({
      slotId: `${bld.id}:${def.suffix}`,
      buildingId: bld.id,
      role: def.role,
      x: sx,
      z: sz,
      facingDeg: (door.facingDeg + def.faceOffsetDeg + 360) % 360,
    });
  }

  if (slots.length === 0) {
    const [fx, fz] = TerrainEngine.getSafeBuildingApproachSpot(bld, buildings, roads, 0, 1.5);
    slots.push({
      slotId: `${bld.id}:door_entry`,
      buildingId: bld.id,
      role: 'DOOR_ENTRY',
      x: fx,
      z: fz,
      facingDeg: door.facingDeg,
    });
  }

  return slots;
}

/**
 * Generates static, spaced conversation spots around a settlement square so evening socializing
 * does not chase a continuously orbiting angle.
 */
export function getPlazaSocialSlots(
  centerX: number,
  centerZ: number,
  buildings: Building[],
  roads: RoadSegment[],
  regionKey: string
): ExteriorActivitySlot[] {
  const ringOffsets: Array<[number, number, number]> = [
    [-4.6, -2.4, 55],
    [-3.1, -3.5, 225],
    [4.4, -2.6, 305],
    [3.0, -3.8, 130],
    [-4.8, 2.8, 120],
    [-3.3, 3.9, 300],
    [4.6, 2.9, 235],
    [3.1, 4.1, 55],
    [0.0, 5.2, 180],
    [0.0, -5.2, 0],
    [-6.4, 0.2, 90],
    [6.4, -0.2, 270],
  ];

  const slots: ExteriorActivitySlot[] = [];
  for (let i = 0; i < ringOffsets.length; i++) {
    const [ox, oz, deg] = ringOffsets[i];
    const sx = centerX + ox;
    const sz = centerZ + oz;
    const nearbyBlds = TerrainEngine.queryNearbyBuildings(sx, sz, 12, buildings);
    const insideAny = nearbyBlds.some((b) => TerrainEngine.isPointInsideBuilding(sx, sz, b, 0.4));
    const groundY = TerrainEngine.getHeight(sx, sz);
    const surfaceY = TerrainEngine.getSurfaceHeight(sx, sz, roads);
    const onBridge = surfaceY > groundY + 0.12;
    if (insideAny || (!onBridge && groundY < TerrainEngine.WATER_LEVEL + 0.15)) {
      continue;
    }
    slots.push({
      slotId: `plaza_${regionKey}:${i}`,
      buildingId: `plaza_${regionKey}`,
      role: 'SOCIAL',
      x: sx,
      z: sz,
      facingDeg: deg,
    });
  }
  return slots;
}

/**
 * Discrete, walkable guard patrol checkpoints per region (replaces continuously spinning angle).
 */
export function getGuardPatrolWaypoints(
  regionId: string,
  centerX: number,
  centerZ: number,
  buildings: Building[],
  roads: RoadSegment[]
): Array<[number, number]> {
  const rawPoints: Array<[number, number]> =
    regionId === 'reg_everdale'
      ? [
          [16.0, -9.5], // Guardhouse / North village entrance
          [11.5, -2.5], // Western plaza / Starter house road
          [14.5, 5.5], // South plaza / Farm overlook
          [24.5, 4.0], // Market / Tavern east flank
          [23.5, -5.5], // Forge / Workshop road
        ]
      : [
          [centerX - 7.5, centerZ - 4.5],
          [centerX + 7.5, centerZ - 4.5],
          [centerX + 7.5, centerZ + 5.5],
          [centerX - 7.5, centerZ + 5.5],
        ];

  const valid: Array<[number, number]> = [];
  for (const [wx, wz] of rawPoints) {
    const nearbyBlds = TerrainEngine.queryNearbyBuildings(wx, wz, 12, buildings);
    const blocked = nearbyBlds.some((b) => TerrainEngine.isPointInsideBuilding(wx, wz, b, 0.55));
    const groundY = TerrainEngine.getHeight(wx, wz);
    const surfaceY = TerrainEngine.getSurfaceHeight(wx, wz, roads);
    const onBridge = surfaceY > groundY + 0.12;
    if (!blocked && (onBridge || groundY >= TerrainEngine.WATER_LEVEL + 0.15)) {
      valid.push([wx, wz]);
    }
  }
  if (valid.length === 0) {
    valid.push([centerX + 4.5, centerZ + 4.5], [centerX - 4.5, centerZ - 4.5]);
  }
  return valid;
}

/**
 * Complete 3D room blueprint per building archetype:
 * Local coordinate convention:
 * - Room centered at (0, 0, 0), floor at y = 0
 * - Entrance / exit door is on the SOUTH wall (+Z = +depth/2)
 * - Player enters near (0, +depth/2 - 1.25) facing NORTH (-PI/2)
 */
export function getInteriorRoomSpec(archetype: InteriorArchetype): InteriorRoomSpec {
  switch (archetype) {
    case 'FARMER_HOME':
      return {
        archetype,
        titleLabel: 'Rumah Petani',
        ambientHex: 0x3b2c1e,
        floorHex: 0x7b5836,
        wallHex: 0xd8cab2,
        trimHex: 0x563922,
        hearthLightHex: 0xffa852,
        width: 8.8,
        depth: 7.8,
        height: 3.8,
        entrySpawn: { x: 0, z: 2.55, facingAngle: -Math.PI / 2 },
        exitDoor: { x: 0, z: 3.78, width: 1.5, triggerRadius: 1.45 },
        windows: [
          { side: 'NORTH', offset: 0, y: 2.0 },
          { side: 'EAST', offset: -0.4, y: 2.0 },
          { side: 'WEST', offset: 0.4, y: 2.0 },
        ],
        furniture: [
          { id: 'rug_center', kind: 'RUG', label: 'Karpet Tenun', x: -0.1, z: 0.2, w: 3.0, d: 2.2, rotY: 0, collidable: false },
          { id: 'bed_nw', kind: 'BED', label: 'Tempat Tidur Kayu', x: -2.85, z: -2.35, w: 2.1, d: 1.5, rotY: 0, collidable: true, interactAction: 'REST', interactRadius: 2.3 },
          { id: 'hearth_n', kind: 'HEARTH', label: 'Perapian Batu', x: 0.0, z: -3.28, w: 2.0, d: 1.0, rotY: 0, collidable: true, interactAction: 'HEARTH', interactRadius: 2.3 },
          { id: 'table_mid', kind: 'TABLE', label: 'Meja Makan Kayu', x: -0.4, z: -0.1, w: 1.85, d: 1.1, rotY: 0, collidable: true },
          { id: 'chair_1', kind: 'CHAIR', label: 'Kursi Kayu', x: -0.4, z: 0.85, w: 0.6, d: 0.6, rotY: Math.PI, collidable: true },
          { id: 'chair_2', kind: 'CHAIR', label: 'Kursi Kayu', x: -0.4, z: -1.05, w: 0.6, d: 0.6, rotY: 0, collidable: true },
          { id: 'sacks_ne', kind: 'GRAIN_SACK', label: 'Karung Gandum Panen', x: 2.95, z: -2.55, w: 1.4, d: 1.2, rotY: 0.25, collidable: true },
          { id: 'tool_rack_e', kind: 'TOOL_RACK', label: 'Rak Peralatan Ladang', x: 3.72, z: -0.2, w: 0.75, d: 1.8, rotY: -Math.PI / 2, collidable: true, interactAction: 'CRAFT', interactRadius: 2.2 },
          { id: 'crates_se', kind: 'CRATE', label: 'Peti Hasil Bumi', x: 3.05, z: 2.25, w: 1.15, d: 1.15, rotY: 0.15, collidable: true },
          { id: 'barrel_sw', kind: 'BARREL', label: 'Tong Air & Benih', x: -3.45, z: 2.35, w: 0.9, d: 0.9, rotY: 0, collidable: true },
        ],
        indoorSlots: [
          { slotId: 'in_work_0', role: 'WORK', x: 2.1, z: -0.2, facingDeg: 90 },
          { slotId: 'in_rest_0', role: 'REST', x: -1.6, z: -2.1, facingDeg: 180 },
          { slotId: 'in_social_0', role: 'SOCIAL', x: 0.9, z: 0.6, facingDeg: 315 },
          { slotId: 'in_social_1', role: 'SOCIAL', x: -1.9, z: 0.7, facingDeg: 45 },
        ],
      };

    case 'BLACKSMITH_FORGE':
      return {
        archetype,
        titleLabel: 'Bengkel & Tungku Tempa',
        ambientHex: 0x312018,
        floorHex: 0x5c5852,
        wallHex: 0x7b756d,
        trimHex: 0x3b2d24,
        hearthLightHex: 0xff6e2b,
        width: 9.6,
        depth: 8.2,
        height: 4.2,
        entrySpawn: { x: 0, z: 2.75, facingAngle: -Math.PI / 2 },
        exitDoor: { x: 0, z: 3.98, width: 1.65, triggerRadius: 1.5 },
        windows: [
          { side: 'EAST', offset: 0.6, y: 2.2 },
          { side: 'WEST', offset: 0.6, y: 2.2 },
        ],
        furniture: [
          { id: 'forge_n', kind: 'FORGE', label: 'Tungku Tempa Baja', x: -1.2, z: -3.25, w: 2.6, d: 1.35, rotY: 0, collidable: true, interactAction: 'CRAFT', interactRadius: 2.6 },
          { id: 'anvil_mid', kind: 'ANVIL', label: 'Paron Besi', x: -0.9, z: -0.65, w: 1.1, d: 0.85, rotY: 0.2, collidable: true, interactAction: 'CRAFT', interactRadius: 2.3 },
          { id: 'quench_barrel', kind: 'QUENCH_BARREL', label: 'Tong Pendingin Baja', x: 0.95, z: -1.55, w: 0.95, d: 0.95, rotY: 0, collidable: true },
          { id: 'workbench_e', kind: 'WORKBENCH', label: 'Meja Kerja Pande Besi', x: 3.55, z: -0.35, w: 1.25, d: 2.5, rotY: 0, collidable: true, interactAction: 'CRAFT', interactRadius: 2.3 },
          { id: 'weapon_rack_w', kind: 'WEAPON_RACK', label: 'Rak Senjata & Perkakas', x: -4.1, z: -0.4, w: 0.85, d: 2.2, rotY: Math.PI / 2, collidable: true },
          { id: 'ore_crates_ne', kind: 'CRATE', label: 'Peti Bijih & Batang Besi', x: 3.15, z: -2.9, w: 1.4, d: 1.15, rotY: -0.18, collidable: true },
          { id: 'coal_barrel_sw', kind: 'BARREL', label: 'Tong Arang Tempa', x: -3.55, z: 2.45, w: 0.95, d: 0.95, rotY: 0, collidable: true },
          { id: 'finished_crates_se', kind: 'CRATE', label: 'Peti Barang Jadi', x: 3.35, z: 2.4, w: 1.25, d: 1.1, rotY: 0.22, collidable: true },
        ],
        indoorSlots: [
          { slotId: 'in_work_0', role: 'WORK', x: -0.9, z: 0.55, facingDeg: 0 },
          { slotId: 'in_work_1', role: 'WORK', x: 2.0, z: -0.35, facingDeg: 90 },
          { slotId: 'in_queue_0', role: 'QUEUE', x: 0.8, z: 1.45, facingDeg: 330 },
          { slotId: 'in_rest_0', role: 'REST', x: -2.6, z: 1.35, facingDeg: 45 },
        ],
      };

    case 'MERCHANT_SHOP':
      return {
        archetype,
        titleLabel: 'Toko & Ruang Niaga',
        ambientHex: 0x3b2f21,
        floorHex: 0x86613e,
        wallHex: 0xdfd3be,
        trimHex: 0x5c3e24,
        hearthLightHex: 0xffc168,
        width: 9.4,
        depth: 8.2,
        height: 4.0,
        entrySpawn: { x: 0, z: 2.75, facingAngle: -Math.PI / 2 },
        exitDoor: { x: 0, z: 3.98, width: 1.6, triggerRadius: 1.5 },
        windows: [
          { side: 'NORTH', offset: 0, y: 2.1 },
          { side: 'EAST', offset: 0.3, y: 2.1 },
          { side: 'WEST', offset: 0.3, y: 2.1 },
        ],
        furniture: [
          { id: 'rug_shop', kind: 'RUG', label: 'Karpet Niaga', x: 0, z: 0.85, w: 3.4, d: 2.4, rotY: 0, collidable: false },
          { id: 'counter_n', kind: 'MARKET_COUNTER', label: 'Meja Kasir & Dagangan', x: 0.0, z: -1.45, w: 3.4, d: 1.05, rotY: 0, collidable: true, interactAction: 'MARKET', interactRadius: 2.5 },
          { id: 'shelf_nw', kind: 'SHELF', label: 'Rak Rempah & Barang', x: -3.25, z: -3.45, w: 2.2, d: 0.75, rotY: 0, collidable: true },
          { id: 'shelf_ne', kind: 'SHELF', label: 'Rak Tekstil & Perkakas', x: 3.25, z: -3.45, w: 2.2, d: 0.75, rotY: 0, collidable: true },
          { id: 'crates_w', kind: 'CRATE', label: 'Peti Stok Dagangan', x: -3.75, z: -0.35, w: 1.25, d: 1.85, rotY: 0.08, collidable: true },
          { id: 'barrels_e', kind: 'BARREL', label: 'Tong Minyak & Gandum', x: 3.75, z: -0.45, w: 1.1, d: 1.8, rotY: 0, collidable: true },
          { id: 'coin_chest', kind: 'CHEST', label: 'Peti Perbendaharaan', x: 0.0, z: -3.35, w: 1.25, d: 0.85, rotY: 0, collidable: true, interactAction: 'MARKET', interactRadius: 2.2 },
          { id: 'crates_se', kind: 'CRATE', label: 'Peti Pengiriman', x: 3.45, z: 2.45, w: 1.15, d: 1.1, rotY: -0.2, collidable: true },
          { id: 'sacks_sw', kind: 'GRAIN_SACK', label: 'Karung Tepung', x: -3.4, z: 2.35, w: 1.2, d: 1.05, rotY: 0.25, collidable: true },
        ],
        indoorSlots: [
          { slotId: 'in_work_0', role: 'WORK', x: 0.0, z: -2.45, facingDeg: 180 },
          { slotId: 'in_queue_0', role: 'QUEUE', x: -0.85, z: -0.1, facingDeg: 0 },
          { slotId: 'in_queue_1', role: 'QUEUE', x: 0.95, z: 0.0, facingDeg: 0 },
          { slotId: 'in_social_0', role: 'SOCIAL', x: -2.15, z: 1.4, facingDeg: 60 },
          { slotId: 'in_rest_0', role: 'REST', x: 2.2, z: 1.3, facingDeg: 300 },
        ],
      };

    case 'INN_TAVERN':
      return {
        archetype,
        titleLabel: 'Penginapan & Kedai Desa',
        ambientHex: 0x3b281a,
        floorHex: 0x6f4d2f,
        wallHex: 0xd6c3a5,
        trimHex: 0x4b301c,
        hearthLightHex: 0xff9f45,
        width: 11.4,
        depth: 9.4,
        height: 4.4,
        entrySpawn: { x: 0, z: 3.35, facingAngle: -Math.PI / 2 },
        exitDoor: { x: 0, z: 4.58, width: 1.75, triggerRadius: 1.55 },
        windows: [
          { side: 'NORTH', offset: -2.2, y: 2.2 },
          { side: 'EAST', offset: 0.2, y: 2.2 },
          { side: 'WEST', offset: 0.2, y: 2.2 },
        ],
        furniture: [
          { id: 'rug_inn', kind: 'RUG', label: 'Karpet Ruang Tamu', x: 0, z: 1.0, w: 4.2, d: 2.8, rotY: 0, collidable: false },
          { id: 'tavern_bar', kind: 'TAVERN_BAR', label: 'Meja Bar Kedai', x: 2.65, z: -2.25, w: 3.6, d: 1.1, rotY: 0, collidable: true, interactAction: 'MARKET', interactRadius: 2.6 },
          { id: 'hearth_inn', kind: 'HEARTH', label: 'Perapian Hangat', x: -4.95, z: -0.4, w: 1.15, d: 2.4, rotY: Math.PI / 2, collidable: true, interactAction: 'HEARTH', interactRadius: 2.5 },
          { id: 'bed_alcove', kind: 'BED', label: 'Ranjang Tamu', x: -3.75, z: -3.45, w: 2.2, d: 1.55, rotY: 0, collidable: true, interactAction: 'REST', interactRadius: 2.5 },
          { id: 'table_w', kind: 'TABLE', label: 'Meja Jamuan Barat', x: -2.15, z: 0.75, w: 2.0, d: 1.15, rotY: 0, collidable: true },
          { id: 'bench_w1', kind: 'BENCH', label: 'Bangku Kedai', x: -2.15, z: 1.75, w: 1.75, d: 0.55, rotY: 0, collidable: true },
          { id: 'table_e', kind: 'TABLE', label: 'Meja Jamuan Timur', x: 2.55, z: 1.1, w: 2.0, d: 1.15, rotY: 0, collidable: true },
          { id: 'bench_e1', kind: 'BENCH', label: 'Bangku Kedai', x: 2.55, z: 2.1, w: 1.75, d: 0.55, rotY: 0, collidable: true },
          { id: 'barrels_ne', kind: 'BARREL', label: 'Tong Minuman & Sari Buah', x: 4.75, z: -3.65, w: 1.25, d: 1.35, rotY: 0, collidable: true },
          { id: 'shelf_bar', kind: 'SHELF', label: 'Rak Gelas & Roti', x: 2.6, z: -4.15, w: 2.8, d: 0.75, rotY: 0, collidable: true },
        ],
        indoorSlots: [
          { slotId: 'in_work_0', role: 'WORK', x: 2.65, z: -3.25, facingDeg: 180 },
          { slotId: 'in_social_0', role: 'SOCIAL', x: -2.15, z: -0.35, facingDeg: 180 },
          { slotId: 'in_social_1', role: 'SOCIAL', x: 2.55, z: -0.05, facingDeg: 180 },
          { slotId: 'in_social_2', role: 'SOCIAL', x: -3.55, z: -0.35, facingDeg: 270 },
          { slotId: 'in_queue_0', role: 'QUEUE', x: 1.55, z: -1.1, facingDeg: 35 },
          { slotId: 'in_rest_0', role: 'REST', x: -2.05, z: -3.15, facingDeg: 270 },
        ],
      };

    case 'VILLAGE_HALL':
      return {
        archetype,
        titleLabel: 'Balai & Pos Penjaga Desa',
        ambientHex: 0x2b2d34,
        floorHex: 0x6f6c66,
        wallHex: 0xc2bcb0,
        trimHex: 0x4b3b2c,
        hearthLightHex: 0xffb35c,
        width: 10.2,
        depth: 8.6,
        height: 4.2,
        entrySpawn: { x: 0, z: 2.95, facingAngle: -Math.PI / 2 },
        exitDoor: { x: 0, z: 4.18, width: 1.7, triggerRadius: 1.5 },
        windows: [
          { side: 'NORTH', offset: 0, y: 2.2 },
          { side: 'EAST', offset: -0.2, y: 2.2 },
          { side: 'WEST', offset: -0.2, y: 2.2 },
        ],
        furniture: [
          { id: 'rug_hall', kind: 'RUG', label: 'Karpet Balai Desa', x: 0, z: 0.2, w: 3.6, d: 3.2, rotY: 0, collidable: false },
          { id: 'map_table', kind: 'MAP_TABLE', label: 'Meja Peta Strategi Wilayah', x: 0.0, z: -0.45, w: 2.5, d: 1.55, rotY: 0, collidable: true },
          { id: 'weapon_rack_n', kind: 'WEAPON_RACK', label: 'Rak Tombak & Perisai', x: -3.45, z: -3.55, w: 2.2, d: 0.8, rotY: 0, collidable: true },
          { id: 'hearth_hall', kind: 'HEARTH', label: 'Perapian Balai', x: 0.0, z: -3.72, w: 2.1, d: 1.0, rotY: 0, collidable: true, interactAction: 'HEARTH', interactRadius: 2.4 },
          { id: 'bunk_ne', kind: 'BED', label: 'Ranjang Jaga', x: 3.55, z: -3.15, w: 2.1, d: 1.45, rotY: 0, collidable: true, interactAction: 'REST', interactRadius: 2.4 },
          { id: 'chest_w', kind: 'CHEST', label: 'Peti Logistik Penjaga', x: -4.15, z: 1.25, w: 1.15, d: 1.45, rotY: Math.PI / 2, collidable: true },
          { id: 'bench_e', kind: 'BENCH', label: 'Bangku Pertemuan', x: 3.85, z: 1.15, w: 0.75, d: 2.1, rotY: Math.PI / 2, collidable: true },
        ],
        indoorSlots: [
          { slotId: 'in_work_0', role: 'WORK', x: 0.0, z: -1.75, facingDeg: 180 },
          { slotId: 'in_social_0', role: 'SOCIAL', x: -1.9, z: -0.35, facingDeg: 90 },
          { slotId: 'in_social_1', role: 'SOCIAL', x: 1.9, z: -0.35, facingDeg: 270 },
          { slotId: 'in_rest_0', role: 'REST', x: 2.2, z: -2.6, facingDeg: 90 },
        ],
      };

    case 'HERBAL_CLINIC':
      return {
        archetype,
        titleLabel: 'Klinik Herbal & Peracik',
        ambientHex: 0x2a362e,
        floorHex: 0x8a6d4b,
        wallHex: 0xe3dccb,
        trimHex: 0x4f6148,
        hearthLightHex: 0xffe08a,
        width: 8.8,
        depth: 7.8,
        height: 3.9,
        entrySpawn: { x: 0, z: 2.55, facingAngle: -Math.PI / 2 },
        exitDoor: { x: 0, z: 3.78, width: 1.5, triggerRadius: 1.45 },
        windows: [
          { side: 'NORTH', offset: 0, y: 2.0 },
          { side: 'EAST', offset: 0, y: 2.0 },
          { side: 'WEST', offset: 0, y: 2.0 },
        ],
        furniture: [
          { id: 'rug_clinic', kind: 'RUG', label: 'Karpet Linen', x: 0, z: 0.5, w: 2.8, d: 2.2, rotY: 0, collidable: false },
          { id: 'cauldron_n', kind: 'CAULDRON', label: 'Kuali Ramuan Herbal', x: -0.65, z: -2.55, w: 1.15, d: 1.15, rotY: 0, collidable: true, interactAction: 'CRAFT', interactRadius: 2.3 },
          { id: 'apothecary_desk', kind: 'APOTHECARY_DESK', label: 'Meja Peracik Obat', x: 1.45, z: -2.55, w: 2.0, d: 1.0, rotY: 0, collidable: true, interactAction: 'CRAFT', interactRadius: 2.3 },
          { id: 'bed_patient_1', kind: 'BED', label: 'Ranjang Rawat', x: -3.05, z: -0.45, w: 2.0, d: 1.35, rotY: 0, collidable: true, interactAction: 'REST', interactRadius: 2.4 },
          { id: 'shelf_herbs', kind: 'SHELF', label: 'Rak Ramuan & Botol', x: 3.75, z: -0.35, w: 0.75, d: 2.3, rotY: -Math.PI / 2, collidable: true },
          { id: 'crates_herbs', kind: 'CRATE', label: 'Peti Tanaman Obat', x: 3.15, z: 2.2, w: 1.15, d: 1.05, rotY: 0.12, collidable: true },
        ],
        indoorSlots: [
          { slotId: 'in_work_0', role: 'WORK', x: 0.9, z: -1.4, facingDeg: 0 },
          { slotId: 'in_rest_0', role: 'REST', x: -1.55, z: -0.45, facingDeg: 270 },
          { slotId: 'in_queue_0', role: 'QUEUE', x: 1.35, z: 0.95, facingDeg: 340 },
        ],
      };

    case 'GRANARY_BARN':
      return {
        archetype,
        titleLabel: 'Lumbung & Gudang Desa',
        ambientHex: 0x382d1f,
        floorHex: 0x7a5c39,
        wallHex: 0xb99c74,
        trimHex: 0x523921,
        hearthLightHex: 0xffc773,
        width: 9.2,
        depth: 8.2,
        height: 4.2,
        entrySpawn: { x: 0, z: 2.75, facingAngle: -Math.PI / 2 },
        exitDoor: { x: 0, z: 3.98, width: 1.7, triggerRadius: 1.5 },
        windows: [
          { side: 'EAST', offset: 0, y: 2.2 },
          { side: 'WEST', offset: 0, y: 2.2 },
        ],
        furniture: [
          { id: 'hay_nw', kind: 'HAY_BALE', label: 'Tumpukan Jerami', x: -3.15, z: -2.65, w: 2.1, d: 1.65, rotY: 0.15, collidable: true },
          { id: 'sacks_ne', kind: 'GRAIN_SACK', label: 'Karung Gandum Desa', x: 3.05, z: -2.55, w: 2.0, d: 1.65, rotY: -0.1, collidable: true },
          { id: 'crates_w', kind: 'CRATE', label: 'Peti Logistik', x: -3.55, z: 0.65, w: 1.35, d: 1.85, rotY: 0, collidable: true },
          { id: 'barrels_e', kind: 'BARREL', label: 'Tong Persediaan', x: 3.55, z: 0.75, w: 1.25, d: 1.75, rotY: 0, collidable: true },
          { id: 'workbench_n', kind: 'WORKBENCH', label: 'Meja Sortir Panen', x: 0.0, z: -3.1, w: 2.2, d: 1.0, rotY: 0, collidable: true, interactAction: 'CRAFT', interactRadius: 2.3 },
        ],
        indoorSlots: [
          { slotId: 'in_work_0', role: 'WORK', x: 0.0, z: -1.8, facingDeg: 0 },
          { slotId: 'in_work_1', role: 'WORK', x: -1.65, z: 0.6, facingDeg: 270 },
          { slotId: 'in_queue_0', role: 'QUEUE', x: 1.65, z: 0.85, facingDeg: 90 },
        ],
      };

    case 'RESIDENT_HOME':
    default:
      return {
        archetype: 'RESIDENT_HOME',
        titleLabel: 'Rumah Warga',
        ambientHex: 0x382a1e,
        floorHex: 0x825d3a,
        wallHex: 0xdfd3be,
        trimHex: 0x583a22,
        hearthLightHex: 0xffaa55,
        width: 8.4,
        depth: 7.6,
        height: 3.8,
        entrySpawn: { x: 0, z: 2.45, facingAngle: -Math.PI / 2 },
        exitDoor: { x: 0, z: 3.68, width: 1.5, triggerRadius: 1.45 },
        windows: [
          { side: 'NORTH', offset: 1.6, y: 2.0 },
          { side: 'EAST', offset: 0.2, y: 2.0 },
          { side: 'WEST', offset: -0.2, y: 2.0 },
        ],
        furniture: [
          { id: 'rug_home', kind: 'RUG', label: 'Karpet Ruang', x: 0.1, z: 0.35, w: 2.9, d: 2.1, rotY: 0, collidable: false },
          { id: 'bed_nw', kind: 'BED', label: 'Tempat Tidur', x: -2.7, z: -2.25, w: 2.05, d: 1.45, rotY: 0, collidable: true, interactAction: 'REST', interactRadius: 2.35 },
          { id: 'hearth_n', kind: 'HEARTH', label: 'Perapian Hangat', x: 0.2, z: -3.18, w: 1.9, d: 0.95, rotY: 0, collidable: true, interactAction: 'HEARTH', interactRadius: 2.3 },
          { id: 'wardrobe_ne', kind: 'WARDROBE', label: 'Lemari Pakaian Kayu', x: 3.05, z: -2.85, w: 1.35, d: 0.85, rotY: 0, collidable: true },
          { id: 'table_mid', kind: 'TABLE', label: 'Meja Makan', x: 0.55, z: 0.2, w: 1.75, d: 1.05, rotY: 0, collidable: true },
          { id: 'chair_s', kind: 'CHAIR', label: 'Kursi Kayu', x: 0.55, z: 1.08, w: 0.58, d: 0.58, rotY: Math.PI, collidable: true },
          { id: 'chair_n', kind: 'CHAIR', label: 'Kursi Kayu', x: 0.55, z: -0.68, w: 0.58, d: 0.58, rotY: 0, collidable: true },
          { id: 'shelf_w', kind: 'SHELF', label: 'Rak Buku & Keramik', x: -3.62, z: 0.75, w: 0.72, d: 1.85, rotY: Math.PI / 2, collidable: true },
          { id: 'chest_se', kind: 'CHEST', label: 'Peti Simpan', x: 2.95, z: 2.25, w: 1.15, d: 0.8, rotY: -0.15, collidable: true },
        ],
        indoorSlots: [
          { slotId: 'in_rest_0', role: 'REST', x: -1.45, z: -1.95, facingDeg: 270 },
          { slotId: 'in_social_0', role: 'SOCIAL', x: -0.95, z: 0.35, facingDeg: 90 },
          { slotId: 'in_social_1', role: 'SOCIAL', x: 2.05, z: 0.35, facingDeg: 270 },
          { slotId: 'in_work_0', role: 'WORK', x: 0.25, z: -1.95, facingDeg: 0 },
        ],
      };
  }
}

/**
 * Resolves smooth sliding collision inside an interior room against walls and solid furniture.
 */
export function resolveInteriorPlayerMovement(
  px: number,
  pz: number,
  dx: number,
  dz: number,
  spec: InteriorRoomSpec,
  playerRadius = 0.42
): { x: number; z: number } {
  const minX = -spec.width * 0.5 + playerRadius + 0.14;
  const maxX = spec.width * 0.5 - playerRadius - 0.14;
  const minZ = -spec.depth * 0.5 + playerRadius + 0.14;
  const maxZ = spec.depth * 0.5 - playerRadius - 0.14;

  const hitsFurniture = (tx: number, tz: number): boolean => {
    for (const item of spec.furniture) {
      if (!item.collidable) continue;
      const hx = item.w * 0.5 + playerRadius;
      const hz = item.d * 0.5 + playerRadius;
      if (Math.abs(tx - item.x) < hx && Math.abs(tz - item.z) < hz) {
        return true;
      }
    }
    return false;
  };

  let nx = Math.max(minX, Math.min(maxX, px + dx));
  if (hitsFurniture(nx, pz)) {
    nx = px;
  }

  let nz = Math.max(minZ, Math.min(maxZ, pz + dz));
  if (hitsFurniture(nx, nz)) {
    nz = pz;
  }

  return { x: nx, z: nz };
}

/**
 * Clamps interior 3D camera strictly inside walls and ceiling to prevent wall clipping.
 */
export function clampInteriorCameraPosition(
  targetX: number,
  targetY: number,
  targetZ: number,
  camX: number,
  camY: number,
  camZ: number,
  spec: InteriorRoomSpec
): [number, number, number] {
  const wallPad = 0.48;
  const minX = -spec.width * 0.5 + wallPad;
  const maxX = spec.width * 0.5 - wallPad;
  const minZ = -spec.depth * 0.5 + wallPad;
  const maxZ = spec.depth * 0.5 - wallPad;
  const minY = 0.85;
  const maxY = spec.height - 0.45;

  // March along ray from target -> desired cam to find earliest wall intersection
  let t = 1.0;
  const vx = camX - targetX;
  const vy = camY - targetY;
  const vz = camZ - targetZ;

  if (vx > 0.0001 && camX > maxX) t = Math.min(t, (maxX - targetX) / vx);
  if (vx < -0.0001 && camX < minX) t = Math.min(t, (minX - targetX) / vx);
  if (vz > 0.0001 && camZ > maxZ) t = Math.min(t, (maxZ - targetZ) / vz);
  if (vz < -0.0001 && camZ < minZ) t = Math.min(t, (minZ - targetZ) / vz);
  if (vy > 0.0001 && camY > maxY) t = Math.min(t, (maxY - targetY) / vy);
  if (vy < -0.0001 && camY < minY) t = Math.min(t, (minY - targetY) / vy);

  t = Math.max(0.18, Math.min(1.0, t));
  const sx = Math.max(minX, Math.min(maxX, targetX + vx * t));
  const sy = Math.max(minY, Math.min(maxY, targetY + vy * t));
  const sz = Math.max(minZ, Math.min(maxZ, targetZ + vz * t));
  return [sx, sy, sz];
}

/**
 * Assigns stable indoor coordinates for NPCs currently inside a building.
 */
export function getIndoorNpcTransform(
  _npc: NpcEntity,
  indexInRoom: number,
  spec: InteriorRoomSpec
): { x: number; z: number; facingDeg: number } {
  if (spec.indoorSlots.length === 0) {
    return { x: 0, z: 0, facingDeg: 180 };
  }
  const slot = spec.indoorSlots[indexInRoom % spec.indoorSlots.length];
  const ringOffset = Math.floor(indexInRoom / spec.indoorSlots.length);
  const jitterX = ringOffset === 0 ? 0 : (indexInRoom % 2 === 0 ? 0.55 : -0.55);
  const jitterZ = ringOffset === 0 ? 0 : 0.45 * ringOffset;
  const clamped = resolveInteriorPlayerMovement(slot.x, slot.z, jitterX, jitterZ, spec, 0.35);
  return {
    x: clamped.x,
    z: clamped.z,
    facingDeg: slot.facingDeg,
  };
}

/**
 * Finds the highest-priority interactive object inside the active building interior.
 */
export function getInteriorNearbyInteractable(
  px: number,
  pz: number,
  bld: Building,
  spec: InteriorRoomSpec,
  indoorNpcs: NpcEntity[]
): InteriorInteractable | null {
  const exitDist = Math.hypot(px - spec.exitDoor.x, pz - spec.exitDoor.z);
  if (exitDist <= spec.exitDoor.triggerRadius) {
    return { kind: 'EXIT_DOOR', label: `Keluar dari ${bld.name}`, dist: exitDist };
  }

  let bestNpc: { npc: NpcEntity; dist: number } | null = null;
  for (let i = 0; i < indoorNpcs.length; i++) {
    const npc = indoorNpcs[i];
    const pos = getIndoorNpcTransform(npc, i, spec);
    const d = Math.hypot(px - pos.x, pz - pos.z);
    if (d <= 2.35 && (!bestNpc || d < bestNpc.dist)) {
      bestNpc = { npc, dist: d };
    }
  }
  if (bestNpc) {
    return {
      kind: 'NPC',
      npcId: bestNpc.npc.id,
      label: `Bicara dengan ${bestNpc.npc.name}`,
      dist: bestNpc.dist,
    };
  }

  let bestStation: { item: InteriorFurnitureItem; dist: number } | null = null;
  for (const item of spec.furniture) {
    if (!item.interactAction) continue;
    const radius = item.interactRadius ?? 2.25;
    const d = Math.hypot(px - item.x, pz - item.z);
    if (d <= radius && (!bestStation || d < bestStation.dist)) {
      bestStation = { item, dist: d };
    }
  }
  if (bestStation && bestStation.item.interactAction) {
    const verb =
      bestStation.item.interactAction === 'REST'
        ? 'Beristirahat di'
        : bestStation.item.interactAction === 'CRAFT'
          ? 'Gunakan'
          : bestStation.item.interactAction === 'MARKET'
            ? 'Berdagang di'
            : 'Hangatkan diri di';
    return {
      kind: 'STATION',
      action: bestStation.item.interactAction,
      label: `${verb} ${bestStation.item.label}`,
      dist: bestStation.dist,
    };
  }

  return null;
}

/**
 * Unified interaction hint for both outdoor exploration (including door entry prompts)
 * and interior exploration (exit door, indoor NPCs, furniture stations).
 */
export function getContextualInteractionHint(state: EverworldUiState): string | null {
  if (state.activeInteriorBuildingId) {
    const bld = state.buildings.find((b) => b.id === state.activeInteriorBuildingId);
    if (!bld) return 'Keluar Bangunan';
    const spec = getInteriorRoomSpec(getInteriorArchetype(bld, state.npcs));
    const indoorNpcs = state.npcs.filter((n) => n.insideBuildingId === bld.id);
    const target = getInteriorNearbyInteractable(
      state.player.x,
      state.player.z,
      bld,
      spec,
      indoorNpcs
    );
    return target ? target.label : null;
  }

  // Outdoor door proximity check (prioritized when right at an enterable door)
  const px = state.player.x;
  const pz = state.player.z;
  let nearestDoorBld: Building | null = null;
  let nearestDoorDist = 999;
  for (const b of state.buildings) {
    if (!isEnterableBuilding(b)) continue;
    const door = getBuildingDoorWorldSpot(b);
    const d = Math.min(
      Math.hypot(px - door.doorX, pz - door.doorZ),
      Math.hypot(px - door.approachX, pz - door.approachZ)
    );
    if (d < nearestDoorDist) {
      nearestDoorDist = d;
      nearestDoorBld = b;
    }
  }

  if (nearestDoorBld && nearestDoorDist <= 2.45) {
    if (nearestDoorBld.needsRepair) {
      return `Perbaiki ${nearestDoorBld.name}`;
    }
    return `Masuk ke ${nearestDoorBld.name}`;
  }

  return null;
}
