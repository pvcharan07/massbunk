import React, { useEffect, useRef } from 'react';

export type BgThemeId =
  | 'marble'
  | 'ocean'
  | 'forest'
  | 'sunset'
  | 'aurora'
  | 'lavender'
  | 'indigo'
  | 'rose';

export interface SavedWallpaper {
  id: string;
  name: string;
  value: string;
  createdAt: string;
}

interface MarbleWaterBgProps {
  theme: 'dark' | 'light';
  bgTheme?: BgThemeId;
  customWallpaper?: string | null;
}

interface ThemePalette {
  darkBg: [string, string, string];
  lightBg: [string, string, string];
  darkPools: Array<{ c0: string; c1: string }>;
  lightPools: Array<{ c0: string; c1: string }>;
  darkWaves: Array<{ fill: string; vein: string }>;
  lightWaves: Array<{ fill: string; vein: string }>;
}

const PALETTES: Record<BgThemeId, ThemePalette> = {
  marble: {
    darkBg: ['#04060c', '#0b1020', '#060912'],
    lightBg: ['#fcf9f4', '#f3e7d7', '#e5d1b7'],
    darkPools: [
      { c0: 'rgba(250, 204, 21, 0.22)', c1: 'rgba(250, 204, 21, 0)' },
      { c0: 'rgba(217, 119, 6, 0.18)', c1: 'rgba(217, 119, 6, 0)' },
    ],
    lightPools: [
      { c0: 'rgba(180, 120, 68, 0.25)', c1: 'rgba(180, 120, 68, 0)' },
      { c0: 'rgba(120, 74, 42, 0.19)', c1: 'rgba(120, 74, 42, 0)' },
    ],
    darkWaves: [
      { fill: 'rgba(250, 204, 21, 0.085)', vein: 'rgba(254, 240, 138, 0.44)' },
      { fill: 'rgba(245, 158, 11, 0.095)', vein: 'rgba(251, 191, 36, 0.35)' },
      { fill: 'rgba(255, 255, 255, 0.05)', vein: 'rgba(255, 250, 220, 0.46)' },
      { fill: 'rgba(217, 119, 6, 0.105)', vein: 'rgba(253, 224, 71, 0.32)' },
      { fill: 'rgba(250, 204, 21, 0.085)', vein: 'rgba(254, 240, 138, 0.38)' },
    ],
    lightWaves: [
      { fill: 'rgba(139, 94, 60, 0.12)', vein: 'rgba(255, 255, 255, 0.85)' },
      { fill: 'rgba(180, 120, 68, 0.14)', vein: 'rgba(217, 119, 6, 0.4)' },
      { fill: 'rgba(92, 58, 33, 0.1)', vein: 'rgba(255, 250, 240, 0.92)' },
      { fill: 'rgba(168, 115, 72, 0.15)', vein: 'rgba(146, 64, 14, 0.32)' },
      { fill: 'rgba(120, 74, 42, 0.13)', vein: 'rgba(255, 255, 255, 0.78)' },
    ],
  },
  ocean: {
    darkBg: ['#030b17', '#071d38', '#040e1f'],
    lightBg: ['#f0f9ff', '#dff1fe', '#c7e6fc'],
    darkPools: [
      { c0: 'rgba(56, 189, 248, 0.24)', c1: 'rgba(56, 189, 248, 0)' },
      { c0: 'rgba(20, 184, 166, 0.2)', c1: 'rgba(20, 184, 166, 0)' },
    ],
    lightPools: [
      { c0: 'rgba(14, 165, 233, 0.22)', c1: 'rgba(14, 165, 233, 0)' },
      { c0: 'rgba(6, 182, 212, 0.18)', c1: 'rgba(6, 182, 212, 0)' },
    ],
    darkWaves: [
      { fill: 'rgba(56, 189, 248, 0.1)', vein: 'rgba(186, 230, 253, 0.46)' },
      { fill: 'rgba(14, 165, 233, 0.11)', vein: 'rgba(125, 211, 252, 0.36)' },
      { fill: 'rgba(45, 212, 191, 0.08)', vein: 'rgba(224, 242, 254, 0.48)' },
      { fill: 'rgba(2, 132, 199, 0.12)', vein: 'rgba(56, 189, 248, 0.34)' },
      { fill: 'rgba(56, 189, 248, 0.1)', vein: 'rgba(186, 230, 253, 0.4)' },
    ],
    lightWaves: [
      { fill: 'rgba(14, 165, 233, 0.12)', vein: 'rgba(255, 255, 255, 0.9)' },
      { fill: 'rgba(2, 132, 199, 0.14)', vein: 'rgba(56, 189, 248, 0.5)' },
      { fill: 'rgba(6, 182, 212, 0.11)', vein: 'rgba(255, 255, 255, 0.92)' },
      { fill: 'rgba(3, 105, 161, 0.14)', vein: 'rgba(14, 165, 233, 0.42)' },
      { fill: 'rgba(14, 165, 233, 0.12)', vein: 'rgba(255, 255, 255, 0.85)' },
    ],
  },
  forest: {
    darkBg: ['#030e0a', '#072219', '#04120d'],
    lightBg: ['#f1fbf6', '#ddf5e8', '#c6ebd8'],
    darkPools: [
      { c0: 'rgba(52, 211, 153, 0.22)', c1: 'rgba(52, 211, 153, 0)' },
      { c0: 'rgba(16, 185, 129, 0.18)', c1: 'rgba(16, 185, 129, 0)' },
    ],
    lightPools: [
      { c0: 'rgba(16, 185, 129, 0.2)', c1: 'rgba(16, 185, 129, 0)' },
      { c0: 'rgba(5, 150, 105, 0.16)', c1: 'rgba(5, 150, 105, 0)' },
    ],
    darkWaves: [
      { fill: 'rgba(52, 211, 153, 0.09)', vein: 'rgba(167, 243, 208, 0.46)' },
      { fill: 'rgba(16, 185, 129, 0.1)', vein: 'rgba(110, 231, 183, 0.36)' },
      { fill: 'rgba(255, 255, 255, 0.05)', vein: 'rgba(209, 250, 229, 0.45)' },
      { fill: 'rgba(5, 150, 105, 0.12)', vein: 'rgba(52, 211, 153, 0.35)' },
      { fill: 'rgba(16, 185, 129, 0.09)', vein: 'rgba(167, 243, 208, 0.4)' },
    ],
    lightWaves: [
      { fill: 'rgba(16, 185, 129, 0.12)', vein: 'rgba(255, 255, 255, 0.9)' },
      { fill: 'rgba(5, 150, 105, 0.14)', vein: 'rgba(52, 211, 153, 0.5)' },
      { fill: 'rgba(4, 120, 87, 0.1)', vein: 'rgba(255, 255, 255, 0.92)' },
      { fill: 'rgba(16, 185, 129, 0.15)', vein: 'rgba(5, 150, 105, 0.4)' },
      { fill: 'rgba(5, 150, 105, 0.12)', vein: 'rgba(255, 255, 255, 0.85)' },
    ],
  },
  sunset: {
    darkBg: ['#11060c', '#260d1c', '#130712'],
    lightBg: ['#fff5f5', '#fde6e9', '#fad0d8'],
    darkPools: [
      { c0: 'rgba(251, 113, 133, 0.22)', c1: 'rgba(251, 113, 133, 0)' },
      { c0: 'rgba(245, 158, 11, 0.2)', c1: 'rgba(245, 158, 11, 0)' },
    ],
    lightPools: [
      { c0: 'rgba(244, 63, 94, 0.18)', c1: 'rgba(244, 63, 94, 0)' },
      { c0: 'rgba(245, 158, 11, 0.16)', c1: 'rgba(245, 158, 11, 0)' },
    ],
    darkWaves: [
      { fill: 'rgba(251, 113, 133, 0.1)', vein: 'rgba(254, 205, 211, 0.46)' },
      { fill: 'rgba(245, 158, 11, 0.1)', vein: 'rgba(253, 230, 138, 0.36)' },
      { fill: 'rgba(255, 255, 255, 0.05)', vein: 'rgba(255, 228, 230, 0.45)' },
      { fill: 'rgba(225, 29, 72, 0.11)', vein: 'rgba(251, 113, 133, 0.34)' },
      { fill: 'rgba(245, 158, 11, 0.09)', vein: 'rgba(254, 205, 211, 0.4)' },
    ],
    lightWaves: [
      { fill: 'rgba(244, 63, 94, 0.11)', vein: 'rgba(255, 255, 255, 0.9)' },
      { fill: 'rgba(245, 158, 11, 0.13)', vein: 'rgba(251, 113, 133, 0.45)' },
      { fill: 'rgba(225, 29, 72, 0.09)', vein: 'rgba(255, 255, 255, 0.92)' },
      { fill: 'rgba(245, 158, 11, 0.14)', vein: 'rgba(225, 29, 72, 0.35)' },
      { fill: 'rgba(244, 63, 94, 0.11)', vein: 'rgba(255, 255, 255, 0.85)' },
    ],
  },
  aurora: {
    darkBg: ['#040914', '#0d1b36', '#160d2d'],
    lightBg: ['#effcf9', '#daf5f2', '#e8e5fb'],
    darkPools: [
      { c0: 'rgba(45, 212, 191, 0.22)', c1: 'rgba(45, 212, 191, 0)' },
      { c0: 'rgba(168, 85, 247, 0.2)', c1: 'rgba(168, 85, 247, 0)' },
    ],
    lightPools: [
      { c0: 'rgba(20, 184, 166, 0.18)', c1: 'rgba(20, 184, 166, 0)' },
      { c0: 'rgba(139, 92, 246, 0.16)', c1: 'rgba(139, 92, 246, 0)' },
    ],
    darkWaves: [
      { fill: 'rgba(45, 212, 191, 0.095)', vein: 'rgba(153, 246, 228, 0.46)' },
      { fill: 'rgba(168, 85, 247, 0.095)', vein: 'rgba(216, 180, 254, 0.4)' },
      { fill: 'rgba(56, 189, 248, 0.075)', vein: 'rgba(224, 242, 254, 0.46)' },
      { fill: 'rgba(139, 92, 246, 0.1)', vein: 'rgba(196, 181, 253, 0.36)' },
      { fill: 'rgba(20, 184, 166, 0.09)', vein: 'rgba(153, 246, 228, 0.4)' },
    ],
    lightWaves: [
      { fill: 'rgba(20, 184, 166, 0.11)', vein: 'rgba(255, 255, 255, 0.9)' },
      { fill: 'rgba(139, 92, 246, 0.11)', vein: 'rgba(167, 139, 250, 0.42)' },
      { fill: 'rgba(14, 165, 233, 0.1)', vein: 'rgba(255, 255, 255, 0.92)' },
      { fill: 'rgba(124, 58, 237, 0.11)', vein: 'rgba(45, 212, 191, 0.4)' },
      { fill: 'rgba(20, 184, 166, 0.11)', vein: 'rgba(255, 255, 255, 0.86)' },
    ],
  },
  lavender: {
    darkBg: ['#0d0718', '#1e1035', '#110922'],
    lightBg: ['#f9f5ff', '#efe6fe', '#e2d2fc'],
    darkPools: [
      { c0: 'rgba(192, 132, 252, 0.22)', c1: 'rgba(192, 132, 252, 0)' },
      { c0: 'rgba(129, 140, 248, 0.18)', c1: 'rgba(129, 140, 248, 0)' },
    ],
    lightPools: [
      { c0: 'rgba(168, 85, 247, 0.18)', c1: 'rgba(168, 85, 247, 0)' },
      { c0: 'rgba(99, 102, 241, 0.15)', c1: 'rgba(99, 102, 241, 0)' },
    ],
    darkWaves: [
      { fill: 'rgba(192, 132, 252, 0.095)', vein: 'rgba(233, 213, 255, 0.48)' },
      { fill: 'rgba(129, 140, 248, 0.095)', vein: 'rgba(199, 210, 254, 0.38)' },
      { fill: 'rgba(255, 255, 255, 0.05)', vein: 'rgba(243, 232, 255, 0.48)' },
      { fill: 'rgba(168, 85, 247, 0.1)', vein: 'rgba(216, 180, 254, 0.36)' },
      { fill: 'rgba(192, 132, 252, 0.09)', vein: 'rgba(233, 213, 255, 0.42)' },
    ],
    lightWaves: [
      { fill: 'rgba(168, 85, 247, 0.11)', vein: 'rgba(255, 255, 255, 0.9)' },
      { fill: 'rgba(99, 102, 241, 0.12)', vein: 'rgba(192, 132, 252, 0.45)' },
      { fill: 'rgba(124, 58, 237, 0.09)', vein: 'rgba(255, 255, 255, 0.92)' },
      { fill: 'rgba(168, 85, 247, 0.13)', vein: 'rgba(129, 140, 248, 0.38)' },
      { fill: 'rgba(147, 51, 234, 0.11)', vein: 'rgba(255, 255, 255, 0.85)' },
    ],
  },
  indigo: {
    darkBg: ['#050816', '#10183c', '#070b22'],
    lightBg: ['#eef2ff', '#dfe7fd', '#ccd8fc'],
    darkPools: [
      { c0: 'rgba(99, 102, 241, 0.24)', c1: 'rgba(99, 102, 241, 0)' },
      { c0: 'rgba(56, 189, 248, 0.18)', c1: 'rgba(56, 189, 248, 0)' },
    ],
    lightPools: [
      { c0: 'rgba(79, 70, 229, 0.18)', c1: 'rgba(79, 70, 229, 0)' },
      { c0: 'rgba(14, 165, 233, 0.15)', c1: 'rgba(14, 165, 233, 0)' },
    ],
    darkWaves: [
      { fill: 'rgba(99, 102, 241, 0.1)', vein: 'rgba(199, 210, 254, 0.48)' },
      { fill: 'rgba(56, 189, 248, 0.09)', vein: 'rgba(165, 180, 252, 0.38)' },
      { fill: 'rgba(255, 255, 255, 0.045)', vein: 'rgba(224, 231, 255, 0.46)' },
      { fill: 'rgba(79, 70, 229, 0.11)', vein: 'rgba(129, 140, 248, 0.36)' },
      { fill: 'rgba(99, 102, 241, 0.095)', vein: 'rgba(199, 210, 254, 0.42)' },
    ],
    lightWaves: [
      { fill: 'rgba(79, 70, 229, 0.11)', vein: 'rgba(255, 255, 255, 0.9)' },
      { fill: 'rgba(59, 130, 246, 0.12)', vein: 'rgba(129, 140, 248, 0.45)' },
      { fill: 'rgba(67, 56, 202, 0.09)', vein: 'rgba(255, 255, 255, 0.92)' },
      { fill: 'rgba(14, 165, 233, 0.12)', vein: 'rgba(99, 102, 241, 0.38)' },
      { fill: 'rgba(79, 70, 229, 0.1)', vein: 'rgba(255, 255, 255, 0.85)' },
    ],
  },
  rose: {
    darkBg: ['#14060d', '#2b0d1f', '#170712'],
    lightBg: ['#fff1f6', '#fde0eb', '#fbc8dc'],
    darkPools: [
      { c0: 'rgba(244, 114, 182, 0.22)', c1: 'rgba(244, 114, 182, 0)' },
      { c0: 'rgba(251, 113, 133, 0.18)', c1: 'rgba(251, 113, 133, 0)' },
    ],
    lightPools: [
      { c0: 'rgba(236, 72, 153, 0.18)', c1: 'rgba(236, 72, 153, 0)' },
      { c0: 'rgba(244, 63, 94, 0.14)', c1: 'rgba(244, 63, 94, 0)' },
    ],
    darkWaves: [
      { fill: 'rgba(244, 114, 182, 0.095)', vein: 'rgba(251, 207, 232, 0.48)' },
      { fill: 'rgba(251, 113, 133, 0.095)', vein: 'rgba(254, 205, 211, 0.38)' },
      { fill: 'rgba(255, 255, 255, 0.045)', vein: 'rgba(252, 231, 243, 0.46)' },
      { fill: 'rgba(219, 39, 119, 0.105)', vein: 'rgba(244, 114, 182, 0.36)' },
      { fill: 'rgba(244, 114, 182, 0.09)', vein: 'rgba(251, 207, 232, 0.42)' },
    ],
    lightWaves: [
      { fill: 'rgba(236, 72, 153, 0.11)', vein: 'rgba(255, 255, 255, 0.9)' },
      { fill: 'rgba(244, 63, 94, 0.11)', vein: 'rgba(244, 114, 182, 0.45)' },
      { fill: 'rgba(190, 24, 93, 0.085)', vein: 'rgba(255, 255, 255, 0.92)' },
      { fill: 'rgba(236, 72, 153, 0.13)', vein: 'rgba(251, 113, 133, 0.38)' },
      { fill: 'rgba(219, 39, 119, 0.1)', vein: 'rgba(255, 255, 255, 0.85)' },
    ],
  },
};

