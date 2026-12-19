import { useEffect, useRef } from 'react';
import {
  ArrowUp,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Paperclip,
  Plus,
  Square,
  X,
} from 'lucide-react';
import type {
  AspectRatioOption,
  FalConnectionStatus,
  FalExecutionMode,
  GenerationMode,
  UploadedAttachment,
} from '../../types/agent';
import type { ProjectReference } from '../../types/conversation';

const ASPECT_RATIOS: AspectRatioOption[] = ['16:9', '9:16', '1:1'];

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  mode: GenerationMode;
  onModeChange: (mode: GenerationMode) => void;
  aspectRatio: AspectRatioOption;
  onAspectRatioChange: (ratio: AspectRatioOption) => void;
  attachments: UploadedAttachment[];
  projectReferences?: ProjectReference[];
  onAttachFiles: (files: FileList) => void;
  onAttachProjectReference?: (ref: ProjectReference) => void;
  onRemoveProjectReference?: (url: string) => void;
  onRemoveAttachment: (id: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  isStreaming: boolean;
  connectionStatus: FalConnectionStatus | null;
  executionMode?: FalExecutionMode | null;
  isCheckingHealth?: boolean;
  onOpenSettings?: () => void;
  statusText?: string;
}

export function Composer({
  value,
  onChange,
  mode,
  onModeChange,
  aspectRatio,
  onAspectRatioChange,
  attachments,
  projectReferences = [],
  onAttachFiles,
  onAttachProjectReference,
  onRemoveProjectReference,
  onRemoveAttachment,
  onSubmit,
  onCancel,
  isStreaming,
  connectionStatus,
  executionMode = null,
  isCheckingHealth = false,
  onOpenSettings,
  statusText,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 176)}px`;
  }, [value]);

  const hasUploading = attachments.some((a) => a.status === 'uploading');
  const canSend = !isStreaming && !hasUploading && value.trim().length > 0;

  const attachedUrls = new Set(
    attachments.map((a) => a.remoteUrl || a.previewUrl),
  );
  const reusableProjectRefs = projectReferences.filter(
    (ref) => !attachedUrls.has(ref.url),
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        onSubmit();
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onAttachFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div className="pointer-events-none sticky bottom-0 z-20 w-full bg-gradient-to-t from-[#09090B] via-[#09090B]/92 to-transparent px-3 pb-3 pt-4 sm:px-6 sm:pb-4">
      <div className="pointer-events-auto mx-auto w-full max-w-3xl">
        {/* Persistent Board References quick-reuse bar */}
        {reusableProjectRefs.length > 0 && onAttachProjectReference && (
          <div className="mb-2 flex items-center gap-2 overflow-x-auto pb-1">
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#71717A]">
              <Layers className="h-3 w-3 text-[#60A5FA]" />
              Board references
            </span>
            {reusableProjectRefs.slice(0, 6).map((ref) => (
              <div
                key={ref.id}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111114]/90 p-1 pr-2 backdrop-blur-md transition-colors duration-150 hover:border-white/[0.16]"
              >
                {ref.mimeType?.startsWith('video/') ? (
                  <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[#18181B] text-[#60A5FA]">
                    <Film className="h-3 w-3" />
                  </div>
                ) : (
                  <img
                    src={ref.url}
                    alt={ref.name}
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 rounded-full object-cover"
                  />
                )}
                <button
                  type="button"
                  disabled={isStreaming || attachments.length >= 4}
                  onClick={() => onAttachProjectReference(ref)}
                  title={`Attach "${ref.name}" to next prompt`}
                  className="inline-flex items-center gap-1 text-[11px] text-[#E4E4E7] hover:text-[#60A5FA] transition-colors duration-150 disabled:opacity-40"
                >
                  <span className="max-w-[110px] truncate">{ref.name}</span>
                  <Plus className="h-3 w-3 text-[#60A5FA]" />
                </button>
                {onRemoveProjectReference && (
                  <button
                    type="button"
                    onClick={() => onRemoveProjectReference(ref.url)}
                    aria-label={`Remove ${ref.name} from board references`}
                    className="rounded-full p-0.5 text-[#71717A] hover:text-[#F07878] transition-colors duration-150"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Obsidian Studio floating dark-glass composer surface */}
        <div className="rounded-2xl border border-white/[0.08] bg-zinc-950/85 backdrop-blur-xl shadow-[0_18px_48px_rgba(0,0,0,0.68)] ring-1 ring-inset ring-white/[0.04] transition-all duration-200 focus-within:border-white/[0.16] focus-within:ring-[#3B82F6]/45">
          {/* Attached reference media previews */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 border-b border-white/[0.08] px-3.5 pt-3 pb-2.5">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="group relative flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#18181B] p-1.5 pr-2.5"
                >
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-[#09090B]">
                    {att.mimeType.startsWith('video/') ? (
                      <div className="flex h-full w-full items-center justify-center bg-[#111114] text-[#60A5FA]">
                        <Film className="h-4 w-4" />
                      </div>
                    ) : (
                      <img
                        src={att.previewUrl}
                        alt={att.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    )}
                    {att.status === 'uploading' && (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#09090B]/75">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#60A5FA]" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 max-w-[148px]">
                    <p className="truncate text-xs font-medium text-[#F4F4F5]">
                      {att.name}
                    </p>
                    <p
                      className={`truncate text-[11px] ${
                        att.status === 'error'
                          ? 'text-[#F07878]'
                          : att.status === 'uploading'
                            ? 'text-[#60A5FA]'
                            : 'text-[#A1A1AA]'
                      }`}
                    >
                      {att.status === 'uploading'
                        ? 'Uploading to fal…'
                        : att.status === 'error'
                          ? att.error || 'Upload failed'
                          : att.artifactId
                            ? 'fal artifact ready'
                            : 'Reference ready'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="rounded p-1 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-[#F4F4F5] transition-colors duration-150"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Multiline prompt input */}
          <div className="px-4 pt-3.5 pb-1.5">
            <label htmlFor="creativeflow-prompt" className="sr-only">
              Describe what you want to create
            </label>
            <textarea
              id="creativeflow-prompt"
              ref={textareaRef}
              rows={2}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isStreaming}
              placeholder={
                mode === 'video'
                  ? 'Describe your motion shot, camera movement, and atmosphere...'
                  : 'What do you want to see? Describe subject, lighting, framing, or mood...'
              }
              className="block max-h-[176px] min-h-[42px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#F4F4F5] placeholder-[#71717A] focus:outline-none disabled:opacity-60"
            />
          </div>

          {/* Composer toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Hidden file input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                onChange={handleFileChange}
                className="hidden"
                aria-label="Attach reference image"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isStreaming || attachments.length >= 4}
                aria-label="Attach reference image"
                title="Attach reference image (PNG, JPEG, WebP, GIF up to 10 MB)"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-transparent px-2.5 text-xs font-medium text-[#A1A1AA] hover:border-white/[0.12] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
              >
                <Paperclip className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reference</span>
              </button>

              {/* Pill-style Image / Video mode toggle */}
              <div
                role="group"
                aria-label="Generation mode"
                className="inline-flex items-center rounded-full border border-white/[0.08] bg-zinc-900/75 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => onModeChange('image')}
                  disabled={isStreaming}
                  aria-pressed={mode === 'image'}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    mode === 'image'
                      ? 'bg-[#3B82F6] text-white'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  Image
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('video')}
                  disabled={isStreaming}
                  aria-pressed={mode === 'video'}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    mode === 'video'
                      ? 'bg-[#3B82F6] text-white'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                  }`}
                >
                  <Film className="h-3.5 w-3.5" />
                  Video
                </button>
              </div>

              {/* Pill-style aspect ratio toggle */}
              <div
                role="group"
                aria-label="Aspect ratio"
                className="inline-flex items-center rounded-full border border-white/[0.08] bg-zinc-900/75 p-0.5"
              >
                {ASPECT_RATIOS.map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => onAspectRatioChange(ratio)}
                    aria-pressed={aspectRatio === ratio}
                    className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors duration-150 whitespace-nowrap shrink-0 ${
                      aspectRatio === ratio
                        ? 'bg-white/[0.12] text-[#F4F4F5]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            {/* Right status + Send/Stop CTA */}
            <div className="ml-auto flex items-center gap-2.5">
              {statusText && (
                <span className="hidden text-xs text-[#60A5FA] sm:inline whitespace-nowrap">
                  {statusText}
                </span>
              )}

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Stop generation"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#18181B] px-3.5 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.2] hover:bg-[#27272A] transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  <Square className="h-3 w-3 fill-current" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSubmit}
                  disabled={!canSend}
                  aria-label="Send prompt"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#3B82F6] text-white transition-all duration-150 hover:bg-[#2563EB] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B] disabled:cursor-not-allowed disabled:bg-white/[0.08] disabled:text-[#52525B]"
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.25]" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Quiet footer guidance line */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#71717A]">
          <span className="hidden sm:inline">
            Enter to send · Shift + Enter for new line
          </span>
          {connectionStatus === 'CONNECTED' || executionMode === 'agent' ? (
            <span className="tabular-nums">Connected · fal Agent · {aspectRatio} frame</span>
          ) : executionMode === 'direct' ||
            connectionStatus === 'INSUFFICIENT_PERMISSIONS' ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-left text-[#60A5FA] transition-colors duration-150 hover:underline tabular-nums"
            >
              Connected · fal Direct Mode · {aspectRatio} frame active
            </button>
          ) : isCheckingHealth && !connectionStatus ? (
            <span className="text-[#A1A1AA]">Checking fal.ai connection…</span>
          ) : (
            <button
              type="button"
              onClick={onOpenSettings}
              className={`text-left transition-colors duration-150 hover:underline ${
                connectionStatus === 'SERVICE_UNAVAILABLE'
                  ? 'text-[#E5B567]'
                  : 'text-[#F07878]'
              }`}
            >
              {connectionStatus === 'INVALID_KEY'
                ? 'FAL_KEY was rejected by fal · Open settings to fix'
                : connectionStatus === 'SERVICE_UNAVAILABLE'
                  ? 'fal.ai temporarily unavailable · Retry in settings'
                  : connectionStatus === 'UNKNOWN_ERROR'
                    ? 'fal.ai connection error · Open settings'
                    : 'Configure FAL_KEY in server Secrets · Open settings'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
