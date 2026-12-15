import { Component, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useExperienceStore } from '../store/experienceStore';
import { CameraController } from './CameraController';
import { Rose } from './Rose';

function detectSoftwareWebGL(): { supported: boolean; isSoftwareGl: boolean; backend: string } {
  if (typeof document === 'undefined') {
    return { supported: true, isSoftwareGl: false, backend: 'WebGL2' };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);

    if (!gl) {
      return { supported: false, isSoftwareGl: false, backend: 'Unavailable' };
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || 'WebGL2');
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, isSoftwareGl: isSoftware, backend: gpu };
  } catch {
    return { supported: false, isSoftwareGl: false, backend: 'Unavailable' };
  }
}

/**
 * Sets up procedural RoomEnvironment reflection map, throttled renderer stats,
 * and software-WebGL afterDraw frame pacing.
 */
function SceneEnvironmentAndStats({
  isSoftwareGl,
  backendLabel,
}: {
  isSoftwareGl: boolean;
  backendLabel: string;
}) {
  const { gl, scene, invalidate } = useThree();
  const updateRenderTelemetry = useExperienceStore((s) => s.updateRenderTelemetry);
  const inspectorOpen = useExperienceStore((s) => s.inspectorOpen);

  // RoomEnvironment PMREM for balanced specular response
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    return () => {
      scene.environment = null;
      envTarget.dispose();
    };
  }, [gl, scene]);

  // Software-WebGL frame pacer (afterDraw -> invalidate) so SwiftShader never freezes the UI
  useEffect(() => {
    if (!isSoftwareGl) return;

    let disposed = false;
    let timerId = 0;

    const scheduleNext = () => {
      if (disposed) return;
      const webgl = gl.getContext() as WebGL2RenderingContext;
      if (webgl && typeof webgl.fenceSync === 'function') {
        const sync = webgl.fenceSync(webgl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        webgl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) webgl.deleteSync(sync);
            return;
          }
          const status = sync ? webgl.getSyncParameter(sync, webgl.SYNC_STATUS) : webgl.SIGNALED;
          if (status === webgl.UNSIGNALED) {
            timerId = window.setTimeout(poll, 6);
          } else {
            if (sync) webgl.deleteSync(sync);
            timerId = window.setTimeout(() => {
              if (!disposed) {
                invalidate();
                scheduleNext();
              }
            }, 80);
          }
        };
        timerId = window.setTimeout(poll, 6);
      } else {
        timerId = window.setTimeout(() => {
          if (!disposed) {
            invalidate();
            scheduleNext();
          }
        }, 90);
      }
    };

    invalidate();
    scheduleNext();

    return () => {
      disposed = true;
      clearTimeout(timerId);
    };
  }, [gl, invalidate, isSoftwareGl]);

  // FPS & renderer stats sampler
  const frameCountRef = useRef(0);
  const lastSampleRef = useRef(performance.now());

  useFrame(() => {
    frameCountRef.current += 1;
    const now = performance.now();
    const elapsed = now - lastSampleRef.current;
    const interval = inspectorOpen ? 350 : 1200;

    if (elapsed >= interval) {
      const fps = Math.round((frameCountRef.current * 1000) / elapsed);
      frameCountRef.current = 0;
      lastSampleRef.current = now;

      updateRenderTelemetry({
        fps,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        pixelRatio: gl.getPixelRatio(),
        backend: backendLabel,
      });
    }
  });

  return null;
}

class WebGLErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function Experience() {
  const [contextLost, setContextLost] = useState(false);

  const probe = useMemo(() => detectSoftwareWebGL(), []);

  const fallbackView = (
    <div className="fixed inset-0 flex flex-col items-center justify-center bg-[#050508] px-6 text-center">
      <div className="h-3 w-3 rounded-full bg-[#ff4d8d] shadow-[0_0_24px_rgba(255,77,141,0.9)] mb-6" />
      <h1 className="font-display text-3xl sm:text-4xl font-light tracking-wide text-[#f5f3f7]">
        Language of Love
      </h1>
      <p className="mt-3 max-w-md text-sm text-[#a69ea8] leading-relaxed">
        WebGL rendering is unavailable or paused in this browser environment. Enable hardware
        acceleration to view the interactive 22,186-phrase 3D rose installation.
      </p>
    </div>
  );

  if (!probe.supported || contextLost) {
    return fallbackView;
  }

  return (
    <WebGLErrorBoundary fallback={fallbackView}>
      <div className="fixed inset-0 w-full h-full bg-[#050508]">
        <Canvas
          frameloop={probe.isSoftwareGl ? 'demand' : 'always'}
          dpr={probe.isSoftwareGl ? 1 : [1, 2]}
          camera={{ position: [0, 0.8, 12.5], fov: 48, near: 0.1, far: 120 }}
          gl={{
            antialias: !probe.isSoftwareGl,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.15,
            alpha: false,
          }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            gl.setClearColor('#050508', 1);

            const canvas = gl.domElement;
            const onLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
            };
            const onRestored = () => {
              setContextLost(false);
            };
            canvas.addEventListener('webglcontextlost', onLost, false);
            canvas.addEventListener('webglcontextrestored', onRestored, false);
          }}
        >
          <color attach="background" args={['#050508']} />
          <fogExp2 attach="fog" args={['#050508', 0.026]} />

          {/* Balanced warm/cool 3-point studio lighting */}
          <hemisphereLight args={['#ffd9e6', '#10141c', 0.55]} />
          <directionalLight position={[6, 9, 7]} intensity={1.35} color="#fff0f4" />
          <directionalLight position={[-6, -3, -5]} intensity={0.75} color="#ff4d8d" />
          <pointLight position={[0, 2.2, 2.8]} intensity={1.1} distance={14} color="#ff85a2" />

          <SceneEnvironmentAndStats
            isSoftwareGl={probe.isSoftwareGl}
            backendLabel={probe.backend}
          />
          <Rose />
          <CameraController isSoftwareGl={probe.isSoftwareGl} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}
