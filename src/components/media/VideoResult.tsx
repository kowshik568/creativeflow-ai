import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  ImagePlus,
  Maximize2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { MediaAsset } from '../../types/agent';
import {
  buildMediaDownloadHref,
  getAssetFileExtension,
  isRealFalArtifactId,
} from '../../lib/agentUtils';

interface VideoResultProps {
  asset: MediaAsset;
  isSaved: boolean;
  onPreview: (asset: MediaAsset) => void;
  onToggleSave: (asset: MediaAsset) => void;
  onUseAsReference?: (asset: MediaAsset) => void;
  onRegenerate?: () => void;
  disableRegenerate?: boolean;
}

export function VideoResult({
  asset,
  isSaved,
  onPreview,
  onToggleSave,
  onUseAsReference,
  onRegenerate,
  disableRegenerate = false,
}: VideoResultProps) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyPrompt = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!asset.prompt) return;
    try {
      await navigator.clipboard.writeText(asset.prompt);
      setCopiedPrompt(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedPrompt(false), 1600);
    } catch {
      // Ignore clipboard errors silently
    }
  };

  useEffect(() => {
    setFailed(false);
    setReady(false);
  }, [asset.url, retryCount]);

  const ext = getAssetFileExtension(asset);

  const safeSlug = (asset.artifactId || asset.id || 'media').slice(0, 8);
  const downloadUrl = buildMediaDownloadHref(
    asset.url,
    `creativeflow-${safeSlug}.${ext}`,
  );

  const metaParts: string[] = ['Video'];
  if (typeof asset.duration === 'number') {
    metaParts.push(`${asset.duration.toFixed(1)}s`);
  }
  if (asset.width && asset.height) {
    metaParts.push(`${asset.width} × ${asset.height}`);
  }
  if (asset.mimeType) {
    metaParts.push(asset.mimeType.replace('video/', '').toUpperCase());
  }
  if (asset.model) {
    metaParts.push(asset.model);
  }

  return (
    <figure className="group overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114] shadow-[0_12px_36px_rgba(0,0,0,0.45)] transition-all duration-200 hover:border-white/[0.16]">
      <div className="relative w-full bg-[#09090B]">
        {!ready && !failed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[#111114]/85"
          >
            <div className="h-7 w-7 rounded-full border border-[#3B82F6]/30 border-t-[#3B82F6] animate-spin" />
            <span className="text-[11px] text-[#A1A1AA]">
              Loading video stream…
            </span>
          </div>
        )}

        {!failed ? (
          <>
            <video
              key={`${asset.url}_${retryCount}`}
              src={asset.url}
              controls
              playsInline
              preload="metadata"
              onLoadedMetadata={() => setReady(true)}
              onCanPlay={() => setReady(true)}
              onError={() => {
                setReady(false);
                setFailed(true);
              }}
              className="aspect-video max-h-[540px] w-full bg-[#09090B] object-contain"
            >
              Your browser does not support embedded video playback.
            </video>

            {/* Unobtrusive top-right hover overlay (keeps bottom native video controls clear) */}
            {ready && (
              <div className="pointer-events-none absolute right-2.5 top-2.5 z-20 opacity-0 transition-opacity duration-200 ease-out group-hover:opacity-100 group-focus-within:opacity-100">
                <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/[0.12] bg-zinc-950/80 p-1 backdrop-blur-md">
                  <button
                    type="button"
                    onClick={() => onPreview(asset)}
                    aria-label="Preview video"
                    title="Preview full size"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#F4F4F5] transition-colors duration-150 hover:bg-white/[0.14]"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  <a
                    href={downloadUrl}
                    download
                    onClick={(e) => e.stopPropagation()}
                    aria-label="Download video"
                    title="Download video"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#F4F4F5] transition-colors duration-150 hover:bg-white/[0.14]"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={(e) => void handleCopyPrompt(e)}
                    aria-label={copiedPrompt ? 'Prompt copied' : 'Copy prompt'}
                    title={copiedPrompt ? 'Copied!' : 'Copy prompt'}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#F4F4F5] transition-colors duration-150 hover:bg-white/[0.14]"
                  >
                    {copiedPrompt ? (
                      <Check className="h-3.5 w-3.5 text-[#5CC99A]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-[#09090B] p-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] bg-[#111114] text-[#A1A1AA]">
              <Film className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#F4F4F5]">
                Video preview could not be loaded
              </p>
              <p className="max-w-xs text-[11px] leading-relaxed text-[#A1A1AA]">
                The remote video link may have expired or failed to stream. Retry or download the clip directly.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#18181B] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.2] transition-colors duration-150"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#60A5FA]" />
                Retry load
              </button>
              <a
                href={asset.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-1.5 text-xs font-medium text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F4F5] transition-colors duration-150"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open source
              </a>
            </div>
          </div>
        )}
      </div>

      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#111114] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#A1A1AA]">
          {metaParts.map((part, idx) => (
            <span key={`${part}-${idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && (
                <span aria-hidden="true" className="text-[#3F3F46]">
                  ·
                </span>
              )}
              <span
                className={
                  idx === 0
                    ? 'font-medium text-[#60A5FA]'
                    : 'font-mono text-[11px] tabular-nums'
                }
              >
                {part}
              </span>
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => onPreview(asset)}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 whitespace-nowrap"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Expand
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(asset)}
            aria-label={isSaved ? 'Remove from saved creations' : 'Save creation'}
            aria-pressed={isSaved}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
              isSaved
                ? 'bg-[#3B82F6]/15 text-[#60A5FA]'
                : 'text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5]'
            }`}
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`}
            />
            {isSaved ? 'Saved' : 'Save'}
          </button>

          {onUseAsReference && isRealFalArtifactId(asset.artifactId) && (
            <button
              type="button"
              onClick={() => onUseAsReference(asset)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#60A5FA] transition-colors duration-150 whitespace-nowrap"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Use as reference
            </button>
          )}

          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              disabled={disableRegenerate}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 disabled:opacity-40 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Generate another
            </button>
          )}

          <a
            href={downloadUrl}
            download
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </a>
        </div>
      </figcaption>
    </figure>
  );
}
