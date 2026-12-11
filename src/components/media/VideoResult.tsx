import { useEffect, useState } from 'react';
import {
  Bookmark,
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
    <figure className="overflow-hidden rounded-xl border border-[#1D2433] bg-[#0E121D] shadow-[0_12px_36px_rgba(0,0,0,0.4)] transition-colors hover:border-[#2A354D]">
      <div className="relative w-full bg-[#06070B]">
        {!ready && !failed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[#090C14]/80"
          >
            <div className="h-8 w-8 rounded-full border border-[#9B85FF]/30 border-t-[#9B85FF] animate-spin" />
            <span className="text-[11px] text-[#8E98AC]">
              Loading video stream…
            </span>
          </div>
        )}

        {!failed ? (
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
            className="aspect-video max-h-[540px] w-full bg-[#06070B] object-contain"
          >
            Your browser does not support embedded video playback.
          </video>
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-[#090C14] p-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#1D2433] bg-[#111622] text-[#8E98AC]">
              <Film className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#F4F6FA]">
                Video preview could not be loaded
              </p>
              <p className="max-w-xs text-[11px] leading-relaxed text-[#8E98AC]">
                The remote video link may have expired or failed to stream. Retry or download the clip directly.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#263047] bg-[#141A29] px-3 py-1.5 text-xs font-medium text-[#F4F6FA] hover:border-[#6C8DFF]/50 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#9B85FF]" />
                Retry load
              </button>
              <a
                href={asset.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1D2433] px-3 py-1.5 text-xs font-medium text-[#8E98AC] hover:text-[#F4F6FA] transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open source
              </a>
            </div>
          </div>
        )}
      </div>

      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1D2433] bg-[#0B0E16]/80 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#8E98AC]">
          {metaParts.map((part, idx) => (
            <span key={`${part}-${idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && (
                <span aria-hidden="true" className="text-[#323C52]">
                  ·
                </span>
              )}
              <span
                className={
                  idx === 0
                    ? 'font-medium text-[#9B85FF]'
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
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors whitespace-nowrap"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Expand
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(asset)}
            aria-label={isSaved ? 'Remove from saved creations' : 'Save creation'}
            aria-pressed={isSaved}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isSaved
                ? 'bg-[#6C8DFF]/15 text-[#7AA2FF]'
                : 'text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA]'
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
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#6C8DFF] transition-colors whitespace-nowrap"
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
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors disabled:opacity-40 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Generate another
            </button>
          )}

          <a
            href={downloadUrl}
            download
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </a>
        </div>
      </figcaption>
    </figure>
  );
}
