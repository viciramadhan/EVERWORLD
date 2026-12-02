import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  DoorOpen,
  FlaskConical,
  Footprints,
  Gavel,
  Gift,
  Heart,
  HeartHandshake,
  Loader2,
  LogOut,
  MessageSquare,
  PawPrint,
  Save,
  Send,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  ANIMATED_GLB_WILDLIFE_KINDS,
  GAME_TECH_TREE,
  HERO_ATTIRE_META,
  HERO_PROFESSION_META,
  TechNode,
  VILLAGE_POLICY_META,
  VillagePolicy,
  WILDLIFE_CATEGORY_DISPLAY,
  WILDLIFE_KIND_META,
  WildlifeCategory,
  WildlifeKind,
  WorldType,
} from '../../model/blueprintModels';
import {
  ALL_RESOURCE_ITEMS,
  BUILDING_TYPE_META,
  BuildingType,
  CONSTRUCTION_STAGE_INFO,
  CraftingRecipe,
  EverworldUiState,
  GAME_RECIPES,
  ITEM_CATEGORY_DISPLAY,
  ITEM_RARITY_INFO,
  ItemCategory,
  LIFE_STAGE_DISPLAY,
  LifeStage,
  NPC_AI_ACTION_META,
  NPC_EMOTION_META,
  NPC_RELATIONSHIP_TIER_META,
  NpcEntity,
  OCCUPATION_INFO,
  PERSONALITY_DISPLAY,
  RESOURCE_ITEM_META,
  RESOURCE_NODE_META,
  ResourceItem,
  WorldSheet,
  getHousingCapacity,
  getQuestProgressRatio,
  hexToCss,
} from '../../model/worldModels';
import {
  GIFTABLE_RESOURCE_ITEMS,
  getEffectiveNpcInventory,
  getRelationshipTier,
} from '../../engine/npcIntelligenceEngine';
import type { NpcAiChatResult } from '../../state/useEverworldStore';
import {
  DISASTER_DISPLAY,
  DisasterType,
  HUMAN_LIFECYCLE_STAGE_DISPLAY,
  PLANT_LIFECYCLE_DISPLAY,
} from '../../model/lifeModels';
import { DISEASE_CATALOG } from '../../engine/DiseaseEngine';
import { HeroPreviewViewport } from '../world/HeroPreviewViewport';
import { ModelPreviewViewport } from '../world/ModelPreviewViewport';
import { NatureCatalogueContent, WildlifeEncyclopediaContent } from './WildlifeAndNatureSheets';
import { WorldMapAndChronicleContent } from './WorldMapAndChronicleSheet';

