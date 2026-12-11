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
  FalConnectionStatus,
  GenerationMode,
  UploadedAttachment,
} from '../../types/agent';
import type { ProjectReference } from '../../types/conversation';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  mode: GenerationMode;
  onModeChange: (mode: GenerationMode) => void;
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
  isCheckingHealth?: boolean;
  onOpenSettings?: () => void;
  statusText?: string;
}

export function Composer({
  value,
  onChange,
  mode,
  onModeChange,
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
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const hasUploading = attachments.some((a) => a.status === 'uploading');
  const canSend =
    !isStreaming && !hasUploading && value.trim().length > 0;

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
    <div className="w-full border-t border-[#1D2433]/90 bg-[#06070B]/95 px-3 py-3 backdrop-blur-sm sm:px-6 sm:py-4">
      <div className="mx-auto w-full max-w-3xl">
        {/* Persistent Project References quick-reuse bar */}
        {reusableProjectRefs.length > 0 && onAttachProjectReference && (
          <div className="mb-2 flex items-center gap-2 overflow-x-auto pb-1">
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#758096]">
              <Layers className="h-3 w-3 text-[#6C8DFF]" />
              Project references
            </span>
            {reusableProjectRefs.slice(0, 6).map((ref) => (
              <div
                key={ref.id}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#1D2433] bg-[#0B0F1A] p-1 pr-1.5"
              >
                {ref.mimeType?.startsWith('video/') ? (
                  <div className="flex h-5 w-5 items-center justify-center rounded bg-[#141A29] text-[#9B85FF]">
                    <Film className="h-3 w-3" />
                  </div>
                ) : (
                  <img
                    src={ref.url}
                    alt={ref.name}
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 rounded object-cover"
                  />
                )}
                <button
                  type="button"
                  disabled={isStreaming || attachments.length >= 4}
                  onClick={() => onAttachProjectReference(ref)}
                  title={`Attach "${ref.name}" to next prompt`}
                  className="inline-flex items-center gap-1 text-[11px] text-[#DCE2EE] hover:text-[#7AA2FF] transition-colors disabled:opacity-40"
                >
                  <span className="max-w-[110px] truncate">{ref.name}</span>
                  <Plus className="h-3 w-3 text-[#6C8DFF]" />
                </button>
                {onRemoveProjectReference && (
                  <button
                    type="button"
                    onClick={() => onRemoveProjectReference(ref.url)}
                    aria-label={`Remove ${ref.name} from project references`}
                    className="rounded p-0.5 text-[#697389] hover:text-[#F07878] transition-colors"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Elevated deep-space composer surface with restrained electric-blue focus glow */}
        <div className="rounded-xl border border-[#222B3F] bg-[#0E121E] transition-all duration-150 focus-within:border-[#6C8DFF]/65 focus-within:shadow-[0_0_28px_rgba(108,141,255,0.12)]">
          {/* Attached reference media previews */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 border-b border-[#1D2433] px-3.5 pt-3 pb-2.5">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="group relative flex items-center gap-2 rounded-lg border border-[#222B3F] bg-[#141A29] p-1.5 pr-2.5"
                >
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-[#080B12]">
                    {att.mimeType.startsWith('video/') ? (
                      <div className="flex h-full w-full items-center justify-center bg-[#0B0F1A] text-[#9B85FF]">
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
                      <div className="absolute inset-0 flex items-center justify-center bg-[#06070B]/75">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6C8DFF]" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 max-w-[148px]">
                    <p className="truncate text-xs font-medium text-[#F4F6FA]">
                      {att.name}
                    </p>
                    <p
                      className={`truncate text-[11px] ${
                        att.status === 'error'
                          ? 'text-[#F07878]'
                          : att.status === 'uploading'
                            ? 'text-[#7AA2FF]'
                            : 'text-[#8E98AC]'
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
                    className="rounded p-1 text-[#8E98AC] hover:bg-[#1E273B] hover:text-[#F4F6FA] transition-colors"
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
                  ? 'Describe your scene, pacing, atmosphere, and camera movement...'
                  : 'Describe what you imagine—subject, lighting, composition, or mood...'
              }
              className="block max-h-[180px] min-h-[44px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#F4F6FA] placeholder-[#68738A] focus:outline-none disabled:opacity-60"
            />
          </div>

          {/* Composer toolbar */}
          <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
            <div className="flex items-center gap-1.5">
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
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
              >
                <Paperclip className="h-4 w-4" />
                <span className="hidden sm:inline">Reference</span>
              </button>

              {/* Segmented Image / Video mode control */}
              <div
                role="group"
                aria-label="Generation mode"
                className="inline-flex items-center rounded-lg border border-[#1D2433] bg-[#080B12] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => onModeChange('image')}
                  disabled={isStreaming}
                  aria-pressed={mode === 'image'}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'image'
                      ? 'bg-[#171E30] text-[#F4F6FA]'
                      : 'text-[#8E98AC] hover:text-[#F4F6FA]'
                  }`}
                >
                  <ImageIcon
                    className={`h-3.5 w-3.5 ${
                      mode === 'image' ? 'text-[#6C8DFF]' : 'text-[#8E98AC]'
                    }`}
                  />
                  Image
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('video')}
                  disabled={isStreaming}
                  aria-pressed={mode === 'video'}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'video'
                      ? 'bg-[#171E30] text-[#F4F6FA]'
                      : 'text-[#8E98AC] hover:text-[#F4F6FA]'
                  }`}
                >
                  <Film
                    className={`h-3.5 w-3.5 ${
                      mode === 'video' ? 'text-[#9B85FF]' : 'text-[#8E98AC]'
                    }`}
                  />
                  Video
                </button>
              </div>
            </div>

            {/* Right status + Send/Stop CTA */}
            <div className="flex items-center gap-2.5">
              {statusText && (
                <span className="hidden text-xs text-[#7AA2FF] sm:inline whitespace-nowrap">
                  {statusText}
                </span>
              )}

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Stop generation"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#242F46] bg-[#141A29] px-3 text-xs font-medium text-[#F4F6FA] hover:border-[#3D4D70] hover:bg-[#1B2338] transition-colors whitespace-nowrap shrink-0"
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
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#6C8DFF] text-[#06070B] shadow-[0_0_18px_rgba(108,141,255,0.28)] transition-all duration-150 hover:bg-[#7FA0FF] active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-[#171D2C] disabled:text-[#4F596E] disabled:shadow-none"
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.25]" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Quiet footer guidance line */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#697389]">
          <span className="hidden sm:inline">
            Enter to send · Shift + Enter for new line
          </span>
          {connectionStatus === 'CONNECTED' ? (
            <span>fal Agent SDK · Image, video, and reference workflows</span>
          ) : isCheckingHealth && !connectionStatus ? (
            <span className="text-[#8E98AC]">
              Checking fal Agent SDK connection…
            </span>
          ) : (
            <button
              type="button"
              onClick={onOpenSettings}
              className={`text-left transition-colors hover:underline ${
                connectionStatus === 'SERVICE_UNAVAILABLE'
                  ? 'text-[#E5B567]'
                  : 'text-[#F07878]'
              }`}
            >
              {connectionStatus === 'INSUFFICIENT_PERMISSIONS'
                ? 'FAL_KEY requires the AGENT permission preset · Open settings'
                : connectionStatus === 'INVALID_KEY'
                  ? 'FAL_KEY was rejected by fal · Open settings to fix'
                  : connectionStatus === 'SERVICE_UNAVAILABLE'
                    ? 'fal Agent temporarily unavailable · Retry in settings'
                    : connectionStatus === 'UNKNOWN_ERROR'
                      ? 'fal Agent connection error · Open settings'
                      : 'Configure AGENT-preset FAL_KEY in server Secrets · Open settings'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
