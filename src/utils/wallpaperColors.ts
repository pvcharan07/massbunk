export interface WallpaperPalette {
  hue: number;
  saturation: number;
  lightness: number;
  isLightImage: boolean;
}

const APPLIED_VAR_KEYS = [
  '--primary',
  '--primary-electric',
  '--primary-deep',
  '--primary-hover',
  '--primary-soft',
  '--icon-accent',
  '--border-strong',
  '--glass-highlight',
  '--badge-primary-bg',
  '--badge-primary-text',
  '--topbar-bg',
  '--nav-bg',
  '--card-bg',
  '--hero-bg',
  '--marble-surface-hi',
  '--marble-surface-lo',
  '--marble-vein',
  '--marble-vein-soft',
  '--btn-text',
  '--btn-border',
  '--btn-primary-bg',
  '--btn-primary-text',
  '--btn-primary-border',
  '--btn-primary-shadow',
  '--btn-primary-hover-shadow',
  '--toast-bg',
  '--toast-text',
  '--focus-ring',
  '--text',
  '--text-secondary',
  '--text-muted',
  '--input-bg',
  '--input-border',
  '--heatmap-empty',
  '--heatmap-empty-border',
  '--page-fallback-bg',
] as const;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return [0, 0, l * 100];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sn = s / 100;
  const ln = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) =>
    ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function parseColorStopsFromCss(cssText: string): Array<[number, number, number]> {
  const stops: Array<[number, number, number]> = [];
  const hexMatches = cssText.match(/#([0-9a-f]{3}|[0-9a-f]{6})\b/gi) ?? [];
  for (const hex of hexMatches) {
    const clean = hex.slice(1);
    if (clean.length === 3) {
      stops.push([
        parseInt(clean[0] + clean[0], 16),
        parseInt(clean[1] + clean[1], 16),
        parseInt(clean[2] + clean[2], 16),
      ]);
    } else if (clean.length === 6) {
      stops.push([
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
      ]);
    }
  }
  const rgbMatches = cssText.matchAll(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/gi);
  for (const m of rgbMatches) {
    stops.push([Number(m[1]), Number(m[2]), Number(m[3])]);
  }
  return stops;
}

function pickBestHueFromRgbList(samples: Array<[number, number, number]>): WallpaperPalette {
  if (samples.length === 0) {
    return { hue: 220, saturation: 72, lightness: 52, isLightImage: false };
  }

  let lumSum = 0;
  // Circular weighted vector sum in hue space weighted by colorfulness
  let sinSum = 0;
  let cosSum = 0;
  let weightSum = 0;
  let satWeightedSum = 0;

  // Also track the single cleanest vivid accent bucket
  const hueBuckets = new Array<number>(12).fill(0);
  const bucketSat = new Array<number>(12).fill(0);

  for (const [r, g, b] of samples) {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    lumSum += lum;
    const [h, s, l] = rgbToHsl(r, g, b);
    // Favor saturated mid-tones so pure black/white pixels don't wash out accent
    const midWeight = 1 - Math.abs(l - 50) / 55;
    const w = Math.max(0.05, (s / 100) * Math.max(0.2, midWeight));
    const rad = (h * Math.PI) / 180;
    sinSum += Math.sin(rad) * w;
    cosSum += Math.cos(rad) * w;
    satWeightedSum += s * w;
    weightSum += w;

    if (s >= 18) {
      const idx = Math.floor(((h % 360) + 360) % 360 / 30);
      hueBuckets[idx] += w;
      bucketSat[idx] += s * w;
    }
  }

  let bestBucket = -1;
  let bestScore = 0;
  for (let i = 0; i < 12; i++) {
    if (hueBuckets[i] > bestScore) {
      bestScore = hueBuckets[i];
      bestBucket = i;
    }
  }

  let hue = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
  if (bestBucket >= 0 && bestScore > weightSum * 0.18) {
    hue = bestBucket * 30 + 15;
  }

  const avgSat = weightSum > 0 ? satWeightedSum / weightSum : 60;
  const avgLum = lumSum / samples.length;

  return {
    hue: Math.round(hue),
    saturation: Math.min(88, Math.max(46, Math.round(avgSat))),
    lightness: 54,
    isLightImage: avgLum > 152,
  };
}

export async function extractWallpaperPalette(wallpaper: string): Promise<WallpaperPalette> {
  if (wallpaper.startsWith('linear-gradient') || wallpaper.startsWith('radial-gradient')) {
    const stops = parseColorStopsFromCss(wallpaper);
    return pickBestHueFromRgbList(stops);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ hue: 220, saturation: 72, lightness: 54, isLightImage: false });
          return;
        }
        ctx.drawImage(img, 0, 0, 24, 24);
        const { data } = ctx.getImageData(0, 0, 24, 24);
        const samples: Array<[number, number, number]> = [];
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 20) continue;
          samples.push([data[i], data[i + 1], data[i + 2]]);
        }
        resolve(pickBestHueFromRgbList(samples));
      } catch {
        resolve({ hue: 220, saturation: 72, lightness: 54, isLightImage: false });
      }
    };
    img.onerror = () => {
      resolve({ hue: 220, saturation: 72, lightness: 54, isLightImage: false });
    };
    img.src = wallpaper;
  });
}

