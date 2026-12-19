import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Copy,
  Film,
  ImagePlus,
  Info,
  Layers,
  PencilLine,
  Play,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  AgentAnswerPayload,
  AgentPlanSnapshot,
  MediaAsset,
} from '../../types/agent';
import type { ChatMessage } from '../../types/conversation';
import {
  buildSceneItemsFromMessage,
  formatRelativeTime,
  isLocalMediaUrl,
  isRealFalArtifactId,
  type SceneProductionItem,
} from '../../lib/agentUtils';
import { BrandMark } from '../ui/BrandMark';
import { AgentActivity } from './AgentActivity';
import { FormattedText } from './FormattedText';
import { PendingInputCard } from './PendingInputCard';
import { SceneWorkspace } from './SceneWorkspace';
import { ImageResult } from '../media/ImageResult';
import { VideoResult } from '../media/VideoResult';

interface MessageProps {
  message: ChatMessage;
  canRunPlans: boolean;
  isStreamingThis: boolean;
  isAnyStreaming: boolean;
  savedMediaUrls: Set<string>;
  onCopyText: (text: string) => void;
  onRegenerate: (message: ChatMessage) => void;
  onCancel: () => void;
  onSubmitAnswer: (
    message: ChatMessage,
    inputRequestId: string,
    answer: AgentAnswerPayload,
  ) => void;
  onRunPlan: (message: ChatMessage, plan: AgentPlanSnapshot) => void;
  onRevisePlan: (plan: AgentPlanSnapshot) => void;
  onReviseScene: (scene: SceneProductionItem) => void;
  onRegenerateScene: (scene: SceneProductionItem) => void;
  onPreviewMedia: (asset: MediaAsset) => void;
  onToggleSaveMedia: (asset: MediaAsset) => void;
  onUseAsReference: (asset: MediaAsset) => void;
  onOpenSettings: () => void;
}

