import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export function detectSoftwareGl(canvas?: HTMLCanvasElement): boolean {
  try {
    const testCanvas = canvas ?? document.createElement('canvas');
    const gl =
      testCanvas.getContext('webgl2') ||
      testCanvas.getContext('webgl') ||
      (testCanvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(renderer)) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

export function computeEffectivePixelRatio(
  isSoftwareGl: boolean,
  presetCap = 1.5
): number {
  if (isSoftwareGl) return 1;
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroidOrMobile = /Android|Mobile|wv\)/i.test(ua);
  const platformCap = isAndroidOrMobile ? Math.min(presetCap, 1.5) : presetCap;
  return Math.max(0.75, Math.min(rawDpr, platformCap));
}

export interface SafeRendererBundle {
  renderer: THREE.WebGLRenderer;
  pmrem: THREE.PMREMGenerator;
  envTexture: THREE.Texture;
  isSoftwareGl: boolean;
  isAndroidOrMobile: boolean;
  dispose: () => void;
}

export function createSafeWebGLBundle(
  container: HTMLElement,
  opts?: { alpha?: boolean; pixelRatioCap?: number; enableShadows?: boolean }
): SafeRendererBundle | null {
  const isSoftwareGl = detectSoftwareGl();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroidOrMobile = /Android|Mobile|wv\)/i.test(ua);
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: Boolean(opts?.alpha),
      powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
    });
  } catch {
    return null;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = !isSoftwareGl && (opts?.enableShadows ?? true);
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.setPixelRatio(computeEffectivePixelRatio(isSoftwareGl, opts?.pixelRatioCap ?? 1.5));
  renderer.setSize(
    Math.max(1, container.clientWidth),
    Math.max(1, container.clientHeight),
    false
  );
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';

  // Enforce hardware back-face culling at the WebGL/OpenGL ES state level
  const gl = renderer.getContext();
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envRT = pmrem.fromScene(envScene, 0.04);
  envScene.dispose();

  return {
    renderer,
    pmrem,
    envTexture: envRT.texture,
    isSoftwareGl,
    isAndroidOrMobile,
    dispose: () => {
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
