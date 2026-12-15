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
  attribute vec3 aStemPos;
  attribute vec4 aStemQuat;
  attribute vec3 aFlowerPos;
  attribute vec4 aFlowerQuat;
  attribute vec3 aColor;
  attribute vec4 aUvRect;
  attribute vec4 aMeta; // x=seed, y=baseScale, z=partGroup (0=stem/leaf,1=petal), w=layerOrder
  attribute float aInstanceId;

  uniform float uTime;
  uniform float uStemProgress;
  uniform float uBloomProgress;
  uniform float uScatterGlow;
  uniform float uSelectedId;
  uniform float uHoverId;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHighlight;
  varying float vDepth;
  varying float vPartGroup;

  float easeInOutCubic(float t) {
    return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5;
  }

  vec4 nlerpQuat(vec4 q1, vec4 q2, float t) {
    vec4 qb = dot(q1, q2) < 0.0 ? -q2 : q2;
    return normalize(mix(q1, qb, t));
  }

  vec3 rotateByQuat(vec3 v, vec4 q) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }

  void main() {
    float seed = aMeta.x;
    float baseScale = aMeta.y;
    float partGroup = aMeta.z;
    float layerOrder = aMeta.w;

    // 1. Staggered Scatter -> Stem progress
    float stemDelay = partGroup < 0.5
      ? layerOrder * 0.34 + seed * 0.14
      : 0.16 + layerOrder * 0.38 + seed * 0.18;
    float stemT = clamp((uStemProgress - stemDelay * 0.52) / (1.0 - stemDelay * 0.52), 0.0, 1.0);
    stemT = easeInOutCubic(stemT);

    // 2. Staggered Stem -> Flower bloom progress (center heart opens first, outer petals unfurl)
    float bloomDelay = partGroup < 0.5 ? 0.0 : (layerOrder * 0.54 + seed * 0.12);
    float bloomT = clamp((uBloomProgress - bloomDelay) / max(0.28, 1.0 - bloomDelay * 0.85), 0.0, 1.0);
    bloomT = easeInOutCubic(bloomT);

    // Position interpolation
    vec3 pos1 = mix(aScatterPos, aStemPos, stemT);
    // Gentle inward spiral swirl during Scatter -> Stem transition
    float stemSwirl = sin(stemT * 3.14159265) * (partGroup < 0.5 ? 0.85 : 1.45);
    float swirlAngle = stemT * 2.2 + seed * 6.28318;
    pos1.x += cos(swirlAngle) * stemSwirl * 0.35;
    pos1.z += sin(swirlAngle) * stemSwirl * 0.35;

    vec3 pos = mix(pos1, aFlowerPos, bloomT);
    // Delicate outward spiral unfolding during bloom
    if (partGroup >= 0.5) {
      float bloomArc = sin(bloomT * 3.14159265) * (0.45 + layerOrder * 0.65);
      float bAng = bloomT * 1.8 + layerOrder * 4.2;
      pos.x += cos(bAng) * bloomArc * 0.25;
      pos.y += sin(bloomT * 3.14159265) * 0.24;
      pos.z += sin(bAng) * bloomArc * 0.25;
    }

    // Quaternion interpolation
    vec4 q1 = nlerpQuat(aScatterQuat, aStemQuat, stemT);
    vec4 q = nlerpQuat(q1, aFlowerQuat, bloomT);

    // Subtle organic breathing & living micro-motion
    float phase = seed * 6.2831853;
    float floatAmp = mix(0.28, 0.018, stemT);
    pos.x += sin(uTime * 0.42 + phase) * floatAmp;
    pos.y += cos(uTime * 0.36 + phase * 1.3) * floatAmp * 0.85;
    pos.z += sin(uTime * 0.31 + phase * 0.7) * floatAmp;

    // Gentle petal breathing once bloomed
    if (partGroup >= 0.5 && bloomT > 0.2) {
      float breath = sin(uTime * 0.85 + layerOrder * 3.5 + phase * 0.4) * 0.022 * bloomT * (0.35 + layerOrder);
      vec2 radialXZ = normalize(pos.xz + vec2(0.0001));
      pos.xz += radialXZ * breath;
      pos.y += cos(uTime * 0.72 + phase) * 0.012 * bloomT;
    }

    // Highlight check
    float isSelected = step(abs(aInstanceId - uSelectedId), 0.25);
    float isHovered = step(abs(aInstanceId - uHoverId), 0.25);
    float highlight = max(isSelected, isHovered * 0.85);

    // Scale quad (PlaneGeometry(2,1) -> 2:1 cell aspect)
    float scatterScaleBoost = mix(1.22, 1.0, stemT);
    float finalScale = baseScale * scatterScaleBoost * (1.0 + highlight * 0.48);
    vec3 localPos = position * finalScale;
    vec3 worldOffset = rotateByQuat(localPos, q);
    vec3 finalPos = pos + worldOffset;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    vUv = aUvRect.xy + uv * aUvRect.zw;

    // Color transitions from misty ivory-rose in scatter to vivid sculpted rose/emerald
    vec3 scatterTint = mix(vec3(0.86, 0.78, 0.84), aColor, 0.35 + uScatterGlow * 0.35);
    vColor = mix(scatterTint, aColor, smoothstep(0.08, 0.85, max(stemT * (1.0 - partGroup * 0.5), bloomT)));

    float camDist = -mvPosition.z;
    vDepth = camDist;
    vHighlight = highlight;
    vPartGroup = partGroup;

    // Smooth distance attenuation + stage brightness
    float nearFade = smoothstep(0.18, 0.55, camDist);
    float farFade = 1.0 - smoothstep(18.0, 34.0, camDist);
    float scatterVisibility = mix(0.42 + uScatterGlow * 0.48, 0.96, max(stemT, bloomT));
    vAlpha = nearFade * farFade * scatterVisibility;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uBloomProgress;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHighlight;
  varying float vDepth;
  varying float vPartGroup;

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);

    // Crisp glyph alpha edge so phrases remain sharp up close without blur
    float alpha = smoothstep(0.08, 0.52, tex.a) * vAlpha;
    if (alpha < 0.025) discard;

    // Subtle emissive luminosity stronger on petals and highlighted text
    float closeSharp = 1.0 - smoothstep(1.5, 6.0, vDepth);
    float emissiveBoost = mix(1.12, 1.38, vPartGroup) + uBloomProgress * 0.16;
    vec3 litColor = vColor * emissiveBoost;

    // Warm ivory-pink highlight when selected/hovered or inspected very close
    vec3 highlightTint = vec3(1.0, 0.92, 0.95) * 1.65;
    litColor = mix(litColor, highlightTint, vHighlight * 0.85);
    litColor = mix(litColor, max(litColor, vec3(0.98, 0.86, 0.92)), closeSharp * 0.22);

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
  const updateRenderTelemetry = useExperienceStore((s) => s.updateRenderTelemetry);

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;

  // Build high-DPI atlas & deterministic 22,186 particle buffers once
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
    instGeo.setAttribute('aStemPos', new THREE.InstancedBufferAttribute(createdBuffers.stemPos, 3));
    instGeo.setAttribute('aStemQuat', new THREE.InstancedBufferAttribute(createdBuffers.stemQuat, 4));
    instGeo.setAttribute('aFlowerPos', new THREE.InstancedBufferAttribute(createdBuffers.flowerPos, 3));
    instGeo.setAttribute('aFlowerQuat', new THREE.InstancedBufferAttribute(createdBuffers.flowerQuat, 4));
    instGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(createdBuffers.colors, 3));
    instGeo.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(createdBuffers.uvRects, 4));
    instGeo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(createdBuffers.meta, 4));
    instGeo.setAttribute('aInstanceId', new THREE.InstancedBufferAttribute(instanceIds, 1));
    instGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 32);

    const shaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: createdAtlas.texture },
        uTime: { value: 0 },
        uStemProgress: { value: 0 },
        uBloomProgress: { value: 0 },
        uScatterGlow: { value: 0.15 },
        uSelectedId: { value: -1 },
        uHoverId: { value: -1 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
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
    updateRenderTelemetry({
      atlasResolution: atlas.resolution,
      isMobile,
    });
  }, [atlas.resolution, isMobile, updateRenderTelemetry]);

  // Cleanup GPU resources on unmount
  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      atlas.dispose();
    };
  }, [geometry, material, atlas]);

  // Fast CPU position mirror matching the vertex shader interpolation for accurate picking
  const computeParticlePosition = (
    idx: number,
    stemP: number,
    bloomP: number,
    out: THREE.Vector3
  ) => {
    const i3 = idx * 3;
    const i4 = idx * 4;
    const seed = buffers.meta[i4];
    const partGroup = buffers.meta[i4 + 2];
    const layerOrder = buffers.meta[i4 + 3];

    const stemDelay =
      partGroup < 0.5
        ? layerOrder * 0.34 + seed * 0.14
        : 0.16 + layerOrder * 0.38 + seed * 0.18;
    const stemT = easeInOutCubicJS(
      Math.max(0, Math.min(1, (stemP - stemDelay * 0.52) / (1.0 - stemDelay * 0.52)))
    );

    const bloomDelay = partGroup < 0.5 ? 0 : layerOrder * 0.54 + seed * 0.12;
    const bloomT = easeInOutCubicJS(
      Math.max(0, Math.min(1, (bloomP - bloomDelay) / Math.max(0.28, 1.0 - bloomDelay * 0.85)))
    );

    const x1 = buffers.scatterPos[i3] + (buffers.stemPos[i3] - buffers.scatterPos[i3]) * stemT;
    const y1 = buffers.scatterPos[i3 + 1] + (buffers.stemPos[i3 + 1] - buffers.scatterPos[i3 + 1]) * stemT;
    const z1 = buffers.scatterPos[i3 + 2] + (buffers.stemPos[i3 + 2] - buffers.scatterPos[i3 + 2]) * stemT;

    const x = x1 + (buffers.flowerPos[i3] - x1) * bloomT;
    const y = y1 + (buffers.flowerPos[i3 + 1] - y1) * bloomT;
    const z = z1 + (buffers.flowerPos[i3 + 2] - z1) * bloomT;

    out.set(x, y, z);
  };

  const findNearestToRay = (
    rayOrigin: THREE.Vector3,
    rayDir: THREE.Vector3,
    maxPerpDist: number
  ): InspectedPhrase | null => {
    const stemP = animationDriver.stemProgress;
    const bloomP = animationDriver.bloomProgress;

    let bestIdx = -1;
    let bestScore = Infinity;
    let bestX = 0;
    let bestY = 0;
    let bestZ = 0;
    let bestCamDist = 0;

    for (let i = 0; i < buffers.count; i++) {
      computeParticlePosition(i, stemP, bloomP, _pt);
      _diff.subVectors(_pt, rayOrigin);
      const along = _diff.dot(rayDir);
      if (along < 0.35 || along > 26.0) continue;

      // Squared perpendicular distance to camera ray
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
    if (e.delta > 6) return; // Ignore orbit drags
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
    material.uniforms.uStemProgress.value = animationDriver.stemProgress;
    material.uniforms.uBloomProgress.value = animationDriver.bloomProgress;
    material.uniforms.uScatterGlow.value = animationDriver.scatterGlow;
    material.uniforms.uSelectedId.value = selectedPhrase ? selectedPhrase.instanceIndex : -1;
    material.uniforms.uHoverId.value = hoveredPhrase ? hoveredPhrase.instanceIndex : -1;

    // When zoomed in very close without a pointer hover, gently detect the phrase in front of camera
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
