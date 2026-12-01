import React, { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import * as THREE from 'three';
import {
  AnimalAnimState,
  NatureAssetId,
  getAnimalAssetEntry,
  getEnvironmentPreviewSpec,
  getNatureAssetEntry,
} from '../../assets/assetManifests';
import { AnimalAnimationController } from '../../gl/animalAnimationController';
import { glbAssetManager } from '../../gl/glbAssetManager';
import { createSafeWebGLBundle } from '../../gl/webglUtils';
import { EnvironmentPreset, WildlifeKind } from '../../model/blueprintModels';

export type ModelPreviewViewportProps =
  | {
      mode: 'ANIMAL';
      kind: WildlifeKind;
      clipName?: string | null;
      animState?: AnimalAnimState;
      onClipsDiscovered?: (clips: string[]) => void;
      className?: string;
    }
  | {
      mode: 'NATURE';
      natureId: NatureAssetId;
      variantIndex: number;
      className?: string;
    };

export const ModelPreviewViewport: React.FC<ModelPreviewViewportProps> = (props) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [fallbackLabel, setFallbackLabel] = useState<string | null>(null);

  const yawRadRef = useRef(0.65);
  const zoomRef = useRef(1.0);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const controllerRef = useRef<AnimalAnimationController | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const modelHolderRef = useRef<THREE.Group | null>(null);
  const frameRadiusRef = useRef(1.8);
  const targetYRef = useRef(0.75);
  const onClipsRef = useRef(props.mode === 'ANIMAL' ? props.onClipsDiscovered : undefined);
  onClipsRef.current = props.mode === 'ANIMAL' ? props.onClipsDiscovered : undefined;

  const mode = props.mode;
  const animalKind = props.mode === 'ANIMAL' ? props.kind : null;
  const natureId = props.mode === 'NATURE' ? props.natureId : null;
  const variantIndex = props.mode === 'NATURE' ? props.variantIndex : 0;
  const clipName = props.mode === 'ANIMAL' ? props.clipName ?? null : null;
  const animState = props.mode === 'ANIMAL' ? props.animState ?? 'IDLE' : 'IDLE';

  // WebGLRenderer lifecycle
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const bundle = createSafeWebGLBundle(el);
    if (!bundle) {
      setFallbackLabel('Pratinjau WebGL tidak tersedia');
      setLoading(false);
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f1820);
    scene.environment = bundle.envTexture;
    scene.environmentIntensity = 0.55;
    sceneRef.current = scene;

    const w = Math.max(1, el.clientWidth);
    const h = Math.max(1, el.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 80);
    cameraRef.current = camera;

    const hemi = new THREE.HemisphereLight(0xcbe8ff, 0x26343d, 0.95);
    const keyLight = new THREE.DirectionalLight(0xfff4de, 1.55);
    keyLight.position.set(3.2, 5.2, 3.4);
    const rimLight = new THREE.DirectionalLight(0x74c3f7, 0.65);
    rimLight.position.set(-3.0, 2.4, -2.6);
    scene.add(hemi, keyLight, rimLight);

    const pedestalGeo = new THREE.CylinderGeometry(1.15, 1.28, 0.22, 24);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x273540,
      roughness: 0.8,
      metalness: 0.12,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.11;
    scene.add(pedestal);

    const ringGeo = new THREE.RingGeometry(1.08, 1.15, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd9ad5b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.005;
    scene.add(ring);

    const modelHolder = new THREE.Group();
    scene.add(modelHolder);
    modelHolderRef.current = modelHolder;

    el.appendChild(bundle.renderer.domElement);

    const ro = new ResizeObserver(() => {
      const cw = Math.max(1, el.clientWidth);
      const ch = Math.max(1, el.clientHeight);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      bundle.renderer.setSize(cw, ch, false);
    });
    ro.observe(el);

    let disposed = false;
    let contextLost = false;
    let rafId = 0;
    let timerId: number | null = null;
    let lastMs = performance.now();

    const canvas = bundle.renderer.domElement;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;

      if (!contextLost) {
        if (!dragRef.current.active) {
          yawRadRef.current += dt * 0.35;
        }

        if (controllerRef.current) {
          controllerRef.current.update(dt);
        }

        modelHolder.rotation.y = yawRadRef.current;
        pedestal.rotation.y = yawRadRef.current;

        const dist = (frameRadiusRef.current * 2.25) / zoomRef.current;
        const ty = targetYRef.current;
        camera.position.set(0, ty + dist * 0.36, dist);
        camera.lookAt(0, ty, 0);

        bundle.renderer.render(scene, camera);
      }

      if (bundle.isSoftwareGl) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(tick);
        }, 16);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
      pedestalGeo.dispose();
      pedestalMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      bundle.dispose();
      if (canvas.parentElement === el) {
        el.removeChild(canvas);
      }
      sceneRef.current = null;
      cameraRef.current = null;
      modelHolderRef.current = null;
    };
  }, []);

  // Load & mount model when target props change
  useEffect(() => {
    const holder = modelHolderRef.current;
    if (!holder) return;

    let cancelled = false;
    setLoading(true);
    setFallbackLabel(null);

    const clearHolder = () => {
      if (controllerRef.current) {
        controllerRef.current.dispose();
        controllerRef.current = null;
      }
      while (holder.children.length > 0) {
        holder.remove(holder.children[0]);
      }
    };

    const frameObject = (obj: THREE.Object3D) => {
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const radius = Math.max(0.55, Math.hypot(size.x, size.y, size.z) * 0.5);
      frameRadiusRef.current = radius;
      targetYRef.current = Math.max(0.28, center.y);
      zoomRef.current = 1.0;
    };

    if (mode === 'ANIMAL' && animalKind) {
      const entry = getAnimalAssetEntry(animalKind);
      glbAssetManager.requestAnimalGlb(animalKind).then((res) => {
        if (cancelled) return;
        clearHolder();
        if (!res) {
          setFallbackLabel(entry?.name ?? 'Model belum tersedia');
          setLoading(false);
          return;
        }
        holder.add(res.root);
        const ctrl = new AnimalAnimationController(res.modelRoot, res.clips, animalKind, res.entryId);
        controllerRef.current = ctrl;
        const clips = ctrl.getAvailableClipNames();
        onClipsRef.current?.(clips);
        if (clipName) {
          ctrl.playClipByName(clipName);
        } else {
          ctrl.setState(animState, true);
        }
        frameObject(res.root);
        setLoading(false);
      });
    } else if (mode === 'NATURE' && natureId) {
      const entry = getNatureAssetEntry(natureId);
      glbAssetManager.requestNatureVariant(natureId, variantIndex).then((proto) => {
        if (cancelled) return;
        clearHolder();
        const instance = glbAssetManager.instantiateNatureVariant(natureId, variantIndex, 1);
        if (!proto || !instance) {
          setFallbackLabel(entry.name);
          setLoading(false);
          return;
        }
        holder.add(instance);
        frameObject(instance);
        setLoading(false);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [mode, animalKind, natureId, variantIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Update active clip / anim state without recreating WebGL scene
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl || mode !== 'ANIMAL') return;
    if (clipName) {
      ctrl.playClipByName(clipName);
    } else {
      ctrl.setState(animState);
    }
  }, [mode, clipName, animState]);

  const adjustZoom = (delta: number) => {
    zoomRef.current = Math.max(0.55, Math.min(2.3, zoomRef.current + delta));
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[#D9AD5B]/60 bg-[#0F1820] touch-none select-none cursor-grab active:cursor-grabbing ${props.className ?? ''}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { active: true, lastX: e.clientX };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        yawRadRef.current += dx * 0.014;
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
      onWheel={(e) => {
        e.stopPropagation();
        adjustZoom(e.deltaY > 0 ? -0.12 : 0.12);
      }}
    >
      <div ref={containerRef} className="w-full h-full" />

      {loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0F1820]/70 text-xs text-[#D9AD5B] font-medium">
          Memuat model 3D GLB...
        </div>
      )}

      {fallbackLabel && !loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-[#AAB8C2]">
          {fallbackLabel}
        </div>
      )}

      <div className="absolute bottom-2 right-2 flex items-center gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            adjustZoom(0.2);
          }}
          title="Perbesar"
          className="w-7 h-7 rounded-lg bg-[#141D24]/90 border border-[#3B4D5C] hover:border-[#D9AD5B] flex items-center justify-center text-[#F2ECE0] cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            adjustZoom(-0.2);
          }}
          title="Perkecil"
          className="w-7 h-7 rounded-lg bg-[#141D24]/90 border border-[#3B4D5C] hover:border-[#D9AD5B] flex items-center justify-center text-[#F2ECE0] cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="pointer-events-none absolute top-2 left-2 rounded-md bg-[#141D24]/85 px-2 py-0.5 text-[10px] text-[#AAB8C2] border border-[#3B4D5C]/60">
        Seret untuk putar • Gulir untuk zoom
      </div>
    </div>
  );
};

