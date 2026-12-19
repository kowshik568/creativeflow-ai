import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMediaDownloadHref,
  buildSceneItemsFromMessage,
  deriveActivityStage,
  extractIntermediateMediaArtifacts,
  extractMediaArtifacts,
  generateConversationTitle,
  getAssetFileExtension,
  groupConversationsByDate,
  isLocalMediaUrl,
  isPollinationsAsset,
  isRealFalArtifactId,
  validateAttachmentFile,
  validateSafeMediaUrl,
} from './agentUtils';
import type { Conversation } from '../types/conversation';

test('deriveActivityStage maps real SDK phases onto production stages without fake percentages', () => {
  assert.equal(deriveActivityStage(null).label, 'Understanding the brief');

  assert.equal(
    deriveActivityStage({
      status: 'in_progress',
      phase: 'waiting_for_input',
      pending_inputs: [
        {
          id: 'req_1',
          type: 'fal.input_request',
          kind: 'clarification',
          status: 'pending',
          prompt: 'Which aspect ratio?',
          questions: [],
        },
      ],
    }).label,
    'Clarifying creative direction',
  );

  assert.equal(
    deriveActivityStage(
      {
        status: 'in_progress',
        phase: 'running',
        plans: [
          {
            id: 'plan_1',
            title: 'Production plan',
            steps: [{ id: 's1', label: 'Scene 1' }],
          },
        ],
      },
      'image',
    ).label,
    'Preparing the production plan',
  );

  assert.equal(
    deriveActivityStage(
      {
        status: 'in_progress',
        phase: 'running',
        operations: [
          {
            id: 'op_1',
            type: 'fal.operation',
            kind: 'image',
            name: 'Flux Pro Ultra',
            status: 'in_progress',
            artifact_ids: [],
            error: null,
          },
        ],
      },
      'image',
    ).label,
    'Generating images',
  );

  assert.equal(
    deriveActivityStage(
      {
        status: 'in_progress',
        phase: 'running',
        operations: [
          {
            id: 'op_2',
            type: 'fal.operation',
            kind: 'video',
            name: 'Kling Video Pro',
            status: 'in_progress',
            artifact_ids: [],
            error: null,
          },
        ],
      },
      'video',
    ).label,
    'Generating video',
  );

  assert.equal(
    deriveActivityStage({
      status: 'completed',
      phase: 'finished',
      artifacts: [],
      final_artifacts: [],
    }).label,
    'Production complete',
  );
});

test('extractMediaArtifacts deduplicates URLs and filters unsafe schemes', () => {
  const assets = extractMediaArtifacts(
    {
      final_artifacts: [
        {
          id: 'art_1',
          type: 'fal.artifact',
          kind: 'media',
          media_type: 'image',
          revision: 1,
          files: [
            {
              role: 'primary',
              url: 'https://v3b.fal.media/files/img-1.png',
              mime_type: 'image/png',
            },
            {
              role: 'duplicate',
              url: 'https://v3b.fal.media/files/img-1.png',
              mime_type: 'image/png',
            },
            {
              role: 'unsafe',
              url: 'javascript:alert(1)',
              mime_type: 'image/png',
            },
          ],
          metadata: { width: 1024, height: 1024 },
        },
        {
          id: 'art_2',
          type: 'fal.artifact',
          kind: 'media',
          media_type: 'video',
          revision: 1,
          files: [
            {
              role: 'primary',
              url: 'https://v3b.fal.media/files/vid-1.mp4',
              mime_type: 'video/mp4',
            },
          ],
        },
      ],
      artifacts: [],
    },
    {
      prompt: 'Studio perfume bottle',
      conversationId: 'conv_1',
      messageId: 'msg_1',
      createdAt: 1700000000000,
    },
  );

  assert.equal(assets.length, 2);
  assert.equal(assets[0].type, 'image');
  assert.equal(assets[0].width, 1024);
  assert.equal(assets[1].type, 'video');
});

