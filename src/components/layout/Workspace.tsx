import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AlertTriangle, Info, Loader2, RefreshCw } from 'lucide-react';
import type {
  AgentAnswerPayload,
  AgentPlanSnapshot,
  AgentSnapshot,
  AspectRatioOption,
  AuthSessionUser,
  GenerationMode,
  MediaAsset,
  UploadedAttachment,
} from '../../types/agent';
import type {
  ChatMessage,
  MessageAttachment,
  ProjectReference,
  ToastItem,
  WorkspaceView,
} from '../../types/conversation';
import {
  deriveActivityStage,
  extractIntermediateMediaArtifacts,
  extractMediaArtifacts,
  getAssetFileExtension,
  isRealFalArtifactId,
  mergeMediaAssets,
  validateAttachmentFile,
  type SceneProductionItem,
} from '../../lib/agentUtils';
import type { PromptSuggestion } from '../../lib/suggestions';
import { buildSkillPrompt, type CreativeSkill } from '../../lib/skills';
import { useConversations } from '../../hooks/useConversations';
import { useAgent } from '../../hooks/useAgent';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { SuggestionCards } from '../chat/SuggestionCards';
import { ChatThread } from '../chat/ChatThread';
import { Composer } from '../chat/Composer';
import { ToastContainer } from '../ui/Toast';

