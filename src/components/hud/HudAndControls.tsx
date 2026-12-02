import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Backpack,
  Check,
  CloudFog,
  Coins,
  Compass,
  Crosshair,
  Droplets,
  Flag,
  FlaskConical,
  Footprints,
  Gauge,
  Hammer,
  Handshake,
  Landmark,
  LayoutGrid,
  Map as MapIcon,
  Pause,
  PawPrint,
  RotateCw,
  Scale,
  Sparkles,
  Store,
  Sun,
  Trees,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { getContextualInteractionHint } from '../../engine/buildingInteriorSystem';
import { TERRAIN_BIOME_DISPLAY, TerrainEngine } from '../../engine/terrainEngine';
import { WORLD_EVOLUTION_ERA_META } from '../../model/blueprintModels';
import {
  BUILDING_TYPE_META,
  Building,
  EverworldUiState,
  NpcEntity,
  RESOURCE_ITEM_META,
  SEASON_DISPLAY,
  SettlementRegion,
  WEATHER_INFO,
  WeatherType,
  WorldSheet,
  formatWorldClock,
  getActiveInteractionHint,
} from '../../model/worldModels';
import { HeroPortraitCanvas } from '../screens/HeroPortraitCanvas';

interface VitalBarProps {
  label: string;
  ratio: number;
  color: string;
  valueText?: string;
  heightClass?: string;
}

const VitalBar: React.FC<VitalBarProps> = React.memo(
  ({ label, ratio, color, valueText, heightClass = 'h-1.5' }) => {
    const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    return (
      <div className="space-y-0.5 min-w-0">
        <div className="flex items-center justify-between gap-1 text-[10px] leading-none">
          <span className="font-semibold tracking-wide text-[#B4C1CC] uppercase">{label}</span>
          {valueText && (
            <span className="font-mono-tabular text-[#E5DEC9]/90">{valueText}</span>
          )}
        </div>
        <div className={`w-full ${heightClass} rounded-full bg-black/45 ring-1 ring-white/[0.06] overflow-hidden`}>
          <div
            className="h-full rounded-full transition-[width] duration-150"
            style={{ width: `${pct}%`, backgroundColor: color }}
          />
        </div>
      </div>
    );
  }
);

interface WorldMinimapProps {
  playerX: number;
  playerZ: number;
  regions: SettlementRegion[];
  buildings: Building[];
  npcs: NpcEntity[];
  mapWaypoint: [number, number] | null;
}

