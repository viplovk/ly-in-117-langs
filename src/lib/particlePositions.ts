import * as THREE from 'three';
import { LANGUAGE_DATA, TOTAL_INSTANCES, TOTAL_LANGUAGES } from '../data/languageData';
import { createSeededRng, generateRosePoints, ROSE_COUNTS, RosePartId } from './roseGeometry';
import { AtlasUVEntry } from './textureAtlas';

export interface GenerativeParticleBuffers {
  count: number;
  scatterPos: Float32Array;
  scatterQuat: Float32Array;
  stemPos: Float32Array; // Closed upright bud + assembled stem & leaves
  stemQuat: Float32Array;
  flowerPos: Float32Array; // Wide-open unfurled rose
  flowerQuat: Float32Array;
  colors: Float32Array;
  uvRects: Float32Array;
  meta: Float32Array; // [seed, baseScale, partGroup (0=stem/leaf/sepal, 1=petal/cup), layerOrder]
  langIndices: Uint16Array;
  partIds: Uint8Array;
}

export function buildParticleBuffers(uvEntries: AtlasUVEntry[]): GenerativeParticleBuffers {
  const rosePoints = generateRosePoints();
  const count = rosePoints.length; // 22,186
  const rng = createSeededRng(904117);

  const scatterPos = new Float32Array(count * 3);
  const scatterQuat = new Float32Array(count * 4);
  const stemPos = new Float32Array(count * 3);
  const stemQuat = new Float32Array(count * 4);
  const flowerPos = new Float32Array(count * 3);
  const flowerQuat = new Float32Array(count * 4);
  const colors = new Float32Array(count * 3);
  const uvRects = new Float32Array(count * 4);
  const meta = new Float32Array(count * 4);
  const langIndices = new Uint16Array(count);
  const partIds = new Uint8Array(count);

  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const langStep = 37; // coprime to 117

  for (let i = 0; i < count; i++) {
    const pt = rosePoints[i];
    const i3 = i * 3;
    const i4 = i * 4;

    const langIdx = (i * langStep + Math.floor(i / TOTAL_LANGUAGES) * 7) % TOTAL_LANGUAGES;
    langIndices[i] = langIdx;
    partIds[i] = pt.partId;

    const uv = uvEntries[langIdx] ?? uvEntries[0];
    uvRects[i4] = uv.uOffset;
    uvRects[i4 + 1] = uv.vOffset;
    uvRects[i4 + 2] = uv.uScale;
    uvRects[i4 + 3] = uv.vScale;

    // 1. SCATTER POSITION — wide horizontal & radial streaks surrounding the glowing bud
    const isBotanicalBase = pt.partId === 2 || pt.partId === 3 || pt.partId === 4;
    const angle = rng() * Math.PI * 2;
    const horizSpread = 3.2 + Math.pow(rng(), 0.72) * 16.5;

    if (isBotanicalBase) {
      // Stem & leaf expressions gather from below and outward
      scatterPos[i3] = pt.budPosition.x + Math.cos(angle) * (1.8 + rng() * 6.5);
      scatterPos[i3 + 1] = pt.budPosition.y + (rng() - 0.5) * 3.5;
      scatterPos[i3 + 2] = pt.budPosition.z + Math.sin(angle) * (1.8 + rng() * 6.5);
    } else {
      // Horizontal/radial streams flying inward toward the glowing rosebud center
      scatterPos[i3] = Math.cos(angle) * horizSpread;
      scatterPos[i3 + 1] = 1.4 + (rng() - 0.5) * 6.2;
      scatterPos[i3 + 2] = Math.sin(angle) * horizSpread * 0.75 + (rng() < 0.16 ? 4.0 : 0);
    }

    tmpEuler.set(
      (rng() - 0.5) * 0.25,
      (rng() - 0.5) * 0.45,
      (rng() - 0.5) * 0.15
    );
    tmpQuat.setFromEuler(tmpEuler);
    scatterQuat[i4] = tmpQuat.x;
    scatterQuat[i4 + 1] = tmpQuat.y;
    scatterQuat[i4 + 2] = tmpQuat.z;
    scatterQuat[i4 + 3] = tmpQuat.w;

    // 2. STEM / BUD STAGE — closed upright rosebud + assembled green stem & leaves
    stemPos[i3] = pt.budPosition.x;
    stemPos[i3 + 1] = pt.budPosition.y;
    stemPos[i3 + 2] = pt.budPosition.z;

    stemQuat[i4] = pt.budQuaternion.x;
    stemQuat[i4 + 1] = pt.budQuaternion.y;
    stemQuat[i4 + 2] = pt.budQuaternion.z;
    stemQuat[i4 + 3] = pt.budQuaternion.w;

    // 3. BLOOM STAGE — petals unfold from closed bud into wide open rose
    flowerPos[i3] = pt.openPosition.x;
    flowerPos[i3 + 1] = pt.openPosition.y;
    flowerPos[i3 + 2] = pt.openPosition.z;

    flowerQuat[i4] = pt.openQuaternion.x;
    flowerQuat[i4 + 1] = pt.openQuaternion.y;
    flowerQuat[i4 + 2] = pt.openQuaternion.z;
    flowerQuat[i4 + 3] = pt.openQuaternion.w;

    // 4. COLOR & META
    colors[i3] = pt.color.r;
    colors[i3 + 1] = pt.color.g;
    colors[i3 + 2] = pt.color.b;

    const textLenScale = THREE.MathUtils.clamp(
      0.86 + Math.min(18, LANGUAGE_DATA[langIdx].text.length) * 0.017,
      0.86,
      1.16
    );

    meta[i4] = rng();
    meta[i4 + 1] = 0.22 * pt.scaleWeight * textLenScale;
    meta[i4 + 2] = isBotanicalBase ? 0.0 : 1.0;
    meta[i4 + 3] = pt.layerOrder;
  }

  return {
    count,
    scatterPos,
    scatterQuat,
    stemPos,
    stemQuat,
    flowerPos,
    flowerQuat,
    colors,
    uvRects,
    meta,
    langIndices,
    partIds,
  };
}

export const PART_LABELS: Record<RosePartId, string> = {
  0: 'Inner Rosette Cup',
  1: 'Layered Petals',
  2: 'Calyx Sepals',
  3: 'Curved Stem',
  4: 'Serrated Leaves',
};

export function getDistributionSummary() {
  return {
    total: TOTAL_INSTANCES,
    centerCup: ROSE_COUNTS.centerCup,
    petals: ROSE_COUNTS.petals,
    sepals: ROSE_COUNTS.sepals,
    stem: ROSE_COUNTS.stem,
    leaves: ROSE_COUNTS.leaves,
  };
}