const WAVE_GEOMETRY = [
  { yFrac: 0.2, amp: 20, freq: 0.0082, speed: 1.05, veinW: 1.2 },
  { yFrac: 0.36, amp: 25, freq: 0.0066, speed: -0.9, veinW: 1.05 },
  { yFrac: 0.53, amp: 22, freq: 0.009, speed: 1.25, veinW: 1.25 },
  { yFrac: 0.7, amp: 26, freq: 0.006, speed: -1.1, veinW: 1.0 },
  { yFrac: 0.86, amp: 19, freq: 0.0098, speed: 1.0, veinW: 1.1 },
];

export const MarbleWaterBg: React.FC<MarbleWaterBgProps> = ({
  theme,
  bgTheme = 'marble',
  customWallpaper,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (customWallpaper) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const bgCanvas = document.createElement('canvas');
    const bgCtx = bgCanvas.getContext('2d', { alpha: false });

    let width = 0;
    let height = 0;
    let prevWinW = 0;
    let prevWinH = 0;
    let rafId = 0;
    let t = 0;
    let lastTime = 0;
    const isLight = theme === 'light';
    const palette = PALETTES[bgTheme] ?? PALETTES.marble;

    const buildStaticBackdrop = () => {
      if (!bgCtx || width === 0 || height === 0) return;
      bgCanvas.width = width;
      bgCanvas.height = height;

      const stops = isLight ? palette.lightBg : palette.darkBg;
      const bgGrad = bgCtx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, stops[0]);
      bgGrad.addColorStop(0.5, stops[1]);
      bgGrad.addColorStop(1, stops[2]);
      bgCtx.fillStyle = bgGrad;
      bgCtx.fillRect(0, 0, width, height);

      const maxDim = Math.max(width, height);
      const poolColors = isLight ? palette.lightPools : palette.darkPools;
      const coords = [
        { x: width * 0.24, y: height * 0.24, r: maxDim * 0.65 },
        { x: width * 0.78, y: height * 0.76, r: maxDim * 0.65 },
      ];

      poolColors.forEach((p, idx) => {
        const c = coords[idx];
        const g = bgCtx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
        g.addColorStop(0, p.c0);
        g.addColorStop(1, p.c1);
        bgCtx.fillStyle = g;
        bgCtx.fillRect(0, 0, width, height);
      });
    };

    const waveColors = isLight ? palette.lightWaves : palette.darkWaves;

    const paintWavesSync = () => {
      if (width === 0 || height === 0) return;
      ctx.drawImage(bgCanvas, 0, 0);

      const stepX = Math.max(16, Math.floor(width / 22));
      for (let wIdx = 0; wIdx < WAVE_GEOMETRY.length; wIdx++) {
        const g = WAVE_GEOMETRY[wIdx];
        const col = waveColors[wIdx];
        const baseY = height * g.yFrac;
        const phase = t * g.speed + wIdx * 1.4;

        ctx.beginPath();
        let prevX = 0;
        let prevY =
          baseY +
          Math.sin(phase) * g.amp +
          Math.cos(-phase * 0.7) * (g.amp * 0.42);
        ctx.moveTo(prevX, prevY);

        for (let x = stepX; x <= width + stepX * 2; x += stepX) {
          const y =
            baseY +
            Math.sin(x * g.freq + phase) * g.amp +
            Math.cos(x * g.freq * 1.65 - phase * 0.7) * (g.amp * 0.42);
          const midX = (prevX + x) * 0.5;
          const midY = (prevY + y) * 0.5;
          ctx.quadraticCurveTo(prevX, prevY, midX, midY);
          prevX = x;
          prevY = y;
        }

        ctx.strokeStyle = col.vein;
        ctx.lineWidth = g.veinW;
        ctx.stroke();

        ctx.lineTo(width + stepX * 2, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fillStyle = col.fill;
        ctx.fill();
      }
    };

    const resize = (force = false) => {
      const winW = window.innerWidth;
      const winH = window.screen?.height
        ? Math.max(window.innerHeight, window.screen.height * 0.9)
        : window.innerHeight;
      if (!force && Math.abs(winW - prevWinW) < 8 && Math.abs(winH - prevWinH) < 160) {
        return;
      }
      prevWinW = winW;
      prevWinH = winH;
      width = Math.max(240, Math.floor(winW * 0.5));
      height = Math.max(240, Math.floor(winH * 0.5));
      canvas.width = width;
      canvas.height = height;
      buildStaticBackdrop();
      paintWavesSync();
    };

    resize(true);
    const onResize = () => resize(false);
    window.addEventListener('resize', onResize, { passive: true });

    const drawFrame = (timeMs: number) => {
      if (timeMs - lastTime < 33) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      lastTime = timeMs;
      t += 0.022;

      paintWavesSync();
      rafId = requestAnimationFrame(drawFrame);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
      } else {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    rafId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [theme, bgTheme, customWallpaper]);

  if (customWallpaper) {
    const isGradient =
      customWallpaper.startsWith('linear-gradient') ||
      customWallpaper.startsWith('radial-gradient');
    const bgStyle: React.CSSProperties = isGradient
      ? { background: customWallpaper }
      : {
          backgroundImage: `url(${customWallpaper})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center center',
          backgroundRepeat: 'no-repeat',
        };
    return (
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100lvh',
          zIndex: 0,
          pointerEvents: 'none',
          transform: 'translate3d(0, 0, 0)',
          ...bgStyle,
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              theme === 'light'
                ? 'rgba(255, 252, 248, 0.2)'
                : 'rgba(6, 10, 20, 0.34)',
          }}
        />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100lvh',
        zIndex: 0,
        pointerEvents: 'none',
        transform: 'translate3d(0, 0, 0)',
      }}
    />
  );
};
