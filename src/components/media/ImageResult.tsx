import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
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
  isPollinationsAsset,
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
      // Ignore clipboard permission errors silently
    }
  };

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

  const isFallback = isPollinationsAsset(asset);
  const metaParts: string[] = [isFallback ? 'Free Fallback · Pollinations FLUX' : 'Image'];
  if (asset.width && asset.height) {
    metaParts.push(`${asset.width} × ${asset.height}`);
  }
  if (asset.mimeType) {
    metaParts.push(asset.mimeType.replace('image/', '').toUpperCase());
  }
  if (asset.model && !isFallback) {
    metaParts.push(asset.model);
  }

  return (
    <figure className="group overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114] shadow-[0_12px_36px_rgba(0,0,0,0.45)] transition-all duration-200 hover:border-white/[0.16]">
      <div
        className={`relative w-full overflow-hidden bg-[#09090B] ${
          !loaded && !failed && !placeholderAspectStyle ? 'min-h-[240px]' : ''
        }`}
        style={placeholderAspectStyle}
      >
        {/* Loading skeleton overlaid cleanly so it never displaces or hides cached images */}
        {!loaded && !failed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[#111114]"
          >
            <div className="h-7 w-7 rounded-full border border-[#3B82F6]/30 border-t-[#3B82F6] animate-spin" />
            <span className="text-[11px] text-[#A1A1AA]">
              Loading generated image…
            </span>
          </div>
        )}

        {!failed ? (
          <button
            type="button"
            onClick={() => onPreview(asset)}
            aria-label={`View full size: ${asset.prompt || 'Generated image'}`}
            className="block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3B82F6]"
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
              className={`max-h-[560px] w-full transition-all duration-200 ease-out group-hover:scale-[1.015] ${
                isPortrait ? 'object-contain' : 'object-cover'
              } ${loaded ? 'opacity-100' : 'opacity-0'}`}
            />
          </button>
        ) : (
          <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 bg-[#09090B] p-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] bg-[#111114] text-[#A1A1AA]">
              <ImageOff className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#F4F4F5]">
                Could not display generated image
              </p>
              <p className="max-w-xs text-[11px] leading-relaxed text-[#A1A1AA]">
                The remote media link may have timed out or expired. Retry loading or open the source URL directly.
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

        {/* Smooth hover overlay with Preview, Download, and Copy Prompt icon actions */}
        {!failed && loaded && (
          <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-end bg-gradient-to-b from-black/70 via-black/25 to-transparent p-2.5 opacity-0 transition-opacity duration-200 ease-out group-hover:opacity-100 group-focus-within:opacity-100">
            <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/[0.12] bg-zinc-950/80 p-1 backdrop-blur-md">
              <button
                type="button"
                onClick={() => onPreview(asset)}
                aria-label="Preview image"
                title="Preview full size"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#F4F4F5] transition-colors duration-150 hover:bg-white/[0.14]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <a
                href={downloadUrl}
                download
                onClick={(e) => e.stopPropagation()}
                aria-label="Download image"
                title="Download image"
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
      </div>

      {/* Footer metadata & primary actions */}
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
                    ? isFallback
                      ? 'font-medium text-[#E5B567]'
                      : 'font-medium text-[#60A5FA]'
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
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 whitespace-nowrap"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[#60A5FA]" />
              Use as reference
            </button>
          )}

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
