import React from 'react';
import {
  BedDouble,
  DoorOpen,
  LogOut,
  Play,
  Save,
  Store,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  getInteriorArchetype,
  getInteriorRoomSpec,
} from '../../engine/buildingInteriorSystem';
import {
  GRAPHICS_QUALITY_META,
  GraphicsQualityPreset,
  WORLD_EVOLUTION_ERA_META,
} from '../../model/blueprintModels';
import {
  BUILDING_TYPE_META,
  EverworldUiState,
  OfflineSimulationSummary,
  WorldSheet,
} from '../../model/worldModels';

export const OfflineCatchupDialog: React.FC<{
  summary: OfflineSimulationSummary | null;
  onDismiss: () => void;
}> = ({ summary, onDismiss }) => {
  if (!summary) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onDismiss}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#0F171D]/96 border border-[#D9AD5B]/60 p-5 space-y-3 shadow-[0_16px_42px_rgba(3,7,11,0.78)] ring-1 ring-inset ring-white/[0.05]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-lg font-bold text-[#D9AD5B]">
          Laporan Simulasi Offline
        </h2>
        <div className="space-y-1.5 text-sm text-[#F2ECE0]">
          <p className="text-[#AAB8C2]">
            Selama kamu pergi, dunia EVERWORLD terus berjalan selama {summary.simulatedGameHours}{' '}
            jam game:
          </p>
          <p>• Produksi Pangan: +{summary.foodProduced}</p>
          <p>• Produksi Kayu: +{summary.woodProduced}</p>
          <p>• Produksi Batu: +{summary.stoneProduced}</p>
          {(summary.births || summary.deaths || summary.gravesAdded || summary.plantSeedsSprouted || summary.disastersOccurred) ? (
            <div className="pt-1.5 border-t border-[#3B4D5C]/50 text-xs text-[#AAB8C2] space-y-0.5">
              <div>
                • Dinamika Ekosistem: {summary.plantSeedsSprouted ?? 0} bibit tumbuh,{' '}
                {summary.births ?? 0} kelahiran warga, {summary.deaths ?? 0} wafat (
                {summary.gravesAdded ?? 0} makam)
              </div>
              {(summary.disastersOccurred ?? 0) > 0 && (
                <div className="text-[#DF5959]">
                  • Bencana Alam Terjadi: {summary.disastersOccurred} kejadian
                </div>
              )}
            </div>
          ) : null}
          {summary.architectEvents.length > 0 && (
            <div className="pt-2 border-t border-[#3B4D5C]/60 space-y-1">
              <div className="text-xs font-semibold text-[#F2ECE0]">
                Keputusan AI World Architect:
              </div>
              {summary.architectEvents.map((ev, i) => (
                <p key={i} className="text-xs text-[#D9AD5B]">
                  • {ev}
                </p>
              ))}
            </div>
          )}
        </div>
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onDismiss}
            className="px-4 py-2 rounded-xl bg-[#D9AD5B] text-[#0D1318] font-semibold text-sm cursor-pointer"
          >
            Lanjutkan Bermain
          </button>
        </div>
      </div>
    </div>
  );
};

interface PauseMenuOverlayProps {
  state: EverworldUiState;
  onResume: () => void;
  onSaveGame: () => void;
  onSelectQuality: (preset: GraphicsQualityPreset) => void;
  onSetSimSpeed: (speed: number) => void;
  onSetCameraSensitivity: (sens: number) => void;
  onToggleAudio: () => void;
  onReturnToTitle: () => void;
}

