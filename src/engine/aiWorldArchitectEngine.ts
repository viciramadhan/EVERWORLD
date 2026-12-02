import { VillagePolicy } from '../model/blueprintModels';
import {
  ArchitectState,
  BUILDING_TYPE_META,
  Building,
  BuildingType,
  CONSTRUCTION_STAGE_INFO,
  ConstructionProject,
  ConstructionStage,
  LifeStage,
  NpcEntity,
  OCCUPATION_INFO,
  Occupation,
  ResourceNode,
  RoadSegment,
  SettlementEconomy,
  getHousingCapacity,
} from '../model/worldModels';
import { NpcLifeSimulator } from './npcLifeSimulator';
import { ObjectRepairEngine } from './objectRepairEngine';
import { TerrainEngine } from './terrainEngine';

export interface ArchitectStepResult {
  architect: ArchitectState;
  buildings: Building[];
  roads: RoadSegment[];
  npcs: NpcEntity[];
  economy: SettlementEconomy;
  notification: string | null;
}

interface PlanCandidate {
  type: BuildingType;
  title: string;
  woodCost: number;
  stoneCost: number;
  isUpgrade?: boolean;
  targetBuilding?: Building | null;
  anchorX?: number;
  anchorZ?: number;
}

const CANDIDATE_OFFSETS: Array<[number, number]> = [
  [10, 10],
  [27, -8],
  [28, 9],
  [8, -11],
  [17, 14],
  [29, 1],
  [12, -15],
  [24, -15],
  [25, 15],
];

function defaultFurnitureFor(type: BuildingType): string[] {
  switch (type) {
    case BuildingType.WORKSHOP:
      return ['Meja Pertukangan', 'Tungku Tempa', 'Rak Alat'];
    case BuildingType.GRANARY:
      return ['Silo Gandum', 'Timbangan Hasil Bumi'];
    case BuildingType.GUARDHOUSE:
      return ['Menara Pengawas', 'Rak Tombak', 'Lentera Jaga'];
    case BuildingType.INN:
      return ['Meja Jamuan', 'Tempat Tidur Tamu', 'Perapian Hangat'];
    case BuildingType.AETHER_SPIRE:
      return ['Altar Kristal', 'Astrolabe Aether', 'Pustaka Rune'];
    case BuildingType.FORGE:
      return ['Tungku Baja', 'Paron Tempa', 'Rak Senjata'];
    case BuildingType.STORAGE_SHED:
      return ['Peti Kayu', 'Rak Logistik'];
    case BuildingType.CLINIC:
      return ['Meja Apotek Herbal', 'Ranjang Perawatan', 'Lemari Ramuan'];
    case BuildingType.CEMETERY:
      return ['Gerbang Batu', 'Pohon Kenangan', 'Batu Nisan'];
    case BuildingType.STARTER_HOUSE:
    case BuildingType.PLAYER_CABIN:
    case BuildingType.TOWNHOUSE:
      return ['Tempat Tidur', 'Meja Kayu', 'Perapian'];
    case BuildingType.TOWN_HALL:
    case BuildingType.CIVIC_HALL:
      return ['Meja Dewan', 'Peta Wilayah', 'Rak Arsip'];
    case BuildingType.SCHOOL:
      return ['Meja Belajar', 'Rak Pustaka', 'Papan Tulis'];
    case BuildingType.TEMPLE:
      return ['Altar Suci', 'Lentera Abadi', 'Bangku Doa'];
    case BuildingType.SHOP:
    case BuildingType.BAKERY:
      return ['Meja Dagang', 'Rak Barang', 'Oven Roti'];
    case BuildingType.TAVERN:
      return ['Meja Bar', 'Meja Jamuan', 'Perapian Hangat'];
    case BuildingType.WAREHOUSE:
    case BuildingType.MILL:
      return ['Peti Logistik', 'Mesin Penggiling', 'Karung Gandum'];
    default:
      return ['Lentera Minyak'];
  }
}

