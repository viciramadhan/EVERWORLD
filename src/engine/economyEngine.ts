import {
  Building,
  NpcEntity,
  Occupation,
  ResourceItem,
  SettlementEconomy,
  SettlementRegion,
} from '../model/worldModels';

export const EconomyEngine = {
  updateSettlementEconomy(
    economy: SettlementEconomy,
    npcs: NpcEntity[],
    buildings: Building[],
    regions: SettlementRegion[]
  ): [SettlementEconomy, SettlementRegion[]] {
    const adultWorkers = npcs.filter(
      (n) => n.occupation !== Occupation.STUDENT && n.occupation !== Occupation.UNEMPLOYED
    );
    const adultsTotal = Math.max(1, npcs.filter((n) => n.occupation !== Occupation.STUDENT).length);
    const employmentRate = Math.max(0, Math.min(100, Math.round((adultWorkers.length / adultsTotal) * 100)));

    const newPrices = { ...economy.marketPrices };
    newPrices[ResourceItem.WHEAT] =
      economy.foodSupply < 15 ? 6 : economy.foodSupply > 60 ? 2 : 3;
    newPrices[ResourceItem.WOOD] =
      economy.woodSupply < 10 ? 7 : economy.woodSupply > 45 ? 3 : 4;
    newPrices[ResourceItem.STONE] =
      economy.stoneSupply < 10 ? 8 : economy.stoneSupply > 40 ? 4 : 5;
    newPrices[ResourceItem.ORE] =
      economy.oreSupply < 4 ? 15 : economy.oreSupply > 20 ? 9 : 11;

    const avgHappiness =
      npcs.length > 0 ? npcs.reduce((acc, n) => acc + n.happiness, 0) / npcs.length : 55;
    const avgCond =
      buildings.length > 0
        ? buildings.reduce((acc, b) => acc + b.condition, 0) / buildings.length
        : 80;
    const prosperity = Math.max(
      10,
      Math.min(
        100,
        Math.round(
          avgHappiness * 0.38 +
            avgCond * 0.14 +
            buildings.length * 2.1 +
            Math.min(economy.foodSupply, 60) * 0.32 +
            Math.min(economy.treasury, 350) * 0.04
        )
      )
    );

    const updatedRegions = regions.map((reg) => {
      const regBldCount = buildings.filter((b) => b.regionId === reg.id).length;
      const regNpcs = npcs.filter((n) => n.homeRegionId === reg.id);
      const regNpcHappiness =
        regNpcs.length > 0
          ? regNpcs.reduce((acc, n) => acc + n.happiness, 0) / regNpcs.length
          : avgHappiness;
      const regPros = Math.max(
        15,
        Math.min(100, Math.round(regNpcHappiness * 0.55 + regBldCount * 6))
      );
      return { ...reg, prosperity: regPros };
    });

    return [
      {
        ...economy,
        prosperity,
        employmentRate,
        marketPrices: newPrices,
      },
      updatedRegions,
    ];
  },

  processCaravanTrade(
    economy: SettlementEconomy,
    caravanName: string,
    regionName: string
  ): SettlementEconomy {
    const bonusFood = regionName.includes('Oakhaven') ? 4 : 1;
    const bonusOre = regionName.includes('Ironcrest') ? 2 : 0;
    const bonusWood = regionName.includes('Oakhaven') ? 3 : 1;
    const profit = 14;
    return {
      ...economy,
      foodSupply: economy.foodSupply + bonusFood,
      woodSupply: economy.woodSupply + bonusWood,
      oreSupply: economy.oreSupply + bonusOre,
      treasury: economy.treasury + profit,
      tradeHistory: [
        ...economy.tradeHistory,
        `Karavan ${caravanName} tiba dari ${regionName} (+${profit} Koin kas)`,
      ].slice(-12),
    };
  },
};