const MediaGalleryView = lazy(() =>
  import('../media/MediaGalleryView').then((m) => ({
    default: m.MediaGalleryView,
  })),
);
const MediaPreview = lazy(() =>
  import('../media/MediaPreview').then((m) => ({ default: m.MediaPreview })),
);
const SkillsView = lazy(() =>
  import('../skills/SkillsView').then((m) => ({ default: m.SkillsView })),
);
const ProjectsView = lazy(() =>
  import('../projects/ProjectsView').then((m) => ({ default: m.ProjectsView })),
);
const SettingsModal = lazy(() =>
  import('../modals/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);

interface WorkspaceProps {
  user: AuthSessionUser;
  onLogout: () => void;
  onUnauthorized?: () => void;
}

export function Workspace({ user, onLogout, onUnauthorized }: WorkspaceProps) {
  const {
    conversations,
    activeConversation,
    activeConversationId,
    setActiveConversationId,
    isLoadingMessages,
    refreshBoards,
    refreshAssets,
    ensureBoardReady,
    allGeneratedMedia,
    allReferenceMedia,
    savedMediaUrls,
    settings,
    storageWarning,
    createConversation,
    appendMessages,
    addProjectReference,
    removeProjectReference,
    updateBoardPreferences,
    updateMessage,
    renameConversation,
    deleteConversation,
    deleteMediaAsset,
    toggleSaveMedia,
    updateSettings,
    clearAllHistory,
    makeId,
  } = useConversations({
    userId: user.id || user.email,
    onUnauthorized,
  });

  const agent = useAgent({ enabled: true, onUnauthorized });

  const [activeView, setActiveView] = useState<WorkspaceView>('board');
  const [isSidebarOpenDesktop, setIsSidebarOpenDesktop] = useState(true);
  const [isSidebarOpenMobile, setIsSidebarOpenMobile] = useState(false);
  const [promptInput, setPromptInput] = useState('');
  const [mode, setMode] = useState<GenerationMode>(settings.defaultMode);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>(
    settings.defaultAspectRatio || '16:9',
  );
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(
    null,
  );
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const submittingRef = useRef(false);
  const recoveredResponseIdsRef = useRef<Set<string>>(new Set());

  const pushToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'default') => {
      const id = makeId('toast');
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    [makeId],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    if (storageWarning) {
      pushToast(storageWarning, 'error');
    }
  }, [storageWarning, pushToast]);

  const applySnapshotToMessage = useCallback(
    (
      conversationId: string,
      messageId: string,
      sourcePrompt: string,
      snapshot: AgentSnapshot,
      ratio?: AspectRatioOption,
    ) => {
      const extracted = extractMediaArtifacts(snapshot, {
        prompt: sourcePrompt,
        conversationId,
        messageId,
      }).map((item) => ({
        ...item,
        aspectRatio: item.aspectRatio ?? ratio,
      }));
      const intermediate = extractIntermediateMediaArtifacts(
        snapshot,
        extracted,
        {
          prompt: sourcePrompt,
          conversationId,
          messageId,
        },
      ).map((item) => ({
        ...item,
        aspectRatio: item.aspectRatio ?? ratio,
      }));
      const isAuthoritativeFinal =
        snapshot.final_artifacts && snapshot.final_artifacts.length > 0;

      updateMessage(
        conversationId,
        messageId,
        (prev) => ({
          ...prev,
          provider: snapshot.provider ?? prev.provider ?? 'fal',
          responseId: snapshot.id || prev.responseId,
          content: snapshot.output_text || prev.content,
          status: snapshot.status,
          phase: snapshot.phase,
          activities: snapshot.activities,
          operations: snapshot.operations,
          plans: snapshot.plans,
          pendingInputs: snapshot.pending_inputs,
          pendingSubmission: snapshot.pending_submission ?? null,
          usageCost:
            typeof snapshot.usage_cost === 'number'
              ? snapshot.usage_cost
              : prev.usageCost,
          media: mergeMediaAssets(
            prev.media,
            extracted,
            Boolean(isAuthoritativeFinal),
          ),
          intermediateMedia:
            intermediate.length > 0
              ? mergeMediaAssets(prev.intermediateMedia, intermediate, true)
              : prev.intermediateMedia,
          error:
            snapshot.status === 'failed'
              ? snapshot.error ?? {
                  code: 'AGENT_EXECUTION_ERROR',
                  message: 'Generation failed without returning details.',
                }
              : snapshot.error,
          notice: snapshot.notice ?? prev.notice,
          completedAt:
            snapshot.status === 'completed' ||
            snapshot.status === 'failed' ||
            snapshot.status === 'cancelled'
              ? Date.now()
              : prev.completedAt,
        }),
        snapshot.conversation_id || undefined,
      );

      if (snapshot.status === 'failed') {
        setStreamingMessageId(null);
      }
      if (snapshot.status === 'completed' && extracted.length > 0) {
        void refreshAssets();
        void refreshBoards();
      }
    },
    [refreshAssets, refreshBoards, updateMessage],
  );

  // Recover an interrupted in-flight fal response once per responseId when reopening a board
  useEffect(() => {
    if (!activeConversation || agent.isStreaming) return;
    const lastMsg =
      activeConversation.messages[activeConversation.messages.length - 1];
    if (
      lastMsg &&
      lastMsg.role === 'assistant' &&
      lastMsg.responseId &&
      (lastMsg.status === 'queued' || lastMsg.status === 'in_progress') &&
      lastMsg.phase !== 'waiting_for_input' &&
      !recoveredResponseIdsRef.current.has(lastMsg.responseId)
    ) {
      const responseIdToRecover = lastMsg.responseId;
      recoveredResponseIdsRef.current.add(responseIdToRecover);
      let cancelled = false;
      const sourcePrompt = lastMsg.sourcePrompt || activeConversation.title;
      const msgRatio = lastMsg.aspectRatio || activeConversation.aspectRatio;
      agent.recoverResponse(responseIdToRecover).then((snapshot) => {
        if (cancelled || !snapshot) return;
        applySnapshotToMessage(
          activeConversation.id,
          lastMsg.id,
          sourcePrompt,
          snapshot,
          msgRatio,
        );

        if (
          !snapshot.pending_submission &&
          snapshot.phase !== 'waiting_for_input' &&
          (snapshot.status === 'queued' || snapshot.status === 'in_progress')
        ) {
          setStreamingMessageId(lastMsg.id);
          void agent.resumeStream(responseIdToRecover, {
            onSnapshot: (nextSnap) => {
              applySnapshotToMessage(
                activeConversation.id,
                lastMsg.id,
                sourcePrompt,
                nextSnap,
                msgRatio,
              );
            },
            onError: (err) => {
              setStreamingMessageId(null);
              updateMessage(activeConversation.id, lastMsg.id, (prev) => ({
                ...prev,
                status: 'failed',
                phase: 'finished',
                error: {
                  code: err.code,
                  message: err.message,
                  httpStatus: err.httpStatus ?? null,
                },
                completedAt: Date.now(),
              }));
            },
            onDone: () => {
              setStreamingMessageId(null);
              updateMessage(activeConversation.id, lastMsg.id, (prev) => ({
                ...prev,
                status:
                  prev.status === 'queued' || prev.status === 'in_progress'
                    ? prev.phase === 'waiting_for_input'
                      ? 'in_progress'
                      : 'completed'
                    : prev.status,
                completedAt:
                  prev.phase === 'waiting_for_input'
                    ? prev.completedAt
                    : prev.completedAt ?? Date.now(),
              }));
              void refreshAssets();
              void refreshBoards();
            },
          });
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [
    activeConversation,
    agent,
    applySnapshotToMessage,
    refreshAssets,
    refreshBoards,
    updateMessage,
  ]);

  const executePrompt = useCallback(
    async (
      rawPrompt: string,
      targetMode: GenerationMode,
      readyAttachments: MessageAttachment[] = [],
      explicitConversationId?: string | null,
      options?: {
        skillId?: string;
        skillTitle?: string;
        aspectRatio?: AspectRatioOption;
      },
    ) => {
      const trimmed = rawPrompt.trim();
      if (!trimmed || agent.isStreaming || submittingRef.current) return;
      submittingRef.current = true;

      setActiveView('board');

      const targetRatio = options?.aspectRatio ?? aspectRatio;
      const existingConv =
        explicitConversationId !== undefined
          ? conversations.find((c) => c.id === explicitConversationId) ?? null
          : activeConversation;

      const conv =
        existingConv ??
        createConversation(trimmed, targetMode, options?.skillTitle, targetRatio);
      const now = Date.now();
      const userMsgId = makeId('msg');
      const assistantMsgId = makeId('msg');

      const userMessage: ChatMessage = {
        id: userMsgId,
        role: 'user',
        content: trimmed,
        mode: targetMode,
        aspectRatio: targetRatio,
        createdAt: now,
        skillId: options?.skillId,
        attachments: readyAttachments.length > 0 ? readyAttachments : undefined,
      };

      const assistantMessage: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        mode: targetMode,
        aspectRatio: targetRatio,
        provider: 'fal',
        createdAt: now + 1,
        startedAt: now,
        status: 'queued',
        phase: 'queued',
        sourcePrompt: trimmed,
        sourceAttachments:
          readyAttachments.length > 0 ? readyAttachments : undefined,
        skillId: options?.skillId,
      };

      appendMessages(conv.id, [userMessage, assistantMessage], targetMode);
      setStreamingMessageId(assistantMsgId);

      let lastSnapshotSeen: AgentSnapshot | null = null;

      try {
        const boardReady = await ensureBoardReady(conv.id);
        if (!boardReady) {
          updateMessage(conv.id, assistantMsgId, (prev) => ({
            ...prev,
            status: 'failed',
            phase: 'finished',
            error: {
              code: 'BOARD_CREATE_FAILED',
              message:
                'Could not save this board on the server before starting generation. Check your session and retry.',
              httpStatus: null,
            },
            completedAt: Date.now(),
          }));
          setStreamingMessageId(null);
          pushToast('Could not create board on the server. Please retry.', 'error');
          return;
        }

        await agent.runStream(
          {
            prompt: trimmed,
            mode: targetMode,
            aspectRatio: targetRatio,
            boardId: conv.id,
            userMessageId: userMsgId,
            assistantMessageId: assistantMsgId,
            skillId: options?.skillId,
            skillTitle: options?.skillTitle,
            remoteConversationId: conv.falConversationId,
            attachments: readyAttachments,
            askClarifications: settings.askClarifications,
            reviewBeforeGenerating: settings.reviewBeforeGenerating,
          },
          {
            onSnapshot: (snapshot) => {
              lastSnapshotSeen = snapshot;
              applySnapshotToMessage(
                conv.id,
                assistantMsgId,
                trimmed,
                snapshot,
                targetRatio,
              );
            },
            onError: (err) => {
              updateMessage(conv.id, assistantMsgId, (prev) => ({
                ...prev,
                status: 'failed',
                phase: 'finished',
                error: {
                  code: err.code,
                  message: err.message,
                  httpStatus: err.httpStatus ?? null,
                },
                completedAt: Date.now(),
              }));
              setStreamingMessageId(null);
              pushToast(
                err.code === 'FAL_KEY_MISSING'
                  ? 'Configure FAL_KEY in your server environment to use fal Agent SDK.'
                  : err.message,
                'error',
              );
            },
            onDone: () => {
              setStreamingMessageId(null);
              if (
                lastSnapshotSeen?.id &&
                lastSnapshotSeen.phase !== 'waiting_for_input' &&
                (lastSnapshotSeen.status === 'queued' ||
                  lastSnapshotSeen.status === 'in_progress')
              ) {
                void agent.recoverResponse(lastSnapshotSeen.id).then((finalSnap) => {
                  if (finalSnap) {
                    applySnapshotToMessage(
                      conv.id,
                      assistantMsgId,
                      trimmed,
                      finalSnap,
                      targetRatio,
                    );
                  }
                });
              }

              updateMessage(conv.id, assistantMsgId, (prev) => {
                const isWaitingForInput = prev.phase === 'waiting_for_input';
                const hasOutput =
                  Boolean(prev.media?.length) ||
                  Boolean(prev.content?.trim()) ||
                  Boolean(prev.pendingInputs?.length) ||
                  Boolean(prev.plans?.length);
                const endedEmptyWhilePending =
                  (prev.status === 'queued' || prev.status === 'in_progress') &&
                  !isWaitingForInput &&
                  !hasOutput &&
                  !prev.error;

                if (endedEmptyWhilePending) {
                  return {
                    ...prev,
                    status: 'failed',
                    phase: 'finished',
                    error: {
                      code: 'EMPTY_OUTPUT',
                      message:
                        'Generation finished without returning any image or video output. Check your fal.ai credits or model response and retry.',
                      httpStatus: null,
                    },
                    completedAt: prev.completedAt ?? Date.now(),
                  };
                }

                return {
                  ...prev,
                  status:
                    prev.status === 'queued' || prev.status === 'in_progress'
                      ? isWaitingForInput
                        ? 'in_progress'
                        : 'completed'
                      : prev.status,
                  phase: isWaitingForInput ? 'waiting_for_input' : 'finished',
                  completedAt: isWaitingForInput
                    ? prev.completedAt
                    : prev.completedAt ?? Date.now(),
                };
              });
              void refreshAssets();
              void refreshBoards();
            },
          },
        );
      } finally {
        submittingRef.current = false;
      }
    },
    [
      activeConversation,
      agent,
      appendMessages,
      applySnapshotToMessage,
      aspectRatio,
      conversations,
      createConversation,
      ensureBoardReady,
      makeId,
      pushToast,
      refreshAssets,
      refreshBoards,
      settings.askClarifications,
      settings.reviewBeforeGenerating,
      updateMessage,
    ],
  );

  const handleModeChange = useCallback(
    (nextMode: GenerationMode) => {
      setMode(nextMode);
      if (activeConversationId) {
        updateBoardPreferences(activeConversationId, { lastMode: nextMode });
      }
    },
    [activeConversationId, updateBoardPreferences],
  );

  const handleAspectRatioChange = useCallback(
    (nextRatio: AspectRatioOption) => {
      setAspectRatio(nextRatio);
      if (activeConversationId) {
        updateBoardPreferences(activeConversationId, {
          aspectRatio: nextRatio,
        });
      }
    },
    [activeConversationId, updateBoardPreferences],
  );

  const handleComposerSubmit = useCallback(() => {
    const failedAttachment = attachments.find((a) => a.status === 'error');
    if (failedAttachment) {
      pushToast(
        'Remove failed reference attachments before sending.',
        'error',
      );
      return;
    }

    const readyAttachments: MessageAttachment[] = attachments
      .filter((a) => a.status === 'ready' && (a.remoteUrl || a.artifactId))
      .map((a) => ({
        id: a.id,
        name: a.name,
        mimeType: a.mimeType,
        size: a.size,
        url: a.remoteUrl || a.previewUrl,
        artifactId: a.artifactId,
      }));

    const textToSend = promptInput;
    setPromptInput('');
    attachments.forEach((a) => {
      if (a.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(a.previewUrl);
      }
    });
    setAttachments([]);

    void executePrompt(textToSend, mode, readyAttachments);
  }, [attachments, executePrompt, mode, promptInput, pushToast]);

  const handleSelectSuggestion = useCallback(
    (suggestion: PromptSuggestion) => {
      setMode(suggestion.mode);
      setPromptInput(suggestion.prompt);
      pushToast(`${suggestion.title} loaded into composer.`, 'success');
      window.requestAnimationFrame(() => {
        document.getElementById('creativeflow-prompt')?.focus();
      });
    },
    [pushToast],
  );

  const handleLaunchSkill = useCallback(
    (skill: CreativeSkill, customIdea?: string) => {
      setMode(skill.mode);
      const formattedBrief = buildSkillPrompt(skill, customIdea);
      void executePrompt(formattedBrief, skill.mode, [], null, {
        skillId: skill.id,
        skillTitle: skill.title,
      });
    },
    [executePrompt],
  );

  const handlePrefillSkill = useCallback(
    (skill: CreativeSkill) => {
      setActiveConversationId(null);
      setActiveView('board');
      setMode(skill.mode);
      setPromptInput(buildSkillPrompt(skill));
      pushToast(`${skill.title} brief loaded into composer.`, 'success');
    },
    [pushToast, setActiveConversationId],
  );

  const handleAttachFiles = useCallback(
    async (fileList: FileList) => {
      const files = Array.from(fileList);
      const remainingSlots = Math.max(0, 4 - attachments.length);
      if (files.length > remainingSlots) {
        pushToast('You can attach up to 4 reference images per prompt.', 'error');
      }

      for (const file of files.slice(0, remainingSlots)) {
        const validation = validateAttachmentFile(file);
        if (!validation.valid) {
          pushToast(validation.error, 'error');
          continue;
        }

        const id = makeId('att');
        const previewUrl = URL.createObjectURL(file);

        setAttachments((prev) => [
          ...prev,
          {
            id,
            name: file.name,
            mimeType: file.type,
            size: file.size,
            previewUrl,
            status: 'uploading',
          },
        ]);

        try {
          const uploaded = await agent.uploadReferenceImage(file);
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, remoteUrl: uploaded.url, status: 'ready' }
                : item,
            ),
          );
          if (activeConversationId) {
            addProjectReference(activeConversationId, {
              id,
              name: file.name,
              mimeType: uploaded.mimeType,
              size: uploaded.size,
              url: uploaded.url,
              source: 'upload',
            });
          }
        } catch (err) {
          const errMessage =
            err instanceof Error ? err.message : 'Reference image upload failed.';
          setAttachments((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, status: 'error', error: errMessage }
                : item,
            ),
          );
          pushToast(errMessage, 'error');
        }
      }
    },
    [
      activeConversationId,
      addProjectReference,
      agent,
      attachments.length,
      makeId,
      pushToast,
    ],
  );

  const handleUseAsReference = useCallback(
    async (asset: MediaAsset) => {
      if (attachments.length >= 4) {
        pushToast('You can attach up to 4 reference assets per prompt.', 'error');
        return;
      }

      setActiveView('board');
      const id = makeId('ref');
      const safeSlug = (asset.artifactId || asset.id || 'asset').slice(0, 8);
      const ext = getAssetFileExtension(asset);

      if (isRealFalArtifactId(asset.artifactId)) {
        const refName =
          asset.type === 'video'
            ? `video-${safeSlug}.${ext}`
            : `artifact-${safeSlug}.${ext}`;
        setAttachments((prev) => [
          ...prev,
          {
            id,
            name: refName,
            mimeType:
              asset.mimeType ||
              (asset.type === 'video' ? 'video/mp4' : 'image/png'),
            size: 0,
            previewUrl: asset.url,
            remoteUrl: asset.url,
            artifactId: asset.artifactId,
            status: 'ready',
          },
        ]);
        if (activeConversationId && asset.type === 'image') {
          addProjectReference(activeConversationId, {
            id,
            name: refName,
            mimeType: asset.mimeType || 'image/png',
            size: 0,
            url: asset.url,
            artifactId: asset.artifactId,
            source: 'generated',
          });
        }
        pushToast('Added fal artifact to composer as reference.', 'success');
        return;
      }

      if (asset.type !== 'image') {
        pushToast(
          'Video reference reuse requires a fal Agent artifact ID.',
          'error',
        );
        return;
      }

      const refName = `reference-${safeSlug}.${ext}`;
      setAttachments((prev) => [
        ...prev,
        {
          id,
          name: refName,
          mimeType: asset.mimeType || 'image/png',
          size: 0,
          previewUrl: asset.url,
          status: 'uploading',
        },
      ]);

      try {
        const imported = await agent.importReferenceImage(
          asset.url,
          refName,
          asset.mimeType,
        );
        setAttachments((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  remoteUrl: imported.url,
                  mimeType: imported.mimeType,
                  size: imported.size,
                  name: imported.name,
                  status: 'ready',
                }
              : item,
          ),
        );
        if (activeConversationId) {
          addProjectReference(activeConversationId, {
            id,
            name: imported.name,
            mimeType: imported.mimeType,
            size: imported.size,
            url: imported.url,
            source: 'generated',
          });
        }
        pushToast('Added to prompt composer as reference image.', 'success');
      } catch (err) {
        const errMessage =
          err instanceof Error
            ? err.message
            : 'Could not prepare image as reference.';
        setAttachments((prev) =>
          prev.map((item) =>
            item.id === id
              ? { ...item, status: 'error', error: errMessage }
              : item,
          ),
        );
        pushToast(errMessage, 'error');
      }
    },
    [
      activeConversationId,
      addProjectReference,
      agent,
      attachments.length,
      makeId,
      pushToast,
    ],
  );

  const handleAttachProjectReference = useCallback(
    (ref: ProjectReference) => {
      if (attachments.length >= 4) {
        pushToast('You can attach up to 4 references per prompt.', 'error');
        return;
      }
      if (attachments.some((a) => (a.remoteUrl || a.previewUrl) === ref.url)) {
        return;
      }
      setAttachments((prev) => [
        ...prev,
        {
          id: makeId('pref'),
          name: ref.name,
          mimeType: ref.mimeType,
          size: ref.size,
          previewUrl: ref.url,
          remoteUrl: ref.url,
          artifactId: ref.artifactId,
          status: 'ready',
        },
      ]);
      pushToast(`Attached "${ref.name}" from board references.`, 'success');
    },
    [attachments, makeId, pushToast],
  );

  const handleRemoveProjectReference = useCallback(
    (url: string) => {
      if (!activeConversationId) return;
      removeProjectReference(activeConversationId, url);
      pushToast('Removed reference from board memory.');
    },
    [activeConversationId, pushToast, removeProjectReference],
  );

  const handleRemoveAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target && target.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((a) => a.id !== id);
    });
  }, []);

  const handleCancel = useCallback(() => {
    if (activeConversation && streamingMessageId) {
      updateMessage(activeConversation.id, streamingMessageId, (prev) => ({
        ...prev,
        status: 'cancelled',
        phase: 'finished',
        completedAt: Date.now(),
      }));
    }
    setStreamingMessageId(null);
    void agent.cancelActiveRun();
    pushToast('Production stopped.');
  }, [activeConversation, agent, pushToast, streamingMessageId, updateMessage]);

  const handleRegenerate = useCallback(
    (message: ChatMessage) => {
      if (!message.sourcePrompt || !activeConversation) return;
      void executePrompt(
        message.sourcePrompt,
        message.mode,
        message.sourceAttachments ?? [],
        activeConversation.id,
        { aspectRatio: message.aspectRatio ?? aspectRatio },
      );
    },
    [activeConversation, aspectRatio, executePrompt],
  );

  const handleRunPlan = useCallback(
    async (message: ChatMessage, plan: AgentPlanSnapshot) => {
      if (
        !activeConversation ||
        !activeConversation.falConversationId ||
        agent.isStreaming
      ) {
        return;
      }

      const now = Date.now();
      const assistantMsgId = makeId('msg');
      const runLabel = `Execute production plan: ${plan.title || plan.id}`;
      const planRatio = message.aspectRatio ?? activeConversation.aspectRatio ?? aspectRatio;

      const assistantMessage: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        mode: message.mode,
        aspectRatio: planRatio,
        provider: 'fal',
        createdAt: now,
        startedAt: now,
        status: 'queued',
        phase: 'queued',
        sourcePrompt: message.sourcePrompt || runLabel,
      };

      appendMessages(activeConversation.id, [assistantMessage], message.mode);
      setStreamingMessageId(assistantMsgId);

      await agent.runPlan(
        {
          planId: plan.id,
          conversationId: activeConversation.falConversationId,
          expectedRevision: plan.revision ?? 1,
          boardId: activeConversation.id,
          assistantMessageId: assistantMsgId,
          prompt: message.sourcePrompt || runLabel,
          mode: message.mode,
          aspectRatio: planRatio,
        },
        {
          onSnapshot: (snapshot) => {
            applySnapshotToMessage(
              activeConversation.id,
              assistantMsgId,
              message.sourcePrompt || runLabel,
              snapshot,
              planRatio,
            );
          },
          onError: (err) => {
            updateMessage(activeConversation.id, assistantMsgId, (prev) => ({
              ...prev,
              status: 'failed',
              phase: 'finished',
              error: {
                code: err.code,
                message: err.message,
                httpStatus: err.httpStatus ?? null,
              },
              completedAt: Date.now(),
            }));
            setStreamingMessageId(null);
            pushToast(err.message, 'error');
          },
          onDone: () => {
            setStreamingMessageId(null);
            updateMessage(activeConversation.id, assistantMsgId, (prev) => ({
              ...prev,
              status:
                prev.status === 'queued' || prev.status === 'in_progress'
                  ? 'completed'
                  : prev.status,
              phase: 'finished',
              completedAt: prev.completedAt ?? Date.now(),
            }));
            void refreshAssets();
            void refreshBoards();
          },
        },
      );
    },
    [
      activeConversation,
      agent,
      appendMessages,
      applySnapshotToMessage,
      aspectRatio,
      makeId,
      pushToast,
      refreshAssets,
      refreshBoards,
      updateMessage,
    ],
  );

  const handleRevisePlan = useCallback(
    (plan: AgentPlanSnapshot) => {
      setPromptInput(
        `Please revise "${plan.title || 'the production plan'}": `,
      );
      pushToast('Plan revision starter added to composer.');
    },
    [pushToast],
  );

  const handleReviseScene = useCallback(
    (scene: SceneProductionItem) => {
      setPromptInput(
        `Revise Scene ${scene.sceneNumber} (${scene.title}): `,
      );
      pushToast(`Loaded Scene ${scene.sceneNumber} revision into composer.`);
    },
    [pushToast],
  );

  const handleRegenerateScene = useCallback(
    (scene: SceneProductionItem) => {
      if (!activeConversation) return;
      const instruction = `Regenerate Scene ${scene.sceneNumber} ("${scene.title}") while preserving overall visual continuity, lighting, and character consistency from the rest of the project.`;
      void executePrompt(
        instruction,
        activeConversation.lastMode,
        [],
        activeConversation.id,
      );
    },
    [activeConversation, executePrompt],
  );

  const handleSubmitAnswer = useCallback(
    async (
      message: ChatMessage,
      inputRequestId: string,
      answer: AgentAnswerPayload,
    ) => {
      if (!activeConversation || !message.responseId) return;

      const msgRatio =
        message.aspectRatio ?? activeConversation.aspectRatio ?? aspectRatio;

      setStreamingMessageId(message.id);
      updateMessage(activeConversation.id, message.id, (prev) => ({
        ...prev,
        status: 'in_progress',
        phase: 'running',
        pendingInputs: prev.pendingInputs?.map((req) =>
          req.id === inputRequestId ? { ...req, status: 'answered' } : req,
        ),
      }));

      await agent.submitAnswer(
        {
          responseId: message.responseId,
          inputRequestId,
          answer,
          boardId: activeConversation.id,
          assistantMessageId: message.id,
          prompt: message.sourcePrompt || activeConversation.title,
          mode: message.mode,
          aspectRatio: msgRatio,
        },
        {
          onSnapshot: (snapshot) => {
            applySnapshotToMessage(
              activeConversation.id,
              message.id,
              message.sourcePrompt || activeConversation.title,
              snapshot,
              msgRatio,
            );
          },
          onError: (err) => {
            updateMessage(activeConversation.id, message.id, (prev) => ({
              ...prev,
              status: 'failed',
              phase: 'finished',
              error: {
                code: err.code,
                message: err.message,
                httpStatus: err.httpStatus ?? null,
              },
              completedAt: Date.now(),
            }));
            setStreamingMessageId(null);
            pushToast(err.message, 'error');
          },
          onDone: () => {
            setStreamingMessageId(null);
            updateMessage(activeConversation.id, message.id, (prev) => ({
              ...prev,
              status:
                prev.status === 'queued' || prev.status === 'in_progress'
                  ? prev.phase === 'waiting_for_input'
                    ? 'in_progress'
                    : 'completed'
                  : prev.status,
              phase:
                prev.phase === 'waiting_for_input'
                  ? 'waiting_for_input'
                  : 'finished',
              completedAt:
                prev.phase === 'waiting_for_input'
                  ? prev.completedAt
                  : prev.completedAt ?? Date.now(),
            }));
            void refreshAssets();
            void refreshBoards();
          },
        },
      );
    },
    [
      activeConversation,
      agent,
      applySnapshotToMessage,
      aspectRatio,
      pushToast,
      refreshAssets,
      refreshBoards,
      updateMessage,
    ],
  );

  const handleCopyText = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        pushToast('Copied to clipboard.', 'success');
      } catch {
        pushToast('Could not access clipboard.', 'error');
      }
    },
    [pushToast],
  );

  const handleShareConversation = useCallback(async () => {
    if (!activeConversation) return;
    const lines: string[] = [
      `CREATIVEFLOW Board: ${activeConversation.title}`,
      '',
    ];
    for (const msg of activeConversation.messages) {
      lines.push(
        `${msg.role === 'user' ? 'Prompt' : 'Agent'}: ${msg.content || '(Media result)'}`,
      );
      if (msg.media && msg.media.length > 0) {
        msg.media.forEach((asset) => {
          lines.push(`- [${asset.type}] ${asset.url}`);
        });
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      pushToast('Board summary copied to clipboard.', 'success');
    } catch {
      pushToast('Could not copy board summary.', 'error');
    }
  }, [activeConversation, pushToast]);

  const handleExportHistory = useCallback(() => {
    if (conversations.length === 0) {
      pushToast('No boards to export yet.');
      return;
    }
    const blob = new Blob([JSON.stringify(conversations, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `creativeflow-boards-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported studio boards.', 'success');
  }, [conversations, pushToast]);

  const handleToggleSaveMedia = useCallback(
    (asset: MediaAsset) => {
      const added = toggleSaveMedia(asset);
      pushToast(
        added ? 'Saved to Ideas.' : 'Removed from Saved.',
        added ? 'success' : 'default',
      );
    },
    [pushToast, toggleSaveMedia],
  );

  const handleDeleteMediaAsset = useCallback(
    (asset: MediaAsset) => {
      deleteMediaAsset(asset);
      if (previewAsset?.url === asset.url) {
        setPreviewAsset(null);
      }
      pushToast('Asset removed from Ideas.');
    },
    [deleteMediaAsset, previewAsset, pushToast],
  );

  const handleNewConversation = useCallback(
    (preferredMode?: GenerationMode) => {
      setActiveConversationId(null);
      setActiveView('board');
      setMode(preferredMode ?? settings.defaultMode);
      setAspectRatio(settings.defaultAspectRatio || '16:9');
    },
    [setActiveConversationId, settings.defaultAspectRatio, settings.defaultMode],
  );

  const handleSelectConversation = useCallback(
    (id: string) => {
      const found = conversations.find((c) => c.id === id);
      setActiveConversationId(id);
      setActiveView('board');
      if (found) {
        setMode(found.lastMode);
        if (found.aspectRatio) {
          setAspectRatio(found.aspectRatio);
        }
      }
    },
    [conversations, setActiveConversationId],
  );

  const handleDeleteConversation = useCallback(
    (id: string) => {
      deleteConversation(id);
      pushToast('Board deleted.');
    },
    [deleteConversation, pushToast],
  );

  const handleRenameConversation = useCallback(
    (id: string, title: string) => {
      renameConversation(id, title);
      pushToast('Board renamed.', 'success');
    },
    [pushToast, renameConversation],
  );

  const ideasCount = useMemo(() => {
    const seen = new Set(allGeneratedMedia.map((a) => a.url));
    for (const ref of allReferenceMedia) seen.add(ref.url);
    return seen.size;
  }, [allGeneratedMedia, allReferenceMedia]);

  const streamingMessage = useMemo(() => {
    if (!activeConversation || !streamingMessageId) return null;
    return (
      activeConversation.messages.find((m) => m.id === streamingMessageId) ??
      null
    );
  }, [activeConversation, streamingMessageId]);

  const liveStageLabel = useMemo(() => {
    if (!agent.isStreaming) return undefined;
    return deriveActivityStage(
      streamingMessage
        ? {
            status: streamingMessage.status,
            phase: streamingMessage.phase,
            activities: streamingMessage.activities,
            operations: streamingMessage.operations,
            plans: streamingMessage.plans,
            pending_inputs: streamingMessage.pendingInputs,
          }
        : null,
      streamingMessage?.mode ?? mode,
    ).label;
  }, [agent.isStreaming, mode, streamingMessage]);

  const projectStatusLabel = useMemo(() => {
    if (activeView !== 'board' || !activeConversation) return 'Agent ready';
    const lastMsg =
      activeConversation.messages[activeConversation.messages.length - 1];
    if (!lastMsg) return 'New board';
    if (lastMsg.phase === 'waiting_for_input') return 'Awaiting input';
    if (lastMsg.status === 'failed') return 'Needs attention';
    if (lastMsg.media && lastMsg.media.length > 0) return 'Production ready';
    return 'Active board';
  }, [activeConversation, activeView]);

  const topbarTitle =
    activeView === 'boards'
      ? 'Boards'
      : activeView === 'ideas'
        ? 'Ideas'
        : activeView === 'skills'
          ? 'Creative skills'
          : activeConversation?.title || 'New board';

  const connectionStatus = agent.health?.connectionStatus ?? null;
  const viewFallback = (
    <div className="flex flex-1 items-center justify-center p-12 text-xs text-[#A1A1AA]">
      Loading workspace view…
    </div>
  );

  const backdropClass =
    settings.studioBackdrop === 'celestial'
      ? 'space-starfield space-celestial-grid'
      : '';

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#09090B] text-[#F4F4F5]">
      <Sidebar
        isOpenDesktop={isSidebarOpenDesktop}
        isOpenMobile={isSidebarOpenMobile}
        onCloseMobile={() => setIsSidebarOpenMobile(false)}
        onToggleDesktop={() => setIsSidebarOpenDesktop((v) => !v)}
        activeView={activeView}
        onSelectView={setActiveView}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onNewConversation={() => handleNewConversation()}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        ideasCount={ideasCount}
        settings={settings}
        user={user}
        onLogout={onLogout}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col bg-[#09090B]">
        <Topbar
          title={topbarTitle}
          projectStatusLabel={projectStatusLabel}
          activeView={activeView}
          health={agent.health}
          isCheckingHealth={agent.isCheckingHealth}
          isSidebarOpenDesktop={isSidebarOpenDesktop}
          onOpenMobileSidebar={() => setIsSidebarOpenMobile(true)}
          onExpandDesktopSidebar={() => setIsSidebarOpenDesktop(true)}
          isStreaming={agent.isStreaming}
          generationStageLabel={liveStageLabel}
          canShare={Boolean(
            activeConversation && activeConversation.messages.length > 0,
          )}
          onShare={handleShareConversation}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onExportHistory={handleExportHistory}
          user={user}
          onLogout={onLogout}
          settings={settings}
        />

        {agent.health &&
          agent.health.connectionStatus !== 'CONNECTED' &&
          agent.health.connectionStatus !== 'CONNECTING' && (
            agent.health.executionMode === 'direct' ? (
              <section
                role="status"
                aria-live="polite"
                aria-label="fal Direct Mode status"
                className="shrink-0 border-b border-white/[0.08] bg-[#111114]/90 px-4 py-2 sm:px-6"
              >
                <div className="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
                    <p className="min-w-0 text-[11.5px] leading-relaxed text-[#E4E4E7]/90">
                      <span className="font-semibold text-[#F4F4F5]">
                        Connected · fal Direct Mode
                      </span>{' '}
                      <span className="text-[#A1A1AA]">
                        Generating real images &amp; videos directly via fal.ai endpoints (<span className="font-mono text-[#E4E4E7]">flux/schnell</span>, <span className="font-mono text-[#E4E4E7]">minimax/video-01</span>). Add an <span className="font-mono text-[#E4E4E7]">AGENT</span>-preset key for multi-turn planning.
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
                    <button
                      type="button"
                      disabled={agent.isCheckingHealth}
                      onClick={() => void agent.refreshHealth(true)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#18181B] px-2.5 py-1 text-[11px] font-medium text-[#F4F4F5] hover:border-white/[0.16] hover:bg-[#1E1E22] transition-colors duration-150 disabled:opacity-50"
                    >
                      {agent.isCheckingHealth ? (
                        <Loader2 className="h-3 w-3 animate-spin text-[#60A5FA]" />
                      ) : (
                        <RefreshCw className="h-3 w-3 text-[#60A5FA]" />
                      )}
                      Check Agent
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(true)}
                      className="rounded-md border border-white/[0.08] bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F4F5] hover:bg-[#18181B] transition-colors duration-150"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </section>
            ) : (
              <section
                role="status"
                aria-live="polite"
                aria-label="fal Agent SDK connection status"
                className={`shrink-0 border-b px-4 py-2.5 sm:px-6 ${
                  agent.health.connectionStatus === 'SERVICE_UNAVAILABLE'
                    ? 'border-[#E5B567]/25 bg-[#E5B567]/[0.06]'
                    : 'border-[#F07878]/25 bg-[#F07878]/[0.06]'
                }`}
              >
                <div className="mx-auto flex max-w-5xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        agent.health.connectionStatus === 'SERVICE_UNAVAILABLE'
                          ? 'text-[#E5B567]'
                          : 'text-[#F07878]'
                      }`}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#F4F4F5]">
                        <span>fal Agent SDK · {agent.health.statusLabel}</span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                            agent.health.connectionStatus === 'SERVICE_UNAVAILABLE'
                              ? 'border-[#E5B567]/30 bg-[#E5B567]/10 text-[#E5B567]'
                              : 'border-[#F07878]/30 bg-[#F07878]/10 text-[#F07878]'
                          }`}
                        >
                          {agent.health.connectionStatus}
                          {typeof agent.health.httpStatus === 'number'
                            ? ` · HTTP ${agent.health.httpStatus}`
                            : ''}
                        </span>
                      </div>
                      <p className="text-[11.5px] leading-relaxed text-[#E4E4E7]/90">
                        {agent.health.authError ||
                          'fal Agent SDK requires a valid server-side API key.'}{' '}
                        {agent.health.recoveryHint && (
                          <span className="text-[#A1A1AA]">
                            {agent.health.recoveryHint}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
                    <button
                      type="button"
                      disabled={agent.isCheckingHealth}
                      onClick={() => void agent.refreshHealth(true)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111114] px-2.5 py-1.5 text-[11px] font-medium text-[#F4F4F5] hover:border-white/[0.16] hover:bg-[#18181B] transition-colors duration-150 disabled:opacity-50"
                    >
                      {agent.isCheckingHealth ? (
                        <Loader2 className="h-3 w-3 animate-spin text-[#60A5FA]" />
                      ) : (
                        <RefreshCw className="h-3 w-3 text-[#60A5FA]" />
                      )}
                      Retry connection
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(true)}
                      className="rounded-md border border-white/[0.08] bg-[#111114] px-2.5 py-1.5 text-[11px] font-medium text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F4F5] hover:bg-[#18181B] transition-colors duration-150"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </section>
            )
          )}

        {activeView === 'board' ? (
          <main
            className={`relative flex min-h-0 flex-1 flex-col overflow-y-auto ${backdropClass}`}
          >
            {settings.studioBackdrop === 'celestial' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-64 space-horizon-glow"
              />
            )}
            <div className="relative flex-1">
              {isLoadingMessages &&
              activeConversation &&
              activeConversation.messages.length === 0 ? (
                <div className="flex h-full min-h-[260px] items-center justify-center p-8 text-xs text-[#A1A1AA]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#60A5FA]" />
                  Loading board history…
                </div>
              ) : !activeConversation ||
                activeConversation.messages.length === 0 ? (
                <div className="relative flex min-h-full flex-col">
                  <SuggestionCards
                    onSelectSuggestion={handleSelectSuggestion}
                    onOpenSkills={() => setActiveView('skills')}
                    studioBackdrop={settings.studioBackdrop}
                    disabled={agent.isStreaming}
                  />
                </div>
              ) : (
                <div className="relative">
                  <ChatThread
                    messages={activeConversation.messages}
                    canRunPlans={Boolean(activeConversation.falConversationId)}
                    streamingMessageId={streamingMessageId}
                    isAnyStreaming={agent.isStreaming}
                    savedMediaUrls={savedMediaUrls}
                    onCopyText={handleCopyText}
                    onRegenerate={handleRegenerate}
                    onCancel={handleCancel}
                    onSubmitAnswer={handleSubmitAnswer}
                    onRunPlan={handleRunPlan}
                    onRevisePlan={handleRevisePlan}
                    onReviseScene={handleReviseScene}
                    onRegenerateScene={handleRegenerateScene}
                    onPreviewMedia={setPreviewAsset}
                    onToggleSaveMedia={handleToggleSaveMedia}
                    onUseAsReference={handleUseAsReference}
                    onOpenSettings={() => setIsSettingsOpen(true)}
                  />
                </div>
              )}
            </div>

            <Composer
              value={promptInput}
              onChange={setPromptInput}
              mode={mode}
              onModeChange={handleModeChange}
              aspectRatio={aspectRatio}
              onAspectRatioChange={handleAspectRatioChange}
              attachments={attachments}
              projectReferences={activeConversation?.projectReferences}
              onAttachFiles={handleAttachFiles}
              onAttachProjectReference={handleAttachProjectReference}
              onRemoveProjectReference={handleRemoveProjectReference}
              onRemoveAttachment={handleRemoveAttachment}
              onSubmit={handleComposerSubmit}
              onCancel={handleCancel}
              isStreaming={agent.isStreaming}
              connectionStatus={connectionStatus}
              executionMode={agent.health?.executionMode ?? null}
              isCheckingHealth={agent.isCheckingHealth}
              onOpenSettings={() => setIsSettingsOpen(true)}
              statusText={liveStageLabel}
            />
          </main>
        ) : activeView === 'skills' ? (
          <main className="flex-1 overflow-y-auto">
            <Suspense fallback={viewFallback}>
              <SkillsView
                studioBackdrop={settings.studioBackdrop}
                isStreaming={agent.isStreaming}
                onLaunchSkill={handleLaunchSkill}
                onPrefillSkill={handlePrefillSkill}
              />
            </Suspense>
          </main>
        ) : activeView === 'boards' ? (
          <main className="flex-1 overflow-y-auto">
            <Suspense fallback={viewFallback}>
              <ProjectsView
                conversations={conversations}
                activeConversationId={activeConversationId}
                studioBackdrop={settings.studioBackdrop}
                onOpenProject={handleSelectConversation}
                onNewProject={() => handleNewConversation()}
                onRenameProject={handleRenameConversation}
                onDeleteProject={handleDeleteConversation}
              />
            </Suspense>
          </main>
        ) : (
          <main className="flex-1 overflow-y-auto">
            <Suspense fallback={viewFallback}>
              <MediaGalleryView
                assets={allGeneratedMedia}
                referenceAssets={allReferenceMedia}
                savedUrls={savedMediaUrls}
                studioBackdrop={settings.studioBackdrop}
                onPreview={setPreviewAsset}
                onToggleSave={handleToggleSaveMedia}
                onUseAsReference={handleUseAsReference}
                onDeleteAsset={handleDeleteMediaAsset}
                onOpenConversation={handleSelectConversation}
                onStartNew={(m) => handleNewConversation(m)}
              />
            </Suspense>
          </main>
        )}
      </div>

      {previewAsset && (
        <Suspense fallback={null}>
          <MediaPreview
            asset={previewAsset}
            isSaved={Boolean(
              previewAsset.isSaved || savedMediaUrls.has(previewAsset.url),
            )}
            onClose={() => setPreviewAsset(null)}
            onToggleSave={handleToggleSaveMedia}
            onUseAsReference={handleUseAsReference}
            onCopyPrompt={handleCopyText}
          />
        </Suspense>
      )}

      {isSettingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            health={agent.health}
            isCheckingHealth={agent.isCheckingHealth}
            onRefreshHealth={agent.refreshHealth}
            settings={settings}
            onUpdateSettings={updateSettings}
            conversations={conversations}
            onClearHistory={() => {
              clearAllHistory();
              pushToast('All boards deleted from your account.');
            }}
            user={user}
            onLogout={onLogout}
            onSaveSessionFalKey={agent.saveSessionFalKey}
            onClearSessionFalKey={agent.clearSessionFalKey}
          />
        </Suspense>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
