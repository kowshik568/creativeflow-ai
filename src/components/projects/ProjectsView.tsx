import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation } from '../../types/conversation';
import { formatRelativeTime } from '../../lib/agentUtils';

interface ProjectsViewProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  studioBackdrop: 'celestial' | 'minimal';
  onOpenProject: (id: string) => void;
  onNewProject: () => void;
  onRenameProject: (id: string, title: string) => void;
  onDeleteProject: (id: string) => void;
}

export function ProjectsView({
  conversations,
  activeConversationId,
  studioBackdrop,
  onOpenProject,
  onNewProject,
  onRenameProject,
  onDeleteProject,
}: ProjectsViewProps) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (!q) return true;
      return (
        conv.title.toLowerCase().includes(q) ||
        (conv.skillTitle && conv.skillTitle.toLowerCase().includes(q)) ||
        conv.messages.some((m) => m.content.toLowerCase().includes(q))
      );
    });
  }, [conversations, query]);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
    setConfirmDeleteId(null);
  };

  const commitRename = () => {
    if (editingId && draftTitle.trim()) {
      onRenameProject(editingId, draftTitle.trim());
    }
    setEditingId(null);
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
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
              <span className="font-mono tabular-nums text-[#60A5FA]">
                {conversations.length}
              </span>
              <span>{conversations.length === 1 ? 'board' : 'boards'}</span>
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-[#F4F4F5]">
              Boards
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Visual production boards persisted in your studio account with prompts, aspect frames, and generated assets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {conversations.length > 0 && (
              <div className="relative min-w-[180px] flex-1 sm:w-56 sm:flex-none">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search boards"
                  aria-label="Search boards"
                  className="w-full rounded-lg border border-white/[0.08] bg-[#111114] py-1.5 pl-8 pr-3 text-xs text-[#F4F4F5] placeholder-[#71717A] transition-colors duration-150 hover:border-white/[0.16] focus:border-[#3B82F6] focus:outline-none focus:ring-1 focus:ring-[#3B82F6]/40"
                />
              </div>
            )}

            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2563EB] transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New board
            </button>
          </div>
        </div>

        {/* Empty or Filtered Grid */}
        {filtered.length === 0 ? (
          <div className="mt-12 flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#111114] px-6 py-16 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/[0.08] bg-[#18181B] text-[#60A5FA]">
              <FolderOpen className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-sm font-semibold text-[#F4F4F5]">
              {conversations.length === 0
                ? 'No boards created yet'
                : `No boards matching "${query}"`}
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#A1A1AA]">
              Start a new creative board or pick a Real-Asset Studio Workflow to generate images and videos.
            </p>
            <button
              type="button"
              onClick={onNewProject}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#18181B] px-4 py-2 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.2] hover:bg-[#27272A] transition-colors duration-150"
            >
              Create a board
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((conv) => {
              const mediaItems = conv.messages.flatMap((m) => m.media ?? []);
              const imageCount =
                conv.messages.length > 0
                  ? mediaItems.filter((m) => m.type === 'image').length
                  : conv.imageCount ?? 0;
              const videoCount =
                conv.messages.length > 0
                  ? mediaItems.filter((m) => m.type === 'video').length
                  : conv.videoCount ?? 0;
              const totalCount = imageCount + videoCount;
              const refCount = conv.projectReferences?.length ?? 0;
              const lastMsg = conv.messages[conv.messages.length - 1];
              const previewThumb =
                conv.previewUrl ??
                mediaItems.find((m) => m.type === 'image')?.url ??
                mediaItems.find((m) => m.type === 'video')?.url ??
                conv.projectReferences?.[0]?.url ??
                null;
              const isVideoThumb =
                Boolean(previewThumb) &&
                (/\.(mp4|webm|mov)(\?|$)/i.test(previewThumb ?? '') ||
                  (mediaItems.length > 0 &&
                    mediaItems.every((m) => m.type === 'video') &&
                    previewThumb === mediaItems[0]?.url));
              const isCurrent = conv.id === activeConversationId;
              const isEditing = editingId === conv.id;
              const isConfirmingDelete = confirmDeleteId === conv.id;

              const statusLabel =
                lastMsg?.status === 'in_progress' || lastMsg?.status === 'queued'
                  ? 'Active'
                  : lastMsg?.status === 'failed'
                    ? 'Needs attention'
                    : totalCount > 0
                      ? 'Produced'
                      : 'Draft';

              return (
                <article
                  key={conv.id}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-[#111114] transition-all duration-200 ${
                    isCurrent
                      ? 'border-[#3B82F6]/45'
                      : 'border-white/[0.08] hover:border-white/[0.16]'
                  }`}
                >
                  {/* Visual preview strip */}
                  <button
                    type="button"
                    onClick={() => onOpenProject(conv.id)}
                    className="relative flex h-36 w-full items-center justify-center overflow-hidden border-b border-white/[0.08] bg-[#09090B] text-left"
                  >
                    {previewThumb ? (
                      <>
                        {isVideoThumb ? (
                          <video
                            src={previewThumb}
                            muted
                            playsInline
                            preload="metadata"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <img
                            src={previewThumb}
                            alt={conv.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]"
                          />
                        )}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#111114] via-transparent to-transparent opacity-80"
                        />
                      </>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-[#71717A]">
                        {conv.lastMode === 'video' ? (
                          <Film className="h-5 w-5 text-[#60A5FA]/60" />
                        ) : (
                          <ImageIcon className="h-5 w-5 text-[#60A5FA]/60" />
                        )}
                        <span className="text-[11px]">
                          {conv.skillTitle ||
                            (conv.lastMode === 'video'
                              ? 'Video board'
                              : 'Image board')}
                        </span>
                      </div>
                    )}
                  </button>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={
                              statusLabel === 'Produced'
                                ? 'text-[#5CC99A]'
                                : statusLabel === 'Active'
                                  ? 'text-[#60A5FA]'
                                  : statusLabel === 'Needs attention'
                                    ? 'text-[#F07878]'
                                    : 'text-[#A1A1AA]'
                            }
                          >
                            {statusLabel}
                          </span>
                          <span aria-hidden="true" className="text-[#3F3F46]">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatRelativeTime(conv.updatedAt)}
                          </span>
                          {conv.aspectRatio && (
                            <>
                              <span aria-hidden="true" className="text-[#3F3F46]">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-[#71717A]">
                                {conv.aspectRatio}
                              </span>
                            </>
                          )}
                        </div>
                        {isCurrent && (
                          <span className="font-mono text-[10px] uppercase tracking-wider text-[#60A5FA]">
                            Open
                          </span>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="mt-2 flex items-center gap-1">
                          <input
                            type="text"
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename();
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                            className="min-w-0 flex-1 rounded border border-[#3B82F6] bg-[#09090B] px-2 py-1 text-xs text-[#F4F4F5] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={commitRename}
                            aria-label="Save board title"
                            className="rounded p-1 text-[#5CC99A] hover:bg-white/[0.06] transition-colors duration-150"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel rename"
                            className="rounded p-1 text-[#A1A1AA] hover:bg-white/[0.06] transition-colors duration-150"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenProject(conv.id)}
                          className="mt-1.5 block w-full text-left"
                        >
                          <h2 className="truncate text-sm font-semibold text-[#F4F4F5] group-hover:text-[#60A5FA] transition-colors duration-150">
                            {conv.title}
                          </h2>
                        </button>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#A1A1AA]">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <ImageIcon className="h-3 w-3 text-[#60A5FA]" />
                          {imageCount}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Film className="h-3 w-3 text-[#A1A1AA]" />
                          {videoCount}
                        </span>
                        {refCount > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Paperclip className="h-3 w-3 text-[#71717A]" />
                            {refCount} ref{refCount === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-white/[0.08] pt-2.5">
                      {isConfirmingDelete ? (
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-[11px] text-[#F07878]">
                            Delete board?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProject(conv.id);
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
                            onClick={() => onOpenProject(conv.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] transition-colors duration-150"
                          >
                            Open board
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startRename(conv)}
                              aria-label={`Rename ${conv.title}`}
                              className="rounded p-1.5 text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(conv.id)}
                              aria-label={`Delete ${conv.title}`}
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
