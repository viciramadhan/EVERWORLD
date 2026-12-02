import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, FastForward, Flag, Info } from 'lucide-react';
import {
  computeAverageEcology,
  computeGlobalResonance,
} from '../../engine/livingMythosMath';
import { TerrainBiome, TerrainEngine } from '../../engine/terrainEngine';
import {
  CHRONICLE_CATEGORY_DISPLAY,
  ChronicleCategory,
  WORLD_EVOLUTION_ERA_META,
  WorldEvolutionEra,
} from '../../model/blueprintModels';
import {
  COSMIC_FACTION_META,
  PLAYER_SKILL_LABELS,
  PlayerSkillId,
  SETTLEMENT_TIER_DISPLAY,
} from '../../model/livingMythosModels';
import { EverworldUiState, isRealPhysicalBuilding } from '../../model/worldModels';
import { useEverworld } from '../../state/useEverworldStore';

interface WorldMapAndChronicleProps {
  state: EverworldUiState;
  onSetWaypoint: (x: number, z: number) => void;
  onClearWaypoint: () => void;
  onSimulateTimeSkip: (gameHours: number) => void;
}

const WORLD_MIN = TerrainEngine.WORLD_MIN;
const WORLD_MAX = TerrainEngine.WORLD_MAX;
const WORLD_SPAN = WORLD_MAX - WORLD_MIN;

