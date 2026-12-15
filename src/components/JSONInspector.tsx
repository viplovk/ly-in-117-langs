import { Fragment, ReactNode, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { LANGUAGE_DATA } from '../data/languageData';
import { DATASET_SUMMARY, useExperienceStore } from '../store/experienceStore';

function renderJsonValue(value: unknown, indent = 0): ReactNode {
  const pad = '  '.repeat(indent);
  const nextPad = '  '.repeat(indent + 1);

  if (value === null) {
    return <span className="text-[#8e8594]">null</span>;
  }
  if (typeof value === 'boolean') {
    return <span className="text-[#a9b7f5]">{String(value)}</span>;
  }
  if (typeof value === 'number') {
    return <span className="text-[#ff85a2]">{value}</span>;
  }
  if (typeof value === 'string') {
    return <span className="text-[#9be5c4]">&quot;{value}&quot;</span>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-[#b8b0bc]">[]</span>;
    const isPrimitiveArray = value.every(
      (item) => typeof item === 'number' || typeof item === 'string'
    );
    if (isPrimitiveArray && value.length <= 4) {
      return (
        <>
          <span className="text-[#b8b0bc]">[</span>
          {value.map((item, idx) => (
            <Fragment key={idx}>
              {renderJsonValue(item, 0)}
              {idx < value.length - 1 && <span className="text-[#b8b0bc]">, </span>}
            </Fragment>
          ))}
          <span className="text-[#b8b0bc]">]</span>
        </>
      );
    }
    return (
      <>
        <span className="text-[#b8b0bc]">[</span>
        {'\n'}
        {value.map((item, idx) => (
          <Fragment key={idx}>
            <span>{nextPad}</span>
            {renderJsonValue(item, indent + 1)}
            {idx < value.length - 1 && <span className="text-[#b8b0bc]">,</span>}
            {'\n'}
          </Fragment>
        ))}
        <span>{pad}</span>
        <span className="text-[#b8b0bc]">]</span>
      </>
    );
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return <span className="text-[#b8b0bc]">{'{}'}</span>;
    return (
      <>
        <span className="text-[#b8b0bc]">{'{'}</span>
        {'\n'}
        {entries.map(([k, v], idx) => (
          <Fragment key={k}>
            <span>{nextPad}</span>
            <span className="text-[#f0a3bc]">&quot;{k}&quot;</span>
            <span className="text-[#b8b0bc]">: </span>
            {renderJsonValue(v, indent + 1)}
            {idx < entries.length - 1 && <span className="text-[#b8b0bc]">,</span>}
            {'\n'}
          </Fragment>
        ))}
        <span>{pad}</span>
        <span className="text-[#b8b0bc]">{'}'}</span>
      </>
    );
  }

  return <span>{String(value)}</span>;
}

export function JSONInspector() {
  const inspectorOpen = useExperienceStore((s) => s.inspectorOpen);
  const setInspectorOpen = useExperienceStore((s) => s.setInspectorOpen);
  const stage = useExperienceStore((s) => s.stage);
  const autoPlay = useExperienceStore((s) => s.autoPlay);
  const manualCameraActive = useExperienceStore((s) => s.manualCameraActive);
  const stageProgress = useExperienceStore((s) => s.stageProgress);
  const cameraPosition = useExperienceStore((s) => s.cameraPosition);
  const cameraTarget = useExperienceStore((s) => s.cameraTarget);
  const cameraDistance = useExperienceStore((s) => s.cameraDistance);
  const cameraFov = useExperienceStore((s) => s.cameraFov);
  const selectedPhrase = useExperienceStore((s) => s.selectedPhrase);
  const hoveredPhrase = useExperienceStore((s) => s.hoveredPhrase);
  const renderTelemetry = useExperienceStore((s) => s.renderTelemetry);
  const audioInitialized = useExperienceStore((s) => s.audioInitialized);
  const soundEnabled = useExperienceStore((s) => s.soundEnabled);
  const ambientOnly = useExperienceStore((s) => s.ambientOnly);
  const volume = useExperienceStore((s) => s.volume);

  const [datasetFilter, setDatasetFilter] = useState('');

  const activePhrase = selectedPhrase ?? hoveredPhrase;

  const uniqueScriptsCount = useMemo(
    () => new Set(LANGUAGE_DATA.map((entry) => entry.script)).size,
    []
  );

  const datasetPreview = useMemo(() => {
    const q = datasetFilter.trim().toLowerCase();
    const filtered = q
      ? LANGUAGE_DATA.filter(
          (item) =>
            item.lang.toLowerCase().includes(q) ||
            item.script.toLowerCase().includes(q) ||
            item.text.toLowerCase().includes(q) ||
            item.region.toLowerCase().includes(q)
        )
      : LANGUAGE_DATA;
    return filtered.slice(0, 12).map((item) => ({
      id: item.id,
      lang: item.lang,
      text: item.text,
      script: item.script,
      region: item.region,
    }));
  }, [datasetFilter]);

  const liveSnapshot = useMemo(
    () => ({
      artwork: 'Language of Love',
      instances: {
        total: DATASET_SUMMARY.totalInstances,
        rendered: DATASET_SUMMARY.totalInstances,
        distribution: DATASET_SUMMARY.distribution,
      },
      languages: {
        total: DATASET_SUMMARY.totalLanguages,
        uniqueScripts: uniqueScriptsCount,
      },
      timeline: {
        state: stage,
        autoPlay,
        progress: Number(stageProgress.toFixed(3)),
        manualCameraOverride: manualCameraActive,
      },
      camera: {
        position: cameraPosition,
        target: cameraTarget,
        distance: cameraDistance,
        fov: cameraFov,
      },
      inspectedPhrase: activePhrase
        ? {
            instanceIndex: activePhrase.instanceIndex,
            lang: activePhrase.language.lang,
            text: activePhrase.language.text,
            script: activePhrase.language.script,
            region: activePhrase.language.region,
            part: activePhrase.partName,
            worldPosition: activePhrase.worldPosition.map((n) => Number(n.toFixed(2))),
          }
        : null,
      rendering: {
        fps: renderTelemetry.fps,
        drawCalls: renderTelemetry.drawCalls,
        triangles: renderTelemetry.triangles,
        pixelRatio: renderTelemetry.pixelRatio,
        atlasResolution: `${renderTelemetry.atlasResolution}x${renderTelemetry.atlasResolution}`,
        backend: renderTelemetry.backend,
      },
      audio: {
        initialized: audioInitialized,
        enabled: soundEnabled,
        ambientOnly,
        volume: Number(volume.toFixed(2)),
      },
      datasetPreview,
    }),
    [
      uniqueScriptsCount,
      stage,
      autoPlay,
      stageProgress,
      manualCameraActive,
      cameraPosition,
      cameraTarget,
      cameraDistance,
      cameraFov,
      activePhrase,
      renderTelemetry,
      audioInitialized,
      soundEnabled,
      ambientOnly,
      volume,
      datasetPreview,
    ]
  );

  return (
    <aside
      aria-label="Live JSON Data Inspector"
      className={`fixed right-0 top-0 bottom-0 z-30 w-full sm:w-[440px] border-l border-white/10 bg-[#09090f]/96 shadow-2xl transition-transform duration-300 ease-out flex flex-col ${
        inspectorOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
      }`}
    >
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div>
          <h2 className="font-mono-code text-xs font-medium uppercase tracking-[0.18em] text-[#f5f3f7]">
            Scene Inspector · JSON
          </h2>
          <p className="mt-0.5 font-mono-code text-[11px] text-[#8d8491]">
            Live WebGL · {DATASET_SUMMARY.totalInstances.toLocaleString()} instances ·{' '}
            {DATASET_SUMMARY.totalLanguages} languages
          </p>
        </div>

        <button
          type="button"
          onClick={() => setInspectorOpen(false)}
          aria-label="Close JSON inspector"
          className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/12 bg-white/5 text-[#cfc7d3] transition-colors hover:border-[#ff85a2]/50 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="border-b border-white/10 px-5 py-2.5">
        <input
          type="search"
          value={datasetFilter}
          onChange={(e) => setDatasetFilter(e.target.value)}
          placeholder="Filter datasetPreview by language, script, or region…"
          aria-label="Filter language dataset preview"
          className="w-full rounded-md border border-white/12 bg-[#050508] px-3 py-1.5 font-mono-code text-xs text-[#f5f3f7] placeholder:text-[#6f6673] focus:border-[#ff85a2]/60 focus:outline-none"
        />
      </div>

      <div className="json-scroll flex-1 overflow-auto p-5">
        <pre className="font-mono-code text-[11.5px] leading-[1.6] text-[#d5ced9] whitespace-pre-wrap break-words">
          {renderJsonValue(liveSnapshot)}
        </pre>
      </div>
    </aside>
  );
}
