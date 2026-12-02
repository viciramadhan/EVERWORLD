import {
  CemeteryState,
  DAYS_PER_HUMAN_YEAR,
  DiseaseStage,
  HUMAN_LIFECYCLE_STAGE_DISPLAY,
  HumanLifecycleStage,
} from '../model/lifeModels';
import {
  Building,
  BuildingType,
  LifeStage,
  NpcAccessory,
  NpcAppearance,
  NpcEntity,
  NpcLodTier,
  OCCUPATION_INFO,
  Occupation,
  Personality,
  WorldTimeState,
  getHousingCapacity,
} from '../model/worldModels';
import { BurialAndLegacyEngine } from './BurialAndLegacyEngine';
import { clamp } from './EcosystemEngine';
import { recordNpcMemory } from './npcIntelligenceEngine';
import { SeededRandom } from './prng';
import { TerrainEngine } from './terrainEngine';

const CHILD_NAMES = [
  'Nadia',
  'Kiran',
  'Raka',
  'Tania',
  'Damar',
  'Lira',
  'Bima',
  'Alya',
  'Fajar',
  'Raya',
  'Galih',
  'Sena',
];

export function computeHumanLifecycleStage(ageYears: number, isAlive = true): HumanLifecycleStage {
  if (!isAlive) return HumanLifecycleStage.DECEASED;
  if (ageYears < 1) return HumanLifecycleStage.NEWBORN;
  if (ageYears < 4) return HumanLifecycleStage.INFANT;
  if (ageYears < 12) return HumanLifecycleStage.CHILD;
  if (ageYears < 18) return HumanLifecycleStage.ADOLESCENT;
  if (ageYears < 26) return HumanLifecycleStage.YOUNG_ADULT;
  if (ageYears < 45) return HumanLifecycleStage.ADULT;
  if (ageYears < 60) return HumanLifecycleStage.MIDDLE_AGED;
  return HumanLifecycleStage.ELDERLY;
}

export function coarseLifeStageFromDetailed(detailed: HumanLifecycleStage): LifeStage {
  switch (detailed) {
    case HumanLifecycleStage.NEWBORN:
    case HumanLifecycleStage.INFANT:
    case HumanLifecycleStage.CHILD:
      return LifeStage.CHILD;
    case HumanLifecycleStage.ADOLESCENT:
      return LifeStage.STUDENT;
    case HumanLifecycleStage.ELDERLY:
    case HumanLifecycleStage.DECEASED:
      return LifeStage.ELDER;
    default:
      return LifeStage.ADULT;
  }
}

export function appearanceForNpc(
  base: NpcAppearance,
  occupation: Occupation,
  lifeStage: LifeStage
): NpcAppearance {
  const effectiveRole =
    lifeStage === LifeStage.CHILD || lifeStage === LifeStage.STUDENT
      ? Occupation.STUDENT
      : occupation;
  let accessory = NpcAccessory.NONE;
  switch (effectiveRole) {
    case Occupation.FARMER:
      accessory = NpcAccessory.STRAW_HAT;
      break;
    case Occupation.WOODCUTTER:
    case Occupation.BLACKSMITH:
      accessory = NpcAccessory.WORK_HAT;
      break;
    case Occupation.MINER:
      accessory = NpcAccessory.MINER_LAMP_HELMET;
      break;
    case Occupation.MERCHANT:
      accessory = NpcAccessory.MERCHANT_SASH;
      break;
    case Occupation.BUILDER:
      accessory = NpcAccessory.BUILDER_HARD_HAT;
      break;
    case Occupation.STUDENT:
      accessory = NpcAccessory.STUDENT_SATCHEL;
      break;
    case Occupation.GUARD:
      accessory = NpcAccessory.GUARD_CREST;
      break;
    default:
      accessory = NpcAccessory.NONE;
      break;
  }
  const occInfo = OCCUPATION_INFO[effectiveRole];
  return {
    ...base,
    outfitPrimaryHex: occInfo.primaryColorHex,
    outfitAccentHex: occInfo.accentColorHex,
    accessory,
  };
}

