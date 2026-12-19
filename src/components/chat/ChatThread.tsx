import { useEffect, useRef } from 'react';
import type {
  AgentAnswerPayload,
  AgentPlanSnapshot,
  MediaAsset,
} from '../../types/agent';
import type { ChatMessage } from '../../types/conversation';
import type { SceneProductionItem } from '../../lib/agentUtils';
import { Message } from './Message';

interface ChatThreadProps {
  messages: ChatMessage[];
  canRunPlans: boolean;
  streamingMessageId: string | null;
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

export function ChatThread({
  messages,
  canRunPlans,
  streamingMessageId,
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
}: ChatThreadProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streamingMessageId]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 pb-10 pt-6 sm:px-6 sm:pb-12 sm:pt-8">
      {messages.map((msg) => (
        <Message
          key={msg.id}
          message={msg}
          canRunPlans={canRunPlans}
          isStreamingThis={streamingMessageId === msg.id}
          isAnyStreaming={isAnyStreaming}
          savedMediaUrls={savedMediaUrls}
          onCopyText={onCopyText}
          onRegenerate={onRegenerate}
          onCancel={onCancel}
          onSubmitAnswer={onSubmitAnswer}
          onRunPlan={onRunPlan}
          onRevisePlan={onRevisePlan}
          onReviseScene={onReviseScene}
          onRegenerateScene={onRegenerateScene}
          onPreviewMedia={onPreviewMedia}
          onToggleSaveMedia={onToggleSaveMedia}
          onUseAsReference={onUseAsReference}
          onOpenSettings={onOpenSettings}
        />
      ))}
      <div ref={bottomRef} className="h-2" />
    </div>
  );
}
