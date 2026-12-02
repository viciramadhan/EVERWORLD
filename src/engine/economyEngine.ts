import {
  Building,
  NpcEntity,
  Occupation,
  RESOURCE_ITEM_META,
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
    const wheatPrice = economy.foodSupply < 15 ? 6 : economy.foodSupply > 60 ? 2 : 3;
    const woodPrice = economy.woodSupply < 10 ? 7 : economy.woodSupply > 45 ? 3 : 4;
    const stonePrice = economy.stoneSupply < 10 ? 8 : economy.stoneSupply > 40 ? 4 : 5;
    const orePrice = economy.oreSupply < 4 ? 15 : economy.oreSupply > 20 ? 9 : 11;

    newPrices[ResourceItem.WHEAT] = wheatPrice;
    newPrices[ResourceItem.BREAD] = Math.max(4, wheatPrice * 2 + 2);
    newPrices[ResourceItem.WOOD] = woodPrice;
    newPrices[ResourceItem.PLANK] = Math.max(5, woodPrice * 2);
    newPrices[ResourceItem.STONE] = stonePrice;
    newPrices[ResourceItem.ORE] = orePrice;
    newPrices[ResourceItem.INGOT] = Math.max(14, orePrice * 2);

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

  applyPlayerBuy(
    economy: SettlementEconomy,
    item: ResourceItem,
    price: number,
    npcs: NpcEntity[],
    buildings: Building[],
    regions: SettlementRegion[]
  ): [SettlementEconomy, SettlementRegion[]] {
    const meta = RESOURCE_ITEM_META[item];
    const nextEcon: SettlementEconomy = {
      ...economy,
      woodSupply:
        item === ResourceItem.WOOD
          ? Math.max(0, economy.woodSupply - 1)
          : item === ResourceItem.PLANK
            ? Math.max(0, economy.woodSupply - 2)
            : economy.woodSupply,
      stoneSupply:
        item === ResourceItem.STONE ? Math.max(0, economy.stoneSupply - 1) : economy.stoneSupply,
      foodSupply:
        item === ResourceItem.WHEAT ||
        item === ResourceItem.BREAD ||
        item === ResourceItem.BERRIES
          ? Math.max(0, economy.foodSupply - 1)
          : economy.foodSupply,
      oreSupply:
        item === ResourceItem.ORE
          ? Math.max(0, economy.oreSupply - 1)
          : item === ResourceItem.INGOT
            ? Math.max(0, economy.oreSupply - 2)
            : economy.oreSupply,
      treasury: economy.treasury + price,
      tradeHistory: [
        ...economy.tradeHistory,
        `Pemain membeli 1x ${meta.displayName} (${price} Koin)`,
      ].slice(-12),
    };
    return this.updateSettlementEconomy(nextEcon, npcs, buildings, regions);
  },

  applyPlayerSell(
    economy: SettlementEconomy,
    item: ResourceItem,
    sellPrice: number,
    npcs: NpcEntity[],
    buildings: Building[],
    regions: SettlementRegion[]
  ): [SettlementEconomy, SettlementRegion[]] {
    const meta = RESOURCE_ITEM_META[item];
    const nextEcon: SettlementEconomy = {
      ...economy,
      woodSupply:
        item === ResourceItem.WOOD
          ? economy.woodSupply + 1
          : item === ResourceItem.PLANK
            ? economy.woodSupply + 2
            : economy.woodSupply,
      stoneSupply:
        item === ResourceItem.STONE ? economy.stoneSupply + 1 : economy.stoneSupply,
      foodSupply:
        item === ResourceItem.WHEAT ||
        item === ResourceItem.BREAD ||
        item === ResourceItem.BERRIES
          ? economy.foodSupply + 1
          : economy.foodSupply,
      oreSupply:
        item === ResourceItem.ORE
          ? economy.oreSupply + 1
          : item === ResourceItem.INGOT
            ? economy.oreSupply + 2
            : economy.oreSupply,
      treasury: Math.max(0, economy.treasury - sellPrice),
      tradeHistory: [
        ...economy.tradeHistory,
        `Pemain menjual 1x ${meta.displayName} (+${sellPrice} Koin)`,
      ].slice(-12),
    };
    return this.updateSettlementEconomy(nextEcon, npcs, buildings, regions);
  },

  applyPlayerDonation(
    economy: SettlementEconomy,
    woodGive: number,
    stoneGive: number,
    npcs: NpcEntity[],
    buildings: Building[],
    regions: SettlementRegion[]
  ): [SettlementEconomy, SettlementRegion[]] {
    const donated: SettlementEconomy = {
      ...economy,
      woodSupply: economy.woodSupply + woodGive,
      stoneSupply: economy.stoneSupply + stoneGive,
      tradeHistory: [
        ...economy.tradeHistory,
        `Pemain menyumbang ${woodGive} Kayu & ${stoneGive} Batu untuk desa`,
      ].slice(-12),
    };
    const [recalculated, updatedRegions] = this.updateSettlementEconomy(
      donated,
      npcs,
      buildings,
      regions
    );
    return [
      {
        ...recalculated,
        prosperity: Math.min(100, Math.max(recalculated.prosperity, economy.prosperity + 2)),
      },
      updatedRegions,
    ];
  },

  processCaravanTrade(
    economy: SettlementEconomy,
    caravanName: string,
    regionName: string
  ): SettlementEconomy {
    let bonusFood = 1;
    let bonusWood = 1;
    let bonusStone = 0;
    let bonusOre = 0;
    let profit = 14;

    if (regionName.includes('Oakhaven')) {
      bonusFood = 4;
      bonusWood = 3;
      profit = 15;
    } else if (regionName.includes('Ironcrest')) {
      bonusStone = 2;
      bonusOre = 2;
      profit = 16;
    } else if (regionName.includes('Sunmeadow')) {
      bonusFood = 5;
      bonusWood = 1;
      profit = 15;
    } else if (regionName.includes('Coralbay')) {
      bonusFood = 3;
      bonusWood = 1;
      profit = 20;
    } else if (regionName.includes('Frostpeak')) {
      bonusStone = 2;
      bonusOre = 3;
      profit = 18;
    } else if (regionName.includes('Greenheart')) {
      bonusFood = 3;
      bonusWood = 5;
      profit = 19;
    } else if (regionName.includes('Silverpeak')) {
      bonusStone = 3;
      bonusOre = 4;
      profit = 24;
    } else if (regionName.includes('Solhaven')) {
      bonusFood = 4;
      bonusWood = 2;
      bonusStone = 1;
      profit = 22;
    } else if (regionName.includes('Everdale')) {
      bonusFood = 2;
      bonusWood = 1;
      profit = 16;
    }

    return {
      ...economy,
      foodSupply: economy.foodSupply + bonusFood,
      woodSupply: economy.woodSupply + bonusWood,
      stoneSupply: economy.stoneSupply + bonusStone,
      oreSupply: economy.oreSupply + bonusOre,
      treasury: economy.treasury + profit,
      tradeHistory: [
        ...economy.tradeHistory,
        `Karavan ${caravanName} tiba dari ${regionName} (+${profit} Koin kas)`,
      ].slice(-12),
    };
  },
};

