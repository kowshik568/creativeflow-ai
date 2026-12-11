import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Download,
  ExternalLink,
  ImageOff,
  ImagePlus,
  Maximize2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { MediaAsset } from '../../types/agent';
import {
  buildMediaDownloadHref,
  getAssetFileExtension,
} from '../../lib/agentUtils';

interface ImageResultProps {
  asset: MediaAsset;
  isSaved: boolean;
  onPreview: (asset: MediaAsset) => void;
  onToggleSave: (asset: MediaAsset) => void;
  onUseAsReference?: (asset: MediaAsset) => void;
  onRegenerate?: () => void;
  disableRegenerate?: boolean;
}

export function ImageResult({
  asset,
  isSaved,
  onPreview,
  onToggleSave,
  onUseAsReference,
  onRegenerate,
  disableRegenerate = false,
}: ImageResultProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  // Sync loaded state for cached/instant images and reset cleanly when URL changes
  useEffect(() => {
    setFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [asset.url, retryCount]);

  const isPortrait = Boolean(
    asset.width && asset.height && asset.height > asset.width * 1.15,
  );
  const placeholderAspectStyle =
    !loaded && !failed && asset.width && asset.height
      ? { aspectRatio: `${asset.width} / ${asset.height}` }
      : undefined;

  const ext = getAssetFileExtension(asset);

  const safeSlug = (asset.artifactId || asset.id || 'media').slice(0, 8);
  const downloadUrl = buildMediaDownloadHref(
    asset.url,
    `creativeflow-${safeSlug}.${ext}`,
  );

  const metaParts: string[] = ['Image'];
  if (asset.width && asset.height) {
    metaParts.push(`${asset.width} × ${asset.height}`);
  }
  if (asset.mimeType) {
    metaParts.push(asset.mimeType.replace('image/', '').toUpperCase());
  }
  if (asset.model) {
    metaParts.push(asset.model);
  }

  return (
    <figure className="group overflow-hidden rounded-xl border border-[#1D2433] bg-[#0E121D] shadow-[0_12px_36px_rgba(0,0,0,0.4)] transition-colors hover:border-[#2A354D]">
      <div
        className={`relative w-full overflow-hidden bg-[#080A10] ${
          !loaded && !failed && !placeholderAspectStyle ? 'min-h-[240px]' : ''
        }`}
        style={placeholderAspectStyle}
      >
        {/* Loading skeleton overlaid cleanly so it never displaces or hides cached images */}
        {!loaded && !failed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[#0C101A]"
          >
            <div className="h-8 w-8 rounded-full border border-[#6C8DFF]/30 border-t-[#6C8DFF] animate-spin" />
            <span className="text-[11px] text-[#8E98AC]">
              Loading generated image…
            </span>
          </div>
        )}

        {!failed ? (
          <button
            type="button"
            onClick={() => onPreview(asset)}
            aria-label={`View full size: ${asset.prompt || 'Generated image'}`}
            className="block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6C8DFF]"
          >
            <img
              key={`${asset.url}_${retryCount}`}
              ref={imgRef}
              src={asset.url}
              alt={asset.prompt || 'Generated image'}
              referrerPolicy="no-referrer"
              onLoad={() => {
                setLoaded(true);
                setFailed(false);
              }}
              onError={() => {
                setLoaded(false);
                setFailed(true);
              }}
              className={`max-h-[560px] w-full transition-all duration-300 ease-out group-hover:scale-[1.01] ${
                isPortrait ? 'object-contain' : 'object-cover'
              } ${loaded ? 'opacity-100' : 'opacity-0'}`}
            />
          </button>
        ) : (
          <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 bg-[#090C14] p-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#1D2433] bg-[#111622] text-[#8E98AC]">
              <ImageOff className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#F4F6FA]">
                Could not display generated image
              </p>
              <p className="max-w-xs text-[11px] leading-relaxed text-[#8E98AC]">
                The remote media link may have timed out or expired. Retry loading or open the source URL directly.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#263047] bg-[#141A29] px-3 py-1.5 text-xs font-medium text-[#F4F6FA] hover:border-[#6C8DFF]/50 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#6C8DFF]" />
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

        {/* Top-right subtle hover scrim for full-size view */}
        {!failed && loaded && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-end bg-gradient-to-b from-[#06070B]/70 via-[#06070B]/20 to-transparent p-2.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
            <button
              type="button"
              onClick={() => onPreview(asset)}
              aria-label="View full size"
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#06070B]/85 px-2.5 py-1.5 text-[11px] font-medium text-[#F4F6FA] backdrop-blur-sm hover:border-[#6C8DFF]/60 hover:bg-[#111622] transition-colors"
            >
              <Maximize2 className="h-3 w-3 text-[#6C8DFF]" />
              Full size
            </button>
          </div>
        )}
      </div>

      {/* Footer metadata & primary actions */}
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
                    ? 'font-medium text-[#6C8DFF]'
                    : 'font-mono text-[11px] tabular-nums'
                }
              >
                {part}
              </span>
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {onUseAsReference && (
            <button
              type="button"
              onClick={() => onUseAsReference(asset)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors whitespace-nowrap"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[#6C8DFF]" />
              Use as reference
            </button>
          )}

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
