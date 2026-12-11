import {
  CheckCircle2,
  Clapperboard,
  Film,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  PencilLine,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import type { MediaAsset } from '../../types/agent';
import type { SceneProductionItem } from '../../lib/agentUtils';

interface SceneWorkspaceProps {
  scenes: SceneProductionItem[];
  disabled?: boolean;
  onPreviewMedia: (asset: MediaAsset) => void;
  onReviseScene: (scene: SceneProductionItem) => void;
  onRegenerateScene: (scene: SceneProductionItem) => void;
}

export function SceneWorkspace({
  scenes,
  disabled = false,
  onPreviewMedia,
  onReviseScene,
  onRegenerateScene,
}: SceneWorkspaceProps) {
  if (scenes.length === 0) return null;

  return (
    <section
      aria-label="Scene production breakdown"
      className="rounded-xl border border-[#1E273B] bg-[#0B0F1A] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A2233] pb-3">
        <div className="flex items-center gap-2">
          <Clapperboard className="h-4 w-4 text-[#9B85FF]" />
          <h3 className="text-xs font-semibold text-[#F4F6FA]">
            Scene workspace
          </h3>
          <span aria-hidden="true" className="text-[#323C52]">
            ·
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[#8E98AC]">
            {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}
          </span>
        </div>
        <span className="text-[11px] text-[#697389]">
          Scene-level revision continues the active agent thread
        </span>
      </div>

      <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {scenes.map((scene) => {
          const asset = scene.previewAsset;
          return (
            <article
              key={scene.id}
              className="flex flex-col overflow-hidden rounded-lg border border-[#1D2433] bg-[#0E1320]"
            >
              {/* Scene preview frame */}
              {asset ? (
                <button
                  type="button"
                  onClick={() => onPreviewMedia(asset)}
                  aria-label={`Inspect scene ${scene.sceneNumber}: ${scene.title}`}
                  className="group relative aspect-video w-full overflow-hidden bg-[#06070B] text-left"
                >
                  {asset.type === 'video' ? (
                    <video
                      src={asset.url}
                      muted
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <img
                      src={asset.url}
                      alt={scene.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  )}
                  <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded bg-[#06070B]/80 px-1.5 py-0.5 text-[10px] text-[#DCE2EE] opacity-0 transition-opacity group-hover:opacity-100">
                    <Maximize2 className="h-2.5 w-2.5" />
                    Inspect
                  </span>
                </button>
              ) : (
                <div className="flex aspect-[16/7] w-full items-center justify-center border-b border-[#1A2130] bg-[#080B12] text-[#545E73]">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    {scene.status === 'in_progress' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6C8DFF]" />
                        <span className="text-[#7AA2FF]">Rendering scene…</span>
                      </>
                    ) : (
                      <>
                        {scene.endpointId?.includes('video') ? (
                          <Film className="h-3.5 w-3.5 text-[#9B85FF]/70" />
                        ) : (
                          <ImageIcon className="h-3.5 w-3.5 text-[#6C8DFF]/70" />
                        )}
                        <span>Awaiting scene output</span>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-medium text-[#7AA2FF] tabular-nums">
                      SCENE {String(scene.sceneNumber).padStart(2, '0')}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10.5px]">
                      {scene.status === 'completed' ? (
                        <>
                          <CheckCircle2 className="h-3 w-3 text-[#5CC99A]" />
                          <span className="text-[#5CC99A]">Ready</span>
                        </>
                      ) : scene.status === 'in_progress' ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin text-[#6C8DFF]" />
                          <span className="text-[#7AA2FF]">Generating</span>
                        </>
                      ) : scene.status === 'failed' ? (
                        <>
                          <AlertTriangle className="h-3 w-3 text-[#F07878]" />
                          <span className="text-[#F07878]">Failed</span>
                        </>
                      ) : (
                        <span className="text-[#8E98AC]">Planned</span>
                      )}
                    </span>
                  </div>

                  <h4 className="mt-1 text-xs font-semibold text-[#F4F6FA]">
                    {scene.title}
                  </h4>
                  {scene.description && (
                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[#8E98AC]">
                      {scene.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-1.5 border-t border-[#1A2130] pt-2">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onReviseScene(scene)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#8E98AC] hover:bg-[#171E30] hover:text-[#F4F6FA] transition-colors disabled:opacity-40"
                  >
                    <PencilLine className="h-3 w-3" />
                    Revise scene
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onRegenerateScene(scene)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#161E31] px-2 py-1 text-[11px] font-medium text-[#DCE2EE] hover:bg-[#1E2942] hover:text-[#F4F6FA] transition-colors disabled:opacity-40"
                  >
                    <RefreshCw className="h-3 w-3 text-[#6C8DFF]" />
                    Regenerate
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
