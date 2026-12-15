import * as THREE from 'three';

export type RosePartId = 0 | 1 | 2 | 3 | 4;
// 0 = centerCup, 1 = petals, 2 = sepals, 3 = stem, 4 = leaves

export interface RoseDistributionCounts {
  centerCup: number;
  petals: number;
  sepals: number;
  stem: number;
  leaves: number;
  total: number;
}

export const ROSE_COUNTS: RoseDistributionCounts = {
  centerCup: 2400,
  petals: 14200,
  sepals: 900,
  stem: 2386,
  leaves: 2300,
  total: 22186,
};

export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Color palette matching luminous crimson/pink rose & emerald stem/leaves
const COL_DEEP_CRIMSON = new THREE.Color('#c9184a');
const COL_ROSE_CORE = new THREE.Color('#ff4d8d');
const COL_ROSE_WARM = new THREE.Color('#ff759f');
const COL_ROSE_BLUSH = new THREE.Color('#ffb3c6');
const COL_CREAM_BLUSH = new THREE.Color('#ffd6e4');
const COL_DUSTY_ROSE = new THREE.Color('#e06c92');

const COL_STEM_DEEP = new THREE.Color('#2d6a4f');
const COL_STEM_MID = new THREE.Color('#52b788');
const COL_STEM_LIGHT = new THREE.Color('#74c69d');

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~137.507764°
const FLOWER_BASE_Y = 1.05;

export interface SampledRosePoint {
  budPosition: THREE.Vector3;
  budQuaternion: THREE.Quaternion;
  openPosition: THREE.Vector3;
  openQuaternion: THREE.Quaternion;
  color: THREE.Color;
  partId: RosePartId;
  layerOrder: number; // 0 (innermost) -> 1 (outermost)
  scaleWeight: number;
}

// Reusable scratch math objects
const _p0 = new THREE.Vector3();
const _pu = new THREE.Vector3();
const _pv = new THREE.Vector3();
const _tanU = new THREE.Vector3();
const _tanV = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpColor = new THREE.Color();

function orientToSurface(
  tangentU: THREE.Vector3,
  tangentV: THREE.Vector3,
  normal: THREE.Vector3,
  twistAngle: number,
  outQuat: THREE.Quaternion
) {
  _tanU.copy(tangentU).normalize();
  _normal.copy(normal).normalize();
  _tanV.crossVectors(_normal, _tanU).normalize();
  if (_tanV.dot(tangentV) < 0) {
    _tanV.negate();
    _normal.negate();
  }
  _tanU.crossVectors(_tanV, _normal).normalize();

  _basisMat.makeBasis(_tanU, _tanV, _normal);
  outQuat.setFromRotationMatrix(_basisMat);

  if (Math.abs(twistAngle) > 0.0001) {
    _tmpQuat.setFromAxisAngle(_normal, twistAngle);
    outQuat.premultiply(_tmpQuat);
  }
}

/**
 * Evaluates a point on a parametric rose petal in either:
 * - bloomMix = 0 -> tight upright closed rosebud
 * - bloomMix = 1 -> lush wide-open unfurled rose
 */
