import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Download,
  Film,
  Image as ImageIcon,
  ImageOff,
  ImagePlus,
  LayoutGrid,
  List,
  Play,
  Plus,
  Search,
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
  kind: 'images' | 'videos' | 'saved';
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

type CategoryFilter = 'all' | 'generated' | 'intermediate' | 'reference';

export function MediaGalleryView({
  kind,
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
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [typeFilter, setTypeFilter] = useState<'all' | 'image' | 'video'>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const combinedAssets = useMemo(() => {
    if (kind !== 'images') return assets;
    const seen = new Set(assets.map((a) => a.url));
    const extras = referenceAssets.filter((r) => !seen.has(r.url));
    return [...assets, ...extras].sort((a, b) => b.createdAt - a.createdAt);
  }, [assets, kind, referenceAssets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return combinedAssets.filter((item) => {
      if (kind === 'saved' && typeFilter !== 'all' && item.type !== typeFilter) {
        return false;
      }
      if (kind !== 'saved' && categoryFilter !== 'all') {
        const cat = item.assetCategory || 'generated';
        if (cat !== categoryFilter) return false;
      }
      if (!q) return true;
      return (
        item.prompt.toLowerCase().includes(q) ||
        (item.model && item.model.toLowerCase().includes(q)) ||
        (item.projectTitle && item.projectTitle.toLowerCase().includes(q))
      );
    });
  }, [categoryFilter, combinedAssets, kind, query, typeFilter]);

  const heading =
    kind === 'images'
      ? 'Image library'
      : kind === 'videos'
        ? 'Video library'
        : 'Saved assets';

  const subtitle =
    kind === 'images'
      ? 'Generated stills, intermediate storyboard frames, and uploaded project references.'
      : kind === 'videos'
        ? 'Generated motion clips and intermediate sequences ready for playback, reuse, and download.'
        : 'Curated images and videos bookmarked across projects for rapid reuse.';

  const categoryOptions: Array<{ id: CategoryFilter; label: string }> =
    kind === 'images'
      ? [
          { id: 'all', label: 'All' },
          { id: 'generated', label: 'Generated' },
          { id: 'intermediate', label: 'Intermediate' },
          { id: 'reference', label: 'References' },
        ]
      : [
          { id: 'all', label: 'All' },
          { id: 'generated', label: 'Generated' },
          { id: 'intermediate', label: 'Intermediate' },
        ];

  const getDownloadHref = (asset: MediaAsset) => {
    const ext = getAssetFileExtension(asset);
    const safeSlug = (asset.artifactId || asset.id || 'media').slice(0, 8);
    return buildMediaDownloadHref(asset.url, `creativeflow-${safeSlug}.${ext}`);
  };

  const getCategoryLabel = (asset: MediaAsset) => {
    if (asset.assetCategory === 'reference') return 'Reference';
    if (asset.assetCategory === 'intermediate') return 'Intermediate';
    return asset.type === 'video' ? 'Video' : 'Image';
  };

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
        <div className="flex flex-col gap-4 border-b border-[#1D2433] pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#8E98AC]">
              <span className="font-mono tabular-nums text-[#6C8DFF]">
                {combinedAssets.length}
              </span>
              <span>
                {combinedAssets.length === 1 ? 'asset stored' : 'assets stored'}
              </span>
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-[#F4F6FA]">
              {heading}
            </h1>
            <p className="mt-1 text-sm text-[#8E98AC]">{subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Filter controls */}
            {kind === 'saved' && combinedAssets.length > 0 && (
              <div
                role="group"
                aria-label="Filter saved media type"
                className="inline-flex items-center rounded-lg border border-[#1D2433] bg-[#0B0E16] p-0.5"
              >
                {(['all', 'image', 'video'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    aria-pressed={typeFilter === t}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                      typeFilter === t
                        ? 'bg-[#171D2C] text-[#F4F6FA]'
                        : 'text-[#8E98AC] hover:text-[#F4F6FA]'
                    }`}
                  >
                    {t === 'all' ? 'All' : `${t}s`}
                  </button>
                ))}
              </div>
            )}

            {kind !== 'saved' && combinedAssets.length > 0 && (
              <div
                role="group"
                aria-label="Filter asset category"
                className="inline-flex items-center rounded-lg border border-[#1D2433] bg-[#0B0E16] p-0.5"
              >
                {categoryOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCategoryFilter(opt.id)}
                    aria-pressed={categoryFilter === opt.id}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      categoryFilter === opt.id
                        ? 'bg-[#171D2C] text-[#F4F6FA]'
                        : 'text-[#8E98AC] hover:text-[#F4F6FA]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Search */}
            {combinedAssets.length > 0 && (
              <div className="relative flex-1 sm:w-52">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#697389]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search prompt or project"
                  aria-label="Filter media assets"
                  className="w-full rounded-lg border border-[#1D2433] bg-[#0B0E16] py-1.5 pl-8 pr-3 text-xs text-[#F4F6FA] placeholder-[#697389] focus:border-[#6C8DFF] focus:outline-none"
                />
              </div>
            )}

            {/* Grid / List View Switcher */}
            {combinedAssets.length > 0 && (
              <div
                role="group"
                aria-label="Library layout"
                className="inline-flex items-center rounded-lg border border-[#1D2433] bg-[#0B0E16] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[#171D2C] text-[#F4F6FA]'
                      : 'text-[#8E98AC] hover:text-[#F4F6FA]'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  aria-pressed={viewMode === 'list'}
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    viewMode === 'list'
                      ? 'bg-[#171D2C] text-[#F4F6FA]'
                      : 'text-[#8E98AC] hover:text-[#F4F6FA]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => onStartNew(kind === 'videos' ? 'video' : 'image')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6C8DFF] px-3.5 py-2 text-xs font-semibold text-[#06070B] shadow-[0_0_20px_rgba(108,141,255,0.2)] hover:bg-[#7FA0FF] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {kind === 'videos' ? 'New video' : 'New project'}
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="relative mt-14 flex flex-col items-center justify-center overflow-hidden rounded-xl border border-[#1D2433] bg-[#0B0E16]/85 px-6 py-16 text-center">
            <div className="relative flex h-14 w-14 items-center justify-center">
              <svg
                viewBox="0 0 64 64"
                fill="none"
                aria-hidden="true"
                className="absolute inset-0 h-14 w-14 animate-orbit-slow opacity-70"
              >
                <circle
                  cx="32"
                  cy="32"
                  r="28"
                  stroke="#232D44"
                  strokeWidth="1"
                  strokeDasharray="4 6"
                />
                <circle cx="32" cy="4" r="2.2" fill="#6C8DFF" />
              </svg>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#1D2433] bg-[#111622] text-[#8E98AC]">
                {kind === 'videos' ? (
                  <Film className="h-4.5 w-4.5 text-[#9B85FF]" />
                ) : kind === 'saved' ? (
                  <Bookmark className="h-4.5 w-4.5 text-[#6C8DFF]" />
                ) : (
                  <ImageIcon className="h-4.5 w-4.5 text-[#6C8DFF]" />
                )}
              </div>
            </div>

            <h2 className="mt-4 text-sm font-semibold text-[#F4F6FA]">
              {combinedAssets.length === 0
                ? kind === 'images'
                  ? 'No images in library yet'
                  : kind === 'videos'
                    ? 'No videos in library yet'
                    : 'No saved assets yet'
                : 'No assets match the current filter'}
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#8E98AC]">
              {kind === 'saved'
                ? 'Bookmark any generated image or video inside a project to curate your saved library here.'
                : 'Start a creative project to produce images, cinematic video clips, or upload visual references—they sync here automatically.'}
            </p>
            <button
              type="button"
              onClick={() => onStartNew(kind === 'videos' ? 'video' : 'image')}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-[#242F46] bg-[#121726] px-4 py-2 text-xs font-medium text-[#F4F6FA] hover:border-[#6C8DFF]/50 hover:bg-[#171E30] transition-colors"
            >
              Open creative studio
            </button>
          </div>
        ) : viewMode === 'list' ? (
          /* Compact List View */
          <div className="mt-6 overflow-hidden rounded-xl border border-[#1D2433] bg-[#0C101B]">
            <div className="divide-y divide-[#1A2130]">
              {filtered.map((asset) => {
                const isSaved = savedUrls.has(asset.url);
                const isThumbFailed = Boolean(failedThumbIds[asset.id]);
                const downloadUrl = getDownloadHref(asset);
                const isConfirmingDelete = confirmDeleteId === asset.id;

                return (
                  <article
                    key={asset.id}
                    className="flex flex-col gap-3 p-3.5 transition-colors hover:bg-[#111626] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => onPreview(asset)}
                        aria-label={`Inspect ${asset.type}: ${asset.prompt}`}
                        className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-[#1D2433] bg-[#07090F]"
                      >
                        {isThumbFailed ? (
                          <div className="flex h-full w-full items-center justify-center text-[#697389]">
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
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
                              <Play className="h-3.5 w-3.5 fill-current text-[#9B85FF]" />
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
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8E98AC]">
                          <span
                            className={
                              asset.type === 'video'
                                ? 'font-medium text-[#9B85FF]'
                                : 'font-medium text-[#6C8DFF]'
                            }
                          >
                            {getCategoryLabel(asset)}
                          </span>
                          {asset.projectTitle && (
                            <>
                              <span aria-hidden="true" className="text-[#323C52]">
                                ·
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenConversation(asset.conversationId)
                                }
                                className="max-w-[180px] truncate text-[#DCE2EE] hover:text-[#7AA2FF] transition-colors"
                              >
                                {asset.projectTitle}
                              </button>
                            </>
                          )}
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
                                {asset.width}×{asset.height}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs text-[#DCE2EE]">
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
                            className="rounded bg-[#F07878] px-2.5 py-1 text-[11px] font-semibold text-[#06070B]"
                          >
                            Confirm delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded border border-[#242F46] px-2 py-1 text-[11px] text-[#8E98AC]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          {(asset.type === 'image' ||
                            isRealFalArtifactId(asset.artifactId)) && (
                            <button
                              type="button"
                              onClick={() => onUseAsReference(asset)}
                              aria-label="Reuse as reference"
                              title="Use as reference in composer"
                              className="rounded p-1.5 text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#6C8DFF] transition-colors"
                            >
                              <ImagePlus className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onToggleSave(asset)}
                            aria-label={isSaved ? 'Unsave asset' : 'Save asset'}
                            className={`rounded p-1.5 transition-colors ${
                              isSaved
                                ? 'bg-[#6C8DFF]/15 text-[#7AA2FF]'
                                : 'text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA]'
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
                            className="rounded p-1.5 text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(asset.id)}
                            aria-label="Delete media asset"
                            className="rounded p-1.5 text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F07878] transition-colors"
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
          /* Editorial Grid View */
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((asset) => {
              const isSaved = savedUrls.has(asset.url);
              const isThumbFailed = Boolean(failedThumbIds[asset.id]);
              const downloadUrl = getDownloadHref(asset);
              const isConfirmingDelete = confirmDeleteId === asset.id;

              return (
                <article
                  key={asset.id}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#1D2433] bg-[#0D111C] transition-colors hover:border-[#2B3752]"
                >
                  <button
                    type="button"
                    onClick={() => onPreview(asset)}
                    aria-label={`Inspect ${asset.type}: ${asset.prompt}`}
                    className="relative aspect-[4/3] w-full overflow-hidden bg-[#07090F] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6C8DFF]"
                  >
                    {isThumbFailed ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#8E98AC]">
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
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/10">
                          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-[#06070B]/80 text-[#F4F6FA] backdrop-blur-xs">
                            <Play className="ml-0.5 h-4 w-4 fill-current text-[#9B85FF]" />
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
                        className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                    )}
                  </button>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8E98AC]">
                        <span
                          className={
                            asset.type === 'video'
                              ? 'font-medium text-[#9B85FF]'
                              : 'font-medium text-[#6C8DFF]'
                          }
                        >
                          {getCategoryLabel(asset)}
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
                              {asset.width}×{asset.height}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#D5DCE8]">
                        {asset.prompt}
                      </p>
                      {asset.projectTitle && (
                        <p className="mt-1.5 truncate text-[11px] text-[#697389]">
                          Project: {asset.projectTitle}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-[#1D2433] pt-2.5">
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
                              className="rounded bg-[#F07878] px-2 py-1 text-[11px] font-semibold text-[#06070B]"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded border border-[#242F46] px-2 py-1 text-[11px] text-[#8E98AC]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenConversation(asset.conversationId)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8E98AC] hover:text-[#F4F6FA] transition-colors"
                          >
                            Open project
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
                                className="rounded p-1.5 text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#6C8DFF] transition-colors"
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
                              className={`rounded p-1.5 transition-colors ${
                                isSaved
                                  ? 'bg-[#6C8DFF]/15 text-[#7AA2FF]'
                                  : 'text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA]'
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
                              className="rounded p-1.5 text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(asset.id)}
                              aria-label="Delete media asset"
                              className="rounded p-1.5 text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F07878] transition-colors"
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
