import {
  CemeteryState,
  DAYS_PER_HUMAN_YEAR,
  DeceasedCitizenRecord,
  GraveRecord,
} from '../model/lifeModels';
import { Building, BuildingType, NpcEntity, WorldTimeState } from '../model/worldModels';
import { TerrainEngine } from './terrainEngine';

export const CEMETERY_BUILDING_ID = 'bld_everdale_cemetery';

export const BurialAndLegacyEngine = {
  createInitialCemeteryState(buildings: Building[]): CemeteryState {
    const cem = buildings.find((b) => b.type === BuildingType.CEMETERY);
    return {
      cemeteryBuildingId: cem?.id ?? CEMETERY_BUILDING_ID,
      capacity: 48,
      nextPlotIndex: 0,
      graves: [],
      deceasedRecords: [],
    };
  },

  ensureCemeteryBuilding(buildings: Building[]): Building[] {
    if (buildings.some((b) => b.type === BuildingType.CEMETERY)) {
      return buildings;
    }
    const cx = 31;
    const cz = 14;
    const cemetery: Building = {
      id: CEMETERY_BUILDING_ID,
      type: BuildingType.CEMETERY,
      name: 'Pemakaman Lembah Everdale',
      x: cx,
      z: cz,
      y: TerrainEngine.getHeight(cx, cz),
      regionId: 'reg_everdale',
      rotationDeg: 0,
      condition: 100,
      needsRepair: false,
      isRepaired: false,
      level: 1,
      ownerNpcIds: [],
      isPlayerBuilt: false,
      builtByArchitect: false,
      hasInterior: false,
      furniture: ['Gerbang Batu', 'Pohon Kenangan', 'Batu Nisan'],
    };
    return [...buildings, cemetery];
  },

  computePlotPosition(
    cemeteryBuilding: Building | undefined,
    plotIndex: number
  ): { x: number; z: number } {
    const baseX = cemeteryBuilding?.x ?? 31;
    const baseZ = cemeteryBuilding?.z ?? 14;
    const col = plotIndex % 6;
    const row = Math.floor(plotIndex / 6) % 8;
    const x = baseX - 2.25 + col * 0.9;
    const z = baseZ - 2.45 + row * 0.72;
    return { x, z };
  },

  recordDeathAndBurial(params: {
    cemetery: CemeteryState;
    npc: NpcEntity;
    allNpcs: NpcEntity[];
    buildings: Building[];
    time: WorldTimeState;
    causeOfDeath: string;
  }): {
    cemetery: CemeteryState;
    grave: GraveRecord;
    deceasedRecord: DeceasedCitizenRecord;
    alreadyRecorded: boolean;
    chronicleTitle: string;
    chronicleDetail: string;
  } {
    const { cemetery, npc, allNpcs, buildings, time, causeOfDeath } = params;

    // Duplicate prevention: never create a second grave or record for the same npcId
    const existingGrave = cemetery.graves.find((g) => g.npcId === npc.id);
    const existingDeceased = cemetery.deceasedRecords.find((d) => d.id === npc.id);
    if (existingGrave && existingDeceased) {
      return {
        cemetery,
        grave: existingGrave,
        deceasedRecord: existingDeceased,
        alreadyRecorded: true,
        chronicleTitle: '',
        chronicleDetail: '',
      };
    }

    const cemeteryBld =
      buildings.find((b) => b.id === cemetery.cemeteryBuildingId) ??
      buildings.find((b) => b.type === BuildingType.CEMETERY);
    const plotIndex = cemetery.nextPlotIndex;
    const pos = this.computePlotPosition(cemeteryBld, plotIndex);

    const birthYear =
      npc.birthYear ??
      Math.max(1, time.year - Math.floor(npc.ageYears / (120 / DAYS_PER_HUMAN_YEAR)));
    const birthDay = npc.birthDay ?? 1;

    const partnerName = npc.partnerId
      ? allNpcs.find((n) => n.id === npc.partnerId)?.name ??
        cemetery.deceasedRecords.find((d) => d.id === npc.partnerId)?.name ??
        null
      : null;
    const childrenNames = npc.childrenIds
      .map(
        (cid) =>
          allNpcs.find((n) => n.id === cid)?.name ??
          cemetery.deceasedRecords.find((d) => d.id === cid)?.name
      )
      .filter((x): x is string => Boolean(x));

    const familyParts: string[] = [];
    if (partnerName) familyParts.push(`Pasangan: ${partnerName}`);
    if (childrenNames.length > 0) familyParts.push(`Anak: ${childrenNames.join(', ')}`);
    const familySummary =
      familyParts.length > 0 ? familyParts.join(' • ') : 'Warga terhormat Everdale';

    const graveId = `grave_${npc.id}`;
    const grave: GraveRecord = {
      id: graveId,
      npcId: npc.id,
      name: npc.name,
      birthYear,
      birthDay,
      deathYear: time.year,
      deathDay: time.day,
      ageAtDeath: npc.ageYears,
      causeOfDeath,
      occupation: npc.occupation,
      familySummary,
      cemeteryBuildingId: cemeteryBld?.id ?? cemetery.cemeteryBuildingId,
      plotIndex,
      x: pos.x,
      z: pos.z,
      inscription: `Mengenang ${npc.name} (${npc.ageYears} th) • Wafat Tahun ${time.year}, Hari ${time.day} (${causeOfDeath})`,
    };

    const deceasedRecord: DeceasedCitizenRecord = {
      id: npc.id,
      name: npc.name,
      birthYear,
      birthDay,
      deathYear: time.year,
      deathDay: time.day,
      ageAtDeath: npc.ageYears,
      causeOfDeath,
      lastOccupation: npc.occupation,
      partnerId: npc.partnerId,
      parentIds: [...npc.parentIds],
      childrenIds: [...npc.childrenIds],
      graveId,
    };

    const nextCemetery: CemeteryState = {
      ...cemetery,
      cemeteryBuildingId: cemeteryBld?.id ?? cemetery.cemeteryBuildingId,
      capacity: Math.max(cemetery.capacity, plotIndex + 8),
      nextPlotIndex: plotIndex + 1,
      graves: [...cemetery.graves, grave],
      deceasedRecords: [...cemetery.deceasedRecords, deceasedRecord],
    };

    return {
      cemetery: nextCemetery,
      grave,
      deceasedRecord,
      alreadyRecorded: false,
      chronicleTitle: `Pemakaman ${npc.name}`,
      chronicleDetail: `${npc.name} (${npc.ageYears} th) dimakamkan di ${cemeteryBld?.name ?? 'Pemakaman Desa'} akibat ${causeOfDeath}.`,
    };
  },
};