const WorldMinimap: React.FC<WorldMinimapProps> = React.memo(
  ({ playerX, playerZ, regions, buildings, npcs, mapWaypoint }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const scale = w / 155;
      const cx = w * 0.5;
      const cy = h * 0.5;

      const mapPt = (wx: number, wz: number): [number, number] => [
        Math.max(5, Math.min(w - 5, cx + (wx - playerX) * scale)),
        Math.max(5, Math.min(h - 5, cy + (wz - playerZ) * scale)),
      ];

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0B1310';
      ctx.fillRect(0, 0, w, h);

      // Subtle parchment-gold radar rings for spatial orientation
      ctx.strokeStyle = 'rgba(217,173,91,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.24, 0, Math.PI * 2);
      ctx.arc(cx, cy, w * 0.43, 0, Math.PI * 2);
      ctx.stroke();

      for (const reg of regions) {
        const [rx, ry] = mapPt(reg.centerX, reg.centerZ);
        ctx.fillStyle =
          reg.id === 'reg_oakhaven'
            ? 'rgba(56,189,248,0.34)'
            : reg.id === 'reg_ironcrest'
              ? 'rgba(249,115,22,0.34)'
              : reg.id === 'reg_aetherion'
                ? 'rgba(167,139,250,0.34)'
                : reg.id === 'reg_sunmeadow'
                  ? 'rgba(250,204,21,0.34)'
                  : reg.id === 'reg_coralbay'
                    ? 'rgba(45,212,191,0.34)'
                    : reg.id === 'reg_veridia'
                      ? 'rgba(34,197,94,0.34)'
                      : reg.id === 'reg_frostpeak'
                        ? 'rgba(148,163,184,0.38)'
                        : 'rgba(86,194,125,0.34)';
        ctx.beginPath();
        ctx.arc(rx, ry, 18, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const b of buildings) {
        const [bx, by] = mapPt(b.x, b.z);
        ctx.fillStyle = b.needsRepair ? '#F59E0B' : '#D9AD5B';
        ctx.beginPath();
        ctx.arc(bx, by, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const n of npcs) {
        const [nx, ny] = mapPt(n.x, n.z);
        ctx.fillStyle = n.isCaravan ? '#38BDF8' : '#6FD497';
        ctx.beginPath();
        ctx.arc(nx, ny, n.isCaravan ? 3.8 : 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      if (mapWaypoint) {
        const [wx, wy] = mapPt(mapWaypoint[0], mapWaypoint[1]);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(wx, wy, 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(wx, wy, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Player marker with antique gold rim
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#D9AD5B';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }, [playerX, playerZ, regions, buildings, npcs, mapWaypoint]);

    return (
      <div className="pointer-events-auto relative rounded-2xl border border-[#D9AD5B]/45 bg-[#0A110E]/92 p-1 shadow-[0_8px_24px_rgba(4,8,12,0.58)] ring-1 ring-inset ring-white/[0.04]">
        <span className="pointer-events-none absolute top-0.5 left-1/2 -translate-x-1/2 rounded bg-[#0D1419]/90 px-1 text-[9px] font-bold tracking-wider text-[#D9AD5B]">
          U
        </span>
        <canvas
          ref={canvasRef}
          width={180}
          height={180}
          className="hud-short-minimap w-24 h-24 sm:w-28 sm:h-28 rounded-xl block"
        />
      </div>
    );
  },
  (prev, next) =>
    Math.round(prev.playerX * 2) === Math.round(next.playerX * 2) &&
    Math.round(prev.playerZ * 2) === Math.round(next.playerZ * 2) &&
    prev.regions === next.regions &&
    prev.buildings === next.buildings &&
    prev.npcs === next.npcs &&
    prev.mapWaypoint === next.mapWaypoint
);

function formatCardinal(bearingDeg: number): string {
  return bearingDeg < 23 || bearingDeg >= 338
    ? 'U'
    : bearingDeg < 68
      ? 'TL'
      : bearingDeg < 113
        ? 'T'
        : bearingDeg < 158
          ? 'TG'
          : bearingDeg < 203
            ? 'S'
            : bearingDeg < 248
              ? 'BD'
              : bearingDeg < 293
                ? 'B'
                : 'BL';
}

interface TopHudOverlayProps {
  state: EverworldUiState;
  compassYawDeg: number;
  onOpenArchitect: () => void;
  onOpenQuests: () => void;
  onOpenPause: () => void;
  onCycleSimSpeed: () => void;
  onToggleMinimap: () => void;
  onToggleAudio: () => void;
  onResetCamera: () => void;
}

const TopHudOverlayInner: React.FC<TopHudOverlayProps> = ({
  state,
  compassYawDeg,
  onOpenArchitect,
  onOpenQuests,
  onOpenPause,
  onCycleSimSpeed,
  onToggleMinimap,
  onToggleAudio,
  onResetCamera,
}) => {
  const activeQuest = state.quests.find((q) => !q.isCompleted) ?? null;
  const activeInteriorBld = state.activeInteriorBuildingId
    ? state.buildings.find((b) => b.id === state.activeInteriorBuildingId) ?? null
    : null;
  const mapCenterX = activeInteriorBld
    ? (state.exteriorReturnPos?.x ?? activeInteriorBld.x)
    : state.player.x;
  const mapCenterZ = activeInteriorBld
    ? (state.exteriorReturnPos?.z ?? activeInteriorBld.z)
    : state.player.z;
  const currentBiomeLabel = activeInteriorBld
    ? `Interior • ${activeInteriorBld.name}`
    : TERRAIN_BIOME_DISPLAY[TerrainEngine.getBiome(state.player.x, state.player.z)];
  const eraTitle = WORLD_EVOLUTION_ERA_META[state.evolutionEra].title;
  const cardinal = formatCardinal(compassYawDeg);
  const waypointDist = state.mapWaypoint
    ? Math.round(
        Math.hypot(
          state.mapWaypoint[0] - mapCenterX,
          state.mapWaypoint[1] - mapCenterZ
        )
      )
    : null;

  const hpNow = Math.max(0, Math.round(state.player.health));
  const hpMax = Math.max(1, Math.round(state.player.maxHealth));
  const staNow = Math.max(0, Math.round(state.player.stamina));
  const staMax = Math.max(1, Math.round(state.player.maxStamina));
  const hungerNow = Math.max(0, Math.round(state.player.hunger));
  const manaNow = Math.max(0, Math.round(state.player.mana));
  const manaMax = Math.max(1, Math.round(state.player.maxMana));

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-0 z-10 hud-safe-top">
        <div className="flex items-start justify-between gap-3">
          {/* TOP-LEFT: Compact Fantasy RPG Hero Vitals + Active Quest */}
          <div className="flex flex-col items-start gap-1.5 w-[230px] sm:w-[264px]">
            <div className="pointer-events-auto w-full rounded-2xl bg-[#0D1419]/88 border border-[#D9AD5B]/35 px-2.5 py-2 shadow-[0_6px_22px_rgba(4,8,12,0.55)] ring-1 ring-inset ring-white/[0.04] flex items-center gap-2.5">
              <div className="relative shrink-0 rounded-xl ring-1 ring-[#D9AD5B]/60 bg-[#152028] overflow-hidden">
                <HeroPortraitCanvas
                  profile={state.player.profile}
                  className="w-11 h-11 sm:w-12 sm:h-12 block"
                />
                <span className="absolute bottom-0 inset-x-0 bg-[#0A1014]/88 text-center font-mono-tabular text-[9px] font-bold text-[#D9AD5B] leading-tight py-[1px]">
                  Lv.{state.player.level}
                </span>
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-display text-xs sm:text-[13px] font-bold tracking-wide text-[#F2ECE0] truncate">
                    {state.player.profile.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0 font-mono-tabular text-[11px] font-semibold text-[#E6B655]">
                    <Coins className="w-3 h-3 text-[#D9AD5B]" />
                    <span>{state.player.coins}</span>
                  </div>
                </div>

                {(state.player.isSwimming || state.player.isCrouching || state.player.equippedTool) && (
                  <div className="flex items-center gap-2 text-[10px] font-semibold leading-none tracking-wide">
                    {(state.player.isSwimming || state.player.isCrouching) && (
                      <span className="text-[#56C27D]">
                        {state.player.isSwimming ? 'Berenang' : 'Merunduk'}
                      </span>
                    )}
                    {state.player.equippedTool && (
                      <span className="text-[#D9AD5B]/90 truncate">
                        {RESOURCE_ITEM_META[state.player.equippedTool].displayName}
                      </span>
                    )}
                  </div>
                )}

                <VitalBar
                  label="HP"
                  ratio={hpNow / hpMax}
                  color="#DF5959"
                  valueText={`${hpNow}/${hpMax}`}
                  heightClass="h-2"
                />

                <VitalBar
                  label="Stamina"
                  ratio={staNow / staMax}
                  color="#56C27D"
                  valueText={`${Math.round((staNow / staMax) * 100)}%`}
                />

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <VitalBar
                    label="Lapar"
                    ratio={hungerNow / 100}
                    color="#D9AD5B"
                  />
                  <VitalBar
                    label="Mana"
                    ratio={manaNow / manaMax}
                    color="#4BA6B8"
                  />
                </div>
              </div>
            </div>

            {activeQuest && (
              <button
                type="button"
                onClick={onOpenQuests}
                className="hud-short-hide pointer-events-auto max-w-full rounded-r-xl rounded-l-sm bg-[#0D1419]/84 border border-[#334654]/70 border-l-2 border-l-[#D9AD5B] hover:border-[#D9AD5B]/80 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] px-2.5 py-1.5 flex items-center gap-2 text-left shadow-[0_4px_14px_rgba(4,8,12,0.45)] cursor-pointer transition-[background-color,border-color,transform]"
              >
                <Flag className="w-3.5 h-3.5 text-[#D9AD5B] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#F2ECE0] truncate">
                    {activeQuest.title}
                  </div>
                  <div className="text-[10px] font-mono-tabular text-[#D9AD5B]/90">
                    Progres {activeQuest.currentCount}/{activeQuest.targetCount}
                  </div>
                </div>
              </button>
            )}
          </div>

          {/* TOP-RIGHT: World Time/Weather/Biome + Pause + Framed Minimap + Utility Strip */}
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleMinimap}
                title={state.showMinimap ? 'Sembunyikan Peta Mini' : 'Tampilkan Peta Mini'}
                className="pointer-events-auto rounded-2xl bg-[#0D1419]/88 border border-[#D9AD5B]/35 hover:border-[#D9AD5B]/75 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] px-2.5 sm:px-3 py-1.5 flex items-center gap-2 text-left shadow-[0_6px_22px_rgba(4,8,12,0.55)] ring-1 ring-inset ring-white/[0.04] cursor-pointer transition-[background-color,border-color,transform]"
              >
                <div className="w-7 h-7 rounded-xl bg-[#16222B] border border-[#334654]/70 flex items-center justify-center shrink-0">
                  {state.weather === WeatherType.CERAH ? (
                    <Sun className="w-4 h-4 text-[#D9AD5B]" />
                  ) : state.weather === WeatherType.KABUT ? (
                    <CloudFog className="w-4 h-4 text-[#B4C1CC]" />
                  ) : (
                    <Droplets className="w-4 h-4 text-[#4BA6B8]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] leading-tight">
                    <span className="font-mono-tabular font-bold text-[#F2ECE0]">
                      {formatWorldClock(state.time)}
                    </span>
                    <span className="text-[#6F8291]">•</span>
                    <span className="font-mono-tabular text-[#D9AD5B]">
                      Hr {state.time.day}
                    </span>
                    <span className="hidden sm:inline text-[#AAB8C2]">
                      • {SEASON_DISPLAY[state.time.season]}
                    </span>
                  </div>
                  <div className="text-[11px] leading-tight mt-0.5 truncate max-w-[165px] sm:max-w-[230px]">
                    <span className="font-semibold text-[#56C27D]">{currentBiomeLabel}</span>
                    <span className="text-[#AAB8C2]">
                      {' '}
                      • {WEATHER_INFO[state.weather].displayName}
                    </span>
                    <span className="hidden md:inline text-[#8597A6]"> • {eraTitle}</span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={onOpenPause}
                title="Menu Jeda (Esc)"
                aria-label="Menu Jeda"
                className="pointer-events-auto w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#0D1419]/90 border border-[#D9AD5B]/55 hover:border-[#D9AD5B] hover:bg-[#18232C] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] flex items-center justify-center text-[#D9AD5B] shadow-[0_6px_18px_rgba(4,8,12,0.55)] cursor-pointer transition-[background-color,border-color,transform]"
              >
                <Pause className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>

            {state.livingMythos && state.livingMythos.clock.freezePhase !== 'NONE' && (
              <div className="pointer-events-auto rounded-xl bg-[#3D1D16]/94 border border-[#DF5959]/85 px-2.5 py-1 text-right shadow-lg">
                <div className="text-[11px] font-semibold text-[#F2ECE0]">
                  Tactical Freeze ({state.livingMythos.clock.freezePhase})
                </div>
                <div className="text-[10px] font-mono-tabular text-[#D9AD5B]">
                  {Math.max(0, Math.ceil(15 - state.livingMythos.clock.freezeRealTimerSec))}d •{' '}
                  {state.livingMythos.clock.timeScale}x
                </div>
              </div>
            )}

            {state.showMinimap && !activeInteriorBld && (
              <WorldMinimap
                playerX={mapCenterX}
                playerZ={mapCenterZ}
                regions={state.regions}
                buildings={state.buildings}
                npcs={state.npcs}
                mapWaypoint={state.mapWaypoint}
              />
            )}

            {/* Unified Compact Compass & World Controls Capsule */}
            <div className="pointer-events-auto rounded-xl bg-[#0D1419]/88 border border-[#334654]/75 px-1.5 py-1 flex items-center gap-1 shadow-[0_4px_16px_rgba(4,8,12,0.5)]">
              <div
                className={`px-1.5 flex items-center gap-1 text-[11px] font-mono-tabular ${
                  waypointDist !== null ? 'text-[#D9AD5B]' : 'text-[#B4C1CC]'
                }`}
              >
                <Compass className="w-3.5 h-3.5 text-[#D9AD5B]/85 shrink-0" />
                <span>
                  {cardinal} {compassYawDeg}°
                </span>
                {waypointDist !== null && (
                  <span className="font-semibold text-[#E6B655]">• {waypointDist}m</span>
                )}
              </div>

              <span className="w-px h-4 bg-[#334654]/80" />

              <button
                type="button"
                onClick={onCycleSimSpeed}
                title="Kecepatan Simulasi"
                className="h-7 px-1.5 rounded-lg hover:bg-[#1A2630] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] flex items-center gap-1 text-[11px] font-mono-tabular text-[#F2ECE0] cursor-pointer transition-[background-color,transform]"
              >
                <Gauge className="w-3.5 h-3.5 text-[#D9AD5B]" />
                <span>{Math.round(state.worldConfig.simulationSpeed)}x</span>
              </button>

              <button
                type="button"
                onClick={onToggleAudio}
                title={state.audioMuted ? 'Aktifkan Suara' : 'Bisukan Suara'}
                aria-label={state.audioMuted ? 'Aktifkan Suara' : 'Bisukan Suara'}
                className="w-7 h-7 rounded-lg hover:bg-[#1A2630] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] flex items-center justify-center cursor-pointer transition-[background-color,transform]"
              >
                {state.audioMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-[#8597A6]" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-[#D9AD5B]" />
                )}
              </button>

              <button
                type="button"
                onClick={onResetCamera}
                title="Reset Kamera (R)"
                aria-label="Reset Kamera"
                className="w-7 h-7 rounded-lg hover:bg-[#1A2630] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] flex items-center justify-center cursor-pointer transition-[background-color,transform]"
              >
                <Crosshair className="w-3.5 h-3.5 text-[#D9AD5B]" />
              </button>

              <button
                type="button"
                onClick={onOpenArchitect}
                title={`AI World Architect: ${state.architect.statusLabel}`}
                aria-label="Buka Desa & Arsitek Dunia"
                className="w-7 h-7 rounded-lg bg-[#2B2212]/90 border border-[#D9AD5B]/45 hover:border-[#D9AD5B] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] flex items-center justify-center cursor-pointer transition-[background-color,border-color,transform]"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#D9AD5B]" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Top-Center Toast Feedback (never shifts corners or blocks center) */}
      {state.statusToast && (
        <div className="pointer-events-none fixed top-3 left-1/2 -translate-x-1/2 z-20 px-3 max-w-[min(92vw,420px)]">
          <div className="rounded-xl bg-[#112A1F]/94 border border-[#56C27D]/65 px-3.5 py-1.5 text-xs font-medium text-[#F2ECE0] shadow-[0_6px_20px_rgba(4,8,12,0.58)] text-center">
            {state.statusToast}
          </div>
        </div>
      )}
    </>
  );
};

export const TopHudOverlay = React.memo(TopHudOverlayInner, (prev, next) => {
  if (prev.compassYawDeg !== next.compassYawDeg) return false;
  const a = prev.state;
  const b = next.state;
  if (a === b) return true;

  const pa = a.player;
  const pb = b.player;
  if (
    Math.round(pa.x * 2) !== Math.round(pb.x * 2) ||
    Math.round(pa.z * 2) !== Math.round(pb.z * 2) ||
    Math.trunc(pa.health) !== Math.trunc(pb.health) ||
    Math.trunc(pa.hunger) !== Math.trunc(pb.hunger) ||
    Math.trunc(pa.stamina) !== Math.trunc(pb.stamina) ||
    Math.trunc(pa.mana) !== Math.trunc(pb.mana) ||
    pa.maxHealth !== pb.maxHealth ||
    pa.maxStamina !== pb.maxStamina ||
    pa.maxMana !== pb.maxMana ||
    pa.coins !== pb.coins ||
    pa.level !== pb.level ||
    pa.isSwimming !== pb.isSwimming ||
    pa.isCrouching !== pb.isCrouching ||
    pa.equippedTool !== pb.equippedTool ||
    pa.profile !== pb.profile
  ) {
    return false;
  }

  if (
    Math.floor(a.time.minuteOfDay) !== Math.floor(b.time.minuteOfDay) ||
    a.time.day !== b.time.day ||
    a.time.year !== b.time.year ||
    a.time.season !== b.time.season ||
    a.weather !== b.weather ||
    a.showMinimap !== b.showMinimap ||
    a.audioMuted !== b.audioMuted ||
    a.worldConfig.simulationSpeed !== b.worldConfig.simulationSpeed ||
    a.evolutionEra !== b.evolutionEra ||
    a.architect.statusLabel !== b.architect.statusLabel ||
    a.statusToast !== b.statusToast ||
    a.activeInteriorBuildingId !== b.activeInteriorBuildingId ||
    a.mapWaypoint !== b.mapWaypoint ||
    a.npcs !== b.npcs ||
    a.buildings !== b.buildings ||
    a.quests !== b.quests
  ) {
    return false;
  }

  return true;
});

const VirtualJoystick: React.FC<{ onMove: (x: number, z: number) => void }> = React.memo(
  ({ onMove }) => {
    const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [isActive, setIsActive] = useState(false);
    const dragRef = useRef<{
      active: boolean;
      pointerId: number;
      centerX: number;
      centerY: number;
      maxRadius: number;
    }>({
      active: false,
      pointerId: -1,
      centerX: 0,
      centerY: 0,
      maxRadius: 34,
    });

    const updateFromClient = (clientX: number, clientY: number) => {
      const dx = clientX - dragRef.current.centerX;
      const dy = clientY - dragRef.current.centerY;
      const maxR = dragRef.current.maxRadius;
      const dist = Math.hypot(dx, dy);
      const cx = dist > maxR ? (dx / dist) * maxR : dx;
      const cy = dist > maxR ? (dy / dist) * maxR : dy;
      setKnob({ x: cx, y: cy });
      onMove(cx / maxR, cy / maxR);
    };

    return (
      <div
        role="application"
        aria-label="Joystick Gerak"
        className={`hud-short-joystick pointer-events-auto relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#0D1419]/72 border flex items-center justify-center touch-none select-none shadow-[0_6px_20px_rgba(4,8,12,0.5)] transition-colors ${
          isActive ? 'border-[#D9AD5B]/85' : 'border-[#D9AD5B]/45'
        }`}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          const rect = e.currentTarget.getBoundingClientRect();
          dragRef.current = {
            active: true,
            pointerId: e.pointerId,
            centerX: rect.left + rect.width * 0.5,
            centerY: rect.top + rect.height * 0.5,
            maxRadius: Math.max(24, rect.width * 0.34),
          };
          setIsActive(true);
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          e.stopPropagation();
          if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          if (dragRef.current.pointerId !== e.pointerId) return;
          dragRef.current.active = false;
          setIsActive(false);
          setKnob({ x: 0, y: 0 });
          onMove(0, 0);
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
          setIsActive(false);
          setKnob({ x: 0, y: 0 });
          onMove(0, 0);
        }}
      >
        {/* Subtle cardinal direction ticks */}
        <span className="pointer-events-none absolute top-1.5 left-1/2 -translate-x-1/2 w-1 h-1.5 rounded-full bg-[#D9AD5B]/50" />
        <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1.5 rounded-full bg-[#D9AD5B]/50" />
        <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1 rounded-full bg-[#D9AD5B]/50" />
        <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1 rounded-full bg-[#D9AD5B]/50" />

        <div className="hud-short-joystick-ring w-16 h-16 sm:w-18 sm:h-18 rounded-full border border-white/[0.08] bg-white/[0.04] pointer-events-none" />
        <div
          className="hud-short-joystick-knob absolute w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#D9AD5B] border-2 border-[#F2ECE0]/55 shadow-[0_3px_12px_rgba(0,0,0,0.55)] pointer-events-none"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>
    );
  }
);

interface DockItemSpec {
  label: string;
  sheet: WorldSheet;
  Icon: React.FC<{ className?: string }>;
}

const ALL_DOCK_ITEMS: ReadonlyArray<DockItemSpec> = [
  { label: 'Tas', sheet: WorldSheet.INVENTORY, Icon: Backpack },
  { label: 'Rakit', sheet: WorldSheet.CRAFTING, Icon: Wrench },
  { label: 'Bangun', sheet: WorldSheet.BUILD_MODE, Icon: Hammer },
  { label: 'Pasar', sheet: WorldSheet.MARKET, Icon: Store },
  { label: 'Peta', sheet: WorldSheet.WORLD_MAP, Icon: MapIcon },
  { label: 'Satwa', sheet: WorldSheet.WILDLIFE_ENCYCLOPEDIA, Icon: PawPrint },
  { label: 'Flora', sheet: WorldSheet.NATURE_CATALOGUE, Icon: Trees },
  { label: 'Tekno', sheet: WorldSheet.TECH_MAGIC, Icon: FlaskConical },
  { label: 'Politik', sheet: WorldSheet.SOCIETY_POLITICS, Icon: Scale },
  { label: 'Desa', sheet: WorldSheet.VILLAGE_ARCHITECT, Icon: Landmark },
  { label: 'Misi', sheet: WorldSheet.QUESTS, Icon: Flag },
];

const TABLET_PRIMARY_SHEETS = new Set<WorldSheet>([
  WorldSheet.INVENTORY,
  WorldSheet.CRAFTING,
  WorldSheet.BUILD_MODE,
  WorldSheet.MARKET,
  WorldSheet.WORLD_MAP,
  WorldSheet.QUESTS,
]);

const MOBILE_PRIMARY_SHEETS = new Set<WorldSheet>([
  WorldSheet.INVENTORY,
  WorldSheet.CRAFTING,
  WorldSheet.BUILD_MODE,
  WorldSheet.WORLD_MAP,
]);

interface BottomTouchControlsAndDockProps {
  state: EverworldUiState;
  onMoveInput: (x: number, z: number) => void;
  onJump: () => void;
  onToggleSprint: () => void;
  onToggleCrouch: () => void;
  onInteract: () => void;
  onOpenSheet: (sheet: WorldSheet) => void;
  onRotatePlacement: () => void;
  onConfirmPlacement: () => void;
  onCancelPlacement: () => void;
}

const BottomTouchControlsAndDockInner: React.FC<BottomTouchControlsAndDockProps> = ({
  state,
  onMoveInput,
  onJump,
  onToggleSprint,
  onToggleCrouch,
  onInteract,
  onOpenSheet,
  onRotatePlacement,
  onConfirmPlacement,
  onCancelPlacement,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const hint = getContextualInteractionHint(state) ?? getActiveInteractionHint(state);

  const handleSelectSheet = (sheet: WorldSheet) => {
    setDrawerOpen(false);
    onOpenSheet(sheet);
  };

  const tabletPrimary = ALL_DOCK_ITEMS.filter((i) => TABLET_PRIMARY_SHEETS.has(i.sheet));
  const tabletOverflow = ALL_DOCK_ITEMS.filter((i) => !TABLET_PRIMARY_SHEETS.has(i.sheet));

  const mobilePrimary = ALL_DOCK_ITEMS.filter((i) => MOBILE_PRIMARY_SHEETS.has(i.sheet));
  const mobileOverflow = ALL_DOCK_ITEMS.filter((i) => !MOBILE_PRIMARY_SHEETS.has(i.sheet));

  const tabletOverflowActive = tabletOverflow.some((i) => i.sheet === state.activeSheet);
  const mobileOverflowActive = mobileOverflow.some((i) => i.sheet === state.activeSheet);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 hud-safe-bottom space-y-2">
      {/* Placement Controls Bar */}
      {state.placementType && (
        <div className="pointer-events-auto max-w-lg mx-auto rounded-2xl bg-[#0D1419]/94 border border-[#D9AD5B]/75 px-3 py-2 flex items-center justify-between gap-2 shadow-[0_8px_24px_rgba(4,8,12,0.65)]">
          <div className="text-xs sm:text-sm font-semibold text-[#F2ECE0] truncate">
            Pasang {BUILDING_TYPE_META[state.placementType].displayName}{' '}
            <span className="font-mono-tabular text-[#D9AD5B]">
              ({Math.round(state.placementRotationDeg)}°)
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRotatePlacement}
              title="Putar Bangunan"
              className="w-9 h-9 rounded-xl bg-[#16222B] border border-[#334654] hover:border-[#D9AD5B] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] flex items-center justify-center text-[#D9AD5B] cursor-pointer transition-[border-color,transform]"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onCancelPlacement}
              title="Batal"
              className="w-9 h-9 rounded-xl bg-[#16222B] border border-[#DF5959]/60 hover:border-[#DF5959] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DF5959] flex items-center justify-center text-[#DF5959] cursor-pointer transition-[border-color,transform]"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onConfirmPlacement}
              className="px-3 h-9 rounded-xl bg-[#56C27D] hover:bg-[#66cf8c] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2ECE0] text-[#0A1115] font-bold text-xs flex items-center gap-1 cursor-pointer transition-[background-color,transform]"
            >
              <Check className="w-4 h-4" />
              Pasang
            </button>
          </div>
        </div>
      )}

      {/* Expandable RPG Menu Drawer for Tablet & Mobile (Zero Horizontal Scrollbar!) */}
      {drawerOpen && (
        <div className="lg:hidden pointer-events-auto max-w-md mx-auto rounded-2xl bg-[#0D1419]/95 border border-[#D9AD5B]/55 p-2.5 shadow-[0_10px_30px_rgba(4,8,12,0.75)] ring-1 ring-inset ring-white/[0.05]">
          <div className="flex items-center justify-between px-1 pb-2 mb-2 border-b border-[#334654]/60">
            <span className="font-display text-xs font-bold tracking-wider text-[#D9AD5B]">
              MENU DUNIA EVERWORLD
            </span>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Tutup Menu"
              className="w-6 h-6 rounded-lg hover:bg-[#1A2630] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] flex items-center justify-center text-[#AAB8C2] cursor-pointer transition-[background-color,transform]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Portrait Overflow Grid (< 640px) */}
          <div className="grid grid-cols-4 sm:hidden gap-1.5">
            {mobileOverflow.map(({ label, sheet, Icon }) => {
              const selected = state.activeSheet === sheet;
              return (
                <button
                  key={sheet}
                  type="button"
                  onClick={() => handleSelectSheet(sheet)}
                  className={`min-h-[48px] rounded-xl border px-1.5 py-1.5 flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] transition-[background-color,border-color,color,transform] ${
                    selected
                      ? 'bg-[#3A2C14] border-[#D9AD5B] text-[#D9AD5B]'
                      : 'bg-[#141E26] border-[#334654]/55 text-[#D2DCE3] hover:border-[#D9AD5B]/60'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[11px] font-medium leading-none">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Tablet & Mobile Landscape Overflow Grid (640px - 1023px) */}
          <div className="hidden sm:grid grid-cols-5 gap-1.5">
            {tabletOverflow.map(({ label, sheet, Icon }) => {
              const selected = state.activeSheet === sheet;
              return (
                <button
                  key={sheet}
                  type="button"
                  onClick={() => handleSelectSheet(sheet)}
                  className={`min-h-[48px] rounded-xl border px-2 py-1.5 flex flex-col items-center justify-center gap-1 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] transition-[background-color,border-color,color,transform] ${
                    selected
                      ? 'bg-[#3A2C14] border-[#D9AD5B] text-[#D9AD5B]'
                      : 'bg-[#141E26] border-[#334654]/55 text-[#D2DCE3] hover:border-[#D9AD5B]/60'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[11px] font-medium leading-none">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Unified Responsive Bottom Horizon:
          - Wide Desktop (>= 1280px / xl): Joystick (Left) + Centered 11-Menu Dock (Center) + Action Cluster (Right) on ONE clean horizon!
          - Tablet & Mobile (< 1280px): Joystick + Action Cluster cleanly above Adaptive Non-Scrolling Bottom Dock */}
      <div className="flex flex-col gap-2 xl:grid xl:grid-cols-[auto_1fr_auto] xl:items-end xl:gap-4">
        <div className="flex items-end justify-between gap-3 xl:contents">
          <div className="xl:order-1">
            <VirtualJoystick onMove={onMoveInput} />
          </div>

          <div className="flex flex-col items-end gap-1.5 sm:gap-2 xl:order-3">
            {/* Contextual World Interaction Prompt */}
            {hint && (
              <button
                type="button"
                onClick={onInteract}
                className="pointer-events-auto rounded-xl bg-[#D9AD5B] hover:bg-[#e5ba6b] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2ECE0] text-[#0D1318] border border-[#F2ECE0]/45 px-3 py-1.5 font-bold text-xs flex items-center gap-1.5 shadow-[0_6px_18px_rgba(4,8,12,0.55)] cursor-pointer transition-[background-color,transform]"
              >
                <Handshake className="w-4 h-4 shrink-0" />
                <span className="max-w-[190px] sm:max-w-[250px] truncate">{hint}</span>
              </button>
            )}

            {/* Hierarchical RPG Action Buttons with generous spacing */}
            <div className="pointer-events-auto flex items-end gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={onToggleCrouch}
                title="Merunduk (C)"
                aria-label="Merunduk"
                className={`hud-short-btn-sub w-11 h-11 rounded-full border flex items-center justify-center cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] disabled:opacity-45 disabled:pointer-events-none shadow-[0_4px_14px_rgba(4,8,12,0.5)] transition-[background-color,border-color,color,transform] ${
                  state.player.isCrouching
                    ? 'bg-[#3A2C14] border-[#D9AD5B] text-[#D9AD5B]'
                    : 'bg-[#0D1419]/88 border-[#3B4D5C] hover:border-[#D9AD5B]/70 text-[#E5DEC9]'
                }`}
              >
                <ArrowDown className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>

              <button
                type="button"
                onClick={onToggleSprint}
                title="Lari (Shift)"
                aria-label="Lari"
                className={`hud-short-btn-sub w-11 h-11 rounded-full border flex items-center justify-center cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#56C27D] disabled:opacity-45 disabled:pointer-events-none shadow-[0_4px_14px_rgba(4,8,12,0.5)] transition-[background-color,border-color,color,transform] ${
                  state.player.isRunning
                    ? 'bg-[#56C27D] border-[#82E0A3] text-[#0A1115]'
                    : 'bg-[#0D1419]/88 border-[#3B4D5C] hover:border-[#56C27D]/70 text-[#E5DEC9]'
                }`}
              >
                <Footprints className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>

              <button
                type="button"
                onClick={onInteract}
                title="Interaksi (E)"
                className="hud-short-btn-aksi w-13 h-13 rounded-full bg-[#152028]/92 border-[1.5px] border-[#D9AD5B]/85 hover:bg-[#1E2E3A] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] disabled:opacity-45 disabled:pointer-events-none text-[#D9AD5B] text-[11px] font-bold tracking-wider flex items-center justify-center shadow-[0_6px_18px_rgba(4,8,12,0.55)] cursor-pointer transition-[background-color,border-color,transform]"
              >
                AKSI
              </button>

              <button
                type="button"
                onClick={onJump}
                title="Lompat (Spasi)"
                className="hud-short-btn-jump w-15 h-15 sm:w-16 sm:h-16 rounded-full bg-[#D9AD5B] hover:bg-[#e5ba6b] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2ECE0] disabled:opacity-45 disabled:pointer-events-none border-2 border-[#F2ECE0]/45 text-[#0D1318] flex flex-col items-center justify-center shadow-[0_8px_22px_rgba(4,8,12,0.6)] cursor-pointer transition-[background-color,transform]"
              >
                <ArrowUp className="w-5 h-5" />
                <span className="text-[10px] font-extrabold tracking-wide leading-none mt-0.5">
                  LOMPAT
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Adaptive Fantasy RPG Navigation Dock — ZERO Horizontal Scrollbar on EVERY Screen Size */}
        <nav
          aria-label="Navigasi Utama"
          className="xl:order-2 pointer-events-auto w-full max-w-[740px] mx-auto rounded-2xl bg-[#0D1419]/92 border border-[#D9AD5B]/35 px-1.5 py-1 shadow-[0_8px_24px_rgba(4,8,12,0.62)] ring-1 ring-inset ring-white/[0.04]"
        >
          {/* Desktop (>= 1024px): All 11 menus cleanly fitted in 11 equal columns, zero scroll */}
          <div className="hidden lg:grid grid-cols-11 gap-0.5">
            {ALL_DOCK_ITEMS.map(({ label, sheet, Icon }) => {
              const selected = state.activeSheet === sheet;
              return (
                <button
                  key={sheet}
                  type="button"
                  onClick={() => handleSelectSheet(sheet)}
                  className={`hud-short-dock-btn relative py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] transition-[background-color,color,transform] ${
                    selected
                      ? 'bg-[#3A2C14] text-[#D9AD5B] ring-1 ring-[#D9AD5B]/55'
                      : 'text-[#B4C1CC] hover:text-[#F2ECE0] hover:bg-[#17232C]'
                  }`}
                >
                  {selected && (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-[2px] rounded-full bg-[#D9AD5B]" />
                  )}
                  <Icon className="w-4 h-4" />
                  <span className="text-[11px] font-medium leading-tight">{label}</span>
                </button>
              );
            })}
          </div>

          {/* Tablet & Mobile Landscape (640px - 1023px): 6 primary + Lainnya drawer toggle */}
          <div className="hidden sm:grid lg:hidden grid-cols-7 gap-1">
            {tabletPrimary.map(({ label, sheet, Icon }) => {
              const selected = state.activeSheet === sheet;
              return (
                <button
                  key={sheet}
                  type="button"
                  onClick={() => handleSelectSheet(sheet)}
                  className={`hud-short-dock-btn relative py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] transition-[background-color,color,transform] ${
                    selected
                      ? 'bg-[#3A2C14] text-[#D9AD5B] ring-1 ring-[#D9AD5B]/55'
                      : 'text-[#B4C1CC] hover:text-[#F2ECE0] hover:bg-[#17232C]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[11px] font-medium leading-tight">{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className={`hud-short-dock-btn relative py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] transition-[background-color,color,transform] ${
                drawerOpen || tabletOverflowActive
                  ? 'bg-[#3A2C14] text-[#D9AD5B] ring-1 ring-[#D9AD5B]/55'
                  : 'text-[#D9AD5B]/90 hover:text-[#F2ECE0] hover:bg-[#17232C]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              <span className="text-[11px] font-semibold leading-tight">Lainnya</span>
            </button>
          </div>

          {/* Mobile Portrait (< 640px): 4 core actions + Menu drawer toggle */}
          <div className="grid sm:hidden grid-cols-5 gap-1">
            {mobilePrimary.map(({ label, sheet, Icon }) => {
              const selected = state.activeSheet === sheet;
              return (
                <button
                  key={sheet}
                  type="button"
                  onClick={() => handleSelectSheet(sheet)}
                  className={`min-h-[44px] py-1 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] transition-[background-color,color,transform] ${
                    selected
                      ? 'bg-[#3A2C14] text-[#D9AD5B] ring-1 ring-[#D9AD5B]/55'
                      : 'text-[#B4C1CC] hover:text-[#F2ECE0] hover:bg-[#17232C]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[11px] font-medium leading-tight">{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className={`min-h-[44px] py-1 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9AD5B] transition-[background-color,color,transform] ${
                drawerOpen || mobileOverflowActive
                  ? 'bg-[#3A2C14] text-[#D9AD5B] ring-1 ring-[#D9AD5B]/55'
                  : 'text-[#D9AD5B]/90 hover:text-[#F2ECE0] hover:bg-[#17232C]'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              <span className="text-[11px] font-semibold leading-tight">Menu</span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
};

export const BottomTouchControlsAndDock = React.memo(
  BottomTouchControlsAndDockInner,
  (prev, next) => {
    const a = prev.state;
    const b = next.state;
    if (a === b) return true;
    return (
      a.activeSheet === b.activeSheet &&
      a.activeInteriorBuildingId === b.activeInteriorBuildingId &&
      a.placementType === b.placementType &&
      Math.round(a.placementRotationDeg) === Math.round(b.placementRotationDeg) &&
      a.player.isCrouching === b.player.isCrouching &&
      a.player.isRunning === b.player.isRunning &&
      (getContextualInteractionHint(a) ?? getActiveInteractionHint(a)) ===
        (getContextualInteractionHint(b) ?? getActiveInteractionHint(b))
    );
  }
);
