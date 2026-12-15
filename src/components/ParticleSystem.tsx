import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { LANGUAGE_DATA } from '../data/languageData';
import { sharedAudioEngine } from '../lib/audioEngine';
import { buildParticleBuffers, PART_LABELS } from '../lib/particlePositions';
import { RosePartId } from '../lib/roseGeometry';
import { createLanguageTextureAtlas } from '../lib/textureAtlas';
import { animationDriver, InspectedPhrase, useExperienceStore } from '../store/experienceStore';

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aScatterPos;
  attribute vec4 aScatterQuat;
  attribute vec3 aBudLocalPos;
  attribute vec4 aBudLocalQuat;
  attribute vec3 aOpenLocalPos;
  attribute vec4 aOpenLocalQuat;
  attribute vec3 aPivotPos;
  attribute vec4 aHingeAxisAngle; // xyz = hingeAxis, w = maxHingeAngle
  attribute vec4 aTiming;         // x = seed, y = baseScale, z = partKind (0=stem,1=leaves,2=bud/sepals), w = petalDelay
  attribute vec2 aBloomCtrl;      // x = petalDuration, y = layerOrder
  attribute vec3 aColor;
  attribute vec4 aUvRect;
  attribute float aInstanceId;

  uniform float uTime;
  uniform float uFormProgress;
  uniform float uBloomProgress;
  uniform float uScatterGlow;
  uniform float uSelectedId;
  uniform float uHoverId;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHighlight;
  varying float vDepth;
  varying float vPartKind;

  float easeInOutCubic(float t) {
    return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;
  }

  vec4 axisAngleToQuat(vec3 axis, float angle) {
    float halfA = angle * 0.5;
    return vec4(axis * sin(halfA), cos(halfA));
  }

  vec4 quatMul(vec4 q1, vec4 q2) {
    return vec4(
      q1.w * q2.xyz + q2.w * q1.xyz + cross(q1.xyz, q2.xyz),
      q1.w * q2.w - dot(q1.xyz, q2.xyz)
    );
  }

  vec4 nlerpQuat(vec4 q1, vec4 q2, float t) {
    vec4 qb = dot(q1, q2) < 0.0 ? -q2 : q2;
    return normalize(mix(q1, qb, t));
  }

  vec3 rotateByQuat(vec3 v, vec4 q) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }

  void main() {
    float seed = aTiming.x;
    float baseScale = aTiming.y;
    float partKind = aTiming.z;
    float petalDelay = aTiming.w;
    float petalDuration = aBloomCtrl.x;
    float layerOrder = aBloomCtrl.y;

    // ------------------------------------------------------------------------
    // PHASE 2: SEQUENCED ROSE FORMATION (stem -> leaves -> closed rosebud)
    // ------------------------------------------------------------------------
    float formDelay = 0.0;
    float formSpan = 0.42;
    if (partKind < 0.5) {
      // Stem forms first (bottom upward)
      formDelay = layerOrder * 0.14 + seed * 0.05;
      formSpan = 0.36;
    } else if (partKind < 1.5) {
      // Compound leaves appear second
      formDelay = 0.22 + layerOrder * 0.16 + seed * 0.06;
      formSpan = 0.36;
    } else {
      // Pink/crimson petals converge toward center & construct closed rosebud
      formDelay = 0.36 + (1.0 - layerOrder) * 0.16 + seed * 0.08;
      formSpan = 0.42;
    }

    float formT = clamp((uFormProgress - formDelay) / formSpan, 0.0, 1.0);
    formT = easeInOutCubic(formT);

    // ------------------------------------------------------------------------
    // PHASE 3: PHYSICAL PETAL-HINGE UNFOLDING AROUND INDEPENDENT PIVOTS
    // ------------------------------------------------------------------------
    float openT = 0.0;
    if (partKind >= 1.5) {
      openT = clamp((uBloomProgress - petalDelay) / max(0.24, petalDuration), 0.0, 1.0);
      openT = easeInOutCubic(openT);
    }

    // Local curved surface morph (tight bud curvature -> reflexed outer lip)
    vec3 localSurfacePos = mix(aBudLocalPos, aOpenLocalPos, openT);
    vec4 localSurfaceQuat = nlerpQuat(aBudLocalQuat, aOpenLocalQuat, openT);

    // Rotate the entire curved petal surface around its independent base hinge pivot
    float angle = aHingeAxisAngle.w * openT;
    vec4 hingeQuat = axisAngleToQuat(aHingeAxisAngle.xyz, angle);
    vec3 rosePos = aPivotPos + rotateByQuat(localSurfacePos, hingeQuat);
    vec4 roseQuat = quatMul(hingeQuat, localSurfaceQuat);

    // Combine Scatter -> Formed/Blooming Rose with graceful inward spiral trajectory
    vec3 pos = mix(aScatterPos, rosePos, formT);
    float arc = sin(formT * 3.14159265) * (partKind < 1.5 ? 0.55 : 1.05);
    float swirl = formT * 1.9 + seed * 6.283185;
    pos.x += cos(swirl) * arc * 0.32;
    pos.z += sin(swirl) * arc * 0.32;

    vec4 q = nlerpQuat(aScatterQuat, roseQuat, formT);

    // Subtle living breathing motion (deep floating in scatter, gentle petal breath when bloomed)
    float phase = seed * 6.2831853;
    float floatAmp = mix(0.26, 0.012, formT);
    pos.x += sin(uTime * 0.42 + phase) * floatAmp;
    pos.y += cos(uTime * 0.36 + phase * 1.3) * floatAmp * 0.85;
    pos.z += sin(uTime * 0.31 + phase * 0.7) * floatAmp;

    if (partKind >= 1.5 && openT > 0.15) {
      float breath = sin(uTime * 0.75 + layerOrder * 3.6 + phase * 0.35) * 0.016 * openT * (0.25 + layerOrder);
      vec2 radialXZ = normalize(pos.xz + vec2(0.0001));
      pos.xz += radialXZ * breath;
      pos.y += cos(uTime * 0.65 + phase) * 0.008 * openT;
    }

    float isSelected = step(abs(aInstanceId - uSelectedId), 0.25);
    float isHovered = step(abs(aInstanceId - uHoverId), 0.25);
    float highlight = max(isSelected, isHovered * 0.85);

    float scatterScaleBoost = mix(1.28, 1.0, formT);
    float finalScale = baseScale * scatterScaleBoost * (1.0 + highlight * 0.45);
    vec3 localQuad = position * finalScale;
    vec3 worldOffset = rotateByQuat(localQuad, q);
    vec3 finalPos = pos + worldOffset;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    vUv = aUvRect.xy + uv * aUvRect.zw;

    // Subtle glowing scatter tint -> velvety crimson/rose/emerald rose colors
    vec3 scatterTint = mix(vec3(0.95, 0.82, 0.89), aColor, 0.42 + uScatterGlow * 0.35);
    vColor = mix(scatterTint, aColor, smoothstep(0.08, 0.82, formT));

    float camDist = -mvPosition.z;
    vDepth = camDist;
    vHighlight = highlight;
    vPartKind = partKind;

    float nearFade = smoothstep(0.18, 0.52, camDist);
    float farFade = 1.0 - smoothstep(19.0, 34.0, camDist);
    float scatterVisibility = mix(0.55 + uScatterGlow * 0.38, 0.98, formT);
    vAlpha = nearFade * farFade * scatterVisibility;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uBloomProgress;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHighlight;
  varying float vDepth;
  varying float vPartKind;

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);

    // Crisp glyph cutout so front petals genuinely occlude dark inner folds while staying lacy
    if (tex.a < 0.22) discard;

    float alpha = smoothstep(0.22, 0.58, tex.a) * vAlpha;
    if (alpha < 0.05) discard;

    float closeSharp = 1.0 - smoothstep(1.2, 5.2, vDepth);
    float emissiveBoost = mix(1.16, 1.38, step(1.5, vPartKind)) + uBloomProgress * 0.16;
    vec3 litColor = vColor * emissiveBoost;

    vec3 highlightTint = vec3(1.0, 0.92, 0.95) * 1.65;
    litColor = mix(litColor, highlightTint, vHighlight * 0.85);
    litColor = mix(litColor, max(litColor, vec3(0.98, 0.86, 0.92)), closeSharp * 0.28);

    gl_FragColor = vec4(litColor * tex.rgb, alpha);
  }
