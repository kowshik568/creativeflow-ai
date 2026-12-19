import { useEffect, useRef } from 'react';
import {
  Bookmark,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { MediaAsset } from '../../types/agent';
import {
  buildMediaDownloadHref,
  formatRelativeTime,
  getAssetFileExtension,
  isLocalMediaUrl,
  isPollinationsAsset,
  isRealFalArtifactId,
} from '../../lib/agentUtils';

interface MediaPreviewProps {
  asset: MediaAsset | null;
  isSaved: boolean;
  onClose: () => void;
  onToggleSave: (asset: MediaAsset) => void;
  onUseAsReference?: (asset: MediaAsset) => void;
  onCopyPrompt: (prompt: string) => void;
}

export function MediaPreview({
  asset,
  isSaved,
  onClose,
  onToggleSave,
  onUseAsReference,
  onCopyPrompt,
}: MediaPreviewProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!asset) return;
    closeButtonRef.current?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey, true);
    return () => document.removeEventListener('keydown', handleKey, true);
  }, [asset, onClose]);

  if (!asset) return null;

  const ext = getAssetFileExtension(asset);

  const safeSlug = (asset.artifactId || asset.id || 'media').slice(0, 8);
  const downloadUrl = buildMediaDownloadHref(
    asset.url,
    `creativeflow-${safeSlug}.${ext}`,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Full-size media viewer"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/85 p-4 backdrop-blur-xl sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114] shadow-[0_28px_90px_rgba(0,0,0,0.85)]"
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-[#A1A1AA] min-w-0">
            <span
              className={
                isPollinationsAsset(asset)
                  ? 'font-medium text-[#E5B567]'
                  : 'font-medium text-[#60A5FA]'
              }
            >
              {asset.type === 'video'
                ? 'Video Generation'
                : isPollinationsAsset(asset)
                  ? 'Free Fallback · Pollinations FLUX'
                  : 'Image Generation'}
            </span>
            <span aria-hidden="true" className="text-[#3F3F46]">
              ·
            </span>
            <span className="font-mono tabular-nums">
              {formatRelativeTime(asset.createdAt)}
            </span>
            {asset.width && asset.height && (
              <>
                <span aria-hidden="true" className="text-[#3F3F46]">
                  ·
                </span>
                <span className="font-mono tabular-nums">
                  {asset.width} × {asset.height}
                </span>
              </>
            )}
            {asset.model && (
              <>
                <span aria-hidden="true" className="hidden text-[#3F3F46] sm:inline">
                  ·
                </span>
                <span className="hidden truncate font-mono text-[11px] sm:inline">
                  {asset.model}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {!isLocalMediaUrl(asset.url) &&
              (asset.type === 'image' || isRealFalArtifactId(asset.artifactId)) &&
              onUseAsReference && (
              <button
                type="button"
                onClick={() => {
                  onUseAsReference(asset);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#18181B] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.16] hover:bg-[#27272A] transition-colors duration-150 whitespace-nowrap"
              >
                <ImagePlus className="h-3.5 w-3.5 text-[#60A5FA]" />
                Use as reference
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleSave(asset)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                isSaved
                  ? 'border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#60A5FA]'
                  : 'border-white/[0.08] bg-[#18181B] text-[#F4F4F5] hover:border-white/[0.16] hover:bg-[#27272A]'
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`}
              />
              {isSaved ? 'Saved' : 'Save'}
            </button>
            <a
              href={downloadUrl}
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#18181B] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.16] hover:bg-[#27272A] transition-colors duration-150 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close media preview"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] hover:bg-white/[0.08] hover:text-[#F4F4F5] transition-colors duration-150"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Media Viewport */}
        <div className="flex flex-1 items-center justify-center overflow-auto bg-[#09090B] p-4 sm:p-6">
          {asset.type === 'video' ? (
            <video
              src={asset.url}
              controls
              autoPlay
              playsInline
              className="max-h-[68vh] max-w-full rounded-lg border border-white/[0.06]"
            />
          ) : (
            <img
              src={asset.url}
              alt={asset.prompt || 'Generated media preview'}
              referrerPolicy="no-referrer"
              className="max-h-[68vh] max-w-full rounded-lg border border-white/[0.06] object-contain"
            />
          )}
        </div>

        {/* Prompt & metadata bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#111114] px-4 py-3">
          <p className="flex-1 text-xs leading-relaxed text-[#E4E4E7] line-clamp-2">
            {asset.prompt}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onCopyPrompt(asset.prompt)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy prompt
            </button>
            <a
              href={asset.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Source
            </a>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
