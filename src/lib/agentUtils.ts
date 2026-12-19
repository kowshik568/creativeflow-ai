import type {
  AgentArtifact,
  AgentOperationItem,
  AgentSnapshot,
  GenerationMode,
  MediaAsset,
} from '../types/agent';
import type { Conversation } from '../types/conversation';

export interface ActivityStage {
  label: string;
  detail?: string;
  stepIndex: number; // 0..4 purely reflecting observed SDK phase/state
}

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Maps real fal Agent SDK snapshot fields (status, phase, activities, operations,
 * artifacts) onto clear, human-readable stages without inventing fake percentages.
 */
export const PRODUCTION_STAGES = [
  'Understanding the brief',
  'Clarifying creative direction',
  'Preparing the production plan',
  'Preparing assets',
  'Generating media',
  'Reviewing results',
  'Production complete',
] as const;

export function deriveActivityStage(
  snapshot?: Partial<AgentSnapshot> | null,
  mode?: GenerationMode,
): ActivityStage {
  if (!snapshot) {
    return {
      label: 'Understanding the brief',
      detail: 'Connecting to fal creative agent',
      stepIndex: 0,
    };
  }

  if (
    snapshot.phase === 'waiting_for_input' ||
    (snapshot.pending_inputs && snapshot.pending_inputs.length > 0)
  ) {
    return {
      label: 'Clarifying creative direction',
      detail: 'Your input or plan approval is needed to continue',
      stepIndex: 1,
    };
  }

  if (snapshot.phase === 'cancelling' || snapshot.status === 'cancelled') {
    return {
      label: 'Stopping production',
      detail: 'Cancelling active agent task',
      stepIndex: 4,
    };
  }

  const operations: AgentOperationItem[] = snapshot.operations ?? [];
  const runningOp = operations.find(
    (op) => op.status === 'in_progress' || op.status === 'queued',
  );
  const completedOps = operations.filter((op) => op.status === 'completed');
  const activities = snapshot.activities ?? [];
  const runningActivity = [...activities]
    .reverse()
    .find((act) => act.status === 'running');

  const hasArtifacts =
    (snapshot.final_artifacts && snapshot.final_artifacts.length > 0) ||
    (snapshot.artifacts && snapshot.artifacts.length > 0);

  if (snapshot.status === 'completed' || snapshot.phase === 'finished') {
    return {
      label: 'Production complete',
      detail: hasArtifacts ? 'Deliverables ready for review' : 'Response completed',
      stepIndex: 6,
    };
  }

  if (hasArtifacts && !runningOp) {
    return {
      label: 'Reviewing results',
      detail: runningActivity?.label || 'Preparing final deliverables',
      stepIndex: 5,
    };
  }

  if (runningOp) {
    const progressMsg = runningOp.progress?.message;
    const stepCount =
      typeof runningOp.progress?.completed === 'number' &&
      typeof runningOp.progress?.total === 'number' &&
      runningOp.progress.total > 0
        ? ` (${runningOp.progress.completed}/${runningOp.progress.total})`
        : '';

    const isQueued = runningOp.status === 'queued';
    const opDescriptor = `${runningOp.name} ${runningOp.kind}`.toLowerCase();
    const isVideoOp =
      mode === 'video' ||
      opDescriptor.includes('video') ||
      opDescriptor.includes('motion') ||
      opDescriptor.includes('clip');

    return {
      label: isQueued
        ? 'Preparing assets'
        : isVideoOp
          ? 'Generating video'
          : 'Generating images',
      detail: progressMsg || `${runningOp.name}${stepCount}`,
      stepIndex: isQueued ? 3 : 4,
    };
  }

  if (completedOps.length > 0) {
    return {
      label: 'Reviewing results',
      detail: runningActivity?.label || 'Inspecting generated outputs',
      stepIndex: 5,
    };
  }

  if (snapshot.plans && snapshot.plans.length > 0) {
    const hasToolActivity = activities.some((a) => a.kind === 'tool');
    return {
      label: hasToolActivity ? 'Preparing assets' : 'Preparing the production plan',
      detail: runningActivity?.label || snapshot.plans[0]?.title || 'Structuring creative direction',
      stepIndex: hasToolActivity ? 3 : 2,
    };
  }

  if (activities.some((a) => a.kind === 'tool')) {
    return {
      label: 'Preparing assets',
      detail: runningActivity?.label || 'Coordinating creative tools and references',
      stepIndex: 3,
    };
  }

  if (activities.some((a) => a.kind === 'reasoning')) {
    return {
      label: 'Preparing the production plan',
      detail: runningActivity?.label || 'Planning visual direction',
      stepIndex: 2,
    };
  }

  return {
    label: 'Understanding the brief',
    detail:
      snapshot.status === 'queued'
        ? 'Queued with creative agent'
        : 'Analyzing creative objective',
    stepIndex: 0,
  };
}