const InventoryContent: React.FC<{
  state: EverworldUiState;
  onConsume: (item: ResourceItem) => void;
  onEquip: (item: ResourceItem) => void;
}> = ({ state, onConsume, onEquip }) => {
  const [selectedCategory, setSelectedCategory] = useState<ItemCategory | null>(null);
  const allEntries = ALL_RESOURCE_ITEMS.map((item) => [item, state.player.inventory[item] ?? 0] as const).filter(
    ([, qty]) => qty > 0
  );
  const filtered = selectedCategory
    ? allEntries.filter(([item]) => RESOURCE_ITEM_META[item].category === selectedCategory)
    : allEntries;

  return (
    <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-3">
      {/* Hero Summary Card */}
      <div className="rounded-xl bg-[#1B2730] border border-[#D9AD5B]/50 p-3 flex items-center gap-3">
        <HeroPreviewViewport
          profile={state.player.profile}
          equippedTool={state.player.equippedTool}
          className="w-[106px] h-[132px] shrink-0"
        />
        <div className="flex-1 space-y-1">
          <div className="text-base font-bold text-[#D9AD5B]">
            {state.player.profile.name} • Lv.{state.player.level}
          </div>
          <div className="text-xs text-[#56C27D]">
            {HERO_PROFESSION_META[state.player.profile.profession].displayName} •{' '}
            {HERO_ATTIRE_META[state.player.profile.attireStyle].displayName}
          </div>
          <hr className="border-[#3B4D5C]/50 my-1" />
          <div className="text-xs text-[#F2ECE0]">
            Alat Aktif:{' '}
            {state.player.equippedTool
              ? RESOURCE_ITEM_META[state.player.equippedTool].displayName
              : 'Tangan Kosong'}
          </div>
          <div className="text-[11px] text-[#AAB8C2] font-mono-tabular">
            HP {Math.trunc(state.player.health)}/{Math.trunc(state.player.maxHealth)} • Stamina{' '}
            {Math.trunc(state.player.stamina)}% • Mana {Math.trunc(state.player.mana)}
          </div>
          <div className="text-[11px] font-mono-tabular text-[#D9AD5B]">
            Koin: {state.player.coins} • XP: {state.player.xp}
          </div>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategory(null)}
          className={`px-3 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
            selectedCategory === null
              ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
              : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
          }`}
        >
          Semua ({allEntries.length})
        </button>
        {Object.values(ItemCategory).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`px-3 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
              selectedCategory === cat
                ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
            }`}
          >
            {ITEM_CATEGORY_DISPLAY[cat]}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="text-sm text-[#AAB8C2] py-4">Belum ada barang di kategori ini.</div>
      ) : (
        <div className="space-y-2">
          {filtered.map(([item, qty]) => {
            const meta = RESOURCE_ITEM_META[item];
            const rarity = ITEM_RARITY_INFO[meta.rarity];
            const rarityCss = hexToCss(rarity.colorHex);
            const equipped = state.player.equippedTool === item;
            return (
              <div
                key={item}
                className="rounded-xl bg-[#1B2730] p-3 flex items-center justify-between gap-2 border"
                style={{ borderColor: `${rarityCss}88` }}
              >
                <div className="flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-[#F2ECE0]">
                      {meta.displayName} (x{qty})
                    </span>
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{ backgroundColor: `${rarityCss}28`, color: rarityCss }}
                    >
                      {rarity.label}
                    </span>
                  </div>
                  <p className="text-xs text-[#AAB8C2]">{meta.description}</p>
                  <div className="text-[11px] text-[#D9AD5B]">
                    Nilai: {meta.basePrice} Koin • {ITEM_CATEGORY_DISPLAY[meta.category]}
                  </div>
                </div>
                {meta.isEdible && (
                  <button
                    type="button"
                    onClick={() => onConsume(item)}
                    className="px-3 py-1.5 rounded-xl bg-[#D9AD5B] text-[#0D1318] font-semibold text-xs cursor-pointer shrink-0"
                  >
                    Makan
                  </button>
                )}
                {meta.category === ItemCategory.TOOL && (
                  <button
                    type="button"
                    disabled={equipped}
                    onClick={() => onEquip(item)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border shrink-0 ${
                      equipped
                        ? 'border-[#56C27D]/50 text-[#56C27D] opacity-75 cursor-default'
                        : 'border-[#D9AD5B] text-[#D9AD5B] hover:bg-[#D9AD5B]/15 cursor-pointer'
                    }`}
                  >
                    {equipped ? 'Dipakai' : 'Pakai'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const CraftingContent: React.FC<{
  state: EverworldUiState;
  onCraft: (recipe: CraftingRecipe) => void;
}> = ({ state, onCraft }) => (
  <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-2.5">
    {GAME_RECIPES.map((recipe) => {
      const entries = Object.entries(recipe.ingredients) as Array<[ResourceItem, number]>;
      const canCraft = entries.every(([item, req]) => (state.player.inventory[item] ?? 0) >= req);
      const outMeta = RESOURCE_ITEM_META[recipe.output];
      const reqText = entries
        .map(
          ([k, v]) => `${RESOURCE_ITEM_META[k].displayName} ${state.player.inventory[k] ?? 0}/${v}`
        )
        .join(', ');

      return (
        <div
          key={recipe.id}
          className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 flex items-center justify-between gap-3"
        >
          <div className="flex-1 space-y-0.5">
            <div className="text-sm font-semibold text-[#F2ECE0]">
              {outMeta.displayName} x{recipe.outputAmount}
            </div>
            <div className="text-xs text-[#AAB8C2]">{recipe.description}</div>
            <div className={`text-xs font-medium ${canCraft ? 'text-[#56C27D]' : 'text-[#DF5959]'}`}>
              {reqText}
            </div>
          </div>
          <button
            type="button"
            disabled={!canCraft}
            onClick={() => onCraft(recipe)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 ${
              canCraft
                ? 'bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] cursor-pointer'
                : 'bg-[#141D24] text-[#AAB8C2]/50 border border-[#3B4D5C]/40 cursor-not-allowed'
            }`}
          >
            Rakit
          </button>
        </div>
      );
    })}
  </div>
);

const BuildMenuContent: React.FC<{
  state: EverworldUiState;
  onSelectType: (type: BuildingType) => void;
}> = ({ state, onSelectType }) => {
  const options: BuildingType[] = [
    BuildingType.CAMPFIRE,
    BuildingType.STORAGE_SHED,
    BuildingType.PLAYER_CABIN,
    BuildingType.FARM,
    BuildingType.CLINIC,
    BuildingType.LANTERN_POST,
    BuildingType.DOCK,
    BuildingType.FORGE,
    BuildingType.AETHER_SPIRE,
  ];
  const wood = state.player.inventory[ResourceItem.WOOD] ?? 0;
  const stone = state.player.inventory[ResourceItem.STONE] ?? 0;
  const spireUnlocked =
    state.unlockedTechIds.includes('tech_aether_spire') ||
    state.worldConfig.worldType === WorldType.FANTASY;

  return (
    <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-2.5">
      <div className="text-xs text-[#AAB8C2]">
        Bahan di Tas: {wood} Kayu • {stone} Batu (Bangunanmu tersimpan permanen di dunia).
      </div>
      {options.map((type) => {
        const meta = BUILDING_TYPE_META[type];
        const affordable = wood >= meta.woodCost && stone >= meta.stoneCost;
        const locked = type === BuildingType.AETHER_SPIRE && !spireUnlocked;
        return (
          <div
            key={type}
            className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 flex items-center justify-between gap-2"
          >
            <div className="flex-1 space-y-0.5">
              <div className="text-sm font-semibold text-[#F2ECE0]">{meta.displayName}</div>
              <div
                className={`text-xs ${
                  !locked && affordable ? 'text-[#56C27D]' : 'text-[#DF5959]'
                }`}
              >
                {locked
                  ? "Butuh Riset 'Menara Kristal Aetherion' di tab Tekno"
                  : `Biaya: ${meta.woodCost} Kayu, ${meta.stoneCost} Batu`}
              </div>
            </div>
            <button
              type="button"
              disabled={!affordable || locked}
              onClick={() => onSelectType(type)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold shrink-0 ${
                affordable && !locked
                  ? 'bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] cursor-pointer'
                  : 'bg-[#141D24] text-[#AAB8C2]/50 border border-[#3B4D5C]/40 cursor-not-allowed'
              }`}
            >
              {locked ? 'Terkunci' : 'Pilih Lokasi'}
            </button>
          </div>
        );
      })}
    </div>
  );
};

const MarketContent: React.FC<{
  state: EverworldUiState;
  onBuy: (item: ResourceItem) => void;
  onSell: (item: ResourceItem) => void;
}> = ({ state, onBuy, onSell }) => (
  <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-2.5">
    <div className="rounded-xl bg-[#423217]/80 border border-[#D9AD5B]/60 p-3 space-y-1">
      <div className="text-sm font-semibold text-[#D9AD5B]">
        Ekonomi Everdale • Kemakmuran {state.economy.prosperity}%
      </div>
      <div className="text-xs text-[#F2ECE0] font-mono-tabular">
        Koinmu: {state.player.coins} • Kas Desa: {state.economy.treasury} Koin • Stok Pangan:{' '}
        {state.economy.foodSupply}
      </div>
    </div>

    {ALL_RESOURCE_ITEMS.map((item) => {
      const meta = RESOURCE_ITEM_META[item];
      const price = state.economy.marketPrices[item] ?? meta.basePrice;
      const sellPrice = Math.max(1, Math.floor(price * 0.85));
      const owned = state.player.inventory[item] ?? 0;

      return (
        <div
          key={item}
          className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 flex items-center justify-between gap-2"
        >
          <div className="flex-1">
            <div className="text-sm font-semibold text-[#F2ECE0]">
              {meta.displayName} (Punya: {owned})
            </div>
            <div className="text-xs text-[#AAB8C2] font-mono-tabular">
              Beli: {price} Koin • Jual: {sellPrice} Koin
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={owned <= 0}
              onClick={() => onSell(item)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                owned > 0
                  ? 'border-[#56C27D] text-[#56C27D] hover:bg-[#56C27D]/15 cursor-pointer'
                  : 'border-[#3B4D5C]/40 text-[#AAB8C2]/40 cursor-not-allowed'
              }`}
            >
              Jual
            </button>
            <button
              type="button"
              disabled={state.player.coins < price}
              onClick={() => onBuy(item)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${
                state.player.coins >= price
                  ? 'bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] cursor-pointer'
                  : 'bg-[#141D24] text-[#AAB8C2]/50 border border-[#3B4D5C]/40 cursor-not-allowed'
              }`}
            >
              Beli
            </button>
          </div>
        </div>
      );
    })}
  </div>
);

const VillageArchitectContent: React.FC<{
  state: EverworldUiState;
  onDonateVillage: () => void;
  onForceArchitect: () => void;
  onSaveGame: () => void;
  onResetWorld: () => void;
  onSelectNpc: (npcId: string) => void;
  onReturnToTitle: () => void;
}> = ({
  state,
  onDonateVillage,
  onForceArchitect,
  onSaveGame,
  onResetWorld,
  onSelectNpc,
  onReturnToTitle,
}) => {
  const [tab, setTab] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const housingCap = getHousingCapacity(state.buildings);
  const adultCount = state.npcs.filter((n) => n.lifeStage === LifeStage.ADULT).length;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="grid grid-cols-4 border-b border-[#3B4D5C]/60">
        {['Architect', `Warga (${state.npcs.length})`, 'Wilayah', 'Simpan'].map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setTab(idx)}
            className={`py-2.5 text-xs font-semibold border-b-2 cursor-pointer ${
              tab === idx
                ? 'border-[#D9AD5B] text-[#D9AD5B]'
                : 'border-transparent text-[#AAB8C2] hover:text-[#F2ECE0]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 0 && (
        <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-3">
          <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1">
            <div className="text-sm font-semibold text-[#D9AD5B]">Telemetri Desa Everdale</div>
            <div className="text-xs text-[#F2ECE0]">
              Populasi: {state.npcs.length} / Kapasitas Hunian: {housingCap} • Dewasa: {adultCount}
            </div>
            <div className="text-xs text-[#AAB8C2] font-mono-tabular">
              Pangan: {state.economy.foodSupply} • Kayu: {state.economy.woodSupply} • Batu:{' '}
              {state.economy.stoneSupply} • Bijih: {state.economy.oreSupply}
            </div>
            <div className="text-xs text-[#56C27D]">
              Kemakmuran: {state.economy.prosperity}% • Bangunan: {state.buildings.length}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onForceArchitect}
              className="h-10 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Evaluasi AI
            </button>
            <button
              type="button"
              onClick={onDonateVillage}
              className="h-10 rounded-xl border border-[#56C27D]/70 hover:bg-[#56C27D]/15 text-[#F2ECE0] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <HeartHandshake className="w-4 h-4 text-[#56C27D]" />
              Sumbang Bahan
            </button>
          </div>

          {state.architect.activeProject && (
            <div className="rounded-xl bg-[#423217]/80 border border-[#D9AD5B]/60 p-3 space-y-1.5">
              <div className="text-sm font-semibold text-[#D9AD5B]">
                Proyek Aktif: {state.architect.activeProject.targetName}
              </div>
              <div className="text-xs text-[#F2ECE0]">
                Tahap: {CONSTRUCTION_STAGE_INFO[state.architect.activeProject.stage].displayName} •
                Pekerja: {state.architect.activeProject.assignedWorkerIds.length} Builder
              </div>
              <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#56C27D] transition-all"
                  style={{
                    width: `${Math.round(state.architect.activeProject.progress * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#F2ECE0]">
              Log Keputusan AI World Architect
            </div>
            {[...state.architect.eventLog].reverse().map((log, i) => (
              <div key={i} className="text-xs text-[#AAB8C2]">
                • {log}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 1 && (
        <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-2">
          {state.npcs.map((npc) => (
            <button
              key={npc.id}
              type="button"
              onClick={() => onSelectNpc(npc.id)}
              className="w-full text-left rounded-xl bg-[#1B2730] hover:border-[#D9AD5B] border border-[#3B4D5C]/60 p-3 flex items-center justify-between gap-2 cursor-pointer"
            >
              <div>
                <div className="text-sm font-semibold text-[#F2ECE0]">
                  {npc.name} ({npc.ageYears} th • {LIFE_STAGE_DISPLAY[npc.lifeStage]})
                </div>
                <div className="text-xs text-[#D9AD5B]">
                  {OCCUPATION_INFO[npc.occupation].displayName} • {npc.currentAction}
                </div>
              </div>
              <span className="text-xs text-[#56C27D] font-mono-tabular">
                {Math.trunc(npc.happiness)}% Senang
              </span>
            </button>
          ))}
        </div>
      )}

      {tab === 2 && (
        <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-2.5">
          <div className="rounded-xl bg-[#423217]/80 border border-[#D9AD5B]/60 p-3 space-y-1">
            <div className="text-sm font-semibold text-[#D9AD5B]">Telemetri Engine Real-Time</div>
            <div className="text-xs text-[#F2ECE0] font-mono-tabular">
              Render: {state.performance.fps} FPS • Chunk Aktif: {state.performance.activeChunks} •
              Bangunan Terlihat: {state.performance.visibleBuildings}/{state.buildings.length}
            </div>
            <div className="text-xs text-[#AAB8C2]">
              AI NPC: {state.performance.fullAiNpcs} Penuh (A*) •{' '}
              {state.performance.backgroundAiNpcs} Latar Belakang
            </div>
            <div className="text-xs text-[#56C27D]">
              Tingkat Pekerjaan: {state.economy.employmentRate}% • Kemakmuran Global:{' '}
              {state.economy.prosperity}%
            </div>
          </div>

          <div className="text-xs font-semibold text-[#F2ECE0]">
            Jaringan Permukiman & Wilayah
          </div>
          {state.regions.map((reg) => {
            const localPop = state.npcs.filter((n) => n.homeRegionId === reg.id).length;
            const localBld = state.buildings.filter((b) => b.regionId === reg.id).length;
            return (
              <div
                key={reg.id}
                className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#D9AD5B]">{reg.name}</span>
                  <span className="text-[11px] font-mono-tabular text-[#AAB8C2]">
                    ({Math.trunc(reg.centerX)}, {Math.trunc(reg.centerZ)})
                  </span>
                </div>
                <div className="text-xs text-[#F2ECE0]">Spesialisasi: {reg.specialty}</div>
                <div className="text-xs text-[#56C27D]">
                  Warga: {localPop} • Bangunan: {localBld} • Kemakmuran: {reg.prosperity}%
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#D9AD5B]"
                    style={{ width: `${Math.max(0, Math.min(100, reg.prosperity))}%` }}
                  />
                </div>
              </div>
            );
          })}

          {state.economy.tradeHistory.length > 0 && (
            <div className="space-y-1 pt-1">
              <div className="text-xs font-semibold text-[#F2ECE0]">
                Log Niaga & Karavan Antarkota
              </div>
              {[...state.economy.tradeHistory].reverse().map((t, i) => (
                <div key={i} className="text-xs text-[#AAB8C2]">
                  • {t}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 3 && (
        <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-3">
          <p className="text-xs text-[#AAB8C2] leading-relaxed">
            Simpanan menggunakan skema JSON berversi dengan cadangan otomatis (.bak) di penyimpanan
            lokal peramban untuk mencegah kehilangan progres.
          </p>
          <button
            type="button"
            onClick={onSaveGame}
            className="w-full h-11 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Simpan Dunia & AI Architect Sekarang
          </button>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="w-full h-11 rounded-xl border border-[#3B4D5C] hover:border-[#D9AD5B] text-[#F2ECE0] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Kembali ke Menu Utama
          </button>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="w-full h-11 rounded-xl border border-[#DF5959]/70 hover:bg-[#DF5959]/15 text-[#DF5959] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Reset & Buat Dunia Baru
          </button>
        </div>
      )}

      {confirmReset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setConfirmReset(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#141D24] border border-[#DF5959]/70 p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold text-[#F2ECE0]">Buat Dunia Baru?</h3>
            <p className="text-xs text-[#AAB8C2]">
              Semua bangunan, warga, dan progres tersimpan saat ini akan diganti dengan Desa
              Everdale yang baru.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 rounded-xl text-xs text-[#AAB8C2] hover:text-[#F2ECE0] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onResetWorld();
                }}
                className="px-4 py-1.5 rounded-xl bg-[#DF5959] text-white font-semibold text-xs cursor-pointer"
              >
                Reset Dunia
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const TechAndMagicContent: React.FC<{
  state: EverworldUiState;
  onResearch: (tech: TechNode) => void;
}> = ({ state, onResearch }) => {
  const ore = state.player.inventory[ResourceItem.ORE] ?? 0;
  const crystal = state.player.inventory[ResourceItem.MANA_CRYSTAL] ?? 0;

  return (
    <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-2.5">
      <div className="rounded-xl bg-[#423217]/80 border border-[#D9AD5B]/60 p-3 space-y-1">
        <div className="text-sm font-semibold text-[#D9AD5B]">Riset Teknologi & Ilmu Aether</div>
        <div className="text-xs text-[#F2ECE0] font-mono-tabular">
          Sumber Daya Risetmu: {state.player.coins} Koin • {ore} Bijih Besi • {crystal} Kristal
          Aether
        </div>
        <div className="text-xs text-[#56C27D]">
          Teknologi Terbuka: {state.unlockedTechIds.length}/{GAME_TECH_TREE.length}
        </div>
      </div>

      {GAME_TECH_TREE.map((tech) => {
        const unlocked = state.unlockedTechIds.includes(tech.id);
        const canAfford =
          state.player.coins >= tech.coinCost &&
          ore >= tech.oreCost &&
          crystal >= tech.crystalCost;
        return (
          <div
            key={tech.id}
            className={`rounded-xl p-3 space-y-1.5 border ${
              unlocked
                ? 'bg-[#423217]/50 border-[#D9AD5B]'
                : 'bg-[#1B2730] border-[#3B4D5C]/60'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-semibold text-[#F2ECE0]">{tech.name}</div>
                <div className="text-[11px] text-[#56C27D]">{tech.branch}</div>
              </div>
              {unlocked ? (
                <CheckCircle2 className="w-5 h-5 text-[#D9AD5B] shrink-0" />
              ) : (
                <FlaskConical className="w-5 h-5 text-[#AAB8C2] shrink-0" />
              )}
            </div>
            <p className="text-xs text-[#AAB8C2]">{tech.description}</p>
            <div className="text-xs text-[#D9AD5B]">Efek: {tech.bonusText}</div>
            {!unlocked && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span
                  className={`text-[11px] font-mono-tabular ${
                    canAfford ? 'text-[#AAB8C2]' : 'text-[#DF5959]'
                  }`}
                >
                  Biaya: {tech.coinCost} Koin, {tech.oreCost} Bijih, {tech.crystalCost} Kristal
                </span>
                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onResearch(tech)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold shrink-0 ${
                    canAfford
                      ? 'bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] cursor-pointer'
                      : 'bg-[#141D24] text-[#AAB8C2]/50 border border-[#3B4D5C]/40 cursor-not-allowed'
                  }`}
                >
                  Teliti
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

const SocietyAndPoliticsContent: React.FC<{
  state: EverworldUiState;
  onEnactPolicy: (policy: VillagePolicy) => void;
}> = ({ state, onEnactPolicy }) => {
  const domesticCount = state.wildlife.filter((w) => w.category === WildlifeCategory.DOMESTIC).length;
  const companionCount = state.wildlife.filter((w) => w.category === WildlifeCategory.COMPANION).length;
  const wildCount = state.wildlife.filter((w) => w.category === WildlifeCategory.WILD).length;
  const wispCount = state.wildlife.filter((w) => w.kind === WildlifeKind.SPIRIT_WISP).length;

  return (
    <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-2.5">
      <div className="rounded-xl bg-[#423217]/80 border border-[#D9AD5B]/60 p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-[#D9AD5B]">
          <Gavel className="w-4 h-4" />
          Dewan & Politik Permukiman
        </div>
        <div className="text-xs text-[#F2ECE0]">
          Pemimpin Dewan: {state.society.councilLeaderName} • Harmoni Wilayah:{' '}
          {state.society.regionalHarmony}%
        </div>
        <div className="text-xs text-[#D9AD5B]">
          Pajak Aktif: {state.society.taxRatePct}% • Kebijakan:{' '}
          {VILLAGE_POLICY_META[state.society.activePolicy].displayName}
        </div>
      </div>

      <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-[#56C27D]">
          <PawPrint className="w-4 h-4" />
          Ekologi Satwa Hidup ({state.wildlife.length} ekor • {state.discoveredWildlifeKinds.length}/12 GLB teramati)
        </div>
        <div className="text-xs text-[#AAB8C2]">
          Ternak & Tunggangan: {domesticCount} • Pendamping: {companionCount} • Satwa Liar:{' '}
          {wildCount} • Kunang Aether: {wispCount}
        </div>
      </div>

      {state.lifeSim && (
        <>
          <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1.5">
            <div className="text-sm font-semibold text-[#D9AD5B]">
              Ekosistem, Jaring Makanan & Iklim
            </div>
            <div className="text-xs text-[#F2ECE0] font-mono-tabular">
              Biodiversitas: {state.lifeSim.biodiversityScore}% • Jaring Makanan:{' '}
              {state.lifeSim.foodWebHealth}% • Suhu: {state.lifeSim.climateTemperatureC.toFixed(1)}°C
              {' • '}Curah Hujan: {state.lifeSim.rainfallMmPerDay.toFixed(1)} mm/hari
            </div>
            <div className="text-xs text-[#AAB8C2] font-mono-tabular">
              Serangga: {state.lifeSim.microPopulations.insects} • Penyerbuk:{' '}
              {state.lifeSim.microPopulations.pollinators} • Katak:{' '}
              {state.lifeSim.microPopulations.frogs} • Ular:{' '}
              {state.lifeSim.microPopulations.snakes} • Elang:{' '}
              {state.lifeSim.microPopulations.raptors} • Pengurai:{' '}
              {state.lifeSim.microPopulations.decomposers}
            </div>
            <div className="text-xs text-[#AAB8C2]">
              Tekanan Manusia — Deforestasi:{' '}
              {Math.round(state.lifeSim.humanImpact.cumulativeDeforestation * 100)}% • Limpasan
              Sedimen: {Math.round(state.lifeSim.humanImpact.sedimentRunoff * 100)}% • Polusi Air:{' '}
              {Math.round(state.lifeSim.humanImpact.waterContamination * 100)}%
            </div>
          </div>

          <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1.5">
            <div className="text-sm font-semibold text-[#F2ECE0]">
              Risiko & Bencana Alam ({state.lifeSim.activeDisasters.length} aktif)
            </div>
            <div className="text-xs text-[#AAB8C2] font-mono-tabular">
              {(Object.keys(DISASTER_DISPLAY) as DisasterType[])
                .map(
                  (d) =>
                    `${DISASTER_DISPLAY[d]}: ${Math.round((state.lifeSim?.disasterRisks[d] ?? 0) * 100)}%`
                )
                .join(' • ')}
            </div>
            {state.lifeSim.activeDisasters.map((dis) => (
              <div key={dis.id} className="text-xs text-[#DF5959]">
                • {dis.damageReport} (Sisa {dis.remainingDays.toFixed(1)} hari)
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1">
            <div className="text-sm font-semibold text-[#F2ECE0]">
              Pemakaman & Catatan Leluhur ({state.lifeSim.cemetery.graves.length} makam)
            </div>
            <div className="text-xs text-[#AAB8C2]">
              Total Kelahiran: {state.lifeSim.totalBirths} • Total Wafat:{' '}
              {state.lifeSim.totalDeaths}
            </div>
            {state.lifeSim.cemetery.graves.slice(-5).map((g) => (
              <div key={g.id} className="text-xs text-[#D9AD5B]">
                • {g.inscription} — {g.familySummary}
              </div>
            ))}
          </div>
        </>
      )}

      <div className="text-xs font-semibold text-[#F2ECE0] pt-1">Pilih Kebijakan & Dekrit Desa</div>
      {Object.values(VillagePolicy).map((policy) => {
        const meta = VILLAGE_POLICY_META[policy];
        const active = state.society.activePolicy === policy;
        return (
          <button
            key={policy}
            type="button"
            onClick={() => onEnactPolicy(policy)}
            className={`w-full text-left rounded-xl p-3 border flex items-center justify-between gap-2 cursor-pointer ${
              active
                ? 'bg-[#423217]/80 border-[#D9AD5B]'
                : 'bg-[#1B2730] border-[#3B4D5C]/60 hover:border-[#D9AD5B]/60'
            }`}
          >
            <div className="space-y-0.5 flex-1">
              <div className="text-sm font-semibold text-[#F2ECE0]">{meta.displayName}</div>
              <div className="text-xs text-[#AAB8C2]">{meta.effectDesc}</div>
            </div>
            {active && <Sparkles className="w-5 h-5 text-[#D9AD5B] shrink-0" />}
          </button>
        );
      })}
    </div>
  );
};

const QuestsContent: React.FC<{ state: EverworldUiState }> = ({ state }) => (
  <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-2.5">
    {state.quests.map((q) => {
      const ratio = getQuestProgressRatio(q);
      return (
        <div
          key={q.id}
          className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#F2ECE0]">{q.title}</span>
            {q.isCompleted && <CheckCircle2 className="w-4 h-4 text-[#56C27D] shrink-0" />}
          </div>
          <p className="text-xs text-[#AAB8C2]">{q.description}</p>
          <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full bg-[#56C27D]" style={{ width: `${ratio * 100}%` }} />
          </div>
          <div className="text-[11px] font-mono-tabular text-[#D9AD5B]">
            Progres: {q.currentCount}/{q.targetCount} • Hadiah: {q.rewardCoins} Koin, {q.rewardXp} XP
          </div>
        </div>
      );
    })}

    <div className="rounded-xl bg-[#423217]/75 border border-[#D9AD5B]/50 p-3 space-y-1 text-xs text-[#F2ECE0]">
      <div className="font-semibold text-[#D9AD5B]">Panduan Kontrol Sentuh & Keyboard</div>
      <p>• Joystick Kiri / WASD / Panah: Berjalan & Berenang di air</p>
      <p>• LOMPAT / Spasi: Lompat dengan jump buffer & coyote time</p>
      <p>• Merunduk (C) / Lari (Shift): Stealth dekat satwa atau lari cepat</p>
      <p>• AKSI (E) / Klik objek: Tebang pohon, tambang batu, bicara warga, atau periksa bangunan</p>
      <p>• Putar Kamera: Seret layar 3D • Zoom: Roda mouse • Reset Kamera: R</p>
    </div>
  </div>
);

const QUICK_CHAT_PROMPTS = [
  'Halo, apa kabar hari ini?',
  'Bagaimana kondisi desa sekarang?',
  'Ada yang bisa kubantu?',
];

const NpcAiChatPanel: React.FC<{
  npc: NpcEntity;
  onChatWithNpc: (npcId: string, message: string) => Promise<NpcAiChatResult>;
}> = ({ npc, onChatWithNpc }) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const history = npc.chatHistory ?? [];

  useEffect(() => {
    setErrorMsg(null);
    setDraft('');
  }, [npc.id]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [history.length, sending]);

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || sending) return;
    setSending(true);
    setErrorMsg(null);
    if (!overrideText) setDraft('');

    const result = await onChatWithNpc(npc.id, text);
    setSending(false);
    if (!result.ok) {
      setErrorMsg(result.error ?? 'Gagal menerima balasan dari NPC.');
      if (!overrideText) setDraft(text);
    }
  };

  return (
    <div className="rounded-xl bg-[#131E26] border border-[#D9AD5B]/45 p-3 space-y-2.5 select-text">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#D9AD5B]">
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Obrolan Bebas</span>
        </div>
        {npc.aiAction && (npc.aiActionTimer ?? 0) > 0 && (
          <span className="rounded-md bg-[#1D2D38] border border-[#3B4D5C] px-2 py-0.5 text-[10px] font-medium text-[#E5DEC9]">
            Aksi: {NPC_AI_ACTION_META[npc.aiAction].label}
          </span>
        )}
      </div>

      {/* Chat message list */}
      <div
        ref={scrollRef}
        className="max-h-44 overflow-y-auto everworld-scroll space-y-2 rounded-lg bg-[#0C141A]/85 border border-[#283845]/70 p-2.5"
      >
        {history.length === 0 ? (
          <div className="text-xs text-[#8FA2B0] leading-relaxed">
            Ketik apa saja untuk berbincang langsung dengan {npc.name}. Ia akan mengingat obrolanmu
            dan bereaksi secara mandiri.
          </div>
        ) : (
          history.map((msg, idx) => {
            const isPlayer = msg.role === 'player';
            const em = msg.emotion ? NPC_EMOTION_META[msg.emotion] : null;
            return (
              <div
                key={`${msg.ts}_${idx}`}
                className={`flex flex-col ${isPlayer ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-2.5 py-1.5 text-xs leading-relaxed ${
                    isPlayer
                      ? 'bg-[#D9AD5B]/20 border border-[#D9AD5B]/45 text-[#F5EFE2]'
                      : 'bg-[#1A2833] border border-[#344A5A] text-[#F2ECE0]'
                  }`}
                >
                  {!isPlayer && em && (
                    <div className="flex items-center flex-wrap gap-1.5 mb-1">
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        style={{ backgroundColor: em.bgHex, color: em.colorHex }}
                      >
                        {em.label}
                      </span>
                      {msg.action && (
                        <span className="text-[10px] text-[#9BB0BE]">
                          • {NPC_AI_ACTION_META[msg.action].label}
                        </span>
                      )}
                      {msg.giftItem && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#56C27D]">
                          <Gift className="w-3 h-3" />+{RESOURCE_ITEM_META[msg.giftItem].displayName}
                        </span>
                      )}
                    </div>
                  )}
                  <div>{msg.text}</div>
                </div>
              </div>
            );
          })
        )}
        {sending && (
          <div className="flex items-center gap-1.5 text-xs text-[#D9AD5B]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{npc.name} sedang menanggapi...</span>
          </div>
        )}
      </div>

      {/* Quick topic shortcuts */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_CHAT_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={sending}
            onClick={() => handleSend(prompt)}
            className="rounded-lg bg-[#1A2732] hover:bg-[#233442] disabled:opacity-50 border border-[#344858] px-2 py-1 text-[11px] text-[#D7E0E6] cursor-pointer transition-colors"
          >
            {prompt}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-lg bg-[#2D1519] border border-[#DF5959]/60 px-2.5 py-1.5 text-xs text-[#F4A6A6]">
          {errorMsg}
        </div>
      )}

      {/* Free-text input form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={240}
          disabled={sending}
          placeholder={`Ketik obrolan untuk ${npc.name}...`}
          className="flex-1 h-10 rounded-xl bg-[#0C141A] border border-[#3B4D5C] focus:border-[#D9AD5B] focus:outline-none px-3 text-xs text-[#F2ECE0] placeholder:text-[#788C9A] select-text"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="h-10 px-3.5 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] disabled:opacity-50 text-[#0D1318] font-semibold text-xs flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          <span>Kirim</span>
        </button>
      </form>
    </div>
  );
};

const EntityInspectorContent: React.FC<{
  state: EverworldUiState;
  onRepairBuilding: (id: string) => void;
  onRemovePlayerBuilding: (id: string) => void;
  onEnterInterior: (id: string) => void;
  onTalkToNpc: (id: string) => void;
  onChatWithNpc: (npcId: string, message: string) => Promise<NpcAiChatResult>;
  onGiveItemToNpc: (npcId: string, item: ResourceItem) => void;
  onGatherNode: (id: string) => void;
  onInteractWildlife: (wildlifeId: string, action: 'PET_OR_FEED' | 'TOGGLE_FOLLOW') => void;
}> = ({
  state,
  onRepairBuilding,
  onRemovePlayerBuilding,
  onEnterInterior,
  onTalkToNpc,
  onChatWithNpc,
  onGiveItemToNpc,
  onGatherNode,
  onInteractWildlife,
}) => {
  const target = state.selectedTarget;
  if (!target) return null;

  return (
    <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-3">
      {target.kind === 'npc' &&
        (() => {
          const npc = state.npcs.find((n) => n.id === target.npcId);
          if (!npc) return <div className="text-sm text-[#AAB8C2]">Warga tidak ditemukan.</div>;
          const playerRel = npc.relationships['player'] ?? 15;
          const relTier = getRelationshipTier(playerRel);
          const relTierMeta = NPC_RELATIONSHIP_TIER_META[relTier];
          const partnerName = npc.partnerId
            ? state.npcs.find((n) => n.id === npc.partnerId)?.name ?? 'Pasangan'
            : 'Belum menikah';
          const childrenNames = npc.childrenIds
            .map((cid) => state.npcs.find((n) => n.id === cid)?.name)
            .filter(Boolean);
          const emotionKey = npc.emotion ?? 'netral';
          const emotionMeta = NPC_EMOTION_META[emotionKey];
          const npcInv = getEffectiveNpcInventory(npc);
          const npcStockEntries = GIFTABLE_RESOURCE_ITEMS.filter(
            (it) => (npcInv[it] ?? 0) > 0
          ).map((it) => `${RESOURCE_ITEM_META[it].displayName} x${npcInv[it]}`);
          const playerGiftableItems = GIFTABLE_RESOURCE_ITEMS.filter(
            (it) => (state.player.inventory[it] ?? 0) > 0
          );
          const structuredMemories = npc.structuredMemories ?? [];
          const longTermMemories = structuredMemories.filter((m) => m.tier === 'LONG_TERM');
          const shortTermMemories = structuredMemories.filter((m) => m.tier === 'SHORT_TERM');

          return (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#F2ECE0]">
                    {npc.name} • {OCCUPATION_INFO[npc.occupation].displayName}
                  </h3>
                  <p className="text-xs text-[#AAB8C2]">
                    Usia {npc.ageYears} th (
                    {npc.detailedLifeStage
                      ? HUMAN_LIFECYCLE_STAGE_DISPLAY[npc.detailedLifeStage]
                      : LIFE_STAGE_DISPLAY[npc.lifeStage]}
                    ) • Sifat: {PERSONALITY_DISPLAY[npc.personality]} • Koin: {npc.coins}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span
                    className="rounded-lg border px-2.5 py-0.5 text-[11px] font-bold"
                    style={{
                      backgroundColor: emotionMeta.bgHex,
                      borderColor: emotionMeta.borderHex,
                      color: emotionMeta.colorHex,
                    }}
                  >
                    Emosi: {emotionMeta.label}
                    {typeof npc.emotionIntensity === 'number' ? ` (${npc.emotionIntensity}%)` : ''}
                  </span>
                  <span
                    className="rounded-md border px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      borderColor: `${relTierMeta.colorHex}88`,
                      color: relTierMeta.colorHex,
                      backgroundColor: `${relTierMeta.colorHex}1A`,
                    }}
                  >
                    {relTierMeta.label} • {playerRel}/100
                  </span>
                </div>
              </div>

              <NpcAiChatPanel npc={npc} onChatWithNpc={onChatWithNpc} />

              {/* Player-to-NPC Gift Interaction */}
              <div className="rounded-xl bg-[#16222B] border border-[#3B4D5C]/60 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#D9AD5B] flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5" />
                    Beri Hadiah ke {npc.name}
                  </span>
                  {npc.playerLedger && (
                    <span className="text-[10px] text-[#9BB0BE] font-mono-tabular">
                      Obrolan: {npc.playerLedger.interactionsCount} • Hadiah:{' '}
                      {npc.playerLedger.giftsReceivedFromPlayer} • Konflik:{' '}
                      {npc.playerLedger.conflictCount}
                    </span>
                  )}
                </div>
                {playerGiftableItems.length === 0 ? (
                  <div className="text-[11px] text-[#8FA2B0]">
                    Kamu belum membawa bahan hadiah (Roti, Beri, Herbal, Kayu, Batu, Gandum).
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {playerGiftableItems.map((it) => (
                      <button
                        key={it}
                        type="button"
                        onClick={() => onGiveItemToNpc(npc.id, it)}
                        className="rounded-lg bg-[#1F303C] hover:bg-[#294050] border border-[#D9AD5B]/40 px-2.5 py-1 text-[11px] text-[#F2ECE0] font-medium cursor-pointer transition-colors"
                      >
                        + {RESOURCE_ITEM_META[it].displayName} ({state.player.inventory[it] ?? 0})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1 text-xs">
                <div className="font-semibold text-[#D9AD5B]">
                  Aktivitas Saat Ini: {npc.currentAction}
                </div>
                <div className="text-[#56C27D]">
                  Keahlian: Lv.{npc.skillLevel}/5 • Relasi: {playerRel}/100 ({relTierMeta.label})
                </div>
                <div className="text-[#AAB8C2] font-mono-tabular">
                  Kesehatan: {Math.trunc(npc.health ?? 100)}/{Math.trunc(npc.maxHealth ?? 100)} •
                  Energi: {Math.trunc(npc.energy)}% • Kenyang: {Math.trunc(npc.hunger)}%
                </div>
                {npcStockEntries.length > 0 && (
                  <div className="text-[#CBD5DC]">
                    Stok Warga: {npcStockEntries.join(', ')}
                  </div>
                )}
                {npc.birthYear && (
                  <div className="text-[#AAB8C2]">
                    Lahir: Tahun {npc.birthYear}, Hari {npc.birthDay ?? 1}
                    {npc.isPregnant ? ' • Sedang Mengandung' : ''}
                  </div>
                )}
                {npc.diseaseState && (
                  <div className="text-[#DF5959]">
                    Kondisi Medis: {DISEASE_CATALOG[npc.diseaseState.diseaseId].displayName} (
                    {npc.diseaseState.stage}
                    {npc.diseaseState.treated ? ' • Dirawat Klinik' : ''})
                  </div>
                )}
                <div className="text-[#F2ECE0]">Pasangan: {partnerName}</div>
                {childrenNames.length > 0 && (
                  <div className="text-[#F2ECE0]">Anak: {childrenNames.join(', ')}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onTalkToNpc(npc.id)}
                className="w-full h-10 rounded-xl bg-[#1F2E39] hover:bg-[#293C4A] border border-[#D9AD5B]/45 text-[#E8DFCE] font-semibold text-xs cursor-pointer transition-colors"
              >
                Sapa Cepat (+Relasi & XP)
              </button>

              {structuredMemories.length > 0 ? (
                <div className="space-y-2">
                  {longTermMemories.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-[#D9AD5B]">
                        Memori Jangka Panjang (Permanen • {longTermMemories.length})
                      </div>
                      {longTermMemories.slice(0, 8).map((m) => (
                        <div key={m.id} className="text-xs text-[#E5DEC9] flex items-start gap-1.5">
                          <span className="text-[#D9AD5B] shrink-0">
                            {m.pinned ? '★' : '•'}
                          </span>
                          <span>
                            {m.summary}{' '}
                            <span className="text-[10px] text-[#8FA2B0]">
                              (Th.{m.year} Hr.{m.day})
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {shortTermMemories.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-[#F2ECE0]">
                        Memori Jangka Pendek ({shortTermMemories.length})
                      </div>
                      {shortTermMemories.slice(0, 6).map((m) => (
                        <div key={m.id} className="text-xs text-[#AAB8C2]">
                          • {m.summary}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#F2ECE0]">
                    Memori & Riwayat Hidup (memory_log)
                  </div>
                  {[...npc.memoryLog].reverse().map((m, i) => (
                    <div key={i} className="text-xs text-[#AAB8C2]">
                      • {m}
                    </div>
                  ))}
                </div>
              )}
            </>
          );
        })()}

      {target.kind === 'building' &&
        (() => {
          const bld = state.buildings.find((b) => b.id === target.buildingId);
          if (!bld) return <div className="text-sm text-[#AAB8C2]">Bangunan tidak ditemukan.</div>;
          return (
            <>
              <div>
                <h3 className="font-display text-lg font-bold text-[#F2ECE0]">{bld.name}</h3>
                <p className="text-xs text-[#AAB8C2]">
                  Tipe: {BUILDING_TYPE_META[bld.type].displayName} Lv.{bld.level} • Kondisi:{' '}
                  {Math.trunc(bld.condition)}%
                </p>
                {bld.builtByArchitect && (
                  <div className="text-xs text-[#D9AD5B] mt-1">
                    Dibangun secara otonom oleh AI World Architect
                  </div>
                )}
                {bld.isPlayerBuilt && (
                  <div className="text-xs text-[#56C27D] mt-1">Dibangun oleh Pemain</div>
                )}
              </div>
              {bld.hasInterior && (
                <button
                  type="button"
                  onClick={() => onEnterInterior(bld.id)}
                  className="w-full h-11 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <DoorOpen className="w-4 h-4" />
                  Masuk ke Interior
                </button>
              )}
              {bld.furniture.length > 0 && (
                <div className="text-xs text-[#F2ECE0]">
                  Interior & Perabot: {bld.furniture.join(', ')}
                </div>
              )}
              {(bld.needsRepair || bld.condition < 90) && (
                <button
                  type="button"
                  onClick={() => onRepairBuilding(bld.id)}
                  className="w-full h-11 rounded-xl bg-[#56C27D] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Wrench className="w-4 h-4" />
                  Perbaiki Bangunan (2 Kayu, 1 Batu)
                </button>
              )}
              {bld.isPlayerBuilt && (
                <button
                  type="button"
                  onClick={() => onRemovePlayerBuilding(bld.id)}
                  className="w-full h-11 rounded-xl border border-[#DF5959]/70 text-[#DF5959] font-semibold text-sm cursor-pointer"
                >
                  Bongkar Bangunan (Kembalikan 50% Bahan)
                </button>
              )}
            </>
          );
        })()}

      {target.kind === 'node' &&
        (() => {
          const node = state.resourceNodes.find((n) => n.id === target.nodeId);
          if (!node) return <div className="text-sm text-[#AAB8C2]">Objek tidak ditemukan.</div>;
          const meta = RESOURCE_NODE_META[node.type];
          const yieldMeta = RESOURCE_ITEM_META[meta.yieldItem];
          const linkedPlant = state.lifeSim?.plants.find((pl) => pl.linkedNodeId === node.id);
          return (
            <>
              <h3 className="font-display text-lg font-bold text-[#F2ECE0]">{meta.displayName}</h3>
              <p className="text-sm text-[#F2ECE0]">
                Menghasilkan: {yieldMeta.displayName} • Tersisa: {node.remaining} unit
              </p>
              {linkedPlant && (
                <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1 text-xs">
                  <div className="text-[#56C27D] font-semibold">
                    Fase Biologis: {PLANT_LIFECYCLE_DISPLAY[linkedPlant.stage]} (Gen{' '}
                    {linkedPlant.generation})
                  </div>
                  <div className="text-[#AAB8C2] font-mono-tabular">
                    Kesehatan: {Math.round(linkedPlant.health)}% • Hidrasi:{' '}
                    {Math.round(linkedPlant.hydration * 100)}% • Nutrisi:{' '}
                    {Math.round(linkedPlant.nutrients * 100)}%
                  </div>
                </div>
              )}
              <p className="text-xs text-[#AAB8C2]">
                Dekati objek ini lalu tekan Kumpulkan atau tombol AKSI untuk menambang atau memanen.
              </p>
              <button
                type="button"
                disabled={node.remaining <= 0}
                onClick={() => onGatherNode(node.id)}
                className={`w-full h-11 rounded-xl font-semibold text-sm ${
                  node.remaining > 0
                    ? 'bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] cursor-pointer'
                    : 'bg-[#141D24] text-[#AAB8C2]/50 border border-[#3B4D5C]/40 cursor-not-allowed'
                }`}
              >
                {node.remaining > 0
                  ? `Kumpulkan ${yieldMeta.displayName}`
                  : 'Menunggu Tumbuh Kembali'}
              </button>
            </>
          );
        })()}

      {target.kind === 'wildlife' &&
        (() => {
          const w = state.wildlife.find((animal) => animal.id === target.wildlifeId);
          if (!w) return <div className="text-sm text-[#AAB8C2]">Satwa tidak ditemukan.</div>;
          const meta = WILDLIFE_KIND_META[w.kind];
          const isGlbAnimal = ANIMATED_GLB_WILDLIFE_KINDS.includes(w.kind);
          const dist = Math.hypot(w.x - state.player.x, w.z - state.player.z);
          const isFollowingHero = w.ownerId === 'hero';
          return (
            <>
              <div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="font-display text-lg font-bold text-[#F2ECE0]">
                    {meta.displayName}
                  </h3>
                  {isFollowingHero && (
                    <span className="rounded-md bg-[#56C27D]/20 text-[#56C27D] px-2 py-0.5 text-[10px] font-semibold">
                      Mengikuti Pahlawan
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#D9AD5B]">
                  {WILDLIFE_CATEGORY_DISPLAY[w.category]} • {w.habitat} • Jarak{' '}
                  {Math.round(dist)}m
                </p>
              </div>

              {isGlbAnimal && (
                <ModelPreviewViewport
                  mode="ANIMAL"
                  kind={w.kind}
                  animState={w.animState}
                  className="w-full h-48"
                />
              )}

              <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3 space-y-1 text-xs">
                <div className="flex items-center justify-between text-[#F2ECE0] font-mono-tabular">
                  <span>
                    HP {Math.trunc(w.health)}/{Math.trunc(w.maxHealth)}
                  </span>
                  <span>
                    Stamina {Math.trunc(w.stamina)}% • Usia {Math.trunc(w.ageDays)} hr
                  </span>
                </div>
                <div className="text-[#56C27D]">
                  Fase: {w.lifecycleStage ?? 'ADULT'} ({w.sex ?? 'F'}) • Perilaku: {w.behaviorState}
                </div>
                {typeof w.hunger === 'number' && typeof w.thirst === 'number' && (
                  <div className="text-[#AAB8C2] font-mono-tabular">
                    Kenyang: {Math.trunc(w.hunger)}% • Hidrasi: {Math.trunc(w.thirst)}%
                    {w.isPregnant ? ' • Mengandung' : ''}
                  </div>
                )}
                {w.diseaseState && (
                  <div className="text-[#DF5959]">
                    Penyakit: {DISEASE_CATALOG[w.diseaseState.diseaseId].displayName} (
                    {w.diseaseState.stage})
                  </div>
                )}
                {w.herdId && <div className="text-[#AAB8C2]">Kawanan: {w.herdId}</div>}
                <p className="text-[#AAB8C2] pt-0.5">{meta.behaviorDesc}</p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onInteractWildlife(w.id, 'PET_OR_FEED')}
                  className="w-full h-11 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Heart className="w-4 h-4" />
                  Beri Makan / Elus (+HP & XP)
                </button>

                {w.category === WildlifeCategory.COMPANION && (
                  <button
                    type="button"
                    onClick={() => onInteractWildlife(w.id, 'TOGGLE_FOLLOW')}
                    className={`w-full h-11 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 border cursor-pointer ${
                      isFollowingHero
                        ? 'border-[#D9AD5B] text-[#D9AD5B] hover:bg-[#D9AD5B]/10'
                        : 'bg-[#56C27D] text-[#0D1318] border-[#56C27D]'
                    }`}
                  >
                    <Footprints className="w-4 h-4" />
                    {isFollowingHero ? 'Suruh Jaga Desa' : 'Ajak Ikuti Pahlawan'}
                  </button>
                )}
              </div>
            </>
          );
        })()}
    </div>
  );
};

interface ActiveSheetHostProps {
  state: EverworldUiState;
  onClose: () => void;
  onConsumeItem: (item: ResourceItem) => void;
  onEquipTool: (item: ResourceItem) => void;
  onCraft: (recipe: CraftingRecipe) => void;
  onEnterPlacement: (type: BuildingType) => void;
  onBuyMarket: (item: ResourceItem) => void;
  onSellMarket: (item: ResourceItem) => void;
  onDonateVillage: () => void;
  onForceArchitect: () => void;
  onSaveGame: () => void;
  onResetWorld: () => void;
  onRepairBuilding: (buildingId: string) => void;
  onRemovePlayerBuilding: (buildingId: string) => void;
  onSelectNpc: (npcId: string) => void;
  onTalkToNpc: (npcId: string) => void;
  onChatWithNpc: (npcId: string, message: string) => Promise<NpcAiChatResult>;
  onGiveItemToNpc: (npcId: string, item: ResourceItem) => void;
  onGatherNode: (nodeId: string) => void;
  onInteractWildlife: (wildlifeId: string, action: 'PET_OR_FEED' | 'TOGGLE_FOLLOW') => void;
  onResearchTech: (tech: TechNode) => void;
  onEnactPolicy: (policy: VillagePolicy) => void;
  onSetWaypoint: (x: number, z: number) => void;
  onClearWaypoint: () => void;
  onSimulateTimeSkip: (hours: number) => void;
  onEnterInterior: (buildingId: string) => void;
  onReturnToTitle: () => void;
}

const SHEET_TITLES: Record<WorldSheet, string> = {
  [WorldSheet.NONE]: '',
  [WorldSheet.INVENTORY]: 'Tas & Peralatan',
  [WorldSheet.CRAFTING]: 'Meja Rakit',
  [WorldSheet.BUILD_MODE]: 'Konstruksi Pemain',
  [WorldSheet.MARKET]: 'Pasar Everdale',
  [WorldSheet.VILLAGE_ARCHITECT]: 'Desa Everdale & AI Architect',
  [WorldSheet.WORLD_MAP]: 'Peta Dunia & Kronik',
  [WorldSheet.TECH_MAGIC]: 'Teknologi & Ilmu Aether',
  [WorldSheet.SOCIETY_POLITICS]: 'Masyarakat, Politik & Ekologi',
  [WorldSheet.QUESTS]: 'Misi & Panduan',
  [WorldSheet.WILDLIFE_ENCYCLOPEDIA]: 'Ensiklopedia Satwa 3D',
  [WorldSheet.NATURE_CATALOGUE]: 'Katalog Alam & Aset 3D',
  [WorldSheet.ENTITY_INSPECTOR]: 'Inspeksi Dunia',
};

export const ActiveSheetHost: React.FC<ActiveSheetHostProps> = (props) => {
  const { state, onClose } = props;
  if (state.activeSheet === WorldSheet.NONE) return null;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#05090C]/72 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[620px] h-[min(86vh,760px)] max-h-[88dvh] rounded-2xl bg-[#0F171D]/96 border border-[#D9AD5B]/55 shadow-[0_18px_46px_rgba(3,7,11,0.78)] ring-1 ring-inset ring-white/[0.05] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-[#D9AD5B]/25 bg-[#121C24]/90 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold tracking-wide text-[#D9AD5B]">
            {SHEET_TITLES[state.activeSheet]}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[#1C2A35] flex items-center justify-center text-[#AAB8C2] hover:text-[#F2ECE0] cursor-pointer transition-colors"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {state.activeSheet === WorldSheet.INVENTORY && (
          <InventoryContent
            state={state}
            onConsume={props.onConsumeItem}
            onEquip={props.onEquipTool}
          />
        )}
        {state.activeSheet === WorldSheet.CRAFTING && (
          <CraftingContent state={state} onCraft={props.onCraft} />
        )}
        {state.activeSheet === WorldSheet.BUILD_MODE && (
          <BuildMenuContent state={state} onSelectType={props.onEnterPlacement} />
        )}
        {state.activeSheet === WorldSheet.MARKET && (
          <MarketContent
            state={state}
            onBuy={props.onBuyMarket}
            onSell={props.onSellMarket}
          />
        )}
        {state.activeSheet === WorldSheet.VILLAGE_ARCHITECT && (
          <VillageArchitectContent
            state={state}
            onDonateVillage={props.onDonateVillage}
            onForceArchitect={props.onForceArchitect}
            onSaveGame={props.onSaveGame}
            onResetWorld={props.onResetWorld}
            onSelectNpc={props.onSelectNpc}
            onReturnToTitle={props.onReturnToTitle}
          />
        )}
        {state.activeSheet === WorldSheet.WORLD_MAP && (
          <WorldMapAndChronicleContent
            state={state}
            onSetWaypoint={props.onSetWaypoint}
            onClearWaypoint={props.onClearWaypoint}
            onSimulateTimeSkip={props.onSimulateTimeSkip}
          />
        )}
        {state.activeSheet === WorldSheet.TECH_MAGIC && (
          <TechAndMagicContent state={state} onResearch={props.onResearchTech} />
        )}
        {state.activeSheet === WorldSheet.SOCIETY_POLITICS && (
          <SocietyAndPoliticsContent state={state} onEnactPolicy={props.onEnactPolicy} />
        )}
        {state.activeSheet === WorldSheet.QUESTS && <QuestsContent state={state} />}
        {state.activeSheet === WorldSheet.WILDLIFE_ENCYCLOPEDIA && (
          <WildlifeEncyclopediaContent
            state={state}
            onSetWaypoint={props.onSetWaypoint}
            onInteractWildlife={props.onInteractWildlife}
            onClose={onClose}
          />
        )}
        {state.activeSheet === WorldSheet.NATURE_CATALOGUE && (
          <NatureCatalogueContent state={state} />
        )}
        {state.activeSheet === WorldSheet.ENTITY_INSPECTOR && (
          <EntityInspectorContent
            state={state}
            onRepairBuilding={props.onRepairBuilding}
            onRemovePlayerBuilding={props.onRemovePlayerBuilding}
            onEnterInterior={props.onEnterInterior}
            onTalkToNpc={props.onTalkToNpc}
            onChatWithNpc={props.onChatWithNpc}
            onGiveItemToNpc={props.onGiveItemToNpc}
            onGatherNode={props.onGatherNode}
            onInteractWildlife={props.onInteractWildlife}
          />
        )}
      </div>
    </div>
  );
};
