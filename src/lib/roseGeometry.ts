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
  petals: 13600,
  sepals: 1000,
  stem: 2600,
  leaves: 2586,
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

// Rose color palette
const COL_DEEP_CRIMSON = new THREE.Color('#d61c4e');
const COL_DARK_CRIMSON = new THREE.Color('#9e113a');
const COL_ROSE_PRIMARY = new THREE.Color('#ff4d8d');
const COL_ROSE_WARM = new THREE.Color('#ff85a2');
const COL_ROSE_BLUSH = new THREE.Color('#ffb3c6');
const COL_DUSTY_PINK = new THREE.Color('#e87ea1');

const COL_STEM_DEEP = new THREE.Color('#2d6a4f');
const COL_STEM_MID = new THREE.Color('#52b788');
const COL_STEM_LIGHT = new THREE.Color('#74c69d');

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~137.507764°
const FLOWER_CENTER_Y = 1.65;

export interface SampledRosePoint {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  color: THREE.Color;
  partId: RosePartId;
  layerOrder: number; // 0 (center) -> 1 (outermost)
  scaleWeight: number;
}

// Reusable scratch vectors to avoid GC pressure during geometry generation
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
 * Evaluates a single parametric rose petal in local petal space, then rotates & places
 * it in the flower head according to phyllotaxis angle & layer index.
 */
function evalPetalPoint(
  u: number, // -1..1 across width
  v: number, // 0..1 base to tip
  petalIdx: number,
  totalPetals: number,
  isCenterCup: boolean,
  petalSeed: number,
  outPos: THREE.Vector3
) {
  const layerT = petalIdx / Math.max(1, totalPetals - 1); // 0 = innermost, 1 = outermost

  // Petal dimensions grow smoothly outward
  const widthScale = isCenterCup
    ? 0.34 + layerT * 0.42
    : 0.72 + layerT * 1.15;
  const heightScale = isCenterCup
    ? 0.92 + layerT * 0.45
    : 1.32 + layerT * 1.05;

  // Organic petal silhouette: narrower base, lush rounded upper lobe, slight heart notch/wave
  const silhouette = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.72)), 0.85);
  const edgeWave =
    1.0 +
    0.06 * Math.sin(v * 9.0 + petalSeed * 6.28) +
    0.035 * Math.cos(u * 5.0 + petalSeed * 12.0);
  const x = u * widthScale * silhouette * edgeWave;

  // Vertical rise + gentle natural height undulation along upper edge
  const tipNotch = Math.pow(v, 3.0) * (0.06 * Math.cos(u * Math.PI * 1.5 + petalSeed * 4.0));
  const yLocal = v * heightScale - tipNotch;

  // Cupping curvature across U + S-curve radial flare/recurve along V
  const cupDepth = (1.0 - layerT * 0.35) * 0.42 * (u * u) * Math.sin(Math.PI * Math.min(1, v * 1.1));
  const outwardTilt = isCenterCup
    ? 0.14 + layerT * 0.24
    : 0.36 + Math.pow(layerT, 0.85) * 1.15;

  // Classic garden rose petal tip recurve (inner petals curl inward, outer petals curl gracefully outward)
  const tipRecurve = isCenterCup
    ? -0.22 * Math.pow(v, 2.2)
    : (0.48 * Math.pow(v, 2.6) - 0.14 * Math.sin(v * Math.PI)) * (0.35 + layerT * 0.9);

  const radialOffset = isCenterCup
    ? 0.12 + layerT * 0.34
    : 0.40 + Math.pow(layerT, 1.05) * 1.55;

  // Tilt angle from vertical
  const tilt = outwardTilt * Math.pow(v, 0.85);
  const r = radialOffset + Math.sin(tilt) * yLocal + tipRecurve - cupDepth * 0.6;
  const y =
    FLOWER_CENTER_Y -
    0.48 +
    Math.cos(tilt * 0.78) * yLocal -
    layerT * 0.28 +
    0.04 * Math.sin(u * 3.1 + petalSeed * 7.0);

  // Subtle wrap-around arc in azimuth for natural overlapping embrace
  const wrapAngle = u * (isCenterCup ? 0.95 : 0.72 - layerT * 0.18);
  const baseTheta = petalIdx * GOLDEN_ANGLE + petalSeed * 0.25;
  const theta = baseTheta + wrapAngle;

  outPos.set(
    Math.cos(theta) * r + Math.sin(theta) * x * 0.32,
    y,
    Math.sin(theta) * r - Math.cos(theta) * x * 0.32
  );
}

