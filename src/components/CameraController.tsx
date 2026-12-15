import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { sharedAudioEngine } from '../lib/audioEngine';
import { animationDriver, useExperienceStore } from '../store/experienceStore';

interface CameraControllerProps {
  isSoftwareGl: boolean;
}

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _prevCamPos = new THREE.Vector3(0, 0.6, 10.5);

export function CameraController({ isSoftwareGl }: CameraControllerProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const lastTelemetryRef = useRef(0);
  const lastAudioRef = useRef(0);
  const stageStartRef = useRef(0);

  const { camera } = useThree();
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const stage = useExperienceStore((s) => s.stage);
  const manualCameraActive = useExperienceStore((s) => s.manualCameraActive);
  const reducedMotion = useExperienceStore((s) => s.reducedMotion);
  const setManualCameraActive = useExperienceStore((s) => s.setManualCameraActive);
  const updateCameraTelemetry = useExperienceStore((s) => s.updateCameraTelemetry);

  useEffect(() => {
    stageStartRef.current = performance.now();
  }, [stage]);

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
      let camY = 0.6;
      let camZ = 10.5;
      let dampLambda = 1.05;

      if (!hasEntered || stage === 'SCATTER') {
        // Facing upright center as phrases stream horizontally inward
        camX = Math.sin(t * 0.16) * 0.6;
        camY = 0.55 + Math.cos(t * 0.14) * 0.25;
        camZ = 9.8 - Math.min(1.4, stageElapsed * 0.22);
        targetY = 0.45;
        dampLambda = 0.9;
      } else if (stage === 'STEM') {
        // Upright hero framing of the stem, leaves & tight closed pink bud combining
        camX = 0.6 + Math.sin(t * 0.22) * 0.55;
        camY = 0.35;
        camZ = 7.8;
        targetY = 0.15;
        dampLambda = 1.15;
      } else if (stage === 'BLOOM') {
        // As petals peel open, camera sweeps up and tilts down over the blooming heart,
        // then glides in close before rising into the 3/4 view (matching the reference video)
        const b = animationDriver.bloomProgress;
        if (stageElapsed < 5.0) {
          const arcT = THREE.MathUtils.smoothstep(stageElapsed, 0, 5.0);
          camX = THREE.MathUtils.lerp(0.6, 0.25, arcT);
          camY = THREE.MathUtils.lerp(0.5, 4.9, arcT);
          camZ = THREE.MathUtils.lerp(7.6, 3.3, arcT);
          targetY = THREE.MathUtils.lerp(0.5, 1.55, arcT);
        } else {
          // Close-up macro inspection inside the open typography layers
          const macroT = THREE.MathUtils.smoothstep(stageElapsed, 5.0, 9.2);
          camX = THREE.MathUtils.lerp(0.25, -0.45, macroT);
          camY = THREE.MathUtils.lerp(4.9, 2.5, macroT);
          camZ = THREE.MathUtils.lerp(3.3, 2.2 + b * 0.25, macroT);
          targetY = THREE.MathUtils.lerp(1.55, 1.45, macroT);
        }
        dampLambda = 1.35;
      } else {
        // QUOTE — graceful pull-back to full open rose floating above the editorial quote
        const orbitAngle = t * 0.14;
        camX = Math.sin(orbitAngle) * 1.45;
        camY = 2.65 + Math.cos(t * 0.11) * 0.22;
        camZ = 8.45;
        targetY = -0.35;
        dampLambda = 0.95;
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

    if (now - lastTelemetryRef.current > 500) {
      lastTelemetryRef.current = now;
      const persp = camera as THREE.PerspectiveCamera;
      updateCameraTelemetry(
        [
          Number(camera.position.x.toFixed(2)),
          Number(camera.position.y.toFixed(2)),
          Number(camera.position.z.toFixed(2)),
        ],
        [
          Number(controls.target.x.toFixed(2)),
          Number(controls.target.y.toFixed(2)),
          Number(controls.target.z.toFixed(2)),
        ],
        Number(dist.toFixed(2)),
        persp.fov ?? 48
      );
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping={!isSoftwareGl}
      dampingFactor={0.05}
      enablePan
      enableZoom
      enableRotate
      minDistance={0.85}
      maxDistance={26}
      rotateSpeed={0.65}
      zoomSpeed={0.85}
      panSpeed={0.55}
      onStart={() => {
        setManualCameraActive(true);
      }}
    />
  );
}
