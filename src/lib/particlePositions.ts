import * as THREE from 'three';
import { LANGUAGE_DATA, TOTAL_LANGUAGES } from '../data/languageData';
import { createSeededRng, generateRosePoints, RosePartId } from './roseGeometry';
import { AtlasUVEntry } from './textureAtlas';

export interface GenerativeParticleBuffers {
  count: number;
  scatterPos: Float32Array;
  scatterQuat: Float32Array;
  budLocalPos: Float32Array;
  budLocalQuat: Float32Array;
  openLocalPos: Float32Array;
  openLocalQuat: Float32Array;
  pivotPos: Float32Array;
  hingeAxisAngle: Float32Array;
  timing: Float32Array; // [seed, baseScale, partKind (0=stem,1=leaves,2=sepals/petals), petalDelay]
  bloomCtrl: Float32Array; // [petalDuration, layerOrder]
  colors: Float32Array;
  uvRects: Float32Array;
  langIndices: Uint16Array;
  partIds: Uint8Array;
}

export function buildParticleBuffers(uvEntries: AtlasUVEntry[]): GenerativeParticleBuffers {
  const rosePoints = generateRosePoints();
  const count = rosePoints.length; // 22,186
  const rng = createSeededRng(904117);

  const scatterPos = new Float32Array(count * 3);
  const scatterQuat = new Float32Array(count * 4);
  const budLocalPos = new Float32Array(count * 3);
  const budLocalQuat = new Float32Array(count * 4);
  const openLocalPos = new Float32Array(count * 3);
  const openLocalQuat = new Float32Array(count * 4);
  const pivotPos = new Float32Array(count * 3);
  const hingeAxisAngle = new Float32Array(count * 4);
  const timing = new Float32Array(count * 4);
  const bloomCtrl = new Float32Array(count * 2);
  const colors = new Float32Array(count * 3);
  const uvRects = new Float32Array(count * 4);
  const langIndices = new Uint16Array(count);
  const partIds = new Uint8Array(count);

  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const langStep = 37; // coprime to 117

  for (let i = 0; i < count; i++) {
    const pt = rosePoints[i];
    const i2 = i * 2;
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

    // 1. SCATTER POSITION — deep 3D space surrounding the camera & future rose
    const angle = rng() * Math.PI * 2;
    const isNear = i % 6 === 0;
    const r = isNear ? 2.0 + rng() * 7.5 : 5.5 + Math.pow(rng(), 0.72) * 18.0;
    const phi = Math.acos(2 * rng() - 1);

    scatterPos[i3] = r * Math.sin(phi) * Math.cos(thetaOffset(angle, i));
    scatterPos[i3 + 1] = r * Math.cos(phi) * 0.75 + 0.6;
    scatterPos[i3 + 2] = r * Math.sin(phi) * Math.sin(thetaOffset(angle, i)) + (isNear ? 3.8 : 0);

    tmpEuler.set((rng() - 0.5) * 0.7, (rng() - 0.5) * Math.PI * 1.4, (rng() - 0.5) * 0.4);
    tmpQuat.setFromEuler(tmpEuler);
    scatterQuat[i4] = tmpQuat.x;
    scatterQuat[i4 + 1] = tmpQuat.y;
    scatterQuat[i4 + 2] = tmpQuat.z;
    scatterQuat[i4 + 3] = tmpQuat.w;

    // 2. PIVOT & LOCAL CURVED SURFACES (BUD & OPEN)
    pivotPos[i3] = pt.pivotPos.x;
    pivotPos[i3 + 1] = pt.pivotPos.y;
    pivotPos[i3 + 2] = pt.pivotPos.z;

    hingeAxisAngle[i4] = pt.hingeAxis.x;
    hingeAxisAngle[i4 + 1] = pt.hingeAxis.y;
    hingeAxisAngle[i4 + 2] = pt.hingeAxis.z;
    hingeAxisAngle[i4 + 3] = pt.hingeAngle;

    budLocalPos[i3] = pt.budLocalPos.x;
    budLocalPos[i3 + 1] = pt.budLocalPos.y;
    budLocalPos[i3 + 2] = pt.budLocalPos.z;

    budLocalQuat[i4] = pt.budLocalQuat.x;
    budLocalQuat[i4 + 1] = pt.budLocalQuat.y;
    budLocalQuat[i4 + 2] = pt.budLocalQuat.z;
    budLocalQuat[i4 + 3] = pt.budLocalQuat.w;

    openLocalPos[i3] = pt.openLocalPos.x;
    openLocalPos[i3 + 1] = pt.openLocalPos.y;
    openLocalPos[i3 + 2] = pt.openLocalPos.z;

    openLocalQuat[i4] = pt.openLocalQuat.x;
    openLocalQuat[i4 + 1] = pt.openLocalQuat.y;
    openLocalQuat[i4 + 2] = pt.openLocalQuat.z;
    openLocalQuat[i4 + 3] = pt.openLocalQuat.w;

    // 3. COLOR & TIMING
    colors[i3] = pt.color.r;
    colors[i3 + 1] = pt.color.g;
    colors[i3 + 2] = pt.color.b;

    const partKind = pt.partId === 3 ? 0.0 : pt.partId === 4 ? 1.0 : 2.0;
    const textLenScale = THREE.MathUtils.clamp(
      0.86 + Math.min(18, LANGUAGE_DATA[langIdx].text.length) * 0.017,
      0.86,
      1.16
    );

    timing[i4] = rng(); // seed
    timing[i4 + 1] = 0.215 * pt.scaleWeight * textLenScale; // baseScale
    timing[i4 + 2] = partKind; // 0=stem, 1=leaves, 2=sepals/petals
    timing[i4 + 3] = pt.petalDelay;

    bloomCtrl[i2] = pt.petalDuration;
    bloomCtrl[i2 + 1] = pt.layerOrder;
  }

  return {
    count,
    scatterPos,
    scatterQuat,
    budLocalPos,
    budLocalQuat,
    openLocalPos,
    openLocalQuat,
    pivotPos,
    hingeAxisAngle,
    timing,
    bloomCtrl,
    colors,
    uvRects,
    langIndices,
    partIds,
  };
}

function thetaOffset(angle: number, idx: number): number {
  return angle + (idx % 11) * 0.03;
}

export const PART_LABELS: Record<RosePartId, string> = {
  0: 'Inner Spiral Petals',
  1: 'Layered Rose Petals',
  2: 'Calyx Sepals',
  3: 'Curved Stem',
  4: 'Compound Rose Leaves',
};
