import React from 'react';
import {
  Armchair,
  BedDouble,
  DoorOpen,
  LogOut,
  Play,
  Save,
  Store,
  Wrench,
  X,
} from 'lucide-react';
import {
  GRAPHICS_QUALITY_META,
  GraphicsQualityPreset,
  WORLD_EVOLUTION_ERA_META,
} from '../../model/blueprintModels';
import {
  BUILDING_TYPE_META,
  BuildingType,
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

  const canRest = [
    BuildingType.INN,
    BuildingType.CLINIC,
    BuildingType.PLAYER_CABIN,
    BuildingType.STARTER_HOUSE,
    BuildingType.CAMPFIRE,
  ].includes(bld.type);
  const canCraftInside = [
    BuildingType.WORKSHOP,
    BuildingType.FORGE,
    BuildingType.PLAYER_CABIN,
  ].includes(bld.type);
  const isMarket = bld.type === BuildingType.MARKET;
  const furniture =
    bld.furniture.length > 0 ? bld.furniture : ['Meja Kayu', 'Lentera Hangat', 'Rak Penyimpanan'];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060A0E]/80 p-4"
      onClick={onExitInterior}
    >
      <div
        className="w-full max-w-[520px] rounded-2xl bg-[#0F171D]/96 border border-[#D9AD5B]/60 p-5 space-y-3.5 shadow-[0_16px_42px_rgba(3,7,11,0.78)] ring-1 ring-inset ring-white/[0.05]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <DoorOpen className="w-6 h-6 text-[#D9AD5B]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#D9AD5B]">
                Interior {bld.name}
              </h2>
              <p className="text-xs text-[#AAB8C2]">
                {BUILDING_TYPE_META[bld.type].displayName} Lv.{bld.level} • Kondisi{' '}
                {Math.trunc(bld.condition)}%
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onExitInterior}
            className="w-8 h-8 rounded-lg hover:bg-[#1B2730] flex items-center justify-center text-[#AAB8C2] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-3.5 space-y-2">
          <div className="text-xs font-semibold text-[#F2ECE0]">Suasana & Perabotan</div>
          <div className="flex flex-wrap gap-2">
            {furniture.map((item) => (
              <div
                key={item}
                className="rounded-lg bg-[#141D24] border border-[#3B4D5C]/50 px-2.5 py-1.5 flex items-center gap-1.5 text-xs text-[#F2ECE0]"
              >
                <Armchair className="w-3.5 h-3.5 text-[#56C27D]" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        {canRest && (
          <button
            type="button"
            onClick={() => onRestAtBuilding(bld.id)}
            className="w-full h-11 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <BedDouble className="w-4 h-4" />
            Istirahat & Pulihkan Diri (+6 Jam)
          </button>
        )}

        {canCraftInside && (
          <button
            type="button"
            onClick={() => {
              onExitInterior();
              onOpenSheet(WorldSheet.CRAFTING);
            }}
            className="w-full h-11 rounded-xl border border-[#3B4D5C] hover:border-[#D9AD5B] text-[#F2ECE0] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Wrench className="w-4 h-4 text-[#D9AD5B]" />
            Gunakan Meja Rakit / Tungku
          </button>
        )}

        {isMarket && (
          <button
            type="button"
            onClick={() => {
              onExitInterior();
              onOpenSheet(WorldSheet.MARKET);
            }}
            className="w-full h-11 rounded-xl border border-[#3B4D5C] hover:border-[#D9AD5B] text-[#F2ECE0] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Store className="w-4 h-4 text-[#D9AD5B]" />
            Buka Bursa Dagang
          </button>
        )}

        <button
          type="button"
          onClick={onExitInterior}
          className="w-full h-11 rounded-xl border border-[#3B4D5C] hover:border-[#D9AD5B] text-[#F2ECE0] font-semibold text-sm cursor-pointer"
        >
          Keluar Bangunan
        </button>
      </div>
    </div>
  );
};
