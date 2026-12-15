import * as THREE from 'three';
import { LANGUAGE_DATA, TOTAL_INSTANCES, TOTAL_LANGUAGES } from '../data/languageData';
import { createSeededRng, generateRosePoints, ROSE_COUNTS, RosePartId } from './roseGeometry';
import { AtlasUVEntry } from './textureAtlas';

export interface GenerativeParticleBuffers {
  count: number;
  scatterPos: Float32Array;
  scatterQuat: Float32Array;
  stemPos: Float32Array;
  stemQuat: Float32Array;
  flowerPos: Float32Array;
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

  // Deterministic permutation stride so every language is evenly interwoven across all parts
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

    // 1. SCATTER POSITION — deep cosmic 3D cloud with foreground & deep background layers
    const isNearCamera = i % 7 === 0;
    const r = isNearCamera
      ? 2.2 + rng() * 8.0
      : 5.5 + Math.pow(rng(), 0.72) * 20.0;
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);

    const sx = r * Math.sin(phi) * Math.cos(theta);
    const sy = r * Math.cos(phi) * 0.75 + (rng() - 0.5) * 3.0;
    const sz = r * Math.sin(phi) * Math.sin(theta) + (isNearCamera ? 4.5 : 0.0);

    scatterPos[i3] = sx;
    scatterPos[i3 + 1] = sy;
    scatterPos[i3 + 2] = sz;

    tmpEuler.set(
      (rng() - 0.5) * 0.8,
      (rng() - 0.5) * Math.PI * 2,
      (rng() - 0.5) * 0.45
    );
    tmpQuat.setFromEuler(tmpEuler);
    scatterQuat[i4] = tmpQuat.x;
    scatterQuat[i4 + 1] = tmpQuat.y;
    scatterQuat[i4 + 2] = tmpQuat.z;
    scatterQuat[i4 + 3] = tmpQuat.w;

    // 2. FLOWER TARGET POSITION
    flowerPos[i3] = pt.position.x;
    flowerPos[i3 + 1] = pt.position.y;
    flowerPos[i3 + 2] = pt.position.z;

    flowerQuat[i4] = pt.quaternion.x;
    flowerQuat[i4 + 1] = pt.quaternion.y;
    flowerQuat[i4 + 2] = pt.quaternion.z;
    flowerQuat[i4 + 3] = pt.quaternion.w;

    // 3. STEM STAGE TARGET POSITION
    // Stem (3), Leaves (4), and Sepals (2) converge directly into the botanical stem.
    // Petals (1) and CenterCup (0) spiral into a luminous hovering bud halo above the stem.
    const isBotanicalBase = pt.partId === 2 || pt.partId === 3 || pt.partId === 4;
    if (isBotanicalBase) {
      stemPos[i3] = pt.position.x;
      stemPos[i3 + 1] = pt.position.y;
      stemPos[i3 + 2] = pt.position.z;

      stemQuat[i4] = pt.quaternion.x;
      stemQuat[i4 + 1] = pt.quaternion.y;
      stemQuat[i4 + 2] = pt.quaternion.z;
      stemQuat[i4 + 3] = pt.quaternion.w;
    } else {
      const orbitAngle = theta + pt.layerOrder * Math.PI * 2.5;
      const orbitRadius = 1.6 + pt.layerOrder * 5.2 + rng() * 1.8;
      const orbitY = 2.0 + (rng() - 0.35) * 4.2 + pt.layerOrder * 1.4;
      stemPos[i3] = Math.cos(orbitAngle) * orbitRadius;
      stemPos[i3 + 1] = orbitY;
      stemPos[i3 + 2] = Math.sin(orbitAngle) * orbitRadius;

      tmpEuler.set(
        (rng() - 0.5) * 0.5,
        -orbitAngle + Math.PI * 0.5,
        (rng() - 0.5) * 0.3
      );
      tmpQuat.setFromEuler(tmpEuler);
      stemQuat[i4] = tmpQuat.x;
      stemQuat[i4 + 1] = tmpQuat.y;
      stemQuat[i4 + 2] = tmpQuat.z;
      stemQuat[i4 + 3] = tmpQuat.w;
    }

    // 4. COLOR & META
    colors[i3] = pt.color.r;
    colors[i3 + 1] = pt.color.g;
    colors[i3 + 2] = pt.color.b;

    const textLenScale = THREE.MathUtils.clamp(
      0.85 + Math.min(18, LANGUAGE_DATA[langIdx].text.length) * 0.018,
      0.85,
      1.15
    );

    meta[i4] = rng(); // deterministic seed 0..1
    meta[i4 + 1] = 0.21 * pt.scaleWeight * textLenScale; // world-space quad height
    meta[i4 + 2] = isBotanicalBase ? 0.0 : 1.0; // part group (0=stem/leaves/sepals, 1=flower petals)
    meta[i4 + 3] = pt.layerOrder; // 0..1 stagger order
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
