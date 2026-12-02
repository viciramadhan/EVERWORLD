import {
  Building,
  CaravanCargo,
  NpcEntity,
  Occupation,
  RegionalMarketState,
  RESOURCE_ITEM_META,
  ResourceItem,
  SettlementEconomy,
  SettlementRegion,
} from '../model/worldModels';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createRegionalMarketBaseline(reg: SettlementRegion): RegionalMarketState {
  const spec = `${reg.id} ${reg.name} ${reg.specialty}`.toLowerCase();
  let foodStock = 22;
  let woodStock = 16;
  let stoneStock = 12;
  let oreStock = 5;

  if (spec.includes('sunmeadow') || spec.includes('everdale') || spec.includes('dawnhaven') || spec.includes('pangan')) {
    foodStock = 38;
    woodStock = 18;
    stoneStock = 12;
    oreStock = 4;
  } else if (spec.includes('greenheart') || spec.includes('oakhaven') || spec.includes('kayu')) {
    foodStock = 20;
    woodStock = 36;
    stoneStock = 10;
    oreStock = 4;
  } else if (spec.includes('ironcrest') || spec.includes('silverpeak') || spec.includes('frostpeak') || spec.includes('emberhold') || spec.includes('nordwatch') || spec.includes('tambang')) {
    foodStock = 14;
    woodStock = 12;
    stoneStock = 30;
    oreStock = 18;
  } else if (spec.includes('coralbay') || spec.includes('solhaven') || spec.includes('westport') || spec.includes('dagang')) {
    foodStock = 28;
    woodStock = 20;
    stoneStock = 16;
    oreStock = 10;
  }

  return {
    foodStock,
    woodStock,
    stoneStock,
    oreStock,
    priceIndex: 1.0,
    demandPressure: 0.35,
    lastCaravanVisitDay: 1,
  };
}

