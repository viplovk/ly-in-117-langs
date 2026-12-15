import * as THREE from 'three';
import { LANGUAGE_DATA } from '../data/languageData';

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 16; // 128 cells >= 117 languages

export interface AtlasUVEntry {
  uOffset: number;
  vOffset: number;
  uScale: number;
  vScale: number;
  aspectRatio: number;
}

export interface LanguageAtlas {
  texture: THREE.CanvasTexture;
  uvEntries: AtlasUVEntry[];
  resolution: number;
  redraw: () => void;
  dispose: () => void;
}

const FONT_STACK =
  '"Noto Sans", "Plus Jakarta Sans", "Noto Sans Arabic", "Noto Sans Devanagari", "Noto Sans Bengali", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Sans Gujarati", "Noto Sans Gurmukhi", "Noto Sans Oriya", "Noto Sans Sinhala", "Noto Sans Thai", "Noto Sans Lao", "Noto Sans Khmer", "Noto Sans Myanmar", "Noto Sans JP", "Noto Sans KR", "Noto Sans SC", "Noto Sans TC", "Noto Sans Hebrew", "Noto Sans Armenian", "Noto Sans Georgian", "Noto Sans Ethiopic", system-ui, -apple-system, sans-serif';

export function createLanguageTextureAtlas(
  maxAnisotropy: number,
  resolution = 4096
): LanguageAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = resolution;

  const ctx = canvas.getContext('2d', { alpha: true });
  const uvEntries: AtlasUVEntry[] = new Array(LANGUAGE_DATA.length);

  const cellW = resolution / ATLAS_COLS;
  const cellH = resolution / ATLAS_ROWS;
  const padX = cellW * 0.08;
  const maxTextWidth = cellW - padX * 2;
  const baseFontSize = Math.round(cellH * 0.34);

  const drawAtlas = () => {
    if (!ctx) return;
    ctx.clearRect(0, 0, resolution, resolution);

    for (let i = 0; i < LANGUAGE_DATA.length; i++) {
      const entry = LANGUAGE_DATA[i];
      const col = i % ATLAS_COLS;
      const row = Math.floor(i / ATLAS_COLS);
      const cx = col * cellW + cellW * 0.5;
      const cy = row * cellH + cellH * 0.5;

      ctx.save();
      ctx.beginPath();
      ctx.rect(col * cellW + 2, row * cellH + 2, cellW - 4, cellH - 4);
      ctx.clip();

      // Dynamic fit so long scripts never clip
      let fontSize = baseFontSize;
      ctx.font = `500 ${fontSize}px ${FONT_STACK}`;
      let measured = ctx.measureText(entry.text).width;

      if (measured > maxTextWidth && measured > 0) {
        fontSize = Math.max(Math.round(cellH * 0.14), Math.floor(fontSize * (maxTextWidth / measured)));
        ctx.font = `500 ${fontSize}px ${FONT_STACK}`;
        measured = ctx.measureText(entry.text).width;
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = entry.rtl ? 'rtl' : 'ltr';

      // Subtle soft halo behind crisp glyph strokes
      ctx.shadowColor = 'rgba(255, 255, 255, 0.55)';
      ctx.shadowBlur = Math.max(2, Math.round(resolution / 1024) * 2.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(entry.text, cx, cy);

      // Second crisp pass for razor-sharp close-up legibility
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(entry.text, cx, cy);

      ctx.restore();

      // CanvasTexture has flipY = true by default: row=0 is near v=1
      uvEntries[i] = {
        uOffset: col / ATLAS_COLS,
        vOffset: 1 - (row + 1) / ATLAS_ROWS,
        uScale: 1 / ATLAS_COLS,
        vScale: 1 / ATLAS_ROWS,
        aspectRatio: cellW / cellH,
      };
    }
  };

  drawAtlas();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.max(1, Math.min(8, maxAnisotropy));
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  const redraw = () => {
    drawAtlas();
    texture.needsUpdate = true;
  };

  // Re-rasterize once web fonts (Noto Sans variants) finish loading
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      redraw();
    });
  }

  return {
    texture,
    uvEntries,
    resolution,
    redraw,
    dispose: () => {
      texture.dispose();
    },
  };
}
