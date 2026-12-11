import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Loader2,
  Menu,
  PanelLeftOpen,
  Settings2,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import type { AgentHealthStatus } from '../../types/agent';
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
  settings,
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

  const initials =
    settings.profileName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'CF';

  const status = health?.connectionStatus ?? (isCheckingHealth ? 'CONNECTING' : 'SERVICE_UNAVAILABLE');
  const isErrorState =
    status === 'NOT_CONFIGURED' ||
    status === 'INVALID_KEY' ||
    status === 'INSUFFICIENT_PERMISSIONS' ||
    status === 'SERVICE_UNAVAILABLE' ||
    status === 'UNKNOWN_ERROR';

  const statusText = isStreaming
    ? generationStageLabel || 'In production'
    : isCheckingHealth && !health
      ? 'Connecting…'
      : status === 'CONNECTED'
        ? projectStatusLabel || 'Connected'
        : health?.statusLabel || 'Service unavailable';

  const mobileShortLabel =
    status === 'INSUFFICIENT_PERMISSIONS'
      ? 'Permissions'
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
    ? 'bg-[#6C8DFF] shadow-[0_0_8px_rgba(108,141,255,0.85)]'
    : isCheckingHealth && !health
      ? 'bg-[#E5B567]'
      : status === 'CONNECTED'
        ? 'bg-[#5CC99A] shadow-[0_0_8px_rgba(92,201,154,0.6)]'
        : status === 'SERVICE_UNAVAILABLE'
          ? 'bg-[#E5B567]'
          : 'bg-[#F07878]';

  const statusTextToneClass = isStreaming
    ? 'text-[#7AA2FF]'
    : status === 'SERVICE_UNAVAILABLE'
      ? 'text-[#E5B567]'
      : isErrorState
        ? 'text-[#F07878]'
        : 'text-[#8E98AC]';

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#1D2433] bg-[#080A11]/95 px-3 backdrop-blur-sm sm:px-5">
      {/* Left zone: sidebar toggle + project name + fal Agent SDK + live status */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#8E98AC] hover:bg-[#131827] hover:text-[#F4F6FA] transition-colors lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        {!isSidebarOpenDesktop && (
          <button
            type="button"
            onClick={onExpandDesktopSidebar}
            aria-label="Expand sidebar"
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#8E98AC] hover:bg-[#131827] hover:text-[#F4F6FA] transition-colors lg:inline-flex"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-[#F4F6FA]">
            {title}
          </h2>
          <div className="hidden items-center gap-2 text-xs text-[#8E98AC] md:flex">
            <span aria-hidden="true" className="text-[#323C52]">
              ·
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Inspect fal Agent SDK connection and settings"
              className="rounded px-1.5 py-0.5 text-[#8E98AC] hover:bg-[#141A29] hover:text-[#F4F6FA] transition-colors whitespace-nowrap"
            >
              fal Agent SDK
            </button>
            <span aria-hidden="true" className="text-[#323C52]">
              ·
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              title={
                health?.recoveryHint ||
                'Inspect fal Agent SDK connection diagnostics'
              }
              className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 whitespace-nowrap hover:bg-[#141A29] transition-colors"
            >
              {isStreaming || (isCheckingHealth && !health) ? (
                <Loader2 className="h-3 w-3 animate-spin text-[#6C8DFF]" />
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
      </div>

      {/* Right zone: Mobile error indicator + Share + Project Settings + Minimal Profile Menu */}
      <div className="flex shrink-0 items-center gap-1.5">
        {/* Compact visible mobile status button whenever fal needs attention */}
        {!isStreaming && isErrorState && mobileShortLabel && (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={`fal Agent status: ${statusText}. Open connection settings.`}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors md:hidden whitespace-nowrap ${
              status === 'SERVICE_UNAVAILABLE'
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

        {activeView === 'chat' && canShare && (
          <button
            type="button"
            onClick={onShare}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#1D2433] bg-[#101522] px-3 py-1.5 text-xs font-medium text-[#F4F6FA] hover:border-[#2E3A54] hover:bg-[#151C2E] transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="h-3.5 w-3.5 text-[#8E98AC]" />
            <span className="hidden sm:inline">Share</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Project and workspace settings"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8E98AC] hover:bg-[#141A29] hover:text-[#F4F6FA] transition-colors"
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
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1D2433] bg-[#101522] px-2 text-xs font-medium text-[#F4F6FA] hover:border-[#2E3A54] hover:bg-[#151C2E] transition-colors"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded bg-[#1A2236] font-mono text-[10px] font-semibold text-[#7AA2FF]">
              {initials}
            </span>
            <ChevronDown className="h-3 w-3 text-[#8E98AC]" />
          </button>

          {profileOpen && (
            <div
              role="menu"
              aria-label="Profile and workspace menu"
              className="absolute right-0 top-10 z-40 w-64 overflow-hidden rounded-xl border border-[#232D44] bg-[#0C101B] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.7)]"
            >
              <div className="border-b border-[#1D2433] px-2.5 py-2">
                <p className="truncate text-xs font-semibold text-[#F4F6FA]">
                  {settings.profileName}
                </p>
                <p className="truncate text-[11px] text-[#8E98AC]">
                  {settings.profileRole}
                </p>
              </div>

              <div className="border-b border-[#1D2433] px-2.5 py-2">
                <p className="text-[10.5px] font-medium text-[#697389]">
                  AI engine
                </p>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#DCE2EE]">fal Agent SDK</span>
                  <span
                    className={`font-mono text-[10.5px] ${
                      status === 'CONNECTED'
                        ? 'text-[#5CC99A]'
                        : status === 'SERVICE_UNAVAILABLE' ||
                            status === 'CONNECTING'
                          ? 'text-[#E5B567]'
                          : 'text-[#F07878]'
                    }`}
                  >
                    {health?.statusLabel ||
                      (isCheckingHealth ? 'Connecting…' : 'Unavailable')}
                  </span>
                </div>
              </div>

              <div className="pt-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    onOpenSettings();
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#DCE2EE] hover:bg-[#141A29] transition-colors"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#8E98AC]" />
                  Workspace settings
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    onExportHistory();
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-[#DCE2EE] hover:bg-[#141A29] transition-colors"
                >
                  <Download className="h-3.5 w-3.5 text-[#8E98AC]" />
                  Export history JSON
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
