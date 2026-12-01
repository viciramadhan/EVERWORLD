import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  GlbCharacterInstance,
  characterAssetManager,
  selectCharacterVariantForHero,
} from '../../gl/characterAssetManager';
import { glbAssetManager } from '../../gl/glbAssetManager';
import { createHumanoidRig, updateHumanoidRig } from '../../gl/humanoidBuilder';
import { createSafeWebGLBundle } from '../../gl/webglUtils';
import { HERO_PROFESSION_META, HeroProfile } from '../../model/blueprintModels';
import { NpcAccessory, PlayerAnimState, ResourceItem } from '../../model/worldModels';

interface HeroPreviewViewportProps {
  profile: HeroProfile;
  equippedTool?: ResourceItem | null;
  className?: string;
}

export const HeroPreviewViewport: React.FC<HeroPreviewViewportProps> = ({
  profile,
  equippedTool = null,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const toolRef = useRef(equippedTool);
  toolRef.current = equippedTool;
  const yawDegRef = useRef(18);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const bundle = createSafeWebGLBundle(el);
    if (!bundle) {
      setFallback(true);
      return;
    }

    characterAssetManager.preloadCoreCharacters();
    void glbAssetManager.preloadWorldEssentials();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f171e);
    scene.environment = bundle.envTexture;
    scene.environmentIntensity = 0.5;

    const w = Math.max(1, el.clientWidth);
    const h = Math.max(1, el.clientHeight);
    const camera = new THREE.PerspectiveCamera(38, w / h, 0.25, 40);
    camera.position.set(0, 1.38, 3.55);
    camera.lookAt(0, 0.96, 0);

    const hemi = new THREE.HemisphereLight(0xbbe0ff, 0x26323a, 0.9);
    const keyLight = new THREE.DirectionalLight(0xfff5e0, 1.5);
    keyLight.position.set(2.4, 3.2, 2.4);
    const rimLight = new THREE.PointLight(0x6bb8f2, 1.8, 8);
    rimLight.position.set(-1.6, 1.6, -1.4);
    scene.add(hemi, keyLight, rimLight);

    const pedestalGeo = new THREE.CylinderGeometry(0.84, 0.9, 0.28, 8);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x525c66,
      roughness: 0.72,
      metalness: 0.2,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.14;
    scene.add(pedestal);

    const rig = createHumanoidRig();
    scene.add(rig.root);

    let glbHero: GlbCharacterInstance | null = null;
    let glbHeroSig = '';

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
    let rafId = 0;
    let timerId: number | null = null;
    let animTime = 0;
    let lastMs = performance.now();

    const loop = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;
      animTime += dt;

      const cur = profileRef.current;
      const profTool = toolRef.current ?? HERO_PROFESSION_META[cur.profession].starterTool;
      pedestal.rotation.y = (yawDegRef.current * Math.PI) / 180;

      const heroSpec = selectCharacterVariantForHero(cur, profTool);
      const desiredSig = characterAssetManager.getReadinessSignature(heroSpec);
      if (characterAssetManager.isCharacterReady(heroSpec) && (!glbHero || glbHeroSig !== desiredSig)) {
        const nextHero = characterAssetManager.instantiateCharacterSync(heroSpec, 'IDLE', 0);
        if (nextHero) {
          if (glbHero) {
            scene.remove(glbHero.root);
            glbHero.dispose();
          }
          glbHero = nextHero;
          glbHeroSig = desiredSig;
          scene.add(nextHero.root);
        }
      }

      if (glbHero) {
        rig.root.visible = false;
        glbHero.root.visible = true;
        glbHero.setSelectionVisible(false);
        glbHero.setShadowsEnabled(false, true);
        glbHero.setTransform(0, 0, 0, 0, yawDegRef.current);
        glbHero.setAnimState('IDLE', 1.0);
        glbHero.updateAnimation(dt);
      } else {
        rig.root.visible = true;
        updateHumanoidRig(
          rig,
          {
            skinHex: cur.skinToneHex,
            tunicHex: cur.cloakColorHex,
            accentHex: 0xd9ad5b,
            hairHex: cur.hairColorHex,
            eyeHex: cur.eyeColorHex,
            bodyBuild: cur.bodyBuild,
            gender: cur.gender,
            attireStyle: cur.attireStyle,
            hairStyle: cur.hairStyle,
            facePreset: cur.facePreset,
            accessory: NpcAccessory.NONE,
            heldTool: profTool,
            isHero: true,
            isNight: false,
            showSelectionRing: false,
            enableShadows: true,
          },
          PlayerAnimState.IDLE,
          animTime,
          0,
          0,
          0,
          0,
          yawDegRef.current
        );
      }

      bundle.renderer.render(scene, camera);

      if (bundle.isSoftwareGl) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(loop);
        }, 16);
      } else {
        rafId = requestAnimationFrame(loop);
      }
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
      ro.disconnect();
      if (glbHero) {
        scene.remove(glbHero.root);
        glbHero.dispose();
        glbHero = null;
      }
      pedestalGeo.dispose();
      pedestalMat.dispose();
      scene.traverse((obj) => {
        if (obj.userData.sharedGlbResource) return;
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material?.dispose();
        }
      });
      bundle.dispose();
      if (bundle.renderer.domElement.parentElement === el) {
        el.removeChild(bundle.renderer.domElement);
      }
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { active: true, lastX: e.clientX };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    dragRef.current.lastX = e.clientX;
    yawDegRef.current = (yawDegRef.current + dx * 0.75) % 360;
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[#D9AD5B]/65 bg-[#0F171E] touch-none cursor-grab active:cursor-grabbing ${className}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div ref={containerRef} className="w-full h-full" />
      {fallback && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-[#AAB8C2]">
          {profile.name}
        </div>
      )}
    </div>
  );
};