export function Message({
  message,
  canRunPlans,
  isStreamingThis,
  isAnyStreaming,
  savedMediaUrls,
  onCopyText,
  onRegenerate,
  onCancel,
  onSubmitAnswer,
  onRunPlan,
  onRevisePlan,
  onReviseScene,
  onRegenerateScene,
  onPreviewMedia,
  onToggleSaveMedia,
  onUseAsReference,
  onOpenSettings,
}: MessageProps) {
  const [plansExpanded, setPlansExpanded] = useState(true);
  const [showIntermediate, setShowIntermediate] = useState(false);

  const scenes = useMemo(
    () =>
      message.role === 'assistant'
        ? buildSceneItemsFromMessage({
            plans: message.plans,
            operations: message.operations,
            media: message.media,
            intermediateMedia: message.intermediateMedia,
            mode: message.mode,
          })
        : [],
    [
      message.intermediateMedia,
      message.media,
      message.mode,
      message.operations,
      message.plans,
      message.role,
    ],
  );

  if (message.role === 'user') {
    return (
      <motion.article
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="group flex flex-col items-end"
      >
        <div className="w-full max-w-2xl rounded-xl border border-white/[0.08] bg-[#111114] px-4 py-3.5 transition-colors duration-150 hover:border-white/[0.14]">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-[#E4E4E7]">You</span>
              <span aria-hidden="true" className="text-[#3F3F46]">
                ·
              </span>
              <span
                className={
                  message.mode === 'video'
                    ? 'text-[#E4E4E7]'
                    : 'text-[#60A5FA]'
                }
              >
                {message.mode === 'video' ? 'Video' : 'Image'}
              </span>
              {message.aspectRatio && (
                <>
                  <span aria-hidden="true" className="text-[#3F3F46]">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-[#A1A1AA]">
                    {message.aspectRatio}
                  </span>
                </>
              )}
              <span aria-hidden="true" className="text-[#3F3F46]">
                ·
              </span>
              <span className="font-mono tabular-nums">
                {formatRelativeTime(message.createdAt)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onCopyText(message.content)}
              aria-label="Copy prompt"
              className="rounded p-1 text-[#A1A1AA] opacity-0 transition-all duration-150 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-white/[0.08] hover:text-[#F4F4F5]"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#F4F4F5]">
            {message.content}
          </p>

          {message.attachments && message.attachments.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {message.attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#09090B] p-1.5 pr-2.5"
                >
                  {att.mimeType?.startsWith('video/') ? (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#18181B] text-[#60A5FA]">
                      <Film className="h-4 w-4" />
                    </div>
                  ) : (
                    <img
                      src={att.url}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 rounded object-cover"
                    />
                  )}
                  <span className="max-w-[140px] truncate text-xs text-[#A1A1AA]">
                    {att.name}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </motion.article>
    );
  }

  const pendingInputs = (message.pendingInputs ?? []).filter(
    (item) => item.status === 'pending',
  );
  const media = message.media ?? [];
  const intermediateMedia = message.intermediateMedia ?? [];
  const plans = message.plans ?? [];
  const hasPlans = plans.length > 0;
  const showActivity =
    !message.error &&
    message.status !== 'failed' &&
    message.status !== 'cancelled' &&
    (isStreamingThis ||
      message.status === 'queued' ||
      message.status === 'in_progress');
  const isAuthOrConfigError =
    message.error?.code === 'FAL_KEY_MISSING' ||
    message.error?.code === 'FAL_INVALID_KEY' ||
    message.error?.code === 'FAL_INSUFFICIENT_PERMISSIONS' ||
    message.error?.code === 'FAL_INSUFFICIENT_CREDITS' ||
    message.error?.code === 'FAL_AUTH_ERROR';
  const providerLabel =
    message.provider === 'pollinations' ||
    message.notice?.title === 'Free Fallback · Pollinations FLUX'
      ? 'Free Fallback · Pollinations FLUX'
      : message.notice?.title === 'Direct fal.ai Mode'
        ? 'fal Direct API'
        : 'fal Agent SDK';

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="flex items-start gap-3.5"
    >
      <div className="mt-0.5 shrink-0">
        <BrandMark size={26} />
      </div>

      <div className="min-w-0 flex-1 space-y-3.5">
        {/* Agent header line — clean unboxed metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1AA]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold tracking-[0.02em] text-[#F4F4F5]">
              CREATIVEFLOW
            </span>
            <span aria-hidden="true" className="text-[#3F3F46]">
              ·
            </span>
            <span>{providerLabel}</span>
            {message.status &&
              message.status !== 'in_progress' &&
              message.status !== 'queued' && (
                <>
                  <span aria-hidden="true" className="text-[#3F3F46]">
                    ·
                  </span>
                  <span
                    className={
                      message.status === 'completed'
                        ? 'text-[#5CC99A]'
                        : message.status === 'failed'
                          ? 'text-[#F07878]'
                          : 'text-[#A1A1AA]'
                    }
                  >
                    {message.status === 'completed'
                      ? 'Completed'
                      : message.status === 'failed'
                        ? 'Failed'
                        : message.status === 'cancelled'
                          ? 'Stopped'
                          : message.status}
                  </span>
                </>
              )}
            {typeof message.usageCost === 'number' && message.usageCost > 0 && (
              <>
                <span aria-hidden="true" className="text-[#3F3F46]">
                  ·
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
                  ${message.usageCost.toFixed(4)}
                </span>
              </>
            )}
          </div>

          {!isStreamingThis && message.sourcePrompt && (
            <div className="flex items-center gap-1">
              {message.content && (
                <button
                  type="button"
                  onClick={() => onCopyText(message.content)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150"
                >
                  <Copy className="h-3 w-3" />
                  Copy
                </button>
              )}
              <button
                type="button"
                disabled={isAnyStreaming}
                onClick={() => onRegenerate(message)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#A1A1AA] hover:bg-white/[0.06] hover:text-[#F4F4F5] transition-colors duration-150 disabled:opacity-40"
              >
                <RefreshCw className="h-3 w-3" />
                Regenerate
              </button>
            </div>
          )}
        </div>

        {/* Live Agent Activity card */}
        {showActivity && (
          <AgentActivity
            status={message.status}
            phase={message.phase}
            mode={message.mode}
            activities={message.activities}
            operations={message.operations}
            plans={message.plans}
            pendingInputs={message.pendingInputs}
            startedAt={message.startedAt}
            isActive={isStreamingThis}
            onCancel={isStreamingThis ? onCancel : undefined}
          />
        )}

        {/* Expandable Production Plan(s) with per-plan Approve & Execute + Revise controls */}
        {hasPlans && (
          <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPlansExpanded((v) => !v)}
                aria-expanded={plansExpanded}
                className="flex items-center gap-1.5 text-left text-xs font-semibold text-[#F4F4F5] hover:text-[#60A5FA] transition-colors duration-150"
              >
                {plansExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-[#60A5FA]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-[#60A5FA]" />
                )}
                {plans.length === 1
                  ? plans[0]?.title || 'Production Plan'
                  : `Production Plans (${plans.length})`}
                {plans.length === 1 && (
                  <span className="font-mono text-[11px] font-normal text-[#A1A1AA] tabular-nums">
                    ({plans[0]?.steps.length ?? 0} steps)
                  </span>
                )}
              </button>

              {!isStreamingThis && plans.length === 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isAnyStreaming}
                    onClick={() => onRevisePlan(plans[0])}
                    className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#18181B] px-2.5 py-1 text-[11px] font-medium text-[#E4E4E7] hover:border-white/[0.16] hover:text-[#F4F4F5] transition-colors duration-150 disabled:opacity-40"
                  >
                    <PencilLine className="h-3 w-3" />
                    Revise plan
                  </button>
                  {canRunPlans && plans[0]?.id && (
                    <button
                      type="button"
                      disabled={isAnyStreaming}
                      onClick={() => onRunPlan(message, plans[0])}
                      className="inline-flex items-center gap-1 rounded-md bg-[#3B82F6] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2563EB] transition-colors duration-150 disabled:opacity-40"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Approve &amp; execute
                    </button>
                  )}
                </div>
              )}
            </div>

            {plansExpanded && (
              <div className="mt-3 space-y-4 border-t border-white/[0.08] pt-3">
                {plans.map((plan, planIdx) => (
                  <div
                    key={plan.id}
                    className={
                      planIdx > 0 ? 'border-t border-white/[0.08] pt-3' : ''
                    }
                  >
                    {plans.length > 1 && (
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-[#F4F4F5]">
                          {plan.title || `Plan ${planIdx + 1}`}{' '}
                          <span className="font-mono text-[11px] font-normal text-[#A1A1AA] tabular-nums">
                            ({plan.steps.length} steps)
                          </span>
                        </p>
                        {!isStreamingThis && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isAnyStreaming}
                              onClick={() => onRevisePlan(plan)}
                              className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#18181B] px-2 py-1 text-[11px] font-medium text-[#E4E4E7] hover:border-white/[0.16] hover:text-[#F4F4F5] transition-colors duration-150 disabled:opacity-40"
                            >
                              <PencilLine className="h-3 w-3" />
                              Revise
                            </button>
                            {canRunPlans && plan.id && (
                              <button
                                type="button"
                                disabled={isAnyStreaming}
                                onClick={() => onRunPlan(message, plan)}
                                className="inline-flex items-center gap-1 rounded-md bg-[#3B82F6] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#2563EB] transition-colors duration-150 disabled:opacity-40"
                              >
                                <Play className="h-3 w-3 fill-current" />
                                Approve &amp; execute
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    <ol className="space-y-2 text-xs text-[#A1A1AA]">
                      {plan.steps.map((step, i) => (
                        <li
                          key={step.id || i}
                          className="flex items-start gap-2.5"
                        >
                          <span className="font-mono text-[#60A5FA] tabular-nums">
                            {String(i + 1).padStart(2, '0')}.
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="font-medium text-[#E4E4E7]">
                              {step.label}
                            </span>
                            {step.detail ? (
                              <span className="text-[#A1A1AA]">
                                {' '}
                                — {step.detail}
                              </span>
                            ) : null}
                            {step.endpoint_id && (
                              <span className="ml-2 font-mono text-[10.5px] text-[#71717A]">
                                {step.endpoint_id}
                              </span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Conversational prose from agent */}
        {message.content && <FormattedText text={message.content} />}

        {/* Pending submission notice (e.g., fal Agent retrying or resuming an input submission) */}
        {message.pendingSubmission && (
          <div className="rounded-xl border border-[#E5B567]/35 bg-[#E5B567]/8 p-4">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#E5B567]" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-semibold text-[#F4F4F5]">
                  {message.pendingSubmission.answer_saved
                    ? 'Your response was saved — resuming agent run'
                    : 'Waiting on response submission'}
                </p>
                <p className="text-xs leading-relaxed text-[#E4E4E7]">
                  {message.pendingSubmission.error?.message ||
                    'This fal Agent run paused while finalizing your submitted answer before continuing.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Clarification Questions & Approvals */}
        {pendingInputs.length > 0 && (
          <div className="space-y-3">
            {pendingInputs.map((req) => (
              <PendingInputCard
                key={req.id}
                input={req}
                disabled={isAnyStreaming}
                onSubmitAnswer={(inputRequestId, answer) =>
                  onSubmitAnswer(message, inputRequestId, answer)
                }
              />
            ))}
          </div>
        )}

        {/* Optimistic Shimmer Placeholder Card while generation is queued or in progress */}
        {showActivity &&
          media.length === 0 &&
          pendingInputs.length === 0 &&
          !message.error && (
            <div
              aria-label={`Generating ${message.mode === 'video' ? 'video' : 'image'}`}
              className={`relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#111114] ${
                message.aspectRatio === '9:16'
                  ? 'aspect-[9/16] max-w-[260px]'
                  : message.aspectRatio === '1:1'
                    ? 'aspect-square max-w-[380px]'
                    : 'aspect-video max-w-2xl'
              }`}
            >
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="h-full w-1/2 animate-activity-rail bg-gradient-to-r from-transparent via-[#3B82F6]/10 to-transparent" />
              </div>
              <div className="relative flex h-full flex-col justify-between p-4">
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
                  <span className="font-mono tabular-nums text-[#60A5FA]">
                    {message.aspectRatio || '16:9'}
                  </span>
                  <span className="font-mono uppercase tracking-wider text-[#71717A]">
                    {message.mode === 'video' ? 'Video' : 'Image'}
                  </span>
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#E4E4E7]">
                    {message.mode === 'video'
                      ? 'Synthesizing motion clip…'
                      : 'Rendering studio frame…'}
                  </p>
                  <p className="text-[11px] text-[#71717A]">
                    Results stream into this board automatically.
                  </p>
                </div>
              </div>
            </div>
          )}

        {/* Generated Media Results (Images & Videos) with smooth reveal */}
        {media.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className={`grid items-start gap-4 ${
              media.length > 1
                ? 'grid-cols-1 md:grid-cols-2'
                : 'grid-cols-1 max-w-2xl'
            }`}
          >
            {media.map((asset) =>
              asset.type === 'video' ? (
                <VideoResult
                  key={asset.id}
                  asset={asset}
                  isSaved={savedMediaUrls.has(asset.url)}
                  onPreview={onPreviewMedia}
                  onToggleSave={onToggleSaveMedia}
                  onUseAsReference={
                    isRealFalArtifactId(asset.artifactId)
                      ? onUseAsReference
                      : undefined
                  }
                  onRegenerate={
                    message.sourcePrompt
                      ? () => onRegenerate(message)
                      : undefined
                  }
                  disableRegenerate={isAnyStreaming}
                />
              ) : (
                <ImageResult
                  key={asset.id}
                  asset={asset}
                  isSaved={savedMediaUrls.has(asset.url)}
                  onPreview={onPreviewMedia}
                  onToggleSave={onToggleSaveMedia}
                  onUseAsReference={
                    isLocalMediaUrl(asset.url) ? undefined : onUseAsReference
                  }
                  onRegenerate={
                    message.sourcePrompt
                      ? () => onRegenerate(message)
                      : undefined
                  }
                  disableRegenerate={isAnyStreaming}
                />
              ),
            )}
          </motion.div>
        )}

        {/* Real Scene-Level Workspace when multi-scene plan or multi-clip/storyboard outputs exist */}
        {scenes.length >= 2 && (
          <SceneWorkspace
            scenes={scenes}
            disabled={isAnyStreaming}
            onPreviewMedia={onPreviewMedia}
            onReviseScene={onReviseScene}
            onRegenerateScene={onRegenerateScene}
          />
        )}

        {/* Expandable Intermediate Production Assets */}
        {intermediateMedia.length > 0 && (
          <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-3.5">
            <button
              type="button"
              onClick={() => setShowIntermediate((v) => !v)}
              aria-expanded={showIntermediate}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-[#E4E4E7] hover:text-[#60A5FA] transition-colors duration-150"
            >
              <span className="flex items-center gap-2">
                <Layers className="h-3.5 w-3.5 text-[#60A5FA]" />
                Intermediate production assets
                <span className="font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                  ({intermediateMedia.length})
                </span>
              </span>
              {showIntermediate ? (
                <ChevronDown className="h-3.5 w-3.5 text-[#A1A1AA]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[#A1A1AA]" />
              )}
            </button>

            {showIntermediate && (
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {intermediateMedia.map((asset) => (
                  <div
                    key={asset.id}
                    className="group overflow-hidden rounded-lg border border-white/[0.08] bg-[#18181B] transition-colors duration-150 hover:border-white/[0.16]"
                  >
                    <button
                      type="button"
                      onClick={() => onPreviewMedia(asset)}
                      className="block aspect-video w-full overflow-hidden bg-[#09090B]"
                    >
                      {asset.type === 'video' ? (
                        <video
                          src={asset.url}
                          muted
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <img
                          src={asset.url}
                          alt={asset.prompt}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                        />
                      )}
                    </button>
                    <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[11px] text-[#A1A1AA]">
                      <span className="truncate capitalize">
                        {asset.role || asset.type}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUseAsReference(asset)}
                        aria-label="Reuse intermediate asset as reference"
                        className="rounded p-1 text-[#A1A1AA] hover:bg-white/[0.08] hover:text-[#60A5FA] transition-colors duration-150"
                      >
                        <ImagePlus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Agent Notice */}
        {message.notice && (
          <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-4">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-xs font-semibold text-[#F4F4F5]">
                  {message.notice.title}
                </p>
                <p className="text-xs leading-relaxed text-[#A1A1AA]">
                  {message.notice.message}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Real Error State */}
        {message.error && (
          <div className="rounded-xl border border-[#F07878]/35 bg-[#F07878]/8 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F07878]" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-[#F4F4F5]">
                    {message.error.code === 'FAL_KEY_MISSING'
                      ? 'fal Agent API key required'
                      : message.error.code === 'FAL_INVALID_KEY'
                        ? 'fal API key rejected'
                        : message.error.code === 'FAL_INSUFFICIENT_CREDITS'
                          ? 'fal.ai credits exhausted'
                          : message.error.code === 'FAL_INSUFFICIENT_PERMISSIONS'
                            ? 'fal Agent permissions required'
                            : message.error.code === 'FAL_VALIDATION_ERROR'
                              ? 'Request parameters rejected'
                              : message.error.code === 'FAL_RATE_LIMITED'
                                ? 'fal rate limit reached'
                                : message.error.code === 'FAL_SERVICE_UNAVAILABLE'
                                  ? 'fal temporarily unavailable'
                                  : message.error.code === 'FAL_AUTH_ERROR'
                                    ? 'fal authentication error'
                                    : message.error.code === 'EMPTY_OUTPUT'
                                      ? 'No media returned'
                                      : message.error.code === 'STREAM_INTERRUPTED'
                                        ? 'Generation stream interrupted'
                                        : 'Generation could not be completed'}
                  </p>
                  {typeof message.error.httpStatus === 'number' && (
                    <span className="rounded border border-[#F07878]/35 bg-[#F07878]/12 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#F07878] tabular-nums">
                      HTTP {message.error.httpStatus}
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-[#E4E4E7]">
                  {message.error.message}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {message.sourcePrompt && (
                    <button
                      type="button"
                      disabled={isAnyStreaming}
                      onClick={() => onRegenerate(message)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#18181B] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] hover:border-white/[0.16] hover:bg-[#27272A] transition-colors duration-150 disabled:opacity-40"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  )}
                  {isAuthOrConfigError && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2563EB] transition-colors duration-150"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      Connection settings
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </motion.article>
  );
}
