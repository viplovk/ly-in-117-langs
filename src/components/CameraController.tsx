import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { sharedAudioEngine } from '../lib/audioEngine';
import { ExperienceStage, useExperienceStore } from '../store/experienceStore';

interface CameraControllerProps {
  isSoftwareGl: boolean;
}

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _prevCamPos = new THREE.Vector3(0, 0.8, 12.5);

const STAGE_CAMERA_PRESETS: Record<
  ExperienceStage,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  SCATTER: {
    pos: [0.8, 0.6, 10.6],
    target: [0, 0.4, 0],
  },
  STEM: {
    pos: [3.4, -0.5, 8.6],
    target: [-0.05, -1.05, 0],
  },
  BLOOM: {
    pos: [2.0, 2.3, 5.9],
    target: [0, 1.4, 0],
  },
  QUOTE: {
    pos: [0.0, 0.65, 10.4],
    target: [0, -0.45, 0],
  },
};

export function CameraController({ isSoftwareGl }: CameraControllerProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const lastTelemetryRef = useRef(0);
  const lastAudioRef = useRef(0);
  const transitionStartRef = useRef(0);

  const { camera } = useThree();
  const hasEntered = useExperienceStore((s) => s.hasEntered);
  const stage = useExperienceStore((s) => s.stage);
  const manualCameraActive = useExperienceStore((s) => s.manualCameraActive);
  const reducedMotion = useExperienceStore((s) => s.reducedMotion);
  const inspectorOpen = useExperienceStore((s) => s.inspectorOpen);
  const setManualCameraActive = useExperienceStore((s) => s.setManualCameraActive);
  const updateCameraTelemetry = useExperienceStore((s) => s.updateCameraTelemetry);

  // Reset transition timer whenever stage changes
  useEffect(() => {
    transitionStartRef.current = performance.now();
  }, [stage]);

  useFrame(({ clock }, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const dt = Math.min(delta, 0.1);
    const t = clock.getElapsedTime();

    if (!manualCameraActive) {
      const preset = STAGE_CAMERA_PRESETS[stage];
      const dampLambda = reducedMotion ? 10 : stage === 'SCATTER' ? 0.55 : stage === 'QUOTE' ? 0.9 : 1.15;

      // Subtle cinematic orbital drift (never mechanical)
      let driftX = 0;
      let driftY = 0;
      let driftZ = 0;

      if (hasEntered && !reducedMotion) {
        if (stage === 'SCATTER') {
          driftX = Math.sin(t * 0.18) * 1.4;
          driftY = Math.cos(t * 0.14) * 0.55;
          driftZ = -Math.min(2.2, (performance.now() - transitionStartRef.current) * 0.00028);
        } else if (stage === 'STEM') {
          driftX = Math.sin(t * 0.22) * 0.7;
          driftY = Math.cos(t * 0.19) * 0.3;
        } else if (stage === 'BLOOM') {
          driftX = Math.sin(t * 0.24) * 0.95;
          driftY = Math.sin(t * 0.18) * 0.28;
        } else {
          // QUOTE — slow floating orbit
          driftX = Math.sin(t * 0.13) * 1.35;
          driftY = Math.cos(t * 0.11) * 0.35;
        }
      }

      _desiredPos.set(preset.pos[0] + driftX, preset.pos[1] + driftY, preset.pos[2] + driftZ);
      _desiredTarget.set(preset.target[0], preset.target[1], preset.target[2]);

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredPos.x, dampLambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredPos.y, dampLambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredPos.z, dampLambda, dt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, dampLambda * 1.35, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, dampLambda * 1.35, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, dampLambda * 1.35, dt);
    }

    controls.update();

    // Spatial audio modulation based on camera zoom & movement velocity
    const now = performance.now();
    const dist = camera.position.distanceTo(controls.target);
    const speed = _prevCamPos.distanceTo(camera.position) / Math.max(0.008, dt);
    _prevCamPos.copy(camera.position);

    if (hasEntered && now - lastAudioRef.current > 120) {
      lastAudioRef.current = now;
      sharedAudioEngine.onCameraInteract(dist, speed);
    }

    // Live camera telemetry for JSON Inspector (throttled ~8Hz when open, ~2Hz otherwise)
    const telemetryInterval = inspectorOpen ? 120 : 500;
    if (now - lastTelemetryRef.current > telemetryInterval) {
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
      minDistance={0.95}
      maxDistance={26}
      rotateSpeed={0.65}
      zoomSpeed={0.85}
      panSpeed={0.55}
      onStart={() => {
        // User always wins — immediately yield scripted camera to manual exploration
        setManualCameraActive(true);
      }}
    />
  );
}
