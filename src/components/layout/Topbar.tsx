import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Loader2,
  LogOut,
  Menu,
  PanelLeftOpen,
  Settings2,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import type { AgentHealthStatus, AuthSessionUser } from '../../types/agent';
import type { WorkspaceSettings, WorkspaceView } from '../../types/conversation';

interface TopbarProps {
  title: string;
  projectStatusLabel?: string;
  activeView: WorkspaceView;
  health: AgentHealthStatus | null;
  isCheckingHealth: boolean;
  isSidebarOpenDesktop: boolean;
  onOpenMobileSidebar: () => void;
  onExpandDesktopSidebar: () => void;
  isStreaming: boolean;
  generationStageLabel?: string;
  canShare: boolean;
  onShare: () => void;
  onOpenSettings: () => void;
  onExportHistory: () => void;
  user: AuthSessionUser;
  onLogout: () => void;
  settings: WorkspaceSettings;
}

export function Topbar({
  title,
  projectStatusLabel,
  activeView,
  health,
  isCheckingHealth,
  isSidebarOpenDesktop,
  onOpenMobileSidebar,
  onExpandDesktopSidebar,
  isStreaming,
  generationStageLabel,
  canShare,
  onShare,
  onOpenSettings,
  onExportHistory,
  user,
  onLogout,
}: TopbarProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [profileOpen]);

  const displayName = user.name || user.email;
  const initials =
    displayName
      .split(/[\s.@_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'CF';

  const status =
    health?.connectionStatus ??
    (isCheckingHealth ? 'CONNECTING' : 'SERVICE_UNAVAILABLE');
  const executionMode =
    health?.executionMode ??
    (status === 'CONNECTED'
      ? 'agent'
      : status === 'INSUFFICIENT_PERMISSIONS' && health?.configured
        ? 'direct'
        : 'unavailable');

  const isDirectMode = executionMode === 'direct';
  const isAgentConnected = status === 'CONNECTED' || executionMode === 'agent';
  const isOperational = isAgentConnected || isDirectMode;
  const isErrorState =
    !isOperational &&
    (status === 'NOT_CONFIGURED' ||
      status === 'INVALID_KEY' ||
      status === 'SERVICE_UNAVAILABLE' ||
      status === 'UNKNOWN_ERROR');

  const statusText = isStreaming
    ? generationStageLabel || 'In production'
    : isCheckingHealth && !health
      ? 'Connecting…'
      : isAgentConnected
        ? 'Connected · fal Agent'
        : isDirectMode
          ? 'Connected · fal Direct Mode'
          : health?.statusLabel || 'Service unavailable';

  const mobileShortLabel = isDirectMode
    ? 'Direct Mode'
    : isAgentConnected
      ? 'fal Agent'
      : status === 'INVALID_KEY'
        ? 'Invalid key'
        : status === 'NOT_CONFIGURED'
          ? 'Setup'
          : status === 'SERVICE_UNAVAILABLE'
            ? 'Unavailable'
            : status === 'UNKNOWN_ERROR'
              ? 'Error'
              : null;

  const statusDotClass = isStreaming
    ? 'bg-[#3B82F6]'
    : isCheckingHealth && !health
      ? 'bg-[#E5B567]'
      : isAgentConnected
        ? 'bg-[#5CC99A]'
        : isDirectMode
          ? 'bg-[#3B82F6]'
          : status === 'SERVICE_UNAVAILABLE'
            ? 'bg-[#E5B567]'
            : 'bg-[#F07878]';

  const statusTextToneClass = isStreaming
    ? 'text-[#60A5FA]'
    : isAgentConnected
      ? 'text-[#E4E4E7]'
      : isDirectMode
        ? 'text-[#60A5FA]'
        : status === 'SERVICE_UNAVAILABLE'
          ? 'text-[#E5B567]'
          : isErrorState
            ? 'text-[#F07878]'
            : 'text-[#A1A1AA]';

  const desktopPillClass = isStreaming || isDirectMode
    ? 'border-[#3B82F6]/30 bg-[#3B82F6]/10 hover:border-[#3B82F6]/50 hover:bg-[#3B82F6]/15'
    : isAgentConnected
      ? 'border-[#5CC99A]/30 bg-[#5CC99A]/10 hover:border-[#5CC99A]/50 hover:bg-[#5CC99A]/15'
      : status === 'SERVICE_UNAVAILABLE'
        ? 'border-[#E5B567]/30 bg-[#E5B567]/10 hover:bg-[#E5B567]/15'
        : 'border-[#F07878]/30 bg-[#F07878]/10 hover:bg-[#F07878]/15';

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-2.5 border-b border-white/[0.08] bg-[#09090B]/90 px-3 backdrop-blur-xl sm:px-5">
      {/* Left zone: sidebar toggle + project name + fal status pill */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        {!isSidebarOpenDesktop && (
          <button
            type="button"
            onClick={onExpandDesktopSidebar}
            aria-label="Expand sidebar"
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 lg:inline-flex"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        <div className="flex min-w-0 items-center gap-2.5">
          <h2 className="truncate text-sm font-semibold tracking-tight text-[#F4F4F5]">
            {title}
          </h2>
          {activeView === 'board' && projectStatusLabel && (
            <span className="hidden text-xs text-[#71717A] xl:inline whitespace-nowrap">
              · {projectStatusLabel}
            </span>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            title={
              health?.recoveryHint ||
              'Inspect fal.ai connection and active execution engine'
            }
            className={`hidden md:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 ${desktopPillClass}`}
          >
            {isStreaming || (isCheckingHealth && !health) ? (
              <Loader2 className="h-3 w-3 animate-spin text-[#60A5FA]" />
            ) : (
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`}
              />
            )}
            <span className={statusTextToneClass}>{statusText}</span>
          </button>
        </div>
      </div>

      {/* Right zone: Mobile status indicator + Share + Project Settings + Minimal Profile Menu */}
      <div className="flex shrink-0 items-center gap-1.5">
        {!isStreaming && mobileShortLabel && (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={`fal status: ${statusText}. Open connection settings.`}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 md:hidden whitespace-nowrap ${
              isAgentConnected
                ? 'border-[#5CC99A]/30 bg-[#5CC99A]/10 text-[#5CC99A]'
                : isDirectMode
                  ? 'border-[#3B82F6]/35 bg-[#3B82F6]/10 text-[#60A5FA]'
                  : status === 'SERVICE_UNAVAILABLE'
                    ? 'border-[#E5B567]/35 bg-[#E5B567]/10 text-[#E5B567]'
                    : 'border-[#F07878]/35 bg-[#F07878]/10 text-[#F07878]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`}
            />
            <span>{mobileShortLabel}</span>
          </button>
        )}

        {activeView === 'board' && canShare && (
          <button
            type="button"
            onClick={onShare}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111114] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.16] hover:bg-[#18181B] transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            <Share2 className="h-3.5 w-3.5 text-[#A1A1AA]" />
            <span className="hidden sm:inline">Share</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Project and workspace settings"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150"
        >
          <Settings2 className="h-4 w-4" />
        </button>

        {/* Minimal profile menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            aria-label="Open profile menu"
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111114] px-2 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.16] hover:bg-[#18181B] transition-colors duration-150"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded bg-[#18181B] font-mono text-[10px] font-semibold text-[#60A5FA]">
              {initials}
            </span>
            <ChevronDown className="h-3 w-3 text-[#A1A1AA]" />
          </button>

          {profileOpen && (
            <div
              role="menu"
              aria-label="Profile and workspace menu"
              className="absolute right-0 top-10 z-40 w-64 overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.7)]"
            >
              <div className="border-b border-white/[0.08] px-2.5 py-2">
                <p className="truncate text-xs font-semibold text-[#F4F4F5]">
                  {displayName}
                </p>
                <p className="truncate text-[11px] text-[#71717A]">
                  {user.email}
                </p>
              </div>

              <div className="border-b border-white/[0.08] px-2.5 py-2">
                <p className="text-[10.5px] font-medium text-[#71717A]">
                  AI engine
                </p>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#E4E4E7]">
                    {isDirectMode ? 'fal Direct API' : 'fal Agent SDK'}
                  </span>
                  <span
                    className={`font-mono text-[10.5px] ${
                      isAgentConnected
                        ? 'text-[#5CC99A]'
                        : isDirectMode
                          ? 'text-[#60A5FA]'
                          : status === 'SERVICE_UNAVAILABLE' ||
                              status === 'CONNECTING'
                            ? 'text-[#E5B567]'
                            : 'text-[#F07878]'
                    }`}
                  >
                    {isAgentConnected
                      ? 'fal Agent'
                      : isDirectMode
                        ? 'Direct Mode'
                        : health?.statusLabel ||
                          (isCheckingHealth ? 'Connecting…' : 'Unavailable')}
                  </span>
                </div>
              </div>

              <div className="pt-1.5 space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    onOpenSettings();
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] transition-colors duration-150"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#A1A1AA]" />
                  Workspace settings
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    onExportHistory();
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#E4E4E7] hover:bg-white/[0.06] transition-colors duration-150"
                >
                  <Download className="h-3.5 w-3.5 text-[#A1A1AA]" />
                  Export history JSON
                </button>
                <div className="my-1 border-t border-white/[0.08]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    onLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#F07878] hover:bg-[#F07878]/10 transition-colors duration-150"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