function restoreWorkers(npcs: NpcEntity[], workerIds: string[]): NpcEntity[] {
  return npcs.map((npc) => {
    if (!workerIds.includes(npc.id)) return npc;
    const restored =
      npc.previousOccupation === Occupation.BUILDER ? Occupation.FARMER : npc.previousOccupation;
    return {
      ...npc,
      occupation: restored,
      appearance: NpcLifeSimulator.appearanceForOccupation(
        npc.appearance,
        restored,
        npc.lifeStage
      ),
      memoryLog: [
        ...npc.memoryLog,
        `Kembali bekerja sebagai ${OCCUPATION_INFO[restored].displayName}.`,
      ].slice(-8),
    };
  });
}

function findValidatedSite(
  width: number,
  depth: number,
  buildings: Building[],
  nodes: ResourceNode[],
  anchorX = TerrainEngine.VILLAGE_CENTER_X,
  anchorZ = TerrainEngine.VILLAGE_CENTER_Z
): [number, number] | null {
  const isEverdale =
    Math.hypot(anchorX - TerrainEngine.VILLAGE_CENTER_X, anchorZ - TerrainEngine.VILLAGE_CENTER_Z) < 5;
  if (isEverdale) {
    for (const [dx, dz] of CANDIDATE_OFFSETS) {
      const cx = TerrainEngine.VILLAGE_CENTER_X + (dx - 18);
      const cz = TerrainEngine.VILLAGE_CENTER_Z + dz;
      if (TerrainEngine.isValidBuildSite(cx, cz, width, depth, buildings, nodes)) {
        return [cx, cz];
      }
    }
  }
  for (const radius of [6, 10, 14, 18, 22]) {
    for (let step = 0; step < 12; step++) {
      const ang = (step * Math.PI * 2) / 12;
      const cx = anchorX + Math.cos(ang) * radius;
      const cz = anchorZ + Math.sin(ang) * radius;
      if (TerrainEngine.isValidBuildSite(cx, cz, width, depth, buildings, nodes)) {
        return [cx, cz];
      }
    }
  }
  return null;
}

