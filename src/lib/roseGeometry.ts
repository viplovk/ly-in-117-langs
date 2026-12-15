import * as THREE from 'three';

export type RosePartId = 0 | 1 | 2 | 3 | 4;
// 0 = innerScrollPetals, 1 = midAndOuterPetals, 2 = sepals, 3 = stem, 4 = compoundLeaves

export const ROSE_COUNTS = {
  innerPetals: 3200,
  outerPetals: 13200,
  sepals: 1000,
  stem: 2386,
  leaves: 2400,
  total: 22186,
} as const;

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

// Velvety crimson-to-luminous-rose palette inspired by a real hybrid-tea rose
const COL_DEEP_BURGUNDY = new THREE.Color('#4a0418');
const COL_DARK_CRIMSON = new THREE.Color('#8f0b2f');
const COL_ROSE_CRIMSON = new THREE.Color('#d61c4e');
const COL_ROSE_BRIGHT = new THREE.Color('#ff3d7f');
const COL_ROSE_WARM = new THREE.Color('#ff85a2');
const COL_ROSE_BLUSH = new THREE.Color('#ffb3c6');

const COL_STEM_DEEP = new THREE.Color('#24553d');
const COL_STEM_MID = new THREE.Color('#40916c');
const COL_STEM_LIGHT = new THREE.Color('#74c69d');

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // 137.507764°
export const RECEPTACLE_Y = 0.98;

export interface PivotedRosePoint {
  // Position & orientation in petal-local space (relative to petal pivot) when bud is closed
  budLocalPos: THREE.Vector3;
  budLocalQuat: THREE.Quaternion;
  // Position & orientation in petal-local space when petal lip curls/reflexes open
  openLocalPos: THREE.Vector3;
  openLocalQuat: THREE.Quaternion;
  // Independent petal hinge pivot in world space
  pivotPos: THREE.Vector3;
  // Hinge rotation axis in world space (tangent to receptacle rim)
  hingeAxis: THREE.Vector3;
  // Total outward hinge angle (radians) from closed bud -> open bloom
  hingeAngle: number;
  // Per-petal timing & organic variation
  petalDelay: number; // 0..0.72
  petalDuration: number; // 0.32..0.55
  color: THREE.Color;
  partId: RosePartId;
  layerOrder: number; // 0..1
  scaleWeight: number;
}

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

export function createStemCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, RECEPTACLE_Y + 0.02, 0.0),
    new THREE.Vector3(0.05, 0.12, -0.04),
    new THREE.Vector3(-0.08, -1.05, 0.06),
    new THREE.Vector3(-0.16, -2.35, 0.11),
    new THREE.Vector3(-0.05, -3.7, 0.03),
    new THREE.Vector3(-0.12, -4.95, -0.04),
  ]);
}

/**
 * Evaluates a curved rose petal in WORLD space anchored around its own hinge pivot
 * (before the rigid hinge rotation around `hingeAxis` is applied!).
 * - localCurl = 0: cupped tightly inward for the closed pointed rosebud
 * - localCurl = 1: upper 35% of the petal gracefully rolls/reflexes backward with a pointed rose lip!
 */
