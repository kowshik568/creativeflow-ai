export type GenerationMode = 'image' | 'video';

export type AspectRatioOption = '16:9' | '9:16' | '1:1';

export type AgentProvider = 'fal' | 'pollinations';

export type FalConnectionStatus =
  | 'NOT_CONFIGURED'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'INVALID_KEY'
  | 'INSUFFICIENT_PERMISSIONS'
  | 'SERVICE_UNAVAILABLE'
  | 'UNKNOWN_ERROR';

export type FalExecutionMode = 'agent' | 'direct' | 'pollinations' | 'unavailable';

export interface AgentNotice {
  title: string;
  message: string;
  actionLabel?: string;
}

export type AgentStatus =
  | 'queued'
  | 'in_progress'
  | 'completed'
  | 'incomplete'
  | 'failed'
  | 'cancelled';

export type AgentPhase =
  | 'queued'
  | 'running'
  | 'waiting_for_input'
  | 'cancelling'
  | 'finished';

export interface AgentFailure {
  code: string;
  message: string;
  httpStatus?: number | null;
}

export interface AgentPendingSubmission {
  input_request_id: string;
  answer_saved: boolean;
  error?: AgentFailure | null;
}

export interface AgentArtifactFile {
  role?: string;
  url: string;
  mime_type?: string;
  url_expires_at?: string | null;
  width?: number;
  height?: number;
  duration?: number;
}

export interface AgentArtifact {
  id: string;
  type: 'fal.artifact';
  kind: 'media' | 'file' | 'data' | 'composition';
  media_type?: 'image' | 'video' | 'audio' | '3d';
  revision: number;
  produced_by?: string;
  url?: string;
  files?: AgentArtifactFile[];
  data?: unknown;
  metadata?: Record<string, unknown>;
}

export interface AgentQuestionOption {
  id: string;
  label: string;
  description?: string;
}

export interface AgentQuestion {
  id: string;
  text: string;
  multiple: boolean;
  options: AgentQuestionOption[];
  allow_text: boolean;
}

export interface AgentClarificationInput {
  id: string;
  type: 'fal.input_request';
  kind: 'clarification';
  status: 'pending' | 'answered' | 'rejected' | 'expired' | 'cancelled';
  prompt: string;
  expires_at?: string;
  questions: AgentQuestion[];
}

export interface AgentApprovalInput {
  id: string;
  type: 'fal.input_request';
  kind: 'approval';
  status: 'pending' | 'answered' | 'rejected' | 'expired' | 'cancelled';
  prompt: string;
  expires_at?: string;
  target: {
    item_id: string;
    revision: number;
  };
  accepted_answers: Array<'approve' | 'reject'>;
}

export type AgentPendingInput = AgentClarificationInput | AgentApprovalInput;

export type AgentAnswerPayload =
  | {
      kind: 'answers';
      answers: Array<{
        question_id: string;
        selected_option_ids: string[];
        text?: string;
      }>;
    }
  | {
      kind: 'approval';
      decision: 'approve' | 'reject';
    };

export interface AgentActivityItem {
  id: string;
  turn_id: string;
  label: string;
  status: 'running' | 'completed';
  started_at: number;
  ended_at?: number;
  duration_ms?: number;
  kind: 'tool' | 'reasoning';
  node?: string;
  name?: string;
  content?: string;
}

export interface AgentOperationItem {
  id: string;
  type: 'fal.operation';
  kind: string;
  name: string;
  status: 'queued' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
  artifact_ids: string[];
  error: AgentFailure | null;
  progress?: {
    completed: number;
    total?: number;
    message?: string;
  };
}

export interface AgentPlanStep {
  id: string;
  label: string;
  detail?: string;
  endpoint_id?: string;
}

export interface AgentPlanSnapshot {
  id: string;
  revision?: number;
  title?: string;
  steps: AgentPlanStep[];
}

export interface AgentSnapshot {
  id: string;
  provider?: AgentProvider;
  executionMode?: FalExecutionMode;
  status: AgentStatus;
  output_text: string;
  error: AgentFailure | null;
  notice?: AgentNotice | null;
  conversation_id: string;
  phase: AgentPhase;
  sequence_number: number;
  artifacts: AgentArtifact[];
  final_artifacts: AgentArtifact[];
  pending_inputs: AgentPendingInput[];
  pending_submission?: AgentPendingSubmission | null;
  activities: AgentActivityItem[];
  operations: AgentOperationItem[];
  plans: AgentPlanSnapshot[];
  usage_cost?: number | null;
}

export interface MediaAsset {
  id: string;
  artifactId: string;
  type: 'image' | 'video';
  url: string;
  mimeType: string;
  role: string;
  prompt: string;
  conversationId: string;
  messageId: string;
  createdAt: number;
  width?: number;
  height?: number;
  duration?: number;
  model?: string;
  aspectRatio?: AspectRatioOption;
  status?: AgentStatus | 'completed';
  isSaved?: boolean;
  assetCategory?: 'generated' | 'intermediate' | 'reference';
  projectTitle?: string;
  provider?: AgentProvider;
}

export interface UploadedAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  previewUrl: string;
  remoteUrl?: string;
  artifactId?: string;
  status: 'uploading' | 'ready' | 'error';
  error?: string;
}

export interface ProviderCapabilities {
  reasoning: boolean;
  clarifications: boolean;
  referenceAnalysis: boolean;
  imageGeneration: boolean;
  videoGeneration: boolean;
}

export type FalLiveProbeOutcome =
  | 'success'
  | '401'
  | '403'
  | '429'
  | '5xx'
  | 'network_or_timeout'
  | 'not_sent';

export interface FalRuntimeDiagnostics {
  falKeyPresent: boolean;
  dotEnvFilePresent: boolean;
  runtimeEnv: string;
  serverStartedAt: number;
  processId: number;
  clientInitialized: boolean;
  probeSucceeded: boolean;
  httpStatus: number | null;
  providerErrorCategory: string | null;
  configChangedSincePreviousProbe: boolean;
  liveOutcome: FalLiveProbeOutcome;
  probeCount: number;
}

export interface AgentHealthStatus {
  provider: AgentProvider;
  engine: string;
  configured: boolean;
  connectionStatus: FalConnectionStatus;
  executionMode: FalExecutionMode;
  directFallbackActive?: boolean;
  statusLabel: string;
  errorCategory: string | null;
  authError: string | null;
  recoveryHint: string | null;
  httpStatus: number | null;
  checkedAt: number;
  sdk: string;
  sdkVersion: string;
  hasCustomFalKey?: boolean;
  keySource?: 'session' | 'server' | 'none';
  pollinationsConfigured?: boolean;
  capabilities: ProviderCapabilities;
  diagnostics?: FalRuntimeDiagnostics;
}

export interface AuthSessionUser {
  id?: string;
  email: string;
  name: string;
  role: string;
}

export type AuthConfigMode = 'env' | 'setup_claimed' | 'setup_required';

export interface AuthStatusResponse {
  authenticated: boolean;
  user: AuthSessionUser | null;
  authMode: AuthConfigMode;
  setupRequired: boolean;
}


