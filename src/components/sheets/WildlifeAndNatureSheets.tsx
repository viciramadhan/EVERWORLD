import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Cpu,
  Heart,
  Layers,
  PawPrint,
  Play,
  Sparkles,
  Trees,
} from 'lucide-react';
import {
  ANIMAL_ASSET_CATALOG,
  AnimalAssetEntry,
  NATURE_ASSET_CATALOG,
  NatureAssetEntry,
  NatureCategory,
  TROPICAL_RUIN_LANDMARKS,
} from '../../assets/assetManifests';
import { TERRAIN_BIOME_DISPLAY } from '../../engine/terrainEngine';
import { AssetIntegrationStage, glbAssetManager } from '../../gl/glbAssetManager';
import {
  WILDLIFE_CATEGORY_DISPLAY,
  WILDLIFE_KIND_META,
  WildlifeCategory,
} from '../../model/blueprintModels';
import { EverworldUiState, ResourceNodeType } from '../../model/worldModels';
import { ModelPreviewViewport } from '../world/ModelPreviewViewport';

const STAGE_LABELS: Record<AssetIntegrationStage, { label: string; color: string }> = {
  DISCOVERED: { label: 'Terdaftar', color: '#AAB8C2' },
  PARSED: { label: 'Terurai GLB', color: '#60A5FA' },
  MESH_LOADED: { label: 'Mesh Siap', color: '#38BDF8' },
  MATERIAL_LOADED: { label: 'Tekstur Siap', color: '#56C27D' },
  RENDERED: { label: 'Dirender 3D', color: '#D9AD5B' },
  ANIMATED: { label: 'Animasi Aktif', color: '#56C27D' },
};

const NATURE_CATEGORY_LABELS: Record<NatureCategory, string> = {
  TREE: 'Pohon',
  BUSH: 'Semak',
  FLOWER: 'Bunga',
  GRASS: 'Rumput',
  ROCK: 'Bebatuan',
  RUIN: 'Reruntuhan',
};

