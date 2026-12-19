import { useEffect, useRef, useState } from 'react';
import { Check, MoreHorizontal, Pencil, Trash2, X } from 'lucide-react';
import type { Conversation } from '../../types/conversation';
import { formatRelativeTime, groupConversationsByDate } from '../../lib/agentUtils';

interface ConversationListProps {
  conversations: Conversation[];
  activeId: string | null;
  searchQuery: string;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}

export function ConversationList({
  conversations,
  activeId,
  searchQuery,
  onSelect,
  onRename,
  onDelete,
}: ConversationListProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
        setConfirmDeleteId(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openMenuId]);

  useEffect(() => {
    if (editingId) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingId]);

  const filtered = searchQuery.trim()
    ? conversations.filter((conv) => {
        const q = searchQuery.toLowerCase();
        if (conv.title.toLowerCase().includes(q)) return true;
        return conv.messages.some((m) => m.content.toLowerCase().includes(q));
      })
    : conversations;

  const groups = groupConversationsByDate(filtered);

  const startRename = (conv: Conversation) => {
    setOpenMenuId(null);
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitRename = (id: string) => {
    if (draftTitle.trim()) {
      onRename(id, draftTitle.trim());
    }
    setEditingId(null);
  };

  if (conversations.length === 0) {
    return (
      <div className="px-3 py-6 text-center">
        <p className="text-xs text-[#71717A]">No boards yet.</p>
        <p className="mt-1 text-[11px] text-[#52525B]">
          Send a prompt to start a board.
        </p>
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="px-3 py-6 text-center">
        <p className="text-xs text-[#71717A]">
          No matches for &ldquo;{searchQuery}&rdquo;
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-1.5 px-2.5 text-[11px] font-medium text-[#71717A]">
            {group.label}
          </p>
          <ul className="space-y-0.5">
            {group.items.map((conv) => {
              const isActive = conv.id === activeId;
              const isEditing = editingId === conv.id;
              const isMenuOpen = openMenuId === conv.id;

              return (
                <li key={conv.id} className="relative">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(conv.id);
                      }}
                      className="flex items-center gap-1 rounded-lg border border-[#3B82F6]/60 bg-[#18181B] px-2 py-1"
                    >
                      <input
                        ref={inputRef}
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        aria-label="Rename board"
                        className="min-w-0 flex-1 bg-transparent text-xs text-[#F4F4F5] focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Save title"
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
                    </form>
                  ) : (
                    <div
                      className={`group flex items-center gap-1.5 rounded-lg pr-1 transition-colors duration-150 ${
                        isActive
                          ? 'bg-white/[0.07] text-[#F4F4F5]'
                          : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#F4F4F5]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelect(conv.id)}
                        className="flex min-w-0 flex-1 flex-col items-start rounded-lg px-2.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#3B82F6]"
                      >
                        <span className="w-full truncate text-[13px] font-medium leading-snug">
                          {conv.title}
                        </span>
                        <span className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[#71717A]">
                          {formatRelativeTime(conv.updatedAt)}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(null);
                          setOpenMenuId(isMenuOpen ? null : conv.id);
                        }}
                        aria-label={`Actions for ${conv.title}`}
                        aria-expanded={isMenuOpen}
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#A1A1AA] transition-all duration-150 hover:bg-white/[0.08] hover:text-[#F4F4F5] ${
                          isMenuOpen || isActive
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                        }`}
                      >
                        <MoreHorizontal className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {isMenuOpen && (
                    <div
                      ref={menuRef}
                      role="menu"
                      className="absolute right-1 top-10 z-30 w-40 rounded-lg border border-white/[0.08] bg-[#111114] p-1 shadow-[0_14px_36px_rgba(0,0,0,0.7)]"
                    >
                      {confirmDeleteId === conv.id ? (
                        <div className="space-y-1.5 p-1.5">
                          <p className="text-[11px] text-[#F07878]">
                            Delete this board?
                          </p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setConfirmDeleteId(null);
                                onDelete(conv.id);
                              }}
                              className="flex-1 rounded bg-[#F07878] px-2 py-1 text-[11px] font-semibold text-[#09090B] hover:bg-[#F48F8F] transition-colors duration-150"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded border border-white/[0.12] px-2 py-1 text-[11px] text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors duration-150"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => startRename(conv)}
                            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[#A1A1AA]" />
                            Rename
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => setConfirmDeleteId(conv.id)}
                            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#F07878] hover:bg-[#F07878]/10 transition-colors duration-150"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