export const PauseMenuOverlay: React.FC<PauseMenuOverlayProps> = ({
  state,
  onResume,
  onSaveGame,
  onSelectQuality,
  onSetSimSpeed,
  onSetCameraSensitivity,
  onToggleAudio,
  onReturnToTitle,
}) => {
  if (!state.isPaused) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#05090C]/75 p-4"
      onClick={onResume}
    >
      <div
        className="w-full max-w-[520px] max-h-[88vh] overflow-y-auto everworld-scroll rounded-2xl bg-[#0F171D]/96 border border-[#D9AD5B]/60 p-5 space-y-3.5 shadow-[0_16px_42px_rgba(3,7,11,0.78)] ring-1 ring-inset ring-white/[0.05]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-[#D9AD5B]">Jeda Simulasi</h2>
            <p className="text-xs text-[#AAB8C2]">
              {state.worldConfig.worldName} • {WORLD_EVOLUTION_ERA_META[state.evolutionEra].title}
            </p>
          </div>
          <button
            type="button"
            onClick={onResume}
            className="w-8 h-8 rounded-lg hover:bg-[#1B2730] flex items-center justify-center text-[#AAB8C2] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <hr className="border-[#3B4D5C]/50" />

        <button
          type="button"
          onClick={onResume}
          className="w-full h-11 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Play className="w-4 h-4" />
          Lanjutkan Bermain
        </button>

        <button
          type="button"
          onClick={onSaveGame}
          className="w-full h-11 rounded-xl border border-[#3B4D5C] hover:border-[#D9AD5B] text-[#F2ECE0] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4 text-[#D9AD5B]" />
          Simpan Dunia Sekarang
        </button>

        <hr className="border-[#3B4D5C]/40" />

        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#D9AD5B]">Kualitas Grafis 3D</div>
          <div className="flex flex-wrap gap-1.5">
            {Object.values(GraphicsQualityPreset).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onSelectQuality(preset)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                  state.graphicsQuality === preset
                    ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                    : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                }`}
              >
                {GRAPHICS_QUALITY_META[preset].displayName}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#F2ECE0]">Kecepatan Simulasi</div>
          <div className="flex gap-2">
            {[
              [1, '1x Normal'],
              [2, '2x Cepat'],
              [3, '3x Evolusi'],
            ].map(([spd, label]) => (
              <button
                key={String(spd)}
                type="button"
                onClick={() => onSetSimSpeed(Number(spd))}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                  state.worldConfig.simulationSpeed === spd
                    ? 'bg-[#56C27D] border-[#56C27D] text-[#0D1318] font-semibold'
                    : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-[#F2ECE0]">Sensitivitas Kamera</span>
            <span className="font-mono-tabular text-[#D9AD5B]">
              {state.cameraSensitivity.toFixed(1)}x
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            value={state.cameraSensitivity}
            onChange={(e) => onSetCameraSensitivity(parseFloat(e.target.value))}
            className="w-full accent-[#D9AD5B]"
          />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-sm text-[#F2ECE0]">Suara & Efek Audio</span>
          <button
            type="button"
            onClick={onToggleAudio}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              !state.audioMuted
                ? 'bg-[#56C27D] text-[#0D1318]'
                : 'bg-[#1B2730] text-[#AAB8C2] border border-[#3B4D5C]'
            }`}
          >
            {!state.audioMuted ? 'Aktif' : 'Dibisukan'}
          </button>
        </div>

        <hr className="border-[#3B4D5C]/40" />

        <button
          type="button"
          onClick={onReturnToTitle}
          className="w-full h-11 rounded-xl border border-[#DF5959]/70 hover:bg-[#DF5959]/15 text-[#DF5959] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Kembali ke Menu Utama
        </button>
      </div>
    </div>
  );
};

interface BuildingInteriorOverlayProps {
  state: EverworldUiState;
  onExitInterior: () => void;
  onRestAtBuilding: (buildingId: string) => void;
  onOpenSheet: (sheet: WorldSheet) => void;
}

