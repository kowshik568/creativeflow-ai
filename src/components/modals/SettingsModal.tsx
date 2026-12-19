import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { AgentHealthStatus, AuthSessionUser } from '../../types/agent';
import type { Conversation, WorkspaceSettings } from '../../types/conversation';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  health: AgentHealthStatus | null;
  isCheckingHealth: boolean;
  onRefreshHealth: (force?: boolean) => void;
  settings: WorkspaceSettings;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => void;
  conversations: Conversation[];
  onClearHistory: () => void;
  user: AuthSessionUser;
  onLogout: () => void;
  onSaveSessionFalKey: (falKey: string) => Promise<{ ok: boolean; error?: string }>;
  onClearSessionFalKey: () => Promise<{ ok: boolean; error?: string }>;
}

export function SettingsModal({
  isOpen,
  onClose,
  health,
  isCheckingHealth,
  onRefreshHealth,
  settings,
  onUpdateSettings,
  conversations,
  onClearHistory,
  user,
  onLogout,
  onSaveSessionFalKey,
  onClearSessionFalKey,
}: SettingsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [customKeyInput, setCustomKeyInput] = useState('');
  const [isSavingKey, setIsSavingKey] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmClear(false);
      setCustomKeyInput('');
      setKeyFeedback(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customKeyInput.trim();
    if (!trimmed) {
      setKeyFeedback({
        type: 'error',
        text: 'Enter a fal.ai API key in key_id:key_secret format.',
      });
      return;
    }
    setIsSavingKey(true);
    setKeyFeedback(null);
    const result = await onSaveSessionFalKey(trimmed);
    setIsSavingKey(false);
    if (result.ok) {
      setCustomKeyInput('');
      setKeyFeedback({
        type: 'success',
        text: 'Custom key stored in server memory for this session.',
      });
    } else {
      setKeyFeedback({
        type: 'error',
        text: result.error || 'Could not save custom key.',
      });
    }
  };

  const handleClearKey = async () => {
    setIsSavingKey(true);
    setKeyFeedback(null);
    const result = await onClearSessionFalKey();
    setIsSavingKey(false);
    if (result.ok) {
      setCustomKeyInput('');
      setKeyFeedback({
        type: 'success',
        text: 'Cleared session key. Reverted to server default.',
      });
    } else {
      setKeyFeedback({
        type: 'error',
        text: result.error || 'Could not clear custom key.',
      });
    }
  };

  if (!isOpen) return null;

  const connectionStatus =
    health?.connectionStatus ??
    (isCheckingHealth ? 'CONNECTING' : 'SERVICE_UNAVAILABLE');
  const executionMode =
    health?.executionMode ??
    (connectionStatus === 'CONNECTED'
      ? 'agent'
      : connectionStatus === 'INSUFFICIENT_PERMISSIONS' && health?.configured
        ? 'direct'
        : 'unavailable');

  const isDirectMode = executionMode === 'direct';
  const isConnected = connectionStatus === 'CONNECTED';
  const isWarning =
    connectionStatus === 'CONNECTING' ||
    connectionStatus === 'SERVICE_UNAVAILABLE';

  const connectionLabel =
    isCheckingHealth && !health
      ? 'Connecting…'
      : isConnected
        ? 'Connected · fal Agent'
        : isDirectMode
          ? 'Connected · fal Direct Mode'
          : health?.statusLabel || 'Service unavailable';

  const connectionColorClass = isConnected
    ? 'text-[#5CC99A]'
    : isDirectMode
      ? 'text-[#60A5FA]'
      : isWarning
        ? 'text-[#E5B567]'
        : 'text-[#F07878]';

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(conversations, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `creativeflow-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/85 p-4 backdrop-blur-xl"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111114] shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2
              id="settings-modal-title"
              className="text-sm font-semibold text-[#F4F4F5]"
            >
              Workspace settings
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Inspect fal.ai connection, production preferences, studio atmosphere, and account persistence.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace settings"
            className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-[#F4F4F5] transition-colors duration-150"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-6 overflow-y-auto px-5 py-5">
          {/* Dual-Mode fal.ai Engine Status */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#F4F4F5]">
                AI creative engine
              </h3>
              <button
                type="button"
                disabled={isCheckingHealth}
                onClick={() => onRefreshHealth(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#18181B] px-2.5 py-1 text-[11px] font-medium text-[#E4E4E7] hover:border-white/[0.16] hover:bg-[#27272A] transition-colors duration-150 disabled:opacity-50"
              >
                {isCheckingHealth ? (
                  <Loader2 className="h-3 w-3 animate-spin text-[#60A5FA]" />
                ) : (
                  <RefreshCw className="h-3 w-3 text-[#60A5FA]" />
                )}
                Retry connection
              </button>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#09090B] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  {isConnected ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5CC99A]" />
                  ) : isDirectMode ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#60A5FA]" />
                  ) : isCheckingHealth && !health ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#E5B567]" />
                  ) : (
                    <AlertCircle
                      className={`h-4 w-4 shrink-0 ${
                        isWarning ? 'text-[#E5B567]' : 'text-[#F07878]'
                      }`}
                    />
                  )}
                  <span className="text-xs font-semibold text-[#F4F4F5]">
                    {isDirectMode ? 'fal.ai Direct Mode' : 'fal Agent SDK'}
                  </span>
                </div>
                <span
                  className={`font-mono text-[11px] font-medium ${connectionColorClass}`}
                >
                  {connectionLabel}
                </span>
              </div>

              <dl className="mt-3.5 space-y-2 border-t border-white/[0.08] pt-3 text-[11.5px]">
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[#A1A1AA]">Active mode</dt>
                  <dd className="font-medium text-[#F4F4F5]">
                    {isConnected
                      ? 'fal Agent SDK (Primary)'
                      : isDirectMode
                        ? 'Direct fal.ai Subscribe Fallback'
                        : 'Unavailable'}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[#A1A1AA]">Agent probe</dt>
                  <dd className={`font-mono text-[11px] font-medium ${connectionColorClass}`}>
                    {connectionStatus}
                    {typeof health?.httpStatus === 'number'
                      ? ` (HTTP ${health.httpStatus})`
                      : ''}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[#A1A1AA]">Engine</dt>
                  <dd className="text-right text-[#E4E4E7]">
                    {health?.engine || 'Official fal Agent'}{' '}
                    <span className="font-mono text-[10.5px] text-[#A1A1AA]">
                      ({health?.sdk || '@fal-ai/client'}@
                      {health?.sdkVersion || '1.11.0-alpha.4'})
                    </span>
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-[#A1A1AA]">Key source</dt>
                  <dd className="text-right font-mono text-[11px] text-[#E4E4E7]">
                    {health?.keySource === 'session'
                      ? 'Your session key'
                      : health?.keySource === 'server'
                        ? 'Server FAL_KEY'
                        : 'None'}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-[#A1A1AA]">Free fallback</dt>
                  <dd
                    className={`text-right font-mono text-[11px] ${
                      health?.pollinationsConfigured
                        ? 'text-[#5CC99A]'
                        : 'text-[#A1A1AA]'
                    }`}
                  >
                    {health?.pollinationsConfigured
                      ? 'Pollinations FLUX (Ready · images)'
                      : 'Not configured'}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0 text-[#A1A1AA]">Capabilities</dt>
                  <dd className="text-right text-[#E4E4E7]">
                    {isDirectMode
                      ? 'Direct image & video generation, reference image-to-image / still-to-motion'
                      : 'Image generation, Video generation, Multi-turn planning & clarifications'}
                  </dd>
                </div>
              </dl>

              {isDirectMode && (
                <div className="mt-3 space-y-1.5 rounded-lg border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-3 py-2.5 text-[11px] leading-relaxed text-[#E4E4E7]">
                  <p className="font-medium text-[#93C5FD]">
                    Direct fal.ai Mode is active
                  </p>
                  <p className="text-[#E4E4E7]/90">
                    The current <span className="font-mono">FAL_KEY</span> returned HTTP 403 on the Agent SDK endpoint, so image and video prompts automatically route directly through <span className="font-mono">@fal-ai/client</span> (<span className="font-mono">flux/schnell</span>, <span className="font-mono">flux/dev</span>, <span className="font-mono">minimax/video-01</span>, <span className="font-mono">kling-video</span>). Switch to an <span className="font-mono">AGENT</span>-preset key anytime to unlock multi-turn planning.
                  </p>
                </div>
              )}

              {!isConnected && !isDirectMode && (health?.authError || health?.recoveryHint) && (
                <div
                  className={`mt-3 space-y-1.5 rounded-lg border px-3 py-2.5 text-[11px] leading-relaxed ${
                    isWarning
                      ? 'border-[#E5B567]/30 bg-[#E5B567]/8 text-[#F2D59F]'
                      : 'border-[#F07878]/30 bg-[#F07878]/8 text-[#F4B4B4]'
                  }`}
                >
                  {health?.authError && (
                    <p className="font-medium">{health.authError}</p>
                  )}
                  {health?.recoveryHint && (
                    <p className="text-[#E4E4E7]/90">{health.recoveryHint}</p>
                  )}
                </div>
              )}
            </div>

            {/* Session-only BYOK fal.ai key */}
            <form
              onSubmit={(e) => void handleSaveKey(e)}
              className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#09090B] p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="byok-fal-key-input"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F4F4F5]"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#60A5FA]" />
                  Use your own fal.ai API key (optional)
                </label>
                {health?.hasCustomFalKey && (
                  <span className="font-mono text-[10.5px] font-medium text-[#5CC99A]">
                    Active
                  </span>
                )}
              </div>
              <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
                Stored only in server memory for your current signed-in session — never saved to <span className="font-mono">localStorage</span> or SQLite, never sent back to the browser, and cleared on sign-out.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="byok-fal-key-input"
                  type="password"
                  value={customKeyInput}
                  onChange={(e) => setCustomKeyInput(e.target.value)}
                  placeholder="key_id:key_secret"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={isSavingKey}
                  className="min-w-0 flex-1 rounded-md border border-white/[0.08] bg-[#18181B] px-3 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6]/40 focus:outline-none disabled:opacity-50"
                />
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="submit"
                    disabled={isSavingKey || !customKeyInput.trim()}
                    className="inline-flex items-center justify-center rounded-md bg-[#3B82F6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2563EB] transition-colors duration-150 disabled:opacity-40"
                  >
                    {isSavingKey ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Use key'
                    )}
                  </button>
                  {health?.hasCustomFalKey && (
                    <button
                      type="button"
                      disabled={isSavingKey}
                      onClick={() => void handleClearKey()}
                      className="rounded-md border border-white/[0.08] bg-[#18181B] px-2.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F4F5] hover:bg-[#27272A] transition-colors duration-150 disabled:opacity-40"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              {keyFeedback && (
                <p
                  className={`text-[11px] ${
                    keyFeedback.type === 'success'
                      ? 'text-[#5CC99A]'
                      : 'text-[#F07878]'
                  }`}
                >
                  {keyFeedback.text}
                </p>
              )}
            </form>

            <div className="flex items-start gap-2 rounded-lg border border-white/[0.08] bg-[#09090B] px-3 py-2.5 text-[11px] text-[#A1A1AA]">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5CC99A]" />
              <span>
                <span className="font-mono text-[#E4E4E7]">FAL_KEY</span> and <span className="font-mono text-[#E4E4E7]">POLLINATIONS_API_KEY</span> stay strictly server-side and are never exposed in browser storage or client bundles.
              </span>
            </div>
          </section>

          {/* Production Workflow Preferences */}
          <section className="space-y-3.5">
            <h3 className="text-xs font-semibold text-[#F4F4F5]">
              Production preferences
            </h3>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#E4E4E7]">
                  Default generation mode
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Applied when starting a new creative project.
                </p>
              </div>
              <div className="inline-flex rounded-full border border-white/[0.08] bg-[#09090B] p-0.5">
                {(['image', 'video'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onUpdateSettings({ defaultMode: m })}
                    className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition-colors duration-150 ${
                      settings.defaultMode === m
                        ? 'bg-[#3B82F6] text-white'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#E4E4E7]">
                  Default aspect ratio
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Frame ratio used for new creative boards.
                </p>
              </div>
              <div className="inline-flex rounded-full border border-white/[0.08] bg-[#09090B] p-0.5">
                {(['16:9', '9:16', '1:1'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => onUpdateSettings({ defaultAspectRatio: ratio })}
                    className={`rounded-full px-2.5 py-1 font-mono text-xs font-medium tabular-nums transition-colors duration-150 ${
                      (settings.defaultAspectRatio || '16:9') === ratio
                        ? 'bg-[#18181B] text-[#F4F4F5] ring-1 ring-inset ring-white/[0.12]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#E4E4E7]">
                  Ask clarification questions
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Enables <span className="font-mono">fal.on_ambiguity=&quot;ask&quot;</span> so the agent refines ambiguous briefs first.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.askClarifications}
                aria-label="Ask clarification questions"
                onClick={() =>
                  onUpdateSettings({
                    askClarifications: !settings.askClarifications,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 ${
                  settings.askClarifications
                    ? 'border-[#3B82F6] bg-[#3B82F6]'
                    : 'border-white/[0.12] bg-[#18181B]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-150 ${
                    settings.askClarifications ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#E4E4E7]">
                  Review plan before generating
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Requests approval on fal production plans before spending generation credits.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.reviewBeforeGenerating}
                aria-label="Review plan before generating"
                onClick={() =>
                  onUpdateSettings({
                    reviewBeforeGenerating: !settings.reviewBeforeGenerating,
                  })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 ${
                  settings.reviewBeforeGenerating
                    ? 'border-[#3B82F6] bg-[#3B82F6]'
                    : 'border-white/[0.12] bg-[#18181B]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white transition-transform duration-150 ${
                    settings.reviewBeforeGenerating
                      ? 'translate-x-5.5'
                      : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#E4E4E7]">
                  Studio atmosphere
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Choose between deep-space celestial geometry or pure obsidian canvas.
                </p>
              </div>
              <div className="inline-flex rounded-full border border-white/[0.08] bg-[#09090B] p-0.5">
                {([
                  { id: 'celestial', label: 'Celestial' },
                  { id: 'minimal', label: 'Minimal' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ studioBackdrop: opt.id })}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                      settings.studioBackdrop === opt.id
                        ? 'bg-[#18181B] text-[#F4F4F5] ring-1 ring-inset ring-white/[0.12]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Authenticated Session */}
          <section className="space-y-3 border-t border-white/[0.08] pt-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-xs font-semibold text-[#F4F4F5]">
                Authenticated session
              </h3>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogout();
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#F07878]/30 bg-[#F07878]/10 px-2.5 py-1 text-[11px] font-medium text-[#F07878] hover:bg-[#F07878]/15 transition-colors duration-150"
              >
                <LogOut className="h-3 w-3" />
                Sign out
              </button>
            </div>
            <dl className="space-y-1.5 rounded-xl border border-white/[0.08] bg-[#09090B] px-3.5 py-3 text-[11.5px]">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[#A1A1AA]">Account</dt>
                <dd className="truncate font-medium text-[#F4F4F5]">{user.name}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[#A1A1AA]">Email</dt>
                <dd className="truncate font-mono text-[11px] text-[#E4E4E7]">{user.email}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[#A1A1AA]">Role</dt>
                <dd className="text-[#A1A1AA]">{user.role}</dd>
              </div>
            </dl>
          </section>

          {/* Server SQLite Data Controls */}
          <section className="space-y-3 border-t border-white/[0.08] pt-4">
            <h3 className="text-xs font-semibold text-[#F4F4F5]">
              Server SQLite workspace persistence
            </h3>
            <p className="text-[11px] leading-relaxed text-[#A1A1AA]">
              Your boards, prompts, and generated assets are persisted in the server SQLite database isolated strictly to your signed-in account.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExport}
                disabled={conversations.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#18181B] px-3 py-2 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.16] hover:bg-[#27272A] transition-colors duration-150 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5 text-[#A1A1AA]" />
                Export JSON ({conversations.length})
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  disabled={conversations.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#F07878]/30 bg-[#F07878]/10 px-3 py-2 text-xs font-medium text-[#F07878] hover:bg-[#F07878]/15 transition-colors duration-150 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete all boards
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory();
                      setConfirmClear(false);
                    }}
                    className="rounded-lg bg-[#F07878] px-3 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#F48F8F] transition-colors duration-150"
                  >
                    Confirm delete all
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-lg border border-white/[0.08] px-3 py-2 text-xs text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F4F5] transition-colors duration-150"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </motion.div>
    </div>
  );
}
