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
        <div className="flex flex-col gap-4 border-b border-[#1D2433] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#8E98AC]">
              <span className="font-mono tabular-nums text-[#6C8DFF]">
                {conversations.length}
              </span>
              <span>
                {conversations.length === 1
                  ? 'creative project'
                  : 'creative projects'}
              </span>
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-[#F4F6FA]">
              All conversations
            </h1>
            <p className="mt-1 text-sm text-[#8E98AC]">
              Resume creative sessions with preserved conversation memory, generated media, and project references.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {conversations.length > 0 && (
              <div className="relative flex-1 sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#697389]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search projects"
                  aria-label="Search projects"
                  className="w-full rounded-lg border border-[#1D2433] bg-[#0B0E16] py-1.5 pl-8 pr-3 text-xs text-[#F4F6FA] placeholder-[#697389] focus:border-[#6C8DFF] focus:outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6C8DFF] px-3.5 py-2 text-xs font-semibold text-[#06070B] shadow-[0_0_20px_rgba(108,141,255,0.2)] hover:bg-[#7FA0FF] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New project
            </button>
          </div>
        </div>

        {/* Empty or Filtered Grid */}
        {filtered.length === 0 ? (
          <div className="mt-12 flex flex-col items-center justify-center rounded-xl border border-[#1D2433] bg-[#0B0E16]/85 px-6 py-16 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#1D2433] bg-[#111622] text-[#6C8DFF]">
              <FolderOpen className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-sm font-semibold text-[#F4F6FA]">
              {conversations.length === 0
                ? 'No projects started yet'
                : `No projects matching "${query}"`}
            </h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#8E98AC]">
              Start a new creative brief or pick a guided workflow from Creative skills to begin producing visuals.
            </p>
            <button
              type="button"
              onClick={onNewProject}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-[#242F46] bg-[#121726] px-4 py-2 text-xs font-medium text-[#F4F6FA] hover:border-[#6C8DFF]/50 hover:bg-[#171E30] transition-colors"
            >
              Start a new project
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((conv) => {
              const mediaItems = conv.messages.flatMap((m) => m.media ?? []);
              const imageCount = mediaItems.filter((m) => m.type === 'image').length;
              const videoCount = mediaItems.filter((m) => m.type === 'video').length;
              const refCount = conv.projectReferences?.length ?? 0;
              const lastMsg = conv.messages[conv.messages.length - 1];
              const previewThumb =
                mediaItems.find((m) => m.type === 'image')?.url ??
                conv.projectReferences?.[0]?.url;
              const isCurrent = conv.id === activeConversationId;
              const isEditing = editingId === conv.id;
              const isConfirmingDelete = confirmDeleteId === conv.id;

              const statusLabel =
                lastMsg?.status === 'in_progress' || lastMsg?.status === 'queued'
                  ? 'Active'
                  : lastMsg?.status === 'failed'
                    ? 'Needs attention'
                    : mediaItems.length > 0
                      ? 'Produced'
                      : 'Draft';

              return (
                <article
                  key={conv.id}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-[#0D111C]/95 transition-colors ${
                    isCurrent
                      ? 'border-[#384C78]'
                      : 'border-[#1D2433] hover:border-[#2B3752]'
                  }`}
                >
                  {/* Visual header strip if project has produced visuals or references */}
                  <button
                    type="button"
                    onClick={() => onOpenProject(conv.id)}
                    className="relative flex h-32 w-full items-center justify-center overflow-hidden border-b border-[#1A2130] bg-[#080B12] text-left"
                  >
                    {previewThumb ? (
                      <>
                        <img
                          src={previewThumb}
                          alt={conv.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D111C] via-transparent to-transparent opacity-80"
                        />
                      </>
                    ) : (
                      <div className="flex flex-col items-center gap-1.5 text-[#545E73]">
                        {conv.lastMode === 'video' ? (
                          <Film className="h-5 w-5 text-[#9B85FF]/60" />
                        ) : (
                          <ImageIcon className="h-5 w-5 text-[#6C8DFF]/60" />
                        )}
                        <span className="text-[11px]">
                          {conv.skillTitle || (conv.lastMode === 'video' ? 'Video session' : 'Image session')}
                        </span>
                      </div>
                    )}
                  </button>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#8E98AC]">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={
                              statusLabel === 'Produced'
                                ? 'text-[#5CC99A]'
                                : statusLabel === 'Active'
                                  ? 'text-[#6C8DFF]'
                                  : statusLabel === 'Needs attention'
                                    ? 'text-[#F07878]'
                                    : 'text-[#8E98AC]'
                            }
                          >
                            {statusLabel}
                          </span>
                          <span aria-hidden="true" className="text-[#323C52]">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatRelativeTime(conv.updatedAt)}
                          </span>
                        </div>
                        {isCurrent && (
                          <span className="font-mono text-[10px] uppercase tracking-wider text-[#6C8DFF]">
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
                            className="min-w-0 flex-1 rounded border border-[#6C8DFF] bg-[#080B12] px-2 py-1 text-xs text-[#F4F6FA] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={commitRename}
                            aria-label="Save project title"
                            className="rounded p-1 text-[#5CC99A] hover:bg-[#171D2C]"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Cancel rename"
                            className="rounded p-1 text-[#8E98AC] hover:bg-[#171D2C]"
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
                          <h2 className="truncate text-sm font-semibold text-[#F4F6FA] group-hover:text-[#7AA2FF] transition-colors">
                            {conv.title}
                          </h2>
                        </button>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#8E98AC]">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <ImageIcon className="h-3 w-3 text-[#6C8DFF]" />
                          {imageCount}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Film className="h-3 w-3 text-[#9B85FF]" />
                          {videoCount}
                        </span>
                        {refCount > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Paperclip className="h-3 w-3 text-[#8E98AC]" />
                            {refCount} ref{refCount === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#1A2130] pt-2.5">
                      {isConfirmingDelete ? (
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-[11px] text-[#F07878]">
                            Delete project?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProject(conv.id);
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
                            onClick={() => onOpenProject(conv.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#7AA2FF] hover:text-[#9BB8FF] transition-colors"
                          >
                            Open workspace
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startRename(conv)}
                              aria-label={`Rename ${conv.title}`}
                              className="rounded p-1.5 text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(conv.id)}
                              aria-label={`Delete ${conv.title}`}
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
