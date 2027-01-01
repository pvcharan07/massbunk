import React, { useEffect, useRef } from 'react';

interface MarbleWaterBgProps {
  theme: 'dark' | 'light';
  customWallpaper?: string | null;
}

/**
 * Background renderer:
 * - When a custom wallpaper is active, renders the crisp static wallpaper + subtle readability scrim
 *   so iOS Liquid Glass (backdrop-filter blur) works everywhere with zero frame-by-frame repaints.
 * - Otherwise renders the rock-solid 0.5x offscreen-cached liquid marble water waves.
 */
export const MarbleWaterBg: React.FC<MarbleWaterBgProps> = ({ theme, customWallpaper }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (customWallpaper) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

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

    const waveConfigs = isLight
      ? [
          { yFrac: 0.22, amp: 18, freq: 0.0084, speed: 1.0, fill: 'rgba(139, 94, 60, 0.11)', vein: 'rgba(255, 255, 255, 0.75)', veinW: 1.1 },
          { yFrac: 0.38, amp: 22, freq: 0.0068, speed: -0.85, fill: 'rgba(180, 120, 68, 0.12)', vein: 'rgba(217, 119, 6, 0.35)', veinW: 1.0 },
          { yFrac: 0.55, amp: 20, freq: 0.0096, speed: 1.25, fill: 'rgba(92, 58, 33, 0.09)', vein: 'rgba(255, 250, 240, 0.85)', veinW: 1.2 },
          { yFrac: 0.72, amp: 24, freq: 0.0062, speed: -1.1, fill: 'rgba(168, 115, 72, 0.14)', vein: 'rgba(146, 64, 14, 0.28)', veinW: 0.9 },
          { yFrac: 0.88, amp: 16, freq: 0.0104, speed: 0.9, fill: 'rgba(120, 74, 42, 0.12)', vein: 'rgba(255, 255, 255, 0.65)', veinW: 1.0 },
        ]
      : [
          { yFrac: 0.2, amp: 18, freq: 0.0084, speed: 1.0, fill: 'rgba(250, 204, 21, 0.055)', vein: 'rgba(254, 240, 138, 0.34)', veinW: 1.1 },
          { yFrac: 0.36, amp: 22, freq: 0.0066, speed: -0.85, fill: 'rgba(245, 158, 11, 0.065)', vein: 'rgba(251, 191, 36, 0.28)', veinW: 0.9 },
          { yFrac: 0.53, amp: 20, freq: 0.0092, speed: 1.2, fill: 'rgba(255, 255, 255, 0.035)', vein: 'rgba(255, 250, 220, 0.38)', veinW: 1.2 },
          { yFrac: 0.7, amp: 24, freq: 0.006, speed: -1.05, fill: 'rgba(217, 119, 6, 0.075)', vein: 'rgba(253, 224, 71, 0.26)', veinW: 0.9 },
          { yFrac: 0.86, amp: 17, freq: 0.01, speed: 0.95, fill: 'rgba(250, 204, 21, 0.06)', vein: 'rgba(254, 240, 138, 0.3)', veinW: 1.0 },
        ];

    const buildStaticBackdrop = () => {
      if (!bgCtx || width === 0 || height === 0) return;
      bgCanvas.width = width;
      bgCanvas.height = height;

      const bgGrad = bgCtx.createLinearGradient(0, 0, width, height);
      if (isLight) {
        bgGrad.addColorStop(0, '#fbf8f3');
        bgGrad.addColorStop(0.5, '#f2e8da');
        bgGrad.addColorStop(1, '#e7d7c1');
      } else {
        bgGrad.addColorStop(0, '#04060c');
        bgGrad.addColorStop(0.5, '#090d1a');
        bgGrad.addColorStop(1, '#05070e');
      }
      bgCtx.fillStyle = bgGrad;
      bgCtx.fillRect(0, 0, width, height);

      const maxDim = Math.max(width, height);
      const pools = isLight
        ? [
            { x: width * 0.25, y: height * 0.24, r: maxDim * 0.65, c0: 'rgba(180, 120, 68, 0.22)', c1: 'rgba(180, 120, 68, 0)' },
            { x: width * 0.78, y: height * 0.74, r: maxDim * 0.6, c0: 'rgba(120, 74, 42, 0.16)', c1: 'rgba(120, 74, 42, 0)' },
          ]
        : [
            { x: width * 0.22, y: height * 0.22, r: maxDim * 0.62, c0: 'rgba(250, 204, 21, 0.14)', c1: 'rgba(250, 204, 21, 0)' },
            { x: width * 0.8, y: height * 0.78, r: maxDim * 0.65, c0: 'rgba(217, 119, 6, 0.13)', c1: 'rgba(217, 119, 6, 0)' },
          ];

      for (const p of pools) {
        const g = bgCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, p.c0);
        g.addColorStop(1, p.c1);
        bgCtx.fillStyle = g;
        bgCtx.fillRect(0, 0, width, height);
      }
    };

    const paintWavesSync = () => {
      if (width === 0 || height === 0) return;
      ctx.drawImage(bgCanvas, 0, 0);

      const stepX = Math.max(16, Math.floor(width / 24));
      for (let wIdx = 0; wIdx < waveConfigs.length; wIdx++) {
        const w = waveConfigs[wIdx];
        const baseY = height * w.yFrac;
        const phase = t * w.speed + wIdx * 1.4;

        ctx.beginPath();
        for (let x = 0; x <= width + stepX; x += stepX) {
          const y =
            baseY +
            Math.sin(x * w.freq + phase) * w.amp +
            Math.cos(x * w.freq * 1.7 - phase * 0.7) * (w.amp * 0.42);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.strokeStyle = w.vein;
        ctx.lineWidth = w.veinW;
        ctx.stroke();

        ctx.lineTo(width + stepX, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fillStyle = w.fill;
        ctx.fill();
      }
    };

    const resize = (force = false) => {
      const winW = window.innerWidth;
      const winH = window.screen?.height ? Math.max(window.innerHeight, window.screen.height * 0.9) : window.innerHeight;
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
      if (!prefersReducedMotion) {
        if (timeMs - lastTime < 42) {
          rafId = requestAnimationFrame(drawFrame);
          return;
        }
        lastTime = timeMs;
        t += 0.015;
      }

      paintWavesSync();

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
      } else if (!prefersReducedMotion) {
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
  }, [theme, customWallpaper]);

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
          zIndex: -1,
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
                ? 'rgba(255, 252, 248, 0.16)'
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
        zIndex: -1,
        pointerEvents: 'none',
        transform: 'translate3d(0, 0, 0)',
      }}
    />
  );
};
