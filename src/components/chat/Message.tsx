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
        <div className="w-full max-w-2xl rounded-xl border border-[#222B3F] bg-[#111624] px-4 py-3.5">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-[#8E98AC]">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-[#DCE2EE]">You</span>
              <span aria-hidden="true" className="text-[#323C52]">
                ·
              </span>
              <span
                className={
                  message.mode === 'video'
                    ? 'text-[#9B85FF]'
                    : 'text-[#6C8DFF]'
                }
              >
                {message.mode === 'video' ? 'Video' : 'Image'}
              </span>
              <span aria-hidden="true" className="text-[#323C52]">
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
              className="rounded p-1 text-[#8E98AC] opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[#1A2133] hover:text-[#F4F6FA]"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#F4F6FA]">
            {message.content}
          </p>

          {message.attachments && message.attachments.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {message.attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-lg border border-[#1D2433] bg-[#0B0E16] p-1.5 pr-2.5"
                >
                  {att.mimeType?.startsWith('video/') ? (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-[#141A29] text-[#9B85FF]">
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
                  <span className="max-w-[140px] truncate text-xs text-[#8E98AC]">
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
    isStreamingThis ||
    message.status === 'queued' ||
    message.status === 'in_progress';
  const isAuthOrConfigError =
    message.error?.code === 'FAL_KEY_MISSING' ||
    message.error?.code === 'FAL_INVALID_KEY' ||
    message.error?.code === 'FAL_INSUFFICIENT_PERMISSIONS' ||
    message.error?.code === 'FAL_AUTH_ERROR';
  const providerLabel = 'fal Agent SDK';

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
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8E98AC]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold tracking-[0.02em] text-[#F4F6FA]">
              CREATIVEFLOW
            </span>
            <span aria-hidden="true" className="text-[#323C52]">
              ·
            </span>
            <span>{providerLabel}</span>
            {message.status &&
              message.status !== 'in_progress' &&
              message.status !== 'queued' && (
                <>
                  <span aria-hidden="true" className="text-[#323C52]">
                    ·
                  </span>
                  <span
                    className={
                      message.status === 'completed'
                        ? 'text-[#5CC99A]'
                        : message.status === 'failed'
                          ? 'text-[#F07878]'
                          : 'text-[#8E98AC]'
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
                <span aria-hidden="true" className="text-[#323C52]">
                  ·
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#697389]">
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
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors"
                >
                  <Copy className="h-3 w-3" />
                  Copy
                </button>
              )}
              <button
                type="button"
                disabled={isAnyStreaming}
                onClick={() => onRegenerate(message)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[#8E98AC] hover:bg-[#171D2C] hover:text-[#F4F6FA] transition-colors disabled:opacity-40"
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
          <div className="rounded-xl border border-[#1E273B] bg-[#0D111C] p-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPlansExpanded((v) => !v)}
                aria-expanded={plansExpanded}
                className="flex items-center gap-1.5 text-left text-xs font-semibold text-[#F4F6FA] hover:text-[#7AA2FF] transition-colors"
              >
                {plansExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-[#6C8DFF]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-[#6C8DFF]" />
                )}
                {plans.length === 1
                  ? plans[0]?.title || 'Production Plan'
                  : `Production Plans (${plans.length})`}
                {plans.length === 1 && (
                  <span className="font-mono text-[11px] font-normal text-[#8E98AC] tabular-nums">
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
                    className="inline-flex items-center gap-1 rounded-md border border-[#242F46] bg-[#121828] px-2.5 py-1 text-[11px] font-medium text-[#DCE2EE] hover:border-[#3A4C72] hover:text-[#F4F6FA] transition-colors disabled:opacity-40"
                  >
                    <PencilLine className="h-3 w-3" />
                    Revise plan
                  </button>
                  {canRunPlans && plans[0]?.id && (
                    <button
                      type="button"
                      disabled={isAnyStreaming}
                      onClick={() => onRunPlan(message, plans[0])}
                      className="inline-flex items-center gap-1 rounded-md bg-[#6C8DFF] px-2.5 py-1 text-[11px] font-semibold text-[#06070B] hover:bg-[#7FA0FF] transition-colors disabled:opacity-40"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      Approve &amp; execute
                    </button>
                  )}
                </div>
              )}
            </div>

            {plansExpanded && (
              <div className="mt-3 space-y-4 border-t border-[#1A2130] pt-3">
                {plans.map((plan, planIdx) => (
                  <div
                    key={plan.id}
                    className={
                      planIdx > 0 ? 'border-t border-[#1A2130] pt-3' : ''
                    }
                  >
                    {plans.length > 1 && (
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-[#F4F6FA]">
                          {plan.title || `Plan ${planIdx + 1}`}{' '}
                          <span className="font-mono text-[11px] font-normal text-[#8E98AC] tabular-nums">
                            ({plan.steps.length} steps)
                          </span>
                        </p>
                        {!isStreamingThis && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isAnyStreaming}
                              onClick={() => onRevisePlan(plan)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#242F46] bg-[#121828] px-2 py-1 text-[11px] font-medium text-[#DCE2EE] hover:border-[#3A4C72] hover:text-[#F4F6FA] transition-colors disabled:opacity-40"
                            >
                              <PencilLine className="h-3 w-3" />
                              Revise
                            </button>
                            {canRunPlans && plan.id && (
                              <button
                                type="button"
                                disabled={isAnyStreaming}
                                onClick={() => onRunPlan(message, plan)}
                                className="inline-flex items-center gap-1 rounded-md bg-[#6C8DFF] px-2 py-1 text-[11px] font-semibold text-[#06070B] hover:bg-[#7FA0FF] transition-colors disabled:opacity-40"
                              >
                                <Play className="h-3 w-3 fill-current" />
                                Approve &amp; execute
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    <ol className="space-y-2 text-xs text-[#8E98AC]">
                      {plan.steps.map((step, i) => (
                        <li
                          key={step.id || i}
                          className="flex items-start gap-2.5"
                        >
                          <span className="font-mono text-[#6C8DFF] tabular-nums">
                            {String(i + 1).padStart(2, '0')}.
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="font-medium text-[#DCE2EE]">
                              {step.label}
                            </span>
                            {step.detail ? (
                              <span className="text-[#8E98AC]">
                                {' '}
                                — {step.detail}
                              </span>
                            ) : null}
                            {step.endpoint_id && (
                              <span className="ml-2 font-mono text-[10.5px] text-[#697389]">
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
                <p className="text-xs font-semibold text-[#F4F6FA]">
                  {message.pendingSubmission.answer_saved
                    ? 'Your response was saved — resuming agent run'
                    : 'Waiting on response submission'}
                </p>
                <p className="text-xs leading-relaxed text-[#DCE2EE]">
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
                  onUseAsReference={onUseAsReference}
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
          <div className="rounded-xl border border-[#1D2433] bg-[#0B0E16] p-3.5">
            <button
              type="button"
              onClick={() => setShowIntermediate((v) => !v)}
              aria-expanded={showIntermediate}
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-[#DCE2EE] hover:text-[#7AA2FF] transition-colors"
            >
              <span className="flex items-center gap-2">
                <Layers className="h-3.5 w-3.5 text-[#6C8DFF]" />
                Intermediate production assets
                <span className="font-mono text-[11px] text-[#8E98AC] tabular-nums">
                  ({intermediateMedia.length})
                </span>
              </span>
              {showIntermediate ? (
                <ChevronDown className="h-3.5 w-3.5 text-[#8E98AC]" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-[#8E98AC]" />
              )}
            </button>

            {showIntermediate && (
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {intermediateMedia.map((asset) => (
                  <div
                    key={asset.id}
                    className="group overflow-hidden rounded-lg border border-[#1D2433] bg-[#0E121E]"
                  >
                    <button
                      type="button"
                      onClick={() => onPreviewMedia(asset)}
                      className="block aspect-video w-full overflow-hidden bg-[#06070B]"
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
                    <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[11px] text-[#8E98AC]">
                      <span className="truncate capitalize">
                        {asset.role || asset.type}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUseAsReference(asset)}
                        aria-label="Reuse intermediate asset as reference"
                        className="rounded p-1 text-[#8E98AC] hover:bg-[#171E30] hover:text-[#6C8DFF] transition-colors"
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
          <div className="rounded-xl border border-[#222B3F] bg-[#0D111C] p-4">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6C8DFF]" />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-xs font-semibold text-[#F4F6FA]">
                  {message.notice.title}
                </p>
                <p className="text-xs leading-relaxed text-[#8E98AC]">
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
                <p className="text-sm font-medium text-[#F4F6FA]">
                  {message.error.code === 'FAL_KEY_MISSING'
                    ? 'fal Agent API key required'
                    : message.error.code === 'FAL_INVALID_KEY'
                      ? 'fal API key rejected'
                      : message.error.code === 'FAL_INSUFFICIENT_PERMISSIONS'
                        ? 'fal Agent permissions required'
                        : message.error.code === 'FAL_RATE_LIMITED'
                          ? 'fal Agent rate limit reached'
                          : message.error.code === 'FAL_SERVICE_UNAVAILABLE'
                            ? 'fal Agent temporarily unavailable'
                            : message.error.code === 'FAL_AUTH_ERROR'
                              ? 'fal Agent authentication error'
                              : 'Generation could not be completed'}
                </p>
                <p className="text-xs leading-relaxed text-[#DCE2EE]">
                  {message.error.message}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {message.sourcePrompt && (
                    <button
                      type="button"
                      disabled={isAnyStreaming}
                      onClick={() => onRegenerate(message)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#242F46] bg-[#0E121E] px-3 py-1.5 text-xs font-medium text-[#F4F6FA] hover:bg-[#171D2C] transition-colors disabled:opacity-40"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Try again
                    </button>
                  )}
                  {isAuthOrConfigError && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#6C8DFF] px-3 py-1.5 text-xs font-semibold text-[#06070B] hover:bg-[#7FA0FF] transition-colors"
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