function evalPetalRelativeToPivot(
  u: number, // -1..1 width
  v: number, // 0..1 base-to-tip
  thetaBase: number,
  petalIdx: number,
  totalPetals: number,
  petalSeed: number,
  localCurl: number,
  pivotPos: THREE.Vector3,
  outLocalPos: THREE.Vector3
) {
  const t = petalIdx / Math.max(1, totalPetals - 1); // 0 = innermost heart, 1 = outermost guard petal

  // Tall high-centered rose height profile
  const height = 1.62 + 0.42 * Math.sin(Math.PI * t) - 0.18 * Math.pow(t, 1.8);

  // Broad heart/ovate petal width profile
  const widthProfile = Math.pow(Math.sin(Math.PI * Math.pow(v, 0.65)), 0.78);
  const edgeWave = 1.0 + 0.045 * Math.sin(v * 7.5 + petalSeed * 6.28);
  const arcHalf = (1.32 - 0.54 * Math.pow(t, 0.8)) * widthProfile * edgeWave;

  // Classic imbrication: left edge tucks inside neighbor, right edge overlaps outside
  const imbricate = u * 0.055 * (0.2 + 0.8 * v);

  // Bud belly & inward tip taper vs open reflex curl on the upper 34% of the petal
  const belly = Math.sin(Math.PI * Math.pow(v, 0.72)) * (0.14 + t * 0.24);
  const budInwardTapering = -Math.pow(v, 2.2) * (0.18 + t * 0.28);

  // Reflexed outward roll of upper lip (signature of a real rose petal!)
  const reflexV = Math.max(0, (v - 0.64) / 0.36);
  const reflexOutward = Math.pow(reflexV, 1.55) * (0.12 + Math.pow(t, 0.85) * 0.48) * (0.75 + 0.35 * (1 - u * u));
  const reflexDrop = Math.pow(reflexV, 1.8) * (0.05 + t * 0.28) * (0.65 + 0.35 * u * u);

  // Pointed central rose-petal crest lip (especially on mid/inner petals)
  const pointedLip = Math.pow(v, 2.8) * 0.15 * Math.exp(-3.2 * u * u) * (1.0 - 0.3 * t);

  const radialDist =
    pivotPos.length() === 0 ? 0.08 : Math.hypot(pivotPos.x, pivotPos.z);

  const r = Math.max(
    0.04,
    radialDist +
      belly * (1.0 - 0.25 * localCurl) +
      THREE.MathUtils.lerp(budInwardTapering, reflexOutward, localCurl) +
      imbricate
  );

  const y =
    pivotPos.y +
    v * height +
    pointedLip -
    localCurl * reflexDrop;

  const theta = thetaBase + u * arcHalf;
  outLocalPos.set(
    Math.cos(theta) * r - pivotPos.x,
    y - pivotPos.y,
    Math.sin(theta) * r - pivotPos.z
  );
}

function samplePetalFrame(
  u: number,
  v: number,
  thetaBase: number,
  petalIdx: number,
  totalPetals: number,
  petalSeed: number,
  localCurl: number,
  pivotPos: THREE.Vector3,
  twist: number,
  outPos: THREE.Vector3,
  outQuat: THREE.Quaternion
) {
  evalPetalRelativeToPivot(
    u,
    v,
    thetaBase,
    petalIdx,
    totalPetals,
    petalSeed,
    localCurl,
    pivotPos,
    outPos
  );
  const eps = 0.014;
  evalPetalRelativeToPivot(
    Math.min(1, u + eps),
    v,
    thetaBase,
    petalIdx,
    totalPetals,
    petalSeed,
    localCurl,
    pivotPos,
    _pu
  );
  evalPetalRelativeToPivot(
    u,
    Math.min(1, v + eps),
    thetaBase,
    petalIdx,
    totalPetals,
    petalSeed,
    localCurl,
    pivotPos,
    _pv
  );
  _tanU.subVectors(_pu, outPos);
  _tanV.subVectors(_pv, outPos);
  _normal.crossVectors(_tanU, _tanV);
  if (_normal.lengthSq() < 1e-8) _normal.set(0, 1, 0);
  orientToSurface(_tanU, _tanV, _normal, twist, outQuat);
}

