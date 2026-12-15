import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { animationDriver } from '../store/experienceStore';
import { ParticleSystem } from './ParticleSystem';

function createRadialGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      0,
      size * 0.5,
      size * 0.5,
      size * 0.5
    );
    grad.addColorStop(0.0, 'rgba(255, 179, 198, 0.95)');
    grad.addColorStop(0.25, 'rgba(255, 77, 141, 0.45)');
    grad.addColorStop(0.6, 'rgba(214, 28, 78, 0.12)');
    grad.addColorStop(1.0, 'rgba(5, 5, 8, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function Rose() {
  const coreGlowRef = useRef<THREE.Sprite>(null);
  const auraGlowRef = useRef<THREE.Sprite>(null);
  const motesRef = useRef<THREE.Points>(null);

  const { glowTexture, motesGeometry, motesMaterial } = useMemo(() => {
    const tex = createRadialGlowTexture();

    // Subtle atmospheric space dust motes (280 tiny points)
    const count = 280;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const cPink = new THREE.Color('#ff85a2');
    const cWarm = new THREE.Color('#ffb3c6');
    const cGreen = new THREE.Color('#52b788');

    for (let i = 0; i < count; i++) {
      const r = 3.0 + Math.random() * 14.0;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.75;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const pick = i % 7 === 0 ? cGreen : i % 2 === 0 ? cPink : cWarm;
      colors[i * 3] = pick.r;
      colors[i * 3 + 1] = pick.g;
      colors[i * 3 + 2] = pick.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.08,
      map: tex,
      vertexColors: true,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { glowTexture: tex, motesGeometry: geo, motesMaterial: mat };
  }, []);

  useEffect(() => {
    return () => {
      glowTexture.dispose();
      motesGeometry.dispose();
      motesMaterial.dispose();
    };
  }, [glowTexture, motesGeometry, motesMaterial]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const bloom = animationDriver.bloomProgress;
    const scatter = animationDriver.scatterGlow;

    if (coreGlowRef.current) {
      const mat = coreGlowRef.current.material;
      // Subtle distant pink glow during scatter, warm luminous heart during bloom
      mat.opacity = 0.08 + scatter * 0.14 + bloom * 0.34;
      const s = 2.6 + bloom * 2.8 + Math.sin(t * 0.9) * 0.18;
      coreGlowRef.current.scale.set(s, s, 1);
    }

    if (auraGlowRef.current) {
      const mat = auraGlowRef.current.material;
      mat.opacity = 0.04 + bloom * 0.16;
      const s = 5.5 + bloom * 4.2;
      auraGlowRef.current.scale.set(s, s, 1);
    }

    if (motesRef.current) {
      motesRef.current.rotation.y = t * 0.018;
    }
  });

  return (
    <group>
      {/* Distant / inner rose heart radial aura */}
      <sprite ref={coreGlowRef} position={[0, 1.68, 0]}>
        <spriteMaterial
          map={glowTexture}
          transparent
          opacity={0.18}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>

      <sprite ref={auraGlowRef} position={[0, 1.2, -0.4]}>
        <spriteMaterial
          map={glowTexture}
          transparent
          opacity={0.08}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          color="#d61c4e"
        />
      </sprite>

      {/* Atmospheric ambient motes */}
      <points ref={motesRef} geometry={motesGeometry} material={motesMaterial} />

      {/* 22,186 multilingual text instances forming the rose */}
      <ParticleSystem />
    </group>
  );
}