function evalPetalSurface(
  u: number, // -1..1 across petal width
  v: number, // 0..1 base to tip
  petalIdx: number,
  totalPetals: number,
  isCenterCup: boolean,
  petalSeed: number,
  bloomMix: number,
  outPos: THREE.Vector3
) {
  const layerT = petalIdx / Math.max(1, totalPetals - 1);

  // Petal dimensions: outer petals are broad and sweeping
  const widthScale = isCenterCup
    ? 0.36 + layerT * 0.44
    : 0.85 + layerT * 1.48;
  const heightScale = isCenterCup
    ? 1.05 + layerT * 0.38
    : 1.45 + layerT * 1.25;

  // Classic rounded rose-petal silhouette
  const silhouette = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.68)), 0.82);
  const edgeWave =
    1.0 +
    0.04 * Math.sin(v * 8.0 + petalSeed * 6.28) +
    0.025 * Math.cos(u * 4.0 + petalSeed * 10.0);
  const x = u * widthScale * silhouette * edgeWave;

  // Gentle organic top-edge notch / wave
  const tipWave = Math.pow(v, 2.8) * (0.055 * Math.cos(u * Math.PI * 1.4 + petalSeed * 4.0));
  const yLocal = v * heightScale - tipWave;

  // Closed bud angle vs Open bloom angle
  // Closed bud: petals stand upright & hug inward (tilt ~ 0.08..0.32 rad)
  // Open bloom: inner petals cup (~0.35 rad), outer petals sweep wide open (~1.25..1.55 rad!)
  const budTilt = isCenterCup
    ? 0.08 + layerT * 0.14
    : 0.18 + layerT * 0.22;
  const openTilt = isCenterCup
    ? 0.18 + layerT * 0.32
    : 0.42 + Math.pow(layerT, 0.78) * 1.18;

  const tiltMax = THREE.MathUtils.lerp(budTilt, openTilt, bloomMix);

  // Cupping curvature across U
  const cupStrength = THREE.MathUtils.lerp(0.55, 0.32 - layerT * 0.14, bloomMix);
  const cupDepth = cupStrength * (u * u) * Math.sin(Math.PI * Math.min(1, v * 1.05));

  // Bud hugs inward at the top; open bloom flares and curls gracefully outward at tips
  const budInwardCurl = -0.26 * Math.pow(v, 2.0) * (0.5 + layerT * 0.5);
  const openTipRecurve = isCenterCup
    ? -0.14 * Math.pow(v, 2.2)
    : (0.45 * Math.pow(v, 2.5) - 0.10 * Math.sin(v * Math.PI)) * (0.3 + layerT * 0.9);
  const tipCurl = THREE.MathUtils.lerp(budInwardCurl, openTipRecurve, bloomMix);

  const budRadius = isCenterCup ? 0.08 + layerT * 0.22 : 0.22 + layerT * 0.48;
  const openRadius = isCenterCup ? 0.12 + layerT * 0.28 : 0.34 + Math.pow(layerT, 1.05) * 1.38;
  const baseRadius = THREE.MathUtils.lerp(budRadius, openRadius, bloomMix);

  const tilt = tiltMax * Math.pow(v, 0.85);
  const r = Math.max(0.04, baseRadius + Math.sin(tilt) * yLocal + tipCurl - cupDepth * 0.52);
  const y =
    FLOWER_BASE_Y +
    Math.cos(tilt * 0.86) * yLocal -
    bloomMix * layerT * 0.36 +
    0.03 * Math.sin(u * 3.0 + petalSeed * 7.0);

  // Azimuth wrap hugs tightly in bud, opens gracefully in bloom
  const wrapArc = u * THREE.MathUtils.lerp(0.95, isCenterCup ? 0.88 : 0.62 - layerT * 0.12, bloomMix);
  const theta = petalIdx * GOLDEN_ANGLE + petalSeed * 0.2 + wrapArc;

  outPos.set(
    Math.cos(theta) * r + Math.sin(theta) * x * 0.28,
    y,
    Math.sin(theta) * r - Math.cos(theta) * x * 0.28
  );
}

export function createStemCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, FLOWER_BASE_Y + 0.05, 0.0),
    new THREE.Vector3(0.04, 0.1, -0.04),
    new THREE.Vector3(-0.07, -1.05, 0.05),
    new THREE.Vector3(-0.15, -2.35, 0.1),
    new THREE.Vector3(-0.04, -3.65, 0.03),
    new THREE.Vector3(-0.11, -4.85, -0.04),
  ]);
}

function samplePetalSurfaceFrame(
  u: number,
  v: number,
  petalIdx: number,
  totalPetals: number,
  isCenterCup: boolean,
  petalSeed: number,
  bloomMix: number,
  rngJitter: number,
  outPos: THREE.Vector3,
  outQuat: THREE.Quaternion
) {
  evalPetalSurface(u, v, petalIdx, totalPetals, isCenterCup, petalSeed, bloomMix, outPos);
  const eps = 0.015;
  evalPetalSurface(
    Math.min(1, u + eps),
    v,
    petalIdx,
    totalPetals,
    isCenterCup,
    petalSeed,
    bloomMix,
    _pu
  );
  evalPetalSurface(
    u,
    Math.min(1, v + eps),
    petalIdx,
    totalPetals,
    isCenterCup,
    petalSeed,
    bloomMix,
    _pv
  );
  _tanU.subVectors(_pu, outPos);
  _tanV.subVectors(_pv, outPos);
  _normal.crossVectors(_tanU, _tanV);
  if (_normal.lengthSq() < 1e-8) _normal.set(0, 1, 0);
  orientToSurface(_tanU, _tanV, _normal, rngJitter, outQuat);
}