export function clearWallpaperPalette(): void {
  const root = document.documentElement;
  root.removeAttribute('data-wallpaper-adapt');
  for (const key of APPLIED_VAR_KEYS) {
    root.style.removeProperty(key);
  }
}

export function applyWallpaperPalette(
  palette: WallpaperPalette | null,
  themeMode: 'dark' | 'light'
): void {
  if (!palette) {
    clearWallpaperPalette();
    return;
  }

  const root = document.documentElement;
  root.setAttribute('data-wallpaper-adapt', 'on');
  const h = palette.hue;
  const h2 = (h + 24) % 360;
  const s = palette.saturation;
  const isLight = themeMode === 'light';

  // Compute primary button RGB to guarantee WCAG readable button text contrast
  const btnMainL = isLight ? 44 : 58;
  const [br, bg, bb] = hslToRgb(h, s, btnMainL);
  const btnTextColor = relativeLuminance(br, bg, bb) > 0.36 ? '#090b10' : '#ffffff';

  const setVar = (name: string, val: string) => root.style.setProperty(name, val);

  if (isLight) {
    setVar('--page-fallback-bg', `hsl(${h}, ${Math.min(55, s)}%, 92%)`);
    setVar('--text', `hsl(${h}, 48%, 12%)`);
    setVar('--text-secondary', `hsl(${h}, 36%, 28%)`);
    setVar('--text-muted', `hsl(${h}, 24%, 44%)`);
    setVar('--primary', `hsl(${h}, ${s}%, 40%)`);
    setVar('--primary-electric', `hsl(${h}, ${Math.min(92, s + 8)}%, 48%)`);
    setVar('--primary-deep', `hsl(${h}, ${s}%, 26%)`);
    setVar('--primary-hover', `hsl(${h}, ${s}%, 34%)`);
    setVar('--primary-soft', `hsla(${h}, ${s}%, 48%, 0.14)`);
    setVar('--icon-accent', `hsl(${h}, ${s}%, 38%)`);
    setVar('--border-strong', `hsla(${h}, ${s}%, 40%, 0.38)`);
    setVar('--glass-highlight', 'rgba(255, 255, 255, 0.92)');
    setVar('--badge-primary-bg', `linear-gradient(135deg, hsla(${h}, ${s}%, 50%, 0.16), hsla(${h2}, ${s}%, 46%, 0.12))`);
    setVar('--badge-primary-text', `hsl(${h}, ${Math.min(82, s + 6)}%, 26%)`);
    setVar('--topbar-bg', `linear-gradient(180deg, hsla(${h}, 45%, 99%, 0.95), hsla(${h}, 42%, 95%, 0.92))`);
    setVar('--nav-bg', `linear-gradient(145deg, rgba(255, 255, 255, 0.95), hsla(${h}, 48%, 93%, 0.92))`);
    setVar('--card-bg', `linear-gradient(145deg, rgba(255, 255, 255, 0.94) 0%, hsla(${h}, 46%, 95%, 0.88) 55%, hsla(${h2}, 52%, 86%, 0.3) 100%)`);
    setVar('--hero-bg', `radial-gradient(circle at 12% 15%, hsla(${h}, ${s}%, 55%, 0.16), transparent 45%), linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, hsla(${h}, 48%, 93%, 0.9) 60%, hsla(${h2}, 50%, 84%, 0.22) 100%)`);
    setVar('--marble-surface-hi', 'rgba(255, 255, 255, 0.96)');
    setVar('--marble-surface-lo', `hsla(${h}, 42%, 90%, 0.92)`);
    setVar('--marble-vein', `hsla(${h}, ${s}%, 50%, 0.16)`);
    setVar('--marble-vein-soft', `hsla(${h2}, ${s}%, 42%, 0.1)`);
    setVar('--btn-text', `hsl(${h}, 48%, 12%)`);
    setVar('--btn-border', `hsla(${h}, 45%, 36%, 0.26)`);
    setVar('--btn-primary-bg', `linear-gradient(135deg, hsl(${h}, ${s}%, 56%) 0%, hsl(${h}, ${s}%, 44%) 52%, hsl(${h2}, ${s}%, 32%) 100%)`);
    setVar('--btn-primary-text', btnTextColor);
    setVar('--btn-primary-border', `hsla(${h}, ${s}%, 28%, 0.58)`);
    setVar('--btn-primary-shadow', `0 8px 20px -4px hsla(${h}, ${s}%, 40%, 0.36), inset 0 2px 1px rgba(255, 255, 255, 0.55)`);
    setVar('--btn-primary-hover-shadow', `0 10px 24px hsla(${h}, ${s}%, 40%, 0.46), inset 0 2px 1px rgba(255, 255, 255, 0.72)`);
    setVar('--toast-bg', `linear-gradient(135deg, rgba(255, 255, 255, 0.98), hsla(${h}, 48%, 92%, 0.96))`);
    setVar('--toast-text', `hsl(${h}, ${s}%, 26%)`);
    setVar('--input-bg', 'rgba(255, 255, 255, 0.92)');
    setVar('--input-border', `hsla(${h}, 40%, 38%, 0.26)`);
    setVar('--focus-ring', `hsla(${h}, ${s}%, 48%, 0.26)`);
    setVar('--heatmap-empty', `hsla(${h}, 38%, 42%, 0.14)`);
    setVar('--heatmap-empty-border', `hsla(${h}, 38%, 42%, 0.24)`);
  } else {
    setVar('--page-fallback-bg', `hsl(${h}, 42%, 8%)`);
    setVar('--text', '#f8fafc');
    setVar('--text-secondary', `hsl(${h}, 32%, 84%)`);
    setVar('--text-muted', `hsl(${h}, 22%, 66%)`);
    setVar('--primary', `hsl(${h}, ${s}%, 64%)`);
    setVar('--primary-electric', `hsl(${h}, ${Math.min(95, s + 10)}%, 72%)`);
    setVar('--primary-deep', `hsl(${h}, ${s}%, 44%)`);
    setVar('--primary-hover', `hsl(${h}, ${s}%, 82%)`);
    setVar('--primary-soft', `hsla(${h}, ${s}%, 62%, 0.18)`);
    setVar('--icon-accent', `hsl(${h}, ${s}%, 68%)`);
    setVar('--border-strong', `hsla(${h}, ${s}%, 66%, 0.42)`);
    setVar('--glass-highlight', `hsla(${h}, 85%, 85%, 0.25)`);
    setVar('--badge-primary-bg', `linear-gradient(135deg, hsla(${h}, ${s}%, 62%, 0.24), hsla(${h2}, ${s}%, 50%, 0.16))`);
    setVar('--badge-primary-text', `hsl(${h}, 88%, 85%)`);
    setVar('--topbar-bg', `linear-gradient(180deg, hsla(${h}, 42%, 11%, 0.95), hsla(${h}, 42%, 8%, 0.92))`);
    setVar('--nav-bg', `linear-gradient(145deg, hsla(${h}, ${s}%, 58%, 0.12), hsla(${h}, 42%, 11%, 0.95))`);
    setVar('--card-bg', `linear-gradient(145deg, hsla(${h}, 70%, 84%, 0.08) 0%, hsla(${h}, 40%, 12%, 0.92) 50%, hsla(${h2}, 65%, 56%, 0.07) 100%)`);
    setVar('--hero-bg', `radial-gradient(circle at 12% 15%, hsla(${h}, ${s}%, 62%, 0.22), transparent 45%), linear-gradient(135deg, hsla(${h}, ${s}%, 58%, 0.18) 0%, hsla(${h}, 42%, 13%, 0.9) 55%, hsla(${h2}, ${s}%, 54%, 0.14) 100%)`);
    setVar('--marble-surface-hi', `hsla(${h}, 36%, 22%, 0.88)`);
    setVar('--marble-surface-lo', `hsla(${h}, 40%, 12%, 0.94)`);
    setVar('--marble-vein', `hsla(${h}, 82%, 82%, 0.17)`);
    setVar('--marble-vein-soft', `hsla(${h2}, 70%, 58%, 0.16)`);
    setVar('--btn-text', '#f8fafc');
    setVar('--btn-border', `hsla(${h}, ${s}%, 66%, 0.34)`);
    setVar('--btn-primary-bg', `linear-gradient(135deg, hsl(${h}, ${s}%, 76%) 0%, hsl(${h}, ${s}%, 58%) 46%, hsl(${h2}, ${s}%, 42%) 100%)`);
    setVar('--btn-primary-text', btnTextColor);
    setVar('--btn-primary-border', `hsla(${h}, 86%, 84%, 0.85)`);
    setVar('--btn-primary-shadow', `0 10px 24px -4px hsla(${h}, ${s}%, 54%, 0.4), inset 0 2px 1px rgba(255, 255, 255, 0.58)`);
    setVar('--btn-primary-hover-shadow', `0 12px 28px hsla(${h}, ${s}%, 58%, 0.5), inset 0 2px 1px rgba(255, 255, 255, 0.78)`);
    setVar('--toast-bg', `linear-gradient(135deg, hsla(${h}, ${s}%, 56%, 0.24), hsla(${h}, 42%, 11%, 0.96))`);
    setVar('--toast-text', `hsl(${h}, 88%, 85%)`);
    setVar('--input-bg', `hsla(${h}, 42%, 9%, 0.82)`);
    setVar('--input-border', 'rgba(255, 255, 255, 0.18)');
    setVar('--focus-ring', `hsla(${h}, ${s}%, 64%, 0.28)`);
    setVar('--heatmap-empty', 'rgba(255, 255, 255, 0.08)');
    setVar('--heatmap-empty-border', 'rgba(255, 255, 255, 0.15)');
  }
}
