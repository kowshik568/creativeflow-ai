import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  Download,
  ImageOff,
  ImagePlus,
  LayoutGrid,
  List,
  Maximize2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { MediaAsset } from '../../types/agent';
import {
  buildMediaDownloadHref,
  formatRelativeTime,
  getAssetFileExtension,
  isRealFalArtifactId,
} from '../../lib/agentUtils';

interface MediaGalleryViewProps {
  assets: MediaAsset[];
  referenceAssets?: MediaAsset[];
  savedUrls: Set<string>;
  studioBackdrop?: 'celestial' | 'minimal';
  onPreview: (asset: MediaAsset) => void;
  onToggleSave: (asset: MediaAsset) => void;
  onUseAsReference: (asset: MediaAsset) => void;
  onDeleteAsset: (asset: MediaAsset) => void;
  onOpenConversation: (conversationId: string) => void;
  onStartNew: (mode: 'image' | 'video') => void;
}

type IdeasFilter = 'all' | 'image' | 'video' | 'saved';

export function MediaGalleryView({
  assets,
  referenceAssets = [],
  savedUrls,
  studioBackdrop = 'celestial',
  onPreview,
  onToggleSave,
  onUseAsReference,
  onDeleteAsset,
  onOpenConversation,
  onStartNew,
}: MediaGalleryViewProps) {
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'masonry' | 'list'>('masonry');
  const [filter, setFilter] = useState<IdeasFilter>('all');
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyPrompt = async (e: React.MouseEvent, asset: MediaAsset) => {
    e.stopPropagation();
    if (!asset.prompt) return;
    try {
      await navigator.clipboard.writeText(asset.prompt);
      setCopiedId(asset.id);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard permission errors silently
    }
  };

  const combinedAssets = useMemo(() => {
    const seen = new Set(assets.map((a) => a.url));
    const extras = referenceAssets.filter((r) => !seen.has(r.url));
    return [...assets, ...extras].sort((a, b) => b.createdAt - a.createdAt);
  }, [assets, referenceAssets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return combinedAssets.filter((item) => {
      if (filter === 'image' && item.type !== 'image') return false;
      if (filter === 'video' && item.type !== 'video') return false;
      if (filter === 'saved' && !item.isSaved && !savedUrls.has(item.url)) {
        return false;
      }
      if (!q) return true;
      return (
        item.prompt.toLowerCase().includes(q) ||
        (item.model && item.model.toLowerCase().includes(q)) ||
        (item.projectTitle && item.projectTitle.toLowerCase().includes(q))
      );
    });
  }, [combinedAssets, filter, query, savedUrls]);

  const getDownloadHref = (asset: MediaAsset) => {
    const ext = getAssetFileExtension(asset);
    const safeSlug = (asset.artifactId || asset.id || 'media').slice(0, 8);
    return buildMediaDownloadHref(asset.url, `creativeflow-${safeSlug}.${ext}`);
  };

  const getCardAspectClass = (asset: MediaAsset) => {
    if (asset.aspectRatio === '9:16') return 'aspect-[9/16]';
    if (asset.aspectRatio === '1:1') return 'aspect-square';
    if (asset.aspectRatio === '16:9') return 'aspect-video';
    if (asset.width && asset.height) {
      const ratio = asset.width / asset.height;
      if (ratio < 0.78) return 'aspect-[9/16]';
      if (ratio >= 0.85 && ratio <= 1.15) return 'aspect-square';
      return 'aspect-video';
    }
    return 'aspect-[4/3]';
  };

  const filterTabs: Array<{ id: IdeasFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'image', label: 'Images' },
    { id: 'video', label: 'Videos' },
    { id: 'saved', label: 'Saved' },
  ];

  return (
    <div
      className={`relative min-h-full ${
        studioBackdrop === 'celestial' ? 'space-starfield space-celestial-grid' : ''
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-56 space-horizon-glow"
      />
      <div className="relative mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Header bar */}
        <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
              <span className="font-mono tabular-nums text-[#60A5FA]">
                {combinedAssets.length}
              </span>
              <span>
                {combinedAssets.length === 1 ? 'creation' : 'creations'}
              </span>
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-[#F4F4F5]">
              Ideas
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Visual gallery across every board—inspect frames, bookmark favorites, or reuse any still as a reference.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {combinedAssets.length > 0 && (
              <>
                <div
                  role="group"
                  aria-label="Filter ideas"
                  className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#111114] p-0.5"
                >
                  {filterTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      aria-pressed={filter === tab.id}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                        filter === tab.id
                          ? 'bg-[#3B82F6] text-white'
                          : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative min-w-[180px] flex-1 sm:w-52 sm:flex-none">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search prompts or boards"
                    aria-label="Search ideas"
                    className="w-full rounded-lg border border-white/[0.08] bg-[#111114] py-1.5 pl-8 pr-3 text-xs text-[#F4F4F5] placeholder-[#71717A] transition-colors duration-150 hover:border-white/[0.16] focus:border-[#3B82F6] focus:outline-none focus:ring-1 focus:ring-[#3B82F6]/40"
                  />
                </div>

                <div
                  role="group"
                  aria-label="Ideas layout"
                  className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#111114] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode('masonry')}
                    aria-label="Masonry view"
                    aria-pressed={viewMode === 'masonry'}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors duration-150 ${
                      viewMode === 'masonry'
                        ? 'bg-white/[0.12] text-[#F4F4F5]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    aria-label="List view"
                    aria-pressed={viewMode === 'list'}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors duration-150 ${
                      viewMode === 'list'
                        ? 'bg-white/[0.12] text-[#F4F4F5]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => onStartNew(filter === 'video' ? 'video' : 'image')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2563EB] transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New board
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="relative mt-14 flex flex-col items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114] px-6 py-16 text-center">
            <div className="relative flex h-14 w-14 items-center justify-center">
              <svg
                viewBox="0 0 64 64"
                fill="none"
                aria-hidden="true"
                className="absolute inset-0 h-14 w-14 animate-orbit-slow opacity-60"
              >
                <circle
                  cx="32"
                  cy="32"
                  r="28"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="1"
                  strokeDasharray="4 6"
                />
                <circle cx="32" cy="4" r="2" fill="#3B82F6" />
              </svg>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] bg-[#18181B] text-[#60A5FA]">
                <Sparkles className="h-4.5 w-4.5" />
              </div>
            </div>

            <h2 className="mt-4 text-sm font-semibold text-[#F4F4F5]">
              {combinedAssets.length === 0
                ? 'Your Ideas gallery is empty'
                : 'No creations match the current filter'}
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
              {filter === 'saved'
                ? 'Bookmark any generated image or video to pin it here for quick reference.'
                : 'Generate images or videos in a board and every finished asset will appear here automatically.'}
            </p>
            <button
              type="button"
              onClick={() => onStartNew(filter === 'video' ? 'video' : 'image')}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#18181B] px-4 py-2 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.2] hover:bg-[#27272A] transition-colors duration-150"
            >
              Open studio board
            </button>
          </div>
        ) : viewMode === 'list' ? (
          /* Compact List View */
          <div className="mt-6 overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114]">
            <div className="divide-y divide-white/[0.06]">
              {filtered.map((asset) => {
                const isSaved = Boolean(asset.isSaved || savedUrls.has(asset.url));
                const isThumbFailed = Boolean(failedThumbIds[asset.id]);
                const downloadUrl = getDownloadHref(asset);
                const isConfirmingDelete = confirmDeleteId === asset.id;

                return (
                  <article
                    key={asset.id}
                    className="flex flex-col gap-3 p-3.5 transition-colors duration-150 hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => onPreview(asset)}
                        aria-label={`Inspect ${asset.type}: ${asset.prompt}`}
                        className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-white/[0.08] bg-[#09090B]"
                      >
                        {isThumbFailed ? (
                          <div className="flex h-full w-full items-center justify-center text-[#71717A]">
                            <ImageOff className="h-4 w-4" />
                          </div>
                        ) : asset.type === 'video' ? (
                          <>
                            <video
                              src={asset.url}
                              muted
                              playsInline
                              preload="metadata"
                              onError={() =>
                                setFailedThumbIds((prev) => ({
                                  ...prev,
                                  [asset.id]: true,
                                }))
                              }
                              className="h-full w-full object-cover"
                            />
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                              <Play className="h-3.5 w-3.5 fill-current text-[#F4F4F5]" />
                            </span>
                          </>
                        ) : (
                          <img
                            src={asset.url}
                            alt={asset.prompt}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedThumbIds((prev) => ({
                                ...prev,
                                [asset.id]: true,
                              }))
                            }
                            className="h-full w-full object-cover"
                          />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#A1A1AA]">
                          <span className="font-medium text-[#60A5FA]">
                            {asset.type === 'video' ? 'Video' : 'Image'}
                          </span>
                          {asset.aspectRatio && (
                            <>
                              <span aria-hidden="true" className="text-[#3F3F46]">
                                ·
                              </span>
                              <span className="font-mono tabular-nums">
                                {asset.aspectRatio}
                              </span>
                            </>
                          )}
                          {asset.projectTitle && (
                            <>
                              <span aria-hidden="true" className="text-[#3F3F46]">
                                ·
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenConversation(asset.conversationId)
                                }
                                className="max-w-[180px] truncate text-[#E4E4E7] hover:text-[#60A5FA] transition-colors duration-150"
                              >
                                {asset.projectTitle}
                              </button>
                            </>
                          )}
                          <span aria-hidden="true" className="text-[#3F3F46]">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatRelativeTime(asset.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs text-[#E4E4E7]">
                          {asset.prompt}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-1">
                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteAsset(asset);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-[#F07878] px-2.5 py-1 text-[11px] font-semibold text-[#09090B]"
                          >
                            Confirm delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded border border-white/[0.12] px-2 py-1 text-[11px] text-[#A1A1AA]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={(e) => void handleCopyPrompt(e, asset)}
                            aria-label={copiedId === asset.id ? 'Prompt copied' : 'Copy prompt'}
                            title={copiedId === asset.id ? 'Copied!' : 'Copy prompt'}
                            className="rounded p-1.5 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150"
                          >
                            {copiedId === asset.id ? (
                              <Check className="h-3.5 w-3.5 text-[#5CC99A]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          {(asset.type === 'image' ||
                            isRealFalArtifactId(asset.artifactId)) && (
                            <button
                              type="button"
                              onClick={() => onUseAsReference(asset)}
                              aria-label="Reuse as reference"
                              title="Use as reference in composer"
                              className="rounded p-1.5 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#60A5FA] transition-colors duration-150"
                            >
                              <ImagePlus className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onToggleSave(asset)}
                            aria-label={isSaved ? 'Unsave asset' : 'Save asset'}
                            className={`rounded p-1.5 transition-colors duration-150 ${
                              isSaved
                                ? 'bg-[#3B82F6]/15 text-[#60A5FA]'
                                : 'text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5]'
                            }`}
                          >
                            <Bookmark
                              className={`h-3.5 w-3.5 ${
                                isSaved ? 'fill-current' : ''
                              }`}
                            />
                          </button>
                          <a
                            href={downloadUrl}
                            download
                            aria-label="Download media"
                            className="rounded p-1.5 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(asset.id)}
                            aria-label="Delete media asset"
                            className="rounded p-1.5 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F07878] transition-colors duration-150"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          /* Editorial Masonry View with clean hover overlays */
          <div className="mt-6 columns-1 gap-4 sm:columns-2 lg:columns-3">
            {filtered.map((asset) => {
              const isSaved = Boolean(asset.isSaved || savedUrls.has(asset.url));
              const isThumbFailed = Boolean(failedThumbIds[asset.id]);
              const downloadUrl = getDownloadHref(asset);
              const isConfirmingDelete = confirmDeleteId === asset.id;

              return (
                <article
                  key={asset.id}
                  className="group mb-4 break-inside-avoid overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114] transition-all duration-200 hover:border-white/[0.16]"
                >
                  <div className={`relative w-full overflow-hidden bg-[#09090B] ${getCardAspectClass(asset)}`}>
                    <button
                      type="button"
                      onClick={() => onPreview(asset)}
                      aria-label={`Inspect ${asset.type}: ${asset.prompt}`}
                      className="block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3B82F6]"
                    >
                      {isThumbFailed ? (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#A1A1AA]">
                          <ImageOff className="h-5 w-5 opacity-60" />
                          <span className="text-[11px]">Preview unavailable</span>
                        </div>
                      ) : asset.type === 'video' ? (
                        <>
                          <video
                            src={asset.url}
                            muted
                            playsInline
                            preload="metadata"
                            onError={() =>
                              setFailedThumbIds((prev) => ({
                                ...prev,
                                [asset.id]: true,
                              }))
                            }
                            className="h-full w-full object-cover"
                          />
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 transition-colors duration-200 group-hover:bg-black/15">
                            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-zinc-950/75 text-[#F4F4F5] backdrop-blur-sm">
                              <Play className="ml-0.5 h-4 w-4 fill-current" />
                            </span>
                          </div>
                        </>
                      ) : (
                        <img
                          src={asset.url}
                          alt={asset.prompt}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedThumbIds((prev) => ({
                              ...prev,
                              [asset.id]: true,
                            }))
                          }
                          className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]"
                        />
                      )}
                    </button>

                    {/* Smooth hover overlay for Preview, Download, and Copy Prompt */}
                    {!isThumbFailed && (
                      <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-end bg-gradient-to-b from-black/70 via-black/25 to-transparent p-2.5 opacity-0 transition-opacity duration-200 ease-out group-hover:opacity-100 group-focus-within:opacity-100">
                        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/[0.12] bg-zinc-950/80 p-1 backdrop-blur-md">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPreview(asset);
                            }}
                            aria-label="Preview media"
                            title="Preview full size"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#F4F4F5] transition-colors duration-150 hover:bg-white/[0.14]"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                          </button>
                          <a
                            href={downloadUrl}
                            download
                            onClick={(e) => e.stopPropagation()}
                            aria-label="Download media"
                            title="Download"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#F4F4F5] transition-colors duration-150 hover:bg-white/[0.14]"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={(e) => void handleCopyPrompt(e, asset)}
                            aria-label={copiedId === asset.id ? 'Prompt copied' : 'Copy prompt'}
                            title={copiedId === asset.id ? 'Copied!' : 'Copy prompt'}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#F4F4F5] transition-colors duration-150 hover:bg-white/[0.14]"
                          >
                            {copiedId === asset.id ? (
                              <Check className="h-3.5 w-3.5 text-[#5CC99A]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-3 p-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#A1A1AA]">
                        <span className="font-medium text-[#60A5FA]">
                          {asset.type === 'video' ? 'Video' : 'Image'}
                        </span>
                        {asset.aspectRatio && (
                          <>
                            <span aria-hidden="true" className="text-[#3F3F46]">
                              ·
                            </span>
                            <span className="font-mono tabular-nums">
                              {asset.aspectRatio}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-[#3F3F46]">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatRelativeTime(asset.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#E4E4E7]">
                        {asset.prompt}
                      </p>
                      {asset.projectTitle && (
                        <p className="mt-1 truncate text-[11px] text-[#71717A]">
                          Board: {asset.projectTitle}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-white/[0.08] pt-2.5">
                      {isConfirmingDelete ? (
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-[11px] text-[#F07878]">
                            Delete asset?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteAsset(asset);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded bg-[#F07878] px-2 py-1 text-[11px] font-semibold text-[#09090B]"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded border border-white/[0.12] px-2 py-1 text-[11px] text-[#A1A1AA]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenConversation(asset.conversationId)
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors duration-150"
                          >
                            Open board
                            <ArrowUpRight className="h-3 w-3" />
                          </button>

                          <div className="flex items-center gap-1">
                            {(asset.type === 'image' ||
                              isRealFalArtifactId(asset.artifactId)) && (
                              <button
                                type="button"
                                onClick={() => onUseAsReference(asset)}
                                aria-label="Use as reference"
                                title="Use as reference in composer"
                                className="rounded p-1.5 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#60A5FA] transition-colors duration-150"
                              >
                                <ImagePlus className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onToggleSave(asset)}
                              aria-label={
                                isSaved ? 'Unsave asset' : 'Save asset'
                              }
                              className={`rounded p-1.5 transition-colors duration-150 ${
                                isSaved
                                  ? 'bg-[#3B82F6]/15 text-[#60A5FA]'
                                  : 'text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5]'
                              }`}
                            >
                              <Bookmark
                                className={`h-3.5 w-3.5 ${
                                  isSaved ? 'fill-current' : ''
                                }`}
                              />
                            </button>
                            <a
                              href={downloadUrl}
                              download
                              aria-label="Download media"
                              className="rounded p-1.5 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(asset.id)}
                              aria-label="Delete media asset"
                              className="rounded p-1.5 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F07878] transition-colors duration-150"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