const InteractiveContinentMap: React.FC<{
  state: EverworldUiState;
  onTapWorldCoords: (x: number, z: number) => void;
}> = ({ state, onTapWorldCoords }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const terrainColors = useMemo(() => {
    const cols = 72;
    const rows = 72;
    const grid: string[][] = [];
    for (let r = 0; r < rows; r++) {
      const row: string[] = [];
      for (let c = 0; c < cols; c++) {
        const wx = WORLD_MIN + ((c + 0.5) / cols) * WORLD_SPAN;
        const wz = WORLD_MIN + ((r + 0.5) / rows) * WORLD_SPAN;
        const h = TerrainEngine.getHeight(wx, wz);
        const slope = TerrainEngine.getSlope(wx, wz);
        const shade = Math.max(0.68, Math.min(1.05, 1 - slope * 0.3));
        const biome = TerrainEngine.getBiome(wx, wz);
        let base: [number, number, number];
        switch (biome) {
          case TerrainBiome.WATER:
            base = [33, 90, 120];
            break;
          case TerrainBiome.BEACH:
            base = [210, 190, 142];
            break;
          case TerrainBiome.VALLEY:
            base = [79, 135, 78];
            break;
          case TerrainBiome.FOREST:
            base = [47, 102, 62];
            break;
          case TerrainBiome.HIGHLAND:
            base = [103, 124, 84];
            break;
          case TerrainBiome.MOUNTAIN:
            base = h > 6.8 ? [197, 204, 210] : [123, 128, 134];
            break;
        }
        const rr = Math.min(255, Math.round(base[0] * shade));
        const gg = Math.min(255, Math.round(base[1] * shade));
        const bb = Math.min(255, Math.round(base[2] * shade));
        row.push(`rgb(${rr},${gg},${bb})`);
      }
      grid.push(row);
    }
    return grid;
  }, [state.worldConfig.environmentPreset]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const rows = terrainColors.length;
    const cols = terrainColors[0].length;
    const cellW = w / cols;
    const cellH = h / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = terrainColors[r][c];
        ctx.fillRect(c * cellW, r * cellH, cellW + 1, cellH + 1);
      }
    }

    // Subtle topographic grid lines
    ctx.strokeStyle = 'rgba(242, 236, 224, 0.14)';
    ctx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gx = (w * g) / 4;
      const gy = (h * g) / 4;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const toPx = (wx: number, wz: number): [number, number] => [
      ((wx - WORLD_MIN) / WORLD_SPAN) * w,
      ((wz - WORLD_MIN) / WORLD_SPAN) * h,
    ];

    // Roads & Bridges
    for (const rd of state.roads) {
      const [x1, y1] = toPx(rd.x1, rd.z1);
      const [x2, y2] = toPx(rd.x2, rd.z2);
      ctx.strokeStyle = rd.isBridge ? '#D9AD5B' : 'rgba(234, 219, 192, 0.75)';
      ctx.lineWidth = rd.isBridge ? 5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Interregional trade routes following real continental corridors
    const regionById = new Map(state.regions.map((r) => [r.id, r]));
    const tradePairs: Array<[string, string]> = [
      ['reg_everdale', 'reg_oakhaven'],
      ['reg_everdale', 'reg_ironcrest'],
      ['reg_everdale', 'reg_aetherion'],
      ['reg_everdale', 'reg_sunmeadow'],
      ['reg_everdale', 'reg_solhaven'],
      ['reg_oakhaven', 'reg_coralbay'],
      ['reg_oakhaven', 'reg_veridia'],
      ['reg_oakhaven', 'reg_greenheart'],
      ['reg_ironcrest', 'reg_frostpeak'],
      ['reg_ironcrest', 'reg_silverpeak'],
      ['reg_silverpeak', 'reg_frostpeak'],
      ['reg_solhaven', 'reg_sunmeadow'],
      ['reg_solhaven', 'reg_coralbay'],
      ['reg_aetherion', 'reg_nordwatch'],
      ['reg_veridia', 'reg_nordwatch'],
      ['reg_frostpeak', 'reg_nordwatch'],
      ['reg_greenheart', 'reg_westport'],
      ['reg_coralbay', 'reg_westport'],
      ['reg_sunmeadow', 'reg_dawnhaven'],
      ['reg_solhaven', 'reg_dawnhaven'],
      ['reg_silverpeak', 'reg_emberhold'],
      ['reg_frostpeak', 'reg_emberhold'],
      ['reg_nordwatch', 'reg_emberhold'],
      ['reg_dawnhaven', 'reg_emberhold'],
    ];
    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.lineWidth = 1.6;
    for (const [idA, idB] of tradePairs) {
      const a = regionById.get(idA);
      const b = regionById.get(idB);
      if (!a || !b) continue;
      const [ax, ay] = toPx(a.centerX, a.centerZ);
      const [bx, by] = toPx(b.centerX, b.centerZ);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.restore();

    // Natural & Ancient Landmarks across the 5x expanded continent
    const waterLandmarks: Array<[number, number]> = [
      [TerrainEngine.WATERFALL_X, TerrainEngine.WATERFALL_Z],
      [TerrainEngine.VERIDIA_WATERFALL_X, TerrainEngine.VERIDIA_WATERFALL_Z],
      [TerrainEngine.SOLHAVEN_FOUNTAIN_X, TerrainEngine.SOLHAVEN_FOUNTAIN_Z],
    ];
    ctx.fillStyle = 'rgba(147, 197, 253, 0.78)';
    for (const [lx, lz] of waterLandmarks) {
      const [px, py] = toPx(lx, lz);
      ctx.beginPath();
      ctx.arc(px, py, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }

    const monumentLandmarks: Array<[number, number]> = [
      [TerrainEngine.ARCH_X, TerrainEngine.ARCH_Z],
      [TerrainEngine.FROSTPEAK_ARCH_X, TerrainEngine.FROSTPEAK_ARCH_Z],
      [TerrainEngine.CORALBAY_LIGHTHOUSE_X, TerrainEngine.CORALBAY_LIGHTHOUSE_Z],
      [TerrainEngine.GREENHEART_MONUMENT_X, TerrainEngine.GREENHEART_MONUMENT_Z],
      [TerrainEngine.SILVERPEAK_KEEP_X, TerrainEngine.SILVERPEAK_KEEP_Z],
      [TerrainEngine.NORDWATCH_CITADEL_X, TerrainEngine.NORDWATCH_CITADEL_Z],
      [TerrainEngine.WESTPORT_HARBOR_X, TerrainEngine.WESTPORT_HARBOR_Z],
      [TerrainEngine.DAWNHAVEN_PLAZA_X, TerrainEngine.DAWNHAVEN_PLAZA_Z],
      [TerrainEngine.EMBERHOLD_FORGE_X, TerrainEngine.EMBERHOLD_FORGE_Z],
    ];
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 1.8;
    for (const [lx, lz] of monumentLandmarks) {
      const [px, py] = toPx(lx, lz);
      ctx.beginPath();
      ctx.arc(px, py, 4.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Settlement halos
    for (const reg of state.regions) {
      const discovered = state.discoveredRegionIds.includes(reg.id);
      const [rx, ry] = toPx(reg.centerX, reg.centerZ);
      ctx.fillStyle = discovered ? 'rgba(217, 173, 91, 0.28)' : 'rgba(148, 163, 184, 0.14)';
      ctx.beginPath();
      ctx.arc(rx, ry, 18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Buildings (crisp urban footprint dots scaled for 1,500+ physical structures)
    ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
    for (const b of state.buildings) {
      const [bx, by] = toPx(b.x, b.z);
      ctx.fillRect(bx - 1.1, by - 1.1, 2.2, 2.2);
    }

    // Wildlife
    ctx.fillStyle = '#A7F3D0';
    for (const wl of state.wildlife) {
      const [wx, wy] = toPx(wl.x, wl.z);
      ctx.beginPath();
      ctx.arc(wx, wy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // NPCs & Caravans
    for (const n of state.npcs) {
      const [nx, ny] = toPx(n.x, n.z);
      ctx.fillStyle = n.isCaravan ? '#38BDF8' : '#6EE7B7';
      ctx.beginPath();
      ctx.arc(nx, ny, n.isCaravan ? 4.5 : 3.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Waypoint
    if (state.mapWaypoint) {
      const [px, py] = toPx(state.mapWaypoint[0], state.mapWaypoint[1]);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.4)';
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(px, py, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hero dot
    const [hx, hy] = toPx(state.player.x, state.player.z);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.arc(hx, hy, 4, 0, Math.PI * 2);
    ctx.fill();
  }, [state, terrainColors]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const u = (e.clientX - rect.left) / Math.max(1, rect.width);
    const v = (e.clientY - rect.top) / Math.max(1, rect.height);
    const wx = Math.max(WORLD_MIN + 2, Math.min(WORLD_MAX - 2, WORLD_MIN + u * WORLD_SPAN));
    const wz = Math.max(WORLD_MIN + 2, Math.min(WORLD_MAX - 2, WORLD_MIN + v * WORLD_SPAN));
    onTapWorldCoords(wx, wz);
  };

  return (
    <canvas
      ref={canvasRef}
      width={520}
      height={452}
      onClick={handleClick}
      className="w-full aspect-[1.15/1] rounded-2xl border-2 border-[#D9AD5B]/85 cursor-crosshair block"
    />
  );
};

export const WorldMapAndChronicleContent: React.FC<WorldMapAndChronicleProps> = ({
  state,
  onSetWaypoint,
  onClearWaypoint,
  onSimulateTimeSkip,
}) => {
  const [tab, setTab] = useState(0);
  const [showLegend, setShowLegend] = useState(false);
  const [selectedChronicleCat, setSelectedChronicleCat] = useState<ChronicleCategory | null>(null);
  const {
    triggerEmergencyWakeUp,
    initiateConsciousnessTransfer,
    performEarthNaturalSleep,
    performNeutralZonePurification,
    advanceTaraRecoveryStep,
    setPlayerEndgameChoice,
    startRitualTara,
  } = useEverworld();

  const mythos = state.livingMythos;
  const globalRes = mythos ? computeGlobalResonance(mythos.regions) : 0;
  const avgEco = mythos ? computeAverageEcology(mythos.regions) : 0;

  const filteredChronicle = useMemo(
    () =>
      [...state.chronicle]
        .reverse()
        .filter((e) => selectedChronicleCat === null || e.category === selectedChronicleCat),
    [state.chronicle, selectedChronicleCat]
  );

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="grid grid-cols-2 border-b border-[#3B4D5C]/60">
        {['Peta Topografi', 'Kronik & Evolusi'].map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setTab(idx)}
            className={`py-2.5 text-xs sm:text-sm font-semibold border-b-2 cursor-pointer ${
              tab === idx
                ? 'border-[#D9AD5B] text-[#D9AD5B]'
                : 'border-transparent text-[#AAB8C2] hover:text-[#F2ECE0]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 0 ? (
        <div className="flex-1 overflow-y-auto everworld-scroll p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-[#D9AD5B]">
                Penjelajahan: {state.discoveredRegionIds.length}/{state.regions.length} Wilayah
              </div>
              <div className="text-xs text-[#AAB8C2]">
                Ketuk peta untuk pasang Pilar Kompas 3D.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowLegend((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg text-xs text-[#D9AD5B] hover:bg-[#1B2730] flex items-center gap-1 cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" />
              {showLegend ? 'Tutup Legenda' : 'Legenda'}
            </button>
          </div>

          {showLegend && (
            <div className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/60 p-2.5 flex flex-wrap gap-3 text-xs text-[#F2ECE0]">
              {[
                ['Pahlawan', '#10B981'],
                ['Bangunan', '#FBBF24'],
                ['Karavan', '#38BDF8'],
                ['Warga', '#6EE7B7'],
                ['Air Terjun & Gerbang Batu', '#93C5FD'],
                ['Waypoint', '#F59E0B'],
              ].map(([label, color]) => (
                <div key={label} className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: color }}
                  />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          )}

          <InteractiveContinentMap state={state} onTapWorldCoords={onSetWaypoint} />

          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-medium text-[#D9AD5B] font-mono-tabular">
              {state.mapWaypoint
                ? `Waypoint Aktif: (${Math.trunc(state.mapWaypoint[0])}, ${Math.trunc(
                    state.mapWaypoint[1]
                  )})`
                : 'Belum ada waypoint aktif'}
            </div>
            {state.mapWaypoint && (
              <button
                type="button"
                onClick={onClearWaypoint}
                className="px-3 py-1 rounded-lg border border-[#3B4D5C] hover:border-[#DF5959] text-xs text-[#F2ECE0] flex items-center gap-1 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Hapus
              </button>
            )}
          </div>

          <div className="space-y-2">
            {state.regions.map((reg) => {
              const discovered = state.discoveredRegionIds.includes(reg.id);
              const physicalBldCount = state.buildings.filter(
                (b) => b.regionId === reg.id && isRealPhysicalBuilding(b.type)
              ).length;
              return (
                <div
                  key={reg.id}
                  className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/50 p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="space-y-0.5 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[#F2ECE0]">{reg.name}</span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                          discovered
                            ? 'bg-[#56C27D]/20 text-[#56C27D]'
                            : 'bg-[#AAB8C2]/15 text-[#AAB8C2]'
                        }`}
                      >
                        {discovered ? 'Terjelajahi' : 'Belum Ditemukan'}
                      </span>
                      <span className="rounded-md px-1.5 py-0.5 text-[10px] font-mono-tabular bg-[#D9AD5B]/15 text-[#D9AD5B]">
                        {physicalBldCount} Bangunan
                      </span>
                    </div>
                    <div className="text-xs text-[#AAB8C2]">
                      Koordinat ({Math.trunc(reg.centerX)}, {Math.trunc(reg.centerZ)}) •{' '}
                      {reg.specialty}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetWaypoint(reg.centerX, reg.centerZ)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#3B4D5C] hover:border-[#D9AD5B] text-xs font-medium text-[#F2ECE0] flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Flag className="w-3.5 h-3.5 text-[#D9AD5B]" />
                    Tuju
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto everworld-scroll p-3.5 space-y-3">
          <div className="rounded-xl bg-[#423217]/80 border border-[#D9AD5B]/60 p-3 space-y-2.5">
            <div className="text-sm font-semibold text-[#D9AD5B]">
              Evolusi Peradaban (Persistent)
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {Object.values(WorldEvolutionEra).map((era) => {
                const meta = WORLD_EVOLUTION_ERA_META[era];
                const active = era === state.evolutionEra;
                return (
                  <div
                    key={era}
                    className={`rounded-lg p-2 border ${
                      active
                        ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318]'
                        : 'bg-[#141D24]/80 border-[#3B4D5C]/60 text-[#F2ECE0]'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">{meta.title}</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        active ? 'text-[#0D1318]/80' : 'text-[#AAB8C2]'
                      }`}
                    >
                      {meta.minBuildings}+ Bgn • {meta.minPopulation}+ Wrg
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-[#F2ECE0]">
              {WORLD_EVOLUTION_ERA_META[state.evolutionEra].subtitle}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onSimulateTimeSkip(12)}
                className="h-10 rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FastForward className="w-4 h-4" />
                Simulasi +12 Jam
              </button>
              <button
                type="button"
                onClick={() => onSimulateTimeSkip(24)}
                className="h-10 rounded-xl border border-[#D9AD5B]/60 hover:bg-[#D9AD5B]/15 text-[#F2ECE0] font-semibold text-xs flex items-center justify-center cursor-pointer"
              >
                Simulasi +1 Hari
              </button>
            </div>
          </div>

          {mythos && (
            <div className="rounded-xl bg-[#141D24] border border-[#3B4D5C]/80 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-[#D9AD5B]">
                  Simulasi Living Mythos • Babak {mythos.narrative.act}/5
                </div>
                <div className="text-[11px] font-mono-tabular text-[#56C27D]">
                  Resonansi {globalRes.toFixed(1)}% • Eko {avgEco.toFixed(0)}%
                </div>
              </div>

              <div className="rounded-lg bg-[#1B2730] p-2 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#F2ECE0]">
                  <span>Kesadaran: {mythos.clock.activeLocation}</span>
                  <span className="font-mono-tabular text-[#D9AD5B]">
                    AstralDrift {Math.round(mythos.clock.astralDrift)} ({mythos.clock.astralRiskTier})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => initiateConsciousnessTransfer('EVERWORLD')}
                    className="px-2 py-1 rounded bg-[#23323E] text-[11px] text-[#F2ECE0] border border-[#3B4D5C] cursor-pointer"
                  >
                    Ke Everworld
                  </button>
                  <button
                    type="button"
                    onClick={performEarthNaturalSleep}
                    className="px-2 py-1 rounded bg-[#23323E] text-[11px] text-[#56C27D] border border-[#3B4D5C] cursor-pointer"
                  >
                    Tidur Bumi (-5 Drift)
                  </button>
                  <button
                    type="button"
                    onClick={performNeutralZonePurification}
                    className="px-2 py-1 rounded bg-[#23323E] text-[11px] text-[#5AC8FA] border border-[#3B4D5C] cursor-pointer"
                  >
                    Pemurnian Netral (-10)
                  </button>
                  <button
                    type="button"
                    onClick={triggerEmergencyWakeUp}
                    className="px-2 py-1 rounded bg-[#422017] text-[11px] text-[#DF5959] border border-[#DF5959]/60 cursor-pointer"
                  >
                    Emergency Wake-Up
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#F2ECE0]">Dominasi Faksi & Tier Wilayah</div>
                {mythos.regions.map((reg) => (
                  <div
                    key={reg.regionId}
                    className="rounded-lg bg-[#1B2730]/80 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div>
                      <div className="font-semibold text-[#F2ECE0]">{reg.name}</div>
                      <div className="text-[10px] text-[#AAB8C2]">
                        {SETTLEMENT_TIER_DISPLAY[reg.settlementTier]} •{' '}
                        {reg.isGreyBlight ? 'Tanah Abu-Abu!' : reg.biomePhase}
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <div className="text-[#D9AD5B]">
                        {reg.sovereignFaction
                          ? COSMIC_FACTION_META[reg.sovereignFaction].displayName
                          : 'Belum Berdaulat'}
                      </div>
                      <div className="text-[10px] text-[#AAB8C2]">
                        D:{reg.resonance.GODS.toFixed(0)} A:{reg.resonance.UNDERWORLD.toFixed(0)} L:
                        {reg.resonance.CELESTIAL.toFixed(0)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#F2ECE0]">Matriks Companion & Ritual Tara</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['RAKA', 'NADIA', 'TARA'] as const).map((cid) => {
                    const comp = mythos.companions[cid];
                    return (
                      <div key={cid} className="rounded-lg bg-[#1B2730] p-2 text-[10px] space-y-0.5">
                        <div className="font-bold text-[#D9AD5B]">
                          {comp.name} (HI {comp.harmonicIndex})
                        </div>
                        <div className="text-[#F2ECE0]">
                          HP {Math.round(comp.hp)} • Trust {Math.round(comp.trust)}
                        </div>
                        <div className="text-[#AAB8C2]">Trauma {Math.round(comp.trauma)}</div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => advanceTaraRecoveryStep('SHARED_MEMORIES')}
                    className="px-2 py-1 rounded bg-[#23323E] text-[10px] text-[#F2ECE0] border border-[#3B4D5C] cursor-pointer"
                  >
                    Resonansi Kenangan #1
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceTaraRecoveryStep('PURIFY_ECHO')}
                    className="px-2 py-1 rounded bg-[#23323E] text-[10px] text-[#F2ECE0] border border-[#3B4D5C] cursor-pointer"
                  >
                    Murnikan Gema #2
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceTaraRecoveryStep('PROMISE_ANCHOR')}
                    className="px-2 py-1 rounded bg-[#23323E] text-[10px] text-[#F2ECE0] border border-[#3B4D5C] cursor-pointer"
                  >
                    Janji Jangkar #3
                  </button>
                  <button
                    type="button"
                    onClick={startRitualTara}
                    className="px-2 py-1 rounded bg-[#3A2816] text-[10px] text-[#D9AD5B] border border-[#D9AD5B]/50 cursor-pointer"
                  >
                    Altar Titik Nol ({mythos.narrative.ritualProgress.toFixed(0)}%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlayerEndgameChoice('JANGKAR_PENYEIMBANG')}
                    className="px-2 py-1 rounded bg-[#1B2730] text-[10px] text-[#56C27D] border border-[#3B4D5C] cursor-pointer"
                  >
                    Jangkar Penyeimbang
                  </button>
                </div>
                {mythos.narrative.activeEnding && (
                  <div className="rounded-lg bg-[#D9AD5B]/15 border border-[#D9AD5B] p-2 text-xs text-[#D9AD5B] font-semibold">
                    Konklusi Terbuka: {mythos.narrative.activeEnding} (+
                    {mythos.narrative.legacyShiftYearsApplied} Tahun Legacy Shift)
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1 text-[10px] text-[#AAB8C2]">
                {(Object.keys(mythos.playerSkills) as PlayerSkillId[]).map((sid) => (
                  <div key={sid} className="flex justify-between bg-[#1B2730]/60 rounded px-2 py-0.5">
                    <span>{PLAYER_SKILL_LABELS[sid]}</span>
                    <span className="font-mono-tabular text-[#F2ECE0]">
                      {Math.round(mythos.playerSkills[sid])}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-sm font-semibold text-[#F2ECE0]">
              Kronik Sejarah {state.worldConfig.worldName}
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedChronicleCat(null)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
                  selectedChronicleCat === null
                    ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                    : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                }`}
              >
                Semua
              </button>
              {Object.values(ChronicleCategory).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedChronicleCat(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
                    selectedChronicleCat === cat
                      ? 'bg-[#D9AD5B] border-[#D9AD5B] text-[#0D1318] font-semibold'
                      : 'bg-[#1B2730] border-[#3B4D5C] text-[#F2ECE0]'
                  }`}
                >
                  {CHRONICLE_CATEGORY_DISPLAY[cat]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {filteredChronicle.map((entry, idx) => (
              <div
                key={`${entry.id}_${idx}`}
                className="rounded-xl bg-[#1B2730] border border-[#3B4D5C]/50 p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#D9AD5B]">{entry.title}</span>
                  <span className="text-[11px] font-mono-tabular text-[#56C27D]">
                    Th {entry.year}, Hr {entry.day}
                  </span>
                </div>
                <p className="text-xs text-[#F2ECE0]">{entry.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
