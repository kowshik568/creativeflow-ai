import type {
  AgentActivityItem,
  AgentFailure,
  AgentNotice,
  AgentOperationItem,
  AgentPendingInput,
  AgentPendingSubmission,
  AgentPhase,
  AgentPlanSnapshot,
  AgentProvider,
  AgentStatus,
  AspectRatioOption,
  GenerationMode,
  MediaAsset,
} from './agent';

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  artifactId?: string;
}

export interface ProjectReference {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  artifactId?: string;
  source: 'upload' | 'generated';
  addedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode: GenerationMode;
  aspectRatio?: AspectRatioOption;
  createdAt: number;
  attachments?: MessageAttachment[];
  // Assistant execution metadata derived from the official fal Agent SDK or Direct Mode
  provider?: AgentProvider;
  responseId?: string;
  status?: AgentStatus;
  phase?: AgentPhase;
  media?: MediaAsset[];
  intermediateMedia?: MediaAsset[];
  pendingInputs?: AgentPendingInput[];
  pendingSubmission?: AgentPendingSubmission | null;
  activities?: AgentActivityItem[];
  operations?: AgentOperationItem[];
  plans?: AgentPlanSnapshot[];
  error?: AgentFailure | null;
  notice?: AgentNotice | null;
  sourcePrompt?: string;
  sourceAttachments?: MessageAttachment[];
  usageCost?: number | null;
  skillId?: string;
  startedAt?: number;
  completedAt?: number;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  falConversationId?: string;
  lastMode: GenerationMode;
  aspectRatio?: AspectRatioOption;
  skillTitle?: string;
  projectReferences?: ProjectReference[];
  messages: ChatMessage[];
  previewUrl?: string | null;
  imageCount?: number;
  videoCount?: number;
  messageCount?: number;
}

export interface WorkspaceSettings {
  defaultMode: GenerationMode;
  defaultAspectRatio?: AspectRatioOption;
  askClarifications: boolean;
  reviewBeforeGenerating: boolean;
  studioBackdrop: 'celestial' | 'minimal';
  profileName: string;
  profileRole: string;
}

export type WorkspaceView =
  | 'board'
  | 'boards'
  | 'ideas'
  | 'skills';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'default' | 'success' | 'error';
}

