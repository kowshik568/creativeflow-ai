import { useState } from 'react';
import {
  Bookmark,
  Compass,
  Film,
  FolderKanban,
  Image as ImageIcon,
  PanelLeftClose,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react';
import type {
  Conversation,
  WorkspaceSettings,
  WorkspaceView,
} from '../../types/conversation';
import { CREATIVE_SKILLS } from '../../lib/skills';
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
  imageCount: number;
  videoCount: number;
  savedCount: number;
  settings: WorkspaceSettings;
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
  imageCount,
  videoCount,
  savedCount,
  settings,
  onOpenSettings,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const initials =
    settings.profileName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'CF';

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof ImageIcon;
    count: number;
  }> = [
    {
      id: 'projects',
      label: 'All conversations',
      icon: FolderKanban,
      count: conversations.length,
    },
    {
      id: 'skills',
      label: 'Creative skills',
      icon: Compass,
      count: CREATIVE_SKILLS.length,
    },
    { id: 'images', label: 'Image library', icon: ImageIcon, count: imageCount },
    { id: 'videos', label: 'Video library', icon: Film, count: videoCount },
    { id: 'saved', label: 'Saved assets', icon: Bookmark, count: savedCount },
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
    <div className="flex h-full w-[264px] flex-col border-r border-[#1D2433] bg-[#0B0E16]">
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <button
          type="button"
          onClick={handleNew}
          className="flex items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6C8DFF]"
        >
          <BrandMark size={24} />
          <span className="text-[13px] font-semibold tracking-[0.09em] text-[#F4F6FA] whitespace-nowrap">
            CREATIVEFLOW
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleDesktop}
          aria-label="Collapse sidebar"
          className="hidden h-8 w-8 items-center justify-center rounded-md text-[#8E98AC] hover:bg-[#141A29] hover:text-[#F4F6FA] transition-colors lg:inline-flex"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#8E98AC] hover:bg-[#141A29] hover:text-[#F4F6FA] transition-colors lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Action: New Project */}
      <div className="px-3 pb-2.5">
        <button
          type="button"
          onClick={handleNew}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#222B3F] bg-[#111624] px-3 py-2 text-[13px] font-medium text-[#F4F6FA] transition-all duration-150 hover:border-[#36476B] hover:bg-[#161D30] hover:shadow-[0_0_20px_rgba(108,141,255,0.1)] active:scale-[0.99]"
        >
          <Plus className="h-4 w-4 text-[#6C8DFF]" />
          New project
        </button>
      </div>

      {/* Search Projects */}
      <div className="px-3 pb-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#697389]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects"
            aria-label="Search projects"
            className="w-full rounded-lg border border-[#1D2433] bg-[#07090F] py-1.5 pl-8 pr-3 text-xs text-[#F4F6FA] placeholder-[#697389] transition-colors focus:border-[#6C8DFF]/65 focus:outline-none"
          />
        </div>
      </div>

      {/* Workspace Navigation */}
      <nav aria-label="Creative studio navigation" className="px-3 pb-3">
        <ul className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'bg-[#161D30] text-[#F4F6FA]'
                      : 'text-[#8E98AC] hover:bg-[#111622] hover:text-[#F4F6FA]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#6C8DFF]' : 'text-[#6E788F]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#697389]">
                    {item.count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="mx-3 border-t border-[#1D2433]" />

      {/* Scrollable Recent Projects */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <div className="mb-2 flex items-center justify-between px-2.5">
          <span className="text-[11px] font-medium text-[#758096]">
            Recent projects
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[#535D73]">
            {conversations.length}
          </span>
        </div>

        <ConversationList
          conversations={conversations}
          activeId={activeView === 'chat' ? activeConversationId : null}
          searchQuery={searchQuery}
          onSelect={handleSelectConv}
          onRename={onRenameConversation}
          onDelete={onDeleteConversation}
        />
      </div>

      {/* Bottom Settings & Profile Section */}
      <div className="shrink-0 space-y-1.5 border-t border-[#1D2433] p-3">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-[#8E98AC] hover:bg-[#111622] hover:text-[#F4F6FA] transition-colors"
        >
          <Settings className="h-4 w-4 text-[#6E788F]" />
          Workspace settings
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg border border-transparent px-2 py-2 text-left hover:border-[#1D2433] hover:bg-[#111622] transition-colors"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#222B3F] bg-[#141A29] text-xs font-semibold text-[#F4F6FA]">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-[#F4F6FA]">
              {settings.profileName}
            </p>
            <p className="truncate text-[11px] text-[#697389]">
              {settings.profileRole}
            </p>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent collapsible sidebar */}
      <aside
        aria-label="Workspace navigation"
        className={`hidden shrink-0 overflow-hidden transition-[width] duration-200 ease-out lg:block ${
          isOpenDesktop ? 'w-[264px]' : 'w-0'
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