test('extractIntermediateMediaArtifacts isolates non-final storyboard outputs without duplicating final deliverables', () => {
  const snapshot = {
    final_artifacts: [
      {
        id: 'art_final',
        type: 'fal.artifact' as const,
        kind: 'media' as const,
        media_type: 'video' as const,
        revision: 1,
        files: [
          {
            role: 'primary',
            url: 'https://v3b.fal.media/files/final-cut.mp4',
            mime_type: 'video/mp4',
          },
        ],
      },
    ],
    artifacts: [
      {
        id: 'art_keyframe_1',
        type: 'fal.artifact' as const,
        kind: 'media' as const,
        media_type: 'image' as const,
        revision: 1,
        files: [
          {
            role: 'keyframe',
            url: 'https://v3b.fal.media/files/frame-01.png',
            mime_type: 'image/png',
          },
        ],
      },
      {
        id: 'art_final',
        type: 'fal.artifact' as const,
        kind: 'media' as const,
        media_type: 'video' as const,
        revision: 1,
        files: [
          {
            role: 'primary',
            url: 'https://v3b.fal.media/files/final-cut.mp4',
            mime_type: 'video/mp4',
          },
        ],
      },
    ],
  };

  const ctx = {
    prompt: 'Orbital story video',
    conversationId: 'c1',
    messageId: 'm1',
    createdAt: 1700000000000,
  };

  const finalMedia = extractMediaArtifacts(snapshot, ctx);
  const intermediate = extractIntermediateMediaArtifacts(snapshot, finalMedia, ctx);

  assert.equal(finalMedia.length, 1);
  assert.equal(intermediate.length, 1);
  assert.equal(intermediate[0].url, 'https://v3b.fal.media/files/frame-01.png');
  assert.equal(intermediate[0].assetCategory, 'intermediate');
});

test('buildSceneItemsFromMessage maps multi-step plans and operations onto real scene cards without fabricating empty scenes', () => {
  assert.equal(buildSceneItemsFromMessage({}).length, 0);

  const scenes = buildSceneItemsFromMessage({
    plans: [
      {
        id: 'plan_story',
        revision: 1,
        title: 'Story Film Plan',
        steps: [
          {
            id: 's1',
            label: 'Opening cockpit silhouette',
            detail: 'Slow push-in across dim orbital instrumentation',
            endpoint_id: 'fal-ai/flux-pro',
          },
          {
            id: 's2',
            label: 'Monolith reveal',
            detail: 'Wide anamorphic crane over ice ridge',
            endpoint_id: 'fal-ai/kling-video',
          },
        ],
      },
    ],
    operations: [
      {
        id: 'op1',
        type: 'fal.operation',
        kind: 'image',
        name: 'Flux Pro',
        status: 'completed',
        artifact_ids: ['art_1'],
        error: null,
      },
      {
        id: 'op2',
        type: 'fal.operation',
        kind: 'video',
        name: 'Kling Video',
        status: 'in_progress',
        artifact_ids: [],
        error: null,
      },
    ],
    media: [
      {
        id: 'art_1_0',
        artifactId: 'art_1',
        type: 'image',
        url: 'https://v3b.fal.media/files/scene1.png',
        mimeType: 'image/png',
        role: 'primary',
        prompt: 'Opening cockpit',
        conversationId: 'c1',
        messageId: 'm1',
        createdAt: 1000,
      },
    ],
    mode: 'video',
  });

  assert.equal(scenes.length, 2);
  assert.equal(scenes[0].sceneNumber, 1);
  assert.equal(scenes[0].status, 'completed');
  assert.equal(scenes[0].previewAsset?.artifactId, 'art_1');
  assert.equal(scenes[1].sceneNumber, 2);
  assert.equal(scenes[1].status, 'in_progress');
});

test('generateConversationTitle produces crisp editorial titles', () => {
  assert.equal(
    generateConversationTitle('Create a cinematic futuristic city at sunset.'),
    'Cinematic futuristic city at sunset',
  );
  assert.equal(generateConversationTitle('   '), 'Untitled Session');
  assert.ok(
    generateConversationTitle(
      'Design an elaborate multi-panel architectural lookbook campaign for a Milanese menswear label at golden hour',
    ).length <= 45,
  );
});