export const WildlifeEncyclopediaContent: React.FC<{
  state: EverworldUiState;
  onSetWaypoint: (x: number, z: number) => void;
  onInteractWildlife: (wildlifeId: string, action: 'PET_OR_FEED' | 'TOGGLE_FOLLOW') => void;
  onClose: () => void;
}> = ({ state, onSetWaypoint, onInteractWildlife, onClose }) => {
  const [filterCategory, setFilterCategory] = useState<WildlifeCategory | null>(null);
  const [selectedId, setSelectedId] = useState<string>(ANIMAL_ASSET_CATALOG[0].id);
  const [availableClips, setAvailableClips] = useState<string[]>([]);
  const [selectedClip, setSelectedClip] = useState<string | null>(null);
  const [, setRevision] = useState(0);

  useEffect(() => glbAssetManager.subscribe(() => setRevision((r) => r + 1)), []);

  const filteredCatalog = useMemo(
    () =>
      filterCategory
        ? ANIMAL_ASSET_CATALOG.filter((a) => a.category === filterCategory)
        : ANIMAL_ASSET_CATALOG,
    [filterCategory]
  );

  const selected: AnimalAssetEntry =
    filteredCatalog.find((a) => a.id === selectedId) ??
    filteredCatalog[0] ??
    ANIMAL_ASSET_CATALOG[0];

  const matchingEntities = useMemo(
    () => state.wildlife.filter((w) => w.kind === selected.kind),
    [state.wildlife, selected.kind]
  );

  const nearestEntity = useMemo(() => {
    let best = matchingEntities[0] ?? null;
    let bestDist = Infinity;
    for (const w of matchingEntities) {
      const d = Math.hypot(w.x - state.player.x, w.z - state.player.z);
      if (d < bestDist) {
        bestDist = d;
        best = w;
      }
    }
    return best ? { entity: best, dist: bestDist } : null;
  }, [matchingEntities, state.player.x, state.player.z]);

  const discoveredSet = new Set(state.discoveredWildlifeKinds);
  const totalDiscoveredGlb = ANIMAL_ASSET_CATALOG.filter((a) => discoveredSet.has(a.kind)).length;
  const stage = glbAssetManager.getStage(selected.id);
  const stageMeta = STAGE_LABELS[stage];
  const isDiscovered = discoveredSet.has(selected.kind);

  return (
    <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-3">
      {/* Header Summary */}
      <div className="rounded-xl bg-[#423217]/75 border border-[#D9AD5B]/60 p-3 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-semibold text-[#D9AD5B]">
            <PawPrint className="w-4 h-4" />
            <span>Ensiklopedia Satwa 3D Everworld</span>
          </div>
          <div className="text-xs text-[#F2ECE0] mt-0.5">
            Spesies GLB Teramati: {totalDiscoveredGlb}/{ANIMAL_ASSET_CATALOG.length} • Populasi Aktif:{' '}
            {state.wildlife.length} satwa
          </div>
        </div>
        <span className="rounded-lg bg-[#141D24] border border-[#D9AD5B]/40 px-2.5 py-1 text-[11px] font-mono-tabular text-[#56C27D]">
          {ANIMAL_ASSET_CATALOG.length} Rigged GLB
        </span>
      </div>

      {/* Category Filter */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setFilterCategory(null)}
          className={`px-3 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
            filterCategory === null
              ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
              : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
          }`}
        >
          Semua ({ANIMAL_ASSET_CATALOG.length})
        </button>
        {[WildlifeCategory.DOMESTIC, WildlifeCategory.COMPANION, WildlifeCategory.WILD].map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilterCategory(cat)}
            className={`px-3 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
              filterCategory === cat
                ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
            }`}
          >
            {WILDLIFE_CATEGORY_DISPLAY[cat]}
          </button>
        ))}
      </div>

      {/* Interactive 3D Animal Preview */}
      <ModelPreviewViewport
        mode="ANIMAL"
        kind={selected.kind}
        clipName={selectedClip}
        onClipsDiscovered={(clips) => {
          setAvailableClips(clips);
          setSelectedClip(clips[0] ?? null);
        }}
        className="w-full h-56"
      />

      {/* Active Species Details + Clip Controls */}
      <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/70 p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display text-base font-bold text-[#F2ECE0]">{selected.name}</h3>
              {isDiscovered ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#56C27D]/20 text-[#56C27D] px-2 py-0.5 text-[10px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  Ditemukan
                </span>
              ) : (
                <span className="rounded-md bg-[#3B4D5C]/40 text-[#AAB8C2] px-2 py-0.5 text-[10px] font-medium">
                  Belum Ditemukan
                </span>
              )}
            </div>
            <div className="text-xs text-[#D9AD5B] mt-0.5">
              {WILDLIFE_CATEGORY_DISPLAY[selected.category]} • {selected.jointCount} Tulang Skeleton •{' '}
              Tinggi {selected.targetHeightMeters.toFixed(2)}m
            </div>
          </div>

          <span
            className="rounded-md px-2 py-0.5 text-[10px] font-semibold border"
            style={{
              borderColor: `${stageMeta.color}66`,
              color: stageMeta.color,
              backgroundColor: `${stageMeta.color}18`,
            }}
          >
            {stageMeta.label}
          </span>
        </div>

        <div className="text-xs text-[#F2ECE0]">
          <span className="text-[#AAB8C2]">Habitat:</span> {selected.habitatLabel}
        </div>
        <p className="text-xs text-[#AAB8C2] leading-relaxed">{selected.behaviorSummary}</p>

        {/* Animation Clip Selector */}
        {availableClips.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-semibold text-[#D9AD5B] flex items-center gap-1">
              <Play className="w-3 h-3" />
              Klip Animasi Skeletal ({availableClips.length} klip):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {availableClips.map((clip) => {
                const active = selectedClip === clip;
                return (
                  <button
                    key={clip}
                    type="button"
                    onClick={() => setSelectedClip(clip)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono-tabular border cursor-pointer ${
                      active
                        ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                        : 'bg-[#141D24] border-[#3B4D5C] text-[#F2ECE0] hover:border-[#D9AD5B]/60'
                    }`}
                  >
                    {clip}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* World Actions for Species */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#3B4D5C]/50">
          <div className="text-xs text-[#AAB8C2] font-mono-tabular">
            Populasi Hidup: {matchingEntities.length}
            {nearestEntity
              ? ` • Terdekat ${Math.round(nearestEntity.dist)}m (${WILDLIFE_KIND_META[selected.kind].displayName})`
              : ''}
          </div>
          <div className="flex items-center gap-2">
            {nearestEntity && nearestEntity.dist <= 8.5 && (
              <button
                type="button"
                onClick={() => onInteractWildlife(nearestEntity.entity.id, 'PET_OR_FEED')}
                className="px-3 py-1.5 rounded-xl bg-[#56C27D] text-[#0D1318] font-semibold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5" />
                Sapa / Beri Makan
              </button>
            )}
            {nearestEntity && (
              <button
                type="button"
                onClick={() => {
                  onSetWaypoint(nearestEntity.entity.x, nearestEntity.entity.z);
                  onClose();
                }}
                className="px-3 py-1.5 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] font-semibold text-xs flex items-center gap-1 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                Tandai di Kompas
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Species Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {filteredCatalog.map((entry) => {
          const isSelected = entry.id === selected.id;
          const count = state.wildlife.filter((w) => w.kind === entry.kind).length;
          const known = discoveredSet.has(entry.kind);
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => {
                setSelectedClip(null);
                setSelectedId(entry.id);
              }}
              className={`text-left rounded-xl p-2.5 border cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#423217]/80 border-[#D9AD5B]'
                  : 'bg-[#1B2730] border-[#3B4D5C]/60 hover:border-[#D9AD5B]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-[#F2ECE0] truncate">{entry.name}</span>
                {known && <CheckCircle2 className="w-3.5 h-3.5 text-[#56C27D] shrink-0" />}
              </div>
              <div className="text-[10px] text-[#AAB8C2] mt-0.5 truncate">
                {entry.sourceFile} • {count} ekor
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const NatureCatalogueContent: React.FC<{
  state: EverworldUiState;
}> = ({ state }) => {
  const [filterCat, setFilterCat] = useState<NatureCategory | null>(null);
  const [selectedId, setSelectedId] = useState<NatureAssetEntry['id']>('birch_trees');
  const [variantIdx, setVariantIdx] = useState(0);
  const [, setRevision] = useState(0);

  useEffect(() => glbAssetManager.subscribe(() => setRevision((r) => r + 1)), []);

  const telemetry = glbAssetManager.getTelemetry();

  const filteredPacks = useMemo(
    () =>
      filterCat
        ? NATURE_ASSET_CATALOG.filter((n) => n.category === filterCat)
        : NATURE_ASSET_CATALOG,
    [filterCat]
  );

  const selected =
    filteredPacks.find((p) => p.id === selectedId) ?? filteredPacks[0] ?? NATURE_ASSET_CATALOG[0];
  const safeVariantIdx = Math.abs(variantIdx) % selected.variants.length;
  const stage = glbAssetManager.getStage(selected.id);
  const stageMeta = STAGE_LABELS[stage];

  const matchingNodeCount = useMemo(() => {
    if (selected.category === 'TREE') {
      return state.resourceNodes.filter((n) => n.type === ResourceNodeType.TREE).length;
    }
    if (selected.category === 'BUSH') {
      return state.resourceNodes.filter(
        (n) => n.type === ResourceNodeType.SHRUB || n.type === ResourceNodeType.HERB_PATCH
      ).length;
    }
    if (selected.category === 'FLOWER') {
      return state.resourceNodes.filter((n) => n.type === ResourceNodeType.HERB_PATCH).length;
    }
    if (selected.category === 'ROCK') {
      return state.resourceNodes.filter(
        (n) => n.type === ResourceNodeType.STONE_ROCK || n.type === ResourceNodeType.ORE_VEIN
      ).length;
    }
    if (selected.category === 'RUIN') {
      return TROPICAL_RUIN_LANDMARKS.length;
    }
    return telemetry.visibleVegetationInstances;
  }, [selected.category, state.resourceNodes, telemetry.visibleVegetationInstances]);

  return (
    <div className="flex-1 overflow-y-auto everworld-scroll p-4 space-y-3">
      {/* Asset Pipeline Telemetry Card */}
      <div className="rounded-xl bg-[#423217]/75 border border-[#D9AD5B]/60 p-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-[#D9AD5B]">
            <Cpu className="w-4 h-4" />
            <span>Telemetri Pipeline GLB Real-Time</span>
          </div>
          <span className="text-[11px] font-mono-tabular text-[#56C27D]">
            {telemetry.loadedGlbCount}/{telemetry.totalCatalogGlbs} GLB Dimuat
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px] font-mono-tabular text-[#F2ECE0]">
          <div className="rounded-lg bg-[#141D24]/85 px-2 py-1">
            Varian Flora: <span className="text-[#D9AD5B]">{telemetry.variantPrototypeCount}</span>
          </div>
          <div className="rounded-lg bg-[#141D24]/85 px-2 py-1">
            Tekstur GPU: <span className="text-[#56C27D]">{telemetry.textureCount}</span>
          </div>
          <div className="rounded-lg bg-[#141D24]/85 px-2 py-1">
            Memori Aset: <span className="text-[#38BDF8]">{telemetry.estimatedCpuGpuMb} MB</span>
          </div>
          <div className="rounded-lg bg-[#141D24]/85 px-2 py-1">
            Rangka Satwa: <span className="text-[#D9AD5B]">{telemetry.activeAnimalSkeletons}</span>
          </div>
          <div className="rounded-lg bg-[#141D24]/85 px-2 py-1">
            Mixer Aktif: <span className="text-[#56C27D]">{telemetry.activeAnimControllers}</span>
          </div>
          <div className="rounded-lg bg-[#141D24]/85 px-2 py-1">
            Instanced Mesh: <span className="text-[#56C27D]">{telemetry.visibleVegetationInstances}</span>
          </div>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setFilterCat(null)}
          className={`px-3 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
            filterCat === null
              ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
              : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
          }`}
        >
          Semua ({NATURE_ASSET_CATALOG.length})
        </button>
        {(Object.keys(NATURE_CATEGORY_LABELS) as NatureCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilterCat(cat)}
            className={`px-3 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
              filterCat === cat
                ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
            }`}
          >
            {NATURE_CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {/* 3D Nature Model Preview */}
      <ModelPreviewViewport
        mode="NATURE"
        natureId={selected.id}
        variantIndex={safeVariantIdx}
        className="w-full h-56"
      />

      {/* Pack Metadata & Variant Switcher */}
      <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/70 p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <Trees className="w-4 h-4 text-[#56C27D]" />
              <h3 className="font-display text-base font-bold text-[#F2ECE0]">{selected.name}</h3>
            </div>
            <div className="text-xs text-[#D9AD5B] mt-0.5">
              {selected.sourceFile} • Tinggi Standar {selected.targetHeightMeters}m •{' '}
              {selected.resourceRole ?? 'Vegetasi Instanced'}
            </div>
          </div>
          <span
            className="rounded-md px-2 py-0.5 text-[10px] font-semibold border"
            style={{
              borderColor: `${stageMeta.color}66`,
              color: stageMeta.color,
              backgroundColor: `${stageMeta.color}18`,
            }}
          >
            {stageMeta.label}
          </span>
        </div>

        <p className="text-xs text-[#AAB8C2]">{selected.placementNotes}</p>

        {/* Variants */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#D9AD5B] flex items-center gap-1">
            <Layers className="w-3 h-3" />
            Varian Mesh dalam GLB ({selected.variants.length} varian):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {selected.variants.map((vName, idx) => {
              const active = safeVariantIdx === idx;
              return (
                <button
                  key={vName}
                  type="button"
                  onClick={() => setVariantIdx(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular border cursor-pointer ${
                    active
                      ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                      : 'bg-[#141D24] border-[#3B4D5C] text-[#F2ECE0] hover:border-[#D9AD5B]/60'
                  }`}
                >
                  {vName}
                </button>
              );
            })}
          </div>
        </div>

        {/* Biomes & World Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#3B4D5C]/50">
          <div className="flex flex-wrap gap-1">
            {selected.biomes.map((b) => (
              <span
                key={b}
                className="rounded-md bg-[#141D24] border border-[#3B4D5C]/60 px-2 py-0.5 text-[10px] text-[#56C27D]"
              >
                {TERRAIN_BIOME_DISPLAY[b]}
              </span>
            ))}
          </div>
          <span className="text-[11px] font-mono-tabular text-[#AAB8C2] flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#D9AD5B]" />
            Aktif di Dunia: {matchingNodeCount}
          </span>
        </div>
      </div>

      {/* Pack Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {filteredPacks.map((pack) => {
          const isSelected = pack.id === selected.id;
          const st = glbAssetManager.getStage(pack.id);
          return (
            <button
              key={pack.id}
              type="button"
              onClick={() => {
                setSelectedId(pack.id);
                setVariantIdx(0);
              }}
              className={`text-left rounded-xl p-2.5 border cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#423217]/80 border-[#D9AD5B]'
                  : 'bg-[#1B2730] border-[#3B4D5C]/60 hover:border-[#D9AD5B]/60'
              }`}
            >
              <div className="text-xs font-semibold text-[#F2ECE0] truncate">{pack.name}</div>
              <div className="text-[10px] text-[#AAB8C2] mt-0.5 truncate">
                {pack.variants.length} varian • {STAGE_LABELS[st].label}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