export function initializeHumanDefaults(
  npc: NpcEntity,
  buildings: Building[],
  time: WorldTimeState
): NpcEntity {
  const biologicalAgeDays =
    npc.biologicalAgeDays ?? npc.ageYears * DAYS_PER_HUMAN_YEAR + 1;
  const ageYears = Math.max(0, Math.floor(biologicalAgeDays / DAYS_PER_HUMAN_YEAR));
  const detailed =
    npc.detailedLifeStage ?? computeHumanLifecycleStage(ageYears, (npc.health ?? 100) > 0);
  const home = buildings.find((b) => b.id === npc.homeBuildingId);

  return {
    ...npc,
    ageYears,
    biologicalAgeDays,
    detailedLifeStage: detailed,
    health: npc.health ?? (detailed === HumanLifecycleStage.ELDERLY ? 84 : 96),
    maxHealth: npc.maxHealth ?? 100,
    birthYear:
      npc.birthYear ??
      Math.max(1, time.year - Math.floor(biologicalAgeDays / 120)),
    birthDay: npc.birthDay ?? 1,
    familyId: npc.familyId ?? npc.householdId,
    occupationHistory: npc.occupationHistory ?? [
      { occupation: npc.occupation, startYear: 1, startDay: 1 },
    ],
    residenceHistory: npc.residenceHistory ?? [
      {
        buildingId: npc.homeBuildingId,
        buildingName: home?.name ?? 'Rumah Warga',
        regionId: npc.homeRegionId,
        moveYear: 1,
        moveDay: 1,
      },
    ],
    educationLevel:
      npc.educationLevel ??
      (ageYears < 6 ? 0 : ageYears < 16 ? 1 : 2),
    isPregnant: npc.isPregnant ?? false,
    pregnancyDaysRemaining: npc.pregnancyDaysRemaining ?? 0,
    birthCooldownDays: npc.birthCooldownDays ?? 0,
    diseaseState: npc.diseaseState ?? null,
    causeOfDeath: npc.causeOfDeath ?? null,
    burialRecordId: npc.burialRecordId ?? null,
  };
}