`;

function easeInOutCubicJS(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
}

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _pt = new THREE.Vector3();
const _diff = new THREE.Vector3();
const _hingeQ = new THREE.Quaternion();
const _hingeAxis = new THREE.Vector3();
const _localP = new THREE.Vector3();
const _roseP = new THREE.Vector3();

export function ParticleSystem() {
  const { gl, camera } = useThree();
  const meshRef = useRef<THREE.Mesh>(null);
  const lastHoverCheckRef = useRef(0);
  const lastFocusCheckRef = useRef(0);

  const selectedPhrase = useExperienceStore((s) => s.selectedPhrase);
  const hoveredPhrase = useExperienceStore((s) => s.hoveredPhrase);
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const setSelectedPhrase = useExperienceStore((s) => s.setSelectedPhrase);
  const setHoveredPhrase = useExperienceStore((s) => s.setHoveredPhrase);

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

  const { atlas, buffers, geometry, material } = useMemo(() => {
    const maxTex = gl.capabilities.maxTextureSize || 4096;
    const maxAniso = gl.capabilities.getMaxAnisotropy();
    const targetRes = isMobile || maxTex < 4096 ? 2048 : 4096;

    const createdAtlas = createLanguageTextureAtlas(maxAniso, targetRes);
    const createdBuffers = buildParticleBuffers(createdAtlas.uvEntries);

    const basePlane = new THREE.PlaneGeometry(2.0, 1.0, 1, 1);
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = basePlane.index;
    instGeo.attributes.position = basePlane.attributes.position;
    instGeo.attributes.uv = basePlane.attributes.uv;
    instGeo.instanceCount = createdBuffers.count;

    const instanceIds = new Float32Array(createdBuffers.count);
    for (let i = 0; i < createdBuffers.count; i++) {
      instanceIds[i] = i;
    }

    instGeo.setAttribute('aScatterPos', new THREE.InstancedBufferAttribute(createdBuffers.scatterPos, 3));
    instGeo.setAttribute('aScatterQuat', new THREE.InstancedBufferAttribute(createdBuffers.scatterQuat, 4));
    instGeo.setAttribute('aBudLocalPos', new THREE.InstancedBufferAttribute(createdBuffers.budLocalPos, 3));
    instGeo.setAttribute('aBudLocalQuat', new THREE.InstancedBufferAttribute(createdBuffers.budLocalQuat, 4));
    instGeo.setAttribute('aOpenLocalPos', new THREE.InstancedBufferAttribute(createdBuffers.openLocalPos, 3));
    instGeo.setAttribute('aOpenLocalQuat', new THREE.InstancedBufferAttribute(createdBuffers.openLocalQuat, 4));
    instGeo.setAttribute('aPivotPos', new THREE.InstancedBufferAttribute(createdBuffers.pivotPos, 3));
    instGeo.setAttribute('aHingeAxisAngle', new THREE.InstancedBufferAttribute(createdBuffers.hingeAxisAngle, 4));
    instGeo.setAttribute('aTiming', new THREE.InstancedBufferAttribute(createdBuffers.timing, 4));
    instGeo.setAttribute('aBloomCtrl', new THREE.InstancedBufferAttribute(createdBuffers.bloomCtrl, 2));
    instGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(createdBuffers.colors, 3));
    instGeo.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(createdBuffers.uvRects, 4));
    instGeo.setAttribute('aInstanceId', new THREE.InstancedBufferAttribute(instanceIds, 1));
    instGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 32);

    const shaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: createdAtlas.texture },
        uTime: { value: 0 },
        uFormProgress: { value: 0 },
        uBloomProgress: { value: 0 },
        uScatterGlow: { value: 0.15 },
        uSelectedId: { value: -1 },
        uHoverId: { value: -1 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
    });

    basePlane.dispose();

    return {
      atlas: createdAtlas,
      buffers: createdBuffers,
      geometry: instGeo,
      material: shaderMat,
    };
  }, [gl, isMobile]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      atlas.dispose();
    };
  }, [geometry, material, atlas]);

  const computeParticlePosition = (
    idx: number,
    formP: number,
    bloomP: number,
    out: THREE.Vector3
  ) => {
    const i2 = idx * 2;
    const i3 = idx * 3;
    const i4 = idx * 4;
    const seed = buffers.timing[i4];
    const partKind = buffers.timing[i4 + 2];
    const petalDelay = buffers.timing[i4 + 3];
    const petalDuration = buffers.bloomCtrl[i2];
    const layerOrder = buffers.bloomCtrl[i2 + 1];

    let formDelay = 0;
    let formSpan = 0.42;
    if (partKind < 0.5) {
      formDelay = layerOrder * 0.14 + seed * 0.05;
      formSpan = 0.36;
    } else if (partKind < 1.5) {
      formDelay = 0.22 + layerOrder * 0.16 + seed * 0.06;
      formSpan = 0.36;
    } else {
      formDelay = 0.36 + (1.0 - layerOrder) * 0.16 + seed * 0.08;
      formSpan = 0.42;
    }
    const formT = easeInOutCubicJS(Math.max(0, Math.min(1, (formP - formDelay) / formSpan)));

    let openT = 0;
    if (partKind >= 1.5) {
      openT = easeInOutCubicJS(
        Math.max(0, Math.min(1, (bloomP - petalDelay) / Math.max(0.24, petalDuration)))
      );
    }

    _localP.set(
      buffers.budLocalPos[i3] + (buffers.openLocalPos[i3] - buffers.budLocalPos[i3]) * openT,
      buffers.budLocalPos[i3 + 1] + (buffers.openLocalPos[i3 + 1] - buffers.budLocalPos[i3 + 1]) * openT,
      buffers.budLocalPos[i3 + 2] + (buffers.openLocalPos[i3 + 2] - buffers.budLocalPos[i3 + 2]) * openT
    );

    const maxAngle = buffers.hingeAxisAngle[i4 + 3];
    if (Math.abs(maxAngle * openT) > 0.0001) {
      _hingeAxis.set(
        buffers.hingeAxisAngle[i4],
        buffers.hingeAxisAngle[i4 + 1],
        buffers.hingeAxisAngle[i4 + 2]
      );
      _hingeQ.setFromAxisAngle(_hingeAxis, maxAngle * openT);
      _localP.applyQuaternion(_hingeQ);
    }

    _roseP.set(
      buffers.pivotPos[i3] + _localP.x,
      buffers.pivotPos[i3 + 1] + _localP.y,
      buffers.pivotPos[i3 + 2] + _localP.z
    );

    out.set(
      buffers.scatterPos[i3] + (_roseP.x - buffers.scatterPos[i3]) * formT,
      buffers.scatterPos[i3 + 1] + (_roseP.y - buffers.scatterPos[i3 + 1]) * formT,
      buffers.scatterPos[i3 + 2] + (_roseP.z - buffers.scatterPos[i3 + 2]) * formT
    );
  };

  const findNearestToRay = (
    rayOrigin: THREE.Vector3,
    rayDir: THREE.Vector3,
    maxPerpDist: number
  ): InspectedPhrase | null => {
    const formP = animationDriver.formProgress;
    const bloomP = animationDriver.bloomProgress;

    let bestIdx = -1;
    let bestScore = Infinity;
    let bestX = 0;
    let bestY = 0;
    let bestZ = 0;
    let bestCamDist = 0;

    for (let i = 0; i < buffers.count; i++) {
      computeParticlePosition(i, formP, bloomP, _pt);
      _diff.subVectors(_pt, rayOrigin);
      const along = _diff.dot(rayDir);
      if (along < 0.35 || along > 26.0) continue;

      const perpSq = _diff.lengthSq() - along * along;
      const adaptiveThreshold = maxPerpDist * (0.45 + along * 0.08);
      if (perpSq > adaptiveThreshold * adaptiveThreshold) continue;

      const score = Math.sqrt(Math.max(0, perpSq)) + along * 0.018;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
        bestX = _pt.x;
        bestY = _pt.y;
        bestZ = _pt.z;
        bestCamDist = along;
      }
    }

    if (bestIdx < 0) return null;
    const langIdx = buffers.langIndices[bestIdx];
    const partId = buffers.partIds[bestIdx] as RosePartId;

    return {
      instanceIndex: bestIdx,
      language: LANGUAGE_DATA[langIdx],
      partName: PART_LABELS[partId],
      worldPosition: [bestX, bestY, bestZ],
      distanceToCamera: bestCamDist,
    };
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!hasEntered) return;
    const now = performance.now();
    if (now - lastHoverCheckRef.current < 85) return;
    lastHoverCheckRef.current = now;

    _rayOrigin.copy(e.ray.origin);
    _rayDir.copy(e.ray.direction).normalize();
    const hit = findNearestToRay(_rayOrigin, _rayDir, 0.34);
    setHoveredPhrase(hit);
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!hasEntered) return;
    if (e.delta > 6) return;
    _rayOrigin.copy(e.ray.origin);
    _rayDir.copy(e.ray.direction).normalize();
    const hit = findNearestToRay(_rayOrigin, _rayDir, 0.42);
    setSelectedPhrase(hit);
    if (hit) {
      sharedAudioEngine.onPhraseAccent((hit.instanceIndex % 97) / 97);
    }
  };

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    animationDriver.elapsedTime = t;

    material.uniforms.uTime.value = t;
    material.uniforms.uFormProgress.value = animationDriver.formProgress;
    material.uniforms.uBloomProgress.value = animationDriver.bloomProgress;
    material.uniforms.uScatterGlow.value = animationDriver.scatterGlow;
    material.uniforms.uSelectedId.value = selectedPhrase ? selectedPhrase.instanceIndex : -1;
    material.uniforms.uHoverId.value = hoveredPhrase ? hoveredPhrase.instanceIndex : -1;

    if (hasEntered && !selectedPhrase) {
      const now = performance.now();
      if (now - lastFocusCheckRef.current > 240) {
        lastFocusCheckRef.current = now;
        const dist = camera.position.length();
        if (dist < 4.6) {
          _rayOrigin.copy(camera.position);
          camera.getWorldDirection(_rayDir);
          const nearHit = findNearestToRay(_rayOrigin, _rayDir, 0.28);
          if (nearHit) {
            setHoveredPhrase(nearHit);
          }
        }
      }
    }
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      onPointerMove={handlePointerMove}
      onPointerOut={() => setHoveredPhrase(null)}
      onClick={handleClick}
    />
  );
}