export const WorldBiomePreviewViewport: React.FC<{
  preset: EnvironmentPreset;
  className?: string;
}> = ({ preset, className = '' }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dioramaRef = useRef<THREE.Group | null>(null);
  const controllersRef = useRef<AnimalAnimationController[]>([]);
  const yawRef = useRef(0.45);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const bundle = createSafeWebGLBundle(el);
    if (!bundle) {
      setLoading(false);
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e1821);
    scene.environment = bundle.envTexture;
    scene.environmentIntensity = 0.55;

    const w = Math.max(1, el.clientWidth);
    const h = Math.max(1, el.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.2, 80);
    camera.position.set(0, 5.2, 10.6);
    camera.lookAt(0, 1.35, 0);

    const hemi = new THREE.HemisphereLight(0xd0ebff, 0x2d4332, 0.95);
    const sun = new THREE.DirectionalLight(0xfff1d2, 1.55);
    sun.position.set(6, 9, 5);
    scene.add(hemi, sun);

    const diorama = new THREE.Group();
    scene.add(diorama);
    dioramaRef.current = diorama;

    el.appendChild(bundle.renderer.domElement);

    const ro = new ResizeObserver(() => {
      const cw = Math.max(1, el.clientWidth);
      const ch = Math.max(1, el.clientHeight);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      bundle.renderer.setSize(cw, ch, false);
    });
    ro.observe(el);

    let disposed = false;
    let contextLost = false;
    let rafId = 0;
    let timerId: number | null = null;
    let lastMs = performance.now();

    const canvas = bundle.renderer.domElement;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;

      if (!contextLost) {
        if (!dragRef.current.active) {
          yawRef.current += dt * 0.26;
        }
        diorama.rotation.y = yawRef.current;
        for (const ctrl of controllersRef.current) {
          ctrl.update(dt);
        }

        bundle.renderer.render(scene, camera);
      }

      if (bundle.isSoftwareGl) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(tick);
        }, 16);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      for (const c of controllersRef.current) c.dispose();
      controllersRef.current = [];
      diorama.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.userData.localDioramaGeo) {
            m.geometry.dispose();
            if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
            else m.material.dispose();
          }
        }
      });
      bundle.dispose();
      if (canvas.parentElement === el) {
        el.removeChild(canvas);
      }
      dioramaRef.current = null;
    };
  }, []);

  useEffect(() => {
    const diorama = dioramaRef.current;
    if (!diorama) return;

    let cancelled = false;
    setLoading(true);

    // Clear previous local diorama content cleanly
    for (const c of controllersRef.current) c.dispose();
    controllersRef.current = [];
    while (diorama.children.length > 0) {
      const child = diorama.children[0];
      diorama.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.userData.localDioramaGeo) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
    }

    const groundColor =
      preset === EnvironmentPreset.ALPINE_FRONTIER
        ? 0x5c735b
        : preset === EnvironmentPreset.RIVER_ARCHIPELAGO
          ? 0x55945b
          : 0x589f54;

    const discGeo = new THREE.CylinderGeometry(4.4, 4.1, 0.45, 32);
    const discMat = new THREE.MeshStandardMaterial({
      color: groundColor,
      roughness: 0.9,
      metalness: 0.04,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = -0.225;
    disc.userData.localDioramaGeo = true;
    diorama.add(disc);

    if (preset === EnvironmentPreset.RIVER_ARCHIPELAGO) {
      const waterGeo = new THREE.CylinderGeometry(4.85, 4.85, 0.2, 32);
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x26758f,
        roughness: 0.25,
        metalness: 0.15,
        transparent: true,
        opacity: 0.85,
      });
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.position.y = -0.35;
      water.userData.localDioramaGeo = true;
      diorama.add(water);
    }

    const spec = getEnvironmentPreviewSpec(preset);
    const natureOffsets: Array<[number, number, number, number]> = [
      [-1.7, -1.6, 0.72, 0.4],
      [1.8, -1.3, 0.68, 1.9],
      [-2.3, 0.9, 0.85, 1.2],
      [2.1, 1.3, 0.95, 2.7],
    ];
    const animalOffsets: Array<[number, number, number, AnimalAnimState]> = [
      [-0.4, 1.25, 0.35, 'EAT'],
      [1.1, 0.4, -0.75, 'IDLE'],
    ];

    (async () => {
      const naturePromises = spec.natureIds.map((nid, idx) =>
        glbAssetManager.requestNatureVariant(nid, idx % 3).then((proto) => ({ nid, idx, proto }))
      );
      const animalPromises = spec.animalKinds.slice(0, 2).map((kind, idx) =>
        glbAssetManager.requestAnimalGlb(kind).then((res) => ({ kind, idx, res }))
      );

      const [natures, animals] = await Promise.all([
        Promise.all(naturePromises),
        Promise.all(animalPromises),
      ]);
      if (cancelled) return;

      for (const { nid, idx, proto } of natures) {
        if (!proto) continue;
        const [x, z, sc, rot] = natureOffsets[idx % natureOffsets.length];
        const meshGroup = glbAssetManager.instantiateNatureVariant(nid, idx % 3, sc);
        if (meshGroup) {
          meshGroup.position.set(x, 0, z);
          meshGroup.rotation.y = rot;
          diorama.add(meshGroup);
        }
      }

      for (const { kind, idx, res } of animals) {
        if (!res) continue;
        const [x, z, rot, st] = animalOffsets[idx % animalOffsets.length];
        res.root.position.set(x, 0, z);
        res.root.rotation.y = rot;
        diorama.add(res.root);
        const ctrl = new AnimalAnimationController(res.modelRoot, res.clips, kind, res.entryId);
        ctrl.setState(st, true);
        controllersRef.current.push(ctrl);
      }

      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [preset]);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-[#D9AD5B]/60 bg-[#0E1821] touch-none select-none cursor-grab active:cursor-grabbing ${className}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { active: true, lastX: e.clientX };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        yawRef.current += dx * 0.012;
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
    >
      <div ref={containerRef} className="w-full h-full" />
      {loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0E1821]/75 text-[11px] text-[#D9AD5B]">
          Memuat Bioma 3D...
        </div>
      )}
    </div>
  );
};