export function generateRosePoints(): PivotedRosePoint[] {
  const rng = createSeededRng(22186);
  const points: PivotedRosePoint[] = new Array(ROSE_COUNTS.total);
  let writeIdx = 0;

  // --------------------------------------------------------------------------
  // 1 & 2. INDEPENDENTLY PIVOTED CURVED ROSE PETALS (46 petals = 16,400 pts)
  // --------------------------------------------------------------------------
  const totalPetals = 46;
  const innerCount = 12; // innerCount petals = inner spiral scroll; remaining 34 = mid & outer petals
  const totalPetalParticles = ROSE_COUNTS.innerPetals + ROSE_COUNTS.outerPetals; // 16,400

  const weights: number[] = [];
  let sumW = 0;
  for (let p = 0; p < totalPetals; p++) {
    const t = p / (totalPetals - 1);
    const w = 0.65 + t * 0.72;
    weights.push(w);
    sumW += w;
  }

  let allocated = 0;
  for (let p = 0; p < totalPetals; p++) {
    const countForThis =
      p === totalPetals - 1
        ? totalPetalParticles - allocated
        : Math.round((weights[p] / sumW) * totalPetalParticles);
    allocated += countForThis;

    const t = p / (totalPetals - 1); // 0 = innermost heart, 1 = outermost guard petal
    const isInner = p < innerCount;
    const petalSeed = ((p * 47 + 19) % 100) / 100;
    const thetaBase = p * GOLDEN_ANGLE + (petalSeed - 0.5) * 0.14;

    // Independent receptacle pivot on the flower base
    const pivotR = 0.08 + Math.pow(t, 1.15) * 0.44;
    const pivotY = RECEPTACLE_Y + 0.04 - t * 0.08;
    const pivotPos = new THREE.Vector3(
      Math.cos(thetaBase) * pivotR,
      pivotY,
      Math.sin(thetaBase) * pivotR
    );

    // Outward hinge axis tangent to the receptacle circle (rotating by +hingeAngle tilts petal outward!)
    // Cross product of radial (cos, 0, sin) and +Y (0, 1, 0) is (sin, 0, -cos) -> right-hand rotation tilts radial outward!
    const hingeAxis = new THREE.Vector3(Math.sin(thetaBase), 0, -Math.cos(thetaBase)).normalize();

    // Physical opening angle per layer:
    // Inner petals stay tall & spiral-cupped (0.14..0.32 rad), mid open gracefully (0.35..0.78 rad),
    // outer guard petals expand wide and curl back (0.82..1.18 rad, never flat!)
    const hingeAngle = isInner
      ? 0.14 + (p / innerCount) * 0.2 + (petalSeed - 0.5) * 0.06
      : 0.34 + Math.pow((p - innerCount) / (totalPetals - innerCount - 1), 0.92) * 0.84 + (petalSeed - 0.5) * 0.09;

    // Inner petals begin unfolding first, middle gradually rotate outward, outer expand & curl back
    const baseDelay = t * 0.54;
    const organicJitter = (petalSeed - 0.5) * 0.11;
    const petalDelay = THREE.MathUtils.clamp(baseDelay + organicJitter, 0.0, 0.68);
    const petalDuration = THREE.MathUtils.clamp(0.36 + (1.0 - t) * 0.08 + (petalSeed - 0.5) * 0.08, 0.28, 0.54);

    // Structured calligraphic rows across the petal surface
    const rows = Math.round(15 + t * 9);
    const cols = Math.ceil(countForThis / rows);

    for (let k = 0; k < countForThis; k++) {
      const rIdx = Math.floor(k / cols);
      const cIdx = k % cols;
      const vNorm = (rIdx + 0.35 + rng() * 0.38) / rows;
      const v = THREE.MathUtils.clamp(Math.pow(vNorm, 0.9), 0.04, 0.995);
      const rowShift = (rIdx % 2) * 0.5;
      const u = THREE.MathUtils.clamp(
        ((cIdx + rowShift + (rng() - 0.5) * 0.22) / Math.max(1, cols)) * 2 - 1,
        -0.99,
        0.99
      );

      const budLocalPos = new THREE.Vector3();
      const budLocalQuat = new THREE.Quaternion();
      const openLocalPos = new THREE.Vector3();
      const openLocalQuat = new THREE.Quaternion();
      const twist = (rng() - 0.5) * 0.1;

      samplePetalFrame(u, v, thetaBase, p, totalPetals, petalSeed, 0, pivotPos, twist, budLocalPos, budLocalQuat);
      samplePetalFrame(u, v, thetaBase, p, totalPetals, petalSeed, 1, pivotPos, twist, openLocalPos, openLocalQuat);

      // Rich velvety crimson shading: dark burgundy deep inside, glowing rose along curled upper rims
      const color = new THREE.Color();
      _tmpColor.copy(COL_DEEP_BURGUNDY).lerp(COL_DARK_CRIMSON, Math.min(1, v * 1.4));
      if (v > 0.35) {
        _tmpColor.lerp(COL_ROSE_CRIMSON, Math.min(1, (v - 0.35) / 0.42));
      }
      if (v > 0.72) {
        const rimT = (v - 0.72) / 0.28;
        _tmpColor.lerp(COL_ROSE_BRIGHT, rimT * 0.72);
        _tmpColor.lerp(COL_ROSE_WARM, Math.pow(rimT, 1.9) * (0.45 + 0.35 * t));
      }
      if (v > 0.92) {
        _tmpColor.lerp(COL_ROSE_BLUSH, 0.42);
      }
      color.copy(_tmpColor);
      color.offsetHSL((rng() - 0.5) * 0.015, (rng() - 0.5) * 0.04, (rng() - 0.5) * 0.04);

      points[writeIdx++] = {
        budLocalPos,
        budLocalQuat,
        openLocalPos,
        openLocalQuat,
        pivotPos: pivotPos.clone(),
        hingeAxis: hingeAxis.clone(),
        hingeAngle,
        petalDelay,
        petalDuration,
        color,
        partId: isInner ? 0 : 1,
        layerOrder: t,
        scaleWeight: 0.78 + t * 0.2 + rng() * 0.2,
      };
    }
  }

  // --------------------------------------------------------------------------
  // 3. CALYX SEPALS (5 pointed green sepals cradling the rose belly — 1,000 pts)
  // --------------------------------------------------------------------------
  const sepalCount = 5;
  for (let i = 0; i < ROSE_COUNTS.sepals; i++) {
    const sIdx = i % sepalCount;
    const baseAngle = (sIdx / sepalCount) * Math.PI * 2 + 0.35;
    const v = Math.pow(rng(), 0.78);
    const halfWidth = 0.25 * Math.sin(Math.PI * Math.pow(v, 0.55)) * (1 - v * 0.55);
    const u = (rng() * 2 - 1) * halfWidth;

    const pivotPos = new THREE.Vector3(Math.cos(baseAngle) * 0.22, RECEPTACLE_Y - 0.04, Math.sin(baseAngle) * 0.22);
    const hingeAxis = new THREE.Vector3(Math.sin(baseAngle), 0, -Math.cos(baseAngle)).normalize();

    const r = 0.24 + v * 0.62;
    const y = RECEPTACLE_Y - 0.04 + v * 0.92 - Math.pow(v, 2.0) * 0.28;
    const theta = baseAngle + u * 0.36;
    const localPos = new THREE.Vector3(
      Math.cos(theta) * r - pivotPos.x,
      y - pivotPos.y,
      Math.sin(theta) * r - pivotPos.z
    );

    _tanU.set(-Math.sin(theta), 0, Math.cos(theta));
    _tanV.set(Math.cos(theta), 0.75 - 0.65 * v, Math.sin(theta)).normalize();
    _normal.crossVectors(_tanU, _tanV).normalize();
    const localQuat = new THREE.Quaternion();
    orientToSurface(_tanU, _tanV, _normal, (rng() - 0.5) * 0.15, localQuat);

    const color = new THREE.Color().copy(COL_STEM_DEEP).lerp(COL_STEM_MID, v * 0.8);
    if (v > 0.72) color.lerp(COL_STEM_LIGHT, (v - 0.72) * 2.1);

    points[writeIdx++] = {
      budLocalPos: localPos,
      budLocalQuat: localQuat.clone(),
      openLocalPos: localPos.clone(),
      openLocalQuat: localQuat,
      pivotPos,
      hingeAxis,
      hingeAngle: 0.92, // Sepals fold back downward as outer petals open
      petalDelay: 0.22,
      petalDuration: 0.45,
      color,
      partId: 2,
      layerOrder: 0.4 + v * 0.3,
      scaleWeight: 0.75 + rng() * 0.24,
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
      const color = new THREE.Color().copy(COL_STEM_DEEP).lerp(COL_ROSE_BLUSH, k * 0.32);

      points[writeIdx++] = {
        budLocalPos: thornPos,
        budLocalQuat: quat.clone(),
        openLocalPos: thornPos.clone(),
        openLocalQuat: quat,
        pivotPos: new THREE.Vector3(0, 0, 0),
        hingeAxis: new THREE.Vector3(0, 1, 0),
        hingeAngle: 0,
        petalDelay: 0,
        petalDuration: 1,
        color,
        partId: 3,
        layerOrder: 1 - t,
        scaleWeight: 0.66 + (1 - k) * 0.18,
      };
      continue;
    }

    const t = Math.pow(rng(), 0.96);
    const spine = stemCurve.getPointAt(t);
    const tangent = stemCurve.getTangentAt(t).normalize();
    const ref = Math.abs(tangent.x) < 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const orthoA = new THREE.Vector3().crossVectors(tangent, ref).normalize();
    const orthoB = new THREE.Vector3().crossVectors(orthoA, tangent).normalize();

    const receptacleBulge = t < 0.09 ? Math.sin((t / 0.09) * Math.PI) * 0.17 : 0;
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
    if (rng() < 0.22) color.lerp(COL_STEM_LIGHT, 0.45);
    color.offsetHSL((rng() - 0.5) * 0.015, 0, (rng() - 0.5) * 0.05);

    points[writeIdx++] = {
      budLocalPos: pos,
      budLocalQuat: quat.clone(),
      openLocalPos: pos.clone(),
      openLocalQuat: quat,
      pivotPos: new THREE.Vector3(0, 0, 0),
      hingeAxis: new THREE.Vector3(0, 1, 0),
      hingeAngle: 0,
      petalDelay: 0,
      petalDuration: 1,
      color,
      partId: 3,
      layerOrder: 1 - t, // Bottom forms up to receptacle
      scaleWeight: 0.72 + rng() * 0.26,
    };
  }

  // --------------------------------------------------------------------------
  // 5. TWO COMPOUND PINNATE ROSE LEAF BRANCHES (2,400 instances)
  //    Each branch has a central terminal leaflet + 2 lateral opposite leaflets
  // --------------------------------------------------------------------------
  const branches = [
    {
      stemT: 0.34,
      yaw: Math.PI * 0.88,
      pitch: 0.26,
      roll: 0.18,
      leaflets: [
        { count: 620, offset: new THREE.Vector3(0.55, 0.0, 0.0), yaw: 0.0, len: 1.55, wid: 0.88 },
        { count: 310, offset: new THREE.Vector3(0.26, 0.0, 0.08), yaw: 0.92, len: 0.98, wid: 0.58 },
        { count: 310, offset: new THREE.Vector3(0.26, 0.0, -0.08), yaw: -0.92, len: 0.98, wid: 0.58 },
      ],
    },
    {
      stemT: 0.56,
      yaw: -Math.PI * 0.12,
      pitch: 0.34,
      roll: -0.2,
      leaflets: [
        { count: 580, offset: new THREE.Vector3(0.5, 0.0, 0.0), yaw: 0.0, len: 1.42, wid: 0.82 },
        { count: 290, offset: new THREE.Vector3(0.24, 0.0, 0.08), yaw: 0.9, len: 0.9, wid: 0.54 },
        { count: 290, offset: new THREE.Vector3(0.24, 0.0, -0.08), yaw: -0.9, len: 0.9, wid: 0.54 },
      ],
    },
  ];

  for (const branch of branches) {
    const attach = stemCurve.getPointAt(branch.stemT);
    const branchQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(branch.pitch, branch.yaw, branch.roll, 'YXZ')
    );

    for (const lf of branch.leaflets) {
      const lfQuat = branchQuat.clone().multiply(
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, lf.yaw, 0))
      );

      for (let i = 0; i < lf.count; i++) {
        const mode = rng();
        let v = Math.pow(rng(), 0.84);
        let u = rng() * 2 - 1;
        let isVein = false;

        if (mode < 0.14) {
          u = (rng() - 0.5) * 0.06;
          isVein = true;
        } else if (mode < 0.28) {
          const pairIdx = Math.floor(rng() * 5);
          const sideSign = rng() < 0.5 ? -1 : 1;
          const s = rng();
          v = Math.min(0.97, 0.18 + pairIdx * 0.14 + s * 0.13);
          u = sideSign * s * 0.86;
          isVein = true;
        } else if (mode < 0.45) {
          v = 0.12 + rng() * 0.87;
          u = (rng() < 0.5 ? -1 : 1) * (0.86 + rng() * 0.14);
        } else {
          v = 0.08 + rng() * 0.91;
        }

        const ovate = Math.sin(Math.PI * Math.pow(v, 0.68));
        const serration = 1.0 + 0.075 * Math.pow(Math.abs(u), 2.0) * Math.sin(v * Math.PI * 16.0);
        const halfW = lf.wid * 0.5 * ovate * serration + 0.02;

        const localX = v * lf.len;
        const localZ = u * halfW;
        const localY = Math.abs(u) * 0.11 - 0.26 * Math.pow(v, 2.0) + 0.08 * Math.sin(v * Math.PI);

        const worldPos = new THREE.Vector3(localX, localY, localZ)
          .applyQuaternion(lfQuat)
          .add(lf.offset.clone().applyQuaternion(branchQuat))
          .add(attach);

        const vDir = new THREE.Vector3(1, -0.52 * v + 0.08 * Math.PI * Math.cos(v * Math.PI), 0).normalize();
        const uDir = new THREE.Vector3(0, u >= 0 ? 0.11 : -0.11, 1).normalize();
        const nDir = new THREE.Vector3().crossVectors(uDir, vDir).normalize();
        vDir.applyQuaternion(lfQuat);
        uDir.applyQuaternion(lfQuat);
        nDir.applyQuaternion(lfQuat);

        const quat = new THREE.Quaternion();
        orientToSurface(uDir, vDir, nDir, (rng() - 0.5) * 0.15, quat);

        const color = new THREE.Color();
        if (isVein) {
          color.copy(COL_STEM_MID).lerp(COL_STEM_LIGHT, 0.55 + rng() * 0.3);
        } else {
          color.copy(COL_STEM_DEEP).lerp(COL_STEM_MID, 0.35 + v * 0.45);
          if (Math.abs(u) > 0.82) color.lerp(COL_STEM_LIGHT, 0.36);
        }
        color.offsetHSL((rng() - 0.5) * 0.015, 0, (rng() - 0.5) * 0.05);

        points[writeIdx++] = {
          budLocalPos: worldPos,
          budLocalQuat: quat.clone(),
          openLocalPos: worldPos.clone(),
          openLocalQuat: quat,
          pivotPos: new THREE.Vector3(0, 0, 0),
          hingeAxis: new THREE.Vector3(0, 1, 0),
          hingeAngle: 0,
          petalDelay: 0,
          petalDuration: 1,
          color,
          partId: 4,
          layerOrder: branch.stemT + v * 0.25,
          scaleWeight: isVein ? 0.66 + rng() * 0.16 : 0.76 + rng() * 0.22,
        };
      }
    }
  }

  return points;
}
