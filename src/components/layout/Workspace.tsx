import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AgentAnswerPayload,
  AgentPlanSnapshot,
  AgentSnapshot,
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

export function Workspace() {
  const {
    conversations,
    activeConversation,
    activeConversationId,
    setActiveConversationId,
    allGeneratedMedia,
    allReferenceMedia,
    savedMedia,
    savedMediaUrls,
    settings,
    storageWarning,
    createConversation,
    appendMessages,
    addProjectReference,
    removeProjectReference,
    updateMessage,
    renameConversation,
    deleteConversation,
    deleteMediaAsset,
    toggleSaveMedia,
    updateSettings,
    clearAllHistory,
    makeId,
  } = useConversations();

  const agent = useAgent();

  const [activeView, setActiveView] = useState<WorkspaceView>('chat');
  const [isSidebarOpenDesktop, setIsSidebarOpenDesktop] = useState(true);
  const [isSidebarOpenMobile, setIsSidebarOpenMobile] = useState(false);
  const [promptInput, setPromptInput] = useState('');
  const [mode, setMode] = useState<GenerationMode>(settings.defaultMode);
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
    ) => {
      const extracted = extractMediaArtifacts(snapshot, {
        prompt: sourcePrompt,
        conversationId,
        messageId,
      });
      const intermediate = extractIntermediateMediaArtifacts(
        snapshot,
        extracted,
        {
          prompt: sourcePrompt,
          conversationId,
          messageId,
        },
      );
      const isAuthoritativeFinal =
        snapshot.final_artifacts && snapshot.final_artifacts.length > 0;

      updateMessage(
        conversationId,
        messageId,
        (prev) => ({
          ...prev,
          provider: 'fal',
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
          error: snapshot.error,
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
    },
    [updateMessage],
  );

  // Recover an interrupted in-flight fal response once per responseId when reopening a conversation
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
      agent.recoverResponse(responseIdToRecover).then((snapshot) => {
        if (cancelled || !snapshot) return;
        applySnapshotToMessage(
          activeConversation.id,
          lastMsg.id,
          sourcePrompt,
          snapshot,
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
              );
            },
            onError: (err) => {
              setStreamingMessageId(null);
              updateMessage(activeConversation.id, lastMsg.id, (prev) => ({
                ...prev,
                status: 'failed',
                phase: 'finished',
                error: err,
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
            },
          });
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [activeConversation, agent, applySnapshotToMessage, updateMessage]);

  const executePrompt = useCallback(
    async (
      rawPrompt: string,
      targetMode: GenerationMode,
      readyAttachments: MessageAttachment[] = [],
      explicitConversationId?: string | null,
      options?: { skillId?: string; skillTitle?: string },
    ) => {
      const trimmed = rawPrompt.trim();
      if (!trimmed || agent.isStreaming || submittingRef.current) return;
      submittingRef.current = true;

      setActiveView('chat');

      const existingConv =
        explicitConversationId !== undefined
          ? conversations.find((c) => c.id === explicitConversationId) ?? null
          : activeConversation;

      const conv =
        existingConv ??
        createConversation(trimmed, targetMode, options?.skillTitle);
      const now = Date.now();
      const userMsgId = makeId('msg');
      const assistantMsgId = makeId('msg');

      const userMessage: ChatMessage = {
        id: userMsgId,
        role: 'user',
        content: trimmed,
        mode: targetMode,
        createdAt: now,
        skillId: options?.skillId,
        attachments: readyAttachments.length > 0 ? readyAttachments : undefined,
      };

      const assistantMessage: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        mode: targetMode,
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
        await agent.runStream(
          {
            prompt: trimmed,
            mode: targetMode,
            remoteConversationId: conv.falConversationId,
            attachments: readyAttachments,
            askClarifications: settings.askClarifications,
            reviewBeforeGenerating: settings.reviewBeforeGenerating,
          },
          {
            onSnapshot: (snapshot) => {
              lastSnapshotSeen = snapshot;
              applySnapshotToMessage(conv.id, assistantMsgId, trimmed, snapshot);
            },
            onError: (err) => {
              updateMessage(conv.id, assistantMsgId, (prev) => ({
                ...prev,
                status: 'failed',
                phase: 'finished',
                error: { code: err.code, message: err.message },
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
                    );
                  }
                });
              }

              updateMessage(conv.id, assistantMsgId, (prev) => ({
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
      conversations,
      createConversation,
      makeId,
      pushToast,
      settings.askClarifications,
      settings.reviewBeforeGenerating,
      updateMessage,
    ],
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
      void executePrompt(suggestion.prompt, suggestion.mode, [], null);
    },
    [executePrompt],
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
      setActiveView('chat');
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

      setActiveView('chat');
      const id = makeId('ref');
      const safeSlug = (asset.artifactId || asset.id || 'asset').slice(0, 8);

      const ext = getAssetFileExtension(asset);

      // For real fal Agent artifact IDs, attach directly via fal.input_artifact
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
      pushToast(`Attached "${ref.name}" from project references.`, 'success');
    },
    [attachments, makeId, pushToast],
  );

  const handleRemoveProjectReference = useCallback(
    (url: string) => {
      if (!activeConversationId) return;
      removeProjectReference(activeConversationId, url);
      pushToast('Removed reference from project memory.');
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
      );
    },
    [activeConversation, executePrompt],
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

      const assistantMessage: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        mode: message.mode,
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
        },
        {
          onSnapshot: (snapshot) => {
            applySnapshotToMessage(
              activeConversation.id,
              assistantMsgId,
              message.sourcePrompt || runLabel,
              snapshot,
            );
          },
          onError: (err) => {
            updateMessage(activeConversation.id, assistantMsgId, (prev) => ({
              ...prev,
              status: 'failed',
              phase: 'finished',
              error: err,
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
          },
        },
      );
    },
    [
      activeConversation,
      agent,
      appendMessages,
      applySnapshotToMessage,
      makeId,
      pushToast,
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
        },
        {
          onSnapshot: (snapshot) => {
            applySnapshotToMessage(
              activeConversation.id,
              message.id,
              message.sourcePrompt || activeConversation.title,
              snapshot,
            );
          },
          onError: (err) => {
            updateMessage(activeConversation.id, message.id, (prev) => ({
              ...prev,
              status: 'failed',
              phase: 'finished',
              error: { code: err.code, message: err.message },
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
          },
        },
      );
    },
    [
      activeConversation,
      agent,
      applySnapshotToMessage,
      pushToast,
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
      `CREATIVEFLOW Project: ${activeConversation.title}`,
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
      pushToast('Project summary copied to clipboard.', 'success');
    } catch {
      pushToast('Could not copy project summary.', 'error');
    }
  }, [activeConversation, pushToast]);

  const handleExportHistory = useCallback(() => {
    if (conversations.length === 0) {
      pushToast('No projects to export yet.');
      return;
    }
    const blob = new Blob([JSON.stringify(conversations, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `creativeflow-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported workspace history.', 'success');
  }, [conversations, pushToast]);

  const handleToggleSaveMedia = useCallback(
    (asset: MediaAsset) => {
      const added = toggleSaveMedia(asset);
      pushToast(
        added ? 'Saved to assets.' : 'Removed from saved assets.',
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
      pushToast('Asset removed from library.');
    },
    [deleteMediaAsset, previewAsset, pushToast],
  );

  const handleNewConversation = useCallback(
    (preferredMode?: GenerationMode) => {
      setActiveConversationId(null);
      setActiveView('chat');
      setMode(preferredMode ?? settings.defaultMode);
    },
    [setActiveConversationId, settings.defaultMode],
  );

  const handleSelectConversation = useCallback(
    (id: string) => {
      const found = conversations.find((c) => c.id === id);
      setActiveConversationId(id);
      setActiveView('chat');
      if (found) {
        setMode(found.lastMode);
      }
    },
    [conversations, setActiveConversationId],
  );

  const handleDeleteConversation = useCallback(
    (id: string) => {
      deleteConversation(id);
      pushToast('Project deleted.');
    },
    [deleteConversation, pushToast],
  );

  const handleRenameConversation = useCallback(
    (id: string, title: string) => {
      renameConversation(id, title);
      pushToast('Project renamed.', 'success');
    },
    [pushToast, renameConversation],
  );

  const imageAssets = useMemo(
    () => allGeneratedMedia.filter((m) => m.type === 'image'),
    [allGeneratedMedia],
  );

  const videoAssets = useMemo(
    () => allGeneratedMedia.filter((m) => m.type === 'video'),
    [allGeneratedMedia],
  );

  const totalImageLibraryCount = useMemo(() => {
    const seen = new Set(imageAssets.map((a) => a.url));
    for (const ref of allReferenceMedia) seen.add(ref.url);
    return seen.size;
  }, [allReferenceMedia, imageAssets]);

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
    if (activeView !== 'chat' || !activeConversation) return 'Agent ready';
    const lastMsg =
      activeConversation.messages[activeConversation.messages.length - 1];
    if (!lastMsg) return 'New project';
    if (lastMsg.phase === 'waiting_for_input') return 'Awaiting input';
    if (lastMsg.status === 'failed') return 'Needs attention';
    if (lastMsg.media && lastMsg.media.length > 0) return 'Production ready';
    return 'Active project';
  }, [activeConversation, activeView]);

  const topbarTitle =
    activeView === 'projects'
      ? 'All conversations'
      : activeView === 'skills'
        ? 'Creative skills'
        : activeView === 'images'
          ? 'Image library'
          : activeView === 'videos'
            ? 'Video library'
            : activeView === 'saved'
              ? 'Saved assets'
              : activeConversation?.title || 'Creative studio';

  const connectionStatus = agent.health?.connectionStatus ?? null;
  const viewFallback = (
    <div className="flex flex-1 items-center justify-center p-12 text-xs text-[#8E98AC]">
      Loading workspace view…
    </div>
  );

  const backdropClass =
    settings.studioBackdrop === 'celestial'
      ? 'space-starfield space-celestial-grid'
      : '';

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#06070B] text-[#F4F6FA]">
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
        imageCount={totalImageLibraryCount}
        videoCount={videoAssets.length}
        savedCount={savedMedia.length}
        settings={settings}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col bg-[#06070B]">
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
          settings={settings}
        />

        {activeView === 'chat' ? (
          <main className="relative flex min-h-0 flex-1 flex-col">
            <div className={`relative flex-1 overflow-y-auto ${backdropClass}`}>
              {settings.studioBackdrop === 'celestial' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-64 space-horizon-glow"
                />
              )}
              {!activeConversation || activeConversation.messages.length === 0 ? (
                <div className="relative flex min-h-full items-center justify-center">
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
              onModeChange={setMode}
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
        ) : activeView === 'projects' ? (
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
                kind={activeView}
                assets={
                  activeView === 'images'
                    ? imageAssets
                    : activeView === 'videos'
                      ? videoAssets
                      : savedMedia
                }
                referenceAssets={
                  activeView === 'images' ? allReferenceMedia : undefined
                }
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
            isSaved={savedMediaUrls.has(previewAsset.url)}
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
              pushToast('Local workspace history cleared.');
            }}
          />
        </Suspense>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
