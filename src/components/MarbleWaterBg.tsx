import React, { useEffect, useRef } from 'react';

interface MarbleWaterBgProps {
  theme: 'dark' | 'light';
}

/**
 * Lightweight, GPU-friendly animated liquid marble water-wave background.
 * Uses smooth layered sine/cosine fluid ribbons with specular caustic highlights.
 */
export const MarbleWaterBg: React.FC<MarbleWaterBgProps> = ({ theme }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let t = 0;
    let lastTime = 0;

    const resize = () => {
      // Cap resolution at 1x CSS px for silky 60fps mobile performance
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    const drawFrame = (timeMs: number) => {
      if (!prefersReducedMotion) {
        // Smooth ~40fps fluid tick
        if (timeMs - lastTime < 24) {
          rafId = requestAnimationFrame(drawFrame);
          return;
        }
        lastTime = timeMs;
        t += 0.011;
      }

      const isLight = theme === 'light';

      // Base liquid gradient
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      if (isLight) {
        bgGrad.addColorStop(0, '#fbf8f3');
        bgGrad.addColorStop(0.5, '#f2e8da');
        bgGrad.addColorStop(1, '#e7d7c1');
      } else {
        bgGrad.addColorStop(0, '#04060c');
        bgGrad.addColorStop(0.5, '#090d1a');
        bgGrad.addColorStop(1, '#05070e');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Ambient caustic pools
      const drawPool = (
        cx: number,
        cy: number,
        r: number,
        c0: string,
        c1: string
      ) => {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, c0);
        g.addColorStop(1, c1);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      };

      const maxDim = Math.max(width, height);
      if (isLight) {
        drawPool(
          width * (0.25 + 0.08 * Math.sin(t * 0.7)),
          height * (0.25 + 0.06 * Math.cos(t * 0.6)),
          maxDim * 0.65,
          'rgba(180, 120, 68, 0.22)',
          'rgba(180, 120, 68, 0)'
        );
        drawPool(
          width * (0.78 + 0.07 * Math.cos(t * 0.5)),
          height * (0.72 + 0.07 * Math.sin(t * 0.8)),
          maxDim * 0.6,
          'rgba(120, 74, 42, 0.16)',
          'rgba(120, 74, 42, 0)'
        );
      } else {
        drawPool(
          width * (0.22 + 0.09 * Math.sin(t * 0.7)),
          height * (0.2 + 0.07 * Math.cos(t * 0.5)),
          maxDim * 0.62,
          'rgba(250, 204, 21, 0.14)',
          'rgba(250, 204, 21, 0)'
        );
        drawPool(
          width * (0.8 + 0.08 * Math.cos(t * 0.6)),
          height * (0.78 + 0.07 * Math.sin(t * 0.75)),
          maxDim * 0.65,
          'rgba(217, 119, 6, 0.13)',
          'rgba(217, 119, 6, 0)'
        );
      }

      // Layered liquid marble water waves (filled silk bands + bright caustic vein crests)
      const waveConfigs = isLight
        ? [
            { yFrac: 0.22, amp: 34, freq: 0.0042, speed: 1.0, fill: 'rgba(139, 94, 60, 0.11)', vein: 'rgba(255, 255, 255, 0.75)', veinW: 1.8 },
            { yFrac: 0.38, amp: 42, freq: 0.0034, speed: -0.85, fill: 'rgba(180, 120, 68, 0.12)', vein: 'rgba(217, 119, 6, 0.35)', veinW: 1.5 },
            { yFrac: 0.55, amp: 38, freq: 0.0048, speed: 1.25, fill: 'rgba(92, 58, 33, 0.09)', vein: 'rgba(255, 250, 240, 0.85)', veinW: 2.0 },
            { yFrac: 0.72, amp: 46, freq: 0.0031, speed: -1.1, fill: 'rgba(168, 115, 72, 0.14)', vein: 'rgba(146, 64, 14, 0.28)', veinW: 1.4 },
            { yFrac: 0.88, amp: 32, freq: 0.0052, speed: 0.9, fill: 'rgba(120, 74, 42, 0.12)', vein: 'rgba(255, 255, 255, 0.65)', veinW: 1.6 },
          ]
        : [
            { yFrac: 0.2, amp: 36, freq: 0.0042, speed: 1.0, fill: 'rgba(250, 204, 21, 0.055)', vein: 'rgba(254, 240, 138, 0.34)', veinW: 1.8 },
            { yFrac: 0.36, amp: 44, freq: 0.0033, speed: -0.85, fill: 'rgba(245, 158, 11, 0.065)', vein: 'rgba(251, 191, 36, 0.28)', veinW: 1.4 },
            { yFrac: 0.53, amp: 40, freq: 0.0046, speed: 1.2, fill: 'rgba(255, 255, 255, 0.035)', vein: 'rgba(255, 250, 220, 0.38)', veinW: 2.0 },
            { yFrac: 0.7, amp: 48, freq: 0.003, speed: -1.05, fill: 'rgba(217, 119, 6, 0.075)', vein: 'rgba(253, 224, 71, 0.26)', veinW: 1.5 },
            { yFrac: 0.86, amp: 34, freq: 0.005, speed: 0.95, fill: 'rgba(250, 204, 21, 0.06)', vein: 'rgba(254, 240, 138, 0.3)', veinW: 1.6 },
          ];

      const stepX = Math.max(12, Math.floor(width / 48));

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

        // Specular marble vein line on wave crest
        ctx.strokeStyle = w.vein;
        ctx.lineWidth = w.veinW;
        ctx.stroke();

        // Fill liquid body beneath wave
        ctx.lineTo(width + stepX, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fillStyle = w.fill;
        ctx.fill();
      }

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
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: -1,
        pointerEvents: 'none',
      }}
    />
  );
};
