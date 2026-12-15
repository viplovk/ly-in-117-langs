import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { TrackballControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import type { TrackballControls as TrackballControlsImpl } from 'three-stdlib';
import { sharedAudioEngine } from '../lib/audioEngine';
import { useExperienceStore } from '../store/experienceStore';

interface CameraControllerProps {
  isSoftwareGl: boolean;
}

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _desiredUp = new THREE.Vector3(0, 1, 0);
const _prevCamPos = new THREE.Vector3(0, 0.8, 11.4);

export function CameraController({ isSoftwareGl }: CameraControllerProps) {
  const controlsRef = useRef<TrackballControlsImpl | null>(null);
  const lastAudioRef = useRef(0);
  const stageStartRef = useRef(0);

  const { camera } = useThree();
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const stage = useExperienceStore((s) => s.stage);
  const manualCameraActive = useExperienceStore((s) => s.manualCameraActive);
  const reducedMotion = useExperienceStore((s) => s.reducedMotion);
  const setManualCameraActive = useExperienceStore((s) => s.setManualCameraActive);

  useEffect(() => {
    stageStartRef.current = performance.now();
  }, [stage]);

  // Keep TrackballControls screen bounds synced on viewport resize
  useEffect(() => {
    const onResize = () => {
      controlsRef.current?.handleResize();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useFrame(({ clock }, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();
    const stageElapsed = (performance.now() - stageStartRef.current) * 0.001;

    if (!manualCameraActive) {
      let targetX = 0;
      let targetY = 0.2;
      let targetZ = 0;
      let camX = 0;
      let camY = 0.8;
      let camZ = 11.4;
      let dampLambda = 1.05;

      if (!hasEntered || stage === 'SCATTER') {
        camX = Math.sin(t * 0.16) * 1.1;
        camY = 0.65 + Math.cos(t * 0.14) * 0.35;
        camZ = 11.4 - Math.min(2.0, stageElapsed * 0.45);
        targetY = 0.35;
        dampLambda = 0.85;
      } else if (stage === 'FORM') {
        const orbit = Math.min(1, stageElapsed * 0.16);
        camX = THREE.MathUtils.lerp(1.4, 2.3, orbit) + Math.sin(t * 0.2) * 0.35;
        camY = THREE.MathUtils.lerp(0.2, 0.8, orbit);
        camZ = 8.4;
        targetY = -0.35;
        dampLambda = 1.05;
      } else if (stage === 'BLOOM') {
        if (stageElapsed < 5.6) {
          const openArc = THREE.MathUtils.smoothstep(stageElapsed, 0, 5.6);
          camX = THREE.MathUtils.lerp(2.3, 1.5, openArc);
          camY = THREE.MathUtils.lerp(1.1, 3.8, openArc);
          camZ = THREE.MathUtils.lerp(7.8, 5.1, openArc);
          targetY = THREE.MathUtils.lerp(0.2, 1.45, openArc);
        } else {
          const closeT = THREE.MathUtils.smoothstep(stageElapsed, 5.6, 9.2);
          camX = THREE.MathUtils.lerp(1.5, -0.5, closeT);
          camY = THREE.MathUtils.lerp(3.8, 2.8, closeT);
          camZ = THREE.MathUtils.lerp(5.1, 3.4, closeT);
          targetY = THREE.MathUtils.lerp(1.45, 1.55, closeT);
        }
        dampLambda = 1.15;
      } else {
        const orbitAngle = t * 0.13;
        camX = Math.sin(orbitAngle) * 1.65;
        camY = 2.35 + Math.cos(t * 0.11) * 0.2;
        camZ = 8.55;
        targetY = -0.45;
        dampLambda = 0.9;
      }

      if (reducedMotion) dampLambda = 10;

      _desiredPos.set(camX, camY, camZ);
      _desiredTarget.set(targetX, targetY, targetZ);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, dampLambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, dampLambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, dampLambda, dt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, dampLambda * 1.35, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, dampLambda * 1.35, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, dampLambda * 1.35, dt);

      // Smoothly restore upright orientation during scripted stage transitions
      camera.up.x = THREE.MathUtils.damp(camera.up.x, _desiredUp.x, dampLambda * 1.6, dt);
      camera.up.y = THREE.MathUtils.damp(camera.up.y, _desiredUp.y, dampLambda * 1.6, dt);
      camera.up.z = THREE.MathUtils.damp(camera.up.z, _desiredUp.z, dampLambda * 1.6, dt);
      camera.up.normalize();
    }

    controls.update();

    const now = performance.now();
    const dist = camera.position.distanceTo(controls.target);
    const speed = _prevCamPos.distanceTo(camera.position) / Math.max(0.008, dt);
    _prevCamPos.copy(camera.position);

    if (hasEntered && now - lastAudioRef.current > 120) {
      lastAudioRef.current = now;
      sharedAudioEngine.onCameraInteract(dist, speed);
    }
  });

  return (
    <TrackballControls
      ref={controlsRef}
      makeDefault
      staticMoving={isSoftwareGl}
      dynamicDampingFactor={0.08}
      noRotate={false}
      noZoom={false}
      noPan={false}
      rotateSpeed={2.4}
      zoomSpeed={1.15}
      panSpeed={0.85}
      minDistance={0.9}
      maxDistance={26}
      onStart={() => {
        setManualCameraActive(true);
      }}
    />
  );
}