export const EconomyEngine = {
  buildCaravanCargo(
    originRegion: SettlementRegion | undefined,
    destinationRegionId: string,
    settlementKey: string
  ): CaravanCargo {
    const originId = originRegion?.id ?? 'reg_everdale';
    const label = originRegion?.name ?? originId;
    if (label.includes('Oakhaven') || originId === 'reg_oakhaven') {
      return { originRegionId: originId, destinationRegionId, food: 4, wood: 3, stone: 0, ore: 0, settlementKey };
    }
    if (label.includes('Ironcrest') || originId === 'reg_ironcrest') {
      return { originRegionId: originId, destinationRegionId, food: 0, wood: 0, stone: 2, ore: 2, settlementKey };
    }
    if (label.includes('Sunmeadow') || originId === 'reg_sunmeadow') {
      return { originRegionId: originId, destinationRegionId, food: 5, wood: 1, stone: 0, ore: 0, settlementKey };
    }
    if (label.includes('Coralbay') || originId === 'reg_coralbay') {
      return { originRegionId: originId, destinationRegionId, food: 3, wood: 1, stone: 0, ore: 0, settlementKey };
    }
    if (label.includes('Frostpeak') || originId === 'reg_frostpeak') {
      return { originRegionId: originId, destinationRegionId, food: 0, wood: 0, stone: 2, ore: 3, settlementKey };
    }
    if (label.includes('Greenheart') || originId === 'reg_greenheart') {
      return { originRegionId: originId, destinationRegionId, food: 3, wood: 5, stone: 0, ore: 0, settlementKey };
    }
    if (label.includes('Silverpeak') || originId === 'reg_silverpeak') {
      return { originRegionId: originId, destinationRegionId, food: 0, wood: 0, stone: 3, ore: 4, settlementKey };
    }
    if (label.includes('Solhaven') || originId === 'reg_solhaven') {
      return { originRegionId: originId, destinationRegionId, food: 4, wood: 2, stone: 1, ore: 0, settlementKey };
    }
    if (label.includes('Nordwatch') || originId === 'reg_nordwatch') {
      return { originRegionId: originId, destinationRegionId, food: 1, wood: 1, stone: 3, ore: 3, settlementKey };
    }
    if (label.includes('Westport') || originId === 'reg_westport') {
      return { originRegionId: originId, destinationRegionId, food: 4, wood: 3, stone: 1, ore: 0, settlementKey };
    }
    if (label.includes('Dawnhaven') || originId === 'reg_dawnhaven') {
      return { originRegionId: originId, destinationRegionId, food: 6, wood: 2, stone: 0, ore: 0, settlementKey };
    }
    if (label.includes('Emberhold') || originId === 'reg_emberhold') {
      return { originRegionId: originId, destinationRegionId, food: 0, wood: 0, stone: 4, ore: 5, settlementKey };
    }
    return { originRegionId: originId, destinationRegionId, food: 2, wood: 1, stone: 0, ore: 0, settlementKey };
  },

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
      const baseMarket = reg.market ?? createRegionalMarketBaseline(reg);

      // Compute regional supply-demand pressure from local stock vs local population
      const popNeed = Math.max(4, regNpcs.length * 3.5);
      const foodRatio = clamp(baseMarket.foodStock / popNeed, 0, 2);
      const matRatio = clamp(
        (baseMarket.woodStock + baseMarket.stoneStock + baseMarket.oreStock * 1.5) / (popNeed * 1.8),
        0,
        2
      );
      const scarcity = clamp(1 - (foodRatio * 0.6 + matRatio * 0.4) * 0.5, 0.05, 0.95);
      const priceIndex = Number(clamp(0.75 + scarcity * 0.68, 0.72, 1.45).toFixed(2));

      const marketBonus = Math.round((1 - scarcity) * 10);
      const regPros = Math.max(
        15,
        Math.min(100, Math.round(regNpcHappiness * 0.52 + regBldCount * 5.6 + marketBonus))
      );
      return {
        ...reg,
        prosperity: regPros,
        market: {
          ...baseMarket,
          priceIndex,
          demandPressure: Number(scarcity.toFixed(2)),
        },
      };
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
    regionName: string,
    options?: {
      settlementKey?: string;
      cargo?: CaravanCargo | null;
      priceMultiplier?: number;
    }
  ): SettlementEconomy {
    const prevKeys = economy.lastCaravanSettlementKeys ?? [];
    if (options?.settlementKey && prevKeys.includes(options.settlementKey)) {
      return economy;
    }

    let bonusFood = 1;
    let bonusWood = 1;
    let bonusStone = 0;
    let bonusOre = 0;
    let profit = 14;

    if (options?.cargo) {
      bonusFood = options.cargo.food;
      bonusWood = options.cargo.wood;
      bonusStone = options.cargo.stone;
      bonusOre = options.cargo.ore;
      profit = Math.max(
        10,
        Math.round(
          (bonusFood * 2.4 + bonusWood * 2.8 + bonusStone * 3.2 + bonusOre * 4.5 + 4) *
            clamp(options.priceMultiplier ?? 1.0, 0.75, 1.45)
        )
      );
    } else if (regionName.includes('Oakhaven')) {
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

    const nextKeys = options?.settlementKey
      ? [...prevKeys, options.settlementKey].slice(-24)
      : prevKeys;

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
      lastCaravanSettlementKeys: nextKeys,
    };
  },

  applyCaravanRegionalDelivery(
    regions: SettlementRegion[],
    cargo: CaravanCargo,
    currentDay: number
  ): SettlementRegion[] {
    return regions.map((reg) => {
      const m = reg.market ?? createRegionalMarketBaseline(reg);
      if (reg.id === cargo.originRegionId) {
        return {
          ...reg,
          market: {
            ...m,
            foodStock: Math.max(4, m.foodStock - Math.ceil(cargo.food * 0.5)),
            woodStock: Math.max(4, m.woodStock - Math.ceil(cargo.wood * 0.5)),
            stoneStock: Math.max(2, m.stoneStock - Math.ceil(cargo.stone * 0.5)),
            oreStock: Math.max(1, m.oreStock - Math.ceil(cargo.ore * 0.5)),
            lastCaravanVisitDay: currentDay,
          },
        };
      }
      if (reg.id === cargo.destinationRegionId) {
        return {
          ...reg,
          market: {
            ...m,
            foodStock: Math.min(90, m.foodStock + cargo.food),
            woodStock: Math.min(90, m.woodStock + cargo.wood),
            stoneStock: Math.min(80, m.stoneStock + cargo.stone),
            oreStock: Math.min(60, m.oreStock + cargo.ore),
            lastCaravanVisitDay: currentDay,
          },
        };
      }
      return reg;
    });
  },
};