const LOCAL_MEDIA_URL_PATTERN = /^\/api\/media\/local\/lm_[A-Za-z0-9_-]{8,64}$/;

export function isLocalMediaUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  return LOCAL_MEDIA_URL_PATTERN.test(url.trim());
}

export function isPollinationsAsset(asset: {
  model?: string;
  provider?: string;
  url?: string;
}): boolean {
  if (asset.provider === 'pollinations') return true;
  if (typeof asset.model === 'string' && asset.model.toLowerCase().includes('pollinations')) {
    return true;
  }
  return false;
}

/**
 * Validates that a dynamic URL uses a safe scheme before rendering in img/video/a.
 */
export function validateSafeMediaUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (isLocalMediaUrl(trimmed)) return true;
  if (trimmed.startsWith('/src/assets/')) return true;
  if (trimmed.startsWith('blob:')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const VIDEO_EXT_PATTERN = /\.(mp4|webm|mov|m4v)(?:[?#].*)?$/i;
const IMAGE_EXT_PATTERN = /\.(png|jpe?g|webp|gif|avif)(?:[?#].*)?$/i;

function inferMediaAssetType(params: {
  mediaType?: string;
  mimeType?: string;
  url: string;
  role?: string;
}): 'image' | 'video' | null {
  const mime = (params.mimeType || '').toLowerCase();
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';
  if (VIDEO_EXT_PATTERN.test(params.url)) return 'video';
  if (IMAGE_EXT_PATTERN.test(params.url)) return 'image';
  if (params.url.startsWith('data:image/')) return 'image';
  if (params.mediaType === 'video') return 'video';
  if (params.mediaType === 'image') return 'image';

  const role = (params.role || '').toLowerCase();
  if (role.includes('video') || role.includes('clip')) return 'video';
  if (role.includes('image') || role.includes('photo')) return 'image';
  return null;
}

function inferMimeTypeFallback(url: string, type: 'image' | 'video'): string {
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  if (type === 'video') {
    if (clean.endsWith('.webm')) return 'video/webm';
    if (clean.endsWith('.mov')) return 'video/quicktime';
    return 'video/mp4';
  }
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.avif')) return 'image/avif';
  return 'image/png';
}

function extractAssetsFromArtifactList(
  list: AgentArtifact[],
  context: {
    prompt: string;
    conversationId: string;
    messageId: string;
    createdAt: number;
  },
  seenUrls: Set<string>,
): MediaAsset[] {
  const assets: MediaAsset[] = [];

  for (const artifact of list) {
    if (!artifact) continue;

    const rawFiles: Array<{
      role?: string;
      url?: string;
      mime_type?: string;
      width?: number;
      height?: number;
      duration?: number;
    }> = Array.isArray(artifact.files) && artifact.files.length > 0
      ? artifact.files
      : artifact.url
        ? [{ role: 'primary', url: artifact.url }]
        : [];

    const meta = (artifact.metadata ?? {}) as Record<string, unknown>;

    for (let idx = 0; idx < rawFiles.length; idx++) {
      const file = rawFiles[idx];
      if (!file?.url || !validateSafeMediaUrl(file.url)) continue;
      const normalizedUrl = file.url.trim();
      if (seenUrls.has(normalizedUrl)) continue;

      const inferredType = inferMediaAssetType({
        mediaType: artifact.media_type,
        mimeType: file.mime_type,
        url: normalizedUrl,
        role: file.role,
      });

      if (!inferredType) continue;

      seenUrls.add(normalizedUrl);
      assets.push({
        id: `${artifact.id}_${idx}`,
        artifactId: artifact.id,
        type: inferredType,
        url: normalizedUrl,
        mimeType:
          file.mime_type && (file.mime_type.startsWith('image/') || file.mime_type.startsWith('video/'))
            ? file.mime_type
            : inferMimeTypeFallback(normalizedUrl, inferredType),
        role: file.role || 'primary',
        prompt: context.prompt,
        conversationId: context.conversationId,
        messageId: context.messageId,
        createdAt: context.createdAt,
        width:
          typeof file.width === 'number'
            ? file.width
            : typeof meta.width === 'number'
              ? meta.width
              : undefined,
        height:
          typeof file.height === 'number'
            ? file.height
            : typeof meta.height === 'number'
              ? meta.height
              : undefined,
        duration:
          typeof file.duration === 'number'
            ? file.duration
            : typeof meta.duration === 'number'
              ? meta.duration
              : undefined,
        model:
          typeof meta.model === 'string'
            ? meta.model
            : typeof meta.endpoint_id === 'string'
              ? meta.endpoint_id
              : undefined,
      });
    }
  }

  return assets;
}

/**
 * Extracts and deduplicates image and video MediaAssets from an AgentSnapshot.
 * Prefers final_artifacts when they yield media assets, automatically falling back
 * to snapshot.artifacts when final_artifacts is empty or contains non-media items.
 */
export function extractMediaArtifacts(
  snapshot: Pick<AgentSnapshot, 'artifacts' | 'final_artifacts'>,
  context: {
    prompt: string;
    conversationId: string;
    messageId: string;
    createdAt?: number;
  },
): MediaAsset[] {
  const ctx = {
    prompt: context.prompt,
    conversationId: context.conversationId,
    messageId: context.messageId,
    createdAt: context.createdAt ?? Date.now(),
  };

  const finalList = Array.isArray(snapshot.final_artifacts)
    ? snapshot.final_artifacts
    : [];
  const allList = Array.isArray(snapshot.artifacts) ? snapshot.artifacts : [];

  if (finalList.length > 0) {
    const finalAssets = extractAssetsFromArtifactList(finalList, ctx, new Set<string>());
    if (finalAssets.length > 0) {
      return finalAssets;
    }
  }

  return extractAssetsFromArtifactList(allList, ctx, new Set<string>());
}

/**
 * Extracts non-final intermediate media assets from snapshot.artifacts whenever
 * final_artifacts are present, so multi-step storyboard frames or explorations
 * remain inspectable and reusable without duplicating final deliverables.
 */
export function extractIntermediateMediaArtifacts(
  snapshot: Pick<AgentSnapshot, 'artifacts' | 'final_artifacts'>,
  finalMedia: MediaAsset[],
  context: {
    prompt: string;
    conversationId: string;
    messageId: string;
    createdAt?: number;
  },
): MediaAsset[] {
  const allList = Array.isArray(snapshot.artifacts) ? snapshot.artifacts : [];
  if (allList.length === 0 || finalMedia.length === 0) return [];

  const finalUrls = new Set(finalMedia.map((m) => m.url));
  const ctx = {
    prompt: context.prompt,
    conversationId: context.conversationId,
    messageId: context.messageId,
    createdAt: context.createdAt ?? Date.now(),
  };

  return extractAssetsFromArtifactList(allList, ctx, new Set(finalUrls)).map(
    (asset) => ({
      ...asset,
      assetCategory: 'intermediate' as const,
    }),
  );
}

export interface SceneProductionItem {
  id: string;
  sceneNumber: number;
  title: string;
  description?: string;
  endpointId?: string;
  status: 'planned' | 'in_progress' | 'completed' | 'failed';
  previewAsset?: MediaAsset;
}

/**
 * Derives real scene-level production items from observed agent plans, operations,
 * and returned media assets. Never fabricates scenes or timelines when absent.
 */
export function buildSceneItemsFromMessage(params: {
  plans?: AgentSnapshot['plans'];
  operations?: AgentOperationItem[];
  media?: MediaAsset[];
  intermediateMedia?: MediaAsset[];
  mode?: GenerationMode;
}): SceneProductionItem[] {
  const plans = params.plans ?? [];
  const operations = params.operations ?? [];
  const primaryMedia = params.media ?? [];
  const intermediate = params.intermediateMedia ?? [];
  const allAssets = [...intermediate, ...primaryMedia];

  const primaryPlan = plans[0];
  if (primaryPlan && primaryPlan.steps.length >= 2) {
    return primaryPlan.steps.map((step, idx) => {
      const matchedOp = operations[idx];
      const matchedByOpArtifact = matchedOp?.artifact_ids?.length
        ? allAssets.find((a) => matchedOp.artifact_ids.includes(a.artifactId))
        : undefined;
      const previewAsset = matchedByOpArtifact ?? allAssets[idx];

      let status: SceneProductionItem['status'] = 'planned';
      if (matchedOp?.status === 'failed') status = 'failed';
      else if (matchedOp?.status === 'in_progress' || matchedOp?.status === 'queued') {
        status = 'in_progress';
      } else if (matchedOp?.status === 'completed' || previewAsset) {
        status = 'completed';
      }

      return {
        id: step.id || `scene_${idx + 1}`,
        sceneNumber: idx + 1,
        title: step.label || `Scene ${idx + 1}`,
        description: step.detail,
        endpointId: step.endpoint_id,
        status,
        previewAsset,
      };
    });
  }

  // If no explicit plan steps exist, build scene cards when a video/storyboard turn produced 2+ visual outputs
  if (
    allAssets.length >= 2 &&
    (params.mode === 'video' || allAssets.some((a) => a.type === 'video'))
  ) {
    return allAssets.map((asset, idx) => ({
      id: asset.id,
      sceneNumber: idx + 1,
      title:
        asset.type === 'video'
          ? `Video Clip ${idx + 1}`
          : `Storyboard Frame ${idx + 1}`,
      description: asset.prompt,
      endpointId: asset.model,
      status: 'completed' as const,
      previewAsset: asset,
    }));
  }

  return [];
}

/**
 * Merges incoming MediaAssets into an existing message media list without losing
 * multi-output items or introducing duplicates.
 */
export function mergeMediaAssets(
  existing: MediaAsset[] | undefined,
  incoming: MediaAsset[],
  preferIncomingAuthoritative = false,
): MediaAsset[] {
  if (incoming.length === 0) return existing ?? [];
  if (preferIncomingAuthoritative) return incoming;
  if (!existing || existing.length === 0) return incoming;

  const byUrl = new Map<string, MediaAsset>();
  for (const item of existing) {
    byUrl.set(item.url, item);
  }
  for (const item of incoming) {
    byUrl.set(item.url, item);
  }
  return Array.from(byUrl.values());
}

/**
 * Generates a concise, editorial conversation title from the user's first prompt.
 */
export function generateConversationTitle(prompt: string): string {
  const cleaned = prompt
    .replace(/\s+/g, ' ')
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .trim();

  if (!cleaned) return 'Untitled Session';

  const stripped = cleaned
    .replace(
      /^(please\s+)?(create|generate|make|design|build|render|produce|shoot)\s+(a|an|me\s+a|me\s+an)?\s*/i,
      '',
    )
    .trim();

  const candidate = stripped.length >= 6 ? stripped : cleaned;
  const capitalized = candidate.charAt(0).toUpperCase() + candidate.slice(1);
  const withoutTrailingPunct = capitalized.replace(/[.!?:;]+$/, '');

  if (withoutTrailingPunct.length <= 44) {
    return withoutTrailingPunct;
  }

  const sliced = withoutTrailingPunct.slice(0, 44);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 20 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export interface ConversationDateGroup {
  label: 'Today' | 'Yesterday' | 'Previous 7 Days' | 'Earlier';
  items: Conversation[];
}

/**
 * Groups conversations by recency buckets for the left sidebar history list.
 */
export function groupConversationsByDate(
  conversations: Conversation[],
  nowMs: number = Date.now(),
): ConversationDateGroup[] {
  const now = new Date(nowMs);
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfSevenDays = startOfToday - 7 * 24 * 60 * 60 * 1000;

  const buckets: Record<ConversationDateGroup['label'], Conversation[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 Days': [],
    Earlier: [],
  };

  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);

  for (const conv of sorted) {
    if (conv.updatedAt >= startOfToday) {
      buckets.Today.push(conv);
    } else if (conv.updatedAt >= startOfYesterday) {
      buckets.Yesterday.push(conv);
    } else if (conv.updatedAt >= startOfSevenDays) {
      buckets['Previous 7 Days'].push(conv);
    } else {
      buckets.Earlier.push(conv);
    }
  }

  const order: ConversationDateGroup['label'][] = [
    'Today',
    'Yesterday',
    'Previous 7 Days',
    'Earlier',
  ];

  return order
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, items: buckets[label] }));
}

export function validateAttachmentFile(file: {
  name: string;
  type: string;
  size: number;
}): { valid: true } | { valid: false; error: string } {
  if (
    !SUPPORTED_IMAGE_MIME_TYPES.includes(
      file.type as (typeof SUPPORTED_IMAGE_MIME_TYPES)[number],
    )
  ) {
    return {
      valid: false,
      error: `"${file.name}" is not supported. Attach PNG, JPEG, WebP, or GIF images (video reference upload is planned for Version 2).`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      error: `"${file.name}" appears to be empty.`,
    };
  }

  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    return {
      valid: false,
      error: `"${file.name}" exceeds the 10 MB reference image limit.`,
    };
  }

  return { valid: true };
}

export function formatRelativeTime(timestamp: number, nowMs: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function formatDurationSeconds(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (mins === 0) return `${rem}s`;
  return `${mins}m ${rem.toString().padStart(2, '0')}s`;
}

export function inferModeFromText(text: string, fallback: GenerationMode): GenerationMode {
  if (/\b(video|clip|footage|camera movement|cinematic reveal|animate|reel|motion)\b/i.test(text)) {
    return 'video';
  }
  return fallback;
}

export function buildMediaDownloadHref(url: string, filename: string): string {
  const trimmed = url.trim();
  if (isLocalMediaUrl(trimmed)) {
    const params = new URLSearchParams({
      download: '1',
      filename,
    });
    return `${trimmed}?${params.toString()}`;
  }
  if (
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  const params = new URLSearchParams({
    url: trimmed,
    filename,
  });
  return `/api/media/download?${params.toString()}`;
}

export function getAssetFileExtension(asset: {
  type: 'image' | 'video';
  mimeType?: string;
  url?: string;
}): string {
  const mime = (asset.mimeType || '').toLowerCase();
  const cleanUrl = (asset.url || '').split('?')[0].toLowerCase();

  if (asset.type === 'video') {
    if (mime.includes('webm') || cleanUrl.endsWith('.webm')) return 'webm';
    if (mime.includes('quicktime') || cleanUrl.endsWith('.mov')) return 'mov';
    return 'mp4';
  }

  if (mime.includes('jpeg') || mime.includes('jpg') || cleanUrl.endsWith('.jpg') || cleanUrl.endsWith('.jpeg')) {
    return 'jpg';
  }
  if (mime.includes('webp') || cleanUrl.endsWith('.webp')) return 'webp';
  if (mime.includes('gif') || cleanUrl.endsWith('.gif')) return 'gif';
  if (mime.includes('avif') || cleanUrl.endsWith('.avif')) return 'avif';
  return 'png';
}

const SYNTHETIC_ARTIFACT_PREFIXES = ['att_', 'ref_', 'pref_', 'blk_', 'tool_', 'final_'];

/**
 * Distinguishes real fal Agent artifact IDs from client-side attachment IDs
 * or synthetic serializer fallback IDs so local IDs are never submitted as fal.input_artifact.
 */
export function isRealFalArtifactId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (!trimmed || trimmed.length > 128) return false;
  if (trimmed === '.' || trimmed === '..' || trimmed.includes('..')) return false;
  if (!/^[A-Za-z0-9_.:-]+$/.test(trimmed)) return false;
  if (SYNTHETIC_ARTIFACT_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return false;
  }
  if (/^art_\d+$/.test(trimmed)) {
    return false;
  }
  return true;
}