/**
 * Evaluates a point along the organic curved stem spine.
 */
export function createStemCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, FLOWER_CENTER_Y - 0.48, 0.0),
    new THREE.Vector3(0.06, 0.35, -0.05),
    new THREE.Vector3(-0.08, -0.95, 0.06),
    new THREE.Vector3(-0.18, -2.35, 0.12),
    new THREE.Vector3(-0.05, -3.75, 0.04),
    new THREE.Vector3(-0.14, -5.05, -0.04),
  ]);
}

export function generateRosePoints(): SampledRosePoint[] {
  const rng = createSeededRng(22186);
  const points: SampledRosePoint[] = new Array(ROSE_COUNTS.total);
  let writeIdx = 0;

  // --------------------------------------------------------------------------
  // 1. CENTER CUP (Tight spiral rosette core — 2,400 instances)
  // --------------------------------------------------------------------------
  const centerPetalCount = 14;
  for (let i = 0; i < ROSE_COUNTS.centerCup; i++) {
    const petalIdx = i % centerPetalCount;
    const petalSeed = ((petalIdx * 37) % 100) / 100;
    // Bias toward upper rim so bud swirl reads crisply
    const rimBias = rng() < 0.38;
    const u = rimBias ? (rng() * 2 - 1) * 0.95 : (rng() * 2 - 1);
    const v = rimBias ? 0.65 + rng() * 0.35 : Math.pow(rng(), 0.7);

    const pos = new THREE.Vector3();
    evalPetalPoint(u, v, petalIdx, centerPetalCount, true, petalSeed, pos);

    const eps = 0.015;
    evalPetalPoint(Math.min(1, u + eps), v, petalIdx, centerPetalCount, true, petalSeed, _pu);
    evalPetalPoint(u, Math.min(1, v + eps), petalIdx, centerPetalCount, true, petalSeed, _pv);
    _tanU.subVectors(_pu, pos);
    _tanV.subVectors(_pv, pos);
    _normal.crossVectors(_tanU, _tanV);
    if (_normal.lengthSq() < 1e-8) _normal.set(0, 1, 0);

    const quat = new THREE.Quaternion();
    orientToSurface(_tanU, _tanV, _normal, (rng() - 0.5) * 0.25, quat);

    const layerT = petalIdx / (centerPetalCount - 1);
    const color = new THREE.Color();
    // Deep velvety crimson at base, glowing blush pink at upper rim
    _tmpColor.copy(COL_DARK_CRIMSON).lerp(COL_ROSE_PRIMARY, Math.pow(v, 1.1));
    color.copy(_tmpColor).lerp(COL_ROSE_BLUSH, Math.pow(v, 3.0) * (0.45 + 0.4 * layerT));
    color.offsetHSL((rng() - 0.5) * 0.015, (rng() - 0.5) * 0.05, (rng() - 0.5) * 0.05);

    points[writeIdx++] = {
      position: pos,
      quaternion: quat,
      color,
      partId: 0,
      layerOrder: layerT * 0.28,
      scaleWeight: 0.74 + rng() * 0.34,
    };
  }

  // --------------------------------------------------------------------------
  // 2. LAYERED SCULPTURAL PETALS (36 overlapping petals — 13,600 instances)
  // --------------------------------------------------------------------------
  const outerPetalCount = 36;
  for (let i = 0; i < ROSE_COUNTS.petals; i++) {
    // Distribute slightly more particles to larger outer petals for uniform visual density
    const tPetal = Math.pow(rng(), 0.86);
    const petalIdx = Math.min(outerPetalCount - 1, Math.floor(tPetal * outerPetalCount));
    const layerT = petalIdx / (outerPetalCount - 1);
    const petalSeed = ((petalIdx * 53 + 17) % 100) / 100;

    // Sample surface with subtle margin emphasis so petal curves stay sharp
    const edgePick = rng();
    let u = rng() * 2 - 1;
    let v = Math.pow(rng(), 0.72);
    if (edgePick < 0.32) {
      v = 0.76 + rng() * 0.24;
    } else if (edgePick < 0.44) {
      u = (rng() < 0.5 ? -1 : 1) * (0.78 + rng() * 0.22);
    }

    const pos = new THREE.Vector3();
    evalPetalPoint(u, v, petalIdx, outerPetalCount, false, petalSeed, pos);

    const eps = 0.015;
    evalPetalPoint(Math.min(1, u + eps), v, petalIdx, outerPetalCount, false, petalSeed, _pu);
    evalPetalPoint(u, Math.min(1, v + eps), petalIdx, outerPetalCount, false, petalSeed, _pv);
    _tanU.subVectors(_pu, pos);
    _tanV.subVectors(_pv, pos);
    _normal.crossVectors(_tanU, _tanV);
    if (_normal.lengthSq() < 1e-8) _normal.set(0, 1, 0);

    const quat = new THREE.Quaternion();
    orientToSurface(_tanU, _tanV, _normal, (rng() - 0.5) * 0.22, quat);

    const color = new THREE.Color();
    // Base crimson -> vibrant rose -> luminous dusty pink / soft blush rim
    _tmpColor.copy(COL_DEEP_CRIMSON).lerp(COL_ROSE_PRIMARY, Math.min(1, v * 1.15));
    if (v > 0.65) {
      const rimT = (v - 0.65) / 0.35;
      const tipHue = petalIdx % 3 === 0 ? COL_DUSTY_PINK : COL_ROSE_WARM;
      _tmpColor.lerp(tipHue, rimT * 0.75);
      _tmpColor.lerp(COL_ROSE_BLUSH, Math.pow(rimT, 2.0) * (0.35 + layerT * 0.45));
    }
    color.copy(_tmpColor);
    color.offsetHSL((rng() - 0.5) * 0.02, (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.06);

    points[writeIdx++] = {
      position: pos,
      quaternion: quat,
      color,
      partId: 1,
      layerOrder: 0.28 + layerT * 0.72,
      scaleWeight: 0.82 + layerT * 0.26 + rng() * 0.24,
    };
  }

  // --------------------------------------------------------------------------
  // 3. SEPALS / CALYX (5 pointed green sepals cradling bloom base — 1,000)
  // --------------------------------------------------------------------------
  const sepalCount = 5;
  for (let i = 0; i < ROSE_COUNTS.sepals; i++) {
    const sIdx = i % sepalCount;
    const baseAngle = (sIdx / sepalCount) * Math.PI * 2 + 0.35;
    const v = Math.pow(rng(), 0.75); // 0=base at receptacle, 1=pointed tip
    const halfWidth = 0.26 * Math.sin(Math.PI * Math.pow(v, 0.55)) * (1 - v * 0.55);
    const u = (rng() * 2 - 1) * halfWidth;

    const r = 0.24 + v * 1.38;
    const y = FLOWER_CENTER_Y - 0.52 - Math.pow(v, 1.35) * 0.55 + Math.sin(v * Math.PI) * 0.16;
    const theta = baseAngle + u * 0.38;

    const pos = new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);

    _tanU.set(-Math.sin(theta), 0, Math.cos(theta));
    _tanV.set(Math.cos(theta), -0.45 * v, Math.sin(theta)).normalize();
    _normal.crossVectors(_tanU, _tanV).normalize();

    const quat = new THREE.Quaternion();
    orientToSurface(_tanU, _tanV, _normal, (rng() - 0.5) * 0.2, quat);

    const color = new THREE.Color().copy(COL_STEM_DEEP).lerp(COL_STEM_MID, v * 0.8);
    if (v > 0.75) {
      color.lerp(COL_STEM_LIGHT, (v - 0.75) * 2.5);
    }
    color.offsetHSL((rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.05);

    points[writeIdx++] = {
      position: pos,
      quaternion: quat,
      color,
      partId: 2,
      layerOrder: 0.15 + v * 0.2,
      scaleWeight: 0.76 + rng() * 0.28,
    };
  }

  // --------------------------------------------------------------------------
  // 4. CURVED STEM + RECEPTACLE + THORNS (2,600 instances)
  // --------------------------------------------------------------------------
  const stemCurve = createStemCurve();
  const thornTs = [0.22, 0.44, 0.64, 0.82];
  const thornAngles = [0.4, 2.5, -1.2, 1.6];

  for (let i = 0; i < ROSE_COUNTS.stem; i++) {
    const isThorn = i >= ROSE_COUNTS.stem - 120;
    if (isThorn) {
      const thornIdx = i % thornTs.length;
      const t = thornTs[thornIdx];
      const basePos = stemCurve.getPointAt(t);
      const tangent = stemCurve.getTangentAt(t).normalize();
      const refUp = new THREE.Vector3(1, 0, 0);
      const side = new THREE.Vector3().crossVectors(tangent, refUp).normalize();
      const binorm = new THREE.Vector3().crossVectors(side, tangent).normalize();
      const ang = thornAngles[thornIdx];
      const radialDir = side.clone().multiplyScalar(Math.cos(ang)).addScaledVector(binorm, Math.sin(ang));

      const k = rng(); // 0=base of thorn, 1=tip
      const thornPos = basePos
        .clone()
        .addScaledVector(radialDir, 0.12 + k * 0.24)
        .addScaledVector(tangent, -k * 0.08 + (rng() - 0.5) * 0.04 * (1 - k));
      thornPos.addScaledVector(binorm, (rng() - 0.5) * 0.04 * (1 - k));

      const quat = new THREE.Quaternion();
      orientToSurface(radialDir, tangent, binorm, 0, quat);
      const color = new THREE.Color().copy(COL_STEM_DEEP).lerp(COL_ROSE_BLUSH, k * 0.35);

      points[writeIdx++] = {
        position: thornPos,
        quaternion: quat,
        color,
        partId: 3,
        layerOrder: t,
        scaleWeight: 0.65 + (1 - k) * 0.2,
      };
      continue;
    }

    const t = Math.pow(rng(), 0.96); // 0=top receptacle, 1=bottom stem tip
    const spine = stemCurve.getPointAt(t);
    const tangent = stemCurve.getTangentAt(t).normalize();

    const ref = Math.abs(tangent.x) < 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const orthoA = new THREE.Vector3().crossVectors(tangent, ref).normalize();
    const orthoB = new THREE.Vector3().crossVectors(orthoA, tangent).normalize();

    // Receptacle flare near t=0, slender stem below
    const receptacleBulge = t < 0.09 ? Math.sin((t / 0.09) * Math.PI) * 0.16 : 0;
    const radius = 0.145 - t * 0.035 + receptacleBulge;
    const phi = rng() * Math.PI * 2;

    const normal = orthoA
      .clone()
      .multiplyScalar(Math.cos(phi))
      .addScaledVector(orthoB, Math.sin(phi))
      .normalize();

    const pos = spine.clone().addScaledVector(normal, radius);
    const tanU = new THREE.Vector3().crossVectors(normal, tangent).normalize();

    const quat = new THREE.Quaternion();
    orientToSurface(tanU, tangent, normal, (rng() - 0.5) * 0.25, quat);

    const color = new THREE.Color();
    color.copy(COL_STEM_DEEP).lerp(COL_STEM_MID, 0.35 + 0.5 * Math.sin(phi * 2 + t * 5));
    if (rng() < 0.18) {
      color.lerp(COL_STEM_LIGHT, 0.45);
    }
    color.offsetHSL((rng() - 0.5) * 0.015, 0, (rng() - 0.5) * 0.05);

    points[writeIdx++] = {
      position: pos,
      quaternion: quat,
      color,
      partId: 3,
      layerOrder: t,
      scaleWeight: 0.72 + rng() * 0.28,
    };
  }

  // --------------------------------------------------------------------------
  // 5. TWO ORGANIC SERRATED VEINED LEAVES (2,586 instances)
  // --------------------------------------------------------------------------
  const leafConfigs = [
    {
      count: 1340,
      stemT: 0.36, // upper-left leaf
      yaw: Math.PI * 0.92,
      pitch: 0.34,
      roll: 0.22,
      length: 2.15,
      width: 1.05,
    },
    {
      count: 1246,
      stemT: 0.58, // lower-right leaf
      yaw: -Math.PI * 0.14,
      pitch: 0.42,
      roll: -0.24,
      length: 1.95,
      width: 0.95,
    },
  ];

  for (const cfg of leafConfigs) {
    const attach = stemCurve.getPointAt(cfg.stemT);
    const leafRot = new THREE.Euler(cfg.pitch, cfg.yaw, cfg.roll, 'YXZ');
    const leafQuat = new THREE.Quaternion().setFromEuler(leafRot);

    for (let i = 0; i < cfg.count; i++) {
      const mode = rng();
      let v = Math.pow(rng(), 0.85); // 0=petiole base, 1=tip
      let u = rng() * 2 - 1; // -1..1 across leaf width
      let isVein = false;

      if (mode < 0.1) {
        // Petiole + central midrib vein
        u = (rng() - 0.5) * 0.06;
        isVein = true;
      } else if (mode < 0.24) {
        // Lateral diagonal veins (5 pairs)
        const pairIdx = Math.floor(rng() * 5);
        const sideSign = rng() < 0.5 ? -1 : 1;
        const veinStartV = 0.22 + pairIdx * 0.14;
        const s = rng();
        v = Math.min(0.97, veinStartV + s * 0.14);
        u = sideSign * s * 0.86;
        isVein = true;
      } else if (mode < 0.44) {
        // Serrated margin edge emphasis
        v = 0.18 + rng() * 0.81;
        u = (rng() < 0.5 ? -1 : 1) * (0.86 + rng() * 0.14);
      } else {
        v = 0.15 + rng() * 0.84;
      }

      // Leaf blade width profile (petiole for v < 0.16, ovate blade for v >= 0.16)
      let halfW = 0.04;
      if (v >= 0.15) {
        const bv = (v - 0.15) / 0.85;
        const ovate = Math.sin(Math.PI * Math.pow(bv, 0.72));
        // Serrated teeth along outer margin
        const serration = 1.0 + 0.075 * Math.pow(Math.abs(u), 2.0) * Math.sin(bv * Math.PI * 16.0);
        halfW = cfg.width * 0.5 * ovate * serration + 0.025;
      }

      const localX = v * cfg.length;
      const localZ = u * halfW;
      // Natural V-fold along midrib + graceful downward arch toward tip
      const foldY = Math.abs(u) * 0.14 * (v > 0.15 ? 1 : 0);
      const droopY = -0.38 * Math.pow(v, 2.0) + 0.12 * Math.sin(v * Math.PI);
      const localY = foldY + droopY;

      _p0.set(localX, localY, localZ).applyQuaternion(leafQuat).add(attach);

      // Compute surface tangent frame in leaf local space
      const vDir = new THREE.Vector3(1, -0.76 * v + 0.12 * Math.PI * Math.cos(v * Math.PI), 0).normalize();
      const uDir = new THREE.Vector3(0, u >= 0 ? 0.14 : -0.14, 1).normalize();
      const nDir = new THREE.Vector3().crossVectors(uDir, vDir).normalize();

      vDir.applyQuaternion(leafQuat);
      uDir.applyQuaternion(leafQuat);
      nDir.applyQuaternion(leafQuat);

      const quat = new THREE.Quaternion();
      orientToSurface(uDir, vDir, nDir, (rng() - 0.5) * 0.18, quat);

      const color = new THREE.Color();
      if (isVein) {
        color.copy(COL_STEM_MID).lerp(COL_STEM_LIGHT, 0.55 + rng() * 0.3);
      } else {
        color.copy(COL_STEM_DEEP).lerp(COL_STEM_MID, 0.35 + v * 0.45);
        if (Math.abs(u) > 0.82) {
          color.lerp(COL_STEM_LIGHT, 0.38);
        }
      }
      color.offsetHSL((rng() - 0.5) * 0.015, 0, (rng() - 0.5) * 0.05);

      points[writeIdx++] = {
        position: _p0.clone(),
        quaternion: quat,
        color,
        partId: 4,
        layerOrder: cfg.stemT + v * 0.25,
        scaleWeight: isVein ? 0.68 + rng() * 0.2 : 0.78 + rng() * 0.28,
      };
    }
  }

  return points;
}
