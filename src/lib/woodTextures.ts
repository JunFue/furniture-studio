import * as THREE from "three";

const textureCache = new Map<string, THREE.CanvasTexture>();

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return { r: 210, g: 180, b: 140 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/**
 * Generates or retrieves a cached procedural wood-grain or brushed metal texture.
 * Horizontal wood grain runs along texture U (which maps to local X = lengthMm on BoxGeometry top/bottom/front/back faces).
 * Vertical rotation = Math.PI / 2 rotates the UV so grain direction along "width" swaps UV orientation cleanly.
 */
export function getProceduralMaterialTexture(
  colorHex: string,
  woodGrain: boolean,
  rotate90: boolean
): THREE.CanvasTexture {
  const key = `${colorHex}|${woodGrain ? "wood" : "solid"}|${rotate90 ? "rot90" : "norm"}`;
  const existing = textureCache.get(key);
  if (existing) return existing;

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const { r, g, b } = hexToRgb(colorHex);
  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
  ctx.fillRect(0, 0, size, size);

  if (woodGrain) {
    // Organic wood grain striations
    let seed = (r * 73 + g * 139 + b * 251) % 997;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const lines = 76;
    for (let i = 0; i < lines; i++) {
      const pos = (i / lines) * size;
      const shade = (nextRand() - 0.48) * 32;
      const alpha = 0.08 + nextRand() * 0.14;
      ctx.strokeStyle = `rgba(${clampByte(r + shade)}, ${clampByte(
        g + shade * 0.9
      )}, ${clampByte(b + shade * 0.75)}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1 + nextRand() * 2.8;
      ctx.beginPath();

      if (!rotate90) {
        // Horizontal fibers along U (lengthMm)
        ctx.moveTo(0, pos);
        for (let x = 32; x <= size; x += 32) {
          const wave = Math.sin((x / size) * Math.PI * 2 + i * 0.4) * 3.5;
          ctx.lineTo(x, pos + wave);
        }
      } else {
        // Perpendicular fibers along V (widthMm)
        ctx.moveTo(pos, 0);
        for (let y = 32; y <= size; y += 32) {
          const wave = Math.sin((y / size) * Math.PI * 2 + i * 0.4) * 3.5;
          ctx.lineTo(pos + wave, y);
        }
      }
      ctx.stroke();
    }

    // Subtle pore speckle
    for (let p = 0; p < 220; p++) {
      const px = nextRand() * size;
      const py = nextRand() * size;
      ctx.fillStyle = `rgba(${clampByte(r - 35)}, ${clampByte(
        g - 35
      )}, ${clampByte(b - 30)}, 0.12)`;
      if (!rotate90) {
        ctx.fillRect(px, py, 5 + nextRand() * 10, 1);
      } else {
        ctx.fillRect(px, py, 1, 5 + nextRand() * 10);
      }
    }
  } else {
    // Matte brushed metal / MDF micro-sheen
    for (let i = 0; i < 64; i++) {
      const y = (i / 64) * size;
      const delta = i % 2 === 0 ? 5 : -5;
      ctx.fillStyle = `rgba(${clampByte(r + delta)}, ${clampByte(
        g + delta
      )}, ${clampByte(b + delta)}, 0.06)`;
      ctx.fillRect(0, y, size, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  textureCache.set(key, tex);
  return tex;
}

const badgeCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates a crisp high-DPI pill texture for WebGL <sprite> dimension badges,
 * avoiding nested ReactDOM.createRoot unmount races from drei <Html>.
 */
export function getDimensionBadgeTexture(text: string): THREE.CanvasTexture {
  const existing = badgeCache.get(text);
  if (existing) return existing;

  const w = 320;
  const h = 72;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, w, h);

  const pad = 4;
  const rw = w - pad * 2;
  const rh = h - pad * 2;
  const r = 14;

  ctx.beginPath();
  ctx.moveTo(pad + r, pad);
  ctx.lineTo(pad + rw - r, pad);
  ctx.quadraticCurveTo(pad + rw, pad, pad + rw, pad + r);
  ctx.lineTo(pad + rw, pad + rh - r);
  ctx.quadraticCurveTo(pad + rw, pad + rh, pad + rw - r, pad + rh);
  ctx.lineTo(pad + r, pad + rh);
  ctx.quadraticCurveTo(pad, pad + rh, pad, pad + rh - r);
  ctx.lineTo(pad, pad + r);
  ctx.quadraticCurveTo(pad, pad, pad + r, pad);
  ctx.closePath();

  ctx.fillStyle = "rgba(28, 25, 23, 0.92)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(180, 83, 9, 0.7)";
  ctx.stroke();

  ctx.fillStyle = "#F7F5F0";
  ctx.font = '600 28px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  badgeCache.set(text, tex);
  return tex;
}

