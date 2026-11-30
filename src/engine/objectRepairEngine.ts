import { VillagePolicy } from '../model/blueprintModels';
import { Building, WeatherType } from '../model/worldModels';

export const ObjectRepairEngine = {
  applyWeatherWear(
    buildings: Building[],
    weather: WeatherType,
    gameMinutesElapsed: number,
    unlockedTechIds: string[] = [],
    policy: VillagePolicy = VillagePolicy.BALANCED_CHARTER
  ): Building[] {
    let baseWear =
      weather === WeatherType.BADAI_PETIR
        ? 0.035
        : weather === WeatherType.HUJAN
          ? 0.012
          : 0.002;
    if (unlockedTechIds.includes('tech_masonry_guild')) baseWear *= 0.7;
    if (policy === VillagePolicy.WATCH_PATROL) baseWear *= 0.72;

    const wear = baseWear * gameMinutesElapsed;
    if (wear <= 0) return buildings;

    return buildings.map((b) => {
      const nextCond = Math.max(25, b.condition - wear);
      const needs = b.needsRepair || nextCond < 65;
      return {
        ...b,
        condition: nextCond,
        needsRepair: needs,
        isRepaired: needs ? false : b.isRepaired,
      };
    });
  },

  validateAndCompleteRepair(building: Building): Building {
    const hasSupport = building.furniture.includes('Tiang Penyangga')
      ? building.furniture
      : [...building.furniture, 'Tiang Penyangga'];
    return {
      ...building,
      condition: 100,
      needsRepair: false,
      isRepaired: true,
      furniture: hasSupport,
    };
  },
};
