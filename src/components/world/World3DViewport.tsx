import React, { useEffect, useRef, useState } from 'react';
import { ProjectedMarker, World3DController } from '../../gl/world3DRenderer';
import {
  EverworldUiState,
  NPC_AI_ACTION_META,
  NPC_EMOTION_META,
  WorldSelection,
} from '../../model/worldModels';

interface World3DViewportProps {
  state: EverworldUiState;
  cameraResetTrigger: number;
  onCameraYawChange: (yawRad: number) => void;
  onSelectTarget: (selection: WorldSelection) => void;
  onTelemetry: (fps: number, visibleBuildings: number) => void;
}

function markersChanged(prev: ProjectedMarker[], next: ProjectedMarker[]): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) {
    const a = prev[i];
    const b = next[i];
    if (
      a.id !== b.id ||
      a.kind !== b.kind ||
      a.label !== b.label ||
      a.emotion !== b.emotion ||
      a.aiAction !== b.aiAction ||
      a.speechBubble !== b.speechBubble ||
      Math.abs(a.sx - b.sx) >= 2 ||
      Math.abs(a.sy - b.sy) >= 2
    ) {
      return true;
    }
  }
  return false;
}

const World3DViewportInner: React.FC<World3DViewportProps> = ({
  state,
  cameraResetTrigger,
  onCameraYawChange,
  onSelectTarget,
  onTelemetry,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<World3DController | null>(null);
  const [markers, setMarkers] = useState<ProjectedMarker[]>([]);
  const [viewSize, setViewSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const prevMarkersRef = useRef<ProjectedMarker[]>([]);
  const prevViewSizeRef = useRef<{ w: number; h: number }>({ w: 1, h: 1 });

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  const sensitivityRef = useRef(state.cameraSensitivity);
  sensitivityRef.current = state.cameraSensitivity;
  const onCameraYawChangeRef = useRef(onCameraYawChange);
  onCameraYawChangeRef.current = onCameraYawChange;
  const onTelemetryRef = useRef(onTelemetry);
  onTelemetryRef.current = onTelemetry;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const ctrl = World3DController.create(el, state, {
      onMarkers: (m, w, h) => {
        const rw = Math.round(w);
        const rh = Math.round(h);
        if (prevViewSizeRef.current.w !== rw || prevViewSizeRef.current.h !== rh) {
          const nextSize = { w: rw, h: rh };
          prevViewSizeRef.current = nextSize;
          setViewSize(nextSize);
        }
        if (markersChanged(prevMarkersRef.current, m)) {
          prevMarkersRef.current = m;
          setMarkers(m);
        }
      },
      onTelemetry: (fps, visibleBuildings) => {
        onTelemetryRef.current(fps, visibleBuildings);
      },
      onContextLostChange: (lost) => setContextLost(lost),
    });

    if (!ctrl) {
      setWebglUnavailable(true);
      return;
    }

    controllerRef.current = ctrl;

    const ro = new ResizeObserver(() => {
      ctrl.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      ctrl.dispose();
      controllerRef.current = null;
    };
    // Intentionally mount WebGL context once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.updateState(state);
  }, [state]);

  useEffect(() => {
    if (cameraResetTrigger > 0 && controllerRef.current) {
      controllerRef.current.resetCamera();
      onCameraYawChangeRef.current(controllerRef.current.cameraYawRad);
    }
  }, [cameraResetTrigger]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.lastX;
    const dy = e.clientY - d.lastY;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 6) {
      d.moved = true;
    }
    const sens = Math.max(0.4, Math.min(2.2, sensitivityRef.current));
    const dYaw = -dx * 0.0055 * sens;
    const dPitch = dy * 0.0045 * sens;
    const ctrl = controllerRef.current;
    if (ctrl) {
      ctrl.orbitCamera(dYaw, dPitch, 1);
      onCameraYawChangeRef.current(ctrl.cameraYawRad);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    d.active = false;
    if (!d.moved && controllerRef.current && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const picked = controllerRef.current.pickEntityAtScreenPoint(sx, sy);
      if (picked) {
        onSelectTarget(picked);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const zoomScale = e.deltaY < 0 ? 1.08 : 0.92;
    controllerRef.current?.orbitCamera(0, 0, zoomScale);
  };

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#0D1318] touch-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
    >
      {/* Isolated WebGL canvas mount node */}
      <div ref={containerRef} className="w-full h-full" />

      {webglUnavailable && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0D1318] p-6 text-center">
          <div className="max-w-md rounded-2xl border border-[#D9AD5B]/60 bg-[#141D24] p-6 space-y-2">
            <h2 className="font-display text-xl text-[#D9AD5B]">Tampilan 3D WebGL Tidak Tersedia</h2>
            <p className="text-sm text-[#AAB8C2]">
              Peramban atau perangkat ini tidak mengaktifkan akselerasi WebGL. Anda tetap dapat mengelola
              dunia melalui Peta, Desa, Pasar, dan Kronik.
            </p>
          </div>
        </div>
      )}

      {contextLost && !webglUnavailable && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0D1318]/80">
          <div className="rounded-xl border border-[#D9AD5B]/60 bg-[#141D24] px-4 py-2 text-xs text-[#F2ECE0]">
            Memulihkan konteks 3D WebGL...
          </div>
        </div>
      )}

      {/* Projected 3D world labels (solid translucent chips, never backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {markers.map((marker) => {
          if (
            marker.sx < 20 ||
            marker.sx > viewSize.w - 20 ||
            marker.sy < 40 ||
            marker.sy > viewSize.h - 40
          ) {
            return null;
          }
          const styleClass =
            marker.kind === 'VILLAGE'
              ? 'bg-[#0D1419]/88 border border-[#D9AD5B]/65 text-[#F2ECE0] font-display tracking-wide text-[11px] shadow-[0_4px_14px_rgba(4,8,12,0.55)]'
              : marker.kind === 'DOOR'
                ? 'bg-[#12261D]/92 border border-[#D9AD5B]/80 text-[#F5D68A] text-[11px] shadow-[0_4px_14px_rgba(4,8,12,0.62)]'
                : marker.kind === 'BUILDING_ALERT'
                  ? 'bg-[#D9AD5B]/94 border border-[#F2ECE0]/60 text-[#0D1318] text-[11px] shadow-md'
                  : marker.kind === 'CONSTRUCTION'
                    ? 'bg-[#12261D]/90 border border-[#56C27D]/70 text-[#F2ECE0] text-[11px] shadow-md'
                    : 'bg-[#0D1419]/80 border border-[#334654]/60 text-[#E5DEC9] text-[10px] shadow-sm';

          const clickable =
            marker.kind === 'NPC' || marker.kind === 'BUILDING_ALERT' || marker.kind === 'DOOR';

          if (marker.kind === 'NPC') {
            const emotionMeta = marker.emotion ? NPC_EMOTION_META[marker.emotion] : null;
            const actionMeta =
              marker.aiAction && marker.aiAction !== 'diam'
                ? NPC_AI_ACTION_META[marker.aiAction]
                : null;
            return (
              <div
                key={`NPC_${marker.id}`}
                style={{
                  transform: `translate3d(${Math.round(marker.sx)}px, ${Math.round(marker.sy)}px, 0) translate(-50%, -100%)`,
                }}
                className="absolute left-0 top-0 flex flex-col items-center gap-1 pointer-events-none"
              >
                {marker.speechBubble && (
                  <div
                    className="max-w-[230px] rounded-xl bg-[#0D151C]/94 px-2.5 py-1.5 text-[11px] leading-snug text-[#F5EFE2] shadow-[0_6px_18px_rgba(4,8,12,0.72)] border text-center"
                    style={{ borderColor: emotionMeta?.borderHex ?? '#D9AD5B' }}
                  >
                    “{marker.speechBubble}”
                  </div>
                )}
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onSelectTarget({ kind: 'npc', npcId: marker.id });
                  }}
                  className="pointer-events-auto cursor-pointer hover:brightness-110 rounded-lg px-2.5 py-0.5 font-semibold whitespace-nowrap bg-[#0D1419]/84 border text-[#E5DEC9] text-[10px] shadow-sm flex items-center gap-1.5"
                  style={{ borderColor: emotionMeta ? `${emotionMeta.borderHex}B8` : '#33465499' }}
                >
                  {emotionMeta && (
                    <span
                      className="inline-flex items-center justify-center rounded px-1 py-0 text-[9px] font-bold"
                      style={{
                        backgroundColor: emotionMeta.bgHex,
                        color: emotionMeta.colorHex,
                      }}
                    >
                      {emotionMeta.label}
                    </span>
                  )}
                  <span>{marker.label}</span>
                  {actionMeta && (
                    <span className="text-[9px] text-[#D9AD5B]">• {actionMeta.label}</span>
                  )}
                </button>
              </div>
            );
          }

          return (
            <button
              key={`${marker.kind}_${marker.id}`}
              type="button"
              style={{
                transform: `translate3d(${Math.round(marker.sx)}px, ${Math.round(marker.sy)}px, 0) translate(-50%, -100%)`,
              }}
              onClick={(ev) => {
                ev.stopPropagation();
                if (marker.kind === 'BUILDING_ALERT' || marker.kind === 'DOOR') {
                  onSelectTarget({ kind: 'building', buildingId: marker.id });
                }
              }}
              className={`absolute left-0 top-0 rounded-lg px-2.5 py-0.5 font-semibold whitespace-nowrap ${styleClass} ${
                clickable ? 'pointer-events-auto cursor-pointer hover:brightness-110' : 'pointer-events-none'
              }`}
            >
              {marker.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const World3DViewport = React.memo(World3DViewportInner);