export const AiWorldArchitectEngine = {
  step(params: {
    architect: ArchitectState;
    buildings: Building[];
    roads: RoadSegment[];
    npcs: NpcEntity[];
    resourceNodes: ResourceNode[];
    economy: SettlementEconomy;
    dtSeconds: number;
    forceEvaluate?: boolean;
    unlockedTechIds?: string[];
    policy?: VillagePolicy;
  }): ArchitectStepResult {
    const {
      architect,
      buildings,
      roads,
      npcs,
      resourceNodes,
      economy,
      dtSeconds,
      forceEvaluate = false,
      unlockedTechIds = [],
      policy = VillagePolicy.BALANCED_CHARTER,
    } = params;

    let curArchitect = architect;
    const curBuildings = [...buildings];
    const curRoads = [...roads];
    let curNpcs = [...npcs];
    let curEconomy = economy;
    let notice: string | null = null;

    // 1. Advance active staged construction project
    const active = curArchitect.activeProject;
    if (active) {
      const workersAtSite = active.assignedWorkerIds.filter((wid) => {
        const w = curNpcs.find((n) => n.id === wid);
        return w !== undefined && Math.hypot(w.x - active.x, w.z - active.z) < 4.5;
      }).length;

      let techMult = unlockedTechIds.includes('tech_masonry_guild') ? 1.35 : 1.0;
      if (policy === VillagePolicy.BUILDER_DECREE) techMult *= 1.35;

      const speed = (0.085 + workersAtSite * 0.065) * techMult;
      const nextProgress = Math.min(1, active.progress + speed * dtSeconds);
      const nextStage =
        nextProgress >= 0.85
          ? ConstructionStage.FINISHING
          : nextProgress >= 0.55
            ? ConstructionStage.ROOFING
            : nextProgress >= 0.25
              ? ConstructionStage.FRAMING
              : ConstructionStage.FOUNDATION;

      if (nextProgress >= 1) {
        if (active.isUpgrade && active.targetBuildingId) {
          const bIdx = curBuildings.findIndex((b) => b.id === active.targetBuildingId);
          if (bIdx >= 0) {
            const old = curBuildings[bIdx];
            curBuildings[bIdx] = {
              ...old,
              level: old.level + 1,
              condition: 100,
              name: `${BUILDING_TYPE_META[old.type].displayName} Lv.${old.level + 1}`,
              furniture: [...old.furniture, 'Meja Kerja Lanjut'],
            };
          }
        } else {
          const inferredRegionId =
            active.x < -28
              ? 'reg_oakhaven'
              : active.x > 46
                ? 'reg_ironcrest'
                : 'reg_everdale';
          const newBld: Building = {
            id: `bld_ai_${active.id}`,
            type: active.buildingType,
            name: active.targetName,
            x: active.x,
            z: active.z,
            y: active.y,
            regionId: inferredRegionId,
            rotationDeg: 0,
            condition: 100,
            needsRepair: false,
            isRepaired: false,
            level: 1,
            ownerNpcIds: [],
            isPlayerBuilt: false,
            builtByArchitect: true,
            hasInterior: ![
              BuildingType.LANTERN_POST,
              BuildingType.CAMPFIRE,
              BuildingType.WELL,
              BuildingType.FARM,
            ].includes(active.buildingType),
            furniture: defaultFurnitureFor(active.buildingType),
          };
          curBuildings.push(newBld);

          const [hubX, hubZ] =
            inferredRegionId === 'reg_oakhaven'
              ? [-34, 14]
              : inferredRegionId === 'reg_ironcrest'
                ? [58, -14]
                : [TerrainEngine.VILLAGE_CENTER_X, TerrainEngine.VILLAGE_CENTER_Z];
          curRoads.push({
            id: `road_ai_${active.id}`,
            x1: active.x,
            z1: active.z,
            x2: hubX,
            z2: hubZ,
            width: 1.5,
            isBridge: false,
          });

          if (active.buildingType === BuildingType.LANTERN_POST) {
            [2.1, 4.2].forEach((ang, idx) => {
              const lx = TerrainEngine.VILLAGE_CENTER_X + Math.cos(ang) * 9.5;
              const lz = TerrainEngine.VILLAGE_CENTER_Z + Math.sin(ang) * 9.5;
              if (TerrainEngine.isValidBuildSite(lx, lz, 1.2, 1.2, curBuildings, resourceNodes)) {
                curBuildings.push({
                  id: `bld_ai_${active.id}_l${idx}`,
                  type: BuildingType.LANTERN_POST,
                  name: `Lentera Jalan #${idx + 2}`,
                  x: lx,
                  z: lz,
                  y: TerrainEngine.getHeight(lx, lz),
                  regionId: 'reg_everdale',
                  rotationDeg: 0,
                  condition: 100,
                  needsRepair: false,
                  isRepaired: false,
                  level: 1,
                  ownerNpcIds: [],
                  isPlayerBuilt: false,
                  builtByArchitect: true,
                  hasInterior: false,
                  furniture: [],
                });
              }
            });
          }
        }

        curNpcs = restoreWorkers(curNpcs, active.assignedWorkerIds);
        const logEntry = `Selesai membangun ${active.targetName} & mengembalikan kru pekerja.`;
        notice = `AI Architect: ${active.targetName} selesai dibangun!`;
        curArchitect = {
          ...curArchitect,
          statusLabel: `Konstruksi Selesai: ${active.targetName}`,
          activeProject: null,
          eventLog: [...curArchitect.eventLog, logEntry].slice(-14),
        };
      } else {
        const pct = Math.floor(nextProgress * 100);
        curArchitect = {
          ...curArchitect,
          statusLabel: `Membangun ${active.targetName} (${pct}% • ${CONSTRUCTION_STAGE_INFO[nextStage].displayName})`,
          activeProject: {
            ...active,
            progress: nextProgress,
            stage: nextStage,
          },
        };
      }

      return {
        architect: curArchitect,
        buildings: curBuildings,
        roads: curRoads,
        npcs: curNpcs,
        economy: curEconomy,
        notification: notice,
      };
    }

    // 2. Periodic deterministic decision evaluation
    const timer = curArchitect.evaluationTimer - dtSeconds;
    if (!forceEvaluate && timer > 0) {
      return {
        architect: { ...curArchitect, evaluationTimer: timer },
        buildings: curBuildings,
        roads: curRoads,
        npcs: curNpcs,
        economy: curEconomy,
        notification: null,
      };
    }

    const cycle = curArchitect.decisionCycle + 1;

    curNpcs = curNpcs.map((npc) => ({
      ...npc,
      appearance: NpcLifeSimulator.appearanceForOccupation(
        npc.appearance,
        npc.occupation,
        npc.lifeStage
      ),
    }));

    // Priority A: Repair damaged structure
    const damaged = curBuildings.find((b) => b.needsRepair || b.condition < 65);
    if (damaged && curEconomy.woodSupply >= 3 && curEconomy.stoneSupply >= 1) {
      const idx = curBuildings.findIndex((b) => b.id === damaged.id);
      curBuildings[idx] = ObjectRepairEngine.validateAndCompleteRepair(damaged);
      curEconomy = {
        ...curEconomy,
        woodSupply: curEconomy.woodSupply - 3,
        stoneSupply: curEconomy.stoneSupply - 1,
      };
      const msg = `Memperbaiki ${damaged.name} (3 Kayu, 1 Batu): atap diperbarui & tiang penyangga dipasang.`;
      notice = `AI Architect memperbaiki ${damaged.name}!`;
      return {
        architect: {
          ...curArchitect,
          decisionCycle: cycle,
          evaluationTimer: 18,
          repairedStarterHouse: true,
          statusLabel: `Perbaikan Selesai: ${damaged.name}`,
          eventLog: [...curArchitect.eventLog, msg].slice(-14),
        },
        buildings: curBuildings,
        roads: curRoads,
        npcs: curNpcs,
        economy: curEconomy,
        notification: notice,
      };
    }

    // Priority B: Utility-driven building & regional expansion
    const hasClinic = curBuildings.some((b) => b.type === BuildingType.CLINIC);
    const hasIllCitizen = curNpcs.some((n) => Boolean(n.diseaseState));
    const hasWorkshop = curBuildings.some((b) => b.type === BuildingType.WORKSHOP);
    const hasLanterns = curBuildings.some((b) => b.type === BuildingType.LANTERN_POST);
    const hasGranary = curBuildings.some((b) => b.type === BuildingType.GRANARY);
    const hasGuardhouse = curBuildings.some((b) => b.type === BuildingType.GUARDHOUSE);
    const hasInn = curBuildings.some((b) => b.type === BuildingType.INN);
    const hasAetherSpire = curBuildings.some((b) => b.type === BuildingType.AETHER_SPIRE);
    const workshopLv1 = curBuildings.find(
      (b) => b.type === BuildingType.WORKSHOP && b.level === 1
    );
    const upgradableCivic = curBuildings.find(
      (b) =>
        (b.type === BuildingType.GRANARY ||
          b.type === BuildingType.GUARDHOUSE ||
          b.type === BuildingType.FORGE) &&
        b.level < 3
    );
    const oakhavenCount = curBuildings.filter((b) => b.regionId === 'reg_oakhaven').length;
    const ironcrestCount = curBuildings.filter((b) => b.regionId === 'reg_ironcrest').length;
    const housingCap = getHousingCapacity(curBuildings);

    let plan: PlanCandidate | null = null;
    if (
      !hasClinic &&
      (hasIllCitizen || curEconomy.prosperity >= 46) &&
      curEconomy.woodSupply >= 10 &&
      curEconomy.stoneSupply >= 8
    ) {
      plan = { type: BuildingType.CLINIC, title: 'Klinik Herbal Everdale', woodCost: 10, stoneCost: 8 };
    } else if (
      !hasWorkshop &&
      curNpcs.length >= 8 &&
      curEconomy.prosperity >= 42 &&
      curEconomy.woodSupply >= 8 &&
      curEconomy.stoneSupply >= 6
    ) {
      plan = { type: BuildingType.WORKSHOP, title: 'Bengkel Kerja Everdale', woodCost: 8, stoneCost: 6 };
    } else if (
      hasWorkshop &&
      !hasLanterns &&
      curEconomy.prosperity >= 40 &&
      curEconomy.woodSupply >= 6 &&
      curEconomy.stoneSupply >= 3
    ) {
      plan = {
        type: BuildingType.LANTERN_POST,
        title: 'Jaringan Lentera Desa',
        woodCost: 6,
        stoneCost: 3,
      };
    } else if (!hasGranary && curEconomy.woodSupply >= 10 && curEconomy.stoneSupply >= 4) {
      plan = {
        type: BuildingType.GRANARY,
        title: 'Lumbung Pangan Desa',
        woodCost: 10,
        stoneCost: 4,
      };
    } else if (!hasGuardhouse && curEconomy.woodSupply >= 14 && curEconomy.stoneSupply >= 14) {
      plan = {
        type: BuildingType.GUARDHOUSE,
        title: 'Pos Penjaga & Menara',
        woodCost: 14,
        stoneCost: 14,
      };
    } else if (
      workshopLv1 &&
      curNpcs.length >= 10 &&
      curEconomy.prosperity >= 55 &&
      curEconomy.woodSupply >= 12 &&
      curEconomy.stoneSupply >= 8
    ) {
      plan = {
        type: BuildingType.WORKSHOP,
        title: 'Upgrade Bengkel Kerja Lv.2',
        woodCost: 12,
        stoneCost: 8,
        isUpgrade: true,
        targetBuilding: workshopLv1,
      };
    } else if (
      !hasInn &&
      curEconomy.prosperity >= 50 &&
      curEconomy.woodSupply >= 14 &&
      curEconomy.stoneSupply >= 10
    ) {
      plan = { type: BuildingType.INN, title: 'Penginapan Everdale', woodCost: 14, stoneCost: 10 };
    } else if (
      unlockedTechIds.includes('tech_aether_spire') &&
      !hasAetherSpire &&
      curEconomy.woodSupply >= 12 &&
      curEconomy.stoneSupply >= 16
    ) {
      plan = {
        type: BuildingType.AETHER_SPIRE,
        title: 'Menara Kristal Aetherion',
        woodCost: 12,
        stoneCost: 16,
      };
    } else if (oakhavenCount < 4 && curEconomy.woodSupply >= 5 && curEconomy.stoneSupply >= 2) {
      plan = {
        type: BuildingType.STORAGE_SHED,
        title: 'Gudang Pelabuhan Oakhaven',
        woodCost: 5,
        stoneCost: 2,
        anchorX: -40,
        anchorZ: 16,
      };
    } else if (ironcrestCount < 3 && curEconomy.woodSupply >= 7 && curEconomy.stoneSupply >= 10) {
      plan = {
        type: BuildingType.FORGE,
        title: 'Tungku Tambang Ironcrest',
        woodCost: 7,
        stoneCost: 10,
        anchorX: 56,
        anchorZ: -12,
      };
    } else if (
      upgradableCivic &&
      curEconomy.prosperity >= 60 &&
      curEconomy.woodSupply >= 12 &&
      curEconomy.stoneSupply >= 10
    ) {
      plan = {
        type: upgradableCivic.type,
        title: `Upgrade ${BUILDING_TYPE_META[upgradableCivic.type].displayName} Lv.${upgradableCivic.level + 1}`,
        woodCost: 12,
        stoneCost: 10,
        isUpgrade: true,
        targetBuilding: upgradableCivic,
      };
    } else if (
      curNpcs.length >= housingCap - 1 &&
      curEconomy.woodSupply >= 8 &&
      curEconomy.stoneSupply >= 4
    ) {
      const numHouses = curBuildings.filter((b) => b.type === BuildingType.STARTER_HOUSE).length + 1;
      plan = {
        type: BuildingType.STARTER_HOUSE,
        title: `Rumah Warga Baru #${numHouses}`,
        woodCost: 8,
        stoneCost: 4,
      };
    }

    if (plan) {
      const meta = BUILDING_TYPE_META[plan.type];
      const site: [number, number] | null =
        plan.isUpgrade && plan.targetBuilding
          ? [plan.targetBuilding.x, plan.targetBuilding.z]
          : findValidatedSite(
              meta.width,
              meta.depth,
              curBuildings,
              resourceNodes,
              plan.anchorX ?? TerrainEngine.VILLAGE_CENTER_X,
              plan.anchorZ ?? TerrainEngine.VILLAGE_CENTER_Z
            );

      if (site) {
        const workers = curNpcs
          .filter((n) => n.lifeStage === LifeStage.ADULT)
          .sort((a, b) => Math.hypot(a.x - site[0], a.z - site[1]) - Math.hypot(b.x - site[0], b.z - site[1]))
          .slice(0, 2);
        const workerIds = workers.map((w) => w.id);

        curNpcs = curNpcs.map((npc) =>
          workerIds.includes(npc.id)
            ? {
                ...npc,
                previousOccupation: npc.occupation,
                occupation: Occupation.BUILDER,
                appearance: NpcLifeSimulator.appearanceForOccupation(
                  npc.appearance,
                  Occupation.BUILDER,
                  npc.lifeStage
                ),
                memoryLog: [...npc.memoryLog, `Ditugaskan membangun ${plan!.title}.`].slice(-8),
              }
            : npc
        );

        curEconomy = {
          ...curEconomy,
          woodSupply: curEconomy.woodSupply - plan.woodCost,
          stoneSupply: curEconomy.stoneSupply - plan.stoneCost,
        };

        const project: ConstructionProject = {
          id: `proj_${cycle}_${plan.type.toLowerCase()}`,
          buildingType: plan.type,
          targetName: plan.title,
          x: site[0],
          z: site[1],
          y: TerrainEngine.getHeight(site[0], site[1]),
          progress: 0.02,
          stage: ConstructionStage.FOUNDATION,
          assignedWorkerIds: workerIds,
          woodCost: plan.woodCost,
          stoneCost: plan.stoneCost,
          isUpgrade: Boolean(plan.isUpgrade),
          targetBuildingId: plan.targetBuilding?.id ?? null,
        };

        const logMsg = `Memulai proyek ${plan.title} (${plan.woodCost} Kayu, ${plan.stoneCost} Batu) dengan ${workerIds.length} pekerja.`;
        notice = `AI Architect mulai membangun ${plan.title}!`;
        return {
          architect: {
            ...curArchitect,
            decisionCycle: cycle,
            evaluationTimer: 18,
            statusLabel: `Memulai: ${plan.title}`,
            activeProject: project,
            eventLog: [...curArchitect.eventLog, logMsg].slice(-14),
          },
          buildings: curBuildings,
          roads: curRoads,
          npcs: curNpcs,
          economy: curEconomy,
          notification: notice,
        };
      }
    }

    const statusMsg = !hasWorkshop
      ? 'Menunggu sumber daya Bengkel (butuh 8 Kayu, 6 Batu)'
      : !hasGranary
        ? 'Desa stabil • Menunggu bahan Lumbung (10 Kayu, 4 Batu)'
        : !hasGuardhouse
          ? 'Desa makmur • Memantau kebutuhan Pos Penjaga'
          : `Desa Everdale Seimbang • Siklus Evaluasi #${cycle}`;

    return {
      architect: {
        ...curArchitect,
        decisionCycle: cycle,
        evaluationTimer: 22,
        statusLabel: statusMsg,
      },
      buildings: curBuildings,
      roads: curRoads,
      npcs: curNpcs,
      economy: curEconomy,
      notification: null,
    };
  },
};
