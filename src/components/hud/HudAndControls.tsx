import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Backpack,
  Check,
  CloudFog,
  Crosshair,
  Droplets,
  Flag,
  FlaskConical,
  Footprints,
  Gauge,
  Hammer,
  Handshake,
  Landmark,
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
import { TERRAIN_BIOME_DISPLAY, TerrainEngine } from '../../engine/terrainEngine';
import { WILDLIFE_KIND_META, WORLD_EVOLUTION_ERA_META } from '../../model/blueprintModels';
import {
  BUILDING_TYPE_META,
  Building,
  EverworldUiState,
  NpcEntity,
  SEASON_DISPLAY,
  SettlementRegion,
  WEATHER_INFO,
  WeatherType,
  WorldSheet,
  formatWorldClock,
  getActiveInteractionHint,
} from '../../model/worldModels';
import { HeroPortraitCanvas } from '../screens/HeroPortraitCanvas';

const VitalBar: React.FC<{ label: string; ratio: number; color: string }> = React.memo(
  ({ label, ratio, color }) => {
    const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    return (
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] text-[#AAB8C2] w-11 shrink-0">{label}</span>
        <div className="w-20 h-1.5 rounded-full bg-white/15 overflow-hidden">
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
        Math.max(4, Math.min(w - 4, cx + (wx - playerX) * scale)),
        Math.max(4, Math.min(h - 4, cy + (wz - playerZ) * scale)),
      ];

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0D1611';
      ctx.fillRect(0, 0, w, h);

      for (const reg of regions) {
        const [rx, ry] = mapPt(reg.centerX, reg.centerZ);
        ctx.fillStyle =
          reg.id === 'reg_oakhaven'
            ? 'rgba(56,189,248,0.33)'
            : reg.id === 'reg_ironcrest'
              ? 'rgba(249,115,22,0.33)'
              : reg.id === 'reg_aetherion'
                ? 'rgba(167,139,250,0.33)'
                : reg.id === 'reg_sunmeadow'
                  ? 'rgba(250,204,21,0.33)'
                  : reg.id === 'reg_coralbay'
                    ? 'rgba(45,212,191,0.33)'
                    : reg.id === 'reg_veridia'
                      ? 'rgba(34,197,94,0.33)'
                      : reg.id === 'reg_frostpeak'
                        ? 'rgba(148,163,184,0.38)'
                        : 'rgba(86,194,125,0.33)';
        ctx.beginPath();
        ctx.arc(rx, ry, 18, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const b of buildings) {
        const [bx, by] = mapPt(b.x, b.z);
        ctx.fillStyle = b.needsRepair ? '#F59E0B' : '#E6B655';
        ctx.beginPath();
        ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const n of npcs) {
        const [nx, ny] = mapPt(n.x, n.z);
        ctx.fillStyle = n.isCaravan ? '#38BDF8' : '#7BE8B7';
        ctx.beginPath();
        ctx.arc(nx, ny, n.isCaravan ? 3.8 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      if (mapWaypoint) {
        const [wx, wy] = mapPt(mapWaypoint[0], mapWaypoint[1]);
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(wx, wy, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
    }, [playerX, playerZ, regions, buildings, npcs, mapWaypoint]);

    return (
      <canvas
        ref={canvasRef}
        width={180}
        height={180}
        className="w-24 h-24 rounded-2xl border-[1.5px] border-[#3B4D5C] bg-[#0D1611]/90"
      />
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

const CompassStripBadge: React.FC<{
  bearingDeg: number;
  playerX: number;
  playerZ: number;
  waypoint: [number, number] | null;
}> = React.memo(
  ({ bearingDeg, playerX, playerZ, waypoint }) => {
    const cardinal =
      bearingDeg < 23 || bearingDeg >= 338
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
    const wpText = waypoint
      ? ` • Pin ${Math.round(Math.hypot(waypoint[0] - playerX, waypoint[1] - playerZ))}m`
      : '';

    return (
      <div
        className={`rounded-xl bg-[#11181E]/90 px-2 py-0.5 text-[11px] font-mono-tabular border ${
          waypoint ? 'border-[#D9AD5B] text-[#D9AD5B]' : 'border-[#3B4D5C]/65 text-[#AAB8C2]'
        }`}
      >
        Kompas: {cardinal} ({bearingDeg}°){wpText}
      </div>
    );
  },
  (prev, next) => {
    if (prev.bearingDeg !== next.bearingDeg || prev.waypoint !== next.waypoint) return false;
    if (!next.waypoint) return true;
    const prevDist = Math.round(
      Math.hypot(next.waypoint[0] - prev.playerX, next.waypoint[1] - prev.playerZ)
    );
    const nextDist = Math.round(
      Math.hypot(next.waypoint[0] - next.playerX, next.waypoint[1] - next.playerZ)
    );
    return prevDist === nextDist;
  }
);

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
  const currentBiomeLabel =
    TERRAIN_BIOME_DISPLAY[TerrainEngine.getBiome(state.player.x, state.player.z)];

  let nearestWildlifeText = '';
  let nearestDist = 36;
  for (const w of state.wildlife) {
    const d = Math.hypot(w.x - state.player.x, w.z - state.player.z);
    if (d < nearestDist) {
      nearestDist = d;
      nearestWildlifeText = ` • ${WILDLIFE_KIND_META[w.kind].displayName} ${Math.round(d)}m`;
    }
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-10 px-3 pt-2.5 space-y-1.5">
      {/* Row 1: Hero Vitals & Time/Weather/Minimap */}
      <div className="flex items-start justify-between gap-2">
        <div className="pointer-events-auto rounded-2xl bg-[#141D24]/92 border border-[#3B4D5C]/80 px-2.5 py-2 flex items-center gap-2.5 shadow-lg">
          <HeroPortraitCanvas profile={state.player.profile} className="w-11 h-11 shrink-0" />
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-[#D9AD5B]">{state.player.profile.name}</span>
              <span className="text-[11px] font-mono-tabular text-[#56C27D]">
                Lv.{state.player.level} • {state.player.coins} Koin
              </span>
              {state.player.isSwimming && (
                <span className="text-[10px] font-semibold text-[#3E96A8]">Berenang</span>
              )}
              {!state.player.isSwimming && state.player.isCrouching && (
                <span className="text-[10px] font-semibold text-[#56C27D]">Merunduk</span>
              )}
            </div>
            <VitalBar
              label="HP"
              ratio={state.player.health / Math.max(1, state.player.maxHealth)}
              color="#DF5959"
            />
            <VitalBar label="Lapar" ratio={state.player.hunger / 100} color="#D9AD5B" />
            <VitalBar
              label="Stamina"
              ratio={state.player.stamina / Math.max(1, state.player.maxStamina)}
              color="#56C27D"
            />
            <VitalBar
              label="Mana"
              ratio={state.player.mana / Math.max(1, state.player.maxMana)}
              color="#3E96A8"
            />
          </div>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMinimap}
              className="pointer-events-auto rounded-2xl bg-[#141D24]/92 border border-[#3B4D5C]/80 px-2.5 py-1.5 flex items-center gap-2 text-left cursor-pointer hover:border-[#D9AD5B]"
            >
              {state.weather === WeatherType.CERAH ? (
                <Sun className="w-4 h-4 text-[#D9AD5B]" />
              ) : state.weather === WeatherType.KABUT ? (
                <CloudFog className="w-4 h-4 text-[#AAB8C2]" />
              ) : (
                <Droplets className="w-4 h-4 text-[#3E96A8]" />
              )}
              <div>
                <div className="text-[11px] font-mono-tabular text-[#F2ECE0]">
                  Th {state.time.year} • Hr {state.time.day} • {formatWorldClock(state.time)}
                </div>
                <div className="text-[10px] text-[#AAB8C2]">
                  {WEATHER_INFO[state.weather].displayName} • {SEASON_DISPLAY[state.time.season]}
                </div>
                {state.livingMythos && (
                  <div className="text-[10px] font-mono-tabular text-[#D9AD5B]">
                    {state.livingMythos.clock.activeLocation} • Drift{' '}
                    {Math.round(state.livingMythos.clock.astralDrift)} (Babak{' '}
                    {state.livingMythos.narrative.act})
                  </div>
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenPause}
              title="Menu Jeda (Esc)"
              className="pointer-events-auto w-11 h-11 rounded-full bg-[#141D24]/92 border border-[#D9AD5B]/70 flex items-center justify-center text-[#D9AD5B] hover:bg-[#1B2730] cursor-pointer"
            >
              <Pause className="w-5 h-5" />
            </button>
          </div>

          {state.livingMythos && state.livingMythos.clock.freezePhase !== 'NONE' && (
            <div className="pointer-events-auto rounded-xl bg-[#422017]/95 border border-[#DF5959] px-3 py-1.5 text-right shadow-lg">
              <div className="text-[11px] font-bold text-[#F2ECE0]">
                Jaga Kesehatan di Bumi! ({state.livingMythos.clock.freezePhase})
              </div>
              <div className="text-[10px] font-mono-tabular text-[#D9AD5B]">
                Tactical Freeze:{' '}
                {Math.max(
                  0,
                  Math.ceil(15 - state.livingMythos.clock.freezeRealTimerSec)
                )}
                d • Scale {state.livingMythos.clock.timeScale}x
              </div>
            </div>
          )}

          {state.showMinimap && (
            <WorldMinimap
              playerX={state.player.x}
              playerZ={state.player.z}
              regions={state.regions}
              buildings={state.buildings}
              npcs={state.npcs}
              mapWaypoint={state.mapWaypoint}
            />
          )}

          <CompassStripBadge
            bearingDeg={compassYawDeg}
            playerX={state.player.x}
            playerZ={state.player.z}
            waypoint={state.mapWaypoint}
          />
        </div>
      </div>

      {/* Row 2: Architect Pill & Quick Utility Buttons */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenArchitect}
          className="pointer-events-auto max-w-[55%] rounded-full bg-[#423217]/92 border border-[#D9AD5B]/50 px-3 py-1.5 flex items-center gap-1.5 cursor-pointer hover:border-[#D9AD5B]"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#D9AD5B] shrink-0" />
          <span className="text-xs font-medium text-[#F2ECE0] truncate">
            {state.architect.statusLabel}
          </span>
        </button>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCycleSimSpeed}
            title="Kecepatan Simulasi"
            className="h-10 px-2.5 rounded-2xl bg-[#141D24]/90 border border-[#3B4D5C]/70 hover:border-[#D9AD5B] flex items-center gap-1 text-xs font-mono-tabular text-[#F2ECE0] cursor-pointer"
          >
            <Gauge className="w-4 h-4 text-[#D9AD5B]" />
            <span>{Math.round(state.worldConfig.simulationSpeed)}x</span>
          </button>

          <button
            type="button"
            onClick={onToggleAudio}
            title={state.audioMuted ? 'Aktifkan Suara' : 'Bisukan Suara'}
            className="w-10 h-10 rounded-full bg-[#141D24]/90 border border-[#3B4D5C]/70 hover:border-[#D9AD5B] flex items-center justify-center cursor-pointer"
          >
            {state.audioMuted ? (
              <VolumeX className="w-4 h-4 text-[#AAB8C2]" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#D9AD5B]" />
            )}
          </button>

          <button
            type="button"
            onClick={onResetCamera}
            title="Reset Kamera (R)"
            className="w-10 h-10 rounded-full bg-[#141D24]/90 border border-[#3B4D5C]/70 hover:border-[#D9AD5B] flex items-center justify-center cursor-pointer"
          >
            <Crosshair className="w-4 h-4 text-[#D9AD5B]" />
          </button>
        </div>
      </div>

      {/* Row 3: Era / Biome / Wildlife / FPS & Active Quest */}
      <div className="flex items-center justify-between gap-2">
        <div className="rounded-xl bg-[#141D24]/85 px-2.5 py-1 text-[11px] font-medium text-[#56C27D] font-mono-tabular truncate max-w-[55%]">
          {WORLD_EVOLUTION_ERA_META[state.evolutionEra].title} • {currentBiomeLabel}
          {nearestWildlifeText} • {state.performance.fps} FPS
        </div>

        {activeQuest && (
          <button
            type="button"
            onClick={onOpenQuests}
            className="pointer-events-auto rounded-xl bg-[#141D24]/90 border border-[#3B4D5C]/60 hover:border-[#D9AD5B] px-2.5 py-1 flex items-center gap-1.5 text-[11px] text-[#F2ECE0] cursor-pointer max-w-[52%]"
          >
            <Flag className="w-3.5 h-3.5 text-[#D9AD5B] shrink-0" />
            <span className="truncate">
              {activeQuest.title} ({activeQuest.currentCount}/{activeQuest.targetCount})
            </span>
          </button>
        )}
      </div>

      {/* Toast Feedback Banner */}
      {state.statusToast && (
        <div className="flex justify-center pt-1">
          <div className="rounded-xl bg-[#173D2B]/95 border border-[#56C27D]/70 px-3.5 py-1.5 text-xs font-medium text-[#F2ECE0] shadow-lg text-center max-w-md">
            {state.statusToast}
          </div>
        </div>
      )}
    </div>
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
    a.performance.fps !== b.performance.fps ||
    a.showMinimap !== b.showMinimap ||
    a.audioMuted !== b.audioMuted ||
    a.worldConfig.simulationSpeed !== b.worldConfig.simulationSpeed ||
    a.evolutionEra !== b.evolutionEra ||
    a.architect.statusLabel !== b.architect.statusLabel ||
    a.statusToast !== b.statusToast ||
    a.mapWaypoint !== b.mapWaypoint ||
    a.npcs !== b.npcs ||
    a.buildings !== b.buildings ||
    a.wildlife !== b.wildlife ||
    a.quests !== b.quests
  ) {
    return false;
  }

  return true;
});

const VirtualJoystick: React.FC<{ onMove: (x: number, z: number) => void }> = React.memo(
  ({ onMove }) => {
    const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const dragRef = useRef<{ active: boolean; pointerId: number; centerX: number; centerY: number }>({
      active: false,
      pointerId: -1,
      centerX: 0,
      centerY: 0,
    });
    const maxRadius = 38;

    const updateFromClient = (clientX: number, clientY: number) => {
      const dx = clientX - dragRef.current.centerX;
      const dy = clientY - dragRef.current.centerY;
      const dist = Math.hypot(dx, dy);
      const cx = dist > maxRadius ? (dx / dist) * maxRadius : dx;
      const cy = dist > maxRadius ? (dy / dist) * maxRadius : dy;
      setKnob({ x: cx, y: cy });
      onMove(cx / maxRadius, cy / maxRadius);
    };

    return (
      <div
        className="pointer-events-auto relative w-28 h-28 rounded-full bg-[#121F18]/60 border-[1.5px] border-[#E6B655]/60 flex items-center justify-center touch-none select-none"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          const rect = e.currentTarget.getBoundingClientRect();
          dragRef.current = {
            active: true,
            pointerId: e.pointerId,
            centerX: rect.left + rect.width * 0.5,
            centerY: rect.top + rect.height * 0.5,
          };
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
          setKnob({ x: 0, y: 0 });
          onMove(0, 0);
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
          setKnob({ x: 0, y: 0 });
          onMove(0, 0);
        }}
      >
        <div className="w-20 h-20 rounded-full bg-white/15 pointer-events-none" />
        <div
          className="absolute w-11 h-11 rounded-full bg-[#E6B655] shadow-md pointer-events-none"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>
    );
  }
);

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
  const hint = getActiveInteractionHint(state);

  const dockItems: Array<{
    label: string;
    sheet: WorldSheet;
    Icon: React.FC<{ className?: string }>;
  }> = [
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

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 px-3 pb-2.5 space-y-2.5">
      {/* Placement Bar */}
      {state.placementType && (
        <div className="pointer-events-auto rounded-2xl bg-[#141D24]/95 border border-[#D9AD5B] px-3 py-2 flex items-center justify-between gap-2 shadow-xl">
          <div className="text-xs sm:text-sm font-semibold text-[#F2ECE0] truncate">
            Pasang {BUILDING_TYPE_META[state.placementType].displayName} (
            {Math.round(state.placementRotationDeg)}°)
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRotatePlacement}
              title="Putar Bangunan"
              className="w-9 h-9 rounded-xl bg-[#1B2730] border border-[#3B4D5C] flex items-center justify-center text-[#D9AD5B] cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onCancelPlacement}
              title="Batal"
              className="w-9 h-9 rounded-xl bg-[#1B2730] border border-[#DF5959]/60 flex items-center justify-center text-[#DF5959] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onConfirmPlacement}
              className="px-3 h-9 rounded-xl bg-[#56C27D] text-[#0D1318] font-semibold text-xs flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Pasang
            </button>
          </div>
        </div>
      )}

      {/* Joystick + Action Cluster */}
      <div className="flex items-end justify-between gap-3">
        <VirtualJoystick onMove={onMoveInput} />

        <div className="flex flex-col items-end gap-2">
          {hint && (
            <button
              type="button"
              onClick={onInteract}
              className="pointer-events-auto rounded-2xl bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] px-3.5 py-2 font-semibold text-xs flex items-center gap-1.5 shadow-lg cursor-pointer"
            >
              <Handshake className="w-4 h-4" />
              <span>{hint}</span>
            </button>
          )}

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleCrouch}
              title="Merunduk (C)"
              className={`w-12 h-12 rounded-full border-[1.5px] flex items-center justify-center cursor-pointer transition-colors ${
                state.player.isCrouching
                  ? 'bg-[#423217] border-[#D9AD5B] text-[#D9AD5B]'
                  : 'bg-[#141D24]/90 border-[#3B4D5C] text-[#F2ECE0]'
              }`}
            >
              <ArrowDown className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onToggleSprint}
              title="Lari (Shift)"
              className={`w-12 h-12 rounded-full border-[1.5px] flex items-center justify-center cursor-pointer transition-colors ${
                state.player.isRunning
                  ? 'bg-[#56C27D] border-[#56C27D] text-[#0D1318]'
                  : 'bg-[#141D24]/90 border-[#3B4D5C] text-[#F2ECE0]'
              }`}
            >
              <Footprints className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onInteract}
              title="Interaksi (E)"
              className="w-13 h-13 rounded-full bg-[#1B2730]/92 border-[1.5px] border-[#D9AD5B] text-[#D9AD5B] text-xs font-bold flex items-center justify-center cursor-pointer hover:bg-[#243440]"
            >
              AKSI
            </button>

            <button
              type="button"
              onClick={onJump}
              title="Lompat (Spasi)"
              className="w-16 h-16 rounded-full bg-[#D9AD5B] hover:bg-[#e5ba6b] text-[#0D1318] flex flex-col items-center justify-center shadow-xl cursor-pointer"
            >
              <ArrowUp className="w-5 h-5" />
              <span className="text-[9px] font-bold tracking-wide">LOMPAT</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom 9-System Dock */}
      <div className="pointer-events-auto rounded-2xl bg-[#141D24]/95 border border-[#3B4D5C]/80 px-1.5 py-1.5 shadow-xl overflow-x-auto">
        <div className="flex items-center justify-between sm:justify-around gap-1 min-w-max">
          {dockItems.map(({ label, sheet, Icon }) => {
            const selected = state.activeSheet === sheet;
            return (
              <button
                key={sheet}
                type="button"
                onClick={() => onOpenSheet(sheet)}
                className={`min-w-[54px] px-2.5 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  selected
                    ? 'bg-[#423217] text-[#D9AD5B]'
                    : 'text-[#AAB8C2] hover:text-[#F2ECE0] hover:bg-[#1B2730]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[11px] font-medium">{label}</span>
              </button>
            );
          })}
        </div>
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
      a.placementType === b.placementType &&
      Math.round(a.placementRotationDeg) === Math.round(b.placementRotationDeg) &&
      a.player.isCrouching === b.player.isCrouching &&
      a.player.isRunning === b.player.isRunning &&
      getActiveInteractionHint(a) === getActiveInteractionHint(b)
    );
  }
);