export function generateRosePoints(): SampledRosePoint[] {
  const rng = createSeededRng(22186);
  const points: SampledRosePoint[] = new Array(ROSE_COUNTS.total);
  let writeIdx = 0;

  // --------------------------------------------------------------------------
  // 1. CENTER ROSETTE CUP (14 tightly woven inner petals — 2,400 instances)
  // --------------------------------------------------------------------------
  const centerPetals = 14;
  const centerPerPetal = Math.floor(ROSE_COUNTS.centerCup / centerPetals);
  for (let p = 0; p < centerPetals; p++) {
    const countForThis =
      p === centerPetals - 1
        ? ROSE_COUNTS.centerCup - centerPerPetal * (centerPetals - 1)
        : centerPerPetal;
    const petalSeed = ((p * 37) % 100) / 100;
    const layerT = p / (centerPetals - 1);

    // Structured calligraphic rows along V and columns across U
    const rows = 13;
    const cols = Math.ceil(countForThis / rows);

    for (let k = 0; k < countForThis; k++) {
      const rIdx = Math.floor(k / cols);
      const cIdx = k % cols;
      const v = THREE.MathUtils.clamp((rIdx + 0.35 + rng() * 0.45) / rows, 0.04, 0.99);
      const rowOffset = (rIdx % 2) * 0.5;
      const u = THREE.MathUtils.clamp(
        ((cIdx + rowOffset + (rng() - 0.5) * 0.25) / Math.max(1, cols)) * 2 - 1,
        -0.99,
        0.99
      );

      const budPos = new THREE.Vector3();
      const budQuat = new THREE.Quaternion();
      const openPos = new THREE.Vector3();
      const openQuat = new THREE.Quaternion();
      const twist = (rng() - 0.5) * 0.14;

      samplePetalSurfaceFrame(u, v, p, centerPetals, true, petalSeed, 0, twist, budPos, budQuat);
      samplePetalSurfaceFrame(u, v, p, centerPetals, true, petalSeed, 1, twist, openPos, openQuat);

      const color = new THREE.Color();
      _tmpColor.copy(COL_DEEP_CRIMSON).lerp(COL_ROSE_CORE, Math.pow(v, 0.95));
      color.copy(_tmpColor).lerp(COL_ROSE_BLUSH, Math.pow(v, 2.4) * (0.45 + 0.4 * layerT));
      color.offsetHSL((rng() - 0.5) * 0.015, (rng() - 0.5) * 0.05, (rng() - 0.5) * 0.04);

      points[writeIdx++] = {
        budPosition: budPos,
        budQuaternion: budQuat,
        openPosition: openPos,
        openQuaternion: openQuat,
        color,
        partId: 0,
        layerOrder: layerT * 0.26,
        scaleWeight: 0.72 + rng() * 0.28,
      };
    }
  }

  // --------------------------------------------------------------------------
  // 2. WOVEN SCULPTURAL PETALS (38 layered petals — 14,200 instances)
  // --------------------------------------------------------------------------
  const outerPetals = 38;
  // Weight particle count slightly higher for larger outer petals so weave density stays uniform
  const rawWeights: number[] = [];
  let totalW = 0;
  for (let p = 0; p < outerPetals; p++) {
    const w = 0.72 + (p / (outerPetals - 1)) * 0.65;
    rawWeights.push(w);
    totalW += w;
  }

  let allocated = 0;
  for (let p = 0; p < outerPetals; p++) {
    const countForThis =
      p === outerPetals - 1
        ? ROSE_COUNTS.petals - allocated
        : Math.round((rawWeights[p] / totalW) * ROSE_COUNTS.petals);
    allocated += countForThis;

    const layerT = p / (outerPetals - 1);
    const petalSeed = ((p * 53 + 17) % 100) / 100;

    // Structured calligraphic rings across each petal give the iconic lacy woven look
    const rows = Math.round(16 + layerT * 8);
    const cols = Math.ceil(countForThis / rows);

    for (let k = 0; k < countForThis; k++) {
      const rIdx = Math.floor(k / cols);
      const cIdx = k % cols;
      // Bias slightly toward upper rim for crisp layered silhouettes
      const vNorm = (rIdx + 0.35 + rng() * 0.38) / rows;
      const v = THREE.MathUtils.clamp(Math.pow(vNorm, 0.88), 0.03, 0.995);
      const rowShift = (rIdx % 2) * 0.5;
      const u = THREE.MathUtils.clamp(
        ((cIdx + rowShift + (rng() - 0.5) * 0.22) / Math.max(1, cols)) * 2 - 1,
        -0.995,
        0.995
      );

      const budPos = new THREE.Vector3();
      const budQuat = new THREE.Quaternion();
      const openPos = new THREE.Vector3();
      const openQuat = new THREE.Quaternion();
      const twist = (rng() - 0.5) * 0.12;

      samplePetalSurfaceFrame(u, v, p, outerPetals, false, petalSeed, 0, twist, budPos, budQuat);
      samplePetalSurfaceFrame(u, v, p, outerPetals, false, petalSeed, 1, twist, openPos, openQuat);

      const color = new THREE.Color();
      _tmpColor.copy(COL_DEEP_CRIMSON).lerp(COL_ROSE_CORE, Math.min(1, v * 1.1));
      if (v > 0.58) {
        const rimT = (v - 0.58) / 0.42;
        const rimTarget = p % 3 === 0 ? COL_DUSTY_ROSE : COL_ROSE_WARM;
        _tmpColor.lerp(rimTarget, rimT * 0.72);
        _tmpColor.lerp(COL_ROSE_BLUSH, Math.pow(rimT, 1.8) * (0.4 + layerT * 0.42));
      }
      if (v > 0.91) {
        _tmpColor.lerp(COL_CREAM_BLUSH, 0.42);
      }
      color.copy(_tmpColor);
      color.offsetHSL((rng() - 0.5) * 0.018, (rng() - 0.5) * 0.05, (rng() - 0.5) * 0.05);

      points[writeIdx++] = {
        budPosition: budPos,
        budQuaternion: budQuat,
        openPosition: openPos,
        openQuaternion: openQuat,
        color,
        partId: 1,
        layerOrder: 0.26 + layerT * 0.74,
        scaleWeight: 0.8 + layerT * 0.24 + rng() * 0.2,
      };
    }
  }

  // --------------------------------------------------------------------------
  // 3. SEPALS / CALYX (5 pointed green sepals cradling bloom base — 900)
  // --------------------------------------------------------------------------
  const sepalCount = 5;
  for (let i = 0; i < ROSE_COUNTS.sepals; i++) {
    const sIdx = i % sepalCount;
    const baseAngle = (sIdx / sepalCount) * Math.PI * 2 + 0.35;
    const v = Math.pow(rng(), 0.75);
    const halfWidth = 0.24 * Math.sin(Math.PI * Math.pow(v, 0.55)) * (1 - v * 0.55);
    const u = (rng() * 2 - 1) * halfWidth;

    // Sepals hug bud slightly tighter before opening slightly
    const evalSepal = (bloomMix: number, outP: THREE.Vector3, outQ: THREE.Quaternion) => {
      const r = 0.2 + v * THREE.MathUtils.lerp(0.85, 1.32, bloomMix);
      const y =
        FLOWER_BASE_Y -
        0.02 +
        THREE.MathUtils.lerp(0.55 * v, -0.45 * Math.pow(v, 1.3), bloomMix) +
        Math.sin(v * Math.PI) * 0.12;
      const theta = baseAngle + u * 0.38;

      outP.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
      _tanU.set(-Math.sin(theta), 0, Math.cos(theta));
      _tanV.set(Math.cos(theta), THREE.MathUtils.lerp(0.6, -0.4 * v, bloomMix), Math.sin(theta)).normalize();
      _normal.crossVectors(_tanU, _tanV).normalize();
      orientToSurface(_tanU, _tanV, _normal, (rng() - 0.5) * 0.16, outQ);
    };

    const budPos = new THREE.Vector3();
    const budQuat = new THREE.Quaternion();
    const openPos = new THREE.Vector3();
    const openQuat = new THREE.Quaternion();
    evalSepal(0, budPos, budQuat);
    evalSepal(1, openPos, openQuat);

    const color = new THREE.Color().copy(COL_STEM_DEEP).lerp(COL_STEM_MID, v * 0.8);
    if (v > 0.72) color.lerp(COL_STEM_LIGHT, (v - 0.72) * 2.2);
    color.offsetHSL((rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.05);

    points[writeIdx++] = {
      budPosition: budPos,
      budQuaternion: budQuat,
      openPosition: openPos,
      openQuaternion: openQuat,
      color,
      partId: 2,
      layerOrder: 0.2 + v * 0.25,
      scaleWeight: 0.75 + rng() * 0.26,
    };
  }

  // --------------------------------------------------------------------------
  // 4. CURVED STEM + THORNS (2,386 instances)
  // --------------------------------------------------------------------------
  const stemCurve = createStemCurve();
  const thornTs = [0.22, 0.44, 0.65, 0.84];
  const thornAngles = [0.4, 2.5, -1.2, 1.6];

  for (let i = 0; i < ROSE_COUNTS.stem; i++) {
    const isThorn = i >= ROSE_COUNTS.stem - 100;
    if (isThorn) {
      const thornIdx = i % thornTs.length;
      const t = thornTs[thornIdx];
      const basePos = stemCurve.getPointAt(t);
      const tangent = stemCurve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(1, 0, 0)).normalize();
      const binorm = new THREE.Vector3().crossVectors(side, tangent).normalize();
      const ang = thornAngles[thornIdx];
      const radialDir = side.clone().multiplyScalar(Math.cos(ang)).addScaledVector(binorm, Math.sin(ang));

      const k = rng();
      const thornPos = basePos
        .clone()
        .addScaledVector(radialDir, 0.12 + k * 0.22)
        .addScaledVector(tangent, -k * 0.08 + (rng() - 0.5) * 0.04 * (1 - k));
      const quat = new THREE.Quaternion();
      orientToSurface(radialDir, tangent, binorm, 0, quat);
      const color = new THREE.Color().copy(COL_STEM_DEEP).lerp(COL_ROSE_BLUSH, k * 0.35);

      points[writeIdx++] = {
        budPosition: thornPos,
        budQuaternion: quat.clone(),
        openPosition: thornPos.clone(),
        openQuaternion: quat,
        color,
        partId: 3,
        layerOrder: t,
        scaleWeight: 0.66 + (1 - k) * 0.2,
      };
      continue;
    }

    const t = Math.pow(rng(), 0.96);
    const spine = stemCurve.getPointAt(t);
    const tangent = stemCurve.getTangentAt(t).normalize();
    const ref = Math.abs(tangent.x) < 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const orthoA = new THREE.Vector3().crossVectors(tangent, ref).normalize();
    const orthoB = new THREE.Vector3().crossVectors(orthoA, tangent).normalize();

    const receptacleBulge = t < 0.09 ? Math.sin((t / 0.09) * Math.PI) * 0.16 : 0;
    const radius = 0.14 - t * 0.03 + receptacleBulge;
    const phi = rng() * Math.PI * 2;

    const normal = orthoA
      .clone()
      .multiplyScalar(Math.cos(phi))
      .addScaledVector(orthoB, Math.sin(phi))
      .normalize();

    const pos = spine.clone().addScaledVector(normal, radius);
    const tanU = new THREE.Vector3().crossVectors(normal, tangent).normalize();

    const quat = new THREE.Quaternion();
    orientToSurface(tanU, tangent, normal, (rng() - 0.5) * 0.22, quat);

    const color = new THREE.Color();
    color.copy(COL_STEM_DEEP).lerp(COL_STEM_MID, 0.35 + 0.5 * Math.sin(phi * 2 + t * 5));
    if (rng() < 0.2) color.lerp(COL_STEM_LIGHT, 0.45);
    color.offsetHSL((rng() - 0.5) * 0.015, 0, (rng() - 0.5) * 0.05);

    points[writeIdx++] = {
      budPosition: pos,
      budQuaternion: quat.clone(),
      openPosition: pos.clone(),
      openQuaternion: quat,
      color,
      partId: 3,
      layerOrder: t,
      scaleWeight: 0.72 + rng() * 0.26,
    };
  }

  // --------------------------------------------------------------------------
  // 5. TWO ORGANIC SERRATED VEINED LEAVES (2,300 instances)
  // --------------------------------------------------------------------------
  const leafConfigs = [
    {
      count: 1180,
      stemT: 0.36,
      yaw: Math.PI * 0.92,
      pitch: 0.32,
      roll: 0.2,
      length: 2.1,
      width: 1.02,
    },
    {
      count: 1120,
      stemT: 0.58,
      yaw: -Math.PI * 0.14,
      pitch: 0.4,
      roll: -0.22,
      length: 1.9,
      width: 0.94,
    },
  ];

  for (const cfg of leafConfigs) {
    const attach = stemCurve.getPointAt(cfg.stemT);
    const leafRot = new THREE.Euler(cfg.pitch, cfg.yaw, cfg.roll, 'YXZ');
    const leafQuat = new THREE.Quaternion().setFromEuler(leafRot);

    for (let i = 0; i < cfg.count; i++) {
      const mode = rng();
      let v = Math.pow(rng(), 0.85);
      let u = rng() * 2 - 1;
      let isVein = false;

      if (mode < 0.12) {
        u = (rng() - 0.5) * 0.05;
        isVein = true;
      } else if (mode < 0.26) {
        const pairIdx = Math.floor(rng() * 5);
        const sideSign = rng() < 0.5 ? -1 : 1;
        const veinStartV = 0.22 + pairIdx * 0.14;
        const s = rng();
        v = Math.min(0.97, veinStartV + s * 0.14);
        u = sideSign * s * 0.86;
        isVein = true;
      } else if (mode < 0.44) {
        v = 0.18 + rng() * 0.81;
        u = (rng() < 0.5 ? -1 : 1) * (0.86 + rng() * 0.14);
      } else {
        v = 0.15 + rng() * 0.84;
      }

      let halfW = 0.04;
      if (v >= 0.15) {
        const bv = (v - 0.15) / 0.85;
        const ovate = Math.sin(Math.PI * Math.pow(bv, 0.72));
        const serration = 1.0 + 0.075 * Math.pow(Math.abs(u), 2.0) * Math.sin(bv * Math.PI * 16.0);
        halfW = cfg.width * 0.5 * ovate * serration + 0.025;
      }

      const localX = v * cfg.length;
      const localZ = u * halfW;
      const foldY = Math.abs(u) * 0.14 * (v > 0.15 ? 1 : 0);
      const droopY = -0.36 * Math.pow(v, 2.0) + 0.11 * Math.sin(v * Math.PI);
      const localY = foldY + droopY;

      _p0.set(localX, localY, localZ).applyQuaternion(leafQuat).add(attach);

      const vDir = new THREE.Vector3(1, -0.72 * v + 0.11 * Math.PI * Math.cos(v * Math.PI), 0).normalize();
      const uDir = new THREE.Vector3(0, u >= 0 ? 0.14 : -0.14, 1).normalize();
      const nDir = new THREE.Vector3().crossVectors(uDir, vDir).normalize();

      vDir.applyQuaternion(leafQuat);
      uDir.applyQuaternion(leafQuat);
      nDir.applyQuaternion(leafQuat);

      const quat = new THREE.Quaternion();
      orientToSurface(uDir, vDir, nDir, (rng() - 0.5) * 0.16, quat);

      const color = new THREE.Color();
      if (isVein) {
        color.copy(COL_STEM_MID).lerp(COL_STEM_LIGHT, 0.55 + rng() * 0.3);
      } else {
        color.copy(COL_STEM_DEEP).lerp(COL_STEM_MID, 0.35 + v * 0.45);
        if (Math.abs(u) > 0.82) color.lerp(COL_STEM_LIGHT, 0.38);
      }
      color.offsetHSL((rng() - 0.5) * 0.015, 0, (rng() - 0.5) * 0.05);

      points[writeIdx++] = {
        budPosition: _p0.clone(),
        budQuaternion: quat.clone(),
        openPosition: _p0.clone(),
        openQuaternion: quat,
        color,
        partId: 4,
        layerOrder: cfg.stemT + v * 0.25,
        scaleWeight: isVein ? 0.68 + rng() * 0.18 : 0.78 + rng() * 0.25,
      };
    }
  }

  return points;
}