test('groupConversationsByDate buckets conversations into Today, Yesterday, Previous 7 Days, Earlier', () => {
  const now = new Date(2026, 11, 10, 14, 0, 0).getTime();
  const makeConv = (id: string, offsetDays: number): Conversation => ({
    id,
    title: id,
    createdAt: now - offsetDays * 86_400_000,
    updatedAt: now - offsetDays * 86_400_000,
    lastMode: 'image',
    messages: [],
  });

  const groups = groupConversationsByDate(
    [
      makeConv('today', 0),
      makeConv('yesterday', 1),
      makeConv('week', 4),
      makeConv('old', 15),
    ],
    now,
  );

  assert.deepEqual(
    groups.map((g) => g.label),
    ['Today', 'Yesterday', 'Previous 7 Days', 'Earlier'],
  );
});

test('validateAttachmentFile enforces image types and 10MB cap', () => {
  assert.equal(
    validateAttachmentFile({ name: 'ref.png', type: 'image/png', size: 1024 }).valid,
    true,
  );
  assert.equal(
    validateAttachmentFile({ name: 'clip.mp4', type: 'video/mp4', size: 1024 }).valid,
    false,
  );
  assert.equal(
    validateAttachmentFile({
      name: 'huge.png',
      type: 'image/png',
      size: 12 * 1024 * 1024,
    }).valid,
    false,
  );
});

test('validateSafeMediaUrl allows https and local asset paths and rejects javascript/http', () => {
  assert.equal(validateSafeMediaUrl('https://v3b.fal.media/files/a.png'), true);
  assert.equal(validateSafeMediaUrl('/src/assets/images/demo.jpg'), true);
  assert.equal(validateSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(validateSafeMediaUrl('http://insecure.example.com/a.png'), false);
});

test('getAssetFileExtension returns accurate image and video extensions including webp and mov', () => {
  assert.equal(getAssetFileExtension({ type: 'image', mimeType: 'image/webp' }), 'webp');
  assert.equal(getAssetFileExtension({ type: 'image', mimeType: 'image/jpeg' }), 'jpg');
  assert.equal(getAssetFileExtension({ type: 'image', mimeType: 'image/png' }), 'png');
  assert.equal(getAssetFileExtension({ type: 'video', mimeType: 'video/quicktime' }), 'mov');
  assert.equal(getAssetFileExtension({ type: 'video', mimeType: 'video/webm' }), 'webm');
  assert.equal(getAssetFileExtension({ type: 'video', mimeType: 'video/mp4' }), 'mp4');
});

test('isRealFalArtifactId rejects client/fallback IDs and accepts real fal artifact IDs', () => {
  assert.equal(isRealFalArtifactId('art_01JREALARTIFACT'), true);
  assert.equal(isRealFalArtifactId('att_1234'), false);
  assert.equal(isRealFalArtifactId('ref_999'), false);
  assert.equal(isRealFalArtifactId('art_0'), false);
});

test('local media URL validation, download links, and Pollinations asset detection work cleanly', () => {
  assert.equal(isLocalMediaUrl('/api/media/local/lm_abc123def'), true);
  assert.equal(isLocalMediaUrl('/api/media/local/../secret'), false);
  assert.equal(isLocalMediaUrl('https://v3b.fal.media/files/a.png'), false);

  assert.equal(validateSafeMediaUrl('/api/media/local/lm_abc123def'), true);
  assert.equal(validateSafeMediaUrl('/api/media/local/../secret'), false);

  assert.equal(
    buildMediaDownloadHref('/api/media/local/lm_abc123def', 'frame.png'),
    '/api/media/local/lm_abc123def?download=1&filename=frame.png',
  );
  assert.equal(
    buildMediaDownloadHref('https://v3b.fal.media/files/a.png', 'frame.png'),
    '/api/media/download?url=https%3A%2F%2Fv3b.fal.media%2Ffiles%2Fa.png&filename=frame.png',
  );

  assert.equal(isPollinationsAsset({ provider: 'pollinations' }), true);
  assert.equal(isPollinationsAsset({ model: 'pollinations/flux' }), true);
  assert.equal(isPollinationsAsset({ model: 'fal-ai/flux/schnell' }), false);
});