export const BuildingInteriorOverlay: React.FC<BuildingInteriorOverlayProps> = ({
  state,
  onExitInterior,
  onRestAtBuilding,
  onOpenSheet,
}) => {
  const bldId = state.activeInteriorBuildingId;
  if (!bldId) return null;
  const bld = state.buildings.find((b) => b.id === bldId);
  if (!bld) return null;

  const archetype = getInteriorArchetype(bld, state.npcs);
  const spec = getInteriorRoomSpec(archetype);
  const indoorNpcs = state.npcs.filter((n) => n.insideBuildingId === bld.id);

  const canRest = spec.furniture.some((f) => f.interactAction === 'REST');
  const canCraftInside = spec.furniture.some((f) => f.interactAction === 'CRAFT');
  const isMarket = spec.furniture.some((f) => f.interactAction === 'MARKET');

  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 sm:top-3 z-20 flex justify-center px-3">
      <div className="pointer-events-auto max-w-[min(94vw,540px)] rounded-2xl bg-[#0D1419]/90 border border-[#D9AD5B]/55 px-3 py-2 shadow-[0_10px_28px_rgba(4,8,12,0.65)] ring-1 ring-inset ring-white/[0.05] space-y-1.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-xl bg-[#2B2111] border border-[#D9AD5B]/55 flex items-center justify-center shrink-0">
              <DoorOpen className="w-4 h-4 text-[#D9AD5B]" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-xs sm:text-sm font-bold text-[#F2ECE0] truncate">
                {bld.name}
              </div>
              <div className="text-[10px] text-[#AAB8C2] truncate">
                {spec.titleLabel} • {BUILDING_TYPE_META[bld.type].displayName} Lv.{bld.level}
                {indoorNpcs.length > 0 ? ` • ${indoorNpcs.length} warga di dalam` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canRest && (
              <button
                type="button"
                onClick={() => onRestAtBuilding(bld.id)}
                title="Istirahat & Pulihkan Diri (+6 Jam)"
                className="h-8 px-2.5 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] active:scale-95 text-[#0D1318] font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-[background-color,transform]"
              >
                <BedDouble className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Istirahat</span>
              </button>
            )}

            {canCraftInside && (
              <button
                type="button"
                onClick={() => onOpenSheet(WorldSheet.CRAFTING)}
                title="Buka Meja Rakit / Tungku"
                className="h-8 px-2.5 rounded-xl bg-[#16222B] border border-[#D9AD5B]/50 hover:border-[#D9AD5B] active:scale-95 text-[#F2ECE0] font-semibold text-[11px] flex items-center gap-1 cursor-pointer transition-[border-color,transform]"
              >
                <Wrench className="w-3.5 h-3.5 text-[#D9AD5B]" />
                <span className="hidden sm:inline">Rakit</span>
              </button>
            )}

            {isMarket && (
              <button
                type="button"
                onClick={() => onOpenSheet(WorldSheet.MARKET)}
                title="Buka Bursa Dagang"
                className="h-8 px-2.5 rounded-xl bg-[#16222B] border border-[#D9AD5B]/50 hover:border-[#D9AD5B] active:scale-95 text-[#F2ECE0] font-semibold text-[11px] flex items-center gap-1 cursor-pointer transition-[border-color,transform]"
              >
                <Store className="w-3.5 h-3.5 text-[#D9AD5B]" />
                <span className="hidden sm:inline">Pasar</span>
              </button>
            )}

            <button
              type="button"
              onClick={onExitInterior}
              title="Keluar Bangunan (Esc / E di Pintu)"
              className="h-8 px-2.5 rounded-xl bg-[#18262E] border border-[#56C27D]/60 hover:bg-[#1E342A] active:scale-95 text-[#E5DEC9] font-semibold text-[11px] flex items-center gap-1 cursor-pointer transition-[background-color,transform]"
            >
              <LogOut className="w-3.5 h-3.5 text-[#56C27D]" />
              <span>Keluar</span>
            </button>
          </div>
        </div>

        {indoorNpcs.length > 0 && (
          <div className="flex items-center gap-1.5 text-[10px] text-[#C8D4DC] border-t border-[#334654]/50 pt-1 overflow-hidden">
            <Users className="w-3 h-3 text-[#56C27D] shrink-0" />
            <span className="truncate">
              Di ruangan: {indoorNpcs.slice(0, 4).map((n) => n.name).join(', ')}
              {indoorNpcs.length > 4 ? ` +${indoorNpcs.length - 4} lainnya` : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