export const HumanLifeEngine = {
  stepHumans(params: {
    npcs: NpcEntity[];
    buildings: Building[];
    cemetery: CemeteryState;
    time: WorldTimeState;
    foodSupply: number;
    waterQualityAvg: number;
    deltaDays: number;
    rng: SeededRandom;
  }): {
    npcs: NpcEntity[];
    cemetery: CemeteryState;
    foodSupply: number;
    births: number;
    deaths: number;
    gravesAdded: number;
    events: string[];
    chronicleEvents: Array<{ title: string; detail: string; category: 'SOCIETY' | 'ECOLOGY' }>;
  } {
    const {
      npcs,
      buildings,
      cemetery,
      time,
      foodSupply,
      waterQualityAvg,
      deltaDays,
      rng,
    } = params;

    if (deltaDays <= 0) {
      return {
        npcs,
        cemetery,
        foodSupply,
        births: 0,
        deaths: 0,
        gravesAdded: 0,
        events: [],
        chronicleEvents: [],
      };
    }

    let curCemetery = cemetery;
    let curFood = foodSupply;
    const events: string[] = [];
    const chronicleEvents: Array<{ title: string; detail: string; category: 'SOCIETY' | 'ECOLOGY' }> = [];
    let births = 0;
    let deaths = 0;
    let gravesAdded = 0;

    const hasClinic = buildings.some((b) => b.type === BuildingType.CLINIC && b.condition > 30);
    const living: NpcEntity[] = [];
    const deadCitizens: Array<{ npc: NpcEntity; cause: string }> = [];

    // 1. Aging, education, occupation transitions, retirement, health & mortality check
    for (const rawNpc of npcs) {
      const npc = initializeHumanDefaults(rawNpc, buildings, time);

      // Already dead from prior step, DiseaseEngine, or NaturalDisasterEngine -> never heal or age
      if (
        (npc.health ?? 100) <= 0 ||
        npc.detailedLifeStage === HumanLifecycleStage.DECEASED ||
        npc.diseaseState?.stage === DiseaseStage.DECEASED
      ) {
        const finalCause = npc.causeOfDeath ?? 'Sakit Berat';
        deadCitizens.push({
          npc: {
            ...npc,
            health: 0,
            detailedLifeStage: HumanLifecycleStage.DECEASED,
            isPregnant: false,
            pregnancyDaysRemaining: 0,
            causeOfDeath: finalCause,
          },
          cause: finalCause,
        });
        continue;
      }

      const nextBioDays = (npc.biologicalAgeDays ?? 0) + deltaDays;
      const newAge = Math.floor(nextBioDays / DAYS_PER_HUMAN_YEAR);
      const prevDetailed = npc.detailedLifeStage ?? computeHumanLifecycleStage(npc.ageYears, true);

      let nextHealth = npc.health ?? 96;
      let causeOfDeath: string | null = npc.causeOfDeath ?? null;

      // Baseline health changes from hunger, water quality, clinic & aging
      if (npc.hunger < 12 && curFood <= 0) {
        nextHealth -= 14 * deltaDays;
        if (nextHealth <= 0 && !causeOfDeath) causeOfDeath = 'Kelaparan';
      } else if (waterQualityAvg < 0.35) {
        nextHealth -= 6 * deltaDays;
      } else if (!npc.diseaseState || npc.diseaseState.stage !== DiseaseStage.INFECTED) {
        const healRate = hasClinic ? 6 : 3;
        nextHealth = clamp(nextHealth + healRate * deltaDays, 0, npc.maxHealth ?? 100);
      }

      // Natural mortality in elderly years
      if (nextHealth > 0 && newAge >= 88) {
        nextHealth = 0;
        causeOfDeath = 'Usia Lanjut';
      } else if (nextHealth > 0 && newAge >= 70) {
        const ageMortalityProb = (0.008 + (newAge - 70) * 0.004) * deltaDays;
        if (rng.nextFloat() < ageMortalityProb) {
          nextHealth = 0;
          causeOfDeath = 'Usia Lanjut';
        }
      }

      if (nextHealth <= 0) {
        const finalCause = causeOfDeath ?? 'Sakit Berat';
        deadCitizens.push({
          npc: {
            ...npc,
            ageYears: newAge,
            biologicalAgeDays: nextBioDays,
            health: 0,
            detailedLifeStage: HumanLifecycleStage.DECEASED,
            isPregnant: false,
            pregnancyDaysRemaining: 0,
            causeOfDeath: finalCause,
          },
          cause: finalCause,
        });
        continue;
      }

      const newDetailed = computeHumanLifecycleStage(newAge, true);
      const newCoarseStage = coarseLifeStageFromDetailed(newDetailed);

      let nextOcc = npc.occupation;
      let nextOccHist = npc.occupationHistory ?? [];
      let nextEdu = npc.educationLevel ?? 1;
      let nextMemory = npc.memoryLog;

      if (
        (newDetailed === HumanLifecycleStage.CHILD ||
          newDetailed === HumanLifecycleStage.ADOLESCENT) &&
        newAge > npc.ageYears
      ) {
        nextEdu = Math.min(3, nextEdu + 0.15);
      }

      if (newDetailed !== prevDetailed) {
        if (
          newDetailed === HumanLifecycleStage.CHILD ||
          newDetailed === HumanLifecycleStage.ADOLESCENT
        ) {
          nextOcc = Occupation.STUDENT;
        } else if (
          (newDetailed === HumanLifecycleStage.YOUNG_ADULT ||
            newDetailed === HumanLifecycleStage.ADULT) &&
          npc.occupation === Occupation.STUDENT
        ) {
          const choices = [
            Occupation.FARMER,
            Occupation.WOODCUTTER,
            Occupation.MINER,
            Occupation.MERCHANT,
            Occupation.BLACKSMITH,
          ];
          nextOcc = rng.pick(choices);
          nextEdu = Math.max(nextEdu, 2);
          nextOccHist = [
            ...nextOccHist,
            { occupation: nextOcc, startYear: time.year, startDay: time.day },
          ];
        } else if (newDetailed === HumanLifecycleStage.ELDERLY && !npc.isCaravan) {
          nextOcc = Occupation.UNEMPLOYED;
          nextOccHist = [
            ...nextOccHist,
            { occupation: Occupation.UNEMPLOYED, startYear: time.year, startDay: time.day },
          ];
        }

        const stageMsg = `Memasuki fase ${HUMAN_LIFECYCLE_STAGE_DISPLAY[newDetailed]} pada usia ${newAge} th.`;
        nextMemory = [...nextMemory, stageMsg].slice(-8);
        events.push(
          `${npc.name} memasuki fase ${HUMAN_LIFECYCLE_STAGE_DISPLAY[newDetailed]} (${OCCUPATION_INFO[nextOcc].displayName}).`
        );
      }

      // Check residence transfer if current home disappeared
      let homeBuildingId = npc.homeBuildingId;
      let residenceHist = npc.residenceHistory ?? [];
      if (!buildings.some((b) => b.id === homeBuildingId)) {
        const fallback = buildings.find(
          (b) => b.type === BuildingType.STARTER_HOUSE || b.type === BuildingType.INN || b.type === BuildingType.PLAYER_CABIN
        );
        if (fallback && fallback.id !== homeBuildingId) {
          homeBuildingId = fallback.id;
          residenceHist = [
            ...residenceHist,
            {
              buildingId: fallback.id,
              buildingName: fallback.name,
              regionId: fallback.regionId,
              moveYear: time.year,
              moveDay: time.day,
            },
          ];
        }
      }

      living.push({
        ...npc,
        ageYears: newAge,
        biologicalAgeDays: nextBioDays,
        lifeStage: newCoarseStage,
        detailedLifeStage: newDetailed,
        health: nextHealth,
        occupation: nextOcc,
        occupationHistory: nextOccHist,
        residenceHistory: residenceHist,
        homeBuildingId,
        educationLevel: nextEdu,
        birthCooldownDays: Math.max(0, (npc.birthCooldownDays ?? 0) - deltaDays),
        appearance:
          newCoarseStage !== npc.lifeStage || nextOcc !== npc.occupation
            ? appearanceForNpc(npc.appearance, nextOcc, newCoarseStage)
            : npc.appearance,
        memoryLog: nextMemory,
      });
    }

    // 2. Process deaths -> BurialAndLegacyEngine (strict duplicate guard) + clean partner links
    const deadIdSet = new Set(deadCitizens.map((d) => d.npc.id));
    for (const { npc: deadNpc, cause } of deadCitizens) {
      const burial = BurialAndLegacyEngine.recordDeathAndBurial({
        cemetery: curCemetery,
        npc: deadNpc,
        allNpcs: npcs,
        buildings,
        time,
        causeOfDeath: cause,
      });
      curCemetery = burial.cemetery;
      if (!burial.alreadyRecorded) {
        deaths++;
        gravesAdded++;
        events.push(burial.chronicleDetail);
        chronicleEvents.push({
          title: burial.chronicleTitle,
          detail: burial.chronicleDetail,
          category: 'SOCIETY',
        });
      }
    }

    if (deadIdSet.size > 0) {
      for (let i = 0; i < living.length; i++) {
        if (living[i].partnerId && deadIdSet.has(living[i].partnerId!)) {
          const griefSummary = `Berduka atas kepergian pasangan tercinta pada Tahun ${time.year}, Hari ${time.day}.`;
          const mem = recordNpcMemory(living[i], {
            summary: griefSummary,
            category: 'LIFE_EVENT',
            importance: 10,
            emotionalImpact: -10,
            day: time.day,
            year: time.year,
            relatedEntityId: living[i].partnerId,
            pinned: true,
          });
          living[i] = {
            ...living[i],
            partnerId: null,
            happiness: Math.max(12, living[i].happiness - 32),
            emotion: 'takut',
            emotionIntensity: 88,
            structuredMemories: mem.structuredMemories,
            memoryLog: mem.memoryLog,
          };
        }
      }
    }

    // 3. Autonomous marriage (Young Adult & Adult single citizens)
    const housingCap = getHousingCapacity(buildings);
    const eligibleSingles = living.filter(
      (n) =>
        (n.detailedLifeStage === HumanLifecycleStage.YOUNG_ADULT ||
          n.detailedLifeStage === HumanLifecycleStage.ADULT) &&
        n.partnerId === null &&
        !n.isCaravan
    );
    if (eligibleSingles.length >= 2 && rng.nextFloat() < 0.24 * deltaDays) {
      const a = eligibleSingles[0];
      const b = eligibleSingles.find((cand) => cand.id !== a.id && cand.familyId !== a.familyId) ?? eligibleSingles[1];
      if (b && a.id !== b.id) {
        const idxA = living.findIndex((n) => n.id === a.id);
        const idxB = living.findIndex((n) => n.id === b.id);
        if (idxA >= 0 && idxB >= 0) {
          const memA = recordNpcMemory(living[idxA], {
            summary: `Menikah dengan ${b.name} pada Tahun ${time.year}, Hari ${time.day}.`,
            category: 'LIFE_EVENT',
            importance: 9,
            emotionalImpact: 9,
            day: time.day,
            year: time.year,
            relatedEntityId: b.id,
            pinned: true,
          });
          const memB = recordNpcMemory(living[idxB], {
            summary: `Menikah dengan ${a.name} pada Tahun ${time.year}, Hari ${time.day}.`,
            category: 'LIFE_EVENT',
            importance: 9,
            emotionalImpact: 9,
            day: time.day,
            year: time.year,
            relatedEntityId: a.id,
            pinned: true,
          });
          living[idxA] = {
            ...living[idxA],
            partnerId: b.id,
            emotion: 'senang',
            emotionIntensity: 80,
            structuredMemories: memA.structuredMemories,
            memoryLog: memA.memoryLog,
          };
          living[idxB] = {
            ...living[idxB],
            partnerId: a.id,
            householdId: a.householdId,
            familyId: a.familyId ?? a.householdId,
            homeBuildingId: a.homeBuildingId,
            emotion: 'senang',
            emotionIntensity: 80,
            structuredMemories: memB.structuredMemories,
            memoryLog: memB.memoryLog,
          };
          const msg = `${a.name} dan ${b.name} menikah dan membangun rumah tangga bersama!`;
          events.push(msg);
          chronicleEvents.push({ title: 'Pernikahan Warga', detail: msg, category: 'SOCIETY' });
        }
      }
    }

    // 4. Pregnancy progression & bounded birth (with housing & food checks)
    const newborns: NpcEntity[] = [];
    for (let i = 0; i < living.length; i++) {
      const mother = living[i];
      if (mother.isPregnant) {
        const rem = (mother.pregnancyDaysRemaining ?? 0) - deltaDays;
        if (rem <= 0) {
          living[i] = {
            ...living[i],
            isPregnant: false,
            pregnancyDaysRemaining: 0,
            birthCooldownDays: 24,
          };
          const totalCapOk = living.length + newborns.length < Math.max(housingCap, 12);
          if (totalCapOk && curFood >= 14) {
            const seq = living.length + newborns.length + curCemetery.deceasedRecords.length + 1;
            const childId = `npc_gen_${time.year}_${time.day}_${seq}_${10 + rng.nextInt(90)}`;
            const childName = CHILD_NAMES[seq % CHILD_NAMES.length];
            const home = buildings.find((b) => b.id === mother.homeBuildingId);
            const [cx, cz] = home
              ? TerrainEngine.getBuildingExteriorSpot(home, 0, 1.05)
              : [TerrainEngine.VILLAGE_CENTER_X, TerrainEngine.VILLAGE_CENTER_Z + 2.4];
            const personalities = Object.values(Personality);
            const parentIds = [
              mother.id,
              ...(mother.partnerId ? [mother.partnerId] : []),
            ];

            const child: NpcEntity = {
              id: childId,
              name: childName,
              ageYears: 0,
              biologicalAgeDays: 0.1,
              genderPresentation: seq % 2 === 0 ? 'Perempuan' : 'Laki-laki',
              lifeStage: LifeStage.CHILD,
              detailedLifeStage: HumanLifecycleStage.NEWBORN,
              health: 98,
              maxHealth: 100,
              birthYear: time.year,
              birthDay: time.day,
              personality: rng.pick(personalities),
              occupation: Occupation.STUDENT,
              previousOccupation: Occupation.STUDENT,
              occupationHistory: [
                { occupation: Occupation.STUDENT, startYear: time.year, startDay: time.day },
              ],
              residenceHistory: [
                {
                  buildingId: mother.homeBuildingId,
                  buildingName: home?.name ?? 'Rumah Keluarga',
                  regionId: mother.homeRegionId,
                  moveYear: time.year,
                  moveDay: time.day,
                },
              ],
              educationLevel: 0,
              energy: 95,
              hunger: 92,
              social: 90,
              happiness: 95,
              coins: 0,
              skillLevel: 1,
              householdId: mother.householdId,
              familyId: mother.familyId ?? mother.householdId,
              homeBuildingId: mother.homeBuildingId,
              homeRegionId: mother.homeRegionId,
              isCaravan: false,
              caravanRouteIndex: 0,
              partnerId: null,
              parentIds,
              childrenIds: [],
              relationships: { [mother.id]: 90 },
              x: cx,
              z: cz,
              y: TerrainEngine.getHeight(cx, cz),
              facingDeg: 0,
              targetX: cx,
              targetZ: cz,
              waypoints: [],
              lodTier: NpcLodTier.FULL,
              currentAction: 'Dalam Asuhan Keluarga',
              workSpotX: cx,
              workSpotZ: cz,
              appearance: appearanceForNpc(
                {
                  skinColorHex: mother.appearance.skinColorHex,
                  hairColorHex: mother.appearance.hairColorHex,
                  outfitPrimaryHex: OCCUPATION_INFO[Occupation.STUDENT].primaryColorHex,
                  outfitAccentHex: OCCUPATION_INFO[Occupation.STUDENT].accentColorHex,
                  accessory: NpcAccessory.STUDENT_SATCHEL,
                },
                Occupation.STUDENT,
                LifeStage.CHILD
              ),
              memoryLog: [`Lahir pada Tahun ${time.year}, Hari ${time.day} di ${home?.name ?? 'Desa Everdale'}.`],
              isPregnant: false,
              pregnancyDaysRemaining: 0,
              birthCooldownDays: 0,
              diseaseState: null,
              causeOfDeath: null,
              burialRecordId: null,
            };

            living[i] = {
              ...living[i],
              childrenIds: [...living[i].childrenIds, childId],
              memoryLog: [
                ...living[i].memoryLog,
                `Melahirkan ${childName} pada Tahun ${time.year}, Hari ${time.day}.`,
              ].slice(-8),
            };
            if (mother.partnerId) {
              const p2Idx = living.findIndex((n) => n.id === mother.partnerId);
              if (p2Idx >= 0) {
                living[p2Idx] = {
                  ...living[p2Idx],
                  childrenIds: [...living[p2Idx].childrenIds, childId],
                };
              }
            }

            newborns.push(child);
            curFood = Math.max(0, curFood - 4);
            births++;
            const msg = `Kelahiran baru di Everdale: ${childName} lahir dalam keluarga ${mother.name}!`;
            events.push(msg);
            chronicleEvents.push({ title: `Kelahiran ${childName}`, detail: msg, category: 'SOCIETY' });
          }
        } else {
          living[i] = {
            ...living[i],
            pregnancyDaysRemaining: rem,
          };
        }
      } else if (
        mother.genderPresentation === 'Perempuan' &&
        (mother.detailedLifeStage === HumanLifecycleStage.YOUNG_ADULT ||
          mother.detailedLifeStage === HumanLifecycleStage.ADULT) &&
        mother.partnerId !== null &&
        (mother.birthCooldownDays ?? 0) <= 0 &&
        mother.childrenIds.length < 2 &&
        living.length + newborns.length < housingCap &&
        curFood >= 20 &&
        (!mother.diseaseState || mother.diseaseState.stage === DiseaseStage.IMMUNE) &&
        rng.nextFloat() < 0.16 * deltaDays
      ) {
        living[i] = {
          ...living[i],
          isPregnant: true,
          pregnancyDaysRemaining: 4.5,
        };
      }
    }

    return {
      npcs: [...living, ...newborns],
      cemetery: curCemetery,
      foodSupply: curFood,
      births,
      deaths,
      gravesAdded,
      events,
      chronicleEvents,
    };
  },
};
