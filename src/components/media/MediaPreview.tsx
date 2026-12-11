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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030408]/92 p-4 sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#232C40] bg-[#0B0E16] shadow-[0_28px_90px_rgba(0,0,0,0.8)]"
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1D2433] px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-[#8E98AC] min-w-0">
            <span
              className={
                asset.type === 'video'
                  ? 'font-medium text-[#9B85FF]'
                  : 'font-medium text-[#6C8DFF]'
              }
            >
              {asset.type === 'video' ? 'Video Generation' : 'Image Generation'}
            </span>
            <span aria-hidden="true" className="text-[#323C52]">
              ·
            </span>
            <span className="font-mono tabular-nums">
              {formatRelativeTime(asset.createdAt)}
            </span>
            {asset.width && asset.height && (
              <>
                <span aria-hidden="true" className="text-[#323C52]">
                  ·
                </span>
                <span className="font-mono tabular-nums">
                  {asset.width} × {asset.height}
                </span>
              </>
            )}
            {asset.model && (
              <>
                <span aria-hidden="true" className="hidden text-[#323C52] sm:inline">
                  ·
                </span>
                <span className="hidden truncate font-mono text-[11px] sm:inline">
                  {asset.model}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {(asset.type === 'image' || isRealFalArtifactId(asset.artifactId)) &&
              onUseAsReference && (
              <button
                type="button"
                onClick={() => {
                  onUseAsReference(asset);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#24304B] bg-[#121827] px-3 py-1.5 text-xs font-medium text-[#F4F6FA] hover:border-[#6C8DFF]/50 hover:bg-[#171F33] transition-colors whitespace-nowrap"
              >
                <ImagePlus className="h-3.5 w-3.5 text-[#6C8DFF]" />
                Use as reference
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleSave(asset)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                isSaved
                  ? 'border-[#6C8DFF]/50 bg-[#6C8DFF]/15 text-[#7AA2FF]'
                  : 'border-[#1D2433] bg-[#111622] text-[#F4F6FA] hover:bg-[#171D2C]'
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1D2433] bg-[#111622] px-3 py-1.5 text-xs font-medium text-[#F4F6FA] hover:bg-[#171D2C] transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close media preview"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Media Viewport */}
        <div className="flex flex-1 items-center justify-center overflow-auto bg-[#06070B] p-4">
          {asset.type === 'video' ? (
            <video
              src={asset.url}
              controls
              autoPlay
              playsInline
              className="max-h-[68vh] max-w-full rounded-lg"
            />
          ) : (
            <img
              src={asset.url}
              alt={asset.prompt || 'Generated media preview'}
              referrerPolicy="no-referrer"
              className="max-h-[68vh] max-w-full rounded-lg object-contain"
            />
          )}
        </div>

        {/* Prompt & metadata bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1D2433] bg-[#0B0E16] px-4 py-3">
          <p className="flex-1 text-xs leading-relaxed text-[#D5DCE8] line-clamp-2">
            {asset.prompt}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onCopyPrompt(asset.prompt)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy prompt
            </button>
            <a
              href={asset.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors whitespace-nowrap"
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
