import { useState } from 'react';
import {
  FolderKanban,
  LogOut,
  PanelLeftClose,
  Plus,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { AuthSessionUser } from '../../types/agent';
import type {
  Conversation,
  WorkspaceSettings,
  WorkspaceView,
} from '../../types/conversation';
import { BrandMark } from '../ui/BrandMark';
import { ConversationList } from '../history/ConversationList';

interface SidebarProps {
  isOpenDesktop: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onToggleDesktop: () => void;
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onNewConversation: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  ideasCount: number;
  settings: WorkspaceSettings;
  user: AuthSessionUser;
  onLogout: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({
  isOpenDesktop,
  isOpenMobile,
  onCloseMobile,
  onToggleDesktop,
  activeView,
  onSelectView,
  conversations,
  activeConversationId,
  onNewConversation,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  ideasCount,
  user,
  onLogout,
  onOpenSettings,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const displayName = user.name || user.email;
  const initials =
    displayName
      .split(/[\s.@_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'CF';

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof FolderKanban;
    count: number;
  }> = [
    {
      id: 'boards',
      label: 'Boards',
      icon: FolderKanban,
      count: conversations.length,
    },
    {
      id: 'ideas',
      label: 'Ideas',
      icon: Sparkles,
      count: ideasCount,
    },
  ];

  const handleNavClick = (view: WorkspaceView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const handleSelectConv = (id: string) => {
    onSelectConversation(id);
    onCloseMobile();
  };

  const handleNew = () => {
    onNewConversation();
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full w-[260px] flex-col border-r border-white/[0.08] bg-[#111114]">
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={handleNew}
          className="flex items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
        >
          <BrandMark size={24} />
          <span className="text-[13px] font-semibold tracking-[0.09em] text-[#F4F4F5] whitespace-nowrap">
            CREATIVEFLOW
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleDesktop}
          aria-label="Collapse sidebar"
          className="hidden h-8 w-8 items-center justify-center rounded-md text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 lg:inline-flex"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Action: New Board */}
      <div className="px-3 pb-2.5">
        <button
          type="button"
          onClick={handleNew}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-[#18181B] px-3 py-2 text-[13px] font-medium text-[#F4F4F5] transition-all duration-150 hover:border-white/[0.16] hover:bg-[#1E1E22] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
        >
          <Plus className="h-4 w-4 text-[#60A5FA]" />
          New board
        </button>
      </div>

      {/* Minimal Primary Navigation: Boards + Ideas */}
      <nav aria-label="Creative studio navigation" className="px-3 pb-3">
        <ul className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeView === item.id ||
              (item.id === 'boards' && activeView === 'board' && !activeConversationId);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 ${
                    isActive
                      ? 'bg-white/[0.07] text-[#F4F4F5]'
                      : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#F4F4F5]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#60A5FA]' : 'text-[#71717A]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
                    {item.count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Search Boards */}
      <div className="px-3 pb-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search boards"
            aria-label="Search boards"
            className="w-full rounded-lg border border-white/[0.08] bg-[#09090B] py-1.5 pl-8 pr-3 text-xs text-[#F4F4F5] placeholder-[#71717A] transition-colors duration-150 hover:border-white/[0.16] focus:border-[#3B82F6] focus:outline-none focus:ring-1 focus:ring-[#3B82F6]/40"
          />
        </div>
      </div>

      <div className="mx-3 border-t border-white/[0.08]" />

      {/* Scrollable Recent Boards */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <div className="mb-2 flex items-center justify-between px-2.5">
          <span className="text-[11px] font-medium text-[#71717A]">
            Your boards
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[#52525B]">
            {conversations.length}
          </span>
        </div>

        <ConversationList
          conversations={conversations}
          activeId={activeView === 'board' ? activeConversationId : null}
          searchQuery={searchQuery}
          onSelect={handleSelectConv}
          onRename={onRenameConversation}
          onDelete={onDeleteConversation}
        />
      </div>

      {/* Bottom Settings & Profile Section */}
      <div className="shrink-0 space-y-1.5 border-t border-white/[0.08] p-3">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#F4F4F5] transition-colors duration-150"
        >
          <Settings className="h-4 w-4 text-[#71717A]" />
          Settings
        </button>

        <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#09090B] px-2 py-2 transition-colors duration-150 hover:border-white/[0.16]">
          <button
            type="button"
            onClick={() => {
              onOpenSettings();
              onCloseMobile();
            }}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left hover:opacity-90 transition-opacity duration-150"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B] text-xs font-semibold text-[#60A5FA]">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[#F4F4F5]">
                {displayName}
              </p>
              <p className="truncate text-[11px] text-[#71717A]">
                {user.email}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onLogout();
            }}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#71717A] hover:bg-white/[0.06] hover:text-[#F07878] transition-colors duration-150"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent collapsible sidebar */}
      <aside
        aria-label="Workspace navigation"
        className={`hidden shrink-0 overflow-hidden transition-[width] duration-200 ease-out lg:block ${
          isOpenDesktop ? 'w-[260px]' : 'w-0'
        }`}
      >
        {isOpenDesktop && sidebarContent}
      </aside>

      {/* Mobile slide-over navigation drawer */}
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
