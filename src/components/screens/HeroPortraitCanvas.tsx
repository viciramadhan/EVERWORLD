import React, { useEffect, useRef } from 'react';
import {
  EnvironmentPreset,
  HeroGender,
  HeroHairStyle,
  HeroProfile,
  WorldConfig,
  WorldType,
} from '../../model/blueprintModels';
import { hexToCss } from '../../model/worldModels';

export const HeroPortraitCanvas: React.FC<{
  profile: HeroProfile;
  className?: string;
}> = ({ profile, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = '#121C22';
    ctx.fillRect(0, 0, w, h);

    const skin = hexToCss(profile.skinToneHex);
    const hair = hexToCss(profile.hairColorHex);
    const cloak = hexToCss(profile.cloakColorHex);
    const eye = hexToCss(profile.eyeColorHex);

    // Cloak
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(w * 0.12, h);
    ctx.lineTo(w * 0.22, h * 0.62);
    ctx.lineTo(w * 0.78, h * 0.62);
    ctx.lineTo(w * 0.88, h);
    ctx.closePath();
    ctx.fill();

    // Gold trim
    ctx.strokeStyle = '#D9AD5B';
    ctx.lineWidth = Math.max(2, w * 0.04);
    ctx.beginPath();
    ctx.moveTo(w * 0.26, h * 0.64);
    ctx.lineTo(w * 0.74, h * 0.64);
    ctx.stroke();

    // Neck
    ctx.fillStyle = skin;
    ctx.fillRect(w * 0.42, h * 0.48, w * 0.16, h * 0.16);

    // Head
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.38, w * 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Hair
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.29, w * 0.21, 0, Math.PI * 2);
    ctx.fill();

    if (profile.hairStyle === HeroHairStyle.LONG_FLOW || profile.gender !== HeroGender.MALE) {
      ctx.fillRect(w * 0.28, h * 0.32, w * 0.09, h * 0.25);
      ctx.fillRect(w * 0.63, h * 0.32, w * 0.09, h * 0.25);
    }

    // Eyes
    ctx.fillStyle = eye;
    ctx.beginPath();
    ctx.arc(w * 0.43, h * 0.38, w * 0.028, 0, Math.PI * 2);
    ctx.arc(w * 0.57, h * 0.38, w * 0.028, 0, Math.PI * 2);
    ctx.fill();
  }, [profile]);

  return (
    <canvas
      ref={canvasRef}
      width={96}
      height={96}
      className={`rounded-xl border border-[#D9AD5B] bg-[#121C22] ${className}`}
    />
  );
};

export const RotatingPlanetPreview: React.FC<{
  config: WorldConfig;
  className?: string;
}> = ({ config, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const spin = ((now - start) % 9000) / 9000;
      const cfg = configRef.current;
      const w = canvas.width;
      const h = canvas.height;
      const r = Math.min(w, h) * 0.42;
      const cx = w * 0.5;
      const cy = h * 0.5;

      ctx.clearRect(0, 0, w, h);

      const ocean =
        cfg.worldType === WorldType.FANTASY
          ? '#1A4E73'
          : cfg.worldType === WorldType.REALISTIC
            ? '#1B4965'
            : cfg.worldType === WorldType.HYBRID
              ? '#18445E'
              : '#1A5268';

      const land =
        cfg.environmentPreset === EnvironmentPreset.ALPINE_FRONTIER
          ? '#6B8E6E'
          : cfg.environmentPreset === EnvironmentPreset.RIVER_ARCHIPELAGO
            ? '#499167'
            : '#56A868';

      // Glow aura
      ctx.fillStyle = 'rgba(79, 209, 197, 0.2)';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.14, 0, Math.PI * 2);
      ctx.fill();

      // Ocean
      ctx.fillStyle = ocean;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Rotating continents
      ctx.fillStyle = land;
      for (let i = 0; i <= 4; i++) {
        const phase = (spin + i * 0.21) % 1;
        const xOff = Math.sin(phase * Math.PI * 2) * r * 0.52;
        const yOff = (i - 2) * r * 0.28;
        const blobR = r * (0.24 + (i % 2) * 0.12);
        if (xOff * xOff + yOff * yOff < r * r * 0.65) {
          ctx.beginPath();
          ctx.arc(cx + xOff, cy + yOff, blobR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Magic ring
      if (cfg.worldType !== WorldType.REALISTIC) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Specular highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.beginPath();
      ctx.arc(cx - r * 0.35, cy - r * 0.35, r * 0.34, 0, Math.PI * 2);
      ctx.fill();

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return <canvas ref={canvasRef} width={184} height={184} className={className} />;
};
